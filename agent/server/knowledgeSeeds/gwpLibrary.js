/* eslint-disable */
// ⚠️ 自动生成的 CJS 镜像，请勿手改。
// 源文件：agent/src/utils/gwpLibrary.js（GWP 全平台唯一事实源）
// 重新生成：node scripts/sync-gwp-library.js
/**
 * GWP 全球增温潜势系数库 —— 种子与口径路由表
 *
 * 定位：GWP 是「折算参数」，不是「活动排放因子」，因此独立成库——
 *   - 它没有活动单元（activity 不是燃料/物料），不参与因子匹配；
 *   - 它只在核算引擎把「分气体排放量(kgCH₄/kgN₂O/…)」折算成 CO₂e 时被调用。
 *
 * 数据治理规则（重要）：
 *   1) 数据库是唯一数据源：运行时（页面、核算引擎）一律走 /api/factors/gwp 读库，
 *      本文件的 makeGwpDb() 只是「版本化种子 / 导入源」，仅在入库（sync）时被服务端读取。
 *      手工在库里改 GWP 数值会在下次全量覆盖时被冲掉——要改数值请改这里再 sync。
 *   2) 单一事实源：种子只在本文件定义；server 侧由 scripts/sync-gwp-library.js 生成 CJS 镜像，
 *      Python 侧经 gwp_data.py 转成 JSON 复用，禁止任何地方再手写一份 GWP 数值。
 *   3) 双版本并存：AR6（IPCC AR6 WG1 Table 7.15）与 AR5（IPCC AR5 WG1 Table 8.7）。
 *      AR6 数值以 EF 3.1 CF 表（Climate change 方法）逐条核验为准；
 *      AR5 数值以《国家温室气体排放因子数据库（第二版）》05 表逐条核对。
 *   4) AR6 甲烷按「化石源 / 非化石源」拆分（IPCC AR6 明确要求），
 *      AR5 无此拆分，仅提供单一值；跨版本混用时由引擎熔断。
 */


// AR6 数值以 EF 3.1 官方 CF 表（Climate change 方法 = IPCC AR6 GWP-100）逐条核验
// 核验记录：SF₆ 25200（非 24300）、HFC-134a 1530（非 1526）、HFC-43-10mee 1600、CH₄ 29.8/27.0、N₂O 273
const AR6_SRC = {
  dataset: 'EF 3.1 · Climate change（IPCC AR6 WG1 Table 7.15）',
  publisher: '欧盟委员会 JRC · Environmental Footprint 3.1',
  url: 'https://eplca.jrc.ec.europa.eu/LCDN/developerEF.xhtml'
}

// AR5 口径以「国家温室气体排放因子数据库（第二版）05-GWP增温潜势AR5」为准并逐条核对
const NGEF_AR5_SRC = {
  dataset: '国家温室气体排放因子数据库（第二版）· 05-GWP增温潜势AR5（IPCC AR5 WG1 Table 8.7）',
  publisher: '生态环境部、国家统计局',
  url: 'https://data.ncsc.org.cn'
}

// 气体分组：用于口径路由与前端筛选
const GWP_GAS_GROUPS = ['基准气体', '甲烷', '氧化亚氮', 'HFCs', 'PFCs', '其他含氟气体']

/**
 * 与场景/标准的 GWP 口径绑定规则（口径路由表）
 * 匹配顺序：先按 standardCodes 精确命中，再按 scenarioCodes 命中，最后回落到 defaultVersion。
 */
