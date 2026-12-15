/**
 * 核算公式库 · 种子数据（前端设计版）
 *
 * 定位（来自用户 m01167）：碳核算规则中心 —— 统一管理计算口径、变量契约和版本，
 * 由计算引擎执行，由任务快照保证结果可复现。不是公式展示页，不是计算引擎，不是标准原文库。
 *
 * ── 与 v1（formulaLibrary.js）的核心差异 ─────────────────────────────
 *  v1：一条记录 = 一个公式，既是「业务语义」又是「实现版本」，一改就覆盖历史。
 *  v2：拆成三层
 *       计算需求（场景 + 边界 + 对象 + 指标 + 方法 + 标准版本）
 *         └── 公式族（稳定的业务语义，不含表达式）
 *               └── 公式版本（发布后不可变，含表达式 / 变量契约 / 因子依赖 / 舍入）
 *
 * ── 借鉴来源 ────────────────────────────────────────────────────────
 *  · MetricFlow  : metricType 五分类 simple/ratio/derived/cumulative/conversion；
 *                  derived 必须显式声明 inputMetrics；grain 定义期声明、查询期只能 roll up 更粗。
 *  · DHIS2       : 聚合语义由「表达式里的括号」表达，不靠给参数打层级标签。
 *  · Edilec/OPA  : 规则包发布不可变 + 内容摘要 digest；生效区间左闭右开；
 *                  决策记录必须存「解析后的版本坐标」，不能存「latest / 当前版本」别名。
 *  · UNDP 教训  : 不可变校验必须在 API 层强制，UI 层提示不算；停用前要能查依赖方。
 *
 * ── 三条硬约束（对应上线验收标准）───────────────────────────────────
 *  A1 已发布版本不可编辑（publishedAt 非空即锁定，只能「新建版本」或「停用」）
 *  A3 单位闭合：等式两侧量纲必须一致，不匹配在保存时阻断
 *  A4 未核对的 standardFormulas 不能进入「已发布」状态
 *
 * 前端原型数据存 localStorage['cfp_formula_library_design']，此文件为兜底种子。
 */

// ─────────────────────────────────────────────────────────────────────
// 一、编码字典
// ─────────────────────────────────────────────────────────────────────

/** 场景 */
export const V2_SCENARIOS = [
  { code: 'ORG', name: '组织碳核算', icon: 'el-icon-office-building' },
  { code: 'PARK', name: '园区碳核算', icon: 'el-icon-school' },
  { code: 'PCF', name: '产品碳足迹', icon: 'el-icon-s-marketing' },
  { code: 'PEF', name: '产品环境足迹', icon: 'el-icon-data-analysis' },
  { code: 'BJ', name: '北京碳市场', icon: 'el-icon-s-flag' },
  { code: 'ZCF', name: '零碳工厂', icon: 'el-icon-sunny' },
  { code: 'GF', name: '绿色工厂', icon: 'el-icon-grape' },
  { code: 'UTIL', name: '通用口径', icon: 'el-icon-set-up' },
  { code: 'RPT', name: '报告引用', icon: 'el-icon-document-checked' }
]

/** 核算边界 */
export const V2_BOUNDARIES = [
  { code: 'B-ORG-OPER', name: '运营控制权', scenario: 'ORG' },
  { code: 'B-ORG-EQ', name: '股权比例', scenario: 'ORG' },
  { code: 'B-PARK-ADMIN', name: '园区行政边界', scenario: 'PARK' },
  { code: 'B-PCF-CRADLE', name: '摇篮到大门', scenario: 'PCF' },
  { code: 'B-PCF-GATE', name: '摇篮到坟墓', scenario: 'PCF' },
  { code: 'B-PEF-CRADLE', name: '摇篮到大门', scenario: 'PEF' },
  { code: 'B-BJ-FAC', name: '北京管控企业边界', scenario: 'BJ' },
  { code: 'B-FAC-ALL', name: '厂区边界', scenario: 'ZCF' }
]

/**
 * 核算对象：层级 + 产品类层级（flow / process / product）
 * 层级只用于「目录展示」与「报告下钻」，不作为计算键——计算键见 demand.key。
 */
export const V2_OBJECTS = [
  { code: 'O-SRC', name: '排放源', level: 'source', children: [
    { code: 'O-SRC-FUEL', name: '燃料燃烧源' },
    { code: 'O-SRC-ELEC', name: '外购电力' },
    { code: 'O-SRC-HEAT', name: '外购热力/蒸汽' },
    { code: 'O-SRC-PROC', name: '过程排放源' },
    { code: 'O-SRC-FUGI', name: '逃逸排放源' },
    { code: 'O-SRC-BIO', name: '生物质燃烧源' }
  ] },
  { code: 'O-UNIT', name: '排放单元', level: 'unit', children: [
    { code: 'O-UNIT-BOILER', name: '锅炉设施' },
    { code: 'O-UNIT-METER', name: '计量单元' }
  ] },
  { code: 'O-CAT', name: '排放类别', level: 'category' },
  { code: 'O-ORG', name: '组织整体', level: 'org' },
  { code: 'O-PARK', name: '园区整体', level: 'org' },
  { code: 'O-ENERGY', name: '能源品种', level: 'org' },
  { code: 'O-FLOW', name: '产品流', level: 'flow', productLevel: 'flow' },
  { code: 'O-PROC', name: '单元过程', level: 'process', productLevel: 'process' },
  { code: 'O-PRODUCT', name: '产品', level: 'product', productLevel: 'product' },
  { code: 'O-FAC', name: '工厂整体', level: 'org' }
]

/** 计算方法（计算键的组成之一） */
export const V2_METHODS = [
  { code: 'M-EF', name: '排放因子法' },
  { code: 'M-MASS', name: '质量平衡法' },
  { code: 'M-MEAS', name: '实测法' },
  { code: 'M-DEFAULT', name: '缺省值法' },
  { code: 'M-FRACTION', name: '占比法' },
  { code: 'M-ALLOC', name: '分配法' },
  { code: 'M-BENCHMARK', name: '基准线法' },
  { code: 'M-TIMESPACE', name: '分时分区因子法' }
]

/** 结果用途，与 metricType 正交 */
export const V2_KINDS = [
  { code: 'emission', name: '排放量' },
  { code: 'indicator', name: '指标值' },
  { code: 'aggregation', name: '汇总值' },
  { code: 'conversion', name: '折算值' }
]

/** 对象类型：稳定分类，不含公式表达式 */
export const V2_OBJECT_TYPES = [
  { objectTypeCode: 'OT-UTIL-FUEL', scenario: 'UTIL', name: '燃料燃烧', objectCode: 'O-SRC-FUEL', status: 'active', owner: '碳核算规则组' },
  { objectTypeCode: 'OT-UTIL-ELEC', scenario: 'UTIL', name: '外购电力', objectCode: 'O-SRC-ELEC', status: 'active', owner: '碳核算规则组' },
  { objectTypeCode: 'OT-UTIL-HEAT', scenario: 'UTIL', name: '外购热力/蒸汽', objectCode: 'O-SRC-HEAT', status: 'active', owner: '碳核算规则组' },
  { objectTypeCode: 'OT-UTIL-PROC', scenario: 'UTIL', name: '工业生产过程', objectCode: 'O-SRC-PROC', status: 'active', owner: '碳核算规则组' },
  { objectTypeCode: 'OT-ORG-CAT', scenario: 'ORG', name: '排放类别', objectCode: 'O-CAT', status: 'active', owner: '碳核算规则组', aggregate: true },
  { objectTypeCode: 'OT-ORG-ORG', scenario: 'ORG', name: '组织整体', objectCode: 'O-ORG', status: 'active', owner: '碳核算规则组', aggregate: true },
  { objectTypeCode: 'OT-PARK-PARK', scenario: 'PARK', name: '园区整体', objectCode: 'O-PARK', status: 'active', owner: '园区碳规则组', aggregate: true },
  { objectTypeCode: 'OT-PARK-ENERGY', scenario: 'PARK', name: '能源品种', objectCode: 'O-ENERGY', status: 'active', owner: '园区碳规则组' },
  { objectTypeCode: 'OT-PCF-FLOW', scenario: 'PCF', name: '产品流', objectCode: 'O-FLOW', status: 'active', owner: '产品碳足迹组' },
  { objectTypeCode: 'OT-PCF-PROC', scenario: 'PCF', name: '单元过程', objectCode: 'O-PROC', status: 'active', owner: '产品碳足迹组' },
  { objectTypeCode: 'OT-PCF-PRODUCT', scenario: 'PCF', name: '产品', objectCode: 'O-PRODUCT', status: 'active', owner: '产品碳足迹组' },
  { objectTypeCode: 'OT-BJ-FAC', scenario: 'BJ', name: '工厂整体', objectCode: 'O-FAC', status: 'active', owner: '北京碳市场组', aggregate: true },
  { objectTypeCode: 'OT-ZCF-FAC', scenario: 'ZCF', name: '工厂整体', objectCode: 'O-FAC', status: 'active', owner: '工厂评价组', aggregate: true },
  { objectTypeCode: 'OT-GF-FAC', scenario: 'GF', name: '工厂整体', objectCode: 'O-FAC', status: 'active', owner: '工厂评价组', aggregate: true }
]

/** 具体排放源对象：只保存实例参数与绑定，不复制公式 */
export const V2_SOURCE_OBJECTS = [
  { sourceObjectCode: 'SRC-NATURAL-GAS', objectTypeCode: 'OT-UTIL-FUEL', name: '天然气', activityBasis: 'collectModel.fuel.naturalGas', factorMatch: 'EF-FUEL-NATURALGAS', standardCodes: 'GHG Protocol', status: 'active' },
  { sourceObjectCode: 'SRC-DIESEL', objectTypeCode: 'OT-UTIL-FUEL', name: '柴油', activityBasis: 'collectModel.fuel.diesel', factorMatch: 'EF-FUEL-DIESEL', standardCodes: 'GHG Protocol', status: 'active' },
  { sourceObjectCode: 'SRC-GRID-NET', objectTypeCode: 'OT-UTIL-ELEC', name: '净购入电力', activityBasis: 'collectModel.electricity.net', factorMatch: 'EF-GRID-*', standardCodes: 'GHG Protocol', status: 'active' },
  { sourceObjectCode: 'SRC-PURCHASED-HEAT', objectTypeCode: 'OT-UTIL-HEAT', name: '外购热力', activityBasis: 'collectModel.heat.purchased', factorMatch: 'EF-HEAT-*', standardCodes: 'GHG Protocol', status: 'active' },
  { sourceObjectCode: 'SRC-CLINKER', objectTypeCode: 'OT-UTIL-PROC', name: '水泥熟料煅烧', activityBasis: 'collectModel.process.clinker', factorMatch: 'EF-PROC-CLINKER', standardCodes: 'GHG Protocol', status: 'active' }
]

/** 公共参数组：对象类型/场景级可复用字段契约（跨指标共享口径）；公式版本内的独立参数在指标版本 inputs 里维护 */
export const V2_PARAM_GROUPS = [
  { paramGroupCode: 'PG-FUEL-COMBUSTION', version: 'v1.0.0', name: '燃料燃烧参数组', dimension: 'emission', status: 'published', effectiveFrom: '2026-01-08', fields: [
    { symbol: 'AD', name: '燃料消耗量', unit: 't', dimension: 'mass', required: true, defaultValue: '' },
    { symbol: 'EF', name: '排放因子', unit: 'tCO₂/t', dimension: 'emission/mass', required: true, defaultValue: '' }
  ] },
  { paramGroupCode: 'PG-ELEC-NET', version: 'v1.0.0', name: '外购电力参数组', dimension: 'emission', status: 'published', effectiveFrom: '2026-01-08', fields: [
    { symbol: 'AD', name: '净购入电量', unit: 'MWh', dimension: 'energy', required: true, defaultValue: '' },
    { symbol: 'EF', name: '电网排放因子', unit: 'tCO₂/MWh', dimension: 'emission/energy', required: true, defaultValue: '' }
  ] },
  { paramGroupCode: 'PG-HEAT-NET', version: 'v1.0.0', name: '外购热力参数组', dimension: 'emission', status: 'published', effectiveFrom: '2026-01-08', fields: [
    { symbol: 'AD', name: '外购热力量', unit: 'GJ', dimension: 'energy', required: true, defaultValue: '' },
    { symbol: 'EF', name: '热力排放因子', unit: 'tCO₂/GJ', dimension: 'emission/energy', required: true, defaultValue: '' }
  ] },
  { paramGroupCode: 'PG-PROC-INPUT', version: 'v1.0.0', name: '工业生产过程参数组', dimension: 'emission', status: 'published', effectiveFrom: '2026-01-08', fields: [
    { symbol: 'AD', name: '原料投入量', unit: 't', dimension: 'mass', required: true, defaultValue: '' },
    { symbol: 'EF', name: '过程排放因子', unit: 'tCO₂/t', dimension: 'emission/mass', required: true, defaultValue: '' }
  ] }
]

/** 对象公式绑定：对象类型级默认绑定与具体对象绑定 */
export const V2_OBJECT_BINDINGS = [
  { bindingCode: 'BIND-FUEL-COMMON', objectTypeCode: 'OT-UTIL-FUEL', sourceObjectCode: '', familyCode: 'CALC-UTIL-FUEL-E',
    indicatorCode: 'I-E',
    kind: 'emission',
    boundary: 'B-ORG-OPER',
    method: 'M-EF', versionPolicy: 'published', paramGroupCode: 'PG-FUEL-COMBUSTION', paramGroupVersion: 'v1.0.0', factorPolicy: 'pin' },
  { bindingCode: 'BIND-ELEC-COMMON', objectTypeCode: 'OT-UTIL-ELEC', sourceObjectCode: '', familyCode: 'CALC-UTIL-ELEC-E',
    indicatorCode: 'I-E',
    kind: 'emission',
    boundary: 'B-ORG-OPER',
    method: 'M-EF', versionPolicy: 'published', paramGroupCode: 'PG-ELEC-NET', paramGroupVersion: 'v1.0.0', factorPolicy: 'pin' },
  { bindingCode: 'BIND-HEAT-COMMON', objectTypeCode: 'OT-UTIL-HEAT', sourceObjectCode: '', familyCode: 'CALC-UTIL-HEAT-E',
    indicatorCode: 'I-E',
    kind: 'emission',
    boundary: 'B-ORG-OPER',
    method: 'M-EF', versionPolicy: 'published', paramGroupCode: 'PG-HEAT-NET', paramGroupVersion: 'v1.0.0', factorPolicy: 'pin' },
  { bindingCode: 'BIND-PROC-COMMON', objectTypeCode: 'OT-UTIL-PROC', sourceObjectCode: '', familyCode: 'CALC-UTIL-PROC-E',
    indicatorCode: 'I-E',
    kind: 'emission',
    boundary: 'B-ORG-OPER',
    method: 'M-EF', versionPolicy: 'published', paramGroupCode: 'PG-PROC-INPUT', paramGroupVersion: 'v1.0.0', factorPolicy: 'pin' },
  { bindingCode: 'BIND-SRC-NATURAL-GAS', objectTypeCode: 'OT-UTIL-FUEL', sourceObjectCode: 'SRC-NATURAL-GAS', familyCode: 'CALC-UTIL-FUEL-E', versionPolicy: 'published', paramGroupCode: 'PG-FUEL-COMBUSTION', paramGroupVersion: 'v1.0.0', factorPolicy: 'pin' },
  { bindingCode: 'BIND-SRC-DIESEL', objectTypeCode: 'OT-UTIL-FUEL', sourceObjectCode: 'SRC-DIESEL', familyCode: 'CALC-UTIL-FUEL-E', versionPolicy: 'published', paramGroupCode: 'PG-FUEL-COMBUSTION', paramGroupVersion: 'v1.0.0', factorPolicy: 'pin' }
]

/**
 * 指标类型 —— 直接沿用 MetricFlow 五分类
 * simple      对数据字段直接聚合（agg + expr）
 * ratio       分子 ÷ 分母（numerator / denominator 必填）
 * derived     引用其他指标（expr + inputMetrics 必填）
 * cumulative  窗口累计（inputMetric + window）
 * conversion  转化类（业务特有，碳场景基本不用，保留以便扩展）
 */
export const V2_METRIC_TYPES = [
  { code: 'simple', name: '基础指标', desc: '对字段直接聚合：agg + expr', color: '#409eff' },
  { code: 'ratio', name: '比率指标', desc: '分子 ÷ 分母，两个输入必填', color: '#67c23a' },
  { code: 'derived', name: '派生指标', desc: '表达式引用其他指标，inputMetrics 必填', color: '#e6a23c' },
  { code: 'cumulative', name: '累计指标', desc: '按窗口累计，inputMetric + window', color: '#909399' },
  { code: 'conversion', name: '转化指标', desc: '基准事件 → 转化事件的间隔与比率', color: '#f56c6c' }
]

/**
 * 执行方式 —— 三分类（对应「不要把复杂计算都塞进表达式」）
 * expression 受控表达式语法，引擎解析
 * engine     引擎算子（Σ 汇总 / 共产品分配 / GWP 折算 / 分时分区电力…）
 * manual     无标准公式、只能人工依据材料判断，不伪装成计算结果
 */
