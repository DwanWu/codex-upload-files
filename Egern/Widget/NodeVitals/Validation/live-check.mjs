/**
 * Read-only integration check against real HTTP responses, using Node.js 24.
 * Usage: node live-check.mjs [scriptPath] [reportPath]
 *
 * This runs on this execution environment, NOT the user's selected Egern node.
 * It adapts ctx.http.get to native fetch; it does not emulate iOS or Egern routing.
 * No credentials, synthetic responses, score defaults, or proxy-policy overrides.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { isIP } from 'node:net';

const scriptPath = resolve(process.argv[2] || fileURLToPath(new URL('./NodeVitals.js', import.meta.url)));
const reportPath = process.argv[3] ? resolve(process.argv[3]) : null;
const source = await readFile(scriptPath, 'utf8');
const sourceSha256 = createHash('sha256').update(source).digest('hex');
const allowedHosts = new Set([
  'my.ippure.com', 'api.ipify.org', 'ipv4.icanhazip.com', 'v4.api.ipinfo.io',
  'api.ipquery.io', 'api.ipapi.is', 'ipure.dev'
]);
const hasProxy = Boolean(process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy);
const startedAt = new Date().toISOString();
const started = performance.now();
const requests = [];
const scriptLogs = [];
const policyViolations = [];
const responseEvidence = [];
const originalConsole = { log: console.log, warn: console.warn, error: console.error };
const sourcePolicyPatterns = [...source.matchAll(/\b(?:policy|policyDescriptor)\s*:|\.\s*(?:policy|policyDescriptor)\s*=|\[\s*['"](?:policy|policyDescriptor)['"]\s*\]\s*=/g)].map(m => ({ pattern: m[0], offset: m.index }));
const abortControllers = new Set();
let requestCount = 0;
let widget;
let executionError = null;

const numericScore = value => {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+(?:\.\d+)?$/.test(value.trim()))) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && number <= 100 ? number : null;
};
const errorSummary = error => ({
  name: String(error?.name || 'Error'),
  message: String(error?.message || error).slice(0, 400),
  ...(error?.cause?.code ? { causeCode: String(error.cause.code) } : {})
});
const own = (object, key) => Boolean(object && typeof object === 'object' && Object.hasOwn(object, key));

function summarize(body) {
  let data;
  try { data = JSON.parse(body); } catch { data = { ip: body.trim() }; }
  const object = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  const nested = object.data && typeof object.data === 'object' ? object.data : {};
  const candidate = typeof object.ip === 'string' ? object.ip : typeof nested.ip === 'string' ? nested.ip : '';
  const ip = candidate.trim();
  const ipVersion = isIP(ip);
  return {
    data: object,
    summary: {
      bodySha256: createHash('sha256').update(body).digest('hex'),
      bodyBytes: Buffer.byteLength(body),
      ip: ipVersion ? ip : null,
      ipVersion: ipVersion || null,
      countryCode: object.countryCode || object.location?.country_code || nested.geo?.country || null,
      scoreFields: {
        fraudScorePresent: own(object, 'fraudScore'),
        fraudScore: numericScore(object.fraudScore),
        riskScorePresent: own(object.risk, 'risk_score'),
        riskScore: numericScore(object.risk?.risk_score),
        purityPresent: own(nested.risk, 'purity'),
        purity: numericScore(nested.risk?.purity)
      },
      attributeFields: {
        isResidential: typeof object.isResidential === 'boolean' ? object.isResidential : null,
        isDataCenter: typeof object.isDataCenter === 'boolean' ? object.isDataCenter : null,
        isDatacenter: typeof object.is_datacenter === 'boolean' ? object.is_datacenter : typeof object.risk?.is_datacenter === 'boolean' ? object.risk.is_datacenter : null,
        companyType: object.company?.type || null,
        usageType: nested.usageType || null
      },
      report: {
        checkedAt: object.checked_at || nested.queriedAt || null,
        stale: typeof nested.stale === 'boolean' ? nested.stale : null,
        scenarioApplicable: typeof nested.scenarioApplicable === 'boolean' ? nested.scenarioApplicable : null
      },
      apiError: object.error || null
    }
  };
}

async function httpGet(input, options = {}) {
  const url = new URL(String(input));
  const record = {
    number: ++requestCount,
    url: url.toString(),
    startedAt: new Date().toISOString(),
    timeoutMs: options.timeout ?? 10000,
    status: null,
    durationMs: null
  };
  requests.push(record);
  const requestStarted = performance.now();
  let timer;
  let controller;
  try {
    for (const key of ['policy', 'policyDescriptor']) {
      if (Object.hasOwn(options, key)) {
        policyViolations.push({ request: record.number, option: key });
        throw new Error('Request must use rule routing without ' + key);
      }
    }
    if (requestCount > 10) throw new Error('Read-only check limited to 10 HTTP requests');
    if (url.protocol !== 'https:' || !allowedHosts.has(url.hostname) || url.username || url.password) throw new Error('Endpoint is outside the documented HTTPS detection hosts');
    const headers = new Headers(options.headers || {});
    for (const key of ['authorization', 'proxy-authorization', 'cookie', 'x-api-key']) {
      if (headers.has(key)) throw new Error('Credentials are not accepted by this live check');
    }
    if (!Number.isFinite(record.timeoutMs) || record.timeoutMs <= 0 || record.timeoutMs > 15000) throw new Error('HTTP timeout must be between 1 and 15000 milliseconds');
    controller = new AbortController();
    abortControllers.add(controller);
    timer = setTimeout(() => controller.abort(new Error('HTTP request timed out after ' + record.timeoutMs + 'ms')), record.timeoutMs);
    const response = await fetch(url, { method: 'GET', headers, redirect: options.redirect || 'follow', signal: controller.signal });
    record.status = response.status;
    record.finalUrl = response.url;
    record.contentType = response.headers.get('content-type');
    const body = await response.clone().text();
    const { data, summary } = summarize(body);
    Object.assign(record, summary);
    responseEvidence.push({ host: url.hostname, status: response.status, data, receivedAt: Date.now() });
    return response;
  } catch (error) {
    record.error = errorSummary(error);
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
    if (controller) abortControllers.delete(controller);
    record.durationMs = Math.round(performance.now() - requestStarted);
  }
}

for (const level of Object.keys(originalConsole)) {
  console[level] = (...args) => scriptLogs.push({ level, message: args.map(value => typeof value === 'string' ? value : JSON.stringify(value)).join(' ') });
}
const totalLimit = setTimeout(() => {
  for (const controller of abortControllers) controller.abort(new Error('Live check exceeded 28000ms HTTP budget'));
}, 28000);
try {
  const entry = (await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))).default;
  if (typeof entry !== 'function') throw new Error('Target script must export a default function');
  widget = await entry({
    widgetFamily: 'systemMedium',
    env: {},
    app: { version: 'node-live-check-not-egern' },
    script: { name: 'NodeVitals live-check' },
    device: {},
    http: { get: httpGet }
  });
} catch (error) {
  executionError = errorSummary(error);
} finally {
  clearTimeout(totalLimit);
  Object.assign(console, originalConsole);
}

const panelTexts = [];
function visit(node) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'text') panelTexts.push(String(node.text));
  for (const child of node.children || []) visit(child);
}
visit(widget);
const valueAfter = label => {
  const index = panelTexts.indexOf(label);
  return index < 0 ? null : panelTexts[index + 1] ?? null;
};
const displayedExit = valueAfter('出口 IP');
const displayedPurity = valueAfter('纯度');
const exitIPv4 = isIP(displayedExit || '') === 4 ? displayedExit : null;
const purity = displayedPurity === '--' ? null : numericScore(displayedPurity);
const matchingScores = [];
if (exitIPv4) {
  for (const evidence of responseEvidence) {
    if (evidence.status < 200 || evidence.status >= 300) continue;
    const data = evidence.data;
    if (evidence.host === 'my.ippure.com' && data.ip === exitIPv4) {
      const fraud = numericScore(data.fraudScore);
      if (fraud !== null) matchingScores.push({ source: 'IPPure', ip: exitIPv4, purity: Math.round(100 - fraud) });
    }
    if (evidence.host === 'ipure.dev' && data.data?.ip === exitIPv4 && !data.error) {
      const report = data.data;
      const stamp = Date.parse(data.checked_at || report.queriedAt || '');
      const age = evidence.receivedAt - stamp;
      const score = numericScore(report.risk?.purity);
      if (score !== null && report.stale === false && data.stale !== true && report.scenarioApplicable === true && Number.isFinite(age) && age >= -300000 && age <= 86400000) {
        matchingScores.push({ source: 'IPure.dev', ip: exitIPv4, purity: Math.round(score), checkedAt: new Date(stamp).toISOString() });
      }
    }
  }
}
const checks = {
  scriptReturnedWidget: widget?.type === 'widget',
  sourceHasNoPolicyOverridePattern: sourcePolicyPatterns.length === 0,
  requestsHaveNoPolicyOverride: policyViolations.length === 0,
  requestsUseDocumentedHosts: requests.every(request => allowedHosts.has(new URL(request.url).hostname)),
  displayedExitIsIPv4OrUnavailable: exitIPv4 !== null || ['未核验', '获取失败', '不一致', '未连接', '--'].includes(displayedExit),
  displayedPurityHasMatchingCurrentIPv4Evidence: displayedPurity === '--' || (exitIPv4 !== null && purity !== null && matchingScores.some(score => score.purity === purity))
};
const contractPassed = !executionError && Object.values(checks).every(Boolean);
const report = {
  schemaVersion: 'nodevitals-live-check-v1',
  environment: 'execution_environment_not_user_proxy',
  scope: 'Real HTTP integration through this execution environment; not iOS/Egern or user-node acceptance.',
  transport: 'Node.js native fetch with unchanged execution-environment networking',
  environmentProxyVariablesPresent: hasProxy,
  startedAt,
  completedAt: new Date().toISOString(),
  durationMs: Math.round(performance.now() - started),
  nodeVersion: process.version,
  scriptPath,
  sourceSha256,
  checks,
  assertionsPassed: contractPassed,
  acceptancePassed: false,
  userProxyValidated: false,
  scoreAvailability: purity === null ? 'missing' : 'observed_in_execution_environment_only',
  outcome: contractPassed ? exitIPv4 ? purity === null ? 'exit_verified_score_unavailable_in_execution_environment' : 'exit_and_score_observed_in_execution_environment' : 'no_verified_exit_in_execution_environment' : 'contract_check_failed',
  userNodeAcceptance: 'not_tested',
  sourcePolicyPatterns,
  policyViolations,
  requests,
  panelTexts,
  panel: { exitIPv4, displayedExit, purity, displayedPurity, property: valueAfter('属性'), risk: valueAfter('风险') },
  matchingScoreEvidence: matchingScores,
  scriptLogs,
  executionError
};
const serialized = JSON.stringify(report, null, 2) + '\n';
if (reportPath) {
  await mkdir(dirname(reportPath), { recursive: true });
  await writeFile(reportPath, serialized);
}
process.stdout.write(serialized);
if (!contractPassed) process.exitCode = 1;
