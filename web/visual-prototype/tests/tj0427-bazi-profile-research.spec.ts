/**
 * TJ-031.19 P0-1/P0-2/P0-3：八字页研究层接线浏览器专项。
 *
 * 性质如实标注：这是 **渲染契约测试**，不是真实后端端到端测试。
 * 两路 API 响应经 page.route 回放：
 * - 详批呈现（profile_presentation）是仓库自有构造器
 *   `build_bazi_profile_presentation` 的真实输出，由
 *   `tests/fixtures/generate-tj0427-fixtures.py` 从后端单元测试的
 *   标注夹具输入生成（见该脚本头的诚实标注）；不是密封运行时的
 *   录制响应，不证明任何后端事实，只验证页面把已返回的研究参考
 *   如实渲染出来、且不再显示已删除的陈旧文案。
 * - 真太阳时对照是 `research_dual_time_chart` 的结果形状夹具：
 *   换算记录、时区校验与节气距离由真实纯函数算出（见生成脚本），
 *   四柱行复用详批夹具的四柱（该经度下时辰不变，四柱相同）；
 *   它验证页面渲染与请求发送，不证明后端对照计算。
 * 真实端到端行为由密封验收（repro21）与生产只读探针验证。
 *
 * 覆盖：P0-1 现代强度模型真实显示；P0-2 扶抑候选真实显示；
 * P0-3 真太阳时输入、请求与对照结果显示；三处陈旧文案消失；
 * 研究层未返回时的诚实未附带态；经度校验与请求失败态。
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";

const here = path.dirname(fileURLToPath(import.meta.url));

function loadFixture(name: string) {
  return JSON.parse(
    readFileSync(path.join(here, "fixtures", name), "utf-8"),
  );
}

const DOMAIN = loadFixture("tj0427-bazi-profile-domain.json");
const SCENARIO = loadFixture("tj0427-bazi-profile-scenario.json");
const TRUE_SOLAR = loadFixture("tj0427-true-solar.json");

async function stubBaziApis(page: Page, scenarioBody: unknown) {
  await page.route("**/api/v1/public/execute", async (route) => {
    await route.fulfill({ status: 200, json: DOMAIN });
  });
  await page.route("**/api/v1/scenarios/public", async (route) => {
    const body = route.request().postDataJSON() as {
      scenario_id?: string;
    };
    if (body?.scenario_id === "true-solar") {
      await route.fulfill({ status: 200, json: TRUE_SOLAR });
      return;
    }
    await route.fulfill({ status: 200, json: scenarioBody });
  });
}

async function submitBirth(page: Page) {
  await page.goto("/bazi-profile");
  const selects = page.locator("form.bazi-input-card select");
  await selects.nth(0).selectOption("2024");
  await selects.nth(1).selectOption("2");
  await selects.nth(2).selectOption("11");
  await selects.nth(3).selectOption("16");
  await selects.nth(4).selectOption("27");
  await page.getByRole("button", { name: "生成基础档案" }).click();
  await expect(page.locator(".bazi-live-result")).toBeVisible();
}

// TJ-031.22 remediation fix #2：研究列（现代强度模型 / 扶抑现代层 /
// 真太阳时对照）收进默认折叠的 ProfessionalSection；大众模式只见
// 摘要行，内容须先切到专业详解才可见、可填。内容本身未动，断言不变。
async function switchToPro(page: Page) {
  await page.getByTestId("dual-layer-toggle").getByRole("tab", { name: "专业详解" }).click();
  await expect(page.getByTestId("dual-layer-toggle")).toHaveAttribute("data-mode", "pro");
}

// 深拷贝 SCENARIO 夹具并改写两块研究参考（sections 是按 id 查找
// 的列表），供弃判/0 分等渲染分支测试使用；只改研究参考字段，
// 不改四柱与已审呈现。
function cloneScenarioWithResearch(
  mutate: (strength: Record<string, any>, fuyi: Record<string, any>) => void,
) {
  const body = JSON.parse(JSON.stringify(SCENARIO));
  const sections = body.result.profile_presentation
    .sections as Array<Record<string, any>>;
  const strength = sections.find((s) => s.id === "strength")
    ?.research_reference as Record<string, any>;
  const fuyi = sections.find((s) => s.id === "fuyi_research")
    ?.research_reference as Record<string, any>;
  mutate(strength, fuyi);
  return body;
}

