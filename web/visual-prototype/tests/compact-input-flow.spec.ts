import { expect, test, type Page } from "@playwright/test";

// Real browser, controlled responses. This spec checks layout, input transport
// and local-data lifecycle; the sealed engine remains independently required.
const EXEC="/api/v1/public/execute", SCENARIO="/api/v1/scenarios/public";
const labels=["初爻","二爻","三爻","四爻","五爻","上爻"], values=[6,7,8,9,7,8];
const localKey="tianji.profile.birth.v1";
const ref=(value:string,yao_values:number[])=>({domain:"liuyao",variant:"jingfang-eight-palaces-v1",input:{value,yao_values},explain:false,mode:"production"});
function liuyao(v:number[]){return{domain:"liuyao",variant:"jingfang-eight-palaces-v1",deterministic:true,mode:"production",chart:{original:{name:"合成测试本卦",number:2,lower:"坤",upper:"坤"},changed:{name:"合成测试变卦",number:24},palace:{palace:"坤",element:"土",shi:6,ying:3},changing_lines:v.flatMap((n,i)=>[6,9].includes(n)?[i+1]:[]),lines:v.map((n,i)=>({position:i+1,value:n,moving:[6,9].includes(n),najia:"甲子",relative:"父母",spirit:"青龙",element:"水",empty:false,month_break:false,changed_najia:"乙丑",changed_relative_to_original_palace:"兄弟"}))},calendar:{month_ganzhi:"己丑",day_ganzhi:"甲子"},evidence:{},rule_matches:[],trace:[],warnings:[],limitations:[],explanation:null,explanation_status:"disabled"};}
const compatibility={scenario_id:"compatibility",deterministic:true,status:"production_limited",public_release:false,result:{release_scope:"two_person_structure_only",person_a:{},person_b:{},day_master_relations:{},reviewed_cross_relations:{},xianchi_cross_matches:{},cross_relation_matrix:{},relation_evidence_matrix:[]},evidence:{},rule_matches:[],trace:[],warnings:[],limitations:[]};
async function install(page:Page){const calls:any[]=[];let fail=false;await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false}}));await page.route("**"+EXEC,r=>{const b=r.request().postDataJSON();calls.push(b);return r.fulfill(fail?{status:503,json:{}}:{json:liuyao(b.input.yao_values)});});await page.route("**"+SCENARIO,r=>{const b=r.request().postDataJSON();calls.push(b);return r.fulfill({json:compatibility});});return {calls,setFailure:(v:boolean)=>{fail=v;}};}
const cases=[{route:"/ask",form:".question-workspace",first:500,submit:1380}, {route:"/compatibility-structure",form:".compat-input",first:540,submit:1480}, {route:"/liuyao",form:".entry-workspace form",first:530,submit:1160}];
for(const theme of ['night','paper'] as const)for(const width of [360,390,1440])test(`input-first geometry and actual control targets ${theme}/${width}`,async({page})=>{
 await page.setViewportSize({width,height:844});await page.addInitScript(t=>localStorage.setItem("tianji.theme",t),theme);const h=await install(page);
 for(const c of cases){await page.goto(c.route);await expect(page.locator('html')).toHaveAttribute('data-theme',theme);const form=page.locator(c.form);const first=form.locator('input,textarea,select').first();await expect(first).toBeVisible();
  if(width!==1440){expect((await first.boundingBox())!.y).toBeLessThan(c.first);expect((await form.locator('button[type="submit"]').boundingBox())!.y).toBeLessThan(c.submit);}
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  for(const el of await form.locator('input:not([type=hidden]), textarea, select, button, a').all())if(await el.isVisible())expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  if(c.route==='/compatibility-structure'){
    const sample=page.getByRole('button',{name:'填入双人示例',exact:true});await expect(sample).toHaveCount(1);if(width!==1440)expect((await sample.boundingBox())!.y).toBeLessThan((await first.boundingBox())!.y);
    await expect(page.locator('.compat-privacy-notice')).toContainText('不会保存到本机浏览器');expect((await page.locator('.compat-privacy-notice').boundingBox())!.y).toBeLessThan((await form.locator('button[type=submit]').boundingBox())!.y);
    await sample.click();await expect(form.locator('input[type=date]').last()).toHaveValue('2000-02-01');
  }
  if(c.route==='/ask'||c.route==='/compatibility-structure'){
   const guide=page.locator(c.route==='/ask'?'.question-entry-guide':'.compat-intro-details');const summary=guide.locator('summary');await expect(guide).not.toHaveAttribute('open','');expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44);await summary.focus();await page.keyboard.press('Enter');await expect(guide).toHaveAttribute('open','');await expect(guide.locator('p')).toBeVisible();await page.keyboard.press('Enter');await expect(guide).not.toHaveAttribute('open','');
  }
 }
 expect(h.calls).toHaveLength(0);
});

