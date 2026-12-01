/**
 * 节点体检 - NodePulse v2.0（修复版）
 * 保留原版布局；仅接受公网 IPv4，禁止伪造评分，按同一 IP 匹配数据。
 * 独立验证版：显式策略、双源IPv4核验、同IP数据、无伪评分。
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
  const policy = typeof ctx.env?.NODE_VITALS_POLICY === 'string' ? ctx.env.NODE_VITALS_POLICY.trim() : '';
  const configured = !!policy && !['DIRECT','REJECT'].includes(policy.toUpperCase());
  const expected = clean(ctx.env?.NODE_VITALS_COUNTRY).toUpperCase();
  const failures=[], notes=[];
  const get=async(name,url,format='json')=>{
    if(!configured)return {};
    try{
      const resp=await ctx.http.get(url,{policy,timeout:9000,redirect:'follow',headers:{'User-Agent':'Mozilla/5.0','Accept':format==='text'?'text/plain':'application/json','Cache-Control':'no-cache'}});
      if(resp.status!==200)throw Error('HTTP '+resp.status);
      const body=await resp.text();
      const data=format==='text'?{ip:clean(body)}:JSON.parse(body);
      if(!data||typeof data!=='object'||Array.isArray(data)||data.error)throw Error('无效响应');
      notes.push(name+': OK');
      return data;
    }catch(e){failures.push(name+': '+String(e?.message||e));return {};}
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
  // 独立验证模块：显式策略、至少两个来源确认同一 IPv4、拒绝混用。
  let exitIP='', country='配置策略组',property='未知',riskLevel='未知',purity=null,verified=false,scoreSource='无';
  if(configured){
    const [p,ipify,haz]=await Promise.all([
      get('IPPure','https://my.ippure.com/v1/info'),
      get('ipify','https://api.ipify.org?format=json'),
      get('icanhazip','https://ipv4.icanhazip.com/','text')
    ]);
    const seen=[p.ip,ipify.ip,haz.ip].map(publicIPv4).filter(Boolean),unique=[...new Set(seen)];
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
      const risk=publicIPv4(q.ip)===exitIP&&q.risk&&typeof q.risk==='object'?q.risk:{};
      const net=publicIPv4(n.ip)===exitIP?n:{};
      const d=alt.data,stamp=Date.parse(alt.checked_at||d?.queriedAt||'');
      const fresh=Number.isFinite(stamp)&&Date.now()-stamp>=-300000&&Date.now()-stamp<=86400000;
      const report=d&&publicIPv4(d.ip)===exitIP&&!alt.error&&d.stale===false&&alt.stale!==true&&fresh&&d.scenarioApplicable===true?d:{};
      let geo={};try{if(typeof ctx.lookupIP==='function')geo=ctx.lookupIP(exitIP)||{};}catch(_){}
      const cc=clean(pure.countryCode||(publicIPv4(q.ip)===exitIP?q.location?.country_code:'')||net.location?.country_code||geo.country).toUpperCase();
      if(expected&&(!/^[A-Z]{2}$/.test(expected)||cc!==expected)){country='地区不符';exitIP='';}
      else{
        country=COUNTRY_ZH[cc]||(cc.length===2?cc:'未知');verified=true;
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
  console.log('[NodeVitals validation] '+JSON.stringify({configured,notes,failures,verified,country,scoreSource}));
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