test("P0-1 现代强度模型显示真实分数与分项", async ({ page }) => {
  await stubBaziApis(page, SCENARIO);
  await submitBirth(page);
  await switchToPro(page);

  const research = page.locator(
    ".bazi-detail-section[aria-label='研究列：现代强度模型']",
  );
  await expect(research).toBeVisible();
  // 真实模型结论与总分（后端构造器输出：strong，62 分）。
  await expect(research).toContainText("模型结论：强侧（strong），总分 62 分");
  await expect(research).toContainText("总分域 [-35, 105]");
  // 五个分项及其贡献（得令 0、得地 +12、得势 +10、得助 +8、克泄耗 -5）。
  await expect(research).toContainText("得令");
  await expect(research).toContainText("+0 分");
  await expect(research).toContainText("得地");
  await expect(research).toContainText("+12 分");
  await expect(research).toContainText("得势（显干生扶）");
  await expect(research).toContainText("+10 分");
  await expect(research).toContainText("得助（藏干生扶）");
  await expect(research).toContainText("+8 分");
  await expect(research).toContainText("克泄耗");
  await expect(research).toContainText("-5 分");
  // 不确定性与适用边界随模型结果一并说明。
  await expect(research).toContainText("土日主无已审重根集");
  await expect(research).toContainText("四库，本气未审");
  await expect(research).toContainText("适用边界：现代模型是工程近似");
  await expect(research).toContainText("计算依据：");
  // 与已审结论分开呈现；陈旧文案消失。
  await expect(research).toContainText("互不覆盖");
  await expect(page.locator(".bazi-live-result")).not.toContainText(
    "不列模型分数与分项",
  );
});

test("P0-2 扶抑现代层显示候选方向与候选干", async ({ page }) => {
  await stubBaziApis(page, SCENARIO);
  await submitBirth(page);
  await switchToPro(page);

  const research = page.locator(
    ".bazi-detail-section[aria-label='扶抑现代层研究']",
  );
  await expect(research).toBeVisible();
  // 当前模型强度方向与扶抑候选方向（后端构造器输出）。
  await expect(research).toContainText(
    "当前模型强度方向：现代强度模型结论为 强侧（strong，62 分）",
  );
  await expect(research).toContainText("扶抑候选方向：泄耗克");
  // 候选干（均在本盘显干中）：戊（月干，比肩）。
  await expect(research).toContainText("戊");
  await expect(research).toContainText("月干");
  await expect(research).toContainText("比肩");
  // 候选形成理由与调候/病药并列呈现。
  await expect(research).toContainText("候选形成理由");
  await expect(research).toContainText("得地分 +12：该分项指向强侧");
  await expect(research).toContainText("调候体系（已审）");
  await expect(research).toContainText("病药体系（已审）");
  // 候选不是确定用神；统一喜用结论暂不可判；陈旧文案消失。
  await expect(research).toContainText("候选不是确定用神");
  await expect(research).toContainText("统一喜用结论暂不可判");
  await expect(research).toContainText("格局用神：暂不可判");
  await expect(page.locator(".bazi-live-result")).not.toContainText(
    "不列具体候选方向与候选干",
  );
  await expect(page.locator(".bazi-live-result")).not.toContainText(
    "不列候选干",
  );
});

