// Real Chromium geometry for three input forms, synthetic entries only.
// Does not submit, fetch an oracle or count actual calculations as accepted.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
const [stage,out]=process.argv.slice(2);
const base=new URL(process.env.UX_BASE_URL||'http://127.0.0.1:4174');
if(!['127.0.0.1','localhost','[::1]'].includes(base.hostname)||!stage||!out) throw Error('loopback, stage and output required');
fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.PROTOTYPE_CHROMIUM||undefined,args:['--no-sandbox']});
const cases=[{id:'ask',scope:'.question-workspace',fill:async p=>{await p.locator('textarea').first().fill('测试事项，仅用于当前页面');await p.getByLabel('起卦日期',{exact:true}).fill('2000-01-07');await p.getByLabel('起卦时间',{exact:true}).fill('12:00');for(const [i,v] of [6,7,8,9,7,8].entries())await p.locator('.yao-input-list select').nth(i).selectOption(String(v));}},
{id:'compatibility-structure',scope:'.compat-input',fill:async p=>p.getByRole('button',{name:'填入双人示例'}).click()},
{id:'liuyao',scope:'.entry-workspace',fill:async p=>p.getByRole('button',{name:'填入示例'}).click()}];
const rows=[];
try{for(const theme of ['night','paper'])for(const width of [1440,390,360]){
 const ctx=await browser.newContext({viewport:{width,height:844},locale:'zh-CN',timezoneId:'Asia/Shanghai'});await ctx.addInitScript(t=>localStorage.setItem('tianji.theme',t),theme);
 const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));let posts=0;page.on('request',r=>{if(r.method()==='POST'&&new URL(r.url()).pathname.startsWith('/api/'))posts++});
 for(const row of cases){await page.goto(new URL('/'+row.id,base).href);await page.locator(row.scope).waitFor();
  for(const filled of [false,true]){if(filled)await row.fill(page);await page.evaluate(()=>window.scrollTo(0,0));const info=await page.evaluate(scope=>{const root=document.querySelector(scope);const controls=[...root.querySelectorAll('input:not([type=hidden]),textarea,select,button,summary')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden');const rect=e=>{const b=e.getBoundingClientRect();return {x:Math.round(b.x),y:Math.round(b.y+scrollY),w:Math.round(b.width),h:Math.round(b.height)}};const submit=root.querySelector('button[type=submit]'),first=controls.find(e=>e.matches('input,textarea,select'));const sample=[...root.querySelectorAll('button')].find(e=>e.innerText.includes('示例'));return {first:rect(first),submit:rect(submit),sample:sample?rect(sample):null,disabled:submit.disabled,controls:controls.length,minControlHeight:Math.min(...controls.map(e=>e.getBoundingClientRect().height)),overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),requiredFields:[...root.querySelectorAll('[required]')].map(e=>({tag:e.tagName,...rect(e)}))};},row.scope);
    rows.push({stage,id:row.id,theme,width,filled,...info});if(theme==='night'&&width!==360){await page.screenshot({path:path.join(out,`${row.id}-${width}-${filled?'filled':'blank'}-viewport.png`),animations:'disabled'});if(filled)await page.screenshot({path:path.join(out,`${row.id}-${width}-filled-full.png`),fullPage:true,animations:'disabled'});}}
 }
 if(posts||errors.length)throw Error('Unexpected API submission or page error');await ctx.close();}}
finally{await browser.close();}
fs.writeFileSync(path.join(out,'metrics.json'),JSON.stringify(rows,null,2));console.log(JSON.stringify({rows:rows.length,overflow:rows.filter(r=>r.overflow>0).length,night390:rows.filter(r=>r.width===390&&r.theme==='night').map(r=>({id:r.id,filled:r.filled,firstY:r.first.y,submitY:r.submit.y,sampleY:r.sample?.y,minHeight:r.minControlHeight,disabled:r.disabled}))}));
