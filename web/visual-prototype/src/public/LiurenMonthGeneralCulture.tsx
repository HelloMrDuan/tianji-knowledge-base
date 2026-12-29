import { useEffect,useRef,useState } from "react";
import { bindMonthGeneral,lookupMonthGeneralCulture,monthGeneralPairs,type MonthGeneralPair,type MonthGeneralCultureResult } from "./api";
import "./liuren-heavenly-culture.css";

function MonthReader({bound}:{bound:MonthGeneralPair|null}) {
  const [selection,setSelection]=useState<MonthGeneralPair>(bound??monthGeneralPairs[0]);
  const [record,setRecord]=useState<MonthGeneralCultureResult|null>(null);
  const [state,setState]=useState<"idle"|"loading"|"failed">("idle");
  const rev=useRef(0);
  useEffect(()=>()=>{rev.current+=1;},[]);
  async function lookup(){
    const seq=++rev.current;
    setState("loading");setRecord(null);
    try{
      const got=await lookupMonthGeneralCulture(selection);
      if(seq===rev.current){setRecord(got);setState("idle");}
    }catch{if(seq===rev.current)setState("failed");}
  }
  return <section className="entry-guide liuren-culture" id="liuren-month-general-culture" aria-labelledby="liuren-month-general-title">
    <h2 id="liuren-month-general-title">月将古籍名目与历史星次</h2>
    <p>文化资料独立查阅。只展示服务端本次明确返回的已审原典；不以历史星次重算当前月将、中气时间或个人吉凶。</p>
    {bound&&<p>本次实际盘面返回：{bound[0]}（{bound[1]}）。切换目录仅查其他文化资料，不修改盘面。</p>}
    <form onSubmit={e=>{e.preventDefault();void lookup();}}>
      <label htmlFor="liuren-month-general-term">月将名与地支</label>
      <select id="liuren-month-general-term" value={selection[0]} onChange={e=>{
        const item=monthGeneralPairs.find(x=>x[0]===e.target.value);
        if(item){rev.current+=1;setSelection(item);setRecord(null);setState("idle");}
      }}>
        {monthGeneralPairs.map(pair=><option value={pair[0]} key={pair[0]}>{pair[0]}（{pair[1]}）</option>)}
      </select>
      <button type="submit" disabled={state==="loading"}>查阅月将原典</button>
    </form>
    <div aria-live="polite">
      {state==="loading"&&<p role="status">正在向知识库查阅此名目…</p>}
      {state==="failed"&&<p role="alert">这项原典暂未开放或来源不可核验，未使用替代内容。盘面不受影响。</p>}
      {record&&<article aria-label="月将原典">
        <h3>{record.name}（{record.branch}） · {record.edition}</h3>
        <p>原书中气名：{record.historical_term}；历史星次：{record.historical_star_segment}</p>
        <p>古籍历史语境，不是现代天文位置或节气时刻。</p>
        {record.evidence_fragments.map((fragment,i)=><blockquote key={i}>「{fragment}」</blockquote>)}
        {!record.fragments_contiguous&&<p>所列为分段短引，中间文字省略，不拼作原书连续句。</p>}
        <p>{record.locator} · C级证据 · {record.scope}</p>
      </article>}
    </div>
  </section>;
}

export function LiurenMonthGeneralCulture({monthGeneral}:{monthGeneral?:unknown}) {
  const bound=bindMonthGeneral(monthGeneral);
  return <MonthReader key={bound?.join("|")??"independent"} bound={bound}/>;
}
