#!/usr/bin/env python3
"""Fetch, validate and rebuild Egern rule sets; never execute upstream content."""
import argparse
import bisect
import hashlib
import ipaddress as ip
import json
import re
import time
import urllib.request
from pathlib import Path
import yaml
import routing_hardening as hardening

ROOT = Path(__file__).resolve().parents[1]
RULES = ROOT / 'Egern/Rules'
POLICY = json.loads((ROOT / 'scripts/egern-policy.json').read_text())
UPSTREAM = 'https://raw.githubusercontent.com/QuixoticHeart/rule-set/refs/heads/ruleset/egern/'
VOICE = 'https://openai.com/chatgpt-voice.json'
CLAUDE_IP = 'https://platform.claude.com/docs/en/api/ip-addresses.md'
GOOG = 'https://www.gstatic.com/ipranges/goog.json'
CLOUD = 'https://www.gstatic.com/ipranges/cloud.json'
GEMINI_WEB_KEYWORD = 'geminiweb-pa.clients'
GEMINI_WEB_HOSTS = ('geminiweb-pa.clients.google.com', 'geminiweb-pa.clients6.google.com')
KEYS = ('domain_set','domain_suffix_set','domain_keyword_set','domain_regex_set',
        'domain_wildcard_set','ip_cidr_set','ip_cidr6_set','asn_set','url_regex_set',
        'user_agent_set','geoip_set')
IPS = ('ip_cidr_set','ip_cidr6_set')
OTHER_LIMIT = 500
CACHE = {}
LABELS = {
 'chatgpt':'OpenAI / ChatGPT / Codex / Sora',
 'claude':'Anthropic / Claude / Claude Code / MCP',
 'google':'Google / Gemini / YouTube / Firebase / FCM',
 'other':'Other proxy services'
}
NOTES = {
 'chatgpt':'OpenAI network recommendations; QuixoticHeart AI; official Voice IP JSON',
 'claude':'Anthropic official inbound/outbound IP documentation (excludes phased-out IPs); QuixoticHeart AI',
 'google':'QuixoticHeart Google, FCM, AI; Google service IP ranges (goog.json minus cloud.json)',
 'other':'Curated services + QuixoticHeart AI domains; no general proxy list; Telegram CIDRs from core.telegram.org/resources/cidr.txt'
}

def fetch(url):
    if url in CACHE:
        return CACHE[url]
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={'User-Agent':'Egern-Rule-Sync/1.0','Cache-Control':'no-cache','Accept':'*/*'})
            with urllib.request.urlopen(req, timeout=45) as r:
                raw = r.read(10_000_001)
            if not 20 < len(raw) <= 10_000_000:
                raise ValueError('unexpected response length')
            s = raw.decode('utf-8-sig')
            if re.match(r'\s*<!doctype html',s,re.I):
                raise ValueError('unexpected HTML')
            CACHE[url] = s
            return s
        except Exception as exc:
            print(f'{url}: {exc}')
            if attempt == 2:
                raise
            time.sleep(2**attempt)

def empty():
    return {k:set() for k in KEYS}

class UniqueLoader(yaml.BaseLoader):
    pass

def unique_mapping(loader,node):
    out={}
    for key,val in node.value:
        k=loader.construct_object(key)
        if k in out:
            raise ValueError(f'duplicate YAML key: {k}')
        out[k]=loader.construct_object(val)
    return out
UniqueLoader.add_constructor(yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG,unique_mapping)

def parse(text,label):
    d=yaml.load(text,Loader=UniqueLoader)
    if not isinstance(d,dict):
        raise ValueError(f'{label}: expected mapping')
    out=empty()
    for k,vs in d.items():
        if k=='no_resolve':
            if str(vs).lower() not in ('true','false'):
                raise ValueError(f'{label}: invalid no_resolve')
            continue
        if k not in KEYS or not isinstance(vs,list):
            raise ValueError(f'{label}: unsupported or invalid section {k}')
        for v in vs:
            if not isinstance(v,str) or not v.strip() or '\n' in v or '\r' in v:
                raise ValueError(f'{label}: invalid rule in {k}')
            v=v.strip()
            if k in ('domain_set','domain_suffix_set','domain_keyword_set'):
                v=v.lower().rstrip('.')
            if k in ('domain_set','domain_suffix_set') and not hardening.valid_dns(v):
                raise ValueError(f'{label}: invalid domain {v}')
            if k in ('domain_regex_set','url_regex_set'):
                hardening.regex(v)
            if k in IPS:
                n=ip.ip_network(v,strict=False)
                if n.version != (4 if k==IPS[0] else 6) or n.prefixlen==0:
                    raise ValueError(f'{label}: unsafe or invalid CIDR {v}')
                v=str(n)
            out[k].add(v)
    return out

