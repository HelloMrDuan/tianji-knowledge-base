import { test, expect } from "@playwright/test";

/**
 * User-facing AI dream interpretation page (TJ-028.1 user slice).
 *
 * Runs against a LOCAL backend on 127.0.0.1:8000 (vite.config.ts
 * proxies /api there) and the vite dev server on 127.0.0.1:4174.
 *
 * The result tests need a runtime-capable backend (the reviewed
 * production runtime built from sealed Canonical data): the local
 * public checkout has no runtime, so the audited lookup fails
 * closed and the endpoint answers 422/503 there. Run the full spec
 * in a runtime-capable environment (trusted-machine assembly).
 * The no-backend tests (entry, examples, validation, AI status,
 * no admin calls) run anywhere.
 */

const INTERPRET = "/api/v1/dream/interpret";

test("homepage entry opens the dream interpretation page", async ({ page }) => {
  await page.goto("/");
  // The homepage card keeps its fixed display name "解梦" (presentation
  // only) and links to the new page; two card variants share the href.
  await page.locator('a[href="/dream-interpret"]').first().click();
  await expect(page.getByRole("heading", { name: "解读你的梦境" })).toBeVisible();
  await expect(page).toHaveTitle("梦境解读 · 有据可寻");
  await expect(page.locator(".dream-interpret-page .breadcrumb")).toContainText("梦境解读");
  await expect(page.locator(".dream-interpret-page .breadcrumb")).not.toContainText("AI 解梦");
  await expect(page.getByText("AI 解读：未启用")).toBeVisible();
  await expect(page.getByLabel("梦境叙述")).toBeVisible();
  await expect(page.getByRole("button", { name: "解读梦境" })).toBeVisible();
  await expect(page.getByRole("button", { name: "清空" })).toBeVisible();
});

test("example fills the input without calling the API", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" &&
        new URL(request.url()).pathname === INTERPRET) {
      calls.push(request.postData() || "");
    }
  });
  await page.goto("/dream-interpret");
  await page.getByRole("button", { name: "填入蛇咬梦境示例" }).click();
  await expect(page.getByLabel("梦境叙述")).toHaveValue("我梦见一条蛇咬住我的手");
  expect(calls).toHaveLength(0);
});

test("blank-only input shows a friendly error, clear works", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" &&
        new URL(request.url()).pathname === INTERPRET) {
      calls.push(request.postData() || "");
    }
  });
  await page.goto("/dream-interpret");
  // Whitespace-only input passes native required/minLength checks, so
  // the page's own validation must reject it with a friendly message.
  await page.getByLabel("梦境叙述").fill("   ");
  await page.getByRole("button", { name: "解读梦境" }).click();
  await expect(page.getByRole("alert")).toContainText("请填写 2—500 字的梦境叙述。");
  expect(calls).toHaveLength(0);
  await page.getByLabel("梦境叙述").fill("我梦见一条蛇咬住我的手");
  await page.getByRole("button", { name: "清空" }).click();
  await expect(page.getByLabel("梦境叙述")).toHaveValue("");
});

test("real single-scene interpretation shows symbols, sources and AI status", async ({ page }) => {
  const calls: string[] = [];
  const adminCalls: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url()).pathname;
    if (request.method() === "POST" && url === INTERPRET) calls.push(request.postData() || "");
    if (url.startsWith("/api/v1/admin/")) adminCalls.push(url);
  });
  await page.goto("/dream-interpret");
  await page.getByLabel("梦境叙述").fill("我梦见被蛇咬了");
  await page.getByRole("button", { name: "解读梦境" }).click();
  await expect(page.getByRole("heading", { name: "梦境解读" })).toBeVisible();
  await expect(page.locator(".dream-interpret-symbol")).toHaveCount(1);
  await expect(page.locator(".dream-interpret-symbol")).toContainText("蛇咬人主得大财");
  await expect(page.locator(".dream-interpret-symbol")).toContainText("对应梦中原话");
  // TJ-031.22：来源现收进 EvidenceSection（testid evidence-section），
  // 边界现收进默认折叠的 ProfessionalSection，AI 区现为共用的
  // AiInterpretationSection（testid ai-interpretation-section）。
  await expect(page.getByTestId("evidence-section")).toContainText("周公解梦");
  await expect(page.getByTestId("ai-interpretation-section")).toContainText("未启用");
  await expect(page.getByTestId("ai-interpretation-section")).toContainText("AI 解读尚未启用");
  await page.getByTestId("dual-layer-toggle").getByRole("tab", { name: "专业详解" }).click();
  // TJ-031.22：边界区现为 ProfessionalSection（id 保留为 dream-interpret-boundaries）。
  await expect(page.locator("#dream-interpret-boundaries")).toBeVisible();
  expect(calls).toHaveLength(1);
  expect(JSON.parse(calls[0])).toEqual({ dream_text: "我梦见被蛇咬了" });
  expect(adminCalls).toEqual([]);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => /dream|token/i.test(key)))).toEqual([]);
});

