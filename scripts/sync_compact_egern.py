#!/usr/bin/env python3
"""Retain AI routing and curate ordinary sites. Also refresh the legacy compact Google file."""
import argparse
import ipaddress
import json
import re
import tempfile
from pathlib import Path

import yaml

import sync_egern as sync


POLICY = sync.ROOT / "scripts/compact-egern-domains.json"
CANDIDATES = sync.ROOT / "scripts/compact-common-candidates.txt"
COMMON_COUNT = 2222
DOH_HOSTS = {"cloudflare-dns.com", "dns.google", "dns.alidns.com", "doh.pub"}
OUTPUT = sync.RULES / "Compact"
TELEGRAM = "https://core.telegram.org/resources/cidr.txt"
PURVIEW = "https://learn.microsoft.com/en-us/purview/ai-microsoft-purview-supported-sites?accept=text/markdown"
PSL = "https://publicsuffix.org/list/public_suffix_list.dat"
DOMAIN_KEYS = ("domain_set", "domain_suffix_set", "domain_regex_set")
AI_KEYS = DOMAIN_KEYS + ("domain_wildcard_set",) + sync.IPS
# A wildcard for an entire public or shared hosting suffix is not an AI site.
PLATFORM_SUFFIXES = {
    "appspot.com", "azurewebsites.net", "blogspot.com", "cloudfront.net", "firebaseapp.com",
    "github.io", "gitlab.io", "herokuapp.com", "netlify.app", "onrender.com", "pages.dev",
    "s3.amazonaws.com", "vercel.app", "web.app", "workers.dev",
}
NON_PUBLIC = tuple(map(ipaddress.ip_network, (
    "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16",
    "172.16.0.0/12", "192.0.0.0/24", "192.0.2.0/24", "192.168.0.0/16",
    "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "224.0.0.0/4", "240.0.0.0/4",
    "2001:db8::/32", "3fff::/20",
)))


def unique_mapping(pairs):
    data = dict(pairs)
    if len(data) != len(pairs):
        raise ValueError("duplicate compact policy key")
    return data


def curated_rules(raw):
    if not isinstance(raw, dict) or set(raw) - set(DOMAIN_KEYS):
        raise ValueError("unsupported curated Other policy field")
    rules = sync.parse(json.dumps(raw), "curated Other")
    for key, values in raw.items():
        if len(rules[key]) != len(values):
            raise ValueError(f"duplicate curated {key} entry")
    if not rules["domain_set"] and not rules["domain_suffix_set"]:
        raise ValueError("empty curated Other policy")
    return rules


def read_network(value):
    if not isinstance(value, str) or "/" not in value:
        raise ValueError(f"expected a CIDR: {value}")
    net = ipaddress.ip_network(value)
    if not net.network_address.is_global or not net.broadcast_address.is_global or net.is_multicast:
        raise ValueError(f"non-public range: {net}")
    if net.version == 6 and not net.subnet_of(ipaddress.ip_network("2000::/3")):
        raise ValueError(f"not a global unicast range: {net}")
    if any(net.version == block.version and net.overlaps(block) for block in NON_PUBLIC):
        raise ValueError(f"range includes non-public addresses: {net}")
    return net


def add_networks(rules, group, networks):
    networks = list(networks)
    if len(set(networks)) != len(networks):
        raise ValueError(f"{group}: duplicate CIDR")
    for version, key in zip((4, 6), sync.IPS):
        family = sorted(n for n in networks if n.version == version)
        if not family:
            raise ValueError(f"{group}: unexpectedly short {key} prefix list")
        if any(a.overlaps(b) for a, b in zip(family, family[1:])):
            raise ValueError(f"{group}: overlapping {key} prefixes")
        rules[key].update(map(str, family))


def select_ai_rules(ai, full_other, primary, apple):
    """Keep typed source rules, including rules subsumed by a broader published Other rule."""
    if any(values for key, values in ai.items() if key not in AI_KEYS):
        raise ValueError("unexpected rule type in normalized AI feed")
    if not sync.count(ai):
        raise ValueError("empty AI feed")
    primary_index = sync.owner_index(sync.merge(*primary))
    other_index = sync.owner_index(full_other)
    classified = sync.other(sync.empty(), ai, primary + apple)
    # sync.other also adds all mixed manual pins. Project onto AI entries only;
    # hand-picked AI dependencies are supplied separately by the local policy.
    return sync.pick(ai, lambda key, value: value in classified[key] or (
        not sync.china(key, value)
        and not sync.covered(key, value, primary_index)
        and sync.covered(key, value, other_index)
    ))


