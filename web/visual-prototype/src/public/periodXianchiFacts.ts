/** Period presentation validation only. Never derives a missing Xianchi target or flag.
 * The backend returns separate target/boolean rows, counts, and a positive date list.
 * Only display a whole-window aggregate if those redundant returned facts agree. */
import {validNavigationDate} from './periodNavigation';
const stems='甲乙丙丁戊己庚辛壬癸',branches='子丑寅卯辰巳午未申酉戌亥';
const keys=['year','day'] as const;
type Basis={target:string;matched:boolean}|{target:null;matched:null};
type DayFacts={year:Basis;day:Basis;count:number|null};
type HitDate={date:string;ganzhi:string;hit_count:number};
const unknownBasis=():Basis=>({target:null,matched:null});
const one=(v:unknown,set:string):v is string=>typeof v==='string'&&v.length===1&&set.includes(v);
function validGanzhi(v:any):boolean{return !!v&&one(v.stem,stems)&&one(v.branch,branches)&&v.ganzhi===v.stem+v.branch;}
function readBasis(target:unknown,matched:unknown,actual:unknown):Basis{
  // Equality checks a returned boolean's consistency, not a missing value's meaning.
  return one(target,branches)&&one(actual,branches)&&typeof matched==='boolean'&&matched===(target===actual)?{target,matched}:unknownBasis();
}
function readDay(row:any):DayFacts{
  if(!validGanzhi(row))return {year:unknownBasis(),day:unknownBasis(),count:null};
  const a=row.xianchi_activation;
  const year=readBasis(a?.year_branch_basis?.target_branch,a?.year_branch_basis?.matched,row.branch);
  const day=readBasis(a?.day_branch_basis?.target_branch,a?.day_branch_basis?.matched,row.branch);
  const count=year.matched!==null&&day.matched!==null&&Number.isInteger(row.xianchi_hit_count)&&row.xianchi_hit_count===Number(year.matched)+Number(day.matched)?row.xianchi_hit_count:null;
  return {year,day,count};
}
export function readPeriodXianchi(rows:unknown,summaryHits:unknown,completeCalendar:boolean):{byDate:Map<string,DayFacts>;hitDates:HitDate[]|null}{
  const byDate=new Map<string,DayFacts>();
  if(!Array.isArray(rows)||!rows.length||rows.some(row=>!row||!validNavigationDate(row.date)))return {byDate,hitDates:null};
  for(const row of rows){if(byDate.has(row.date))return {byDate:new Map(),hitDates:null};byDate.set(row.date,readDay(row));}
  // The same fixed natal targets apply throughout this response. If several
  // valid-looking rows disagree on a target, none of those target identities is
  // authoritative; do not choose a majority or use a calendar lookup.
  for(const key of keys){
    const seen=new Set([...byDate.values()].flatMap(f=>f[key].target===null?[]:[f[key].target]));
    if(seen.size>1)for(const fact of byDate.values()){fact[key]=unknownBasis();fact.count=null;}
  }
  if(!completeCalendar||[...byDate.values()].some(f=>f.count===null)||!Array.isArray(summaryHits))return {byDate,hitDates:null};
  const expected=rows.filter(row=>byDate.get(row.date)!.count!>0).sort((a,b)=>a.date.localeCompare(b.date));
  if(summaryHits.length!==expected.length)return {byDate,hitDates:null};
  const verified:HitDate[]=[];
  for(let i=0;i<expected.length;i++){
    const row=expected[i],raw=summaryHits[i],count=byDate.get(row.date)!.count;
    if(!raw||raw.date!==row.date||raw.ganzhi!==row.ganzhi||raw.hit_count!==count)return {byDate,hitDates:null};
    verified.push({date:raw.date,ganzhi:raw.ganzhi,hit_count:raw.hit_count});
  }
  return {byDate,hitDates:verified};
}
export function readMonthXianchi(month:any,xianchi:any):{year:Basis;day:Basis}{
  if(!validGanzhi(month))return {year:unknownBasis(),day:unknownBasis()};
  return {year:readBasis(xianchi?.year_target_branch,xianchi?.year_target_hit,month.branch),day:readBasis(xianchi?.day_target_branch,xianchi?.day_target_hit,month.branch)};
}
export function periodXianchiBasisText(basis:Basis|undefined):string{
  return !basis||basis.matched===null?'—（资料未齐，暂不可核）':`${basis.target}（${basis.matched?'命中':'未命中'}）`;
}