test("P0-1/P0-2 模型弃判且无分时显示中文弃判原因，不渲染空白分数", async ({ page }) => {
  // 弃判夹具：以后端真实弃判形状改写两块研究参考——强度 verdict
  // abstain、score null、abstain_detail 为引擎中文原因句；扶抑
  // input_verdict abstain、input_score null、reason 为后端 fuyi
  // 层弃判说明（内含 abstain_reason）。
  const abstainBody = cloneScenarioWithResearch((strength, fuyi) => {
    strength.verdict = "abstain";
    strength.score = null;
    strength.score_band = null;
    strength.classification_status = "abstain";
    strength.components = [];
    strength.abstain_reason = "transformation_candidate_unresolved";
    strength.abstain_detail =
      "在场合化结构（天干五合 1 组 / 地支三合 0 组）效力未裁定；化气是否成立无依据，现代模型不评分。";
    fuyi.input_verdict = "abstain";
    fuyi.input_score = null;
    fuyi.status = "abstain";
    fuyi.direction = null;
    fuyi.direction_cn = null;
    fuyi.direction_elements = [];
    fuyi.ten_god_classes = [];
    fuyi.candidate_stems = null;
    fuyi.confidence = null;
    fuyi.formation_reasons = [];
    fuyi.reason =
      "现代模型弃判（transformation_candidate_unresolved），现代层不给扶抑方向。";
  });
  await stubBaziApis(page, abstainBody);
  await submitBirth(page);
  await switchToPro(page);

  const strength = page.locator(
    ".bazi-detail-section[aria-label='研究列：现代强度模型']",
  );
  await expect(strength).toBeVisible();
  await expect(strength).toContainText("现代模型弃判");
  await expect(strength).toContainText(
    "在场合化结构（天干五合 1 组 / 地支三合 0 组）效力未裁定",
  );
  await expect(strength).not.toContainText("abstain， 分");
  await expect(strength).not.toContainText("模型结论：");
  await expect(strength).not.toContainText("总分 0 分");

  const fuyi = page.locator(
    ".bazi-detail-section[aria-label='扶抑现代层研究']",
  );
  await expect(fuyi).toBeVisible();
  await expect(fuyi).toContainText(
    "当前模型强度方向：现代强度模型弃判，未给出模型分数",
  );
  await expect(fuyi).toContainText(
    "现代模型弃判（transformation_candidate_unresolved），现代层不给扶抑方向。",
  );
  await expect(fuyi).not.toContainText("abstain， 分");
  await expect(fuyi).not.toContainText("（abstain，");
  await expect(fuyi).not.toContainText("0 分");
});

test("P0-1/P0-2 真正的 0 分正常显示为 0，不触发弃判提示", async ({ page }) => {
  // 0 分夹具：只把两处分数改成 0（verdict 保持 strong），验证
  // null 与 0 的分支只按 typeof === "number" 区分。
  const zeroBody = cloneScenarioWithResearch((strength, fuyi) => {
    strength.score = 0;
    strength.score_band = null;
    strength.components = [
      {
        key: "de_ling",
        label: "得令",
        name_cn: "得令",
        score: 0,
        detail: "月支 辰，本气/司令关系计分",
      },
    ];
    fuyi.input_score = 0;
    fuyi.reason = "现代模型 strong（0 分）：方向 泄耗克。";
  });
  await stubBaziApis(page, zeroBody);
  await submitBirth(page);

  const strength = page.locator(
    ".bazi-detail-section[aria-label='研究列：现代强度模型']",
  );
  await expect(strength).toContainText("总分 0 分");
  await expect(strength).not.toContainText("现代模型弃判");
  await expect(strength).not.toContainText("未给出分数");

  const fuyi = page.locator(
    ".bazi-detail-section[aria-label='扶抑现代层研究']",
  );
  await expect(fuyi).toContainText("（strong，0 分）");
  await expect(fuyi).not.toContainText("现代强度模型弃判");
  await expect(fuyi).not.toContainText("未给出模型分数");
});

