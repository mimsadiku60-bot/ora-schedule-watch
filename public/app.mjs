import { check, calendarCopy } from "./engine.mjs";
import { wall } from "./time.mjs";

const $=id=>document.getElementById(id);
const all=selector=>[...document.querySelectorAll(selector)];
const sourceFiles=typeof ORA_DEMO==="undefined"?null:ORA_DEMO;
const params=new URLSearchParams(location.search);
const fixed=Date.parse("2026-12-26T12:00Z");
const cityNames=[["Pristina","Prishtinë"],["Tirana","Tiranë"],["London","Londër"],["New York","Nju Jork"],
  ["Los Angeles","Los Anxhelos"],["Kolkata","Kalkutë"],["Tokyo","Tokio"],["Sydney","Sidnej"],["UTC","UTC"]];
let sq=(params.get("lang")||document.documentElement.lang)==="sq";
let view="example", variant=["original","moved","cancelled"].includes(params.get("demo"))?params.get("demo"):"moved";
let status={mode:"example"}, report, imported, demo, timer, lastZone, serial=0;
const t=(en,al)=>sq?al:en;
const ui={product:"Kontrolli i orarit",original:"Në orar",moved:"Ora ndryshoi",cancelled:"Anuluar",reset:"Kthehu te shembulli",saved:"Kalendari yt",latest:"Njoftimi i ri",details:"Shiko provat",checks:"Kontrollet e Orës",privacy:"Kalendari yt mbetet në këtë pajisje. Asgjë s’ndryshon automatikisht.",local:"Kontrollo skedarët e mi",formats:"Kalendari (.ics) + njoftimi (.json)",how:"Si funksionon"};
const labels=all("[data-t]").map(el=>[el,el.textContent]);
const field=(id,value)=>{$(id).textContent=value;};
const z=()=>$("zone").value;
const place=()=>$("zone").selectedOptions[0].textContent;
const now=()=>view==="example"?fixed:Date.now();
const clock=(ms,zone=z())=>wall(ms,zone).clock;
// Small-ICU browsers may silently use English for sq-AL. Derive the weekday from the local date.
const sqWeek=["E diel","E hënë","E martë","E mërkurë","E enjte","E premte","E shtunë"];
const sqMonth=["jan","shk","mar","pri","maj","qer","korr","gush","sht","tet","nën","dhj"];
const weekday=(ms,zone)=>sq?sqWeek[new Date(wall(ms,zone).date+"T00:00:00Z").getUTCDay()]:
  new Intl.DateTimeFormat("en-GB",{timeZone:zone,weekday:"long"}).format(ms);
