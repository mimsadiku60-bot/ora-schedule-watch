import {test} from "node:test";
import assert from "node:assert/strict";
import {dataURL,readText,readFixture} from "../agent.mjs";
import {parseCalendarTime,readNotice,readCalendar} from "../public/time.mjs";
import {check,calendarCopy} from "../public/engine.mjs";

const ics=await readText(dataURL("example.ics"));
const moved=await readFixture("moved"),original=await readFixture("original"),cancel=await readFixture("cancelled");
const now=Date.parse("2026-12-26T10:00:00Z");
const compare=(n,opts={})=>check(ics,n,{now,...opts});
const file=(n=moved,overrides={})=>calendarCopy(ics,n,{now,approved:true,...overrides});
test("correct baseline",()=>assert.equal(compare(original).state,"same"));
test("Pristina: a two-hour delay changes the day",()=>{
  const r=compare(moved);
  assert.deepEqual([r.from.clock,r.to.clock,r.to.date,r.dayDelta,r.shift],["23:30","01:30","2026-12-29",1,120]);
  assert.deepEqual(r.risks,["start","date","night"]);
});
test("California: the same change stays on one day",()=>{
  const r=compare(moved,{zone:"America/Los_Angeles"});
  assert.equal(r.to.clock,"16:30");assert.equal(r.dayDelta,0);
});
test("handles a half-hour zone",()=>assert.equal(compare(moved,{zone:"Asia/Kolkata"}).to.clock,"06:00"));
test("negative shifts and year boundaries",()=>{
  const r=check(ics.replaceAll("20261228T22","20270101T00").replace("20261228T231500","20270101T011500"),{...moved,zone:"UTC",startsAt:"2026-12-31T22:30:00Z"},{now,zone:"UTC"});
  assert.equal(r.shift,-120);assert.equal(r.dayDelta,-1);
});
test("adjusts length, even when the start matches",()=>assert.deepEqual(compare({...original,durationMinutes:75}).risks,["duration","night"]));
test("reject cancellation as a calendar rewrite",()=>{assert.equal(compare(cancel).state,"cancelled");assert.throws(()=>file(cancel));});
test("no export when unchanged",()=>assert.throws(()=>file(original)));
test("title mismatch requires a human",()=>assert.equal(compare({...moved,title:"Similar event"}).state,"identity"));
test("a newer local calendar wins",()=>assert.equal(check(ics.replace("SEQUENCE:1","SEQUENCE:9"),moved,{now}).state,"older"));
test("no silent calendar writes",()=>assert.throws(()=>file(moved,{approved:false})));
test("no updates after start or end",()=>{
  const start=Date.parse(moved.startsAt);
  assert.equal(compare(moved,{now:start}).state,"started");assert.equal(compare(moved,{now:start+2700000}).state,"past");
  assert.throws(()=>file(moved,{now:start}));
});
test("round trip preserves ID and increments sequence",()=>{
  const text=file();
  const saved=readCalendar(text);
  assert.equal(saved.uid,moved.uid);assert.equal(saved.sequence,2);assert.equal(check(text,moved,{now}).state,"same");
  assert.ok(text.endsWith("\r\n"));assert.ok(!text.replaceAll("\r\n","").includes("\n"));
});
test("calendar text is escaped and folded by UTF-8 octet count",()=>{
  const title="Dëborë, ora; 早 "+("ë❄".repeat(38));
  const src=ics.replace(original.title,title.replaceAll(",","\\,").replaceAll(";","\\;"));
  const text=calendarCopy(src,{...moved,title},{now,approved:true});
  for(const line of text.split("\r\n"))assert.ok(Buffer.byteLength(line)<=75);
  assert.equal(readCalendar(text).title,title);
});
test("extra invitation details never disappear silently",()=>{
  const src=ics.replace("END:VEVENT","ATTENDEE:mailto:fake@ora.example\nEND:VEVENT");
  assert.equal(check(src,moved,{now}).mayExport,false);
  assert.throws(()=>calendarCopy(src,moved,{now,approved:true}));
});
test("reject stale announcements and same-revision conflicts",()=>{
  assert.throws(()=>compare(original,{previous:moved}),/older/);
  assert.throws(()=>compare({...moved,durationMinutes:65},{previous:moved}),/conflicting/);
});
test("refuse a changing source",()=>assert.throws(()=>compare(moved,{previous:{...original,source:"A new organizer"}})));
test("a different event ID cannot replace this one",()=>assert.throws(()=>compare({...moved,uid:"elsewhere"})));
test("unknown local zone",()=>assert.throws(()=>compare(moved,{zone:"City/Unknown"})));
test("summer time in Pristina",()=>assert.equal(new Date(parseCalendarTime("20270701T083000","Europe/Belgrade")).toISOString(),"2027-07-01T06:30:00.000Z"));
test("spring clock gap",()=>assert.throws(()=>parseCalendarTime("20270328T023000","Europe/Belgrade"),/does not exist/));
test("autumn overlap",()=>assert.throws(()=>parseCalendarTime("20271031T023000","Europe/Belgrade"),/twice/));
test("Lord Howe half-hour fall transition",()=>assert.throws(()=>parseCalendarTime("20270404T014500","Australia/Lord_Howe"),/twice/));
test("explicit UTC resolves the autumn overlap",()=>assert.equal(parseCalendarTime("20271031T013000Z"),Date.parse("2027-10-31T01:30:00Z")));
test("a bad UTC offset is never guessed",()=>assert.throws(()=>readNotice({...moved,startsAt:"2026-12-28T16:30:00-07:00"}),/offset/));
test("a clock change is not a two-hour delay",()=>{
  const notice={...moved,zone:"Europe/Belgrade",startsAt:"2027-03-28T03:30:00+02:00"};
  const r=check(ics.replace("20261228T223000Z","20270328T003000Z").replace("20261228T231500Z","20270328T011500Z"),notice,{now});
  assert.equal(r.shift,60);assert.equal(r.from.clock,"01:30");assert.equal(r.to.clock,"03:30");
});
for(const [name,value] of Object.entries({
  badDate:"20260230T124500Z",badLeapDay:"20270229T153000Z",badHour:"20261230T250000Z",floating:"20261231T030000",allDay:"20261231"
}))test(name,()=>assert.throws(()=>parseCalendarTime(value)));
for(const [name,n] of Object.entries({zeroDuration:{durationMinutes:0},wrongVersion:{schema:9},badSource:{source:"A\r\nInjected"},badId:{uid:"ok\nEND:VEVENT"},rev:{revision:1.5},status:{status:"active"},html:{title:"<b>bad</b>\u202e"}}))
  test("reject field: "+name,()=>assert.throws(()=>readNotice({...moved,...n})));
for(const [name,line] of Object.entries({extra:"BEGIN:VEVENT",uid:"UID:another",recurrence:"RRULE:FREQ=DAILY",empty:"END:VCALENDAR",fold:"BROKEN"}))
  test("reject calendar: "+name,()=>assert.throws(()=>readCalendar(ics.replace("END:VEVENT",line+"\nEND:VEVENT"))));
