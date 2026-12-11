"""Offline regression tests for actual snapshots and poisoned source fixtures."""
import copy
import ipaddress
import unittest
from unittest.mock import patch
import routing_hardening as fix
import sync_egern as sync

CLAUDE_DOC = """## Outbound IP addresses
### IPv4
```text wrap
160.79.104.0/21
153.61.208.0/20
```
## Inbound IP addresses
### IPv4
```text wrap
160.79.104.0/23
153.61.224.0/22
```
A prose example of an unrelated range 1.1.1.1/32 should be ignored.
### IPv6
`2607:6bc0::/48`
## Cloud platforms
```text
8.8.8.8/32
```
## Phased-out IP addresses
```text wrap
34.162.46.92/32
```
"""

class RoutingTests(unittest.TestCase):
    def test_claude_active_address_sections(self):
        active = sync.ips(['160.79.104.0/21', '153.61.208.0/20', '160.79.104.0/23',
                           '153.61.224.0/22', '2607:6bc0::/48'])
        self.assertEqual(sync.claude_ip(CLAUDE_DOC), active)
        legacy = ('## Inbound IP addresses\n160.79.104.0/23\n153.61.224.0/22\n2607:6bc0::/48\n'
                  '## Outbound IP addresses\n160.79.104.0/21\n153.61.208.0/20\n'
                  '### Phased out IP addresses\n34.162.46.92/32\n')
        self.assertEqual(sync.claude_ip(legacy), active)

    def test_claude_rejects_incomplete_and_invalid_address_lists(self):
        for old, new in [
            ('## Outbound IP addresses', '## Other addresses'),
            ('## Inbound IP addresses', '## Other addresses'),
            ('## Phased-out IP addresses', '## Other addresses'),
            ('160.79.104.0/21\n153.61.208.0/20', ''),
            ('160.79.104.0/23\n153.61.224.0/22', ''),
            ('2607:6bc0::/48', ''),
            ('2607:6bc0::/48', '8.8.8.8/32'),
            ('160.79.104.0/23', '160.79.104.1/23'),
            ('160.79.104.0/21', 'bad.address/21'),
            ('153.61.208.0/20', '0.0.0.0/0'),
            ('153.61.208.0/20', '10.0.0.0/8'),
            ('## Cloud platforms', '## Inbound IP addresses'),
            ('34.162.46.92/32\n```', '34.162.46.92/32'),
        ]:
            with self.subTest(old=old, new=new), self.assertRaises(ValueError):
                sync.claude_ip(CLAUDE_DOC.replace(old, new))

    def test_current_snapshot(self):
        rules = {n:sync.read(n) for n in fix.ORDER}
        fix.validate(rules, sync.POLICY)
        for n, r in rules.items():
            if n != 'apple':
                self.assertEqual(sync.parse(sync.render(n,r),n),r)
            for k in fix.IPS:
                for v in r[k]:
                    self.assertGreater(ipaddress.ip_network(v).prefixlen,0)
        self.assertEqual(fix.groups(rules,'claude.googleapis.com'), ['claude','google'])

    def test_all_source_keywords_removed(self):
        for name in ('ai','proxy','google','googlefcm','apple','apple-cn','apple-proxy','apple-tv','apns'):
            with self.subTest(feed=name):
                r=fix.merge({'domain_keyword_set':['google','openai','anthropic','geminiweb-pa.clients','alkalimakersuite-pa.clients6.google.com','ipify','jav'],
                             'domain_suffix_set':['openaimerge.com','example.org'],
                             'domain_regex_set':[r'^chatgpt-async-webps-prod-\S+-\d+\.webpubsub\.azure\.com$'],
                             'domain_wildcard_set':['aws-external-anthropic.*.api.aws']})
                fix.normalize_feed(name,r)
                self.assertFalse(r['domain_keyword_set'])
                self.assertFalse(r['domain_regex_set'])
                self.assertFalse(r['domain_wildcard_set'])
                if name in ('ai','proxy','google','googlefcm'):
                    self.assertTrue(fix.GEMINI <= r['domain_set'])
                    self.assertIn(fix.MERGE_HOST,r['domain_set'])
                    self.assertNotIn('openaimerge.com',r['domain_suffix_set'])

    def test_boundary_and_typed_coverage(self):
        r=fix.merge({'domain_set':['cdn.openaimerge.com'],'domain_suffix_set':['openai.com']})
        for h in ('openai.com','api.openai.com','CDN.OPENAIMERGE.COM.'):
            self.assertTrue(fix.matches(r,h),h)
        for h in ('fakeopenai.com','openai.com.example.org','api.openaimerge.com','x.cdn.openaimerge.com'):
            self.assertFalse(fix.matches(r,h),h)
        self.assertFalse(fix.covered_domain(r,'domain_suffix_set','cdn.openaimerge.com'))
        self.assertTrue(fix.covered_domain(r,'domain_set','cdn.openaimerge.com'))

    def test_patterns_do_not_consume_suffix(self):
        r=fix.merge({'domain_regex_set':[fix.NEW_REGEX,fix.CLAUDE_REGEX]})
        for h in ('chatgpt-async-webps-prod-eastus-12.webpubsub.azure.com','aws-external-anthropic.us-gov-west-1.api.aws'):
            self.assertTrue(fix.matches(r,h))
            self.assertFalse(fix.covered_domain(r,'domain_suffix_set',h))
        for h in ('chatgpt-async-webps-prod-east.us-12.webpubsub.azure.com','aws-external-anthropic.example.org.api.aws'):
            self.assertFalse(fix.matches(r,h),h)

    def test_partial_sync_protects_other(self):
        owners=[sync.read(n) for n in ('chatgpt','claude','google','apple')]
        with patch.object(sync,'fetch',return_value='domain_keyword_set:\n- ipify\n- google\n- openai\ndomain_suffix_set:\n- example.com\n- fakeopenai.com\n'):
            a=sync.source('apple',1)
            q=sync.source('proxy',1)
        out=sync.other(q,sync.empty(),owners+[a])
        for h in fix.NODE_HOSTS:
            self.assertTrue(sync.domain_match(out,h))
        self.assertFalse(out['domain_keyword_set'])
        idx=sync.owner_index(fix.merge({'domain_set':['foo.example.com']}))
        self.assertFalse(sync.covered('domain_suffix_set','example.com',idx))

    def test_invalid_rules_and_poison_rejected(self):
        rules={n:sync.read(n) for n in fix.ORDER}
        bad=copy.deepcopy(rules)
        bad['google']['domain_keyword_set'].add('google')
        with self.assertRaises(ValueError):
            fix.validate(bad,sync.POLICY)
        bad=copy.deepcopy(rules)
        bad['chatgpt']['domain_suffix_set'].add('openaimerge.com')
        with self.assertRaises(ValueError):
            fix.validate(bad,sync.POLICY)
        for h in ('a..b','a-.b','*.example.org','https://example.org','a b.com'):
            self.assertFalse(fix.valid_dns(h),h)

    def test_domain_only_removes_ip_and_patterns(self):
        r=fix.merge({'domain_suffix_set':['google.com'],'ip_cidr_set':['192.0.2.0/24'],'domain_keyword_set':['google'],'domain_regex_set':['google']})
        self.assertEqual(fix.domain_only(r),fix.merge({'domain_suffix_set':['google.com']}))

    def test_google_source_migration_guard(self):
        old=sync.merge(sync.pin('google'),sync.ips(
            [f'192.0.2.{i}/32' for i in range(0,32,2)]+
            [f'2001:db8::{i:x}/128' for i in range(0,32,2)]))
        official=sync.ips(['192.0.2.0/32','2001:db8::/128'])
        candidate=sync.merge(sync.pin('google'),official)
        with patch.object(sync,'legacy_google_snapshot',return_value=True):
            got=sync.guard_google(candidate,old,official)
            for k in fix.IPS:
                self.assertEqual(got[k],official[k])
            poisoned=sync.merge(candidate,sync.ips(['192.0.2.9/32']))
            with self.assertRaises(ValueError):
                sync.guard_google(poisoned,old,official)
        with patch.object(sync,'legacy_google_snapshot',return_value=False):
            with self.assertRaises(ValueError):
                sync.guard_google(candidate,old,official)

if __name__=='__main__':
    unittest.main(verbosity=2)
