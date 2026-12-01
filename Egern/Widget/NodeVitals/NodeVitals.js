/**
 * 节点体检 - NodePulse v2.0（修复版）
 * 保留原版布局；仅接受公网 IPv4，禁止伪造评分，按同一 IP 匹配数据。
 * 国家字段兼容修复；按 Other 规则及手动选择分流，不读取历史策略环境变量。
 * 发布修订：20261201-slow-line-1。
 */
export default async function (ctx) {
  console.log('[NodeVitals] build: 20261201-slow-line-1, routing: rules');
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
  // 允许约30秒的慢响应；模块整体超时为180秒，覆盖最多四批请求。
  const REQUEST_TIMEOUT_MS = 40000;
  const failures = [];
  let conflict = false;
  const get = async (name, url, format = 'json') => {
    const began = Date.now();
    let stage = 'request', httpStatus = null;
    const requestLog = detail => console.log('[NodeVitals] request: ' + JSON.stringify({
      source: name, status: httpStatus, stage, elapsedMs: Date.now() - began,
      timeoutMs: REQUEST_TIMEOUT_MS, ...detail
    }));
    try {
      const opts = {headers: {'User-Agent': 'Mozilla/5.0', 'Accept': format === 'text' ? 'text/plain' : 'application/json,text/plain,*/*'}, timeout: REQUEST_TIMEOUT_MS};
      const resp = await ctx.http.get(url, opts);
      httpStatus = typeof resp.status === 'number' ? resp.status : null;
      stage = 'status';
      if (typeof resp.status === 'number' && (resp.status < 200 || resp.status >= 300)) throw new Error(`HTTP ${resp.status}`);
      stage = 'body';
      const body = await resp.text();
      stage = 'parse';
      const data = format === 'text' ? {ip: clean(body)} : JSON.parse(body);
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('无效响应');
      stage = 'complete';
      requestLog({outcome: 'ok'});
      return data;
    } catch (e) {
      const msg = String(e?.message || e);
      failures.push({name, msg});
      const outcome = httpStatus !== null && (httpStatus < 200 || httpStatus >= 300) ? 'http_error' :
        /timeout|timed out|超时/i.test(msg) ? 'timeout' : stage === 'parse' ? 'invalid_response' : 'request_error';
      requestLog({outcome, error: msg});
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

  // 静态 ISO 3166-1 国家表：运行时不依赖 Intl，也不接受未知占位值。
  const COUNTRY_NAMES = {
    AD:"Andorra", AE:"United Arab Emirates", AF:"Afghanistan", AG:"Antigua & Barbuda",
    AI:"Anguilla", AL:"Albania", AM:"Armenia", AO:"Angola",
    AQ:"Antarctica", AR:"Argentina", AS:"American Samoa", AT:"Austria",
    AU:"Australia", AW:"Aruba", AX:"Åland Islands", AZ:"Azerbaijan",
    BA:"Bosnia & Herzegovina", BB:"Barbados", BD:"Bangladesh", BE:"Belgium",
    BF:"Burkina Faso", BG:"Bulgaria", BH:"Bahrain", BI:"Burundi",
    BJ:"Benin", BL:"St. Barthélemy", BM:"Bermuda", BN:"Brunei",
    BO:"Bolivia", BQ:"Caribbean Netherlands", BR:"Brazil", BS:"Bahamas",
    BT:"Bhutan", BV:"Bouvet Island", BW:"Botswana", BY:"Belarus",
    BZ:"Belize", CA:"Canada", CC:"Cocos (Keeling) Islands", CD:"Congo - Kinshasa",
    CF:"Central African Republic", CG:"Congo - Brazzaville", CH:"Switzerland", CI:"Côte d’Ivoire",
    CK:"Cook Islands", CL:"Chile", CM:"Cameroon", CN:"China",
    CO:"Colombia", CR:"Costa Rica", CU:"Cuba", CV:"Cape Verde",
    CW:"Curaçao", CX:"Christmas Island", CY:"Cyprus", CZ:"Czechia",
    DE:"Germany", DJ:"Djibouti", DK:"Denmark", DM:"Dominica",
    DO:"Dominican Republic", DZ:"Algeria", EC:"Ecuador", EE:"Estonia",
    EG:"Egypt", EH:"Western Sahara", ER:"Eritrea", ES:"Spain",
    ET:"Ethiopia", FI:"Finland", FJ:"Fiji", FK:"Falkland Islands",
    FM:"Micronesia", FO:"Faroe Islands", FR:"France", GA:"Gabon",
    GB:"United Kingdom", GD:"Grenada", GE:"Georgia", GF:"French Guiana",
    GG:"Guernsey", GH:"Ghana", GI:"Gibraltar", GL:"Greenland",
    GM:"Gambia", GN:"Guinea", GP:"Guadeloupe", GQ:"Equatorial Guinea",
    GR:"Greece", GS:"South Georgia & South Sandwich Islands", GT:"Guatemala", GU:"Guam",
    GW:"Guinea-Bissau", GY:"Guyana", HK:"Hong Kong SAR China", HM:"Heard & McDonald Islands",
    HN:"Honduras", HR:"Croatia", HT:"Haiti", HU:"Hungary",
    ID:"Indonesia", IE:"Ireland", IL:"Israel", IM:"Isle of Man",
    IN:"India", IO:"British Indian Ocean Territory", IQ:"Iraq", IR:"Iran",
    IS:"Iceland", IT:"Italy", JE:"Jersey", JM:"Jamaica",
    JO:"Jordan", JP:"Japan", KE:"Kenya", KG:"Kyrgyzstan",
    KH:"Cambodia", KI:"Kiribati", KM:"Comoros", KN:"St. Kitts & Nevis",
    KP:"North Korea", KR:"South Korea", KW:"Kuwait", KY:"Cayman Islands",
    KZ:"Kazakhstan", LA:"Laos", LB:"Lebanon", LC:"St. Lucia",
    LI:"Liechtenstein", LK:"Sri Lanka", LR:"Liberia", LS:"Lesotho",
    LT:"Lithuania", LU:"Luxembourg", LV:"Latvia", LY:"Libya",
    MA:"Morocco", MC:"Monaco", MD:"Moldova", ME:"Montenegro",
    MF:"St. Martin", MG:"Madagascar", MH:"Marshall Islands", MK:"North Macedonia",
    ML:"Mali", MM:"Myanmar (Burma)", MN:"Mongolia", MO:"Macao SAR China",
    MP:"Northern Mariana Islands", MQ:"Martinique", MR:"Mauritania", MS:"Montserrat",
    MT:"Malta", MU:"Mauritius", MV:"Maldives", MW:"Malawi",
    MX:"Mexico", MY:"Malaysia", MZ:"Mozambique", NA:"Namibia",
    NC:"New Caledonia", NE:"Niger", NF:"Norfolk Island", NG:"Nigeria",
    NI:"Nicaragua", NL:"Netherlands", NO:"Norway", NP:"Nepal",
    NR:"Nauru", NU:"Niue", NZ:"New Zealand", OM:"Oman",
    PA:"Panama", PE:"Peru", PF:"French Polynesia", PG:"Papua New Guinea",
    PH:"Philippines", PK:"Pakistan", PL:"Poland", PM:"St. Pierre & Miquelon",
    PN:"Pitcairn Islands", PR:"Puerto Rico", PS:"Palestinian Territories", PT:"Portugal",
    PW:"Palau", PY:"Paraguay", QA:"Qatar", RE:"Réunion",
    RO:"Romania", RS:"Serbia", RU:"Russia", RW:"Rwanda",
    SA:"Saudi Arabia", SB:"Solomon Islands", SC:"Seychelles", SD:"Sudan",
    SE:"Sweden", SG:"Singapore", SH:"St. Helena", SI:"Slovenia",
    SJ:"Svalbard & Jan Mayen", SK:"Slovakia", SL:"Sierra Leone", SM:"San Marino",
    SN:"Senegal", SO:"Somalia", SR:"Suriname", SS:"South Sudan",
    ST:"São Tomé & Príncipe", SV:"El Salvador", SX:"Sint Maarten", SY:"Syria",
    SZ:"Eswatini", TC:"Turks & Caicos Islands", TD:"Chad", TF:"French Southern Territories",
    TG:"Togo", TH:"Thailand", TJ:"Tajikistan", TK:"Tokelau",
    TL:"Timor-Leste", TM:"Turkmenistan", TN:"Tunisia", TO:"Tonga",
    TR:"Türkiye", TT:"Trinidad & Tobago", TV:"Tuvalu", TW:"Taiwan",
    TZ:"Tanzania", UA:"Ukraine", UG:"Uganda", UM:"U.S. Outlying Islands",
    US:"United States", UY:"Uruguay", UZ:"Uzbekistan", VA:"Vatican City",
    VC:"St. Vincent & Grenadines", VE:"Venezuela", VG:"British Virgin Islands", VI:"U.S. Virgin Islands",
    VN:"Vietnam", VU:"Vanuatu", WF:"Wallis & Futuna", WS:"Samoa",
    YE:"Yemen", YT:"Mayotte", ZA:"South Africa", ZM:"Zambia",
    ZW:"Zimbabwe"
  };
  const countryKey = value => {
    const key = clean(value).toLowerCase();
    // N.A. 是缺失占位值；正规 NA 仍是 Namibia 的国家代码。
    return /^n\s*[./]\s*a\.?$/.test(key) ? '' : key.replace(/\./g, '');
  };
  const countryAliases = Object.create(null);
  for (const code of Object.keys(COUNTRY_NAMES)) {
    for (const value of [code, COUNTRY_NAMES[code], COUNTRY_ZH[code]]) {
      const key = countryKey(value);
      if (key) countryAliases[key] = code;
    }
  }
  for (const [alias, code] of Object.entries({
    USA:'US', 'United States of America':'US', UK:'GB', 'Great Britain':'GB',
    'Republic of Korea':'KR', 'Korea, Republic of':'KR', 'South Korea':'KR',
    'Russian Federation':'RU', 'Viet Nam':'VN', 'Macao':'MO', Macau:'MO',
    'Hong Kong':'HK', 'Czech Republic':'CZ', Turkey:'TR'
  })) countryAliases[countryKey(alias)] = code;
  const countryOf = (pure = {}, query = {}, network = {}, report = {}, local = {}) => {
    // 每个字段先归一化再选择，防止 "unknown" 等真值阻断后续有效来源。
    const candidates = [
      ['IPPure', pure.countryCode, pure.country],
      ['IPQuery', query.location?.country_code, query.location?.countryCode, query.location?.country],
      ['ipapi.is', network.location?.country_code, network.cc, network.location?.country, network.country],
      ['IPure.dev', report.geo?.country, report.geo?.countryName],
      ['local GeoIP', local.country]
    ];
    for (const [source, ...values] of candidates) {
      for (const value of values) {
        const code = countryAliases[countryKey(value)];
        if (code) return {code, name: COUNTRY_ZH[code] || COUNTRY_NAMES[code], source};
      }
    }
    return {code: '', name: '未知', source: 'unavailable'};
  };
  const internalIP = ipv4(ctx.device?.ipv4?.address) || '未连接';
  // 恢复原先 IPPure 优先、正常分流的请求方式；备用仅在主接口失效时使用。
  let pureRaw = await get('IPPure', 'https://my.ippure.com/v1/info');
  let exitIP = publicIPv4(pureRaw.ip);
  let query = {};
  let backup = false;
  if (!exitIP || score(pureRaw.fraudScore) === null) {
    const [retry, ipify, ipinfo] = await Promise.all([
      get('IPPure retry', 'https://my.ippure.com/v1/info'),
      get('ipify-v4', 'https://api.ipify.org?format=json'),
      get('IPinfo-v4', 'https://v4.api.ipinfo.io/ip', 'text')
    ]);
    const retryIP = publicIPv4(retry.ip);
    if (retryIP && (!exitIP || (retryIP === exitIP && score(retry.fraudScore) !== null))) {
      pureRaw = retry;
      exitIP = retryIP;
    }
    if (!exitIP) {
      const candidates = [...new Set([ipify.ip, ipinfo.ip].map(publicIPv4).filter(Boolean))];
      conflict = candidates.length > 1;
      if (!conflict && candidates.length === 1) {
        exitIP = candidates[0];
        backup = true;
      }
    }
  }
  if (exitIP) {
    const q = await get('IPQuery lookup', `https://api.ipquery.io/${encodeURIComponent(exitIP)}?format=json`);
    if (publicIPv4(q.ip) === exitIP) query = q;
  } else if (!conflict) {
    const q = await get('IPQuery own IP', 'https://api.ipquery.io/?format=json');
    exitIP = publicIPv4(q.ip);
    if (exitIP) { query = q; backup = true; }
  }
  const pure = exitIP && publicIPv4(pureRaw.ip) === exitIP ? pureRaw : {};
  const risk = query.risk && typeof query.risk === 'object' && !Array.isArray(query.risk) ? query.risk : {};
  const fraudScore = score(pure.fraudScore);
  const riskScore = score(risk.risk_score);
  // IPQuery 策略风险分不等于纯净度；不再据此补出虚假满分。
  // 国家缺失独立触发地理补查；已有评分/属性时不额外请求评分报告。
  const needReport = fraudScore === null || typeof pure.isResidential !== 'boolean';
  const needCountry = !countryOf(pure, query).code;
  let report = {}, network = {}, countryNetwork = {};
  if (exitIP && (needReport || needCountry)) {
    const [alt, net] = await Promise.all([
      needReport ? get('IPure report', `https://ipure.dev/api/v1/ip/${encodeURIComponent(exitIP)}`) : Promise.resolve({}),
      get('ipapi.is lookup', `https://api.ipapi.is/?q=${encodeURIComponent(exitIP)}`)
    ]);
    if (publicIPv4(alt.data?.ip) === exitIP && alt.stale !== true && alt.data.stale !== true &&
      !alt.error && alt.data.scenarioApplicable !== false) report = alt.data;
    if (publicIPv4(net.ip) === exitIP && !net.error) {
      countryNetwork = net;
      // 仅为补国家而新增的请求不改变原有属性、评分与风险判定范围。
      if (needReport) network = net;
    }
  }
  const altPurity = score(report.risk?.purity);
  const purity = fraudScore !== null ? Math.round(100 - fraudScore) : altPurity !== null ? Math.round(altPurity) : null;
  const dc = pure.isDataCenter === true || risk.is_datacenter === true || network.is_datacenter === true || report.usageType === 'hosting' || report.flags?.isHosting === true;
  const residential = pure.isResidential === true || report.usageType === 'residential';
  const mobile = risk.is_mobile === true || network.is_mobile === true || report.usageType === 'mobile';
  let property = '未知';
  if (dc && residential) property = '冲突';
  else if (dc) property = '机房';
  else if (mobile) property = '移动';
  else if (pure.isResidential === true) property = '住宅';
  else if (pure.isResidential === false && residential) property = '冲突';
  else if (residential) property = '住宅';
  else if (pure.isResidential === false) property = '非住宅';
  else if (network.company?.type === 'isp') property = '运营商';
  else if (report.usageType === 'business' || network.company?.type === 'business') property = '商用';
  console.log('[NodeVitals] score source: '+(fraudScore !== null ? 'IPPure' : altPurity !== null ? 'IPure.dev' : 'unavailable')+', IPQuery risk: '+(riskScore === null ? 'unavailable' : riskScore));
  // 低风险必须有真实分数，缺失/错误字段绝不按 0 处理。
  const scores = [fraudScore, riskScore, altPurity === null ? null : 100-altPurity].filter(n => n !== null);
  const highest = scores.length ? Math.max(...scores) : null;
  let riskLevel = '未知';
  if (risk.is_tor === true || report.flags?.isTor === true || network.is_tor === true || (risk.is_vpn === true && risk.is_proxy === true) || (highest !== null && highest >= 65)) riskLevel = '高';
  else if (dc || risk.is_vpn === true || risk.is_proxy === true || report.flags?.isVpn === true || report.flags?.isProxy === true || network.is_vpn || network.is_proxy === true || network.is_abuser === true || (highest !== null && highest >= 25)) riskLevel = '中';
  else if (highest !== null) riskLevel = '低';
  let localGeo = {};
  if (exitIP && typeof ctx.lookupIP === 'function') {
    try { localGeo = ctx.lookupIP(exitIP) || {}; } catch (_) {}
  }
  const countryInfo = countryOf(pure, query, countryNetwork, report, localGeo);
  const region = countryInfo.name;
  console.log('[NodeVitals] country source: ' + countryInfo.source + ', country: ' + region + ', IPv4: ' + (exitIP || 'unavailable'));
  const err = failures.find(x => x.name === 'IPPure')?.msg || '';
  const httpError = err.match(/HTTP (\d{3})/);
  const failLabel = httpError ? 'IPPure '+httpError[1] : /timeout|timed out|超时/i.test(err) ? '请求超时' : '接口不可用';
  const country = conflict ? '出口不一致' : !exitIP ? failLabel : region;
  const purityColor = purity === null ? C.muted : purity >= 90 ? C.green : purity >= 80 ? C.pink : C.red;
  const propertyColor = property === '住宅' ? C.green : property === '机房' ? C.red : property === '非住宅' || property === '冲突' ? C.pink : C.muted;
  const riskColor = riskLevel === '高' ? C.red : riskLevel === '中' ? C.pink : riskLevel === '低' ? C.green : C.muted;
  const countryColor = !exitIP || region === '未知' ? C.muted : C.green;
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
