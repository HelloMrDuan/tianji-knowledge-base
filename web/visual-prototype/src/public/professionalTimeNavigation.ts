// Only move the submitted fixed +08:00 civil timestamp, not a computed
// calendar pillar, lunar date, solar term or chart. The existing server is
// solely responsible for validating and recalculating the next request.
export type TimeChartDomain = "qimen"|"liuren";
const minYear=1900,maxYear=2099;
function wallDate(value:string):Date|null{
  const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?\+08:00$/.exec(value);
  if(!m)return null;
  const [,y,mo,d,h,mi,s="00"]=m;
  const parts=[y,mo,d,h,mi,s].map(Number);
  const [year,month,day,hour,minute,second]=parts;
  if(year<minYear||year>maxYear)return null;
  const date=new Date(Date.UTC(year,month-1,day,hour,minute,second));
  // Date.UTC rolls impossible dates/times forward; explicitly reject them.
  if(!Number.isFinite(date.getTime())||
      date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day||
      date.getUTCHours()!==hour||date.getUTCMinutes()!==minute||date.getUTCSeconds()!==second)return null;
  return date;
}
/** Supports only the ordinary entry form's fixed +08 input. No conversion
 * from another offset, no DST assumptions, no browser-local timezone. */
export function timeNavigationValue(query:string):string|null{
  const p=new URLSearchParams(query);
  if(p.getAll("value").length!==1||[...p.keys()].some(k=>k!=="value"))return null;
  const value=p.get("value")!;
  return wallDate(value)?value:null;
}
export function shiftedTimeValue(value:string,direction:-1|1):string|null{
  if(direction!==-1&&direction!==1)return null;
  const date=wallDate(value);if(!date)return null;
  const next=new Date(date.getTime()+direction*2*60*60*1000);
  if(next.getUTCFullYear()<minYear||next.getUTCFullYear()>maxYear)return null;
  return next.toISOString().slice(0,19)+"+08:00";
}
export function timeResultHref(domain:TimeChartDomain,value:string):string{
  return "/"+domain+"/result?value="+encodeURIComponent(value);
}
