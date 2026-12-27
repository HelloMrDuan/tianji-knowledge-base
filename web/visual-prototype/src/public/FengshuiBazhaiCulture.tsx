import { useEffect, useRef, useState } from "react";
import { bazhaiCultureTrigrams, lookupBazhaiCulture, type BazhaiCultureResult } from "./api";
import "./fengshui-bazhai-culture.css";

export function FengshuiBazhaiCulture() {
  const [trigram, setTrigram] = useState("");
  const [result, setResult] = useState<BazhaiCultureResult|null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const version = useRef(0);
  useEffect(() => () => { version.current += 1; }, []);
  function change(value: string) {
    version.current += 1; setTrigram(value); setResult(null); setError(""); setLoading(false);
  }
  async function lookup() {
    if (!trigram || loading) return;
    const id = ++version.current;
    setLoading(true); setError(""); setResult(null);
    try {
      const r = await lookupBazhaiCulture(trigram);
      if (id === version.current) setResult(r);
    } catch {
      if (id === version.current) setError("历史名目查阅暂未完成资料核验或服务不可用。请稍后重试。");
    } finally {
      if (id === version.current) setLoading(false);
    }
  }
  return <details className="fengshui-bazhai-culture" id="fengshui-bazhai-culture">
    <summary>
      <strong>八宅古籍查阅 · 東西四宅／四位名目</strong>
      <span>两部不同古籍的历史名称并列，不作命宅或方位判断</span>
    </summary>
    <div className="fengshui-bazhai-contents">
      <p>独立选择一个卦名进行文化查阅。本页不读取坐向、经纬度、住宅或出生资料，不保存所选卦名。此处的東西是古籍内的分类名目，并非现代地理方位。</p>
      <div className="fengshui-bazhai-control">
        <label htmlFor="bazhai-culture-trigram">查阅卦名</label>
        <select id="bazhai-culture-trigram" value={trigram} onChange={e=>change(e.target.value)}>
          <option value="">请选择一卦</option>
          {bazhaiCultureTrigrams.map(g=><option key={g} value={g}>{g==="离"?"离（離）":g==="兑"?"兑（兌）":g}</option>)}
        </select>
        <button className="button primary" type="button" disabled={!trigram||loading} onClick={lookup}>
          {loading?"正在查阅…":"查阅两部古籍"}
        </button>
      </div>
      {error&&<p className="fengshui-bazhai-error" role="alert">{error}</p>}
      {result&&<section className="fengshui-bazhai-result" aria-label="八宅历史名目查阅结果">
        <h3>{result.trigram} · 原文分组名目</h3>
        <p>{result.scope}</p>
        <div className="fengshui-bazhai-citations">
          {result.citations.map(c=><article key={c.work} aria-label={c.work+" 历史名称"}>
            <h4>《{c.work}》</h4>
            <p className="fengshui-bazhai-edition">{c.edition}</p>
            <p className="fengshui-bazhai-label">{c.label}</p>
            <blockquote>{c.text}</blockquote>
            <p>{c.locator} · C级</p>
            <p>{c.context}</p>
          </article>)}
        </div>
        <p>只并列上述两个历史名称，不统一两书的宅法口径；不形成当代住宅或个人建议。</p>
      </section>}
    </div>
  </details>;
}
