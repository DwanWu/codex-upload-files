import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
const apis={};
for(const [name,helpers] of Object.entries({"AIHotNews":"loadNews,normalizeNews,safeLink,fitNews,layoutProfile,textWidth,wrapText","DailyHuangli":"validCalendarDay,lunarMonthText,lunarDayText,BUNDLED_CALENDAR,fullDay","NodeVitals":""})){
 const code=await readFile(new URL("../Egern/Widget/"+name+"/"+name+".js",import.meta.url),"utf8");
 const a=await import("data:text/javascript;base64,"+Buffer.from(code+"\nexport {"+helpers+"};").toString("base64"));
 apis[name]={...a,widget:a.default};
}

const N=apis.AIHotNews,H={...apis.DailyHuangli,widget:(ctx,t)=>apis.DailyHuangli.widget(ctx,t,{bundle:false,fallback:false})},V=apis.NodeVitals,T=Date.parse("2026-11-27T15:00:00+08:00"),M=60000;
const resp=(status,body,headers={})=>({status,headers,text:async()=>JSON.stringify(body)}),fail=()=>{throw Error("offline")};
function mock(fn,kv=new Map(),widgetFamily="systemMedium",env={}){
 const calls=[];return {calls,kv,widgetFamily,env,device:{ipv4:{address:"192.168.1.2"}},storage:{getJSON:k=>JSON.parse(kv.get(k)||"null"),setJSON:(k,v)=>kv.set(k,JSON.stringify(v))},http:{get:async(u,o)=>{calls.push({u,o});return fn(u,o)}}};
}
const flat=JSON.stringify, families=["systemSmall","systemMedium","systemLarge"];
const hot={schemaVersion:1,count:4,items:[{rank:3,id:"c",title:"AI 第三条",links:{story:"https://aihot.news/story/c"}},{rank:1,id:"a",title:"AI 第一条",links:{aihot:"/items/a"}},{rank:2,id:"a",title:"AI 第一条",links:{story:"/story/a"}},{rank:4,id:"bad",title:"测试链接",links:{story:"https://evil.example/story/x"}}]};
let ctx=mock(()=>resp(200,hot,{etag:'"abc"'})),n=await N.loadNews(ctx,T,3);
assert.equal(n.items.length,3);assert.equal(n.items[0].title,"AI 第一条");assert.equal(n.items[0].url,"https://aihot.news/items/a");assert.equal(n.items[2].url,"https://aihot.news/hot");assert.equal(ctx.calls.length,1);assert.ok(ctx.calls[0].u.startsWith("https://aihot.news/"));
for(const [a,b] of [["javascript:alert(1)","https://aihot.news/hot"],["https://aihot.virxact.com/story/c","https://aihot.news/story/c"],["https://aihot.news.evil.com/story/c","https://aihot.news/hot"]])assert.equal(N.safeLink(a),b);
assert.equal(N.normalizeNews({items:[]},"hot",T),null);assert.equal(N.normalizeNews({...hot,count:99},"hot",T),null);
let cache=mock(fail,ctx.kv);n=await N.loadNews(cache,T+M,3);assert.equal(cache.calls.length,0);assert.equal(n.items.length,3);
let etag=mock((u,o)=>{assert.equal(o.headers["If-None-Match"],'"abc"');return resp(304,null)},ctx.kv);n=await N.loadNews(etag,T+15*M,3);assert.equal(n.items.length,3);assert.equal(n.cached,false);assert.equal(etag.calls.length,1);
let offline=mock(fail,ctx.kv);n=await N.loadNews(offline,T+30*M,3);assert.equal(n.cached,true);assert.equal(n.items.length,3);assert.equal(offline.calls.length,2);
let backoff=mock(fail,ctx.kv);n=await N.loadNews(backoff,T+31*M,3);assert.equal(backoff.calls.length,0);assert.equal(n.cached,true);
n=await N.loadNews(mock(fail,ctx.kv),T+7*60*M,3);assert.equal(n.items.length,0);
for(const status of [429,503]){const limited=mock(()=>resp(status,null,{"retry-after":"1800"}));n=await N.loadNews(limited,T,3);assert.equal(limited.calls.length,1);assert.equal(Date.parse(n.refreshAfter)-T,30*M);const next=mock(fail,limited.kv);await N.loadNews(next,T+M,3);assert.equal(next.calls.length,0)}
const picked=mock(u=>u.includes("hot-topics")?resp(200,{schemaVersion:1,count:0,items:[]}):resp(200,{schemaVersion:1,count:2,items:[{id:"p",title:"备用新闻",publishedAt:new Date(T-60*M).toISOString(),links:{aihot:"/items/p"}},{id:"o",title:"过期新闻",publishedAt:new Date(T-25*60*M).toISOString()}]}));n=await N.loadNews(picked,T,3);assert.equal(n.mode,"selected");assert.equal(n.items.length,1);assert.equal(n.items[0].title,"备用新闻");
for(const f of families){const w=await N.widget(mock(()=>resp(200,hot),new Map(),f),T);assert.equal(w.type,"widget");assert.ok(flat(w).includes("智能热搜"));assert.ok(Number.isFinite(Date.parse(w.refreshAfter)))}