def parse_public_suffixes(text):
    """Index exact, wildcard and exception rules, including private hosting platforms."""
    if "// ===END PRIVATE DOMAINS===" not in text or "// ===END ICANN DOMAINS===" not in text:
        raise ValueError("incomplete public suffix list")
    exact, wildcards, exceptions = set(), set(), set()
    for line in text.splitlines():
        value = line.partition("//")[0].strip()
        if not value:
            continue
        target = exceptions if value.startswith("!") else wildcards if value.startswith("*.") else exact
        host = value.removeprefix("!").removeprefix("*.").lower().encode("idna").decode("ascii")
        if not sync.hardening.valid_dns(host):
            raise ValueError(f"invalid public suffix rule: {value}")
        target.add(host)
    if not {"com", "co.uk", "github.io"} <= exact or not wildcards or not exceptions:
        raise ValueError("unrecognized public suffix list")
    return exact, wildcards, exceptions


def is_public_suffix(host, suffixes):
    exact, wildcards, exceptions = suffixes
    labels = host.split(".")
    if len(labels) == 1:
        return True
    # Any matching exception shortens the effective public suffix below this host.
    if any(".".join(labels[i:]) in exceptions for i in range(len(labels))):
        return False
    return host in exact or ".".join(labels[1:]) in wildcards


def purview_sites(text, suffixes):
    """Read Purview's AI-site classification. URL paths are not hostname rules."""
    doc = text.replace("\r\n", "\n")
    sections = re.split(r"(?m)^## Supported AI sites[ \t]*$", doc)
    if len(sections) != 2:
        raise ValueError("missing or repeated Purview supported sites section")
    section = re.split(r"(?m)^#{1,2} +", sections[1], maxsplit=1)[0]
    blocks = re.findall(r"(?ms)^\x60{3}(?:text)?[ \t]*\n(.*?)^\x60{3}[ \t]*$", section)
    if len(blocks) != 1:
        raise ValueError("unexpected Purview supported sites code block")
    domains = set()
    for line in blocks[0].splitlines():
        entry = line.strip()
        if not entry or "/" in entry:
            continue
        host = entry.removeprefix("*.")
        if not entry.startswith("*.") or not sync.hardening.valid_dns(host):
            raise ValueError(f"unexpected Purview site: {entry}")
        # Keep the full hostname after '*.', including all tenant/service labels.
        if is_public_suffix(host, suffixes) or host in PLATFORM_SUFFIXES:
            continue
        domains.add(host)
    if len(domains) < 500 or not {"claude.ai", "perplexity.ai", "grok.com"} <= domains:
        raise ValueError("incomplete or unrecognized Purview AI sites list")
    return sync.merge({"domain_suffix_set": domains})


def load_ai_rules():
    primary = [sync.read(group) for group in ("chatgpt", "claude", "google", "apple")]
    apple = [sync.source(source, 5) for source in ("apple", "apple-cn", "apple-proxy", "apple-tv", "apns")]
    suffixes = parse_public_suffixes(sync.fetch(PSL))
    ai = sync.merge(sync.source("ai", 30), purview_sites(sync.fetch(PURVIEW), suffixes))
    return select_ai_rules(ai, sync.read("other"), primary, apple)


def build(policy, google_snapshot, telegram_text, output, ai_rules):
    if set(policy) != {"other"}:
        raise ValueError("expected a curated Other policy")
    google = yaml.load(google_snapshot, Loader=sync.UniqueLoader)
    if not isinstance(google, dict) or any(not isinstance(google.get(key), list) for key in sync.IPS):
        raise ValueError("Google snapshot has no usable IPv4/IPv6 lists")
    google_networks = []
    for version, key in zip((4, 6), sync.IPS):
        family = [read_network(value) for value in google[key]]
        if any(n.version != version for n in family):
            raise ValueError(f"wrong address family in Google {key}")
        google_networks.extend(family)
    telegram_networks = [read_network(s.strip()) for s in telegram_text.splitlines() if s.strip()]
    for first in google_networks:
        if any(first.version == other.version and first.overlaps(other) for other in telegram_networks):
            raise ValueError(f"Google and Telegram share a candidate network: {first}")

    google_rules = sync.parse(google_snapshot, "full Google")
    add_networks(sync.empty(), "google", google_networks)
    other = curated_rules(policy["other"])
    add_networks(other, "Telegram", telegram_networks)
    for version, key in zip((4, 6), sync.IPS):
        if any(read_network(v).version != version for v in ai_rules[key]):
            raise ValueError(f"wrong address family in AI {key}")
    other = sync.merge(other, ai_rules)
    for group, rules in (("google", google_rules), ("other", other)):
        path = output / f"{group}.yaml"
        previous = sync.parse(path.read_text(encoding="utf-8"), group) if path.exists() else sync.empty()
        for key in sync.IPS:
            # Previous Other includes AI IPs as well as Telegram.
            if len(rules[key]) * 2 < len(previous[key]):
                raise ValueError(f"{group}: unexpectedly short {key} prefix list")
        if sync.count(rules) * 2 < sync.count(previous):
            raise ValueError(f"{group}: unexpectedly short combined rule list")
    body = {"no_resolve": True, **{k: sorted(other[k]) for k in AI_KEYS if other[k]}}
    comments = (
        f"# AI routing rules: {sync.UPSTREAM}ai.yaml\n"
        f"# AI site classification (Microsoft Purview): {PURVIEW}\n"
        f"# Telegram network ranges: {TELEGRAM}\n"
    )
    text = comments + yaml.safe_dump(body, allow_unicode=True, sort_keys=False, width=160)
    if sync.parse(text, "Other") != other:
        raise ValueError("generated Other YAML failed its round-trip")
    return {output / "google.yaml": google_snapshot, output / "other.yaml": text}


