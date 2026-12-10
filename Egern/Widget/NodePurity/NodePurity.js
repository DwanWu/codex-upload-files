/**
 * 节点纯净度 · CDNPing
 * Build: 20261210-cdnping-1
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

const BUILD = '20261210-cdnping-1';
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

export function publicIPv4(value) {
  if (typeof value !== 'string') return '';
  const ip = value.trim();
  const parts = ip.split('.');
  if (parts.length !== 4 || !parts.every(part => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255)) return '';
  const [a, b, c] = parts.map(Number);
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
  return {
    status: unavailable ? 'partial' : 'ok',
    ip, purity, risk: intel.risk, level: levelOf(purityRaw),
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
    return parseCDNPingReport(payload, ip, now());
  } catch (error) {
    const errorCode = normalizedError(error);
    console.log('[NodePurity] ' + BUILD + ' policy=' + POLICY + ' error=' + errorCode);
    return {
      status: 'error', ip, purity: null, risk: null, level: '暂不可用',
      country: '', countryName: '地区未知', organization: '', signals: [],
      coverage: { available: 0, total: 0, flagged: 0, unavailable: 0 },
      source: 'cdnping', checkedAt: checkedAt(now()), errorCode
    };
  }
}

const C = Object.freeze({
  background: { light: '#F5F6F8', dark: '#17191C' },
  card: { light: '#FFFFFF', dark: '#24272C' },
  ink: { light: '#182330', dark: '#F5F7FA' },
  muted: { light: '#6D7885', dark: '#A2ADBA' },
  divider: { light: '#E2E7EB', dark: '#343B43' },
  green: { light: '#147D64', dark: '#56D6AB' },
  blue: { light: '#2677B8', dark: '#80BCF1' },
  amber: { light: '#A96C12', dark: '#F1BE62' },
  red: { light: '#B9424C', dark: '#FF8B91' }
});
const text = (value, size, weight = 'regular', color = C.ink, options = {}) => ({
  type: 'text', text: String(value), font: { size, weight }, textColor: color,
  maxLines: 1, minScale: 0.7, ...options
});
const stack = (direction, children, options = {}) => ({
  type: 'stack', direction, children, ...options
});
const spacer = length => length === undefined ? { type: 'spacer' } : { type: 'spacer', length };
const icon = (name, color, size) => ({
  type: 'image', src: 'sf-symbol:' + name, color, width: size, height: size
});
const line = () => stack('row', [spacer()], { height: 1, backgroundColor: C.divider });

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

function timeLabel(iso) {
  const timestamp = Date.parse(iso);
  if (!Number.isFinite(timestamp)) return '本次检测';
  return new Date(timestamp + 8 * 60 * 60 * 1000).toISOString().slice(11, 16) + ' 更新';
}

export function renderWidget(report, family = 'systemMedium', nowMs = Date.now()) {
  const small = String(family).toLowerCase().includes('small');
  const large = /large/i.test(String(family));
  const valid = typeof report.purity === 'number' && Number.isFinite(report.purity) &&
    report.purity >= 0 && report.purity <= 100 && report.status !== 'error';
  // CDNPing rounds the displayed number, but chooses the band before rounding.
  const bandScore = typeof report.risk === 'number' && Number.isFinite(report.risk)
    ? 100 - report.risk : report.purity;
  const color = !valid ? C.muted : bandScore >= 90 ? C.green :
    bandScore >= 70 ? C.blue : bandScore >= 40 ? C.amber : C.red;
  const value = valid ? String(report.purity) : '--';
  const label = valid ? report.level : '暂不可用';
  const ip = publicIPv4(report.ip);
  const reportUrl = ip ? URLS.page + '/' + ip : URLS.page;
  const coverage = report.coverage || { available: 0, total: 0, unavailable: 0 };
  const note = valid
    ? (coverage.available + '/' + coverage.total + ' 来源返回')
    : errorLabel(report.errorCode);
  const pill = stack('row', [text(label, small ? 11 : 12, 'semibold', color)], {
    padding: [4, 8], alignItems: 'center',
    backgroundColor: C.card, borderRadius: 7
  });
  const header = stack('row', [
    icon('shield.lefthalf.filled', color, small ? 13 : 15),
    text(small ? '纯净度' : '节点纯净度', small ? 12 : 14, 'semibold'),
    spacer(),
    text('CDNPING', small ? 8 : 10, 'semibold', C.muted)
  ], { gap: 5, alignItems: 'center' });
  let content;
  if (small) {
    content = [
      header,
      spacer(),
      stack('row', [
        text(value, 43, 'bold', color, { minScale: 0.8 }),
        text('/100', 11, 'regular', C.muted)
      ], { gap: 3, alignItems: 'center' }),
      stack('row', [pill, spacer(), text(valid ? report.countryName : 'IPv4', 10, 'regular', C.muted)], { alignItems: 'center' }),
      spacer(),
      text(ip || '等待出口 IP', 11, 'medium', C.ink),
      text(valid ? note : errorLabel(report.errorCode), 9, 'regular', C.muted)
    ];
  } else {
    const scoreColumn = stack('column', [
      stack('row', [
        text(value, large ? 48 : 51, 'bold', color, { minScale: 0.85 }),
        text('/100', 12, 'regular', C.muted)
      ], { gap: 3, alignItems: 'center' }),
      pill
    ], { width: large ? 122 : 119, gap: 3, alignItems: 'start' });
    const details = stack('column', [
      text(valid ? report.countryName : '本次检测', large ? 18 : 16, 'semibold'),
      text(ip || '未取得出口 IPv4', large ? 15 : 13, 'medium', C.ink),
      text(note, 11, 'regular', C.muted, { maxLines: 2, minScale: 0.8 })
    ], { flex: 1, gap: 7, alignItems: 'start' });
    content = [
      header,
      spacer(large ? 8 : 6),
      stack('row', [scoreColumn, details], { gap: 12, alignItems: 'center' })
    ];
    if (large) {
      content.push(spacer(7), line(), spacer(7));
      if (valid) {
        content.push(text('扣分依据', 11, 'semibold', C.muted), spacer(4));
        const signals = Array.isArray(report.signals) ? report.signals.slice(0, 3) : [];
        if (signals.length) {
          for (const item of signals) content.push(stack('row', [
            text(item.label, 11, 'regular', C.ink, { flex: 1 }),
            text('−' + String(item.weight), 11, 'semibold', C.red)
          ], { gap: 8, alignItems: 'center', padding: [1, 0] }));
        } else {
          content.push(text('已返回的数据中未列出扣分项', 12, 'regular', C.muted));
        }
        if (coverage.unavailable) content.push(spacer(4),
          text(coverage.unavailable + ' 个来源暂未返回', 10, 'regular', C.muted));
      } else {
        content.push(text(errorLabel(report.errorCode), 15, 'semibold', C.muted),
          spacer(8), text('本次没有可用分数', 12, 'regular', C.muted));
      }
    }
    content.push(spacer(), line(), spacer(7), stack('row', [
      text('IPv4 · Other', 10, 'medium', C.muted), spacer(),
      text(timeLabel(report.checkedAt), 10, 'regular', C.muted)
    ], { alignItems: 'center' }));
  }
  return {
    type: 'widget',
    backgroundColor: C.background,
    padding: small || large ? 14 : 16,
    url: reportUrl,
    refreshAfter: new Date(nowMs + REFRESH_MS).toISOString(),
    children: content
  };
}

export default async function (ctx) {
  const report = await loadReport(ctx);
  return renderWidget(report, ctx.widgetFamily || 'systemMedium');
}
