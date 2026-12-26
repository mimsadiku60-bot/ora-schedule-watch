import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { readText, dataURL, readFixture, runCheck, fetchNotice } from "./agent.mjs";
import { calendarCopy } from "./public/engine.mjs";
import { DEFAULT_ZONE, insist } from "./public/time.mjs";
import { writeFile } from "node:fs/promises";
const str={type:"string"};
const {values:o}=parseArgs({options:{calendar:str,zone:str,fixture:str,connector:str,notice:str,
  state:str,watch:str,checks:str,approve:str,export:str,organizer:str}});
try{
  insist([o.fixture,o.connector,o.notice].filter(Boolean).length<=1,"Choose one source.");
  const sample=!o.connector&&!o.notice;
  const via=sample?"example":o.connector?"fly-connector":"local-file";
  const source=sample?()=>readFixture(o.fixture):o.connector?()=>fetchNotice(o.connector):async()=>JSON.parse(await readText(o.notice));
  const zone=o.zone||DEFAULT_ZONE;
  const clock=()=>sample&&!o.calendar?Date.parse("2026-12-26T12:00:00Z"):Date.now();
  const saveTo=o.state||(!sample?resolve(".state","memory.json"):null);
  const seconds=Number(o.watch||0);
  insist(!o.watch||Number.isInteger(seconds)&&seconds>=20&&seconds<=3600,"Choose a watch interval of 20–3600 seconds.");
  let remaining=o.checks===undefined?Infinity:Number(o.checks);
  insist(o.checks===undefined||seconds&&Number.isInteger(remaining)&&remaining>0&&remaining<=10000,"Use --checks 1–10000 together with --watch.");
  insist((!o.approve&&!o.export)||(o.approve&&o.export&&!seconds),"Export needs --approve REVISION --export NEW.ics with watch off.");
  do{
    try{
      const calendar=await readText(o.calendar||dataURL("example.ics"));
      const result=await runCheck({calendar,source,zone,now:clock(),saveTo,via,pin:o.organizer});
      if(result.fresh||!seconds) console.log(JSON.stringify({via,checkedAt:result.checkedAt,fresh:result.fresh,...result.summary}));
      if(o.export){
        insist(o.approve===String(result.notice.revision),"Revision changed. Review the new notice before approving.");
        insist(/\.ics$/i.test(o.export),"Specify a new .ics file.");
        const copy=calendarCopy(calendar,result.notice,{zone,approved:true,now:clock()});
        await writeFile(o.export,copy,{flag:"wx",mode:0o600});
        console.log("New calendar copy written. The original was not changed.");
      }
    }catch(error){
      if(!seconds)throw error;
      console.error(JSON.stringify({state:"unverified",action:"No update. Retrying the source."}));
    }
    if(seconds&&--remaining>0)await delay(seconds*1000);
    else break;
  }while(seconds);
}catch(error){
  console.error("Check stopped: "+(error.code||error.message));
  process.exitCode=1;
}
