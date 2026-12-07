"""Strict typed DNS routing. No network calls."""
import fnmatch
import functools
import re

ORDER = ('apple', 'claude', 'chatgpt', 'google', 'other')
KEYS = ('domain_set','domain_suffix_set','domain_keyword_set','domain_regex_set',
        'domain_wildcard_set','ip_cidr_set','ip_cidr6_set','asn_set','url_regex_set',
        'user_agent_set','geoip_set')
DOMAINS = ('domain_set','domain_suffix_set')
IPS = ('ip_cidr_set','ip_cidr6_set')
MERGE_HOST = 'cdn.openaimerge.com'
BAD_SUFFIX = {'openaimerge.com', MERGE_HOST}
GEMINI = set(["geminiweb-pa.clients.google.com","geminiweb-pa.clients6.google.com"])
NODE_HOSTS = set(["api.ipapi.is","api.ipify.org","api.ipquery.io","ipure.dev","my.ippure.com","v4.api.ipinfo.io"])
NEGATIVES = {"chatgpt":["fakeopenai.com","openai.example.org","notchatgpt.com","chatgpt.com.example.org","evilopenaimerge.com","openaimerge.com","api.openaimerge.com","cdn.openaimerge.com.example.org","x.cdn.openaimerge.com","oaistatic.example.net","oaistatsig.example.net","oaiusercontent.example.net","openaiapi.example.net","openaicom.example.net","chatgpt-async-webps-prod-east.us-12.webpubsub.azure.com","chatgpt-async-webps-prod-eastus-12.webpubsub.azure.com.example.org","openaimerge.com.evil.net","openai.github.com","openai.googleapis.com","chatgpt.github.io"],"claude":["notclaude.example.org","anthropic.example.net","claude.ai.example.org","chatbotclaude.com","aws-external-anthropic.example.org.api.aws","aws-external-anthropic.us-east-1.api.aws.example.org"],"google":["fakegoogle.com","google.com.example.org","gmail.example.org","blogspot.example.org","antigravity.example.org","recaptcha.example.org","geminiweb-pa.clients.example.org","googleapis.example.net"],"other":["ipinfo.example.org","amazon.example.org","jav.example.org","youtube.example.org","ipify.example.net"]}
NEW_REGEX = "^chatgpt-async-webps-prod-[a-z0-9](?:[a-z0-9-]*[a-z0-9])?-[0-9]+\\.webpubsub\\.azure\\.com$"
CLAUDE_REGEX = "^aws-external-anthropic\\.[a-z]{2}(?:-[a-z0-9]+)+-[0-9]+\\.api\\.aws$"

def empty():
    return {k:set() for k in KEYS}

def merge(*rules):
    out = empty()
    for r in rules:
        for k, vs in r.items():
            out[k].update(vs)
    return out

def suffix_match(host, suffixes):
    parts = host.split('.')
    return any('.'.join(parts[i:]) in suffixes for i in range(len(parts)))

def valid_dns(value):
    return (0 < len(value) <= 253 and all(re.fullmatch(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?', label)
                                       for label in value.split('.')))

@functools.lru_cache(maxsize=4096)
def regex(value):
    return re.compile(value)

def matches(r, host):
    host = host.lower().rstrip('.')
    if not valid_dns(host):
        return False
    return (host in r.get('domain_set', ()) or suffix_match(host, r.get('domain_suffix_set', ()))
            or any(w in host for w in r.get('domain_keyword_set', ()))
            or any(regex(x).search(host) for x in r.get('domain_regex_set', ()))
            or any(fnmatch.fnmatchcase(host, x.lower()) for x in r.get('domain_wildcard_set', ())))

def covered_domain(r, k, v):
    """Prove coverage of an entire typed rule; exact children cannot erase parents."""
    if k == 'domain_set':
        return (v in r.get(k, ()) or suffix_match(v, r.get('domain_suffix_set', ()))
                or any(regex(x).search(v) for x in r.get('domain_regex_set', ()))
                or any(fnmatch.fnmatchcase(v, x.lower()) for x in r.get('domain_wildcard_set', ())))
    if k == 'domain_suffix_set':
        return suffix_match(v, r.get(k, ()))
    return v in r.get(k, ())

def classify(k, v, pinned):
    if k in DOMAINS:
        return covered_domain(pinned, k, v)
    if k in ('domain_regex_set', 'domain_wildcard_set'):
        return v in pinned.get(k, ())
    return False

def normalize_feed(name, r):
    if name in ('ai','proxy','google','googlefcm'):
        if 'geminiweb-pa.clients' in r['domain_keyword_set']:
            r['domain_set'].update(GEMINI)
        if 'alkalimakersuite-pa.clients6.google.com' in r['domain_keyword_set']:
            r['domain_set'].add('alkalimakersuite-pa.clients6.google.com')
        if r['domain_suffix_set'] & BAD_SUFFIX:
            r['domain_suffix_set'].difference_update(BAD_SUFFIX)
            r['domain_set'].add(MERGE_HOST)
        r['domain_regex_set'].discard(r'^chatgpt-async-webps-prod-\S+-\d+\.webpubsub\.azure\.com$')
        r['domain_wildcard_set'].discard('aws-external-anthropic.*.api.aws')
    else:
        r['domain_regex_set'].clear()
        r['domain_wildcard_set'].clear()
    r['domain_keyword_set'].clear()
    return r

def domain_only(r):
    out = empty()
    for k in DOMAINS:
        out[k].update(r[k])
    return out

def groups(results, h):
    return [n for n in ORDER if matches(results[n], h)]

def validate(results, p):
    for n, r in results.items():
        if r['domain_keyword_set']:
            raise ValueError(f'{n}: unbounded keyword rules')
        for k in DOMAINS:
            for h in r[k]:
                if not valid_dns(h):
                    raise ValueError(f'{n}: invalid DNS rule {h}')
    for n in ('chatgpt', 'claude'):
        for k in DOMAINS + ('domain_regex_set','domain_wildcard_set'):
            for v in results[n][k]:
                if not classify(k, v, p[n]):
                    raise ValueError(f'{n}: unapproved {k} {v}')
    if results['chatgpt']['domain_suffix_set'] & BAD_SUFFIX:
        raise ValueError('OpenAI CDN suffix broadened')
    for n, hs in p['requiredHosts'].items():
        for h in hs:
            if groups(results, h)[:1] != [n]:
                raise ValueError(f'{n}: missing or shadowed required host {h}: {groups(results, h)}')
    for n, hs in NEGATIVES.items():
        for h in hs:
            if matches(results[n], h):
                raise ValueError(f'{n}: false positive {h}')
    for h in NODE_HOSTS:
        if groups(results, h) != ['other']:
            raise ValueError(f'NodeVitals route changed: {h}')
    for h in GEMINI:
        if groups(results, h) != ['google']:
            raise ValueError(f'Gemini route changed: {h}')
    print('Strict routing and first-match validation passed')
