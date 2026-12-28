import { test, expect } from "@playwright/test";
import type { Route } from "@playwright/test";
import { YIJING_HEXAGRAM_BITS } from "../src/public/domainPages";

const rows = Object.entries(YIJING_HEXAGRAM_BITS);
const trigrams = { "111":"乾","110":"兑","101":"离","100":"震","011":"巽","010":"坎","001":"艮","000":"坤" } as const;
const positions = [1,2,3,4,5,6];
const scope = "verbatim_classical_hexagram_text_not_a_verdict";
const fixture = (bits: string, title?: string) => {
  const n = rows.findIndex(([,b]) => b === bits) + 1;
  const change = [...bits].map(b => b === "1" ? "0" : "1").join("");
  const v = rows.findIndex(([,b]) => b === change) + 1;
  return {domain:"yijing",variant:"bottom-up-six-lines-v1",mode:"production",deterministic:true,
    chart:{original:{number:n,name:"合成卦"+n,binary:bits,upper:trigrams[bits.slice(3) as keyof typeof trigrams],lower:trigrams[bits.slice(0,3) as keyof typeof trigrams]},
      change:{number:v,name:"合成变卦",binary:change},
      zhouyi_classic:{title,scope:"verbatim_classical_excerpts_only",source_level:"L0-public-domain-classic",personal_prediction:false,
        original:{number:n,name:"合成卦"+n,judgment_scope:scope,judgment:"合成卦辞",image:"合成象辞",moving_line_texts:positions.map(line=>({line,position:"合成位"+line,text:"合成爻辞"+line}))},
        changed:{number:v,name:"合成变卦",judgment_scope:scope,judgment:"合成变卦辞"}}},
    evidence:{},trace:[],rule_matches:[],warnings:[],limitations:[],explanation_status:"disabled",explanation:null};
};

test("filters narrow the existing selectors without requesting any text; all 64 trigram combinations round-trip", async ({page})=>{
  let calls=0;
  await page.route("**/api/v1/public/execute", r=>{ calls++; return r.fulfill({json:fixture(r.request().postDataJSON().input.bits)});});
  await page.goto("/yijing");
  const p=page.getByRole("region",{name:"六十四卦原典索引",exact:true});
  const name=p.getByLabel("原典查阅卦名"), up=p.getByLabel("上卦",{exact:true}), lo=p.getByLabel("下卦",{exact:true}), search=p.getByLabel("按卦名或卦序检索");
  for(const [upBits,u] of Object.entries(trigrams)){
    await up.selectOption(u);
    await lo.selectOption("");
    await expect(name.locator("option")).toHaveCount(9);
    for(const [loBits,l] of Object.entries(trigrams)){
      await lo.selectOption(l);
      const found=rows.find(([,bits])=>bits===loBits+upBits)!;
      await expect(name.locator("option")).toHaveCount(2);
      await expect(name.locator("option").nth(1)).toHaveAttribute("value",found[0]);
    }
  }
  await p.getByRole("button",{name:"清除筛选"}).click();
  await expect(name.locator("option")).toHaveCount(65);
  await search.fill("第９卦");
  await expect(name.locator("option").nth(1)).toHaveAttribute("value","小畜");
  await search.fill("山火贲");
  await expect(name.locator("option").nth(1)).toHaveAttribute("value","贲");
  await search.fill("乾卦");
  await expect(name.locator("option").nth(1)).toHaveAttribute("value","乾");
  await search.fill("畜");
  await expect(name.locator("option")).toHaveCount(3);
  await search.fill("65");
  await expect(name).toBeDisabled();
  await expect(p.getByRole("button",{name:"查阅本卦原文"})).toBeDisabled();
  await expect(p.getByRole("status")).toHaveText("筛选结果 0 / 64 卦");
  expect(calls).toBe(0);
});