def count(r):
    return sum(map(len,r.values()))

def merge(*rules):
    out=empty()
    for r in rules:
        for k,vs in r.items():
            out[k].update(vs)
    return out

def pick(r,fn):
    return {k:{v for v in vs if fn(k,v)} for k,vs in r.items()}

def pin(name):
    return merge(POLICY[name])

def read(name):
    return parse((RULES/f'{name}.yaml').read_text(),name)

def source(name,minimum):
    r=parse(fetch(UPSTREAM+name+'.yaml'),name)
    if count(r)<minimum:
        raise ValueError(f'{name}: upstream incomplete')
    return hardening.normalize_feed(name,r)


def root(v,r):
    return v==r or v.endswith('.'+r)

def openai(k,v):
    return hardening.classify(k,v,POLICY['chatgpt'])

def anthropic(k,v):
    return hardening.classify(k,v,POLICY['claude'])

def google(k,v):
    return hardening.classify(k,v,POLICY['google'])


def ips(values):
    out=empty()
    for v in values:
        n=ip.ip_network(v,strict=False)
        if n.prefixlen==0:
            raise ValueError('unsafe default CIDR')
        out[IPS[n.version==6]].add(str(n))
    if not count(out):
        raise ValueError('empty IP ranges')
    return out

def voice(text):
    raw=json.dumps(json.loads(text))
    r=ips(re.findall(r'(?<![0-9a-fA-F:.])[0-9a-fA-F:.]+/\d{1,3}',raw))
    if count(r)<10:
        raise ValueError('voice IP feed unexpectedly short')
    return r

def claude_ip(text):
    """Read only active CIDR rows. Inbound and outbound sections can swap places."""
    sections = {}
    direction = None
    family = None
    collect = False
    fenced = False
    seen_retired = False
    for line in map(str.strip, text.splitlines()):
        if line.startswith('```'):
            if fenced and line != '```':
                raise ValueError('malformed Anthropic code fence')
            fenced = not fenced
            continue
        heading = re.fullmatch(r'(#{1,6})\s+(.+)', line) if not fenced else None
        if heading:
            level = len(heading[1])
            title = ' '.join(heading[2].lower().split())
            if level <= 2:
                direction = None
            family = None
            collect = False
            if level == 2 and title in ('inbound ip addresses', 'outbound ip addresses'):
                direction = title.split()[0]
                if direction in sections:
                    raise ValueError('duplicate Anthropic IP section')
                sections[direction] = set()
                collect = True
            elif level in (2, 3) and title in ('phased out ip addresses', 'phased-out ip addresses'):
                seen_retired = True
                direction = None
            elif direction and level == 3 and title in ('ipv4', 'ipv6'):
                family = int(title[-1])
                collect = True
            continue
        if not collect or not line:
            continue
        # Only address rows belong to the list. Prose also mentions other CIDRs.
        value = re.sub(r'^[-*]\s+', '', line).removeprefix('`').removesuffix('`')
        if not fenced and not re.match(r'^(?:[0-9]|[a-fA-F0-9]*:)', value):
            continue
        if not re.fullmatch(r'[a-fA-F0-9:.]+/\d+', value):
            raise ValueError(f'invalid Anthropic CIDR row: {line}')
        network = ip.ip_network(value)
        if not network.prefixlen or not network.is_global or (family and network.version != family):
            raise ValueError(f'unexpected Anthropic CIDR: {value}')
        sections[direction].add(network)
    if fenced or not seen_retired or set(sections) != {'inbound', 'outbound'}:
        raise ValueError('Anthropic IP document structure changed')
    if {n.version for n in sections['inbound']} != {4, 6} or not any(n.version == 4 for n in sections['outbound']):
        raise ValueError('missing Anthropic IP family or address list')
    return ips(sections['inbound'] | sections['outbound'])

def intervals(values,version):
    nets=(ip.ip_network(v) for v in values)
    items=sorted((int(n.network_address),int(n.broadcast_address)) for n in nets if n.version==version)
    out=[]
    for a,b in items:
        if out and a<=out[-1][1]+1:
            out[-1]=(out[-1][0],max(b,out[-1][1]))
        else:
            out.append((a,b))
    return out

