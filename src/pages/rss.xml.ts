import { getPublishedArticles, getRankedBrands, SITE_NAME, SITE_TAGLINE, SITE_URL } from '../lib/data';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function GET() {
  const brands = getRankedBrands();
  const articles = getPublishedArticles();
  const items = [
    {
      title: '2027 机场排行榜（20家现役核心品牌持久化总榜）',
      link: `${SITE_URL}/bangdan/`,
      description: '环球梯第1名、大佬云第2名、云界线第3名，含78档归档参考套餐对比。',
    },
    {
      title: '环球梯第一名核心专题与 10 档 SSOT 套餐明细',
      link: `${SITE_URL}/huanqiuti/`,
      description: '月付¥19/110GB起、学生年付¥96/年、4档不限时买断包，支持优惠码HQ66。',
    },
    ...articles.map((a) => ({
      title: a.title,
      link: `${SITE_URL}/articles/${a.slug}/`,
      description: a.description,
    })),
    ...brands.map((b) => ({
      title: `第${b.rank}名 ${b.name} 品牌档案与套餐精算`,
      link: `${SITE_URL}/brands/${b.slug}/`,
      description: b.summary,
    })),
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(SITE_NAME)}</title>
    <link>${SITE_URL}/</link>
    <description>${escapeXml(SITE_TAGLINE)}</description>
    <language>zh-cn</language>
    ${items
      .map(
        (it) => `<item>
      <title>${escapeXml(it.title)}</title>
      <link>${escapeXml(it.link)}</link>
      <guid>${escapeXml(it.link)}</guid>
      <description>${escapeXml(it.description)}</description>
    </item>`
      )
      .join('\n    ')}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}
