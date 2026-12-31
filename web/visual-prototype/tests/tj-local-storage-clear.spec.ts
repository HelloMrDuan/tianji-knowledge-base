import { test, expect } from "@playwright/test";

// TJ-029.2: the native localStorage.clear event has a null key, unlike
// individual removeItem calls. An open tab must not retain deleted profiles.
test("[local-only] native all-site-storage clear invalidates open profile and period forms", async ({ page, context }) => {
  await page.goto("/bazi-profile");
  await page.evaluate(() => {
    localStorage.setItem("tianji.profile.birth.v1", JSON.stringify({
      calendarType: "solar", year: 2000, month: 1, day: 7,
      isLeapMonth: false, time: "12:00", timeUnknown: false, region: "中国大陆",
    }));
    localStorage.setItem("tianji.scenario.target-year.v1", "2030");
  });
  const otherProfile = await context.newPage();
  const otherPeriod = await context.newPage();
  await otherProfile.goto("/bazi-profile");
  await otherPeriod.goto("/yearly-structure");
  const yearInput = otherProfile.locator(".birth-date-row select").first();
  const dateInput = otherPeriod.locator('input[type="date"]').first();
  await expect(yearInput).toHaveValue("2000");
  await expect(dateInput).toHaveValue("2000-01-07");

  // Real native StorageEvent from the same origin; no synthetic event or stub.
  await page.evaluate(() => localStorage.clear());

  await expect(yearInput).toHaveValue("", { timeout: 10_000 });
  await expect(dateInput).toHaveValue("", { timeout: 10_000 });
  for (const open of [otherProfile, otherPeriod]) {
    expect(await open.evaluate(() => [
      localStorage.getItem("tianji.profile.birth.v1"),
      localStorage.getItem("tianji.scenario.target-year.v1"),
    ])).toEqual([null, null]);
  }
});

test("[local-only] unrelated native sessionStorage.clear does not invalidate the local birth profile", async ({ page }) => {
  await page.goto("/bazi-profile");
  await page.evaluate(() => localStorage.setItem("tianji.profile.birth.v1", JSON.stringify({
    calendarType: "solar", year: 2000, month: 1, day: 7,
    isLeapMonth: false, time: "12:00", timeUnknown: false, region: "中国大陆",
  })));
  await page.reload();
  await expect(page.locator(".birth-date-row select").first()).toHaveValue("2000");
  let mainNavigations = 0;
  page.on("framenavigated", frame => { if (frame === page.mainFrame()) mainNavigations += 1; });
  const nativeEventConfirmed = await page.evaluate(() => new Promise<boolean>((resolve, reject) => {
    const iframe = document.createElement("iframe");
    iframe.hidden = true;
    document.body.appendChild(iframe);
    const timeout = setTimeout(() => reject(new Error("No native sessionStorage.clear event")), 2_000);
    window.addEventListener("storage", event => {
      if (event.key === null && event.storageArea === window.sessionStorage) {
        clearTimeout(timeout);
        resolve(true);
      }
    });
    iframe.contentWindow!.sessionStorage.setItem("sprint-test", "unrelated");
    iframe.contentWindow!.sessionStorage.clear();
  }));
  expect(nativeEventConfirmed).toBe(true);
  await expect(page.locator(".birth-date-row select").first()).toHaveValue("2000");
  expect(mainNavigations).toBe(0);
});