export const V2_EXEC_MODES = [
  { code: 'expression', name: '受控表达式', color: '#409eff' },
  { code: 'engine', name: '引擎算子', color: '#e6a23c' },
  { code: 'manual', name: '人工确认', color: '#909399' }
]

/** 引擎算子登记表（算子名 → 归属引擎 / 版本 / 说明） */
export const V2_ENGINE_OPS = [
  { code: 'OP-SUM-SCOPE', name: '范围汇总求和', engineVersion: 'engine-1.4.0', desc: '在某核算范围内对下级指标求和；求和粒度取子项天然粒度，不能反向拆解' },
  { code: 'OP-ALLOC-COPRODUCT', name: '共产品分配', engineVersion: 'engine-1.4.0', desc: '按质量/经济/能量分配；分母必须包含全部产物，分配后之和必须等于过程排放' },
  { code: 'OP-GWP-CONVERT', name: 'GWP 折算', engineVersion: 'engine-1.2.1', desc: '按 AR6 100a 的 GWP 系数折算为 CO₂e' },
  { code: 'OP-TIMESPACE-ELEC', name: '分时分区电力', engineVersion: 'engine-1.3.0', desc: '按小时级电网因子与受入电量加权计算间接排放' },
  { code: 'OP-CONVERT-UNIT', name: '单位折算', engineVersion: 'engine-1.0.0', desc: '标准煤 / 焦耳 / 汽水等物理量单位换算' },
  { code: 'OP-BENCHMARK-CAP', name: '基准线配额', engineVersion: 'engine-1.4.0', desc: '产出量 × 行业基准值 × 调控系数' }
]

/**
 * 发布状态机（元维护者直管，**刻意不做审批流**）
 * 草稿 ——发布→ 已发布 ——停用→ 已停用 ——恢复→ 已发布
 * 已发布 ——新草稿→ 已发布（旧版本保留，服务历史任务）
 *
 * 不做审批的理由：公式库是管理元维护的内部资产，维护者本人就是唯一权威。
 * 但「不做审批」不等于「不设门禁」——发布前必须过硬校验，见 GATE_RULES。
 */
export const V2_STATUS = {
  draft: { name: '草稿', color: '#909399', type: 'info' },
  published: { name: '已发布', color: '#67c23a', type: 'success' },
  retired: { name: '已停用', color: '#c0c4cc', type: 'info' }
}

/**
 * 字段分区 —— 决定「已发布版本能不能原地改」的唯一依据
 *
 * 按「改坏了有没有代价」分，不按「看起来重不重要」分：
 *  - content（计算域）：改了结果就变 → 一律禁止原地改，必须建新草稿
 *  - describe（描述域）：只影响人怎么看、怎么引用 → 允许原地改，写变更记录
 *  - immutable（身份域）：改了历史就对不上 → 永久锁死，草稿也不行
 *
 * 这条规则的用处：维护者改错别字、补条款出处时不用走一遍「建草稿 → 校验 → 发布」，
 * 而一旦碰公式、单位、因子、变量，就必须留下一个新版本号——历史任务可复现靠的就是这个。
 */
export const FIELD_ZONES = {
  content: {
    key: 'content', name: '计算域', color: '#f56c6c',
    desc: '影响计算结果，任何情况下都不能原地修改',
    fields: ['expr', 'display', 'unitIn', 'unitOut', 'round', 'agg', 'grain', 'metricType', 'execMode', 'engineOp', 'inputs', 'inputMetrics', 'factors']
  },
  describe: {
    key: 'describe', name: '描述域', color: '#67c23a',
    desc: '不影响计算，已发布版本可原地修改并留痕',
    fields: ['standardRefs', 'changelog', 'note', 'desc', 'owner', 'remark']
  },
  immutable: {
    key: 'immutable', name: '身份域', color: '#909399',
    desc: '版本坐标，改了历史复现就对不上，任何状态都锁死',
    fields: ['versionCode', 'familyCode', 'version', 'digest', 'publishedAt', 'effectiveFrom']
  }
}

/** 字段中文名，用于提示「你要改的是 X，必须建新版本」 */
export const FIELD_LABELS = {
  expr: '计算公式', display: '展示式', unitIn: '输入单位', unitOut: '输出单位', round: '舍入规则',
  agg: '聚合方式', grain: '计算粒度', metricType: '指标类型', execMode: '执行方式', engineOp: '引擎算子',
  inputs: '变量契约', inputMetrics: '下钻指标', factors: '因子依赖',
  standardRefs: '标准条款', changelog: '变更记录', note: '备注', desc: '说明', owner: '负责人', remark: '备注'
}

function sameValue(a, b) {
  return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b)
}

/** 草稿里「相对基线版本」动过的计算域字段 */
export function detectContentChanges(draft, baseline) {
  if (!baseline) return []
  return FIELD_ZONES.content.fields.filter(k => !sameValue(draft[k], baseline[k]))
}

/** 已发布版本原地修改：只放行描述域，逐字段返回裁决结果 */
export function planMetadataEdit(published, patch) {
  const out = { accepted: {}, rejected: [], changedFields: [] }
  Object.keys(patch || {}).forEach(k => {
    if (!sameValue(published[k], patch[k])) out.changedFields.push(k)
    if (FIELD_ZONES.content.fields.includes(k)) {
      out.rejected.push({ field: k, label: FIELD_LABELS[k] || k, zone: 'content', reason: '计算域字段，已发布版本不可原地修改，请创建新草稿' })
    } else if (FIELD_ZONES.immutable.fields.includes(k)) {
      out.rejected.push({ field: k, label: FIELD_LABELS[k] || k, zone: 'immutable', reason: '身份域字段，任何状态都不可修改' })
    } else {
      out.accepted[k] = patch[k]
    }
  })
  return out
}

/** 发布闸门（硬校验）——替代审批流的那道关
 * 审核流管的是「人同不同意」，这些规则管的是「公式能不能跑」。
 * level: block 阻断发布 / warn 仅提示（可在发布时复述确认）
 */
export const GATE_RULES = [
  { code: 'G-EXPR', level: 'block', name: '公式可解析且量纲自洽', desc: 'expr 能被引擎解析，输出单位与指标声明单位一致' },
  { code: 'G-IN-PRESENT', level: 'block', name: '必填变量均已声明', desc: 'required 的输入变量必须在变量契约表中存在且有来源' },
  { code: 'G-REF-EXIST', level: 'block', name: '引用的指标/因子已登记', desc: 'inputMetrics 与因子依赖指向的编码必须存在于库中' },
  { code: 'G-REUSE-COMMON', level: 'block', name: '通用口径引用有效', desc: 'reuseOf 必须指向通用口径公式族，且不得形成重复发布口径' },
  { code: 'G-DERIVED', level: 'block', name: '派生类必须登记下钻指标', desc: 'metricType=derived 时 inputMetrics 不得为空' },
  { code: 'G-STD-REF', level: 'block', name: '标准条款已逐条核验', desc: 'standardRefs 必须全部 verified=true，否则不能作为正式计算依据' },
  { code: 'G-DIGEST', level: 'block', name: '内容指纹已生成', desc: 'digest 覆盖 expr/变量/因子/单位，发布后据此判断是否需要新版本' },
  { code: 'G-FACTOR-PIN', level: 'warn', name: '因子版本锁定策略已声明', desc: '因子依赖必须写明 pinnedVersion，禁止运行时取最新' }
]

/** 状态流转定义，供页面直接渲染「下一步可做什么」 */
export const V2_TRANSITIONS = {
  draft: [{ to: 'published', label: '发布', requires: '通过全部 block 级闸门' }],
  published: [
    { to: 'draft', label: '创建新草稿', requires: '旧版本自动保留，服务历史任务' },
    { to: 'retired', label: '停用', requires: '先查影响面：是否有在途任务引用' },
    { to: 'meta-edit', label: '原地改描述域', requires: '仅限 standardRefs / 备注等不影响计算的字段，自动记变更' }
  ],
  retired: [{ to: 'published', label: '恢复发布', requires: '确认停用原因已消除' }]
}

// ─────────────────────────────────────────────────────────────────────
// 二、种子数据
// ─────────────────────────────────────────────────────────────────────

/**
 * 计算需求（demand）
 * key 是真正的计算键：场景 + 边界 + 对象 + 指标 + 方法 + 标准版本
 * 「对象 × 指标」只是前台目录，不能当主键——同名指标在不同场景口径会冲突
 */
export const V2_DEMANDS = [
  {
    key: 'ORG|B-ORG-OPER|O-SRC-FUEL|I-E|M-EF|GHG-2004',
    scenario: 'ORG', boundary: 'B-ORG-OPER', object: 'O-SRC-FUEL', indicator: 'I-E',
    indicatorName: '排放量', indicatorUnit: 'tCO₂', method: 'M-EF',
    standardVersion: 'GHG Protocol-2004', demandStatus: '已覆盖'
  },
  {
    key: 'ORG|B-ORG-OPER|O-SRC-ELEC|I-E|M-EF|GHG-2004',
    scenario: 'ORG', boundary: 'B-ORG-OPER', object: 'O-SRC-ELEC', indicator: 'I-E',
    indicatorName: '排放量', indicatorUnit: 'tCO₂', method: 'M-EF',
    standardVersion: 'GHG Protocol-2004', demandStatus: '已覆盖'
  },
  {
    key: 'ORG|B-ORG-OPER|O-CAT|I-E-SCOPE1|M-EF|GHG-2004',
    scenario: 'ORG', boundary: 'B-ORG-OPER', object: 'O-CAT', indicator: 'I-E-SCOPE1',
    indicatorName: '范围一排放量', indicatorUnit: 'tCO₂e', method: 'M-EF',
    standardVersion: 'GHG Protocol-2004', demandStatus: '已覆盖'
  },
  {
    key: 'ORG|B-ORG-OPER|O-ORG|I-E-TOTAL|M-EF|GHG-2004',
    scenario: 'ORG', boundary: 'B-ORG-OPER', object: 'O-ORG', indicator: 'I-E-TOTAL',
    indicatorName: '组织总排放量', indicatorUnit: 'tCO₂e', method: 'M-EF',
    standardVersion: 'GHG Protocol-2004', demandStatus: '已覆盖'
  },
  {
    key: 'ORG|B-ORG-OPER|O-ORG|I-INT-REV|M-FRACTION|GHG-2004',
    scenario: 'ORG', boundary: 'B-ORG-OPER', object: 'O-ORG', indicator: 'I-INT-REV',
    indicatorName: '碳强度（单位产值）', indicatorUnit: 'tCO₂e/万元', method: 'M-FRACTION',
    standardVersion: 'GHG Protocol-2004', demandStatus: '已覆盖'
  },
  {
    key: 'ORG|B-ORG-OPER|O-ORG|I-INT-HEAD|M-FRACTION|GHG-2004',
    scenario: 'ORG', boundary: 'B-ORG-OPER', object: 'O-ORG', indicator: 'I-INT-HEAD',
    indicatorName: '人均碳排放', indicatorUnit: 'tCO₂e/人', method: 'M-FRACTION',
    standardVersion: 'GHG Protocol-2004', demandStatus: '已覆盖'
  },
  {
    key: 'PARK|B-PARK-ADMIN|O-PARK|I-E-TOTAL|M-EF|FGW-910',
    scenario: 'PARK', boundary: 'B-PARK-ADMIN', object: 'O-PARK', indicator: 'I-E-TOTAL',
    indicatorName: '园区排放总量', indicatorUnit: 'tCO₂', method: 'M-EF',
    standardVersion: '发改环资〔2025〕910号', demandStatus: '已覆盖'
  },
  {
    key: 'PARK|B-PARK-ADMIN|O-PARK|I-INT-TCE|M-FRACTION|FGW-910',
    scenario: 'PARK', boundary: 'B-PARK-ADMIN', object: 'O-PARK', indicator: 'I-INT-TCE',
    indicatorName: '单位能耗碳排放', indicatorUnit: 'tCO₂/tce', method: 'M-FRACTION',
    standardVersion: '发改环资〔2025〕910号', demandStatus: '已覆盖'
  },
  {
    key: 'PARK|B-PARK-ADMIN|O-ENERGY|I-EC-TCE|M-DEFAULT|GB-2589',
    scenario: 'PARK', boundary: 'B-PARK-ADMIN', object: 'O-ENERGY', indicator: 'I-EC-TCE',
    indicatorName: '综合能源消费量', indicatorUnit: 'tce', method: 'M-DEFAULT',
    standardVersion: 'GB/T 2589-2020', demandStatus: '已覆盖'
  },
  {
    key: 'PARK|B-PARK-ADMIN|O-PARK|I-SHARE-CLEAN|M-FRACTION|FGW-910',
    scenario: 'PARK', boundary: 'B-PARK-ADMIN', object: 'O-PARK', indicator: 'I-SHARE-CLEAN',
    indicatorName: '清洁能源消费比重', indicatorUnit: '%', method: 'M-FRACTION',
    standardVersion: '发改环资〔2025〕910号', demandStatus: '已覆盖'
  },
  {
    key: 'PCF|B-PCF-CRADLE|O-FLOW|I-E-FLOW|M-EF|ISO-14067',
    scenario: 'PCF', boundary: 'B-PCF-CRADLE', object: 'O-FLOW', indicator: 'I-E-FLOW',
    indicatorName: '产品流排放量', indicatorUnit: 'tCO₂e', method: 'M-EF',
    standardVersion: 'ISO 14067:2018', demandStatus: '已覆盖'
  },
  {
    key: 'PCF|B-PCF-CRADLE|O-PROC|I-E-PROC|M-ALLOC|ISO-14067',
    scenario: 'PCF', boundary: 'B-PCF-CRADLE', object: 'O-PROC', indicator: 'I-E-PROC',
    indicatorName: '单元过程排放总量', indicatorUnit: 'tCO₂e', method: 'M-ALLOC',
    standardVersion: 'ISO 14067:2018', demandStatus: '已覆盖'
  },
  {
    key: 'PCF|B-PCF-CRADLE|O-PRODUCT|I-CFP|M-ALLOC|ISO-14067',
    scenario: 'PCF', boundary: 'B-PCF-CRADLE', object: 'O-PRODUCT', indicator: 'I-CFP',
    indicatorName: '产品碳足迹', indicatorUnit: 'kgCO₂e/{声明单位}', method: 'M-ALLOC',
    standardVersion: 'ISO 14067:2018', demandStatus: '已覆盖'
  },
  {
    key: 'PCF|B-PCF-CRADLE|O-PROC|I-ALLOC-COEF|M-ALLOC|ISO-14067',
    scenario: 'PCF', boundary: 'B-PCF-CRADLE', object: 'O-PROC', indicator: 'I-ALLOC-COEF',
    indicatorName: '分配系数', indicatorUnit: '无量纲', method: 'M-ALLOC',
    standardVersion: 'ISO 14067:2018', demandStatus: '已覆盖'
  },
  {
    key: 'BJ|B-BJ-FAC|O-FAC|I-QUOTA|M-BENCHMARK|DB11-1787',
    scenario: 'BJ', boundary: 'B-BJ-FAC', object: 'O-FAC', indicator: 'I-QUOTA',
    indicatorName: '基准线法配额量', indicatorUnit: 'tCO₂', method: 'M-BENCHMARK',
    standardVersion: 'DB11/T 1787-2020', demandStatus: '已覆盖'
  },
  {
    key: 'BJ|B-BJ-FAC|O-FAC|I-SURPLUS|M-DEFAULT|DB11-1787',
    scenario: 'BJ', boundary: 'B-BJ-FAC', object: 'O-FAC', indicator: 'I-SURPLUS',
    indicatorName: '配额盈亏', indicatorUnit: 'tCO₂', method: 'M-DEFAULT',
    standardVersion: 'DB11/T 1787-2020', demandStatus: '已覆盖'
  },
  {
    key: 'BJ|B-BJ-FAC|O-FAC|I-NET|M-DEFAULT|DB11-1787',
    scenario: 'BJ', boundary: 'B-BJ-FAC', object: 'O-FAC', indicator: 'I-NET',
    indicatorName: 'CCER 抵消后净排放量', indicatorUnit: 'tCO₂', method: 'M-DEFAULT',
    standardVersion: 'DB11/T 1787-2020', demandStatus: '已覆盖'
  },
  {
    key: 'ZCF|B-FAC-ALL|O-FAC|I-INT-TCE|M-FRACTION|GB-36132',
    scenario: 'ZCF', boundary: 'B-FAC-ALL', object: 'O-FAC', indicator: 'I-INT-TCE',
    indicatorName: '单位能耗碳排放', indicatorUnit: 'tCO₂/tce', method: 'M-FRACTION',
    standardVersion: 'GB/T 36132-2025', demandStatus: '已覆盖'
  },
  {
    key: 'ZCF|B-FAC-ALL|O-FAC|I-SHARE-NONFOSSIL|M-FRACTION|GB-36132',
    scenario: 'ZCF', boundary: 'B-FAC-ALL', object: 'O-FAC', indicator: 'I-SHARE-NONFOSSIL',
    indicatorName: '非化石能源消费占比', indicatorUnit: '%', method: 'M-FRACTION',
    standardVersion: 'GB/T 36132-2025', demandStatus: '已覆盖'
  },
  {
    key: 'ZCF|B-FAC-ALL|O-FAC|I-CLEAR-RATE|M-DEFAULT|GB-36132',
    scenario: 'ZCF', boundary: 'B-FAC-ALL', object: 'O-FAC', indicator: 'I-CLEAR-RATE',
    indicatorName: '碳清除率', indicatorUnit: '%', method: 'M-DEFAULT',
    standardVersion: 'GB/T 36132-2025', demandStatus: '待实现'
  },
  {
    key: 'GF|B-FAC-ALL|O-FAC|I-INT-REV|M-FRACTION|GB-36132',
    scenario: 'GF', boundary: 'B-FAC-ALL', object: 'O-FAC', indicator: 'I-INT-REV',
    indicatorName: '碳排放强度', indicatorUnit: 'tCO₂e/万元', method: 'M-FRACTION',
    standardVersion: 'GB/T 36132-2025', demandStatus: '已覆盖'
  },
  {
    key: 'GF|B-FAC-ALL|O-FAC|I-WATER-REUSE|M-FRACTION|GB-36132',
    scenario: 'GF', boundary: 'B-FAC-ALL', object: 'O-FAC', indicator: 'I-WATER-REUSE',
    indicatorName: '工业用水重复利用率', indicatorUnit: '%', method: 'M-FRACTION',
    standardVersion: 'GB/T 36132-2025', demandStatus: '已覆盖'
  },
  {
    key: 'GF|B-FAC-ALL|O-FAC|I-SOLID-REUSE|M-FRACTION|GB-36132',
    scenario: 'GF', boundary: 'B-FAC-ALL', object: 'O-FAC', indicator: 'I-SOLID-REUSE',
    indicatorName: '一般工业固废综合利用率', indicatorUnit: '%', method: 'M-FRACTION',
    standardVersion: 'GB/T 36132-2025', demandStatus: '已覆盖'
  },
  // 通用口径：跨场景复用的稳定排放源口径，不作为报告场景本身
  {
    key: 'UTIL|B-ORG-OPER|O-SRC-FUEL|I-E|M-EF|GHG-2004',
    scenario: 'UTIL', boundary: 'B-ORG-OPER', object: 'O-SRC-FUEL', indicator: 'I-E',
    indicatorName: '燃料燃烧排放量', indicatorUnit: 'tCO₂', method: 'M-EF',
    standardVersion: 'GHG Protocol-2004', demandStatus: '已覆盖'
  },
  {
    key: 'UTIL|B-ORG-OPER|O-SRC-ELEC|I-E|M-EF|GHG-2004',
    scenario: 'UTIL', boundary: 'B-ORG-OPER', object: 'O-SRC-ELEC', indicator: 'I-E',
    indicatorName: '外购电力间接排放', indicatorUnit: 'tCO₂', method: 'M-EF',
    standardVersion: 'GHG Protocol-2004', demandStatus: '已覆盖'
  },
  {
    key: 'UTIL|B-ORG-OPER|O-SRC-HEAT|I-E|M-EF|GHG-2004',
    scenario: 'UTIL', boundary: 'B-ORG-OPER', object: 'O-SRC-HEAT', indicator: 'I-E',
    indicatorName: '外购热力/蒸汽间接排放', indicatorUnit: 'tCO₂', method: 'M-EF',
    standardVersion: 'GHG Protocol-2004', demandStatus: '已覆盖'
  },
  {
    key: 'UTIL|B-ORG-OPER|O-SRC-PROC|I-E|M-EF|GHG-2004',
    scenario: 'UTIL', boundary: 'B-ORG-OPER', object: 'O-SRC-PROC', indicator: 'I-E',
    indicatorName: '工业生产过程排放', indicatorUnit: 'tCO₂', method: 'M-EF',
    standardVersion: 'GHG Protocol-2004', demandStatus: '已覆盖'
  },

  // —— 故意留出的缺口，用来演示「覆盖矩阵」和「人工确认项」 ——
  {
    key: 'ZCF|B-FAC-ALL|O-FAC|I-GREEN-POWER|M-FRACTION|GB-36132',
    scenario: 'ZCF', boundary: 'B-FAC-ALL', object: 'O-FAC', indicator: 'I-GREEN-POWER',
    indicatorName: '绿电使用比例', indicatorUnit: '%', method: 'M-FRACTION',
    standardVersion: 'GB/T 36132-2025', demandStatus: '人工确认'
  },
  {
    key: 'PCF|B-PCF-GATE|O-PRODUCT|I-SCENARIO-REDUCE|M-DEFAULT|ISO-14067',
    scenario: 'PCF', boundary: 'B-PCF-GATE', object: 'O-PRODUCT', indicator: 'I-SCENARIO-REDUCE',
    indicatorName: '减排情景贡献', indicatorUnit: 'kgCO₂e/{声明单位}', method: 'M-DEFAULT',
    standardVersion: 'ISO 14067:2018', demandStatus: '待实现'
  }
]

