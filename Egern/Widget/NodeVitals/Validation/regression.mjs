import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// Targeted regressions for IPv6-only primary responses, blocked endpoints and
// diagnostics. These fixtures do not substitute for an Egern device test.
const source = await readFile(new URL('./NodeVitals.js', import.meta.url), 'utf8');
const widget = (await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))).default;
const BUILD = '20261201-v4-diagnostics-1';
const IP = '8.8.4.4';
const OTHER_IP = '1.0.0.1';
const IP6 = '2001:db8::1';
const PREFIX = '[NodeVitals validation] ';
const HOST = {
  pure: 'my.ippure.com', ipify: 'api.ipify.org', haz: 'ipv4.icanhazip.com',
  ipinfo: 'v4.api.ipinfo.io', query: 'api.ipquery.io', net: 'api.ipapi.is', alt: 'ipure.dev'
};
const primary = {ip: IP, countryCode: 'US', fraudScore: 12, isResidential: true};
const lookup = (ip = IP) => ({ip, location: {country_code: 'US'}, risk: {risk_score: 0, is_datacenter: false}});

function response(body, status = 200) {
  let reads = 0;
  return {
    status,
    headers: {get: name => name.toLowerCase() === 'content-type' ? 'application/json' : null},
    text: async () => {
      assert.equal(++reads, 1, 'Response bodies must only be consumed once');
      return typeof body === 'string' ? body : JSON.stringify(body);
    }
  };
}

function fixture(overrides = {}) {
  const defaults = {
    [HOST.pure]: () => response(primary),
    [HOST.ipify]: () => response({ip: IP}),
    [HOST.haz]: () => response(IP + '\n'),
    [HOST.ipinfo]: () => response(IP + '\n'),
    [HOST.query]: () => response(lookup()),
    [HOST.net]: () => response({ip: IP, location: {country_code: 'US'}, company: {type: 'isp'}}),
    [HOST.alt]: () => response({error: {code: 'invalid_api_key'}}, 401)
  };
  return async (url, options) => {
    const host = new URL(url).hostname;
    const handler = Object.hasOwn(overrides, host) ? overrides[host] : defaults[host];
    assert.equal(typeof handler, 'function', 'Unexpected endpoint: ' + url);
    return handler(url, options);
  };
}

function texts(tree) {
  const out = [];
  const visit = node => {
    if (node.type === 'text') out.push(node.text);
    for (const child of node.children || []) visit(child);
  };
  visit(tree);
  return out;
}

function includes(values, expected) {
  for (const value of expected) assert.ok(values.includes(value), 'Missing widget text: ' + value);
}

function excludes(values, unexpected) {
  for (const value of unexpected) assert.ok(!values.includes(value), 'Unexpected widget text: ' + value);
}

function eventFor(result, host) {
  const event = result.events.find(item => item.event === 'request' && item.host === host);
  assert.ok(event, 'Missing request diagnostics for ' + host);
  return event;
}

async function render(http, {family = 'systemMedium', beforeAwait, release} = {}) {
  const calls = [], logs = [];
  let envReads = 0;
  const ctx = {
    app: {version: 'test-egern-2.21'},
    script: {name: '节点体检验证-诊断测试'},
    widgetFamily: family,
    device: {ipv4: {address: '192.168.31.151'}},
    http: {get: async (url, options) => {
      calls.push({url, host: new URL(url).hostname, options});
      return http(url, options);
    }}
  };
  Object.defineProperty(ctx, 'env', {get() {envReads++; throw new Error('Legacy env must not be read');}});
  const originalLog = console.log;
  console.log = (...args) => logs.push(args.join(' '));
  let execution, tree;
  try {
    execution = widget(ctx);
    try { if (beforeAwait) await beforeAwait(calls, logs); }
    finally { if (release) release(); }
    tree = await execution;
  } finally {
    if (release) release();
    if (execution) await execution.catch(() => {});
    console.log = originalLog;
  }
  assert.equal(envReads, 0, 'Historical env must not be consulted');
  const events = logs.filter(line => line.startsWith(PREFIX)).map(line => JSON.parse(line.slice(PREFIX.length)));
  assert.ok(events.length, 'Structured diagnostics must be emitted');
  assert.ok(events.every(item => item.build === BUILD), 'Every diagnostic event needs the exact build ID');
  const start = events.find(item => item.event === 'start');
  assert.ok(start, 'Start diagnostic missing');
  assert.equal(start.appVersion, ctx.app.version);
  assert.equal(start.scriptName, ctx.script.name);
  assert.ok(events.some(item => item.event === 'result'), 'Final diagnostic missing');
  for (const {url, host, options} of calls) {
    assert.ok(!Object.hasOwn(options, 'policy'), 'Request must use rule routing');
    assert.ok(!Object.hasOwn(options, 'policyDescriptor'), 'Request must not override the selected node');
    assert.ok(Number.isFinite(options.timeout) && options.timeout > 0 && options.timeout <= 8000, 'Request timeout exceeds budget');
    if (host === HOST.ipinfo) assert.ok(options.timeout <= 6000, 'Extra IPv4 probe must be bounded to 6 seconds');
    assert.ok(!url.includes('api64'), 'Do not introduce a dual-stack IP discovery endpoint');
  }
  for (const item of events.filter(item => item.event === 'request')) {
    assert.equal(typeof item.source, 'string');
    assert.equal(typeof item.host, 'string');
    assert.equal(typeof item.outcome, 'string');
    assert.ok(Number.isFinite(item.elapsedMs) && item.elapsedMs >= 0, 'Request elapsed time missing');
    assert.ok(Object.hasOwn(item, 'status'), 'Request HTTP status must be explicit, including null for transport failure');
  }
  const values = texts(tree);
  assert.equal(tree.type, 'widget');
  assert.equal(tree.children.length, 3, 'Keep header/cards/footer layout');
  assert.equal(values.length, 12, 'Do not add diagnostic text to the widget UI');
  includes(values, ['节点体检', '纯度', '属性', '风险', '内网 IP', '出口 IP', '192.168.31.151']);
  assert.ok(!values.some(value => /备用|参考/.test(value)), 'Keep the existing user-facing labels');
  return {tree, values, calls, events};
}

