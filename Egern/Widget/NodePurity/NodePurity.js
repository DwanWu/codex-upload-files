/**
 * 节点检查 · CDNPing
 * Build: 20261210-cdnping-name-3
 *
 * An independent Egern widget. The score comes exclusively from CDNPing's
 * verified /api/ip/{IPv4} response: Math.round(100 - intel.risk).
 * ipify/IPinfo only identify the selected policy's IPv4; neither supplies scores.
 * Uses the user's existing "other" policy. Never retries through DIRECT.
 * No persistent result cache, browser fingerprint, DNS or WebRTC test.
 *
 * Sources checked on 2026-12-10:
 * https://cdnping.org/assets/envcheck.js?v=11
 * https://cdnping.org/api/ip/8.8.8.8
 * https://cdnping.org/methodology
 * https://egernapp.com/zh-CN/docs/javascript-api/
 */

const BUILD = '20261210-cdnping-name-3';
const POLICY = 'other';
const REQUEST_TIMEOUT_MS = 40000;
const REFRESH_MS = 30 * 60 * 1000;
const MAX_RESPONSE_CHARS = 262144;
const URLS = Object.freeze({
  ip: 'https://api.ipify.org?format=json',
  ipBackup: 'https://v4.api.ipinfo.io/ip',
  report: 'https://cdnping.org/api/ip/',
  page: 'https://cdnping.org/ip'
});

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const clean = (value, limit = 160) => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limit)
  : '';

function failure(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function ipv4(value) {
  if (typeof value !== 'string') return '';
  const ip = value.trim();
  const parts = ip.split('.');
  if (parts.length !== 4 || !parts.every(part => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255)) return '';
  return ip;
}

export function readLocalIPv4(ctx) {
  try {
    const ip = ipv4(ctx?.device?.ipv4?.address);
    return ip && ip !== '0.0.0.0' ? ip : '';
  } catch (_) { return ''; }
}

export function publicIPv4(value) {
  const ip = ipv4(value);
  if (!ip) return '';
  const [a, b, c] = ip.split('.').map(Number);
  if (a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)) return '';
  return ip;
}

const COUNTRY_NAMES = Object.freeze({
  US: '美国', CA: '加拿大', JP: '日本', SG: '新加坡', HK: '中国香港',
  MO: '中国澳门', TW: '中国台湾', CN: '中国', KR: '韩国',
  GB: '英国', DE: '德国', FR: '法国', NL: '荷兰', AU: '澳大利亚',
  NZ: '新西兰', IN: '印度', MY: '马来西亚', TH: '泰国', VN: '越南',
  PH: '菲律宾', ID: '印度尼西亚', CH: '瑞士', SE: '瑞典',
  FI: '芬兰', NO: '挪威', IT: '意大利', ES: '西班牙',
  IE: '爱尔兰', BR: '巴西', AE: '阿联酋', TR: '土耳其'
});

function levelOf(purity) {
  return purity >= 90 ? '纯净' : purity >= 70 ? '较纯净' : purity >= 40 ? '一般' : '高风险';
}

function riskLabelOf(purity) {
  return purity >= 90 ? '低' : purity >= 70 ? '较低' : purity >= 40 ? '中' : '高';
}

function propertyOf(type) {
  // CDNPing's own TYPE table maps intel.type='isp' to 家庭宽带.
  // The free-text intel.isp / organization fields are never residential proof.
  switch (type) {
    case 'isp': return '住宅';
    case 'hosting': return '机房';
    case 'mobile': return '移动';
    case 'tor': return 'Tor';
    default: return '未知';
  }
}

function checkedAt(ms) {
  return new Date(Number.isFinite(ms) ? ms : Date.now()).toISOString();
}