/**
 * 公式族（family）—— 稳定的业务语义，不含表达式
 * familyCode 语义编码：CALC-{场景}-{对象}-{指标}
 */
export const V2_FAMILIES = [
  {
    familyCode: 'CALC-UTIL-FUEL-E',
    indicatorCode: 'I-E',
    kind: 'emission',
    boundary: 'B-ORG-OPER',
    method: 'M-EF',
    name: '通用燃料燃烧排放量',
    scenario: 'UTIL', object: 'O-SRC-FUEL', indicator: '燃料燃烧排放量', unit: 'tCO₂',
    metricType: 'simple',
    meaning: '跨组织、园区和工厂场景复用的燃料燃烧排放口径：活动数据 × 排放因子。具体标准可在版本中补充条款溯源。',
    owner: '碳核算规则组',
    familyStatus: '已发布',
    versionCodes: ['CALC-UTIL-FUEL-E@v1.0.0']
  },
  {
    familyCode: 'CALC-UTIL-ELEC-E',
    indicatorCode: 'I-E',
    kind: 'emission',
    boundary: 'B-ORG-OPER',
    method: 'M-EF',
    name: '通用外购电力间接排放',
    scenario: 'UTIL', object: 'O-SRC-ELEC', indicator: '外购电力间接排放', unit: 'tCO₂',
    metricType: 'simple',
    meaning: '跨场景复用的外购电力间接排放口径：净购入电量 × 电网排放因子。',
    owner: '碳核算规则组',
    familyStatus: '已发布',
    versionCodes: ['CALC-UTIL-ELEC-E@v1.0.0']
  },
  {
    familyCode: 'CALC-UTIL-HEAT-E',
    indicatorCode: 'I-E',
    kind: 'emission',
    boundary: 'B-ORG-OPER',
    method: 'M-EF',
    name: '通用外购热力/蒸汽间接排放',
    scenario: 'UTIL', object: 'O-SRC-HEAT', indicator: '外购热力/蒸汽间接排放', unit: 'tCO₂',
    metricType: 'simple',
    meaning: '跨场景复用的外购热力与蒸汽间接排放口径：外购热量 × 热力排放因子。',
    owner: '碳核算规则组',
    familyStatus: '已发布',
    versionCodes: ['CALC-UTIL-HEAT-E@v1.0.0']
  },
  {
    familyCode: 'CALC-UTIL-PROC-E',
    indicatorCode: 'I-E',
    kind: 'emission',
    boundary: 'B-ORG-OPER',
    method: 'M-EF',
    name: '通用工业生产过程排放',
    scenario: 'UTIL', object: 'O-SRC-PROC', indicator: '工业生产过程排放', unit: 'tCO₂',
    metricType: 'simple',
    meaning: '跨场景复用的工业过程排放口径：原料投入量 × 过程排放因子。',
    owner: '碳核算规则组',
    familyStatus: '已发布',
    versionCodes: ['CALC-UTIL-PROC-E@v1.0.0']
  },
  {
    familyCode: 'CALC-UTIL-ELEC-TS-E',
    indicatorCode: 'I-E-TS',
    boundary: 'B-ORG-OPER',
    method: 'M-TIMESPACE',
    name: '通用外购电力间接排放（分时分区）',
    scenario: 'UTIL', object: 'O-SRC-ELEC', indicator: '外购电力间接排放-分时分区', unit: 'tCO₂',
    metricType: 'derived',
    meaning: '跨场景复用的分时分区电碳口径：按小时级电网因子与受入电量加权，需要电网因子服务提供小时级序列。',
    owner: '碳核算规则组',
    familyStatus: '已发布',
    versionCodes: ['CALC-UTIL-ELEC-TS-E@v1.0.0']
  },
  {
    familyCode: 'CALC-ORG-FUEL-E',
    indicatorCode: 'I-E',
    boundary: 'B-ORG-OPER',
    method: 'M-EF',
    reuseOf: 'CALC-UTIL-FUEL-E',
    name: '燃料燃烧排放量',
    scenario: 'ORG', object: 'O-SRC-FUEL', indicator: '排放量', unit: 'tCO₂',
    metricType: 'simple',
    meaning: '化石燃料燃烧产生的直接排放。可选走「消耗量 × 低位发热量 × 单位热值含碳量 × 碳氧化率 × 44/12」展开。',
    owner: '碳核算规则组',
    familyStatus: '已发布',
    versionCodes: ['CALC-ORG-FUEL-E@v1.0.0', 'CALC-ORG-FUEL-E@v2.0.0']
  },
  {
    familyCode: 'CALC-ORG-ELEC-E',
    indicatorCode: 'I-E',
    boundary: 'B-ORG-OPER',
    method: 'M-EF',
    reuseOf: 'CALC-UTIL-ELEC-E',
    name: '外购电力间接排放',
    scenario: 'ORG', object: 'O-SRC-ELEC', indicator: '排放量', unit: 'tCO₂',
    metricType: 'simple',
    meaning: '外购电量的间接排放。采用分时分区电碳因子时精度更高（见 CALC-ORG-ELEC-TS-E）。',
    owner: '碳核算规则组',
    familyStatus: '已发布',
    versionCodes: ['CALC-ORG-ELEC-E@v2.0.0']
  },
  {
    familyCode: 'CALC-ORG-ELEC-TS-E',
    indicatorCode: 'I-E-TS',
    boundary: 'B-ORG-OPER',
    method: 'M-TIMESPACE',
    reuseOf: 'CALC-UTIL-ELEC-TS-E',
    name: '外购电力间接排放（分时分区）',
    scenario: 'ORG', object: 'O-SRC-ELEC', indicator: '排放量-分时分区', unit: 'tCO₂',
    metricType: 'derived',
    meaning: '按小时级电网因子与受入电量加权。需要电网因子服务提供小时级序列。',
    owner: '碳核算规则组',
    familyStatus: '已发布',
    versionCodes: ['CALC-ORG-ELEC-TS-E@v1.0.0']
    // 标准尚未核对，仅保留草稿，不参与新任务正式解析
  },
  {
    familyCode: 'CALC-ORG-HEAT-E',
    indicatorCode: 'I-E',
    boundary: 'B-ORG-OPER',
    method: 'M-EF',
    reuseOf: 'CALC-UTIL-HEAT-E',
    name: '外购热力/蒸汽间接排放',
    scenario: 'ORG', object: 'O-SRC-HEAT', indicator: '排放量', unit: 'tCO₂',
    metricType: 'simple',
    meaning: '外购热力或蒸汽的间接排放，热力排放因子取自排放因子库。',
    owner: '碳核算规则组',
    familyStatus: '已发布',
    versionCodes: ['CALC-ORG-HEAT-E@v1.0.0']
  },
  {
    familyCode: 'CALC-ORG-PROC-E',
    indicatorCode: 'I-E',
    boundary: 'B-ORG-OPER',
    method: 'M-EF',
    reuseOf: 'CALC-UTIL-PROC-E',
    name: '工业生产过程排放',
    scenario: 'ORG', object: 'O-SRC-PROC', indicator: '排放量', unit: 'tCO₂',
    metricType: 'simple',
    meaning: '原料在化学或物理转化过程中产生的排放（如水泥熟料煅烧、石灰生产）。',
    owner: '碳核算规则组',
    familyStatus: '已发布',
    versionCodes: ['CALC-ORG-PROC-E@v1.0.0']
  },
  {
    familyCode: 'CALC-ORG-SCOPE1-E',
    indicatorCode: 'I-E-SCOPE1',
    boundary: 'B-ORG-OPER',
    method: 'M-EF',
    name: '范围一排放量',
    scenario: 'ORG', object: 'O-CAT', indicator: '范围一排放量', unit: 'tCO₂e',
    metricType: 'derived',
    meaning: '直接排放汇总：燃料燃烧源 + 过程排放源 + 逃逸排放源。',
    owner: '碳核算规则组',
    familyStatus: '已发布',
    versionCodes: ['CALC-ORG-SCOPE1-E@v1.0.0']
  },
  {
    familyCode: 'CALC-ORG-TOTAL-E',
    indicatorCode: 'I-E-TOTAL',
    boundary: 'B-ORG-OPER',
    method: 'M-EF',
    name: '组织总排放量',
    scenario: 'ORG', object: 'O-ORG', indicator: '总排放量', unit: 'tCO₂e',
    metricType: 'derived',
    meaning: '范围一 + 范围二 + 范围三。舍入只在最终展示时做一次。',
    owner: '碳核算规则组',
    familyStatus: '已发布',
    versionCodes: ['CALC-ORG-TOTAL-E@v1.0.0']
  },
  {
    familyCode: 'CALC-ORG-REV-INT',
    indicatorCode: 'I-INT-REV',
    boundary: 'B-ORG-OPER',
    method: 'M-FRACTION',
    name: '碳强度（单位产值）',
    scenario: 'ORG', object: 'O-ORG', indicator: '碳强度', unit: 'tCO₂e/万元',
    metricType: 'ratio',
    meaning: '总排放量 ÷ 产值。分母口径必须与排放量同报告期。',
    owner: '碳核算规则组',
    familyStatus: '已发布',
    versionCodes: ['CALC-ORG-REV-INT@v1.0.0']
    // 标准尚未核对，仅保留草稿，不参与新任务正式解析
  },
  {
    familyCode: 'CALC-ORG-HEAD-INT',
    indicatorCode: 'I-INT-HEAD',
    boundary: 'B-ORG-OPER',
    method: 'M-FRACTION',
    name: '人均碳排放',
    scenario: 'ORG', object: 'O-ORG', indicator: '人均碳排放', unit: 'tCO₂e/人',
    metricType: 'ratio',
    meaning: '总排放量 ÷ 在册人数。',
    owner: '碳核算规则组',
    familyStatus: '已发布',
    versionCodes: ['CALC-ORG-HEAD-INT@v1.0.0']
    // 标准尚未核对，仅保留草稿，不参与新任务正式解析
  },
  {
    familyCode: 'CALC-PARK-ENERGY-INTENSITY',
    indicatorCode: 'I-INT-TCE',
    boundary: 'B-PARK-ADMIN',
    method: 'M-FRACTION',
    name: '单位能耗碳排放',
    scenario: 'PARK', object: 'O-PARK', indicator: '单位能耗碳排放', unit: 'tCO₂/tce',
    metricType: 'ratio',
    meaning: '园区排放总量 ÷ 综合能源消费量（折标煤）。',
    owner: '园区碳规则组',
    familyStatus: '已发布',
    versionCodes: ['CALC-PARK-ENERGY-INTENSITY@v1.0.0']
  },
  {
    familyCode: 'CALC-PARK-TOTAL-E',
    indicatorCode: 'I-E-TOTAL',
    boundary: 'B-PARK-ADMIN',
    method: 'M-EF',
    name: '园区排放总量',
    scenario: 'PARK', object: 'O-PARK', indicator: '园区排放总量', unit: 'tCO₂',
    metricType: 'derived',
    meaning: '园区内能源活动 + 工业生产过程 + 电力净受入间接排放。',
    owner: '园区碳规则组',
    familyStatus: '已发布',
    versionCodes: ['CALC-PARK-TOTAL-E@v1.0.0']
  },
  {
    familyCode: 'CALC-PARK-ENERGY-TOTAL',
    indicatorCode: 'I-EC-TCE',
    boundary: 'B-PARK-ADMIN',
    method: 'M-DEFAULT',
    name: '综合能源消费量',
    scenario: 'PARK', object: 'O-ENERGY', indicator: '综合能源消费量', unit: 'tce',
    metricType: 'simple',
    meaning: '各能源品种实物量 × 折标系数后求和（当量值口径）。',
    owner: '园区碳规则组',
    familyStatus: '已发布',
    versionCodes: ['CALC-PARK-ENERGY-TOTAL@v1.0.0']
  },
  {
    familyCode: 'CALC-PARK-CLEAN-SHARE',
    indicatorCode: 'I-SHARE-CLEAN',
    boundary: 'B-PARK-ADMIN',
    method: 'M-FRACTION',
    name: '清洁能源消费比重',
    scenario: 'PARK', object: 'O-PARK', indicator: '清洁能源比重', unit: '%',
    metricType: 'ratio',
    meaning: '清洁能源折标量 ÷ 综合能源消费量 × 100。',
    owner: '园区碳规则组',
    familyStatus: '已发布',
    versionCodes: ['CALC-PARK-CLEAN-SHARE@v1.0.0']
    // 标准尚未核对，仅保留草稿，不参与新任务正式解析
  },
  {
    familyCode: 'CALC-PCF-FLOW-E',
    productFormulaCode: 'FL-P01',
    layer: 'flow',
    indicatorCode: 'I-E-FLOW',
    boundary: 'B-PCF-CRADLE',
    method: 'M-EF',
    name: '产品流排放量',
    scenario: 'PCF', object: 'O-FLOW', indicator: '流排放量', unit: 'tCO₂e',
    metricType: 'simple',
    meaning: '产品流数量 × 其排放因子。按规则不贡献排放的流（如包装回收料）应显式标记为 0 并留存理由。',
    owner: '产品碳足迹组',
    familyStatus: '已发布',
    versionCodes: ['CALC-PCF-FLOW-E@v1.0.0']
  },
  {
    familyCode: 'CALC-PCF-PROC-E',
    productFormulaCode: 'FL-P11',
    layer: 'process',
    indicatorCode: 'I-E-PROC',
    boundary: 'B-PCF-CRADLE',
    method: 'M-ALLOC',
    name: '单元过程排放总量',
    scenario: 'PCF', object: 'O-PROC', indicator: '过程排放总量', unit: 'tCO₂e',
    metricType: 'derived',
    meaning: '该过程下全部输入流排放量之和。',
    owner: '产品碳足迹组',
    familyStatus: '已发布',
    versionCodes: ['CALC-PCF-PROC-E@v1.0.0']
  },
  {
    familyCode: 'CALC-PCF-ALLOC-COEF',
    productFormulaCode: 'FL-P12',
    layer: 'process',
    indicatorCode: 'I-ALLOC-COEF',
    boundary: 'B-PCF-CRADLE',
    method: 'M-ALLOC',
    name: '共产品分配系数',
    scenario: 'PCF', object: 'O-PROC', indicator: '分配系数', unit: '无量纲',
    metricType: 'ratio',
    meaning: '某共产品的质量（或经济价值）占该过程全部产品的比例。分母必须包含全部产物。',
    owner: '产品碳足迹组',
    familyStatus: '已发布',
    versionCodes: ['CALC-PCF-ALLOC-COEF@v1.0.0']
  },
  {
    familyCode: 'CALC-PCF-ALLOC-E',
    productFormulaCode: 'FL-P14',
    layer: 'process',
    indicatorCode: 'I-E-ALLOC',
    boundary: 'B-PCF-CRADLE',
    method: 'M-ALLOC',
    name: '分配后产品承担排放',
    scenario: 'PCF', object: 'O-PROC', indicator: '产品承担排放量', unit: 'tCO₂e',
    metricType: 'derived',
    meaning: '过程排放总量 × 分配系数。分配后各产品承担量之和必须等于过程排放。v2 草案把分配系数由单一标量改为按产品列表，支持多产品联产场景。',
    owner: '产品碳足迹组',
    familyStatus: '已发布',
    versionCodes: ['CALC-PCF-ALLOC-E@v1.0.0', 'CALC-PCF-ALLOC-E@v2.0.0-draft']
  },
  {
    familyCode: 'CALC-PCF-CFP',
    productFormulaCode: 'FL-P22',
    layer: 'product',
    indicatorCode: 'I-CFP',
    boundary: 'B-PCF-CRADLE',
    method: 'M-ALLOC',
    name: '产品碳足迹',
    scenario: 'PCF', object: 'O-PRODUCT', indicator: '产品碳足迹', unit: 'kgCO₂e/{声明单位}',
    metricType: 'ratio',
    meaning: '产品生命周期内全部过程承担排放之和 ÷ 声明单位数量。',
    owner: '产品碳足迹组',
    familyStatus: '已发布',
    versionCodes: ['CALC-PCF-CFP@v1.0.0']
  },
  {
    familyCode: 'CALC-BJ-QUOTA',
    indicatorCode: 'I-QUOTA',
    boundary: 'B-BJ-FAC',
    method: 'M-BENCHMARK',
    name: '基准线法配额量',
    scenario: 'BJ', object: 'O-FAC', indicator: '配额量', unit: 'tCO₂',
    metricType: 'simple',
    meaning: '产出量 × 行业基准值 × 调控系数。基准值与调控系数由政策规则提供，不写死在公式里。',
    owner: '北京碳市场组',
    familyStatus: '已发布',
    versionCodes: ['CALC-BJ-QUOTA@v1.0.0']
  },
  {
    familyCode: 'CALC-BJ-NET-E',
    indicatorCode: 'I-NET',
    boundary: 'B-BJ-FAC',
    method: 'M-DEFAULT',
    name: 'CCER 抵消后净排放量',
    scenario: 'BJ', object: 'O-FAC', indicator: '净排放量', unit: 'tCO₂',
    metricType: 'derived',
    meaning: '实际排放量 − 允许抵消量。抵消比例上限属于政策规则，不写死在公式里。',
    owner: '北京碳市场组',
    familyStatus: '草稿',
    versionCodes: ['CALC-BJ-NET-E@v0.9.0']
  },
  {
    familyCode: 'CALC-ZCF-ENERGY-INTENSITY',
    indicatorCode: 'I-INT-TCE',
    boundary: 'B-FAC-ALL',
    method: 'M-FRACTION',
    name: '单位能耗碳排放（工厂）',
    scenario: 'ZCF', object: 'O-FAC', indicator: '单位能耗碳排放', unit: 'tCO₂/tce',
    metricType: 'ratio',
    meaning: '工厂排放总量 ÷ 综合能耗。',
    owner: '工厂评价组',
    familyStatus: '已发布',
    versionCodes: ['CALC-ZCF-ENERGY-INTENSITY@v1.0.0']
  },
  {
    familyCode: 'CALC-ZCF-NONFOSSIL-SHARE',
    indicatorCode: 'I-SHARE-NONFOSSIL',
    boundary: 'B-FAC-ALL',
    method: 'M-FRACTION',
    name: '非化石能源消费占比',
    scenario: 'ZCF', object: 'O-FAC', indicator: '非化石能源占比', unit: '%',
    metricType: 'ratio',
    meaning: '非化石能源折标量 ÷ 综合能耗 × 100。',
    owner: '工厂评价组',
    familyStatus: '已发布',
    versionCodes: ['CALC-ZCF-NONFOSSIL-SHARE@v1.0.0']
  },
  {
    familyCode: 'CALC-GF-REV-INT',
    indicatorCode: 'I-INT-REV',
    boundary: 'B-FAC-ALL',
    method: 'M-FRACTION',
    name: '碳排放强度（绿色工厂）',
    scenario: 'GF', object: 'O-FAC', indicator: '碳排放强度', unit: 'tCO₂e/万元',
    metricType: 'ratio',
    meaning: '工厂排放总量 ÷ 工业总产值。与评价得分规则分离：本公式只给指标值。',
    owner: '工厂评价组',
    familyStatus: '已发布',
    versionCodes: ['CALC-GF-REV-INT@v1.0.0']
  },
  {
    familyCode: 'CALC-GF-WATER-REUSE',
    indicatorCode: 'I-WATER-REUSE',
    boundary: 'B-FAC-ALL',
    method: 'M-FRACTION',
    name: '工业用水重复利用率',
    scenario: 'GF', object: 'O-FAC', indicator: '重复利用率', unit: '%',
    metricType: 'ratio',
    meaning: '重复利用水量 ÷ (重复利用水量 + 新水取用量) × 100。',
    owner: '工厂评价组',
    familyStatus: '已发布',
    versionCodes: ['CALC-GF-WATER-REUSE@v1.0.0']
  },
  {
    // 只有草稿版本的公式族，用来演示「族存在但未发布」也算覆盖缺口
    familyCode: 'CALC-GF-SOLID-REUSE',
    indicatorCode: 'I-SOLID-REUSE',
    kind: 'indicator',
    boundary: 'B-FAC-ALL',
    method: 'M-FRACTION',
    name: '一般工业固废综合利用率',
    scenario: 'GF', object: 'O-FAC', indicator: '固废综合利用率', unit: '%',
    metricType: 'ratio',
    meaning: '综合利用量 ÷ 产生量合计 × 100。分子分母口径是否含外委处置部分待与评价标准核对。',
    owner: '工厂评价组',
    familyStatus: '草稿',
    versionCodes: ['CALC-GF-SOLID-REUSE@v0.9.0']
  }
]