const GWP_VERSION_ROUTING = {
  defaultVersion: 'AR6',
  byScenario: {
    // 欧盟跨境碳调节：官方要求 AR5 口径
    'cbam': 'AR5',
    'eu-cbam': 'AR5',
    // 欧盟产品环境足迹 / EF 3.1 方法学：AR6，且甲烷须区分化石/非化石
    'pef': 'AR6',
    'footprint-eu': 'AR6',
    // 国内标准与组织碳核算：AR6
    'footprint': 'AR6',
    'org-accounting': 'AR6',
    'park-accounting': 'AR6',
    'green-factory': 'AR6',
    'zero-carbon-factory': 'AR6',
    'zcf': 'AR6',
    // 北京碳市场试点：沿用国家清单口径 AR5
    'beijing-carbon': 'AR5'
  },
  byStandard: {
    'ISO14064-1': 'AR6',
    'GB/T 32150': 'AR5',
    'CBAM': 'AR5',
    'PEF': 'AR6'
  },
  // 熔断规则：同一核算方案内禁止混用的组合
  guardRules: [
    { id: 'GWP-MIX-VERSION', level: 'block', desc: '同一核算方案内同时使用 AR5 与 AR6 的 GWP 折算结果' },
    { id: 'GWP-CH4-NO-SPLIT-AR6', level: 'block', desc: 'AR6 口径下甲烷未区分化石源/非化石源' },
    { id: 'GWP-CH4-SPLIT-AR5', level: 'warn', desc: 'AR5 口径下无法区分化石源/非化石源，需人工确认原始气体来源' }
  ]
}

/** 按场景/标准解析应使用的 GWP 版本 */
function resolveGwpVersion(context = {}) {
  const standards = Array.isArray(context.standardCodes) ? context.standardCodes : []
  for (const code of standards) {
    const key = String(code || '').trim()
    if (GWP_VERSION_ROUTING.byStandard[key]) return GWP_VERSION_ROUTING.byStandard[key]
  }
  const scenarios = Array.isArray(context.scenarioCodes) ? context.scenarioCodes : [context.scenario]
  for (const code of scenarios) {
    const key = String(code || '').trim().toLowerCase()
    if (GWP_VERSION_ROUTING.byScenario[key]) return GWP_VERSION_ROUTING.byScenario[key]
  }
  return GWP_VERSION_ROUTING.defaultVersion
}

/** 取全库唯一真值 */
function getGwpDb() {
  return makeGwpDb()
}

/** 按「GB/T 32150 直接用、CBAM、欧盟 PEF/EF、ISO 14064、国内园区/组织碳、北京试点」等场景取版本 */
function resolveGwpVersionByStd(standardCode, scenarioCode) {
  return resolveGwpVersion({ standardCodes: standardCode ? [standardCode] : [], scenario: scenarioCode })
}

/**
 * 纯函数：用给定因子集合折算 CO₂e（不做 IO，便于测试与复用）。
 * @param {Array} factors 因子集合（通常来自数据库）
 */
function convertWithFactors(factors = [], gases = [], context = {}) {
  const version = context.gwpVersion || resolveGwpVersion(context)
  const pool = factors.filter(f => String(f.gwpVersion).toUpperCase() === String(version).toUpperCase())
  const guards = []
  let total = 0
  const details = []

  gases.forEach((item) => {
    const gas = String((item && item.gas) || '').trim()
    const amount = Number((item && item.amount) ?? 0) || 0
    const key = gas.toLowerCase()
    let candidates = pool.filter(f => String(f.gasSymbol).toLowerCase() === key)
    if (!candidates.length) {
      candidates = pool.filter(f => String(f.name).toLowerCase().includes(key))
    }
    let hit = null
    if (candidates.length === 1) {
      hit = candidates[0]
    } else if (candidates.length > 1) {
      // 甲烷等拆分气体：按来源类型匹配
      const kind = item && item.sourceKind
      if (kind) {
        hit = candidates.find(f => String(f.techInfo).includes(kind === 'fossil' ? '化石源' : '非化石源')) || null
      }
      if (!hit) {
        const ruleId = version === 'AR6' ? 'GWP-CH4-NO-SPLIT-AR6' : 'GWP-CH4-SPLIT-AR5'
        const rule = GWP_VERSION_ROUTING.guardRules.find(r => r.id === ruleId)
        guards.push({ id: ruleId, level: (rule && rule.level) || 'warn', gas, message: (rule && rule.desc) || ruleId })
      }
    } else if (!candidates.length) {
      guards.push({ id: 'GWP-GAS-NOT-FOUND', level: 'block', gas, message: `库中未找到气体 ${gas}（版本 ${version}）` })
    }
    const factor = hit ? Number(hit.value) : 0
    const co2e = amount * factor
    total += co2e
    details.push({ gas, amount, factor, factorId: hit ? hit.factorId : null, co2e, matched: !!hit })
  })

  return { total, version, details, guards }
}

