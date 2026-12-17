import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { chromium } from 'playwright-core';

const DIST_DIR = path.resolve('dist');
const REPORT_JSON = path.resolve('qa/reports/browser-qa.json');
fs.mkdirSync(path.dirname(REPORT_JSON), { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.pf_meta': 'application/octet-stream',
  '.pf_fragment': 'application/octet-stream',
  '.pf_index': 'application/octet-stream',
  '.pagefind': 'application/octet-stream',
  '.wasm': 'application/wasm',
};

function findChromePath() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function walkRoutes(dir) {
  const routes = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) routes.push(...walkRoutes(full));
    else if (e.name === 'index.html') {
      const rel = path.relative(DIST_DIR, full).replace(/\\/g, '/');
      routes.push('/' + rel.replace(/index\.html$/, ''));
    }
  }
  return routes.sort();
}

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let filePath = path.join(DIST_DIR, urlPath);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      } else if (!fs.existsSync(filePath) && fs.existsSync(filePath + '.html')) {
        filePath += '.html';
      }
      if (!fs.existsSync(filePath)) {
        res.statusCode = 404;
        res.end('Not Found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function main() {
  const chromePath = findChromePath();
  if (!chromePath) throw new Error('Chrome/Edge executable not found');

  const routes = walkRoutes(DIST_DIR);
  const { server, baseUrl } = await startStaticServer();
  const browser = await chromium.launch({ executablePath: chromePath, headless: true });

  const viewports = [
    { name: 'desktop_1440', width: 1440, height: 900 },
    { name: 'mobile_390', width: 390, height: 844 },
    { name: 'narrow_320', width: 320, height: 640 },
  ];

  const failures = [];
  const interactiveChecks = [];

  try {
    for (const vp of viewports) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await context.newPage();

      for (const route of routes) {
        const consoleErrors = [];
        const pageErrors = [];
        const onConsole = (msg) => {
          if (msg.type() === 'error') consoleErrors.push(msg.text());
        };
        const onPageErr = (err) => pageErrors.push(err.message);
        page.on('console', onConsole);
        page.on('pageerror', onPageErr);

        await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });

        const metrics = await page.evaluate(() => {
          const doc = document.documentElement;
          const footerSecs = document.querySelectorAll('footer .jph-footer-sec').length;
          return {
            scrollWidth: doc.scrollWidth,
            clientWidth: doc.clientWidth,
            overflowPx: doc.scrollWidth - doc.clientWidth,
            footerSecs,
            title: document.title,
          };
        });

        page.off('console', onConsole);
        page.off('pageerror', onPageErr);

        if (metrics.overflowPx > 0 || consoleErrors.length > 0 || pageErrors.length > 0 || metrics.footerSecs < 7) {
          failures.push({
            viewport: vp.name,
            route,
            overflowPx: metrics.overflowPx,
            footerSecs: metrics.footerSecs,
            consoleErrors,
            pageErrors,
          });
        }
      }
      await context.close();
    }

    // Interactive checks on desktop & mobile
    const dCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const dPage = await dCtx.newPage();

    // 1. /huanqiuti/ tabs
    await dPage.goto(`${baseUrl}/huanqiuti/`, { waitUntil: 'networkidle' });
    await dPage.click('button[data-cycle="monthly"]');
    const visibleMonthly = await dPage.locator('#hqt-ssot-table tbody tr:not([hidden])').count();
    interactiveChecks.push({ name: 'huanqiuti_monthly_tab', pass: visibleMonthly === 5, detail: `visibleMonthly=${visibleMonthly}` });

    // 2. /bangdan/ filter
    await dPage.goto(`${baseUrl}/bangdan/`, { waitUntil: 'networkidle' });
    await dPage.selectOption('#f-protocol', 'Trojan');
    const trojanCount = await dPage.locator('#jph-rank-list .jph-rank-item:not([hidden])').count();
    interactiveChecks.push({ name: 'bangdan_trojan_filter', pass: trojanCount === 3, detail: `trojanBrands=${trojanCount}` });

    // 3. /compare/ switcher & calculator
    await dPage.goto(`${baseUrl}/compare/`, { waitUntil: 'networkidle' });
    await dPage.selectOption('#cmp-b', 'sujie');
    const thB = await dPage.locator('#cmp-th-b').textContent();
    await dPage.selectOption('#calc-cycle', 'onetime');
    const onetimeCount = await dPage.locator('#calc-table tbody tr:not([hidden])').count();
    interactiveChecks.push({
      name: 'compare_dual_and_calc',
      pass: thB?.includes('速界') && onetimeCount > 0,
      detail: `thB=${thB}, onetimePlans=${onetimeCount}`,
    });

    // 4. /brands/huanqiuti/ copy button
    await dPage.goto(`${baseUrl}/brands/huanqiuti/`, { waitUntil: 'networkidle' });
    await dPage.click('.jph-copy-btn[data-copy-text="HQ66"]');
    await dPage.waitForFunction(() => {
      const b = document.querySelector('.jph-copy-btn[data-copy-text="HQ66"]');
      const t = b ? b.textContent || '' : '';
      return t.includes('已复制') || t.includes('请手动复制');
    }, { timeout: 3000 });
    const btnText = await dPage.locator('.jph-copy-btn[data-copy-text="HQ66"]').textContent();
    interactiveChecks.push({
      name: 'coupon_copy_feedback',
      pass: Boolean(btnText && (btnText.includes('已复制') || btnText.includes('请手动复制'))),
      detail: `btnText=${btnText}`,
    });

    // 5. /search/ Pagefind search
    await dPage.goto(`${baseUrl}/search/`, { waitUntil: 'networkidle' });
    await dPage.fill('#jph-search-input', '环球梯');
    await dPage.click('#jph-search-form button[type="submit"]');
    await dPage.waitForTimeout(800);
    const searchStatus = await dPage.locator('#jph-search-status').textContent();
    interactiveChecks.push({
      name: 'pagefind_search',
      pass: Boolean(searchStatus && searchStatus.includes('共命中')),
      detail: searchStatus || '',
    });

    // 6. Mobile 320px drawer toggle
    const mCtx = await browser.newContext({ viewport: { width: 320, height: 640 } });
    const mPage = await mCtx.newPage();
    await mPage.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
    await mPage.click('#jph-menu-toggle');
    const drawerOpen = await mPage.evaluate(() => !document.getElementById('jph-mobile-drawer')?.hidden);
    await mPage.click('#jph-drawer-close');
    const drawerClosed = await mPage.evaluate(() => Boolean(document.getElementById('jph-mobile-drawer')?.hidden));
    interactiveChecks.push({
      name: 'mobile_320_drawer_toggle',
      pass: drawerOpen && drawerClosed,
      detail: `open=${drawerOpen}, closed=${drawerClosed}`,
    });

    await mCtx.close();
    await dCtx.close();
  } finally {
    await browser.close();
    server.close();
  }

  const failedInteractive = interactiveChecks.filter((c) => !c.pass);
  const summary = {
    generatedAt: new Date().toISOString(),
    routesTested: routes.length,
    viewportsTested: viewports.map((v) => v.name),
    totalMatrixChecks: routes.length * viewports.length,
    viewportFailures: failures,
    interactiveChecks,
  };
  fs.writeFileSync(REPORT_JSON, JSON.stringify(summary, null, 2));

  console.log(`\nBrowser QA: ${routes.length} routes x ${viewports.length} viewports = ${routes.length * viewports.length} checks, viewportFailures=${failures.length}`);
  for (const ic of interactiveChecks) {
    console.log(`${ic.pass ? '[PASS]' : '[FAIL]'} ${ic.name}: ${ic.detail}`);
  }
  if (failures.length > 0 || failedInteractive.length > 0) {
    console.error('Browser QA failures:', JSON.stringify(failures, null, 2));
    process.exit(1);
  }
}

main();