test("P0-1/P0-2 研究层未返回时如实说明未附带", async ({ page }) => {
  const withoutProfile = JSON.parse(JSON.stringify(SCENARIO));
  delete withoutProfile.result.profile_presentation;
  await stubBaziApis(page, withoutProfile);
  await submitBirth(page);

  const strength = page.locator(
    ".bazi-detail-section[aria-label='研究列：现代强度模型']",
  );
  await expect(strength).toContainText("本次结果未附带详批呈现，研究列暂不呈现。");
  await expect(strength).not.toContainText("总分 62 分");
  const fuyi = page.locator(
    ".bazi-detail-section[aria-label='扶抑现代层研究']",
  );
  await expect(fuyi).toContainText(
    "本次结果未附带详批呈现，候选方向与候选干暂不呈现。",
  );
  await expect(fuyi).not.toContainText("泄耗克");
});

test("P0-3 真太阳时对照：输入经度与时区后显示对照结果", async ({ page }) => {
  const trueSolarRequests: Array<Record<string, any>> = [];
  await page.route("**/api/v1/public/execute", async (route) => {
    await route.fulfill({ status: 200, json: DOMAIN });
  });
  await page.route("**/api/v1/scenarios/public", async (route) => {
    const body = route.request().postDataJSON() as {
      scenario_id?: string;
      input?: Record<string, any>;
    };
    if (body?.scenario_id === "true-solar") {
      trueSolarRequests.push(body.input ?? {});
      await route.fulfill({ status: 200, json: TRUE_SOLAR });
      return;
    }
    await route.fulfill({ status: 200, json: SCENARIO });
  });
  await submitBirth(page);
  await switchToPro(page);

  const section = page.locator(
    ".bazi-detail-section[aria-label='真太阳时对照（研究）']",
  );
  await expect(section).toBeVisible();
  // 陈旧的固定文案已删除，改为真实输入。
  await expect(page.locator(".bazi-live-result")).not.toContainText(
    "未提供出生地经纬度",
  );
  await page.getByLabel("出生地经度（东经为正，西经为负）").fill("116.4");
  await expect(
    page.getByLabel("出生地时区"),
  ).toHaveValue("");
  await page.getByRole("button", { name: "计算真太阳时对照" }).click();

  // 请求确按场景 API 模式发出：同一出生时刻、经度与出生地时区。
  expect(trueSolarRequests).toHaveLength(1);
  expect(trueSolarRequests[0].value).toBe("2024-02-11T16:27:00+08:00");
  expect(trueSolarRequests[0].longitude_deg).toBe(116.4);
  expect(trueSolarRequests[0].tz_name).toBe("Asia/Shanghai");

  // 对照结果：标准时间 vs 真太阳时、四柱相同、变化原因与月令归属。
  const result = page.locator(".bazi-true-solar-result");
  await expect(result).toBeVisible();
  await expect(result).toContainText("标准时间（出生时刻）：2024-02-11 16:27:07+08:00");
  await expect(result).toContainText("真太阳时（出生地地方太阳时）：2024-02-11 15:58:29+08:00");
  await expect(result).toContainText("与公开排盘相比，真太阳时排盘四柱相同。");
  await expect(result).toContainText("年柱");
  await expect(result).toContainText("标准 甲辰");
  await expect(result).toContainText("真太阳时 甲辰");
  await expect(result).toContainText("时柱");
  await expect(result).toContainText("标准 甲寅");
  await expect(result).toContainText("真太阳时 甲寅");
  await expect(result).not.toContainText("有变化");
  await expect(result).toContainText("月令归属：已确定");
  // 默认排盘未被替换：概览仍显示标准四柱。
  await expect(page.locator(".bazi-result-head h2")).toContainText(
    "甲辰 · 戊辰 · 戊午 · 甲寅",
  );
});

// D1 正式裁定（2026-12-01）：1986—1991 年夏令时期间出生的，在
// 时间对照区明示历史夏令时及实际 UTC 偏移。响应夹具是固定回放
// （渲染契约测试，不证明后端计算）：只改写时区校验与换算块的
// 值，换算值取自后端已钉定的 1990-06-15 北京结果
//（test_tz_birth_calendar.py：tzdb +9、子午线 135°、真太阳时 07:15:19）。
const DST_HINT =
  "提示：这个出生日期正值中国实行夏令时的年份（1986—1991 年），当时当地的标准时间是 UTC+9，比现在的 UTC+8 快 1 小时；上面显示的时区偏移 +9 是对的，不是算错了。";