def google_ip(goog,cloud):
    def values(s):
        data=json.loads(s)
        p=data['prefixes']
        if not isinstance(p,list) or len(p)<10:
            raise ValueError('Google IP feed unexpectedly short')
        return [x.get('ipv4Prefix') or x['ipv6Prefix'] for x in p]
    gv,cv=values(goog),values(cloud)
    result=empty()
    for version,key,addr in ((4,IPS[0],ip.IPv4Address),(6,IPS[1],ip.IPv6Address)):
        g,c=intervals(gv,version),intervals(cv,version)
        for a,b in g:
            for x,y in c:
                if y<a:
                    continue
                if x>b:
                    break
                if x>a:
                    result[key].update(str(n) for n in ip.summarize_address_range(addr(a),addr(x-1)))
                a=max(a,y+1)
                if a>b:
                    break
            if a<=b:
                result[key].update(str(n) for n in ip.summarize_address_range(addr(a),addr(b)))
    if not all(result[k] for k in IPS):
        raise ValueError('Google service IP calculation unexpectedly empty')
    return result

def owner_index(r):
    index={}
    for key,version in zip(IPS,(4,6)):
        ranges=intervals(r[key],version)
        index[key]=([a for a,b in ranges],ranges)
    return r,index

def covered(k,v,owners):
    r,index=owners
    if v in r[k]:
        return True
    if k.startswith('domain_'):
        return hardening.covered_domain(r,k,v)
    if k in IPS:
        n=ip.ip_network(v)
        starts,ranges=index[k]
        i=bisect.bisect_right(starts,int(n.network_address))-1
        return i>=0 and ranges[i][1]>=int(n.broadcast_address)
    return False

def china(k,v):
    if k in ('domain_set','domain_suffix_set'):
        return any(root(v,r) for r in POLICY['cnDomains'])
    return k=='domain_keyword_set' and v in POLICY['cnKeywords']

def other(ai,owners):
    """Use local selections and typed AI domains only, never a bulk proxy feed."""
    idx=owner_index(merge(*owners[:4]))
    apple_idx=owner_index(merge(*owners[4:]))
    pinned=pin('other')
    # Dynamic patterns, networks and naked TLDs are not accepted from AI feeds.
    typed = hardening.domain_only(ai)
    if any('.' not in v for k in hardening.DOMAINS for v in typed[k]):
        raise ValueError('AI feed contains an unscoped domain')
    return pick(merge(typed,pinned),lambda k,v:
                not china(k,v) and not covered(k,v,idx)
                and (v in pinned[k] or not covered(k,v,apple_idx)))


def suffix_covers(suffixes, value, include_self=True):
    parts = value.split('.')
    return any('.'.join(parts[i:]) in suffixes for i in range(0 if include_self else 1, len(parts)))

def compact(r, protected=None):
    """Remove only provably redundant intra-set domains and combine exact IP unions.
    Keep the explicitly pinned domain entries; do not change regex, keyword, or wildcard semantics.
    """
    protected = protected or empty()
    out = merge(r)
    suffixes = r['domain_suffix_set']
    out['domain_suffix_set'] = {
        v for v in suffixes
        if v in protected['domain_suffix_set'] or not suffix_covers(suffixes, v, False)
    }
    out['domain_set'] = {
        v for v in r['domain_set']
        if v in protected['domain_set'] or not suffix_covers(out['domain_suffix_set'], v)
    }
    for key, version in zip(IPS, (4, 6)):
        out[key] = {str(n) for n in ip.collapse_addresses(ip.ip_network(v) for v in r[key])}
        if any(ip.ip_network(v).prefixlen == 0 for v in out[key]):
            raise ValueError('unsafe default CIDR after compaction')
        if intervals(out[key], version) != intervals(r[key], version):
            raise ValueError('CIDR union changed during compaction')
    for key in ('domain_set', 'domain_suffix_set'):
        if not out[key] <= r[key]:
            raise ValueError('unexpected new domain during compaction')
        for value in r[key] - out[key]:
            if not suffix_covers(out['domain_suffix_set'], value):
                raise ValueError(f'domain coverage lost: {key} {value}')
    for key in set(KEYS) - set(IPS) - {'domain_set', 'domain_suffix_set'}:
        if out[key] != r[key]:
            raise ValueError(f'unexpected compaction of {key}')
    return out

def domain_match(r, host):
    return hardening.matches(r,host)


