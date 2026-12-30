import type { ExecuteResponse } from "./api";
import { readQimenBureauEvidence, type BureauField } from "./qimenBureauEvidence";
import "./qimen-bureau-evidence.css";

const fields: Array<[BureauField,string]> = [
  ["dun","阴阳遁"],["bureau","局数"],["yuan","三元"],["solar_term","所用节气"],["futou_branch","符头地支"],
];
/** Shared by both real result entrances; leaves the all-steps evidence intact. */
export function QimenBureauEvidence({result}:{result:ExecuteResponse}){
  const data=readQimenBureauEvidence(result);
  return <section className="qimen-bureau-evidence" aria-label="本次定局依据">
    <h3>本次定局依据</h3>
    <p>这些条件与定局短引直接取自本次起局响应；不重新推算三元或局数，也不作吉凶预测。</p>
    {data ? <>
      <dl className="qimen-bureau-facts">
        {fields.map(([key,label])=>{
          const fact=data.facts[key];
          return <div key={key}>
            <dt>{label}</dt>
            <dd data-qimen-bureau-fact={key} data-qimen-bureau-state={fact.state}>
              {fact.state==="available"?fact.value:fact.state==="missing"?"本次未返回":"资料不符，暂不呈现"}
            </dd>
          </div>;
        })}
      </dl>
      <details className="qimen-bureau-citations">
        <summary>本次定局对应的 C 级典籍短引{data.sources.state==="confirmed"?"（"+data.sources.citations.length+"）":""}</summary>
        {data.sources.state==="confirmed"?<>
          <p>这里只列与本次定局步骤明确关联的 C 级短引，不以其他步骤的来源代替。</p>
          {data.sources.citations.map((citation,index)=><blockquote key={index} data-qimen-bureau-citation>
            <strong data-qimen-bureau-title>{citation.title}</strong>
            <small>C级{citation.titleExcerpt?" · 书名截取":""}{citation.textExcerpt?" · 原文截取":" · 短引"}</small>
            <p data-qimen-bureau-text>{citation.text}</p>
          </blockquote>)}
        </>:<p data-qimen-bureau-source-state={data.sources.state}>{data.sources.state==="no_c"?
          "本次定局已匹配，关联资料未含 C 级典籍短引；其他等级不作 C 级展示。":
          "本次未返回完整且一致的定局与证据关联，不把其他计算步骤的来源充作定局依据。"}</p>}
      </details>
    </>:<p data-qimen-bureau-unavailable>本次计算口径未确认，不呈现定局条件或引用。</p>}
  </section>;
}