function cloneTrueSolarWith(
  mutate: (body: Record<string, any>) => void,
) {
  const body = JSON.parse(JSON.stringify(TRUE_SOLAR));
  mutate(body);
  return body;
}

async function showTrueSolarResult(page: Page, trueSolarBody: unknown) {
  await page.route("**/api/v1/public/execute", async (route) => {
    await route.fulfill({ status: 200, json: DOMAIN });
  });
  await page.route("**/api/v1/scenarios/public", async (route) => {
    const body = route.request().postDataJSON() as {
      scenario_id?: string;
    };
    if (body?.scenario_id === "true-solar") {
      await route.fulfill({ status: 200, json: trueSolarBody });
      return;
    }
    await route.fulfill({ status: 200, json: SCENARIO });
  });
  await submitBirth(page);
  await switchToPro(page);
  await page.getByLabel("出生地经度（东经为正，西经为负）").fill("116.4");
  await page.getByRole("button", { name: "计算真太阳时对照" }).click();
  const result = page.locator(".bazi-true-solar-result");
  await expect(result).toBeVisible();
  return result;
}

test("P0-3 夏令时提示：1986—1991 年出生显示历史夏令时提示", async ({ page }) => {
  const dstBody = cloneTrueSolarWith((body) => {
    body.tz_validation.tz_name = "Asia/Shanghai";
    body.tz_validation.instant = "1990-06-14T23:30:00+00:00";
    body.tz_validation.tzdb_offset_hours = 9;
    body.tz_validation.tzdb_offset = "+09:00";
    body.tz_validation.supplied_offset_hours = 9;
    body.tz_validation.supplied_offset = "+09:00";
    body.tz_validation.matches = true;
    body.conversion.tz_offset_hours = 9;
    body.conversion.standard_meridian_deg = 135;
    body.conversion.input_local_time = "1990-06-15T08:30:00+09:00";
    body.conversion.apparent_solar_time = "1990-06-15T07:15:19+09:00";
    body.input.tz_offset_hours = 9;
    body.input.standard_meridian_deg = 135;
    body.input.birth_local_time = "1990-06-15T08:30:00+09:00";
  });
  const result = await showTrueSolarResult(page, dstBody);
  await expect(result).toContainText("标准时间（出生时刻）：1990-06-15 08:30:00+09:00");
  await expect(result).toContainText("真太阳时（出生地地方太阳时）：1990-06-15 07:15:19+09:00");
  await expect(result).toContainText("时区偏移 UTC+9，标准子午线 135°");
  await expect(result).toContainText(DST_HINT);
});

test("P0-3 夏令时提示：非夏令时出生不显示提示（1990 年 1 月）", async ({ page }) => {
  const winterBody = cloneTrueSolarWith((body) => {
    body.tz_validation.tz_name = "Asia/Shanghai";
    body.tz_validation.instant = "1990-01-15T00:30:00+00:00";
    body.tz_validation.tzdb_offset_hours = 8;
    body.tz_validation.tzdb_offset = "+08:00";
    body.tz_validation.supplied_offset_hours = 8;
    body.tz_validation.supplied_offset = "+08:00";
    body.tz_validation.matches = true;
    body.conversion.tz_offset_hours = 8;
    body.conversion.standard_meridian_deg = 120;
    body.conversion.input_local_time = "1990-01-15T08:30:00+08:00";
    body.conversion.apparent_solar_time = "1990-01-15T07:15:19+08:00";
    body.input.tz_offset_hours = 8;
    body.input.standard_meridian_deg = 120;
    body.input.birth_local_time = "1990-01-15T08:30:00+08:00";
  });
  const result = await showTrueSolarResult(page, winterBody);
  await expect(result).toContainText("时区偏移 UTC+8，标准子午线 120°");
  await expect(result).not.toContainText(DST_HINT);
});

