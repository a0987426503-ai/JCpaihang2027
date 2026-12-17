import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve('qa/reference-corpus');
fs.mkdirSync(OUT_DIR, { recursive: true });

const SITES = [
  { name: 'jichangcc2027', dir: 'D:/公司赞助/jichangcc2027.click/dist', domain: 'https://jichangcc2027.click' },
  { name: 'tizijiasu2027', dir: 'D:/公司赞助/tizijiasu2027.top/dist', domain: 'https://tizijiasu2027.top' },
  { name: 'jichangjiasu2027', dir: 'D:/公司赞助/jichangjiasu2027.homes/dist', domain: 'https://jichangjiasu2027.homes' },
];

function walkHtml(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkHtml(full));
    else if (entry.name.endsWith('.html')) out.push(full);
  }
  return out;
}

function stripTags(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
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

function extractParagraphs(html) {
  const main = extractMain(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const out = [];
  for (const m of main.matchAll(/<(p|li|dd|blockquote)[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const t = stripTags(m[2]);
    if (t.length >= 20) out.push(t);
  }
  return [...new Set(out)];
}

function extractHeadings(html) {
  const main = extractMain(html);
  return [...main.matchAll(/<(h1|h2|h3)[^>]*>([\s\S]*?)<\/\1>/gi)]
    .map((m) => ({ tag: m[1].toLowerCase(), text: stripTags(m[2]) }))
    .filter((h) => h.text.length > 0);
}

function extractFaqsFromJsonLd(html) {
  const faqs = [];
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(m[1]);
      const items = Array.isArray(parsed) ? parsed : parsed['@graph'] ? parsed['@graph'] : [parsed];
      for (const item of items) {
        if (item?.['@type'] === 'FAQPage' && Array.isArray(item.mainEntity)) {
          for (const q of item.mainEntity) {
            if (q?.name && q?.acceptedAnswer?.text) {
              faqs.push({
                question: String(q.name).trim(),
                answer: stripTags(String(q.acceptedAnswer.text)),
              });
            }
          }
        }
      }
    } catch {
      // ignore
    }
  }
  return faqs;
}

function main() {
  const docs = [];
  const siteStats = {};

  for (const site of SITES) {
    const files = walkHtml(site.dir).filter((f) => !f.endsWith('404.html'));
    siteStats[site.name] = { domain: site.domain, pageCount: files.length, faqCount: 0 };

    for (const file of files) {
      const rel = path.relative(site.dir, file).replace(/\\/g, '/');
      const urlPath = '/' + rel.replace(/index\.html$/, '');
      const html = fs.readFileSync(file, 'utf8');
      const title = (html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1]?.trim() || '';
      const h1 = stripTags((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '');
      const headings = extractHeadings(html);
      const paragraphs = extractParagraphs(html);
      const faqs = extractFaqsFromJsonLd(html);
      const plainText = stripTags(extractMain(html));
      siteStats[site.name].faqCount += faqs.length;
      docs.push({
        site: site.name,
        domain: site.domain,
        path: urlPath,
        title,
        h1,
        headings,
        paragraphs,
        faqs,
        plainText,
      });
    }
  }

  fs.writeFileSync(path.join(OUT_DIR, 'corpus.json'), JSON.stringify(docs));
  fs.writeFileSync(
    path.join(OUT_DIR, 'summary.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), totalDocs: docs.length, sites: siteStats }, null, 2)
  );
  console.log('Reference corpus built:', JSON.stringify(siteStats));
}

main();
