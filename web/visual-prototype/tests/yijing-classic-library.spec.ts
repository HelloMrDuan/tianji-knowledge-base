import { test, expect } from "@playwright/test";
import type { Route, Page } from "@playwright/test";
import { YIJING_HEXAGRAM_BITS } from "../src/public/domainPages";

const entries = Object.entries(YIJING_HEXAGRAM_BITS);
const all = [1, 2, 3, 4, 5, 6];
const scope = "verbatim_classical_hexagram_text_not_a_verdict";
const endpoint = "**/api/v1/public/execute";
const fixture = (bits: string) => {
  const number = entries.findIndex(([, b]) => b === bits) + 1;
  const opposite = [...bits].map(b => b === "1" ? "0" : "1").join("");
  const changedNumber = entries.findIndex(([, b]) => b === opposite) + 1;
  const original = { number, name: "合成卦" + number, binary: bits };
  const change = { number: changedNumber, name: "合成变卦", binary: opposite };
  // Completely synthetic text, unmistakably non-classical.
  const classic = {
    scope: "verbatim_classical_excerpts_only", source_level: "L0-public-domain-classic", personal_prediction: false,
    original: { number, name: original.name, judgment_scope: scope, judgment: "合成卦辞" + number,
      image: "合成象辞" + number, moving_line_texts: all.map(i => ({ line: i, position: "合成位" + i, text: `合成爻辞${number}-${i}` })) },
    changed: { number: changedNumber, name: change.name, judgment_scope: scope, judgment: "不应在索引显示的合成变卦辞" + changedNumber }
  };
  return { domain: "yijing", variant: "bottom-up-six-lines-v1", mode: "production", deterministic: true,
    chart: { original, change, opposite: change, inverse: original, nuclear: original, zhouyi_classic: classic },
    evidence: {}, trace: [], rule_matches: [], warnings: [], limitations: [], explanation_status: "disabled", explanation: null };
};
const pane = (page: Page) => page.getByRole("region", {name: "六十四卦原典索引", exact: true});
const choose = (page: Page, name: string) => pane(page).getByLabel("原典查阅卦名").selectOption(name);
const submit = (page: Page) => pane(page).getByRole("button", { name: "查阅本卦原文", exact: true }).click();
async function noRecord(page: Page) {
  await expect(pane(page).getByTestId("yijing-study-record")).toHaveCount(0);
  await expect(pane(page).locator("blockquote")).toHaveCount(0);
}

test("single explicit lookup, all 64 choices and all 384 returned rows, no personal forecast", async ({page}) => {
  test.setTimeout(60_000);
  const seen: any[] = [];
  await page.route(endpoint, route => {
    const request = route.request().postDataJSON();
    seen.push(request);
    return route.fulfill({json: fixture(request.input.bits)});
  });
  await page.goto("/yijing");
  await expect(page.getByRole("link", {name: "按卦名查阅原典 →"})).toHaveAttribute("href", "#yijing-study");
  await page.getByRole("link", {name: "按卦名查阅原典 →"}).click();
  await expect(pane(page)).toBeVisible();
  await expect(pane(page).getByLabel("原典查阅卦名").locator("option")).toHaveCount(65);
  await expect(pane(page).getByRole("button",{name:"查阅本卦原文"})).toBeDisabled();
  expect(seen).toHaveLength(0);
  for (const [i, [name, bits]] of entries.entries()) {
    await choose(page, name);
    await noRecord(page);
    expect(seen).toHaveLength(i);
    await submit(page);
    const n = i + 1, record = pane(page).getByTestId("yijing-study-record");
    await expect(record.getByRole("heading", {level:3})).toHaveText(`第 ${n} 卦 · 合成卦${n}`);
    await expect(record.locator("[data-study-judgment]")).toHaveText("合成卦辞" + n);
    await expect(record.locator("[data-study-image]")).toHaveText("合成象辞" + n);
    await expect(record.locator("[data-study-line]")).toHaveCount(6);
    for (const pos of all) {
      await expect(record.locator(`[data-study-line="${pos}"] blockquote`)).toHaveText(`合成爻辞${n}-${pos}`);
    }
    expect(seen[i]).toEqual({domain:"yijing", variant:"bottom-up-six-lines-v1", input:{bits,changing_lines:all}, explain:false, mode:"production"});
    await expect(record).not.toContainText("不应在索引显示");
    await expect(record).not.toContainText("用九");
    await expect(record).not.toContainText("用六");
  }
  expect(seen).toHaveLength(64);
  expect(new Set(seen.map(q => q.input.bits)).size).toBe(64);
  for (const theme of ["night", "paper"]) {
    if (theme === "paper") await page.getByRole("button", {name:"切换为米白宣纸主题"}).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    for (const width of [360, 390, 768, 1280]) {
      await page.setViewportSize({width,height:844});
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await pane(page).getByLabel("原典查阅卦名").evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
      const contrast = await pane(page).evaluate(el => {
        const lum = (rgb: string) => {
          const cs = rgb.match(/\d+/g)!.slice(0,3).map(Number).map(x => {
            const c = x / 255; return c <= .04045 ? c / 12.92 : Math.pow((c + .055)/1.055,2.4);
          });
          return .2126*cs[0] + .7152*cs[1] + .0722*cs[2];
        };
        const bg = lum(getComputedStyle(el).backgroundColor);
        const texts = [...el.querySelectorAll("h2,h3,h4,h5,p,blockquote,label")];
        return Math.min(...texts.map(t => {
          const fg = lum(getComputedStyle(t).color); return (Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05);
        }));
      });
      expect(contrast).toBeGreaterThanOrEqual(4.5);
      await expect(pane(page).getByTestId("yijing-study-record")).toContainText("合成卦64");
    }
    expect(seen).toHaveLength(64);
  }
  await choose(page, "");
  await noRecord(page);
  await expect(pane(page).getByRole("button",{name:"查阅本卦原文"})).toBeDisabled();
  expect(seen).toHaveLength(64);
});

