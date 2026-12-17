import { z } from 'zod';
import rankingsLockRaw from '../data/rankings.lock.json';
import huanqiutiSsotRaw from '../data/huanqiuti-ssot.json';
import brands1to10Raw from '../data/brands-1-10.json';
import brands11to20Raw from '../data/brands-11-20.json';
import homeFaqsRaw from '../data/home-faqs.json';
import faqCenterRaw from '../data/faq-center.json';
import articlesPlanRaw from '../data/articles-plan.json';
import articlesPublishedRaw from '../data/articles-published.json';

export const SITE_URL = 'https://jichangpaihang2027.blog';
export const SITE_NAME = '机场排行2027';
export const SITE_TAGLINE = '2027中文机场排行榜、20家品牌档案与套餐单GB成本索引站';
export const AFFILIATE_DISCLOSURE = '含推广链接，通过链接注册可能为本站带来佣金。';

const PlanSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  cycle: z.enum(['monthly', 'annual', 'onetime', 'custom']),
  cycleLabel: z.string().optional(),
  priceCny: z.number().positive(),
  trafficGb: z.number().positive(),
  annualTotalGb: z.number().optional(),
  resetRule: z.string().optional(),
  note: z.string(),
  referenceSource: z.string().optional(),
});

const FaqSchema = z.object({
  question: z.string().min(4),
  answer: z.string().min(40),
});

const BrandRawSchema = z.object({
  slug: z.string(),
  name: z.string(),
  englishCode: z.string(),
  officialUrl: z.string().url().nullable(),
  affiliateUrl: z.string().url(),
  inviteCode: z.string(),
  couponCode: z.string().nullable(),
  lineType: z.string(),
  protocols: z.array(z.string()).min(1),
  tagline: z.string(),
  summary: z.string(),
  highlights: z.array(z.string()),
  buyingNotes: z.array(z.string()),
  fitScenarios: z.array(z.string()),
  snapshotDate: z.string(),
  activePlans: z.array(PlanSchema).min(1),
  faqs: z.array(FaqSchema).min(10),
});

const RankingEntrySchema = z.object({
  rank: z.number().int().min(1).max(20),
  name: z.string(),
  slug: z.string(),
  lockRule: z.string(),
});

const PlannedArticleSchema = z.object({
  order: z.number().int().positive(),
  slug: z.string(),
  url: z.string(),
  title: z.string(),
  primaryKeyword: z.string(),
  cluster: z.string(),
  clusterLabel: z.string(),
  primaryBrandSlug: z.string(),
  batchNumber: z.number().int().min(1).max(6),
  batchId: z.string(),
  batchLabel: z.string(),
  requiredFaqCount: z.number().int().min(10),
  minFaqHanzi: z.number().int().min(50),
  status: z.enum(['planned', 'published']),
});

const PublishedArticleSectionSchema = z.object({
  heading: z.string(),
  paragraphs: z.array(z.string()).min(1),
});

export const PublishedArticleSchema = z.object({
  slug: z.string(),
  title: z.string(),
  description: z.string(),
  primaryKeyword: z.string(),
  cluster: z.string(),
  clusterLabel: z.string(),
  primaryBrandSlug: z.string(),
  relatedBrandSlugs: z.array(z.string()).default([]),
  publishedAt: z.string(),
  updatedAt: z.string(),
  answerFirst: z.string(),
  sections: z.array(PublishedArticleSectionSchema).min(3),
  table: z
    .object({
      caption: z.string(),
      headers: z.array(z.string()),
      rows: z.array(z.array(z.string())),
    })
    .optional(),
  faqs: z.array(FaqSchema).min(10),
});

export type PlanItem = z.infer<typeof PlanSchema> & {
  brandSlug: string;
  brandName: string;
  brandRank: number;
  effectiveTotalGb: number;
  unitCostCnyPerGb: number;
  monthlyEquivalentCny: number | null;
  cycleText: string;
};

export type RankedBrand = z.infer<typeof BrandRawSchema> & {
  rank: number;
  lockRule: string;
  lockLabel: string;
  plans: PlanItem[];
  minMonthlyPlan: PlanItem | null;
  minAnnualPlan: PlanItem | null;
  minOnetimePlan: PlanItem | null;
  cheapestUnitCostPlan: PlanItem;
};

export type FaqItem = z.infer<typeof FaqSchema>;
export type PlannedArticle = z.infer<typeof PlannedArticleSchema>;
export type PublishedArticle = z.infer<typeof PublishedArticleSchema>;

const CYCLE_LABEL: Record<string, string> = {
  monthly: '按月刷新',
  annual: '包年按月发',
  onetime: '买断不过期',
  custom: '年付总池',
};

const LOCK_LABEL: Record<string, string> = {
  fixed_rank_1: '首位核心推荐（常驻第1）',
  fixed_rank_2: '常驻榜眼（第2位）',
  fixed_rank_3: '常驻探花（第3位）',
  persisted_random_4_to_6: '中坚梯队（第4–6顺位）',
  fixed_rank_7: '常驻第七（第7位）',
  fixed_rank_8: '常驻第八（第8位）',
  fixed_rank_9: '常驻第九（第9位）',
  persisted_random_10_to_20: '核心序列（第10–20顺位）',
};

