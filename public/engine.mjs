import { wall, readNotice, readCalendar, utcStamp, insist, zoneOK, DEFAULT_ZONE } from "./time.mjs";

export function check(calendarText, rawNotice, options = {}) {
  const {zone=DEFAULT_ZONE, previous=null, now=Date.now()} = options;
  insist(zoneOK(zone),"Choose a valid local time zone.");
  const event=readCalendar(calendarText);
  const notice=readNotice(rawNotice);
  insist(event.uid===notice.uid,"These two records belong to different events.");
  if (previous) {
    const before=readNotice(previous);
    insist(before.source===notice.source && before.uid===notice.uid,"The organizer or event identifier changed.");
    insist(before.revision<=notice.revision,"Refused an older announcement.");
    if(before.revision===notice.revision) insist(JSON.stringify(before)===JSON.stringify(notice),"The same revision contains conflicting information.");
  }
  const shift=(notice.start-event.start)/60000, span=(event.end-event.start)/60000;
  const from=wall(event.start,zone),to=wall(notice.start,zone);
  const dayDelta=(Date.parse(to.date+"T00:00:00Z")-Date.parse(from.date+"T00:00:00Z"))/86400000;
  const risks=[];
  if (shift) risks.push("start");
  if (dayDelta) risks.push("date");
  if (span!==notice.durationMinutes) risks.push("duration");
  if (event.title!==notice.title) risks.push("title");
  if (to.minutes<7*60 || to.minutes>=23*60) risks.push("night");
  const state = notice.status==="cancelled" ? "cancelled" :
    notice.end<=now ? "past" : notice.start<=now ? "started" :
    event.sequence>notice.revision ? "older" :
    event.title!==notice.title ? "identity" :
    shift||span!==notice.durationMinutes ? "changed" : "same";
  return {event,notice,zone,state,shift,span,dayDelta,from,to,risks,
    mayExport:state==="changed"&&!event.hasExtraFields};
}

// Fold at 75 octets without splitting a UTF-8 code point. The space is part of the next line.
const utf8=new TextEncoder();
function fold(line) {
  let buf="",count=0;
  for (const ch of line) {
    const len=utf8.encode(ch).length;
    if(count+len>75){buf+="\r\n ";count=1;}
    buf+=ch;count+=len;
  }
  return buf;
}
const escapeText=s=>s.replace(/[\\;,]/g,c=>"\\"+c);
export function calendarCopy(input,notice,{approved=false,now=Date.now(),previous=null,zone=DEFAULT_ZONE}={}) {
  insist(approved===true,"Review and confirm the proposed change first.");
  const report=check(input,notice,{previous,now,zone});
  insist(report.mayExport,"No safe calendar change is available.");
  const n=report.notice;
  return ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Ora//Local schedule check//EN",
    "BEGIN:VEVENT","UID:"+n.uid,"DTSTAMP:"+utcStamp(now),
    "SEQUENCE:"+Math.max(n.revision,report.event.sequence+1),"SUMMARY:"+escapeText(n.title),
    "DTSTART:"+utcStamp(n.start),"DTEND:"+utcStamp(n.end),
    "STATUS:CONFIRMED","END:VEVENT","END:VCALENDAR",""].map(fold).join("\r\n");
}
export function reading(result) {
  const {event,notice,state,from,to,shift,dayDelta,zone,mayExport}=result;
  return {state, uid:event.uid, revision:notice.revision, source:notice.source,
    savedLocal:from.date+" "+from.clock, organizerLocal:to.date+" "+to.clock, zone, shiftMinutes:shift,
    localDayDelta:dayDelta, needsHuman:state!=="same", exportAfterReview:mayExport, risks:result.risks};
}
