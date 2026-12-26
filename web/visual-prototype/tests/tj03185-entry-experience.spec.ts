import { expect, test, type Locator } from "@playwright/test";
import { scenarioProducts } from "../src/public/scenarioProducts";
import { domainPages } from "../src/public/domainPages";

const paths = scenarioProducts.map(p => p.href!).concat(domainPages.map(p => `/${p.id}`));

async function contrast(locator: Locator) {
  return locator.evaluate(el => {
    const parse = (value: string) => value.match(/[\d.]+/g)!.map(Number);
    const stack: number[][] = [];
    let current: Element | null = el;
    while (current) {
      const color = getComputedStyle(current).backgroundColor;
      stack.push(parse(color));
      current = current.parentElement;
    }
    let bg = [255,255,255];
    for (const row of stack.reverse()) {
      const alpha = row[3] ?? 1;
      bg = bg.map((old,i) => old * (1-alpha) + row[i] * alpha);
    }
    const lum = (c: number[]) => c.slice(0,3).map(v => {
      v/=255; return v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4;
    }).reduce((v,c,i)=> v+c*[.2126,.7152,.0722][i],0);
    const fg = parse(getComputedStyle(el).color);
    const a = lum(bg), b = lum(fg);
    return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  });
}

const mobileFieldMaxY: Record<string,number> = {
  "/daily-structure":650, "/weekly-structure":600, "/monthly-structure":600,
  "/yearly-structure":650, "/romance-structure":670, "/career-wealth-structure":680,
  "/life-overview":750, "/bazi-profile":920, "/compatibility-structure":650, "/ask":630,
};

const sceneNotes: Record<string,string> = {
  "/daily-structure": ".daily-entry-note",
  "/weekly-structure": ".period-entry-note",
  "/monthly-structure": ".period-entry-note",
  "/yearly-structure": ".yearly-entry-note",
  "/romance-structure": ".romance-entry-note",
  "/career-wealth-structure": ".career-entry-note",
  "/life-overview": ".life-entry-note",
  "/bazi-profile": ".birth-input-user select",
  "/compatibility-structure": ".compat-person-input > label > small",
  "/ask": ".question-help",
};

for (const theme of ["night", "paper"] as const) for (const width of [1440,390,360]) {
  test(`entry readability and all 18 routes: ${theme}, ${width}px`, async ({page}) => {
    await page.setViewportSize({width,height:width===1440 ? 1000 : 844});
    await page.addInitScript(t => localStorage.setItem("tianji.theme",t), theme);
    const errors: string[] = [];
    page.on("pageerror", e=>errors.push(e.message));
    for (const path of paths) {
      await page.goto(path);
      await expect(page.locator("main h1").first()).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
      const overflow = await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
      expect(overflow, `${path} horizontal overflow`).toBeLessThanOrEqual(1);
      if (sceneNotes[path]) {
        const note=page.locator(sceneNotes[path]).first();
        await expect(note).toBeVisible();
        expect(await contrast(note),`${path} input note contrast`).toBeGreaterThanOrEqual(4.5);
      }
      if (domainPages.some(p=>path===`/${p.id}`)) {
        const active=page.locator('.domain-switcher a[aria-current="page"]');
        await expect(active).toBeVisible();
        expect(await contrast(active), `${path} active switcher contrast`).toBeGreaterThanOrEqual(4.5);
        if(path==="/bazi"){
          const cta=page.locator(".bazi-professional-cta");
          await expect(cta).toBeVisible();await expect(cta).toHaveAttribute("href","/bazi-profile");
          expect(await contrast(cta),`${path} shared calculation CTA contrast`).toBeGreaterThanOrEqual(4.5);
          await expect(page.locator(".entry-workspace form")).toHaveCount(0);
        }else{
          const field=page.locator('.entry-workspace :is(input:not([type=checkbox]),select,textarea):visible').first();
          await expect(field).toBeVisible();
          expect(await contrast(field), `${path} first form input contrast`).toBeGreaterThanOrEqual(4.5);
        }
      }
      if (width <=390) {
        if (mobileFieldMaxY[path]) {
          const first=page.locator("main :is(input, select, textarea):visible").first();
          expect((await first.boundingBox())!.y,`${path} first input position`).toBeLessThanOrEqual(mobileFieldMaxY[path]);
        }
        const nav=page.getByRole("navigation", {name:"移动导航"});
        await expect(nav.getByRole("button",{name:"场景"})).toBeVisible();
        expect((await nav.getByRole("button",{name:"场景"}).boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
    }
    expect(errors).toEqual([]);
  });
}

for (const theme of ["night", "paper"] as const) for (const width of [390,360]) {
  test(`mobile scene chooser: route, keyboard, touch and modal semantics (${theme}/${width})`, async ({page}) => {
    await page.setViewportSize({width,height:width===360?800:844});
    await page.addInitScript(t=>localStorage.setItem("tianji.theme",t),theme);
    await page.goto("/daily-structure");
    const trigger=page.getByRole("navigation",{name:"移动导航"}).getByRole("button",{name:"场景"});
    const dialog=page.getByRole("dialog",{name:"选择测算场景"});
    await trigger.focus(); await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await expect(trigger).toHaveAttribute("aria-expanded","true");
    const links=dialog.getByRole("link");
    await expect(links).toHaveCount(18);
    // At normal phone heights all entries fit in the dialog body without
    // clipping; at smaller heights the body is natively scrollable.
    const body=dialog.locator(".dialog-body");
    expect(await body.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(1);
    await expect(dialog.locator('a[aria-current="page"]')).toHaveAttribute("href","/daily-structure");
    expect(await contrast(links.first())).toBeGreaterThanOrEqual(4.5);
    for (const link of await links.all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({path:`test-results/tj03185-menu-${theme}-${width}.png`,animations:"disabled"});
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    for(const path of paths) {
      await trigger.click();
      await expect(dialog).toBeVisible();
      await dialog.locator(`a[href="${path}"]`).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(dialog).toHaveCount(0);
      await expect(page.locator("main h1").first()).toBeVisible();
    }
    await trigger.click();
    await dialog.getByRole("button",{name:"关闭"}).click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
}