function day(ms,zone=z(),brief=false){
  if(!sq)return new Intl.DateTimeFormat("en-GB",{timeZone:zone,
    weekday:brief?undefined:"short",day:"numeric",month:"short",year:brief?undefined:"numeric"}).format(ms);
  const [y,m,d]=wall(ms,zone).date.split("-").map(Number);
  const short=d+" "+sqMonth[m-1];
  return brief?short:weekday(ms,zone)+", "+short+" "+y;
}
const full=(ms,zone=z())=>day(ms,zone)+" · "+clock(ms,zone);
const loc=zone=>[...$("zone").options].find(x=>x.value===zone)?.textContent||zone.replaceAll("_"," ");
const textNode=(tag,txt,cls)=>{
  const e=document.createElement(tag);
  if(txt!==undefined)e.textContent=txt;
  if(cls)e.className=cls;
  return e;
};
const svg=(tag,atts={})=>{
  const el=document.createElementNS("http://www.w3.org/2000/svg",tag);
  Object.entries(atts).forEach(([key,val])=>el.setAttribute(key,String(val)));
  return el;
};
function landscape(){
  let seed=596;
  const random=()=>((seed=seed*16807%2147483647)/2147483647);
  for(let i=0;i<95;i++)$("stars").append(svg("circle",{cx:random()*720,cy:random()*120,r:.35+random()*.94,opacity:.25+random()*.75}));
  for(let x=278;x<734;x+=7+random()*14){
    if(x>508&&x<627)continue;
    $("trees").append(svg("use",{href:"#fir",transform:"translate("+x+" "+(172+random()*17)+")scale("+(.4+random()*.95)+")"}));
  }
}
function language(){
  document.documentElement.lang=t("en","sq");
  for(const [el,en] of labels)el.textContent=t(en,ui[el.dataset.t]||en);
  [...$("zone").options].forEach((op,i)=>{op.textContent=t(...cityNames[i]);});
  for(const code of ["en","sq"])$(code).setAttribute("aria-pressed",String(document.documentElement.lang===code));
  $("zone").setAttribute("aria-label",t("Time zone","Zona kohore"));
  $("closeDlg").setAttribute("aria-label",t("Close","Mbyll"));
  document.title="Ora · "+t("Schedule watch",ui.product);
}
function step(icon,title,body,type=""){
  const li=textNode("li",undefined,"step "+type);
  const slot=textNode("span",undefined,"icoSlot");
  const image=svg("svg",{class:"ico","aria-hidden":true});
  image.append(svg("use",{href:"#"+icon}));slot.append(image);
  const d=textNode("div");
  d.append(textNode("strong",title),textNode("p",body));
  li.append(slot,d);$("checks").append(li);
}
function alertText(r) {
  const {notice:n,state,shift,dayDelta,mayExport,risks,span}=r;
  const hours=Math.abs(shift)/60;
  const delta=hours===Math.floor(hours)?hours+t(hours===1?" hour":" hours"," orë"):Math.abs(shift)+" min";
  const move=shift>0?t(delta+" later",delta+" më vonë"):t(delta+" earlier",delta+" më herët");
  const targetDay=weekday(n.start,z());
  const length=n.durationMinutes!==span;
  const midnight=dayDelta!==0;
  if(state==="cancelled")return [t("This event was cancelled.","Ngjarja u anulua."),t("Leave the old slot unconfirmed","Konfirmoje para se ta heqësh"),t("The notice cancels this event. Ora leaves your calendar untouched.","Njoftimi e anulon ngjarjen. Ora nuk e fshin nga kalendari."),"flag"];
  if(state==="same")return [t("Your calendar matches.","Orari përputhet."),t("No change needed","S’ka nevojë për ndryshim"),t("The start time and duration agree in both records.","Ora e fillimit dhe kohëzgjatja përputhen në të dy skedarët."),"tick"];
  if(state==="changed"){
    const headline=midnight?t("A new day on your calendar.","Ndryshoi edhe dita."):shift?t("Your start time changed.","Ndryshoi ora e fillimit."):t("The end time changed.","Ndryshoi ora e mbarimit.");
    const why=shift?move+(midnight?t(" · Now "+targetDay," · "+targetDay):""):t("Duration","Kohëzgjatja")+" · "+span+" → "+n.durationMinutes+" min";
    const tip=!mayExport?t("Extra event fields need manual review. A copy could lose details.","Ngjarja ka fusha shtesë. Kontrolloji me dorë për të ruajtur hollësitë."):
      length?t("The new end is ","Përfundimi i ri është ")+full(n.end)+".":
      midnight&&risks.includes("night")?t("Check the date before setting a late-night reminder.","Kontrollo datën para se të vendosësh një alarm natën."):
      midnight?t("The date changes in your time zone. Check the new day.","Data ndryshon në zonën tënde kohore. Kontrollo ditën e re."):
      t("Review the times before saving a calendar copy.","Kontrollo oraret para se të ruash një kopje.");
    return [headline,why,tip,risks.includes("night")?"moon":"time"];
  }
  const explanation={older:t("Your calendar has a newer revision.","Kalendari ka një version më të ri."),identity:t("The titles differ.","Titujt dallojnë."),past:t("This event has ended.","Kjo ngjarje ka përfunduar."),started:t("This event has started.","Kjo ngjarje ka filluar.")};
  return [explanation[state],t("No calendar copy available","Kopjimi është çaktivizuar"),t("Check the organizer’s details before taking action.","Verifiko detajet me organizatorin para se të veprosh."),"flag"];
}
function selected() {
  if(view==="files")return imported;
  if(view==="verified")return {cal:demo.cal,notice:status.notice};
  return {cal:demo.cal,notice:demo[variant]};
}
function validLive(){
  const age=Date.now()-Date.parse(status.checkedAt);
  return status.mode==="verified"&&age>=-5000&&age<90000;
}
function render(){
  language();field("place",place());
  const example=view==="example", own=view==="files";
  document.body.dataset.source=view;
  $("scenarios").hidden=!example;$("reset").hidden=!own;
  all("[data-demo]").forEach(b=>b.setAttribute("aria-pressed",String(variant===b.dataset.demo)));
  $("error").hidden=true;
  $("board").hidden=true;
  report=null;
  field("mode",example?t("Example · Local check","Shembull · Kontroll lokal"):own?t("Your files · Local check","Skedarët e tu · Kontroll lokal"):validLive()?t("Fly connector · Checked ","Lidhja Fly · Kontrolluar ")+clock(Date.parse(status.checkedAt)):t("Waiting for source","Në pritje të burimit"));
  field("note",example?t("Fictional event · Example clock set to 26 Dec 2026","Ngjarje e sajuar · Shembulli përdor 26 dhjetor 2026"):own?t("Local files · Uses your device clock","Skedarë lokalë · Përdoret ora e pajisjes"):t("Fly Sprite · Sample calendar · Checks every 30 seconds","Fly Sprite · Kalendar shembull · Kontroll çdo 30 sekonda"));
  if(!example&&!own&&!validLive()){
    field("headline",t("Waiting for a fresh notice.","Po presim një njoftim të ri."));
    field("error",t("The organizer could not be verified. Ora will retry in 30 seconds. No changes are available.","Njoftimi s’u verifikua. Ora do të riprovojë pas 30 sekondash. Ndryshimet janë çaktivizuar."));$("error").hidden=false;
    return;
  }
  try {
    const {cal,notice}=selected();
    report=check(cal,notice,{zone:z(),now:now()});
  } catch {
    field("headline",t("Could not verify these records.","Këto të dhëna nuk përputhen."));
    field("error",t("Check the source, dates and event ID.","Kontrollo burimin, datat dhe ID-në e ngjarjes."));$("error").hidden=false;
    return;
  }
  const {event:e,notice:n,state,span,dayDelta,from,to,mayExport,risks}=report;
  const cancelled=state==="cancelled",same=state==="same";
  const [headline,why,tip,icon]=alertText(report);
  document.body.dataset.state=state;
  field("headline",headline);field("why",why);field("tip",tip);
  $("adviceIcon").setAttribute("href","#"+icon);
  field("host",n.source);field("title",!own&&sq&&e.title==="Winter sky livestream"?"Qielli i dimrit drejtpërdrejt":e.title);
  field("duration",(cancelled?span:n.durationMinutes)+" min  ·  "+place());
  field("oldTime",from.clock);field("oldDate",day(e.start));
  field("newTime",cancelled?t("Cancelled","Anuluar"):to.clock);
  field("newDate",cancelled?t("No new time","Pa orar të ri"):day(n.start));
  field("actionTxt",mayExport?t("Review change","Shqyrto ndryshimin"):same?t("View summary","Shiko përmbledhjen"):t("Draft a question","Përgatit pyetjen"));
  $("checks").replaceChildren();
  step("tick",t("Same event ID","E njëjta ID"),t("Calendar v","Kalendari v")+e.sequence+" · "+t("Notice v","Njoftimi v")+n.revision);
  step("time",t("Organizer’s time","Ora e organizatorit"),cancelled?t("Cancellation received","Njoftim për anulim"):loc(n.zone)+" · "+day(n.start,n.zone,true)+" · "+clock(n.start,n.zone));
  if(cancelled)step("flag",t("Event cancelled","Ngjarja u anulua"),t("No replacement was offered.","Nuk u ofrua orar i ri."),"warn");
  else step(dayDelta?"moon":"pin",dayDelta?t("Different local date","Data lokale ndryshoi"):t("Local date unchanged","Data lokale mbetet njësoj"),place()+" · "+from.clock+" → "+to.clock+(dayDelta?" ("+(dayDelta>0?"+":"")+dayDelta+t(Math.abs(dayDelta)===1?" day":" days"," ditë")+")":""),dayDelta?"warn":"info");
  step(same?"tick":"shield",same?t("All set","Në rregull"):t("You decide","Ti vendos"),
    same?t("Both schedules agree.","Të dy oraret përputhen."):mayExport?t("Review before saving a copy.","Shqyrtoje para se të ruash kopjen."):t("No automatic update.","Asnjë përditësim automatik."),same?"":"info");
  $("board").hidden=false;
  const card=document.querySelector(".event");
  card.classList.remove("fresh");void card.offsetWidth;card.classList.add("fresh");
  lastZone=z();
}