test("real two-scene dream shows both symbols and their shared-source relation", async ({ page }) => {
  await page.goto("/dream-interpret");
  await page.getByLabel("梦境叙述").fill("我梦见被蛇咬了，我梦见我捡到了钱");
  await page.getByRole("button", { name: "解读梦境" }).click();
  await expect(page.locator(".dream-interpret-symbol")).toHaveCount(2);
  await expect(page.locator(".dream-interpret-symbol").first()).toContainText("蛇咬人主得大财");
  await expect(page.locator(".dream-interpret-symbol").last()).toContainText("拾得钱物皆大吉");
  await expect(page.locator(".dream-interpret-relations")).toContainText("出处相同，含义各自独立");
  await expect(page.locator(".dream-interpret-explore")).toBeVisible();
  await expect(page.locator(".dream-interpret-explore").getByRole("button", { name: "填入飞天梦境示例" })).toBeVisible();
  await expect(page.getByRole("button", { name: "再解一梦" })).toBeVisible();
});

test("no reviewed interpretation gives an honest empty state", async ({ page }) => {
  await page.goto("/dream-interpret");
  await page.getByLabel("梦境叙述").fill("梦见考试");
  await page.getByRole("button", { name: "解读梦境" }).click();
  await expect(page.getByRole("heading", { name: "暂无可核验的对应条目" })).toBeVisible();
  await expect(page.locator(".dream-interpret-symbol")).toHaveCount(0);
  // TJ-031.22：AI 区现为共用的 AiInterpretationSection（testid
  // ai-interpretation-section）；旧 .dream-interpret-ai 选择器在基线已不存在。
  await expect(page.getByTestId("ai-interpretation-section")).toContainText("未启用");
});

test("three viewports render the real result page without horizontal overflow", async ({ page }) => {
  for (const [name, width, height] of [
    ["desktop", 1440, 900],
    ["tablet", 768, 1024],
    ["mobile", 375, 667],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/dream-interpret");
    await page.getByLabel("梦境叙述").fill("我梦见被蛇咬了，我梦见我捡到了钱");
    await page.getByRole("button", { name: "解读梦境" }).click();
    await expect(page.getByRole("heading", { name: "梦境解读" })).toBeVisible();
    await expect(page.locator(".dream-interpret-symbol")).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `tests/screenshots/dream-interpret/result-${name}.png`, fullPage: true });
  }
});

// Real sealed API contract, not a manufactured multi-match fixture. Two scenes
// sharing a book still have different reviewed quotations and must survive both readers.
test("both dream reports preserve each distinct scene citation from the same classic", async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  const narrative="我梦见被蛇咬了，我梦见我捡到了钱";
  for (const entry of [
    {page:"/dream-culture",api:"/api/v1/dream/culture",button:"查阅梦象",field:"matches",section:"典籍依据"},
    {page:"/dream-interpret",api:"/api/v1/dream/interpret",button:"解读梦境",field:"symbols",section:"解释所引的典籍"},
  ]) {
    await page.goto(entry.page);
    await page.getByLabel("梦境叙述").fill(narrative);
    const responsePromise=page.waitForResponse(res=>new URL(res.url()).pathname===entry.api&&res.request().method()==="POST");
    await page.getByRole("button",{name:entry.button,exact:true}).click();
    const response=await responsePromise;
    expect(response.status()).toBe(200);
    const result=await response.json();
    const items=result[entry.field];
    expect(items).toHaveLength(2);
    expect(new Set(items.map((item:any)=>item.source_title)).size).toBe(1);
    expect(items[0].source_title).toBeTruthy();
    expect(new Set(items.map((item:any)=>item.short_quote)).size).toBe(2);
    const panel=page.getByLabel(entry.section,{exact:true});
    const disclosure=panel.locator("details");
    await expect(panel.locator("summary")).toContainText("2 条已审核梦象短引");
    if(!await disclosure.evaluate((el:HTMLDetailsElement)=>el.open)) await panel.locator("summary").click();
    const rows=panel.locator("li");
    await expect(rows).toHaveCount(2);
    for (const [index,item] of items.entries()) {
      await expect(rows.nth(index)).toContainText(item.scene);
      await expect(rows.nth(index)).toContainText(item.source_title);
      await expect(rows.nth(index)).toContainText(item.short_quote);
      await expect(rows.nth(index)).toContainText(item.evidence_level);
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.getByLabel("梦境叙述").fill("梦见考试");
    await expect(panel).toHaveCount(0);
  }
});

