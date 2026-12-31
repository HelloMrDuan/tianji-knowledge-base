import {useEffect,useRef,useState} from "react";
import {shishangCultureKeys,lookupShishangCulture,type ShishangCultureKey,type ShishangCultureResult} from "./api";
import "./bazi-culture-lookup.css";

const labels={伤官:"伤官",食神:"食神"};
export function BaziShishangCulture(){
  const [name,setName]=useState<ShishangCultureKey|"">("");
  const [result,setResult]=useState<ShishangCultureResult|null>(null);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  const sequence=useRef(0);
  useEffect(()=>()=>{sequence.current+=1;},[]);
  function change(value:string){
    sequence.current+=1;
    setName(shishangCultureKeys.includes(value as ShishangCultureKey)?value as ShishangCultureKey:"");
    setResult(null);setError("");setLoading(false);
  }
  async function query(){
    if(!name)return;
    const id=++sequence.current;setResult(null);setError("");setLoading(true);
    try{const data=await lookupShishangCulture(name);if(id===sequence.current)setResult(data);}
    catch{if(id===sequence.current)setError("该原典名义暂无法核验，请稍后重试。");}
    finally{if(id===sequence.current)setLoading(false);}
  }
  return <details className="bazi-culture-lookup" id="bazi-shishang-culture">
    <summary><strong>专业查阅 · 伤官、食神</strong> <span>《三命通会》卷五，两篇篇首原典示例</span></summary>
    <div className="bazi-culture-contents">
      <p>请选择单个历史名目。双版本原典短引展示古人所举示例，不是完整十神计算表，不读取出生资料，也不推断个人格局、工作、收入或吉凶。</p>
      <div className="bazi-culture-control" role="group" aria-label="食伤名目选择">
        <label htmlFor="shishang-culture-name">食伤名目</label>
        <select id="shishang-culture-name" value={name} onChange={e=>change(e.target.value)}>
          <option value="">请选择一个名目</option>
          {shishangCultureKeys.map(key=><option key={key} value={key}>{labels[key]}</option>)}
        </select>
        <button className="button primary" type="button" disabled={!name||loading} onClick={query}>{loading?"查阅中…":"查阅食伤名义"}</button>
      </div>
      {error&&<p className="question-error" role="alert">{error}</p>}
      {result&&<section className="bazi-culture-result" aria-label="食伤原典结果" aria-live="polite">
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