test("P0-3 夏令时提示：夏令时结束后同月出生不显示提示（1992 年 6 月）", async ({ page }) => {
  const postDstBody = cloneTrueSolarWith((body) => {
    body.tz_validation.tz_name = "Asia/Shanghai";
    body.tz_validation.instant = "1992-06-15T00:30:00+00:00";
    body.tz_validation.tzdb_offset_hours = 8;
    body.tz_validation.tzdb_offset = "+08:00";
    body.tz_validation.supplied_offset_hours = 8;
    body.tz_validation.supplied_offset = "+08:00";
    body.tz_validation.matches = true;
    body.conversion.tz_offset_hours = 8;
    body.conversion.standard_meridian_deg = 120;
    body.conversion.input_local_time = "1992-06-15T08:30:00+08:00";
    body.conversion.apparent_solar_time = "1992-06-15T07:15:19+08:00";
    body.input.tz_offset_hours = 8;
    body.input.standard_meridian_deg = 120;
    body.input.birth_local_time = "1992-06-15T08:30:00+08:00";
  });
  const result = await showTrueSolarResult(page, postDstBody);
  await expect(result).toContainText("时区偏移 UTC+8，标准子午线 120°");
  await expect(result).not.toContainText(DST_HINT);
});

test("P0-3 经度越界不发请求并提示", async ({ page }) => {
  let trueSolarCalls = 0;
  await page.route("**/api/v1/public/execute", async (route) => {
    await route.fulfill({ status: 200, json: DOMAIN });
  });
  await page.route("**/api/v1/scenarios/public", async (route) => {
    const body = route.request().postDataJSON() as {
      scenario_id?: string;
    };
    if (body?.scenario_id === "true-solar") trueSolarCalls += 1;
    await route.fulfill({ status: 200, json: SCENARIO });
  });
  await submitBirth(page);
  await switchToPro(page);

  await page.getByLabel("出生地经度（东经为正，西经为负）").fill("200");
  await page.getByRole("button", { name: "计算真太阳时对照" }).click();
  await expect(
    page.locator(".bazi-detail-section[aria-label='真太阳时对照（研究）']"),
  ).toContainText("请输入 -180 至 180 之间的出生地经度");
  expect(trueSolarCalls).toBe(0);
});

test("P0-3 对照请求失败时进入错误态，不伪造结果", async ({ page }) => {
  await page.route("**/api/v1/public/execute", async (route) => {
    await route.fulfill({ status: 200, json: DOMAIN });
  });
  await page.route("**/api/v1/scenarios/public", async (route) => {
    const body = route.request().postDataJSON() as {
      scenario_id?: string;
    };
    if (body?.scenario_id === "true-solar") {
      await route.fulfill({ status: 500, json: {} });
      return;
    }
    await route.fulfill({ status: 200, json: SCENARIO });
  });
  await submitBirth(page);
  await switchToPro(page);

  await page.getByLabel("出生地经度（东经为正，西经为负）").fill("116.4");
  await page.getByRole("button", { name: "计算真太阳时对照" }).click();
  const section = page.locator(
    ".bazi-detail-section[aria-label='真太阳时对照（研究）']",
  );
  await expect(section).toContainText("对照未完成，公开排盘不受影响。");
  await expect(page.locator(".bazi-true-solar-result")).toHaveCount(0);
});

// Request-ownership regression: actual Chromium, deliberately controlled
// public response timing. These fixtures are not backend calculation evidence.
for (const changed of ["longitude", "timezone"] as const) {
  test(`true-solar completed result invalidates when ${changed} changes`, async ({ page }) => {
    await stubBaziApis(page, SCENARIO);
    await submitBirth(page);
    await switchToPro(page);
    const longitude = page.getByLabel("出生地经度（东经为正，西经为负）");
    const timezone = page.getByLabel("出生地时区");
    await longitude.fill("116.4");
    await page.getByRole("button", { name: "计算真太阳时对照" }).click();
    await expect(page.locator(".bazi-true-solar-result")).toBeVisible();
    const originalChart = await page.locator(".bazi-result-head h2").innerText();
    if (changed === "longitude") await longitude.fill("121.5");
    else await timezone.selectOption("Asia/Tokyo");
    await expect(page.locator(".bazi-true-solar-result")).toHaveCount(0);
    await expect(page.locator(".bazi-result-head h2")).toHaveText(originalChart);
    await expect(page.getByRole("button", { name: "计算真太阳时对照" })).toBeEnabled();
  });
}