def validate_other(r):
    if count(r) > OTHER_LIMIT:
        raise ValueError(f'Other exceeds {OTHER_LIMIT} rules; review sources before publishing')
    if any(r[k] for k in KEYS if k not in hardening.DOMAINS + IPS):
        raise ValueError('Other permits only exact domains, suffixes and approved CIDRs')
    if any('.' not in v for k in hardening.DOMAINS for v in r[k]):
        raise ValueError('Other contains an unscoped domain')
    if r['domain_suffix_set'] & {'amazonaws.com','cloudflare.com','fastly-edge.com',
                                  'azure.com','api.aws','googleapis.com','apple.com',
                                  'core.windows.net','cloudfront.net','co.uk','com.cn'}:
        raise ValueError('Other contains a broad shared service suffix')
    for host in POLICY['requiredHosts']['apple']:
        if domain_match(r, host):
            raise ValueError(f'Other must not capture Apple host {host}')
    pinned = pin('other')
    for k, version in zip(IPS,(4,6)):
        if intervals(r[k],version) != intervals(pinned[k],version):
            raise ValueError(f'Other contains unapproved {k} ranges')


def verify_voice(r, official):
    """Never enlarge a network just to save rows. Check both address families."""
    for k, version in zip(IPS, (4, 6)):
        if intervals(r[k],version) != intervals(official[k],version):
            raise ValueError(f'ChatGPT {k} differs from OpenAI Voice')
        if r[k]:
            size = sum(b-a+1 for a,b in intervals(r[k],version))
            print('OpenAI Voice verified:', k, len(r[k]), 'CIDRs covering', size, 'addresses')


def validate_required(results):
    """Protect official Claude/Claude Code hosts and shared dependency routing."""
    missing = [(name, host) for name, hosts in POLICY['requiredHosts'].items()
               for host in hosts if not domain_match(results[name], host)]
    if missing:
        raise ValueError(f'required domain coverage missing: {missing}')
    for name in ('google', 'other'):
        if GEMINI_WEB_KEYWORD in results[name]['domain_keyword_set']:
            raise ValueError(f'{name}: unbounded Gemini Web keyword')
    for host in GEMINI_WEB_HOSTS:
        if not domain_match(results['google'], host) or domain_match(results['other'], host):
            raise ValueError(f'Gemini Web host ownership changed: {host}')
    validate_other(results['other'])
    for name in LABELS:
        published = results[name]
        pinned = pin(name)
        for key in hardening.DOMAINS:
            for value in pinned[key]:
                # A parent suffix can replace a pin, but an exact name cannot replace a suffix.
                if value not in published[key] and not suffix_covers(published['domain_suffix_set'], value):
                    raise ValueError(f'{name}: lost pinned {key}: {value}')
    hardening.validate(results,POLICY)
    print('Required host coverage passed:', sum(map(len, POLICY['requiredHosts'].values())))