export function parseCDNPingReport(payload, expectedIP, checkedAtMs = Date.now()) {
  if (!isRecord(payload) || payload.ok === false || payload.error ||
      payload.degraded === true || payload.stale === true || !isRecord(payload.intel)) {
    throw failure('INVALID_RESPONSE');
  }
  const intel = payload.intel;
  if (intel.error || intel.degraded === true || intel.stale === true) throw failure('INVALID_RESPONSE');
  const requested = publicIPv4(expectedIP);
  const ip = publicIPv4(intel.ip);
  if (!requested || !ip || intel.version !== 4) throw failure('INVALID_IP');
  if (ip !== requested) throw failure('IP_MISMATCH');
  if (typeof intel.risk !== 'number' || !Number.isFinite(intel.risk) || intel.risk < 0 || intel.risk > 100) {
    throw failure('INVALID_SCORE');
  }
  if (!Array.isArray(intel.reputation)) throw failure('INSUFFICIENT_DATA');
  const sources = new Map();
  for (const item of intel.reputation) {
    if (!isRecord(item)) continue;
    const source = clean(item.source, 80);
    if (!source) continue;
    const verdict = item.verdict === 'clean' || item.verdict === 'flag' ? item.verdict : 'na';
    sources.set(source, { source, verdict });
  }
  const reputation = Array.from(sources.values());
  const available = reputation.filter(item => item.verdict !== 'na').length;
  if (!available) throw failure('INSUFFICIENT_DATA');
  const flagged = reputation.filter(item => item.verdict === 'flag').length;
  const unavailable = reputation.length - available;
  const countryRaw = isRecord(intel.geo) ? clean(intel.geo.country, 160).toUpperCase() : '';
  const country = /^[A-Z]{2}$/.test(countryRaw) ? countryRaw : '';
  const countryName = COUNTRY_NAMES[country] ||
    (isRecord(intel.geo) ? clean(intel.geo.countryName, 30) : '') || country || '地区未知';
  const signals = (Array.isArray(intel.signals) ? intel.signals : [])
    .filter(item => isRecord(item) && clean(item.label) &&
      typeof item.weight === 'number' && Number.isFinite(item.weight) && item.weight > 0)
    .map(item => ({
      key: clean(item.key, 40),
      label: clean(item.label, 80),
      weight: item.weight,
      detail: clean(item.detail, 250)
    }));
  const purityRaw = 100 - intel.risk;
  const purity = Math.round(purityRaw);
  const networkType = clean(intel.type, 40).toLowerCase();
  return {
    status: unavailable ? 'partial' : 'ok',
    ip, purity, risk: intel.risk, level: levelOf(purityRaw),
    networkType, property: propertyOf(networkType), riskLabel: riskLabelOf(purityRaw),
    country, countryName,
    organization: clean(intel.asOrg || intel.isp, 120),
    signals,
    coverage: { available, total: reputation.length, flagged, unavailable },
    source: 'cdnping',
    checkedAt: checkedAt(checkedAtMs),
    errorCode: null
  };
}

function normalizedError(error) {
  if (typeof error?.code === 'string') return error.code;
  return /timeout|timed out|超时/i.test(String(error?.message || error)) ? 'TIMEOUT' : 'REQUEST_FAILED';
}

async function request(ctx, url, asText = false) {
  let response;
  try {
    response = await ctx.http.get(url, {
      policy: POLICY,
      timeout: REQUEST_TIMEOUT_MS,
      credentials: 'omit',
      redirect: 'error',
      headers: {
        'User-Agent': 'Mozilla/5.0',
        'Accept': asText ? 'text/plain' : 'application/json',
        'Cache-Control': 'no-cache'
      }
    });
  } catch (error) {
    throw failure(normalizedError(error));
  }
  if (typeof response?.status !== 'number') throw failure('INVALID_RESPONSE');
  if (response.status < 200 || response.status >= 300) throw failure('HTTP_' + response.status);
  let body;
  try {
    body = await response.text();
  } catch (error) {
    throw failure(normalizedError(error));
  }
  if (typeof body !== 'string' || !body.trim() || body.length > MAX_RESPONSE_CHARS) throw failure('INVALID_RESPONSE');
  if (asText) return body.trim();
  let result;
  try { result = JSON.parse(body); } catch (_) { throw failure('INVALID_RESPONSE'); }
  if (!isRecord(result)) throw failure('INVALID_RESPONSE');
  return result;
}

