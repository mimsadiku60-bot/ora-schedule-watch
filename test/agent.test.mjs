import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {resolve} from "node:path";
import {tmpdir} from "node:os";
import {once} from "node:events";
import {randomBytes} from "node:crypto";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {fileURLToPath} from "node:url";
import { startPublisher } from "../publisher.mjs";
import { gatewayFor, fetchNotice, runCheck, readText, dataURL, readFixture } from "../agent.mjs";

const cli=fileURLToPath(new URL("../cli.mjs",import.meta.url)), exec=promisify(execFile);
const calendar=await readText(dataURL("example.ics"));
const original=await readFixture("original"),moved=await readFixture("moved");
const now=Date.parse("2026-12-26T10:25:00Z");
const temp=async t=>{
  const dir=await mkdtemp(resolve(tmpdir(),"ora-test-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return dir;
};
const create=async (t,load=async()=>original)=>{
  const key=randomBytes(32).toString("base64url");
  const server=startPublisher({key,load});
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>{server.closeAllConnections();server.close();});
  const url="http://127.0.0.1:"+server.address().port;
  return {url,key,headers:{Authorization:"Bearer "+key}};
};
test("publisher requires a credential",async t=>{
  const {url}=await create(t);
  assert.equal((await fetch(url+"/v1/notice")).status,401);
  assert.equal((await fetch(url+"/v1/notice",{headers:{Authorization:"Bearer nope"}})).status,401);
});
test("publisher has no public index, query or write route",async t=>{
  const {url,headers}=await create(t);
  for(const path of ["/","/.state/notice.key","/v1/notice?uid=other","/v1/notice/"])assert.equal((await fetch(url+path,{headers})).status,404);
  assert.equal((await fetch(url+"/v1/notice",{headers,method:"POST"})).status,404);
});
test("response includes only notice fields, excluding any extra data",async t=>{
  const {url,headers}=await create(t,async()=>({...original,extra:"PRIVATE"}));
  const r=await fetch(url+"/v1/notice",{headers});
  assert.equal(r.headers.get("cache-control"),"no-store");
  assert.deepEqual(await r.json(),original);
});
test("malformed schedule does not disclose server errors",async t=>{
  const {url,headers}=await create(t,async()=>{throw Error("private path");});
  const r=await fetch(url+"/v1/notice",{headers});
  assert.equal(r.status,503);assert.ok(!(await r.text()).includes("private"));
});
test("discovery asks only for the named connector",async()=>{
  const got=await gatewayFor("ora-news",async(bin,args)=>{
    assert.equal(bin,"sprite-env");assert.deepEqual(args,["connectors","find","ora-news"]);
    return {stdout:JSON.stringify({match:"connected",connector:{name:"ora-news",gateway_base_url:"https://gateway.invalid/ora-news/"}})};
  });
  assert.equal(got,"https://gateway.invalid/ora-news");
});
test("unavailable connector never falls back to examples",async()=>{
  await assert.rejects(gatewayFor("ora-news",async()=>({stdout:'{"match":"restricted"}'})),/authorized/);
  await assert.rejects(gatewayFor("../other"));
  await assert.rejects(gatewayFor("ora-news",async()=>{throw Error("hidden");}),/discovery failed/);
});
test("wrong connector, insecure remote endpoint and embedded credentials blocked",async()=>{
  for(const [name,path] of [["other","https://example.org"],["ora","http://example.org"],["ora","https://secret@invalid/"]]){
    await assert.rejects(gatewayFor("ora",async()=>({stdout:JSON.stringify({match:"connected",connector:{name,gateway_base_url:path}})})));
  }
});
test("local stand-in injects a bearer key outside the consumer, with no calendar upload",async t=>{
  let article=original;
  const {url,headers,key}=await create(t,async()=>article);
  const only=[];const source=()=>fetchNotice("ora",{getGateway:async()=>url,request:async(u,init)=>{
    only.push(u);assert.deepEqual(init.headers,{Accept:"application/json"});assert.equal(init.body,undefined);
    assert.equal(init.method,"GET");assert.equal(init.redirect,"error");assert.equal(init.credentials,"omit");
    return fetch(u,{...init,headers:{...init.headers,...headers}});
  }});
  const saveTo=resolve(await temp(t),"remember.json");
  const opts={calendar,source,now,saveTo,via:"test-gateway"};
  const first=await runCheck(opts);assert.equal(first.summary.state,"same");
  article=moved;
  const next=await runCheck({...opts,now:now+60000});
  assert.equal(next.summary.shiftMinutes,120);assert.equal(next.actions.length,2);
  const again=await runCheck(opts);assert.equal(again.fresh,false);assert.equal(again.actions.length,2);
  assert.deepEqual(only,Array(3).fill(url+"/v1/notice"));
  assert.ok(!(await readFile(saveTo,"utf8")).includes(key));
  article=original;
  await assert.rejects(runCheck(opts),/older/);
  assert.equal(JSON.parse(await readText(saveTo)).notice.revision,2);
});
test("pinning the organizer prevents a new source",async()=>{
  await assert.rejects(runCheck({calendar,source:async()=>original,now,pin:"Wrong"}),/pinned/);
});
test("refuse errors, oversized bodies, non-JSON and bad notices",async()=>{
  for(const response of [new Response("fail",{status:401}),new Response("x"),Response.json({x:"x".repeat(8200)}),Response.json({wrong:true})])
    await assert.rejects(fetchNotice("ora",{getGateway:async()=>"https://example.org",request:async()=>response}));
});
test("do not expose service messages to the user",async()=>{
  await assert.rejects(fetchNotice("ora",{getGateway:async()=>"https://example.org",request:async()=>{throw Error("private key");}}),e=>!e.message.includes("private"));
});
test("corrupt state must be reviewed, not overwritten",async t=>{
  const saveTo=resolve(await temp(t),"invalid.json");
  await writeFile(saveTo,"?");
  await assert.rejects(runCheck({calendar,source:async()=>original,now,saveTo}),/Unreadable/);
  assert.equal(await readText(saveTo),"?");
});
test("only the latest 20 distinct actions remain",async()=>{
  let previous;
  for(let revision=1;revision<=26;revision++){
    previous=(await runCheck({calendar,previous,now,source:async()=>({...original,revision})})).memory;
  }
  assert.equal(previous.actions.length,20);assert.equal(previous.actions[0].revision,7);
});
test("CLI cannot overwrite an existing file or approve another revision",async t=>{
  const cwd=await temp(t),path=resolve(cwd,"proposal.ics");
  const invoke=revision=>exec(process.execPath,[cli,"--approve",String(revision),"--export",path],{cwd});
  await assert.rejects(invoke(1),/Revision changed/);
  await invoke(2);assert.ok((await readText(path)).includes("DTSTART:20261229T003000Z"));
  await assert.rejects(invoke(2),/EEXIST/);
});