/**
 * 公式版本（version）—— 发布后不可变
 * 结构化表达：expr 由引擎解析；display 由结构生成，不允许手写与 expr 不一致
 * inputMetrics：derived 类型必填（借 MetricFlow 的强约束）
 */
export const V2_VERSIONS = [
  {
    versionCode: 'CALC-UTIL-FUEL-E@v1.0.0',
    familyCode: 'CALC-UTIL-FUEL-E',
    version: 'v1.0.0',
    digest: 'sha256:util-fuel-01',
    status: 'published',
    publishedAt: '2026-01-08',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-01-08',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'simple',
    agg: 'sum',
    grain: 'year',
    expr: 'AD * EF',
    display: 'E = AD × EF',
    unitIn: { AD: 't', EF: 'tCO₂/t' },
    unitOut: 'tCO₂',
    round: { decimals: 2, mode: 'half-up', stage: 'final' },
    inputs: [
      { symbol: 'AD', name: '燃料消耗量', unit: 't', source: 'collectModel.fuel.quantity', required: true },
      { symbol: 'EF', name: '排放因子', unit: 'tCO₂/t', source: 'factorLibrary:EF-FUEL-*', required: true }
    ],
    inputMetrics: [],
    factors: [{ factorCode: 'EF-FUEL-*', pinnedVersion: 'required', note: '任务快照必须锁定因子版本' }],
    standardRefs: [{ code: 'GHG Protocol', clause: '第6章', formulaCode: 'GHG-ORG-01', verified: true }],
    changelog: [{ version: 'v1.0.0', date: '2026-01-08', note: '通用口径：燃料燃烧' }]
  },
  {
    versionCode: 'CALC-UTIL-ELEC-E@v1.0.0',
    familyCode: 'CALC-UTIL-ELEC-E',
    version: 'v1.0.0',
    digest: 'sha256:util-elec-01',
    status: 'published',
    publishedAt: '2026-01-08',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-01-08',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'simple',
    agg: 'sum',
    grain: 'year',
    expr: 'AD * EF',
    display: 'E = AD × EF',
    unitIn: { AD: 'MWh', EF: 'tCO₂/MWh' },
    unitOut: 'tCO₂',
    round: { decimals: 3, mode: 'half-up', stage: 'final' },
    inputs: [
      { symbol: 'AD', name: '净购入电量', unit: 'MWh', source: 'collectModel.electricity.net', required: true },
      { symbol: 'EF', name: '电网排放因子', unit: 'tCO₂/MWh', source: 'factorLibrary:EF-GRID-*', required: true }
    ],
    inputMetrics: [],
    factors: [{ factorCode: 'EF-GRID-*', pinnedVersion: 'required', note: '电网因子必须锁定年份版本' }],
    standardRefs: [{ code: 'GHG Protocol', clause: '附录I', formulaCode: 'GHG-ORG-05', verified: true }],
    changelog: [{ version: 'v1.0.0', date: '2026-01-08', note: '通用口径：外购电力' }]
  },
  {
    versionCode: 'CALC-UTIL-HEAT-E@v1.0.0',
    familyCode: 'CALC-UTIL-HEAT-E',
    version: 'v1.0.0',
    digest: 'sha256:util-heat-01',
    status: 'published',
    publishedAt: '2026-01-08',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-01-08',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'simple',
    agg: 'sum',
    grain: 'year',
    expr: 'AD * EF',
    display: 'E = AD × EF',
    unitIn: { AD: 'GJ', EF: 'tCO₂/GJ' },
    unitOut: 'tCO₂',
    round: { decimals: 2, mode: 'half-up', stage: 'final' },
    inputs: [
      { symbol: 'AD', name: '外购热力量', unit: 'GJ', source: 'collectModel.heat.purchased', required: true },
      { symbol: 'EF', name: '热力排放因子', unit: 'tCO₂/GJ', source: 'factorLibrary:EF-HEAT-*', required: true }
    ],
    inputMetrics: [],
    factors: [{ factorCode: 'EF-HEAT-*', pinnedVersion: 'required', note: '热力因子必须锁定版本' }],
    standardRefs: [{ code: 'GHG Protocol', clause: '第6章', formulaCode: 'GHG-ORG-06', verified: true }],
    changelog: [{ version: 'v1.0.0', date: '2026-01-08', note: '通用口径：外购热力/蒸汽' }]
  },
  {
    versionCode: 'CALC-UTIL-PROC-E@v1.0.0',
    familyCode: 'CALC-UTIL-PROC-E',
    version: 'v1.0.0',
    digest: 'sha256:util-proc-01',
    status: 'published',
    publishedAt: '2026-01-08',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-01-08',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'simple',
    agg: 'sum',
    grain: 'year',
    expr: 'AD * EF',
    display: 'E = AD × EF',
    unitIn: { AD: 't', EF: 'tCO₂/t' },
    unitOut: 'tCO₂',
    round: { decimals: 2, mode: 'half-up', stage: 'final' },
    inputs: [
      { symbol: 'AD', name: '原料投入量', unit: 't', source: 'collectModel.process.materialInput', required: true },
      { symbol: 'EF', name: '过程排放因子', unit: 'tCO₂/t', source: 'factorLibrary:EF-PROC-*', required: true }
    ],
    inputMetrics: [],
    factors: [{ factorCode: 'EF-PROC-*', pinnedVersion: 'required', note: '过程因子必须锁定版本' }],
    standardRefs: [{ code: 'GHG Protocol', clause: '第7章', formulaCode: 'GHG-ORG-08', verified: true }],
    changelog: [{ version: 'v1.0.0', date: '2026-01-08', note: '通用口径：工业生产过程' }]
  },
  {
    versionCode: 'CALC-ORG-FUEL-E@v1.0.0',
    familyCode: 'CALC-ORG-FUEL-E',
    version: 'v1.0.0',
    digest: 'sha256:9f2c4a1b',
    status: 'retired',
    publishedAt: '2026-03-11',
    retiredAt: '2026-07-20',
    supersededBy: 'CALC-ORG-FUEL-E@v2.0.0',
    effectiveFrom: '2026-03-11',
    effectiveTo: '2026-07-20',
    execMode: 'expression',
    metricType: 'simple',
    agg: 'sum',
    grain: 'year',
    expr: 'AD * EF',
    display: 'E = AD × EF',
    unitIn: { AD: 't', EF: 'tCO₂/t' },
    unitOut: 'tCO₂',
    round: { decimals: 2, mode: 'half-up', stage: 'final' },
    inputs: [
      { symbol: 'AD', name: '燃料消耗量', unit: 't', source: 'collectModel.fuel.quantity', required: true },
      { symbol: 'EF', name: '排放因子', unit: 'tCO₂/t', source: 'factorLibrary:EF-FUEL-*', required: true }
    ],
    inputMetrics: [],
    factors: [
      { factorCode: 'EF-FUEL-*', pinnedVersion: 'required', note: '因子库选择后必须锁到具体因子版本，不允许运行时取最新' }
    ],
    standardRefs: [
      { code: 'GHG Protocol', clause: '第6章', formulaCode: 'GHG-ORG-01', verified: true }
    ],
    changelog: [{ version: 'v1.0.0', date: '2026-03-11', note: '初版' }]
  },
  {
    versionCode: 'CALC-ORG-FUEL-E@v2.0.0',
    familyCode: 'CALC-ORG-FUEL-E',
    version: 'v2.0.0',
    digest: 'sha256:3d81be07',
    status: 'published',
    publishedAt: '2026-07-20',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-07-20',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'simple',
    agg: 'sum',
    grain: 'year',
    expr: 'AD * EF * (1 - 氧化率)',
    display: 'E = AD × EF × (1 − 氧化率)',
    unitIn: { AD: 't', EF: 'tCO₂/t', 氧化率: '无量纲' },
    unitOut: 'tCO₂',
    round: { decimals: 2, mode: 'half-up', stage: 'final' },
    inputs: [
      { symbol: 'AD', name: '燃料消耗量', unit: 't', source: 'collectModel.fuel.quantity', required: true },
      { symbol: 'EF', name: '排放因子', unit: 'tCO₂/t', source: 'factorLibrary:EF-FUEL-*', required: true },
      { symbol: '氧化率', name: '碳氧化率', unit: '无量纲', source: 'standardDefault', required: false, defaultValue: 1 }
    ],
    inputMetrics: [],
    factors: [
      { factorCode: 'EF-FUEL-*', pinnedVersion: 'required', note: '因子版本必须随任务快照锁定' }
    ],
    standardRefs: [
      { code: 'GHG Protocol', clause: '第6章', formulaCode: 'GHG-ORG-01', verified: true },
      { code: 'DB11/T 1787-2020', clause: '第5.2.2.1条 公式(2)', formulaCode: 'DB11-1787-02', verified: true }
    ],
    changelog: [
      { version: 'v1.0.0', date: '2026-03-11', note: '初版' },
      { version: 'v2.0.0', date: '2026-07-20', note: '显式引入碳氧化率；v1.0.0 继续服务历史任务' }
    ]
  },
  {
    versionCode: 'CALC-ORG-ELEC-E@v2.0.0',
    familyCode: 'CALC-ORG-ELEC-E',
    version: 'v2.0.0',
    digest: 'sha256:7c10aa52',
    status: 'published',
    publishedAt: '2026-07-20',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-07-20',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'simple',
    agg: 'sum',
    grain: 'month',
    expr: 'AD * EF',
    display: 'E = AD × EF',
    unitIn: { AD: 'MWh', EF: 'tCO₂/MWh' },
    unitOut: 'tCO₂',
    round: { decimals: 3, mode: 'half-up', stage: 'final' },
    inputs: [
      { symbol: 'AD', name: '净购入电量', unit: 'MWh', source: 'collectModel.electricity.net', required: true },
      { symbol: 'EF', name: '电网排放因子', unit: 'tCO₂/MWh', source: 'factorLibrary:EF-GRID-*', required: true }
    ],
    inputMetrics: [],
    factors: [
      { factorCode: 'EF-GRID-*', pinnedVersion: 'required', note: '电网因子按年度发布，必须锁定年份版本' }
    ],
    standardRefs: [
      { code: 'GHG Protocol', clause: '附录I', formulaCode: 'GHG-ORG-05', verified: true },
      { code: 'DB11/T 1787-2020', clause: '第5.2.3.1条 公式(5)', formulaCode: 'DB11-1787-05', verified: true }
    ],
    changelog: [{ version: 'v2.0.0', date: '2026-07-20', note: '粒度由年改为月，支持月度核算' }]
  },
  {
    versionCode: 'CALC-UTIL-ELEC-TS-E@v1.0.0',
    familyCode: 'CALC-UTIL-ELEC-TS-E',
    version: 'v1.0.0',
    digest: '',
    status: 'draft',
    publishedAt: '',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-08-02',
    effectiveTo: '',
    execMode: 'engine',
    engineOp: 'OP-TIMESPACE-ELEC',
    metricType: 'derived',
    grain: 'hour',
    expr: 'Σ_t(AD_t × EF_t)',
    display: 'E = Σ_t(AD_t × EF_t)',
    unitIn: { AD_t: 'MWh/h', EF_t: 'tCO₂/MWh' },
    unitOut: 'tCO₂',
    round: { decimals: 3, mode: 'half-up', stage: 'final' },
    inputs: [
      { symbol: 'AD_t', name: '小时级受入电量', unit: 'MWh/h', source: 'meterSeries:electricity.15min', required: true },
      { symbol: 'EF_t', name: '小时级电网因子', unit: 'tCO₂/MWh', source: 'factorService:grid.hourly', required: true }
    ],
    inputMetrics: [
      { ref: 'CALC-UTIL-ELEC-E', note: '年度口径对照值（算子内部按小时重算，不直接相除）' }
    ],
    factors: [
      { factorCode: 'EF-GRID-HOURLY-*', pinnedVersion: 'required', note: '小时级因子序列必须整段快照' }
    ],
    standardRefs: [
      { code: '发改环资〔2025〕910号', clause: '附件4 二(二)3①', formulaCode: 'PARK-06', verified: false }
    ],
    changelog: [{ version: 'v1.0.0', date: '2026-08-02', note: '通用口径初版（标准条款待逐字核对）' }]
  },
  {
    versionCode: 'CALC-ORG-ELEC-TS-E@v1.0.0',
    familyCode: 'CALC-ORG-ELEC-TS-E',
    version: 'v1.0.0',
    digest: 'sha256:bb42d915',
    status: 'draft',
    publishedAt: '',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-08-02',
    effectiveTo: '',
    execMode: 'engine',
    engineOp: 'OP-TIMESPACE-ELEC',
    metricType: 'derived',
    grain: 'hour',
    expr: 'Σ_t(AD_t × EF_t)',
    display: 'E = Σ_t(AD_t × EF_t)',
    unitIn: { AD_t: 'MWh/h', EF_t: 'tCO₂/MWh' },
    unitOut: 'tCO₂',
    round: { decimals: 3, mode: 'half-up', stage: 'final' },
    inputs: [
      { symbol: 'AD_t', name: '小时级受入电量', unit: 'MWh/h', source: 'meterSeries:electricity.15min', required: true },
      { symbol: 'EF_t', name: '小时级电网因子', unit: 'tCO₂/MWh', source: 'factorService:grid.hourly', required: true }
    ],
    // 引擎算子内部对下钻指标做时窗聚合；这里登记的是「这个指标本身」的归属，
    // 保留空数组则违反 derived 必填 inputMetrics 的硬约束，所以显式写明依赖。
    inputMetrics: [
      { ref: 'CALC-ORG-ELEC-E', note: '年度口径对照值（算子内部按小时重算，不直接相除）' }
    ],
    factors: [
      { factorCode: 'EF-GRID-HOURLY-*', pinnedVersion: 'required', note: '小时级因子序列必须整段快照' }
    ],
    standardRefs: [
      { code: '发改环资〔2025〕910号', clause: '附件4 二(二)3①', formulaCode: 'PARK-06', verified: false }
    ],
    changelog: [{ version: 'v1.0.0', date: '2026-08-02', note: '初版（标准条款待逐字核对）' }]
  },
  {
    versionCode: 'CALC-ORG-HEAT-E@v1.0.0',
    familyCode: 'CALC-ORG-HEAT-E',
    version: 'v1.0.0',
    digest: 'sha256:5e0f7d21',
    status: 'draft',
    publishedAt: '',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-05-09',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'simple',
    agg: 'sum',
    grain: 'year',
    expr: 'AD * EF',
    display: 'E = AD × EF',
    unitIn: { AD: 'GJ', EF: 'tCO₂/GJ' },
    unitOut: 'tCO₂',
    round: { decimals: 2, mode: 'half-up', stage: 'final' },
    inputs: [
      { symbol: 'AD', name: '外购热力量', unit: 'GJ', source: 'collectModel.heat.purchased', required: true },
      { symbol: 'EF', name: '热力排放因子', unit: 'tCO₂/GJ', source: 'factorLibrary:EF-HEAT-*', required: true }
    ],
    inputMetrics: [],
    factors: [{ factorCode: 'EF-HEAT-*', pinnedVersion: 'required' }],
    standardRefs: [{ code: 'GHG Protocol', clause: '第6章', formulaCode: 'GHG-ORG-06', verified: true }],
    changelog: [{ version: 'v1.0.0', date: '2026-05-09', note: '初版' }]
  },
  {
    versionCode: 'CALC-ORG-PROC-E@v1.0.0',
    familyCode: 'CALC-ORG-PROC-E',
    version: 'v1.0.0',
    digest: 'sha256:1a9c33f8',
    status: 'draft',
    publishedAt: '',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-05-09',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'simple',
    agg: 'sum',
    grain: 'year',
    expr: 'AD * EF',
    display: 'E = AD × EF',
    unitIn: { AD: 't', EF: 'tCO₂/t' },
    unitOut: 'tCO₂',
    round: { decimals: 2, mode: 'half-up', stage: 'final' },
    inputs: [
      { symbol: 'AD', name: '原料投入量', unit: 't', source: 'collectModel.process.materialInput', required: true },
      { symbol: 'EF', name: '过程排放因子', unit: 'tCO₂/t', source: 'factorLibrary:EF-PROC-*', required: true }
    ],
    inputMetrics: [],
    factors: [{ factorCode: 'EF-PROC-*', pinnedVersion: 'required' }],
    standardRefs: [{ code: 'GHG Protocol', clause: '第7章', formulaCode: 'GHG-ORG-08', verified: true }],
    changelog: [{ version: 'v1.0.0', date: '2026-05-09', note: '初版' }]
  },
  {
    versionCode: 'CALC-ORG-SCOPE1-E@v1.0.0',
    familyCode: 'CALC-ORG-SCOPE1-E',
    version: 'v1.0.0',
    digest: 'sha256:c47e0a96',
    status: 'draft',
    publishedAt: '',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-05-09',
    effectiveTo: '',
    execMode: 'engine',
    engineOp: 'OP-SUM-SCOPE',
    metricType: 'derived',
    grain: 'year',
    expr: 'E_燃料 + E_过程 + E_逃逸',
    display: 'E_范围一 = E_燃料 + E_过程 + E_逃逸',
    unitIn: { E_燃料: 'tCO₂e', E_过程: 'tCO₂e', E_逃逸: 'tCO₂e' },
    unitOut: 'tCO₂e',
    round: { decimals: 2, mode: 'half-up', stage: 'final' },
    inputs: [],
    inputMetrics: [
      { ref: 'CALC-ORG-FUEL-E', note: '燃料燃烧源排放' },
      { ref: 'CALC-ORG-PROC-E', note: '过程排放' },
      { ref: 'CALC-ORG-ESCAPE-E', note: '逃逸排放', missing: true }
    ],
    factors: [],
    standardRefs: [{ code: 'GHG Protocol', clause: '第3章', formulaCode: 'GHG-ORG-10', verified: true }],
    changelog: [{ version: 'v1.0.0', date: '2026-05-09', note: '初版' }]
  },
  {
    versionCode: 'CALC-ORG-TOTAL-E@v1.0.0',
    familyCode: 'CALC-ORG-TOTAL-E',
    version: 'v1.0.0',
    digest: 'sha256:2f5b81cc',
    status: 'draft',
    publishedAt: '',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-05-09',
    effectiveTo: '',
    execMode: 'engine',
    engineOp: 'OP-SUM-SCOPE',
    metricType: 'derived',
    grain: 'year',
    expr: 'E_范围一 + E_范围二 + E_范围三',
    display: 'E_总 = E_范围一 + E_范围二 + E_范围三',
    unitIn: { E_范围一: 'tCO₂e', E_范围二: 'tCO₂e', E_范围三: 'tCO₂e' },
    unitOut: 'tCO₂e',
    round: { decimals: 1, mode: 'half-up', stage: 'final' },
    inputs: [],
    inputMetrics: [
      { ref: 'CALC-ORG-SCOPE1-E', note: '范围一' },
      { ref: 'CALC-ORG-SCOPE2-E', note: '范围二', missing: true },
      { ref: 'CALC-ORG-SCOPE3-E', note: '范围三', missing: true }
    ],
    factors: [],
    standardRefs: [{ code: 'GHG Protocol', clause: '第3章', formulaCode: 'GHG-ORG-20', verified: true }],
    changelog: [{ version: 'v1.0.0', date: '2026-05-09', note: '初版' }]
  },
  {
    versionCode: 'CALC-ORG-REV-INT@v1.0.0',
    familyCode: 'CALC-ORG-REV-INT',
    version: 'v1.0.0',
    digest: 'sha256:8d0c4e63',
    status: 'draft',
    publishedAt: '',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-05-09',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'ratio',
    grain: 'year',
    expr: 'E_总 / 产值',
    display: 'I = E_总 ÷ 产值',
    unitIn: { E_总: 'tCO₂e', 产值: '万元' },
    unitOut: 'tCO₂e/万元',
    round: { decimals: 4, mode: 'half-up', stage: 'final' },
    inputs: [{ symbol: '产值', name: '工业总产值', unit: '万元', source: 'collectModel.finance.revenue', required: true }],
    inputMetrics: [{ ref: 'CALC-ORG-TOTAL-E', note: '分子' }],
    factors: [],
    standardRefs: [{ code: 'GB/T 36132-2025', clause: '附录B', formulaCode: 'GB-36132-B2', verified: false }],
    changelog: [{ version: 'v1.0.0', date: '2026-05-09', note: '初版（标准编号待核对）' }]
  },
  {
    versionCode: 'CALC-ORG-HEAD-INT@v1.0.0',
    familyCode: 'CALC-ORG-HEAD-INT',
    version: 'v1.0.0',
    digest: 'sha256:4b7a2f19',
    status: 'draft',
    publishedAt: '',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-05-09',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'ratio',
    grain: 'year',
    expr: 'E_总 / 人数',
    display: 'I = E_总 ÷ 人数',
    unitIn: { E_总: 'tCO₂e', 人数: '人' },
    unitOut: 'tCO₂e/人',
    round: { decimals: 3, mode: 'half-up', stage: 'final' },
    inputs: [{ symbol: '人数', name: '在册人数', unit: '人', source: 'collectModel.hr.headcount', required: true }],
    inputMetrics: [{ ref: 'CALC-ORG-TOTAL-E', note: '分子' }],
    factors: [],
    standardRefs: [{ code: 'GB/T 36132-2025', clause: '附录B', formulaCode: 'GB-36132-B3', verified: false }],
    changelog: [{ version: 'v1.0.0', date: '2026-05-09', note: '初版' }]
  },
  {
    versionCode: 'CALC-PARK-ENERGY-INTENSITY@v1.0.0',
    familyCode: 'CALC-PARK-ENERGY-INTENSITY',
    version: 'v1.0.0',
    digest: 'sha256:6a1d90ff',
    status: 'draft',
    publishedAt: '',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-06-15',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'ratio',
    grain: 'year',
    expr: 'E_园区 / Et_综合能耗',
    display: 'I = E_园区 ÷ Et',
    unitIn: { E_园区: 'tCO₂', Et_综合能耗: 'tce' },
    unitOut: 'tCO₂/tce',
    round: { decimals: 3, mode: 'half-up', stage: 'final' },
    inputs: [],
    inputMetrics: [
      { ref: 'CALC-PARK-TOTAL-E', note: '分子' },
      { ref: 'CALC-PARK-ENERGY-TOTAL', note: '分母' }
    ],
    factors: [],
    standardRefs: [{ code: '发改环资〔2025〕910号', clause: '附件4 三', formulaCode: 'PARK-12', verified: true }],
    changelog: [{ version: 'v1.0.0', date: '2026-06-15', note: '初版' }]
  },
  {
    versionCode: 'CALC-PARK-TOTAL-E@v1.0.0',
    familyCode: 'CALC-PARK-TOTAL-E',
    version: 'v1.0.0',
    digest: 'sha256:0e83b7a4',
    status: 'draft',
    publishedAt: '',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-06-15',
    effectiveTo: '',
    execMode: 'engine',
    engineOp: 'OP-SUM-SCOPE',
    metricType: 'derived',
    grain: 'year',
    expr: 'E_能源 + E_工业 + E_电受入',
    display: 'E_园区 = E_能源 + E_工业 + E_电受入',
    unitIn: { E_能源: 'tCO₂', E_工业: 'tCO₂', E_电受入: 'tCO₂' },
    unitOut: 'tCO₂',
    round: { decimals: 1, mode: 'half-up', stage: 'final' },
    inputs: [],
    inputMetrics: [
      { ref: 'CALC-PARK-ENERGY-E', note: '能源活动排放（下属指标，待登记）', missing: true },
      { ref: 'CALC-PARK-IND-E', note: '工业生产过程（下属指标，待登记）', missing: true },
      { ref: 'CALC-PARK-ELEC-E', note: '电力净受入间接（下属指标，待登记）', missing: true }
    ],
    factors: [],
    standardRefs: [{ code: '发改环资〔2025〕910号', clause: '附件4 二', formulaCode: 'PARK-01', verified: true }],
    changelog: [{ version: 'v1.0.0', date: '2026-06-15', note: '初版' }]
  },
  {
    versionCode: 'CALC-PARK-ENERGY-TOTAL@v1.0.0',
    familyCode: 'CALC-PARK-ENERGY-TOTAL',
    version: 'v1.0.0',
    digest: 'sha256:9b2e5510',
    status: 'draft',
    publishedAt: '',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-06-15',
    effectiveTo: '',
    execMode: 'engine',
    engineOp: 'OP-CONVERT-UNIT',
    metricType: 'simple',
    agg: 'sum',
    grain: 'year',
    expr: 'Σ(Et_i × k_i)',
    display: 'Et = Σ(Et_i × k_i)',
    unitIn: { Et_i: '按品种', k_i: 'tce/基准量' },
    unitOut: 'tce',
    round: { decimals: 2, mode: 'half-up', stage: 'final' },
    inputs: [
      { symbol: 'Et_i', name: '第 i 种能源实物量', unit: '按品种', source: 'collectModel.energy.byType', required: true },
      { symbol: 'k_i', name: '折标系数', unit: 'tce/基准量', source: 'factorLibrary:EF-TCE-*', required: true }
    ],
    inputMetrics: [],
    factors: [{ factorCode: 'EF-TCE-*', pinnedVersion: 'required', note: '折标系数按 GB/T 2589 版本' }],
    standardRefs: [{ code: 'GB/T 2589-2020', clause: '4.2', formulaCode: 'GB-2589-02', verified: true }],
    changelog: [{ version: 'v1.0.0', date: '2026-06-15', note: '初版' }]
  },
  {
    versionCode: 'CALC-PARK-CLEAN-SHARE@v1.0.0',
    familyCode: 'CALC-PARK-CLEAN-SHARE',
    version: 'v1.0.0',
    digest: 'sha256:7f3a9c2e',
    status: 'draft',
    publishedAt: '',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-06-15',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'ratio',
    grain: 'year',
    expr: 'Et_clean / Et × 100',
    display: 'R = Et_clean ÷ Et × 100%',
    unitIn: { Et_clean: 'tce', Et: 'tce' },
    unitOut: '%',
    round: { decimals: 2, mode: 'half-up', stage: 'final' },
    inputs: [
      { symbol: 'Et_clean', name: '清洁能源折标量', unit: 'tce', source: 'collectModel.energy.clean', required: true }
    ],
    inputMetrics: [{ ref: 'CALC-PARK-ENERGY-TOTAL', note: '分母' }],
    factors: [],
    standardRefs: [{ code: '发改环资〔2025〕910号', clause: '附件4 三(2)', formulaCode: 'PARK-15', verified: false }],
    changelog: [{ version: 'v1.0.0', date: '2026-06-15', note: '初版' }]
  },
  {
    versionCode: 'CALC-PCF-FLOW-E@v1.0.0',
    familyCode: 'CALC-PCF-FLOW-E',
    version: 'v1.0.0',
    digest: 'sha256:3c55d8a2',
    status: 'published',
    publishedAt: '2026-07-01',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-07-01',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'simple',
    agg: 'sum',
    grain: 'product',
    expr: 'AD * EF',
    display: 'E_流 = AD × EF',
    unitIn: { AD: 'kg 或 m³', EF: 'kgCO₂e/kg' },
    unitOut: 'kgCO₂e',
    round: { decimals: 6, mode: 'half-up', stage: 'final' },
    inputs: [
      { symbol: 'AD', name: '产品流数量', unit: 'kg 或 m³', source: 'collectModel.pcf.flows.amount', required: true },
      { symbol: 'EF', name: '流的排放因子', unit: 'kgCO₂e/kg', source: 'factorLibrary:EF-LCA-*', required: true }
    ],
    inputMetrics: [],
    factors: [{ factorCode: 'EF-LCA-*', pinnedVersion: 'required', note: 'LCA 因子必须锁版本，且需带来源与地域' }],
    standardRefs: [{ code: 'ISO 14067:2018', clause: '6.4.2', formulaCode: 'ISO-14067-01', verified: true }],
    changelog: [{ version: 'v1.0.0', date: '2026-07-01', note: '初版' }]
  },
  {
    versionCode: 'CALC-PCF-PROC-E@v1.0.0',
    familyCode: 'CALC-PCF-PROC-E',
    version: 'v1.0.0',
    digest: 'sha256:e12b6f47',
    status: 'published',
    publishedAt: '2026-07-01',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-07-01',
    effectiveTo: '',
    execMode: 'engine',
    engineOp: 'OP-SUM-SCOPE',
    metricType: 'derived',
    grain: 'process',
    expr: 'Σ(E_流_i)',
    display: 'E_过程 = Σ E_流i',
    unitIn: { E_流_i: 'kgCO₂e' },
    unitOut: 'kgCO₂e',
    round: { decimals: 6, mode: 'half-up', stage: 'final' },
    inputs: [],
    inputMetrics: [{ ref: 'CALC-PCF-FLOW-E', note: '本过程下全部输入流' }],
    factors: [],
    standardRefs: [{ code: 'ISO 14067:2018', clause: '6.4.3', formulaCode: 'ISO-14067-03', verified: true }],
    changelog: [{ version: 'v1.0.0', date: '2026-07-01', note: '初版' }]
  },
  {
    versionCode: 'CALC-PCF-ALLOC-COEF@v1.0.0',
    familyCode: 'CALC-PCF-ALLOC-COEF',
    version: 'v1.0.0',
    digest: 'sha256:a4c81d3b',
    status: 'published',
    publishedAt: '2026-07-01',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-07-01',
    effectiveTo: '',
    execMode: 'engine',
    engineOp: 'OP-ALLOC-COPRODUCT',
    metricType: 'ratio',
    grain: 'process',
    expr: 'M_i / M_total',
    display: 'k_i = M_i ÷ Σ M_j',
    unitIn: { M_i: 'kg', M_total: 'kg' },
    unitOut: '无量纲',
    round: { decimals: 8, mode: 'half-up', stage: 'final' },
    inputs: [
      { symbol: 'M_i', name: '该共产品质量', unit: 'kg', source: 'collectModel.pcf.coproducts.amount', required: true },
      { symbol: 'M_total', name: '全部产物质量合计', unit: 'kg', source: 'engine:OP-ALLOC-COPRODUCT.denominator', required: true }
    ],
    inputMetrics: [],
    factors: [],
    standardRefs: [{ code: 'ISO 14067:2018', clause: '6.4.4', formulaCode: 'ISO-14067-05', verified: true }],
    changelog: [{ version: 'v1.0.0', date: '2026-07-01', note: '初版；分母由引擎强制校验包含全部产物' }]
  },
  {
    versionCode: 'CALC-PCF-ALLOC-E@v1.0.0',
    familyCode: 'CALC-PCF-ALLOC-E',
    version: 'v1.0.0',
    digest: 'sha256:0b6e2d94',
    status: 'published',
    publishedAt: '2026-07-01',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-07-01',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'derived',
    grain: 'process',
    expr: 'E_proc * k_i',
    display: 'E_产品 = E_过程 × k_i',
    unitIn: { E_proc: 'kgCO₂e', k_i: '无量纲' },
    unitOut: 'kgCO₂e',
    round: { decimals: 6, mode: 'half-up', stage: 'final' },
    inputs: [],
    inputMetrics: [
      { ref: 'CALC-PCF-PROC-E', note: '过程排放' },
      { ref: 'CALC-PCF-ALLOC-COEF', note: '分配系数' }
    ],
    factors: [],
    standardRefs: [{ code: 'ISO 14067:2018', clause: '6.4.4', formulaCode: 'ISO-14067-06', verified: true }],
    changelog: [{ version: 'v1.0.0', date: '2026-07-01', note: '初版' }]
  },
  {
    // 审核中的版本改走「草稿」：没有审批流，只有草稿/已发布/已停用。
    // 这条草稿故意留一个 block 级闸门问题（标准条款未核验 + 因子未锁定），
    // 用来演示「元维护者直管 ≠ 不设门禁」——能保存草稿，但发布按钮会被拦住。
    versionCode: 'CALC-PCF-ALLOC-E@v2.0.0-draft',
    familyCode: 'CALC-PCF-ALLOC-E',
    version: 'v2.0.0（草稿）',
    digest: '',
    status: 'draft',
    publishedAt: '',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'derived',
    grain: 'process',
    expr: 'E_proc * k_i_list[i]',
    display: 'E_产品,i = E_过程 × k_i',
    unitIn: { E_proc: 'kgCO₂e', k_i_list: '无量纲' },
    unitOut: 'kgCO₂e',
    round: { decimals: 6, mode: 'half-up', stage: 'final' },
    inputs: [
      { symbol: 'E_proc', name: '过程排放总量', unit: 'kgCO₂e', source: 'metric:CALC-PCF-PROC-E', required: true },
      { symbol: 'k_i_list', name: '按产品列表的分配系数', unit: '无量纲', source: 'metric:CALC-PCF-ALLOC-COEF（按产品展开）', required: true }
    ],
    inputMetrics: [
      { ref: 'CALC-PCF-PROC-E', note: '过程排放' },
      { ref: 'CALC-PCF-ALLOC-COEF', note: '分配系数（本版改为按产品列表）' }
    ],
    factors: [
      { factorCode: 'EF-PCF-ELEC-*', note: '草案未写明锁定策略' }
    ],
    standardRefs: [{ code: 'ISO 14067:2018', clause: '6.4.4', formulaCode: 'ISO-14067-06', verified: false }],
    changelog: [{ version: 'v2.0.0（草稿）', date: '2026-11-28', note: '分配系数改为按产品列表，待补标准条款核验' }]
  },
  {
    versionCode: 'CALC-PCF-CFP@v1.0.0',
    familyCode: 'CALC-PCF-CFP',
    version: 'v1.0.0',
    digest: 'sha256:5a7f0c18',
    status: 'draft',
    publishedAt: '',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'ratio',
    grain: 'product',
    expr: 'E_产品总量 / 声明单位',
    display: 'CFP = E_产品总量 ÷ 声明单位',
    unitIn: { E_产品总量: 'kgCO₂e', 声明单位: '件 或 kg' },
    unitOut: 'kgCO₂e/{声明单位}',
    round: { decimals: 4, mode: 'half-up', stage: 'final' },
    inputs: [
      { symbol: '声明单位', name: '声明单位数量', unit: '件 或 kg', source: 'collectModel.pcf.declaredUnit', required: true }
    ],
    inputMetrics: [{ ref: 'CALC-PCF-STAGE-E', note: '阶段汇总', missing: true }],
    factors: [],
    standardRefs: [
      { code: 'ISO 14067:2018', clause: '6.4.5', formulaCode: 'ISO-14067-08', verified: false },
      { code: 'PAS 2050:2011', clause: '5.5', formulaCode: 'PAS-2050-04', verified: false }
    ],
    changelog: [{ version: 'v1.0.0', date: '2026-08-20', note: '初版；标准条款待逐字核对，过不了 G-STD-REF 闸门，暂为草稿' }]
  },
  {
    versionCode: 'CALC-BJ-QUOTA@v1.0.0',
    familyCode: 'CALC-BJ-QUOTA',
    version: 'v1.0.0',
    digest: 'sha256:d90a3e51',
    status: 'published',
    publishedAt: '2026-06-01',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-06-01',
    effectiveTo: '',
    execMode: 'engine',
    engineOp: 'OP-BENCHMARK-CAP',
    metricType: 'simple',
    agg: 'sum',
    grain: 'year',
    expr: 'P × B × f',
    display: 'Q = P × B × f',
    unitIn: { P: 't 或 m²', B: 'tCO₂/单位产出', f: '无量纲' },
    unitOut: 'tCO₂',
    round: { decimals: 0, mode: 'half-up', stage: 'final' },
    inputs: [
      { symbol: 'P', name: '产出量', unit: 't 或 m²', source: 'collectModel.production.output', required: true },
      { symbol: 'B', name: '行业基准值', unit: 'tCO₂/单位产出', source: 'policyRule:DB11.benchmark', required: true },
      { symbol: 'f', name: '调控系数', unit: '无量纲', source: 'policyRule:DB11.adjustFactor', required: true }
    ],
    inputMetrics: [],
    factors: [],
    standardRefs: [{ code: 'DB11/T 1787-2020', clause: '第6章', formulaCode: 'DB11-1787-21', verified: true }],
    changelog: [{ version: 'v1.0.0', date: '2026-06-01', note: '初版；基准值与调控系数走政策规则库，不写死在公式里' }]
  },
  {
    versionCode: 'CALC-BJ-NET-E@v0.9.0',
    familyCode: 'CALC-BJ-NET-E',
    version: 'v0.9.0',
    digest: 'sha256:2ec7b40d',
    status: 'draft',
    publishedAt: '',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'derived',
    grain: 'year',
    expr: 'E_实际 - E_抵消',
    display: 'E_净 = E_实际 − E_抵消',
    unitIn: { E_实际: 'tCO₂', E_抵消: 'tCO₂' },
    unitOut: 'tCO₂',
    round: { decimals: 0, mode: 'half-up', stage: 'final' },
    inputs: [{ symbol: 'E_抵消', name: 'CCER 抵消量', unit: 'tCO₂', source: 'collectModel.ccer.offset', required: true }],
    inputMetrics: [{ ref: 'CALC-BJ-FAC-E', note: '实际排放量', missing: true }],
    factors: [],
    standardRefs: [{ code: 'DB11/T 1787-2020', clause: '第7章', formulaCode: 'DB11-1787-31', verified: false }],
    changelog: [{ version: 'v0.9.0', date: '2026-09-10', note: '草稿：抵消比例上限归属政策规则，待确认是否写进公式' }]
  },
  {
    versionCode: 'CALC-ZCF-ENERGY-INTENSITY@v1.0.0',
    familyCode: 'CALC-ZCF-ENERGY-INTENSITY',
    version: 'v1.0.0',
    digest: 'sha256:71f4a8ce',
    status: 'published',
    publishedAt: '2026-06-20',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-06-20',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'ratio',
    grain: 'year',
    expr: 'E_工厂 / Et_综合能耗',
    display: 'I = E_工厂 ÷ Et',
    unitIn: { E_工厂: 'tCO₂', Et_综合能耗: 'tce' },
    unitOut: 'tCO₂/tce',
    round: { decimals: 3, mode: 'half-up', stage: 'final' },
    inputs: [],
    inputMetrics: [
      { ref: 'CALC-ZCF-TOTAL-E', note: '分子', missing: true },
      { ref: 'CALC-ZCF-ENERGY-TOTAL', note: '分母', missing: true }
    ],
    factors: [],
    standardRefs: [{ code: 'GB/T 36132-2025', clause: '5.2.1', formulaCode: 'GB-36132-11', verified: true }],
    changelog: [{ version: 'v1.0.0', date: '2026-06-20', note: '初版' }]
  },
  {
    versionCode: 'CALC-ZCF-NONFOSSIL-SHARE@v1.0.0',
    familyCode: 'CALC-ZCF-NONFOSSIL-SHARE',
    version: 'v1.0.0',
    digest: 'sha256:c98d20b3',
    status: 'published',
    publishedAt: '2026-06-20',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-06-20',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'ratio',
    grain: 'year',
    expr: 'Et_nonfossil / Et × 100',
    display: 'R = Et_nonfossil ÷ Et × 100%',
    unitIn: { Et_nonfossil: 'tce', Et: 'tce' },
    unitOut: '%',
    round: { decimals: 2, mode: 'half-up', stage: 'final' },
    inputs: [{ symbol: 'Et_nonfossil', name: '非化石能源折标量', unit: 'tce', source: 'collectModel.energy.nonfossil', required: true }],
    inputMetrics: [{ ref: 'CALC-ZCF-ENERGY-TOTAL', note: '分母', missing: true }],
    factors: [],
    standardRefs: [{ code: 'GB/T 36132-2025', clause: '5.2.3', formulaCode: 'GB-36132-13', verified: true }],
    changelog: [{ version: 'v1.0.0', date: '2026-06-20', note: '初版' }]
  },
  {
    versionCode: 'CALC-GF-REV-INT@v1.0.0',
    familyCode: 'CALC-GF-REV-INT',
    version: 'v1.0.0',
    digest: 'sha256:e0a1c734',
    status: 'published',
    publishedAt: '2026-06-20',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-06-20',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'ratio',
    grain: 'year',
    expr: 'E_工厂 / 工业总产值',
    display: 'I = E_工厂 ÷ 工业总产值',
    unitIn: { E_工厂: 'tCO₂e', 工业总产值: '万元' },
    unitOut: 'tCO₂e/万元',
    round: { decimals: 4, mode: 'half-up', stage: 'final' },
    inputs: [{ symbol: '工业总产值', name: '工业总产值', unit: '万元', source: 'collectModel.finance.industrialOutput', required: true }],
    inputMetrics: [{ ref: 'CALC-GF-TOTAL-E', note: '分子', missing: true }],
    factors: [],
    standardRefs: [{ code: 'GB/T 36132-2025', clause: '附录B', formulaCode: 'GB-36132-B1', verified: true }],
    changelog: [{ version: 'v1.0.0', date: '2026-06-20', note: '初版；与评分规则分离，只出指标值' }]
  },
  {
    versionCode: 'CALC-GF-WATER-REUSE@v1.0.0',
    familyCode: 'CALC-GF-WATER-REUSE',
    version: 'v1.0.0',
    digest: 'sha256:8b3f6a20',
    status: 'published',
    publishedAt: '2026-06-20',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '2026-06-20',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'ratio',
    grain: 'year',
    expr: 'W_reuse / (W_reuse + W_fresh) × 100',
    display: 'R = W_reuse ÷ (W_reuse + W_fresh) × 100%',
    unitIn: { W_reuse: 'm³', W_fresh: 'm³' },
    unitOut: '%',
    round: { decimals: 2, mode: 'half-up', stage: 'final' },
    inputs: [
      { symbol: 'W_reuse', name: '重复利用水量', unit: 'm³', source: 'collectModel.water.reuse', required: true },
      { symbol: 'W_fresh', name: '新水取用量', unit: 'm³', source: 'collectModel.water.fresh', required: true }
    ],
    inputMetrics: [],
    factors: [],
    standardRefs: [{ code: 'GB/T 36132-2025', clause: '附录B', formulaCode: 'GB-36132-B7', verified: true }],
    changelog: [{ version: 'v1.0.0', date: '2026-06-20', note: '初版' }]
  },
  {
    // —— 故意造一条「单位不闭合」的草稿，用来演示计算前阻断 ——
    versionCode: 'CALC-GF-SOLID-REUSE@v0.9.0',
    familyCode: 'CALC-GF-SOLID-REUSE',
    version: 'v0.9.0',
    digest: 'sha256:6d29f1ba',
    status: 'draft',
    publishedAt: '',
    retiredAt: '',
    supersededBy: '',
    effectiveFrom: '',
    effectiveTo: '',
    execMode: 'expression',
    metricType: 'ratio',
    grain: 'year',
    expr: 'S_reuse / S_total × 100',
    display: 'R = S_reuse ÷ S_total × 100%',
    unitIn: { S_reuse: 't', S_total: 't' },
    unitOut: '%',
    round: { decimals: 2, mode: 'half-up', stage: 'final' },
    inputs: [
      { symbol: 'S_reuse', name: '综合利用量', unit: 't', source: 'collectModel.solid.reuse', required: true },
      { symbol: 'S_total', name: '产生量合计', unit: 't', source: 'collectModel.solid.total', required: true }
    ],
    inputMetrics: [],
    factors: [],
    standardRefs: [{ code: 'GB/T 36132-2025', clause: '附录B', formulaCode: 'GB-36132-B9', verified: false }],
    changelog: [{ version: 'v0.9.0', date: '2026-09-18', note: '草稿：待与评价标准核对口径' }]
  }
]