export async function loadReport(ctx, now = Date.now) {
  let ip = '';
  const localIP = readLocalIPv4(ctx);
  try {
    try {
      const reply = await request(ctx, URLS.ip);
      ip = publicIPv4(reply.ip);
      if (!ip) throw failure('INVALID_IP');
    } catch (_) {
      ip = publicIPv4(await request(ctx, URLS.ipBackup, true));
      if (!ip) throw failure('INVALID_IP');
    }
    const payload = await request(ctx, URLS.report + encodeURIComponent(ip));
    return { ...parseCDNPingReport(payload, ip, now()), localIP };
  } catch (error) {
    const errorCode = normalizedError(error);
    console.log('[NodePurity] ' + BUILD + ' policy=' + POLICY + ' error=' + errorCode);
    return {
      status: 'error', ip, purity: null, risk: null, level: '暂不可用',
      localIP, networkType: '', property: '未知', riskLabel: '未知',
      country: '', countryName: '地区未知', organization: '', signals: [],
      coverage: { available: 0, total: 0, flagged: 0, unavailable: 0 },
      source: 'cdnping', checkedAt: checkedAt(now()), errorCode
    };
  }
}

const C = Object.freeze({
  background: [
    { light: '#FAFAFA', dark: '#1C1C1E' },
    { light: '#EFEFF4', dark: '#111113' }
  ],
  card: { light: '#FFFFFF', dark: '#2C2C2E' },
  ink: { light: '#1C1C1E', dark: '#F2F2F7' },
  muted: { light: '#8E8E93', dark: '#9A9A9F' },
  green: { light: '#1E7E44', dark: '#30D158' },
  blue: { light: '#2677B8', dark: '#80BCF1' },
  amber: { light: '#A96C12', dark: '#F1BE62' },
  red: { light: '#C0392B', dark: '#FF453A' }
});
const text = (value, size, weight = 'regular', color = C.ink, options = {}) => ({
  type: 'text', text: String(value), font: { size, weight }, textColor: color,
  maxLines: 1, minScale: 0.65, ...options
});
const stack = (direction, children, options = {}) => ({
  type: 'stack', direction, children, ...options
});
const row = (children, gap = 0, options = {}) => stack('row', children, {
  alignItems: 'center', gap, ...options
});
const spacer = length => length === undefined ? { type: 'spacer' } : { type: 'spacer', length };
const icon = (name, color, size) => ({
  type: 'image', src: 'sf-symbol:' + name, color, width: size, height: size
});

function errorLabel(code) {
  if (code === 'TIMEOUT') return '查询超时，稍后刷新';
  if (code === 'HTTP_403' || code === 'HTTP_401') return '接口暂时拒绝查询';
  if (code === 'HTTP_429') return '查询频繁，稍后刷新';
  if (code === 'IP_MISMATCH') return '报告与出口 IP 不一致';
  if (code === 'INVALID_IP') return '未取得有效 IPv4';
  if (code === 'INSUFFICIENT_DATA') return '信誉数据不足';
  if (code === 'INVALID_SCORE' || code === 'INVALID_RESPONSE') return '返回数据无法使用';
  return '查询失败，请检查 Other';
}

