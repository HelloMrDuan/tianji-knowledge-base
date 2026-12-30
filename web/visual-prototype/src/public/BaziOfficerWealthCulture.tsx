import {useEffect,useRef,useState} from "react";
import {officerWealthCultureKeys,lookupOfficerWealthCulture,type OfficerWealthCultureKey,type OfficerWealthCultureResult} from "./api";
import "./bazi-culture-lookup.css";

const labels={正官:"正官",偏官:"偏官",正财:"正财",偏财:"偏财"};
export function BaziOfficerWealthCulture(){
  const [name,setName]=useState<OfficerWealthCultureKey|"">("");
  const [result,setResult]=useState<OfficerWealthCultureResult|null>(null);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  const sequence=useRef(0);
  useEffect(()=>()=>{sequence.current+=1;},[]);
  function change(value:string){
    sequence.current+=1;
    setName(officerWealthCultureKeys.includes(value as OfficerWealthCultureKey)?value as OfficerWealthCultureKey:"");
    setResult(null);setError("");setLoading(false);
  }
  async function query(){
    if(!name)return;
    const id=++sequence.current;setResult(null);setError("");setLoading(true);
    try{const data=await lookupOfficerWealthCulture(name);if(id===sequence.current)setResult(data);}
    catch{if(id===sequence.current)setError("该原典名义暂无法核验，请稍后重试。");}
    finally{if(id===sequence.current)setLoading(false);}
  }
  return <details className="bazi-culture-lookup" id="bazi-officer-wealth-culture">
    <summary><strong>专业查阅 · 正官、偏官、正财、偏财</strong> <span>《三命通会》卷五，四篇篇首原典示例</span></summary>
    <div className="bazi-culture-contents">
      <p>请选择单个历史名目。双版本原典短引展示古人所举示例，不是完整十神计算表，不读取出生资料，也不推断个人工作、收入或吉凶。</p>
      <div className="bazi-culture-control" role="group" aria-label="官财正偏名目选择">
        <label htmlFor="officer-wealth-culture-name">官财名目</label>
        <select id="officer-wealth-culture-name" value={name} onChange={e=>change(e.target.value)}>
          <option value="">请选择一个名目</option>
          {officerWealthCultureKeys.map(key=><option key={key} value={key}>{labels[key]}</option>)}
        </select>
        <button className="button primary" type="button" disabled={!name||loading} onClick={query}>{loading?"查阅中…":"查阅官财名义"}</button>
      </div>
      {error&&<p className="question-error" role="alert">{error}</p>}
      {result&&<section className="bazi-culture-result" aria-label="官财正偏原典结果" aria-live="polite">
        <h3>{result.key}（原典名目：{result.historical_name}）</h3>
        <p>{result.gloss}</p><p>{result.scope}</p>
        <div className="bazi-culture-editions">{result.editions.map(e=><article key={e.edition}>
          <strong>{e.edition}</strong><blockquote>{e.text}</blockquote>
          <small>{e.chapter} · {e.locator} · C级</small>
        </article>)}</div>
        <p>{result.edition_note}</p>
      </section>}
    </div>
  </details>;
}
