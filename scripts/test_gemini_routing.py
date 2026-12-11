"""Offline regressions for Gemini Web ownership and NodeVitals domain routing."""
import fnmatch
import re
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit

import sync_egern as sync


KEYWORD = 'geminiweb-pa.clients'
HOSTS = ('geminiweb-pa.clients.google.com', 'geminiweb-pa.clients6.google.com')
ORDER = ('apple', 'claude', 'chatgpt', 'google', 'other')


def matches_domain(rules, host):
    # Only DNS-name predicates. The snapshot's regexes and globs use this common subset.
    return (sync.domain_match(rules, host)
            or any(re.search(expr, host) for expr in rules['domain_regex_set'])
            or any(fnmatch.fnmatchcase(host, glob) for glob in rules['domain_wildcard_set']))


class GeminiRoutingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rules = {name: sync.read(name) for name in ORDER}

    def matching_groups(self, host, order=ORDER):
        return [name for name in order if matches_domain(self.rules[name], host)]

    def test_source_conversion_is_exact_and_typed(self):
        fixture = ('domain_keyword_set:\n- GeminiWeb-PA.Clients\n- geminiweb-pa.clients-beta\n'
                   'domain_suffix_set:\n- geminiweb-pa.clients\n')
        with patch.object(sync, 'fetch', return_value=fixture):
            for feed in ('ai', 'proxy', 'google', 'googlefcm'):
                with self.subTest(feed=feed):
                    rules = sync.source(feed, 3)
                    self.assertEqual(rules['domain_set'], set(HOSTS))
                    self.assertEqual(rules['domain_keyword_set'], set())
                    self.assertEqual(rules['domain_suffix_set'], {KEYWORD})
            apple = sync.parse(fixture, 'apple')
            apple['domain_keyword_set'].clear()
            self.assertEqual(sync.source('apple', 3), apple)

    def test_existing_owners_cover_converted_hosts_during_partial_sync(self):
        with patch.object(sync, 'fetch', return_value='domain_keyword_set:\n- ' + KEYWORD):
            ai = sync.source('ai', 1)
        self.assertEqual(sync.pick(ai, sync.google)['domain_set'], set(HOSTS))
        owners = [self.rules[name] for name in ('chatgpt','claude','google','apple')]
        other = sync.other(ai, owners)
        self.assertNotIn(KEYWORD, other['domain_keyword_set'])
        self.assertTrue(set(HOSTS).isdisjoint(other['domain_set']))
        self.assertFalse(any(matches_domain(other, host) for host in HOSTS))

    def test_known_gemini_hosts_in_both_orders(self):
        for host in HOSTS:
            for order in (ORDER, ('other', 'google', 'apple', 'claude', 'chatgpt')):
                with self.subTest(host=host, first=order[0]):
                    self.assertEqual(self.matching_groups(host, order), ['google'])

    def test_keyword_alone_claims_no_third_party_domain(self):
        for host in ('geminiweb-pa.clients.example.org', 'x.geminiweb-pa.clients6.example.net'):
            with self.subTest(host=host):
                self.assertEqual(self.matching_groups(host), [])

    def test_google_api_and_claude_exception(self):
        self.assertEqual(self.matching_groups('generativelanguage.googleapis.com'), ['google'])
        self.assertEqual(self.matching_groups('claude.googleapis.com'), ['claude', 'google'])

    def test_nodevitals_request_hosts(self):
        script = (sync.ROOT / 'Egern/Widget/NodeVitals/NodeVitals.js').read_text()
        hosts = {urlsplit(url).hostname for url in re.findall(r'https://[^\s\x27\x22`]+', script)}
        self.assertEqual(hosts, {'my.ippure.com', 'api.ipify.org', 'v4.api.ipinfo.io',
                                 'api.ipquery.io', 'ipure.dev', 'api.ipapi.is'})
        for host in sorted(hosts):
            with self.subTest(host=host):
                self.assertEqual(self.matching_groups(host), ['other'])

    def test_gemini_installer_and_enterprise_domains(self):
        for host in ('geminicli.com','www.geminicli.com','us-docker.pkg.dev',
                     'us-central1-apt.pkg.dev','us-central1-yum.pkg.dev',
                     'cloudcode-pa.googleapis.com','businessaicode.eu.rep.googleapis.com',
                     'aiplatform.us.rep.googleapis.com','notebooklm.cloud.google.com',
                     'notebook.cloud.google','ai.studio','google.com.hk','youtube.hk',
                     'antigravity-hub-auto-updater-974169037036.us-central1.run.app',
                     'antigravity-cli-auto-updater-974169037036.us-central1.run.app'):
            self.assertEqual(self.matching_groups(host), ['google'], host)
        for host in ('fakegeminicli.com','geminicli.com.example.org','antigravity.google.example.net',
                     'unrelated.pkg.dev','notebooklm.google.com.example.org',
                     'cloudcode-pa.googleapis.com.example.org','us-docker.pkg.dev.example.com'):
            self.assertEqual(self.matching_groups(host), [], host)

    def test_unrelated_other_entries_and_exclusions(self):
        for host in ('payzonaecom.com', 'yclients.ru', 'api64.ipify.org', 'ipv4.icanhazip.com'):
            with self.subTest(host=host):
                self.assertEqual(self.matching_groups(host), ['other'])
        self.assertFalse(matches_domain(self.rules['other'], 'api.deepseek.com'))

    def test_validation_rejects_keyword_in_either_output(self):
        for name in ('other', 'google'):
            with self.subTest(name=name):
                results = dict(self.rules)
                results[name] = sync.merge(self.rules[name])
                results[name]['domain_keyword_set'].add(KEYWORD)
                with self.assertRaises(ValueError):
                    sync.validate_required(results)


if __name__ == '__main__':
    unittest.main()
