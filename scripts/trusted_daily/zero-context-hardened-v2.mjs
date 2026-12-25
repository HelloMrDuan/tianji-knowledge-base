// Public-safe representative E2E candidate. Requires an authorized isolated runtime.
// This file is NOT the byte-identical script of the completed 19-check run.
import fs from 'node:fs';
import path from 'node:path';

const base = process.env.TIANJI_ZERO_BASE_URL ?? '';
const out = process.env.TIANJI_ZERO_OUTPUT_DIR ?? '';
const chromiumPath = process.env.PROTOTYPE_CHROMIUM ?? '';
const checkIds = [];
let active = 'configuration', external = 0, blocked = 0, sockets = 0, pageErrors = 0;
let statuses = [], aiStatuses = [], aiFalse = [], browser, ctx, stage = 'setup';
let configured = false, success = false, positiveAttempts = 0, allowedPosts = 0;
let refusalAttempts = 0;
const approved = new Set(['/api/v1/public/execute', '/api/v1/scenarios/public']);
const consumed = new Set();
const check = (id, value) => {
  active = id;
  if (!value) throw new Error('assertion');
  checkIds.push(id);
};

try {
  const match = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/.exec(base);
  check('base-loopback-only', !!match && Number(match[1]) <= 65535);
  check('output-absolute', path.isAbsolute(out) && out === path.normalize(out));
  check('chromium-explicit', path.isAbsolute(chromiumPath) && fs.statSync(chromiumPath).isFile());
  active = 'output-create-exclusive';
  // mkdir without recursive:true makes an existing path a hard failure, even an empty one.
  fs.mkdirSync(out, {mode: 0o700});
  check('output-real-directory', fs.realpathSync(out)===out && fs.statSync(out).isDirectory());
  configured = true;
  const {chromium} = await import('@playwright/test');
  active = 'launch';
  browser = await chromium.launch({executablePath: chromiumPath, headless: true,
    args: ['--no-sandbox', '--disable-background-networking']});
  ctx = await browser.newContext({serviceWorkers: 'block'});
  check('websocket-control-available', typeof ctx.routeWebSocket === 'function');
  await ctx.routeWebSocket('**/*', ws => {sockets++; ws.close();});
  await ctx.route('**/*', async route => {
    const r = route.request();
    const u = new URL(r.url());
    const method = r.method();
    if (u.origin !== base) {
      external++;
      blocked++;
      await route.abort();
      return;
    }
    if (method === 'POST') {
      if (stage === 'positive') positiveAttempts++;
      if (stage === 'refusal') refusalAttempts++;
      if (stage !== 'positive' || !approved.has(u.pathname) || u.search || consumed.has(u.pathname)) {
        blocked++;
        await route.abort();
        return;
      }
      consumed.add(u.pathname);
      allowedPosts++;
      await route.continue();
      return;
    }
    if (!['GET', 'HEAD'].includes(method)) {
      blocked++;
      await route.abort();
      return;
    }
    await route.continue();
  });

  // Fixed, local status URL. APIRequestContext does not use route(); therefore no redirects.
  const checkAI = async id => {
    active = id;
    const res = await ctx.request.get(base + '/api/v1/ai/status', {
      maxRedirects: 0, timeout: 30000, failOnStatusCode: false,
    });
    aiStatuses.push(res.status());
    check(id + '-http200', res.status() === 200);
    const data = await res.json();
    aiFalse.push(data.ai_enabled === false);
    check(id + '-disabled', data.ai_enabled === false);
  };

  await checkAI('ai-before');
  const page = await ctx.newPage();
  page.on('pageerror', () => pageErrors++);
  await page.goto(base + '/bazi-profile');
  await page.getByRole('heading', {level: 1}).waitFor();
  check('opening-no-post', allowedPosts === 0 && blocked === 0);

  active = 'synthetic-form';
  const selects = page.locator('form.bazi-input-card select');
  for (const [i, v] of ['1960','3','7','1','30'].entries()) await selects.nth(i).selectOption(v);
  const wait = endpoint => page.waitForResponse(r =>
    new URL(r.url()).origin === base && new URL(r.url()).pathname === endpoint &&
    r.request().method() === 'POST', {timeout: 90000});
  stage = 'positive';
  active = 'actual-http';
  const pDomain = wait('/api/v1/public/execute'), pScenario = wait('/api/v1/scenarios/public');
  await page.getByRole('button', {name:'生成基础档案'}).click();
  const [domainResponse, scenarioResponse] = await Promise.all([pDomain, pScenario]);
  stage = 'result';
  statuses = [domainResponse.status(), scenarioResponse.status()];
  check('domain-http200', statuses[0] === 200);
  check('scenario-http200', statuses[1] === 200);
  const d = await domainResponse.json(), s = await scenarioResponse.json();
  const di = domainResponse.request().postDataJSON(), si = scenarioResponse.request().postDataJSON();
  check('same-birth', di.input.value === si.input.value && di.input.zone === si.input.zone);
  check('deterministic', d.deterministic === true && s.deterministic === true);
  check('explain-off', di.explain === false);
  active = 'result-render';
  await page.locator('.bazi-live-result').waitFor();
  await page.getByTestId('dual-layer-toggle').getByRole('tab', {name:'专业详解'}).click();
  const xp = page.locator('.bazi-xiyong-presentation');
  await xp.waitFor({state:'visible'});
  const visible = await page.locator('.bazi-pillars article strong').allTextContents();
  check('pillars-match', visible.length === 4 &&
    JSON.stringify(visible) === JSON.stringify(d.chart.pillars.map(p => p.ganzhi)));
  const x = s.result.xiyong_presentation;
  check('presentation-exists', !!x);
  const text = await xp.innerText();
  check('tiaohou-matches', x.blocks.tiaohou.lines.length > 0 &&
    x.blocks.tiaohou.lines.every(line => text.includes(line)));
  check('bingyao-matches', x.blocks.bingyao.lines.length > 0 &&
    x.blocks.bingyao.lines.every(line => text.includes(line)));
  check('explicit-unified-refusal', text.includes('统一喜用结论：暂不可判'));
  check('no-raw-assessment', !('tiaohou_assessment' in s.result) && !('bingyao_assessment' in s.result));
  check('exactly-two-real-posts', allowedPosts === 2 && positiveAttempts === 2);

  active = 'unknown-hour';
  const p2 = await ctx.newPage();
  p2.on('pageerror', () => pageErrors++);
  stage = 'refusal';
  await p2.goto(base + '/bazi-profile');
  await p2.getByRole('button', {name:'填入示例',exact:true}).click();
  await p2.locator('.time-unknown-check input').check();
  await p2.getByRole('button', {name:'生成基础档案'}).click();
  await p2.getByRole('alert').waitFor();
  check('unknown-hour-refusal', (await p2.getByRole('alert').innerText()).includes('出生时刻未知'));
  await p2.waitForTimeout(600);
  check('unknown-hour-no-post', refusalAttempts === 0 && allowedPosts === 2);
  check('unknown-hour-no-result', await p2.locator('.bazi-live-result').count() === 0);
  stage = 'done';
  await checkAI('ai-after');
  await ctx.close();
  ctx = undefined;
  await browser.close();
  browser = undefined;
  check('external-zero', external === 0);
  check('blocked-zero', blocked === 0);
  check('websocket-zero', sockets === 0);
  check('page-error-zero', pageErrors === 0);
  success = true;
} catch {
  // Don't serialize exceptions, HTTP bodies, DOM, filesystem paths or private metadata.
} finally {
  try { if (ctx) await ctx.close(); } catch { success = false; }
  try { if (browser) await browser.close(); } catch { success = false; }
  const receipt = {schema:'tianji-zero-context-v2', success, failed: success ? null : active,
    checks:checkIds.length, checkIds, statuses, aiStatuses, aiFalse, external, blocked, sockets,
    pageErrors, allowedPosts, positiveAttempts, refusalAttempts};
  if (configured) {
    try { fs.writeFileSync(path.join(out,'summary.json'), JSON.stringify(receipt), {flag:'wx',mode:0o600}); }
    catch { receipt.success = false; receipt.failed = 'output-write'; }
  }
  console.log(JSON.stringify(receipt));
  process.exitCode = receipt.success ? 0 : 1;
}
