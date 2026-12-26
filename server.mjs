// Loopback-only viewer. The organizer service is a separate, read-only process.
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {extname, resolve} from "node:path";
import {dataURL, fetchNotice, readText, runCheck} from "./agent.mjs";
const host="127.0.0.1", port=Number(process.env.PORT||4177);
const remote=process.env.ORA_CONNECTOR;
const files=new Set(["index.html","style.css","app.mjs","time.mjs","engine.mjs","example.ics",
  "original.json","moved.json","cancelled.json","index.svg"]);
const types={".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".mjs":"text/javascript; charset=utf-8",
  ".svg":"image/svg+xml",".json":"application/json",".ics":"text/calendar"};
let last={mode:remote?"connecting":"example"};
async function refresh(){
  try{
    const calendar=await readText(dataURL("example.ics"));
    const {notice,checkedAt,actions}=await runCheck({
      calendar,source:()=>fetchNotice(remote),via:"fly-connector",pin:process.env.ORA_ORGANIZER,
      saveTo:resolve(".state","viewer.json")
    });
    last={mode:"verified",notice,checkedAt,actions};
  }catch {last={mode:"unverified"};}
  setTimeout(refresh,30000).unref();
}
if(remote)void refresh();
createServer(async(req,res)=>{
  const reply=(code,body,mime="text/plain; charset=utf-8")=>{
    res.writeHead(code,{"Content-Type":mime,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
      "Content-Security-Policy":"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'",
      "Referrer-Policy":"no-referrer"});
    res.end(body);
  };
  if(req.method!=="GET"||![host+":"+port,"localhost:"+port].includes(req.headers.host))return reply(403,"Forbidden");
  try{
    const path=new URL(req.url,"http://localhost/").pathname;
    if(path==="/status.json"){
      const result=last.mode==="verified"&&Date.now()-Date.parse(last.checkedAt)>90000?{mode:"unverified"}:last;
      return reply(200,JSON.stringify(result),types[".json"]);
    }
    const file=path==="/"?"index.html":path.slice(1);
    if(!files.has(file))return reply(404,"Not found");
    return reply(200,await readFile(dataURL(file)),types[extname(file)]);
  }catch{return reply(404,"Not found");}
}).listen(port,host,()=>console.log("Ora: http://"+host+":"+port+"/"));
