import fs from 'node:fs';
import path from 'node:path';

const CORPUS_PATH = path.resolve('qa/reference-corpus/corpus.json');
const DIST_DIR = path.resolve('dist');
const OUT_JSON = path.resolve('qa/reports/originality-deep.json');
fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });

function normalizeText(str) {
  return String(str || '')
    .replace(/[\s\u3000]+/g, '')
    .replace(/[，。！？、；：“”‘’（）()【】\[\]《》〈〉·—\-_:：,.!?;'"\/\\|]/g, '')
    .toLowerCase();
}

function toBigramSet(normStr) {
  const s = new Set();
  for (let i = 0; i <= normStr.length - 2; i++) s.add(normStr.slice(i, i + 2));
  return s;
}

function dice(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  for (const x of small) if (big.has(x)) inter++;
  return (2 * inter) / (a.size + b.size);
}

function jaccard(a, b) {
  if (!a.size && !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

function getCharNgrams(str, n = 2) {
  const counts = new Map();
  for (let i = 0; i <= str.length - n; i++) {
    const g = str.slice(i, i + n);
    counts.set(g, (counts.get(g) || 0) + 1);
  }
  return counts;
}

function buildTfIdfVectorizer(docsText) {
  const df = new Map();
  for (const txt of docsText) {
    const seen = new Set();
    for (const k of getCharNgrams(txt, 2).keys()) seen.add(k);
    for (const k of getCharNgrams(txt, 3).keys()) seen.add('3:' + k);
    for (const k of seen) df.set(k, (df.get(k) || 0) + 1);
  }
  const N = Math.max(docsText.length, 1);
  const idf = new Map();
  for (const [k, d] of df) idf.set(k, Math.log((N + 1) / (d + 1)) + 1);

  return function vectorize(txt) {
    const g2 = getCharNgrams(txt, 2);
    const g3 = getCharNgrams(txt, 3);
    const combined = new Map(g2);
    for (const [k, v] of g3) combined.set('3:' + k, v);
    const vec = new Map();
    let normSq = 0;
    for (const [k, tf] of combined) {
      const w = (1 + Math.log(tf)) * (idf.get(k) || 1);
      vec.set(k, w);
      normSq += w * w;
    }
    return { vec, norm: Math.sqrt(normSq) || 1 };
  };
}

function cosineSim(va, vb) {
  let dot = 0;
  const [small, big] = va.vec.size <= vb.vec.size ? [va.vec, vb.vec] : [vb.vec, va.vec];
  for (const [k, w] of small) {
    const bw = big.get(k);
    if (bw) dot += w * bw;
  }
  return dot / (va.norm * vb.norm);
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

function extractMain(html) {
  const m = html.match(/<main[\s\S]*?<\/main>/i);
  return m ? m[0] : html;
}

function extractHeadings(mainHtml) {
  return [...mainHtml.matchAll(/<(h1|h2|h3)[^>]*>([\s\S]*?)<\/\1>/gi)]
    .map((m) => normalizeText(stripTags(m[2])))
    .filter((t) => t.length >= 4);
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
  const rankingsLock = JSON.parse(fs.readFileSync('src/data/rankings.lock.json', 'utf8'));
  const brandNames = rankingsLock.rankings.map((b) => b.name).sort((a, b) => b.length - a.length);
  const brandRegex = new RegExp(brandNames.join('|'), 'g');

  function stripSwappable(str) {
    return normalizeText(
      String(str || '')
        .replace(brandRegex, '<B>')
        .replace(/202[4-9]/g, '<Y>')
        .replace(/[a-z0-9-]+\.(click|top|homes|blog|mom|com)/gi, '<D>')
        .replace(/梯子|机场/g, '<S>')
    );
  }

  const histPlainTexts = corpus.map((d) => normalizeText(d.plainText || ''));
  const vectorize = buildTfIdfVectorizer(histPlainTexts);
  const histVectors = histPlainTexts.map((t) => vectorize(t));

  const histTitles = corpus.map((d) => ({
    site: d.site,
    raw: (d.title || '').split('|')[0].trim(),
    set: toBigramSet(normalizeText((d.title || '').split('|')[0].trim())),
  }));

  const histParagraphs = [];
  const histFaqQs = [];
  const histFaqAs = [];
  const histHeadingSets = [];
  for (const d of corpus) {
    const hSet = new Set((d.headings || []).map((h) => normalizeText(h.text || h)).filter((t) => t.length >= 4));
    if (hSet.size >= 3) histHeadingSets.push({ site: d.site, path: d.path, set: hSet });

    for (const p of d.paragraphs || []) {
      const np = normalizeText(p);
      if (np.length >= 35) {
        histParagraphs.push({ site: d.site, path: d.path, set: toBigramSet(np), swapSet: toBigramSet(stripSwappable(p)) });
      }
    }
    for (const f of d.faqs || []) {
      const nq = normalizeText(f.question);
      const na = normalizeText(f.answer);
      if (nq.length >= 8) histFaqQs.push({ site: d.site, raw: f.question, set: toBigramSet(nq) });
      if (na.length >= 40) histFaqAs.push({ site: d.site, raw: f.answer, set: toBigramSet(na) });
    }
  }

  const files = walkHtml(DIST_DIR).filter(
    (f) => !f.endsWith('404.html') && !f.endsWith('search\\index.html') && !f.endsWith('search/index.html')
  );
  const alerts = {
    titleHighDice: [],
    paragraphHighDice: [],
    swappableParaHighDice: [],
    faqQHighDice: [],
    faqAHighDice: [],
    headingStructHighJaccard: [],
    tfidfHighCosine: [],
    intraArticleOverlap: [],
    intraConclusionHomogeneity: [],
    intraFaqSemantic: [],
  };

  let maxCrossTfIdf = 0;
  for (const file of files) {
    const rel = '/' + path.relative(DIST_DIR, file).replace(/\\/g, '/').replace(/index\.html$/, '');
    const html = fs.readFileSync(file, 'utf8');
    const titleRaw = ((html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '').split('|')[0].trim();
    const titleSet = toBigramSet(normalizeText(titleRaw));
    for (const ht of histTitles) {
      const d = dice(titleSet, ht.set);
      if (d >= 0.78) alerts.titleHighDice.push({ path: rel, titleRaw, matchedSite: ht.site, matched: ht.raw, dice: Number(d.toFixed(3)) });
    }

    const mainHtml = extractMain(html);
    const plainNorm = normalizeText(stripTags(mainHtml));
    const curVec = vectorize(plainNorm);
    for (let i = 0; i < histVectors.length; i++) {
      const sim = cosineSim(curVec, histVectors[i]);
      if (sim > maxCrossTfIdf) maxCrossTfIdf = sim;
      if (sim >= 0.78) {
        alerts.tfidfHighCosine.push({ path: rel, matchedSite: corpus[i].site, matchedPath: corpus[i].path, cosine: Number(sim.toFixed(3)) });
        break;
      }
    }

    const curHSet = new Set(extractHeadings(mainHtml));
    if (curHSet.size >= 3) {
      for (const hh of histHeadingSets) {
        const j = jaccard(curHSet, hh.set);
        if (j >= 0.75) {
          alerts.headingStructHighJaccard.push({ path: rel, matchedSite: hh.site, matchedPath: hh.path, jaccard: Number(j.toFixed(3)) });
          break;
        }
      }
    }

    for (const m of mainHtml.matchAll(/<(p|li)[^>]*>([\s\S]*?)<\/\1>/gi)) {
      const pTxt = stripTags(m[2]);
      const np = normalizeText(pTxt);
      if (np.length < 35) continue;
      const pSet = toBigramSet(np);
      const sSet = toBigramSet(stripSwappable(pTxt));
      for (const hp of histParagraphs) {
        const d1 = dice(pSet, hp.set);
        if (d1 >= 0.78) {
          alerts.paragraphHighDice.push({ path: rel, snippet: pTxt.slice(0, 50), matchedSite: hp.site, dice: Number(d1.toFixed(3)) });
          break;
        }
        const d2 = dice(sSet, hp.swapSet);
        if (d2 >= 0.80) {
          alerts.swappableParaHighDice.push({ path: rel, snippet: pTxt.slice(0, 50), matchedSite: hp.site, dice: Number(d2.toFixed(3)) });
          break;
        }
      }
    }

    for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        const parsed = JSON.parse(m[1]);
        if (parsed['@type'] === 'FAQPage' && Array.isArray(parsed.mainEntity)) {
          for (const q of parsed.mainEntity) {
            const qSet = toBigramSet(normalizeText(q.name));
            const aSet = toBigramSet(normalizeText(q.acceptedAnswer.text));
            for (const hq of histFaqQs) {
              const dq = dice(qSet, hq.set);
              if (dq >= 0.78) {
                alerts.faqQHighDice.push({ path: rel, q: q.name, matchedSite: hq.site, matched: hq.raw, dice: Number(dq.toFixed(3)) });
                break;
              }
            }
            for (const ha of histFaqAs) {
              const da = dice(aSet, ha.set);
              if (da >= 0.78) {
                alerts.faqAHighDice.push({ path: rel, q: q.name, matchedSite: ha.site, dice: Number(da.toFixed(3)) });
                break;
              }
            }
          }
        }
      } catch {
        // ignore
      }
    }
  }

  // Intra-site checks across all published articles (TF-IDF, H1-H3, swappable paragraphs, conclusion/answerFirst, FAQs)
  const published = JSON.parse(fs.readFileSync('src/data/articles-published.json', 'utf8'));
  const artTexts = published.map((a) => normalizeText([a.answerFirst, ...a.sections.flatMap((s) => [s.heading, ...s.paragraphs])].join('')));
  const artVecFn = buildTfIdfVectorizer(artTexts.length ? artTexts : ['']);
  const artVecs = artTexts.map((t) => artVecFn(t));
  const artConcl = published.map((a) => toBigramSet(stripSwappable(a.answerFirst)));
  const artHeadings = published.map((a) => new Set(a.sections.map((s) => stripSwappable(s.heading))));

  let maxIntraTfIdf = 0;
  for (let i = 0; i < published.length; i++) {
    for (let j = i + 1; j < published.length; j++) {
      const cos = cosineSim(artVecs[i], artVecs[j]);
      if (cos > maxIntraTfIdf) maxIntraTfIdf = cos;
      if (cos >= 0.78) {
        alerts.intraArticleOverlap.push({ a: published[i].slug, b: published[j].slug, cosine: Number(cos.toFixed(3)) });
      }
      const cd = dice(artConcl[i], artConcl[j]);
      if (cd >= 0.78) {
        alerts.intraConclusionHomogeneity.push({ a: published[i].slug, b: published[j].slug, dice: Number(cd.toFixed(3)) });
      }
      const hj = jaccard(artHeadings[i], artHeadings[j]);
      if (hj >= 0.75) {
        alerts.intraArticleOverlap.push({ a: published[i].slug, b: published[j].slug, headingJaccard: Number(hj.toFixed(3)) });
      }
    }
  }

  // Intra-site FAQ Q/A semantic similarity across all published articles
  const artFaqs = published.flatMap((a) =>
    a.faqs.map((f) => ({
      slug: a.slug,
      q: f.question,
      qSet: toBigramSet(stripSwappable(f.question)),
      aSet: toBigramSet(stripSwappable(f.answer)),
    }))
  );
  for (let i = 0; i < artFaqs.length; i++) {
    for (let j = i + 1; j < artFaqs.length; j++) {
      if (artFaqs[i].slug === artFaqs[j].slug) continue;
      const dq = dice(artFaqs[i].qSet, artFaqs[j].qSet);
      const da = dice(artFaqs[i].aSet, artFaqs[j].aSet);
      if (dq >= 0.80 || da >= 0.80) {
        alerts.intraFaqSemantic.push({
          aSlug: artFaqs[i].slug,
          bSlug: artFaqs[j].slug,
          qA: artFaqs[i].q,
          qB: artFaqs[j].q,
          qDice: Number(dq.toFixed(3)),
          aDice: Number(da.toFixed(3)),
        });
      }
    }
  }

  const totalAlerts = Object.values(alerts).reduce((s, arr) => s + arr.length, 0);
  const report = {
    generatedAt: new Date().toISOString(),
    checkedPages: files.length,
    publishedArticlesChecked: published.length,
    maxCrossTfIdf: Number(maxCrossTfIdf.toFixed(3)),
    maxIntraTfIdf: Number(maxIntraTfIdf.toFixed(3)),
    totalAlerts,
    alerts,
  };
  fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2));
  console.log(
    `Deep originality check across ${files.length} pages vs ${corpus.length} historical docs + ${published.length} intra-articles: totalAlerts=${totalAlerts}, maxCrossTfIdf=${report.maxCrossTfIdf}, maxIntraTfIdf=${report.maxIntraTfIdf}`
  );
  if (totalAlerts > 0) {
    console.log(JSON.stringify(alerts, null, 2));
    process.exit(1);
  }
}

main();