const tests = [];
const test = (name, run) => tests.push({name, run});

for (const family of ['systemSmall', 'systemMedium', 'systemLarge']) {
  test('preserve layout and scoring: ' + family, async () => {
    const result = await render(fixture(), {family});
    includes(result.values, ['88', '住宅', '低', '美国', IP]);
    excludes(result.values, ['100']);
    assert.ok(!result.calls.some(call => call.host === HOST.ipinfo), 'Do not probe again after sufficient agreement');
  });
}

test('IPv6 primary is diagnosed while IPv4 pair remains usable', async () => {
  const result = await render(fixture({[HOST.pure]: () => response({...primary, ip: IP6})}));
  includes(result.values, ['美国', IP, '--']);
  excludes(result.values, ['88', '100', IP6]);
  const event = eventFor(result, HOST.pure);
  assert.equal(event.status, 200);
  assert.equal(event.outcome, 'ipv6_ignored');
  assert.ok([6, '6', 'IPv6', 'ipv6'].includes(event.ipVersion), 'Must identify the rejected IPv6 response');
});

for (const status of [403, 429]) {
  test('primary HTTP ' + status + ' does not erase a verified IPv4', async () => {
    const result = await render(fixture({[HOST.pure]: () => response({error: 'blocked'}, status)}));
    includes(result.values, ['美国', IP, '--']);
    excludes(result.values, ['100', '88', '未核验']);
    const event = eventFor(result, HOST.pure);
    assert.equal(event.status, status);
    assert.equal(event.outcome, 'http_error');
  });
}

test('primary timeout retains independent IPv4 data and its own error', async () => {
  const result = await render(fixture({[HOST.pure]: () => {throw new Error('request timeout ETIMEDOUT');}}));
  includes(result.values, ['美国', IP, '--']);
  excludes(result.values, ['100', '未核验']);
  const event = eventFor(result, HOST.pure);
  assert.notEqual(event.status, 200);
  assert.match(JSON.stringify(event), /timeout|ETIMEDOUT/i);
});

test('third IPv4 source restores agreement after one probe fails', async () => {
  const result = await render(fixture({
    [HOST.pure]: () => response({...primary, ip: IP6}),
    [HOST.haz]: () => response('temporarily unavailable', 503)
  }));
  includes(result.values, ['美国', IP, '--']);
  excludes(result.values, ['88', '100', '未核验']);
  assert.equal(result.calls.filter(call => call.host === HOST.ipinfo).length, 1);
  assert.equal(eventFor(result, HOST.ipinfo).status, 200);
  const metadata = result.calls.filter(call => [HOST.query, HOST.net, HOST.alt].includes(call.host));
  assert.ok(metadata.length >= 2);
  assert.ok(metadata.every(call => call.url.includes(IP)), 'All metadata must target the agreed IPv4');
});

