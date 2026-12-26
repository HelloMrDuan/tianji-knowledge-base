/** Real browser screenshots and geometry for all 11 life + 7 professional,
 * plus home, dream lookup, history and favorites (22 total). No fake API data.
 * Run from web/visual-prototype with Vite running on loopback:
 *   UX_BASE_URL=http://127.0.0.1:4174 PROTOTYPE_CHROMIUM=/path/to/chromium \
 *     node scripts/ux_entry_audit.mjs /tmp/tianji-ux-evidence
 * Defaults: 4174, installed Playwright Chromium, night theme. Set UX_THEME=paper
 * for paper theme; do not point this tool at a production site. */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const url=new URL(process.env.UX_BASE_URL || "http://127.0.0.1:4174");
if(!["127.0.0.1","localhost","[::1]"].includes(url.hostname)) throw Error("Loopback preview only");
const output=process.argv[2] || "test-results/ux-entry-audit";
const theme=process.env.UX_THEME || "night";
if(!["night","paper"].includes(theme)) throw Error("Unknown theme");
fs.mkdirSync(output,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.PROTOTYPE_CHROMIUM||undefined,args:["--no-sandbox"]});
const routes=["/","/daily-structure","/weekly-structure","/monthly-structure","/yearly-structure","/romance-structure","/career-wealth-structure","/bazi-profile","/compatibility-structure","/dream-interpret","/ask","/life-overview","/dream-culture","/bazi","/liuyao","/qimen","/ziwei","/liuren","/yijing","/fengshui","/history","/favorites"];
const metrics=[];
try {
  const page=await browser.newPage();
  await page.addInitScript(t=>localStorage.setItem("tianji.theme",t),theme);
  for(const [width,height] of [[1440,1000],[390,844],[360,800]]) {
    await page.setViewportSize({width,height});
    for(const route of routes) {
      const errors=[];
      const captureError=e=>errors.push(e.message);
      page.on("pageerror",captureError);
      await page.goto(new URL(route,url).href);
      await page.locator("main h1").first().waitFor({timeout:10000});
      await page.screenshot({path:path.join(output,`${route.slice(1)||"home"}-${width}.png`),animations:"disabled",fullPage:true});
      const data=await page.evaluate(()=>{
        const visible=e=>e.offsetWidth>0&&e.offsetHeight>0;
        const nav=document.querySelector(".mobile-bottom-nav");
        return {
          heading:document.querySelector("main h1")?.innerText,
          overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
          firstFieldY:[...document.querySelectorAll("main input,main select,main textarea")].filter(visible)[0]?.getBoundingClientRect().top??null,
          submitButtons:[...document.querySelectorAll("main button[type=submit]")].filter(visible).map(e=>({text:e.innerText,y:e.getBoundingClientRect().top,height:e.getBoundingClientRect().height})),
          navTop:nav&&visible(nav)?nav.getBoundingClientRect().top:null,
          nav:[...document.querySelectorAll(".mobile-bottom-nav > *")].map(e=>({text:e.innerText,href:e.getAttribute("href"),active:e.classList.contains("active")})),
          headings:[...document.querySelectorAll("main h2")].map(e=>e.innerText),
        };
      });
      metrics.push({route,width,height,theme,errors,...data});
      page.off("pageerror",captureError);
    }
  }
} finally {await browser.close()}
fs.writeFileSync(path.join(output,"metrics.json"),JSON.stringify(metrics,null,2));
console.log(JSON.stringify({screenshots:metrics.length,overflow:metrics.filter(x=>x.overflow>1).length,pageErrors:metrics.reduce((sum,x)=>sum+x.errors.length,0),output}));
if(metrics.length!==66||metrics.some(x=>x.overflow>1||x.errors.length))process.exit(1);
