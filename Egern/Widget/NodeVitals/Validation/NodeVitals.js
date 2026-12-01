/**
 * 节点体检 - NodePulse v2.0（修复版）
 * 保留原版布局；仅接受公网 IPv4，禁止伪造评分，按同一 IP 匹配数据。
 * 未发布候选：IPv4 探测并行、逐源诊断；不覆盖任何策略，保留双源核验。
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
  // 不读取任何历史策略组环境变量。由 Other 规则及用户手动选中的节点决定分流。
  const BUILD = '20261201-v4-country-2';
  const started = Date.now(), deadline = started + 24000;
  const failures = [], notes = [];
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  const log = detail => console.log('[NodeVitals validation] ' + JSON.stringify({build: BUILD, ...detail}));
  log({event: 'start', appVersion: clean(ctx.app?.version), scriptName: clean(ctx.script?.name), routing: 'rules'});
  const get = async (name, url, format = 'json', limit = 8000) => {
    const began = Date.now();
    const detail = {event: 'request', source: name, host: url.split('/')[2], status: null, elapsedMs: 0, outcome: 'pending', ipVersion: null};
    // 调度预算限制新请求；HTTP/脚本超时由 Egern 的官方超时选项处理。
    const remaining = deadline - began;
    if (remaining < 250) {
      detail.outcome = 'budget_exhausted';
      failures.push(name + ': budget exhausted');
      log(detail);
      return {};
    }
    log({event: 'request_start', source: name, host: detail.host, timeoutMs: Math.min(limit, remaining)});
    try {
      const resp = await ctx.http.get(url, {
        timeout: Math.min(limit, remaining), redirect: 'follow',
        headers: {'User-Agent': 'Mozilla/5.0', 'Accept': format === 'text' ? 'text/plain' : 'application/json', 'Cache-Control': 'no-cache'}
      });
      detail.status = resp.status;
      // 每个响应只读取一次；HTTP 错误正文里的服务错误码也保留到诊断日志。
      const body = await resp.text();
      let data;
      try { data = format === 'text' ? {ip: clean(body)} : JSON.parse(body); }
      catch (_) {
        detail.outcome = resp.status === 200 ? 'invalid_json' : 'http_error';
        throw Error(resp.status === 200 ? 'invalid JSON' : 'HTTP ' + resp.status);
      }
      if (object(data?.error)) detail.code = clean(data.error.code);
      if (resp.status !== 200) {
        detail.outcome = 'http_error';
        throw Error('HTTP ' + resp.status + (detail.code ? ' ' + detail.code : ''));
      }
      if (!object(data) || data.error) {
        detail.outcome = 'api_error';
        throw Error('invalid response' + (detail.code ? ' ' + detail.code : ''));
      }
      const record = name === 'IPure.dev' && object(data.data) ? data.data : data;
      const rawIP = clean(record.ip);
      detail.ipVersion = ipv4(rawIP) ? 4 : rawIP.includes(':') ? 6 : null;
      if (publicIPv4(rawIP)) detail.ip = rawIP;
      detail.outcome = detail.ipVersion === 6 ? 'ipv6_ignored' : publicIPv4(rawIP) ? 'ok' : 'invalid_ip';
      if (name === 'IPPure') {
        detail.scoreAvailable = !!publicIPv4(rawIP) && score(record.fraudScore) !== null;
        if (detail.outcome === 'ok' && !detail.scoreAvailable) detail.outcome = 'missing_score';
      } else if (name === 'IPure.dev') detail.scoreAvailable = score(record.risk?.purity) !== null;
      detail.elapsedMs = Date.now() - began;
      notes.push(name + ': ' + detail.outcome);
      log(detail);
      return data;
    } catch (e) {
      const error = clean(String(e?.message || e)).slice(0, 180);
      if (detail.outcome === 'pending') detail.outcome = /timeout|timed out|超时/i.test(error) ? 'timeout' : 'network_error';
      detail.elapsedMs = Date.now() - began;
      detail.error = error;
      failures.push(name + ': ' + error);
      log(detail);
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
  // 至少两个来源确认同一 IPv4、拒绝混用。
  let exitIP='', country='出口待核验',property='未知',riskLevel='未知',purity=null,verified=false,scoreSource='无',countrySource='unavailable';
  {
    const [p,ipify,haz]=await Promise.all([
      get('IPPure','https://my.ippure.com/v1/info'),
      get('ipify','https://api.ipify.org?format=json'),
      get('icanhazip','https://ipv4.icanhazip.com/','text')
    ]);
    const probes = [p.ip, ipify.ip, haz.ip];
    let seen = probes.map(publicIPv4).filter(Boolean), unique = [...new Set(seen)];
    // 仅在未取得两份一致 IPv4 时使用已归入 Other 的第三个 IPv4 端点。
    // 已有冲突不以多数票覆盖；评分始终只使用与核验出口相同的 IP。
    if (unique.length < 2 && seen.length < 2) {
      const extra = await get('IPinfo-v4', 'https://v4.api.ipinfo.io/ip', 'text', 6000);
      probes.push(extra.ip);
      seen = probes.map(publicIPv4).filter(Boolean);
      unique = [...new Set(seen)];
    }
    notes.push('IPv4 probes: '+seen.join(','));
    if(unique.length>1)country='出口不一致';
    else if(seen.length<2)country='出口待核验';
    else{
      exitIP=unique[0];
      const pure=publicIPv4(p.ip)===exitIP?p:{},fraud=score(pure.fraudScore);
      const [q,n,alt]=await Promise.all([
        get('IPQuery','https://api.ipquery.io/'+encodeURIComponent(exitIP)+'?format=json'),
        get('ipapi.is','https://api.ipapi.is/?q='+encodeURIComponent(exitIP)),
        fraud===null?get('IPure.dev','https://ipure.dev/api/v1/ip/'+encodeURIComponent(exitIP)):Promise.resolve({})
      ]);
      const risk=publicIPv4(q.ip)===exitIP&&object(q.risk)?q.risk:{};
      const net=publicIPv4(n.ip)===exitIP?n:{};
      const d=alt.data,stamp=Date.parse(alt.checked_at||d?.queriedAt||'');
      const fresh=Number.isFinite(stamp)&&Date.now()-stamp>=-300000&&Date.now()-stamp<=86400000;
      const report=object(d)&&publicIPv4(d.ip)===exitIP&&!alt.error&&d.stale===false&&alt.stale!==true&&fresh&&d.scenarioApplicable===true?d:{};
      if (object(d) && !Object.keys(report).length) {
        notes.push('IPure.dev: rejected report (IP, age, stale or applicability)');
      }
      let geo={};try{if(typeof ctx.lookupIP==='function')geo=ctx.lookupIP(exitIP)||{};}catch(_){}
      const countryInfo=countryOf(pure,publicIPv4(q.ip)===exitIP?q:{},net,report,geo);
      {
        country=countryInfo.name;countrySource=countryInfo.source;verified=true;
        const altScore=score(report.risk?.purity);
        if(fraud!==null){purity=Math.round(100-fraud);scoreSource='IPPure';}
        else if(altScore!==null){purity=Math.round(altScore);scoreSource='IPure.dev（24小时内报告）';}
        const dc=pure.isDataCenter===true||risk.is_datacenter===true||net.is_datacenter===true||report.usageType==='hosting';
        const res=pure.isResidential===true||report.usageType==='residential';
        const mobile=risk.is_mobile===true||net.is_mobile===true||report.usageType==='mobile';
        if(dc&&res)property='冲突';else if(dc)property='机房';else if(mobile)property='移动';
        else if(pure.isResidential===false&&res)property='冲突';else if(res)property='住宅';
        else if(pure.isResidential===false)property='非住宅';
        else if(net.company?.type==='isp')property='运营商';
        else if(net.company?.type==='business'||report.usageType==='business')property='商用';
        const rs=score(risk.risk_score),scores=[fraud,rs,altScore===null?null:100-altScore].filter(v=>v!==null);
        const highest=scores.length?Math.max(...scores):null;
        if(risk.is_tor===true||net.is_tor===true||report.flags?.isTor===true||(highest!==null&&highest>=65))riskLevel='高';
        else if(dc||risk.is_vpn===true||risk.is_proxy===true||net.is_vpn===true||net.is_proxy===true||net.is_abuser===true||report.flags?.isVpn===true||report.flags?.isProxy===true||(highest!==null&&highest>=25))riskLevel='中';
        else if(highest!==null)riskLevel='低';
      }
    }
  }
  log({event:'result',routing:'rules',elapsedMs:Date.now()-started,notes,failures,verified,exitIP,country,countrySource,scoreSource,purity});
  const purityColor = purity === null ? C.muted : purity >= 90 ? C.green : purity >= 80 ? C.pink : C.red;
  const propertyColor = property === '住宅' ? C.green : property === '机房' ? C.red : property === '非住宅' || property === '冲突' ? C.pink : C.muted;
  const riskColor = riskLevel === '高' ? C.red : riskLevel === '中' ? C.pink : riskLevel === '低' ? C.green : C.muted;
  const countryColor = verified && country !== '未知' ? C.green : C.muted;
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
    icon('checkmark.shield.fill', verified && purity !== null && property !== '冲突' ? C.green : C.muted, iconSize),spacer(3),text('节点体检',titleSize,'heavy',C.main),spacer(),text(country,regionSize,'heavy',countryColor,{maxLines:1,minScale:0.65})
  ],0);
  const ipInline = (label,value,size) => row([text(label,size,'medium',C.muted,{maxLines:1}),spacer(4),text(value,size,'bold',C.main,{maxLines:1,minScale:0.58})],0);
  const centeredBody = (cfg,gap,height) => ({type:'stack',direction:'column',flex:1,children:[spacer(),row(cards.map(x=>buildCard(x,cfg)),gap,{height}),spacer()]});
  const displayIP = exitIP || '未核验';
  const footer = size => row([ipInline('内网 IP',internalIP,size),spacer(),ipInline('出口 IP',displayIP,size)],0);
  if (isSmall) return {type:'widget',padding:12,backgroundGradient,children:[header(14,13,10),centeredBody({radius:10,padding:[7,2,7,2],labelSize:9,valueSize:14,gap:3},6,62),footer(7)]};
  if (isLarge) return {type:'widget',padding:16,backgroundGradient,children:[header(18,17,14),centeredBody({radius:14,padding:[16,6,16,6],labelSize:14,valueSize:28,gap:8},12,140),footer(11)]};
  return {type:'widget',padding:13,backgroundGradient,children:[header(16,15,12),centeredBody({radius:12,padding:[11,5,11,5],labelSize:11,valueSize:21,gap:4},8,78),footer(9)]};
}
