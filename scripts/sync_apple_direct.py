#!/usr/bin/env python3
"""Refresh the Apple China direct-rule mirror without changing other rules."""
from sync_egern import RULES, UPSTREAM, fetch, parse, count

SOURCE = UPSTREAM + 'apple-cn.yaml'
DEST = RULES / 'apple.cn.yaml'
HEADER = "# Apple 国内直连规则（上游镜像）\n# Source: QuixoticHeart/rule-set, ruleset branch, egern/apple-cn.yaml\n# License: GPL-3.0; see licenses/QuixoticHeart-GPL-3.0.txt\n# 自动同步；不与 apple.yaml 智能服务规则合并。\n"

def candidate(raw, previous):
    rules = parse(raw, 'Apple China upstream')
    allowed = {'domain_set', 'domain_suffix_set'}
    if any(values for key, values in rules.items() if key not in allowed):
        raise ValueError('Apple China: unsupported rule type')
    if count(rules) < 80:
        raise ValueError('Apple China: incomplete upstream')
    if previous and count(rules) < count(parse(previous, 'Apple China previous')) // 2:
        raise ValueError('Apple China: suspicious count reduction')
    if not {'apps.apple.com', 'apple.com.cn'} <= rules['domain_suffix_set']:
        raise ValueError('Apple China: missing required suffix')
    if 'api.smoot.apple.cn' not in rules['domain_set']:
        raise ValueError('Apple China: missing required host')
    result = HEADER + raw.rstrip() + '\n'
    if parse(result, 'Apple China mirror') != rules:
        raise ValueError('Apple China: round-trip mismatch')
    return result

def main():
    previous = DEST.read_text(encoding='utf-8')
    result = candidate(fetch(SOURCE), previous)
    if result != previous:
        tmp = DEST.with_suffix('.yaml.tmp')
        tmp.write_text(result, encoding='utf-8')
        tmp.replace(DEST)
    print('Apple China mirror validated:', count(parse(result, 'Apple China mirror')))

if __name__ == '__main__':
    main()
