import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setImmediate as nextTurn} from 'node:timers';

// Deterministic virtual-time tests: no real HTTP, no 30/40-second wall-clock
// waits, and no claim that the user's Egern node has been tested. The adapter
// models ctx.http honoring its timeout and exposing a complete response body;
// it does not emulate iOS scheduling or prove a device's total execution limit.
const script = await readFile(new URL('../Egern/Widget/NodeVitals/NodeVitals.js', import.meta.url), 'utf8');
const moduleText = await readFile(new URL('../Egern/Widget/NodeVitals/NodeVitals.yaml', import.meta.url), 'utf8');
const moduleTimeoutSeconds = Number(moduleText.match(/^\s+timeout:\s*(\d+)\s*$/m)?.[1]);
const widget = (await import('data:text/javascript;base64,' + Buffer.from(script).toString('base64'))).default;
const IP = '8.8.4.4', OTHER = '1.0.0.1', HTTP_TIMEOUT = 40000;
const HOST = {pure:'my.ippure.com', ipify:'api.ipify.org', ipinfo:'v4.api.ipinfo.io', query:'api.ipquery.io', net:'api.ipapi.is', alt:'ipure.dev'};
const primary = {ip:IP, countryCode:'US', fraudScore:12, isResidential:true};
const query = {ip:IP, location:{country_code:'US'}, risk:{risk_score:0,is_datacenter:false}};
const network = {ip:IP, country:'United States', company:{type:'isp'}};
const report = {data:{ip:IP, risk:{purity:94}, usageType:'residential', stale:false, scenarioApplicable:true, geo:{country:'US'}}};

function plan(overrides = {}, defaultDelay = 0) {
  const bodies = {[HOST.pure]:primary,[HOST.ipify]:{ip:IP},[HOST.ipinfo]:IP,[HOST.query]:query,[HOST.net]:network,[HOST.alt]:report};
  return request => {
    assert.ok(Object.hasOwn(bodies, request.host), 'Unexpected endpoint: ' + request.url);
    const override = overrides[request.host];
    const detail = typeof override === 'function' ? override(request) : override;
    return {delay:defaultDelay, body:bodies[request.host], ...detail};
  };
}

function textValues(tree) {
  const values = [];
  const visit = node => {if(node.type === 'text')values.push(node.text);for(const child of node.children || [])visit(child);};
  visit(tree);return values;
}

