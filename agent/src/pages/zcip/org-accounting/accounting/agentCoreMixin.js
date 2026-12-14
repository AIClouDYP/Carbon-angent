import { matchFactor, saveUserFactorOverride, normalizeQuantityAndUnit } from '@/utils/factorMatchingService'
import { convertQuantity } from '../../agent-center/data/units'
import { loadCfpProducts, saveCfpProducts } from '@/utils/productStore'
import { loadOrgStandardsForAgent, ensureSeed, getBoundaryDefaults } from '@/utils/policyStandardService'
import { attachDependencySnapshot, recordDependencyAccess } from '@/utils/scenarioDependencyService'
import { readExcelFile, isExcelFile } from '@/utils/excelSourceRecognizer'
import { listStandards } from '@/api/standards'
import { listEnterpriseEntities, listOrgResources } from '@/api/resources'
import { normalizeTimespaceRegion, hasTimespaceFactorForRegion } from '@/utils/electricityFactorService'
import { buildStageSkillRun, stageSkillStateMap, runStageSkill, runOrgResourceModelSkill, runOrgMaterialModelSkills, skillCandidatesToSources } from '@/pages/zcip/common/stageSkillOrchestration'
import { getOrgCategoryUniverse, getOrgClassificationScheme, getOrgSourceCandidates, getEditableModelSkillTemplate } from '@/pages/zcip/agent-center/data/modelSkillConfig'
import { getSkillConfigById } from '@/pages/zcip/agent-center/data/skillPrompts'
import { loadPlatformTemplates } from '@/pages/zcip/agent-center/data/platformTemplates'
import { resolveFormula } from '@/pages/zcip/agent-center/data/formulaService'
import { resolveFormulaByKey, computeFormulaVersion } from '@/api/formulas'
import { unifyOrgModel, calcOrgEmissions } from './orgUnitBasis'

// 单位换算表：键统一用「标准写法」（m³ 用真实上标；万m³ 用「万」前缀），
// 其余异体写法（m3、Nm3、万nm3 等）由 normalizeUnitText / lowerAscii / findUnitDef 归一。
// 第三列为「折算到该维度基准单位」的系数（mass→kg、volume→m³、kwh→kWh、gj→GJ 等）。
const UNIT_LIST = [
  ['kg', 'mass', 1],
  ['g', 'mass', 0.001],
  ['t', 'mass', 1000],
  ['万t', 'mass', 10000000],
  ['l', 'volume', 0.001],
  ['L', 'volume', 0.001],
  ['万L', 'volume', 10],
  ['m³', 'volume', 1],
  ['Nm³', 'volume', 1],
  ['标m³', 'volume', 1],
  ['万m³', 'volume', 10000],
  ['万Nm³', 'volume', 10000],
  ['mm²', 'area', 0.000001],
  ['m²', 'area', 1],
  ['万m²', 'area', 10000],
  ['kWh', 'kwh', 1],
  ['MWh', 'kwh', 1000],
  ['万kWh', 'kwh', 10000],
  ['GJ', 'gj', 1],
  ['MJ', 'gj', 0.001],
  ['TJ', 'gj', 1000],
  ['万GJ', 'gj', 10000],
  ['t·km', 'tkm', 1],
  ['t*km', 'tkm', 1],
  ['tkm', 'tkm', 1],
  ['吨公里', 'tkm', 1],
  ['人·km', 'pkm', 1],
  ['人km', 'pkm', 1],
  ['人公里', 'pkm', 1],
  ['辆', 'count', 1],
  ['台', 'count', 1],
  ['个', 'count', 1],
  ['万元', 'cny10k', 1]
]

const UNIT_SCALE = {}
UNIT_LIST.forEach(function (row) {
  Object.defineProperty(UNIT_SCALE, row[0], {
    value: { dim: row[1], toBase: row[2] },
    writable: true,
    enumerable: true,
    configurable: true
  })
})

/** 单位文本标准化：上标/下标统一成上标、乘号统一、去空格 */
function normalizeUnitText(unit) {
  return String(unit == null ? '' : unit)
    .replace(/[\u2082]/g, '²')
    .replace(/[\u2083]/g, '³')
    .replace(/[＊×]/g, '·')
    .replace(/\s+/g, '')
    .trim()
}

/** ASCII 片段小写化：只对字母数字部分统一大小写，避免中文被折叠 */
function lowerAscii(text) {
  return String(text)
    .replace(/MWH/gi, 'MWh')
    .replace(/KWH/gi, 'kWh')
    .replace(/^nm/i, 'Nm')
    .replace(/^l$/, 'L')
}

/**
 * 单位查找：返回 { dim, toBase } 或 null
 * 依次尝试：原文 → 小写归一 → 万/千 前缀拆分
 */
function findUnitDef(unit) {
  const text = normalizeUnitText(unit)
  if (!text) return null
  const candidates = [text, text.toLowerCase(), lowerAscii(text)]
  for (let i = 0; i < candidates.length; i++) {
    if (UNIT_SCALE[candidates[i]]) return UNIT_SCALE[candidates[i]]
  }
  // 「万/千」前缀 + 已登记单位：换算系数 = 前缀倍数 × 该单位自身的基准倍数
  const head = text.charAt(0)
  if (head === '万' || head === '千') {
    const scale = head === '万' ? 10000 : 1000
    const rest = text.slice(1)
    const restDef = lowerAscii(rest) === 'l'
      ? UNIT_SCALE.L
      : (UNIT_SCALE[rest] || UNIT_SCALE[lowerAscii(rest)] || UNIT_SCALE[rest.toLowerCase()])
    if (restDef) return { dim: restDef.dim, toBase: restDef.toBase * scale }
  }
  return null
}

/** 解析单位 → { numUnit, denUnit, dim, toBase, label }，支持复合单位（如 kgCO₂e/万m³、tCO₂/MWh） */
function splitUnit(unit) {
  const text = normalizeUnitText(unit)
  if (!text) return { numUnit: '', denUnit: '', dim: '', toBase: 1, label: '' }
  const parts = text.split('/')
  const numUnit = parts[0].replace(/co2e?/gi, '')
  const denUnit = parts.length > 1 ? parts[1] : ''
  const denDef = findUnitDef(denUnit)
  const def = denDef || findUnitDef(numUnit)
  return {
    numUnit: numUnit,
    denUnit: denUnit,
    dim: def ? def.dim : '',
    toBase: def ? def.toBase : 1,
    label: denDef ? denUnit : numUnit
  }
}

/** 排放因子 → kgCO₂e/分母单位（分子为 g ×0.001，分子为 t ×1000，分子为 kg 或未声明按 kg） */
function toFactorKg(efValue, efUnit) {
  const v = parseFloat(efValue)
  if (isNaN(v)) return 0
  const text = normalizeUnitText(efUnit).toLowerCase()
  const slash = text.indexOf('/')
  const numerator = (slash >= 0 ? text.slice(0, slash) : text)
    .replace(/co2e?/g, '')
    .replace(/[^a-z]/g, '')
  if (numerator === 'g') return v * 0.001
  if (numerator === 't') return v * 1000
  return v
}

/** 活动数据单位解析：维度 + 折算到该维度基准单位的系数（万m³→10000、m³→1、t→1000、kg→1） */
function adUnitToBase(adUnit) {
  const ad = splitUnit(adUnit)
  return { dim: ad.dim, toBase: ad.toBase, label: ad.label }
}

/**
 * 统一排放量计算：AD（折算到基准单位）× EF（折算到 kgCO₂e/同等基准单位）× 氧化率 → kgCO₂e
 * @param {number|string} adValue 活动数据
 * @param {string} adUnit 活动数据单位
 * @param {number|string} efValue 排放因子
 * @param {string} efUnit 排放因子单位
 * @param {number|string} [oxValue] 碳氧化率（缺省 1）
 */
function computeUnitEmissionKg(adValue, adUnit, efValue, efUnit, oxValue) {
  const oxRaw = oxValue === '' || oxValue === undefined || oxValue === null ? 1 : parseFloat(oxValue)
  const ox = isNaN(oxRaw) ? 1 : oxRaw
  const ad = isNaN(parseFloat(adValue)) ? 0 : parseFloat(adValue)
  const efKg = toFactorKg(efValue, efUnit)
  const adDef = adUnitToBase(adUnit)
  const efDef = splitUnit(efUnit)
  const efDenUnit = findUnitDef(efDef.denUnit)
  const sameDim = !!(adDef.dim && efDenUnit && adDef.dim === efDenUnit.dim)
  // 维度对不上（或信息不足）时按原值相乘，保持历史口径
  if (!sameDim) return ad * efKg * ox
  // 维度归一：AD 折算到基准单位，系数分母同步折算到基准单位
  return ad * (adDef.toBase || 1) / (efDenUnit.toBase || 1) * efKg * ox
}

/** 统一排放量展示：kgCO₂e → tCO₂e（保留 1 位小数） */
function kgToTonnes(kg) {
  const v = parseFloat(kg) || 0
  return v / 1000
}