// Official title-only list contract; no story or summary requests.
const sid=i=>"00000000-0000-4000-8000-"+String(i).padStart(12,"0"),stamp=new Date(T-60000).toISOString();
const newsItem=i=>({rank:i,id:"item-"+i,storyPublicId:sid(i),title:"测试模型"+i+"发布新功能",latestAt:stamp,links:{story:"https://aihot.news/story/"+sid(i)}});
const fullHot={schemaVersion:1,count:10,items:Array.from({length:10},(_,i)=>newsItem(i+1))};
const shortHot={...fullHot,count:3,items:fullHot.items.slice(0,3)};
const picks={schemaVersion:1,items:[{...newsItem(1),publishedAt:stamp,summary:"重复事件不得补入"},...Array.from({length:5},(_,i)=>({id:"pick-"+i,title:"精选资讯"+(i+1),summary:"不展示这段摘要",publishedAt:stamp,links:{aihot:"/items/pick-"+i}}))],page:{count:6,hasMore:false,nextCursor:null}};
const newsRoutes=u=>u.includes("hot-topics")?resp(200,shortHot):u.includes("/items?")?resp(200,picks):fail();
let nc=mock(newsRoutes),nr=await N.loadNews(nc,T,5);
assert.equal(nr.items.length,5);assert.equal(nr.mode,"mixed");assert.equal(nr.items[0].storyId,sid(1));assert.equal(nr.items[3].id,"pick-0");assert.ok(nr.items.every(i=>!Object.hasOwn(i,"summary")&&!Object.hasOwn(i,"reportSummary")));assert.equal(nc.calls.length,2);
const cachedTitle=mock(fail,nc.kv);nr=await N.loadNews(cachedTitle,T+M,5);assert.equal(cachedTitle.calls.length,0);assert.equal(nr.items.length,5);assert.equal(nr.items[0].title,newsItem(1).title);
const rerun=mock(newsRoutes,nc.kv);nr=await N.loadNews(rerun,T+15*M,5);assert.equal(rerun.calls.length,2);assert.equal(nr.items.length,5);
assert.equal(N.normalizeNews({...picks,page:{count:100}},"selected",T),null);
const selectedOnly=mock(u=>u.includes("hot-topics")?resp(503,{}):resp(200,picks));
nr=await N.loadNews(selectedOnly,T,5);assert.equal(nr.items.length,0);assert.equal(selectedOnly.calls.length,1);
const picksOnly=mock(u=>u.includes("hot-topics")?resp(404,{}):resp(200,picks));nr=await N.loadNews(picksOnly,T,5);assert.equal(nr.items.length,5);assert.equal(nr.mode,"selected");
const noFill=mock(u=>u.includes("hot-topics")?resp(200,{schemaVersion:1,count:1,items:[newsItem(1)]}):resp(200,{schemaVersion:1,items:[],page:{count:0}}));
nr=await N.loadNews(noFill,T,5);assert.equal(nr.items.length,1);assert.equal(nr.mode,"hot");assert.equal(noFill.calls.length,3);
const fillRecent=mock(u=>u.includes("hot-topics")?resp(200,shortHot):u.includes("mode=selected")?resp(200,{schemaVersion:1,items:[],page:{count:0}}):u.includes("mode=all")?resp(200,picks):fail());
nr=await N.loadNews(fillRecent,T,5);assert.equal(nr.items.length,5);assert.equal(nr.mode,"mixed");assert.equal(fillRecent.calls.length,3);
const strict=mock(u=>u.includes("hot-topics")?resp(200,fullHot):fail());
nr=await N.loadNews(strict,T,8);assert.equal(nr.items.length,8);assert.equal(strict.calls.length,1);
function newsRows(w){const all=[];function walk(v){if(v?.type==="stack"&&v.url&&typeof v.height==="number")all.push(v);for(const c of v?.children||[])walk(c)}walk(w);return all}
function textNodes(w){const out=[];function walk(v){if(v?.type==="text")out.push(v.text);for(const c of v?.children||[])walk(c)}walk(w);return out}
const hardCases=[
 {title:"GPT-6.2 模型已发布",summary:"不得使用的摘要"},
 {title:"Anthropic 将 Claude Messages API 从 Python 迁至 Rust",summary:"不得使用的摘要"},
 {title:"中文（带括号）模型 GPT-6.2.1 与 API 版本 2.0 正式发布"},
 {title:"Nvidia 暂停向东南亚四国发运服务器"},
 {title:"FCC批准SpaceX部署百万颗AI卫星"},
 {title:"OpenAI修复GPT-6.2计费错误并补偿用户"},
 {title:"Sand.ai 发布 MAGI-2，上线渠道与定价说法不一"},
 {title:"包含…省略号的标题"},
 {title:"A".repeat(300)},
 {title:"A".repeat(481)},
 {title:"发布测试......"}
];
for(const f of families){
 const p=N.layoutProfile(f);
 for(const item of hardCases){
  const fit=N.fitNews(item,p);
  if(fit){
   assert.equal(fit.text,item.title);
   assert.equal(fit.kind,"title");assert.deepEqual(fit.lines,[item.title]);
   assert.ok(N.textWidth(fit.text)*(fit.scale||1)<=p.budget+0.00001);
   assert.ok(p.font*fit.scale>=p.minFont-0.00001);
   assert.ok(!/(?:…|⋯|\.{3,}|．{3,}|\n)/.test(fit.text));
  }
 }
 for(const invalid of hardCases.slice(-4))assert.equal(N.fitNews(invalid,p),null);
 const ctx2=mock(u=>u.includes("hot-topics")?resp(200,fullHot):fail(),new Map(),f),widget=await N.widget(ctx2,T);
 const rows=newsRows(widget);assert.equal(rows.length,f==="systemLarge"?8:5);
 for(let i=0;i<rows.length;i++){
  const r=rows[i];assert.equal(r.alignItems,"center");assert.equal(r.children.length,3);
  assert.equal(r.children[0].width,p.badge);assert.equal(r.children[0].children[0].textAlign,"left");
  const t=r.children[1];assert.equal(t.type,"text");assert.equal(t.text,newsItem(i+1).title);
  assert.equal(t.textAlign,"left");assert.equal(t.maxLines,1);assert.equal(t.flex,undefined);
  assert.equal(r.children[2].type,"spacer");assert.equal(r.children[2].length,undefined);
  assert.equal(t.text.split("\n").length,1);
  assert.ok(N.textWidth(t.text)*t.font.size<=p.budget*p.font+0.0001);
  assert.ok(t.font.size>=p.minFont-0.00001);
 }
 const list=widget.children.find(x=>x.type==="stack"&&x.direction==="column"&&x.children.some(r=>r.url));assert.ok(list);assert.equal(list.alignItems,"start");
 const rules=list.children.filter(x=>x.height===0.5);assert.equal(rules.length,0);
 assert.equal(list.children.length,rows.length);
 assert.ok(list.children.every(x=>x.url&&x.height===p.rowHeight));
 function hasRule(x){return x?.height===0.5||x?.underline===true||(x?.children||[]).some(hasRule)}
 assert.ok(!hasRule(widget));
 assert.ok(textNodes(widget).every(x=>!/(?:…|⋯|\.{3,}|．{3,})/.test(x)));
 assert.equal(ctx2.calls.length,1);
 const [top,right,bottom,left]=p.padding,expectedHeight=p.count*p.rowHeight+top+bottom+(p.header+4)+(p.footer+3)+p.gap;
 assert.ok(expectedHeight<=(f==="systemLarge"?382:170));
 assert.ok(p.budget*p.font+p.badge+8+left+right<(f==="systemSmall"?170:364));
 const invalidHot={...fullHot,items:[{...newsItem(1),title:"太长的标题".repeat(70)},{...newsItem(2),title:"源标题……"},...fullHot.items.slice(2)]};
 const bypass=mock(u=>u.includes("hot-topics")?resp(200,invalidHot):fail(),new Map(),f);
 const skipped=await N.widget(bypass,T);
 assert.equal(newsRows(skipped).length,p.count);
 assert.equal(newsRows(skipped)[0].children[1].text,newsItem(3).title);
 assert.equal(bypass.calls.length,1);
}
const mp=N.layoutProfile("systemMedium");
assert.equal(N.fitNews({title:"模型发布",summary:"模型发布了新功能。"},mp).text,"模型发布");
const longfit=N.fitNews(hardCases[1],mp);assert.ok(longfit);assert.ok(longfit.scale<1);assert.equal(longfit.text,hardCases[1].title);
assert.equal(N.wrapText("超长英文单词"+"A".repeat(50),12),null);
assert.deepEqual(N.wrapText("甲乙丙丁",11),["甲乙丙丁"]);
const unfitHot={schemaVersion:1,count:3,items:[{...newsItem(1),title:"长标题".repeat(100)},newsItem(2),newsItem(3)]};
const topUp=mock(u=>u.includes("hot-topics")?resp(200,unfitHot):resp(200,picks),new Map(),"systemMedium");
const topUpWidget=await N.widget(topUp,T);assert.equal(newsRows(topUpWidget).length,5);assert.equal(topUp.calls.length,2);
assert.equal(newsRows(topUpWidget)[0].children[1].text,newsItem(2).title);
const oldKey="AIHotNews.v2.summary",oldKV=new Map([[oldKey,JSON.stringify({hot:{items:fullHot.items.map(x=>({...x,summary:"旧摘要",reportSummary:"旧综述"})),checked:T,etag:""},stories:{[sid(1)]:{summary:"旧详情",checked:T}},retryAt:0})]]);
const migrated=mock(fail,oldKV,"systemMedium");const migratedWidget=await N.widget(migrated,T+M);
assert.equal(newsRows(migratedWidget).length,5);assert.equal(migrated.calls.length,0);assert.ok(!oldKV.get(oldKey).includes("旧摘要"));assert.ok(!oldKV.get(oldKey).includes("旧详情"));
assert.ok(!Object.hasOwn(JSON.parse(oldKV.get(oldKey)),"stories"));

