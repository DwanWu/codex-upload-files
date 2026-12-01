import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// Country regressions for both investigation candidates. All HTTP calls below
// are fixtures. The recorded ipapi.is response is a server-side lookup of a
// supplied IPv4, NOT a request sent through the user's selected Egern node.
const variants = [];
for (const [name, path] of [['main-logic candidate', '../NodeVitals.js'], ['parallel candidate', './NodeVitals.js']]) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  variants.push({name, run: (await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))).default});
}

const IP = '8.8.4.4';
const OTHER = '1.0.0.1';
const RECORDED_IP = '71.172.120.219';
const HOST = {
  pure: 'my.ippure.com', ipify: 'api.ipify.org', haz: 'ipv4.icanhazip.com',
  ipinfo: 'v4.api.ipinfo.io', query: 'api.ipquery.io', net: 'api.ipapi.is', alt: 'ipure.dev'
};

// Exact data payload from nodevitals-geo-evidence/ipapi.is.json, HTTP 200,
// https://api.ipapi.is/?q=71.172.120.219, collected during the 2026-12-01
// investigation. Its top-level country field has no location object.
const recordedIpapi = {
  ip: '71.172.120.219',
  hostname: 'pool-71-172-120-219.nwrknj.fios.verizon.net',
  is_bogon: false,
  company: 'Verizon Business',
  asn: 'AS701 Verizon Business',
  city: 'New Brunswick',
  region: 'New Jersey',
  country: 'United States',
  lat: 40.48622,
  lon: -74.45182,
  timezone: 'America/New_York',
  docs: 'https://ipapi.is/free-tier.html?ref=api'
};

const basePrimary = (ip = IP) => ({ip, fraudScore: 0, isResidential: true});
const baseQuery = (ip = IP) => ({ip, risk: {risk_score: 0, is_datacenter: false}});
const freshReport = ({ip = IP, geo = {country: 'US'}, ...overrides} = {}) => ({
  checked_at: new Date().toISOString(),
  data: {ip, stale: false, scenarioApplicable: true, usageType: 'residential', risk: {purity: 91}, geo, ...overrides}
});

function response(body) {
  let consumed = false;
  return {status: 200, text: async () => {
    assert.equal(consumed, false, 'A response body must be consumed only once');
    consumed = true;
    return typeof body === 'string' ? body : JSON.stringify(body);
  }};
}

function flatten(tree) {
  const values = [];
  const visit = node => {
    if (node.type === 'text') values.push(node.text);
    for (const child of node.children || []) visit(child);
  };
  visit(tree);
  return values;
}

async function render(variant, scenario = {}) {
  const ip = scenario.ip || IP;
  const calls = [], logs = [];
  let envReads = 0;
  const pick = (key, fallback) => Object.hasOwn(scenario, key) ? scenario[key] : fallback;
  const ctx = {
    app: {version: 'country-regression'}, script: {name: 'country-regression'},
    widgetFamily: 'systemMedium', device: {ipv4: {address: '192.168.31.151'}},
    lookupIP: address => {assert.equal(address, ip, 'Local lookup must use the current exit'); return scenario.local || {};},
    http: {get: async (url, options) => {
      const host = new URL(url).hostname;
      calls.push({host, url, options});
      let body;
      if (host === HOST.pure) body = pick('p', basePrimary(ip));
      else if (host === HOST.ipify) body = {ip};
      else if (host === HOST.haz || host === HOST.ipinfo) body = ip;
      else if (host === HOST.query) body = pick('q', baseQuery(ip));
      else if (host === HOST.net) body = pick('n', {});
      else if (host === HOST.alt) body = pick('alt', {});
      else throw new Error('Unexpected country endpoint: ' + url);
      if (body instanceof Error) throw body;
      return response(body);
    }}
  };
  // Old policy/country variables must not influence the geographic repair.
  Object.defineProperty(ctx, 'env', {get() {envReads++; throw new Error('Historical env must not be read');}});
  const originalLog = console.log;
  console.log = (...args) => logs.push(args.join(' '));
  let tree;
  try {tree = await variant.run(ctx);} finally {console.log = originalLog;}
  assert.equal(envReads, 0, 'Country repair must not consult or mutate old env settings');
  const values = flatten(tree);
  assert.equal(tree.type, 'widget');
  assert.equal(tree.children.length, 3, 'Keep the existing header/cards/footer layout');
  assert.equal(values.length, 12, 'Do not add diagnostic UI text');
  for (const label of ['节点体检', '纯度', '属性', '风险', '内网 IP', '出口 IP']) assert.ok(values.includes(label));
  assert.ok(!values.some(value => /备用|参考/.test(value)));
  for (const call of calls) {
    assert.ok(!Object.hasOwn(call.options, 'policy'), 'Country lookup must not bind a policy');
    assert.ok(!Object.hasOwn(call.options, 'policyDescriptor'), 'Country lookup must not bind a node');
    if ([HOST.query, HOST.net, HOST.alt].includes(call.host)) assert.ok(call.url.includes(ip), 'Metadata request must target this run\'s IPv4');
  }
  const after = label => values[values.indexOf(label) + 1];
  return {values, calls, logs, country: values[1], purity: after('纯度'), property: after('属性'), risk: after('风险'), exit: after('出口 IP')};
}