test('third IPv4 source cannot resolve a conflict by choosing one side', async () => {
  const result = await render(fixture({
    [HOST.pure]: () => response({...primary, ip: IP6}),
    [HOST.haz]: () => response('unavailable', 503),
    [HOST.ipinfo]: () => response(OTHER_IP)
  }));
  includes(result.values, ['出口不一致', '未核验', '--']);
  excludes(result.values, [IP, OTHER_IP, '88', '100']);
  assert.ok(!result.calls.some(call => [HOST.query, HOST.net, HOST.alt].includes(call.host)));
});

test('initial disagreement stops before any extra probe or metadata lookup', async () => {
  const result = await render(fixture({[HOST.haz]: () => response(OTHER_IP)}));
  includes(result.values, ['出口不一致', '未核验', '--']);
  excludes(result.values, [IP, OTHER_IP, '88', '100']);
  assert.ok(!result.calls.some(call => [HOST.ipinfo, HOST.query, HOST.net, HOST.alt].includes(call.host)));
});

test('all unavailable endpoints remain unknown and record each failure', async () => {
  const result = await render(async () => {throw new Error('request timeout ETIMEDOUT');});
  includes(result.values, ['出口待核验', '未核验', '--', '未知']);
  excludes(result.values, ['低', '100', IP]);
  assert.equal(result.calls.length, 4, 'Only discovery and the bounded extra probe should run');
  assert.equal(result.events.filter(event => event.event === 'request').length, 4);
});

test('valid IPv4 without fraud score is reported as missing score, never 100', async () => {
  const result = await render(fixture({[HOST.pure]: () => response({ip: IP, countryCode: 'US', isResidential: true})}));
  includes(result.values, ['美国', IP, '--', '住宅']);
  excludes(result.values, ['100', '88']);
  const event = eventFor(result, HOST.pure);
  assert.equal(event.status, 200);
  assert.equal(event.outcome, 'missing_score');
  assert.equal(event.scoreAvailable, false);
});

test('private discovery address is rejected with an identifiable reason', async () => {
  const result = await render(fixture({[HOST.pure]: () => response({...primary, ip: '10.0.0.1'})}));
  includes(result.values, ['美国', IP, '--']);
  excludes(result.values, ['10.0.0.1', '88', '100']);
  assert.equal(eventFor(result, HOST.pure).outcome, 'invalid_ip');
});

test('unauthorized alternate scoring exposes provider code without inventing a score', async () => {
  const result = await render(fixture({[HOST.pure]: () => response({ip: IP, countryCode: 'US'})}));
  includes(result.values, [IP, '--']);
  excludes(result.values, ['100']);
  const event = eventFor(result, HOST.alt);
  assert.equal(event.status, 401);
  assert.equal(event.outcome, 'http_error');
  assert.equal(event.code, 'invalid_api_key');
});

test('IPv4 discovery starts while the primary response is still pending', async () => {
  let resolvePrimary;
  const delayedPrimary = new Promise(resolve => {resolvePrimary = resolve;});
  let released = false;
  const release = () => {if (!released) {released = true; resolvePrimary(response(primary));}};
  const result = await render(fixture({[HOST.pure]: () => delayedPrimary}), {
    release,
    beforeAwait: async calls => {
      // No real clock or timer is needed: the promise is deliberately unresolved.
      await Promise.resolve();
      const hosts = calls.map(call => call.host);
      for (const host of [HOST.pure, HOST.ipify, HOST.haz]) assert.ok(hosts.includes(host), 'Discovery is serial: ' + host);
      assert.ok(!hosts.includes(HOST.query), 'Do not accept metadata before discovery finishes');
    }
  });
  includes(result.values, ['美国', IP, '88']);
});

test('expired scheduling budget starts no metadata request and preserves known data', async () => {
  const realNow = Date.now;
  let clock = realNow();
  Date.now = () => clock;
  try {
    const result = await render(fixture(), {beforeAwait: () => {clock += 24000;}});
    includes(result.values, ['美国', IP, '88']);
    assert.equal(result.calls.length, 3, 'Do not start network work after the scheduling deadline');
    const skipped = result.events.filter(event => event.event === 'request' && event.outcome === 'budget_exhausted');
    assert.ok(skipped.some(event => event.host === HOST.query));
    assert.ok(skipped.some(event => event.host === HOST.net));
    assert.ok(skipped.every(event => event.status === null));
  } finally {
    Date.now = realNow;
  }
});

let passed = 0;
const failures = [];
for (const {name, run} of tests) {
  try {await run(); passed++; console.log('PASS ' + name);}
  catch (error) {failures.push({name, error}); console.error('FAIL ' + name + ': ' + error.message);}
}
console.log(`Targeted regressions: ${passed}/${tests.length} passed (mock responses; no device acceptance claimed)`);
if (failures.length) process.exitCode = 1;