const dialog=$("dialog"),body=$("body");
function openDialog(title){
  if(dialog.open)dialog.close();
  serial++;body.replaceChildren();field("dlgTitle",title);
  dialog.showModal();dialog.scrollTop=0;
}
function row(label,value){
  const line=textNode("div",undefined,"row");
  line.append(textNode("span",label),textNode("b",String(value)));
  body.append(line);
}
function addButton(label,fn,style="primary"){
  const btn=textNode("button",label,style);btn.onclick=fn;body.append(btn);return btn;
}
function info(text,cls){ const p=textNode("p",text,cls);body.append(p);return p; }
function download(name,content,type){
  const link=textNode("a");link.download=name;
  link.href=URL.createObjectURL(new Blob([content],{type:type+";charset=utf-8"}));
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),15000);
}
function notice(txt){
  clearTimeout(timer);field("toast",txt);$("toast").hidden=false;
  timer=setTimeout(()=>{$("toast").hidden=true;},4200);
}
function evidence(){
  const {event:e,notice:n,from,to,shift,state,span}=report;
  openDialog(t("What Ora compared","Çfarë krahasoi Ora"));
  info(view==="files"?t("These files came from your device. Confirm who sent them.","Skedarët erdhën nga pajisja jote. Verifiko kush t’i dërgoi."):view==="example"?t("Both records are fictional. The example uses a fixed date.","Të dy skedarët janë shembuj. Përdoret një datë fikse."):t("Fresh notice from a Fly connector. Event details are synthetic.","Njoftim nga lidhja Fly. Ngjarja është e sajuar."));
  row(t("Event ID","ID e ngjarjes"),e.uid);row(t("Calendar title","Titulli në kalendar"),e.title);
  row(t("Notice title","Titulli në njoftim"),n.title);
  row(t("Source","Burimi"),n.source);row(t("Revision","Versioni"),e.sequence+" → "+n.revision);
  row(t("Organizer’s zone","Zona e organizatorit"),n.zone);
  row(t("Notice time","Ora e njoftuar"),n.startsAt);
  row(t("Your zone","Zona jote"),z());row(t("Saved locally","I ruajtur"),from.date+" "+from.clock);
  if(state!=="cancelled"){
    row(t("New local time","Ora lokale e re"),to.date+" "+to.clock);
    row(t("Change","Dallimi"),(shift>0?"+":"")+shift+" min");
    row(t("Duration","Kohëzgjatja"),span+" → "+n.durationMinutes+" min");
    row(t("New end","Mbarimi i ri"),full(n.end));
  }else row(t("Status","Gjendja"),t("Cancelled","Anuluar"));
  if(view==="verified")row(t("Last check","Kontrolli i fundit"),status.checkedAt);
  const detail=textNode("details");
  detail.append(textNode("summary",t("Inspect source records","Shiko të dy skedarët")));
  const {cal,notice:obj}=selected();
  const {start,end,...plain}=obj;
  detail.append(textNode("pre",cal),textNode("pre",JSON.stringify(plain,null,2)));body.append(detail);
  if(view==="example"){
    addButton(t("Get example calendar","Shkarko kalendarin"),()=>download("sample.ics",cal,"text/calendar"),"soft");
    addButton(t("Get example notice","Shkarko njoftimin"),()=>download("notice.json",JSON.stringify(plain,null,2),"application/json"),"soft");
  }
  addButton(t("Close","Mbyll"),()=>dialog.close());
}
function draft(){
  const {event:e,notice:n,state}=report;
  openDialog(t("Ask the organizer","Pyet organizatorin"));
  info(t("Edit this draft before sending it yourself. Ora has no access to your mail.","Ndryshoje këtë tekst para se ta dërgosh vetë. Ora nuk ka qasje në postën tënde."));
  const box=textNode("textarea");box.setAttribute("aria-label",t("Draft","Drafti"));
  box.value=t("Hello, my calendar lists “"+e.title+"” for "+full(e.start)+" ("+z()+"). ",
    "Përshëndetje, në kalendar kam “"+e.title+"” më "+full(e.start)+" ("+z()+"). ")+
    (state==="cancelled"?t("Does notice v"+n.revision+" mean the event is cancelled?","A është anuluar ngjarja sipas njoftimit v"+n.revision+"?"):
    t("Notice v"+n.revision+" lists “"+n.title+"” at "+full(n.start)+" ("+z()+"). Could you confirm the correct schedule?",
      "Në njoftimin v"+n.revision+" figuron “"+n.title+"” më "+full(n.start)+" ("+z()+"). A mund ta konfirmoni orarin e saktë?"));
  body.append(box);
  addButton(t("Save draft (.txt)","Ruaj tekstin (.txt)"),()=>download("ora-question.txt",box.value,"text/plain"));
}
function review(){
  const {event:e,notice:n}=report, {cal,notice:item}=selected();
  openDialog(t("Review your calendar copy","Shqyrto kopjen e kalendarit"));
  info(n.title+" · "+place());
  row(t("Current start","Fillimi i ruajtur"),full(e.start));
  row(t("New start","Fillimi i ri"),full(n.start));row(t("New end","Mbarimi i ri"),full(n.end));
  row(t("Event ID","ID e ngjarjes"),n.uid);
  info(t("Only a new .ics file is created. It keeps the event ID. Importing it may replace the old event or add a duplicate, depending on your calendar app.","Krijohet vetëm një skedar i ri .ics me të njëjtën ID. Kur e importon, aplikacioni mund ta zëvendësojë ngjarjen ose ta shtojë dy herë."));
  if(view==="example")info(t("This is a fictional event. Keep the file out of your real calendar.","Ngjarja është e sajuar. Mos e importo në kalendarin personal."));
  const label=textNode("label"),consent=textNode("input");consent.type="checkbox";
  label.append(consent,textNode("span",t("I checked the date, time and source.","Kontrollova datën, orën dhe burimin.")));body.append(label);
  const error=info("","err");error.setAttribute("role","alert");
  const save=addButton(t("Save a copy (.ics)","Ruaj një kopje (.ics)"),async()=>{
    if(!consent.checked||save.disabled)return;
    const mark=serial;save.disabled=true;
    try{
      if(view==="verified"){
        const recent=await read("status.json");
        if(recent.mode!=="verified"||!validLive()||Date.now()-Date.parse(recent.checkedAt)>90000)throw new Error();
        check(cal,recent.notice,{zone:z(),previous:n});
        if(recent.notice.revision!==n.revision)throw new Error();
      }
      if(mark!==serial||!dialog.open||!consent.checked||lastZone!==z())return;
      const text=calendarCopy(cal,item,{approved:true,zone:z(),now:now(),previous:n});
      download("ora-v"+n.revision+".ics",text,"text/calendar");
      dialog.close();
      notice(t("Copy requested. Your calendar is unchanged.","Kopja u kërkua. Kalendari mbetet i pandryshuar."));
    }catch{
      error.textContent=t("The source or time changed. Check again before saving.","Burimi ose ora ndryshoi. Kontrollo përsëri para se ta ruash.");
    }
  });
  save.disabled=true;consent.onchange=()=>save.disabled=!consent.checked;
  addButton(t("Ask the organizer","Pyet organizatorin"),draft,"soft");
}
function loadFiles(){
  openDialog(t("Check two local files","Kontrollo dy skedarë lokalë"));
  info(t("Choose one timed, non-recurring iCalendar event and an Ora JSON notice from the organizer. Only the selected files are read, in this tab.","Zgjidh një ngjarje të vetme në iCalendar, pa përsëritje, dhe një njoftim JSON sipas formatit Ora. Lexohen vetëm këta dy skedarë, në këtë skedë."));
  const entry=(name,accept)=>{
    const label=textNode("label",name,"loader"),choice=textNode("input");
    choice.type="file";choice.accept=accept;label.append(choice);body.append(label);return choice;
  };
  const cal=entry(t("Calendar (.ics)","Kalendar (.ics)"),".ics,text/calendar"),json=entry(t("Notice (.json)","Njoftim (.json)"),".json,application/json");
  const msg=info("","err");msg.setAttribute("role","alert");
  const go=addButton(t("Check locally","Kontrollo në pajisje"),async()=>{
    const [a]=cal.files,[b]=json.files;
    if(!a||!b){msg.textContent=t("Choose both files.","Zgjidh të dy skedarët.");return;}
    if(a.size>=65536||b.size>8192){msg.textContent=t("Use a calendar under 64 KB and a notice up to 8 KB.","Kalendari duhet të jetë nën 64 KB dhe njoftimi deri në 8 KB.");return;}
    go.disabled=true;
    const mark=serial;
    try{
      const [txt,raw]=await Promise.all([a.text(),b.text()]);
      if(!dialog.open||mark!==serial)return;
      const obj=JSON.parse(raw);
      check(txt,obj,{zone:z()});
      imported={cal:txt,notice:obj};view="files";dialog.close();render();
    }catch(e){
      msg.textContent=t(e instanceof SyntaxError?"Invalid JSON. Open the example notice to see the format.":e.message,
        "Skedarët nuk mund të krahasohen. Kontrollo formatin, ID-në, kohën dhe zonën kohore.");
      go.disabled=false;
    }
  });
  const show=textNode("details");show.append(textNode("summary",t("See the JSON format","Shiko formatin JSON")),textNode("pre",JSON.stringify(demo.moved,null,2)));body.append(show);
}
function guide(){
  openDialog(t("How Ora works","Si funksionon Ora"));
  info(t("Try Rescheduled in Pristina, then switch to Los Angeles. A two-hour change only crosses midnight for some viewers.","Zgjidh «Ora ndryshoi» për Prishtinën dhe pastaj zgjidh Los Anxhelosin. Një shtyrje prej dy orësh kalon mesnatën vetëm për disa shikues."));
  info(t("In this example the organizer publishes a small JSON notice. Ora matches its ID to one .ics event, checks the organizer’s UTC offset and compares both instants in your time zone.","Në shembull, organizatori publikon një njoftim JSON. Ora krahason ID-në me një ngjarje .ics, kontrollon zonën e organizatorit dhe të dy oraret në zonën tënde."));
  info(t("In connected mode a Fly Sprite watches a protected feed through a Sprites Connector. The example buttons replay files on this device. Local files are never uploaded.","Në mënyrën e lidhur, një Fly Sprite ndjek njoftimet përmes Sprites Connector. Butonat e shembullit lexojnë të dhëna në këtë pajisje. Skedarët e tu mbeten këtu."));
  info(t("Verify the organizer yourself. An ID match alone cannot confirm who wrote a file. Ora cannot edit your calendar, send mail or cancel an event.","Verifiko vetë organizatorin. ID-ja e njëjtë nuk provon autorësinë. Ora nuk mund të redaktojë kalendarin, të dërgojë email apo të anulojë ngjarje."));
  addButton(t("Got it","Në rregull"),()=>dialog.close());
}
async function read(path){
  if(sourceFiles)return sourceFiles[path];
  const result=await fetch(path,{cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(6000)});
  if(!result.ok)throw new Error("File unavailable.");
  return path.endsWith(".ics")?result.text():result.json();
}
async function refresh(){
  const before=status;
  try{status=await read("status.json");}catch{status={mode:"unverified"};}
  if(view!=="files"){
    const change=JSON.stringify(before.notice)!==JSON.stringify(status.notice)||before.mode!==status.mode||status.mode!=="example"&&!validLive();
    if(change&&dialog.open)dialog.close();
    view=status.mode==="example"?"example":"verified";render();
  }
  if(status.mode!=="example")setTimeout(refresh,30000);
}
async function main(){
  landscape();language();
  const [cal,original,moved,cancelled]=await Promise.all(["example.ics","original.json","moved.json","cancelled.json"].map(read));
  demo={cal,original,moved,cancelled};
  for(const code of ["en","sq"])$(code).onclick=()=>{sq=code==="sq";render();};
  for(const b of all("[data-demo]"))b.onclick=()=>{if(view==="example"){variant=b.dataset.demo;render();}};
  $("zone").onchange=render;
  $("reset").onclick=()=>{imported=null;view=status.mode==="example"?"example":"verified";render();};
  $("import").onclick=loadFiles;$("inspect").onclick=evidence;$("about").onclick=guide;
  $("action").onclick=()=>{if(report?.mayExport)review();else if(report?.state==="same")evidence();else if(report)draft();};
  $("closeDlg").onclick=()=>dialog.close();
  dialog.addEventListener("close",()=>{if(!dialog.open){body.replaceChildren();serial++;}});
  await refresh();
  if(!sourceFiles)document.addEventListener("visibilitychange",()=>{
    if(!document.hidden&&view==="verified"&&!validLive()){if(dialog.open)dialog.close();render();}
  });
}
main().catch(()=>{
  field("headline",t("Could not open Ora.","Ora nuk u hap."));
  field("error",t("Use the offline demo or start the local server.","Hap versionin pa internet ose nis serverin lokal."));
  $("error").hidden=false;
});
