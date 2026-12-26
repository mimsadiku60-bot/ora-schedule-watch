// Generate the two self-contained examples. No network requests, dependencies or account data.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
const read=name=>readFile(new URL("./public/"+name,import.meta.url),"utf8");
const folder=resolve(process.argv[2]||"dist");
const files={"status.json":{mode:"example"},"example.ics":await read("example.ics")};
for(const n of ["original","moved","cancelled"])files[n+".json"]=JSON.parse(await read(n+".json"));
const css=await read("style.css"), logo="data:image/svg+xml;base64,"+Buffer.from(await read("index.svg")).toString("base64");
let js="const ORA_DEMO="+JSON.stringify(files).replaceAll("<","\\u003c")+";\n";
for(const script of ["time","engine","app"]){
  if(script==="app")js+="\n{\n";
  js+=(await read(script+".mjs")).replace(/^import [^\n]+$/gm,"").replace(/^export /gm,"")+"\n";
}
js+="}\n";
if(/<\/script/i.test(js)||/<\/style/i.test(css))throw Error("Unsafe inline content.");
const policy="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'";
const html=(await read("index.html")).replaceAll("index.svg",logo)
  .replace("<head>",()=>'<head>\n<meta http-equiv="Content-Security-Policy" content="'+policy+'">')
  .replace('<link rel="stylesheet" href="style.css">',()=>"<style>\n"+css+"\n</style>")
  .replace('<script type="module" src="app.mjs"></script>',()=>'<script type="module">\n'+js+"</script>");
if(!html.includes("const ORA_DEMO=")||!html.includes("<style>"))throw Error("Check the template.");
if(process.argv[2]==="--stdout"){
  process.stdout.write(html);
  process.exitCode=0;
}else{
await mkdir(folder,{recursive:true});
for(const [lang,name] of [["en","Ora_Demo.html"],["sq","Ora_Demo_SQ.html"]]){
  await writeFile(resolve(folder,name),html.replace('<html lang="en">','<html lang="'+lang+'">'));
  console.log(name+" built.");
}
}