def common_rule_set(candidates, owners, suffixes):
    """Take the highest ranked registrable domains outside the protected domain trees."""
    reserved = owners["domain_set"] | owners["domain_suffix_set"]
    # A candidate also cannot be broad enough to take ownership of an existing
    # named tenant, such as a service-specific hostname on a shared CDN.
    tails = set(reserved)
    for pattern in owners["domain_wildcard_set"]:
        tail = re.search(r"(?:^|\.)([a-z0-9-]+(?:\.[a-z0-9-]+)*)$", pattern)
        if not tail:
            raise ValueError(f"cannot determine wildcard hostname suffix: {pattern}")
        tails.add(tail[1])
    for pattern in owners["domain_regex_set"]:
        tail = re.search(r"((?:\\\.[a-z0-9-]+)+)\$$", pattern)
        if not tail:
            raise ValueError(f"cannot determine regex hostname suffix: {pattern}")
        tails.add(tail[1].replace("\\.", ".").lstrip("."))
    protected_parents = set()
    for host in tails:
        labels = host.split(".")
        protected_parents.update(".".join(labels[i:]) for i in range(len(labels)))

    selected = []
    seen = set()
    for line in candidates.splitlines():
        host = line.partition("#")[0].strip().lower()
        if not host or host in seen:
            continue
        if not sync.hardening.valid_dns(host):
            raise ValueError(f"invalid ranked candidate: {host}")
        seen.add(host)
        parent = host.partition(".")[2]
        # Recheck the current public suffix list: ranked inputs may age into a
        # public suffix or cease to be an independent registrable domain.
        if is_public_suffix(host, suffixes) or not is_public_suffix(parent, suffixes):
            continue
        if host in protected_parents or sync.hardening.matches(owners, host):
            continue
        selected.append(host)
        if len(selected) == COMMON_COUNT:
            break
    if len(selected) != COMMON_COUNT:
        raise ValueError(f"only {len(selected)} of {COMMON_COUNT} independent common sites available")
    comments = (
        "# Common sites in Tranco 8PNVV rank order: https://tranco-list.eu/list/8PNVV\n"
        f"# Registrable domains checked against {PSL} (ICANN and PRIVATE).\n"
        "# Excludes mainland domains, AI and dedicated services, and their parent domains.\n"
    )
    return comments + yaml.safe_dump({"no_resolve": True, "domain_suffix_set": selected}, sort_keys=False)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="validate inputs and outputs without writing")
    args = parser.parse_args()
    policy = json.loads(POLICY.read_text(encoding="utf-8"), object_pairs_hook=unique_mapping)
    results = build(policy, (sync.RULES / "google.yaml").read_text(encoding="utf-8"),
                    sync.fetch(TELEGRAM), OUTPUT, load_ai_rules())
    primary = [sync.read(group) for group in ("chatgpt", "claude", "google", "apple")]
    other = sync.parse(results[OUTPUT / "other.yaml"], "generated Other")
    owners = sync.merge(*primary, other, sync.source("cn", 1000), {"domain_set": DOH_HOSTS})
    results[OUTPUT / "common.yaml"] = common_rule_set(
        CANDIDATES.read_text(encoding="utf-8"), owners, parse_public_suffixes(sync.fetch(PSL)))
    if not args.check:
        OUTPUT.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=OUTPUT) as stage:
            for path, text in results.items():
                (Path(stage) / path.name).write_bytes(text.encode())
            for path in results:
                (Path(stage) / path.name).replace(path)
    print("Validated compact rule sets:", ", ".join(path.name for path in results))


if __name__ == "__main__":
    main()
