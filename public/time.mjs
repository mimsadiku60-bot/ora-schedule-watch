// Pure functions shared by the agent, the CLI and the browser. No network or Date.parse of local dates.
const minute = 60_000;
export const DEFAULT_ZONE = "Europe/Belgrade"; // IANA rules used in Pristina
const formats = new Map();
export function insist(ok, message) { if (!ok) throw new Error(message); }
export function zoneOK(zone) {
  return typeof zone === "string" && /^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z_+-]+){1,2})$/.test(zone) &&
    (() => {try { formatter(zone); return true; } catch { return false; }})();
}
function formatter(zone) {
  if (!formats.has(zone)) {
    if (formats.size > 64) formats.clear();
    formats.set(zone, new Intl.DateTimeFormat("en-CA", {
      timeZone:zone, calendar:"gregory", numberingSystem:"latn", hourCycle:"h23",
      year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"
    }));
  }
  return formats.get(zone);
}
export function wall(ms, zone) {
  const fields = {};
  for (const {type,value} of formatter(zone).formatToParts(ms)) if(type !== "literal") fields[type] = value;
  const {year,month,day,hour,minute:min,second} = fields;
  return {date:year+"-"+month+"-"+day, clock:hour+":"+min, second, minutes:+hour*60+(+min)};
}
export function localDay(ms, zone) {return wall(ms,zone).date;}
export function utcStamp(ms) {
  return new Date(ms).toISOString().slice(0,19).replace(/[-:]/g,"")+"Z";
}
function naive(parts) {
  const [y,mo,d,h,mi,s] = parts.map(Number);
  const value = Date.UTC(y,mo-1,d,h,mi,s);
  insist(Number.isFinite(value) && y>=1900 && y<=9998 && utcStamp(value).replace("T","")===parts.join("")+"Z","Invalid date or time.");
  return value;
}
export function parseCalendarTime(text, zone) {
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(text);
  insist(match,"Use a timed event in UTC or an IANA time zone.");
  const center = naive(match.slice(1,7));
  if(match[7]) {
    insist(!zone,"Use UTC or a time zone, not both.");
    return center;
  }
  insist(zoneOK(zone),"Floating or unknown time zone. Export the event with its time zone.");
  // Get offsets on both sides of a crossing, including half-hour transitions.
  const offsets = new Set();
  for (const days of [-2,-1,0,1,2]) {
    const probe = center + days*86400000;
    const w = wall(probe,zone);
    const local = Date.parse(w.date+"T"+w.clock+":"+w.second+"Z");
    offsets.add(local-probe);
  }
  const matches = [...offsets].map(o=>center-o).filter(ms=>{
    const w=wall(ms, zone);
    return w.date.replaceAll("-","")+"T"+w.clock.replace(":","")+w.second === text;
  });
  insist(matches.length !== 0, "This local time does not exist. Check the daylight-saving transition.");
  insist(matches.length === 1, "This local time occurs twice. Use UTC to identify the right one.");
  return matches[0];
}
function clean(value,max=120) {
  return typeof value==="string" && value.length>0 && value.length<=max &&
    value.trim()===value && !/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(value);
}
function validUID(s) {return clean(s,200) && /^[a-zA-Z0-9_.@+~-]+$/.test(s);}
export function readNotice(obj) {
  insist(obj && typeof obj==="object" && !Array.isArray(obj) && obj.schema===1,"Unsupported notice format.");
  const {uid,revision,source,title,startsAt,zone,durationMinutes,status}=obj;
  insist(validUID(uid) && clean(source) && clean(title,240),"Invalid organizer, title or event ID.");
  insist(Number.isSafeInteger(revision) && revision>0 && revision<2147483647,"Invalid revision.");
  insist(status==="confirmed"||status==="cancelled","Unknown event status.");
  insist(zoneOK(zone),"Unknown organizer time zone.");
  insist(Number.isInteger(durationMinutes) && durationMinutes>0 && durationMinutes<=10080,"Invalid duration.");
  const m = typeof startsAt==="string" && /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.exec(startsAt);
  insist(m && m[6]==="00" && !startsAt.endsWith("-00:00"),"Use an offset and a whole minute for the announced time.");
  naive(m.slice(1,7));
  const start=Date.parse(startsAt);
  insist(Number.isFinite(start),"Invalid announcement time.");
  const w=wall(start,zone);
  insist(w.date+"T"+w.clock+":"+w.second===startsAt.slice(0,19),"The UTC offset disagrees with the organizer time zone.");
  return {schema:1,uid,source,title,revision,status,startsAt,zone,durationMinutes,start,end:start+durationMinutes*minute};
}
export function readCalendar(raw) {
  insist(typeof raw==="string" && raw.length<65536, "Use one calendar file smaller than 64 KB.");
  const lines=raw.replace(/^\uFEFF/,"").replace(/\r\n/g,"\n").replace(/\n[ \t]/g,"").trimEnd().split("\n");
  insist(lines[0]==="BEGIN:VCALENDAR"&&lines.at(-1)==="END:VCALENDAR","Expected one iCalendar file.");
  let event=false, finished=false, version=false;
  const fields=new Map(), skip=[];
  for(const line of lines.slice(1,-1)){
    if(line==="BEGIN:VEVENT"){ insist(!event&&!finished,"Export only one event."); event=true;continue; }
    if(line==="END:VEVENT"){ insist(event,"Malformed calendar."); finished=true;event=false;continue; }
    if(!line)continue;
    const idx=line.indexOf(":");
    insist(idx>0&&!/[\u0000-\u001f\u007f]/.test(line),"Malformed calendar line.");
    const header=line.slice(0,idx), value=line.slice(idx+1);
    const [key,...params]=header.split(";");
    const name=key.toUpperCase();
    insist(!["BEGIN","END","METHOD","RRULE","EXDATE","RDATE","RECURRENCE-ID","EXRULE"].includes(name),"Use one non-recurring personal event without alarms or invitations.");
    if(!event) {
      if(name==="VERSION"){insist(value==="2.0"&&!version,"Invalid calendar version.");version=true;}
      else insist(name==="PRODID"||name==="CALSCALE"||name.startsWith("X-"),"Unsupported calendar metadata.");
      continue;
    }
    if (!["UID","SUMMARY","DTSTART","DTEND","SEQUENCE","DTSTAMP","STATUS"].includes(name)) {
      skip.push(name); continue;
    }
    insist(!fields.has(name),"Duplicate field "+name+".");
    let zone;
    if(params.length) {
      insist(["DTSTART","DTEND"].includes(name)&&params.length===1&&params[0].startsWith("TZID="),"Unsupported calendar parameters.");
      zone=params[0].slice(5);insist(zoneOK(zone),"Unknown time zone.");
    }
    fields.set(name,{value,zone});
  }
  insist(finished&&!event&&version,"Expected a complete iCalendar 2.0 event.");
  const get=key=>fields.get(key)?.value;
  const uid=get("UID"),title=(get("SUMMARY")||"").replace(/\\([\\,;])/g,"$1");
  insist(validUID(uid)&&clean(title,240),"Add a valid event ID and title.");
  insist(!get("STATUS")||get("STATUS")==="CONFIRMED","Only active calendar items can be checked.");
  const t=key=>parseCalendarTime(get(key),fields.get(key)?.zone);
  const start=t("DTSTART"),end=t("DTEND");
  insist(end>start&&end-start<=10080*minute&&(start%minute)===0&&(end%minute)===0,"Invalid event length or partial minute.");
  const seq=get("SEQUENCE")??"0";
  insist(/^(0|[1-9]\d{0,9})$/.test(seq)&&+seq<2147483647,"Invalid sequence.");
  return {uid,title,sequence:+seq,start,end,hasExtraFields:skip.length>0};
}
