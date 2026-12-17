import fs from 'node:fs';
import path from 'node:path';

const CORPUS_PATH = path.resolve('qa/reference-corpus/corpus.json');
const OUT_PATH = path.resolve('src/data/articles-plan.json');

function norm(s) {
  return String(s || '')
    .replace(/[\s\u3000]+/g, '')
    .replace(/[，。！？、；：“”‘’（）()【】\[\]《》〈〉·—\-_:：,.!?;'"\/\\|]/g, '')
    .toLowerCase();
}

function bigrams(s) {
  const n = norm(s);
  const set = new Set();
  for (let i = 0; i < n.length - 1; i++) set.add(n.slice(i, i + 2));
  return set;
}

function dice(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return (2 * inter) / (a.size + b.size);
}

// 200 distinct original topics for 机场排行2027 (jichangpaihang2027.blog)
// Strictly batched: 20 + 20 + 40 + 40 + 40 + 40 = 200
const RAW_TOPICS = [
  // ================= BATCH 1 (20篇 · 核心榜单、环球梯SSOT、重点品牌深读) =================
  ['huanqiuti-ssot-10-plans-2027-ledger', '环球梯10档现售套餐全景核算：月付¥19至极客1200GB与不限时包怎么选', '环球梯套餐推荐2027', 'brand_deep', 'huanqiuti'],
  ['huanqiuti-student-96-vs-lite-19', '环球梯学生年付¥96与轻享月付¥19精算：60GB和110GB谁更贴合实际用量', '环球梯学生套餐2027', 'brand_deep', 'huanqiuti'],
  ['huanqiuti-onetime-4-packs-guide', '环球梯四档不限时流量包选购笔记：30GB到1000GB的备用冗余策略', '环球梯不限时流量包', 'brand_deep', 'huanqiuti'],
  ['huanqiuti-hq66-coupon-checkout-guide', '环球梯优惠码HQ66与邀请码j5VBUvw0实操指引：下单结算核验清单', '环球梯优惠码HQ66', 'brand_deep', 'huanqiuti'],
  ['dalaoyun-7-plans-cost-breakdown', '大佬云7档方案拆解：年付¥96、四级月付与闲云悠云买断包成本表', '大佬云机场套餐2027', 'brand_deep', 'dalaoyun'],
  ['yunjixiexian-2-plans-simplicity-index', '云界线双档极简档案：¥22月付150GB与¥96年付60GB适用边界解析', '云界线机场评测2027', 'brand_deep', 'yunjixiexian'],
  ['liulianyun-5-plans-gradient-analysis', '榴莲云五档流量梯队精算：140GB轻享到750GB榴莲王每GB成本实录', '榴莲云套餐评测2027', 'brand_deep', 'liulianyun'],
  ['shenxingjiasu-4-plans-review-2027', '神行加速四档方案结构解读：¥23尝鲜至¥72尊享520GB月付如何选型', '神行加速机场2027', 'brand_deep', 'shenxingjiasu'],
  ['shandianshu-4-plans-updated-params', '闪电鼠现役核心版四档详解：轻快120GB到雷霆500GB与sds88码核对', '闪电鼠机场套餐2027', 'brand_deep', 'shandianshu'],
  ['shanyue-warp-1tb-vs-mini-8', '闪跃六档差异化设计观察：¥8微光Mini体验档与¥134跃迁1TB年池', '闪跃机场评测2027', 'brand_deep', 'shanyue'],
  ['jilianyun-9-9-trojan-vless-review', '极连云双协议档案解析：¥9.9轻量月付60GB与Trojan+VLESS兼容实录', '极连云机场2027', 'brand_deep', 'jilianyun'],
  ['guangsuyun-gscloud-icu-archive-guide', '光速云独立官网与推广渠道双核验：¥18至¥28月付及AMM优惠码指引', '光速云官网与套餐2027', 'brand_deep', 'guangsuyun'],
  ['jichang-tuijian-2027-ranking-methodology', '2027机场推荐榜单编排说明：固定商业排序如何与客观核验口径并行', '机场推荐2027', 'ranking_guide', 'huanqiuti'],
  ['stable-airport-selection-checklist-2027', '稳定机场推荐选购核查清单：从协议底座到多周期账期管理实务', '稳定机场推荐2027', 'ranking_guide', 'huanqiuti'],
  ['budget-airport-monthly-under-20-2027', '20元以内便宜机场月付盘点：9.9元至20元起步档位真实配额对照', '便宜机场推荐2027', 'pricing_guide', 'jilianyun'],
  ['iepl-dedicated-airport-index-2027', '专线机场推荐索引2027：20家现役IEPL/IPLC与BGP专线规格总览', '专线机场推荐2027', 'ranking_guide', 'huanqiuti'],
  ['high-cost-performance-per-gb-2027', '高性价比机场单GB成本榜：78档归档套餐折算单价全维度透视', '高性价比机场推荐2027', 'pricing_guide', 'huanqiuti'],
  ['tizi-tuijian-2027-beginner-roadmap', '2027梯子推荐新手入门地图：避开虚假测速陷阱的五步理性选型法', '梯子推荐2027', 'ranking_guide', 'huanqiuti'],
  ['huanqiuti-vs-dalaoyun-top2-matrix', '第一名环球梯对比第二名大佬云：10档对7档跨周期账单精细化比拼', '环球梯对比大佬云', 'comparison', 'huanqiuti'],
  ['huanqiuti-vs-yunjixiexian-top3-matrix', '环球梯对决云界线：全覆盖多档生态与极简双档结构适合哪两类读者', '环球梯对比云界线', 'comparison', 'yunjixiexian'],

  // ================= BATCH 2 (20篇 · 第10-20名品牌深评 + 核心1v1对比 + 套餐周期专题) =================
  ['guangnianti-89-annual-3-plans-review', '光年梯三档方案精算：¥89年付50GB/月与¥18入门110GB实用对比', '光年梯机场评测2027', 'brand_deep', 'guangnianti'],
  ['lingdongyun-dual-protocol-4-plans', '灵动云四档多维结构解读：双协议支持与70GB全年弹性池注意事项', '灵动云机场评测2027', 'brand_deep', 'lingdongyun'],
  ['yinxingren-144gb-360gb-plans-review', '隐形人四档规格剖析：144GB月付起步、360GB黄金档与80GB/月年付', '隐形人机场评测2027', 'brand_deep', 'yinxingren'],
  ['langwang-bgp-dual-protocol-archive', '浪网BGP混合线路与双协议档案：¥30月付至180GB不限时买断包拆解', '浪网机场评测2027', 'brand_deep', 'langwang'],
  ['tiziyun-89-keepalive-4-plans', '梯子云四档结构全览：¥89/年60GB月付保活与¥60中阶350GB算账', '梯子云机场评测2027', 'brand_deep', 'tiziyun'],
  ['kexinyun-kxy80-2-plans-guide', '可信云双档简明档案：¥25基础150GB月付与¥96年费礼包配合kxy80码', '可信云机场评测2027', 'brand_deep', 'kexinyun'],
  ['sujie-90-annual-70gb-month-review', '速界双档效率拆解：¥90年付每月70GB重置与¥25极速150GB单价复盘', '速界机场评测2027', 'brand_deep', 'sujie'],
  ['bianyuanjiedian-xk808-2-plans', '边缘节点档案实录：¥22标准120GB月付、¥98年付与xk808优惠码核验', '边缘节点机场评测2027', 'brand_deep', 'bianyuanjiedian'],
  ['kuaili-120-annual-30-50gb-review', '快狸轻量化年付专题：¥120/年每月30至50GB区间口径与下限核算', '快狸机场评测2027', 'brand_deep', 'kuaili'],
  ['feiv-800gb-high-tier-4-plans', '飞V四档大容量结构解读：¥50进阶380GB与¥110高端800GB倒挂观察', '飞V机场评测2027', 'brand_deep', 'feiv'],
  ['muguangjiasu-40-300gb-4-plans', '暮光加速四档多周期档案：¥40标准300GB与全年70GB弹性池选型边界', '暮光加速机场评测2027', 'brand_deep', 'muguangjiasu'],
  ['tier-4-to-6-three-way-comparison', '第4至6名横评：榴莲云、神行加速与闪电鼠月付及年付特惠对标', '榴莲云神行加速闪电鼠对比', 'comparison', 'liulianyun'],
  ['tier-7-to-9-three-way-comparison', '第7至9名横评：闪跃、极连云与光速云产品结构与核心差异全拆解', '闪跃极连云光速云对比', 'comparison', 'shanyue'],
  ['annual-96-cny-9-brands-audit', '¥96年付60GB/月九大品牌横向盘点：相同标价下的协议与升级空间差', '96元年付机场对比', 'pricing_guide', 'huanqiuti'],
  ['onetime-non-expiring-packs-2027', '2027不限时机场流量包全库盘点：30GB至1000GB买断方案单价对照', '不限时机场推荐2027', 'pricing_guide', 'huanqiuti'],
  ['annual-pool-vs-monthly-reset-trap', '避坑“年付总量”与“年付月重计”：70GB全年池和60GB/月差的不是一倍', '年付机场计费陷阱', 'pricing_guide', 'lingdongyun'],
  ['monthly-100gb-to-150gb-sweetspot', '¥18至¥25大众入门月付横评：100GB、110GB与150GB哪款冗余度高', '月付机场推荐2027', 'pricing_guide', 'huanqiuti'],
  ['large-traffic-500gb-plus-plans-2027', '500GB至1200GB大流量机场月付清单：高用量家庭与团队分担成本指南', '大流量机场推荐2027', 'pricing_guide', 'huanqiuti'],
  ['huanqiuti-vs-liulianyun-cost-battle', '环球梯对比榴莲云：¥39/280GB与¥40/260GB等中阶主力档位细算', '环球梯对比榴莲云', 'comparison', 'liulianyun'],
  ['huanqiuti-vs-shanyue-onetime-vs-warp', '环球梯不限时包对比闪跃跃迁1TB年包：按需储备与弹性年池怎么选', '环球梯对比闪跃', 'comparison', 'shanyue'],

  // ================= BATCH 3 (40篇 · 深度1v1品牌对比 + 价格优惠码 + 主备搭配策略) =================
  ['huanqiuti-vs-shandianshu-2027', '环球梯对比闪电鼠：现役参数下10档SSOT与4档梯度套餐全面对比', '环球梯对比闪电鼠', 'comparison', 'shandianshu'],
  ['huanqiuti-vs-shenxingjiasu-2027', '环球梯对比神行加速：轻享110GB与尝鲜120GB起步策略深度比照', '环球梯对比神行加速', 'comparison', 'shenxingjiasu'],
  ['huanqiuti-vs-jilianyun-2027', '环球梯对比极连云：¥19/110GB标准月付与¥9.9/60GB低门槛月付博弈', '环球梯对比极连云', 'comparison', 'jilianyun'],
  ['huanqiuti-vs-guangsuyun-2027', '环球梯对比光速云：独立官网查验偏好与10档全场景矩阵如何选择', '环球梯对比光速云', 'comparison', 'guangsuyun'],
  ['huanqiuti-vs-guangnianti-2027', '环球梯学生¥96对比光年梯¥89年付：60GB月额与50GB月额成本边界', '环球梯对比光年梯', 'comparison', 'guangnianti'],
  ['huanqiuti-vs-tiziyun-2027', '环球梯对比梯子云：¥96/年学生档对阵¥89/年保活档及备用包对照', '环球梯对比梯子云', 'comparison', 'tiziyun'],
  ['huanqiuti-vs-sujie-2027', '环球梯对比速界：70GB/月年付性价比与高阶月付升级弹性比拼', '环球梯对比速界', 'comparison', 'sujie'],
  ['huanqiuti-vs-yinxingren-2027', '环球梯对比隐形人：进阶420GB与黄金360GB中大流量月付账单测算', '环球梯对比隐形人', 'comparison', 'yinxingren'],
  ['huanqiuti-vs-feiv-2027', '环球梯对比飞V：尊享600GB/极客1200GB与飞V800GB高端档实比', '环球梯对比飞V', 'comparison', 'feiv'],
  ['huanqiuti-vs-muguangjiasu-2027', '环球梯对比暮光加速：畅游280GB与标准300GB同价区段细腻比较', '环球梯对比暮光加速', 'comparison', 'muguangjiasu'],
  ['dalaoyun-vs-yunjixiexian-2027', '大佬云对比云界线：七档全能梯队与两档极简体系谁适合首次上车', '大佬云对比云界线', 'comparison', 'dalaoyun'],
  ['dalaoyun-vs-liulianyun-2027', '大佬云对比榴莲云：¥43/300GB凌云档对阵¥40/260GB畅享包实用测评维度', '大佬云对比榴莲云', 'comparison', 'dalaoyun'],
  ['dalaoyun-vs-feiv-high-tier', '大佬云对比飞V：600GB御云与800GB高端月付加上买断备用包全盘对比', '大佬云对比飞V', 'comparison', 'dalaoyun'],
  ['dalaoyun-vs-langwang-onetime', '大佬云对比浪网：闲云悠云双买断包与浪网180GB不限时储备方案对照', '大佬云对比浪网', 'comparison', 'langwang'],
  ['yunjixiexian-vs-kexinyun-2027', '云界线对比可信云：同为150GB月付+60GB年付双档结构谁账面更省', '云界线对比可信云', 'comparison', 'yunjixiexian'],
  ['yunjixiexian-vs-sujie-2027', '云界线对比速界：¥22月付起步与¥90/70GB年付优势各自落在哪', '云界线对比速界', 'comparison', 'sujie'],
  ['liulianyun-vs-shenxingjiasu-2027', '榴莲云对比神行加速：¥40档同给260GB后高阶520GB与750GB如何选择', '榴莲云对比神行加速', 'comparison', 'liulianyun'],
  ['shandianshu-vs-shenxingjiasu-2027', '闪电鼠对比神行加速：500GB雷霆与520GB尊享定价¥70与¥72精算', '闪电鼠对比神行加速', 'comparison', 'shandianshu'],
  ['jilianyun-vs-lingdongyun-trojan', '极连云对比灵动云：同为双协议兼容阵营的入门月付及周期差异', '极连云对比灵动云', 'comparison', 'jilianyun'],
  ['jilianyun-vs-langwang-trojan', '极连云对比浪网：Trojan老客户端用户的低门槛月付与BGP多线选择', '极连云对比浪网', 'comparison', 'langwang'],
  ['guangsuyun-vs-guangnianti-18-entry', '光速云对比光年梯：同为¥18起步月付100GB对110GB与官网独立性比照', '光速云对比光年梯', 'comparison', 'guangsuyun'],
  ['guangnianti-vs-tiziyun-89-annual', '光年梯对比梯子云：同价¥89年付50GB/月与60GB/月核心指标直比', '光年梯对比梯子云', 'comparison', 'tiziyun'],
  ['lingdongyun-vs-muguangjiasu-70gb', '灵动云对比暮光加速：相似4档结构与全年70GB弹性总池费用拆解', '灵动云对比暮光加速', 'comparison', 'lingdongyun'],
  ['bianyuanjiedian-vs-shandianshu-22', '边缘节点对比闪电鼠：同样¥22月付120GB下优惠码与年付扩展力比对', '边缘节点对比闪电鼠', 'comparison', 'bianyuanjiedian'],
  ['kexinyun-vs-feiv-25-150gb', '可信云对比飞V：同价¥25给150GB月付后未来向380GB/800GB扩容路线图', '可信云对比飞V', 'comparison', 'feiv'],
  ['kuaili-vs-tiziyun-annual-backup', '快狸对比梯子云：¥120年付30~50GB/月与¥89年付60GB/月账面实算', '快狸对比梯子云', 'comparison', 'kuaili'],
  ['airport-coupon-codes-directory-2027', '2027现役机场优惠码大全与实操核验：HQ66、dly88等12组有效码汇总', '机场优惠码2027', 'pricing_guide', 'huanqiuti'],
  ['no-coupon-brands-pricing-logic', '不设公开优惠码的8家现役机场怎么买更省：净价直降与大档折算逻辑', '免优惠码机场购买策略', 'pricing_guide', 'lingdongyun'],
  ['primary-plus-backup-combo-under-300', '全年预算300元以内的“一主一备”机场组合配方：主用月年付+不限时备包', '主力备用机场搭配', 'pricing_guide', 'huanqiuti'],
  ['student-annual-budget-under-100', '百元以内年度机场方案实战清单：¥89至¥98六款低负担年付横比', '学生机场推荐2027', 'pricing_guide', 'huanqiuti'],
  ['40-cny-tier-monthly-showdown', '40元档月付机场大乱斗：250GB到300GB主流甜点档谁的每GB更低', '40元月付机场对比', 'pricing_guide', 'huanqiuti'],
  ['50-to-75-cny-mid-high-tier', '50至75元中高阶月付盘点：300GB至600GB档位单GB成本阶梯表', '中高端月付机场推荐', 'pricing_guide', 'huanqiuti'],
  ['100-to-130-cny-flagship-monthly', '百元档超大流量月付对标：750GB榴莲王、800GB飞V与1200GB环球极客', '百元大流量机场对比', 'pricing_guide', 'huanqiuti'],
  ['monthly-vs-annual-breakeven-math', '月付转年付的盈亏平衡点怎么算：几个关键月数与资金锁仓风险权重', '月付和年付怎么选', 'pricing_guide', 'huanqiuti'],
  ['onetime-pack-cost-trap-explained', '一次性不限时流量包为什么贵却值得买：按天数与故障备份价值重构算法', '按量计费机场推荐', 'pricing_guide', 'huanqiuti'],
  ['how-to-estimate-monthly-gb-usage', '选购前先算清你每月真实需要多少GB流量：网页、AI与4K消耗对照表', '每月需要多少机场流量', 'pricing_guide', 'huanqiuti'],
  ['pay-monthly-first-month-trial-strategy', '没有免费试用的专线机场如何低成本试错：20元内首月验证模板', '机场试用低成本验证', 'pricing_guide', 'jilianyun'],
  ['annual-50gb-vs-60gb-vs-70gb-vs-80gb', '年付月重置配额精细分级：50GB、60GB、70GB与80GB每月体感差异', '年付机场流量选多少', 'pricing_guide', 'sujie'],
  ['subscription-renewal-overlap-warning', '机场套餐未到期前提前续费或升级会覆盖余量吗？面板计费常见机制科普', '机场套餐续费规则', 'pricing_guide', 'huanqiuti'],
  ['historical-23-vs-core-20-isolation', '为什么警惕网络残留的旧版机场清单与失效优惠码：核验数据断代说明', '机场历史旧名单辨别', 'pricing_guide', 'huanqiuti'],

  // ================= BATCH 4 (40篇 · 客户端软件专题 + 线路协议技术百科) =================
  ['clash-verge-rev-setup-2027', 'Clash Verge Rev 入门到进阶配置指南：导入VLESS订阅与分流设置', 'Clash Verge机场推荐', 'client_guide', 'huanqiuti'],
  ['clash-mihomo-core-airport-guide', 'Mihomo内核（原Clash Meta）客户端选购与机场兼容性要点解析', 'Clash Meta机场推荐', 'client_guide', 'huanqiuti'],
  ['shadowrocket-ios-subscription-guide', 'Shadowrocket小火箭完整导入与节点管理教程：iOS订阅配置实操', 'Shadowrocket机场推荐', 'client_guide', 'huanqiuti'],
  ['xiaohuojian-rule-split-traffic-save', '小火箭分流规则省流量设置实战：避免国内应用与iCloud备份偷跑配额', '小火箭订阅推荐', 'client_guide', 'huanqiuti'],
  ['v2rayn-windows-vless-config', 'Windows端v2rayN配置VLESS与Trojan机场订阅图解：内核更新与路由设置', 'v2rayN机场推荐', 'client_guide', 'jilianyun'],
  ['v2rayng-android-battery-routing', 'Android端v2rayNG订阅导入、分应用代理与后台保活调优参考', 'v2rayNG机场推荐', 'client_guide', 'huanqiuti'],
  ['sing-box-universal-client-guide', 'sing-box生态客户端入门与配置思路：轻量高并发下的VLESS适配', 'sing-box机场推荐', 'client_guide', 'huanqiuti'],
  ['hiddify-cross-platform-setup', 'Hiddify跨平台客户端实战评测：一套界面覆盖桌面与手机的导入技巧', 'Hiddify机场推荐', 'client_guide', 'huanqiuti'],
  ['quantumult-x-quanx-ios-guide', 'Quantumult X（圈X）订阅转换与策略组配置思路：iOS高阶用户指南', 'Quantumult X机场推荐', 'client_guide', 'huanqiuti'],
  ['stash-ios-macos-clash-sync', 'Stash客户端在Apple生态中的Clash配置同步：iPhone与Mac联动实践', 'Stash机场推荐', 'client_guide', 'huanqiuti'],
  ['surge-macos-ios-airport-adapter', 'Surge高阶网络工具对接机场订阅方案：规则重写与模块配合思路', 'Surge机场推荐', 'client_guide', 'huanqiuti'],
  ['flclash-cross-device-mihomo', 'FlClash多端统一界面配置笔记：Windows/Android/macOS订阅更新指南', 'Clash机场推荐', 'client_guide', 'huanqiuti'],
  ['openclash-openwrt-router-setup', '软路由OpenClash对接VLESS与Trojan机场注意事项：内核选型与内存占用', 'OpenClash机场配置', 'client_guide', 'jilianyun'],
  ['ios-vpn-vs-proxy-client-choice', 'iPhone手机梯子客户端怎么挑：小火箭、Stash与圈X投入成本对比', 'iPhone手机梯子推荐', 'client_guide', 'huanqiuti'],
  ['android-proxy-clients-2027', '安卓手机梯子软件推荐与安全下载渠道核验：避开山寨带毒安装包', '手机梯子推荐2027', 'client_guide', 'huanqiuti'],
  ['windows-mac-desktop-clients-2027', '2027电脑梯子客户端选购全景：Windows与macOS高效代理工具对比', '电脑梯子推荐2027', 'client_guide', 'huanqiuti'],
  ['linux-desktop-cli-proxy-workflow', 'Linux桌面端与终端命令行代理环境配置：开发机对接VLESS订阅技巧', 'Linux机场客户端配置', 'client_guide', 'feiv'],
  ['clash-tun-mode-vs-system-proxy', 'Clash系统代理模式与TUN虚拟网卡模式有什么区别？游戏与终端怎么选', 'Clash TUN模式设置', 'client_guide', 'huanqiuti'],
  ['clash-subscription-conversion-risk', '为什么不建议随便使用第三方公开订阅转换网站：保护订阅Token安全', '机场订阅转换安全', 'client_guide', 'huanqiuti'],
  ['dual-airport-subscription-merge', '如何在一个Clash客户端内合并管理主备两家机场订阅并设置故障切换', '多机场订阅合并教程', 'client_guide', 'huanqiuti'],
  ['vless-protocol-technical-primer', 'VLESS协议深度浅析：为什么2027核心机场全部标配这一轻量传输层', 'VLESS协议机场原理', 'tech_protocol', 'huanqiuti'],
  ['trojan-protocol-compatibility-value', 'Trojan协议在2027年还有必要选吗？极连云、浪网与灵动云兼容场景分析', 'Trojan机场协议对比', 'tech_protocol', 'jilianyun'],
  ['vless-vs-trojan-vs-ss-2027', 'VLESS、Trojan与传统Shadowsocks协议架构差异与客户端性能开销科普', '代理协议对比2027', 'tech_protocol', 'jilianyun'],
  ['iepl-vs-iplc-line-architecture', 'IEPL与IPLC专线概念辨析：物理专线、内网跨境与普通公网转发差在哪', 'IEPL和IPLC区别', 'tech_protocol', 'huanqiuti'],
  ['bgp-anycast-transit-explained', 'BGP多线入口与中转专线架构原理：如何缓解国内跨网晚高峰拥塞', 'BGP机场专线原理', 'tech_protocol', 'langwang'],
  ['direct-vs-transit-vs-dedicated-lines', '直连机场、中转机场与专线机场三大路线梯队科普：稳定性与成本权衡', '中转和专线机场区别', 'tech_protocol', 'huanqiuti'],
  ['traffic-multiplier-1x-vs-high-rate', '节点流量倍率科普：1x直计与高倍率节点如何影响实际可用月度配额', '机场流量倍率计算', 'tech_protocol', 'huanqiuti'],
  ['dns-leak-prevention-fakeip-vs-redir', 'Fake-IP与Redir-Host模式及DNS泄漏防护原理：科学上网隐匿性基础', 'Clash DNS防泄漏设置', 'tech_protocol', 'huanqiuti'],
  ['ipv6-leak-and-proxy-handling', '双栈宽带环境下IPv6泄漏或无法代理常见原因与客户端开关调整', '机场IPv6代理设置', 'tech_protocol', 'huanqiuti'],
  ['mtu-and-tcp-handshake-latency', '跨境链路的握手延迟、RTT与TCP/UDP并发机制基础读本', '机场低延迟技术原理', 'tech_protocol', 'huanqiuti'],
  ['hysteria2-and-reality-overview', 'Hysteria 2与Reality等新型抗封锁特性科普：选购时如何查验协议支持', '新型代理协议科普', 'tech_protocol', 'huanqiuti'],
  ['geosite-geoip-ruleset-maintenance', 'GeoSite与GeoIP分流规则库更新维护教程：保持国内网站直连高速', 'Clash分流规则更新', 'tech_protocol', 'huanqiuti'],
  ['proxy-group-url-test-vs-fallback', 'Clash订阅策略组实操：延迟测速与主备自动切换参数设定要点', 'Clash策略组设定要点', 'tech_protocol', 'huanqiuti'],
  ['airport-native-ip-vs-datacenter-ip', '原生家宽IP与机房数据中心IP概念解析：为什么风控网站会在意IP属性', '机场原生IP科普', 'tech_protocol', 'huanqiuti'],
  ['webrtc-leak-browser-privacy-check', '浏览器WebRTC泄漏检查与常规代理隐私保护实操步骤', '代理WebRTC泄漏防范', 'tech_protocol', 'huanqiuti'],
  ['sub-link-ua-and-client-detection', '订阅接口User-Agent识别机制：为什么同一链接用浏览器打开和Clash导入不同', '机场订阅链接格式原理', 'tech_protocol', 'huanqiuti'],
  ['udp-forwarding-and-nat-type', '代理链路中的UDP转发与NAT类型基础：语音通话及部分联机应用要求', '机场UDP转发说明', 'tech_protocol', 'huanqiuti'],
  ['tls-fingerprint-utls-basics', '现代代理客户端的uTLS指纹伪装机制概述：为何保持客户端内核更新很关键', 'uTLS指纹与客户端更新', 'tech_protocol', 'huanqiuti'],
  ['airport-panel-xboard-vs-v2board', '常见机场前端面板交互习惯与单页Hash路由参数规律介绍', '机场用户面板使用指南', 'tech_protocol', 'huanqiuti'],
  ['vpn-vs-airport-proxy-differences', '传统商业VPN软件与机场代理服务（SS/Trojan/VLESS）核心架构差异对比', 'VPN和机场有什么区别', 'tech_protocol', 'huanqiuti'],

  // ================= BATCH 5 (40篇 · 场景化选购指南 + 故障排查实战) =================
  ['chatgpt-claude-ai-airport-selection', 'ChatGPT与Claude开发者选机场核查清单：IP风控逻辑、分流规则与备用策略', 'ChatGPT机场推荐2027', 'scenario_guide', 'huanqiuti'],
  ['gemini-copilot-ai-workflow-proxy', 'Gemini与Copilot科研办公访问指南：CLI终端代理与环境变量设置技巧', 'AI开发机场选择指南', 'scenario_guide', 'huanqiuti'],
  ['github-npm-docker-dev-proxy', '程序员高频拉取GitHub、Docker镜像与npm包：开发机分流与大流量套餐建议', '程序员开发机场推荐', 'scenario_guide', 'huanqiuti'],
  ['cross-border-ecommerce-network-guide', '跨境电商与外贸多平台运营网络注意事项：团队分流与账号隔离风险提醒', '跨境电商外贸机场指南', 'scenario_guide', 'dalaoyun'],
  ['tiktok-short-video-network-basics', 'TikTok跨境内容运营网络选型要点：区分常规浏览与账号环境的边界', 'TikTok机场选择注意事项', 'scenario_guide', 'huanqiuti'],
  ['netflix-disney-streaming-traffic-math', 'Netflix与Disney+流媒体追剧流量算账：1080P与4K每小时消耗及套餐起步建议', '流媒体机场流量规划', 'scenario_guide', 'liulianyun'],
  ['youtube-4k-learning-bandwidth-need', 'YouTube海外网课与4K技术讲座观众怎么挑月付档位才不月底断流', 'YouTube加速套餐推荐', 'scenario_guide', 'huanqiuti'],
  ['remote-work-zoom-slack-stability', '远程外企办公（Slack/Zoom/Notion/Figma）低功耗专线配置与应急备用方案', '远程办公稳定机场指南', 'scenario_guide', 'huanqiuti'],
  ['academic-research-scholar-arxiv-guide', '高校师生检索Google Scholar与海外文献库：百元内年付高性价比方案梳理', '科研文献机场推荐', 'scenario_guide', 'huanqiuti'],
  ['multi-device-sync-laptop-phone-tablet', '电脑+手机+平板三端常态在线如何控制并发数与每月总消耗', '多设备机场使用技巧', 'scenario_guide', 'huanqiuti'],
  ['family-router-shared-traffic-planning', '家庭软路由共享代理流量预算规划：500GB至1200GB月付档适用评估', '家用软路由机场推荐', 'scenario_guide', 'feiv'],
  ['short-business-trip-1-month-plan', '短期出差或寒暑假回国/出海阶段性访问：月付免续与不限时包对比', '短期出差机场怎么买', 'scenario_guide', 'huanqiuti'],
  ['light-user-under-50gb-strategy', '每月仅用二三十GB的轻度读者省钱攻略：拒绝为用不完的百GB买单', '轻度使用便宜机场推荐', 'scenario_guide', 'guangnianti'],
  ['heavy-download-user-500gb-strategy', '每月需要数百GB同步网盘与数据集：高配月付边际成本优化技巧', '重度大流量机场怎么选', 'scenario_guide', 'huanqiuti'],
  ['first-time-airport-buyer-5-mistakes', '新手第一次买机场最常踩的5个误区：唯价格论、直接年付与全局代理', '新手机场避坑指南', 'scenario_guide', 'huanqiuti'],
  ['mobile-5g-hotspot-tethering-proxy', '外出使用手机5G热点共享给笔记本电脑：移动端分流与省电配置经验', '手机热点共享代理教程', 'scenario_guide', 'huanqiuti'],
  ['macbook-work-sleep-wake-reconnect', 'MacBook合盖休眠唤醒后代理短暂断联的常见诱因与客户端设置优化', 'Mac代理休眠断连排查', 'scenario_guide', 'huanqiuti'],
  ['windows-uwp-store-loopback-fix', 'Windows系统UWP应用与Microsoft Store走代理异常的Loopback解除方法', 'Windows代理UWP设置', 'scenario_guide', 'huanqiuti'],
  ['git-ssh-vscode-remote-proxy', 'VS Code Remote、Git SSH与终端curl走本地代理端口的正确配置模板', '终端Git走机场代理教程', 'scenario_guide', 'huanqiuti'],
  ['docker-daemon-registry-proxy-config', 'Docker守护进程配置HTTP/HTTPS代理拉取海外镜像的标准systemd写法', 'Docker配置机场代理', 'scenario_guide', 'huanqiuti'],
  ['troubleshoot-subscription-fetch-failed', '机场订阅更新提示超时或403/500错误？六步逐层排查指南', '机场订阅更新失败解决', 'troubleshooting', 'huanqiuti'],
  ['troubleshoot-nodes-all-timeout', '导入后所有节点测速全部显示Timeout超时？系统时间与本地端口冲突排查', '机场节点全部超时排查', 'troubleshooting', 'huanqiuti'],
  ['troubleshoot-connected-no-internet', '显示已连接代理但浏览器打不开任何网页？DNS设置与系统代理冲突定位', '连上机场没网怎么解决', 'troubleshooting', 'huanqiuti'],
  ['troubleshoot-domestic-sites-slow', '挂上梯子后国内淘宝/微信/B站变慢怎么办？分流规则失效典型症状分析', '挂机场国内网站变慢', 'troubleshooting', 'huanqiuti'],
  ['troubleshoot-wechat-qq-conflict', '开启代理后桌面微信或国内网游出现断线重连？端口与直连白名单配置', '代理导致微信游戏断线', 'troubleshooting', 'huanqiuti'],
  ['troubleshoot-system-clock-tls-error', '电脑主板电池没电或时区不对如何静默导致所有VLESS节点握手失败', '系统时间错误导致代理失败', 'troubleshooting', 'huanqiuti'],
  ['troubleshoot-browser-extension-conflict', '浏览器安装了多个代理扩展（如SwitchyOmega）与Clash系统代理抢占冲突解决', 'SwitchyOmega与Clash冲突', 'troubleshooting', 'huanqiuti'],
  ['troubleshoot-antivirus-firewall-block', '杀毒软件或Windows Defender防火墙拦截代理内核放行排查实务', '防火墙拦截代理软件排查', 'troubleshooting', 'huanqiuti'],
  ['troubleshoot-ios-shadowrocket-no-net', 'iPhone小火箭打开开关却无流量通过？本地DNS与配置文件重写检查', '小火箭连上无法上网排查', 'troubleshooting', 'huanqiuti'],
  ['troubleshoot-android-background-kill', '安卓手机锁屏几分钟梯子就断掉？电池优化白名单与常驻通知权限配置', '安卓代理后台被杀解决', 'troubleshooting', 'huanqiuti'],
  ['troubleshoot-isp-udp-qos-throttling', '部分宽带在晚间对特定端口或UDP包限速时的客户端协议切换观察思路', '宽带晚高峰QOS限速排查', 'troubleshooting', 'jilianyun'],
  ['troubleshoot-vless-incompatible-old-app', '提示“Unsupported protocol vless”无法导入节点？一分钟识别旧版客户端并升级', '客户端不支持VLESS报错', 'troubleshooting', 'huanqiuti'],
  ['troubleshoot-double-proxy-loop-error', '同时开了游戏加速器和机场代理导致环路死循环断网的识别与清理方法', '游戏加速器与机场冲突', 'troubleshooting', 'huanqiuti'],
  ['troubleshoot-traffic-draining-too-fast', '100GB流量三天就莫名耗光？排查系统自动更新、云盘备份与BT下载漏网', '机场流量消耗异常排查', 'troubleshooting', 'huanqiuti'],
  ['troubleshoot-github-raw-cdn-routing', 'GitHub头像与Raw文件加载不出但主站正常？补充规则集自定义分流条目', 'GitHub图片加载慢分流', 'troubleshooting', 'huanqiuti'],
  ['troubleshoot-chatgpt-login-loop-check', '访问AI服务遇到频繁人机验证或地区拒绝提示时的节点排查思路', 'AI节点风控提示排查', 'troubleshooting', 'huanqiuti'],
  ['troubleshoot-netflix-proxy-detected', '流媒体提示检测到代理工具时如何理解解锁机制差异而不盲目折腾', '流媒体代理提示原理说明', 'troubleshooting', 'huanqiuti'],
  ['troubleshoot-ipv6-dns-leak-fix', '在开启IPv6的家庭宽带下解决国内DNS抢先解析导致无法访问的问题', 'IPv6宽带代理DNS问题', 'troubleshooting', 'huanqiuti'],
  ['troubleshoot-router-memory-oom-crash', '低内存路由器开启庞大GeoSite规则崩溃重启的精简规则优化手段', '路由器OpenClash内存溢出', 'troubleshooting', 'jilianyun'],
  ['troubleshoot-panel-forgot-password-domain', '收藏的机场登录面板突然打不开怎么排查是本地DNS还是入口变更', '机场登录页打不开排查', 'troubleshooting', 'guangsuyun'],

  // ================= BATCH 6 (40篇 · 风险识别、账务审计、安全防护与长尾问答) =================
  ['airport-runaway-warning-signs-2027', '机场跑路风险识别指南2027：从过度低价营销、长周期预售与社群失联信号辨别', '机场跑路预警避坑', 'risk_safety', 'huanqiuti'],
  ['lingche-airport-1yuan-risk-analysis', '为什么长期过度低于专线成本的“一元机场/一分机场”往往难以持续', '一元机场风险分析', 'risk_safety', 'huanqiuti'],
  ['free-tizi-free-vpn-security-risks', '免费梯子与免费VPN隐藏的数据隐私、流量劫持及节点掺水风险科普', '免费梯子安全性风险', 'risk_safety', 'huanqiuti'],
  ['avoid-3-year-long-term-lockin', '谨慎对待动辄三年五年的超长预付套餐：资金时间风险与弹性对比账', '机场长期年付风险', 'risk_safety', 'huanqiuti'],
  ['fake-speedtest-screenshot-spotting', '如何一眼识破网络上的“PS假测速图”与无时间戳、无宽带环境的刷榜测评', '机场虚假测速识别', 'risk_safety', 'huanqiuti'],
  ['airport-privacy-and-password-hygiene', '注册机场账号的个人隐私防护：独立别名邮箱与不复用重要密码原则', '机场注册隐私安全建议', 'risk_safety', 'huanqiuti'],
  ['account-sharing-consequences-warning', '多人合租拼车一个机场账户的四大隐患：IP并发封禁与账密泄露连坐', '机场账号合租风险', 'risk_safety', 'huanqiuti'],
  ['discontinued-plan-price-history-audit', '为什么评测站必须永久隔离已停售历史套餐数据：从源头杜绝过时低价误导', '机场停售套餐清理规范', 'risk_safety', 'huanqiuti'],
  ['affiliate-disclosure-transparency-standard', '读懂机场推荐博客的推广佣金关系：如何识别客观档案与商业转化边界', '机场评测推广透明度', 'risk_safety', 'huanqiuti'],
  ['payment-gateway-safety-tips-2027', '机场面板充值支付环节安全核查：辨别官方收银台与保留订单截图习惯', '机场充值支付安全提醒', 'risk_safety', 'huanqiuti'],
  ['subscription-token-reset-hygiene', '换电脑或借用他人设备后如何及时重置机场订阅Token保护剩余配额', '机场订阅重置安全操作', 'risk_safety', 'huanqiuti'],
  ['airport-refund-policy-reading-guide', '下单前必看服务条款哪几行：流量重置日、退款条件与不可抗力免责', '机场退款条款怎么看', 'risk_safety', 'huanqiuti'],
  ['telecom-unicom-mobile-broadband-notes', '电信、联通、移动三大国内宽带对跨境入口路由特性差异的常识解读', '三网宽带机场选择差异', 'isp_regional', 'langwang'],
  ['campus-network-eduroam-proxy-tips', '高校校园网认证环境下使用代理客户端的防断线与分流注意细节', '校园网机场配置技巧', 'isp_regional', 'huanqiuti'],
  ['corporate-wifi-strict-firewall-notes', '公司内网严格限制端口环境下如何合规评估代理协议连通特征', '企业内网代理端口限制', 'isp_regional', 'jilianyun'],
  ['hk-jp-sg-us-node-region-roles', '香港、日本、新加坡与美国常见节点地区在日常使用中的典型分工定位', '机场节点地区怎么选', 'isp_regional', 'huanqiuti'],
  ['hong-kong-nodes-for-low-rtt-daily', '为什么日常图文检索用户常把香港或新加坡低跳数地区作为首选分组', '香港新加坡节点区别', 'isp_regional', 'huanqiuti'],
  ['us-nodes-for-ai-and-north-america', '北美美国地区节点在访问特定英文SaaS与学术库时的地理延迟权衡', '美国节点适用场景', 'isp_regional', 'huanqiuti'],
  ['japan-nodes-bandwidth-and-routing', '日本节点在东亚线路结构中常见的承载特点与晚间使用习惯观察', '日本节点特点分析', 'isp_regional', 'huanqiuti'],
  ['peak-hour-20-23-congestion-explained', '晚高峰20:00至23:00跨境带宽为何普遍变紧：公网骨干与专线排队差异', '机场晚高峰为什么卡', 'isp_regional', 'huanqiuti'],
  ['how-to-read-airport-20-brands-ledger', '如何高效使用本站20家品牌总台账：三分钟锁定你的前三个候选品牌', '机场大全2027选型指南', 'longtail_qa', 'huanqiuti'],
  ['top-3-fixed-brands-review-summary', '前三强核心速览：环球梯、大佬云与云界线在2027年各自的核心长板', '2027机场前三名对比', 'longtail_qa', 'huanqiuti'],
  ['brands-with-coupon-codes-summary', '2027十二家带公开优惠码机场核对表：大小写与适用环节备忘录', '有优惠码的机场汇总', 'longtail_qa', 'huanqiuti'],
  ['brands-with-onetime-packs-summary', '支持一次性买断不清零流量包的7家现役品牌全参数精算对照', '买断不清零机场汇总', 'longtail_qa', 'huanqiuti'],
  ['brands-under-100-annual-summary', '年度花费控制在100元以内的七款机场方案横比：流量从50GB到70GB/月', '100元以内年付机场', 'longtail_qa', 'sujie'],
  ['brands-supporting-trojan-summary', '仍旧保留Trojan协议兼容的三家现役核心品牌：极连云、浪网、灵动云横比', '支持Trojan协议的机场', 'longtail_qa', 'jilianyun'],
  ['exact-150gb-monthly-6-brands-match', '同样每月150GB流量配额：6家品牌从¥22到¥30定价差异及协议细节', '150GB月付机场对比', 'longtail_qa', 'yunjixiexian'],
  ['exact-300gb-tier-4-brands-match', '300GB中大流量区间4家品牌横评：环球梯280GB、大佬云、闪跃与暮光加速', '300GB月付机场对比', 'longtail_qa', 'dalaoyun'],
  ['official-url-vs-aff-url-explained', '为什么光速云单独列出独立官网而部分品牌仅列带参注册入口：数据规范解读', '机场官网与推广链接区别', 'longtail_qa', 'guangsuyun'],
  ['client-upgrade-checklist-2027', '2027年仍在使用停更老旧客户端的用户迁移清单：从旧Clash转向新内核', '老旧Clash客户端迁移', 'longtail_qa', 'huanqiuti'],
  ['avoiding-fake-official-clone-sites', '警惕搜索引擎广告位中的高仿机场克隆站：核验HTTPS与Hash参数的习惯', '辨别高仿机场钓鱼网站', 'longtail_qa', 'huanqiuti'],
  ['measuring-your-own-home-network-speed', '教你自己动手用开源测速工具客观评估自家宽带到节点的实际表现', '如何客观测试机场速度', 'longtail_qa', 'huanqiuti'],
  ['difference-between-bandwidth-and-latency', '别把“下载跑满百兆”与“网页秒开低延迟”混为一谈：两个维度的意义', '机场带宽与延迟的区别', 'longtail_qa', 'huanqiuti'],
  ['why-streaming-unlock-changes-often', '为什么流媒体平台解锁状态经常动态变化：不应把单一时点结果当永久承诺', '流媒体解锁为什么会变', 'longtail_qa', 'huanqiuti'],
  ['preparing-for-holiday-network-backup', '重要假期与远程考核前如何检查主备订阅有效期并提前完成流量余量核查', '重要时期网络备份清单', 'longtail_qa', 'huanqiuti'],
  ['mobile-roaming-vs-local-airport-proxy', '跨境商旅期间境外SIM漫游流量与国内机场备用通道的使用场景界限', '出差国外需要用机场吗', 'longtail_qa', 'huanqiuti'],
  ['cleaning-up-unused-proxy-profiles', '长期更换多款客户端后如何清理Windows系统残留代理环境变量与旧证书', '清理Windows代理残留设置', 'longtail_qa', 'huanqiuti'],
  ['understanding-2027-airport-price-trends', '从78档2026-12核验数据看2027专线机场入门价位带：¥18至¥25为主流锚点', '2027机场价格趋势分析', 'longtail_qa', 'huanqiuti'],
  ['how-jichangpaihang2027-updates-data', '机场排行2027数据维护机制说明：来源口径、核验周期与更正反馈流程', '机场排行2027数据说明', 'longtail_qa', 'huanqiuti'],
  ['complete-2027-airport-buyer-handbook', '2027机场选购终极核对手册：十道自检问题帮你在付费前做对最后一步', '2027机场选购总结指南', 'longtail_qa', 'huanqiuti']
];

function getBatchInfo(idx) {
  if (idx < 20) return { batchNumber: 1, batchId: 'TASK 02-01', batchLabel: '第一批（20篇）' };
  if (idx < 40) return { batchNumber: 2, batchId: 'TASK 02-02', batchLabel: '第二批（20篇）' };
  if (idx < 80) return { batchNumber: 3, batchId: 'TASK 02-03', batchLabel: '第三批（40篇）' };
  if (idx < 120) return { batchNumber: 4, batchId: 'TASK 02-04', batchLabel: '第四批（40篇）' };
  if (idx < 160) return { batchNumber: 5, batchId: 'TASK 02-05', batchLabel: '第五批（40篇）' };
  return { batchNumber: 6, batchId: 'TASK 02-06', batchLabel: '第六批（40篇）' };
}

const CLUSTER_LABELS = {
  brand_deep: '品牌深度档案',
  ranking_guide: '榜单与选型索引',
  pricing_guide: '套餐价格精算',
  comparison: '品牌横向对比',
  client_guide: '客户端配置指南',
  tech_protocol: '线路与协议百科',
  scenario_guide: '使用场景选型',
  troubleshooting: '故障诊断排查',
  risk_safety: '风险与合规安全',
  isp_regional: '宽带与节点地理',
  longtail_qa: '综合长尾决策',
};

function main() {
  if (RAW_TOPICS.length !== 200) {
    throw new Error(`Expected exactly 200 topics, got ${RAW_TOPICS.length}`);
  }

  const corpus = fs.existsSync(CORPUS_PATH) ? JSON.parse(fs.readFileSync(CORPUS_PATH, 'utf8')) : [];
  const histTitles = corpus.map((d) => ({
    site: d.site,
    title: (d.title || '').split('|')[0].trim(),
    set: bigrams((d.title || '').split('|')[0].trim()),
    norm: norm((d.title || '').split('|')[0].trim()),
  }));

  const slugSet = new Set();
  const titleSet = new Set();
  const kwSet = new Set();
  const highMatches = [];

  const plan = RAW_TOPICS.map(([slug, title, primaryKeyword, cluster, primaryBrandSlug], idx) => {
    if (slugSet.has(slug)) throw new Error(`Duplicate slug: ${slug}`);
    if (titleSet.has(title)) throw new Error(`Duplicate title: ${title}`);
    if (kwSet.has(primaryKeyword)) throw new Error(`Duplicate primaryKeyword: ${primaryKeyword}`);
    slugSet.add(slug);
    titleSet.add(title);
    kwSet.add(primaryKeyword);

    const tNorm = norm(title);
    const tSet = bigrams(title);
    for (const h of histTitles) {
      if (h.norm && h.norm === tNorm) {
        highMatches.push({ slug, title, matchedSite: h.site, matchedTitle: h.title, dice: 1 });
      } else {
        const d = dice(tSet, h.set);
        if (d >= 0.72) {
          highMatches.push({ slug, title, matchedSite: h.site, matchedTitle: h.title, dice: Number(d.toFixed(3)) });
        }
      }
    }

    const batch = getBatchInfo(idx);
    return {
      order: idx + 1,
      slug,
      url: `/articles/${slug}/`,
      title,
      primaryKeyword,
      cluster,
      clusterLabel: CLUSTER_LABELS[cluster],
      primaryBrandSlug,
      batchNumber: batch.batchNumber,
      batchId: batch.batchId,
      batchLabel: batch.batchLabel,
      requiredFaqCount: 10,
      minFaqHanzi: 50,
      status: 'planned',
    };
  });

  fs.writeFileSync(OUT_PATH, JSON.stringify(plan, null, 2));
  console.log(`Generated ${plan.length} planned articles.`);
  console.log(`Batch breakdown: B1=${plan.filter(p=>p.batchNumber===1).length}, B2=${plan.filter(p=>p.batchNumber===2).length}, B3=${plan.filter(p=>p.batchNumber===3).length}, B4=${plan.filter(p=>p.batchNumber===4).length}, B5=${plan.filter(p=>p.batchNumber===5).length}, B6=${plan.filter(p=>p.batchNumber===6).length}`);
  console.log(`High title similarity matches (>=0.72 Dice) vs 674 historical pages: ${highMatches.length}`);
  if (highMatches.length > 0) {
    console.log(JSON.stringify(highMatches, null, 2));
    process.exitCode = 1;
  }
}

main();
