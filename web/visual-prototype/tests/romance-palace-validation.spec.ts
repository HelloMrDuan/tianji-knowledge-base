import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const fixtures = JSON.parse(readFileSync(new URL("./fixtures/tj031109-romance-reviewed-public.json", import.meta.url), "utf8"));
const make = (name: string) => structuredClone(fixtures[name]);
async function submit(page: Page, body: any, year = 2026) {
  await page.route("**/api/v1/ai/status", route => route.fulfill({ status: 200, json: { ai_enabled: false } }));
  await page.route("**/api/v1/scenarios/public", route => route.fulfill({ status: 200, json: body }));
  await page.goto("/romance-structure");
  await page.getByRole("button", { name: "填入示例", exact: true }).click();
  await page.getByLabel("观察年份", { exact: true }).fill(String(year));
  await page.getByRole("button", { name: "查看桃花结构", exact: true }).click();
  await expect(page.locator(".romance-result")).toBeVisible();
  const core = page.getByTestId("core-interpretation");
  const palace = page.getByLabel("日支与流年地支关系", { exact: true });
  const linkage = page.locator(".romance-linkage-facts > div").filter({ has: page.getByText("夫妻宫 × 流年", { exact: true }) });
  return { core, palace, linkage };
}

test("known hit is rendered in the same three places", async ({page}) => {
  const { core, palace, linkage } = await submit(page, make("hit"));
  for (const locator of [core, palace, linkage]) await expect(locator).toContainText("六冲");
  await expect(palace).toContainText("已核对 1 组");
  await expect(palace.locator(".romance-spouse-hits article")).toHaveCount(1);
});
test("known empty result is a reviewed no-hit, not missing", async ({page}) => {
  const { core, palace, linkage } = await submit(page, make("none"), 2028);
  await expect(core).toContainText("日支与流年地支未命中已审");
  await expect(palace).toContainText("当前未命中本版已审核");
  await expect(linkage).toContainText("未命中已审");
});

for (const [name, mutate] of [
  ["count three", (p: any) => { p.spouse_palace_year_relations.pairs_checked = 3; }],
  ["count zero", (p: any) => { p.spouse_palace_year_relations.pairs_checked = 0; p.spouse_palace_year_relations.relations = []; }],
  ["wrong day branch", (p: any) => { p.spouse_palace_year_relations.natal_day_branch = "寅"; p.spouse_palace_year_relations.relations = []; }],
  ["unknown hit", (p: any) => { p.spouse_palace_year_relations.relations[0].relation_type = "吉命"; }],
  ["wrong row target", (p: any) => { p.spouse_palace_year_relations.relations[0].flow_branch = "未"; }],
  ["contradicts four-pillar day row", (p: any) => { p.spouse_palace_year_relations.relations = []; }],
  ["unapproved interpretation", (p: any) => { p.spouse_palace_year_relations.interpretation_allowed = true; }],
] as const) test("malformed spouse palace does not imply a successful observation: " + name, async ({ page }) => {
  const body = make("hit");
  mutate(body.result);
  const { core, palace, linkage } = await submit(page, body);
  for (const locator of [core, palace, linkage]) {
    await expect(locator).toContainText("日支配对结果无法核对");
    await expect(locator).not.toContainText("未命中已审");
  }
  await expect(palace.locator(".romance-spouse-hits article")).toHaveCount(0);
});

test("missing palace data is not reported as either a hit or no-hit", async ({page}) => {
  const body = make("hit");
  delete body.result.spouse_palace_year_relations;
  const {core,palace,linkage} = await submit(page,body);
  for(const locator of [core,palace,linkage]){
    await expect(locator).toContainText("本次未返回日支配对结果");
    await expect(locator).not.toContainText("未命中已审");
  }
  await expect(palace.locator(".romance-spouse-hits article")).toHaveCount(0);
});