for (const oldStatus of [200, 500]) {
  test(`true-solar late ${oldStatus} cannot own edited inputs or newer result`, async ({ page }) => {
    let releaseOld!: () => void;
    let capturedOld!: () => void;
    const oldReleased = new Promise<void>((resolve) => { releaseOld = resolve; });
    const oldCaptured = new Promise<void>((resolve) => { capturedOld = resolve; });
    const requests: Record<string, any>[] = [];
    await page.route("**/api/v1/public/execute", async (route) => {
      await route.fulfill({ status: 200, json: DOMAIN });
    });
    await page.route("**/api/v1/scenarios/public", async (route) => {
      const body = route.request().postDataJSON();
      if (body.scenario_id !== "true-solar") {
        await route.fulfill({ status: 200, json: SCENARIO });
        return;
      }
      requests.push(body.input);
      if (requests.length === 1) {
        capturedOld();
        await oldReleased;
        await route.fulfill({ status: oldStatus, json: oldStatus === 200 ? TRUE_SOLAR : {} });
      } else {
        // Distinct replay marker to identify which response rendered.
        const latest = structuredClone(TRUE_SOLAR);
        latest.conversion.longitude_deg = 121.5;
        await route.fulfill({ status: 200, json: latest });
      }
    });
    try {
      await submitBirth(page);
      await switchToPro(page);
      const longitude = page.getByLabel("出生地经度（东经为正，西经为负）");
      const timezone = page.getByLabel("出生地时区");
      await longitude.fill("116.4");
      await page.getByRole("button", { name: "计算真太阳时对照" }).click();
      await oldCaptured;
      await longitude.fill("121.5");
      await timezone.selectOption("Asia/Tokyo");
      const submit = page.getByRole("button", { name: "计算真太阳时对照" });
      await expect(submit).toBeEnabled();
      await submit.click();
      const result = page.locator(".bazi-true-solar-result");
      await expect(result).toContainText("出生地经度 121.5°");
      expect(requests.map((r) => [r.longitude_deg, r.tz_name])).toEqual([[116.4, "Asia/Shanghai"], [121.5, "Asia/Tokyo"]]);
      const delivered = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/scenarios/public" && r.request().postDataJSON()?.input?.longitude_deg === 116.4);
      releaseOld();
      await delivered;
      // Wait for the browser to complete the real response/React update.
      await page.waitForTimeout(100);
      await expect(result).toContainText("出生地经度 121.5°");
      await expect(page.locator(".bazi-detail-section[aria-label='真太阳时对照（研究）'] .question-error")).toHaveCount(0);
      await expect(submit).toBeEnabled();
    } finally {
      releaseOld();
    }
  });
}

test("true-solar result clears when the same birth profile is generated again", async ({ page }) => {
  await stubBaziApis(page, SCENARIO);
  await submitBirth(page);
  await switchToPro(page);
  await page.getByLabel("出生地经度（东经为正，西经为负）").fill("116.4");
  await page.getByRole("button", { name: "计算真太阳时对照" }).click();
  await expect(page.locator(".bazi-true-solar-result")).toBeVisible();
  const mainSubmit = page.getByRole("button", { name: "生成基础档案" });
  await mainSubmit.click();
  await expect(mainSubmit).toBeEnabled();
  await expect(page.locator(".bazi-live-result")).toBeVisible();
  await expect(page.locator(".bazi-true-solar-result")).toHaveCount(0);
});
