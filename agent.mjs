import { execFile } from "node:child_process";
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { promisify } from "node:util";
import { dirname } from "node:path";
import { check, reading } from "./public/engine.mjs";
import { readNotice, insist, DEFAULT_ZONE } from "./public/time.mjs";

const run = promisify(execFile);
export const readText = file => readFile(file,"utf8");
export const dataURL = name => new URL("./public/"+name, import.meta.url);
export const readFixture = async (name="moved")=>{
  insist(["original","moved","cancelled"].includes(name),"Unknown scenario.");
  return JSON.parse(await readText(dataURL(name+".json")));
};
export async function gatewayFor(name, exec=run) {
  insist(/^[a-z0-9][a-z0-9-]{0,61}$/.test(name),"Invalid connector name.");
  let data;
  try{
    const {stdout}=await exec("sprite-env",["connectors","find",name],{timeout:8000,maxBuffer:262144});
    data=JSON.parse(stdout);
  }catch{throw new Error("Sprite connector discovery failed. Check the connection from the agent Sprite.");}
  const record=data?.connector;
  insist(data?.match==="connected" && typeof record?.gateway_base_url==="string","No authorized connector. Nothing was fetched.");
  if(record.name) insist(record.name===name,"Connector name did not match.");
  const url=new URL(record.gateway_base_url);
  const host=url.hostname.toLowerCase();
  const internal=host==="localhost"||host==="[::1]"||host==="127.0.0.1"||host.endsWith(".internal")||host.endsWith(".sprites.dev");
  insist(!url.username&&!url.password&&!url.search&&!url.hash&&
    (url.protocol==="https:"||(url.protocol==="http:"&&internal)),"Invalid connector address.");
  return url.href.replace(/\/+$/,"");
}
export async function fetchNotice(name,{getGateway=gatewayFor,request=fetch}={}) {
  const gateway=await getGateway(name);
  let res;
  try{
    // No event ID, personal calendar, token, cookies or location travel on this request.
    res=await request(gateway+"/v1/notice",{method:"GET",redirect:"error",credentials:"omit",
      cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(8000)});
  } catch { throw new Error("The source did not respond. Do not use a cached correction."); }
  insist(res.ok,"Source unavailable (HTTP "+res.status+"). No correction issued.");
  insist(/^application\/json\b/i.test(res.headers.get("content-type")||""),"The source did not return JSON.");
  insist(Number(res.headers.get("content-length")||0)<=8192,"Notice too large.");
  const chunks=[];let count=0;
  for await(const chunk of res.body) {
    count+=chunk.length;
    insist(count<=8192,"Notice too large.");
    chunks.push(chunk);
  }
  try { return readNotice(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
  catch { throw new Error("Organizer notice invalid. Check its time zone, date, and revision."); }
}
export async function atomic(file,text) {
  await mkdir(dirname(file),{recursive:true,mode:0o700});
  const temp=file+"."+process.pid+".tmp";
  await writeFile(temp,text,{mode:0o600,flag:"wx"});
  await rename(temp,file);
}
export async function readMemory(file) {
  try{
    const state=JSON.parse(await readText(file));
    insist(state.schema===1 && typeof state.stamp==="string"&&Array.isArray(state.actions),"Invalid agent state.");
    readNotice(state.notice);
    return state;
  }catch(e){
    if(e.code==="ENOENT")return null;
    throw new Error("Unreadable agent state. Inspect it before resetting.");
  }
}
export async function runCheck({calendar,source,saveTo,previous,zone=DEFAULT_ZONE,now=Date.now(),via="example",pin}) {
  const last=previous===undefined&&saveTo?await readMemory(saveTo):previous;
  const raw=await source();
  const r=check(calendar,raw,{zone,now,previous:last?.notice});
  const n=r.notice;
  if(pin) insist(n.source===pin,"The organizer does not match the pinned source.");
  const summary=reading(r);
  const stamp=JSON.stringify([n.revision,r.event.start,r.event.end,r.event.sequence,zone,r.state]);
  const fresh=stamp!==last?.stamp;
  const actions=(last?.actions||[]).slice(-19);
  const checkedAt=new Date(now).toISOString();
  if(fresh)actions.push({at:checkedAt,revision:n.revision,state:r.state,shift:r.shift,dayDelta:r.dayDelta});
  const memory={schema:1,notice:n,stamp,checkedAt,actions};
  if(saveTo)await atomic(saveTo,JSON.stringify(memory,null,2)+"\n");
  return {summary,notice:n,via,checkedAt,fresh,actions,memory};
}