test("strict response binding rejects incomplete, unordered, wrong-source or prediction-bearing envelopes, and retries", async ({page}) => {
  const mutators: Array<(body:any) => void> = [
    b => delete b.chart.zhouyi_classic,
    b => b.chart.original.binary = "000000",
    b => b.chart.original.number = 2,
    b => b.chart.change.binary = "111111",
    b => b.chart.zhouyi_classic.original.number = 2,
    b => b.chart.zhouyi_classic.scope = "research",
    b => b.chart.zhouyi_classic.source_level = "unreviewed",
    b => b.chart.zhouyi_classic.personal_prediction = true,
    b => b.chart.zhouyi_classic.original.judgment_scope = "verdict",
    b => b.chart.zhouyi_classic.original.special_use = { text: "未准入用文" },
    b => b.chart.zhouyi_classic.changed.special_use_scope = "unreviewed",
    b => b.chart.zhouyi_classic.original.moving_line_texts.pop(),
    b => b.chart.zhouyi_classic.original.moving_line_texts[0].line = 2,
    b => b.chart.zhouyi_classic.original.moving_line_texts[1] = null,
    b => b.chart.zhouyi_classic.original.image = "",
    b => b.chart.zhouyi_classic.original.moving_line_texts[4].text = " ",
    b => b.mode = "research",
    b => b.explanation_status = "succeeded",
  ];
  let kind = 0;
  await page.route(endpoint, route => {
    if (kind === mutators.length) return route.fulfill({status:503,json:{detail:"不用于显示的技术信息"}});
    const body = fixture("111111");
    if (kind < mutators.length) mutators[kind](body);
    return route.fulfill({json:body});
  });
  await page.goto("/yijing"); await choose(page,"乾");
  for (kind = 0; kind <= mutators.length; kind++) {
    await submit(page);
    await expect(pane(page).getByRole("alert")).toBeVisible();
    await noRecord(page);
  }
  await submit(page);
  await expect(pane(page).getByTestId("yijing-study-record")).toBeVisible();
  await expect(pane(page).getByRole("alert")).toHaveCount(0);
});

test("late lookup cannot overwrite another selected hexagram; original casting remains independent",async ({page}) => {
  let old: Route | undefined, seen: any[] = [];
  await page.route(endpoint, route => {
    const req = route.request().postDataJSON();
    seen.push(req);
    if (req.input.bits === "111111" && req.input.changing_lines.length === 6) {
      old = route; return;
    }
    const body = fixture(req.input.bits);
    body.chart.zhouyi_classic.original.moving_line_texts = body.chart.zhouyi_classic.original.moving_line_texts.filter(r => req.input.changing_lines.includes(r.line));
    return route.fulfill({json:body});
  });
  await page.goto("/yijing"); await choose(page,"乾"); await submit(page);
  await expect.poll(() => !!old).toBe(true);
  await choose(page,"坤"); await submit(page);
  await expect(pane(page).getByTestId("yijing-study-record")).toContainText("合成卦2");
  const oldDone = page.waitForResponse(r => r.request().method()==="POST" && r.request().postDataJSON().input.bits==="111111");
  await old?.fulfill({json:fixture("111111")}); await oldDone;
  await expect(pane(page).getByTestId("yijing-study-record")).toContainText("合成卦2");
  await expect(pane(page).getByTestId("yijing-study-record")).not.toContainText("合成卦1");
  // The existing real calculation form's selection and rendered result are not
  // overwritten by a cultural lookup.
  await page.locator("#field-hexagram").selectOption("乾");
  await page.locator("#field-line").selectOption("初爻");
  await page.getByRole("button",{name:"确认资料",exact:true}).click();
  await expect(page.getByRole("region",{name:"周易原典查阅",exact:true}).locator("[data-moving-line]")).toHaveCount(1);
  await expect(pane(page).getByTestId("yijing-study-record")).toContainText("合成卦2");
  expect(seen.map(r=>r.input)).toEqual([{bits:"111111",changing_lines:all},{bits:"000000",changing_lines:all},{bits:"111111",changing_lines:[1]}]);
});