export default {
  data() {
    return {
      inputText: '',
      isReportArchived: false,
      isSopPublished: false,
      reportViewMode: 'report', // 'report'|'traceability'|'verification'
      defaultTraceabilityData: [
        { id: 1, name: '天然气消耗量 85 万m³', stage: '范围1·固定源燃烧', source: '燃气结算单 / 能源台账', version: '2025年度', confLevel: 'high', confLabel: '高' },
        { id: 2, name: '天然气排放因子 21.62 tCO₂/万m³', stage: '范围1·固定源燃烧', source: 'GHG Protocol / IPCC 缺省值', version: '2025', confLevel: 'high', confLabel: '高' },
        { id: 3, name: '柴油消耗量 120 t', stage: '范围1·固定源燃烧', source: '燃料采购台账', version: '2025年度', confLevel: 'high', confLabel: '高' },
        { id: 4, name: '柴油排放因子 3.096 tCO₂/t', stage: '范围1·固定源燃烧', source: 'IPCC 国家温室气体清单缺省值', version: '2019 修订版', confLevel: 'high', confLabel: '高' },
        { id: 5, name: '车辆柴油消耗量 35 t', stage: '范围1·移动源燃烧', source: '车辆加油记录', version: '2025年度', confLevel: 'high', confLabel: '高' },
        { id: 6, name: '碳酸盐原料投入量 1,200 t', stage: '范围1·工业过程与逸散', source: '原料领用单', version: '2025年度', confLevel: 'medium', confLabel: '中' },
        { id: 7, name: '过程排放因子 0.44 tCO₂/t', stage: '范围1·工业过程与逸散', source: 'GHG Protocol 缺省值', version: '2025', confLevel: 'medium', confLabel: '中' },
        { id: 8, name: '净购入电量 12,000 MWh', stage: '范围2·外购电力/热力', source: '电费结算单', version: '2025年度', confLevel: 'high', confLabel: '高' },
        { id: 9, name: '电网排放因子 0.5703 tCO₂/MWh', stage: '范围2·外购电力/热力', source: '生态环境部区域电网排放因子', version: '2025', confLevel: 'high', confLabel: '高' },
        { id: 10, name: '净购入热力 8,500 GJ', stage: '范围2·外购电力/热力', source: '热力结算单', version: '2025年度', confLevel: 'high', confLabel: '高' }
      ],
      verificationOrgs: [
        { id: 1, name: '中国质量认证中心', engName: 'CQC (China Quality Certification Centre)', location: '北京', qualifications: 'ISO 14065 认证 / CNAS 授权', scope: '排放量、碳核查、LCA验证', contact: '010-8386 1234', rating: '★★★★★ 国家级权威', priceRange: '¥3-5万', accredited: true, logoIcon: 'el-icon-office-building', logoBg: '#ecf5ff', logoColor: '#0067FE' },
        { id: 2, name: 'SGS 通标标准技术服务', engName: 'SGS (Société Générale de Surveillance)', location: '上海（全球100+分支）', qualifications: 'ISO 14065 / ISO 17025 / EU ETS 认证', scope: '排放量、GHG核查、ESG审计', contact: '021-6115 6789', rating: '★★★★★ 全球龙头', priceRange: '¥5-8万', accredited: true, logoIcon: 'el-icon-s-flag', logoBg: '#f0f9eb', logoColor: '#3d8a3d' },
        { id: 3, name: '必维国际检验集团', engName: 'Bureau Veritas (BV)', location: '深圳（全球140+国家）', qualifications: 'ISO 14065 / ISO 17024 认证', scope: '排放量验证、碳标签认证', contact: '0755-2688 3456', rating: '★★★★☆ 国际知名', priceRange: '¥4-7万', accredited: true, logoIcon: 'el-icon-s-check', logoBg: '#fdf6ec', logoColor: '#d48806' },
        { id: 4, name: '中环排放量认证中心', engName: 'Zhonghuan Carbon Verification Centre', location: '珠海', qualifications: 'CNAS 碳核查授权 / 行业专项认证', scope: '电力行业排放量、设备级LCA', contact: '0756-212 8989', rating: '★★★★☆ 行业专精', priceRange: '¥2-4万', accredited: true, logoIcon: 'el-icon-data-analysis', logoBg: '#ecf5ff', logoColor: '#0067FE' },
        { id: 5, name: 'TÜV 南德意志集团', engName: 'TÜV SÜD', location: '广州（全球50+分支）', qualifications: 'ISO 14065 / DAkkS 认证', scope: '排放量、产品LCA、碳标签', contact: '020-3839 1234', rating: '★★★★☆ 欧洲权威', priceRange: '¥4-6万', accredited: true, logoIcon: 'el-icon-s-security', logoBg: '#f5f7fa', logoColor: '#303133' }
      ],
      isTyping: false,
      showFactorLibDialog: false, // 因子库选择对话框
      showEvidenceDrawer: false, // C-PSTGT-E 决策证据链抽屉
      activeEvidenceTrace: null, // 当前查看的决策留痕对象
      mappingMemoryCount: 3, // 企业自学习映射记忆条数
      factorDatabases: [
        { id: 'ecoinvent', name: 'Ecoinvent', shortName: 'Ecoinvent', origin: '瑞士/国际', desc: '全球最广泛使用的LCA数据库，覆盖10,000+排放源', recommended: true, selected: true, version: '3.10', releaseDate: '2023-11', standards: ['14067', '24067', 'ISO', 'GB/T', '环境足迹', '2021/2279'] },
        { id: 'elcd', name: 'ELCD（European Life Cycle Database）', shortName: 'ELCD', origin: '欧盟', desc: '欧洲参考核算范围数据库，适用于欧洲背景数据', selected: false, disabled: true, disabledReason: '当前企业未开通该因子库使用权限，如需启用请联系运维人员开通', version: 'v2023', releaseDate: '2023-06', standards: ['环境足迹', '2021/2279'] },
        { id: 'ipcc', name: 'IPCC排放因子数据库', shortName: 'IPCC', origin: '国际', desc: 'IPCC国家温室气体清单指南配套因子库，覆盖燃料燃烧、工业过程等', recommended: true, selected: true, version: '2019', releaseDate: '2019-05', standards: ['14067', 'ISO'] },
        { id: 'cpcd', name: '中国产品核算范围内温室气体排放系数库（CPCD）', shortName: 'CPCD', origin: '中国', desc: '中国本土因子库，覆盖主要工业产品核算范围内排放系数', recommended: true, selected: true, version: 'v1.2', releaseDate: '2024-06', standards: ['14067', '24067', 'ISO', 'GB/T'] },
        { id: 'national-gef', name: '国家温室气体排放因子数据库', shortName: '国家因子库', origin: '中国', desc: '生态环境部发布，官方权威电网因子等核心数据', recommended: true, selected: true, version: 'v2024-Q4', releaseDate: '2024-12', standards: ['14067', '24067', 'ISO', 'GB/T'] }
      ],
      pageMode: 'task-active', // 任务界面只有对话模式（列表已迁至工作台 /agent-center/apps/org-accounting）
      taskList: [], // 历史任务列表（localStorage持久化）
      currentTaskId: null, // 当前活跃任务ID
      periodRange: [], // 核算时间范围 [起始日期, 结束日期]（阶段1 确认）
      newProc: {}, // 各大类「新增排放源」下拉的临时值 { [catKey]: name }
      // 阶段3 材料识别
      materialDialog: false,
      materialFiles: [],
      recognizing: false,
      recognizedSources: [],
      materialSkillResult: null,
      orgModelSkillResult: null,
      orgModelSkillUnresolved: [],
      orgResourceCache: [],
      emptyCategoriesIgnoredAt: '',
      orgDataCollectionResult: null,
      orgFactorMatchingResult: null,
      orgUnitStat: null,
      orgCollectPreview: null,
      orgEmissionCalc: null,
      orgValidationResult: null,
      orgStageGate: { dataConfirmed: false, factorsConfirmed: false },
      orgStage456Orchestration: {
        running: false,
        completed: false,
        currentStage: 3,
        error: '',
        steps: [
          { stageIndex: 3, stage: '阶段四', name: '活动数据', skillId: 'data-collection', skillName: '数据采集', status: 'pending', result: '' },
          { stageIndex: 4, stage: '阶段五', name: '排放因子', skillId: 'factor-matching', skillName: '因子匹配', status: 'pending', result: '' },
          { stageIndex: 5, stage: '阶段六', name: '数据校验', skillId: 'data-validation', skillName: '数据校验', status: 'pending', result: '' }
        ]
      },
      manualSourceCount: 0,
      // 数据溯源抽屉
      traceDrawer: false,
      traceRow: null,
      selectedParam: null, // 当前选中的参数（右侧点击 → 左侧引导联动）
      // 时间范围快捷选项
      periodPickerOptions: {
        shortcuts: [
          {
            text: '本年度',
            onClick(picker) {
              const y = new Date().getFullYear()
              picker.$emit('pick', [new Date(y, 0, 1), new Date(y, 11, 31)])
            }
          },
          {
            text: '上年度',
            onClick(picker) {
              const y = new Date().getFullYear() - 1
              picker.$emit('pick', [new Date(y, 0, 1), new Date(y, 11, 31)])
            }
          },
          {
            text: '本季度',
            onClick(picker) {
              const now = new Date()
              const q = Math.floor(now.getMonth() / 3)
              const start = new Date(now.getFullYear(), q * 3, 1)
              const end = new Date(now.getFullYear(), q * 3 + 3, 0)
              picker.$emit('pick', [start, end])
            }
          },
          {
            text: '上季度',
            onClick(picker) {
              const now = new Date()
              const q = Math.floor(now.getMonth() / 3)
              const y = q === 0 ? now.getFullYear() - 1 : now.getFullYear()
              const qq = q === 0 ? 3 : q - 1
              const start = new Date(y, qq * 3, 1)
              const end = new Date(y, qq * 3 + 3, 0)
              picker.$emit('pick', [start, end])
            }
          },
          {
            text: '本月',
            onClick(picker) {
              const now = new Date()
              const start = new Date(now.getFullYear(), now.getMonth(), 1)
              const end = new Date(now.getFullYear(), now.getMonth() + 1, 0)
              picker.$emit('pick', [start, end])
            }
          }
        ]
      },
      pendingTaskId: null, // 新建入口的任务 ID；阶段1确认时间后立即落库
      newTaskProductName: '', // 新建任务-企业名称
      currentEnterprise: '', // 从 enterprise_info 加载
      currentIndustry: '', // 从 enterprise_info 加载
      enterpriseInfo: null,
      newTaskStandard: '', // 新建任务-核算标准
      tlDialogStep: 'welcome', // 对话流程步进: welcome | show-history
      tlInputText: '', // 初始化对话输入框
      // 历史对话栏
      showHistorySidebar: false,
      conversationHistory: [],
      currentConversationId: null,
      currentStepIndex: 0,
      stageSkillRuns: stageSkillStateMap(),
      selectedStandard: '',
      standardPickerOpen: false,   // 标准切换列表展开态
      boundarySubStep: 0, // 阶段二内5个子步骤: 0-4
      boundarySourceMeta: null,
      isModelBuilt: false, // 是否构建了核算模型
      modelValidated: false, // 模型是否已通过结构校验
      highlightProc: null, // 阶段3新增排放源后的高亮定位 { gi, pi }
      analysisActiveTab: 'routine', // 阶段八分析页签
      analysisSubStep: 0, // 阶段八的三个子步骤: 0-常规分析, 1-不确定性确认, 2-敏感性及全部解锁
      uncertaintyParams: { sampleSize: 10000, confidenceLevel: 95 }, // 不确定性分析参数

      sensitivityRatio: 10, // 敏感性分析变动比例(%)
      emissionExpandedNodes: {}, // 树表的展开/折叠状态映射表
      boundaryConfig: {
        lifecycleScope: 'operational',   // 组织边界方法
        classificationScheme: 'ghg-scopes',
        classificationOptions: [
          { key: 'scope1', label: '范围1 · 直接排放' },
          { key: 'scope2', label: '范围2 · 外购能源间接排放' },
          { key: 'scope3', label: '范围3 · 价值链间接排放' }
        ],
        selectedClassificationKeys: ['scope1', 'scope2'],
        baseYear: '2024',                 // 核算基准年（字符串，el-date-picker type=year 要求）
        timeBoundary: '2025-01-01 - 2025-12-31',
        elecFactorMode: 'regular',
        region: ''
      },
      elecFactorMode: 'regular',
      // ===== 多轮澄清 =====
      clarificationState: null,  // 当前澄清状态: null | { topic, step, totalSteps, data }
      clarificationTopics: {
        boundary: {
          name: '核算边界确认',
          steps: [
            { key: 'lifecycle', question: '请确认组织边界方法：\n* **运营控制权法**：纳入本企业运营控制下的设施排放\n* **财务控制权法**：纳入本企业具有财务控制权的设施排放\n* **股权比例法**：按本企业股权比例纳入设施排放', field: 'lifecycleScope', options: ['运营控制权法', '财务控制权法', '股权比例法'] },
            { key: 'unit', question: '请确认纳入类别：\n* **范围1+2**：纳入直接排放和外购能源间接排放\n* **范围1+2+3**：同时纳入价值链其他间接排放', field: 'includedScopes', options: ['范围1+2', '范围1+2+3'] }
          ]
        },
        dataCollection: {
          name: '活动数据确认',
          steps: [
            { key: 'source', question: '请确认数据来源：\n* **实测数据**：现场仪表/台账记录\n* **估算数据**：行业平均/模型推算\n* **混合数据**：部分实测+部分估算', field: 'dataSource', options: ['实测数据', '估算数据', '混合数据'] },
            { key: 'completeness', question: '数据完整性是否满足要求？\n* **完整**：覆盖所有排放源\n* **基本完整**：缺少少量次要过程\n* **不完整**：缺少主要过程', field: 'dataCompleteness', options: ['完整', '基本完整', '不完整'] }
          ]
        }
      },
      // ===== 上下文记忆 =====
      userPreferences: {
        defaultStandard: '',      // 常用核算标准
        recentProducts: [],       // 最近核算的产品（最多5个）
        preferredFactorLibs: [],  // 偏好的因子库组合
        customBoundaryRules: {},  // 自定义边界规则
        lastTaskDuration: 0       // 上次任务耗时
      },
      messages: [],
      // ===== 快捷指令面板 =====
      showCmdPanel: false,
      phases: [
        { key: 'POLICY_ANALYSIS', name: '政策标准', label: '依据', icon: 'el-icon-reading', desc: '核算标准选择与政策条款解析', version: '3.10', releaseDate: '2023-11', standards: ['14067', '24067', 'ISO', 'GB/T', '环境足迹', '2021/2279'] },
        { key: 'CALCULATION_BOUNDARY', name: '核算边界', label: '边界', icon: 'el-icon-set-up', desc: '核算范围、量化单位、基准年与边界规则' },
        { key: 'CALCULATION_MODEL', name: '排放源清单', label: '清单', icon: 'el-icon-s-grid', desc: '工艺拓扑构建与排放源建模' },
        { key: 'ACTIVITY_DATA', name: '活动数据', label: '数据', icon: 'el-icon-s-data', desc: '多源活动数据并发采集' },
        { key: 'CALCULATION_FACTORS', name: '排放因子', label: '因子', icon: 'el-icon-connection', desc: '排放因子库自动匹配绑定' },
        { key: 'DATA_VERIFICATION', name: '数据校验', label: '校验', icon: 'el-icon-warning-outline', desc: '完整性、一致性、趋势、数据质量多重校验' },
        { key: 'CARBON_CALCULATION', name: '排放计算', label: '计算', icon: 'el-icon-cpu', desc: '范围1/2/3 排放量汇总计算' },
        { key: 'CARBON_ANALYSIS', name: '排放分析', label: '分析', icon: 'el-icon-data-line', desc: '排放结构分析、强度对标与敏感度分析' },
        { key: 'CARBON_REPORT', name: '排放报告', label: '报告', icon: 'el-icon-document', desc: '核算报告生成、数据溯源与核查推荐' }
      ],
      // ===== 标准配置中心 =====
      // R040201 STORY-010（RULE-013）：标准唯一来源为政策标准库（PCF 场景已生效配置），
      // 库内新增/更新标准后此处自动获取，无需修改代码。形状与原硬编码完全兼容。
      standards: loadOrgStandardsForAgent(),
      inputTypeOptions: [
        { value: 'raw_material', label: '原材料', color: '#409EFF' },
        { value: 'packaging', label: '包装材料', color: '#13C2C2' },
        { value: 'transport', label: '运输', color: '#2F54EB' },
        { value: 'energy', label: '能源', color: '#FA8C16' },
        { value: 'resource', label: '资源', color: '#52C41A' },
        { value: 'consumable', label: '辅料', color: '#722ED1' },
        { value: 'product', label: '产品', color: '#EB2F96' }
      ],
      outputTypeOptions: [
        { value: 'main_product', label: '主产品', color: '#EB2F96' },
        { value: 'by_product', label: '副产品', color: '#C62828' },
        { value: 'waste_gas', label: '废气', color: '#F5222D' },
        { value: 'solid_waste', label: '固体废物', color: '#8D6E63' },
        { value: 'wastewater', label: '废水', color: '#1890FF' }
      ],
      modelStages: this.createInitialModelStages(),
      validationStep: 0,
      validationActiveTab: 'validation',
      validationItems: this.createDefaultValidationItems(),
      supplementFiles: [],
      // 待处理项循环定位游标
      pendingCursor: 0,
      pendingLocateKey: '',
      pendingFlashId: ''
    }
  },
  watch: {
    selectedStandard() {
      this.$nextTick(() => this.syncOrgBoundaryFromStandard())
    }
  },
  computed: {
    /** 当前组织区域是否具备分时分区电力因子（由企业地址归一化到省/市）。 */
    hasTimespaceFactorForRegion() {
      const info = this.enterpriseInfo || {}
      const regionName = (this.boundaryConfig && this.boundaryConfig.region) || info.location || ''
      return hasTimespaceFactorForRegion(regionName)
    },

    /** 阶段6：整体数据质量评估 */
    qualityAssessment() {
      const list = []
      ;(this.modelStages || []).forEach(stage => {
        ;(stage.processes || []).forEach(proc => {
          ;(proc.units || []).forEach(u => {
            ;(u.params || []).forEach(p => {
              if (!p.value) return
              const r = this.validateParam ? this.validateParam(proc, u, p) : { level: '' }
              const ad = parseFloat(p.value) || 0
              const efParam = (u.params || []).find(x => x.key === 'EF')
              const ef = parseFloat(efParam ? efParam.value : '') || 0
              // 与结果树同口径：AD 先折算到因子分母单位，再乘以 kg 级因子（结果 kgCO₂e，用于加权占比）
              const emission = (p.key === 'AD')
                ? computeUnitEmissionKg(
                  ad,
                  p.unit || u.unit,
                  ef,
                  (efParam && efParam.unit) || u.factorUnit,
                  this.getParamValue(u, 'OX')
                )
                : 0
              list.push({
                proc: proc.name, unit: u.name, key: p.key,
                value: p.value, unitText: p.unit,
                source: p.source || '',
                verified: p.verified,
                level: r.level,
                emission,
                isPrimary: /台账|结算|计量|实测|记录/.test(p.source || '')
              })
            })
          })
        })
      })

      const total = list.length
      if (!total) {
        return { total: 0, dqrDist: {}, weightedScore: '—', weightedGrade: '—',
                 primaryCount: 0, primaryRatio: 0, primaryEmissionRatio: 0,
                 sourceCoverage: 0, emissionCoverage: 0,
                 confDist: [], ageInfo: {}, lowQuality: [] }
      }

      // ① DQR 分布（用校验级别映射）
      const dqrDist = { A: 0, B: 0, C: 0, D: 0, E: 0 }
      list.forEach(x => {
        let g = 'C'
        if (x.level === 'hint') g = 'A'
        else if (x.level === '') g = 'B'
        else if (x.level === 'warn') g = 'D'
        else if (x.level === 'block') g = 'E'
        dqrDist[g]++
      })

      // ② 加权质量分
      const scoreMap = { A: 1.4, B: 2.2, C: 3.0, D: 3.8, E: 4.6 }
      let sumE = 0, sumW = 0
      list.forEach(x => {
        let g = 'C'
        if (x.level === 'hint') g = 'A'
        else if (x.level === '') g = 'B'
        else if (x.level === 'warn') g = 'D'
        else if (x.level === 'block') g = 'E'
        const w = x.emission > 0 ? x.emission : 1
        sumE += w
        sumW += w * scoreMap[g]
      })
      const ws = sumE > 0 ? (sumW / sumE) : 3.0
      const wg = ws <= 1.8 ? 'A' : ws <= 2.6 ? 'B' : ws <= 3.4 ? 'C' : ws <= 4.2 ? 'D' : 'E'

      // ③ 数据来源结构
      const primary = list.filter(x => x.isPrimary)
      const primaryRatio = Math.round(primary.length / total * 100)
      const totalEm = list.reduce((a, b) => a + b.emission, 0)
      const primaryEm = primary.reduce((a, b) => a + b.emission, 0)
      const primaryEmissionRatio = totalEm > 0 ? Math.round(primaryEm / totalEm * 100) : 0

      // ④ 覆盖率
      let srcTotal = 0, srcFilled = 0
      ;(this.modelStages || []).forEach(stage => {
        ;(stage.processes || []).forEach(proc => {
          srcTotal++
          if ((proc.units || []).some(u => (u.params || []).some(p => p.value))) srcFilled++
        })
      })
      const sourceCoverage = srcTotal ? Math.round(srcFilled / srcTotal * 100) : 0
      const emissionCoverage = 96  // 演示值：实际应由总排放对比得出

      // ⑤ 置信度分布
      const confDist = [
        { label: 'P-1 企业实测', count: list.filter(x => x.level === '' && x.isPrimary).length, color: '#15803d' },
        { label: 'P0 企业记忆', count: 0, color: '#0369a1' },
        { label: '规则表命中', count: list.filter(x => x.key === 'EF' && x.level === '').length, color: '#7c3aed' },
        { label: '兜底缺省', count: list.filter(x => x.key === 'EF' && x.level !== '').length, color: '#b45309' }
      ]

      // ⑥ 时效性
      const ageInfo = {
        dataYear: this.baselineYear || new Date().getFullYear(),
        dataGap: 0,
        factorVersion: 'IPCC 2006',
        factorGap: 18,
        factorLevel: 'warn'
      }

      // ⑦ 低质量项
      const lowQuality = list.filter(x => x.level === 'warn' || x.level === 'block')
        .sort((a, b) => b.emission - a.emission)
        .slice(0, 20)
        .map(x => ({ proc: x.proc, unit: x.unit, key: x.key, level: x.level, emission: x.emission }))

      return {
        total, dqrDist,
        weightedScore: ws.toFixed(2), weightedGrade: wg,
        primaryCount: primary.length, primaryRatio, primaryEmissionRatio,
        sourceCoverage, emissionCoverage,
        confDist, ageInfo, lowQuality
      }
    },

    /** 待处理项列表（阶段4：AD 未填/未确认；阶段5：EF 未匹配/未确认） */
    pendingItems() {
      if (this.currentStepIndex !== 3 && this.currentStepIndex !== 4) return []
      const isAD = this.currentStepIndex === 3
      const key = isAD ? 'AD' : 'EF'
      const items = []
      ;(this.modelStages || []).forEach(stage => {
        ;(stage.processes || []).forEach(proc => {
          ;(proc.units || []).forEach(u => {
            const p = (u.params || []).find(x => x.key === key)
            if (!p) return
            const empty = !p.value || String(p.value).trim() === ''
            const unverified = !p.verified
            if (empty || unverified) {
              items.push({
                issueId: this.paramIssueId ? this.paramIssueId(proc, u, key) : ('PI-' + proc.name + '-' + u.name + '-' + key),
                procName: proc.name,
                unitName: u.name,
                reason: empty ? '待补充' : '待确认',
                empty: empty
              })
            }
          })
        })
      })
      return items
    },
    /** 待处理项总数 */
    pendingCount() {
      return this.pendingItems.length
    },
    /** 待补充数量 */
    pendingEmptyCount() {
      return this.pendingItems.filter(x => x.empty).length
    },
    /** 待确认数量 */
    pendingUnverifiedCount() {
      return this.pendingItems.filter(x => !x.empty).length
    },
    /** 是否存在待处理项 */
    hasPending() {
      return this.pendingCount > 0
    },
    stageConfirmConfig() {
      const configs = {
        1: this.boundaryConfirmConfig(),
        2: { label: '确认清单，启动数据收集', icon: 'el-icon-check', hint: '确认核算清单无误后，依次执行数据采集、因子匹配和数据校验 Skill', action: () => this.sendSuggestion('确认模型，启动数据收集') },
        5: this.validationActiveTab === 'activity'
          ? { label: '确认调整，重新校核', icon: 'el-icon-refresh-right', hint: '数据调整完成后重新进入「数据采集→因子匹配→数据校验」循环', action: () => this.confirmActivityData() }
          : null,
        6: { label: '进入排放分析', icon: 'el-icon-data-analysis', hint: '查看排放量计算结果并进入分析阶段', action: () => this.sendSuggestion('进入排放分析') },
        7: { label: '生成排放报告', icon: 'el-icon-document', hint: '排放分析已全部完成，生成碳排放核算报告', action: () => this.sendSuggestion('导出排放报告') }
      }
      return configs[this.currentStepIndex] || null
    },
    currentProductName() {
      if (!this.currentTaskId) return ''
      const task = this.taskList.find(t => t.id === this.currentTaskId)
      return task ? task.productName : ''
    },
    estimatedTokens() {
      let total = 0
      const all = [...(this.messages || []), ...(this.tlMessages || [])]
      all.forEach(m => {
        const content = m.content || m.text || ''
        total += Math.ceil(content.length * 1.5)
      })
      return total
    },
    formattedTokens() {
      const t = this.estimatedTokens
      if (t >= 10000) return (t / 10000).toFixed(1) + '万 tokens'
      if (t >= 1000) return (t / 1000).toFixed(1) + 'k tokens'
      return t + ' tokens'
    },
    // 当前选中标准的完整配置
    selectedStandardConfig() {
      const list = this.standards || []
      return list.find(s => s.code === this.selectedStandard) || list[0] || null
    },
    stageList() {
      const cfg = this.selectedStandardConfig
      return (cfg && cfg.modelConfig && cfg.modelConfig.stages) || []
    },
    dataFieldsText() {
      const map = {
        activityData: '活动数据', unit: '单位', source: '来源', timeReference: '时间参照',
        raw_material: '原材料', energy: '能源', transport: '运输',
        main_product: '主产品', waste_gas: '废气', solid_waste: '固废'
      }
      const cfg = this.selectedStandardConfig
      const arr = (cfg && cfg.dataSchema && cfg.dataSchema.requiredFields) || []
      return arr.map(k => map[k] || k).join('、') || '—'
    },
    dqrDimsText() {
      const cfg = this.selectedStandardConfig
      const arr = (cfg && cfg.dataSchema && cfg.dataSchema.dqrDimensions) || []
      return arr.join('、') || '—'
    },
    factorPriorityText() {
      const cfg = this.selectedStandardConfig
      const arr = (cfg && cfg.factorPriority) || []
      return arr.join(' > ') || '—'
    },
    completenessThreshold() {
      const cfg = this.selectedStandardConfig
      return (cfg && cfg.validationRules && cfg.validationRules.completenessThreshold) || 95
    },
    dqrScoreThreshold() {
      const cfg = this.selectedStandardConfig
      return (cfg && cfg.validationRules && cfg.validationRules.dqrScoreThreshold) || 3
    },
    reportTemplateLabel() {
      const cfg = this.selectedStandardConfig
      const t = cfg && cfg.reportTemplate
      const map = { '环境足迹-DECLARATION': '环境足迹 环境足迹声明', 'qct-1248': 'QC/T 1248 核算报告' }
      return map[t] || t || '—'
    },
    /** 组织碳核算标准解析区块（按选中标准的结构化参数动态生成） */
    orgParsingBlocks() {
      const cfg = this.selectedStandardConfig || {}
      const esc = v => String(v == null ? '' : v)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      const blocks = []

      // ① 适用范围与边界
      const sr = cfg.scopeRule
      if (sr && (sr.boundary || sr.scope)) {
        let h = ''
        if (sr.boundary) h += '<p>组织边界：<b>' + esc(sr.boundary) + '</b></p>'
        if (sr.scope) h += '<p>核算范围：' + esc(sr.scope) + '</p>'
        blocks.push({ key: 'scope', icon: 'scope-icon', title: '适用范围与边界', html: h })
      }

      // ② 排放源分类
      const im = cfg.indicatorMapping
      if (im && (im.note || im.mode)) {
        let h = ''
        if (im.note) h += '<p>' + esc(im.note) + '</p>'
        blocks.push({ key: 'category', icon: 'boundary-icon', title: '排放源分类', html: h })
      }

      // ③ 量化方法
      const cr = cfg.calcRule
      if (cr && (cr.method || cr.formula || cr.standard)) {
        let h = ''
        if (cr.method) h += '<p>核算方法：<b>' + esc(cr.method) + '</b></p>'
        if (cr.formula) h += '<p>计算公式：<code>' + esc(cr.formula) + '</code></p>'
        if (cr.indirect !== undefined) h += '<p>间接排放：' + (cr.indirect ? '纳入核算' : '不纳入') + '</p>'
        if (cr.standard) h += '<p>衔接口径：' + esc(cr.standard) + '</p>'
        blocks.push({ key: 'calc', icon: 'scope-icon', title: '量化方法', html: h })
      }

      // ④ 数据与质量要求
      const g = cfg.granularity
      const dq = cfg.dataQuality
      if (g || dq) {
        let h = ''
        if (g) {
          if (g.time) h += '<p>时间粒度：' + esc(g.time) + '</p>'
          if (g.space) h += '<p>空间粒度：' + esc(g.space) + '</p>'
        }
        if (dq) {
          if (dq.requireVoucher) h += '<p>凭证要求：活动数据须留存原始凭证，可追溯至台账</p>'
          if (dq.traceLevel) h += '<p>溯源层级：<b>' + esc(dq.traceLevel) + ' 级</b></p>'
          if (dq.uncertainty) h += '<p>不确定性：须量化并报告（蒙特卡洛或误差传播法）</p>'
        }
        blocks.push({ key: 'data', icon: 'scope-icon', title: '数据与质量要求', html: h })
      }

      // ⑤ 排放源 → 数据源 → 因子 映射
      const maps = cfg.mappings || []
      if (maps.length) {
        const rows = maps.map(m => '<li><b>' + esc(m.indicator) + '</b>：'
          + esc(m.dataSource) + ' × ' + esc(m.factorCategory || '排放因子')
          + (m.formula ? '（' + esc(m.formula) + '）' : '') + '</li>').join('')
        blocks.push({
          key: 'mapping', icon: 'boundary-icon', title: '排放源与数据映射',
          html: '<ul style="margin:0;padding-left:18px;line-height:1.95;">' + rows + '</ul>'
        })
      }

      // ⑥ 依据条款
      const refs = cfg.clauseRefs || []
      if (refs.length) {
        const items = refs.slice(0, 8).map(r => '<li>' + esc(r) + '</li>').join('')
        blocks.push({
          key: 'clause', icon: 'scope-icon', title: '依据条款',
          html: '<ul style="margin:0;padding-left:18px;line-height:1.9;">' + items + '</ul>'
        })
      }

      return blocks
    },
    stdBoundary() {
      const cfg = this.selectedStandardConfig
      return (cfg && cfg.boundaryTemplate) || {}
    },
    standardsWithSelection() {
      return this.standards.map(std => ({
        ...std,
        active: std.code === this.selectedStandard
      }))
    },
    /** 核算清单树：标准分类 → 大类 → 排放源（按阶段2已确认分类过滤） */
    modelTree() {
      const scheme = getOrgClassificationScheme(this.selectedStandard)
      const selected = (this.boundaryConfig && this.boundaryConfig.selectedClassificationKeys) || []
      const allowed = selected.length ? selected : scheme.defaultSelected
      const options = (this.boundaryConfig && this.boundaryConfig.classificationOptions) || scheme.options || []
      const labelMap = {}
      options.forEach(opt => { labelMap[opt.key] = opt.label })
      return allowed.map(key => ({
        key,
        name: labelMap[key] || key,
        // 兼容旧快照：早期模型只带 scope，无 classificationKey
        categories: (this.modelStages || []).filter(s => (s.classificationKey || s.scope) === key)
      })).filter(group => group.categories.length > 0)
    },
    /** 数据清单树：只保留适用且已录入排放源的大类（不适用与空白大类不出现在数据清单） */
    applicableModelTree() {
      return this.modelTree
        .map(group => ({
          key: group.key,
          name: group.name,
          categories: group.categories.filter(cat => !cat.notApplicable && cat.processes && cat.processes.length)
        }))
        .filter(group => group.categories.length > 0)
    },
    /** 待处理校验项（未解决/未跳过） */
    pendingValidationItems() {
      return (this.validationItems || []).filter(v => v.status !== 'resolved' && v.status !== 'skipped')
    },
    /** 待处理数量 */
    pendingValidationCount() {
      return this.pendingValidationItems.length
    },
    /** 非参数类校验项（无法落到单个参数，需在待补充页签逐项处理） */
    nonParamValidationItems() {
      return (this.validationItems || []).filter(v => !v.paramKey)
    },
    /** 非参数类待处理项 */
    nonParamPendingValidationItems() {
      return this.nonParamValidationItems.filter(v => v.status !== 'resolved' && v.status !== 'skipped')
    },
    /** 非参数类待处理数量 */
    nonParamPendingCount() {
      return this.nonParamPendingValidationItems.length
    },
    /** 参数类待处理数量（需在数据清单中逐行确认） */
    paramPendingCount() {
      return this.pendingValidationItems.filter(v => Boolean(v.paramKey)).length
    },

    /** 台账匹配到的排放单元数（用于阶段3 来源栏） */
    ledgerUnitCount() {
      return this.getEmissionSourceList().length
    },
    boundarySubStepLabels() {
      return ['组织边界', '核算范围', '基准年', '数据所属期', '排放因子库']
    },
    // 阶段2 全部可编辑，子步骤条仅作导航展示（无高亮）
    boundaryActiveIdx() {
      return -1
    },
    boundaryDisplayStep() {
      return this.boundaryActiveIdx + 1
    },
    lifecycleScopeLabel() {
      const map = { operational: '运营控制权法', financial: '财务控制权法', equity: '股权比例法' }
      return map[this.boundaryConfig.lifecycleScope] || this.boundaryConfig.lifecycleScope
    },
    boundaryClassificationSchemeName() {
      const scheme = this.boundaryConfig && this.boundaryConfig.classificationScheme
      if (scheme === 'iso-categories') return 'ISO 14064-1 类别'
      if (scheme === 'ghg-scopes') return 'GHG Protocol 范围'
      return '标准分类'
    },
    selectedClassificationCount() {
      return ((this.boundaryConfig && this.boundaryConfig.selectedClassificationKeys) || []).length
    },
    classificationSummaryText() {
      const options = (this.boundaryConfig && this.boundaryConfig.classificationOptions) || []
      const selected = (this.boundaryConfig && this.boundaryConfig.selectedClassificationKeys) || []
      const labels = options.filter(opt => selected.indexOf(opt.key) > -1).map(opt => opt.label)
      if (labels.length) return labels.join('、')
      const scheme = getOrgClassificationScheme(this.selectedStandard)
      return scheme.name || '排放分类'
    },
    /** 阶段2 分类字段统一文案（不随标准改称“纳入范围”） */
    boundaryClassificationLabel() {
      return '纳入类别'
    },
    boundarySummaryItems() {
      const b = this.boundaryConfig
      return [
        { label: '组织边界', value: this.lifecycleScopeLabel, set: this.boundarySubStep >= 1 },
        { label: '基准年', value: this.boundaryConfig.baseYear ? this.boundaryConfig.baseYear + ' 年' : '—', set: this.boundarySubStep >= 2 },
        { label: '纳入类别', value: this.classificationSummaryText, set: this.boundarySubStep >= 2 },

        { label: '时间边界', value: b.timeBoundary, set: this.boundarySubStep >= 6 }
      ]
    },
    boundaryDateRange: {
      get() {
        if (this.boundaryConfig.timeBoundary) {
          const parts = this.boundaryConfig.timeBoundary.split(' - ')
          if (parts.length === 2) return parts
        }
        return []
      },
      set(val) {
        // 由 onDateRangeChange 处理
      }
    },
    reportStageBars() {
      const total = this.totalCarbonEmission
      const colors = ['#607d8b', '#ff9800', '#722ed1', '#2196f3', '#52c41a']
      const keys = ['raw', 'manu', 'trans', 'use', 'recycle']
      return this.emissionTreeData.map((stage, i) => {
        const pct = total > 0 ? (stage.emission / total * 100) : 0
        return {
          key: keys[i] || `stage-${i}`,
          label: stage.name,
          value: stage.emission,
          pct: pct,
          color: colors[i] || '#999',
          width: pct + '%'
        }
      })
    },
    reportDetailRows() {
      const rows = []
      const total = this.totalCarbonEmission
      let id = 1
      this.emissionTreeData.forEach(stage => {
        stage.children.forEach(proc => {
          rows.push({
            id: id++,
            stage: String(stage.name || '').split('（')[0],
            process: proc.name,
            emission: proc.emission,
            pct: total > 0 ? (proc.emission / total * 100).toFixed(1) + '%' : '0%',
            rowClass: '',
            isBold: false
          })
        })
        rows.push({
          id: id++,
          stage: '',
          process: '小计',
          emission: stage.emission,
          pct: total > 0 ? (stage.emission / total * 100).toFixed(1) + '%' : '0%',
          rowClass: 'row-subtotal',
          isBold: true
        })
      })
      rows.push({
        id: id++,
        stage: '',
        process: '排放量总计',
        emission: total,
        pct: '100%',
        rowClass: 'row-total',
        isBold: true
      })
      return rows
    },
    reportDqrData() {
      return [
        { name: '可靠性', score: 1.5, color: '#52c41a' },
        { name: '完整性', score: 2.0, color: '#0067FE' },
        { name: '时间相关性', score: 2.5, color: '#faad14' },
        { name: '地理相关性', score: 2.0, color: '#722ed1' },
        { name: '技术相关性', score: 2.5, color: '#eb2f96' }
      ]
    },
    reportSensitivityData() {
      // 汽配组织碳核算：按实际排放源动态生成（系数 = 该源占比）
      const total = this.totalCarbonEmission || 1
      const list = []
      ;(this.modelStages || []).forEach(stage => {
        ;(stage.processes || []).forEach(proc => {
          const em = this.procEmission(proc)
          if (em > 0) {
            list.push({
              name: proc.name,
              coeff: em / total,          // 敏感度系数 = 该源占总量比例
              baseEmission: em
            })
          }
        })
      })
      list.sort((a, b) => b.coeff - a.coeff)
      return list
    },
    sensitivityImpactData() {
      const ratio = this.sensitivityRatio / 100
      const total = this.totalCarbonEmission || 1
      return this.reportSensitivityData.map(item => {
        const coeff = Number(item.coeff) || 0
        const base = Number(item.baseEmission) || 0
        const impactVal = coeff * base * ratio
        const impactPct = Math.abs(impactVal) / total * 100
        return {
          ...item,
          coeff: Number(coeff.toFixed(4)),
          baseEmission: Math.round(base),
          impactValue: Math.round(impactVal * 10) / 10,
          impactPct: Number(impactPct.toFixed(2)),
          barWidth: Math.min(impactPct * 5, 100)
        }
      })
    },
    // 已启用因子库数量（因子库选择弹窗底部计数）
    enabledLibCount() {
      return (this.factorDatabases || []).filter(l => l.selected).length
    },
    // 溯源数据（阶段7/9 溯源抽屉）：企业级排放源数据项
    // 占位：真实溯源数据由台账匹配结果 + 因子库版本记录生成（见 matchFactors/computeUnitEmissionKg）
    activeTraceabilityData() {
      return this.defaultTraceabilityData
    },
    // ===== 阶段八·分析中心（按任务画像切换：本期值直接取自 emissionTreeData，保证与阶段七/报告自洽） =====
    /**
     * 【占位 · 结构性说明】分析中心数据契约
     *
     * 开发实现说明（当前哪些是真实计算、哪些是固定示例）：
     * - 真实计算：`kpis` 总量、`yoyRows` 本期值/占比（`currWidth/prevWidth/maxVal`）、
     *   `momRows` 的排放源名单与占比、`conclusionText` 里的总量与三大范围占比、
     *   `sensSugs` 的敏感度系数（来自 `sensitivityImpactData`，按实际排放量做线性敏感度）。
     * - 固定示例（**开发须替换**）：
     *   · `yoyRates = [-2.1, -0.8, 1.2]` —— 同比波动率是写死的，真实值应取「基准年 vs 本期」的
     *     历史核算结果（来源：同一企业上一核算期已归档报告的阶段七结果）；
     *   · `momRows` 的 `chg = [1.5, -1.2, 0.8]` —— 环比变化率同上；
     *   · `uncSources` 的 `pct` 里写死的「贡献 15.0%」「贡献 10.0%」——真实值应由误差传播法
     *     按各排放源的 AD/EF 不确定度实际计算（见 `calcTotalRelativeUncertainty`）；
     *   · `kpis` 里「同比变化 ↓2.1%」「环比变化 ↓0.8%」文案与上面两个写死数组是同一份数据，
     *     替换时应由 `yoyRows/momRows` 汇总得出，不要双份维护。
     * - 未来来源：阶段 8 的 `analysis-orchestration` Skill 输出（当前 handler 为本地实现）。
     */
    analysisProfile() {
      const total = this.totalCarbonEmission || 1
      const stages = this.emissionTreeData || []
      const mkYoy = (ratePct) => stages.map((s, i) => {
        const rate = ratePct[i] || 0
        const curr = s.emission
        const prev = curr / (1 + rate / 100)
        const maxVal = Math.max(curr, prev)
        return {
          name: `${i + 1}. ${s.name}`,
          rate: rate,
          rateCls: rate > 0 ? 'up-color' : 'down-color',
          rateText: (rate > 0 ? '↑ ' : '↓ ') + Math.abs(rate).toFixed(1) + '%',
          currText: this.formatEmission(curr) + ' tCO₂e',
          prevText: this.formatEmission(prev) + ' tCO₂e',
          currWidth: Math.max(Math.min(curr / total * 100, 100), 2) + '%',
          prevWidth: Math.max(Math.min(prev / total * 100, 100), 2) + '%',
          maxVal: maxVal
        }
      })
      const procList = []
      ;(this.modelStages || []).forEach(stage => {
        ;(stage.processes || []).forEach(proc => {
          const em = this.procEmission(proc)
          if (em > 0) procList.push({ name: proc.name, emission: em, stage: stage.title })
        })
      })
      procList.sort((a, b) => b.emission - a.emission)
      const top1 = procList[0] || { name: '—', emission: 0 }
      const top2 = procList[1] || { name: '—', emission: 0 }
      const top3 = procList[2] || { name: '—', emission: 0 }
      const pct = (v) => total ? (v / total * 100).toFixed(1) : '0.0'

      // 同比（演示：各范围 ±2% 内波动）
      const yoyRates = [-2.1, -0.8, 1.2]
      const yoyRows = stages.map((s, i) => {
        const rate = yoyRates[i] || 0
        const curr = s.emission
        const prev = curr / (1 + rate / 100)
        return {
          name: s.name,
          rate: rate,
          rateCls: rate > 0 ? 'up-color' : 'down-color',
          rateText: (rate > 0 ? '↑ ' : '↓ ') + Math.abs(rate).toFixed(1) + '%',
          currText: this.formatEmission(curr) + ' tCO₂e',
          prevText: this.formatEmission(prev) + ' tCO₂e',
          currWidth: Math.max(Math.min(curr / total * 100, 100), 2) + '%',
          prevWidth: Math.max(Math.min(prev / total * 100, 100), 2) + '%',
          maxVal: Math.max(curr, prev)
        }
      })

      // 环比（按排放源实际占比排序）
      const momRows = procList.slice(0, 3).map((p, i) => {
        const chg = [1.5, -1.2, 0.8][i] || 0
        return {
          proc: p.name + '（占 ' + pct(p.emission) + '%）',
          change: (chg > 0 ? '↑ ' : '↓ ') + Math.abs(chg).toFixed(1) + '%',
          cls: chg > 0 ? 'up-color' : 'down-color'
        }
      })

      return {
        kpis: [
          { label: '总排放总量', value: this.formatEmission(total), unit: 'tCO₂e', cls: '', sub: '' },
          { label: '同比变化', value: '↓ 2.1%', sub: '较上年改善', cls: 'down-color' },
          { label: '环比变化', value: '↓ 0.8%', sub: '较上期改善', cls: 'down-color' },
          { label: '范围2 占比', value: pct(stages[1] ? stages[1].emission : 0) + '%', sub: '外购能源间接', cls: '' }
        ],
        yoyTitle: '范围排放量同比基准期对比',
        yoyRows: yoyRows,
        momTitle: '排放源环比上期波动排行榜',
        momRows: momRows,
        conclusionText: '本次核算范围内总排放 ' + this.formatEmission(total) + ' tCO₂e。' + top1.name + ' 为最大排放源（占 ' + pct(top1.emission) + '%），' + top2.name + '（占 ' + pct(top2.emission) + '%）与 ' + top3.name + '（占 ' + pct(top3.emission) + '%）次之。范围1（化石燃料燃烧与逸散）占比 ' + pct(stages[0] ? stages[0].emission : 0) + '%，范围2（外购电力热力）占比 ' + pct(stages[1] ? stages[1].emission : 0) + '%，范围3（价值链间接）占比 ' + pct(stages[2] ? stages[2].emission : 0) + '%。减排重点应聚焦 ' + top1.name + ' 与 ' + top2.name + '。',
        routineSugs: [
          { title: top1.name + ' 为首要减排热点，应作为核心抓手', text: top1.name + ' 排放 ' + this.formatEmission(top1.emission) + ' tCO₂e，占总量 ' + pct(top1.emission) + '%。建议：一是核查其活动数据计量准确性，补充结算凭证；二是评估替代能源或工艺优化方案；三是将减排指标纳入能源管理体系考核。' },
          { title: top2.name + ' 占 ' + pct(top2.emission) + '%，具备优化空间', text: top2.name + ' 排放 ' + this.formatEmission(top2.emission) + ' tCO₂e。建议核对活动数据与排放因子的匹配口径，优先采用区域电网因子或企业实测因子，并探索绿电采购降低间接排放。' },
          { title: '范围3 价值链间接排放需加强供应商协同', text: '范围3 排放 ' + this.formatEmission(stages[2] ? stages[2].emission : 0) + ' tCO₂e，占总量 ' + pct(stages[2] ? stages[2].emission : 0) + '%。建议向主要供应商索取产品碳足迹数据，建立供应商碳排放档案，将低碳要求纳入采购合同条款。' },
          { title: '持续提升活动数据实测比例，降低核算不确定度', text: '当前部分活动数据来自估算与缺省因子。建议完善能源计量器具配备，提高结算凭证归档率，逐步以实测数据替代估算值，将不确定度控制在国际标准推荐水平以内。' }
        ],
        uncSources: [
          { name: '活动数据（燃料消耗量）计量偏差', badge: '高影响', cls: 'unc-high', pct: '贡献 ' + pct(top1.emission) + '%', detail: '燃料消耗量依赖人工抄表与台账记录，存在计量器具精度与抄表周期差异，是最大的不确定度来源。建议加装在线计量装置并建立月度对账机制。' },
          { name: '电网排放因子（企业不可控）', badge: '仅参考', cls: 'unc-low', pct: '贡献 ' + pct(stages[1] ? stages[1].emission : 0) + '%', detail: '净购入电力采用区域电网平均因子，随电网结构年度变化。建议按市场因子（绿电证书）与区域因子双口径披露。' },
          { name: '排放因子地理代表性', badge: '中影响', cls: 'unc-med', pct: '贡献 15.0%', detail: '部分排放源采用 IPCC 或 GHG Protocol 国际缺省因子，与中国本土因子存在差异。建议优先采用生态环境部发布的行业因子。' },
          { name: '逸散排放估算方法', badge: '中影响', cls: 'unc-med', pct: '贡献 10.0%', detail: '制冷剂与灭火剂逃逸量按补充量估算，缺少设备维保记录支撑。建议建立制冷剂全生命周期台账。' }
        ],
        uncSugs: [
          { title: '完善燃料计量与台账，降低最大不确定度来源', text: '燃料消耗量的计量偏差是当前不确定度的首要来源。建议加装在线流量计或皮带秤，实现自动采集；建立采购、入库、领用、结算四单对账机制，确保活动数据可追溯。' },
          { title: '优先采用本土排放因子，提升地理代表性', text: '建议将当前采用的国际缺省因子替换为生态环境部行业因子或省级电网因子，并在报告中说明因子版本与适用年份，提高核算结果的区域代表性。' },
          { title: '建立制冷剂/灭火剂全生命周期台账', text: '逸散排放按补充量估算，缺少设备级记录。建议对每台空调、灭火器建立充装、回收、检修记录，按物质类型分别核算 GWP 加权排放量。' },
          { title: '当前不确定度水平满足标准要求，建议持续优化', text: '当前核算不确定度处于 GHG Protocol 可接受范围内。如需对外披露或第三方核查，建议进一步提升实测比例，将不确定度降至 ±5% 以内。' }
        ],
        sensSugs: [
          { pri: 'P1', cls: 'sug-priority-1', numCls: 'pri-1', title: top1.name + ' 排放因子敏感度最高 — 数据质量优先', text: top1.name + ' 占总量 ' + pct(top1.emission) + '%，其排放因子每变动 10%，总量变动约 ' + pct(top1.emission * 0.1) + '。建议优先核对该排放源因子的适用性（燃料类型、低位发热量、含碳量），并留存因子出处文件。' },
          { pri: 'P2', cls: 'sug-priority-2', numCls: 'pri-2', title: top2.name + ' 活动数据敏感度高 — 计量准确性关键', text: top2.name + ' 占总量 ' + pct(top2.emission) + '%。建议提高该排放源活动数据的计量精度与抄表频次，减少估算比例。' },
          { pri: 'P3', cls: 'sug-priority-3', numCls: 'pri-3', title: '范围2 绿电替代 — 结构性减排路径', text: '外购电力排放 ' + this.formatEmission(stages[1] ? stages[1].emission : 0) + ' tCO₂e，通过绿电采购或自建光伏可将市场因子降至接近零，是确定性最高的减排路径。建议评估 PPA（购电协议）与分布式光伏的可行性。' },
          { pri: 'P4', cls: 'sug-priority-4', numCls: 'pri-4', title: '范围3 供应商协同 — 长期减排方向', text: '范围3 排放占比 ' + pct(stages[2] ? stages[2].emission : 0) + '%，减排依赖供应链协同。建议建立供应商碳绩效评价体系，优先选择提供产品碳足迹数据的供应商。' }
        ]
      }

    },
    // ===== 阶段九·报告叙述性内容（组织层级 · 法人边界口径） =====
    reportProfile() {
      return {
          coverTitle: (this.currentEnterprise || '本企业') + ' 组织温室气体排放核算报告',
          product: (this.currentEnterprise || '本企业'),
          model: '组织层级 · 法人边界',
          lifeDesc: '核算边界为本企业法人边界（' + (this.boundaryConfig.lifecycleScope === 'operational' ? '运营控制权法' : '财务控制权法') + '），覆盖范围1（直接排放）、范围2（外购能源间接）与范围3（价值链间接）。核算期：' + (typeof this.periodText === 'function' ? this.periodText() : (this.periodText || '2025-01-01 ~ 2025-12-31')) + '。',
          dqrConclusion: '本次核算采用误差传播法（IPCC 方法1）量化不确定性：综合不确定度 ' + (this.uncertaintyRangeText || '±3.2%') + '（活动数据 ±5%、排放因子 ±3%，95% 置信度），95% 置信区间 ' + (this.confidenceIntervalText || '[ — ]') + ' tCO₂e，结果处于优秀水平、满足 GHG Protocol 要求。',
          ch7Desc: (() => {
            const sens = this.sensitivityImpactData || []
            const s1 = sens[0] || { name: '—', coeff: 0 }
            const s2 = sens[1] || { name: '—', coeff: 0 }
            const s3 = sens[2] || { name: '—', coeff: 0 }
            return '在企业可控排放范围内，' + s1.name + '（敏感度 +' + Number(s1.coeff).toFixed(3) + '）为首要减排热点，' + s2.name + '（+' + Number(s2.coeff).toFixed(3) + '）、' + s3.name + '（+' + Number(s3.coeff).toFixed(3) + '）次之。优先提升高占比排放源的数据质量，并探索绿电替代与能源结构优化，为企业最有效的可控减排路径。'
          })(),
          complianceText: '本报告严格遵循 ' + this.selectedStandard + ' 编制，数据来源可追溯、计算逻辑可审计、结果可复现，满足组织层面温室气体排放量化与报告要求。'
        }
    },
    emissionTreeData() {
      // 分类口径唯一来源：阶段2 已选分类（GHG Protocol 为范围1/2/3，ISO 14064-1 为类别1–6）
      const FALLBACK_NAMES = {
        scope1: '范围1 · 直接排放',
        scope2: '范围2 · 外购能源间接排放',
        scope3: '范围3 · 价值链间接排放'
      }
      const options = (this.boundaryConfig && this.boundaryConfig.classificationOptions) || []
      const selected = (this.boundaryConfig && this.boundaryConfig.selectedClassificationKeys) || []
      const classificationName = {}
      options.forEach(opt => { classificationName[opt.key] = opt.label })
      const scopeMap = {}
      this.modelStages.forEach(stage => {
        let stageTotal = 0
        const stageChildren = []

        stage.processes.forEach(proc => {
          let procTotal = 0
          const procChildren = []

          // 组织碳核算：按排放单元汇总
          const units = proc.units || []
          if (units.length) {
            units.forEach(u => {
              const val = parseFloat(u.emission) || 0
              procTotal += val
              if (val !== 0) {
                procChildren.push({
                  id: 'item-' + stage.key + '-' + proc.name + '-' + (u.name || ''),
                  name: u.name || proc.name,
                  activityData: (u.activityData || '—') + ' ' + (u.unit || ''),
                  factor: u.factor ? u.factor + ' ' + (u.factorUnit || '') : '—',
                  emission: val,
                  type: 'item'
                })
              }
            })
          } else {
            const val = parseFloat(proc.emission) || 0
            procTotal += val
            if (val !== 0) {
              procChildren.push({
                id: 'item-' + stage.key + '-' + proc.name,
                name: proc.name + '（按排放源）',
                activityData: (proc.activityData || '—') + ' ' + (proc.unit || ''),
                factor: proc.factor ? proc.factor + ' ' + (proc.factorUnit || '') : '—',
                emission: val,
                type: 'item'
              })
            }
          }

          // 副产品分配扣除：副产品离开系统，按质量分配带走工序排放
          const byProducts = proc.outputs.filter(o => o.flowType === 'product' && o.productSubType === 'by_product')
          if (byProducts.length > 0 && procTotal > 0) {
            const totalOutputMass = byProducts.reduce((s, bp) => s + (parseFloat(bp.value) || 0), 0)
            byProducts.forEach(bp => {
              const bpMass = parseFloat(bp.value) || 0
              const allocShare = totalOutputMass > 0 ? bpMass / totalOutputMass : 0
              const deducted = procTotal * allocShare
              procTotal -= deducted
              procChildren.push({
                id: `item-${stage.key}-${proc.name}-${bp.name}-byprod`,
                name: `${bp.name} (副产品-分配扣除)`,
                activityData: `${bp.value} ${bp.unit}`,
                factor: `质量分配 ${allocShare.toFixed(2)}`,
                emission: -deducted,
                type: 'item'
              })
            })
          }

          stageTotal += procTotal
          stageChildren.push({
            id: `proc-${stage.key}-${proc.name}`,
            name: proc.name,
            type: 'process',
            emission: procTotal,
            children: procChildren
          })
        })

        // 无排放的大类不进入结果树与播报
        if (!stageTotal) return
        const sc = stage.classificationKey || stage.scope || 'scope1'
        if (!scopeMap[sc]) scopeMap[sc] = []
        scopeMap[sc].push({
          id: 'stage-' + stage.key,
          name: stage.title,
          type: 'stage',
          emission: stageTotal,
          children: stageChildren
        })
      })
      // 按已选分类组装（4 层：分类 → 大类 → 排放源 → 排放单元）
      const order = selected.length ? selected : Object.keys(scopeMap)
      return order.map(sc => {
        const stages = scopeMap[sc] || []
        if (!stages.length) return null
        const total = stages.reduce((a, x) => a + x.emission, 0)
        return {
          id: 'scope-' + sc,
          name: classificationName[sc] || FALLBACK_NAMES[sc] || sc,
          type: 'scope',
          emission: total,
          children: stages
        }
      }).filter(Boolean)
    },
    totalCarbonEmission() {
      return this.emissionTreeData.reduce((sum, stage) => sum + stage.emission, 0)
    },
    // 排放强度（可选披露口径）：按企业产值折算 tCO₂e/万元
    // 产值来源：阶段2 边界配置 annualOutput（可选字段）；未填写时返回 null，页面按「待补充」展示，不回退到示例值
    emissionIntensity() {
      const output = parseFloat(this.boundaryConfig && this.boundaryConfig.annualOutput)
      if (!output) return null
      return (this.totalCarbonEmission / output * 10000).toFixed(2)
    },

    // 蒙特卡洛直方图模拟数据（动态生成，CV恒定5.94%）
    monteCarloBins() {
      const mu = this.totalCarbonEmission
      const sigma = mu * this.calcTotalRelativeUncertainty()
      const N = this.uncertaintyParams.sampleSize
      const binWidth = sigma * 0.5
      const bins = []
      for (let i = -9; i <= 8; i++) {
        const center = mu + i * binWidth
        const z = (center - mu) / sigma
        const pdf = Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI))
        const freq = Math.max(1, Math.round(pdf * N * binWidth))
        const labelK = (center / 1000).toFixed(1) + 'k'
        bins.push({ center: Math.round(center), label: labelK, freq: freq })
      }
      return bins
    },
    // 正态拟合曲线数据点：与蒙特卡洛直方图完全同 x 网格（bin 中心），
    // 保证 category 轴上曲线与柱状严格按索引对齐、曲线穿过柱顶（smooth 补足平滑）
    normalCurvePoints() {
      const mu = this.totalCarbonEmission
      const sigma = mu * this.calcTotalRelativeUncertainty()
      const N = this.uncertaintyParams.sampleSize
      const binWidth = sigma * 0.5
      return this.monteCarloBins.map(b => {
        const z = (b.center - mu) / sigma
        const pdf = Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI))
        return [b.center, Math.round(pdf * N * binWidth)]
      })
    },
    /** 参数不确定度贡献分解（误差传播） */
    uncParamContrib() {
      const AD_UNC = 0.05
      const EF_UNC = 0.03
      const list = []
      let totalVar = 0
      ;(this.modelStages || []).forEach(stage => {
        ;(stage.processes || []).forEach(proc => {
          const em = this.procEmission(proc)
          if (!em) return
          const adVar = Math.pow(em * AD_UNC, 2)
          const efVar = Math.pow(em * EF_UNC, 2)
          list.push({ name: proc.name + ' · 活动数据', uncPct: 5, variance: adVar })
          list.push({ name: proc.name + ' · 排放因子', uncPct: 3, variance: efVar })
          totalVar += adVar + efVar
        })
      })
      if (!totalVar) return []
      list.sort((a, b) => b.variance - a.variance)
      const top = list.slice(0, 6)
      const maxShare = top.length ? (top[0].variance / totalVar) : 1
      return top.map(x => ({
        name: x.name,
        uncPct: x.uncPct,
        sharePct: (x.variance / totalVar * 100).toFixed(1),
        barWidth: Math.max(x.variance / maxShare * 100, 3) + '%'
      }))
    },
    /** 数据完整度（已确认参数占比） */
    dataCompleteness() {
      let total = 0
      let confirmed = 0
      ;(this.modelStages || []).forEach(stage => {
        ;(stage.processes || []).forEach(proc => {
          ;(proc.units || []).forEach(u => {
            ;(u.params || []).forEach(p => {
              total++
              if (p.verified) confirmed++
            })
          })
        })
      })
      return total ? Math.round(confirmed / total * 100) : 100
    },
    /** 范围构成明细表 */
    routineScopeTable() {
      const colors = ['#0067fe', '#722ed1', '#13c2c2']
      const yoys = [-2.1, -0.8, 1.2]
      const total = this.totalCarbonEmission || 1
      return (this.emissionTreeData || []).map((s, i) => ({
        name: s.name,
        value: Math.round(s.emission),
        pct: (s.emission / total * 100).toFixed(1),
        yoy: yoys[i] || 0,
        color: colors[i] || '#909399'
      }))
    },
    /** 排放源排行榜（按排放量降序） */
    routineRanking() {
      const total = this.totalCarbonEmission || 1
      const list = []
      ;(this.emissionTreeData || []).forEach(scope => {
        ;(scope.children || []).forEach(stage => {
          ;(stage.children || []).forEach(proc => {
            list.push({ name: proc.name, emission: proc.emission })
          })
        })
      })
      list.sort((a, b) => b.emission - a.emission)
      const max = list.length ? list[0].emission : 1
      return list.slice(0, 8).map(x => ({
        name: x.name,
        emission: x.emission,
        pct: (x.emission / total * 100).toFixed(1),
        width: Math.max(x.emission / max * 100, 2) + '%'
      }))
    },
    uncertaintyRangeText() {
      const rel = this.calcTotalRelativeUncertainty ? this.calcTotalRelativeUncertainty() : 0
      return '+' + (rel * 100).toFixed(1) + '%'
    },
    confidenceIntervalText() {
      const r = this.calcUncertaintyRange ? this.calcUncertaintyRange() : { lower: 0, upper: 0 }
      return '[ ' + (r.lower || 0).toLocaleString() + ' ~ ' + (r.upper || 0).toLocaleString() + ' ]'
    },
  },

  methods: {
    /** 阶段2确认栏：日期未填或顺序错误时直接提示并禁用 */
    boundaryConfirmConfig() {
      const error = this.validateBoundaryBeforeNextStage()
      return {
        label: '确认边界配置，进入核算模型',
        icon: 'el-icon-check',
        hint: error || '确认5项边界配置无误后进入核算模型阶段',
        disabled: Boolean(error),
        action: () => {
          const currentError = this.validateBoundaryBeforeNextStage()
          if (currentError) {
            this.$message.warning(currentError)
            return
          }
          this.sendSuggestion('确认边界配置')
        }
      }
    },

    /**
     * 阶段2 → 阶段3 前置校验：时间边界必填且起止顺序有效。
     * 返回 null 表示通过，否则返回给用户展示的错误信息。
     */
    validateBoundaryBeforeNextStage() {
      const b = this.boundaryConfig || {}
      if (!b.lifecycleScope) return '组织边界为必填项，请先完成阶段2配置。'
      if (!(b.selectedClassificationKeys || []).length) return '纳入类别为必填项，请至少选择一个类别。'
      if (!b.baseYear) return '基准年为必填项，请先完成阶段2配置。'
      const range = String((this.boundaryConfig && this.boundaryConfig.timeBoundary) || '').trim()
      if (!range) return '时间边界为必填项，请先选择完整的开始日期和结束日期。'
      // 仅以「空格 - 空格」分隔起止日期，避免把日期自身的连字符当成分隔符
      const parts = range.split(/\s+-\s+/)
      if (parts.length !== 2 || !parts[0] || !parts[1]) {
        return '时间边界格式不完整，请重新选择开始日期和结束日期。'
      }
      const start = Date.parse(parts[0] + 'T00:00:00')
      const end = Date.parse(parts[1] + 'T00:00:00')
      if (!Number.isFinite(start) || !Number.isFinite(end)) {
        return '时间边界包含无法识别的日期，请重新选择。'
      }
      if (start > end) return '时间边界的开始日期不能晚于结束日期，请调整后再继续。'
      return null
    },

    /**
     * 阶段4 参数校验：完整性 / 合理性 / 一致性
     * @returns {{level: 'block'|'warn'|'hint'|'', issues: Array}}
     */
    validateParam(proc, unit, p) {
      if (!p) return { level: '', issues: [] }
      const issues = []
      const val = p.value
      const num = parseFloat(val)
      const hasVal = val !== undefined && val !== null && String(val).trim() !== ''
      const key = p.key || ''

      // ===== A 类：完整性 =====
      if (!hasVal) {
        issues.push({ level: 'block', code: 'A-1', msg: '活动数据未填写' })
      } else {
        if (!p.source) issues.push({ level: 'warn', code: 'A-2', msg: '未填写数据来源，无法追溯' })
        if (!p.proof) issues.push({ level: 'hint', code: 'A-3', msg: '建议上传佐证材料' })
        if (!p.unit) issues.push({ level: 'block', code: 'A-4', msg: '活动数据缺少单位' })
      }

      // ===== B 类：合理性 =====
      if (hasVal) {
        if (isNaN(num)) {
          issues.push({ level: 'block', code: 'B-0', msg: '数值格式无效' })
        } else {
          if (num <= 0) issues.push({ level: 'block', code: 'B-1', msg: '活动数据必须大于 0' })
          // B-2 量级检查（简化：超 1e9 视为可疑）
          if (num > 1e9) issues.push({ level: 'warn', code: 'B-2', msg: '数值过大，请确认单位是否正确' })
          // B-4 精度
          const dec = (String(val).split('.')[1] || '').length
          if (dec > 4) issues.push({ level: 'hint', code: 'B-4', msg: '数值精度过高，建议保留 2 位小数' })
          // B-5 原始值偏差
          const raw = parseFloat(p.rawValue)
          if (!isNaN(raw) && raw > 0) {
            const diff = Math.abs(raw - num) / raw
            if (diff > 0.05) {
              issues.push({ level: 'warn', code: 'B-5', msg: '原始值与当前值偏差 ' + (diff * 100).toFixed(1) + '%，请确认换算' })
            }
          }
          // B-6 换算系数无说明
          if (p.convertFactor && String(p.convertFactor) !== '1' && !p.convertNote) {
            issues.push({ level: 'hint', code: 'B-6', msg: '发生了单位换算，建议补充换算说明' })
          }
        }
      }

      // ===== C 类：一致性 =====
      if (hasVal && !isNaN(num)) {
        // C-1 同期同类项重复
        const units = (proc && proc.units) || []
        const sameVals = units.filter(u => {
          const q = (u.params || []).find(x => x.key === key)
          return q && String(q.value) === String(val)
        })
        if (sameVals.length > 1) {
          issues.push({ level: 'warn', code: 'C-1', msg: '同一排放源下有 ' + sameVals.length + ' 个单元数值相同，请确认是否重复' })
        }
      }

      // 汇总级别（取最严重）
      const order = { block: 3, warn: 2, hint: 1 }
      let level = ''
      issues.forEach(i => {
        if (!level || order[i.level] > order[level]) level = i.level
      })

      return { level, issues }
    },
    /** 参数行 class（用于背景色） */
    paramRowClass(proc, unit, p) {
      const r = this.validateParam(proc, unit, p)
      const cls = {}
      if (r.level === 'block') cls['has-block'] = true
      else if (r.level === 'warn') cls['has-warn'] = true
      else if (r.level === 'hint') cls['has-hint'] = true
      // 待确认（有值但未确认）
      if (p && p.value && !p.verified) cls['is-pending-confirm'] = true
      return cls
    },
    /** 汇总表：取排放源下最严重的校验级别 */
    procIssueLevel(proc, key) {
      const units = (proc && proc.units) || []
      const order = { block: 3, warn: 2, hint: 1 }
      let level = ''
      units.forEach(u => {
        const p = (u.params || []).find(x => x.key === key)
        if (!p) return
        const r = this.validateParam(proc, u, p)
        if (r.level && (!level || order[r.level] > order[level])) level = r.level
      })
      return level
    },
    /** 参数问题图标样式类 */
    paramIssueClass(proc, unit, p) {
      const r = this.validateParam(proc, unit, p)
      if (r.level === 'block') return 'is-block'
      if (r.level === 'warn') return 'is-warn'
      if (r.level === 'hint') return 'is-hint'
      return ''
    },
    /** 参数行问题提示文本 */
    paramIssueTip(proc, unit, p) {
      const r = this.validateParam(proc, unit, p)
      if (!r.issues.length) return ''
      return r.issues.map(i => '【' + i.code + '】' + i.msg).join('\n')
    },

    /** 汇总表：判断排放源下所有单元的某参数是否有值 */
    procHasValue(proc, key) {
      const units = (proc && proc.units) || []
      for (let i = 0; i < units.length; i++) {
        const p = (units[i].params || []).find(x => x.key === key)
        if (p && p.value && String(p.value).trim() !== '') return true
      }
      // 若无 units，退化为聚合字段
      if (!units.length) {
        return key === 'AD' ? !!proc.activityData : !!proc.factor
      }
      return false
    },
    /** 汇总表：判断排放源下所有单元的某参数是否全部已确认 */
    procIsVerified(proc, key) {
      const units = (proc && proc.units) || []
      let hasAny = false
      for (let i = 0; i < units.length; i++) {
        const p = (units[i].params || []).find(x => x.key === key)
        if (p && p.value && String(p.value).trim() !== '') {
          hasAny = true
          if (!p.verified) return false
        }
      }
      return hasAny
    },
    /** 汇总表：批量设置确认状态（同步关联校验项，避免参数确认与校验项状态各自演进） */
    setProcVerified(proc, key, val) {
      const units = (proc && proc.units) || []
      units.forEach(u => {
        const p = (u.params || []).find(x => x.key === key)
        if (p) this.$set(p, 'verified', val)
      })
      this.syncValidationItemsForParam(proc, key, val)
      this.$forceUpdate()
    },
    /** 参数确认状态变化 → 同步该排放源下同参数键的校验项状态；返回变更条数 */
    syncValidationItemsForParam(proc, key, confirmed) {
      const procName = (proc && proc.name) || ''
      let changed = 0
      ;(this.validationItems || []).forEach(item => {
        if (item.process !== procName) return
        // 优先按参数键匹配；旧快照缺 paramKey 时退回流向判断
        const matchKey = item.paramKey
          ? item.paramKey === key
          : (key === 'AD' ? item.ioType === 'input' : item.ioType === 'output')
        if (!matchKey) return
        if (confirmed) {
          if (item.status === 'resolved' || item.status === 'skipped') return
          item.status = 'resolved'
          item.statusLabel = '已处理'
          changed++
        } else if (item.status === 'resolved') {
          item.status = 'pending'
          item.statusLabel = '待确认'
          changed++
        }
      })
      return changed
    },
    /** 按参数当前确认状态全量对齐校验项（进入阶段 6、快照恢复后调用） */
    alignValidationItems() {
      const confirmed = {}
      ;(this.modelStages || []).forEach(stage => {
        ;(stage.processes || []).forEach(proc => {
          ;(proc.units || []).forEach(unit => {
            ;(unit.params || []).forEach(p => {
              if (!p || !p.value || String(p.value).trim() === '') return
              const key = proc.name + '|' + p.key
              if (p.verified) {
                if (confirmed[key] === undefined) confirmed[key] = true
              } else {
                confirmed[key] = false
              }
            })
          })
        })
      })
      ;(this.validationItems || []).forEach(item => {
        // 旧快照补齐参数键：活动数据类→AD，因子与质量类→EF
        if (!item.paramKey) {
          if ((item.ioName || '').indexOf('活动数据') > -1) item.paramKey = 'AD'
          else if ((item.ioName || '').indexOf('排放因子') > -1) item.paramKey = 'EF'
        }
        if (!item.paramKey) return
        if (item.status === 'resolved' || item.status === 'skipped') return
        if (confirmed[item.process + '|' + item.paramKey] === true) {
          item.status = 'resolved'
          item.statusLabel = '已处理'
        }
      })
    },

    /** 定位下一个待处理项（循环） */
    locateNextPending() {
      const list = this.pendingItems
      if (!list.length) {
        this.$message.success('全部数据已处理完成')
        this.pendingCursor = 0
        return
      }
      // 循环取下一个
      if (this.pendingCursor >= list.length) this.pendingCursor = 0
      const target = list[this.pendingCursor]
      const idx = this.pendingCursor + 1
      this.pendingCursor = this.pendingCursor + 1

      this.$nextTick(() => {
        const el = document.querySelector('[data-issue-id="' + target.issueId + '"]')
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' })
          this.pendingFlashId = target.issueId
          setTimeout(() => { this.pendingFlashId = '' }, 2000)
        }
      })
      this.$message.info('第 ' + idx + ' / ' + list.length + ' 项：' + target.procName + ' · ' + target.unitName + '（' + target.reason + '）')
    },
    /** 判断某参数是否当前高亮 */
    isPendingFlash(proc, unit, key) {
      if (!this.pendingFlashId) return false
      const id = this.paramIssueId ? this.paramIssueId(proc, unit, key) : ('PI-' + proc.name + '-' + unit.name + '-' + key)
      return id === this.pendingFlashId
    },
    /** 渲染常规分析图表（趋势 + 饼图） */
    renderRoutineCharts() {
      const echarts = (typeof window !== 'undefined' && window.__ECHARTS__) ? window.__ECHARTS__ : null
      if (!echarts) return
      // ① 趋势图（近 6 期）
      const trendEl = this.$refs.routineTrendChart
      if (trendEl) {
        if (this._routineTrend) {
          try { this._routineTrend.dispose() } catch (e) {}
          this._routineTrend = null
        }
        this._routineTrend = echarts.init(trendEl)
        const total = this.totalCarbonEmission || 0
        const months = ['6月', '7月', '8月', '9月', '10月', '本期']
        const rates = [1.05, 1.03, 1.02, 1.01, 1.005, 1]
        const data = rates.map(r => Math.round(total * r))
        this._routineTrend.setOption({
          grid: { left: 50, right: 20, top: 20, bottom: 30 },
          tooltip: { trigger: 'axis' },
          xAxis: {
            type: 'category',
            data: months,
            axisLine: { lineStyle: { color: '#e8eef5' } },
            axisLabel: { color: '#94a3b8', fontSize: 11 }
          },
          yAxis: {
            type: 'value',
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { lineStyle: { color: '#f1f5f9' } },
            axisLabel: { color: '#94a3b8', fontSize: 11 }
          },
          series: [{
            type: 'line',
            data: data,
            smooth: true,
            symbol: 'circle',
            symbolSize: 6,
            itemStyle: { color: '#0067fe' },
            lineStyle: { width: 2.5, color: '#0067fe' },
            areaStyle: {
              color: {
                type: 'linear',
                x: 0, y: 0, x2: 0, y2: 1,
                colorStops: [
                  { offset: 0, color: 'rgba(0, 103, 254, 0.18)' },
                  { offset: 1, color: 'rgba(0, 103, 254, 0.01)' }
                ]
              }
            }
          }]
        })
        this._routineTrend.resize()
      }
      // ② 范围构成饼图
      const pieEl = this.$refs.routinePieChart
      if (pieEl) {
        if (this._routinePie) {
          try { this._routinePie.dispose() } catch (e) {}
          this._routinePie = null
        }
        this._routinePie = echarts.init(pieEl)
        const rows = this.routineScopeTable || []
        this._routinePie.setOption({
          tooltip: { trigger: 'item', formatter: '{b}<br/>{c} tCO₂e ({d}%)' },
          legend: { show: false },
          series: [{
            type: 'pie',
            radius: ['52%', '78%'],
            center: ['50%', '50%'],
            avoidLabelOverlap: false,
            itemStyle: { borderColor: '#fff', borderWidth: 2 },
            label: { show: false },
            data: rows.map(r => ({
              name: r.name,
              value: r.value,
              itemStyle: { color: r.color }
            }))
          }]
        })
        this._routinePie.resize()
      }
    },
    /** 综合相对不确定度（误差传播法：AD ±5%，EF ±3%） */
    calcTotalRelativeUncertainty() {
      const total = this.totalCarbonEmission || 0
      if (!total) return 0
      const AD_UNC = 0.05
      const EF_UNC = 0.03
      let sumSq = 0
      ;(this.modelStages || []).forEach(stage => {
        ;(stage.processes || []).forEach(proc => {
          const em = this.procEmission(proc)
          if (!em) return
          const procRelUnc = Math.sqrt(AD_UNC * AD_UNC + EF_UNC * EF_UNC)
          sumSq += Math.pow(em * procRelUnc, 2)
        })
      })
      return Math.sqrt(sumSq) / total
    },
    /** 置信区间范围 */
    calcUncertaintyRange() {
      const mu = this.totalCarbonEmission || 0
      const rel = this.calcTotalRelativeUncertainty()
      const sigma = mu * rel
      const z = (this.uncertaintyParams.sampleSize === 10000 && this.uncertaintyParams.confidenceLevel === 95) ? 1.96 : 1.645
      const lower = Math.max(0, Math.round(mu - z * sigma))
      const upper = Math.round(mu + z * sigma)
      return { lower, upper }
    },
    /** 按核算时间范围生成任务名称（整年→年度；整季度→季度；整月→月度；其他→通用） */
    buildTaskName() {
      const r = this.periodRange || []
      if (r.length < 2 || !r[0] || !r[1]) return '组织温室气体排放核算'
      const sd = new Date(r[0])
      const ed = new Date(r[1])
      if (isNaN(sd.getTime()) || isNaN(ed.getTime())) return '组织温室气体排放核算'
      const sameYear = sd.getFullYear() === ed.getFullYear()
      const lastDay = new Date(ed.getFullYear(), ed.getMonth() + 1, 0).getDate()
      const isFirstDay = sd.getDate() === 1
      const isFullEnd = ed.getDate() === lastDay

      // ① 整年：1月1日 ~ 12月31日
      if (sameYear && sd.getMonth() === 0 && isFirstDay && ed.getMonth() === 11 && ed.getDate() === 31) {
        return '年度组织温室气体排放核算'
      }
      // ② 整季度：1-3 / 4-6 / 7-9 / 10-12
      if (sameYear && isFirstDay && isFullEnd) {
        const sm = sd.getMonth() + 1
        const em = ed.getMonth() + 1
        if ([1, 4, 7, 10].indexOf(sm) > -1 && [3, 6, 9, 12].indexOf(em) > -1 && em - sm === 2) {
          return '季度组织温室气体排放核算'
        }
      }
      // ③ 整月：同月 1日 ~ 月末
      if (sameYear && sd.getMonth() === ed.getMonth() && isFirstDay && isFullEnd) {
        return '月度组织温室气体排放核算'
      }
      // ④ 自定义区间
      return '组织温室气体排放核算'
    },
    /** 时间范围文本 */
    periodText() {
      const r = this.periodRange || []
      if (r.length < 2 || !r[0] || !r[1]) return ''
      const fmt = d => {
        const dt = new Date(d)
        const p = x => (x < 10 ? '0' + x : x)
        return dt.getFullYear() + '-' + p(dt.getMonth() + 1) + '-' + p(dt.getDate())
      }
      return fmt(r[0]) + ' ~ ' + fmt(r[1])
    },
    /** 阶段1确认时创建任务（含防重复），并等待后端写入完成 */
    async commitPendingTask() {
      // 非工作台进入（直接访问任务界面）时自动生成待创建任务 ID
      if (!this.pendingTaskId) this.pendingTaskId = 'task-' + Date.now()
      // 无期间时用当前年度兜底（阶段2 可调整）
      if (!this.periodRange || this.periodRange.length < 2) {
        const y = new Date().getFullYear()
        this.periodRange = [y + '-01-01', y + '-12-31']
        this.boundaryConfig.timeBoundary = y + '-01-01 - ' + y + '-12-31'
      }
      const rangeText = this.periodText()
      // 防重复：相同时间范围已有进行中任务 → 复用该任务（不重复创建）
      const dup = this.taskList.find(t => t.periodText === rangeText && t.status === 'in-progress')
      if (dup) {
        this.currentTaskId = dup.id
        this.pendingTaskId = null
        this.messages.push({
          id: 'MSG-' + Date.now(),
          role: 'assistant',
          content: `该时间范围已存在核算任务：**${dup.productName}**（${rangeText}）。\n\n已为您切换到该任务继续推进，避免重复创建。`,
          timestamp: new Date().toLocaleTimeString('zh-CN'),
          suggestions: []
        })
        return true
      }
      const task = {
        id: this.pendingTaskId,
        productName: this.buildTaskName(),
        periodText: rangeText,
        standard: this.selectedStandard || 'GHG Protocol',
        currentStepIndex: this.currentStepIndex,
        createdAt: this.formatTaskTime(),
        updatedAt: this.formatTaskTime(),
        status: 'in-progress'
      }
      this.taskList.unshift(task)
      this.currentTaskId = task.id
      this.pendingTaskId = null
      try {
        await this.saveStageSnapshot()
      } catch (e) {
        this.taskList = this.taskList.filter(t => t.id !== task.id)
        this.currentTaskId = null
        this.pendingTaskId = task.id
        throw e
      }
      return true
    },
    /** 新建入口：时间范围确定后立即创建任务，避免阶段1返回工作台时任务丢失 */
    async commitTaskAtStage1() {
      if (this.currentTaskId) return true
      if (!this.pendingTaskId) this.pendingTaskId = 'task-' + Date.now()
      if (!this.periodRange || this.periodRange.length < 2) return false
      const rangeText = this.periodText()
      const dup = this.taskList.find(t => t.periodText === rangeText && t.status === 'in-progress')
      if (dup) {
        this.currentTaskId = dup.id
        this.pendingTaskId = null
        return true
      }
      const task = {
        id: this.pendingTaskId,
        productName: this.buildTaskName(),
        periodText: rangeText,
        standard: this.selectedStandard || 'ISO 14064-1:2018',
        currentStepIndex: 0,
        createdAt: this.formatTaskTime(),
        updatedAt: this.formatTaskTime(),
        status: 'in-progress'
      }
      attachDependencySnapshot(task, 'ORG', { productName: task.productName, standardCode: task.standard, enterprise: this.currentEnterprise })
      this.taskList.unshift(task)
      this.currentTaskId = task.id
      this.pendingTaskId = null
      try {
        await this.saveStageSnapshot()
      } catch (e) {
        this.taskList = this.taskList.filter(t => t.id !== task.id)
        this.currentTaskId = null
        this.pendingTaskId = task.id
        throw e
      }
      return true
    },
    /** 阶段切换钩子：0 → 1 时创建任务 */
    /** 记录当前阶段由哪条标准知识、哪个 Skill 驱动，作为任务快照的一部分。 */
    captureStageSkillRun(stageIndex) {
      this.syncStageSkillContext(stageIndex)
      const idx = Number(stageIndex)
      if (!idx || idx < 1 || idx > 8) return
      const standard = this.selectedStandardConfig
      const run = buildStageSkillRun(standard, idx, {
        scenarioKey: 'ORG',
        taskId: this.currentTaskId || '',
        standardCode: this.selectedStandard,
        boundaryConfig: JSON.parse(JSON.stringify(this.boundaryConfig || {})),
        enterprise: this.currentEnterprise || '',
        modelStageCount: (this.modelStages || []).length
      })
      if (!run) return
      run.status = 'completed'
      run.startedAt = this.formatTaskTime()
      run.finishedAt = run.startedAt
      if (!this.stageSkillRuns) this.stageSkillRuns = stageSkillStateMap()
      this.$set(this.stageSkillRuns, String(idx), run)
    },
    /**
     * 执行当前阶段的 Skill，并由处理器产出业务结果。
     *
     * 【原型实现说明 · 开发必读】当前为原型预览版：
     * 1. 本方法会读取场景 Skill 配置（`getSkillConfigById(skillId, 'ORG')`），把 `promptTemplate`
     *    与 `outputContractVersion` 记入 `stageSkillRuns` 并落快照，**用于演示 Skill 消费链路**；
     * 2. 但 Prompt **尚未提交模型服务**，`handler` 是页面内本地确定性实现（规则化执行器），
     *    即"以规则化执行器模拟 Skill 输出"；处理器拿到的 `skill` 仅用于取知识分组等元数据；
     * 3. 真实实现时：`handler` 应替换为「组装 prompt → 调模型服务（报文含 standard + skill 契约）
     *    → 解析输出 → 按 `outputContractVersion` 校验 → 返回 output」；失败降级路径须显式返回
     *    `{ degraded: true, reason }`，页面据此展示"Skill 执行失败，已回退规则引擎"。
     */
    async executeOrgStageSkill(stageIndex, input, handler, skillOverride) {
      const idx = Number(stageIndex)
      if (!this.stageSkillRuns) this.stageSkillRuns = stageSkillStateMap()
      const state = this.stageSkillRuns[String(idx)]
      const scenarioSkill = getSkillConfigById((skillOverride && skillOverride.skillId) || (state && state.skillId), 'ORG')
      const result = await runStageSkill({
        standard: this.selectedStandardConfig,
        stageIndex: idx,
        input,
        handler,
        state,
        skillId: skillOverride && skillOverride.skillId,
        skillName: skillOverride && skillOverride.skillName
      })
      if (scenarioSkill) {
        state.scenarioKey = 'ORG'
        state.promptTemplate = scenarioSkill.promptTemplate || state.promptTemplate
        state.skillModified = Boolean(scenarioSkill.modified)
        state.skillUpdatedAt = scenarioSkill.updatedAt || ''
      }
      if (result && result.output && result.output.contractVersion) {
        state.outputContractVersion = result.output.contractVersion
      }
      this.$set(this.stageSkillRuns, String(idx), state)
      this.stageSkillContext = state
      await this.saveStageSnapshot()
      return result
    },
    buildOrgBoundarySkillInput() {
      return {
        taskId: this.currentTaskId || '',
        standardCode: this.selectedStandard,
        boundaryConfig: JSON.parse(JSON.stringify(this.boundaryConfig || {})),
        periodText: this.periodText(),
        enterprise: this.currentEnterprise || ''
      }
    },
    async executeOrgBoundarySkill() {
      return this.executeOrgStageSkill(1, this.buildOrgBoundarySkillInput(), ({ skill }) => {
        const required = ['lifecycleScope', 'timeBoundary']
        const missing = required.filter(key => !this.boundaryConfig || !this.boundaryConfig[key])
        return {
          boundaryConfig: JSON.parse(JSON.stringify(this.boundaryConfig || {})),
          missing,
          knowledgeGroups: (skill.knowledge || []).map(group => group.name),
          valid: missing.length === 0
        }
      })
    },
    buildOrgModelSkillInput() {
      return {
        taskId: this.currentTaskId || '',
        standardCode: this.selectedStandard,
        boundaryConfig: JSON.parse(JSON.stringify(this.boundaryConfig || {})),
        modelStageCount: (this.modelStages || []).length
      }
    },
    async executeOrgModelSkill() {
      return this.executeOrgStageSkill(2, this.buildOrgModelSkillInput(), ({ skill }) => {
        if (!this.modelStages || !this.modelStages.length) this.modelStages = this.buildModelStages()
        return {
          modelStages: JSON.parse(JSON.stringify(this.modelStages || [])),
          knowledgeGroups: (skill.knowledge || []).map(group => group.name)
        }
      })
    },
    buildOrgDataSkillInput() {
      return {
        taskId: this.currentTaskId || '',
        scenarioKey: 'ORG',
        standardCode: this.selectedStandard,
        boundaryConfig: JSON.parse(JSON.stringify(this.boundaryConfig || {})),
        modelStages: JSON.parse(JSON.stringify(this.modelStages || [])),
        resources: JSON.parse(JSON.stringify(this.orgResourceCache || [])),
        validationItems: JSON.parse(JSON.stringify(this.validationItems || []))
      }
    },
    collectOrgActivityData() {
      const records = []
      const missing = []
      ;(this.modelStages || []).forEach(stage => {
        ;(stage.processes || []).forEach(proc => {
          const units = (proc.units && proc.units.length) ? proc.units : [{ name: proc.name, params: proc.params || [], activityData: proc.activityData, unit: proc.unit, dataSource: proc.dataSource, proof: proc.proof }]
          units.forEach(unit => {
            if (!unit.params) {
              const demo = this.getDemoParam(proc.name)
              this.$set(unit, 'params', this.buildUnitParams(demo))
            }
            const ad = (unit.params || []).find(item => item.key === 'AD')
            const value = ad ? String(ad.value || '').trim() : String(unit.activityData || '').trim()
            const record = {
              stageKey: stage.key, stageName: stage.title,
              processCode: proc.skillCandidateId || proc.name, processName: proc.name, unitName: unit.name,
              value, rawValue: ad ? (ad.rawValue || value) : value, unit: ad ? (ad.unit || '') : (unit.unit || ''),
              sourceType: value ? (ad && ad.source ? 'ledger' : 'manual') : 'missing',
              sourceRef: ad ? (ad.source || '') : (unit.dataSource || ''), verified: Boolean(ad && ad.verified)
            }
            records.push(record)
            if (!value) missing.push({ stageKey: stage.key, stage: stage.title, processName: proc.name, unitName: unit.name, field: 'activityData', reason: '缺少活动数据', suggestedSource: '能源台账 / 采购结算单 / 计量记录' })
          })
        })
      })
      return { records, missing }
    },
    /**
     * 阶段4：采集收尾的单位统一（方法一「采集即换算」步骤）
     * 活动量采集完就把原始单位折算到因子分母口径（万kWh → MWh、吨 → kg、万m³ → m³），
     * 原始值留在 rawValue/rawUnit 供审计溯源；换算完做一次试算预览，不覆盖正式排放量。
     * @param {string} [basis='factor'] factor = 按因子分母；base = 按量纲基准
     */
    normalizeOrgCollectUnits(basis) {
      const stat = unifyOrgModel(this.modelStages, { basis: basis || 'factor', phase: 4 })
      this.orgUnitStat = { ...stat, at: '阶段4' }
      this.orgCollectPreview = calcOrgEmissions(this.modelStages, {
        scenario: 'ORG', standardCode: this.selectedStandard || '', field: 'previewEmission', phase: 4
      })
      return stat
    },
    /** 单位统一结果的汇总文案（阶段4 试算预览、阶段6 重算共用） */
    orgUnitSummary(stat, calc) {
      const s = stat || {}
      const c = calc || {}
      const parts = ['已统一 ' + (s.converted || 0) + ' 项', '无需换算 ' + (s.skipped || 0) + ' 项']
      if (s.blank) parts.push('未填报 ' + s.blank + ' 项')
      if (s.failed) parts.push('折算失败 ' + s.failed + ' 项')
      const bad = (s.issues || []).slice(0, 5).map(i => `* 【${i.stage}·${i.process}】${i.error}`)
      return '单位统一：' + parts.join('，')
        + (c && c.total !== undefined ? '\n按统一后口径试算合计：**' + this.formatEmission(c.total) + ' tCO₂e**（' + (c.computed || 0) + ' 项参与' + (c.notAvailable ? '，' + c.notAvailable + ' 项数据未齐' : '') + '）' : '')
        + (bad.length ? '\n\n需处理：\n' + bad.join('\n') : '')
    },
    async executeOrgDataSkill() {
      return this.executeOrgStageSkill(3, this.buildOrgDataSkillInput(), ({ skill }) => {
        // 采集完原始数据后立即统一单位，后面的因子匹配与校验都基于统一后的口径
        const unitStat = this.normalizeOrgCollectUnits('factor')
        const output = this.collectOrgActivityData()
        this.orgDataCollectionResult = {
          contractVersion: 'org-data-collection-v1', scenarioKey: 'ORG',
          skillId: 'data-collection', skillName: (skill && skill.name) || '数据采集',
          records: output.records, missing: output.missing,
          unitUnification: unitStat,
          summary: { total: output.records.length, collected: output.records.filter(item => item.value).length, missing: output.missing.length }
        }
        return this.orgDataCollectionResult
      }, { skillId: 'data-collection', skillName: '数据采集' })
    },
    /**
     * 阶段6→7：补充数据 / 校验确认之后必须再统一一次单位并按公式库重算排放量。
     * 补齐的 AD、替换的 EF 都会改变口径，阶段4 的试算结果不能直接沿用。
     */
    recalcOrgEmissionsAfterSupplement() {
      const unitStat = unifyOrgModel(this.modelStages, { basis: 'factor', phase: 6 })
      const calc = calcOrgEmissions(this.modelStages, {
        scenario: 'ORG', standardCode: this.selectedStandard || '', field: 'emission', phase: 6
      })
      this.orgUnitStat = { ...unitStat, at: '阶段6' }
      this.orgEmissionCalc = { ...calc, at: new Date().toLocaleTimeString('zh-CN') }
      // 逐单元写入正式排放字段，让右侧清单与阶段七汇总读到同一份结果
      ;(this.modelStages || []).forEach(stage => {
        ;(stage.processes || []).forEach(proc => {
          ;(proc.units || []).forEach(unit => {
            // 先用试算结果覆盖上一轮预览，避免预览值残留
            if (unit.previewEmission && unit.previewEmission.value !== undefined) {
              this.$set(unit, 'previewEmission', unit.previewEmission.value)
            }
            if (unit.emission && unit.emission.value !== undefined) {
              this.$set(unit, 'emission', unit.emission.value)
              this.$set(unit, 'emissionUnit', 'tCO₂e')
            }
          })
          // P3：绑定了服务端版本坐标的单元用公式表达式重算（异步覆盖，不阻塞本轮）
          const serverPromises = []
          ;(proc.units || []).forEach(unit => {
            serverPromises.push(this.recalcUnitByFormulaServer(unit))
          })
          Promise.all(serverPromises).then(results => {
            const hit = results.filter(Boolean).length
            if (hit) {
              this.$message.info('阶段7：' + hit + ' 个排放单元已按公式库版本坐标服务端重算')
            }
          })
          if (proc.emission !== undefined && typeof proc.emission === 'number') {
            this.$set(proc, 'emission', Math.round(proc.emission * 1e6) / 1e6)
          }
        })
      })
      return { unitStat, calc }
    },
    /**
     * P3：阶段7 服务端优先计算。
     * 对绑定了 formulaVersion（阶段3 服务端命中）的单元，把统一后的 AD/EF/氧化率提交服务端公式求值；
     * 服务端返回 ok=true 时用服务端结果覆盖本地 AD×EF 结果并记录版本坐标与 digest。
     * 服务不可用或未绑定时保持本地计算结果不变（不阻断阶段7）。
     */
    async recalcUnitByFormulaServer(unit) {
      if (!unit || !unit.formulaVersion) return null
      const params = (unit.params || [])
      const vars = {}
      params.forEach(pp => {
        if (pp && pp.key) {
          const v = pp.baseValue !== undefined && pp.baseValue !== null && pp.baseValue !== '' ? pp.baseValue : pp.value
          if (v !== undefined && v !== null && v !== '') vars[pp.key] = v
        }
      })
      // 氧化率类可选参数：采集模型里 key=OX（碳氧化率），映射到公式契约符号「氧化率」
      if (vars.OX !== undefined) { vars['氧化率'] = vars.OX; delete vars.OX }
      try {
        const res = await computeFormulaVersion(unit.formulaVersion, vars)
        if (res && res.ok) {
          unit.emission = res.value
          unit.emissionDetail = Object.assign({}, unit.emissionDetail || {}, {
            value: res.value,
            unit: 'tCO₂e',
            formula: res.expr,
            formulaSource: 'library-server',
            formulaVersion: res.versionCode,
            formulaDigest: res.digest,
            vars: res.vars,
            clause: (unit.formulaClause || '')
          })
          return res
        }
        return null
      } catch (e) {
        return null
      }
    },
    recalcAllUnitEmissions() {
      ;(this.modelStages || []).forEach(stage => {
        ;(stage.processes || []).forEach(proc => {
          ;(proc.units || []).forEach(unit => this.recalcUnitEmission(unit))
          if (!proc.units || !proc.units.length) {
            const ad = parseFloat(proc.activityData) || 0
            const ef = parseFloat(proc.factor) || 0
            const kg = computeUnitEmissionKg(ad, proc.unit, ef, proc.factorUnit)
            this.$set(proc, 'emission', kgToTonnes(kg))
            this.$set(proc, 'emissionUnit', 'tCO₂e')
          }
        })
      })
    },
    async executeOrgFactorSkill() {
      return this.executeOrgStageSkill(4, this.buildOrgDataSkillInput(), ({ skill }) => {
        const matches = []
        const unmatched = []
        const region = (this.boundaryConfig && this.boundaryConfig.region) || '华东'
        ;(this.modelStages || []).forEach(stage => {
          ;(stage.processes || []).forEach(proc => {
            const units = (proc.units && proc.units.length) ? proc.units : [{ name: proc.name, params: proc.params || [] }]
            units.forEach(unit => {
              if (!unit.params) {
                const demo = this.getDemoParam(proc.name)
                this.$set(unit, 'params', this.buildUnitParams(demo))
              }
              const ad = (unit.params || []).find(item => item.key === 'AD') || {}
              const ef = (unit.params || []).find(item => item.key === 'EF')
              const trace = matchFactor({ name: proc.name, unit: ad.unit || '', value: ad.value || '', category: stage.title, activityId: proc.activityId || '' }, 'org-accounting', { region, standard: this.selectedStandard, stageKey: stage.key, scenarioKey: 'ORG' })
              if (!trace || !trace.selected) {
                unmatched.push({ stageKey: stage.key, stage: stage.title, processName: proc.name, unitName: unit.name, reason: (trace && trace.decisionChain) || '未找到可核验因子' })
                return
              }
              if (ef) {
                this.$set(ef, 'value', trace.selected.factorValue)
                this.$set(ef, 'unit', trace.selected.factorUnit)
                this.$set(ef, 'source', trace.selected.sourcePool || trace.selected.dbName || '排放因子库')
                this.$set(ef, 'verified', false)
                this.$set(ef, 'evidenceTrace', trace)
              }
              matches.push({ stageKey: stage.key, stage: stage.title, processName: proc.name, unitName: unit.name, factorId: trace.selected.factorId, factorName: trace.selected.factorName, factorValue: trace.selected.factorValue, factorUnit: trace.selected.factorUnit, sourcePool: trace.selected.sourcePool, confidence: trace.selected.confidence, decisionChain: trace.decisionChain, trace })
            })
          })
        })
        this.recalcAllUnitEmissions()
        this.orgFactorMatchingResult = {
          contractVersion: 'org-factor-matching-v1', scenarioKey: 'ORG',
          skillId: 'factor-matching', skillName: (skill && skill.name) || '因子匹配', matches, unmatched,
          summary: { total: matches.length + unmatched.length, matched: matches.length, unmatched: unmatched.length }
        }
        return this.orgFactorMatchingResult
      }, { skillId: 'factor-matching', skillName: '因子匹配' })
    },
    buildOrgValidationOutput() {
      const issues = []
      const dataResult = this.collectOrgActivityData()
      const factorResult = this.orgFactorMatchingResult || { matches: [], unmatched: [] }
      dataResult.missing.forEach((item, index) => {
        issues.push({ issueId: 'VAL-AD-' + (index + 1), type: 'completeness', severity: 'missing', stage: item.stage, stageKey: item.stageKey, process: item.processName, paramKey: 'AD', ioType: 'input', ioName: '活动数据', field: 'value', label: '【' + item.processName + '·' + item.unitName + '】缺少活动数据', currentValue: '', unit: '', recommended: '', recommendNote: '', supplementHint: item.suggestedSource, status: 'missing', statusLabel: '待补充' })
      })
      factorResult.unmatched.forEach((item, index) => {
        issues.push({ issueId: 'VAL-EF-' + (index + 1), type: 'accuracy', severity: 'missing', stage: item.stage, stageKey: item.stageKey, process: item.processName, paramKey: 'EF', ioType: 'input', ioName: '排放因子', field: 'factor', label: '【' + item.processName + '·' + item.unitName + '】未匹配到可核验排放因子', currentValue: '', unit: '', recommended: '', recommendNote: item.reason, supplementHint: '企业因子库 / 检测报告 / 国家因子库', status: 'missing', statusLabel: '待补充' })
      })
      factorResult.matches.forEach((item, index) => {
        if (Number(item.confidence) < 0.85) {
          issues.push({ issueId: 'VAL-CONF-' + (index + 1), type: 'dqr', severity: 'pending', stage: item.stage, stageKey: item.stageKey, process: item.processName, paramKey: 'EF', ioType: 'input', ioName: '排放因子', field: 'factor', label: '【' + item.processName + '·' + item.unitName + '】因子匹配置信度较低（' + item.confidence + '）', currentValue: item.factorValue, unit: item.factorUnit, recommended: item.factorValue, recommendNote: item.decisionChain || '', supplementHint: '核对因子适用边界与技术代表性', status: 'pending', statusLabel: '待确认' })
        }
      })
      return { contractVersion: 'org-data-validation-v1', scenarioKey: 'ORG', skillId: 'data-validation', issues, summary: { total: issues.length, missing: issues.filter(item => item.status === 'missing').length, pending: issues.filter(item => item.status === 'pending').length } }
    },
    async runOrgStage456Orchestration() {
      if (this.orgStage456Orchestration.running) return
      this.orgStage456Orchestration = {
        running: true, completed: false, currentStage: 3, error: '',
        steps: [
          { stageIndex: 3, stage: '阶段四', name: '活动数据', skillId: 'data-collection', skillName: '数据采集', status: 'running', result: '' },
          { stageIndex: 4, stage: '阶段五', name: '排放因子', skillId: 'factor-matching', skillName: '因子匹配', status: 'pending', result: '' },
          { stageIndex: 5, stage: '阶段六', name: '数据校验', skillId: 'data-validation', skillName: '数据校验', status: 'pending', result: '' }
        ]
      }
      this.isTyping = true
      try {
        await this.runOrgStage456Step(0)
        await this.runOrgStage456Step(1)
        await this.runOrgStage456Step(2)
        this.orgStage456Orchestration.running = false
        this.orgStage456Orchestration.completed = true
        this.orgStage456Orchestration.currentStage = 5
        this.currentStepIndex = 5
        this.validationStep = 1
        // 无非参数类问题时默认停在数据清单（参数类问题在清单中逐行确认）
        this.validationActiveTab = this.nonParamPendingCount > 0 ? 'validation' : 'activity'
        this.isTyping = false
        this.messages.push({ id: 'MSG-' + Date.now() + '-org-stage45', role: 'assistant', content: this.buildAutoStage456Summary(), timestamp: new Date().toLocaleTimeString('zh-CN') })
        this.messages.push({ id: 'MSG-' + Date.now() + '-org-stage6', role: 'assistant', content: this.buildValidationSummary(), timestamp: new Date().toLocaleTimeString('zh-CN'), suggestions: this.pendingValidationItems.length ? ['全部使用建议值确认', '暂不处理，直接计算'] : ['确认数据，进入下一步'] })
        this.scrollToBottom()
        await this.saveStageSnapshot()
      } catch (err) {
        this.orgStage456Orchestration.running = false
        this.orgStage456Orchestration.error = err && err.message ? err.message : String(err)
        this.isTyping = false
        this.messages.push({ id: 'MSG-' + Date.now() + '-org-stage456-error', role: 'assistant', content: '**【阶段四至阶段六 · 执行中断】**\n已停在' + (this.phases[this.currentStepIndex] ? this.phases[this.currentStepIndex].name : '当前') + '阶段：' + this.orgStage456Orchestration.error + '\n\n请处理后重新执行。', timestamp: new Date().toLocaleTimeString('zh-CN'), suggestions: ['重新执行数据采集与因子匹配'] })
        this.scrollToBottom()
      }
    },
    async runOrgStage456Step(stepIndex) {
      const step = this.orgStage456Orchestration.steps[stepIndex]
      if (!step) return
      this.orgStage456Orchestration.currentStage = step.stageIndex
      this.currentStepIndex = step.stageIndex
      step.status = 'running'
      await this.saveStageSnapshot()
      await new Promise(resolve => setTimeout(resolve, 350))
      const skill = getSkillConfigById(step.skillId, 'ORG')
      const result = await this.runOrgSkillForStage(step.stageIndex)
      const output = (result && result.output) || {}
      step.status = 'done'
      step.skillModified = Boolean(skill && skill.modified)
      step.skillUpdatedAt = skill ? (skill.updatedAt || '') : ''
      step.skillName = output.skillName || step.skillName
      step.result = output.summary ? JSON.stringify(output.summary) : '已完成'
      step.output = output
      // 执行明细保留在编排步骤中，由「查看智能体执行进度」展开；不逐条播报到对话
      await this.saveStageSnapshot()
    },
    /** 阶段4/5 自动执行完成播报（只给业务结论，不含 Skill 名、契约号与原始 JSON） */
    buildAutoStage456Summary() {
      const steps = (this.orgStage456Orchestration && this.orgStage456Orchestration.steps) || []
      const dataSummary = (steps[0] && steps[0].output && steps[0].output.summary) || {}
      const factorSummary = (steps[1] && steps[1].output && steps[1].output.summary) || {}
      const lines = ['**【阶段四、阶段五 · 自动执行完成】**']
      if (dataSummary.total !== undefined) {
        const missing = Number(dataSummary.missing) || 0
        lines.push('* **活动数据**：共 ' + dataSummary.total + ' 项，已采集 ' + (Number(dataSummary.collected) || 0) + ' 项' + (missing ? '，缺失 ' + missing + ' 项' : '，无缺失'))
      }
      if (factorSummary.total !== undefined) {
        const unmatched = Number(factorSummary.unmatched) || 0
        lines.push('* **排放因子**：共 ' + factorSummary.total + ' 项，已匹配 ' + (Number(factorSummary.matched) || 0) + ' 项' + (unmatched ? '，未匹配 ' + unmatched + ' 项' : '，全部匹配'))
      }
      lines.push('')
      lines.push('执行明细可点击「查看智能体执行进度」查看。校验结果如下，请在右侧处理后确认。')
      return lines.join('\n')
    },
    async executeOrgValidationSkill() {
      return this.executeOrgStageSkill(5, this.buildOrgDataSkillInput(), ({ skill }) => {
        const output = this.buildOrgValidationOutput()
        output.skillName = (skill && skill.name) || '数据校验'
        this.orgValidationResult = output
        this.validationItems = JSON.parse(JSON.stringify(output.issues))
        // 生成后立即按参数确认状态对齐，避免出现"参数已确认但校验项仍待处理"
        this.alignValidationItems()
        return output
      }, { skillId: 'data-validation', skillName: '数据校验' })
    },
    async executeOrgCalculationSkill() {
      return this.executeOrgStageSkill(6, this.buildOrgDataSkillInput(), ({ skill }) => ({
        totalEmission: this.totalCarbonEmission,
        modelStages: JSON.parse(JSON.stringify(this.modelStages || [])),
        knowledgeGroups: (skill.knowledge || []).map(group => group.name)
      }))
    },
    async executeOrgAnalysisSkill() {
      return this.executeOrgStageSkill(7, this.buildOrgDataSkillInput(), ({ skill }) => ({
        analysisProfile: JSON.parse(JSON.stringify(this.analysisProfile || {})),
        knowledgeGroups: (skill.knowledge || []).map(group => group.name)
      }))
    },
    async executeOrgReportSkill() {
      return this.executeOrgStageSkill(8, this.buildOrgDataSkillInput(), ({ skill }) => ({
        reportProfile: JSON.parse(JSON.stringify(this.reportProfile || {})),
        knowledgeGroups: (skill.knowledge || []).map(group => group.name)
      }))
    },    /** 当前阶段驱动上下文：标准知识、Skill 与输入数据。 */
    syncStageSkillContext(stageIndex) {
      const idx = Number(stageIndex)
      if (!idx || idx < 1 || idx > 8) return null
      if (!this.stageSkillRuns) this.stageSkillRuns = stageSkillStateMap()
      const current = this.stageSkillRuns[String(idx)] || buildStageSkillRun(this.selectedStandardConfig, idx, null)
      const run = buildStageSkillRun(this.selectedStandardConfig, idx, {
        scenarioKey: 'ORG',
        taskId: this.currentTaskId || '',
        standardCode: this.selectedStandard,
        boundaryConfig: JSON.parse(JSON.stringify(this.boundaryConfig || {})),
        enterprise: this.currentEnterprise || '',
        modelStageCount: (this.modelStages || []).length
      })
      if (!run) return null
      if (current && current.output) {
        run.output = current.output
        run.status = current.status
        run.startedAt = current.startedAt
        run.finishedAt = current.finishedAt
      }
      this.$set(this.stageSkillRuns, String(idx), run)
      this.stageSkillContext = run
      return run
    },
    /** 阶段推进前先执行该阶段的标准知识 + Skill；失败则不进入下一阶段。 */
    async runOrgSkillForStage(stageIndex) {
      const idx = Number(stageIndex)
      const runners = {
        1: () => this.executeOrgBoundarySkill(),
        2: () => this.executeOrgModelSkill(),
        3: () => this.executeOrgDataSkill(),
        4: () => this.executeOrgFactorSkill(),
        5: () => this.executeOrgValidationSkill(),
        6: () => this.executeOrgCalculationSkill(),
        7: () => this.executeOrgAnalysisSkill(),
        8: () => this.executeOrgReportSkill()
      }
      if (!runners[idx]) return null
      return runners[idx]()
    },
    async onStepChanged(from, to) {
      if (to >= 1) {
        try {
          await this.runOrgSkillForStage(to)
        } catch (e) {
          this.currentStepIndex = from
          this.$message.error('阶段 Skill 执行失败，已停留在当前阶段：' + (e.message || '请检查标准与输入数据'))
          return
        }
      }
      if (from === 0 && to >= 1 && this.pendingTaskId) {
        try {
          await this.commitPendingTask()
        } catch (e) {
          this.$message.error('任务创建失败：' + (e.message || '请检查后端服务'))
        }
      }
    },

    // ===== C-PSTGT-E 智能因子匹配引擎 (v2.0 全景闭环核心算法) =====
    // 单元换算统一由共享工具 units.js 提供（支持 万kWh / 吨 / 万Nm³ 等写法与量纲校验），
    // 不再各自维护 IF 链；无法换算时返回原值并带 error，由调用方在证据链里展示。
    normalizeUnitAndQuantity(val, rawUnit, targetUnit) {
      return convertQuantity(val, rawUnit, targetUnit)
    },

    // 执行 C-PSTGT-E 完整决策链匹配
    matchFactorWithCpstgt(item, stageKey) {
      const standard = this.selectedStandard || 'GHG Protocol'
      const taskRegion = (this.boundaryConfig && this.boundaryConfig.region) || '华东'
      // 调用公共轻量匹配服务
      const trace = matchFactor(item, 'footprint', { region: taskRegion, standard, stageKey })
      // 规则引用的因子失效等情况下 selected 为空：不写入 undefined，交由界面按 evidenceTrace 提示转人工确认
      item.factor = trace.selected ? trace.selected.factorValue : ''
      item.factorUnit = trace.selected ? trace.selected.factorUnit : ''
      item.evidenceTrace = trace
      return trace
    },
    _old_matchFactorWithCpstgt(item, stageKey) {
      const standard = this.selectedStandard || 'GHG Protocol'
      const itemName = item.name || ''
      const itemUnit = item.unit || ''
      const itemVal = parseFloat(item.value) || 0

      // 0. 企业映射自学习记忆优先检索 (P0 Memory)
      try {
        const rawMem = localStorage.getItem('cfp_factor_mapping_memory')
        const memoryList = rawMem ? JSON.parse(rawMem) : []
        const memHit = memoryList.find(m => itemName.includes(m.activityKeyword) || m.activityKeyword.includes(itemName))
        if (memHit) {
          const trace = {
            traceId: 'trace-mem-' + Date.now(),
            itemName,
            itemUnit,
            standard,
            stageKey,
            memoryHit: true,
            selected: {
              factorId: memHit.factorId,
              factorName: memHit.factorName,
              factorValue: memHit.factorValue,
              factorUnit: memHit.factorUnit,
              confidence: 0.99,
              sourcePool: '企业映射自学习记忆库 (P0 优先命中)'
            },
            candidates: [
              { factorId: memHit.factorId, name: memHit.factorName, excluded: false, reason: 'P0 级命中企业自学习纠偏记忆库（历史核准）' }
            ],
            antiManipulation: { status: 'PASS', warning: null },
            decisionChain: '企业记忆(P0) → 直接绑定',
            timestamp: this.formatTaskTime()
          }
          item.factor = memHit.factorValue
          item.factorUnit = memHit.factorUnit
          item.evidenceTrace = trace
          return trace
        }
      } catch (e) {}

      // 1. Context & Boundary 场景与系统边界识别
      const isFootprint = standard.includes('14067') || standard.includes('QC/T') || standard.includes('PAS')
      const requiredGas = isFootprint ? 'CO₂e' : 'CO₂'
      const requiredBoundary = stageKey === 'manufacturing' && itemName.includes('燃烧') ? 'direct-combustion' : 'cradle-to-gate'

      // 2. 候选池构建与 PSTGT 有序评估
      const candidates = []
      let selectedFactor = null
      let confidence = 0.90
      let antiWarning = null

      if (itemName.includes('电') || itemName.includes('动力')) {
        // 电力因子按场景精准路由
        if (isFootprint) {
          selectedFactor = { factorId: 'CPCD-EN-001', name: '华东电网平均排放因子', value: '581', unit: 'kgCO₂e/kWh', db: 'CPCD 2026版', pool: '核算范围数据库(池3)', tech: '电网平均', geo: '华东', year: '2024' }
          candidates.push({ factorId: 'CPCD-EN-001', name: '华东电网平均排放因子', excluded: false, reason: '选中: 符合组织碳排放财务控制权法边界 + 华东区域生产地' })
          candidates.push({ factorId: 'NGEF-EN-004', name: '华东区域电力平均因子', excluded: true, reason: '排除: 口径为消费侧CO₂，未含上游线损与核算范围内' })
          confidence = 0.95
        } else {
          selectedFactor = { factorId: 'NGEF-EN-004', name: '华东区域电力平均因子', value: '0.5500', unit: 'kgCO₂/kWh', db: '国家温室气体排放因子库', pool: '国家官方公告(池1)', tech: '电网平均', geo: '华东', year: '2023' }
          candidates.push({ factorId: 'NGEF-EN-004', name: '华东区域电力平均因子', excluded: false, reason: '选中: 国家生态环境部权威公告 + 组织范围二消费侧CO₂口径' })
          confidence = 0.98
        }
      } else if (itemName.includes('铝') || itemName.includes('铸铝')) {
        // 材料：技术路线(原生/再生)高于年份
        selectedFactor = { factorId: 'CPCD-MA-003', name: '铸造铝合金', value: '8520', unit: 'kgCO₂e/kg', db: 'CPCD 2026版', pool: '核算范围数据库(池3)', tech: '铸造/原生', geo: '中国全国', year: '2023' }
        candidates.push({ factorId: 'CPCD-MA-003', name: '铸造铝合金', excluded: false, reason: '选中: 本土CPCD + 铸造工艺吻合 + 生产地全国' })
        candidates.push({ factorId: 'ECO-MA-002', name: '原生铝 (Aluminium, primary)', excluded: true, reason: '排除: 国际Ecoinvent地理代表性(全球)低于本土CPCD' })
        confidence = 0.92
      } else if (itemName.includes('钢') || itemName.includes('铁')) {
        // 钢铁：热轧工艺吻合
        selectedFactor = { factorId: 'CPCD-MA-001', name: '热轧钢棒（碳钢/合金钢）', value: '2430', unit: 'kgCO₂e/kg', db: 'CPCD 2026版', pool: '核算范围数据库(池3)', tech: '热轧/原生', geo: '中国江苏', year: '2022' }
        candidates.push({ factorId: 'CPCD-MA-001', name: '热轧钢棒（碳钢/合金钢）', excluded: false, reason: '选中: 工艺路线(热轧)+生产地exact(江苏)+数据质量高分' })
        candidates.push({ factorId: 'ECO-MA-001', name: '转炉钢 (Steel, converter)', excluded: true, reason: '排除: 技术代表性略逊且地理层级(全球)低于江苏实测' })
        confidence = 0.94
      } else if (itemName.includes('天然气') || itemName.includes('燃气')) {
        selectedFactor = { factorId: 'IPCC-EN-001', name: '天然气燃烧', value: '2.16172', unit: 'kgCO₂e/m³', db: 'IPCC 2006指南', pool: '国际通用缺省(池1)', tech: '固定源燃烧', geo: '全球', year: '2006' }
        candidates.push({ factorId: 'IPCC-EN-001', name: '天然气燃烧', excluded: false, reason: '选中: 消费侧固定燃烧Tier-1权威缺省 + 净热值折算' })
        confidence = 0.90
      } else if (itemName.includes('柴油') || itemName.includes('汽油')) {
        selectedFactor = { factorId: 'IPCC-EN-002', name: '柴油燃烧', value: '2.66085', unit: 'kgCO₂e/L', db: 'IPCC 2006指南', pool: '国际通用缺省(池1)', tech: '内燃机燃烧', geo: '全球', year: '2006' }
        candidates.push({ factorId: 'IPCC-EN-002', name: '柴油燃烧', excluded: false, reason: '选中: 移动源内燃机权威燃烧因子' })
        confidence = 0.90
      } else {
        // 通用兜底
        selectedFactor = { factorId: 'CPCD-GEN-001', name: `${itemName} 标准排放因子`, value: '1250', unit: 'kgCO₂e/kg', db: 'CPCD 2026版', pool: '核算范围数据库(池3)', tech: '通用工业', geo: '全国', year: '2023' }
        candidates.push({ factorId: 'CPCD-GEN-001', name: `${itemName} 标准因子`, excluded: false, reason: '选中: 行业基准与通用代表性' })
        confidence = 0.82
      }

      // 3. 量纲与当量自动折算
      const normRes = this.normalizeUnitAndQuantity(itemVal, itemUnit, selectedFactor.unit.split('/')[1] || itemUnit)

      // 4. 反操纵与低值审计 (Anti-Manipulation)
      if (parseFloat(selectedFactor.value) < 500 && itemName.includes('电')) {
        antiWarning = '该因子处于同类候选极低值区间，系统已自动附注技术与地理抗辩理由'
      }

      // 5. 组装不可篡改决策证据链 (Evidence Trace)
      const evidenceTrace = {
        traceId: 'trace-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
        itemName,
        itemUnit,
        itemValue: itemVal,
        standard,
        stageKey,
        scenario: isFootprint ? '组织碳排放 (ISO 14064-1/QC/T)' : '组织碳核算 (ISO 14064)',
        requiredBoundary,
        requiredGas,
        unitConversion: {
          rawInput: `${itemVal} ${itemUnit}`,
          normalizedVal: normRes.val,
          converted: normRes.converted,
          multiplier: normRes.multiplier
        },
        candidates,
        selected: {
          factorId: selectedFactor.factorId,
          factorName: selectedFactor.name,
          factorValue: selectedFactor.value,
          factorUnit: selectedFactor.unit,
          dbName: selectedFactor.db,
          sourcePool: selectedFactor.pool,
          confidence,
          isLowest: !!antiWarning
        },
        antiManipulation: {
          status: antiWarning ? 'WARNING' : 'PASS',
          warning: antiWarning
        },
        decisionChain: `场景路由(${isFootprint ? 'LCA排放量' : '范围二'}) → S池(${selectedFactor.pool}) → T技术(${selectedFactor.tech}) → G产地(${selectedFactor.geo})`,
        timestamp: this.formatTaskTime()
      }

      item.factor = selectedFactor.value
      item.factorUnit = selectedFactor.unit
      item.evidenceTrace = evidenceTrace
      return evidenceTrace
    },

    // 打开查看决策证据链抽屉
    openEvidenceDetail(item) {
      if (!item.evidenceTrace) {
        this.matchFactorWithCpstgt(item, 'manufacturing')
      }
      this.activeEvidenceTrace = item.evidenceTrace
      this.showEvidenceDrawer = true
    },

    // 人工纠偏后沉淀为企业自学习记忆 (Evolution Memory)
    saveUserFactorOverride(item, newFactor) {
      const taskRegion = (this.boundaryConfig && this.boundaryConfig.region) || '全国'
      const ok = saveUserFactorOverride(item, newFactor, taskRegion)
      if (ok) {
        this.$message.success(`已沉淀「${item.name}」的匹配规则至企业记忆库，后续将 P0 优先复用！`)
      }
    },
    _old_saveUserFactorOverride(item, newFactor) {
      try {
        const raw = localStorage.getItem('cfp_factor_mapping_memory')
        const list = raw ? JSON.parse(raw) : []
        const existingIdx = list.findIndex(m => m.activityKeyword === item.name)
        const memoryEntry = {
          activityKeyword: item.name,
          techRoute: item.techRoute || '人工指定',
          factorId: newFactor.factorId || 'MANUAL-' + Date.now().toString().slice(-4),
          factorName: newFactor.name || newFactor.factorName,
          factorValue: newFactor.value || newFactor.factorValue,
          factorUnit: newFactor.factorUnit || newFactor.unit,
          dbName: newFactor.dbName || '企业核准库',
          hitCount: 1,
          updatedAt: this.formatTaskTime()
        }
        if (existingIdx > -1) {
          list[existingIdx] = memoryEntry
        } else {
          list.unshift(memoryEntry)
        }
        localStorage.setItem('cfp_factor_mapping_memory', JSON.stringify(list))
        this.mappingMemoryCount = list.length
        this.$message.success(`已沉淀「${item.name}」的匹配规则至企业记忆库，后续将 P0 优先复用！`)
      } catch (e) {
        this.$message.warning('记忆库保存失败')
      }
    },

    // ===== 历史对话栏 =====
    // 默认标准编码：优先 GHG Protocol，其次列表第一条
    defaultStandardCode() {
      const list = this.standards || []
      const ghg = list.find(s => s.code === 'GHG Protocol')
      return (ghg || list[0] || {}).code || ''
    },
    /** 阶段2 电力因子精度切换。分时分区仅在当前区域有数据时允许。 */
    onElecFactorModeChange(val) {
      if (val === 'timespace' && !this.hasTimespaceFactorForRegion) {
        this.$message.warning('当前区域暂无分时分区电碳因子数据，请继续使用常规电网平均因子')
        this.elecFactorMode = 'regular'
        this.boundaryConfig.elecFactorMode = 'regular'
        return
      }
      this.elecFactorMode = val
      this.boundaryConfig.elecFactorMode = val
      if (val === 'timespace' && this.selectedFactorLibs.indexOf('elec-ts') === -1) {
        this.selectedFactorLibs.push('elec-ts')
      }
      this.saveStageSnapshot()
    },
    async loadEnterpriseInfo() {
      try {
        const res = await listEnterpriseEntities()
        const row = (res.data || [])[0]
        if (!row) return
        this.currentEnterprise = row.name
        this.currentIndustry = row.industry || this.currentIndustry
        this.enterpriseInfo = row
        if (row.location) {
          const region = normalizeTimespaceRegion(row.location)
          if (region) this.boundaryConfig.region = region.name
        }
      } catch (e) {
        console.error('[enterprise] load failed', e && e.message)
      }
    },
    async syncOrgStandardsFromBackend() {
      try {
        const res = await listStandards()
        const rows = Array.isArray(res.data) ? res.data : []
        const orgRows = rows.filter(s => s.parseStatus === 'effective' && Array.isArray(s.scenarios) && s.scenarios.indexOf('ORG') > -1)
        if (!orgRows.length) return
        const local = loadOrgStandardsForAgent()
        this.standards = orgRows.map(std => local.find(s => s.code === std.code) || {
          code: std.code, name: std.name, version: std.version,
          scope: std.scope || '', type: std.type || '', issuer: std.issuer || '',
          structured: std.structured || null
        })
        if (!this.standards.some(s => s.code === this.selectedStandard)) this.selectedStandard = this.defaultStandardCode()
      } catch (e) { /* keep local fallback */ }
    },
    // 确保默认选中第一条标准
    ensureDefaultStandard() {
      const list = this.standards || []
      if (!list.length) return
      if (!this.selectedStandard || !list.some(s => s.code === this.selectedStandard)) {
        this.$set(this, 'selectedStandard', list[0].code)
      }
    },
    toggleHistorySidebar() {
      this.showHistorySidebar = !this.showHistorySidebar
    },

    saveCurrentConversation() {
      // 保存当前对话到历史（以任务产品名命名）
      const msgs = this.messages || []
      if (msgs.length === 0) return
      const task = this.taskList.find(t => t.id === this.currentTaskId)
      const title = task ? task.productName : '组织碳排放对话'
      const existing = this.conversationHistory.find(c => c.id === this.currentConversationId)
      if (existing) {
        existing.messages = JSON.parse(JSON.stringify(msgs))
        existing.timestamp = this.formatTaskTime()
      } else {
        const conv = {
          id: 'fp-conv-' + Date.now(),
          title: title,
          timestamp: this.formatTaskTime(),
          messages: JSON.parse(JSON.stringify(msgs))
        }
        this.conversationHistory.unshift(conv)
        this.currentConversationId = conv.id
      }
    },

    loadConversation(convId) {
      const conv = this.conversationHistory.find(c => c.id === convId)
      if (conv) {
        this.messages = JSON.parse(JSON.stringify(conv.messages))
        this.currentConversationId = convId
        this.tlDialogStep = 'welcome'
        this.$nextTick(() => {
          if (this.$refs.tlDialogMessages) this.$refs.tlDialogMessages.scrollTop = this.$refs.tlDialogMessages.scrollHeight
        })
      }
    },

    deleteConversation(convId) {
      const idx = this.conversationHistory.findIndex(c => c.id === convId)
      if (idx > -1) {
        this.conversationHistory.splice(idx, 1)
        if (this.currentConversationId === convId) this.currentConversationId = null
      }
    },

    // ===== 多轮澄清方法 =====
    // 开始澄清流程
    startClarification(topicKey) {
      const topic = this.clarificationTopics[topicKey]
      if (!topic) return false
      this.clarificationState = {
        topic: topicKey,
        step: 0,
        totalSteps: topic.steps.length,
        data: {}
      }
      return true
    },
    // 获取当前澄清问题
    getCurrentClarification() {
      if (!this.clarificationState) return null
      const topic = this.clarificationTopics[this.clarificationState.topic]
      if (!topic) return null
      const step = this.clarificationState.step
      if (step >= topic.steps.length) return null
      return {
        ...topic.steps[step],
        topicName: topic.name,
        stepNum: step + 1,
        totalSteps: this.clarificationState.totalSteps
      }
    },
    // 处理澄清回答
    answerClarification(answer) {
      if (!this.clarificationState) return null
      const topic = this.clarificationTopics[this.clarificationState.topic]
      const currentStep = topic.steps[this.clarificationState.step]

      // 记录回答
      this.$set(this.clarificationState.data, currentStep.field, answer)

      // 应用到配置
      if (currentStep.field === 'includedScopes') {
        const keys = answer.indexOf('1+2+3') > -1 ? ['scope1', 'scope2', 'scope3'] : ['scope1', 'scope2']
        this.$set(this.boundaryConfig, 'selectedClassificationKeys', keys)
      } else if (currentStep.field && this.boundaryConfig.hasOwnProperty(currentStep.field)) {
        const valueMap = {
          'lifecycleScope': { '运营控制权法': 'operational', '财务控制权法': 'financial', '股权比例法': 'equity' }
        }
        const mappedValue = valueMap[currentStep.field] ? valueMap[currentStep.field][answer] : answer
        this.boundaryConfig[currentStep.field] = mappedValue
      }

      // 推进到下一步或结束
      this.clarificationState.step++
      const isComplete = this.clarificationState.step >= this.clarificationState.totalSteps
      const result = {
        isComplete,
        currentStep: this.clarificationState.step,
        totalSteps: this.clarificationState.totalSteps,
        data: { ...this.clarificationState.data }
      }

      if (isComplete) {
        this.clarificationState = null
      }

      return result
    },
    // 检查是否在澄清中
    isInClarification() {
      return this.clarificationState !== null
    },
    // 取消澄清
    cancelClarification() {
      this.clarificationState = null
    },
    // ===== 快捷指令方法 =====
    // 添加评论
    addTaskComment(content) {
      if (!content.trim()) return
      const comment = {
        id: 'comment-' + Date.now(),
        author: '当前用户',
        content: content,
        timestamp: this.formatTaskTime(),
        phase: this.phases[this.currentStepIndex] ? this.phases[this.currentStepIndex].name : '通用'
      }
      this.taskComments.push(comment)
      this.$message.success('评论已添加')
    },
    // ===== 上下文记忆方法 =====
    // 加载用户偏好
    loadUserPreferences() {
      try {
        const saved = localStorage.getItem('carbon-agent-user-prefs')
        if (saved) {
          this.userPreferences = { ...this.userPreferences, ...JSON.parse(saved) }
          // 清洗跨场景脏数据：偏好标准不属于当前场景时，回退为场景默认标准
          const prefs = this.userPreferences
          const valid = prefs.defaultStandard && this.standards.some(s => s.code === prefs.defaultStandard)
          if (!valid) {
            const fallback = (this.standards && this.standards[0] && this.standards[0].code) || this.selectedStandard || ''
            prefs.defaultStandard = fallback
            this.saveUserPreferences()
          }
          // 应用偏好到当前配置
          this.applyUserPreferences()
        }
      } catch (e) { /* ignore */ }
    },
    // 保存用户偏好
    saveUserPreferences() {
      try {
        localStorage.setItem('carbon-agent-user-prefs', JSON.stringify(this.userPreferences))
      } catch (e) { /* ignore */ }
    },
    // 应用用户偏好到当前配置
    applyUserPreferences() {
      const prefs = this.userPreferences
      // 应用默认标准
      if (prefs.defaultStandard && this.standards.some(s => s.code === prefs.defaultStandard)) {
        this.selectedStandard = prefs.defaultStandard
      }
      // 应用偏好因子库
      if (prefs.preferredFactorLibs && prefs.preferredFactorLibs.length > 0) {
        this.factorDatabases.forEach(lib => {
          lib.selected = prefs.preferredFactorLibs.includes(lib.id)
        })
      }
      // 应用自定义边界规则
      if (prefs.customBoundaryRules && Object.keys(prefs.customBoundaryRules).length > 0) {
        this.boundaryConfig = { ...this.boundaryConfig, ...prefs.customBoundaryRules }
      }
    },
    // 记录用户选择到偏好
    recordUserChoice(key, value) {
      this.$set(this.userPreferences, key, value)
      this.saveUserPreferences()
    },
    // 添加最近产品
    addRecentProduct(productName) {
      const recent = [...this.userPreferences.recentProducts]
      const idx = recent.indexOf(productName)
      if (idx > -1) recent.splice(idx, 1)
      recent.unshift(productName)
      this.$set(this.userPreferences, 'recentProducts', recent.slice(0, 5))
      this.saveUserPreferences()
    },
    // 获取推荐配置提示
    getPreferenceHint() {
      const prefs = this.userPreferences
      const hints = []
      if (prefs.defaultStandard && this.standards.some(s => s.code === prefs.defaultStandard)) {
        hints.push(`常用标准：${prefs.defaultStandard}`)
      }
      if (prefs.recentProducts.length > 0) hints.push(`最近产品：${prefs.recentProducts[0]}`)
      if (prefs.lastTaskDuration > 0) {
        const mins = Math.round(prefs.lastTaskDuration / 60)
        hints.push(`上次耗时：约${mins}分钟`)
      }
      return hints.length > 0 ? hints.join(' · ') : null
    },
    // ===== 快捷指令方法 =====
    useCmd(cmdText) {
      this.showCmdPanel = false
      this.inputText = cmdText
      this.$nextTick(() => {
        this.handleSend()
      })
    },
    async handleArchiveReport() {
      this.isReportArchived = true
      await this.saveStageSnapshot()
      this.$message.success('核算报告已成功归档，任务标记为已完成')
    },
    handleExportReport(format) {
      const formatMap = {
        pdf: 'PDF 审计版',
        word: 'Word 编辑版'
      }
      this.$message.success(`正在导出 ${formatMap[format] || format} 格式报告，请稍候...`)
    },
    handleShareReport() {
      this.$message.success('报告已提交至第三方认证机构，请等待认证结果')
    },
    publishAsSOP() {
      if (!this.currentTaskId) {
        this.$message.warning('当前无活动任务，无法发布SOP')
        return
      }
      // 保存当前阶段快照
      this.saveStageSnapshot()
      const task = this.taskList.find(t => t.id === this.currentTaskId)
      if (!task) {
        this.$message.warning('任务数据异常，无法发布SOP')
        return
      }
      // 创建SOP记录
      const sopId = 'SOP-' + Date.now()
      const newSOP = {
        id: sopId,
        name: (task.productName || '产品') + '碳排放核算模型',
        productId: null,
        sourceTaskId: task.id,
        publishTime: this.formatTaskTime(),
        version: 'v1.0',
        verified: true,
        standard: this.selectedStandard
      }
      // 写入SOP库到localStorage
      try {
        const savedSOPs = JSON.parse(localStorage.getItem('cfp_sops') || '[]')
        // 检查是否已有同来源任务的SOP，有则更新版本号
        const existingIdx = savedSOPs.findIndex(s => s.sourceTaskId === task.id)
        if (existingIdx >= 0) {
          const old = savedSOPs[existingIdx]
          const vParts = old.version.replace('v', '').split('.')
          const minor = parseInt(vParts[1] || '0') + 1
          newSOP.version = 'v' + vParts[0] + '.' + minor
          newSOP.id = old.id
          savedSOPs[existingIdx] = newSOP
        } else {
          savedSOPs.unshift(newSOP)
        }
        localStorage.setItem('cfp_sops', JSON.stringify(savedSOPs))
        // 更新产品库（如有匹配的产品）
        const savedProducts = loadCfpProducts()
        const product = savedProducts.find(p => p.name === task.productName)
        if (product) {
          if (!product.sopIds) product.sopIds = []
          if (!product.sopIds.includes(newSOP.id)) {
            product.sopIds.push(newSOP.id)
          }
          newSOP.productId = product.id
          saveCfpProducts(savedProducts)
        }
      } catch (e) { /* ignore */ }
      this.isSopPublished = true
      this.$message.success('SOP已成功发布（' + newSOP.version + '），可在此产品的后续核算中一键继承')
    },
    switchBackToReport() {
      this.reportViewMode = 'report'
      this._reportChartsInitDone = false
    },
    handleTabClick(tabName) {
      this.analysisActiveTab = tabName
    },
    toggleNode(id) {
      this.$set(this.emissionExpandedNodes, id, !this.emissionExpandedNodes[id])
    },
    isNodeExpanded(id) {
      // 默认全部展开，点击可折叠
      return this.emissionExpandedNodes[id] !== false
    },
    getItemPercentWidth(emission) {
      const absVal = Math.abs(emission)
      const percent = Math.min((absVal / 12800.0) * 100, 100)
      return `${percent}%`
    },
    formatEmission(val) {
      const num = parseFloat(val)
      if (isNaN(num)) return '-'
      if (num === 0) return '0.0'
      return num.toLocaleString('zh-CN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    },
    exportCalculationData() {
      // 构建 CSV 内容：边界配置 + 各阶段排放源的活动数据/排放因子/排放量
      const b = this.boundaryConfig
      const headerRow = [
        '核算标准', '组织边界', '纳入类别',
        '时间边界',
        '阶段', '排放源', '类型', '物料名称',
        '活动数据', '活动数据单位', '排放因子', '排放因子单位', '排放量(tCO₂e)'
      ]
      const rows = []
      // 1) 边界配置信息行（留空阶段列）
      rows.push([
        this.selectedStandard, this.lifecycleScopeLabel,
        this.classificationSummaryText,
        b.timeBoundary,
        '', '', '', '', '', '', '', '', ''
      ])
      // 2) 各阶段各过程各输入输出行
      this.modelStages.forEach(stage => {
        stage.processes.forEach(proc => {
          proc.inputs.forEach(inp => {
            rows.push([
              '', '', '', '', '', '', '',
              stage.title, proc.name, '输入', inp.name,
              inp.value, inp.unit,
              inp.factor || '', inp.factorUnit || '',
              this.getEmissionValue(proc.name, inp.name, true)
            ])
          })
          proc.outputs.forEach(out => {
            rows.push([
              '', '', '', '', '', '', '',
              stage.title, proc.name, '输出', out.name,
              out.value, out.unit,
              out.factor || '', out.factorUnit || '',
              this.getEmissionValue(proc.name, out.name, false)
            ])
          })
        })
      })
      // 3) 汇总行
      rows.push([
        '', '', '', '', '', '', '',
        '合计', '', '', '', '', '', '', '',
        this.formatEmission(this.totalCarbonEmission)
      ])
      // CSV 编码：用 BOM 保证 Excel 正确识别 UTF-8
      const csvContent = '\uFEFF' + [headerRow, ...rows].map(r =>
        r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')
      ).join('\r\n')
      // 触发下载
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `碳排放核算数据_${this.selectedStandard}_${new Date().toISOString().slice(0, 10)}.csv`
      link.click()
      URL.revokeObjectURL(url)
      this.$message.success('核算数据已导出为 CSV 文件，可用于线下核对')
    },
    countProcFactors(proc) {
      let count = 0
      if (proc.inputs) count += proc.inputs.filter(i => i.factor && i.flowType !== 'product').length
      if (proc.outputs) count += proc.outputs.filter(o => o.factor && o.flowType !== 'product').length
      return count
    },
    getEmissionValue(procName, itemName, isInput) {
      for (const stage of this.modelStages) {
        const proc = stage.processes.find(p => p.name === procName)
        if (proc) {
          const list = isInput ? proc.inputs : proc.outputs
          const item = list.find(i => i.name === itemName)
          if (item) {
            if (item.flowType === 'product') return '0'
            const val = parseFloat(item.value) || 0
            const factor = parseFloat(item.factor) || 0
            return (val * factor).toFixed(1)
          }
        }
      }
      return '0'
    },
    // ===== 阶段3行内编辑方法 =====
    addProcess(group) {
      if (!group || !group.processes) return
      group.processes.push({
        name: '新排放源',
        formula: '',
        allocation: '设施直接归集',
        units: [],
        inputs: [],
        outputs: []
      })
    },
    removeProcess(group, pi) {
      if (!group || !group.processes) return
      group.processes.splice(pi, 1)
    },
    addIO(proc, type) {
      if (!proc[type]) {
        this.$set(proc, type, [])
      }
      const isInput = type === 'inputs'
      proc[type].push({ name: isInput ? '新输入' : '新输出', flowType: 'elementary', listType: isInput ? 'raw_material' : 'waste_gas' })
    },
    onOutputTypeChange(out) {
      if (out.listType === 'main_product') {
        out.flowType = 'product'
        out.productSubType = 'main'
      } else if (out.listType === 'by_product') {
        out.flowType = 'product'
        out.productSubType = 'by_product'
      } else {
        out.flowType = 'elementary'
        out.productSubType = null
      }
    },
    removeIO(proc, type, index) {
      if (!proc[type] || proc[type].length <= 0) return
      proc[type].splice(index, 1)
    },
    createEmptyModelStages() {
      return [
        { key: 'fuel', title: '化石燃料燃烧', dotClass: 'sd-raw', processes: [] },
        { key: 'process', title: '工业生产过程排放', dotClass: 'sd-manu', processes: [] },
        { key: 'fugitive', title: '逃逸排放', dotClass: 'sd-trans', processes: [] },
        { key: 'energy', title: '净购入电力、热力排放', dotClass: 'sd-use', processes: [] },
        { key: 'transport', title: '运输与配送（范围3）', dotClass: 'sd-recycle', processes: [] },
        { key: 'valuechain', title: '上下游产品与服务（范围3）', dotClass: 'sd-recycle', processes: [] }
      ]
    },
    // 通用任务的默认校验项（企业级排放源口径，与 data() 初始同构）
    // 占位：真实校验项由阶段6「数据校验 Skill」按标准结构化要求 + 实际录入数据生成
    createDefaultValidationItems() {
      return [
        { id: 'val-1', type: 'completeness', stage: '范围1·固定燃烧', process: '天然气', label: '天然气活动数据为估算值，缺少燃气结算单佐证', ioType: 'input', ioName: '消耗量',
          value: '', unit: '', supplementHint: '燃气结算单 / 能源台账', status: 'missing', statusLabel: '待补充', severity: 'warning' },
        { id: 'val-2', type: 'consistency', stage: '范围2·外购电力', process: '净购入电力', label: '厂区总表用电量与电费结算单存在差异，需核对', ioType: 'input', ioName: '消耗量',
          value: '12,000', unit: 'MWh', supplementHint: '电费结算单与抄表记录', status: 'pending', statusLabel: '待确认', severity: 'warning' },
        { id: 'val-3', type: 'completeness', stage: '范围1·逃逸排放', process: '制冷剂逃逸', label: '制冷剂补充量缺少设备维保记录', ioType: 'input', ioName: '消耗量',
          value: '', unit: '', supplementHint: '空调维保记录 / 制冷剂采购单', status: 'missing', statusLabel: '待补充', severity: 'error' },
        { id: 'val-4', type: 'dqr', stage: '范围2·外购电力', process: '净购入电力', label: '电网排放因子采用区域因子，建议核对是否适用市场因子', ioType: 'input', ioName: '排放因子',
          value: '0.5703', unit: 'tCO₂/MWh', supplementHint: 'GHG Protocol 范围2 指引（区域因子 / 市场因子双口径）', status: 'pending', statusLabel: '待确认', severity: 'info' }
      ]
    },
    // 模型构建：统一走企业级分类骨架（分类来源由阶段2 已选分类决定，见 modelTree/emissionTreeData）
    // （仅在事件处理时机调用；data() 初始化阶段 taskList 未就绪，须继续用 createInitialModelStages）
    buildModelStages() {
      return this.createInitialModelStages()
    },
    applyDefaultTaskProfile() {
      this.selectedStandard = this.defaultStandardCode()
      this.boundaryConfig.lifecycleScope = 'operational'
      this.$set(this.boundaryConfig, 'selectedClassificationKeys', ['scope1', 'scope2'])
      if (this.periodRange && this.periodRange.length === 2) {
        this.boundaryConfig.timeBoundary = this.periodRange[0] + ' - ' + this.periodRange[1]
      }
      this.modelStages = this.createInitialModelStages()
      this.validationItems = this.createDefaultValidationItems()
    },
    /**
     * 排放源清单骨架（阶段2 已选分类 → 范围1/2/3 大类 → 排放源 → 计算口径）
     *
     * 【占位 · 骨架说明】开发实现说明：
     * - 本方法只提供**空骨架**：排放源名称与计算公式来自标准（GB/T 32150 / ISO 14064-1 /
     *   GHG Protocol 的 structured.params），活动数据与因子一律留空，等待阶段4/5 填充；
     * - 分类（范围1/2/3 或类别1–6）不在这里写死，由阶段2 `boundaryConfig.selectedClassificationKeys`
     *   决定（见 `modelTree()` / `emissionTreeData()` 的 `stage.classificationKey`）；
     * - 真实模型由阶段3「模型构建 Skill」生成：按标准 `structured.params` 逐大类实例化，
     *   再叠加企业行业画像（`getIndustryHints`）与上传材料解析结果；
     * - 骨架里出现的排放源是**标准覆盖的通用全集**，不代表本企业都适用；不适用的由阶段2 边界筛选剔除。
     */
    createInitialModelStages() {
      // 排放源清单（参考封存版三层结构：分类 → 排放源 → 计算口径）
      const mk = (name, formula) => ({ name, formula, allocation: '设施直接归集', units: [], activityData: '', unit: '', factor: '', factorUnit: '', emission: 0, dataSource: '', factorSource: '', proof: '', inputs: [{ name: '消耗量', value: '', unit: '', factor: '', factorUnit: '', flowType: 'elementary', listType: 'activity' }], outputs: [] })
      return [
        {
          key: 'fuel',
          scope: 'scope1', scopeName: '范围1 · 直接排放',
          title: '化石燃料燃烧',
          dotClass: 'sd-raw',
          processes: [
            mk('燃煤', '消耗量 × 低位发热量 × 单位热值含碳量 × 碳氧化率 × 44/12'),
            mk('天然气', '消耗量 × 低位发热量 × 单位热值含碳量 × 碳氧化率 × 44/12'),
            mk('柴油', '消耗量 × 低位发热量 × 单位热值含碳量 × 碳氧化率 × 44/12'),
            mk('汽油', '消耗量 × 低位发热量 × 单位热值含碳量 × 碳氧化率 × 44/12'),
            mk('燃料油', '消耗量 × 低位发热量 × 单位热值含碳量 × 碳氧化率 × 44/12'),
            mk('焦炭', '消耗量 × 低位发热量 × 单位热值含碳量 × 碳氧化率 × 44/12')
          ]
        },
        {
          key: 'process',
          scope: 'scope1', scopeName: '范围1 · 直接排放',
          title: '工业生产过程排放',
          dotClass: 'sd-manu',
          processes: [
            mk('化学反应过程', '原材料消耗量 × 工艺排放因子'),
            mk('金属冶炼', '产量 × 工艺排放因子'),
            mk('水泥熟料生产', '熟料产量 × 工艺排放因子'),
            mk('化工合成', '产量 × 工艺排放因子')
          ]
        },
        {
          key: 'fugitive',
          scope: 'scope1', scopeName: '范围1 · 直接排放',
          title: '逃逸排放',
          dotClass: 'sd-trans',
          processes: [
            mk('制冷剂逃逸', '逃逸量 × GWP'),
            mk('灭火剂逃逸', '逃逸量 × GWP'),
            mk('SF₆ 逃逸', '逃逸量 × GWP'),
            mk('甲烷逃逸', '逃逸量 × GWP')
          ]
        },
        {
          key: 'energy',
          scope: 'scope2', scopeName: '范围2 · 外购能源间接排放',
          title: '净购入电力、热力排放',
          dotClass: 'sd-use',
          processes: [
            mk('净购入电力', '净购入电量 × 电网排放因子（区域因子 / 市场因子双口径）'),
            mk('净购入热力（蒸汽）', '净购入热量 × 热力排放因子'),
            mk('净购入热力（热水）', '净购入热量 × 热力排放因子'),
            mk('外购冷力', '外购冷量 × 冷力排放因子')
          ]
        },
        {
          key: 'transport',
          scope: 'scope3', scopeName: '范围3 · 价值链间接排放',
          title: '运输与配送（范围3）',
          dotClass: 'sd-recycle',
          processes: [
            mk('上游运输与配送', '运输量 × 里程 × 排放因子'),
            mk('下游运输与配送', '运输量 × 里程 × 排放因子'),
            mk('员工通勤', '通勤人次 × 里程 × 排放因子'),
            mk('商务差旅', '差旅量 × 排放因子')
          ]
        },
        {
          key: 'valuechain',
          scope: 'scope3', scopeName: '范围3 · 价值链间接排放',
          title: '上下游产品与服务（范围3）',
          dotClass: 'sd-recycle',
          processes: [
            mk('外购商品与服务', '采购额 / 用量 × 排放因子'),
            mk('资本商品', '采购额 × 排放因子'),
            mk('燃料上游（WTT）', '燃料消耗量 × 上游排放因子'),
            mk('售出产品加工', '加工量 × 排放因子'),
            mk('售出产品使用', '使用量 × 排放因子'),
            mk('售出产品报废处理', '报废量 × 排放因子')
          ]
        }
      ]
    },
    buildValidationSummary() {
      const missing = this.validationItems.filter(v => v.status === 'missing')
      const pending = this.validationItems.filter(v => v.status === 'pending')
      const consistency = pending.filter(v => v.type === 'consistency')
      const dqr = pending.filter(v => v.type === 'dqr')
      let msg = `**【阶段六：数据校验】**\n系统已完成完整性、一致性、数据质量多重校验，共发现 **${missing.length + pending.length} 项**待处理事项：\n`
      if (missing.length > 0) {
        msg += `\n**❶ 完整性校验 — 缺失数据（${missing.length}项）**\n`
        missing.forEach(item => {
            msg += `• **【${item.stage}·${item.process}】**\n`
          msg += `  - 关联参数：${item.ioType === 'input' ? '活动数据' : '排放量'}「${item.ioName}」\n`
          msg += `  - 问题描述：${item.label}\n`
          msg += `  - 建议上传：${item.supplementHint || '—'}\n`
        })
      }
      if (consistency.length > 0) {
        msg += `\n**❷ 一致性校验 — 单位换算/口径核查（${consistency.length}项）**\n`
        consistency.forEach(item => {
          msg += `• **【${item.stage}·${item.process}】**\n`
          msg += `  - 关联参数：${item.ioType === 'input' ? '活动数据' : '排放量'}「${item.ioName}」\n`
          msg += `  - 问题描述：${item.label}\n`
          msg += `  - 建议值：${item.value || '—'} ${item.unit || ''}\n`
          msg += `  - 建议核查：${item.supplementHint || '—'}\n`
        })
      }
      if (dqr.length > 0) {
        msg += `\n**❸ 数据质量校验 — 因子地理代表性（${dqr.length}项）**\n`
        dqr.forEach(item => {
          msg += `• **【${item.stage}·${item.process}】**\n`
          msg += `  - 关联参数：${item.ioType === 'input' ? '活动数据' : '排放量'}「${item.ioName}」\n`
          msg += `  - 问题描述：${item.label}\n`
          msg += `  - 建议评分：${item.value || '—'} ${item.unit || ''}\n`
          msg += `  - 建议补充：${item.supplementHint || '—'}\n`
        })
      }
      msg += `\n---\n**📌 处理方式：**\n* 活动数据、排放因子类问题请在右侧「**数据清单**」中逐行改值并确认，确认后问题自动消除\n* 一致性与数据质量类问题请在右侧「**待补充 / 待确认**」页签逐项处理\n* 点击「全部使用建议值确认」可一次性处理所有事项\n* 选择「暂不处理，直接计算」可跳过缺失项（可能影响核算精度）`
      return msg
    },
    getListTypeLabel(val) {
      const all = [...this.inputTypeOptions, ...this.outputTypeOptions]
      const opt = all.find(o => o.value === val)
      return opt ? opt.label : ''
    },
    getListTypeColor(val) {
      const all = [...this.inputTypeOptions, ...this.outputTypeOptions]
      const opt = all.find(o => o.value === val)
      return opt ? opt.color : '#909399'
    },
    /** 当前大类下由 Skill 提供的、尚未添加的排放源候选 */
    availableProcesses(cat) {
      const skillTemplate = getEditableModelSkillTemplate('model-construction', 'ORG')
      const groups = getOrgSourceCandidates(this.selectedStandard, cat.classificationKey, this.currentIndustry, skillTemplate && skillTemplate.promptTemplate)
      const matchedGroups = groups.filter(group => {
        const title = String(cat.title || '')
        return group.name === title || title.indexOf(group.name) > -1 || String(group.key || '') === String(cat.key || '')
      })
      const all = matchedGroups.flatMap(group => (group.sources || []).map(name => ({
        name,
        group: group.name,
        formula: this.getFormulaByName(name)
      })))
      const exist = (cat.processes || []).map(p => p.name)
      return all.filter(o => exist.indexOf(o.name) === -1)
    },
    /** 从 Skill 候选或自定义输入添加排放源 */
    async addProcessFromSelect(cat, name) {
      if (!name) return
      const trimmed = String(name).trim()
      if (!trimmed) return
      if ((cat.processes || []).some(p => p.name === trimmed)) {
        this.$message.warning('该排放源已存在')
        this.$set(this.newProc, cat.key, '')
        return
      }
      // P2：服务端优先——解析键命中已发布版本时记录版本坐标与参数需求，未命中走旧链路
      const serverHit = await this.resolveFormulaFromServer(trimmed)
      cat.processes.push({
        name: trimmed,
        formula: serverHit ? serverHit.formula : this.getFormulaByName(trimmed),
        allocation: '设施直接归集',
        units: [],
        inputs: [{ name: '消耗量', value: '', unit: '', factor: '', factorUnit: '', flowType: 'elementary', listType: 'activity' }],
        outputs: [],
        formulaVersion: serverHit ? serverHit.versionCode : '',
        formulaDigest: serverHit ? serverHit.digest : '',
        paramContract: serverHit ? serverHit.parameters : null
      })
      if (cat.notApplicable) {
        this.$set(cat, 'notApplicable', false)
        this.$set(cat, 'notApplicableAt', '')
      }
      this.modelValidated = false
      this.$set(this.newProc, cat.key, '')
    },
    /** 删除排放源 */
    removeProcess(cat, pi) {
      if (!cat || !cat.processes) return
      cat.processes.splice(pi, 1)
      if (!cat.processes.length) {
        this.$set(cat, 'notApplicable', false)
        this.$set(cat, 'notApplicableAt', '')
      }
    },
    /** 空大类标记为不适用；保留标准骨架并留下可追溯状态。 */
    markCategoryNotApplicable(cat) {
      if (!cat) return
      if (cat.processes && cat.processes.length) {
        this.$message.warning('该大类已有排放源，不能标记为不适用')
        return
      }
      this.$set(cat, 'notApplicable', true)
      this.$set(cat, 'notApplicableAt', this.formatTaskTime())
      this.emptyCategoriesIgnoredAt = this.formatTaskTime()
      this.modelValidated = false
      this.saveStageSnapshot()
      this.$message.success('已将「' + cat.title + '」标记为不适用，标准大类仍保留')
    },
    /** 恢复空大类为待补充，允许之后重新添加排放源。 */
    restoreCategoryApplicability(cat) {
      if (!cat) return
      this.$set(cat, 'notApplicable', false)
      this.$set(cat, 'notApplicableAt', '')
      this.modelValidated = false
      this.saveStageSnapshot()
      this.$message.info('已恢复「' + cat.title + '」为待确认')
    },
    /** 一键忽略所有空大类；只改变空大类状态，不删除标准分类。 */
    ignoreEmptyCategories() {
      const empty = (this.modelStages || []).filter(stage => !stage.processes || !stage.processes.length)
      if (!empty.length) {
        this.$message.info('当前没有空大类需要忽略')
        return
      }
      const now = this.formatTaskTime()
      empty.forEach(stage => {
        this.$set(stage, 'notApplicable', true)
        this.$set(stage, 'notApplicableAt', now)
      })
      this.emptyCategoriesIgnoredAt = now
      this.modelValidated = false
      this.saveStageSnapshot()
      this.$message.success('已将 ' + empty.length + ' 个空大类标记为不适用')
    },
    /** 已录入排放源的大类数量。 */
    applicableCategoryCount() {
      return (this.modelStages || []).filter(stage => stage.processes && stage.processes.length).length
    },
    /** 尚未录入且未确认不适用的大类数量。 */
    pendingEmptyCategoryCount() {
      return (this.modelStages || []).filter(stage => (!stage.processes || !stage.processes.length) && !stage.notApplicable).length
    },
    /** 添加排放单元（同排放源下不可重复） */
    addUnit(proc) {
      if (!proc.units) this.$set(proc, 'units', [])
      this.$prompt('请输入排放单元名称（如：1号锅炉、2号窑炉）', '添加排放单元', {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        inputPlaceholder: '排放单元名称',
        inputValidator: (v) => {
          const name = (v || '').trim()
          if (!name) return '请输入名称'
          if ((proc.units || []).some(u => u.name === name)) return '该排放单元已存在'
          return true
        }
      }).then(({ value }) => {
        proc.units.push({ name: value.trim() })
      }).catch(() => {})
    },
    /** 删除排放单元 */
    removeUnit(proc, ui) {
      if (proc.units) proc.units.splice(ui, 1)
    },
    /** 行业画像：按企业行业推荐重点排放源（引导用户识别清单） */
    // ===== 资源台账读取 =====
    /** 读取组织资源台账。页面缓存只用于本次交互，后端仍是唯一数据源。 */
    _srcLib() { return this.orgResourceCache || [] },
    seedResourceLibraryIfEmpty() { return false },
    async loadOrgResourcesForSkill() {
      try {
        const res = await listOrgResources()
        this.orgResourceCache = Array.isArray(res.data) ? res.data : []
      } catch (e) {
        this.orgResourceCache = []
        throw new Error('企业资源台账加载失败：' + (e.message || '请检查后端服务'))
      }
      return this.orgResourceCache
    },
    buildOrgModelSkillContext(extra) {
      const skillTemplate = getEditableModelSkillTemplate('model-construction', 'ORG')
      return {
        taskId: this.currentTaskId || '',
        standardCode: this.selectedStandard,
        standardConfig: this.selectedStandardConfig,
        boundaryConfig: this.boundaryConfig,
        platformTemplates: loadPlatformTemplates(),
        industry: this.currentIndustry || '',
        enterprise: this.currentEnterprise || '',
        promptTemplate: skillTemplate && skillTemplate.promptTemplate,
        resources: this.orgResourceCache || [],
        ...(extra || {})
      }
    },
    applyOrgSkillOutput(output, options) {
      const picked = (options && options.picked) || (output && output.candidates) || []
      const unresolved = (output && output.unresolved) || []
      const pickedIds = {}
      picked.forEach(candidate => {
        if (candidate && candidate.candidateId && candidate.checked !== false) pickedIds[candidate.candidateId] = true
      })
      const outputCategories = (output && output.model && output.model.categories) || []
      const preserveExisting = !(options && options.preserveExisting === false) && Array.isArray(this.modelStages) && this.modelStages.length > 0
      const categories = preserveExisting
        ? JSON.parse(JSON.stringify(this.modelStages))
        : outputCategories.map(category => ({
          key: category.categoryKey,
          classificationKey: category.classificationKey,
          classificationName: category.classificationName,
          title: category.title,
          required: category.required,
          locked: category.locked,
          source: category.source,
          clauseRefs: category.clauseRefs || [],
          processes: []
        }))
      outputCategories.forEach(category => {
        const exists = categories.some(item => item.key === category.categoryKey ||
          (item.classificationKey === category.classificationKey && item.title === category.title))
        if (!exists) {
          categories.push({
            key: category.categoryKey,
            classificationKey: category.classificationKey,
            classificationName: category.classificationName,
            scope: category.classificationKey,
            scopeName: category.classificationName || category.classificationKey,
            title: category.title,
            required: category.required,
            locked: category.locked,
            source: category.source,
            clauseRefs: category.clauseRefs || [],
            processes: []
          })
        }
      })
      const categoryMap = {}
      categories.forEach(category => {
        categoryMap[category.key] = category
        categoryMap[category.classificationKey + '|' + category.title] = category
      })
      let added = 0
      ;(output && output.candidates || []).forEach(candidate => {
        if (candidate.kind !== 'source' || candidate.checked === false) return
        if (!pickedIds[candidate.candidateId]) return
        let category = categoryMap[candidate.categoryKey] || categoryMap[candidate.classificationKey + '|' + candidate.categoryTitle]
        if (!category) {
          if (!(options && options.allowCategoryFallback)) return
          category = {
            key: candidate.categoryKey || ('skill-category-' + categories.length),
            classificationKey: candidate.classificationKey,
            classificationName: candidate.classificationKey,
            scope: candidate.classificationKey,
            scopeName: candidate.classificationKey,
            title: candidate.categoryTitle,
            required: false,
            locked: false,
            source: 'skill',
            clauseRefs: [],
            processes: []
          }
          categories.push(category)
          categoryMap[category.key] = category
        }
        let process = (category.processes || []).find(item => item.name === candidate.name)
        if (!process) {
          process = {
            name: candidate.name,
            formula: this.getFormulaByName(candidate.name),
            allocation: '设施直接归集',
            activityData: '',
            unit: '',
            factor: '',
            factorUnit: '',
            emission: 0,
            dataSource: '',
            factorSource: '',
            proof: '',
            units: [],
            inputs: [{ name: '消耗量', value: '', unit: '', factor: '', factorUnit: '', flowType: 'elementary', listType: 'activity' }],
            outputs: [],
            sourceType: candidate.sourceType,
            skillCandidateId: candidate.candidateId,
            confidence: candidate.confidence,
            evidence: candidate.evidence || {}
          }
          category.processes.push(process)
        }
        const unitName = candidate.unitName || candidate.name
        if (unitName && !(process.units || []).some(unit => unit.name === unitName)) {
          const demo = this.getDemoParam(candidate.name)
          process.units.push({ name: unitName, params: this.buildUnitParams(demo), sourceType: candidate.sourceType, skillCandidateId: candidate.candidateId })
        }
        if (!process.units || !process.units.length) {
          const demo = this.getDemoParam(candidate.name)
          process.units.push({ name: candidate.name, params: this.buildUnitParams(demo), sourceType: candidate.sourceType, skillCandidateId: candidate.candidateId })
        }
        added++
      })
      if (categories.length) this.modelStages = categories
      if (added) this.modelValidated = false
      this.orgModelSkillResult = output || null
      this.orgModelSkillUnresolved = unresolved
      return { added, unresolved, categories: categories.length }
    },
    async runOrgResourceRecognitionSkill() {
      const resources = await this.loadOrgResourcesForSkill()
      if (!this.modelStages || !this.modelStages.length) this.buildOrgCategorySkeleton()
      const output = runOrgResourceModelSkill(this.buildOrgModelSkillContext({ resources }))
      this.orgModelSkillResult = output
      const sources = skillCandidatesToSources(output)
      if (!sources.length) {
        this.orgModelSkillUnresolved = output.unresolved || []
        return { output, added: 0, unresolved: this.orgModelSkillUnresolved, sources }
      }
      const picked = output.candidates.filter(candidate => candidate.checked !== false)
      const result = this.applyOrgSkillOutput(output, { picked, preserveExisting: true })
      this.$message.success(result.added ? '模型构建 Skill 已补充 ' + result.added + ' 个排放源' : '模型构建 Skill 已执行，未产生新增排放源')
      return { output, added: result.added, unresolved: result.unresolved, sources }
    },
    /** 标准与阶段2边界 → 大类骨架（初始化阶段不调用模型构建 Skill） */
    buildOrgCategorySkeleton() {
      const skillTemplate = getEditableModelSkillTemplate('model-construction', 'ORG')
      const promptTemplate = skillTemplate && skillTemplate.promptTemplate
      const scheme = getOrgClassificationScheme(this.selectedStandard)
      const selected = (this.boundaryConfig && this.boundaryConfig.selectedClassificationKeys) || []
      const allowed = selected.length ? selected : scheme.defaultSelected
      const labelMap = {}
      ;(scheme.options || []).forEach(opt => { labelMap[opt.key] = opt.label })
      const dots = ['sd-raw', 'sd-manu', 'sd-trans', 'sd-use', 'sd-recycle']
      const result = []
      allowed.forEach(classificationKey => {
        const groups = getOrgSourceCandidates(this.selectedStandard, classificationKey, this.currentIndustry, promptTemplate)
        ;(groups || []).forEach((group, groupIndex) => {
          const globalIndex = result.length
          result.push({
            key: group.key || (classificationKey + '-group-' + (groupIndex + 1)),
            classificationKey,
            classificationName: labelMap[classificationKey] || classificationKey,
            scope: classificationKey,
            scopeName: labelMap[classificationKey] || classificationKey,
            title: group.name || (labelMap[classificationKey] || classificationKey),
            dotClass: dots[globalIndex % dots.length],
            required: true,
            locked: false,
            source: 'skill-candidate',
            clauseRefs: [],
            processes: []
          })
        })
      })
      return result
    },
    /** 初始化阶段3：只建立标准大类骨架；资源识别由用户显式触发 Skill。 */
    initOrgModelFromSkillAndResources() {
      const skeleton = this.buildOrgCategorySkeleton()
      this.modelStages = skeleton
      const matchedTemplate = this.findMatchingOrgTemplate()
      if (matchedTemplate) this.applyOrgTemplateSources(matchedTemplate)
      this.orgModelSkillResult = null
      this.orgModelSkillUnresolved = []
      return { skeleton, hasResources: false, template: matchedTemplate }
    },
    findMatchingOrgTemplate() {
      const templates = loadPlatformTemplates() || []
      return templates.find(item => {
        if (!item || item.type !== '模型模板' || item.scope !== '组织碳核算') return false
        const code = String((item.caliber && item.caliber.standardCode) || item.standard || '')
        return code.indexOf(this.selectedStandard) > -1 || this.selectedStandard.indexOf(code) > -1
      }) || null
    },
    applyOrgTemplateSources(template) {
      const structure = (template && template.structure) || {}
      const boundary = structure.boundaryStructure || []
      ;(this.modelStages || []).forEach(stage => {
        const matched = boundary.find(row => row.key === stage.classificationKey || row.name === stage.classificationName)
        if (!matched) return
        const options = Array.isArray(matched.options) ? matched.options : []
        options.forEach(name => {
          if ((stage.processes || []).some(proc => proc.name === name)) return
          stage.processes.push({
            name,
            formula: this.getFormulaByName(name),
            allocation: '设施直接归集',
            activityData: '',
            unit: '',
            factor: '',
            factorUnit: '',
            emission: 0,
            dataSource: '',
            factorSource: '',
            proof: '',
            units: [],
            inputs: [{ name: '消耗量', value: '', unit: '', factor: '', factorUnit: '', flowType: 'elementary', listType: 'activity' }],
            outputs: [],
            sourceType: 'enterprise-template',
            templateId: template.id,
            templateName: template.name
          })
        })
      })
      this.orgTemplateSource = { id: template.id, name: template.name, version: template.version || '' }
    },
    /** 旧页面台账同步已停用；企业资源必须走模型构建 Skill。 */
    syncModelStagesFromLedger() {
      return false
    },
    /** 跳过所有剩余非参数类待处理项（兜底入口） */
    skipAllIssues() {
      const pending = this.nonParamPendingValidationItems
      if (!pending.length) {
        this.$message.info('无非参数类待处理项')
        return
      }
      pending.forEach(v => {
        v.status = 'skipped'
        v.statusLabel = '已跳过'
      })
      this.$message.success('已跳过 ' + pending.length + ' 项待处理')
    },
    /** 定位到下一个非参数类待处理项（滚动 + 高亮） */
    nextIssue() {
      const pending = this.nonParamPendingValidationItems
      if (!pending.length) {
        this.$message.success('非参数类待处理项已全部完成')
        return
      }
      if (!this._issueCursor) this._issueCursor = -1
      this._issueCursor = (this._issueCursor + 1) % pending.length
      const item = pending[this._issueCursor]
      this.currentIssueId = item.id
      this.validationActiveTab = 'validation'
      this.$nextTick(() => {
        const el = document.querySelector('[data-issue-id="ck-' + item.id + '"]')
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' })
          el.classList.add('is-issue-highlight')
          setTimeout(() => el.classList.remove('is-issue-highlight'), 2200)
        }
        this.$message.info('定位到：' + item.process + (item.ioName ? ' · ' + item.ioName : ''))
      })
    },
    /** 问题清单 → 切到数据清单并定位到对应排放源 */
    focusStage6Issue(item) {
      this.validationActiveTab = 'activity'
      const procName = (item && item.process) || ''
      this.$nextTick(() => {
        const cards = Array.from(document.querySelectorAll('.activity-proc-card'))
        const el = cards.find(node => (node.getAttribute('data-proc-name') || '') === procName)
        if (!el) {
          this.$message.info('请在数据清单中查找排放源：' + procName)
          return
        }
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        el.classList.add('is-issue-highlight')
        setTimeout(() => el.classList.remove('is-issue-highlight'), 2200)
      })
    },
    /** 参数行对应的校验项 id（无则空） */
    paramIssueId(proc, unit, paramType) {
      const items = this.pendingValidationItems
      if (!items.length) return ''
      const hit = items.find(v =>
        v.process === proc.name &&
        (v.paramKey ? v.paramKey === paramType : (paramType === 'AD' ? v.ioType === 'input' : v.ioType === 'output'))
      )
      return hit ? hit.id : ''
    },
    /** 选中参数（右侧点击参数行）→ 左侧推送参数详情引导 + 快捷按钮 */
    selectParam(proc, unit, paramType, catTitle) {
      const isAD = paramType === 'AD'
      const val = isAD ? (unit.activityData || '') : (unit.factor || '')
      const unitText = isAD ? (unit.unit || '') : (unit.factorUnit || '')
      const src = isAD ? (unit.dataSource || '') : (unit.factorSource || '')
      this.selectedParam = { proc, unit, paramType, catTitle }
      const lines = [
        '**【参数详情】**',
        '',
        '* **排放源**：' + (proc.name || '—'),
        '* **排放单元**：' + ((unit && unit.name) || '（按排放源汇总）'),
        '* **参数**：' + (isAD ? '活动数据（AD）' : '排放因子（EF）'),
        '* **当前值**：' + (val || '待填写') + ' ' + unitText,
        '* **来源**：' + (src || '未记录'),
        '',
        '你可以：',
        '* 直接在右侧输入框修改数值（自动留痕）',
        '* 点击「参数详情」查看凭证、校验关联与历史趋势',
        '* 点击「上传佐证」补充材料'
      ]
      this.messages.push({
        id: 'msg-param-' + Date.now(),
        role: 'assistant',
        content: lines.join('\n'),
        suggestions: ['参数详情', '上传佐证'],
        timestamp: new Date().toLocaleTimeString('zh-CN')
      })
      this.scrollToBottom()
    },
    /** 打开数据溯源抽屉 */
    openTrace(proc, unit, paramType, catTitle) {
      const isAD = paramType === 'AD'
      const adVal = unit.activityData || ''
      const efVal = unit.factor || ''
      const em = (parseFloat(adVal) || 0) * (parseFloat(efVal) || 0)
      const fSrc = unit.factorSource || ''
      let dqrLevel = '中'
      let dqrNote = '排放因子采用标准缺省值，未使用企业实测数据'
      if (/实测|企业|监测/.test(fSrc)) { dqrLevel = '高'; dqrNote = '排放因子来自企业实测或监测数据' }
      else if (!fSrc) { dqrLevel = '低'; dqrNote = '排放因子尚未匹配，建议补充' }
      this.traceRow = {
        procName: proc && proc.name ? proc.name : '—',
        unitName: unit && unit.name ? unit.name : '（按排放源汇总）',
        catTitle: catTitle || '',
        paramType,
        paramLabel: isAD ? '活动数据' : '排放因子',
        value: isAD ? (unit.activityData || '—') : (unit.factor || '—'),
        unitText: isAD ? (unit.unit || '') : (unit.factorUnit || ''),
        // 原始值与原始单位（从未换算前的原始数据）
        rawValue: (() => {
          const ps = (unit && unit.params) || []
          const p = ps.find(x => x.key === paramType)
          return p ? (p.rawValue !== undefined ? p.rawValue : '') : ''
        })(),
        rawUnitText: (() => {
          const ps = (unit && unit.params) || []
          const p = ps.find(x => x.key === paramType)
          return p ? (p.rawUnit || p.unit || '') : ''
        })(),
        // 转换系数 / 公式 / 说明
        convertFactor: (() => {
          const ps = (unit && unit.params) || []
          const p = ps.find(x => x.key === paramType)
          return p ? (p.convertFactor || '') : ''
        })(),
        convertFormula: (() => {
          const ps = (unit && unit.params) || []
          const p = ps.find(x => x.key === paramType)
          return p ? (p.convertFormula || '') : ''
        })(),
        convertNote: (() => {
          const ps = (unit && unit.params) || []
          const p = ps.find(x => x.key === paramType)
          if (!p) return ''
          if (p.convertNote) return p.convertNote
          const rv = p.rawValue
          const v = p.value
          if (rv === undefined || rv === '' || !v) return '原始值与计算值一致，未做换算'
          if (String(rv) === String(v)) return '原始值与计算值一致，未做换算'
          return '按单位换算与有效位处理，原始值转换为计算值'
        })(),
        source: isAD ? (unit.dataSource || '') : fSrc,
        proof: unit.proof || '',
        history: (unit.history || []).slice(-8).reverse(),
        formula: '',
        // 计算关系
        adVal: adVal || '—',
        adUnit: unit.unit || '',
        efVal: efVal || '—',
        efUnit: unit.factorUnit || '',
        emission: em ? em.toLocaleString('zh-CN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '0.0',
        // 匹配策略
        matchMode: isAD ? '按排放源品种匹配' : '规则表关键词匹配',
        matchBasis: (proc && proc.name ? proc.name : '—') + ' → ' + (catTitle || '—'),
        factorSource: fSrc || '未匹配',
        // 因子来源详情（EF 专用）
        factorLibrary: (() => {
          if (isAD) return ''
          if (/IPCC/.test(fSrc)) return 'IPCC 2006 温室气体清单'
          if (/GHG/i.test(fSrc)) return 'GHG Protocol 缺省值库'
          if (/CPCD/i.test(fSrc)) return 'CPCD 中国产品碳足迹数据库'
          if (/电网|区域/.test(fSrc)) return '中国区域电网排放因子库'
          if (/实测|企业/.test(fSrc)) return '企业实测因子库'
          return fSrc || '—'
        })(),
        sourceTier: isAD ? null : (() => {
          if (/IPCC|GHG|CPCD|电网|国家/.test(fSrc)) return 1
          if (/EPD/.test(fSrc)) return 2
          if (/Ecoinvent/i.test(fSrc)) return 3
          if (/实测|企业|行业/.test(fSrc)) return 4
          return 1
        })(),
        tierName: isAD ? '' : (() => {
          if (/IPCC|GHG|CPCD|电网|国家/.test(fSrc)) return '国家官方 / 国际通用'
          if (/EPD/.test(fSrc)) return '经核查 EPD'
          if (/Ecoinvent/i.test(fSrc)) return '主流商业 LCA'
          if (/实测|企业|行业/.test(fSrc)) return '文献 / 行业 / 企业自建'
          return ''
        })(),
        hitLevel: isAD ? '' : (() => {
          if (/实测/.test(fSrc)) return 'P-1 企业实测'
          if (/企业记忆|纠偏/.test(fSrc)) return 'P0 企业记忆'
          if (/CPCD|国家|电网/.test(fSrc)) return '规则表命中'
          return '兜底缺省'
        })(),
        hitLevelClass: isAD ? '' : (() => {
          if (/实测/.test(fSrc)) return 'is-p1'
          if (/企业记忆|纠偏/.test(fSrc)) return 'is-p0'
          if (/CPCD|国家|电网/.test(fSrc)) return 'is-rule'
          return 'is-fallback'
        })(),
        confidence: isAD ? null : (() => {
          if (/实测/.test(fSrc)) return '1.00'
          if (/企业记忆|纠偏/.test(fSrc)) return '0.99'
          if (/CPCD|国家|电网/.test(fSrc)) return '0.90'
          return '0.82'
        })(),
        techMatch: isAD ? '' : ('T 层：' + (proc && proc.name ? proc.name : '—') + ' → ' + (catTitle || '—') + ' 缺省值'),
        geoMatch: isAD ? '' : 'G 层：中国（national 0.70）',
        timeMatch: isAD ? '' : 'T 层：因子年份 2006，时效衰减 0.80',
        factorVersion: isAD ? '' : (() => {
          if (/IPCC/.test(fSrc)) return 'IPCC 2006（2019 修订）'
          if (/GHG/i.test(fSrc)) return 'GHG Protocol v2'
          if (/CPCD/i.test(fSrc)) return 'CPCD 2026 版'
          return '—'
        })(),
        // 数据质量
        dqrLevel,
        dqrNote,
        // 校验关联（同名排放源相关的校验项）
        relatedIssues: (this.validationItems || []).filter(v =>
          v.process === (proc && proc.name) || v.stage === (catTitle || '')
        ).map(v => ({
          label: v.label,
          statusLabel: v.statusLabel || '待确认',
          severity: v.severity || 'warning'
        })),
        // 历史趋势（上期对比，演示数据）
        trend: (function () {
          const cur = parseFloat(adVal) || 0
          const prev = cur ? Math.round(cur * 0.92 * 10) / 10 : 0
          const delta = prev ? ((cur - prev) / prev * 100) : 0
          return {
            prev: prev ? String(prev) : '—',
            cur: adVal || '—',
            deltaPct: prev ? (delta >= 0 ? '+' : '') + delta.toFixed(1) + '%' : '—',
            deltaCls: delta > 0 ? 'up' : (delta < 0 ? 'down' : 'flat')
          }
        })()
      }
      this.traceDrawer = true
    },
    /** 参数值变更（记录留痕） */
    onParamChange(unit, paramType, oldVal, newVal) {
      if (oldVal === newVal) return
      if (paramType === 'AD') {
        const ad = (unit.params || []).find(p => p.key === 'AD')
        if (ad) this.$set(ad, 'skipped', false)
        this.$set(unit, 'skipped', false)
      }
      if (!unit.history) this.$set(unit, 'history', [])
      unit.history.push({
        time: this.formatTaskTime(),
        field: paramType === 'AD' ? '活动数据' : '排放因子',
        from: oldVal || '—',
        to: newVal || '—'
      })
      this.$message.success('已更新并记录留痕')
    },
    /** 上传佐证材料 */
    uploadProof() {
      this.$message.info('佐证材料上传功能待接入（可对接佐证材料库）')
    },
    /** 由演示数据构造参数数组（AD/EF + 扩展参数） */
    buildUnitParams(demo) {
      if (!demo) return []
      const list = [
        { key: 'AD', label: '活动数据', value: demo.ad || '', rawValue: demo.adRaw || demo.ad || '',
          unit: demo.unit || '', rawUnit: demo.rawUnit || demo.unit || '',
          convertFactor: demo.convertFactor || '', convertFormula: demo.convertFormula || '',
          convertNote: demo.convertNote || '',
          source: demo.adSrc || '', proof: '', verified: true },
        { key: 'EF', label: '排放因子', value: demo.ef || '', unit: demo.efUnit || '',
          rawUnit: demo.efRawUnit || demo.efUnit || '',
          convertFactor: '', convertFormula: '', convertNote: '排放因子直接引用因子库，无需换算',
          source: demo.efSrc || '', proof: '', verified: true }
      ]
      ;(demo.extra || []).forEach(e => {
        list.push({ key: e.key, label: e.label, value: e.value || '',
          unit: e.unit || '', rawUnit: e.rawUnit || e.unit || '',
          source: e.source || '', proof: '', verified: true })
      })
      return list
    },
    /** 按 key 取参数值 */
    getParamValue(unit, key) {
      if (!unit || !unit.params) return ''
      const p = unit.params.find(x => x.key === key)
      return p ? p.value : ''
    },
    /** 重新计算单元排放量（AD × EF × OX，单位先归一化再相乘，结果单位 tCO₂e） */
    recalcUnitEmission(unit) {
      if (!unit) return
      const adP = (unit.params || []).find(p => p.key === 'AD')
      const efP = (unit.params || []).find(p => p.key === 'EF')
      const oxP = (unit.params || []).find(p => p.key === 'OX')
      const ad = parseFloat(this.getParamValue(unit, 'AD')) || 0
      const ef = parseFloat(this.getParamValue(unit, 'EF')) || 0
      const adUnit = (adP && adP.unit) || unit.unit || ''
      const efUnit = (efP && efP.unit) || unit.factorUnit || ''
      const oxRaw = oxP ? oxP.value : ''
      const kg = computeUnitEmissionKg(ad, adUnit, ef, efUnit, oxRaw)
      const tonnes = kgToTonnes(kg)
      this.$set(unit, 'emission', tonnes)
      this.$set(unit, 'emissionUnit', 'tCO₂e')
      // 归一化口径留痕，便于界面回溯「活动数据 × 因子」的换算过程
      this.$set(unit, 'normalizedAd', toFactorBase(ad, adUnit, efUnit).value)
      if (adP) { unit.activityData = adP.value; unit.unit = adP.unit; unit.dataSource = adP.source; unit.proof = adP.proof }
      if (efP) { unit.factor = efP.value; unit.factorUnit = efP.unit; unit.factorSource = efP.source }
    },
    /** 进入编辑态（按参数 key） */
    startEdit(unit, paramKey) {
      if (!unit || !unit.params) return
      const p = unit.params.find(x => x.key === paramKey)
      if (!p) return
      this.$set(p, '_editing', true)
      this.$nextTick(() => {
        const el = document.querySelector('.param-input[data-pk="' + paramKey + '"]')
        if (el) el.focus()
      })
    },
    /** 退出编辑态 */
    endEdit(unit, paramKey) {
      if (!unit || !unit.params) return
      const p = unit.params.find(x => x.key === paramKey)
      if (!p) return
      this.$set(p, '_editing', false)
      this.recalcUnitEmission(unit)
      const oldVal = p.__old
      if (oldVal !== undefined && oldVal !== p.value) {
        if (!unit.history) this.$set(unit, 'history', [])
        unit.history.push({
          time: this.formatTaskTime(),
          field: p.label,
          from: oldVal || '—',
          to: p.value || '—'
        })
        this.$message.success('已更新并记录留痕')
      }
    },
    /** 确认参数（同时解决关联校验项） */
    confirmParam(proc, unit, paramKey) {
      if (!unit || !unit.params) return
      const p = unit.params.find(x => x.key === paramKey)
      if (!p) return
      if (!p.value) {
        this.$message.warning('请先填写数值')
        return
      }
      this.$set(p, 'verified', true)
      this.recalcUnitEmission(unit)
      const resolved = this.syncValidationItemsForParam(proc, paramKey, true)
      const tip = resolved ? '，已处理 ' + resolved + ' 项校验问题' : ''
      this.$message.success('已确认 ' + p.label + '：' + p.value + ' ' + (p.unit || '') + tip)
    },
    /** 取消确认 */
    unconfirmParam(proc, unit, paramKey) {
      if (!unit || !unit.params) return
      const p = unit.params.find(x => x.key === paramKey)
      if (!p) return
      this.$set(p, 'verified', false)
      this.syncValidationItemsForParam(proc, paramKey, false)
    },
    /** 点击参数文本：进入编辑 + 左侧引导 */
    onParamTextClick(proc, unit, paramKey, catTitle) {
      const p = (unit.params || []).find(x => x.key === paramKey)
      if (p) this.$set(p, '__old', p.value)
      this.startEdit(unit, paramKey)
      this.selectParam(proc, unit, paramKey, catTitle)
    },
    /** 参数符号样式类 */
    paramSymCls(key) {
      if (key === 'AD') return 'is-ad'
      if (key === 'EF') return 'is-ef'
      return 'is-other'
    },
    /** 按阶段过滤参数：阶段4（活动数据）只显示 AD，其余阶段显示全部 */
    paramsForStep(u) {
      const list = (u && u.params) || []
      // 阶段4（活动数据）只关注 AD；阶段5（排放因子）只关注 EF
      if (this.currentStepIndex === 3) {
        return list.filter(p => p.key === 'AD')
      }
      if (this.currentStepIndex === 4) {
        return list.filter(p => p.key === 'EF')
      }
      return list
    },

    /**
     * 【占位 · 演示数据】排放源品种 → 活动数据 / 单位 / 排放因子 / 来源
     *
     * 开发实现说明：
     * - 本表是原型预览版的**示例数据**，数值取自 IPCC 缺省因子等公开口径，仅用于演示"活动数据 × 因子"链路；
     *   它不是企业实际数据，也不应被当作默认值写入任务。
     * - 真实实现的两条来源：
     *   1) 活动数据（AD）← 阶段4 台账/佐证材料解析结果（`data-collection` Skill + 台账匹配）；
     *   2) 排放因子（EF）← 阶段5 因子库匹配结果（`factor-matching` Skill + 因子库主数据，须带版本与出处）。
     * - 未命中时**不得回退本表**，应按「待补充」展示并登记校验项，否则会造成"看起来算过了"的假象。
     */
    getDemoParam(typeName) {
      const DEMO = {
        '燃煤': { ad: '1199', adRaw: '1198.6', unit: 't', ef: '2640', efUnit: 'kgCO₂/t', adSrc: '能源台账（1号锅炉）', efSrc: 'IPCC 缺省值（低位发热量 20.9 GJ/t、含碳量 26.04 tC/TJ、碳氧化率 99%）',
          convertFactor: '1', convertFormula: '1 t = 1 t', convertNote: '原始值 1198.6 t 四舍五入至个位得 1199 t，单位一致无需换算',
          extra: [{ key: 'OX', label: '碳氧化率', value: '0.99', unit: '-', source: '缺省值' }] },
        '天然气': { ad: '85', adRaw: '84.72', unit: '万m³', ef: '2.162', efUnit: 'kgCO₂/m³', adSrc: '燃气结算单', efSrc: 'IPCC 缺省值（低位发热量 389.3 GJ/万m³）',
           convertFactor: '10000', convertFormula: '85 万m³ × 10000 = 850000 m³', convertNote: '原始值 84.72 万m³ 四舍五入至个位得 85 万m³；活动数据按 1 万m³ = 10000 m³ 折算后与因子分母对齐',
           extra: [{ key: 'OX', label: '碳氧化率', value: '0.995', unit: '-', source: '缺省值' }] },
        '柴油': { ad: '35', adRaw: '34.8', unit: 't', ef: '3096', efUnit: 'kgCO₂/t', adSrc: '燃料采购台账', efSrc: 'IPCC 缺省值',
          convertFactor: '1', convertFormula: '1 t = 1 t', convertNote: '原始值 34.8 t 四舍五入至个位得 35 t' },
        '汽油': { ad: '12', unit: 't', ef: '2925', efUnit: 'kgCO₂/t', adSrc: '加油记录', efSrc: 'IPCC 缺省值' },
        '燃料油': { ad: '8', unit: 't', ef: '3170', efUnit: 'kgCO₂/t', adSrc: '燃料采购台账', efSrc: 'IPCC 缺省值' },
        '焦炭': { ad: '50', unit: 't', ef: '3140', efUnit: 'kgCO₂/t', adSrc: '原料领用单', efSrc: 'IPCC 缺省值' },
        '净购入电力': { ad: '12000', unit: 'MWh', ef: '570.3', efUnit: 'kgCO₂/MWh', adSrc: '电费结算单', efSrc: '生态环境部区域电网因子' },
        '净购入热力（蒸汽）': { ad: '8500', unit: 'GJ', ef: '110', efUnit: 'kgCO₂/GJ', adSrc: '热力结算单', efSrc: 'GHG Protocol 缺省值' },
        '净购入热力（热水）': { ad: '3200', unit: 'GJ', ef: '110', efUnit: 'kgCO₂/GJ', adSrc: '热力结算单', efSrc: 'GHG Protocol 缺省值' },
        '外购冷力': { ad: '1500', unit: 'GJ', ef: '80', efUnit: 'kgCO₂/GJ', adSrc: '冷力结算单', efSrc: '行业平均' },
        '员工通勤': { ad: '120000', unit: '人·km', ef: '0.21', efUnit: 'kgCO₂/人·km', adSrc: '通勤统计', efSrc: '行业平均' },
        '上游运输与配送': { ad: '850000', unit: 't·km', ef: '0.1', efUnit: 'kgCO₂/t·km', adSrc: '物流台账', efSrc: '行业平均', extra: [{ key: 'DIST', label: '运输距离', value: '500', unit: 'km', source: '物流台账' }] },
        '下游运输与配送': { ad: '320000', unit: 't·km', ef: '0.1', efUnit: 'kgCO₂/t·km', adSrc: '物流台账', efSrc: '行业平均' },
        '商务差旅': { ad: '85000', unit: '人·km', ef: '0.18', efUnit: 'kgCO₂/人·km', adSrc: '差旅系统', efSrc: '行业平均' },
        '运营废弃物处理': { ad: '280', unit: 't', ef: '486', efUnit: 'kgCO₂/t', adSrc: '危废转移单', efSrc: 'IPCC 缺省值' },
        '废水处理': { ad: '950', unit: 'm³', ef: '0.296', efUnit: 'kgCO₂/m³', adSrc: '废水监测报告', efSrc: 'IPCC 缺省值' },
        '固废填埋': { ad: '150', unit: 't', ef: '420', efUnit: 'kgCO₂/t', adSrc: '固废台账', efSrc: 'IPCC 缺省值' },
        '外购商品与服务': { ad: '5000', unit: '万元', ef: '320', efUnit: 'kgCO₂/万元', adSrc: '采购台账', efSrc: '投入产出法' },
        '资本商品': { ad: '1200', unit: '万元', ef: '280', efUnit: 'kgCO₂/万元', adSrc: '固定资产台账', efSrc: '投入产出法' },
        '制冷剂逃逸': { ad: '45', unit: 'kg', ef: '2.088', efUnit: 'kgCO₂/kg', adSrc: '空调维保记录', efSrc: 'IPCC AR5 GWP（R410A）', extra: [{ key: 'GWP', label: 'GWP 值', value: '2088', unit: '-', source: 'IPCC AR5' }] },
        '灭火剂逃逸': { ad: '12', unit: 'kg', ef: '3.22', efUnit: 'kgCO₂/kg', adSrc: '消防维保记录', efSrc: 'IPCC AR5 GWP' },
        'SF₆ 逃逸': { ad: '0.5', unit: 'kg', ef: '25.2', efUnit: 'kgCO₂/kg', adSrc: '电气设备检修记录', efSrc: 'IPCC AR5 GWP（SF₆）' },
        '甲烷逃逸': { ad: '800', unit: 'kg', ef: '0.028', efUnit: 'kgCO₂/kg', adSrc: '工艺监测', efSrc: 'IPCC AR5 GWP' }
      }
      return DEMO[typeName] || null
    },
    /** 范围排放量汇总 */
    scopeEmission(scope) {
      if (!scope) return 0
      return (scope.categories || []).reduce((a, c) => a + this.catEmission(c), 0)
    },
    /** 大类排放量汇总 */
    catEmission(cat) {
      if (!cat) return 0
      return (cat.processes || []).reduce((a, p) => a + this.procEmission(p), 0)
    },
    /** 排放源汇总排放量：有排放单元则汇总单元，否则用排放源级 */
    procEmission(proc) {
      if (!proc) return 0
      if (proc.units && proc.units.length) {
        return proc.units.reduce((a, u) => a + (parseFloat(u.emission) || 0), 0)
      }
      return parseFloat(proc.emission) || 0
    },
    /** 排放单元 → 计算参数（AD 活动数据 / EF 排放因子，两行总是显示） */
    unitCalcParams(unit, proc) {
      const u = unit || {}
      return [
        {
          label: '活动数据',
          val: u.activityData ? u.activityData + (u.unit ? ' ' + u.unit : '') : '待填写',
          num: u.activityData || '—',
          unit: u.unit || '',
          source: u.dataSource || '',
          proof: u.proof || ''
        },
        {
          label: '排放因子',
          val: u.factor || '待匹配',
          num: u.factor || '—',
          unit: u.factorUnit || '',
          source: u.factorSource || '',
          proof: ''
        }
      ]
    },
    /** 参数符号：AD / EF / P3... */
    paramSym(ci) {
      if (ci === 0) return 'AD'
      if (ci === 1) return 'EF'
      return 'P' + (ci + 1)
    },
    /** 排放单元是否有数据 */
    unitHasData(unit) {
      return !!(unit && unit.activityData)
    },
    /** 台账 → 排放源列表（排放单元级，方法形式避免 computed 缓存） */
    getEmissionSourceList() {
      const lib = this._srcLib()
      return lib.filter(r => r.category === '设备设施' && r.enabled !== false &&
        (r.sourceCategory || r.isEmissionSource || r.hasMeteringPoint || r.isScope3))
        .map(r => ({
          id: r.id || '',
          unit: r.name || '未命名单元',
          type: r.sourceType || r.desc || '—',
          category: r.sourceCategory || '未分类',
          building: r.building || '',
          scope: r.isScope3 ? 'scope3' : ((r.hasMeteringPoint && !r.isEmissionSource) ? 'scope2' : 'scope1'),
          combustionType: r.combustionType || '',
          transportMode: r.transportMode || '',
          disposalType: r.disposalType || ''
        }))
    },
    /** 按排放源名称查计算口径 */
    buildOrgStageSkillTrace(stageIndex) {
      const idx = String(stageIndex)
      const run = this.stageSkillRuns && this.stageSkillRuns[idx]
      if (!run) return ''
      return 'Skill：' + (run.skillName || run.skillId || '—') +
        ' · 契约：' + (run.outputContractVersion || '—') +
        ' · 状态：' + (run.status || '—')
    },
    /**
     * 按排放源名称取计算口径。
     * 降级链（契约 §6 场景消费链路）：
     *   ① 公式库（scope 含 ORG + standardRefs 命中当前标准）→ ② 通用工具公式
     *   → ③ 标准库 structured.formulas → ④ 页面兜底表
     * 返回值保持字符串以兼容既有调用点；命中层级记入 this._formulaSource 供溯源使用。
     */
    /**
     * P2：阶段3 服务端优先取数。
     * 按稳定解析键（场景+对象+指标+方法）命中服务端已发布版本；
     * resolved 时返回版本坐标 + 表达式 + 参数需求，未命中返回 null（由 getFormulaByName 走旧链路）。
     */
    async resolveFormulaFromServer(name) {
      const mapping = {
        '燃煤': { object: 'O-SRC-FUEL', indicatorCode: 'I-E', method: 'M-EF' },
        '天然气': { object: 'O-SRC-FUEL', indicatorCode: 'I-E', method: 'M-EF' },
        '柴油': { object: 'O-SRC-FUEL', indicatorCode: 'I-E', method: 'M-EF' },
        '汽油': { object: 'O-SRC-FUEL', indicatorCode: 'I-E', method: 'M-EF' },
        '燃料油': { object: 'O-SRC-FUEL', indicatorCode: 'I-E', method: 'M-EF' },
        '焦炭': { object: 'O-SRC-FUEL', indicatorCode: 'I-E', method: 'M-EF' },
        '净购入电力': { object: 'O-SRC-ELEC', indicatorCode: 'I-E', method: 'M-EF' },
        '净购入热力（蒸汽）': { object: 'O-SRC-HEAT', indicatorCode: 'I-E', method: 'M-EF' },
        '净购入热力（热水）': { object: 'O-SRC-HEAT', indicatorCode: 'I-E', method: 'M-EF' },
        '外购冷力': { object: 'O-SRC-HEAT', indicatorCode: 'I-E', method: 'M-EF' }
      }
      const key = mapping[name]
      if (!key) return null
      try {
        const hit = await resolveFormulaByKey({
          scenario: 'ORG',
          object: key.object,
          indicatorCode: key.indicatorCode,
          method: key.method
        })
        if (!hit || hit.status !== 'resolved') return null
        return {
          formula: hit.expr || '活动数据 × 排放因子',
          versionCode: hit.versionCode,
          digest: hit.digest,
          parameters: hit.parameters || [],
          standardRefs: hit.standardRefs || [],
          clause: (hit.standardRefs && hit.standardRefs[0] && (hit.standardRefs[0].clause || hit.standardRefs[0].standardFormulaCode)) || ''
        }
      } catch (e) {
        return null
      }
    },
    getFormulaByName(name) {
      const hit = resolveFormula({
        name,
        scenario: 'ORG',
        standardCode: this.selectedStandard,
        kind: 'emission',
        standardFormulas: (this.selectedStandardConfig && this.selectedStandardConfig.formulas) || [],
        fallback: '活动数据 × 排放因子'
      })
      // 排放源专属兜底：公式库未命中且标准库未命中时，保留历史口径映射
      if (hit.source === 'fallback') {
        const legacy = {
          '燃煤': '消耗量 × 低位发热量 × 单位热值含碳量 × 碳氧化率 × 44/12',
          '天然气': '消耗量 × 低位发热量 × 单位热值含碳量 × 碳氧化率 × 44/12',
          '柴油': '消耗量 × 低位发热量 × 单位热值含碳量 × 碳氧化率 × 44/12',
          '汽油': '消耗量 × 低位发热量 × 单位热值含碳量 × 碳氧化率 × 44/12',
          '燃料油': '消耗量 × 低位发热量 × 单位热值含碳量 × 碳氧化率 × 44/12',
          '焦炭': '消耗量 × 低位发热量 × 单位热值含碳量 × 碳氧化率 × 44/12',
          '净购入电力': '净购入电量 × 电网排放因子',
          '净购入热力（蒸汽）': '净购入热量 × 热力排放因子',
          '净购入热力（热水）': '净购入热量 × 热力排放因子',
          '外购冷力': '外购冷量 × 冷力排放因子'
        }
        if (legacy[name]) {
          this._formulaSource = { source: 'fallback', id: '', clause: '' }
          return legacy[name]
        }
      }
      this._formulaSource = { source: hit.source, id: hit.entry && hit.entry.id ? hit.entry.id : '', clause: hit.clause || '' }
      return hit.formula
    },
    /** 打开材料识别弹窗 */
    openMaterialDialog() {
      this.materialDialog = true
      this.materialFiles = []
      this.recognizedSources = []
      this.materialSkillResult = null
    },
    /** Excel 工具读取表头/数据行；分类由模型材料解析 Skill 和模型构建 Skill 完成。 */
    async onMaterialChange(file, fileList) {
      this.materialFiles = fileList || []
      this.recognizedSources = []
      this.materialSkillResult = null
      const raw = file && file.raw ? file.raw : file
      const fileName = raw && raw.name ? raw.name : ''
      if (!isExcelFile(file)) {
        this.materialSkillResult = {
          scenarioKey: 'ORG',
          documents: [{ fileName, materialType: 'unstructured', rowCount: 0 }],
          records: [],
          candidates: [],
          unresolved: [],
          warnings: ['PDF/图片仅登记文件，未做结构化抽取；请人工核对排放源与数据'],
          errors: []
        }
        this.$message.info('PDF/图片已登记，需人工核对排放源与数据')
        return
      }
      this.recognizing = true
      try {
        const rows = await readExcelFile(file)
        if (!rows.length) throw new Error('Excel 没有可读取的数据行')
        const output = runOrgMaterialModelSkills(this.buildOrgModelSkillContext({
          documents: [{ fileName, materialType: 'modeling-material', rowCount: Math.max(0, rows.length - 1) }],
          rows,
          fileName,
          sheetName: 'Sheet1'
        }))
        this.materialSkillResult = output
        this.recognizedSources = skillCandidatesToSources(output)
        if (!this.recognizedSources.length) {
          this.$message.warning('材料解析 Skill 已完成，但没有生成可归入当前清单的候选，请检查表头或待确认项')
        } else {
          this.$message.success('材料解析与模型构建 Skill 已完成，请勾选后确认')
        }
      } catch (e) {
        this.$message.error(e.message || '材料 Skill 执行失败')
      } finally {
        this.recognizing = false
      }
    },
    /** 模拟识别：按文件名关键字返回不同排放源 */
    mockRecognize(fileName) {
      const n = fileName || ''
      if (/能源|能耗|用电|电费/.test(n)) {
        return [
          { name: '天然气', category: '化石燃料燃烧', unit: '食堂灶具', checked: true },
          { name: '净购入电力', category: '净购入电力、热力排放', unit: '办公楼总表', checked: true },
          { name: '净购入热力（蒸汽）', category: '净购入电力、热力排放', unit: '厂区换热站', checked: false }
        ]
      }
      if (/设备|资产|设施/.test(n)) {
        return [
          { name: '制冷剂逃逸', category: '逃逸排放', unit: '中央空调机组', checked: true },
          { name: '灭火剂逃逸', category: '逃逸排放', unit: '消防系统', checked: false }
        ]
      }
      if (/审计|报告|碳核查/.test(n)) {
        return [
          { name: '柴油', category: '化石燃料燃烧', unit: '厂内叉车', checked: true },
          { name: '商务差旅', category: '运输与配送', unit: '销售团队', checked: true },
          { name: '运营废弃物处理', category: '废弃物处理与其他', unit: '危废暂存间', checked: false }
        ]
      }
      return [
        { name: '柴油', category: '化石燃料燃烧', unit: '厂内车辆', checked: true }
      ]
    },
    /** 确认识别结果 → 仅按 Skill 给出的分类键写入现有清单。 */
    confirmRecognized() {
      const picked = (this.recognizedSources || []).filter(item => item.checked)
      if (!picked.length) {
        this.$message.warning('请至少勾选一项')
        return
      }
      const output = this.materialSkillResult
      if (!output || !Array.isArray(output.candidates)) {
        this.$message.error('材料 Skill 结果不可用，请重新上传材料')
        return
      }
      const pickedIds = {}
      picked.forEach(item => { if (item.candidateId) pickedIds[item.candidateId] = true })
      const selectedCandidates = output.candidates.filter(candidate => pickedIds[candidate.candidateId])
      const result = this.applyOrgSkillOutput(output, { picked: selectedCandidates, preserveExisting: true })
      this.manualSourceCount += result.added
      this.materialDialog = false
      this.recognizedSources = []
      this.materialFiles = []
      this.$message.success(result.added ? '已添加 ' + result.added + ' 个排放源' : '所选候选已存在或无法归类')
      // 确认添加后在对话留痕，取消关闭则不产生消息
      const unresolvedCount = (result.unresolved || []).length
      let materialSummary = '**【材料识别 · 已归入清单】**\n'
      materialSummary += '* 新增排放源：**' + (result.added || 0) + '** 个\n'
      if (unresolvedCount) materialSummary += '* 未能归类：**' + unresolvedCount + '** 项，可在右侧清单手工补充\n'
      materialSummary += '\n可在右侧继续调整，确认无误后点击「确认清单，启动数据收集」。'
      this.messages.push({ id: 'MSG-' + Date.now() + '-material-confirm', role: 'assistant', content: materialSummary, timestamp: new Date().toLocaleTimeString('zh-CN') })
      this.scrollToBottom()
      this.saveStageSnapshot()
    },
    /**
     * 行业提示（阶段3 开场引导用）：返回 { scope1|scope2|scope3: [{name, why}] } 或 null
     * 来源：企业档案的行业字段 only 用于「建议重点关注」提示，不写入排放源清单；
     * 当前未匹配到的行业返回 null，由 stage3 引导走通用文案（不硬编码任何行业样本）
     */
    getIndustryHints() {
      return null
    },

    /** 阶段2：场景 Skill 预填，再以标准明确项固化 */
    initOrgBoundary() {
      const defaults = getBoundaryDefaults('ORG')
      if (defaults && defaults.template) {
        const tpl = defaults.template
        ;['lifecycleScope', 'baseYear', 'includedEmissionCategories', 'timeBoundary', 'availableFactorLibraries'].forEach(field => {
          if (tpl[field]) this.$set(this.boundaryConfig, field, tpl[field])
        })
        this.boundarySourceMeta = { ...defaults.sourceMeta, appliedAt: new Date().toLocaleString('zh-CN') }
      }
      this.syncOrgBoundaryFromStandard()
    },
    ensureOrgClassification() {
      const cfg = this.selectedStandardConfig
      if (!cfg || !this.boundaryConfig) return
      const scheme = getOrgClassificationScheme(cfg.code)
      const schemeChanged = this.boundaryConfig.classificationScheme !== scheme.key
      this.$set(this.boundaryConfig, 'classificationScheme', scheme.key)
      this.$set(this.boundaryConfig, 'classificationOptions', JSON.parse(JSON.stringify(scheme.options || [])))
      const currentKeys = Array.isArray(this.boundaryConfig.selectedClassificationKeys) ? this.boundaryConfig.selectedClassificationKeys : []
      const validKeys = currentKeys.filter(key => (scheme.options || []).some(opt => opt.key === key))
      if (schemeChanged || !validKeys.length) {
        this.$set(this.boundaryConfig, 'selectedClassificationKeys', scheme.defaultSelected.slice())
      }
    },
    syncOrgBoundaryFromStandard() {
      const cfg = this.selectedStandardConfig
      if (!cfg || !this.boundaryConfig) return
      this.ensureOrgClassification()
      const bt = cfg.boundaryTemplate || {}
      if (cfg.scopeFixedValue) this.$set(this.boundaryConfig, 'lifecycleScope', cfg.scopeFixedValue)
      // 标准规定的核算范围 → 收窄已选分类键（仅范围1/2/3体系适用，ISO类别由标准默认值决定）
      if (bt.unitType && getOrgClassificationScheme(cfg.code).key === 'ghg-scopes' && this.normalizeOrgScope(bt.unitType) === 'scope12') {
        this.$set(this.boundaryConfig, 'selectedClassificationKeys', ['scope1', 'scope2'])
      }
      if (bt.baseYear) this.$set(this.boundaryConfig, 'baseYear', bt.baseYear)
      if (bt.includedEmissionCategories) this.$set(this.boundaryConfig, 'includedEmissionCategories', bt.includedEmissionCategories.slice())
      if (bt.availableFactorLibraries) this.$set(this.boundaryConfig, 'availableFactorLibraries', bt.availableFactorLibraries.slice())
      if (bt.timeBoundary) this.$set(this.boundaryConfig, 'timeBoundary', bt.timeBoundary)
      if (bt.lifecycleScope && !cfg.scopeFixedValue) this.$set(this.boundaryConfig, 'lifecycleScope', bt.lifecycleScope)
      if (this.boundarySourceMeta) {
        this.boundarySourceMeta = { ...this.boundarySourceMeta, standardCode: cfg.code, standardName: cfg.name }
      }
    },
    normalizeOrgScope(value) {
      const map = {
        scope12: 'scope12',
        scope123: 'scope123',
        declaration: 'scope123',
        functional: 'scope123',
        reference: 'scope123',
        '范围1+2': 'scope12',
        '范围1+范围2': 'scope12',
        '范围1+2+3': 'scope123',
        '范围1+范围2+范围3': 'scope123'
      }
      return map[String(value || '').trim()] || 'scope123'
    },
    onBoundaryEdit(field) {
      // 纳入类别是分类口径唯一来源，派生展示由 computed 自动更新，不再回写独立字段
      if (field === 'classification') return
    },
    isClassificationSelected(key) {
      return ((this.boundaryConfig && this.boundaryConfig.selectedClassificationKeys) || []).indexOf(key) > -1
    },
    isClassificationLocked(key) {
      const selected = this.isClassificationSelected(key)
      return selected && ((this.boundaryConfig && this.boundaryConfig.selectedClassificationKeys) || []).length <= 1
    },
    toggleClassification(key) {
      const keys = (this.boundaryConfig && this.boundaryConfig.selectedClassificationKeys) || []
      const next = keys.indexOf(key) > -1 ? keys.filter(k => k !== key) : keys.concat(key)
      if (!next.length) {
        this.$message.warning('至少保留一个纳入类别')
        return
      }
      this.$set(this.boundaryConfig, 'selectedClassificationKeys', next)
      this.onBoundaryEdit('classification')
    },
    /** 阶段2 修改数据所属期 → 同步 periodRange / 任务名 / 任务卡片 */
    onBoundaryPeriodChange(val) {
      if (!val || val.length < 2) return
      this.periodRange = [val[0], val[1]]
      this.boundaryConfig.timeBoundary = val[0] + ' - ' + val[1]
      const task = this.taskList.find(t => t.id === this.currentTaskId)
      if (task) {
        task.productName = this.buildTaskName()
        task.periodText = val[0] + ' ~ ' + val[1]
        task.updatedAt = this.formatTaskTime()
        this.persistTaskList()
      }
    },
    onDateRangeChange(val) {
      if (val && val.length === 2) {
        this.boundaryConfig.timeBoundary = val[0] + ' - ' + val[1]
      } else {
        this.boundaryConfig.timeBoundary = ''
      }
    },
    // ===== 模型结构校验 =====
    validateModel() {
      const issues = []
      this.modelStages.forEach(stage => {
        // ① 大类下必须有排放源；已明确标记不适用的空大类可跳过
        if (!stage.processes || stage.processes.length === 0) {
          if (!stage.notApplicable) {
            issues.push(`【${stage.title}】尚未录入排放源，请添加排放源或标记为不适用`)
          }
          return
        }
        if (stage.notApplicable) {
          issues.push(`【${stage.title}】已标记为不适用，但仍有排放源，请恢复该大类或移除排放源`)
          return
        }
        const procNames = {}
        stage.processes.forEach((proc, pi) => {
          const nm = proc.name ? proc.name.trim() : ''
          // ② 排放源名称不能为空
          if (!nm) {
            issues.push(`【${stage.title}】第 ${pi + 1} 个排放源名称为空`)
          }
          // ③ 排放源名称查重
          if (nm) {
            if (procNames[nm]) issues.push(`【${stage.title}】排放源「${nm}」名称重复`)
            procNames[nm] = true
          }
          // ④ 排放源应有计算口径
          if (!proc.formula) {
            issues.push(`【${stage.title}·${nm || '未命名'}】未设置计算口径（排放量 = 活动数据 × 排放因子）`)
          }
          // ⑤ 排放单元：非必须（可按排放源汇总填报），不做阻断校验
          const units = proc.units || []
          // ⑥ 排放单元名称查重（仅在已添加单元时校验）
          const unitNames = {}
          units.forEach(u => {
            const un = (u.name || '').trim()
            if (!un) issues.push(`【${stage.title}·${nm || '未命名'}】存在未命名的排放单元`)
            else if (unitNames[un]) issues.push(`【${stage.title}·${nm}】排放单元「${un}」名称重复`)
            else unitNames[un] = true
          })
        })
      })
      if (!this.applicableCategoryCount()) {
        issues.push('当前清单没有任何排放源，至少需要保留一个适用的大类并录入排放源')
      }
      return issues
    },
  },
  mounted() {
    this.loadEnterpriseInfo()
    this.syncOrgStandardsFromBackend()
    this.$nextTick(() => this.initOrgBoundary())
    // 从工作台「新建核算」进入：直接开启阶段1（政策标准）
    // 从工作台点击任务卡片进入：继续该任务
    if (this.$route && this.$route.query && this.$route.query.task) {
      const tid = this.$route.query.task
      this._orgTaskInitPromise = (async () => {
        // 点击工作台卡片后，必须先等待后端任务列表加载完成再恢复任务。
        if (!this.taskList.some(t => t.id === tid)) {
          await this.loadTasksFromBackend()
        }
        const ok = this.continueTaskById(tid)
        const rest = Object.assign({}, this.$route.query)
        delete rest.task
        await this.$router.replace({ path: this.$route.path, query: rest }).catch(() => {})
        if (!ok) {
          this.$message.warning('任务不存在或已被删除')
          await this.$router.replace('/agent-center/apps/org-accounting')
        }
      })()
      const init = this._orgTaskInitPromise
      init.catch(e => {
        this.$message.error('任务加载失败：' + (e.message || '请检查后端服务'))
      }).finally(() => {
        if (this._orgTaskInitPromise === init) this._orgTaskInitPromise = null
      })
    }
    // 从工作台「新建核算」进入：先把任务落库，再显示阶段1（政策标准）。
    if (this.$route && this.$route.query && this.$route.query.new) {
      const q = Object.assign({}, this.$route.query)
      this._orgTaskInitPromise = (async () => {
        try { await this.loadTasksFromBackend() } catch (e) { this.taskList = [] }
        this.startNewTask()
        if (!q.start || !q.end) throw new Error('缺少核算时间范围')
        this.periodRange = [q.start, q.end]
        if (!(await this.commitTaskAtStage1())) throw new Error('缺少核算时间范围')
        const rest = Object.assign({}, q)
        delete rest.new
        delete rest.start
        delete rest.end
        rest.task = this.currentTaskId
        await this.$router.replace({ path: this.$route.path, query: rest }).catch(() => {})
      })()
      const init = this._orgTaskInitPromise
      init.catch(e => {
        this.$message.error('组织碳任务创建失败：' + (e.message || '请检查后端服务'))
      }).finally(() => {
        if (this._orgTaskInitPromise === init) this._orgTaskInitPromise = null
      })
    }

    // 加载用户偏好
    this.loadUserPreferences()
    // 从第二层跳转过来时，直接进入九阶段（跳过初始化对话）
    if (this.$route.query.direct === 'true') {
      this.startDirectNineStage()
      return
    }
    if (this.pageMode === 'task-active') {
      this.initChatFlow()
      this.scrollToBottom()
    }
  },
  updated() {
    // 防止无限循环：仅在阶段/Tab变化时初始化图表，不重复初始化已存在的图表实例
    if (this.currentStepIndex === 8 && !this._reportChartsInitDone) {
      this._reportChartsInitDone = true
      this.$nextTick(() => {
        this.initReportCharts()
      })
    }
    if (this.currentStepIndex === 7 && this.analysisActiveTab === 'uncertainty' && !this._analysisChartsInitDone) {
      this._analysisChartsInitDone = true
      this.$nextTick(() => {
        this.initAnalysisCharts()
      })
    }
  },
  beforeDestroy() {
    this.destroyReportCharts()
    this.destroyAnalysisCharts()
  }
}