/**
 * 任务快照（snapshot）—— 决策记录
 * 存的是「解析后的版本坐标」，绝不允许存「latest / 当前版本」这类别名
 * 用来演示：停用某个版本前，能看到哪些任务、模板受影响
 */
export const V2_SNAPSHOTS = [
  {
    taskId: 'TASK-ORG-2025-0001',
    scenario: 'ORG', period: '2025-01-01 ~ 2025-12-31', createdAt: '2026-03-18',
    status: '已完成', resultPreview: '合计 12,480.36 tCO₂e',
    versions: [
      { versionCode: 'CALC-ORG-FUEL-E@v1.0.0', familyCode: 'CALC-ORG-FUEL-E' },
      { versionCode: 'CALC-ORG-ELEC-E@v2.0.0', familyCode: 'CALC-ORG-ELEC-E' },
      { versionCode: 'CALC-ORG-SCOPE1-E@v1.0.0', familyCode: 'CALC-ORG-SCOPE1-E' }
    ],
    factors: [
      { factorCode: 'EF-FUEL-NATURALGAS', version: '2024-v1', value: '2.163 tCO₂/t' },
      { factorCode: 'EF-GRID-NORTH-CHINA', version: '2024-v1', value: '0.5703 tCO₂/MWh' }
    ],
    engineVersion: 'engine-1.2.1'
  },
  {
    taskId: 'TASK-ORG-2026-0004',
    scenario: 'ORG', period: '2026-01-01 ~ 2026-12-31', createdAt: '2026-08-05',
    status: '进行中', resultPreview: '暂估 11,902.44 tCO₂e',
    versions: [
      { versionCode: 'CALC-ORG-FUEL-E@v2.0.0', familyCode: 'CALC-ORG-FUEL-E' },
      { versionCode: 'CALC-ORG-ELEC-E@v2.0.0', familyCode: 'CALC-ORG-ELEC-E' },
      { versionCode: 'CALC-ORG-ELEC-TS-E@v1.0.0', familyCode: 'CALC-ORG-ELEC-TS-E' }
    ],
    factors: [
      { factorCode: 'EF-FUEL-NATURALGAS', version: '2025-v1', value: '2.163 tCO₂/t' },
      { factorCode: 'EF-GRID-HOURLY-NC', version: '2026-08-snapshot', value: '序列 744 点' }
    ],
    engineVersion: 'engine-1.4.0'
  },
  {
    taskId: 'TASK-PARK-2025-0002',
    scenario: 'PARK', period: '2025-01-01 ~ 2025-12-31', createdAt: '2026-06-22',
    status: '已完成', resultPreview: '合计 186.4 万 tCO₂',
    versions: [
      { versionCode: 'CALC-PARK-TOTAL-E@v1.0.0', familyCode: 'CALC-PARK-TOTAL-E' },
      { versionCode: 'CALC-PARK-ENERGY-TOTAL@v1.0.0', familyCode: 'CALC-PARK-ENERGY-TOTAL' },
      { versionCode: 'CALC-PARK-ENERGY-INTENSITY@v1.0.0', familyCode: 'CALC-PARK-ENERGY-INTENSITY' }
    ],
    factors: [{ factorCode: 'EF-TCE-BY-TYPE', version: '2024-v1', value: '按品种' }],
    engineVersion: 'engine-1.3.0'
  },
  {
    taskId: 'TASK-PCF-2026-0007',
    scenario: 'PCF', period: '批次 B-2026-03', createdAt: '2026-07-30',
    status: '进行中', resultPreview: '12.847 kgCO₂e/件',
    versions: [
      { versionCode: 'CALC-PCF-FLOW-E@v1.0.0', familyCode: 'CALC-PCF-FLOW-E' },
      { versionCode: 'CALC-PCF-PROC-E@v1.0.0', familyCode: 'CALC-PCF-PROC-E' },
      { versionCode: 'CALC-PCF-ALLOC-COEF@v1.0.0', familyCode: 'CALC-PCF-ALLOC-COEF' }
    ],
    factors: [{ factorCode: 'EF-LCA-ELEC-CN-2023', version: '2023-v2', value: '0.5568 kgCO₂e/kWh' }],
    engineVersion: 'engine-1.4.0'
  }
]

