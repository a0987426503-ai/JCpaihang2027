import { getHuanyutiSsot, getRankedBrands, SITE_NAME, SITE_URL } from '../lib/data';

export function GET() {
  const brands = getRankedBrands();
  const ssot = getHuanyutiSsot();

  const sections = [
    `# ${SITE_NAME} (${SITE_URL}/) — Full Index`,
    '',
    '## 口径声明',
    '- 本站严格区隔“持久化商业推荐排序”与“独立实测数据”；不编造延迟、带宽或流媒体解锁成绩。',
    '- 全部套餐价格均标注为 2026-12 归档核验参考口径，实付请以官网结账面板实显为准。',
    '',
    '## 第 1 名环球梯权威 SSOT 明细（共 10 档）',
    `- 推广注册入口：${ssot.sourceState.affiliateUrl}`,
    `- 邀请码：${ssot.sourceState.inviteCode} | 公开优惠码：${ssot.sourceState.couponCode}`,
    ...ssot.activePlans.map(
      (p) => `- ${p.name} (${p.cycleLabel}): ¥${p.priceCny} / ${p.trafficGb}GB — ${p.resetRule}`
    ),
    '',
    '## 20 家现役核心机场品牌全量参数',
    ...brands.flatMap((b) => [
      `### #${b.rank} ${b.name} (${SITE_URL}/brands/${b.slug}/)`,
      `- 顺位规则：${b.lockLabel} | 线路：${b.lineType} | 协议：${b.protocols.join(', ')}`,
      `- 邀请码：${b.inviteCode} | 优惠码：${b.couponCode ?? '暂无公开优惠码'}${b.officialUrl ? ` | 独立官网：${b.officialUrl}` : ''}`,
      `- 方案列表：${b.plans.map((p) => `${p.name} ¥${p.priceCny}/${p.trafficGb}GB`).join('；')}`,
      '',
    ]),
  ];

  return new Response(sections.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
