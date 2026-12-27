import {useRef,useState} from "react";
import {liurenCultureTerms,lookupLiurenHeavenlyCulture,type LiurenHeavenlyCultureResult} from "./api";
import "./liuren-heavenly-culture.css";

const states={listed:"本选段列名",alias:"同名，不另计",uncertain_reading:"首字疑读未定",empty_position:"空位，非神将",not_attested:"本选段未见此名"};
export function LiurenHeavenlyGeneralsCulture(){
  const [term,setTerm]=useState("天空");
  const [result,setResult]=useState<LiurenHeavenlyCultureResult|null>(null);
  const [status,setStatus]=useState<"idle"|"loading"|"failed">("idle");
  const request=useRef(0);
  async function submit(){
    const seq=++request.current;
    setStatus("loading");setResult(null);
    try{
      const r=await lookupLiurenHeavenlyCulture(term);
      if(seq===request.current){setResult(r);setStatus("idle");}
    }catch{if(seq===request.current)setStatus("failed");}
  }
  return <section className="entry-guide liuren-culture" aria-labelledby="liuren-culture-title" id="liuren-heavenly-culture">
    <h2 id="liuren-culture-title">天将古籍名目对照</h2>
    <p>两种历史记载分别查阅，原名与异说不作合并。此处不排天将，不改变上方测算。</p>
    <form onSubmit={e=>{e.preventDefault();void submit();}}>
      <label htmlFor="liuren-culture-term">查阅名目</label>
      <select id="liuren-culture-term" value={term} onChange={e=>{++request.current;setTerm(e.target.value);setResult(null);setStatus("idle");}}>
        {liurenCultureTerms.map(t=><option key={t}>{t}</option>)}
      </select>
      <button type="submit" disabled={status==="loading"}>查阅古籍</button>
    </form>
    <div aria-live="polite">
      {status==="loading"&&<p role="status">正在查阅已审定古籍…</p>}
      {status==="failed"&&<p role="alert">古籍查阅暂不可用，未使用其他来源替代。请稍后重试。</p>}
      {result&&<>
        <h3>「{result.term}」各书记载</h3>
        <p>{result.scope}</p>
        <div className="liuren-culture-editions">{result.editions.map(edition=><article key={edition.edition}>
          <h4>{edition.edition} · C级证据</h4>
          <p><strong>{states[edition.match]}</strong> · {edition.count}神将名目</p>
          <dl><dt>主</dt><dd>{edition.leader}</dd><dt>前五（原文名目次序）</dt><dd>{edition.front.join("、")}</dd>
            <dt>后列（原文名目次序）</dt><dd>{edition.back.join("、")}</dd></dl>
          <p>{edition.note}</p>
          {edition.evidence.map((e,i)=><blockquote key={i}>「{e.text}」<small>{e.locator} · C级</small></blockquote>)}
          <details><summary>相关原典说明</summary>{edition.context.map((e,i)=><blockquote key={i}>「{e.text}」<small>{e.locator} · C级</small></blockquote>)}</details>
        </article>)}</div>
      </>}
    </div>
  </section>;
}