async function simulate(makePlan) {
  const calls = [], logs = [], pending = [];
  const hostCounts = new Map();
  let now = 0, envReads = 0, settled = false, result, failure;
  const realNow = Date.now, realLog = console.log;
  const realTimeout = globalThis.setTimeout, realInterval = globalThis.setInterval;
  Date.now = () => Date.parse('2026-12-01T00:00:00Z') + now;
  console.log = (...args) => logs.push(args.join(' '));
  globalThis.setTimeout = globalThis.setInterval = () => {throw new Error('Production script must not depend on host timers');};
  const ctx = {
    app:{version:'virtual-time-test'},script:{name:'virtual-time-test'},
    widgetFamily:'systemMedium',device:{ipv4:{address:'192.168.31.151'}},
    http:{get:(url,options) => {
      const host = new URL(url).hostname;
      const occurrence = (hostCounts.get(host) || 0) + 1;
      hostCounts.set(host, occurrence);
      const request = {url,host,occurrence,options,startedAt:now,finishedAt:null,timedOut:false};
      calls.push(request);
      const detail = makePlan(request);
      assert.ok(Number.isFinite(detail.delay) && detail.delay >= 0);
      assert.equal(options.timeout, HTTP_TIMEOUT, 'Every endpoint must allow the configured 40-second request window');
      return new Promise((resolve,reject) => {
        pending.push({due:now + Math.min(detail.delay,options.timeout),finish:() => {
          request.finishedAt = now;
          if (detail.delay > options.timeout) {
            request.timedOut = true;
            reject(new Error('request timed out after ' + options.timeout + 'ms'));
          } else if (detail.error) reject(detail.error);
          else {
            let reads = 0;
            resolve({status:detail.status ?? 200,text:async() => {
              assert.equal(++reads,1,'Response bodies must not be consumed twice');
              return typeof detail.body === 'string' ? detail.body : JSON.stringify(detail.body);
            }});
          }
        }});
      });
    }}
  };
  Object.defineProperty(ctx,'env',{get(){envReads++;throw new Error('Historical env must not be read');}});
  try {
    widget(ctx).then(value => {result=value;settled=true;},error => {failure=error;settled=true;});
    for(let steps=0;!settled;steps++) {
      assert.ok(steps < 100,'Unexpected virtual scheduling loop');
      // A real event-loop turn drains promise continuations without advancing
      // the virtual clock, so concurrent requests stay in the same batch.
      await new Promise(resolve => nextTurn(resolve));
      if(settled)break;
      assert.ok(pending.length,'Widget is waiting without a modeled HTTP request');
      pending.sort((a,b) => a.due-b.due);
      now = pending[0].due;
      const ready = pending.filter(item => item.due === now);
      pending.splice(0,ready.length);
      for(const item of ready)item.finish();
    }
    if(failure)throw failure;
  } finally {
    Date.now=realNow;console.log=realLog;
    globalThis.setTimeout=realTimeout;globalThis.setInterval=realInterval;
  }
  assert.equal(envReads,0);
  assert.equal(pending.length,0,'No unresolved simulated requests should be left behind');
  for(const call of calls) {
    assert.ok(!Object.hasOwn(call.options,'policy'));
    assert.ok(!Object.hasOwn(call.options,'policyDescriptor'));
    assert.ok(!call.url.includes('api64'));
    if([HOST.net,HOST.alt].includes(call.host))assert.ok(call.url.includes(IP));
    if(call.host===HOST.query && new URL(call.url).pathname!=='/')assert.ok(call.url.includes(IP));
  }
  const events = logs.filter(line => line.startsWith('[NodeVitals] request: ')).map(line => JSON.parse(line.slice('[NodeVitals] request: '.length)));
  assert.equal(events.length,calls.length,'Every attempted request needs a completion/failure diagnostic');
  for(const event of events) {
    assert.equal(event.timeoutMs,HTTP_TIMEOUT);
    assert.ok(Number.isFinite(event.elapsedMs) && event.elapsedMs>=0);
    assert.ok(['complete','request','status','body','parse'].includes(event.stage));
  }
  const values = textValues(result);
  const after = label => values[values.indexOf(label)+1];
  return {elapsed:now,calls,events,logs,values,country:values[1],exit:after('出口 IP'),purity:after('纯度'),property:after('属性'),risk:after('风险')};
}

const tests = [];
const test = (name,run) => tests.push({name,run});

test('a primary score arriving after 30 seconds is accepted',async() => {
  const result = await simulate(plan({[HOST.pure]:{delay:30000}}));
  assert.equal(result.elapsed,30000);
  assert.equal(result.purity,'88');assert.equal(result.country,'美国');assert.equal(result.exit,IP);
  const event=result.events.find(item => item.source==='IPPure');
  assert.equal(event.elapsedMs,30000);assert.equal(event.outcome,'ok');assert.equal(event.stage,'complete');
});

test('30-second alternate reports and country-only lookups remain usable',async() => {
  const alternate = await simulate(plan({
    [HOST.pure]:{body:{ip:IP}},
    [HOST.query]:{body:{ip:IP,risk:{risk_score:0}}},
    [HOST.alt]:{delay:30000,body:{...report,data:{...report.data,geo:{}}}},
    [HOST.net]:{delay:30000}
  }));
  assert.equal(alternate.elapsed,30000);
  assert.equal(alternate.purity,'94');assert.equal(alternate.country,'美国');assert.equal(alternate.exit,IP);
  for(const name of ['IPure report','ipapi.is lookup'])assert.equal(alternate.events.find(item => item.source===name).elapsedMs,30000);
  const countryOnly=await simulate(plan({
    [HOST.pure]:{body:{ip:IP,fraudScore:0,isResidential:true}},
    [HOST.query]:{body:{ip:IP}},[HOST.net]:{delay:30000}
  }));
  assert.equal(countryOnly.elapsed,30000);
  assert.equal(countryOnly.country,'美国');assert.equal(countryOnly.purity,'100');
  assert.equal(countryOnly.property,'住宅');assert.equal(countryOnly.risk,'低');
  assert.ok(!countryOnly.calls.some(item => item.host===HOST.alt));
});

