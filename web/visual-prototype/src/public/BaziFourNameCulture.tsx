import {useEffect,useRef,useState} from "react";
import {fourNameCultureKeys,lookupFourNameCulture,type FourNameCultureKey,type FourNameCultureResult} from "./api";
import "./bazi-culture-lookup.css";

const labels={印:"印 · 印绶",食:"食 · 食神",官:"官 · 官煞",財:"财 · 妻财（历史术语）"};
export function BaziFourNameCulture(){
  const [name,setName]=useState<FourNameCultureKey|"">("");
  const [result,setResult]=useState<FourNameCultureResult|null>(null);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  const sequence=useRef(0);
  useEffect(()=>()=>{sequence.current+=1;},[]);
  function change(value:string){
    sequence.current+=1;
    setName(fourNameCultureKeys.includes(value as FourNameCultureKey)?value as FourNameCultureKey:"");
    setResult(null);setError("");setLoading(false);
  }
  async function query(){
    if(!name)return;
    const id=++sequence.current;setResult(null);setError("");setLoading(true);
    try{const data=await lookupFourNameCulture(name);if(id===sequence.current)setResult(data);}
    catch{if(id===sequence.current)setError("该原典名义暂无法核验，请稍后重试。");}
    finally{if(id===sequence.current)setLoading(false);}
  }
  return <details className="bazi-culture-lookup" id="bazi-four-name-culture">
    <summary><strong>专业查阅 · 印食官财古典名义</strong> <span>《三命通会》卷五，四类历史术语</span></summary>
    <div className="bazi-culture-contents">
      <p>请选择一个历史名目。这是古籍文化解释，并不是十神完整对照表，不读取出生资料，也不推断个人婚姻、财富、事业或吉凶。</p>
      <div className="bazi-culture-control" role="group" aria-label="印食官财名目选择">
        <label htmlFor="four-name-culture-name">名目</label>
        <select id="four-name-culture-name" value={name} onChange={e=>change(e.target.value)}>
          <option value="">请选择一个名目</option>
          {fourNameCultureKeys.map(key=><option key={key} value={key}>{labels[key]}</option>)}
        </select>
        <button className="button primary" type="button" disabled={!name||loading} onClick={query}>{loading?"查阅中…":"查阅名义"}</button>
      </div>
      {error&&<p className="question-error" role="alert">{error}</p>}
      {result&&<section className="bazi-culture-result" aria-label="印食官财原典结果" aria-live="polite">
        <h3>{result.key} · {result.historical_name}（历史术语）</h3>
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
