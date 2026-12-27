import {useEffect,useRef,useState} from "react";
import {ganzhiGlossSymbols,lookupGanzhiGloss,type GanzhiGlossKind,type GanzhiGlossResult} from "./api";
import "./bazi-culture-lookup.css";

export function BaziGanzhiGlossLookup(){
  const [kind,setKind]=useState<GanzhiGlossKind>("stem");
  const [symbol,setSymbol]=useState("");
  const [result,setResult]=useState<GanzhiGlossResult|null>(null);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  const sequence=useRef(0);
  useEffect(()=>()=>{sequence.current+=1;},[]);
  function reset(nextKind:GanzhiGlossKind,nextSymbol:string){
    sequence.current+=1;setKind(nextKind);setSymbol(nextSymbol);setResult(null);setError("");setLoading(false);
  }
  async function query(){
    if(!ganzhiGlossSymbols[kind].includes(symbol))return;
    const id=++sequence.current;setResult(null);setError("");setLoading(true);
    try{
      const response=await lookupGanzhiGloss(kind,symbol);
      if(id===sequence.current)setResult(response);
    }catch{
      if(id===sequence.current)setError("该古籍释名暂未通过资料核验，或服务暂不可用。");
    }finally{
      if(id===sequence.current)setLoading(false);
    }
  }
  return <details className="bazi-culture-lookup" id="bazi-ganzhi-gloss-lookup">
    <summary><strong>专业查阅 · 十干十二支古籍释名</strong> <span>同一古书的两版短引，不推个人命运</span></summary>
    <div className="bazi-culture-contents">
      <p>请选择天干或地支中的一个单字。本查阅不读取或保存出生资料、不计算吉凶，也不是现代文字学字源考证。</p>
      <div className="bazi-culture-control" role="group" aria-label="传统干支单字选择">
        <label htmlFor="ganzhi-gloss-kind">类别</label>
        <select id="ganzhi-gloss-kind" value={kind} onChange={e=>reset(e.target.value==="branch"?"branch":"stem","")}>
          <option value="stem">天干</option><option value="branch">地支</option>
        </select>
        <label htmlFor="ganzhi-gloss-symbol">单字</label>
        <select id="ganzhi-gloss-symbol" value={symbol} onChange={e=>reset(kind,e.target.value)}>
          <option value="">选择单字</option>
          {ganzhiGlossSymbols[kind].map(x=><option key={x} value={x}>{x}</option>)}
        </select>
        <button className="button primary" type="button" disabled={!symbol||loading} onClick={query}>{loading?"查阅中…":"查阅古籍释名"}</button>
      </div>
      {error&&<p role="alert" className="question-error">{error}</p>}
      {result&&<section className="bazi-culture-result" aria-label="干支古籍释名结果" aria-live="polite">
        <h3>{result.symbol} · {result.kind==="stem"?"天干":"地支"} · 传统释名</h3>
        <p>{result.gloss}</p>
        <p>{result.scope}</p>
        <div className="bazi-culture-editions">{result.editions.map(e=><article key={e.edition}>
          <strong>{e.edition}</strong><blockquote>{e.text}</blockquote>
          <small>{e.chapter} · {e.locator} · C级</small>
        </article>)}</div>
        <p>{result.reading_uncertain?"原印字形有疑读。":""}{result.edition_note}</p>
        <p>同一古书不同版次，不作独立学说加权，不提供个体命理判断。</p>
      </section>}
    </div>
  </details>;
}