// ─────────────────────────────────────────────────────────────────────
// 三、校验与派生（纯函数，页面与后续服务层共用）
// ─────────────────────────────────────────────────────────────────────

/** 受控表达式词法：数字 / 标识符（含中文，与种子公式一致）/ 运算符 / 括号，括号配平 */
const EXPR_TOKEN = /^\s*(?:[0-9]+(?:\.[0-9]+)?|[A-Za-z_\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5]*|[0-9A-Za-z_·₂α-ωΑ-Ω\u4e00-\u9fa5]+|[-+*/^()]|\s)*$/

function lintExpression(ver) {
  const out = []
  if (ver && ver.execMode !== 'engine') {
    out.push(...validateExpr(ver.expr))
    out.push(...checkSymbols(ver))
  }
  return out
}

function balancedParens(s) {
  let depth = 0
  for (const ch of String(s)) {
    if (ch === '(') depth += 1
    if (ch === ')') depth -= 1
    if (depth < 0) return false
  }
  return depth === 0
}

function lightDigest(s) {
  let h = 5381
  for (let i = 0; i < s.length; i += 1) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0
  return h.toString(16).padStart(8, '0')
}

/**
 * 内容指纹：只覆盖「改了结果就变」的字段。
 * 发布后据此判断新草稿是否真的需要升版本——指纹相同就只是描述性改动。
 */