test('a report exceeding 40 seconds times out without losing the IPv4 or inventing purity',async() => {
  const result=await simulate(plan({
    [HOST.pure]:{body:{ip:IP,countryCode:'US',isResidential:true}},[HOST.alt]:{delay:40001}
  }));
  assert.equal(result.elapsed,40000);assert.equal(result.exit,IP);assert.equal(result.purity,'--');
  assert.ok(!result.values.includes('100'));assert.ok(!result.values.includes('94'));
  const call=result.calls.find(item => item.host===HOST.alt);
  assert.equal(call.timedOut,true);assert.equal(call.finishedAt-call.startedAt,40000);
  const event=result.events.find(item => item.source==='IPure report');
  assert.equal(event.outcome,'timeout');assert.equal(event.stage,'request');assert.equal(event.elapsedMs,40000);
});

test('four slow successful batches fit within the 180-second module budget',async() => {
  assert.equal(moduleTimeoutSeconds,180);
  const delay=39999;
  const result=await simulate(plan({[HOST.pure]:{body:{ip:IP}}},delay));
  assert.deepEqual([...new Set(result.calls.map(item => item.startedAt))],[0,delay,2*delay,3*delay]);
  assert.equal(result.elapsed,4*delay);assert.ok(result.elapsed<moduleTimeoutSeconds*1000);
  assert.equal(result.purity,'94');assert.equal(result.exit,IP);assert.equal(result.country,'美国');
  assert.equal(result.calls.length,7);
});

test('fast responses incur no artificial 40-second wait',async() => {
  const result=await simulate(plan());
  assert.equal(result.elapsed,0);assert.equal(result.purity,'88');assert.equal(result.calls.length,2);
  assert.ok(result.events.every(item => item.elapsedMs===0));
});

test('immediate HTTP 400 responses and request exceptions are never mislabeled timeouts',async() => {
  for(const thrown of [false,true]) {
    const result=await simulate(() => thrown
      ? {delay:0,error:new Error('HTTP error! status: 400, body: Error')}
      : {delay:0,status:400,body:'Error'});
    assert.equal(result.elapsed,0);assert.equal(result.purity,'--');assert.equal(result.exit,'获取失败');
    assert.ok(!result.values.includes('请求超时'));
    assert.ok(result.events.every(item => item.outcome===(thrown?'request_error':'http_error')));
    assert.ok(result.events.every(item => item.stage===(thrown?'request':'status')));
    assert.ok(result.events.every(item => item.status===(thrown?null:400)));
    assert.ok(result.events.every(item => /400/.test(item.error)));
  }
});

test('slow metadata for a different IPv4 still contributes no score, attribute or country',async() => {
  const result=await simulate(plan({
    [HOST.pure]:{body:{ip:IP,countryCode:'US'}},
    [HOST.query]:{delay:30000,body:{ip:OTHER,location:{country_code:'JP'},risk:{risk_score:99,is_datacenter:true}}},
    [HOST.net]:{delay:30000,body:{ip:OTHER,country:'Japan',is_datacenter:true}},
    [HOST.alt]:{delay:30000,body:{...report,data:{...report.data,ip:OTHER,geo:{country:'JP'}}}}
  }));
  assert.equal(result.elapsed,60000);assert.equal(result.exit,IP);assert.equal(result.country,'美国');
  assert.equal(result.purity,'--');assert.equal(result.property,'未知');assert.equal(result.risk,'未知');
  for(const value of ['94','100','住宅','机房','高','日本',OTHER])assert.ok(!result.values.includes(value));
});

let passed=0;
for(const {name,run} of tests) {
  try {await run();passed++;console.log('PASS '+name);}
  catch(error) {console.error('FAIL '+name+': '+error.message);}
}
console.log(`Timeout regressions: ${passed}/${tests.length} passed (deterministic virtual HTTP; not device acceptance)`);
if(passed!==tests.length)process.exitCode=1;