function unchangedPrimary(result, country, ip = IP) {
  assert.equal(result.country, country);
  assert.equal(result.purity, '100');
  assert.equal(result.property, '住宅');
  assert.equal(result.risk, '低');
  assert.equal(result.exit, ip);
}

const tests = [];
const test = (name, run) => tests.push({name, run});

for (const variant of variants) {
  const add = (name, run) => test(variant.name + ': ' + name, run);

  add('country codes and observed country names normalize consistently', async () => {
    for (const [country, aliases] of [
      ['美国', ['US', 'USA', 'United States', 'United States of America', '美国', ' usa ']],
      ['日本', ['JP', 'Japan', '日本']],
      ['英国', ['GB', 'UK', 'United Kingdom', '英国']],
      ['中国香港', ['HK', 'Hong Kong']],
      ['中国澳门', ['MO', 'Macau']],
      ['Czechia', ['CZ', 'Czech Republic']],
      ['Namibia', ['NA', 'Namibia']]
    ]) {
      for (const value of aliases) {
        const result = await render(variant, {p: {...basePrimary(), countryCode: value}});
        unchangedPrimary(result, country);
      }
    }
  });

  add('invalid primary placeholders cannot block a later valid country', async () => {
    for (const value of ['', '   ', 'unknown', 'UNKNOWN', 'N/A', 'N.A.', 'n.a.', 'ZZ', '--', null]) {
      const result = await render(variant, {
        p: {...basePrimary(), countryCode: value},
        q: {...baseQuery(), location: {country_code: 'JP'}}
      });
      unchangedPrimary(result, '日本');
    }
  });

  add('recorded anonymous ipapi payload fills missing country while preserving score 100', async () => {
    // IPPure and its fraudScore=0 are synthetic; ipapi below is recorded data.
    // This isolates the screenshot's missing-country path without claiming a
    // fresh score response or an end-to-end test through the user's node.
    const result = await render(variant, {
      ip: RECORDED_IP,
      p: basePrimary(RECORDED_IP),
      q: new Error('HTTP error! status: 400, body: Error'),
      n: recordedIpapi
    });
    unchangedPrimary(result, '美国', RECORDED_IP);
    assert.equal(result.calls.filter(call => call.host === HOST.net).length, 1, 'Country absence must trigger the geographic fallback');
    assert.equal(result.calls.filter(call => call.host === HOST.alt).length, 0, 'Missing country alone must not trigger a scoring lookup');
  });

  add('valid primary country name remains usable and does not request alternate scoring', async () => {
    const result = await render(variant, {p: {...basePrimary(), country: 'United Kingdom'}});
    unchangedPrimary(result, '英国');
    assert.ok(!result.calls.some(call => call.host === HOST.alt));
    if (variant.name === 'main-logic candidate') assert.ok(!result.calls.some(call => call.host === HOST.net), 'Do not add a geographic request when the country is already valid');
  });

  add('invalid country code falls through to another field in the same response', async () => {
    const result = await render(variant, {p: {...basePrimary(), countryCode: 'unknown', country: 'Japan'}});
    unchangedPrimary(result, '日本');
  });

  add('IPQuery country name remains a usable fallback', async () => {
    const result = await render(variant, {q: {...baseQuery(), location: {country: 'United Kingdom'}}});
    unchangedPrimary(result, '英国');
  });

  add('existing nested ipapi country code remains supported', async () => {
    const result = await render(variant, {n: {ip: IP, location: {country_code: 'JP'}}});
    unchangedPrimary(result, '日本');
  });

  add('mismatched IPQuery country is skipped in favor of a matching ipapi country', async () => {
    const result = await render(variant, {
      q: {ip: OTHER, location: {country_code: 'US'}},
      n: {ip: IP, country: 'Japan'}
    });
    unchangedPrimary(result, '日本');
  });

  add('mismatched ipapi data cannot invent the country', async () => {
    const result = await render(variant, {n: {ip: OTHER, country: 'United States'}});
    unchangedPrimary(result, '未知');
  });

  add('accepted report geo.country supplies country without changing its score', async () => {
    const result = await render(variant, {p: {ip: IP}, alt: freshReport()});
    assert.equal(result.country, '美国');
    assert.equal(result.purity, '91');
    assert.equal(result.property, '住宅');
    assert.equal(result.risk, '低');
  });

  add('accepted report geo.countryName survives an invalid geo.country placeholder', async () => {
    const result = await render(variant, {p: {ip: IP}, alt: freshReport({geo: {country: 'unknown', countryName: 'Japan'}})});
    assert.equal(result.country, '日本');
    assert.equal(result.purity, '91');
  });

  add('wrong-IP, stale and inapplicable reports contribute neither country nor purity', async () => {
    for (const overrides of [{ip: OTHER}, {stale: true}, {scenarioApplicable: false}]) {
      const result = await render(variant, {p: {ip: IP}, alt: freshReport(overrides)});
      assert.equal(result.country, '未知');
      assert.equal(result.purity, '--');
      assert.equal(result.property, '未知');
    }
  });

  add('local country lookup remains a final fallback', async () => {
    const result = await render(variant, {local: {country: 'GB'}});
    unchangedPrimary(result, '英国');
  });

  add('unknown stays unknown even for the IP used in the recorded example', async () => {
    const result = await render(variant, {ip: RECORDED_IP, p: basePrimary(RECORDED_IP), q: {ip: RECORDED_IP}});
    unchangedPrimary(result, '未知', RECORDED_IP);
  });

  add('Japan to United States to Japan uses only each current response', async () => {
    const japan = {ip: OTHER, p: {ip: OTHER, fraudScore: 25, isResidential: false, country: 'Japan'}};
    const us = {ip: RECORDED_IP, p: basePrimary(RECORDED_IP), q: new Error('query unavailable'), n: recordedIpapi};
    for (const [scenario, country, expectedPurity] of [[japan, '日本', '75'], [us, '美国', '100'], [japan, '日本', '75']]) {
      const result = await render(variant, scenario);
      assert.equal(result.country, country);
      assert.equal(result.purity, expectedPurity);
      assert.equal(result.exit, scenario.ip);
      assert.equal(result.property, country === '美国' ? '住宅' : '非住宅');
    }
  });

  if (variant.name === 'parallel candidate') {
    add('24-hour validation gate still rejects an old report including its geography', async () => {
      const result = await render(variant, {
        p: {ip: IP},
        alt: {...freshReport(), checked_at: '2020-01-01T00:00:00Z'}
      });
      assert.equal(result.country, '未知');
      assert.equal(result.purity, '--');
      assert.equal(result.property, '未知');
    });
  } else {
    add('country-only lookup cannot silently change existing classification or risk', async () => {
      const network = {ip: IP, country: 'United States', is_datacenter: true, is_vpn: true, is_abuser: true};
      const geographicOnly = await render(variant, {n: network});
      unchangedPrimary(geographicOnly, '美国');
      assert.equal(geographicOnly.calls.filter(call => call.host === HOST.net).length, 1);
      assert.equal(geographicOnly.calls.filter(call => call.host === HOST.alt).length, 0);

      // Control: when the original metadata condition is independently met,
      // its existing classification/risk behavior must still operate.
      const originalMetadataPath = await render(variant, {p: {ip: IP, fraudScore: 0}, n: network});
      assert.equal(originalMetadataPath.country, '美国');
      assert.equal(originalMetadataPath.purity, '100');
      assert.equal(originalMetadataPath.property, '机房');
      assert.equal(originalMetadataPath.risk, '中');
    });

    add('geographic fix leaves the original main report acceptance policy unchanged', async () => {
      // Main historically has no 24-hour report gate. This narrow repair must
      // not silently change that scoring policy; Validation's separate test
      // above continues to enforce its stricter freshness requirement.
      const result = await render(variant, {
        p: {ip: IP},
        alt: {...freshReport(), checked_at: '2020-01-01T00:00:00Z'}
      });
      assert.equal(result.purity, '91');
      assert.equal(result.property, '住宅');
      assert.equal(result.country, '美国');
    });
  }
}

let passed = 0;
for (const {name, run} of tests) {
  try {await run(); passed++; console.log('PASS ' + name);}
  catch (error) {console.error('FAIL ' + name + ': ' + error.message);}
}
console.log(`Country regressions: ${passed}/${tests.length} passed (fixtures and server-side response replay; not device acceptance)`);
if (passed !== tests.length) process.exitCode = 1;