test("filter invalidates in-flight old selection; location navigation keeps six texts and source boundary",async({page})=>{
  let old:Route|undefined, calls=0;
  await page.route("**/api/v1/public/execute",r=>{
    calls++;
    const bits=r.request().postDataJSON().input.bits;
    if(bits==="111111"){old=r;return;}
    return r.fulfill({json:fixture(bits,"《周易》卦辞与爻辞")});
  });
  await page.goto("/yijing");
  const p=page.getByRole("region",{name:"六十四卦原典索引",exact:true}), name=p.getByLabel("原典查阅卦名"), search=p.getByLabel("按卦名或卦序检索"), submit=p.getByRole("button",{name:"查阅本卦原文"}), record=p.getByTestId("yijing-study-record");
  await name.selectOption("乾"); await submit.click(); await expect.poll(()=>!!old).toBe(true);
  await search.fill("坤"); await expect(name).toHaveValue("");
  await expect(submit).toBeDisabled();
  await name.selectOption("坤"); await submit.click();
  await expect(record).toContainText("合成卦2");
  const oldDone=page.waitForResponse(r=>r.request().method()==="POST"&&r.request().postDataJSON().input.bits==="111111");
  await old?.fulfill({json:fixture("111111")}); await oldDone;
  await expect(record).toContainText("合成卦2");
  await expect(record.locator("[data-study-source]")).toContainText("《周易》卦辞与爻辞");
  await expect(record.locator("[data-study-source]")).toContainText("公版古籍原文（L0）");
  await expect(record.locator("[data-study-source]")).toHaveAttribute("data-source-level","L0-public-domain-classic");
  await expect(record).toContainText("版本、页码未由本接口返回");
  for(const [i,label] of ["初爻","二爻","三爻","四爻","五爻","上爻"].entries()){
    await record.getByRole("navigation",{name:"定位爻辞"}).getByRole("button",{name:label,exact:true}).click();
    await expect(record.locator(`[data-study-line="${i+1}"]`)).toBeFocused();
  }
  await expect(record.locator("blockquote")).toHaveCount(8);
  expect(calls).toBe(2);
  await search.fill("3");await expect(record).toHaveCount(0);
});

test("result excerpt links open the exact original text and selected moving line on explicit lookup",async({page})=>{
  const calls:any[]=[];
  await page.route("**/api/v1/public/execute",r=>{
    const req=r.request().postDataJSON();calls.push(req);
    const body=fixture(req.input.bits,"《周易》卦辞与爻辞");
    const mask:number[]=req.input.changing_lines;
    const change=[...req.input.bits].map((b,i)=>mask.includes(i+1)?(b==="1"?"0":"1"):b).join("");
    const number=rows.findIndex(([,b])=>b===change)+1;
    body.chart.change={number,name:"合成变卦"+number,binary:change};
    body.chart.zhouyi_classic.changed={...body.chart.zhouyi_classic.changed,number};
    body.chart.zhouyi_classic.original.moving_line_texts=body.chart.zhouyi_classic.original.moving_line_texts.filter(row=>mask.includes(row.line));
    return r.fulfill({json:body});
  });
  await page.goto("/yijing/result?bits=111111&changing_lines=3");
  const pane=page.getByRole("region",{name:"周易原典查阅",exact:true});
  await expect(pane.getByRole("link",{name:"查阅本卦完整六爻原文"})).toHaveAttribute("href","/yijing?study=1#yijing-study");
  const changed=rows.findIndex(([,b])=>b==="110111")+1;
  await expect(pane.getByRole("link",{name:"查阅变卦完整六爻原文"})).toHaveAttribute("href",`/yijing?study=${changed}#yijing-study`);
  await pane.getByRole("link",{name:"定位原典三爻",exact:true}).click();
  const p=page.getByRole("region",{name:"六十四卦原典索引",exact:true});
  await expect(p.getByLabel("原典查阅卦名")).toHaveValue("乾");
  await expect(p).toContainText("第1卦 · 三爻");
  expect(calls).toHaveLength(1);
  await expect(p.getByTestId("yijing-study-record")).toHaveCount(0);
  await p.getByRole("button",{name:"查阅本卦原文"}).click();
  const record=p.getByTestId("yijing-study-record");
  await expect(record.locator("[data-study-line='3']")).toBeFocused();
  await expect(record.locator("blockquote")).toHaveCount(8);
  expect(calls).toHaveLength(2);
  expect(calls[1].input).toEqual({bits:"111111",changing_lines:[1,2,3,4,5,6]});
  await expect(record).toContainText("版本、页码未由本接口返回");
});

test("malformed or conflicting library location never auto-selects or requests text",async({page})=>{
  let calls=0; await page.route("**/api/v1/public/execute",r=>{calls++;return r.fulfill({json:fixture("111111")});});
  for(const href of ["/yijing?study=0","/yijing?study=65","/yijing?study=1&study=2","/yijing?study=1&line=7","/yijing?study=1&line=3&line=4","/yijing?study=1&extra=2","/yijing?line=3"]){
    await page.goto(href);
    const p=page.getByRole("region",{name:"六十四卦原典索引",exact:true});
    await expect(p.getByRole("alert")).toContainText("原典定位参数无效");
    await expect(p.getByLabel("原典查阅卦名")).toHaveValue("");
    await expect(p.getByRole("button",{name:"查阅本卦原文"})).toBeDisabled();
    await expect(p.getByTestId("yijing-study-record")).toHaveCount(0);
  }
  expect(calls).toBe(0);
});
