import fs from 'node:fs';
import path from 'node:path';

const DIST_DIR = path.resolve('dist');
const REPORT_DIR = path.resolve('qa/reports');
fs.mkdirSync(REPORT_DIR, { recursive: true });
const REPORT_JSON = path.join(REPORT_DIR, 'qa-summary.json');

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

function stripTags(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function main() {
  const results = {
    generatedAt: new Date().toISOString(),
    checks: {},
    errors: [],
  };

  function record(name, pass, detail) {
    results.checks[name] = { pass, detail };
    if (!pass) results.errors.push(`[${name}] ${detail}`);
  }

  // 1. Ranking lock integrity
  const lock = JSON.parse(fs.readFileSync('src/data/rankings.lock.json', 'utf8'));
  const expected20 = new Set([
    '环球梯', '大佬云', '云界线', '神行加速', '榴莲云', '闪电鼠',
    '闪跃', '极连云', '光速云', '隐形人', '暮光加速', '灵动云',
    '光年梯', '飞V', '可信云', '浪网', '梯子云', '快狸', '边缘节点', '速界',
  ]);
  const rList = lock.rankings || [];
  const namesSet = new Set(rList.map((r) => r.name));
  const tier46Ok = rList.slice(3, 6).every((r) => ['神行加速', '榴莲云', '闪电鼠'].includes(r.name));
  const fixedOk =
    rList.length === 20 &&
    namesSet.size === 20 &&
    [...expected20].every((n) => namesSet.has(n)) &&
    rList[0]?.name === '环球梯' &&
    rList[1]?.name === '大佬云' &&
    rList[2]?.name === '云界线' &&
    tier46Ok &&
    rList[6]?.name === '闪跃' &&
    rList[7]?.name === '极连云' &&
    rList[8]?.name === '光速云';
  record('ranking_lock_integrity', fixedOk, fixedOk ? '20 brands locked accurately' : 'Ranking lock violated');

  // 2. Brands & Huanyuti SSOT integrity & 78 plans
  const b1 = JSON.parse(fs.readFileSync('src/data/brands-1-10.json', 'utf8'));
  const b2 = JSON.parse(fs.readFileSync('src/data/brands-11-20.json', 'utf8'));
  const brands = [...b1, ...b2];
  const ssot = JSON.parse(fs.readFileSync('src/data/huanqiuti-ssot.json', 'utf8'));
  const homeFaqs = JSON.parse(fs.readFileSync('src/data/home-faqs.json', 'utf8'));
  const centerFaqs = JSON.parse(fs.readFileSync('src/data/faq-center.json', 'utf8'));
  const plan = JSON.parse(fs.readFileSync('src/data/articles-plan.json', 'utf8'));
  const published = JSON.parse(fs.readFileSync('src/data/articles-published.json', 'utf8'));

  const totalBrandPlans = brands.reduce((s, b) => s + (b.activePlans || []).length, 0);
  const no15InPlans =
    !ssot.activePlans.some((p) => p.priceCny === 15) &&
    !brands.some((b) => (b.activePlans || []).some((p) => p.priceCny === 15));
  const ssotOk =
    ssot.activePlans.length === 10 &&
    ssot.sourceState.couponCode === 'HQ66' &&
    ssot.sourceState.affiliateUrl === 'https://123pps01.huanqiutiaff.com/#/?code=j5VBUvw0' &&
    ssot.sourceState.inviteCode === 'j5VBUvw0' &&
    ssot.sourceState.officialUrl === null &&
    ssot.summaryMetrics?.minMonthlyCny === 19 &&
    ssot.summaryMetrics?.minMonthlyTrafficGb === 110 &&
    ssot.summaryMetrics?.studentAnnualCny === 96;
  record('huanyuti_15_cny_redline_data', no15InPlans, 'Zero 15-CNY entries in activePlans');
  record(
    'huanyuti_ssot_integrity',
    ssotOk && totalBrandPlans === 78,
    `SSOT 10 plans (min ¥19/110GB, student ¥96/yr), total archive plans=${totalBrandPlans}`
  );

  // 3. FAQ quality (>=50 hanzi, uniqueness)
  const allFaqs = [
    ...brands.flatMap((b) => b.faqs.map((f) => ({ src: b.slug, ...f }))),
    ...published.flatMap((a) => a.faqs.map((f) => ({ src: `article:${a.slug}`, ...f }))),
    ...homeFaqs.map((f) => ({ src: 'home', ...f })),
    ...centerFaqs.map((f) => ({ src: 'faq-center', ...f })),
  ];
  const shortFaqs = allFaqs.filter((f) => (f.answer.match(/[\u4e00-\u9fff]/g) || []).length < 50);
  const qSet = new Set(allFaqs.map((f) => f.question.trim()));
  const brandMin10 = brands.every((b) => b.faqs.length === 10);
  const articleMin10 = published.every((a) => (a.faqs || []).length >= 10);
  record(
    'faq_source_quality',
    shortFaqs.length === 0 && brandMin10 && articleMin10 && qSet.size === allFaqs.length && homeFaqs.length >= 10 && centerFaqs.length >= 10,
    `Total FAQs=${allFaqs.length} (brands=${brands.reduce((s, b) => s + b.faqs.length, 0)}, articles=${published.reduce((s, a) => s + a.faqs.length, 0)}, home=${homeFaqs.length}, center=${centerFaqs.length}), uniqueQ=${qSet.size}, short(<50 hanzi)=${shortFaqs.length}`
  );

  // 4. 200-article plan & published batch integrity
  const expectedMin = Number(process.env.QA_EXPECTED_PUBLISHED || 20);
  const bCounts = [1, 2, 3, 4, 5, 6].map((n) => plan.filter((p) => p.batchNumber === n).length);
  const pubSlugs = new Set(published.map((a) => a.slug));
  const pubTitles = new Set(published.map((a) => a.title));
  const pubKws = new Set(published.map((a) => a.primaryKeyword));
  const sectionsOk = published.every((a) => Array.isArray(a.sections) && a.sections.length >= 3);
  const planOk =
    plan.length === 200 &&
    bCounts.join(',') === '20,20,40,40,40,40' &&
    new Set(plan.map((p) => p.slug)).size === 200 &&
    new Set(plan.map((p) => p.title)).size === 200 &&
    new Set(plan.map((p) => p.primaryKeyword)).size === 200 &&
    published.length >= expectedMin &&
    pubSlugs.size === published.length &&
    pubTitles.size === published.length &&
    pubKws.size === published.length &&
    sectionsOk;
  record(
    'article_plan_and_batch_integrity',
    planOk,
    `Planned=${plan.length} [${bCounts.join(',')}], Published=${published.length} (minExpected=${expectedMin}), uniqueSlugs=${pubSlugs.size}, uniqueTitles=${pubTitles.size}, uniqueKw=${pubKws.size}, sections>=3=${sectionsOk}`
  );

  // 5. Built dist/ verification
  const distExists = fs.existsSync(DIST_DIR);
  record('dist_exists', distExists, distExists ? 'dist/ exists' : 'dist/ missing');
  if (!distExists) {
    fs.writeFileSync(REPORT_JSON, JSON.stringify(results, null, 2));
    process.exit(1);
  }

  const allFiles = walkFiles(DIST_DIR);
  const htmlFiles = allFiles.filter((f) => f.endsWith('.html'));

  // Machine endpoints
  const requiredEndpoints = [
    'robots.txt',
    'sitemap-index.xml',
    'sitemap-0.xml',
    'rss.xml',
    'llms.txt',
    'llms-full.txt',
    '404.html',
    'pagefind/pagefind.js',
  ];
  const missingEndpoints = requiredEndpoints.filter((ep) => !fs.existsSync(path.join(DIST_DIR, ep)));
  record(
    'machine_endpoints',
    missingEndpoints.length === 0,
    missingEndpoints.length === 0 ? 'All 8 machine & search endpoints generated' : `Missing: ${missingEndpoints.join(', ')}`
  );

  // Scan every HTML file in dist/
  const footerCountViolations = [];
  const rssSitemapFrontendViolations = [];
  const telegramViolations = [];
  const bannedPhrasesViolations = [];
  const leakViolations = [];
  const ban15Violations = [];
  const canonicalViolations = [];
  const faqParityViolations = [];
  const brokenLinks = [];

  const bannedPhrases = [
    '待核实',
    '尚未核实',
    '资料缺失',
    '证据不足',
    '未知',
    '不确定',
    '尚未确认',
    '信息不完整',
    '无法确认',
    '待验证',
    '内部审核中',
  ];

  const routeSet = new Set(
    htmlFiles.map((f) => {
      const rel = path.relative(DIST_DIR, f).replace(/\\/g, '/');
      if (rel === '404.html') return '/404.html';
      return '/' + rel.replace(/index\.html$/, '');
    })
  );

  for (const file of htmlFiles) {
    const rel = path.relative(DIST_DIR, file).replace(/\\/g, '/');
    const html = fs.readFileSync(file, 'utf8');

    // Canonical check
    const canonMatch = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i);
    if (!canonMatch || !canonMatch[1].startsWith('https://jichangpaihang2027.blog/')) {
      canonicalViolations.push(rel);
    }

    // Footer >= 7 sections
    const footerMatch = html.match(/<footer[\s\S]*?<\/footer>/i);
    const footerHtml = footerMatch ? footerMatch[0] : '';
    const secCount = (footerHtml.match(/<section[^>]+class=["'][^"']*jph-footer-sec/gi) || []).length;
    if (secCount < 7) {
      footerCountViolations.push(`${rel} (sections=${secCount})`);
    }

    // Zero RSS / Sitemap in user-visible frontend (any HTML)
    const visibleNoHead = stripTags(html.replace(/<head[\s\S]*?<\/head>/i, ''));
    if (
      /(\brss\b|rss订阅|rss\s*feed|\bsitemap\b|网站地图|站点地图)/i.test(visibleNoHead) ||
      /href=["'][^"']*(rss\.xml|sitemap[^"']*\.xml)["']/i.test(html.replace(/<head[\s\S]*?<\/head>/i, ''))
    ) {
      rssSitemapFrontendViolations.push(rel);
    }

    // Zero Telegram / @ace668811
    if (/(@ace668811|t\.me\/|telegram)/i.test(visibleNoHead) || /t\.me\//i.test(html)) {
      telegramViolations.push(rel);
    }

    // Banned audit phrases
    for (const bp of bannedPhrases) {
      if (visibleNoHead.includes(bp)) {
        bannedPhrasesViolations.push(`${rel}: ${bp}`);
      }
    }

    // Ban 15-CNY Huanyuti residue
    if (
      rel === 'huanqiuti/index.html' ||
      rel === 'brands/huanqiuti/index.html' ||
      rel === 'index.html' ||
      rel.startsWith('articles/')
    ) {
      if (/(15\s*元|¥\s*15\b|15CNY)/i.test(visibleNoHead)) {
        ban15Violations.push(rel);
      }
    }

    // Sensitive leaks / historical domain leaks
    if (/(jichangcc2027\.click|tizijiasu2027\.top|jichangjiasu2027\.homes|localhost|D:\\|C:\\)/i.test(html)) {
      leakViolations.push(rel);
    }

    // FAQ DOM vs JSON-LD 1:1 parity
    const domFaqCount = (html.match(/class=["'][^"']*jph-faq-item/g) || []).length;
    let jsonLdFaqCount = 0;
    for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        const parsed = JSON.parse(m[1]);
        if (parsed['@type'] === 'FAQPage' && Array.isArray(parsed.mainEntity)) {
          jsonLdFaqCount += parsed.mainEntity.length;
        }
      } catch {
        // ignore
      }
    }
    if (domFaqCount !== jsonLdFaqCount) {
      faqParityViolations.push(`${rel}: dom=${domFaqCount} jsonld=${jsonLdFaqCount}`);
    }

    // Internal link integrity
    for (const m of html.matchAll(/href=["'](\/[^"'#?]*)/gi)) {
      const target = m[1];
      if (target.startsWith('/_astro/') || target.startsWith('/pagefind/') || target === '/favicon.svg') continue;
      const normTarget = target === '/' || target.endsWith('/') || target.endsWith('.html') ? target : `${target}/`;
      if (!routeSet.has(normTarget)) {
        brokenLinks.push(`${rel} -> ${target}`);
      }
    }
  }

  record('footer_7_sections', footerCountViolations.length === 0, footerCountViolations.length ? footerCountViolations.join('; ') : `All ${htmlFiles.length} pages have >=7 footer sections`);
  record('frontend_zero_rss_sitemap', rssSitemapFrontendViolations.length === 0, rssSitemapFrontendViolations.length ? rssSitemapFrontendViolations.join('; ') : `0 RSS/Sitemap frontend hits across ${htmlFiles.length} pages`);
  record('frontend_zero_telegram', telegramViolations.length === 0, telegramViolations.length ? telegramViolations.join('; ') : `0 Telegram/@ace668811 hits across ${htmlFiles.length} pages`);
  record('positive_copy_zero_banned', bannedPhrasesViolations.length === 0, bannedPhrasesViolations.length ? bannedPhrasesViolations.join('; ') : '0 banned audit phrases');
  record('huanyuti_15_cny_redline_dist', ban15Violations.length === 0, ban15Violations.length ? ban15Violations.join('; ') : '0 15-CNY hits on Huanyuti/home HTML');
  record('dist_zero_leaks', leakViolations.length === 0, leakViolations.length ? leakViolations.join('; ') : '0 local path / historical domain leaks');
  record('canonical_all_pages', canonicalViolations.length === 0, canonicalViolations.length ? canonicalViolations.join('; ') : `All ${htmlFiles.length} pages have valid canonical`);
  record('faq_dom_jsonld_parity', faqParityViolations.length === 0, faqParityViolations.length ? faqParityViolations.join('; ') : `100% DOM vs FAQPage JSON-LD parity across ${htmlFiles.length} pages`);
  record('zero_broken_internal_links', brokenLinks.length === 0, brokenLinks.length ? brokenLinks.slice(0, 10).join('; ') : '0 broken internal links');

  // 6. Bing Sitemap 100% Bidirectional Set Parity
  const indexableUrls = new Set(
    [...routeSet]
      .filter((r) => r !== '/search/' && r !== '/404.html')
      .map((r) => `https://jichangpaihang2027.blog${r}`)
  );
  const sitemapXml = fs.readFileSync(path.join(DIST_DIR, 'sitemap-0.xml'), 'utf8');
  const sitemapLocs = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const sitemapSet = new Set(sitemapLocs);
  const missingInSitemap = [...indexableUrls].filter((u) => !sitemapSet.has(u));
  const extraInSitemap = [...sitemapSet].filter((u) => !indexableUrls.has(u));
  const sitemapOk =
    missingInSitemap.length === 0 &&
    extraInSitemap.length === 0 &&
    sitemapLocs.length === sitemapSet.size;
  record(
    'bing_sitemap_parity',
    sitemapOk,
    `indexable=${indexableUrls.size}, sitemap=${sitemapSet.size}, dupes=${sitemapLocs.length - sitemapSet.size}, missing=${missingInSitemap.length}, extra=${extraInSitemap.length}`
  );

  // 7. Historical 3-site affiliate URL check on 20 brands
  const allBrands = [...b1, ...b2];
  const affChecks = allBrands.every((b) => b.affiliateUrl.includes(b.inviteCode) && b.affiliateUrl.startsWith('https://'));
  record('affiliate_params_preserved', affChecks, `All ${allBrands.length} brands preserve exact HTTPS affiliateUrl + inviteCode`);

  fs.writeFileSync(REPORT_JSON, JSON.stringify(results, null, 2));

  console.log('\n=== QA SUMMARY ===');
  for (const [k, v] of Object.entries(results.checks)) {
    console.log(`${v.pass ? '[PASS]' : '[FAIL]'} ${k}: ${v.detail}`);
  }

  if (results.errors.length > 0) {
    console.error('\nFailed checks:', results.errors);
    process.exit(1);
  }
}

main();