function lunar(d){const p=new Intl.DateTimeFormat("zh-CN-u-ca-chinese",{year:"numeric",month:"long",day:"numeric",timeZone:"Asia/Shanghai"}).formatToParts(new Date(d+"T04:00:00Z"));return {m:H.lunarMonthText(p.find(x=>x.type==="month").value),d:H.lunarDayText(p.find(x=>x.type==="day").value)}}
const ds=["2026-11-27","2026-11-28","2026-11-30","2026-12-01","2026-12-31","2027-01-01","2027-02-06"];
function prim(d){const l=lunar(d),[y,m,n]=d.split("-");return {year:y,month:m,day:n,lMonth:l.m,lDate:l.d,gzYear:"丙午",gzMonth:"己亥",gzDate:"甲子",animal:"马",suit:"祭祀.出行",avoid:"动土",festivalList:"测试节日",jiri:"1"}}
function sec(d,short=false){const l=lunar(d),[y,m,n]=d.split("-");return {day:short?n:d,title:y+"年 "+Number(m)+"月 (大) 星期五",lunar:l.m+"月"+l.d,ganzhi:"丙午年 【马年】 己亥月 甲子日",yi:["祭祀","出行"],ji:["动土"],festival:"测试节日",details:{"生肖":"马","星宿":"角宿"}}}
const source=u=>u.includes("openApiData")?resp(200,{data:ds.map(prim)}):resp(200,ds.map((d,i)=>sec(d,i%2===1)));
ctx=mock(source);let w=await H.widget(ctx,T);
assert.equal(ctx.calls.length,2);assert.ok(flat(w).includes("祭祀"));assert.ok(flat(w).includes("农历"+lunar(ds[0]).m+"月"+lunar(ds[0]).d));assert.ok(flat(w).includes("2026年11月27日"));
cache=mock(fail,ctx.kv);w=await H.widget(cache,T+M);assert.equal(cache.calls.length,0);assert.ok(flat(w).includes("祭祀"));
w=await H.widget(cache,Date.parse("2026-11-28T00:01:00+08:00"));assert.equal(cache.calls.length,0);assert.ok(flat(w).includes("2026年11月28日"));assert.ok(flat(w).includes("农历"+lunar(ds[1]).m+"月"+lunar(ds[1]).d));
let later=mock(fail,ctx.kv);w=await H.widget(later,Date.parse("2026-11-30T22:00:00+08:00"));assert.equal(later.calls.length,2);assert.ok(flat(w).includes("祭祀"));assert.ok(flat(w).includes("2026年11月30日"));
w=await H.widget(mock(fail,ctx.kv),Date.parse("2026-12-01T00:00:00+08:00"));assert.ok(!flat(w).includes("祭祀"));assert.ok(flat(w).includes("2026年12月1日"));
for(const short of [true,false]){w=await H.widget(mock(u=>u.includes("openApiData")?resp(404,{}):resp(200,[sec(ds[0],short)])),T);assert.ok(flat(w).includes("祭祀"))}
w=await H.widget(mock(u=>u.includes("openApiData")?resp(404,{}):resp(200,[{...sec(ds[0],true),title:"2026年10月 星期五"}])),T);assert.ok(!flat(w).includes("祭祀"));
w=await H.widget(mock(u=>u.includes("openApiData")?resp(200,[{...prim(ds[0]),lDate:"初一"}]):resp(200,[sec(ds[0])])),T);assert.ok(flat(w).includes("农历"+lunar(ds[0]).m+"月"+lunar(ds[0]).d));
for(const f of families){const t=Date.parse("2026-12-31T23:59:00+08:00");w=await H.widget(mock(source,new Map(),f),t);assert.equal(w.type,"widget");assert.equal(Date.parse(w.refreshAfter),t+M);assert.ok(flat(w).includes("祭祀"));w=await H.widget(mock(source,new Map(),f),Date.parse("2027-01-01T00:01:00+08:00"));assert.ok(flat(w).includes("农历"+lunar(ds[5]).m+"月"+lunar(ds[5]).d))}
assert.equal(H.validCalendarDay({lMonth:"",lDate:"初一"}),null);assert.equal(H.lunarDayText("21"),"廿一");
// Verified bundled calendar and API failover.
const embedded=apis.DailyHuangli;
for(const key of Object.keys(embedded.BUNDLED_CALENDAR)){
 const c=mock(fail);let data;
 const w=await embedded.widget(c,Date.parse(key+"T12:00:00+08:00"),{capture:x=>data=x});
 assert.equal(w.type,"widget");assert.equal(c.calls.length,0);assert.equal(data.source,"预载");assert.ok(embedded.fullDay(data.day));assert.ok(!flat(w).includes('"text":"预载"'));assert.ok(flat(w).includes('"text":"每日黄历"'));
}
assert.ok(Object.keys(embedded.BUNDLED_CALENDAR).length>=28);
const apiFallback=mock(u=>u.includes("raw.githubusercontent.com")?resp(503,{}):u.includes("openApiData")?resp(200,{data:[prim(ds[0])]}):resp(200,[sec(ds[0])]));
let fallbackDay;
await embedded.widget(apiFallback,T,{bundle:false,capture:x=>fallbackDay=x});
assert.equal(apiFallback.calls.length,4);assert.ok(embedded.fullDay(fallbackDay.day));
const encoded=mock(u=>u.includes("raw.githubusercontent.com")?resp(503,{}):u.includes("openApiData")?resp(200,{encoding:"base64",content:Buffer.from(JSON.stringify({data:[prim(ds[0])]})).toString("base64")}):resp(404,{}));
await embedded.widget(encoded,T,{bundle:false,capture:x=>fallbackDay=x});
assert.ok(embedded.fullDay(fallbackDay.day));
// NodeVitals v2.0 regression tests (offline fixtures only).
{
 const ip="8.8.4.4",other="1.0.0.1",P={ip,countryCode:"US",fraudScore:12,isResidential:true};
 const q=(p=ip,s=0,cc="US",flags={})=>({ip:p,location:{country_code:cc},risk:{risk_score:s,is_datacenter:false,is_vpn:false,is_proxy:false,is_tor:false,...flags}});
 const report=(p=ip,purity=94,extra={})=>({data:{ip:p,risk:{purity},usageType:"residential",...extra}});
 const net=(p=ip,type="isp",flags={})=>({ip:p,company:{type},location:{country_code:"US"},...flags});
 const plain=value=>({status:200,text:async()=>value});
 async function run(handler,expected,forbidden=[],env={},family="systemMedium"){
  const c=mock(handler,new Map(),family,env),w=await V.widget(c);
  const nodes=textNodes(w);
  for(const e of expected)assert.ok(nodes.includes(e),"missing "+e);
  for(const f of forbidden)assert.ok(!nodes.includes(f),"unexpected "+f);
  assert.ok(!nodes.some(x=>x.includes("备用")||x.includes("参考")));
  assert.ok(c.calls.every(({o})=>env.NODE_VITALS_POLICY?o.policy===env.NODE_VITALS_POLICY:!Object.hasOwn(o,"policy")));
  assert.ok(c.calls.every(({u})=>!u.includes("api64")&&!u.includes("icanhazip")));
  assert.ok(c.calls.length<=7);return c;
 }
 const primary=u=>u.includes("my.ippure")?resp(200,P):u.includes("ipquery")?resp(200,q()):fail();
 for(const family of families){
  const c=await run(primary,["88","住宅","低","美国",ip],[other],{},family);
  assert.equal(c.calls.length,2);
 }
 await run(primary,["88","美国"],[],{NODE_VITALS_POLICY:"MyProxy"});
 await run(primary,["88","美国"],[],{POLICY:"Other",NODE_POLICY:"Other"});
 const fallback=(s=0,r={},n={},qip=ip,otherIP=ip)=>u=>u.includes("my.ippure")?resp(503,{}):u.includes("ipify")?resp(200,{ip}):u.includes("ipinfo")?plain(otherIP):u.includes("ipquery")?resp(200,q(qip,s)):u.includes("ipure.dev")?resp(200,r):u.includes("ipapi.is")?resp(200,n):fail();
 await run(fallback(),["--","未知","低","美国",ip],["100","住宅"]);
 await run(fallback(0,report(),net()),["94","住宅","低","美国",ip],["100"]);
 await run(fallback(0,{},net()),["--","运营商","美国",ip],["住宅","100"]);
 await run(fallback(0,{},net(ip,"hosting",{is_datacenter:true})),["--","机房","中","美国"],["住宅","100"]);
 await run(fallback(40),["--","中","美国"],["60","100"]);
 await run(fallback(0,report(other),net(other)),["--","未知","美国"],["94","住宅","运营商"]);
 await run(fallback(0,report(ip,94,{stale:true}),net()),["--","运营商"],["94","住宅"]);
 await run(fallback(0,report(ip,null),net()),["--","住宅"],["100","0"]);
 await run(fallback(0,report(ip,0),net()),["0","住宅","高"],["100"]);
 await run(fallback(0,report(ip,100),net()),["100","住宅","低"]);
 await run(fallback(0,{}, {},ip,other),["--","未知","出口不一致","不一致"],[ip,other,"100","住宅","低"]);
 let n=0;
 await run(u=>u.includes("my.ippure")?resp(200,++n===1?{...P,fraudScore:null}:{...P,ip:other}):u.includes("ipify")?resp(200,{ip:other}):u.includes("ipinfo")?plain(other):u.includes("ipquery")?resp(200,q()):resp(503,{}),["--","住宅","美国",ip],[other,"88","100"]);
 await run(u=>u.includes("my.ippure")?resp(200,{...P,fraudScore:0}):resp(200,q()),["100","住宅"]);
 await run(u=>u.includes("my.ippure")?resp(200,P):resp(200,q(other,90,"CN")),["88","美国","低"],["中国","高",other]);
 await run(u=>u.includes("my.ippure")?resp(200,{...P,ip:"2001:db8::1"}):u.includes("ipify")?resp(200,{ip}):u.includes("ipinfo")?plain(ip):u.includes("ipquery")?resp(200,q()):resp(503,{}),["--","美国",ip],["2001:db8::1","100"]);
 await run(fail,["--","未知","接口不可用","获取失败"],["住宅","低","100"]);
 await run(()=>{throw Error("timeout")},["请求超时","获取失败","--"],["100"]);
 await run(()=>{throw Error("unknown policy")},["策略/网络异常","获取失败","--"],["100"],{NODE_VITALS_POLICY:"Missing"});
 await run(u=>u.includes("my.ippure")?resp(200,{...P,countryCode:"CN"}):resp(200,q(ip,0,"CN")),["中国",ip],["美国","中国·检查分流"]);
 await run(()=>resp(503,P),["IPPure 503","获取失败","--"],["88","住宅"]);
}

console.log("Three Egern widget regression suites passed");
