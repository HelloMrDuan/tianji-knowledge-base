import { test, expect } from "@playwright/test";

test("changing either partner's birth data clears a previous real compatibility result", async ({page}) => {
  const requests: string[] = [];
  page.on("request", req => {
    if (new URL(req.url()).pathname === "/api/v1/scenarios/public") requests.push(req.postData() || "");
  });
  await page.goto("/compatibility-structure");
  await page.getByRole("button", {name:"填入双人示例"}).click();
  await page.getByRole("button", {name:"生成双人结构"}).click();
  // 实测：合盘生成需串行调用 2 次 bazi-profile + 1 次合盘场景，隧道后端约 4–6 秒，超默认 5 秒断言时限。
  await expect(page.locator(".compat-result")).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".compat-result-head h2")).toContainText("我 × 对方");
  const input = page.locator(".compat-person-input").nth(1).locator('input[type="date"]');
  await input.fill("2000-02-02");
  await expect(page.locator(".compat-result")).toHaveCount(0);
  await page.getByRole("button", {name:"生成双人结构"}).click();
  await expect(page.locator(".compat-result")).toBeVisible({ timeout: 30000 });
  // 合盘页每次生成除合盘请求外还为双方各取一次 bazi-profile（共 6 个
  // /api/v1/scenarios/public 请求）；只对合盘场景请求断言。
  const compatRequests = requests.filter((body) => {
    try {
      return JSON.parse(body).scenario_id === "compatibility";
    } catch {
      return false;
    }
  });
  expect(compatRequests).toHaveLength(2);
  expect(JSON.parse(compatRequests[1]).input.person_b_birth_value).toContain("2000-02-02");
});

test("each relationship evidence card shows a real source quote or explicitly abstains", async ({page}) => {
  await page.goto("/compatibility-structure");
  await page.getByRole("button", {name:"填入双人示例"}).click();
  await page.getByRole("button", {name:"生成双人结构"}).click();
  await expect(page.locator(".compat-result")).toBeVisible();
  // TJ-031.22：关系证据矩阵收进默认折叠的 EvidenceSection，先切到专业模式。
  await page.getByTestId("dual-layer-toggle").getByRole("tab", { name: "专业详解" }).click();
  const matrix = page.locator(".compat-matrix article");
  await expect(matrix.first()).toBeVisible();
  const cited = matrix.locator("details.compat-matrix-citations");
  if (await cited.count() > 0) {
    await cited.first().locator("summary").click();
    await expect(cited.first().locator("blockquote p").first()).not.toBeEmpty();
  } else {
    await expect(matrix.first()).toContainText("没有对应的可核验短引");
  }
  await expect(page.locator(".compat-result")).not.toContainText("该证据已由服务端绑定");
});
