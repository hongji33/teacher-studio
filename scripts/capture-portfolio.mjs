// Captures a screenshot of every app listed in portfolio.json.
// Usage: node capture-portfolio.mjs <portfolio.json> <output dir>
// Runs in the GitHub Pages workflow; a failed capture is skipped so the site still deploys.
import { readFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";

const [, , dataPath, outDir] = process.argv;
const data = JSON.parse(await readFile(dataPath, "utf8"));
const apps = (data.apps || []).filter((a) => a && /^[\w-]+$/.test(a.id) && /^https?:\/\//.test(a.url));
await mkdir(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const context = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 0.75,
  locale: "ko-KR",
  timezoneId: "Asia/Seoul",
});
let ok = 0;
const queue = [...apps];
async function worker() {
  for (let app = queue.shift(); app; app = queue.shift()) {
    const page = await context.newPage();
    page.on("dialog", (d) => d.dismiss().catch(() => {}));
    try {
      await page.goto(app.url, { waitUntil: "load", timeout: 30000 });
      await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(2500);
      await page.screenshot({ path: join(outDir, `${app.id}.jpg`), type: "jpeg", quality: 80 });
      ok++;
      console.log(`captured ${app.id}`);
    } catch (error) {
      console.log(`skipped ${app.id}: ${error instanceof Error ? error.message.split("\n")[0] : error}`);
    } finally {
      await page.close();
    }
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
await browser.close();
console.log(`${ok}/${apps.length} screenshots saved to ${outDir}`);