// B119: actual response, actual page theme, computed effective colors.
// Keep the dark interpretation experience intact as well as the light
// cultural paper cards. No synthetic passages or data changes.
test("paper dream culture citation disclosures and evidence grades remain readable in both themes", async ({ page }) => {
  test.setTimeout(60000);
  for (const theme of ["night", "paper"] as const) for (const width of [390,1280]) {
    await page.setViewportSize({width,height:844});
    await page.goto("/dream-culture");
    await page.evaluate(t=>localStorage.setItem("tianji.theme",t),theme);
    await page.reload();
    for (const entry of [
      {route:"/dream-culture",api:"/api/v1/dream/culture",button:"查阅梦象",label:"典籍依据"},
      {route:"/dream-interpret",api:"/api/v1/dream/interpret",button:"解读梦境",label:"解释所引的典籍"},
    ]) {
      await page.goto(entry.route);
      await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
      await page.getByLabel("梦境叙述").fill("我梦见被蛇咬了，我梦见我捡到了钱");
      const pending=page.waitForResponse(r=>new URL(r.url()).pathname===entry.api&&r.request().method()==="POST");
      await page.getByRole("button",{name:entry.button,exact:true}).click();
      expect((await pending).status()).toBe(200);
      const panel=page.getByLabel(entry.label,{exact:true});
      const disclosure=panel.locator("details");
      await expect(panel.locator("summary")).toBeVisible();
      const selectors=[".dual-professional-title",".dual-professional-summary",".dual-professional-hint"];
      // Contrast from actual computed foreground, compositing through layers
      // only until an opaque surface. Evidence cards below are intentionally
      // opaque or resolve against the semantic opaque report surface.
      async function check(selector:string) {
        const locators=await panel.locator(selector).all();
        expect(locators.length,selector).toBeGreaterThan(0);
        for(const target of locators) {
          await expect(target).toBeVisible();
          const ratio=await target.evaluate(el=>{
            const parse=(color:string)=>{
              const values=color.match(/[0-9.]+/g)?.map(Number);
              if(!values||values.length<3)throw Error("unreadable computed color "+color);
              return [values[0],values[1],values[2],values[3]??1];
            };
            const mix=(over:number[],under:number[])=>{
              const a=over[3]??1;return under.slice(0,3).map((v,i)=>v*(1-a)+over[i]*a);
            };
            const layers:number[][]=[];let current:Element|null=el;
            while(current) {
              const st=getComputedStyle(current);
              if(st.backgroundImage!=="none")throw Error("ambiguous image background inside evidence panel");
              const c=parse(st.backgroundColor);layers.push(c);
              if(c[3]===1)break;
              current=current.parentElement;
            }
            if(!layers.length||layers.at(-1)![3]!==1)throw Error("evidence has no opaque background");
            let bg=layers.pop()!.slice(0,3);
            for(const c of layers.reverse())bg=mix(c,bg);
            const fg=mix(parse(getComputedStyle(el).color),bg);
            const lum=(v:number[])=>v.map(c=>{const s=c/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;}).reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i],0);
            const a=lum(fg),b=lum(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
          });
          console.log("B119_CONTRAST",entry.route,theme,width,selector,ratio.toFixed(2));
          expect(ratio,`${entry.route} ${theme}/${width} ${selector}`).toBeGreaterThanOrEqual(4.5);
        }
      }
      // Culture has the opaque book-paper cards being corrected. The separate
      // interpretation screen has a translucent gradient-backed surface: retain
      // its live content and responsive controls as a non-regression check,
      // without claiming an exact numerical ratio from a gradient approximation.
      if(entry.route==="/dream-culture") for(const selector of selectors)await check(selector);
      if(!await disclosure.evaluate((el:HTMLDetailsElement)=>el.open)) await panel.locator("summary").click();
      await expect(panel.locator("li")).toHaveCount(2);
      if(entry.route==="/dream-culture") for(const selector of [...selectors,"li strong","li span","li small"])await check(selector);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }
  }
});
