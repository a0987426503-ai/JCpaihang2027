import fs from 'node:fs';
import path from 'node:path';

const SHARD_DIR = path.resolve('src/data/batches');
const PUB_PATH = path.resolve('src/data/articles-published.json');
const PLAN_PATH = path.resolve('src/data/articles-plan.json');

const BANNED = [
  '待核实', '尚未核实', '资料缺失', '证据不足', '未知', '不确定',
  '尚未确认', '信息不完整', '无法确认', '待验证', '内部审核中',
  'RSS', 'Sitemap', '网站地图', '站点地图', '@ace668811', 't.me/', 'telegram',
];

function hanziCount(s) {
  return (String(s || '').match(/[\u4e00-\u9fff]/g) || []).length;
}

function main() {
  const b1 = JSON.parse(fs.readFileSync('src/data/brands-1-10.json', 'utf8'));
  const b2 = JSON.parse(fs.readFileSync('src/data/brands-11-20.json', 'utf8'));
  const home = JSON.parse(fs.readFileSync('src/data/home-faqs.json', 'utf8'));
  const center = JSON.parse(fs.readFileSync('src/data/faq-center.json', 'utf8'));

  const existingFaqQ = new Set([
    ...b1.flatMap((b) => b.faqs.map((f) => f.question.trim())),
    ...b2.flatMap((b) => b.faqs.map((f) => f.question.trim())),
    ...home.map((f) => f.question.trim()),
    ...center.map((f) => f.question.trim()),
  ]);

  const shards = fs.existsSync(SHARD_DIR)
    ? fs.readdirSync(SHARD_DIR).filter((f) => f.endsWith('.json')).sort()
    : [];

  const merged = [];
  const seenSlugs = new Set();
  const seenTitles = new Set();
  const seenKws = new Set();

  for (const file of shards) {
    const items = JSON.parse(fs.readFileSync(path.join(SHARD_DIR, file), 'utf8'));
    for (const art of items) {
      if (seenSlugs.has(art.slug)) throw new Error(`Duplicate slug across shards: ${art.slug}`);
      if (seenTitles.has(art.title)) throw new Error(`Duplicate title: ${art.title}`);
      if (seenKws.has(art.primaryKeyword)) throw new Error(`Duplicate keyword: ${art.primaryKeyword}`);
      if (!Array.isArray(art.sections) || art.sections.length < 3) {
        throw new Error(`Article ${art.slug} has <3 sections`);
      }
      if (!Array.isArray(art.faqs) || art.faqs.length !== 10) {
        throw new Error(`Article ${art.slug} must have exactly 10 FAQs (got ${art.faqs?.length})`);
      }

      const fullText = JSON.stringify(art);
      for (const w of BANNED) {
        if (fullText.toLowerCase().includes(w.toLowerCase())) {
          throw new Error(`Banned phrase "${w}" in article ${art.slug}`);
        }
      }
      if (/(15\s*元|¥\s*15\b|15CNY)/i.test(fullText)) {
        throw new Error(`15-CNY residue in article ${art.slug}`);
      }
      if (/(\*\*|`)/.test(fullText)) {
        throw new Error(`Literal Markdown syntax (** or backtick) in article ${art.slug}`);
      }

      for (const f of art.faqs) {
        const q = f.question.trim();
        if (existingFaqQ.has(q)) {
          throw new Error(`Duplicate FAQ question in ${art.slug}: ${q}`);
        }
        existingFaqQ.add(q);
        const hz = hanziCount(f.answer);
        if (hz < 50) {
          throw new Error(`Short FAQ answer (${hz} hanzi < 50) in ${art.slug}: ${q}`);
        }
      }

      seenSlugs.add(art.slug);
      seenTitles.add(art.title);
      seenKws.add(art.primaryKeyword);
      merged.push(art);
    }
  }

  fs.writeFileSync(PUB_PATH, JSON.stringify(merged, null, 2));

  const plan = JSON.parse(fs.readFileSync(PLAN_PATH, 'utf8'));
  for (const p of plan) {
    p.status = seenSlugs.has(p.slug) ? 'published' : 'planned';
  }
  fs.writeFileSync(PLAN_PATH, JSON.stringify(plan, null, 2));

  console.log(`Merged ${merged.length} articles (${merged.length * 10} article FAQs); total unique FAQ questions across site = ${existingFaqQ.size}`);
}

main();
