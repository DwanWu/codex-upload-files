/**
 * 节点体检 - NodePulse v2.0（修复版）
 * 保留原版布局；仅接受公网 IPv4，禁止伪造评分，按同一 IP 匹配数据。
 * env.NODE_POLICY：可选，填写 Egern 中真实的策略组名称；未填写则遵循实际分流。
 */
export default async function (ctx) {
  const family = String(ctx.widgetFamily || 'systemMedium').toLowerCase();
  const isSmall = family.includes('small');
  const isLarge = family.includes('large');
  const C = {
    bg: [{ light: '#FAFAFA', dark: '#1C1C1E' }, { light: '#EFEFF4', dark: '#111113' }],
    card: { light: '#FFFFFF', dark: '#2C2C2E' },
    main: { light: '#1C1C1E', dark: '#F2F2F7' },
    muted: { light: '#8E8E93', dark: '#8E8E93' },
    green: { light: '#1E7E44', dark: '#30D158' },
    pink: { light: '#DB2777', dark: '#F472B6' },
    red: { light: '#C0392B', dark: '#FF453A' },
    divider: { light: '#E5E5EA', dark: '#38383A' }
  };
  const backgroundGradient = {type: 'linear', colors: C.bg, startPoint: {x: 0, y: 0}, endPoint: {x: 1, y: 1}};
  const text = (value, size, weight, color, opts = {}) => ({type: 'text', text: String(value ?? ''), font: {size, weight}, textColor: color, ...opts});
  const row = (children, gap = 4, opts = {}) => ({type: 'stack', direction: 'row', alignItems: 'center', gap, children, ...opts});
  const icon = (name, color, size) => ({type: 'image', src: `sf-symbol:${name}`, color, width: size, height: size});
  const spacer = length => length == null ? {type: 'spacer'} : {type: 'spacer', length};
  const clean = s => typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '';
  const ipv4 = s => {
    const v = clean(s);
    const p = v.split('.');
    return p.length === 4 && p.every(x => /^(0|[1-9]\d{0,2})$/.test(x) && Number(x) <= 255) ? v : '';
  };
  const publicIPv4 = s => {
    const v = ipv4(s);
    if (!v) return '';
    const [a,b,c] = v.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 192 && b === 0 && (c === 0 || c === 2)) ||
      (a === 192 && b === 88 && c === 99) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113)) return '';
    return v;
  };
  const score = value => {
    if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+(?:\.\d+)?$/.test(value.trim()))) return null;
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
  };
  const policy = clean(ctx.env?.NODE_POLICY);
  const get = async (name, url, format = 'json') => {
    try {
      const opts = {headers: {'User-Agent': 'Mozilla/5.0', 'Accept': format === 'text' ? 'text/plain' : 'application/json', 'Cache-Control': 'no-cache', 'Pragma': 'no-cache'}, timeout: 8000, credentials: 'omit'};
      if (policy) opts.policy = policy;
      const resp = await ctx.http.get(url, opts);
      if (!Number.isInteger(resp.status) || resp.status < 200 || resp.status >= 300) throw new Error(`HTTP ${resp.status}`);
      const body = await resp.text();
      const data = format === 'text' ? {ip: clean(body)} : JSON.parse(body);
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('无效响应');
      return data;
    } catch (e) {
      console.log(`[NodeVitals] ${name}: ${e?.message || String(e)}`);
      return {};
    }
  };
  const COUNTRY_ZH = {
    US:'美国', CA:'加拿大', GB:'英国', DE:'德国', FR:'法国', NL:'荷兰', BE:'比利时',
    JP:'日本', KR:'韩国', SG:'新加坡', HK:'中国香港', MO:'中国澳门', TW:'中国台湾', CN:'中国',
    AU:'澳大利亚', NZ:'新西兰', IN:'印度', MY:'马来西亚', TH:'泰国', VN:'越南', PH:'菲律宾',
    ID:'印度尼西亚', RU:'俄罗斯', UA:'乌克兰', CH:'瑞士', SE:'瑞典', NO:'挪威', FI:'芬兰',
    DK:'丹麦', IT:'意大利', ES:'西班牙', PT:'葡萄牙', PL:'波兰', IE:'爱尔兰', AE:'阿联酋',
    TR:'土耳其', BR:'巴西', MX:'墨西哥', AR:'阿根廷', CL:'智利', ZA:'南非', IL:'以色列'
  };
  const internalIP = ipv4(ctx.device?.ipv4?.address) || '未连接';
  // 并行探测，避免原脚本串行请求超过默认 10 秒执行时间。
  const [pureRaw, ipify, hazip] = await Promise.all([
    get('IPPure', 'https://my.ippure.com/v1/info'),
    get('ipify-v4', 'https://api.ipify.org?format=json'),
    get('icanhazip-v4', 'https://ipv4.icanhazip.com/', 'text')
  ]);
  const candidates = [...new Set([pureRaw.ip, ipify.ip, hazip.ip].map(publicIPv4).filter(Boolean))];
  let query = {};
  let exitIP = candidates.length === 1 ? candidates[0] : '';
  const conflict = candidates.length > 1;
  if (conflict) console.log('[NodeVitals] 出口 IPv4 不一致：检查分流或负载均衡');
  else if (exitIP) {
    // 指定 IP 查询，避免另一域名分流得到不同 IP 的属性。
    const q = await get('IPQuery lookup', `https://api.ipquery.io/${encodeURIComponent(exitIP)}?format=json`);
    if (publicIPv4(q.ip) === exitIP) query = q;
  } else {
    const q = await get('IPQuery own IP', 'https://api.ipquery.io/?format=json');
    exitIP = publicIPv4(q.ip);
    if (exitIP) query = q;
  }
  const pure = exitIP && publicIPv4(pureRaw.ip) === exitIP ? pureRaw : {};
  const risk = query.risk && typeof query.risk === 'object' && !Array.isArray(query.risk) ? query.risk : {};
  const fraudScore = score(pure.fraudScore);
  const riskScore = score(risk.risk_score);
  // IPQuery 风险评分的定义不同，不替代 IPPure 纯度。
  const purity = fraudScore === null ? null : Math.round(100 - fraudScore);
  const dc = pure.isDataCenter === true || risk.is_datacenter === true;
  let property = '未知';
  if (dc && pure.isResidential === true) property = '冲突';
  else if (dc) property = '机房';
  else if (pure.isResidential === true) property = '住宅';
  else if (pure.isResidential === false) property = '非住宅';
  else if (risk.is_mobile === true) property = '移动';
  // 低风险必须有真实分数，缺失/错误字段绝不按 0 处理。
  const scores = [fraudScore, riskScore].filter(n => n !== null);
  const highest = scores.length ? Math.max(...scores) : null;
  let riskLevel = '未知';
  if (risk.is_tor === true || (risk.is_vpn === true && risk.is_proxy === true) || (highest !== null && highest >= 65)) riskLevel = '高';
  else if (dc || risk.is_vpn === true || risk.is_proxy === true || (highest !== null && highest >= 25)) riskLevel = '中';
  else if (highest !== null) riskLevel = '低';
  const cc = clean(pure.countryCode || query.location?.country_code || query.location?.countryCode).toUpperCase();
  const country = conflict ? '出口不一致' : !exitIP ? '检测失败' : COUNTRY_ZH[cc] || clean(pure.country || query.location?.country) || '未知';
  const purityColor = purity === null ? C.muted : purity >= 90 ? C.green : purity >= 80 ? C.pink : C.red;
  const propertyColor = property === '住宅' ? C.green : property === '机房' ? C.red : property === '非住宅' || property === '冲突' ? C.pink : C.muted;
  const riskColor = riskLevel === '高' ? C.red : riskLevel === '中' ? C.pink : riskLevel === '低' ? C.green : C.muted;
  const countryColor = !exitIP || country === '未知' ? C.muted : C.green;
  const cards = [
    {label:'纯度', value: purity === null ? '--' : String(purity), color:purityColor},
    {label:'属性', value:property, color:propertyColor},
    {label:'风险', value:riskLevel, color:riskColor}
  ];
  const buildCard = (item, cfg) => ({
    type:'stack', direction:'column', alignItems:'center', flex:1,
    backgroundColor:C.card, borderRadius:cfg.radius, padding:cfg.padding,
    children:[spacer(), text(item.label,cfg.labelSize,'bold',item.color,{maxLines:1,minScale:0.75}),spacer(cfg.gap),text(item.value,cfg.valueSize,'heavy',item.color,{maxLines:1,minScale:0.55}),spacer()]
  });
  const header = (iconSize,titleSize,regionSize) => row([
    icon('checkmark.shield.fill', exitIP && purity !== null && property !== '冲突' ? C.green : C.muted, iconSize),spacer(3),text('节点体检',titleSize,'heavy',C.main),spacer(),text(country,regionSize,'heavy',countryColor,{maxLines:1,minScale:0.65})
  ],0);
  const ipInline = (label,value,size) => row([text(label,size,'medium',C.muted,{maxLines:1}),spacer(4),text(value,size,'bold',C.main,{maxLines:1,minScale:0.58})],0);
  const centeredBody = (cfg,gap,height) => ({type:'stack',direction:'column',flex:1,children:[spacer(),row(cards.map(x=>buildCard(x,cfg)),gap,{height}),spacer()]});
  const displayIP = exitIP || (conflict ? '不一致' : '获取失败');
  const footer = size => row([ipInline('内网 IP',internalIP,size),spacer(),ipInline('出口 IP',displayIP,size)],0);
  if (isSmall) return {type:'widget',padding:12,backgroundGradient,children:[header(14,13,10),centeredBody({radius:10,padding:[7,2,7,2],labelSize:9,valueSize:14,gap:3},6,62),footer(7)]};
  if (isLarge) return {type:'widget',padding:16,backgroundGradient,children:[header(18,17,14),centeredBody({radius:14,padding:[16,6,16,6],labelSize:14,valueSize:28,gap:8},12,140),footer(11)]};
  return {type:'widget',padding:13,backgroundGradient,children:[header(16,15,12),centeredBody({radius:12,padding:[11,5,11,5],labelSize:11,valueSize:21,gap:4},8,78),footer(9)]};
}
