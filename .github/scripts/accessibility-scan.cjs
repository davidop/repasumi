const { chromium } = require('playwright');
const { AxeBuilder } = require('@axe-core/playwright');
const fs = require('node:fs');
(async () => {
  const report = { scope: 'Local initial page only; external network blocked; not a conformity assessment', commit: process.env.GITHUB_SHA || null, pages: [] };
  let browser;
  try {
    browser = await chromium.launch();
    for (const path of process.argv.slice(2)) {
      const context = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block' });
      let blocked = 0;
      const errors = [];
      await context.route('**/*', route => {
        if (new URL(route.request().url()).origin === 'http://127.0.0.1:8765') return route.continue();
        blocked++; return route.abort();
      });
      const page = await context.newPage();
      page.on('pageerror', () => errors.push('page script error'));
      try {
        const response = await page.goto('http://127.0.0.1:8765/' + path, { waitUntil: 'domcontentloaded', timeout: 30000 });
        if (!response || !response.ok()) throw new Error('HTTP page unavailable');
        const result = await new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
        report.pages.push({path, blockedExternalRequests: blocked, pageErrors: errors.length, axeVersion: result.testEngine.version, violations: result.violations.map(v => ({id:v.id,impact:v.impact,help:v.help,helpUrl:v.helpUrl,affectedNodes:v.nodes.length})), incomplete: result.incomplete.map(v => ({id:v.id,affectedNodes:v.nodes.length})), passes: result.passes.length});
      } catch (e) { report.pages.push({path, error: 'Page or scanner failed; no result for this route'}); process.exitCode = 1; }
      finally { await context.close(); }
    }
  } catch (e) { report.error = 'Browser setup failed'; process.exitCode = 1; }
  finally { if (browser) await browser.close(); fs.writeFileSync('accessibility-results.json', JSON.stringify(report,null,2)); console.log(JSON.stringify(report,null,2)); }
})();
