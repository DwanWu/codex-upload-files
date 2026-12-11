#!/usr/bin/env python3
"""Build the compact Google and Other rule sets from curated domains and public IP feeds."""
import argparse
import ipaddress
import json
import tempfile
from pathlib import Path

import yaml

import sync_egern as sync


POLICY = sync.ROOT / "scripts/compact-egern-domains.json"
OUTPUT = sync.RULES / "Compact"
TELEGRAM = "https://core.telegram.org/resources/cidr.txt"
DOMAIN_KEYS = ("domain_set", "domain_suffix_set", "domain_regex_set")
# Later updates compare each address family with the last published snapshot.
GROUPS = ("google", "other")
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


def domain_rules(policy, group):
    raw = policy[group]
    if not isinstance(raw, dict) or set(raw) - set(DOMAIN_KEYS):
        raise ValueError(f"{group}: unsupported compact policy field")
    rules = sync.parse(json.dumps(raw), group)
    for key, values in raw.items():
        if len(rules[key]) != len(values):
            raise ValueError(f"{group}: duplicate {key} entry")
    if not rules["domain_set"] and not rules["domain_suffix_set"]:
        raise ValueError(f"{group}: empty domain policy")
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


def add_networks(rules, group, networks, previous):
    networks = list(networks)
    if len(set(networks)) != len(networks):
        raise ValueError(f"{group}: duplicate CIDR")
    for version, key in zip((4, 6), sync.IPS):
        family = sorted(n for n in networks if n.version == version)
        if not family or len(family) * 2 < len(previous[key]):
            raise ValueError(f"{group}: unexpectedly short {key} prefix list")
        if any(a.overlaps(b) for a, b in zip(family, family[1:])):
            raise ValueError(f"{group}: overlapping {key} prefixes")
        rules[key].update(map(str, family))


def build(policy, google_snapshot, telegram_text, output):
    if set(policy) != set(GROUPS):
        raise ValueError("expected compact policies named google and other")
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

    results = {}
    for group, networks in (("google", google_networks), ("other", telegram_networks)):
        rules = domain_rules(policy, group)
        path = output / f"{group}.yaml"
        previous = sync.parse(path.read_text(encoding="utf-8"), group) if path.exists() else sync.empty()
        add_networks(rules, group, networks, previous)
        body = {"no_resolve": True, **{k: sorted(rules[k]) for k in DOMAIN_KEYS + sync.IPS if rules[k]}}
        text = yaml.safe_dump(body, allow_unicode=True, sort_keys=False, width=160)
        if sync.parse(text, group) != rules:
            raise ValueError(f"{group}: generated YAML failed its round-trip")
        results[path] = text
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="validate inputs and outputs without writing")
    args = parser.parse_args()
    policy = json.loads(POLICY.read_text(encoding="utf-8"), object_pairs_hook=unique_mapping)
    results = build(policy, (sync.RULES / "google.yaml").read_text(encoding="utf-8"),
                    sync.fetch(TELEGRAM), OUTPUT)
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
