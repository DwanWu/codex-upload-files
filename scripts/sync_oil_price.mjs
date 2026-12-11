// Node.js 24 LTS, no third-party dependencies. Same parsers as Egern.
import {readFile,writeFile,rename} from "node:fs/promises";
import {setTimeout as sleep} from "node:timers/promises";
const dir = new URL("../Egern/Widget/DailyOilPrice/", import.meta.url);
const code = await readFile(new URL("DailyOilPrice.js",dir),"utf8");
const api = await import("data:text/javascript;base64,"+Buffer.from(code+"\nexport {collectSnapshot,normalize,bj,SRC,refreshHolidayYears,publicationDecision,applyDecision};").toString("base64"));
const file=new URL("prices.json",dir);
const original=JSON.parse(await readFile(file,"utf8"));
const startDay=api.bj(Date.now());
if(!api.normalize(original,startDay))throw Error("Existing snapshot invalid; refuse overwrite");

// The workflow may also repeat this script after a concurrent push. Cap each
// invocation independently, including body reads and optional holiday discovery.
const deadline=performance.now()+68000;
async function get(url,until=deadline){
  const host=new URL(url).hostname;
  try{
    const remaining=Math.ceil(until-performance.now());
    if(remaining<=0)throw Error("time budget exhausted");
    const signal=AbortSignal.timeout(Math.min(9000,remaining));
    const response=await fetch(url,{signal,headers:{"User-Agent":"Mozilla/5.0","Accept":"text/html,application/json,*/*","Cache-Control":"no-cache"},redirect:"follow"});
    const reader=response.body?.getReader();
    try{
      if(!response.ok||!response.url.startsWith("https://"))throw Error("HTTP "+response.status);
      if(["www.gov.cn","sousuo.www.gov.cn","www.ndrc.gov.cn","drc.gd.gov.cn"].includes(host)&&new URL(response.url).hostname!==host)throw Error("Unexpected official redirect");
      if(!reader)throw Error("empty response");
      let size=0;const chunks=[];
      while(true){
        const {done,value}=await reader.read();
        if(done)break;
        size+=value.length;
        if(size>4000000)throw Error("oversized response");
        chunks.push(value);
      }
      if(!size)throw Error("empty response");
      return Buffer.concat(chunks).toString("utf8");
    }finally{if(reader)await reader.cancel().catch(()=>{})}
  }catch(e){
    console.warn("Source unavailable",host,e.cause?.code||e.name,e.message);
    throw e;
  }
}

const holidayDeadline=Math.min(deadline,performance.now()+12000);
const holidayYears=await api.refreshHolidayYears(url=>get(url,holidayDeadline),original.holidayYears,startDay);
let base={...original,holidayYears},result,decision,today;
const backoff=[2000,5000];
for(let i=0;i<=backoff.length;i++){
  // Re-parse the same responses on a Beijing date boundary. Never reuse
  // failed requests across retries or publish a pre-midnight interpretation.
  const reads=new Map();
  const read=url=>{
    if(!reads.has(url))reads.set(url,get(url));
    return reads.get(url);
  };
  const now=Date.now();
  today=api.bj(now);
  result=await api.collectSnapshot(read,base,now);
  const finished=Date.now();
  if(api.bj(finished)!==today){
    today=api.bj(finished);
    console.log("Beijing date changed; rechecking",today);
    result=await api.collectSnapshot(read,base,finished);
  }
  const checked=api.normalize(result.snapshot,today);
  if(!checked)throw Error("Invalid snapshot");
  if(checked.records[0].date<base.records[0].date){
    // Only an explicit cancellation/correction can revoke a previously inherited price.
    const corrected=api.applyDecision({...base,calendarNotice:checked.calendarNotice},today);
    if(checked.records[0].date<corrected.records[0].date)throw Error("Regressing snapshot");
  }
  decision=api.publicationDecision(original,result,today);
  console.log(JSON.stringify({attempt:i+1,today,latest:checked.records[0].date,...result.diagnostics,...decision}));
  if(decision.publish&&!decision.calendarOnly&&!result.diagnostics.stale)break;
  if(i===backoff.length||performance.now()+backoff[i]+1000>=deadline)break;
  // Preserve any validated notice across transient failures on the next try.
  base=result.snapshot;
  console.warn("Retrying in",backoff[i],"ms:",decision.reason||"pending cycle or calendar-only update");
  await sleep(backoff[i]);
}
if(!decision.publish)throw Error(decision.reason);
if(decision.calendarOnly)console.warn("Publishing verified calendar metadata; existing prices retained/stale status preserved");

// An absent 98 quote must never veto confirmed 92/95 prices. Only on the
// effective day, give those two quote sources one short, independent retry.
const row=result.snapshot.records[0];
if(!decision.calendarOnly&&!result.diagnostics.stale&&row.date===today&&row.p98==null&&performance.now()+1000<deadline){
  const until=Math.min(deadline,performance.now()+5000);
  try{
    const quoteOnly=async url=>{
      if(url!==api.SRC.sou&&url!==api.SRC.qq)throw Error("quote sources only");
      return get(url,until);
    };
    const retry=await api.collectSnapshot(quoteOnly,result.snapshot,Date.now());
    const quote=api.normalize(retry.snapshot,today)?.records[0];
    if(quote?.p98!=null&&quote.date===row.date&&quote.p92===row.p92&&quote.p95===row.p95){
      row.p98=quote.p98;row.p98Date=quote.p98Date;row.p98Source=quote.p98Source;
    }
  }catch(e){console.warn("Optional 98 quote retry failed",e.message)}
  console.log("98 quote retry:",row.p98Date||"not available; retaining verified 92/95");
}
if(JSON.stringify(original)===JSON.stringify(result.snapshot)){console.log("No price changes");process.exit(0)}
const tmp=new URL("prices.json.tmp",dir);
await writeFile(tmp,JSON.stringify(result.snapshot,null,2)+"\n","utf8");await rename(tmp,file);
console.log("Validated snapshot updated",row.date);