test('mobile inquiry: six actual cast controls, native invalid input, manual values and reset, explicit submit only', async({page})=>{
 await page.setViewportSize({width:360,height:844});const h=await install(page);await page.goto('/ask');const submit=page.getByRole('button',{name:'开始推演',exact:true}),progress=page.getByRole('progressbar',{name:'起卦进度'});
 await page.locator('.question-workspace textarea').fill('测试事项仅用于当前阅读');await expect(submit).toBeDisabled();await page.getByLabel('起卦日期',{exact:true}).fill('2000-01-07');await page.getByLabel('起卦时间',{exact:true}).fill('12:00');
 for(const [i,label] of labels.entries()){await page.getByRole('button',{name:`掷第 ${i+1} 次铜钱 · ${label}`}).click();await expect(progress).toHaveAttribute('aria-valuenow',String(i+1));await expect(page.getByLabel(label+'结果',{exact:true})).toHaveValue(/^[6789]$/);}
 await expect(submit).toBeEnabled();await expect(page.locator('.yao-cast-value small')).toHaveCount(6);expect(h.calls).toHaveLength(0);
 // Recasting itself is not a backend call. Every cell remains manually editable.
 await page.getByRole('button',{name:'一次投完六次'}).click();await expect(progress).toHaveAttribute('aria-valuenow','6');await page.getByRole('button',{name:'重新起卦'}).click();await expect(progress).toHaveAttribute('aria-valuenow','0');await expect(page.locator('.yao-cast-value small')).toHaveCount(0);await expect(submit).toBeDisabled();
 for(const [i,label] of labels.entries())await page.getByLabel(label+'结果',{exact:true}).selectOption(String(values[i]));
 await page.getByLabel('起卦日期',{exact:true}).fill('');await submit.click();expect(h.calls).toHaveLength(0);expect(await page.getByLabel('起卦日期',{exact:true}).evaluate(e=>(e as HTMLInputElement).validity.valueMissing)).toBe(true);
 await page.getByLabel('起卦日期',{exact:true}).fill('2000-01-07');await submit.click();await expect(page.locator('.live-result')).toContainText('合成测试本卦');expect(h.calls).toEqual([ref('2000-01-07T12:00:00+08:00',values)]);
 await page.getByLabel('初爻结果',{exact:true}).selectOption('9');await expect(page.locator('.live-result')).toHaveCount(0);h.setFailure(true);await submit.click();await expect(page.getByRole('alert')).toContainText('服务暂时繁忙');await expect(page.locator('.live-result')).toHaveCount(0);expect(h.calls[1]).toEqual(ref('2000-01-07T12:00:00+08:00',[9,...values.slice(1)]));
 await page.getByRole('link',{name:/前往专业六爻录入/}).click();await expect(page).toHaveURL(/\/liuyao$/);await expect(page.locator('#field-date')).toHaveValue('');await expect(page.locator('#line-0')).toHaveValue('');expect(h.calls).toHaveLength(2);
});