def guard(name,r,old):
    optimized = compact(r)
    previous = compact(old)
    if count(optimized)<max(5,count(previous)//2):
        raise ValueError(f'{name}: suspicious compacted rule count {count(previous)} -> {count(optimized)}')
    print(f'{name}: equivalence-checked compaction {count(r)} -> {count(optimized)}')
    return optimized

def legacy_google_snapshot():
    """Allow the one-time migration only from the verified pre-migration Git blob."""
    raw = (RULES/'google.yaml').read_bytes()
    digest = hashlib.sha1(f'blob {len(raw)}\0'.encode('ascii')+raw).hexdigest()
    return digest == 'b1ecef9fea088e7931e5a258fcd4cd2fdccd57b3'

def guard_google(r, old, official):
    """Validate official IP source migration separately from unrelated rule-count loss."""
    optimized = compact(r)
    previous = compact(old)
    migration = legacy_google_snapshot()
    for key, version in zip(IPS, (4,6)):
        if not official[key] or intervals(optimized[key],version)!=intervals(official[key],version):
            raise ValueError(f'google: {key} does not match the official IP union')
        if not migration and len(optimized[key]) < max(1,len(previous[key])//2):
            raise ValueError(f'google: suspicious {key} count {len(previous[key])} -> {len(optimized[key])}')
    before = count(hardening.domain_only(previous))
    after = count(hardening.domain_only(optimized))
    if after < max(5,before//2):
        raise ValueError(f'google: suspicious domain count {before} -> {after}')
    if migration:
        print('google: verified one-time official IP source migration',
              {k:(len(previous[k]),len(optimized[k])) for k in IPS})
    elif count(optimized)<max(5,count(previous)//2):
        raise ValueError(f'google: suspicious compacted rule count {count(previous)} -> {count(optimized)}')
    print(f'google: equivalence-checked compaction {count(r)} -> {count(optimized)}')
    return optimized

def render(name,r):
    # JSON strings are valid YAML scalars, including quoted IPv6 and regex.
    lines=['# '+LABELS[name]+' routing rules for Egern','# '+NOTES[name],
           '# Dedicated categories must precede Other.','no_resolve: true']
    for k in KEYS:
        if r[k]:
            lines+=['',k+':']+['- '+json.dumps(v,ensure_ascii=False) for v in sorted(r[k])]
    text='\n'.join(lines)+'\n'
    if parse(text,name)!=r:
        raise ValueError(f'{name}: serialization round-trip mismatch')
    return text

def test():
    a=parse('no_resolve: true\ndomain_suffix_set:\n- example.com\nip_cidr_set:\n- 10.0.0.0/8\n','test')
    idx=owner_index(a)
    assert covered('domain_set','x.example.com',idx)
    assert not covered('domain_set','notexample.com',idx)
    assert covered('ip_cidr_set','10.1.0.0/16',idx)
    assert not covered('ip_cidr_set','10.0.0.0/7',idx)
    assert count(claude_ip('## Inbound IP addresses\n160.79.104.0/23\n2607:6bc0::/48\n## Outbound IP addresses\n160.79.104.0/21\n### Phased out IP addresses\n34.162.46.92/32'))==3
    try:
        parse('domain_set:\n- a.com\ndomain_set:\n- b.com','bad')
    except ValueError:
        pass
    else:
        raise AssertionError('duplicate mapping accepted')
    assert parse(render('chatgpt',a),'test')==a
    redundant = parse('domain_set:\n- api.example.com\n- keep.example.com\n- fakeexample.com\ndomain_suffix_set:\n- example.com\n- child.example.com\nip_cidr_set:\n- 10.0.0.0/25\n- 10.0.0.128/25\n- 10.0.0.0/26\nip_cidr6_set:\n- "2001:db8::/65"\n- "2001:db8:0:0:8000::/65"\n', 'compact')
    protected = empty()
    protected['domain_set'].add('keep.example.com')
    c = compact(redundant, protected)
    assert c['domain_set'] == {'keep.example.com', 'fakeexample.com'}
    assert c['domain_suffix_set'] == {'example.com'}
    assert c['ip_cidr_set'] == {'10.0.0.0/24'}
    assert c['ip_cidr6_set'] == {'2001:db8::/64'}
    assert compact(c, protected) == c
    assert domain_match(c, 'api.example.com')
    assert not domain_match(c, 'notexample.com')
    print('Self-tests passed')

def main():
    p=argparse.ArgumentParser()
    p.add_argument('target',choices=('all','chatgpt','claude','google','other','test'))
    args=p.parse_args()
    test()
    names=('chatgpt','claude','google','other','apple')
    old={k:read(k) for k in names}
    if args.target=='test':
        validate_required(old)
        return
    target=args.target
    result={k:old[k] for k in names}
    ai=source('ai',30)
    if target in ('all','chatgpt'):
        official_voice=voice(fetch(VOICE))
        result['chatgpt']=guard('chatgpt',merge(pin('chatgpt'),pick(ai,openai),official_voice),old['chatgpt'])
        verify_voice(result['chatgpt'], official_voice)
    if target in ('all','claude'):
        result['claude']=guard('claude',merge(pin('claude'),pick(ai,anthropic),claude_ip(fetch(CLAUDE_IP))),old['claude'])
    if target in ('all','google'):
        official_google=google_ip(fetch(GOOG),fetch(CLOUD))
        result['google']=guard_google(merge(hardening.domain_only(source('google',100)),hardening.domain_only(source('googlefcm',10)),pick(ai,google),pin('google'),official_google),old['google'],official_google)
        result['google']['domain_set'].discard('claude.googleapis.com')
        result['google']['domain_suffix_set'].discard('claude.googleapis.com')
    apple=[source(x,5) for x in ('apple','apple-cn','apple-proxy','apple-tv','apns')]
    owners=[result[x] for x in ('chatgpt','claude','google','apple')]+apple
    result['other']=guard('other',other(ai,owners),old['other'])
    selected=('chatgpt','claude','google','other') if target=='all' else ('other',) if target=='other' else (target,'other')
    # Fully validate all selected outputs before changing any tracked file.
    validate_required(result)
    texts={k:render(k,result[k]) for k in selected}
    for k,s in texts.items():
        dest=RULES/f'{k}.yaml'
        tmp=dest.with_suffix('.yaml.tmp')
        tmp.write_text(s,encoding='utf-8')
        tmp.replace(dest)
        print(k,{section:len(v) for section,v in result[k].items() if v})

if __name__=='__main__':
    main()