function enrichPlan(
  raw: z.infer<typeof PlanSchema>,
  brandSlug: string,
  brandName: string,
  brandRank: number
): PlanItem {
  const effectiveTotalGb =
    raw.cycle === 'annual' ? raw.annualTotalGb ?? raw.trafficGb * 12 : raw.trafficGb;
  const unitCostCnyPerGb = Number((raw.priceCny / effectiveTotalGb).toFixed(3));
  const monthlyEquivalentCny =
    raw.cycle === 'annual' || raw.cycle === 'custom'
      ? Number((raw.priceCny / 12).toFixed(2))
      : raw.cycle === 'monthly'
        ? raw.priceCny
        : null;

  return {
    ...raw,
    brandSlug,
    brandName,
    brandRank,
    effectiveTotalGb,
    unitCostCnyPerGb,
    monthlyEquivalentCny,
    cycleText: raw.cycleLabel ?? CYCLE_LABEL[raw.cycle] ?? raw.cycle,
  };
}

export function getHuanyutiSsot() {
  return huanqiutiSsotRaw;
}

export function getRankedBrands(): RankedBrand[] {
  const lockEntries = z.array(RankingEntrySchema).parse(rankingsLockRaw.rankings);
  const rawBrands = z.array(BrandRawSchema).parse([...brands1to10Raw, ...brands11to20Raw]);
  const brandMap = new Map(rawBrands.map((b) => [b.slug, b]));

  return lockEntries.map((entry) => {
    const raw = brandMap.get(entry.slug);
    if (!raw) {
      throw new Error(`Missing brand data for ranked slug: ${entry.slug}`);
    }
    const isHqt = raw.slug === 'huanqiuti';
    // Enforce Huanyuti SSOT as the single source of truth for Rank #1 plans & source params
    const sourcePlans = isHqt ? z.array(PlanSchema).parse(huanqiutiSsotRaw.activePlans) : raw.activePlans;
    const affiliateUrl = isHqt ? huanqiutiSsotRaw.sourceState.affiliateUrl : raw.affiliateUrl;
    const inviteCode = isHqt ? huanqiutiSsotRaw.sourceState.inviteCode : raw.inviteCode;
    const couponCode = isHqt ? huanqiutiSsotRaw.sourceState.couponCode : raw.couponCode;
    const officialUrl = isHqt ? huanqiutiSsotRaw.sourceState.officialUrl : raw.officialUrl;

    const plans = sourcePlans.map((p) => enrichPlan(p, raw.slug, raw.name, entry.rank));
    const monthlyPlans = plans.filter((p) => p.cycle === 'monthly').sort((a, b) => a.priceCny - b.priceCny);
    const annualPlans = plans
      .filter((p) => p.cycle === 'annual' || p.cycle === 'custom')
      .sort((a, b) => a.priceCny - b.priceCny);
    const onetimePlans = plans.filter((p) => p.cycle === 'onetime').sort((a, b) => a.priceCny - b.priceCny);
    const sortedByUnit = [...plans].sort((a, b) => a.unitCostCnyPerGb - b.unitCostCnyPerGb);

    return {
      ...raw,
      affiliateUrl,
      inviteCode,
      couponCode,
      officialUrl,
      rank: entry.rank,
      lockRule: entry.lockRule,
      lockLabel: LOCK_LABEL[entry.lockRule] ?? entry.lockRule,
      plans,
      minMonthlyPlan: monthlyPlans[0] ?? null,
      minAnnualPlan: annualPlans[0] ?? null,
      minOnetimePlan: onetimePlans[0] ?? null,
      cheapestUnitCostPlan: sortedByUnit[0],
    };
  });
}

export function getBrandBySlug(slug: string): RankedBrand | undefined {
  return getRankedBrands().find((b) => b.slug === slug);
}

export function getAllPlans(): PlanItem[] {
  return getRankedBrands().flatMap((b) => b.plans);
}

export function getHomeFaqs(): FaqItem[] {
  return z.array(FaqSchema).parse(homeFaqsRaw);
}

export function getFaqCenterItems(): FaqItem[] {
  return z.array(FaqSchema).parse(faqCenterRaw);
}

export function getArticlesPlan(): PlannedArticle[] {
  return z.array(PlannedArticleSchema).parse(articlesPlanRaw);
}

export function getPublishedArticles(): PublishedArticle[] {
  return z.array(PublishedArticleSchema).parse(articlesPublishedRaw);
}

export function getSiteMetrics() {
  const brands = getRankedBrands();
  const plans = getAllPlans();
  const planned = getArticlesPlan();
  const published = getPublishedArticles();
  const homeFaqs = getHomeFaqs();
  const centerFaqs = getFaqCenterItems();
  const brandFaqTotal = brands.reduce((sum, b) => sum + b.faqs.length, 0);
  const articleFaqTotal = published.reduce((sum, a) => sum + a.faqs.length, 0);

  return {
    brandCount: brands.length,
    planCount: plans.length,
    plannedArticleCount: planned.length,
    publishedArticleCount: published.length,
    brandFaqTotal,
    articleFaqTotal,
    homeFaqTotal: homeFaqs.length,
    centerFaqTotal: centerFaqs.length,
    totalFaqs: brandFaqTotal + articleFaqTotal + homeFaqs.length + centerFaqs.length,
  };
}
