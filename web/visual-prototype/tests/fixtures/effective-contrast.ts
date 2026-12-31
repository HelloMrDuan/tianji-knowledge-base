import type {Locator} from "@playwright/test";
/** Sample the actual computed CSS, including nearest opaque background. No screenshot pixel guess. */
export async function effectiveContrast(locator:Locator,paint:"color"|"fill"|"stroke"="color") {
 return locator.evaluate((element,paint)=>{
  type RGB=[number,number,number,number];
  function parse(s:string):RGB {const m=s.match(/^rgba?\(([^)]+)\)$/);if(!m)throw Error('non-rgb paint '+s);const v=m[1].split(/[, /]+/).filter(Boolean).map(Number);if(v.length!==3&&v.length!==4)throw Error('unexpected rgb '+s);return [v[0],v[1],v[2],v[3]??1];}
  function over(a:RGB,b:RGB):RGB {const alpha=a[3]+b[3]*(1-a[3]);return alpha?[0,1,2].map(i=>(a[i]*a[3]+b[i]*b[3]*(1-a[3]))/alpha).concat(alpha) as RGB:[0,0,0,0]}
  let bg:RGB=[0,0,0,0];let e:Element|null=element;
  while(e&&bg[3]<0.999){const style=getComputedStyle(e);if(style.backgroundImage!=="none"&&bg[3]<0.999)throw Error('unmeasured background image for '+element.className);bg=over(bg,parse(style.backgroundColor));e=e.parentElement;}
  bg=over(bg,[255,255,255,1]);const c=getComputedStyle(element);const fg=parse(c.getPropertyValue(paint));const rendered=over(fg,bg);
  function l(v:RGB){return v.slice(0,3).map(n=>n/255).map(n=>n<=.04045?n/12.92:Math.pow((n+.055)/1.055,2.4)).reduce((sum,n,i)=>sum+n*[.2126,.7152,.0722][i],0)}
  const a=l(rendered),b=l(bg);return {ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),fg:c.getPropertyValue(paint),bg:bg.slice(0,3)};
 },paint);
}
