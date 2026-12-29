/** Real browser and assembled reviewed runtime, no stub. */
import { expect, test } from '@playwright/test';
const scenes=[
  {label:'与人对坐流泪',example:'梦见和人对坐流泪',quote:'夢與人對坐流泣'},
  {label:'放声大哭且流泪',example:'梦见自己放声大哭泪流满面',quote:'夢放聲大哭涕淚交垂'},
];
for(const p of [
  {url:'/dream-culture',section:'已审核梦象示例',submit:'查阅梦象',endpoint:'/api/v1/dream/culture',field:'matches'},
  {url:'/dream-interpret',section:'常见梦象快捷入口',submit:'解读梦境',endpoint:'/api/v1/dream/interpret',field:'symbols'},
] as const){
  test(`${p.url} fifth batch two exact reviewed scenes, independent reader and boundary`,async({page})=>{
    await page.setViewportSize({width:390,height:844});await page.goto(p.url);
    const section=page.getByLabel(p.section);
    await page.getByLabel('梦境叙述').fill('未提交的个人叙述');
    for(const s of scenes){
      const opener=section.getByRole('button',{name:`独立查阅${s.label}原典`});
      const reading=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/dream/culture'&&r.request().method()==='POST');
      await opener.click(); const res=await reading;expect(res.status()).toBe(200);expect(res.request().postDataJSON()).toEqual({dream_text:s.example});
      const data=await res.json();expect(data.matches).toHaveLength(1);expect(data.matches[0]).toMatchObject({scene:s.label,short_quote:s.quote,evidence_level:'C'});
      const dialog=page.getByRole('dialog');await expect(dialog).toContainText(s.quote);await expect(page.getByLabel('梦境叙述')).toHaveValue('未提交的个人叙述');
      await page.keyboard.press('Escape');await expect(opener).toBeFocused();
    }
    for(const s of scenes){
      await section.getByRole('button',{name:`填入${s.label}梦境示例`}).click();
      const response=page.waitForResponse(r=>new URL(r.url()).pathname===p.endpoint&&r.request().method()==='POST');
      await page.getByRole('button',{name:p.submit,exact:true}).click();const r=await response;expect(r.status()).toBe(200);const data=await r.json();
      expect(data[p.field]).toHaveLength(1);expect(data[p.field][0]).toMatchObject({scene:s.label,short_quote:s.quote,evidence_level:'C'});
      expect(data.personal_prediction).toBe(false);expect(data.ai_enabled).toBe(false);
    }
    for(const unsupported of ['梦见哭了','梦见大哭但没有眼泪','梦见朋友和人对坐流泪']){
      await page.getByLabel('梦境叙述').fill(unsupported);const response=page.waitForResponse(r=>new URL(r.url()).pathname===p.endpoint&&r.request().method()==='POST');
      await page.getByRole('button',{name:p.submit,exact:true}).click();const r=await response;expect(r.status()).toBe(200);expect((await r.json())[p.field]).toHaveLength(0);
      await expect(page.getByRole('heading',{name:'暂无可核验的对应条目'})).toBeVisible();
    }
  });
}