export function buildDigest(ver) {
  if (!ver) return ''
  const raw = [
    ver.familyCode,
    ver.expr,
    ver.unitOut,
    JSON.stringify(ver.unitIn || {}),
    JSON.stringify((ver.inputs || []).map(i => [i.symbol, i.unit, i.required, i.source])),
    JSON.stringify((ver.inputMetrics || []).map(m => [m.ref || m, m.missing || false])),
    JSON.stringify((ver.factors || []).map(f => [f.factorCode, f.pinnedVersion || ''])),
    ver.round ? [ver.round.decimals, ver.round.mode, ver.round.stage].join('|') : '',
    ver.metricType, ver.execMode, ver.engineOp || ''
  ].join('§')
  return 'D-' + lightDigest(raw)
}

/** 校验表达式本身：空、非法字符、括号不配平 */
export function validateExpr(expr) {
  const out = []
  const s = String(expr || '')
  if (!s.trim()) {
    out.push({ level: 'error', msg: '表达式不能为空' })
    return out
  }
  if (!balancedParens(s)) out.push({ level: 'error', msg: '括号不配平' })
  if (!EXPR_TOKEN.test(s)) out.push({ level: 'error', msg: '表达式含不支持字符（只允许数字、变量名、+ - * / ^ 和括号）' })
  return out
}

/** 表达式里用到的标识符（去掉纯数字）；中文变量名同样参与契约校验 */
export function exprSymbols(expr) {
  return String(expr || '').match(/[A-Za-z_\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5]*/g) || []
}

/** 变量契约 ↔ 表达式：表达式里出现的符号必须声明单位，契约里声明的符号不能被闲置 */
export function checkSymbols(ver) {
  const issues = []
  if (!ver) return [{ level: 'error', msg: '缺少版本数据' }]
  const declared = (ver.inputs || []).map(i => i.symbol)
  const used = exprSymbols(ver.expr)
  used.forEach(s => {
    if (declared.indexOf(s) < 0) issues.push({ level: 'error', msg: `表达式用了 ${s}，但变量契约里没有声明` })
  })
  declared.forEach(s => {
    if (used.indexOf(s) < 0) issues.push({ level: 'warn', msg: `契约声明了 ${s}，但表达式没有用到` })
  })
  return issues
}

/** 单位量纲归并：把 t / kg / MWh / 万元 … 归到基础量纲，用于等式两侧比对 */
const DIM_TABLE = {
  t: { mass: 1 },
  kg: { mass: 1 },
  人: { count: 'person' },
  万元: { currency: 1 },
  GJ: { energy: 1 },
  MWh: { energy: 1 },
  tce: { energy: 'coal' },
  '%': { ratio: 1 },
  无量纲: { ratio: 1 },
  'tCO₂': { emission: 1 },
  'tCO₂e': { emission: 1 },
  'kgCO₂e': { emission: 1 }
}

function dimOf(unit) {
  if (!unit) return null
  if (DIM_TABLE[unit]) return DIM_TABLE[unit]
  // 复合单位：tCO₂e/万元、tCO₂/tce、kgCO₂e/{声明单位}
  const parts = String(unit).split('/')
  if (parts.length === 2) {
    const num = dimOf(parts[0].trim())
    const den = dimOf(parts[1].trim())
    return { composite: true, num, den, raw: unit }
  }
  return { raw: unit }
}

/** 发布前的全量体检：表达式合法性 + 变量契约 + 量纲 + 闸门，给「新建/编辑版本」弹窗实时用 */
export function lintVersion(ver, families, versions) {
  const out = []
  validateExpr(ver.expr).forEach(i => out.push({ ...i, group: '表达式' }))
  checkSymbols(ver).forEach(i => out.push({ ...i, group: '变量契约' }))
  validateUnits(ver).forEach(i => {
    if (!/输入 .* 未声明单位/.test(i.msg)) out.push({ ...i, group: '单位量纲' })
  })
  const gate = runGate(ver, families, versions)
  gate.blockers.forEach(msg => {
    if (!out.some(o => o.msg === msg)) out.push({ level: 'error', msg, group: '发布闸门' })
  })
  gate.warns.forEach(msg => {
    if (!out.some(o => o.msg === msg)) out.push({ level: 'warn', msg, group: '发布闸门' })
  })
  return out
}

/** 新建草稿：families.versionCodes 与 versions 必须同时改，否则会出现孤儿版本 */
export function attachVersion(families, versions, familyCode, ver) {
  const fam = families.find(f => f.familyCode === familyCode)
  if (!fam) return { families, versions, ok: false, reason: '公式族不存在' }
  if (versions.some(v => v.versionCode === ver.versionCode)) {
    return { families, versions, ok: false, reason: `版本号 ${ver.versionCode} 已存在` }
  }
  const nextFamilies = families.map(f => (
    f.familyCode === familyCode
      ? { ...f, versionCodes: Array.from(new Set([...(f.versionCodes || []), ver.versionCode])) }
      : f
  ))
  return { families: nextFamilies, versions: versions.concat([ver]), ok: true }
}

/** 去掉用户没填的空行，避免空条款/空因子混进指纹与闸门 */
export function tidyVersion(ver) {
  const out = { ...ver }
  out.standardRefs = (ver.standardRefs || []).filter(r => r && r.code)
  out.factors = (ver.factors || []).filter(f => f && f.factorCode)
  out.inputs = (ver.inputs || []).filter(i => i && i.symbol)
  out.inputMetrics = (ver.inputMetrics || []).filter(m => m && m.ref)
  return out
}

/**
 * 从需求单带出公式族草案：需求里已有 场景/对象/指标/单位，新建时不必再选一遍。
 * 编码按字典 code 映射（需求里存的是名称），对不上就原样保留，让人在表单里改。
 */
export function familySeedFromDemand(d) {
  if (!d) return null
  const codeOf = (list, name) => {
    const hit = list.find(x => x.name === name || x.code === name)
    return hit ? hit.code : name
  }
  const flatObjects = []
  V2_OBJECTS.forEach(g => {
    flatObjects.push(g)
    ;(g.children || []).forEach(c => flatObjects.push(c))
  })
  const key = String(d.indicatorName || d.key || 'NEW').replace(/[\s/\\|]/g, '')
  return {
    familyCode: `CALC-${d.scenario}-${key}`,
    name: d.indicatorName,
    scenario: d.scenario,
    boundary: codeOf(V2_BOUNDARIES, d.boundary),
    object: codeOf(flatObjects, d.object),
    method: codeOf(V2_METHODS, d.method),
    indicator: d.indicatorName,
    unit: d.indicatorUnit,
    meaning: d.note || '',
    owner: '碳核算组',
    metricType: 'simple',
    familyStatus: '草稿',
    versionCodes: []
  }
}

/** 建议下一个版本号：取同族最大语义版本升修位（v1.0.0 → v1.0.1） */
export function nextVersionLabel(versions, familyCode) {
  const nums = versions
    .filter(v => v.familyCode === familyCode)
    .map(v => /v(\d+)\.(\d+)\.(\d+)/.exec(v.name || v.version || v.versionCode || ''))
    .filter(Boolean)
    .map(m => [Number(m[1]), Number(m[2]), Number(m[3])])
  if (!nums.length) return 'v1.0.0'
  const max = nums.reduce((a, b) => {
    if (a[0] !== b[0]) return a[0] > b[0] ? a : b
    if (a[1] !== b[1]) return a[1] > b[1] ? a : b
    return a[2] >= b[2] ? a : b
  })
  return `v${max[0]}.${max[1]}.${max[2] + 1}`
}

/**
 * 从公式族带出草稿骨架：基线版本的计算域原样继承（expr / 契约 / 单位 / 舍入），
 * 维护者只需要改真正要改的那几处——降低新建草稿的门槛。
 */
export function draftFromFamily(family, versions) {
  if (!family) return null
  const base = (versions || []).find(v => v.familyCode === family.familyCode && v.status === 'published') ||
    (versions || []).find(v => v.familyCode === family.familyCode) || null
  const label = nextVersionLabel(versions || [], family.familyCode)
  const today = new Date().toISOString().slice(0, 10)
  const draft = tidyVersion({
    ...(base ? JSON.parse(JSON.stringify(base)) : {}),
    versionCode: `${family.familyCode}@${label}`,
    familyCode: family.familyCode,
    version: label,
    status: 'draft',
    publishedAt: null,
    effectiveFrom: today,
    changelog: base ? [{ version: label, date: today, note: `基于 ${base.version} 创建草稿` }] : [],
    digest: '',
    expr: base ? base.expr : '',
    display: base ? base.display : '',
    unitOut: base ? base.unitOut : family.unit,
    unitIn: base ? base.unitIn : {},
    inputs: base ? base.inputs : [{ symbol: '', name: '', unit: '', source: '', required: true, defaultValue: '' }],
    inputMetrics: base ? base.inputMetrics : [],
    factors: base ? base.factors : [],
    round: base ? base.round : { decimals: 2, mode: '四舍五入', stage: '每次计算' },
    agg: base ? base.agg : 'sum',
    grain: base ? base.grain : '',
    metricType: base ? base.metricType : (family.metricType || 'simple'),
    execMode: base ? base.execMode : 'expression',
    engineOp: base ? base.engineOp : '',
    note: '',
    standardRefs: base ? JSON.parse(JSON.stringify(base.standardRefs || [])) : []
  })
  draft.digest = buildDigest(draft)
  return draft
}

/**
 * 基于某个已发布版本「创建新草稿」——计算域要改就走这条路，旧版本继续服务历史任务。
 */
export function nextDraft(versions, versionCode) {
  const base = (versions || []).find(v => v.versionCode === versionCode)
  if (!base) return null
  const label = nextVersionLabel(versions, base.familyCode)
  const today = new Date().toISOString().slice(0, 10)
  const draft = tidyVersion({
    ...JSON.parse(JSON.stringify(base)),
    versionCode: `${base.familyCode}@${label}`,
    version: label,
    status: 'draft',
    publishedAt: null,
    supersededBy: '',
    effectiveFrom: today,
    effectiveTo: '',
    changelog: (base.changelog || []).concat([{ version: label, date: today, note: `基于 ${base.version} 创建草稿` }])
  })
  draft.digest = buildDigest(draft)
  return draft
}

