import { test, expect } from "@playwright/test";

/**
 * TJ-031.20 (E0428, Lane B): AI 解读区块的启用 / 未启用渲染。
 *
 * LOCAL MOCK MODEL ONLY: every /api/v1/ai/* reply in this spec is the
 * spec's own test double (page.route stubs), clearly labelled MOCK
 * below. No real model is called and no real vendor is contacted.
 * The deterministic dream lookup (/api/v1/dream/interpret) is stubbed
 * too, with a fixed reviewed fixture, because the public checkout has
 * no sealed production runtime. What this spec proves is the real
 * wiring: the shared AiInterpretationSection reads the real status
 * shape, calls the real requestAiInterpretation validator, and renders
 * exactly what the (mock) endpoint returns -- including that a
 * different dream input produces a different displayed interpretation
 * and that the disabled state never fires a model call.
 */

const DREAM_A = "我梦见一条蛇咬住我的手";
const DREAM_B = "我梦见我在水里感到很自在";

function dreamFixture() {
  return {
    api_version: "v1",
    status: "reviewed_cultural_matches",
    public_release: true,
    cultural_reference_only: true,
    ai_enabled: false,
    personal_prediction: false,
    symbols: [
      {
        symbol: "蛇",
        scene: "蛇咬人",
        matched_texts: ["蛇咬住我的手"],
        cultural_reading: "蛇咬人主得大财。",
        short_quote: "蛇咬人主得大财",
        source_title: "周公解梦",
        evidence_level: "C",
      },
    ],
    relations: [],
    unreviewed_topics: [],
    boundaries: ["仅展示已审核传统占梦条目，不代表个人运势、健康或未来事件。"],
    notice: "仅展示已审核传统占梦条目，不代表个人运势、健康或未来事件。",
    ai_interpretation: {
      status: "not_enabled",
      enabled: false,
      message: "AI 解读尚未启用。",
    },
  };
}

async function installDreamStub(page: any) {
  await page.route("**/api/v1/dream/interpret", (route: any) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(dreamFixture()) }),
  );
}

async function installStatusStub(page: any, enabled: boolean) {
  await page.route("**/api/v1/ai/status", (route: any) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        api_version: "v1",
        ai_enabled: enabled,
        vendor_available: enabled,
        vendors: enabled
          ? [{ name: "mock-vendor", access_ok: true, models: ["mock-model"], quota: "unknown" }]
          : [],
        message: enabled ? "AI 解读已启用。" : "AI 解读尚未启用。",
      }),
    }),
  );
}

test("disabled AI shows an honest not-enabled state and makes no model call", async ({ page }) => {
  const interpretCalls: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/v1/ai/interpret") {
      interpretCalls.push(request.postData() || "");
    }
  });
  await installDreamStub(page);
  await installStatusStub(page, false);
  await page.goto("/dream-interpret");
  await page.getByLabel("梦境叙述").fill(DREAM_A);
  await page.getByRole("button", { name: "解读梦境" }).click();
  await expect(page.getByRole("heading", { name: "梦境解读" })).toBeVisible();
  const section = page.getByTestId("ai-interpretation-section");
  await expect(section).toBeVisible();
  await expect(section).toHaveAttribute("data-ai-status", "not_enabled");
  await expect(section.getByRole("heading", { name: "未启用" })).toBeVisible();
  await expect(section).toContainText("AI 解读尚未启用");
  await expect(page.getByRole("button", { name: "生成 AI 解读" })).toHaveCount(0);
  expect(interpretCalls).toHaveLength(0);
});

test("enabled AI renders the mock interpretation and follows the input", async ({ page }) => {
  // MOCK model replies, keyed by the dream the request carries.
  await page.route("**/api/v1/ai/interpret", async (route: any) => {
    const body = JSON.parse(route.request().postData() || "{}");
    const dream = String(body.dream_text || "");
    const tag = dream.includes("水里") ? "MOCK-B-水象解读" : "MOCK-A-蛇象解读";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        api_version: "v1",
        scene: "dream",
        status: "interpreted",
        enabled: true,
        text: `${tag}：这是本地测试替身返回的解读文本。`,
        citations: [{ quote: "蛇咬人主得大财", source_title: "周公解梦" }],
        notice: "AI 解读仅供文化参考，不代表对个人未来的判断。",
        model_calls: 1,
        reason: null,
        basis: {},
      }),
    });
  });
  await installDreamStub(page);
  await installStatusStub(page, true);
  await page.goto("/dream-interpret");

  await page.getByLabel("梦境叙述").fill(DREAM_A);
  await page.getByRole("button", { name: "解读梦境" }).click();
  await expect(page.getByRole("heading", { name: "梦境解读" })).toBeVisible();
  const section = page.getByTestId("ai-interpretation-section");
  await expect(section).toHaveAttribute("data-ai-status", "enabled");
  await page.getByRole("button", { name: "生成 AI 解读" }).click();
  await expect(section).toContainText("MOCK-A-蛇象解读");
  await expect(section).toContainText("蛇咬人主得大财");

  // A second, different dream must show its own interpretation,
  // never the first dream's text (no cross-request leak).
  await page.getByRole("button", { name: "再解一梦" }).click();
  await page.getByLabel("梦境叙述").fill(DREAM_B);
  await page.getByRole("button", { name: "解读梦境" }).click();
  await expect(page.getByRole("heading", { name: "梦境解读" })).toBeVisible();
  const section2 = page.getByTestId("ai-interpretation-section");
  await expect(section2).toHaveAttribute("data-ai-status", "enabled");
  await page.getByRole("button", { name: "生成 AI 解读" }).click();
  await expect(section2).toContainText("MOCK-B-水象解读");
  await expect(section2).not.toContainText("MOCK-A-蛇象解读");
});

test("degraded AI keeps the deterministic result intact", async ({ page }) => {
  await page.route("**/api/v1/ai/interpret", (route: any) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        api_version: "v1",
        scene: "dream",
        status: "degraded",
        enabled: true,
        text: null,
        citations: [],
        notice: "AI 解读暂时不可用，确定性结果不受影响，请稍后再试。",
        model_calls: 1,
        reason: "call_failed: error",
        basis: {},
      }),
    }),
  );
  await installDreamStub(page);
  await installStatusStub(page, true);
  await page.goto("/dream-interpret");
  await page.getByLabel("梦境叙述").fill(DREAM_A);
  await page.getByRole("button", { name: "解读梦境" }).click();
  await expect(page.getByRole("heading", { name: "梦境解读" })).toBeVisible();
  const section = page.getByTestId("ai-interpretation-section");
  await page.getByRole("button", { name: "生成 AI 解读" }).click();
  await expect(section).toContainText("AI 解读暂时不可用");
  await expect(section).toContainText("确定性结果不受影响");
  // The deterministic symbols stay visible beside the notice.
  await expect(page.locator(".dream-interpret-symbol")).toHaveCount(1);
});