/**
 * 分气体折算 CO₂e 的唯一入口：**因子从数据库取**（同步包装版见 gwpRuntime.js）。
 * 浏览器/Node 均可用（内部调用 /api/factors/gwp 读库）。
 * 注意：这里不再回落到 makeGwpDb()，库里没有就是没有，避免“代码常量”与“库”两份数据打架。
 * @param {Array<{gas:string, amount:number, sourceKind?:'fossil'|'non-fossil'}>} gases 分气体排放量（kg）
 * @param {object} context { gwpVersion?:'AR5'|'AR6', scenario?, standardCodes?, scenarioCodes? }
 */
async function convertToCO2e(gases = [], context = {}) {
  const { fetchGwpFactorsFromDb } = await import('./gwpRuntime')
  const factors = await fetchGwpFactorsFromDb()
  return convertWithFactors(factors, gases, context)
}

/**
 * 工厂函数：默认数据与 localStorage 迁移共用，保证两处数据一致
 */
/**
 * 全平台 AR6 GWP 数值的 JS 镜像——**仅供后端/脚本在无库时兜底**。
 * 运行时前端不读这里：前端一律走 /api/factors/gwp。
 */
function makeGwpDb() {
  const AR6 = (factorId, activityId, name, gasSymbol, gasGroup, value, gasUnit, techInfo, tags) => ({
    factorId, activityId, name,
    category: '转换系数',
    gasSymbol, gasGroup, gwpVersion: 'AR6',
    activityUnit: `kg${gasUnit}`,
    value,
    factorUnit: `kgCO₂e/kg${gasUnit}`,
    gasType: 'CO₂e', region: '全球', year: '2021',
    authoritative: true,
    techRoute: 'GWP折算',
    source: AR6_SRC,
    tags: ['GWP', '折算系数', gasSymbol, 'AR6', ...tags],
    techInfo: `AR6 GWP-100 · ${techInfo}`
  })

  const AR5 = (factorId, activityId, name, gasSymbol, gasGroup, value, gasUnit, techInfo, tags) => ({
    factorId, activityId, name,
    category: '转换系数',
    gasSymbol, gasGroup, gwpVersion: 'AR5',
    activityUnit: `kg${gasUnit}`,
    value,
    factorUnit: `kgCO₂e/kg${gasUnit}`,
    gasType: 'CO₂e', region: '全球', year: '2013',
    authoritative: true,
    techRoute: 'GWP折算',
    source: NGEF_AR5_SRC,
    tags: ['GWP', '折算系数', gasSymbol, 'AR5', ...tags],
    techInfo: `AR5 GWP-100 · ${techInfo}`
  })

  const factors = [
    // ===== AR6 (IPCC AR6 WG1 Table 7.15) =====
    AR6('GWP-CV-001', 'gwp_co2', '二氧化碳（CO₂）', 'CO₂', '基准气体', '1', 'CO₂', '基准气体（定义为1）', ['二氧化碳']),
    AR6('GWP-CV-002', 'gwp_ch4-fossil', '甲烷（化石源）', 'CH₄', '甲烷', '29.8', 'CH₄', '化石源甲烷口径（含甲烷氧化为CO₂的间接贡献）', ['甲烷', '化石源']),
    AR6('GWP-CV-003', 'gwp_ch4-non-fossil', '甲烷（非化石源）', 'CH₄', '甲烷', '27.0', 'CH₄', '非化石源（生物质源）甲烷口径', ['甲烷', '非化石源', '生物质']),
    AR6('GWP-CV-004', 'gwp_n2o', '氧化亚氮（N₂O）', 'N₂O', '氧化亚氮', '273', 'N₂O', 'GWP-100', ['氧化亚氮']),
    // HFCs
    AR6('GWP-CV-005', 'gwp_hfc-134a', 'HFC-134a（R134a）', 'HFC-134a', 'HFCs', '1530', 'HFC-134a', '常用制冷剂（汽车空调、冷水机组）', ['HFC', '制冷剂']),
    AR6('GWP-CV-009', 'gwp_hfc-23', 'HFC-23（氟仿）', 'HFC-23', 'HFCs', '14600', 'HFC-23', 'HCFC-22 生产副产物，制冷剂原料', ['HFC', '制冷剂', '副产物']),
    AR6('GWP-CV-010', 'gwp_hfc-32', 'HFC-32（R32）', 'HFC-32', 'HFCs', '771', 'HFC-32', '低 GWP 替代制冷剂', ['HFC', '制冷剂']),
    AR6('GWP-CV-011', 'gwp_hfc-125', 'HFC-125（R125）', 'HFC-125', 'HFCs', '3740', 'HFC-125', '混合制冷剂组分（R410A/R404A）', ['HFC', '制冷剂']),
    AR6('GWP-CV-012', 'gwp_hfc-143a', 'HFC-143a（R143a）', 'HFC-143a', 'HFCs', '5810', 'HFC-143a', '混合制冷剂组分（R404A/R507A）', ['HFC', '制冷剂']),
    AR6('GWP-CV-013', 'gwp_hfc-152a', 'HFC-152a（R152a）', 'HFC-152a', 'HFCs', '164', 'HFC-152a', '气雾推进剂、低温制冷剂', ['HFC', '制冷剂']),
    AR6('GWP-CV-014', 'gwp_hfc-227ea', 'HFC-227ea（FM-200）', 'HFC-227ea', 'HFCs', '3600', 'HFC-227ea', '洁净气体灭火剂', ['HFC', '灭火剂']),
    AR6('GWP-CV-015', 'gwp_hfc-236fa', 'HFC-236fa', 'HFC-236fa', 'HFCs', '8690', 'HFC-236fa', '灭火剂、特殊制冷剂', ['HFC', '灭火剂']),
    AR6('GWP-CV-016', 'gwp_hfc-245fa', 'HFC-245fa', 'HFC-245fa', 'HFCs', '962', 'HFC-245fa', '发泡剂（聚氨酯硬泡）', ['HFC', '发泡剂']),
    AR6('GWP-CV-017', 'gwp_hfc-365mfc', 'HFC-365mfc', 'HFC-365mfc', 'HFCs', '914', 'HFC-365mfc', '发泡剂', ['HFC', '发泡剂']),
    AR6('GWP-CV-018', 'gwp_hfc-4310mee', 'HFC-43-10mee', 'HFC-43-10mee', 'HFCs', '1600', 'HFC-43-10mee', '清洗剂、电子行业溶剂', ['HFC', '清洗剂']),
    // PFCs
    AR6('GWP-CV-008', 'gwp_cf4', '四氟化碳（CF₄）', 'CF₄', 'PFCs', '7380', 'CF₄', '铝冶炼阳极效应副产、半导体刻蚀', ['PFC', '铝冶炼', '半导体']),
    AR6('GWP-CV-019', 'gwp_c2f6', '六氟乙烷（C₂F₆）', 'C₂F₆', 'PFCs', '12400', 'C₂F₆', '铝冶炼阳极效应副产、半导体刻蚀', ['PFC', '铝冶炼', '半导体']),
    AR6('GWP-CV-020', 'gwp_c3f8', '八氟丙烷（C₃F₈）', 'C₃F₈', 'PFCs', '9290', 'C₃F₈', '半导体刻蚀/清洗', ['PFC', '半导体']),
    AR6('GWP-CV-021', 'gwp_c4f10', '全氟丁烷（C₄F₁₀）', 'C₄F₁₀', 'PFCs', '10000', 'C₄F₁₀', '半导体刻蚀、电子检漏', ['PFC', '半导体']),
    AR6('GWP-CV-022', 'gwp_c5f12', '全氟戊烷（C₅F₁₂）', 'C₅F₁₂', 'PFCs', '9220', 'C₅F₁₂', '半导体刻蚀、数据中心两相冷却', ['PFC', '半导体', '数据中心']),
    AR6('GWP-CV-023', 'gwp_c6f14', '全氟己烷（C₆F₁₄）', 'C₆F₁₄', 'PFCs', '8620', 'C₆F₁₄', '半导体刻蚀、数据中心两相冷却', ['PFC', '半导体', '数据中心']),
    AR6('GWP-CV-024', 'gwp_c7f16', '全氟庚烷（C₇F₁₆）', 'C₇F₁₆', 'PFCs', '8410', 'C₇F₁₆', '半导体刻蚀、电子检漏', ['PFC', '半导体']),
    AR6('GWP-CV-025', 'gwp_c8f18', '全氟辛烷（C₈F₁₈）', 'C₈F₁₈', 'PFCs', '8260', 'C₈F₁₈', '电子检漏液', ['PFC', '半导体']),
    AR6('GWP-CV-026', 'gwp_c-c4f8', '八氟环丁烷（c-C₄F₈）', 'c-C₄F₈', 'PFCs', '10200', 'c-C₄F₈', '半导体等离子刻蚀', ['PFC', '半导体']),
    // 其他含氟气体
    AR6('GWP-CV-006', 'gwp_sf6', '六氟化硫（SF₆）', 'SF₆', '其他含氟气体', '25200', 'SF₆', '高压电气设备绝缘/灭弧气体（GIS）', ['SF₆', '电气绝缘']),
    AR6('GWP-CV-007', 'gwp_nf3', '三氟化氮（NF₃）', 'NF₃', '其他含氟气体', '17400', 'NF₃', '半导体/光伏制造刻蚀与清洗工艺', ['NF₃', '半导体', '光伏']),

    // ===== AR5 (IPCC AR5 WG1 Table 8.7 · 国家库第二版核对) =====
    AR5('GWP-CV-101', 'gwp_ch4_ar5', '甲烷（AR5，不区分来源）', 'CH₄', '甲烷', '28', 'CH₄', 'AR5 未区分化石/非化石源，CBAM 等 AR5 口径场景调用', ['甲烷', 'AR5对照']),
    AR5('GWP-CV-102', 'gwp_n2o_ar5', '氧化亚氮（AR5）', 'N₂O', '氧化亚氮', '265', 'N₂O', 'CBAM 等 AR5 口径场景调用', ['氧化亚氮', 'AR5对照']),
    // HFCs
    AR5('GWP-CV-103', 'gwp_hfc-23_ar5', 'HFC-23（AR5）', 'HFC-23', 'HFCs', '12400', 'HFC-23', 'HCFC-22 生产副产物', ['HFC', 'AR5对照']),
    AR5('GWP-CV-104', 'gwp_hfc-32_ar5', 'HFC-32（AR5）', 'HFC-32', 'HFCs', '677', 'HFC-32', '低 GWP 替代制冷剂', ['HFC', 'AR5对照']),
    AR5('GWP-CV-105', 'gwp_hfc-125_ar5', 'HFC-125（AR5）', 'HFC-125', 'HFCs', '3170', 'HFC-125', '混合制冷剂组分', ['HFC', 'AR5对照']),
    AR5('GWP-CV-106', 'gwp_hfc-134a_ar5', 'HFC-134a（AR5）', 'HFC-134a', 'HFCs', '1300', 'HFC-134a', '常用制冷剂', ['HFC', '制冷剂', 'AR5对照']),
    AR5('GWP-CV-107', 'gwp_hfc-143a_ar5', 'HFC-143a（AR5）', 'HFC-143a', 'HFCs', '4800', 'HFC-143a', '混合制冷剂组分', ['HFC', 'AR5对照']),
    AR5('GWP-CV-108', 'gwp_hfc-152a_ar5', 'HFC-152a（AR5）', 'HFC-152a', 'HFCs', '138', 'HFC-152a', '气雾推进剂', ['HFC', 'AR5对照']),
    AR5('GWP-CV-109', 'gwp_hfc-227ea_ar5', 'HFC-227ea（AR5）', 'HFC-227ea', 'HFCs', '3350', 'HFC-227ea', '洁净气体灭火剂', ['HFC', '灭火剂', 'AR5对照']),
    AR5('GWP-CV-110', 'gwp_hfc-236fa_ar5', 'HFC-236fa（AR5）', 'HFC-236fa', 'HFCs', '8060', 'HFC-236fa', '灭火剂', ['HFC', 'AR5对照']),
    AR5('GWP-CV-111', 'gwp_hfc-245fa_ar5', 'HFC-245fa（AR5）', 'HFC-245fa', 'HFCs', '858', 'HFC-245fa', '发泡剂', ['HFC', 'AR5对照']),
    AR5('GWP-CV-112', 'gwp_hfc-365mfc_ar5', 'HFC-365mfc（AR5）', 'HFC-365mfc', 'HFCs', '804', 'HFC-365mfc', '发泡剂', ['HFC', 'AR5对照']),
    // PFCs
    AR5('GWP-CV-113', 'gwp_cf4_ar5', 'CF₄（AR5）', 'CF₄', 'PFCs', '6630', 'CF₄', '铝冶炼阳极效应副产', ['PFC', 'AR5对照']),
    AR5('GWP-CV-114', 'gwp_c2f6_ar5', 'C₂F₆（AR5）', 'C₂F₆', 'PFCs', '11100', 'C₂F₆', '铝冶炼阳极效应副产', ['PFC', 'AR5对照']),
    // 其他含氟气体
    AR5('GWP-CV-115', 'gwp_sf6_ar5', '六氟化硫（AR5）', 'SF₆', '其他含氟气体', '23500', 'SF₆', '高压电气设备绝缘/灭弧气体', ['SF₆', '电气绝缘', 'AR5对照']),
    AR5('GWP-CV-116', 'gwp_nf3_ar5', '三氟化氮（AR5）', 'NF₃', '其他含氟气体', '16100', 'NF₃', '半导体刻蚀与清洗', ['NF₃', '半导体', 'AR5对照'])
  ]

  return {
    id: 'GWP',
    name: 'GWP 全球增温潜势系数库',
    type: '参数库',
    publisher: 'IPCC',
    region: '全球',
    version: 'AR6 Table 7.15 + AR5 Table 8.7',
    factorCount: factors.length,
    status: '启用',
    sourceTier: 1,
    icon: 'el-icon-odometer',
    color: '#00A8A0',
    formatDesc: '温室气体折算参数库（非活动排放因子） · AR5/AR6 双版本并存且为全平台唯一事实源 · 不参与智能体活动匹配，由核算引擎分气体折算CO₂e时按标准要求选版本调用（CBAM用AR5、ISO14064/PEF用AR6）；AR6 甲烷按化石源/非化石源拆分，跨版本混用由引擎熔断',
    extraColumns: [
      { key: 'gasSymbol', label: '气体', width: 110, align: 'center' },
      { key: 'gasGroup', label: '气体类别', width: 110, align: 'center' },
      { key: 'gwpVersion', label: 'GWP版本', width: 90, align: 'center' }
    ],
    factors
  }
}

module.exports = {
  GWP_GAS_GROUPS,
  GWP_VERSION_ROUTING,
  resolveGwpVersion,
  getGwpDb,
  resolveGwpVersionByStd,
  convertWithFactors,
  convertToCO2e,
  makeGwpDb,
  default: makeGwpDb
}
