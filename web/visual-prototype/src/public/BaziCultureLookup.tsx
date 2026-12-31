import { useEffect, useRef, useState } from "react";
import { cultureGanzhi, lookupBaziCulture, type BaziCultureResult } from "./api";
import "./bazi-culture-lookup.css";
import {BaziGanzhiGlossLookup} from "./BaziGanzhiGlossLookup";
import {BaziFourNameCulture} from "./BaziFourNameCulture";
import {BaziOfficerWealthCulture} from "./BaziOfficerWealthCulture";
import {BaziShishangCulture} from "./BaziShishangCulture";
import {BaziYinDaoshiCulture} from "./BaziYinDaoshiCulture";

export function BaziCultureLookup() {
  const [ganzhi, setGanzhi]=useState("");
  const [result, setResult]=useState<BaziCultureResult|null>(null);
  const [loading, setLoading]=useState(false);
  const [error, setError]=useState("");
  const version=useRef(0);
  useEffect(()=>()=>{version.current+=1;},[]);
  function change(value:string) {
    version.current+=1; setGanzhi(value);setResult(null);setError("");setLoading(false);
  }
  async function run() {
    if (!ganzhi) return;
    const id=++version.current;
    setLoading(true);setError("");setResult(null);
    try {
      const r=await lookupBaziCulture(ganzhi);
      if(id===version.current) setResult(r);
    } catch {
      if(id===version.current) setError("传统干支查阅暂未完成资料核验，或服务不可用。请稍后重试。");
    } finally { if(id===version.current)setLoading(false); }
  }
  return <><details className="bazi-culture-lookup" id="bazi-culture-lookup">
    <summary><strong>专业查阅 · 纳音与六旬</strong> <span>独立干支名目、两版古籍对照，不作个人命理判断</span></summary>
    <div className="bazi-culture-contents">
      <p>请显式选择一个干支。本查询不读取或保存出生资料，也不选择命盘中的任何一柱。</p>
      <div className="bazi-culture-control">
        <label htmlFor="bazi-culture-ganzhi">干支</label>
        <select id="bazi-culture-ganzhi" value={ganzhi} onChange={e=>change(e.target.value)}>
          <option value="">选择六十干支之一</option>
          {cultureGanzhi.map(g=><option key={g} value={g}>{g}</option>)}
        </select>
        <button className="button primary" type="button" disabled={!ganzhi||loading} onClick={run}>{loading?"正在查阅…":"查阅典籍"}</button>
      </div>
      {error&&<p role="alert" className="question-error">{error}</p>}
      {result&&<div className="bazi-culture-result" role="region" aria-label="传统干支查阅结果">
        <h3>{result.ganzhi} · 传统名目查阅</h3>
        <p>{result.scope}</p>
        <section aria-label="纳音两版名称">
          <h4>纳音名目（两版本，非统一名）</h4>
          <p>传统配组：{result.nayin.pair.join("、")}；类别：{result.nayin.element}</p>
          <div className="bazi-culture-editions">
            {result.nayin.editions.map(e=><article key={e.edition}>
              <strong>{e.edition}</strong><p>{e.text}{e.reading_uncertain?"（疑读，保留原版差异）":""}</p>
              <small>{e.chapter} · {e.locator} · C级</small>
              {e.alternate_readings.map(a=><p key={a.locator}>同版异文：{a.text}（{a.locator}）</p>)}
            </article>)}
          </div>
        </section>
        <section aria-label="六旬客观查表">
          <h4>六旬查表（不判个人空亡）</h4>
          <p>旬首：{result.xunkong.xun_start}</p>
          <p>十个干支：{result.xunkong.members.join("、")}</p>
          <p>本旬未列二支：{result.xunkong.unlisted_branches.join("、")}</p>
          <p>{result.xunkong.note}</p>
          {result.xunkong.editions.map(e=><article key={e.edition}>
            <strong>{e.edition}</strong><blockquote>{e.text}</blockquote><small>{e.chapter} · {e.locator} · C级</small>
          </article>)}
        </section>
      </div>}
    </div>
  </details><BaziGanzhiGlossLookup /><BaziFourNameCulture /><BaziOfficerWealthCulture /><BaziShishangCulture /><BaziYinDaoshiCulture /></>;
}
