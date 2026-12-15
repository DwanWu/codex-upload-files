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

    def test_recommended_egern_order(self):
        # Exercise the recommended client order separately from the generator's ORDER.
        order = ('chatgpt', 'claude', 'google', 'apple', 'other')
        rules = {name: sync.read(name) for name in order}
        for expected, hosts in sync.POLICY['requiredHosts'].items():
            for host in hosts:
                first = next((name for name in order if fix.matches(rules[name], host)), None)
                self.assertEqual(first, expected, host)

    def test_claude_fences_and_unrelated_sections(self):
        # CIDRs in examples, prose and retired blocks must stay out of the active set.
        sample = CLAUDE_DOC.replace('## Cloud platforms', '### Examples\n1.1.1.1/32\n## Cloud platforms')
        self.assertEqual(sync.claude_ip(sample), sync.claude_ip(CLAUDE_DOC))
        with self.assertRaises(ValueError):
            sync.claude_ip(CLAUDE_DOC.replace('### IPv6', '### IPv4'))
        with self.assertRaises(ValueError):
            sync.claude_ip(CLAUDE_DOC + '\n## Outbound IP addresses\n8.8.8.8/32\n')

    def test_other_limits_and_protected_services(self):
        other = sync.read('other')
        sync.validate_other(other)
        self.assertLessEqual(sync.count(other), sync.OTHER_LIMIT)
        for host in ('cdn.plot.ly', 'api-m.paypal.com', 'api.braintreegateway.com',
                     'raw.githubusercontent.com', 'api.github.com', 'api.cloudflare.com',
                     'cdn.jsdelivr.net', 'api.x.ai', 'api.githubcopilot.com', 't.me'):
            self.assertTrue(fix.matches(other, host), host)
        for host in ('apple-relay.cloudflare.com', 'apple-relay.fastly-edge.com',
                     'cp4.cloudflare.com', 'ai.studio', 'google.com.hk', 'youtube.hk',
                     'unrelated.studio', 'unrelated.hk', 'unrelated.network',
                     'drc.gd.gov.cn', 'www.ndrc.gov.cn', 'www.soyoujia.cn',
                     'api.deepseek.com', 'api.moonshot.cn', 'dashscope.aliyuncs.com'):
            self.assertFalse(fix.matches(other, host), host)
        for key, values in (
            ('domain_suffix_set', ['studio']), ('domain_suffix_set', ['cloudflare.com']),
            ('domain_set', ['cp4.cloudflare.com']), ('domain_regex_set', ['.*']),
            ('domain_set', [f'h{i}.example.org' for i in range(sync.OTHER_LIMIT+1)]),
            ('ip_cidr_set', ['8.8.8.8/32']),
        ):
            with self.subTest(key=key, first=values[0]), self.assertRaises(ValueError):
                sync.validate_other(sync.merge(other, {key: values}))

    def test_other_does_not_ingest_external_patterns_or_ip_ranges(self):
        owners = [sync.read(n) for n in ('chatgpt', 'claude', 'google', 'apple')]
        ai = fix.merge({'domain_suffix_set': ['demo-ai.example.org', 'chatgpt.com', 'deepseek.com'],
                        'domain_regex_set': ['.*'], 'domain_wildcard_set': ['*.example.net'],
                        'domain_keyword_set': ['ai'], 'ip_cidr_set': ['8.8.8.8/32']})
        result = sync.compact(sync.other(ai, owners))
        sync.validate_other(result)
        self.assertTrue(fix.matches(result, 'api.demo-ai.example.org'))
        for host in ('chatgpt.com','api.deepseek.com','test.example.net','chair.example.org'):
            self.assertFalse(fix.matches(result, host))
        self.assertNotIn('8.8.8.8/32',result['ip_cidr_set'])
        with self.assertRaises(ValueError):
            sync.other(fix.merge({'domain_suffix_set':['hk']}), owners)

    def test_chatgpt_generation_preserves_domains_and_excludes_ips(self):
        injected = {'ip_cidr_set': ['192.0.2.1/32'], 'ip_cidr6_set': ['2001:db8::/48']}
        expected = sync.compact(sync.pin('chatgpt'))
        self.assertTrue(expected['domain_regex_set'])
        with patch.object(sync, 'pin', return_value=sync.merge(expected, injected)):
            result = sync.compact(sync.chatgpt_domains(sync.merge(injected)))
        self.assertEqual(result, expected)

    def test_chatgpt_snapshot_rejects_ip_ranges(self):
        rules = {name: sync.read(name) for name in fix.ORDER}
        self.assertEqual({key for key, values in rules['chatgpt'].items() if values},
                         {'domain_set', 'domain_suffix_set', 'domain_regex_set'})
        for key, cidr in (('ip_cidr_set', '192.0.2.1/32'), ('ip_cidr6_set', '2001:db8::/48')):
            bad = sync.merge(rules['chatgpt'], {key: [cidr]})
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, 'ChatGPT accepts domain rules only'):
                sync.validate_required(dict(rules, chatgpt=bad))

    def test_pins_allow_only_equivalent_suffix_coverage(self):
        rules = {name:sync.read(name) for name in fix.ORDER}
        for name in sync.LABELS:
            self.assertEqual(sync.compact(rules[name]),rules[name],name)
        for name in ('chatgpt','claude','google','other'):
            for key in fix.DOMAINS:
                for host in sync.pin(name)[key]:
                    self.assertTrue(fix.covered_domain(rules[name], key, host), (name,host))
        for host in ('auth.openai.com','ws.chatgpt.com','web-sandbox.oaiusercontent.com',
                     'api.openai.com', 'cdn.openaimerge.com', 'files.oaiusercontent.com'):
            self.assertEqual(fix.groups(rules,host)[:1],['chatgpt'],host)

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
        out=sync.other(sync.empty(),owners+[a])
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


    def test_current_direct_rules_and_required_hosts(self):
        # Match the current rule-set order: dedicated services, China, Other,
        # Apple China. Both domestic sets use DIRECT in the client profile.
        order = ('chatgpt', 'claude', 'google', 'apple', 'china', 'other', 'apple.cn')
        rules = {name: sync.read(name) for name in order}
        def first(host):
            return next((name for name in order if fix.matches(rules[name], host)), None)
        for name, hosts in sync.POLICY['requiredHosts'].items():
            for host in hosts:
                with self.subTest(host=host, expected=name):
                    self.assertEqual(first(host), name)
        cases = {
            'china': ('stardesk.net', 'api.stardesk.net', 'stardesk-fe.fp.guinfra.com',
                      'controlplane.tailscale.com', 'log.tailscale.com', 'derp1.tailscale.com',
                      'derp7e.tailscale.com', 'derp1-all.tailscale.com', 'baidu.com',
                      'api.smoot.apple.cn'),
            'other': ('tailscale.com', 'www.tailscale.com', 'login.tailscale.com',
                      'console.tailscale.com', 'api.tailscale.com', 'api.ipify.org',
                      'api-m.paypal.com', 'foo.ts.net'),
            'apple.cn': ('apps.apple.com', 'swcdn.apple.com'),
            'apple': ('guzzoni.apple.com',),
            'chatgpt': ('chatgpt.com',),
            'claude': ('claude.googleapis.com',),
            'google': ('geminiweb-pa.clients.google.com',),
            None: ('notstardesk.net', 'stardesk.net.example.org', 'foo.guinfra.com',
                   'derp1.tailscale.com.example.org'),
        }
        for name, hosts in cases.items():
            for host in hosts:
                with self.subTest(host=host, expected=name):
                    self.assertEqual(first(host), name)

    def test_apple_direct_mirror_is_valid_and_rejects_bad_updates(self):
        import sync_apple_direct as mirror
        current = mirror.DEST.read_text(encoding='utf-8')
        self.assertTrue(current.startswith(mirror.HEADER))
        raw = current.removeprefix(mirror.HEADER)
        self.assertEqual(mirror.candidate(raw, current), current)
        with self.assertRaises(ValueError):
            mirror.candidate('domain_set:\n- apps.apple.com\n', current)
        with self.assertRaises(ValueError):
            mirror.candidate(raw + '\nip_cidr_set:\n- 1.1.1.1/32\n', current)

    def test_published_subscription_dependencies(self):
        from urllib.parse import urlsplit
        import yaml
        root = sync.ROOT
        for name in ('chatgpt', 'claude', 'google', 'apple', 'china', 'other', 'apple.cn'):
            self.assertTrue((sync.RULES / (name + '.yaml')).is_file())
        self.assertFalse((sync.RULES / 'cn-lite.yaml').exists())
        self.assertFalse((root / 'Egern/Widget/NodePurity').exists())
        base = 'https://raw.githubusercontent.com/DwanWu/codex-upload-files/'
        widgets = {'AIHotNews': '智能热搜', 'DailyHuangli': '每日黄历',
                   'DailyOilPrice': '广东油价', 'NodeVitals': '节点体检'}
        for key, name in widgets.items():
            with self.subTest(widget=name):
                rel = 'Egern/Widget/' + key + '/'
                module = yaml.safe_load((root / (rel + key + '.yaml')).read_text(encoding='utf-8'))
                self.assertEqual(module['name'], name)
                self.assertEqual(module.get('description'), '')
                scripts = [entry['generic'] for entry in module['scriptings']]
                self.assertEqual(len(scripts), 1)
                for entry in module['widgets']:
                    self.assertEqual(entry['name'], name)
                    self.assertEqual(entry['script_name'], scripts[0]['name'])
                url = scripts[0]['script_url']
                self.assertTrue(url.startswith(base))
                path = urlsplit(url).path
                self.assertIn(path, ('/DwanWu/codex-upload-files/main/' + rel + key + '.js',
                                     '/DwanWu/codex-upload-files/refs/heads/main/' + rel + key + '.js'))
                self.assertTrue((root / (rel + key + '.js')).is_file())
        self.assertTrue((root / 'Egern/Widget/DailyOilPrice/prices.json').is_file())

if __name__=='__main__':
    unittest.main(verbosity=2)
