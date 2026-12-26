import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {startPublisher} from "../publisher.mjs";
import {readFixture} from "../agent.mjs";

const exec=promisify(execFile);
const here=path=>fileURLToPath(new URL("../"+path,import.meta.url));
const temp=async t=>{
  const dir=await mkdtemp(resolve(tmpdir(),"ora-demonstration-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return dir;
};
test("default publisher always requires an independent app credential",()=>{
  for(const val of [undefined,false,"true",1,{}])assert.throws(()=>startPublisher({privateSprite:val}),/independent/);
});
test("private service explicitly requires the deployment flag",async t=>{
  const cwd=await temp(t);
  await assert.rejects(exec(process.execPath,[here("publisher.mjs"),"serve-private"],{cwd,env:{...process.env,ORA_UPSTREAM_AUTH:""},timeout:5000}),/verified private/);
});
test("behind the private proxy, only exact fictional notices can be served",async t=>{
  let item=await readFixture("original");
  const s=startPublisher({privateSprite:true,load:async()=>item});
  s.listen(0,"127.0.0.1");await once(s,"listening");
  t.after(()=>{s.closeAllConnections();s.close();});
  const url="http://127.0.0.1:"+s.address().port+"/v1/notice";
  for(const scenario of ["original","moved","cancelled"]){
    item=await readFixture(scenario);
    const result=await fetch(url);
    assert.equal(result.status,200);
    assert.deepEqual(await result.json(),item);
    assert.equal(result.headers.get("cache-control"),"no-store");
  }
  for(const delta of [{source:"Other"},{uid:"other"},{title:"Confidential"},{revision:4}]){
    item={...await readFixture("moved"),...delta};
    const r=await fetch(url);
    assert.equal(r.status,503);assert.ok(!(await r.text()).includes("Confidential"));
  }
  for(const verb of ["POST","DELETE","PATCH","PUT"])assert.equal((await fetch(url,{method:verb})).status,404);
  assert.equal((await fetch(url+"?data=1")).status,404);
});
test("a bounded watcher produces one summary and exits",async t=>{
  const cwd=await temp(t);
  const {stdout}=await exec(process.execPath,[here("cli.mjs"),"--watch","20","--checks","1"],{cwd,timeout:7000});
  assert.equal(JSON.parse(stdout).state,"changed");
  for(const opts of [["--checks","0"],["--watch","10","--checks","2"],["--watch","20","--checks","2.5"]])
    await assert.rejects(exec(process.execPath,[here("cli.mjs"),...opts],{cwd,timeout:4000}),/Choose a watch interval|Use --checks/);
});
test("both standalone builds have no external scripts or styles",async t=>{
  const cwd=await temp(t);
  await exec(process.execPath,[here("build.mjs"),cwd],{cwd});
  for(const [lang,name] of [["en","Ora_Demo.html"],["sq","Ora_Demo_SQ.html"]]){
    const html=await readFile(resolve(cwd,name),"utf8");
    assert.ok(html.includes('<html lang="'+lang+'">'));
    assert.ok(html.includes("connect-src 'none'"));
    assert.doesNotMatch(html,/<script[^>]*\bsrc=|<link rel="stylesheet"|<img[^>]*src="(?!data:)/i);
    const script=html.split('<script type="module">')[1].split("</script>")[0];
    assert.ok(script.includes("const ORA_DEMO="));
    assert.doesNotMatch(script,/^import /m);
    assert.doesNotThrow(()=>new Function(script)); // Compile trusted bundled source without running it.
  }
});
test("publisher change commands replace only their local synthetic schedule",async t=>{
  const cwd=await temp(t);
  for(const key of ["original","moved","cancelled"]){
    const {stdout}=await exec(process.execPath,[here("publisher.mjs"),key],{cwd});
    const notice=JSON.parse(await readFile(resolve(cwd,".state","published.json"),"utf8"));
    assert.deepEqual(notice,await readFixture(key));
    assert.ok(stdout.trim().endsWith(String(notice.revision)));
  }
});