/**
 * 单位闭合校验（对应验收标准 A3：量纲不匹配在计算前阻断）
 * 只做「输出单位能否由输入单位组合出来」的粗校验，够原型演示用。
 */
export function validateUnits(ver) {
  const issues = []
  if (!ver || !ver.unitOut) {
    issues.push({ level: 'error', msg: '缺少输出单位 unitOut' })
    return issues
  }
  const outDim = dimOf(ver.unitOut)
  const inUnits = Object.values(ver.unitIn || {})

  // 1. 每个输入是否有单位
  ;(ver.inputs || []).forEach(inp => {
    if (!inp.unit) issues.push({ level: 'error', msg: `输入 ${inp.symbol} 未声明单位` })
  })

  // 2. ratio 类型：输出必须是复合单位（分子/分母），或 % / 无量纲
  if (ver.metricType === 'ratio') {
    const isPureRatio = ver.unitOut === '%' || ver.unitOut === '无量纲'
    if (!outDim.composite && !isPureRatio) {
      issues.push({ level: 'error', msg: `ratio 类型输出应为复合单位或 %/无量纲，当前为 ${ver.unitOut}` })
    }
    if (isPureRatio) {
      const nums = inUnits.filter(u => u && !isPureRatioUnit(u))
      const allSame = inUnits.every(u => JSON.stringify(dimOf(u)) === JSON.stringify(dimOf(inUnits[0])))
      if (inUnits.length >= 2 && !allSame) {
        issues.push({ level: 'error', msg: `输出为比率，但输入量纲不一致（${inUnits.join(' / ')}）` })
      }
      if (nums.length && inUnits.length < 2) {
        issues.push({ level: 'warn', msg: '比率指标至少需要分子与分母两个输入' })
      }
    }
  }

  // 3. derived 必须声明 inputMetrics（借 MetricFlow 的硬约束）
  if (ver.metricType === 'derived' && (!ver.inputMetrics || !ver.inputMetrics.length)) {
    issues.push({ level: 'error', msg: 'derived 类型必须显式声明 inputMetrics' })
  }

  // 4. 引用的指标必须存在
  ;(ver.inputMetrics || []).forEach(m => {
    if (m.missing) {
      issues.push({ level: 'warn', msg: `引用的指标 ${m.ref} 尚未在库中登记` })
    }
  })

  // 5. engine 模式必须有算子名
  if (ver.execMode === 'engine' && !ver.engineOp) {
    issues.push({ level: 'error', msg: 'execMode=engine 必须声明 engineOp' })
  }
  if (ver.execMode === 'engine' && ver.engineOp && !V2_ENGINE_OPS.some(o => o.code === ver.engineOp)) {
    issues.push({ level: 'error', msg: `引擎算子 ${ver.engineOp} 未在算子登记表中` })
  }

  return issues
}

function isPureRatioUnit(u) {
  return u === '%' || u === '无量纲'
}

/**
 * 发布闸门（替代审批流的那道关）
 * 没有审批人，所以「能不能发」必须由规则说话，不能由页面按钮说话。
 * 返回 { blockers, warns }：blockers 非空则禁止发布；warns 允许发但要用户确认并写进变更记录。
 */
export function validateReuse(family, families, versions) {
  const issues = []
  if (!family || !family.reuseOf) return issues
  const target = (families || []).find(f => f.familyCode === family.reuseOf)
  if (!target) {
    issues.push({ level: 'error', msg: `通用口径引用 ${family.reuseOf} 未登记` })
    return issues
  }
  if (target.scenario !== 'UTIL') {
    issues.push({ level: 'error', msg: `通用口径引用 ${family.reuseOf} 不属于通用口径` })
  }
  if (family.familyCode === target.familyCode) {
    issues.push({ level: 'error', msg: '公式族不能引用自身作为通用口径' })
  }
  const targetPublished = (versions || []).filter(v => v.familyCode === target.familyCode && v.status === 'published')
  if (!targetPublished.length) {
    issues.push({ level: 'error', msg: `通用口径 ${target.familyCode} 尚无发布版本` })
  }
  return issues
}

export function runGate(ver, families, versions) {
  const blockers = []
  const warns = []

  if (ver.status === 'published') blockers.push('已发布的版本不可再发布（发布后不可变，要改请创建新草稿）')
  if (ver.status !== 'draft' && ver.status !== 'published') blockers.push('只有草稿可以发布')

  // G-EXPR / G-IN-PRESENT / G-DERIVED / G-REF-EXIST：复用表达式、契约和量纲校验里的 error
  lintExpression(ver).forEach(i => {
    if (i.level === 'error') blockers.push(i.msg)
  })
  const issues = validateUnits(ver)
  issues.filter(i => i.level === 'error').forEach(i => blockers.push(i.msg))

  // G-IN-PRESENT：必填变量必须有来源
  ;(ver.inputs || []).forEach(inp => {
    if (inp.required && !inp.source) blockers.push(`必填变量 ${inp.symbol} 未声明数据来源`)
  })

  // G-DERIVED：派生类必须登记下钻指标，且每个下钻指标都必须已登记
  if (ver.metricType === 'derived') {
    const im = ver.inputMetrics || []
    if (!im.length) blockers.push('派生类必须登记下钻指标')
    else if (im.some(m => m.missing)) blockers.push('派生类登记的下钻指标尚未全部在库中登记')
  }

  // G-REF-EXIST：因子引用不能悬空
  ;(ver.factors || []).forEach(f => {
    if (!f.factorCode) blockers.push('因子依赖缺少 factorCode')
  })

  // G-REUSE-COMMON：场景复用通用口径时必须指向有效的通用发布版本
  const family = (families || []).find(f => f.familyCode === ver.familyCode)
  if (family) {
    validateReuse(family, families, versions).forEach(i => {
      if (i.level === 'error') blockers.push(i.msg)
    })
  }

  // G-DIGEST
  if (!ver.digest) blockers.push('缺少内容指纹 digest，无法判断是否需要新版本')

  // G-STD-REF：未核对条款不能进入正式计算依据
  const refs = ver.standardRefs || []
  if (!refs.length) blockers.push('缺少标准引用')
  else if (!refs.some(r => r.verified)) blockers.push('全部标准条款均未逐字核对，不能发布')
  refs.filter(r => !r.verified).forEach(r => {
    blockers.push(`条款 ${r.code} ${r.clause} 尚未逐字核对`)
  })
  // G-FACTOR-PIN（warn）
  ;(ver.factors || []).forEach(f => {
    if (f.factorCode && !f.pinnedVersion) warns.push(`因子 ${f.factorCode} 未声明版本锁定策略，运行时可能取到新因子`)
  })

  // 生效日
  if (!ver.effectiveFrom) blockers.push('缺少生效起始日 effectiveFrom')

  return { blockers, warns, pass: blockers.length === 0 }
}

/** 兼容旧调用：返回 [] 才允许发布 */
export function canPublish(ver, families, versions) {
  return runGate(ver, families, versions).blockers
}

/** 影响分析：某版本被哪些快照/任务引用 */
export function impactedByVersion(versionCode) {
  return V2_SNAPSHOTS.filter(s => s.versions.some(v => v.versionCode === versionCode))
}

/** 目录派生：场景 → 对象 → 指标 → 公式族 */
export function buildCatalog(families) {
  const byScenario = {}
  V2_SCENARIOS.forEach(s => { byScenario[s.code] = { ...s, objects: {} } })
  families.forEach(f => {
    const sc = byScenario[f.scenario]
    if (!sc) return
    if (!sc.objects[f.object]) sc.objects[f.object] = { code: f.object, indicators: {} }
    const obj = sc.objects[f.object]
    if (!obj.indicators[f.indicator]) {
      obj.indicators[f.indicator] = { indicator: f.indicator, unit: f.unit, families: [] }
    }
    obj.indicators[f.indicator].families.push(f)
  })
  return byScenario
}

/**
 * 核心匹配规则：一个需求算「已覆盖」，当且仅当存在 场景 + 对象 一致、
 * 且指标名互相包含的公式族——并且该族至少有一个「已发布」版本。
 *
 * 说明（原型的诚实处）：这里用名称包含做临时匹配，是因为 v2 种子数据还没有
 * 需求↔公式族的显式外键。正式设计必须在公式族上落 indicatorCode，
 * 让「计算键」成为真正的连接键，而不是靠名字撞。
 */
function familyMatchesDemand(f, d) {
  if (f.scenario !== d.scenario || f.object !== d.object) return false
  const a = f.indicator || ''
  const b = d.indicatorName || ''
  return a.includes(b) || b.includes(a)
}

/** 覆盖矩阵：需求 × 是否有公式族覆盖 */
export function buildCoverage(demands, families, versions) {
  const vs = versions || []
  const rows = demands.map(d => {
    const matched = families.filter(f => familyMatchesDemand(f, d))
    let state = 'covered'
    if (d.demandStatus === '人工确认') {
      state = 'manual'
    } else if (!matched.length) {
      state = 'gap'
    } else {
      // 族有版本但没有任何已发布版本 → 待发布；族还没有版本 → 缺口
      const hasPublished = matched.some(f =>
        vs.length
          ? vs.some(v => v.familyCode === f.familyCode && v.status === 'published')
          : f.familyStatus === '已发布'
      )
      const hasAnyVersion = matched.some(f => (f.versionCodes || []).length)
      state = hasPublished ? 'covered' : hasAnyVersion ? 'draft' : 'gap'
    }
    return { ...d, matchedFamilies: matched, state }
  })
  const summary = { covered: 0, draft: 0, gap: 0, manual: 0 }
  rows.forEach(r => { summary[r.state] += 1 })
  return { rows, summary }
}

export function matchesProductLayer(family, layer) {
  if (!layer || layer === 'all') return true
  return !!(family && family.layer === layer)
}

export function matchesFamilySearch(family, versions, query) {
  const q = String(query || '').trim().toLowerCase()
  if (!q) return true
  const own = [family && family.familyCode, family && family.name, family && family.indicator, family && family.indicatorCode, family && family.productFormulaCode]
  const refs = (versions || [])
    .filter(v => family && v.familyCode === family.familyCode)
    .flatMap(v => (v.standardRefs || []).map(r => r.formulaCode))
  return own.concat(refs).some(value => String(value || '').toLowerCase().includes(q))
}

export function createSourceObject(form, families, paramGroups, objectBindings) {
  const data = form || {}
  const inherited = (objectBindings || []).find(b => b.objectTypeCode === data.objectTypeCode && !b.sourceObjectCode) ||
    (objectBindings || []).find(b => b.objectTypeCode === data.objectTypeCode) || {}
  const resolved = {
    ...data,
    familyCode: data.familyCode || inherited.familyCode || '',
    paramGroupCode: data.paramGroupCode || inherited.paramGroupCode || '',
    paramGroupVersion: data.paramGroupVersion || inherited.paramGroupVersion || ''
  }
  const required = ['sourceObjectCode', 'objectTypeCode', 'name', 'familyCode', 'paramGroupCode', 'paramGroupVersion']
  const missing = required.filter(key => !String(resolved[key] || '').trim())
  if (missing.length) return { ok: false, reason: '缺少必填字段：' + missing.join('、') }
  if (!(families || []).some(f => f.familyCode === resolved.familyCode)) {
    return { ok: false, reason: '绑定的公式族不存在' }
  }
  const group = (paramGroups || []).find(g => g.paramGroupCode === resolved.paramGroupCode && g.version === resolved.paramGroupVersion)
  if (!group) return { ok: false, reason: '参数组版本不存在' }
  return {
    ok: true,
    createdFamily: false,
    sourceObject: {
      sourceObjectCode: data.sourceObjectCode,
      objectTypeCode: data.objectTypeCode,
      name: data.name,
      activityBasis: data.activityBasis || '',
      factorMatch: data.factorMatch || '',
      standardCodes: data.standardCodes || '',
      status: 'active'
    },
    binding: {
      bindingCode: 'BIND-' + data.sourceObjectCode,
      objectTypeCode: data.objectTypeCode,
      sourceObjectCode: data.sourceObjectCode,
      familyCode: resolved.familyCode,
      versionPolicy: 'published',
      paramGroupCode: resolved.paramGroupCode,
      paramGroupVersion: resolved.paramGroupVersion,
      factorPolicy: 'pin'
    }
  }
}

/** 计算参数来源类型：模型构建只消费结构化来源，不负责因子匹配 */
export const V2_SOURCE_TYPES = [
  { code: 'collectModel', name: '采集模型' },
  { code: 'factorLibrary', name: '排放因子（匹配 Skill）' },
  { code: 'metric', name: '前序指标' },
  { code: 'manual', name: '人工填报' },
  { code: 'standardDefault', name: '标准缺省值' },
  { code: 'engine', name: '引擎内部值' }
]

function sourceTypeOf(input) {
  const raw = String(input && input.source || '')
  if (raw.startsWith('collectModel') || raw.startsWith('meterSeries')) return 'collectModel'
  if (raw.startsWith('factorLibrary') || raw.startsWith('factorService')) return 'factorLibrary'
  if (raw.startsWith('metric:')) return 'metric'
  if (raw === 'standardDefault') return 'standardDefault'
  if (raw.startsWith('engine:')) return 'engine'
  if (raw.startsWith('policyRule')) return 'standardDefault'
  return 'manual'
}

function sourceRoleOf(input) {
  if (input && input.sourceRole) return input.sourceRole
  const name = String(input && input.name || '')
  if (/因子/.test(name)) return 'factor'
  if (/折标|折算/.test(name)) return 'conversion-factor'
  if (/活动|消耗|购入|投入|产出|人数|产值/.test(name)) return 'activity-data'
  return 'calculation-parameter'
}

function normalizeStandardRef(ref) {
  const code = ref.standardCode || ref.code || ''
  const inferredVersion = /:([0-9]{4})$/.test(code)
    ? code.match(/:([0-9]{4})$/)[1]
    : (/[- ]([0-9]{4})$/.test(code) ? code.match(/[- ]([0-9]{4})$/)[1] : '')
  return {
    standardCode: code,
    standardVersion: ref.standardVersion || ref.version || inferredVersion,
    clause: ref.clause || '',
    standardFormulaCode: ref.standardFormulaCode || ref.formulaCode || '',
    verified: !!ref.verified
  }
}

/**
 * 场景计算模型构建的只读契约。
 * 公式库只返回公式、参数需求和汇总规则；因子匹配由独立 Skill + 大模型完成。
 */
export function buildModelContract(family, version, families, versions) {
  if (!family || !version) {
    return { status: 'not_found', reason: '公式族或版本不存在' }
  }
  const isAggregation = family.kind === 'aggregation' || family.metricType === 'derived' || version.metricType === 'derived'
  const parameters = (version.inputs || []).map(input => {
    const sourceType = sourceTypeOf(input)
    return {
      symbol: input.symbol,
      name: input.name,
      meaning: input.meaning || input.name,
      unit: input.unit || '',
      dimension: input.dimension || '',
      required: !!input.required,
      defaultValue: input.defaultValue,
      sourceType,
      sourceRole: sourceRoleOf(input),
      selectionHint: sourceType === 'factorLibrary' ? '由因子匹配 Skill 结合场景和活动数据选择实际因子' : ''
    }
  })
  const aggregation = isAggregation
    ? {
        operator: version.agg || 'sum',
        inputs: (version.inputMetrics || []).map(m => m.ref || m),
        groupBy: version.grain || '',
        scopeSource: 'scenarioModel'
      }
    : null
  return {
    status: version.status === 'published' ? 'resolved' : 'candidate',
    familyCode: family.familyCode,
    versionCode: version.versionCode,
    digest: version.digest || '',
    indicator: {
      code: family.indicatorCode || '',
      name: family.indicator || '',
      unit: version.unitOut || family.unit || ''
    },
    kind: family.kind || '',
    metricType: version.metricType || family.metricType || '',
    execMode: version.execMode || '',
    engineOp: version.engineOp || '',
    parameters,
    inputMetrics: (version.inputMetrics || []).map(m => ({ ref: m.ref || m, note: m.note || '', missing: !!m.missing })),
    aggregation,
    standardRefs: (version.standardRefs || []).map(normalizeStandardRef)
  }
}

/** 对象名 / 指标名查表 */
export function objectName(code) {
  for (const o of V2_OBJECTS) {
    if (o.code === code) return o.name
    const sub = (o.children || []).find(c => c.code === code)
    if (sub) return sub.name
  }
  return code
}
export function scenarioName(code) {
  const s = V2_SCENARIOS.find(x => x.code === code)
  return s ? s.name : code
}
export function boundaryName(code) {
  const b = V2_BOUNDARIES.find(x => x.code === code)
  return b ? b.name : code
}
export function methodName(code) {
  const m = V2_METHODS.find(x => x.code === code)
  return m ? m.name : code
}
export function metricTypeName(code) {
  const t = V2_METRIC_TYPES.find(x => x.code === code)
  return t ? t.name : code
}
export function metricTypeColor(code) {
  const t = V2_METRIC_TYPES.find(x => x.code === code)
  return t ? t.color : '#909399'
}