export function renderWidget(report, family = 'systemMedium', nowMs = Date.now()) {
  const small = String(family).toLowerCase().includes('small');
  const large = /large/i.test(String(family));
  const valid = typeof report.purity === 'number' && Number.isFinite(report.purity) &&
    report.purity >= 0 && report.purity <= 100 && report.status !== 'error';
  // Keep CDNPing's four original bands; round the displayed number only.
  const bandScore = typeof report.risk === 'number' && Number.isFinite(report.risk)
    ? 100 - report.risk : report.purity;
  const scoreColor = !valid ? C.muted : bandScore >= 90 ? C.green :
    bandScore >= 70 ? C.blue : bandScore >= 40 ? C.amber : C.red;
  const property = valid ? propertyOf(report.networkType) : '未知';
  const propertyColor = !valid || property === '未知' ? C.muted :
    property === 'Tor' ? C.red : property === '机房' ? C.amber : C.green;
  const riskLabel = valid ? riskLabelOf(bandScore) : '未知';
  const ip = publicIPv4(report.ip);
  const localIP = ipv4(report.localIP);
  const country = valid ? (clean(report.countryName, 30) || '地区未知') : '暂不可用';
  const countryColor = valid && country !== '地区未知' ? C.green : C.muted;
  const coverage = report.coverage || { available: 0, total: 0, unavailable: 0 };
  const partial = valid && (report.status === 'partial' || coverage.unavailable > 0);
  const note = !valid ? errorLabel(report.errorCode) : partial
    ? '数据未齐 · ' + coverage.available + '/' + coverage.total : '';
  const cfg = small
    ? { padding: 12, icon: 14, title: 13, country: 10, radius: 10,
        cardPadding: [7, 2], label: 9, value: 14, cardGap: 3, gap: 6, height: 62, footer: 7, note: 8 }
    : large
      ? { padding: 16, icon: 18, title: 17, country: 14, radius: 14,
          cardPadding: [16, 6], label: 14, value: 28, cardGap: 8, gap: 12, height: 140, footer: 11, note: 10 }
      : { padding: 13, icon: 16, title: 15, country: 12, radius: 12,
          cardPadding: [11, 5], label: 11, value: 21, cardGap: 4, gap: 8, height: 78, footer: 9, note: 9 };
  const cards = [
    { label: '纯度', value: valid ? String(report.purity) : '--', color: scoreColor },
    { label: '属性', value: property, color: propertyColor },
    { label: '风险', value: riskLabel, color: scoreColor }
  ];
  const buildCard = item => stack('column', [
    spacer(),
    text(item.label, cfg.label, 'bold', item.color, { textAlign: 'center', minScale: 0.75 }),
    spacer(cfg.cardGap),
    text(item.value, cfg.value, 'heavy', item.color, { textAlign: 'center', minScale: 0.55 }),
    spacer()
  ], { alignItems: 'center', flex: 1, height: cfg.height,
    backgroundColor: C.card, borderRadius: cfg.radius, padding: cfg.cardPadding });
  const header = row([
    icon(valid && !partial && bandScore >= 70 ? 'checkmark.shield.fill' : 'shield.lefthalf.filled',
      valid ? scoreColor : C.muted, cfg.icon),
    spacer(3), text('节点检查', cfg.title, 'heavy'), spacer(),
    text(country, cfg.country, 'heavy', countryColor, { minScale: 0.55 })
  ]);
  const bodyChildren = [spacer(), row(cards.map(buildCard), cfg.gap, { height: cfg.height })];
  if (note) bodyChildren.push(spacer(small ? 3 : 5),
    row([spacer(), text(note, cfg.note, 'medium', C.muted), spacer()]));
  bodyChildren.push(spacer());
  const body = stack('column', bodyChildren, { flex: 1, alignItems: 'start' });
  const ipInline = (label, value) => row([
    text(label, cfg.footer, 'medium', C.muted), spacer(4),
    text(value, cfg.footer, 'bold', C.ink, { minScale: 0.58 })
  ]);
  const localLine = ipInline('内网 IP', localIP && localIP !== '0.0.0.0' ? localIP : '未知');
  const exitLine = ipInline('出口 IP', ip || '获取失败');
  const footer = small
    ? stack('column', [localLine, exitLine], { gap: 3, alignItems: 'start' })
    : row([localLine, spacer(), exitLine]);
  return {
    type: 'widget', padding: cfg.padding,
    backgroundGradient: {
      type: 'linear', colors: C.background,
      startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 }
    },
    url: ip ? URLS.page + '/' + ip : URLS.page,
    refreshAfter: new Date(nowMs + REFRESH_MS).toISOString(),
    children: [header, body, footer]
  };
}

export default async function (ctx) {
  const report = await loadReport(ctx);
  return renderWidget(report, ctx.widgetFamily || 'systemMedium');
}
