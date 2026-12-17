import fs from 'node:fs';
import path from 'node:path';

const CORPUS_PATH = path.resolve('qa/reference-corpus/corpus.json');
const DIST_DIR = path.resolve('dist');
const REPORT_JSON = path.resolve('qa/reports/originality-baseline.json');
fs.mkdirSync(path.dirname(REPORT_JSON), { recursive: true });

function normalizeText(str) {
  return String(str || '')
    .replace(/[\s\u3000]+/g, '')
    .replace(/[，。！？、；：“”‘’（）()【】\[\]《》〈〉·—\-_:：,.!?;'"\/\\|]/g, '')
    .toLowerCase();
}

function buildPart9Section4Stripper() {
  const b1 = JSON.parse(fs.readFileSync('src/data/brands-1-10.json', 'utf8'));
  const b2 = JSON.parse(fs.readFileSync('src/data/brands-11-20.json', 'utf8'));
  const ssot = JSON.parse(fs.readFileSync('src/data/huanqiuti-ssot.json', 'utf8'));
  const tokens = new Set([
    '含推广链接通过链接注册可能为本站带来佣金',
    '202612',
    '123pps01huanqiutiaffcom',
    'codej5vbuvw0',
    'gscloudicu',
  ]);
  for (const pl of ssot.activePlans || []) {
    tokens.add(normalizeText(pl.name));
    tokens.add(normalizeText('¥' + pl.priceCny));
    if (pl.trafficGb) tokens.add(normalizeText(pl.trafficGb + 'GB'));
  }
  for (const b of [...b1, ...b2]) {
    tokens.add(normalizeText(b.name));
    if (b.officialUrl) tokens.add(normalizeText(b.officialUrl));
    if (b.affiliateUrl) tokens.add(normalizeText(b.affiliateUrl));
    if (b.lineType) tokens.add(normalizeText(b.lineType));
    for (const p of b.protocols || []) tokens.add(normalizeText(p));
    if (b.couponCode) tokens.add(normalizeText(b.couponCode));
    if (b.inviteCode) tokens.add(normalizeText(b.inviteCode));
    for (const pl of b.activePlans || []) {
      tokens.add(normalizeText(pl.name));
      tokens.add(normalizeText('¥' + pl.priceCny));
      if (pl.trafficGb) tokens.add(normalizeText(pl.trafficGb + 'GB'));
    }
  }
  const sorted = [...tokens].filter((t) => t.length >= 3).sort((a, b) => b.length - a.length);
  return (normStr) => {
    let out = normStr;
    for (const tok of sorted) {
      out = out.split(tok).join('');
    }
    return out;
  };
}

function getNgrams(normStr, n = 8) {
  const set = new Set();
  if (normStr.length < n) return set;
  for (let i = 0; i <= normStr.length - n; i++) set.add(normStr.slice(i, i + n));
  return set;
}

function stripHtml(html) {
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

function extractMain(html) {
  const m = html.match(/<main[\s\S]*?<\/main>/i);
  return m ? m[0] : html;
}

function walkHtml(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walkHtml(full));
    else if (e.name.endsWith('.html')) out.push(full);
  }
  return out;
}

function main() {
  const corpus = JSON.parse(fs.readFileSync(CORPUS_PATH, 'utf8'));
  const stripFacts = buildPart9Section4Stripper();

  const histRawNgrams = new Set();
  const histSubNgrams = new Set();
  const histTitles = new Set();
  const histParagraphs = new Set();
  const histFaqQs = new Set();

  for (const doc of corpus) {
    const tNorm = normalizeText((doc.title || '').split('|')[0].trim());
    if (tNorm) histTitles.add(tNorm);

    const pNorm = normalizeText(doc.plainText || '');
    for (const g of getNgrams(pNorm, 8)) histRawNgrams.add(g);
    for (const g of getNgrams(stripFacts(pNorm), 8)) histSubNgrams.add(g);

    for (const p of doc.paragraphs || []) {
      const np = normalizeText(p);
      if (np.length >= 30) histParagraphs.add(np);
    }
    for (const f of doc.faqs || []) {
      const nq = normalizeText(f.question);
      if (nq) histFaqQs.add(nq);
    }
  }

  const files = walkHtml(DIST_DIR).filter((f) => !f.endsWith('404.html') && !f.endsWith('search\\index.html') && !f.endsWith('search/index.html'));
  const pageResults = [];
  let totalRawGrams = 0;
  let totalRawOverlap = 0;
  let totalSubGrams = 0;
  let totalSubOverlap = 0;
  let exactTitleDupes = 0;
  let exactFaqDupes = 0;
  let exactParaDupes = 0;

  for (const file of files) {
    const rel = '/' + path.relative(DIST_DIR, file).replace(/\\/g, '/').replace(/index\.html$/, '');
    const html = fs.readFileSync(file, 'utf8');
    const title = ((html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '').split('|')[0].trim();
    const titleNorm = normalizeText(title);
    if (titleNorm && histTitles.has(titleNorm)) exactTitleDupes++;

    const mainHtml = extractMain(html);
    const plain = stripHtml(mainHtml);
    const normPlain = normalizeText(plain);
    const rawGrams = getNgrams(normPlain, 8);
    let rawHits = 0;
    for (const g of rawGrams) if (histRawNgrams.has(g)) rawHits++;

    const subNorm = stripFacts(normPlain);
    const subGrams = getNgrams(subNorm, 8);
    let subHits = 0;
    for (const g of subGrams) if (histSubNgrams.has(g)) subHits++;

    totalRawGrams += rawGrams.size;
    totalRawOverlap += rawHits;
    totalSubGrams += subGrams.size;
    totalSubOverlap += subHits;

    for (const m of mainHtml.matchAll(/<(p|li)[^>]*>([\s\S]*?)<\/\1>/gi)) {
      const np = normalizeText(stripHtml(m[2]));
      if (np.length >= 30 && histParagraphs.has(np)) exactParaDupes++;
    }

    for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        const parsed = JSON.parse(m[1]);
        if (parsed['@type'] === 'FAQPage' && Array.isArray(parsed.mainEntity)) {
          for (const q of parsed.mainEntity) {
            if (q?.name && histFaqQs.has(normalizeText(q.name))) exactFaqDupes++;
          }
        }
      } catch {
        // ignore
      }
    }

    const rawRate = rawGrams.size ? (rawHits / rawGrams.size) * 100 : 0;
    const subRate = subGrams.size ? (subHits / subGrams.size) * 100 : 0;
    pageResults.push({
      path: rel,
      raw8GramPct: Number(rawRate.toFixed(2)),
      substantive8GramPct: Number(subRate.toFixed(2)),
      rawGrams: rawGrams.size,
      subGrams: subGrams.size,
    });
  }

  const siteRawPct = totalRawGrams ? (totalRawOverlap / totalRawGrams) * 100 : 0;
  const siteSubPct = totalSubGrams ? (totalSubOverlap / totalSubGrams) * 100 : 0;
  const over5Pages = pageResults.filter((p) => p.substantive8GramPct > 5);

  const summary = {
    generatedAt: new Date().toISOString(),
    corpusDocsCount: corpus.length,
    checkedPagesCount: pageResults.length,
    siteRaw8GramPct: Number(siteRawPct.toFixed(2)),
    siteSubstantive8GramPct: Number(siteSubPct.toFixed(2)),
    pagesOver5Pct: over5Pages.length,
    exactTitleDupes,
    exactFaqDupes,
    exactParaDupes,
    topSubstantivePages: [...pageResults].sort((a, b) => b.substantive8GramPct - a.substantive8GramPct).slice(0, 10),
    allPages: pageResults,
  };

  fs.writeFileSync(REPORT_JSON, JSON.stringify(summary, null, 2));
  console.log(
    `Originality check vs ${corpus.length} historical pages (${pageResults.length} current pages): raw=${summary.siteRaw8GramPct}%, substantive=${summary.siteSubstantive8GramPct}%, over5%=${over5Pages.length}, exactTitleDupes=${exactTitleDupes}, exactFaqDupes=${exactFaqDupes}, exactParaDupes=${exactParaDupes}`
  );
  if (over5Pages.length > 0) {
    console.log('Pages >5% substantive:', over5Pages);
  }

  if (summary.siteSubstantive8GramPct > 5 || over5Pages.length > 0 || exactTitleDupes > 0 || exactFaqDupes > 0 || exactParaDupes > 0) {
    process.exit(1);
  }
}

main();