test('mobile compatibility: saved A, optional roles and B regional instant, native invalid input, clear and navigation',async({page})=>{
 await page.setViewportSize({width:390,height:844});const h=await install(page);
 // Use the actual personal archive UI to establish an authorized local fixture.
 await page.goto('/bazi-profile');await page.getByRole('button',{name:'填入示例'}).click();await page.getByRole('button',{name:'保存资料',exact:true}).click();const storedBefore=await page.evaluate(k=>localStorage.getItem(k),localKey);expect(storedBefore).toBeTruthy();
 await page.goto('/compatibility-structure');let a=page.locator('.compat-person-input').first(),b=page.locator('.compat-person-input').last();
 await expect(a.locator('input[type=date]')).toHaveValue('2000-01-07');await expect(b.locator('input[type=date]')).toHaveValue('');
 const submit=page.getByRole('button',{name:'生成双人结构',exact:true});await submit.click();expect(h.calls).toHaveLength(0);expect(await b.locator('input[type=date]').evaluate(e=>(e as HTMLInputElement).validity.valueMissing)).toBe(true);
 await b.locator('input[type=date]').fill('1995-06-20');await b.locator('input[type=time]').fill('09:00');await b.locator('select').first().selectOption('美国');await submit.click();await expect(page.getByRole('alert')).toBeVisible();expect(h.calls).toHaveLength(0);
 await b.locator('select').first().selectOption('英国');await b.locator('select').last().selectOption('female');await a.locator('select').last().selectOption('male');await submit.click();await expect(page.locator('.compat-result')).toBeVisible();expect(h.calls).toEqual([{scenario_id:'compatibility',input:{person_a_birth_value:'2000-01-07T12:00:00+08:00',person_a_zone:'Asia/Shanghai',person_b_birth_value:'1995-06-20T09:00:00+01:00',person_b_zone:'Europe/London',person_a_traditional_role:'male',person_b_traditional_role:'female'}}]);
 expect(await page.evaluate(k=>localStorage.getItem(k),localKey)).toBe(storedBefore);expect((await page.evaluate(()=>JSON.stringify(localStorage)+JSON.stringify(sessionStorage)))).not.toContain('1995-06-20');
 await page.getByRole('button',{name:'清空对方资料'}).click();await expect(b.locator('input[type=date]')).toHaveValue('');await expect(b.locator('select').last()).toHaveValue('');await expect(page.locator('.compat-result')).toHaveCount(0);await expect(a.locator('input[type=date]')).toHaveValue('2000-01-07');
 await b.locator('input[type=date]').fill('1999-09-09');await page.getByRole('link',{name:/我的出生档案/}).click();await expect(page).toHaveURL(/\/bazi-profile$/);await page.goBack();await expect(page).toHaveURL(/\/compatibility-structure$/);a=page.locator('.compat-person-input').first();b=page.locator('.compat-person-input').last();await expect(a.locator('input[type=date]')).toHaveValue('2000-01-07');await expect(b.locator('input[type=date]')).toHaveValue('');
 await page.getByRole('button',{name:'清除本机资料'}).click();await expect(a.locator('input[type=date]')).toHaveValue('');expect(await page.evaluate(k=>localStorage.getItem(k),localKey)).toBeNull();await page.getByRole('button',{name:'填入双人示例'}).click();await expect(b.locator('input[type=date]')).toHaveValue('2000-02-01');expect(await page.evaluate(k=>localStorage.getItem(k),localKey)).toBeNull();expect(h.calls).toHaveLength(1);
});

test('mobile professional Liuyao: fixed timezone, six values, optional note remains private, clear and inquiry link',async({page})=>{
 await page.setViewportSize({width:360,height:844});const h=await install(page);await page.goto('/liuyao');await page.getByRole('button',{name:'填入示例'}).click();await expect(page.getByLabel('时区',{exact:true})).toHaveAttribute('readonly','');await expect(page.getByLabel('时区',{exact:true})).toHaveValue('北京时间（UTC+8）');
 await page.locator('#field-date').fill('2000-01-07');await page.locator('#field-time').fill('12:00');await page.locator('#field-subject').fill('不应发送的备注');for(const [i,v] of values.entries())await page.locator('#line-'+i).selectOption(String(v));
 await page.locator('#line-5').selectOption('');const submit=page.getByRole('button',{name:'确认资料',exact:true});await submit.click();await expect(page.getByRole('alert')).toContainText('全部六个爻值');expect(h.calls).toHaveLength(0);
 await page.locator('#line-5').selectOption(String(values[5]));await submit.click();await expect(page.getByLabel('六爻真实计算结果')).toContainText('合成测试本卦');expect(h.calls).toEqual([ref('2000-01-07T12:00:00+08:00',values)]);await expect(page.getByRole('link',{name:'查看完整结果页',exact:true})).toHaveAttribute('href','/liuyao/result?'+new URLSearchParams({value:'2000-01-07T12:00:00+08:00',yao_values:values.join(',')}));
 await page.getByRole('button',{name:'清空',exact:true}).click();await expect(page.locator('#field-date')).toHaveValue('');await expect(page.getByLabel('时区',{exact:true})).toHaveValue('北京时间（UTC+8）');for(const i of values.keys())await expect(page.locator('#line-'+i)).toHaveValue('');await expect(page.getByLabel('六爻真实计算结果')).toHaveCount(0);
 await page.getByRole('link',{name:/前往一事占问/}).click();await expect(page).toHaveURL(/\/ask$/);await expect(page.locator('.question-workspace textarea')).toHaveValue('');expect(h.calls).toHaveLength(1);
});
