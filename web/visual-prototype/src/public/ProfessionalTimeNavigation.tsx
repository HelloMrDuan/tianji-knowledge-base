import {Link} from "../shared/router";
import {shiftedTimeValue,timeNavigationValue,timeResultHref,type TimeChartDomain} from "./professionalTimeNavigation";
import "./professional-time-navigation.css";

export function ProfessionalTimeNavigation({domain,query}:{domain:TimeChartDomain;query:string}){
  const value=timeNavigationValue(query);if(!value)return null;
  const steps=[{direction:-1 as const,label:"前2小时"},{direction:1 as const,label:"后2小时"}];
  return <nav className="professional-time-navigation" aria-label="占时连续查阅">
    <h4>连续查阅占时</h4>
    <p>本次提交：{value.replace("T"," ")}</p>
    <div className="professional-time-steps">
      {steps.map(({direction,label})=>{
        const target=shiftedTimeValue(value,direction);
        return target?<Link key={direction} href={timeResultHref(domain,target)}
          className="button secondary" aria-label={label+"，重新排盘 "+target.replace("T"," ")}>
          <strong>{label} · 重新排盘</strong><small>{target.replace("T"," ").slice(0,16)}</small>
        </Link>:<button key={direction} type="button" className="button secondary" disabled>
          {label}（超出支持年份）
        </button>;
      })}
    </div>
    <p>只调整输入的北京时间（固定 +08:00），重新请求服务端排盘；不沿用旧结果，也不改变历法或断法。实际支持范围由服务端核验。</p>
  </nav>;
}
