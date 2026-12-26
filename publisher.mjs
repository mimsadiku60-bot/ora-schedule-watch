// Demonstration organizer. Normally checks a bearer credential itself.
// In serve-private mode, a private Fly service URL checks a service-only credential upstream.
// Neither the HTTP route nor the consumer can edit the schedule.
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { timingSafeEqual } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { atomic,readFixture } from "./agent.mjs";
import { readNotice,insist } from "./public/time.mjs";

export function startPublisher({key, load,privateSprite=false}) {
  insist(privateSprite===true||typeof key==="string"&&/^[\w-]{32,120}$/.test(key),"Supply an independent demo key via a private file.");
  const reference=privateSprite===true?null:Buffer.from("Bearer "+key);
  return createServer(async(req,res)=>{
    const reply=(status,obj)=>{
      res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",
        "Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"});
      res.end(JSON.stringify(obj));
    };
    if(req.method!=="GET"||req.url!=="/v1/notice")return reply(404,{message:"Unknown resource"});
    if(reference){
      const candidate=Buffer.from(req.headers.authorization||"");
      if(candidate.length!==reference.length||!timingSafeEqual(reference,candidate))return reply(401,{message:"Not authorized"});
    }
    try{
      const data=readNotice(await load());
      if(!reference){
        const scenario=["original","moved","cancelled"][data.revision-1];
        if(!scenario||JSON.stringify(data)!==JSON.stringify(readNotice(await readFixture(scenario))))return reply(503,{message:"Synthetic notices only"});
      }
      const {start,end,...notice}=data;
      reply(200,notice);
    }catch{reply(503,{message:"No verified notice available"});}
  });
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const dir=resolve(".state");
  await mkdir(dir,{recursive:true,mode:0o700});
  const state=resolve(dir,"published.json");
  const arg=process.argv[2]||"serve";
  if(arg==="serve"||arg==="serve-private"){
    const privateSprite=arg==="serve-private";
    if(privateSprite)insist(process.env.ORA_UPSTREAM_AUTH==="private-sprite","Enable only behind a verified private Sprite URL.");
    const key=privateSprite?undefined:(await readFile(process.env.ORA_KEY_FILE||resolve(dir,"notice.key"),"utf8")).trim();
    const api=startPublisher({key,privateSprite,load:async()=>JSON.parse(await readFile(state,"utf8"))});
    const port=Number(process.env.PORT||8080);
    api.listen(port,process.env.ORA_LISTEN||"127.0.0.1",()=>console.log("Read-only organizer listening on port "+port));
  }else if(arg==="init"){
    const {randomBytes}=await import("node:crypto");
    await writeFile(resolve(dir,"notice.key"),randomBytes(32).toString("base64url"),{mode:0o600,flag:"wx"});
    await atomic(state,JSON.stringify(await readFixture("original")));
    console.log("Demo publisher initialized. Key material is never printed.");
  }else{
    const n=await readFixture(arg);
    readNotice(n);
    await atomic(state,JSON.stringify(n));
    console.log("Published example revision "+n.revision);
  }
}
