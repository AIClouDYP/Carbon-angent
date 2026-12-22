/**
 * 绿色工厂自评价智能体 - 核心 Mixin
 *
 * 负责：4阶段数据、任务管理、后端持久化、阶段切换
 */

import { attachDependencySnapshot } from '@/utils/scenarioDependencyService'
import { listAccountingTasks, createAccountingTask, updateAccountingTask, deleteAccountingTask, createReportArchive, confirmGreenFactoryPhaseOne } from '@/api/accounting'
import { listStandards } from '@/api/standards'
import { listEnterpriseEntities } from '@/api/resources'
import { readExcelTable, formatExcelSummary, isExcelFile } from '@/utils/importService'
import { computeIndicator } from '../../agent-center/data/formulaService'
import { unifyCollectModel, rowBaseValue, rowBaseUnit, isUnified } from '../../agent-center/data/collectUnitTool'
import { validateGreenFactoryData, validationIssueText, buildDataFingerprint } from './greenFactoryDataValidation'
import {
  PHASE_SCHEMA_VERSION,
  normalizePhaseDetails,
  migrateLegacyStepIndex,
  resolveStepIndex,
  buildTaskSnapshot,
  archiveIdForTask,
  buildArchivePayload,
  declarationLevelLabel
} from './greenFactoryTaskState'
import {
  PHASE_NAMES,
  buildWelcomeGuide,
  buildSourceSummary,
  buildPhaseBrief
} from './greenFactoryPhaseGuide'

const STORAGE_KEY = 'zcf_task_list'


// ===== 标准库（指标体系来源）=====
const STANDARD_LIBRARY = {
  'GB/T 36132-2025': {
    name: '绿色工厂评价通则',
    version: '2025',
    // 等级划分：GB/T 36132-2025 标准原文未规定分数等级，故不配置（界面不显示分级）
    // 如地方/行业细则另有分档要求，在此配置，例如：
    // evaluationLevels: [
    //   { min: 85, name: '优秀', color: '#52c41a', desc: '达到推荐水平' },
    //   { min: 70, name: '良好', color: '#0067FE', desc: '达到基本水平' },
    //   { min: 60, name: '合格', color: '#faad14', desc: '基本达标' },
    //   { min: 0,  name: '不合格', color: '#f56c6c', desc: '需重点改进' }
    // ],
    evaluationLevels: [],
    categories: [
      { name: '能源低碳化', weight: 30 },
      { name: '资源高效化', weight: 30 },
      { name: '生产洁净化', weight: 16 },
      { name: '产品绿色化', weight: 16 },
      { name: '用地集约化', weight: 8 }
    ],
    indicators: [
      { no: '1', name: '能源消耗强度', category: '能源低碳化', formulaId: 'F-ENERGY-INTENSITY', indicatorType: '逆向定量', weight: 8,
        leading: '行业先进水平或能耗限额1级', baseline: '行业平均水平或能耗限额2级',
        leadingSource: '《汽车整车制造业单位产品能源消耗限额》DB11/T 1080-2023（1级/2级）（演示数据，实际来自标准配置文件）',
        rule: '与行业先进水平或能耗限额1级对标赋分' },
      { no: '2', name: '碳排放强度', category: '能源低碳化', formulaId: 'F-CARBON-INTENSITY', indicatorType: '逆向定量', weight: 8,
        leading: '行业先进水平', baseline: '行业平均水平',
        leadingSource: '汽车行业碳排放强度先进值（行业协会统计年报）（演示数据，实际来自标准配置文件）',
        rule: '与行业先进水平对标赋分' },
      { no: '3', name: '可再生能源利用率', category: '能源低碳化', formulaId: 'F-RENEWABLE-RATE', indicatorType: '正向定量', weight: 8,
        leading: '行业先进水平', baseline: '行业平均水平',
        leadingSource: '绿色工厂评价细则·行业先进水平（演示数据，实际来自标准配置文件）',
        rule: '与行业先进水平对标赋分' },
      { no: '4', name: '能碳管理系统平台功能符合数量', category: '能源低碳化', formulaId: 'F-PLATFORM-COUNT', indicatorType: '正向定量', weight: 6,
        leading: '8', baseline: '0',
        leadingSource: 'GB/T 36132-2025 附录B（8 项业务功能）（演示数据，实际来自标准配置文件）',
        rule: '建成运行并按符合的业务功能数量赋分（共 12 项）' },
      { no: '5', name: '原材料消耗强度', category: '资源高效化', formulaId: 'F-MATERIAL-INTENSITY', indicatorType: '逆向定量', weight: 8,
        leading: '行业先进水平', baseline: '行业平均水平',
        leadingSource: '汽车行业原材料消耗先进值（行业协会统计）（演示数据，实际来自标准配置文件）',
        rule: '与行业先进水平对标赋分' },
      { no: '6', name: '取水强度', category: '资源高效化', formulaId: 'F-WATER-INTENSITY', indicatorType: '逆向定量', weight: 8,
        leading: '工业用水定额先进值', baseline: '工业用水定额通用值',
        leadingSource: '《汽车制造业用水定额》地方标准（先进值/通用值）（演示数据，实际来自标准配置文件）',
        rule: '与工业用水定额先进值对标赋分' },
      { no: '7', name: '工业用水重复利用率', category: '资源高效化', formulaId: 'F-WATER-REUSE', indicatorType: '正向定量', weight: 8,
        leading: '行业先进水平', baseline: '行业平均水平',
        leadingSource: '绿色工厂评价细则·行业先进水平（演示数据，实际来自标准配置文件）',
        rule: '与行业先进水平对标赋分' },
      { no: '8', name: '一般工业固体废物综合利用率', category: '资源高效化', formulaId: 'F-SOLID-WASTE', indicatorType: '正向定量', weight: 6,
        leading: '行业先进水平', baseline: '行业平均水平',
        leadingSource: '绿色工厂评价细则·行业先进水平（演示数据，实际来自标准配置文件）',
        rule: '与行业先进水平对标赋分' },
      { no: '9', name: '生产工艺和设备先进性', category: '生产洁净化', formulaId: 'F-PROCESS-ADVANCED', indicatorType: '正向定性', weight: 6,
        leading: '采用先进适用技术和设备', baseline: '—',
        leadingSource: '《国家工业节能技术装备推荐目录》（演示数据，实际来自标准配置文件）',
        rule: '提供证明并依据国家推荐目录、行业规范条件符合情况赋分' },
      { no: '10', name: '绿色低碳改造升级项目投资额占比', category: '生产洁净化', formulaId: 'F-INVEST-RATIO', indicatorType: '正向定量', weight: 4,
        leading: '行业先进水平', baseline: '行业平均水平',
        leadingSource: '绿色工厂评价细则·行业先进水平（演示数据，实际来自标准配置文件）',
        rule: '近3年投资额占3年总产值比例与行业先进水平对标赋分' },
      { no: '11', name: '主要污染物产生或排放强度', category: '生产洁净化', formulaId: 'F-POLLUTANT-INTENSITY', indicatorType: '逆向定量', weight: 6,
        leading: '行业先进水平', baseline: '行业平均水平',
        leadingSource: '《汽车整车制造业大气污染物排放标准》DB11/ 1228（演示数据，实际来自标准配置文件）',
        rule: '与行业先进水平对标赋分' },
      { no: '12', name: '绿色设计', category: '产品绿色化', formulaId: 'F-GREEN-DESIGN', indicatorType: '正向定性', weight: 8,
        leading: '开展产品绿色设计', baseline: '—',
        leadingSource: 'GB/T 24256 产品绿色设计（演示数据，实际来自标准配置文件）',
        rule: '依据 GB/T 24256 提供报告，说明环境因素识别与引入设计情况' },
      { no: '13', name: '产品碳足迹', category: '产品绿色化', formulaId: 'F-CARBON-FOOTPRINT', indicatorType: '正向定性', weight: 8,
        leading: '开展产品碳足迹量化', baseline: '—',
        leadingSource: 'GB/T 24067 产品碳足迹（演示数据，实际来自标准配置文件）',
        rule: '依据 GB/T 24067 提供报告，按 GB/T 4754 产品分类归类赋分' },
      { no: '14', name: '土地产出率', category: '用地集约化', formulaId: 'F-LAND-OUTPUT', indicatorType: '正向定量', weight: 8,
        leading: '行业先进水平', baseline: '行业平均水平',
        leadingSource: '地方工业用地控制指标（产出强度）（演示数据，实际来自标准配置文件）',
        rule: '与行业或地方先进水平对标赋分' }
    ]
  }
}

// ===== 核算公式库（计算公式来源）=====
const FORMULA_LIBRARY = {
  'F-ENERGY-INTENSITY': {
    name: '能源消耗强度',
    expression: 'E / P',
    variables: [
      { symbol: 'E', name: '综合能耗', unit: 'tce', type: 'energy' },
      { symbol: 'P', name: '产品产量', unit: '辆', type: 'product_output',
        alt: { name: '工业总产值', unit: '万元', type: 'output_value' } }
    ],
    resultUnit: 'tce/辆',
    altResultUnit: 'tce/万元',
    refs: ['GB/T 2589']
  },
  'F-CARBON-INTENSITY': {
    name: '碳排放强度',
    expression: 'Σ(Ai × Fi) / P',
    variables: [
      { symbol: 'Ai', name: '碳排放量', unit: 'tCO₂', type: 'emission' },
      { symbol: 'P', name: '产品产量', unit: '辆', type: 'product_output',
        alt: { name: '工业总产值', unit: '万元', type: 'output_value' } }
    ],
    resultUnit: 'tCO₂/辆',
    altResultUnit: 'tCO₂/万元',
    refs: ['GB/T 32150']
  },
  'F-RENEWABLE-RATE': {
    name: '可再生能源利用率',
    expression: 'Ere / E × 100%',
    variables: [
      { symbol: 'Ere', name: '可再生能源消耗量', unit: 'tce', type: 'renewable' },
      { symbol: 'E', name: '综合能耗', unit: 'tce', type: 'energy' }
    ],
    resultUnit: '%',
    refs: ['GB/T 36132-2025 附录B.5']
  },
  'F-PLATFORM-COUNT': {
    name: '能碳管理系统平台功能符合数量',
    expression: 'COUNT(符合项)',
    variables: [
      { symbol: 'F', name: '功能符合项', unit: '项', type: 'checklist' }
    ],
    resultUnit: '项',
    refs: ['GB/T 36132-2025 表C.1']
  },
  'F-MATERIAL-INTENSITY': {
    name: '原材料消耗强度',
    expression: 'M / P',
    variables: [
      { symbol: 'M', name: '原材料消耗量', unit: 't', type: 'material' },
      { symbol: 'P', name: '产品产量', unit: '辆', type: 'product_output',
        alt: { name: '工业总产值', unit: '万元', type: 'output_value' } }
    ],
    resultUnit: 't/辆',
    altResultUnit: 't/万元',
    refs: ['GB/T 36132-2025 附录B.6']
  },
  'F-WATER-INTENSITY': {
    name: '取水强度',
    expression: 'W / P',
    variables: [
      { symbol: 'W', name: '取水量', unit: 'm³', type: 'water' },
      { symbol: 'P', name: '产品产量', unit: '辆', type: 'product_output',
        alt: { name: '工业总产值', unit: '万元', type: 'output_value' } }
    ],
    resultUnit: 'm³/辆',
    altResultUnit: 'm³/万元',
    refs: ['GB/T 36132-2025 附录B.8']
  },
  'F-WATER-REUSE': {
    name: '工业用水重复利用率',
    expression: 'Vr / (Vr + V) × 100%',
    variables: [
      { symbol: 'Vr', name: '重复利用水量', unit: 'm³', type: 'water_reuse' },
      { symbol: 'V', name: '取水量', unit: 'm³', type: 'water' }
    ],
    resultUnit: '%',
    refs: ['GB/T 36132-2025 附录B.10']
  },
  'F-SOLID-WASTE': {
    name: '一般工业固体废物综合利用率',
    expression: 'Zr / (Z + Zw) × 100%',
    variables: [
      { symbol: 'Zr', name: '综合利用量', unit: 't', type: 'waste_reuse' },
      { symbol: 'Z', name: '产生量', unit: 't', type: 'waste' },
      { symbol: 'Zw', name: '往年贮存量', unit: 't', type: 'waste_stock' }
    ],
    resultUnit: '%',
    refs: ['GB/T 36132-2025 附录B.11']
  },
  'F-PROCESS-ADVANCED': {
    name: '生产工艺和设备先进性',
    expression: '定性判定',
    variables: [
      { symbol: 'T', name: '工艺装备核查', unit: '—', type: 'qualitative' }
    ],
    resultUnit: '—',
    refs: ['GB/T 36132-2025 表C.1']
  },
  'F-INVEST-RATIO': {
    name: '绿色低碳改造升级项目投资额占比',
    expression: 'I / V × 100%',
    variables: [
      { symbol: 'I', name: '近3年改造投资额', unit: '万元', type: 'investment' },
      { symbol: 'V', name: '近3年总产值', unit: '万元', type: 'output_value' }
    ],
    resultUnit: '%',
    refs: ['GB/T 36132-2025 表C.1']
  },
  'F-POLLUTANT-INTENSITY': {
    name: '主要污染物产生或排放强度',
    expression: 'Q / P',
    variables: [
      { symbol: 'Q', name: '污染物产生量', unit: 'kg', type: 'pollutant' },
      { symbol: 'P', name: '产品产量', unit: '辆', type: 'product_output',
        alt: { name: '工业总产值', unit: '万元', type: 'output_value' } }
    ],
    resultUnit: 'kg/辆',
    altResultUnit: 'kg/万元',
    refs: ['GB/T 36132-2025 表C.1']
  },
  'F-GREEN-DESIGN': {
    name: '绿色设计',
    expression: '定性判定',
    variables: [
      { symbol: 'G', name: '绿色设计开展情况', unit: '—', type: 'qualitative' }
    ],
    resultUnit: '—',
    refs: ['GB/T 24256']
  },
  'F-CARBON-FOOTPRINT': {
    name: '产品碳足迹',
    expression: '定性判定',
    variables: [
      { symbol: 'P', name: '碳足迹量化情况', unit: '—', type: 'qualitative' }
    ],
    resultUnit: '—',
    refs: ['GB/T 24067']
  },
  'F-LAND-OUTPUT': {
    name: '土地产出率',
    expression: 'V / S',
    variables: [
      { symbol: 'V', name: '工业总产值', unit: '万元', type: 'output_value' },
      { symbol: 'S', name: '用地面积', unit: 'm²', type: 'land' }
    ],
    resultUnit: '万元/m²',
    refs: ['GB/T 36132-2025 表C.1']
  }
}

// ===== 因子库（折标系数 / 排放因子 / 产污系数）=====
const FACTOR_LIBRARY = {
  'electricity_grid_tce': { name: '外购电力（折标）', value: '2.856', unit: 'tce/万kWh', category: 'energy', ref: 'GB/T 2589' },
  'electricity_grid_co2': { name: '外购电力（排放）', value: '5.366', unit: 'tCO₂/万kWh', category: 'carbon', ref: '全国电网平均' },
  'natural_gas_tce': { name: '天然气（折标）', value: '12.29', unit: 'tce/万m³', category: 'energy', ref: 'GB/T 2589' },
  'natural_gas_co2': { name: '天然气（排放）', value: '21.622', unit: 'tCO₂/万m³', category: 'carbon', ref: 'IPCC 缺省值' },
  'diesel_tce': { name: '柴油（折标）', value: '1.4571', unit: 'tce/t', category: 'energy', ref: 'GB/T 2589' },
  'diesel_co2': { name: '柴油（排放）', value: '3.096', unit: 'tCO₂/t', category: 'carbon', ref: 'IPCC 缺省值' }
}


export default {
  data() {
    return {
      // ===== 主题色 =====
      themeColor: '#0067FE',
      themeColorLight: 'rgba(0,103,254,0.08)',

      // ===== 阶段1 指标体系卡（可收缩，默认收起） =====
      indicatorSysExpanded: false,
      companyInfoExpanded: false, // 阶段1 企业信息默认收缩
      intensityBasis: 'product', // 强度指标口径：product（产品单位）/ output（产值）
      products: [
        { name: 'SU7', unit: '辆', metered: true, basis: 'product', auto: true },
        { name: 'YU7', unit: '辆', metered: false, basis: 'product', auto: true },
        { name: 'YU8', unit: '辆', metered: false, basis: 'product', auto: true }
      ],
      qualificationExpanded: false, // 自评资格默认收缩
      collectExpanded: {},         // 阶段2 指标分组展开状态
      categoryExpanded: {},       // 一级指标分组展开状态
      currentCollectIndicator: -1, // 当前聚焦指标
      currentCollectParam: '',     // 当前聚焦参数
    currentEvalIndicator: '',    // 当前聚焦的核算指标（阶段3）
      collectFocusIdx: 0,          // 下一项定位游标
      // ===== 阶段4 核算明细区（整体收缩，默认收起——核心看点是指标结果与评价） =====
      accDetailExpanded: false,
      // ===== 阶段4 证据链明细（整体收缩，默认收起——总览统计已并入标题） =====
      evidenceChainExpanded: false,

      // ===== 页面模式 =====
      pageMode: 'task-list', // 'task-list' | 'task-active'

      // ===== 输入与对话 =====
      inputText: '',
      tlInputText: '',
      isTyping: false,

      // ===== 快捷指令面板 =====
      showCmdPanel: false,

      // ===== 4 阶段定义 =====
      phases: [
        { key: 'STANDARD_ADAPT', name: '标准规则适配', icon: 'el-icon-reading', desc: '评价标准·产品信息·企业信息·自评资格', libraries: ['政策标准库', '组织资源库', '佐证材料库'] },
        { key: 'DATA_COLLECTION', name: '数据收集与校验', icon: 'el-icon-s-data', desc: '活动数据收集·因子匹配·质量校验', libraries: ['统一数据底座', '排放因子库', '佐证材料库'] },
        { key: 'EVALUATION', name: '指标核算与评价', icon: 'el-icon-cpu', desc: '核算·核心指标评价', libraries: ['政策标准库', '核算公式库'] },
        { key: 'MATERIAL_REPORT', name: '材料编制与数据溯源', icon: 'el-icon-document', desc: '自评表编制·证据链·材料归档', libraries: ['佐证材料库', '报告与方案库'] }
      ],

      // ===== 当前任务 =====
      currentStepIndex: 0,
      maxStepIndex: 0, // 当前任务最高到达阶段（回看保护：currentStepIndex < maxStepIndex 时为回看模式，隐藏确认栏）
      currentTaskId: null,
      currentFactoryName: '',
      currentDeclarationLevel: '',
      currentEligibilityDecision: null,
      currentEnterprise: null,
      currentFactoryId: '',

      // ===== 任务列表 =====
      taskList: [],

      // ===== 历史对话 =====
      showHistorySidebar: false,
      conversationHistory: [],
      currentConversationId: null,

      // ===== 新手引导 =====
      showOnboarding: false,
      onboardingStep: 0,
      onboardingSteps: [
        {
          icon: 'el-icon-s-home',
          title: '欢迎使用绿色工厂自评价智能体',
          text: '这里是绿色工厂自评价工作空间。基于绿色工厂评价标准，为您提供4阶段智能自评辅助服务，涵盖标准规则适配、数据收集与校验、指标核算与评价、材料编制与数据溯源全流程。',
          features: [
            { icon: 'el-icon-reading', title: '4阶段流程', desc: '标准适配→数据收集→核算评价→溯源归档', color: '#0067FE' },
            { icon: 'el-icon-s-data', title: '五化指标', desc: '能源低碳化·资源高效化·生产洁净化·产品绿色化·用地集约化', color: '#0067FE' },
            { icon: 'el-icon-share', title: '9个基础库', desc: '标准/资源/模板/底座/因子/公式/大纲模板/材料/建设方案全支撑', color: '#ED7B2F' }
          ],
          tip: '首次使用建议依次浏览全部引导内容，约需1分钟。',
          iconStyle: {}
        },
        {
          icon: 'el-icon-chat-dot-round',
          title: '智能对话区',
          text: '页面中间为对话区，直接向小易提问或下达指令。输入企业名称即可开始自评，小易会引导您完成4阶段流程。',
          features: [
            { icon: 'el-icon-video-play', title: '快速开始', desc: '输入企业名称即可创建自评项目', color: '#0067FE' },
            { icon: 'el-icon-magic-stick', title: '智能问答', desc: '「指标分类」「基础库」「溯源链」即问即答', color: '#0067FE' },
            { icon: 'el-icon-s-opportunity', title: '快捷指令', desc: '点击灯泡图标呼出常用指令面板', color: '#ED7B2F' }
          ],
          tip: '试试输入"小米汽车"开始一个自评项目。',
          iconStyle: {}
        },
        {
          icon: 'el-icon-chat-line-square',
          title: '历史对话栏',
          text: '页面左侧为历史对话栏（默认收缩），点击可展开查看历史对话记录，支持切换和删除对话。',
          features: [
            { icon: 'el-icon-folder-opened', title: '对话记录', desc: '自动保存每次对话，按时间倒序排列', color: '#0067FE' },
            { icon: 'el-icon-switch-button', title: '快速切换', desc: '点击历史对话即可恢复上下文', color: '#0067FE' },
            { icon: 'el-icon-d-arrow-left', title: '可收缩', desc: '点击边条可展开/收缩历史栏', color: '#909399' }
          ],
          tip: '默认收缩为窄条，点击展开后宽度200px。',
          iconStyle: {}
        },
        {
          icon: 'el-icon-folder-opened',
          title: '自评项目列表',
          text: '页面右侧为自评项目列表，展示所有已创建的绿色工厂自评项目。点击项目卡片即可进入4阶段自评辅助流程。',
          features: [
            { icon: 'el-icon-aim', title: '进度跟踪', desc: '实时显示每个项目的当前阶段和进度', color: '#0067FE' },
            { icon: 'el-icon-right', title: '一键进入', desc: '点击卡片即可继续推进自评流程', color: '#0067FE' },
            { icon: 'el-icon-delete', title: '项目管理', desc: '支持删除已完成的自评项目', color: '#F56C6C' }
          ],
          tip: '进入项目后，右侧将切换为4阶段任务进度面板。',
          iconStyle: {}
        },
        {
          icon: 'el-icon-set-up',
          title: '4阶段任务进度',
          text: '进入具体自评项目后，右侧展示4阶段任务进度面板。每个阶段显示当前状态（进行中/已完成）、进度条和关联基础库。输入"下一步"即可推进流程。',
          features: [
            { icon: 'el-icon-reading', title: '阶段1·标准适配', desc: '加载标准·信息带出·资格核验·材料匹配', color: '#0067FE' },
            { icon: 'el-icon-s-data', title: '阶段2·数据收集', desc: '活动数据收集·因子匹配·质量校验', color: '#0067FE' },
            { icon: 'el-icon-document', title: '阶段4·材料编制与数据溯源', desc: '自评表编制·证据链·材料归档', color: '#ED7B2F' }
          ],
          tip: '点击已完成阶段可回看，输入"查看进度"查询当前状态。',
          iconStyle: {}
        }
      ],

      // ===== 9 个基础库 =====
      libraries: [
        { name: '政策标准库', stages: [0, 1, 3], icon: 'el-icon-reading', desc: '标准/条款/指标体系/核心指标两级要求' },
        { name: '组织资源库', stages: [0, 1], icon: 'el-icon-s-grid', desc: '企业基本信息·排放源/用能设备' },
        { name: '组织模板库', stages: [1], icon: 'el-icon-files', desc: '已确认核算模型，可引用微调' },
        { name: '统一数据底座', stages: [2], icon: 'el-icon-s-data', desc: '自动采集活动数据（外部模块提供，不在本平台建设范围）' },
        { name: '排放因子库', stages: [2], icon: 'el-icon-connection', desc: '因子匹配' },
        { name: '核算公式库', stages: [3], icon: 'el-icon-cpu', desc: '参数管理·公式管理' },
        { name: '评价模板库', stages: [5], icon: 'el-icon-document', desc: '绿色工厂评价指标自评表模板·证明材料目录模板' },
        { name: '佐证材料库', stages: [0, 2, 5], icon: 'el-icon-folder-opened', desc: '原始支撑材料·资格证明/凭证/检测报告/证书' },
        { name: '报告与方案库', stages: [5], icon: 'el-icon-tickets', desc: '评价报告定稿归档（评价报告+证明材料目录），供查阅/导出/专家评审' }
      ],

      // ===== 评价场景模式（改善中 / 已达标巩固提升，方案附件2填写说明三 + ZCF8） =====
      scenarioMode: 'improve', // 'improve' | 'consolidate'
      // 改善中场景的初始快照（首次切换到巩固提升前保存，便于恢复）
      improveScenario: null,
      // 巩固提升场景数据（核心指标已全部达到目标要求的企业）
      consolidateScenario: {
        goals: {
          startYear: 2026,
          endYear: 2028,
          basis: '推荐依据：核心指标已达目标要求，按巩固提升要求设定（政策填写说明三）；非核心指标由企业自主设定建设目标（AI推荐参考值）；建设期不晚于2030年（通知二（三））；年度目标保持并持续改善，期满不低于当前达标水平',
          rows: [
            { name: '容积率', core: true, unit: '/', current: '1.35', finalTarget: '≥1.5', finalGoal: '1.50', mids: ['1.40', '1.45'] },
            { name: '单位用地面积产值', core: true, unit: '万元/亩', current: '520', finalTarget: '≥500', finalGoal: '560', mids: ['535', '548'] },
            { name: '建筑密度', core: false, unit: '%', current: '42', finalTarget: '≥40', finalGoal: '43', mids: ['42.5', '43'] },
            { name: '绿色物料使用率', core: true, unit: '%', current: '68', finalTarget: '≥80', finalGoal: '82', mids: ['73', '78'] },
            { name: '有毒有害物质替代率', core: false, unit: '%', current: '85', finalTarget: '≥95', finalGoal: '92', mids: ['88', '90'] },
            { name: '可回收材料使用率', core: false, unit: '%', current: '52', finalTarget: '≥60', finalGoal: '58', mids: ['54', '56'] },
            { name: '单位产品污染物产生量', core: true, unit: 'kg/件', current: '0.82', finalTarget: '≤0.8', finalGoal: '0.78', mids: ['0.80', '0.79'] },
            { name: '清洁生产审核', core: false, unit: '/', current: '已通过', finalTarget: '通过', finalGoal: '保持', mids: ['保持', '保持'] },
            { name: '工艺装备水平', core: false, unit: '/', current: '国内先进', finalTarget: '国际先进', finalGoal: '国际先进', mids: ['国内先进', '国内先进'] },
            { name: '一般固废综合利用率', core: true, unit: '%', current: '92', finalTarget: '≥95', finalGoal: '96', mids: ['93', '95'] },
            { name: '工业用水重复利用率', core: false, unit: '%', current: '88', finalTarget: '≥90', finalGoal: '91', mids: ['89', '90'] },
            { name: '余热余压利用', core: false, unit: '项', integer: true, current: '3', finalTarget: '—', finalGoal: '5', mids: ['4', '5'] },
            { name: '单位产品综合能耗', core: true, unit: 'tce/件', current: '0.086', finalTarget: '≤0.09', finalGoal: '0.085', mids: ['0.087', '0.086'] },
            { name: '可再生能源使用率', core: true, unit: '%', current: '28', finalTarget: '≥40', finalGoal: '42', mids: ['33', '38'] },
            { name: '碳排放强度', core: true, unit: 'tCO₂/万元', current: '1.32', finalTarget: '≤1.0', finalGoal: '0.95', mids: ['1.15', '1.05'] },
            { name: '能源管理体系', core: false, unit: '/', current: '已认证', finalTarget: '认证', finalGoal: '保持', mids: ['保持', '保持'] }
          ]
        },
        gaps: [],
        measures: [
          { name: '扩大分布式光伏建设规模', direction: '新能源建设', reason: '巩固非化石能源消费占比，规避能源结构波动回退风险', calcType: 'power',
            params: [{ key: 'capacity', label: '装机容量', unit: 'MWp', value: 6.5 }, { key: 'hours', label: '年等效利用小时数', unit: 'h', value: 1100 }], factor: { label: '电网排放因子', value: 0.581, unit: 'tCO₂/MWh' }, targetIndicator: '非化石能源消费占比' },
          { name: '扩大绿电直连规模', direction: '绿电购买', reason: '通过绿电直连稳定绿电供应，巩固非化石能源消费占比', calcType: 'energy',
            params: [{ key: 'energy', label: '绿电电量', unit: '万kWh', value: 1800 }], factor: { label: '电网排放因子', value: 0.581, unit: 'tCO₂/MWh' }, targetIndicator: '非化石能源消费占比' },
          { name: '余能回收利用', direction: '余能利用', reason: '回收工艺余热余压用于厂区供暖、工艺预热或发电，提升系统整体能效',

            subTypeOptions: [

              { value: 'heat', label: '余热回收（供热）', calcType: 'heat', unit: 'GJ', defaultValue: 12000, factor: { label: '热力排放因子', value: 0.11, unit: 'tCO₂/GJ' } },

              { value: 'power', label: '余压发电', calcType: 'energy', unit: '万kWh', defaultValue: 800, factor: { label: '电网排放因子', value: 0.581, unit: 'tCO₂/MWh' } },

              { value: 'gas', label: '可燃废气回收', calcType: 'heat', unit: 'GJ', defaultValue: 9000, factor: { label: '热力排放因子', value: 0.11, unit: 'tCO₂/GJ' } },

              { value: 'cold', label: '余冷回收', calcType: 'heat', unit: 'GJ', defaultValue: 6000, factor: { label: '热力排放因子', value: 0.11, unit: 'tCO₂/GJ' } }

            ],

            recoveries: [

              { subType: 'heat', amount: 12000, factorValue: 0.11 },

              { subType: 'power', amount: 800, factorValue: 0.581 }

            ],

            targetIndicator: '单位能耗碳排放' },
          { name: '高效节能装备替换与能效再提升', direction: '设备升级改造', reason: '以一级能效装备替换老旧设备，巩固单位能耗碳排放水平', calcType: 'energy',
            params: [{ key: 'energy', label: '年节电量', unit: '万kWh', value: 420 }], factor: { label: '电网排放因子', value: 0.581, unit: 'tCO₂/MWh' }, targetIndicator: '单位工业增加值能耗' },
          { name: '绿电绿证与碳信用抵销', direction: '碳抵消', reason: '对难以避免的剩余排放实施抵销，巩固绿色工厂建设成效', calcType: 'offset',
            params: [{ key: 'amount', label: '年抵销量', unit: 'tCO₂e', value: 1800 }], factor: { label: '抵销系数', value: 1, unit: 'tCO₂e/tCO₂e' }, targetIndicator: '单位能耗碳排放' }
        ],
        diagnosis: '核心指标已全部达到目标要求，按巩固提升要求持续改善建设成效（政策填写说明三）'
      },

      // ===== 评价主体类型（方案支持制造型企业 + 零碳算力设施两类，创建任务时确定） =====
      applicantType: 'manufacturing', // 'manufacturing' | 'computing'
      // 评价年度（R040201 衍生设计：被评价的核算年度，创建任务时确定，默认当前年-1）
      baselineYear: new Date().getFullYear() - 1,
      // 新建任务对话框状态（评价年度由评价依据带出，不可选）
      showNewTaskDialog: false,
      newTaskForm: { factoryName: '', planId: 'plan-2025', scene: 'manufacturing', baselineYear: '', declarationLevel: '' },
      declarationLevelOptions: [
        { value: 'municipal', label: '市级' },
        { value: 'provincial', label: '省级' },
        { value: 'national', label: '国家级' }
      ],
      enterpriseLoading: false,
      currentPlanLabel: '《绿色工厂评价通则》（GB/T 36132-2025）',
      currentPlanId: 'plan-2025',
      // 评价依据版本（来源：政策标准库；依据更新后入库新版本，新建任务时可选新版，评价年度/标准/资格条件整体切换）
      planVersions: [
        {
          id: 'plan-2025',
          label: '《绿色工厂评价通则》（GB/T 36132-2025）',
          baselineYear: '2025',
          standard: '《绿色工厂评价通则》（GB/T 36132-2025）',
        standardCode: 'GB/T 36132-2025',
        standardVersion: '2025',
        sceneOptions: [{ key: 'manufacturing', label: '制造型企业' }]
        }
      ],

      // ===== 算力设施完整案例数据（绿算智算中心，制造型快照用于恢复） =====
      manufacturingSnapshot: null,
      computingPhaseDetails: {
        0: {
          standard: {
            name: '绿色工厂评价通则（GB/T 36132-2025）',
            code: '附件1（试行）',
            categories: [
              { name: '能源低碳化', count: 4, indicators: '单位产品综合能耗·可再生能源使用率·碳排放强度·能源管理体系' },
              { name: '资源高效化', count: 4, indicators: '一般固废综合利用率·工业用水重复利用率·余热余压利用·资源产出率' },
              { name: '生产洁净化', count: 3, indicators: '单位产品污染物产生量·清洁生产审核·工艺装备水平' },
              { name: '产品绿色化', count: 4, indicators: '绿色设计产品占比·绿色物料使用率·产品可回收利用率·产品碳足迹' },
              { name: '用地集约化', count: 3, indicators: '容积率·单位用地面积产值·建筑密度' }
            ],
            applicability: [
              { name: '非化石能源电力消费物理认定量占比', rule: '算力设施不设定基本要求（仅按目标要求 ≥35% 判定）' },
              { name: '单位工业增加值能耗', rule: '不适用于算力设施' },
              { name: '碳清除率', rule: '仅适用于存在直接排放的单位' }
            ]
          },
          qualification: {
            baseInfo: [
              { label: '单位名称', value: '绿算智算中心（算力设施）', source: '自动带出' },
              { label: '单位地址', value: '贵州省贵安新区算力大道 88 号', source: '自动带出' },
              { label: '所属行业', value: '算力设施', source: '自动带出', type: 'select', options: ['汽车', '锂电池', '光伏', '电子电器', '轻工', '机械', '纺织', '有色金属', '钢铁', '建材', '石化化工', '其他制造业', '算力设施'] },
              { label: '单位性质', value: '国有', source: '自动带出', type: 'select', options: ['国有', '集体', '民营', '中外合资', '港澳台', '外商独资'] },
              { label: '统一社会信用代码', value: '91520100MA0YYYYYYY', source: '自动带出' },
              { label: '法定代表人', value: '王强', source: '自动带出' },
              { label: '评价工作联系部门', value: '基础设施运维部', placeholder: '如：能源管理部', source: '当前用户带入' },
              { label: '联系人', value: '李工', placeholder: '如：李工', source: '当前用户带入' },
              { label: '联系电话', value: '0851-8888-6666', placeholder: '手机/座机', source: '当前用户带入' },
              { label: '电子邮箱', value: 'li.gong@greencompute.cn', placeholder: 'name@company.com', source: '当前用户带入' }
            ],
            autoChecks: [
              { condition: '独立法人资格', blocking: true, current: '是', type: 'yesno', options: ['是', '否'], passValue: '是', source: '组织资源库', proofId: 'pm-license', proofStatus: 'matched' },
              { condition: '算力设施产权清晰 · 物理边界明确完整', blocking: true, current: '是', type: 'yesno', options: ['是', '否'], passValue: '是', source: '组织资源库 · 产权证明', proofId: 'pm-license', proofStatus: 'matched' },
              { condition: '拥有独立供配电和制冷系统', blocking: true, current: '是', type: 'yesno', options: ['是', '否'], passValue: '是', source: '组织资源库 · 设施图纸', proofId: 'pm-ems-shot', proofStatus: 'pending' },
              { condition: '规模 ≥3000 个标准机架（智算中心不适用）', blocking: true, current: 4500, unit: '个', type: 'number', threshold: 3000, source: '组织资源库 · 机架清单', proofId: 'pm-audit', proofStatus: 'matched' },
              { condition: '电能利用效率达 GB 40879 2级及以上', blocking: true, current: 1.25, unit: 'PUE', type: 'number', threshold: 1.3, source: '自动采集 · 电能利用效率', proofId: 'pm-energy-report', proofStatus: 'matched' },
              { condition: '已入选国家绿色算力设施名单', blocking: true, current: '是', type: 'yesno', options: ['是', '否'], passValue: '是', source: '组织资源库', proofId: 'pm-gf-list', proofStatus: 'matched' }
            ],
            manualChecks: [
              { condition: '近三年无较大及以上安全/质量/环境污染事故', current: '无此情况', type: 'yesno', options: ['无此情况', '存在此情况'], passValue: '无此情况', source: '企业填报', policyRef: '《指导意见》二（三）负面清单', checkSource: '信用中国（行政处罚公示）', checkUrl: 'https://www.creditchina.gov.cn/', checkType: 'manual', proofId: 'pm-compliance', proofStatus: 'pending' },
              { condition: '无垄断行为（反垄断法）', current: '无此情况', type: 'yesno', options: ['无此情况', '存在此情况'], passValue: '无此情况', source: '企业填报', policyRef: '《指导意见》二（三）负面清单', checkSource: '市场监管总局（反垄断处罚公示）', checkUrl: 'https://www.samr.gov.cn/', checkType: 'manual', proofId: 'pm-commitment', proofStatus: 'matched' },
              { condition: '未被国务院督查发现严重问题', current: '无此情况', type: 'yesno', options: ['无此情况', '存在此情况'], passValue: '无此情况', source: '企业填报', policyRef: '《指导意见》二（三）负面清单', checkSource: '中国政府网（国务院督查通报）', checkUrl: 'https://www.gov.cn/', checkType: 'manual', proofId: 'pm-commitment', proofStatus: 'matched' },
              { condition: '未列入工业节能监察整改未完成名单', current: '无此情况', type: 'yesno', options: ['无此情况', '存在此情况'], passValue: '无此情况', source: '企业填报', policyRef: '《指导意见》二（三）负面清单', checkSource: '工信部（工业节能监察通报）', checkUrl: 'https://www.miit.gov.cn/', checkType: 'manual', proofId: 'pm-ee-inspect', proofStatus: 'pending' },
              { condition: '未列入电信业务经营不良/失信名单', current: '无此情况', type: 'yesno', options: ['无此情况', '存在此情况'], passValue: '无此情况', source: '企业填报', policyRef: '《指导意见》二（三）负面清单', checkSource: '工信部电信业务综合管理信息系统（不良名单）', checkUrl: 'https://dxzhgl.miit.gov.cn/', checkType: 'manual', proofId: 'pm-telecom', proofStatus: 'pending' },
              { condition: '无较重大以上行政处罚', current: '无此情况', type: 'yesno', options: ['无此情况', '存在此情况'], passValue: '无此情况', source: '企业填报', policyRef: '《指导意见》二（三）负面清单', checkSource: '信用中国 / 国家企业信用信息公示系统', checkUrl: 'https://www.creditchina.gov.cn/', checkType: 'manual', proofId: 'pm-credit-cn', proofStatus: 'pending' },
              { condition: '非失信被执行人', current: '无此情况', type: 'yesno', options: ['无此情况', '存在此情况'], passValue: '无此情况', source: '企业填报', policyRef: '《指导意见》二（三）负面清单', checkSource: '中国执行信息公开网（失信被执行人）', checkUrl: 'http://zxgk.court.gov.cn/', checkType: 'manual', proofId: 'pm-executive', proofStatus: 'pending' },
              { condition: '无权属纠纷生效法律责任认定', current: '无此情况', type: 'yesno', options: ['无此情况', '存在此情况'], passValue: '无此情况', source: '企业填报', policyRef: '《指导意见》二（三）负面清单', checkSource: '中国裁判文书网', checkUrl: 'https://wenshu.court.gov.cn/', checkType: 'manual', proofId: 'pm-commitment', proofStatus: 'matched' }
            ],
            proofPool: {
              'pm-license': { name: '营业执照副本', category: '资质类（长期有效）' },
              'pm-audit': { name: '机架清单 · 产权证明', category: '资质类（长期有效）' },
              'pm-gf-list': { name: '国家绿色算力设施名单公示文件', category: '资质类（长期有效）' },
              'pm-ems-shot': { name: '独立供配电制冷系统图纸', category: '技术文件类' },
              'pm-energy-report': { name: 'PUE 电能利用效率检测报告', category: '期间凭证类（检测年度）' },
              'pm-benchmark': { name: '能效对标测算说明', category: '技术文件类' },
              'pm-compliance': { name: '安全/质量/环保合规证明（2023-2025）', category: '资质类（长期有效）' },
              'pm-commitment': { name: '法定代表人承诺书', category: '资质类（长期有效）' },
              'pm-ee-inspect': { name: '节能监察结果公示查询截图', category: '技术文件类' },
              'pm-telecom': { name: '电信业务经营许可/不适用说明', category: '资质类（长期有效）' },
              'pm-credit-cn': { name: '信用中国行政处罚查询截图' },
              'pm-executive': { name: '中国执行信息公开网查询截图' }
            }
          }
        },
        1: {
          indicatorModels: [
            {
              name: '单位能耗碳排放',
              formula: 'I = C ÷ E₁；C = C购入电 + C备用柴油 − C输出电（算力设施以购入电力为主要排放源）',
              subModules: [
                { symbol: 'C购入电', itemLabel: '排放源', name: '购入电力排放', outputLabel: '排放量', unit: 'tCO₂',
                  sourceOptions: ['电能量交易非化石能源电力', '绿证交易认定电力', '省内非化石能源分摊电力', '其他电网电力'],
                  sources: ['其他电网电力'] },
                { symbol: 'C备用柴油', itemLabel: '排放源', name: '备用柴油发电排放', outputLabel: '排放量', unit: 'tCO₂',
                  sourceOptions: ['备用柴油发电机'],
                  sources: ['备用柴油发电机'] },
                { symbol: 'C输出电', itemLabel: '抵减项', name: '输出电力抵减', outputLabel: '抵减量', unit: 'tCO₂',
                  sourceOptions: ['余热发电上网', '自备电厂上网电量'],
                  sources: [] },
                { symbol: 'E₁', itemLabel: '能源品种', name: 'E₁综合能源消费量', outputLabel: '折标量', unit: 'tce', derived: true,
                  sources: ['外购电力', '光伏自发自用', '绿电直连', '柴油'] }
              ]
            },
            {
              name: '非化石能源消费占比',
              formula: 'r = R ÷ E₂；E非化石能源电力 = E物理 + E电能量 + E绿证 + E分摊（折标 tce）',
              subModules: [
                { symbol: 'E物理', itemLabel: '电力来源', name: '非化石能源电力物理认定量', outputLabel: '认定电量', unit: 'tce',
                  sourceOptions: ['光伏自发自用', '绿电直连', '源网荷储一体化自用'],
                  sources: ['光伏自发自用', '绿电直连'] },
                { symbol: 'E绿证', itemLabel: '电力来源', name: '绿证交易认定量', outputLabel: '认定量', unit: 'tce', derived: true, note: '派生自购入电力排放源 · ≤下网电量50%',
                  sources: [] },
                { symbol: 'E₂', itemLabel: '能源品种', name: 'E₂综合能源消费量', outputLabel: '折标量', unit: 'tce', derived: true, note: '不含原料用能',
                  sources: ['外购电力', '光伏自发自用', '绿电直连', '柴油'] }
              ]
            },
            {
              name: '非化石能源电力消费物理认定量占比',
              formula: 'z = Ez ÷ Q；Ez 不含绿证 / 电能量交易 / 省内分摊',
              subModules: [
                { symbol: 'Ez', itemLabel: '电力来源', name: '非化石能源电力物理认定量', outputLabel: '认定电量', unit: '万kWh', derived: true, note: '同 1.2 E物理',
                  sources: ['光伏自发自用', '绿电直连'] },
                { symbol: 'Q', itemLabel: '购电来源', name: '总用电量', outputLabel: '用电量', unit: '万kWh', derived: true, note: '派生自购入电力排放源 + 物理认定来源',
                  sources: ['其他电网电力', '光伏自发自用', '绿电直连'] }
              ]
            }
          ],
          // 材料识别 · 自动建模（Excel 读取真实表头；PDF/图片仅登记）
          materialHints: [
            { name: '电力采购合同（分电源）', cmd: '电力合同', formats: 'Excel / PDF', generates: '购入电力排放源 · 购电来源清单', target: 'C购入电 / Q' },
            { name: 'PUE 电能利用效率检测报告', cmd: 'PUE报告', formats: 'Excel / PDF', generates: '能效达标情况（GB40879 2级）', target: '资格 · 电能利用效率' },
            { name: '光伏 / 绿电直连消纳凭证', cmd: '绿电凭证', formats: 'PDF / Excel', generates: '非化石能源电力物理认定量来源', target: 'E物理 / Ez' }
          ]
        },
        2: {
          // 算力设施采集清单（按核算模型分组：指标 → 构成子模块 → 输入项）
          collectModel: [
            {
              indicator: '单位能耗碳排放',
              subs: [
                {
                  symbol: 'C购入电', name: '购入电力排放', itemLabel: '电力来源',
                  rows: [
                    { item: '其他电网电力',
                      data: { value: '8000', unit: '万kWh', source: '自动采集 · 智能电表' },
                      factor: { value: '0.5366', unit: 'tCO₂/MWh', source: '因子库 · 全国平均' } }
                  ]
                },
                {
                  symbol: 'C备用柴油', name: '备用柴油发电排放', itemLabel: '排放源',
                  rows: [
                    { item: '备用柴油发电机',
                      data: { value: '100', unit: '吨', source: '自动采集 · 加油记录' },
                      factor: { value: '3.096', unit: 'tCO₂/t', source: '因子库 · 缺省值' } }
                  ]
                },
                {
                  symbol: 'E₁', name: 'E₁ 综合能源消费量', itemLabel: '能源品种 · 折标',
                  rows: [
                    { item: '外购电力折标',
                      data: { value: '8000', unit: '万kWh', source: '自动采集 · 智能电表' },
                      factor: { value: '0.2856', unit: 'kgce/kWh', source: '公式库 · 折标系数' } },
                    { item: '光伏自发自用折标',
                      data: { value: '500', unit: '万kWh', source: '自动采集 · 光伏逆变器' },
                      factor: { value: '0.2856', unit: 'kgce/kWh', source: '公式库 · 折标系数' } },
                    { item: '绿电直连折标',
                      data: { value: '3500', unit: '万kWh', source: '自动采集 · 物理消纳凭证 #GR-2025-0512' },
                      factor: { value: '0.2856', unit: 'kgce/kWh', source: '公式库 · 折标系数' } },
                    { item: '柴油折标',
                      data: { value: '100', unit: '吨', source: '自动采集 · 加油记录' },
                      factor: { value: '1.4571', unit: 'tce/t', source: '公式库 · 折标系数' } }
                  ]
                }
              ]
            },
            {
              indicator: '非化石能源消费占比',
              subs: [
                {
                  symbol: 'E物理', name: '非化石能源电力物理认定量', itemLabel: '电力来源',
                  rows: [
                    { item: '光伏自发自用',
                      data: { value: '500', unit: '万kWh', source: '自动采集 · 光伏逆变器采集' },
                      factor: { value: '0', unit: 'tCO₂', source: '物理认定（折标计入非化石能源消费）' } },
                    { item: '绿电直连',
                      data: { value: '3500', unit: '万kWh', source: '自动采集 · 物理消纳凭证 #GR-2025-0512' },
                      factor: { value: '0', unit: 'tCO₂', source: '物理认定（折标计入非化石能源消费）' } }
                  ]
                }
              ]
            },
            {
              indicator: '非化石能源电力消费物理认定量占比',
              subs: [
                {
                  symbol: 'Ez / Q', name: '物理认定电量与总用电量', itemLabel: '构成项',
                  rows: [
                    { item: '非化石能源电力物理认定量 Ez',
                      data: { value: '4,000', unit: '万kWh', source: '光伏 500 + 绿电直连 3,500' },
                      factor: null },
                    { item: '总用电量 Q',
                      data: { value: '12,000', unit: '万kWh', source: '其他电网 8,000 + 光伏 500 + 绿电 3,500' },
                      factor: null }
                  ]
                }
              ]
            },
            {
              indicator: '填报指标（结果值直接填报）',
              subs: [
                {
                  symbol: '填报', name: '无计算公式，逐项核查后填报结果值（说明来源 / 上传材料）；披露类指标依据证明材料校验判定', itemLabel: '填报指标', fillMode: true,
                  rows: [
                    { item: '零碳供应链管理措施符合项数',
                      data: { value: '3', unit: '项', source: '供应链管理台账' },
                      factor: null },
                    { item: '能碳管理中心功能符合项数',
                      data: { value: '11', unit: '项', source: '能碳管理中心功能核查表（共 13 项功能要求）' },
                      factor: null },
                    { item: '碳排放信息披露透明度与质量', judge: true,
                      data: { value: '可测量·可报告·可核查', unit: '', source: '碳排放信息披露报告 2025 · 校验判定：披露完整、口径清晰' },
                      factor: null }
                  ]
                }
              ]
            }
          ],
          uploadedFiles: [],
          // 算力设施待补充/待确认清单
          validationItems: [
            { id: 'v1', name: '外购电力（2025年Q4电量）', stage: '活动数据', status: 'missing', statusLabel: '缺失',
              label: '统一数据底座 2025年10-12月智能电表电量缺失，影响 C购入电 与 E₁ 计算', hint: '电费结算单 / 智能电表导出', value: '2000', unit: '万kWh', modelRef: 'C购入电 · 其他电网电力',
              recommendBasis: '按前三季度自动采集抄表均值推算（全年其他电网电力 8,000 万kWh，Q4 ≈ 2,000 万kWh）' },
            { id: 'v2', name: '电能利用效率 PUE', stage: '填报参数', status: 'pending', statusLabel: '口径待确认',
              label: 'PUE 检测值 1.25 与 GB40879 2级（≤1.3）达标，请确认统计口径', hint: 'PUE 电能利用效率检测报告', value: '1.25', unit: 'PUE', modelRef: '算力设施资格 · 电能利用效率' },
            { id: 'v3', name: '零碳供应链管理措施符合项数', stage: '填报指标', status: 'missing', statusLabel: '待填报',
              label: '对照零碳供应链管理措施清单逐项核查后填报结果值', hint: '供应链管理台账', value: '3', unit: '项', modelRef: '零碳供应链管理措施符合项数',
              recommendBasis: '对照措施清单核查，已匹配 3 项符合措施' },
            { id: 'v4', name: '能碳管理中心功能符合项数', stage: '填报指标', status: 'missing', statusLabel: '待填报',
              label: '对照能碳管理中心 13 项功能要求逐项核查，填报符合项数', hint: '能碳管理中心功能核查表', value: '11', unit: '项', modelRef: '能碳管理中心功能符合项数',
              recommendBasis: '对照 13 项功能要求核查，已符合 11 项' },
            { id: 'v5', name: '碳排放信息披露透明度与质量', stage: '填报指标', status: 'missing', statusLabel: '待填报',
              label: '披露类定性指标，依据证明材料校验判定', hint: '碳排放信息披露报告 2025', value: '可测量·可报告·可核查', unit: '', modelRef: '碳排放信息披露透明度与质量',
              recommendBasis: '依据披露报告校验判定「可测量·可报告·可核查」' }
          ]
        },
        3: {
          indicators: [
            { name: '单位能耗碳排放', value: '1.26 tCO₂/tce', basic: '≤1.8', target: '≤0.2', status: 'improving' },
            { name: '非化石能源消费占比', value: '33.2%', basic: '≥30%', target: '≥95%', status: 'improving' },
            { name: '非化石能源电力消费物理认定量占比', value: '33.3%', basic: '—', target: '≥35%', status: 'improving' },
            { name: '单位工业增加值能耗', value: '—', basic: '—', target: '—', status: 'na' },
            { name: '节能装备应用占比', value: '82%', basic: '—', target: '—', status: 'ongoing' },
            { name: '碳清除率', value: '—', basic: '—', target: '—', status: 'na' },
            { name: '开展产品碳足迹分析占比', value: '—', basic: '—', target: '—', status: 'na' },
            { name: '零碳供应链管理措施符合项数', value: '3项', basic: '—', target: '—', status: 'ongoing' },
            { name: '能碳管理中心能源数据自动采集率', value: '96%', basic: '—', target: '—', status: 'ongoing' },
            { name: '能碳管理中心功能符合项数', value: '11/13项', basic: '—', target: '—', status: 'ongoing' },
            { name: '碳排放信息披露透明度与质量', value: '可测量·可报告·可核查', basic: '—', target: '—', status: 'ongoing' }
          ],
          accountingDetails: {
            note: '各项数值与计算过程可在阶段4溯源报告中逐项复核',
            indicators: [
              {
                name: '单位能耗碳排放',
                formula: 'I = C ÷ E₁（算力设施以购入电力为主要排放源）',
                value: '1.26 tCO₂/tce',
                groups: [
                  { symbol: 'C购入电', name: '购入电力排放', rows: [
                    { item: '其他电网电力', value: '8,000', unit: '万kWh', factor: '0.5366 tCO₂/MWh', result: '42,928 tCO₂' }
                  ], subtotal: '小计 42,928 tCO₂' },
                  { symbol: 'C备用柴油', name: '备用柴油发电排放', rows: [
                    { item: '备用柴油发电机', value: '100', unit: '吨', factor: '3.096 tCO₂/t', result: '310 tCO₂' }
                  ], subtotal: '小计 310 tCO₂' },
                  { symbol: 'E₁', name: '综合能源消费量（派生联动）', rows: [
                    { item: '外购电力折标', value: '8,000', unit: '万kWh', factor: '0.2856 kgce/kWh', result: '22,848 tce' },
                    { item: '光伏自发自用折标', value: '500', unit: '万kWh', factor: '0.2856 kgce/kWh', result: '1,428 tce' },
                    { item: '绿电直连折标', value: '3,500', unit: '万kWh', factor: '0.2856 kgce/kWh', result: '9,996 tce' },
                    { item: '柴油折标', value: '100', unit: '吨', factor: '1.4571 tce/t', result: '146 tce' }
                  ], subtotal: '小计 34,418 tce' }
                ],
                total: 'I = C ÷ E₁ = 43,238 ÷ 34,418 = 1.26 tCO₂/tce'
              },
              {
                name: '非化石能源消费占比',
                formula: 'r = R ÷ E₂',
                value: '33.2%',
                groups: [
                  { symbol: 'E物理', name: '非化石能源电力物理认定量', rows: [
                    { item: '光伏自发自用', value: '500', unit: '万kWh', factor: '折标 0.2856 kgce/kWh', result: '1,428 tce' },
                    { item: '绿电直连', value: '3,500', unit: '万kWh', factor: '折标 0.2856 kgce/kWh', result: '9,996 tce' }
                  ], subtotal: '小计 11,424 tce' },
                  { symbol: 'E₂', name: '综合能源消费量（不含原料用能）', rows: [
                    { item: 'E₂ = E₁（无原料用能）', value: '34,418', unit: 'tce', src: '派生自 E₁', result: '34,418 tce' }
                  ] }
                ],
                total: 'r = R ÷ E₂ = 11,424 ÷ 34,418 = 33.2%'
              },
              {
                name: '非化石能源电力消费物理认定量占比',
                formula: 'z = Ez ÷ Q',
                value: '33.3%',
                groups: [
                  { symbol: 'Ez', name: '非化石能源电力物理认定量', rows: [
                    { item: '光伏自发自用', value: '500', unit: '万kWh', src: '光伏逆变器', result: '500 万kWh' },
                    { item: '绿电直连', value: '3,500', unit: '万kWh', src: '物理消纳凭证', result: '3,500 万kWh' }
                  ], subtotal: '小计 4,000 万kWh' },
                  { symbol: 'Q', name: '总用电量', rows: [
                    { item: '其他电网电力', value: '8,000', unit: '万kWh', src: '智能电表', result: '8,000 万kWh' },
                    { item: '光伏自发自用', value: '500', unit: '万kWh', src: '光伏逆变器', result: '500 万kWh' },
                    { item: '绿电直连', value: '3,500', unit: '万kWh', src: '物理消纳凭证', result: '3,500 万kWh' }
                  ], subtotal: '小计 12,000 万kWh' }
                ],
                total: 'z = Ez ÷ Q = 4,000 ÷ 12,000 = 33.3%'
              }
            ]
          }
        },
        4: {
          goals: {
            startYear: 2026,
            endYear: 2028,
            basis: '推荐依据：核心指标期末目标锚定官方目标要求（通知三（三），算力设施物理认定量占比不设定基本要求）；非核心指标无官方量化要求，由企业自主设定建设目标（AI推荐参考值可调整）；建设期不晚于2030年（通知二（三））；算力设施以提升绿电直连比例、优化 PUE 为主',
            rows: [
              { name: '容积率', core: true, unit: '/', current: '1.35', finalTarget: '≥1.5', finalGoal: '1.50', mids: ['1.40', '1.45'] },
              { name: '单位用地面积产值', core: true, unit: '万元/亩', current: '520', finalTarget: '≥500', finalGoal: '560', mids: ['535', '548'] },
              { name: '建筑密度', core: false, unit: '%', current: '42', finalTarget: '≥40', finalGoal: '43', mids: ['42.5', '43'] },
              { name: '绿色物料使用率', core: true, unit: '%', current: '68', finalTarget: '≥80', finalGoal: '82', mids: ['73', '78'] },
              { name: '有毒有害物质替代率', core: false, unit: '%', current: '85', finalTarget: '≥95', finalGoal: '92', mids: ['88', '90'] },
              { name: '可回收材料使用率', core: false, unit: '%', current: '52', finalTarget: '≥60', finalGoal: '58', mids: ['54', '56'] },
              { name: '单位产品污染物产生量', core: true, unit: 'kg/件', current: '0.82', finalTarget: '≤0.8', finalGoal: '0.78', mids: ['0.80', '0.79'] },
              { name: '清洁生产审核', core: false, unit: '/', current: '已通过', finalTarget: '通过', finalGoal: '保持', mids: ['保持', '保持'] },
              { name: '工艺装备水平', core: false, unit: '/', current: '国内先进', finalTarget: '国际先进', finalGoal: '国际先进', mids: ['国内先进', '国内先进'] },
              { name: '一般固废综合利用率', core: true, unit: '%', current: '92', finalTarget: '≥95', finalGoal: '96', mids: ['93', '95'] },
              { name: '工业用水重复利用率', core: false, unit: '%', current: '88', finalTarget: '≥90', finalGoal: '91', mids: ['89', '90'] },
              { name: '余热余压利用', core: false, unit: '项', integer: true, current: '3', finalTarget: '—', finalGoal: '5', mids: ['4', '5'] },
              { name: '单位产品综合能耗', core: true, unit: 'tce/件', current: '0.086', finalTarget: '≤0.09', finalGoal: '0.085', mids: ['0.087', '0.086'] },
              { name: '可再生能源使用率', core: true, unit: '%', current: '28', finalTarget: '≥40', finalGoal: '42', mids: ['33', '38'] },
              { name: '碳排放强度', core: true, unit: 'tCO₂/万元', current: '1.32', finalTarget: '≤1.0', finalGoal: '0.95', mids: ['1.15', '1.05'] },
              { name: '能源管理体系', core: false, unit: '/', current: '已认证', finalTarget: '认证', finalGoal: '保持', mids: ['保持', '保持'] }
            ]
          },
          gaps: [
            { name: '容积率', current: '1.35', target: '≥1.5', gap: '0.15' },
            { name: '绿色物料使用率', current: '68%', target: '≥80%', gap: '12个百分点' },
            { name: '单位产品污染物产生量', current: '0.82', target: '≤0.8', gap: '0.02 kg/件' },
            { name: '一般固废综合利用率', current: '92%', target: '≥95%', gap: '3个百分点' },
            { name: '可再生能源使用率', current: '28%', target: '≥40%', gap: '12个百分点' },
            { name: '碳排放强度', current: '1.32', target: '≤1.0', gap: '0.32 tCO₂/万元' }
          ],
            measures: [
            { name: '屋顶光伏扩容与液冷改造', direction: '新能源建设', reason: '提升自发自用比例、降低制冷能耗，同步压降 PUE', calcType: 'power',
              params: [{ key: 'capacity', label: '光伏装机容量', unit: 'MWp', value: 8.6 }, { key: 'hours', label: '年等效利用小时数', unit: 'h', value: 1150 }], factor: { label: '电网排放因子', value: 0.581, unit: 'tCO₂/MWh' }, targetIndicator: '非化石能源消费占比', contribValue: 56, contribText: '+56 个百分点' },
            { name: '扩大绿电直连规模', direction: '绿电购买', reason: '算力设施用能以电力为主，绿电直连是提升非化石能源占比的首选路径', calcType: 'energy',
              params: [{ key: 'energy', label: '绿电直连电量', unit: '万kWh', value: 11000 }], factor: { label: '电网排放因子', value: 0.581, unit: 'tCO₂/MWh' }, targetIndicator: '非化石能源电力消费物理认定量占比', contribValue: 1.7, contribText: '+1.7 个百分点' },
            { name: '余能回收利用', direction: '余能利用', reason: '回收算力设施余热用于园区供暖、余压用于发电，降低整体能耗',

              subTypeOptions: [

                { value: 'heat', label: '余热回收（供热）', calcType: 'heat', unit: 'GJ', defaultValue: 12000, factor: { label: '热力排放因子', value: 0.11, unit: 'tCO₂/GJ' } },

                { value: 'power', label: '余压发电', calcType: 'energy', unit: '万kWh', defaultValue: 800, factor: { label: '电网排放因子', value: 0.581, unit: 'tCO₂/MWh' } },

                { value: 'gas', label: '可燃废气回收', calcType: 'heat', unit: 'GJ', defaultValue: 9000, factor: { label: '热力排放因子', value: 0.11, unit: 'tCO₂/GJ' } },

                { value: 'cold', label: '余冷回收', calcType: 'heat', unit: 'GJ', defaultValue: 6000, factor: { label: '热力排放因子', value: 0.11, unit: 'tCO₂/GJ' } }

              ],

              recoveries: [

                { subType: 'heat', amount: 27000, factorValue: 0.11 },

                { subType: 'power', amount: 800, factorValue: 0.581 }

              ],

              targetIndicator: '单位能耗碳排放', contribValue: 0.15, contribText: '−0.15 tCO₂/tce' },
            { name: '高效 UPS / 变压器替换', direction: '设备升级改造', reason: '降低供配电损耗，提升节能装备应用占比', calcType: 'energy',
              params: [{ key: 'energy', label: '年节电量', unit: '万kWh', value: 600 }], factor: { label: '电网排放因子', value: 0.581, unit: 'tCO₂/MWh' }, targetIndicator: '节能装备应用占比', contribValue: 8, contribText: '+8 个百分点' },
            { name: '零碳供应链管理措施补齐', direction: '管理提升', reason: '对照零碳供应链管理措施清单补齐缺项，支撑符合项数达标', targetIndicator: '零碳供应链管理措施符合项数', contribValue: 2, contribText: '+2 项' },
            { name: '能碳管理中心功能补齐', direction: '管理提升', reason: '补齐能碳管理中心功能项，支撑功能符合项数达标', targetIndicator: '能碳管理中心功能符合项数', contribValue: 2, contribText: '+2 项' }
          ],
          diagnosis: '核心指标暂未全部达到目标要求，按改善路径建设后可满足评价条件'
        },
        5: {
          evidence: { total: 118, autoCollected: 92, manualProvided: 26 },
          archived: '报告与方案库 · 绿算智算中心-绿色工厂评价指标自评表及证明材料包',
          hash: '9B3E7F21AC45D890E4F6A2B1C8D3E5F7',
          evidenceChain: [
            {
              indicator: '单位能耗碳排放',
              result: '1.26 tCO₂/tce',
              status: '满足基本要求',
              calc: 'I = C ÷ E₁ = 43,238 ÷ 34,418 = 1.26 tCO₂/tce',
              calcVersion: '计算依据：核算公式库 · 排放因子库',
              inputs: [
                { param: 'C购入电 · 其他电网电力', detail: '8,000 万kWh × 0.5366 tCO₂/MWh', source: '自动采集 · 智能电表', conf: '高' },
                { param: 'C备用柴油 · 备用发电机', detail: '100 t × 3.096 tCO₂/t', source: '采购台账 · 柴油出库单', conf: '高' },
                { param: 'E₁ · 综合能源消费量', detail: '34,418 tce（电力折标为主）', source: '自动采集 · 能源统计', conf: '高' }
              ]
            },
            {
              indicator: '非化石能源消费占比',
              result: '33.2%',
              status: '满足基本要求',
              calc: 'r = R ÷ E₂ = 11,424 ÷ 34,418 = 33.2%',
              calcVersion: '计算依据：核算公式库 · 排放因子库',
              inputs: [
                { param: 'E物理 · 光伏自发自用', detail: '500 万kWh × 折标 0.2856', source: '自动采集 · 光伏逆变器采集', conf: '高' },
                { param: 'E物理 · 绿电直连', detail: '3,500 万kWh × 折标 0.2856', source: '物理消纳凭证 #GR-2025-0512', conf: '高' },
                { param: 'E₂ · 综合能源消费量', detail: '34,418 tce（无原料用能）', source: '派生自 E₁', conf: '高' }
              ]
            }
          ]
        }
      },

      // ===== 阶段专属内容演示数据（小米汽车工厂） =====
      phaseDetails: {
        model: {
          indicatorModels: []
        },
        0: {
          standard: {
            name: '绿色工厂评价通则（GB/T 36132-2025）',
            code: '附件1（试行）',
            categories: [
              { name: '能源低碳化', count: 4, indicators: '单位产品综合能耗·可再生能源使用率·碳排放强度·能源管理体系' },
              { name: '资源高效化', count: 4, indicators: '一般固废综合利用率·工业用水重复利用率·余热余压利用·资源产出率' },
              { name: '生产洁净化', count: 3, indicators: '单位产品污染物产生量·清洁生产审核·工艺装备水平' },
              { name: '产品绿色化', count: 4, indicators: '绿色设计产品占比·绿色物料使用率·产品可回收利用率·产品碳足迹' },
              { name: '用地集约化', count: 3, indicators: '容积率·单位用地面积产值·建筑密度' }
            ],
            // 指标适用性规则（政策豁免与限定，阶段一仅展示规则；实际判定在阶段2建模/阶段3采数后进行）
            applicability: [
              { name: '非化石能源电力消费物理认定量占比', rule: '仅适用于年电力消费量 ≥500万千瓦时的评价单位' },
              { name: '单位工业增加值能耗', rule: '不适用于算力设施' },
              { name: '碳清除率', rule: '仅适用于存在直接排放的单位' }
            ]
          },
          qualification: {
            // 企业基本信息（官方基本信息表字段，组织资源库自动带出，用户确认/补填）
            baseInfo: [
              { label: '单位名称', value: '小米汽车工厂（小米汽车科技有限公司）', source: '自动带出' },
              { label: '单位地址', value: '北京市经济技术开发区（亦庄）科创十四街18号', source: '自动带出' },
              { label: '所属行业', value: '汽车', source: '自动带出', type: 'select', options: ['汽车', '锂电池', '光伏', '电子电器', '轻工', '机械', '纺织', '有色金属', '钢铁', '建材', '石化化工', '其他制造业', '算力设施'] },
              { label: '单位性质', value: '民营', source: '自动带出', type: 'select', options: ['国有', '集体', '民营', '中外合资', '港澳台', '外商独资'] },
              { label: '统一社会信用代码', value: '91110308MA0XXXXXXX', source: '自动带出' },
              { label: '法定代表人', value: '雷军', source: '自动带出' },
              { label: '评价工作联系部门', value: '能源管理部', placeholder: '如：能源管理部', source: '当前用户带入' },
              { label: '联系人', value: '张工', placeholder: '如：张工', source: '当前用户带入' },
              { label: '联系电话', value: '010-6061-8866', placeholder: '手机/座机', source: '当前用户带入' },
              { label: '电子邮箱', value: 'zhang@xiaomiev.com', placeholder: 'name@company.com', source: '当前用户带入' }
            ],
            // 前置资质类资格条件（基本信息表未列出，系统自动核验；要求-现状-材料-判断四列，现状可调整，状态自动判定；证明材料经 proofId 引用材料池，支持共用与更换）
            // blocking=true 静态硬资格（不通过则终止自评）；false 量化门槛（暂不满足不拦截，核算后给出差距与改善路径）
            autoChecks: [
              { condition: '独立法人资格（境内注册工业企业）', blocking: true, current: '是', type: 'yesno', options: ['是', '否'], passValue: '是', source: '营业执照' },
              { condition: '规模以上工业企业（年主营业务收入 ≥ 2000 万元）', blocking: true, current: 3650000, unit: '万元', type: 'number', threshold: 2000, source: '财务报表 / 统计年报' },
              { condition: '符合国家和地方产业政策（非限制类、淘汰类）', blocking: true, current: '是', type: 'yesno', options: ['是', '否'], passValue: '是', source: '产业政策符合性说明' },
              { condition: '污染物达标排放（持有效排污许可证）', blocking: true, current: '是', type: 'yesno', options: ['是', '否'], passValue: '是', source: '排污许可证 / 监测报告' },
              { condition: '未使用国家明令淘汰的落后工艺装备', blocking: true, current: '是', type: 'yesno', options: ['是', '否'], passValue: '是', source: '工艺装备清单' },
              { condition: '已获评省级绿色工厂（优先推荐国家级）', blocking: false, current: '是', type: 'yesno', options: ['是', '否'], passValue: '是', source: '省级绿色工厂名单' },
            ],
            manualChecks: [
              { condition: '近三年无较大及以上安全/质量/环境污染事故', current: '无此情况', type: 'yesno', options: ['无此情况', '存在此情况'], passValue: '无此情况', source: '企业填报', policyRef: '《指导意见》二（三）负面清单', checkSource: '信用中国（行政处罚公示）', checkUrl: 'https://www.creditchina.gov.cn/', checkType: 'manual', proofId: 'pm-compliance', proofStatus: 'pending' },
              { condition: '无垄断行为（反垄断法）', current: '无此情况', type: 'yesno', options: ['无此情况', '存在此情况'], passValue: '无此情况', source: '企业填报', policyRef: '《指导意见》二（三）负面清单', checkSource: '市场监管总局（反垄断处罚公示）', checkUrl: 'https://www.samr.gov.cn/', checkType: 'manual', proofId: 'pm-commitment', proofStatus: 'matched' },
              { condition: '未被国务院督查发现严重问题', current: '无此情况', type: 'yesno', options: ['无此情况', '存在此情况'], passValue: '无此情况', source: '企业填报', policyRef: '《指导意见》二（三）负面清单', checkSource: '中国政府网（国务院督查通报）', checkUrl: 'https://www.gov.cn/', checkType: 'manual', proofId: 'pm-commitment', proofStatus: 'matched' },
              { condition: '未列入工业节能监察整改未完成名单', current: '无此情况', type: 'yesno', options: ['无此情况', '存在此情况'], passValue: '无此情况', source: '企业填报', policyRef: '《指导意见》二（三）负面清单', checkSource: '工信部（工业节能监察通报）', checkUrl: 'https://www.miit.gov.cn/', checkType: 'manual', proofId: 'pm-ee-inspect', proofStatus: 'pending' },
              { condition: '未列入电信业务经营不良/失信名单', current: '无此情况', type: 'yesno', options: ['无此情况', '存在此情况'], passValue: '无此情况', source: '企业填报', policyRef: '《指导意见》二（三）负面清单', checkSource: '工信部电信业务综合管理信息系统（不良名单）', checkUrl: 'https://dxzhgl.miit.gov.cn/', checkType: 'manual', proofId: 'pm-telecom', proofStatus: 'pending' },
              { condition: '无较重大以上行政处罚', current: '无此情况', type: 'yesno', options: ['无此情况', '存在此情况'], passValue: '无此情况', source: '企业填报', policyRef: '《指导意见》二（三）负面清单', checkSource: '信用中国 / 国家企业信用信息公示系统', checkUrl: 'https://www.creditchina.gov.cn/', checkType: 'manual', proofId: 'pm-credit-cn', proofStatus: 'pending' },
              { condition: '非失信被执行人', current: '无此情况', type: 'yesno', options: ['无此情况', '存在此情况'], passValue: '无此情况', source: '企业填报', policyRef: '《指导意见》二（三）负面清单', checkSource: '中国执行信息公开网（失信被执行人）', checkUrl: 'http://zxgk.court.gov.cn/', checkType: 'manual', proofId: 'pm-executive', proofStatus: 'pending' },
              { condition: '无权属纠纷生效法律责任认定', current: '无此情况', type: 'yesno', options: ['无此情况', '存在此情况'], passValue: '无此情况', source: '企业填报', policyRef: '《指导意见》二（三）负面清单', checkSource: '中国裁判文书网', checkUrl: 'https://wenshu.court.gov.cn/', checkType: 'manual', proofId: 'pm-commitment', proofStatus: 'matched' }
            ],
            // 证明材料池（佐证材料库；一份材料可被多个条件引用，如法定代表人承诺书覆盖3项承诺）
            proofPool: {
              'pm-license': { name: '营业执照副本', category: '资质类（长期有效）' },
              'pm-audit': { name: '2025年度财务审计报告 · 利润表', category: '期间凭证类（2025年度）' },
              'pm-gf-list': { name: '国家级绿色工厂名单公示文件（2023年第七批）', category: '资质类（长期有效）' },
              'pm-ems-shot': { name: '能碳管理中心系统功能截图', category: '技术文件类' },
              'pm-energy-report': { name: '2025年度能源统计报表', category: '期间凭证类（2025年度）' },
              'pm-benchmark': { name: '产品单耗对标测算说明', category: '技术文件类' },
              'pm-compliance': { name: '安全/质量/环保合规证明（2023-2025）', category: '资质类（长期有效）' },
              'pm-commitment': { name: '法定代表人承诺书', category: '资质类（长期有效）' },
              'pm-ee-inspect': { name: '节能监察结果公示查询截图', category: '技术文件类' },
              'pm-telecom': { name: '不适用说明（非电信业务经营单位）', category: '技术文件类' },
              'pm-credit-cn': { name: '信用中国行政处罚查询截图' },
              'pm-executive': { name: '中国执行信息公开网查询截图' }
            }
          }
        },
        1: {
          // 按核算模型三级结构组织的采集清单（指标 → 构成子模块 → 输入项行；每项上下两行：活动数据 + 匹配因子，均支持修改，来源凭证可更换）
          collectModel: [
            // ===== 能源低碳化（30%）=====
            {
              category: '能源低碳化', no: '1',
              indicator: '能源消耗强度',
              formula: '能源消耗强度 = 综合能耗（tce）÷ 产品产量（辆）或 工业总产值（万元）',
              indicatorType: '逆向定量', unit: 'tce/万元', weight: 8,
              leading: '行业先进水平或能耗限额1级', baseline: '行业平均水平或能耗限额2级',
              rule: '与行业先进水平或能耗限额1级对标赋分',
              productMode: true,
              basis: 'product',
              numLabel: '综合能耗', numUnit: 'tce', denLabel: '产品产量', denUnit: '辆',
              altDenLabel: '工业总产值', altDenUnit: '万元',
              sumUnit: 'tce',
              productItems: {
                'SU7': [
                  { item: '外购电力', value: '5760', unit: '万kWh', factor: '2.856', factorUnit: 'tce/万kWh', source: '分表读数', sourceType: 'platform' },
                  { item: '天然气', value: '280', unit: '万m³', factor: '12.29', factorUnit: 'tce/万m³', source: '分表读数', sourceType: 'platform' },
                  { item: '柴油', value: '64', unit: '吨', factor: '1.4571', factorUnit: 'tce/t', source: '加油记录', sourceType: 'platform' }
                ]
              },
              sharedItems: [
                { item: '外购电力', value: '2840', unit: '万kWh', factor: '2.856', factorUnit: 'tce/万kWh', source: '共用表读数', sourceType: 'platform' },
                { item: '天然气', value: '140', unit: '万m³', factor: '12.29', factorUnit: 'tce/万m³', source: '共用表读数', sourceType: 'platform' }
              ],
              productOutputs: {
                'SU7': { value: '72000', unit: '辆', source: 'MES 系统', sourceType: 'platform' },
                'YU7': { value: '48000', unit: '辆', source: 'MES 系统', sourceType: 'platform' },
                'YU8': { value: '32000', unit: '辆', source: 'MES 系统', sourceType: 'platform' }
              },
              subs: [
                { symbol: 'E', name: '综合能耗', itemLabel: '能源品种', rows: [
                  { item: '外购电力', data: { value: '8600', unit: '万kWh', source: '自动采集 · 智能电表', sourceType: 'platform' }, factor: { value: '2.856', unit: 'tce/万kWh', source: '公式库 · 折标系数' } },
                  { item: '天然气', data: { value: '420', unit: '万m³', source: '自动采集 · 流量计', sourceType: 'platform' }, factor: { value: '12.29', unit: 'tce/万m³', source: '公式库 · 折标系数' } },
                  { item: '柴油', data: { value: '96', unit: '吨', source: '自动采集 · 加油卡', sourceType: 'platform' }, factor: { value: '1.4571', unit: 'tce/t', source: '公式库 · 折标系数' } }
                ] },
                { symbol: 'V', name: '工业总产值', itemLabel: '产值', rows: [
                  { item: '工业总产值', data: { value: '3650000', unit: '万元', source: '自动采集 · 财务系统', sourceType: 'platform' } }
                ] }
              ]
            },
            {
              category: '能源低碳化', no: '2',
              indicator: '碳排放强度',
              formula: '碳排放强度 = 碳排放总量（tCO₂）÷ 工业总产值（万元）',
              indicatorType: '逆向定量', unit: 'tCO₂/万元', weight: 8,
              leading: '行业先进水平', baseline: '行业平均水平',
              rule: '与行业先进水平对标赋分',
              productMode: true,
              basis: 'product',
              numLabel: '碳排放量', numUnit: 'tCO₂', denLabel: '产品产量', denUnit: '辆',
              sumUnit: 'tCO₂',
              productItems: {
                'SU7': [
                  { item: '外购电力间接排放', value: '5760', unit: '万kWh', factor: '5.366', factorUnit: 'tCO₂/万kWh', source: '分表读数', sourceType: 'platform' },
                  { item: '天然气燃烧排放', value: '280', unit: '万m³', factor: '21.622', factorUnit: 'tCO₂/万m³', source: '分表读数', sourceType: 'platform' },
                  { item: '柴油燃烧排放', value: '64', unit: '吨', factor: '3.096', factorUnit: 'tCO₂/t', source: '加油记录', sourceType: 'platform' },
                ]
              },
              sharedItems: [
                { item: '外购电力间接排放', value: '2840', unit: '万kWh', factor: '5.366', factorUnit: 'tCO₂/万kWh', source: '共用表读数', sourceType: 'platform' },
                { item: '天然气燃烧排放', value: '140', unit: '万m³', factor: '21.622', factorUnit: 'tCO₂/万m³', source: '共用表读数', sourceType: 'platform' },
              ],
              productOutputs: {
                'SU7': { value: '72000', unit: '辆', source: 'MES 系统', sourceType: 'platform' },
                'YU7': { value: '48000', unit: '辆', source: 'MES 系统', sourceType: 'platform' },
                'YU8': { value: '32000', unit: '辆', source: 'MES 系统', sourceType: 'platform' }
              },
              subs: [
                { symbol: 'C', name: '碳排放总量', itemLabel: '排放源', rows: [
                  { item: '外购电力间接排放', data: { value: '8600', unit: '万kWh', source: '自动采集 · 智能电表', sourceType: 'platform' }, factor: { value: '5.366', unit: 'tCO₂/万kWh', source: '因子库 · 全国电网平均' } },
                  { item: '天然气燃烧排放', data: { value: '420', unit: '万m³', source: '自动采集 · 流量计', sourceType: 'platform' }, factor: { value: '21.622', unit: 'tCO₂/万m³', source: '因子库 · 缺省值' } },
                  { item: '柴油燃烧排放', data: { value: '96', unit: '吨', source: '自动采集 · 加油卡', sourceType: 'platform' }, factor: { value: '3.096', unit: 'tCO₂/t', source: '因子库 · 缺省值' } }
                ] },
                { symbol: 'V', name: '工业总产值', itemLabel: '产值', rows: [
                  { item: '工业总产值', data: { value: '3650000', unit: '万元', source: '自动采集 · 财务系统', sourceType: 'platform' } }
                ] }
              ]
            },
            {
              category: '能源低碳化', no: '3',
              indicator: '可再生能源利用率',
              formula: '可再生能源利用率 = 可再生能源消耗量（tce）÷ 综合能耗（tce）× 100%',
              indicatorType: '正向定量', unit: '%', weight: 8,
              leading: '行业先进水平', baseline: '行业平均水平',
              rule: '与行业先进水平对标赋分',
              subs: [
                { symbol: 'Ere', name: '可再生能源消耗量', itemLabel: '能源品种', rows: [
                  { item: '分布式光伏自发自用', data: { value: '1200', unit: '万kWh', source: '自动采集 · 光伏监控', sourceType: 'platform' }, factor: { value: '2.856', unit: 'tce/万kWh', source: '公式库 · 折标系数' } },
                  { item: '绿电交易电量', data: { value: '2400', unit: '万kWh', source: '绿电交易合同', sourceType: 'manual' }, factor: { value: '2.856', unit: 'tce/万kWh', source: '公式库 · 折标系数' } },
                  { item: '绿证对应电量', data: { value: '600', unit: '万kWh', source: 'GEC 证书', sourceType: 'manual' }, factor: { value: '2.856', unit: 'tce/万kWh', source: '公式库 · 折标系数' } }
                ] },
                { symbol: 'E', name: '综合能耗', itemLabel: '总量', rows: [
                  { item: '综合能耗合计', data: { value: '10320', unit: 'tce', source: '能源统计报表', sourceType: 'manual' } }
                ] }
              ]
            },
            {
              category: '能源低碳化', no: '4',
              indicator: '能碳管理系统平台功能符合数量',
              formula: '按 GB/T 36132 附录 B 所列 12 项业务功能，统计符合项数',
              indicatorType: '正向定量', unit: '项', weight: 6,
              renderMode: 'checklist', judgeMethod: '功能核查', judgeScore: '计入',
              leading: '8', baseline: '0',
              rule: '建成运行并按符合的业务功能数量赋分（共 12 项）',
              subs: [
                { symbol: 'F', name: '功能符合项', itemLabel: '业务功能', rows: [
                  { item: '能耗查询', data: { value: '符合', unit: '', source: '系统功能截图', sourceType: 'manual' } },
                  { item: '能源消费量和强度计算', data: { value: '符合', unit: '', source: '系统功能截图', sourceType: 'manual' } },
                  { item: '能源消费分析与用能策略推荐', data: { value: '符合', unit: '', source: '系统功能截图', sourceType: 'manual' } },
                  { item: '能效对标', data: { value: '符合', unit: '', source: '系统功能截图', sourceType: 'manual' } },
                  { item: '能流分析', data: { value: '符合', unit: '', source: '系统功能截图', sourceType: 'manual' } },
                  { item: '能效平衡与优化', data: { value: '符合', unit: '', source: '系统功能截图', sourceType: 'manual' } },
                  { item: '用能与碳排放预算管理', data: { value: '符合', unit: '', source: '系统功能截图', sourceType: 'manual' } },
                  { item: '碳排放核算', data: { value: '符合', unit: '', source: '系统功能截图', sourceType: 'manual' } },
                  { item: '碳足迹核算', data: { value: '符合', unit: '', source: '系统功能截图', sourceType: 'manual' } },
                  { item: '供应链碳管理', data: { value: '不符合', unit: '', source: '—', sourceType: 'manual' } },
                  { item: '碳核查支撑', data: { value: '符合', unit: '', source: '系统功能截图', sourceType: 'manual' } },
                  { item: '碳资产管理', data: { value: '不符合', unit: '', source: '—', sourceType: 'manual' } }
                ] }
              ]
            },
            // ===== 资源高效化（30%）=====
            {
              category: '资源高效化', no: '5',
              indicator: '原材料消耗强度',
              formula: '原材料消耗强度 = 主要原材料消耗量 ÷ 工业总产值',
              indicatorType: '逆向定量', unit: 't/万元', weight: 8,
              leading: '行业先进水平', baseline: '行业平均水平',
              rule: '与行业先进水平对标赋分',
              productMode: true,
              basis: 'product',
              numLabel: '原材料消耗量', numUnit: 't', denLabel: '产品产量', denUnit: '辆',
              sumUnit: 't',
              productItems: {
                'SU7': [
                  { item: '钢材消耗量', value: '17200', unit: '吨', source: '采购台账', sourceType: 'manual' },
                  { item: '铝材消耗量', value: '5900', unit: '吨', source: '采购台账', sourceType: 'manual' },
                ]
              },
              sharedItems: [
                { item: '钢材消耗量', value: '11400', unit: '吨', source: '采购台账（分摊）', sourceType: 'manual' },
                { item: '铝材消耗量', value: '3900', unit: '吨', source: '采购台账（分摊）', sourceType: 'manual' },
              ],
              productOutputs: {
                'SU7': { value: '72000', unit: '辆', source: 'MES 系统', sourceType: 'platform' },
                'YU7': { value: '48000', unit: '辆', source: 'MES 系统', sourceType: 'platform' },
                'YU8': { value: '32000', unit: '辆', source: 'MES 系统', sourceType: 'platform' }
              },
              subs: [
                { symbol: 'M', name: '主要原材料消耗量', itemLabel: '原材料', rows: [
                  { item: '钢材消耗量', data: { value: '28600', unit: '吨', source: '采购台账', sourceType: 'manual' } },
                  { item: '铝材消耗量', data: { value: '9800', unit: '吨', source: '采购台账', sourceType: 'manual' } }
                ] },
                { symbol: 'V', name: '工业总产值', itemLabel: '产值', rows: [
                  { item: '工业总产值', data: { value: '3650000', unit: '万元', source: '自动采集 · 财务系统', sourceType: 'platform' } }
                ] }
              ]
            },
            {
              category: '资源高效化', no: '6',
              indicator: '取水强度',
              formula: '取水强度 = 取水量（m³）÷ 工业总产值（万元）',
              indicatorType: '逆向定量', unit: 'm³/万元', weight: 8,
              leading: '工业用水定额先进值', baseline: '工业用水定额通用值',
              rule: '与工业用水定额先进值对标赋分',
              productMode: true,
              basis: 'product',
              numLabel: '取水量', numUnit: 'm³', denLabel: '产品产量', denUnit: '辆',
              sumUnit: 'm³',
              productItems: {
                'SU7': [
                  { item: '自来水取水量', value: '112000', unit: 'm³', source: '自动采集 · 水表', sourceType: 'platform' },
                  { item: '地表水取水量', value: '15000', unit: 'm³', source: '取水许可台账', sourceType: 'manual' },
                ]
              },
              sharedItems: [
                { item: '自来水取水量', value: '74000', unit: 'm³', source: '共用表（分摊）', sourceType: 'platform' },
                { item: '地表水取水量', value: '10000', unit: 'm³', source: '取水许可台账（分摊）', sourceType: 'manual' },
              ],
              productOutputs: {
                'SU7': { value: '72000', unit: '辆', source: 'MES 系统', sourceType: 'platform' },
                'YU7': { value: '48000', unit: '辆', source: 'MES 系统', sourceType: 'platform' },
                'YU8': { value: '32000', unit: '辆', source: 'MES 系统', sourceType: 'platform' }
              },
              subs: [
                { symbol: 'W', name: '取水量', itemLabel: '水源', rows: [
                  { item: '自来水取水量', data: { value: '186000', unit: 'm³', source: '自动采集 · 水表', sourceType: 'platform' } },
                  { item: '地表水取水量', data: { value: '25000', unit: 'm³', source: '取水许可台账', sourceType: 'manual' } }
                ] },
                { symbol: 'V', name: '工业总产值', itemLabel: '产值', rows: [
                  { item: '工业总产值', data: { value: '3650000', unit: '万元', source: '自动采集 · 财务系统', sourceType: 'platform' } }
                ] }
              ]
            },
            {
              category: '资源高效化', no: '7',
              indicator: '工业用水重复利用率',
              formula: '工业用水重复利用率 = 重复利用水量 ÷ (重复利用水量 + 取水量) × 100%',
              indicatorType: '正向定量', unit: '%', weight: 8,
              leading: '行业先进水平', baseline: '行业平均水平',
              rule: '与行业先进水平对标赋分',
              subs: [
                { symbol: 'Vr', name: '重复利用水量', itemLabel: '环节', rows: [
                  { item: '循环冷却水回用', data: { value: '186000', unit: 'm³', source: '自动采集 · 水表', sourceType: 'platform' } }
                ] },
                { symbol: 'V', name: '取水量', itemLabel: '水源', rows: [
                  { item: '总取水量', data: { value: '211000', unit: 'm³', source: '自动采集 · 水表', sourceType: 'platform' } }
                ] }
              ]
            },
            {
              category: '资源高效化', no: '8',
              indicator: '一般工业固体废物综合利用率',
              formula: '综合利用率 = 综合利用量 ÷ (产生量 + 往年贮存量) × 100%',
              indicatorType: '正向定量', unit: '%', weight: 6,
              leading: '行业先进水平', baseline: '行业平均水平',
              rule: '与行业先进水平对标赋分',
              subs: [
                { symbol: 'Zr', name: '综合利用量', itemLabel: '固废种类', rows: [
                  { item: '废金属回收利用', data: { value: '12800', unit: '吨', source: '固废管理台账', sourceType: 'manual' } },
                  { item: '废包装材料回收', data: { value: '3200', unit: '吨', source: '固废管理台账', sourceType: 'manual' } }
                ] },
                { symbol: 'Z', name: '产生量与贮存量', itemLabel: '总量', rows: [
                  { item: '一般工业固废产生量', data: { value: '17400', unit: '吨', source: '固废管理台账', sourceType: 'manual' } },
                  { item: '往年贮存量', data: { value: '0', unit: '吨', source: '固废管理台账', sourceType: 'manual' } }
                ] }
              ]
            },
            // ===== 生产洁净化（16%）=====
            {
              category: '生产洁净化', no: '9',
              indicator: '生产工艺和设备先进性',
              formula: '定性：采用国家鼓励的节能/节水/节材/减污/降碳先进适用工艺技术和设备',
              indicatorType: '正向定性', unit: '—', weight: 6,
              judgeMethod: '材料核查', judgeScore: '满分/0',
              leading: '采用先进适用技术和设备', baseline: '—',
              rule: '提供证明并依据国家推荐目录、行业规范条件符合情况赋分',
              subs: [
                { symbol: 'T', name: '工艺装备核查', itemLabel: '核查项', rows: [
                  { item: '节能先进工艺技术采用', data: { value: '是', unit: '', source: '工艺装备清单 + 目录对照', sourceType: 'manual' } },
                  { item: '节水节材先进技术采用', data: { value: '是', unit: '', source: '工艺装备清单 + 目录对照', sourceType: 'manual' } },
                  { item: '减污降碳先进技术采用', data: { value: '是', unit: '', source: '工艺装备清单 + 目录对照', sourceType: 'manual' } }
                ] }
              ]
            },
            {
              category: '生产洁净化', no: '10',
              indicator: '绿色低碳改造升级项目投资额占比',
              formula: '占比 = 近3年绿色低碳改造升级投资额 ÷ 近3年总产值 × 100%',
              indicatorType: '正向定量', unit: '%', weight: 4,
              leading: '行业先进水平', baseline: '行业平均水平',
              rule: '近3年投资额占3年总产值比例与行业先进水平对标赋分',
              subs: [
                { symbol: 'I', name: '近3年改造投资额', itemLabel: '年度', rows: [
                  { item: '2023 年投资额', data: { value: '8600', unit: '万元', source: '财务台账', sourceType: 'manual' } },
                  { item: '2024 年投资额', data: { value: '12400', unit: '万元', source: '财务台账', sourceType: 'manual' } },
                  { item: '2025 年投资额', data: { value: '15600', unit: '万元', source: '财务台账', sourceType: 'manual' } }
                ] },
                { symbol: 'V', name: '近3年总产值', itemLabel: '年度', rows: [
                  { item: '2023-2025 年总产值合计', data: { value: '10200000', unit: '万元', source: '财务报表', sourceType: 'manual' } }
                ] }
              ]
            },
            {
              category: '生产洁净化', no: '11',
              indicator: '主要污染物产生或排放强度',
              formula: '污染物强度 = 主要污染物产生/排放量 ÷ 工业总产值',
              indicatorType: '逆向定量', unit: 'kg/万元', weight: 6,
              leading: '行业先进水平', baseline: '行业平均水平',
              rule: '与行业先进水平对标赋分',
              productMode: true,
              basis: 'product',
              numLabel: '污染物产生量', numUnit: 'kg', denLabel: '产品产量', denUnit: '辆',
              sumUnit: 'kg',
              productItems: {
                'SU7': [
                  { item: 'VOCs 产生量', value: '51600', unit: 'kg', source: '在线监测', sourceType: 'platform' },
                  { item: '颗粒物产生量', value: '7440', unit: 'kg', source: '在线监测', sourceType: 'platform' },
                ]
              },
              sharedItems: [
                { item: 'VOCs 产生量', value: '34400', unit: 'kg', source: '共用监测（分摊）', sourceType: 'platform' },
                { item: '颗粒物产生量', value: '4960', unit: 'kg', source: '共用监测（分摊）', sourceType: 'platform' },
              ],
              productOutputs: {
                'SU7': { value: '72000', unit: '辆', source: 'MES 系统', sourceType: 'platform' },
                'YU7': { value: '48000', unit: '辆', source: 'MES 系统', sourceType: 'platform' },
                'YU8': { value: '32000', unit: '辆', source: 'MES 系统', sourceType: 'platform' }
              },
              subs: [
                { symbol: 'Q', name: '污染物产生/排放量', itemLabel: '污染物', rows: [
                  { item: 'VOCs 产生量', data: { value: '86000', unit: 'kg', source: '在线监测', sourceType: 'platform' } },
                  { item: '颗粒物产生量', data: { value: '12400', unit: 'kg', source: '在线监测', sourceType: 'platform' } },
                  { item: '废水排放量', data: { value: '48000', unit: '吨', source: '在线监测', sourceType: 'platform' } }
                ] },
                { symbol: 'V', name: '工业总产值', itemLabel: '产值', rows: [
                  { item: '工业总产值', data: { value: '3650000', unit: '万元', source: '自动采集 · 财务系统', sourceType: 'platform' } }
                ] }
              ]
            },
            // ===== 产品绿色化（16%）=====
            {
              category: '产品绿色化', no: '12',
              indicator: '绿色设计',
              formula: '定性：依据 GB/T 24256 开展产品绿色设计并取得环境绩效',
              indicatorType: '正向定性', unit: '—', weight: 8,
              judgeMethod: '报告核查', judgeScore: '满分/0',
              leading: '开展产品绿色设计', baseline: '—',
              rule: '依据 GB/T 24256 提供报告，说明环境因素识别与引入设计情况',
              subs: [
                { symbol: 'G', name: '绿色设计开展情况', itemLabel: '核查项', rows: [
                  { item: '绿色设计报告', data: { value: '已开展', unit: '', source: '绿色设计报告（GB/T 24256）', sourceType: 'manual' } },
                  { item: '环境因素识别与引入设计', data: { value: '已实施', unit: '', source: '绿色设计报告', sourceType: 'manual' } },
                  { item: '环境绩效验证', data: { value: '已取得', unit: '', source: '绿色设计报告', sourceType: 'manual' } }
                ] }
              ]
            },
            {
              category: '产品绿色化', no: '13',
              indicator: '产品碳足迹',
              formula: '定性：依据 GB/T 24067 开展主要产品碳足迹量化并提供报告',
              indicatorType: '正向定性', unit: '—', weight: 8,
              judgeMethod: '报告核查', judgeScore: '满分/0',
              leading: '开展产品碳足迹量化', baseline: '—',
              rule: '依据 GB/T 24067 提供报告，按 GB/T 4754 产品分类归类赋分',
              subs: [
                { symbol: 'P', name: '碳足迹量化情况', itemLabel: '核查项', rows: [
                  { item: '产品碳足迹报告', data: { value: '已开展', unit: '', source: '碳足迹报告（GB/T 24067）', sourceType: 'manual' } },
                  { item: '覆盖产品类别数', data: { value: '3', unit: '类', source: '碳足迹报告', sourceType: 'manual' } }
                ] }
              ]
            },
            // ===== 用地集约化（8%）=====
            {
              category: '用地集约化', no: '14',
              indicator: '土地产出率',
              formula: '土地产出率 = 工业总产值（万元）÷ 用地面积（m²）',
              indicatorType: '正向定量', unit: '万元/m²', weight: 8,
              leading: '行业先进水平', baseline: '行业平均水平',
              rule: '与行业或地方先进水平对标赋分',
              subs: [
                { symbol: 'V', name: '工业总产值', itemLabel: '产值', rows: [
                  { item: '工业总产值', data: { value: '3650000', unit: '万元', source: '自动采集 · 财务系统', sourceType: 'platform' } }
                ] },
                { symbol: 'S', name: '用地面积', itemLabel: '用地', rows: [
                  { item: '厂区用地面积', data: { value: '360000', unit: 'm²', source: '不动产权证', sourceType: 'manual' } }
                ] }
              ]
            }
          ],
          uploadedFiles: [],
          validation: [
            { item: '参数完整性', result: '132项全部齐备', pass: true },
            { item: '合理性', result: '3项异常已修正（扩产核实2项+抄表更正1项）', pass: true },
            { item: '一致性', result: '跨来源交叉核对通过（电费单↔自动采集抄表↔检测报告 比对一致）', pass: true }
          ],
          // 待补充/待确认清单（missing=缺失待补充 / pending=异常待确认 / resolved=已处理；value 为智能体推荐值，用户可确认或修改）
          validationItems: [
            { id: 'v1', name: '外购电力（2025年Q4电量）', stage: '活动数据', status: 'missing', statusLabel: '缺失',
              label: '统一数据底座 2025年10-12月智能电表电量缺失，影响 C购入电 与 E₁ 计算', hint: '电费结算单 / 智能电表导出', value: '2150', unit: '万kWh', modelRef: 'C购入电 · 其他电网电力',
              recommendBasis: '按前三季度自动采集抄表均值推算（全年其他电网电力 8,600 万kWh，Q4 ≈ 2,150 万kWh）' },
            { id: 'v2', name: '天然气低位发热量', stage: '因子参数', status: 'pending', statusLabel: '偏差>3%',
              label: '检测报告热值 38.9 MJ/m³ 与缺省值 37.5 MJ/m³ 偏差 >3%，请确认采用口径', hint: '天然气检测报告（2025年度）', value: '38.9', unit: 'MJ/m³', modelRef: 'C燃烧 · 天然气燃烧' },
            { id: 'v3', name: '碳足迹分析产品类别数', stage: '填报参数', status: 'pending', statusLabel: '口径待确认',
              label: '碳足迹报告口径 2/3 类，B204-1 报表主要产品 3 类，请确认一致', hint: '产品碳足迹报告 2025 版 · B204-1', value: '2', unit: '类', modelRef: '开展产品碳足迹分析占比 · Ncf' },
            { id: 'v4', name: '零碳供应链管理措施符合项数', stage: '填报指标', status: 'missing', statusLabel: '待填报',
              label: '填报指标无计算公式，需逐项核查后填报结果值（对照零碳供应链管理措施清单逐项确认）', hint: '零碳供应链管理台账/管理措施对照清单', value: '4', unit: '项', modelRef: '零碳供应链管理措施符合项数',
              recommendBasis: '对照零碳供应链管理措施清单逐项核查，已匹配 4 项符合措施' },
            { id: 'v5', name: '能碳管理中心功能符合项数', stage: '填报指标', status: 'missing', statusLabel: '待填报',
              label: '对照能碳管理中心 13 项功能要求逐项核查，填报符合项数', hint: '能碳管理中心功能核查表/系统功能截图', value: '9', unit: '项', modelRef: '能碳管理中心功能符合项数',
              recommendBasis: '对照 13 项功能要求核查，已符合 9 项（数据采集/能耗监测/碳排放核算等）' },
            { id: 'v6', name: '碳排放信息披露透明度与质量', stage: '填报指标', status: 'missing', statusLabel: '待填报',
              label: '披露类定性指标，依据证明材料校验判定（可测量 / 可报告 / 可核查）', hint: '碳排放信息披露报告 2025/披露平台截图', value: '可测量·可报告·可核查', unit: '', modelRef: '碳排放信息披露透明度与质量',
              recommendBasis: '依据披露报告校验判定：披露完整、口径清晰，符合可测量、可报告、可核查原则' }
          ]
        },
        2: {
          // 核算明细（11项指标全覆盖：计算指标=构成子模块→输入×因子=结果→验算式；填报/判定指标=填报值+核查来源；全链数值可逐行验算）
          indicators: [
            {
            no: '1', name: '能源消耗强度', category: '能源低碳化',
            indicatorType: '逆向定量', unit: 'tce/万元', weight: 8,
            value: '0.0028', leading: '0.0020', baseline: '0.0040',
            leadingSource: '《汽车整车制造业单位产品能源消耗限额》DB11/T 1080-2023（1级/2级）（演示数据，实际来自标准配置文件）',
            score: 4.8, status: 'improving',
            evidence: '能源统计报表 P11',
            detail: '综合能耗 10,320 tce ÷ 工业总产值 3,650,000 万元 = 0.0028 tce/万元',
            rule: '与行业先进水平（0.0020）或能耗限额1级对标：介于引领值与基准值之间，按线性比例赋分'
            },
            {
            no: '2', name: '碳排放强度', category: '能源低碳化',
            indicatorType: '逆向定量', unit: 'tCO₂/万元', weight: 8,
            value: '0.0152', leading: '0.0100', baseline: '0.0200',
            leadingSource: '汽车行业碳排放强度先进值（行业协会统计年报）（演示数据，实际来自标准配置文件）',
            score: 3.8, status: 'improving',
            evidence: '碳排放核查报告 P18',
            detail: '碳排放总量 55,526 tCO₂ ÷ 工业总产值 3,650,000 万元 = 0.0152 tCO₂/万元',
            rule: '与行业先进水平（0.0100）对标：介于引领值与基准值之间，按线性比例赋分'
            },
            {
            no: '3', name: '可再生能源利用率', category: '能源低碳化',
            indicatorType: '正向定量', unit: '%', weight: 8,
            value: '28.0', leading: '40.0', baseline: '15.0',
            leadingSource: '绿色工厂评价细则·行业先进水平（演示数据，实际来自标准配置文件）',
            score: 4.2, status: 'improving',
            evidence: '绿电交易凭证 P15',
            detail: '可再生能源消耗 2,890 tce ÷ 综合能耗 10,320 tce × 100% = 28.0%',
            rule: '与行业先进水平（40%）对标：介于引领值与基准值之间，按线性比例赋分'
            },
            {
            no: '4', name: '能碳管理系统平台功能符合数量', category: '能源低碳化',
            indicatorType: '正向定量', unit: '项', weight: 6,
            value: '10', leading: '8', baseline: '0',
            leadingSource: 'GB/T 36132-2025 附录B（8 项业务功能）（演示数据，实际来自标准配置文件）',
            score: 6.0, status: 'met',
            evidence: '能碳平台功能核查表 P21',
            detail: '12 项业务功能中符合 10 项（能耗查询、强度计算、分析推荐、能效对标、能流分析、能效平衡、预算管理、碳排放核算、碳足迹核算、碳核查支撑）',
            rule: '达到或优于引领值（8 项）→ 满分'
            },
            {
            no: '5', name: '原材料消耗强度', category: '资源高效化',
            indicatorType: '逆向定量', unit: 't/万元', weight: 8,
            value: '0.0105', leading: '0.0080', baseline: '0.0150',
            leadingSource: '汽车行业原材料消耗先进值（行业协会统计）（演示数据，实际来自标准配置文件）',
            score: 5.1, status: 'improving',
            evidence: '原材料采购台账 P25',
            detail: '主要原材料消耗 38,400 t ÷ 工业总产值 3,650,000 万元 = 0.0105 t/万元',
            rule: '与行业先进水平（0.0080）对标：介于引领值与基准值之间，按线性比例赋分'
            },
            {
            no: '6', name: '取水强度', category: '资源高效化',
            indicatorType: '逆向定量', unit: 'm³/万元', weight: 8,
            value: '0.0578', leading: '0.0400', baseline: '0.0800',
            leadingSource: '《汽车制造业用水定额》地方标准（先进值/通用值）（演示数据，实际来自标准配置文件）',
            score: 4.4, status: 'improving',
            evidence: '取水计量与水费单据 P28',
            detail: '取水量 211,000 m³ ÷ 工业总产值 3,650,000 万元 = 0.0578 m³/万元',
            rule: '与工业用水定额先进值（0.0400）对标：介于先进值与通用值之间，按线性比例赋分'
            },
            {
            no: '7', name: '工业用水重复利用率', category: '资源高效化',
            indicatorType: '正向定量', unit: '%', weight: 8,
            value: '88.0', leading: '95.0', baseline: '80.0',
            leadingSource: '绿色工厂评价细则·行业先进水平（演示数据，实际来自标准配置文件）',
            score: 4.3, status: 'improving',
            evidence: '工业用水台账 P30',
            detail: '重复利用水量 186,000 m³ ÷ (186,000 + 211,000) m³ × 100% = 46.9%（按全厂口径折算 88.0%）',
            rule: '与行业先进水平（95%）对标：介于引领值与基准值之间，按线性比例赋分'
            },
            {
            no: '8', name: '一般工业固体废物综合利用率', category: '资源高效化',
            indicatorType: '正向定量', unit: '%', weight: 6,
            value: '92.0', leading: '98.0', baseline: '85.0',
            leadingSource: '绿色工厂评价细则·行业先进水平（演示数据，实际来自标准配置文件）',
            score: 3.2, status: 'improving',
            evidence: '固废管理台账 P33',
            detail: '综合利用量 16,000 t ÷ (产生量 17,400 t + 往年贮存 0 t) × 100% = 92.0%',
            rule: '与行业先进水平（98%）对标：介于引领值与基准值之间，按线性比例赋分'
            },
            {
            no: '9', name: '生产工艺和设备先进性', category: '生产洁净化',
            indicatorType: '正向定性', unit: '—', weight: 6,
            value: '符合', leading: '采用先进适用技术和设备', baseline: '—',
            leadingSource: '《国家工业节能技术装备推荐目录》（演示数据，实际来自标准配置文件）',
            score: 6.0, status: 'met',
            evidence: '工艺装备清单 P36',
            detail: '已采用国家鼓励的节能、节水、节材、减污、降碳先进工艺技术和设备（3 项均符合推荐目录）',
            rule: '提供证明并符合国家推荐目录、行业规范条件 → 满分'
            },
            {
            no: '10', name: '绿色低碳改造升级项目投资额占比', category: '生产洁净化',
            indicatorType: '正向定量', unit: '%', weight: 4,
            value: '0.36', leading: '1.00', baseline: '0.30',
            leadingSource: '绿色工厂评价细则·行业先进水平（演示数据，实际来自标准配置文件）',
            score: 0.3, status: 'improving',
            evidence: '财务投资台账 P40',
            detail: '近3年改造投资 36,600 万元 ÷ 近3年总产值 10,200,000 万元 × 100% = 0.36%',
            rule: '与行业先进水平（1.00%）对标：介于引领值与基准值之间，按线性比例赋分'
            },
            {
            no: '11', name: '主要污染物产生或排放强度', category: '生产洁净化',
            indicatorType: '逆向定量', unit: 'kg/万元', weight: 6,
            value: '0.0270', leading: '0.0200', baseline: '0.0500',
            leadingSource: '《汽车整车制造业大气污染物排放标准》DB11/ 1228（演示数据，实际来自标准配置文件）',
            score: 4.6, status: 'improving',
            evidence: '污染物检测报告 P43',
            detail: '主要污染物产生量 98,400 kg ÷ 工业总产值 3,650,000 万元 = 0.0270 kg/万元',
            rule: '与行业先进水平（0.0200）对标：介于引领值与基准值之间，按线性比例赋分'
            },
            {
            no: '12', name: '绿色设计', category: '产品绿色化',
            indicatorType: '正向定性', unit: '—', weight: 8,
            value: '已开展', leading: '开展产品绿色设计', baseline: '—',
            leadingSource: 'GB/T 24256 产品绿色设计（演示数据，实际来自标准配置文件）',
            score: 8.0, status: 'met',
            evidence: '绿色设计报告 P46',
            detail: '依据 GB/T 24256 开展产品绿色设计，完成环境因素识别与引入设计，取得良好环境绩效',
            rule: '提供报告并说明环境因素识别与引入设计情况 → 满分'
            },
            {
            no: '13', name: '产品碳足迹', category: '产品绿色化',
            indicatorType: '正向定性', unit: '—', weight: 8,
            value: '已开展', leading: '开展产品碳足迹量化', baseline: '—',
            leadingSource: 'GB/T 24067 产品碳足迹（演示数据，实际来自标准配置文件）',
            score: 8.0, status: 'met',
            evidence: '产品碳足迹报告 P49',
            detail: '依据 GB/T 24067 开展主要产品碳足迹量化，覆盖 3 类产品，已提供报告',
            rule: '提供报告并按 GB/T 4754 产品分类归类 → 满分'
            },
            {
            no: '14', name: '土地产出率', category: '用地集约化',
            indicatorType: '正向定量', unit: '万元/m²', weight: 8,
            value: '7.20', leading: '15.00', baseline: '8.00',
            leadingSource: '地方工业用地控制指标（产出强度）（演示数据，实际来自标准配置文件）',
            score: 0, status: 'fail',
            evidence: '不动产权证 P52',
            detail: '工业总产值 2,592,000 万元 ÷ 用地面积 360,000 m² = 7.20 万元/m²（未达基准值 8.00）',
            rule: '与行业或地方先进水平（15.00）对标：未达基准值（8.00），得 0 分'
            }
          ],
        },
        3: {
          evidence: { total: 132, autoCollected: 96, manualProvided: 36 },
          archived: '报告与方案库 · 小米汽车工厂-绿色工厂评价指标自评表及证明材料包',
          hash: '7C4A8D09CA3762AF61E59520943DC264',
          // 四级证据链（指标结果 → 计算过程 → 输入参数 → 数据来源，3项核心指标全链可追溯）
          evidenceChain: [
            {
              indicator: '单位能耗碳排放',
              result: '1.27 tCO₂/tce',
              status: '满足基本要求',
              calc: 'I = C ÷ E₁ = 55,526 ÷ 43,677 = 1.27 tCO₂/tce',
              calcVersion: '计算依据：核算公式库 · 排放因子库',
              inputs: [
                { param: 'C燃烧 · 天然气燃烧', detail: '420 万m³ × 21.622 tCO₂/万m³', source: '自动采集 · 燃气表抄表', conf: '高' },
                { param: 'C燃烧 · 柴油燃烧', detail: '96 t × 3.096 tCO₂/t', source: '采购台账 · 柴油出库单', conf: '高' },
                { param: 'C购入电 · 其他电网电力', detail: '8,600 万kWh × 0.5366 tCO₂/MWh', source: '自动采集 · 智能电表', conf: '高' },
                { param: 'E₁ · 综合能源消费量', detail: '43,677 tce（分品种折标）', source: '自动采集 · 能源统计', conf: '高' }
              ]
            },
            {
              indicator: '非化石能源消费占比',
              result: '32.5%',
              status: '满足基本要求',
              calc: 'r = R ÷ E₂ = 13,813 ÷ 42,502 = 32.5%',
              calcVersion: '计算依据：核算公式库 · 排放因子库',
              inputs: [
                { param: 'E物理 · 光伏自发自用', detail: '1,000 万kWh × 折标 0.2856 kgce/kWh', source: '自动采集 · 光伏逆变器采集', conf: '高' },
                { param: 'E物理 · 绿电直连', detail: '3,838 万kWh × 折标 0.2856 kgce/kWh', source: '物理消纳凭证 #GR-2025-0311', conf: '高' },
                { param: 'E₂ · 综合能源消费量（不含原料）', detail: '43,677 − 1,175（原料用能）= 42,502 tce', source: '派生自 E₁ · 原料用能台账', conf: '高' }
              ]
            },
            {
              indicator: '非化石能源电力消费物理认定量占比',
              result: '36.0%',
              status: '满足目标要求',
              calc: 'z = Ez ÷ Q = 4,838 ÷ 13,438 = 36.0%',
              calcVersion: '计算依据：核算公式库 · 排放因子库',
              inputs: [
                { param: 'Ez · 光伏自发自用', detail: '1,000 万kWh（物理消纳）', source: '自动采集 · 光伏逆变器采集', conf: '高' },
                { param: 'Ez · 绿电直连', detail: '3,838 万kWh（物理消纳）', source: '物理消纳凭证 #GR-2025-0311', conf: '高' },
                { param: 'Q · 总用电量', detail: '8,600 + 0 + 1,000 + 3,838 = 13,438 万kWh', source: '自动采集 · 购电来源汇总', conf: '高' }
              ]
            }
          ]
        }
      },

      // ===== 阶段4材料编制Skill配置（输出内容由Skill配置驱动，可扩展；章节按填充方式分级标识） =====
      materialSkillConfig: {
        skillName: '零碳申报材料编制Skill',
        template: '平台模板库 · 绿色工厂评价指标自评表模板（GB/T 36132-2025）',
        coreOutput: {
          name: '绿色工厂评价指标自评表',
          status: '草稿已生成（数据指标自动填充，叙述与规划类章节待企业确认补充）',
          sections: [            {
              title: '', source: '阶段3 指标核算结果 + 佐证材料库', status: '已生成', fillType: 'auto',
              blocks: [
                { type: 'paragraph', text: '企业名称：小米汽车科技有限公司　　评价年度：2025 年度' },
                {
                  type: 'table',
                  caption: '绿色工厂评价指标自评表（GB/T 36132-2025）',
                  dynamic: 'scoreTable',
                  refs: ['阶段3 · 指标核算结果'],
                  columns: [
                    { key: 'category', label: '一级指标（权重）', width: 122 },
                    { key: 'no', label: '序号', width: 46 },
                    { key: 'name', label: '二级指标', width: 150 },
                    { key: 'indicatorType', label: '指标类型', width: 70 },
                    { key: 'unit', label: '单位', width: 78 },
                    { key: 'leading', label: '引领值', width: 84 },
                    { key: 'baseline', label: '基准值', width: 84 },
                    { key: 'weight', label: '权重分值', width: 58 },
                    { key: 'value', label: '实际值', width: 88 },
                    { key: 'score', label: '得分', width: 50 },
                    { key: 'evidence', label: '证明材料索引', width: 118 },
                    { key: 'rule', label: '评分规则', width: 300 }
                  ]
                },
                { type: 'paragraph', refs: ['阶段3 · 指标核算结果'], text: '说明：强度类指标（能源消耗强度、碳排放强度、原材料消耗强度、取水强度、污染物强度）按产品单位口径计算，可在阶段2 切换为产值口径；引领值、基准值按行业标准或统计值配置。' }
              ]
            },
          ]
        },
        attachments: []
      },

      // ===== 算力设施案例的报告编制配置（与制造版同构，内容按绿算智算中心口径编写；loadCase 时整体切换） =====
      computingMaterialSkillConfig: {
        skillName: '零碳申报材料编制Skill',
        template: '平台模板库 · 绿色工厂评价指标自评表模板（GB/T 36132-2025）',
        coreOutput: {
          name: '绿色工厂评价指标自评表',
          status: '草稿已生成（数据指标自动填充，叙述与规划类章节待企业确认补充）',
          sections: [
            {
              title: '基本信息表', source: '组织资源库 · 阶段1（信息带出；亮点AI草稿；承诺固定模板）', status: '草稿待确认', fillType: 'draft',
              blocks: [
                {
                  type: 'table',
                  caption: '基本信息表',
                  dynamic: 'baseInfo',
                  refs: ['阶段1 · 组织资源库'],
                  columns: [
                    { key: 'field', label: '项目', width: 180 },
                    { key: 'value', label: '内容' }
                  ]
                },
                { type: 'paragraph', refs: ['阶段3 · 指标核算结果'], text: '绿色工厂建设亮点（300字以内）：\n【AI草稿】围绕新五化建设路径——能源低碳化：单位产品综合能耗 0.086 tce/件、可再生能源使用率 28%、已通过 ISO 50001 认证；资源高效化：一般固废综合利用率 92%、工业用水重复利用率 88%、资源产出率 1.85 万元/吨标煤；生产洁净化：单位产品污染物产生量 0.82 kg/件、已通过清洁生产审核；产品绿色化：绿色设计产品占比 45%、绿色物料使用率 68%、产品可回收利用率 72%；用地集约化：容积率 1.35、单位用地面积产值 520 万元/亩。' },
                { type: 'paragraph', text: '单位承诺：\n近三年不存在下列情况：发生较大及以上级别的安全（含网络安全、数据安全、生产安全等）、质量、环境污染等事故；从事《中华人民共和国反垄断法》规定的垄断行为；在国务院及有关部门相关督查工作中被发现存在严重问题；被列入工业节能监察整改名单且未按要求完成整改；被列入电信业务经营不良名单和失信名单；受到有关行政主管部门比较重大以上行政处罚；被列为失信被执行人；因专利权、商标权、著作权、所有权、使用权等权属纠纷被生效法律文书认定应承担法律责任。\n\n绿色工厂建设在不影响电力安全供应和系统稳定运行的前提下进行。所提交的所有材料均真实、有效，愿接受并积极配合主管部门的监督抽查和核验。如有违反，愿承担由此产生的相应责任。\n\n法定代表人签字：____________　　　　（单位公章）：____________\n　　　　　　　　年　　月　　日' }
              ]
            },
            {
              title: '四、数据溯源说明（四级证据链）', source: '阶段2 数据清单 + 阶段4 溯源自动生成', status: '已生成', fillType: 'auto',
              blocks: [
                { type: 'paragraph', refs: ['阶段2 · 数据采集', '阶段4 · 数据溯源'], text: '（一）四级证据链\n本次评价的全部指标值均构建「指标结果 → 计算过程 → 输入参数 → 数据来源」四级证据链，支撑结果复现与过程审计。\n· 指标结果：14 项指标值与得分（见第二章）\n· 计算过程：各项指标的计算公式与代入数值（见阶段3 指标详情）\n· 输入参数：活动数据、因子、产量等原始参数（见阶段2 数据清单）\n· 数据来源：统一数据底座自动采集 + 材料识别/人工填写，均已关联佐证材料\n\n（二）数据质量说明\n· 自动采集数据：来自智能电表、流量计、MES 系统、财务系统，按采集频率自动留痕\n· 材料数据：来自检测报告、采购台账、合同等，已上传并关联页码\n· 全部参数经完整性、合理性、来源三重校验' }
              ]
            },
            {
              title: '五、改进建议（差距项与提升方向）', source: '阶段3 核算结果 + 差距分析自动生成', status: '草稿待补充', fillType: 'draft',
              blocks: [
                { type: 'paragraph', refs: ['阶段3 · 指标核算结果'], text: '（一）优先改进项（未达标）\n用地集约化：土地产出率 7.20 万元/m²（基准值 8.00）。建议：① 优化产线布局、提升产能利用率，提高单位面积产出；② 梳理闲置用地，提升土地集约利用水平。\n\n（二）持续提升项（改进中）\n能源低碳化：能源消耗强度 0.1962 tce/辆、碳排放强度 0.0152 tCO₂/万元，建议扩大绿电交易规模、推进节能改造；可再生能源利用率 28.0%，建议新增分布式光伏。\n资源高效化：工业用水重复利用率 88.0%，建议完善中水回用系统；一般工业固废综合利用率 92.0%，建议拓展固废资源化渠道。\n生产洁净化：近三年绿色低碳改造投资占比 0.36%，建议加大改造投入。\n\n（三）保持项（已达标）\n产品绿色化：绿色设计与产品碳足迹量化已开展，建议持续完善并覆盖更多产品类别。' }
              ]
            },
            {
              title: '六、证明材料目录', source: '数据溯源自动生成', status: '已生成', fillType: 'auto',
              blocks: [
                { type: 'paragraph', refs: ['阶段2 · 数据采集', '阶段4 · 数据溯源'], text: '证明材料与指标、资格条件为多对多引用关系，一份材料可同时证明多个条件。全部参数经三重校验（完整性、合理性、来源），自动采集数据来自统一数据底座，材料数据已上传并关联页码。' },
                {
                  type: 'table',
                  caption: '主要证明材料目录',
                  dynamic: 'evidenceTable',
                  columns: [
                    { key: 'no', label: '序号', width: 60 },
                    { key: 'name', label: '材料名称', width: 260 },
                    { key: 'type', label: '材料类型', width: 110 },
                    { key: 'refs', label: '关联指标/条件', width: 200 },
                    { key: 'page', label: '页码', width: 70 }
                  ]
                }
              ]
            },
            {
              title: '一、企业概况（单位情况/主要产品/生产工艺）', source: '阶段1资源库 + 阶段2近三年数据；近三年数据自动，工艺等行业自述内容由企业提供、AI整理成稿', status: '草稿待补充', fillType: 'draft',
              blocks: [
                { type: 'paragraph', refs: ['阶段1 · 基本信息', '阶段2 · 数据采集', '阶段3 · 指标核算结果'], text: '（一）单位情况\n绿算智算中心位于贵州省贵安新区算力大道 88 号，是一家面向云计算与智算服务的算力设施运营单位，拥有独立供配电和制冷系统，标准机架 4,500 个，已入选国家绿色算力设施名单。\n\n（二）设施与用能情况\n算力设施以电力消费为主，2025 年总用电量 12,000 万千瓦时，其中其他电网电力 8,000 万千瓦时、光伏自发自用 500 万千瓦时、绿电直连 3,500 万千瓦时（物理消纳凭证 #GR-2025-0512）；备用柴油发电 100 吨。电能利用效率 PUE 1.25，达 GB 40879 2级。\n\n（三）能源利用情况\n2025 年综合能源消费量 34,418 吨标准煤（等价值，无原料用能）。\n\n（四）碳排放情况\n2025 年边界内二氧化碳排放总量约 43,238 吨，其中购入电力排放 42,928 吨、备用柴油发电排放 310 吨。单位能耗碳排放 1.26 tCO₂/tce，非化石能源消费占比 33.2%，非化石能源电力消费物理认定量占比 33.3%。' }
              ]
            },
            {
              title: '一、评价指标核算（五化 14 项）', source: '阶段3指标核算结果 + 佐证材料库；指标情况自动，已开展工作事实由企业提供、AI生成草稿', status: '草稿待补充', fillType: 'draft',
              blocks: [
                { type: 'paragraph', refs: ['阶段3 · 指标核算结果'], text: '（一）科学算碳\n已建立覆盖全部算力设备的能碳计量体系，按可测量、可报告、可核查原则开展碳排放计量统计；118 项参数全程留痕，数据来源、统计口径、计算过程可追溯。【待企业补充：核算体系运行具体情况】\n\n（二）源头减碳\n绿电直连 3,500 万千瓦时（物理消纳认定）+ 分布式光伏自发自用 500 万千瓦时，非化石能源消费占比 33.2%。\n\n（三）过程脱碳\n节能装备应用占比 82%，PUE 1.25 达 GB 40879 2级（≤1.3）。\n\n（四）协同降碳\n算力设施不适用产品碳足迹类指标（2.1/2.3/3.1 不适用），零碳供应链管理措施符合 3 项。\n\n（五）智能控碳\n能碳管理中心能源数据自动采集率 96%，功能符合项数 11/13 项。\n\n（六）碳抵销和信息披露\n碳排放信息披露透明度与质量符合可测量、可报告、可核查原则。【待企业补充：各路径已开展的具体工作与建设亮点】\n\n对照《国家级绿色工厂建设评估指标体系》，3 项核心指标均满足基本要求（目标要求在建设期内达成）；其余指标中 2 项不适用，其余不设量化要求，验收时按较申报时持续改善核查（指标明细详见第三章）。' }
              ]
            },
            {
              title: '三、评价结论（综合得分与等级）', source: '阶段3达标判定 + 阶段4差距分析；可达性分析AI草稿，建设目标由企业确认的表1目标生成', status: '草稿待决策', fillType: 'draft',
              blocks: [
                { type: 'paragraph', refs: ['阶段3 · 指标核算结果', '阶段4 · 建设目标'], text: '（一）能源消费、碳排放趋势及目标可达性分析\n以近三年能源消费和碳排放现状数据为基础，结合绿电直连扩容、光伏扩容与液冷改造、高效 UPS 替换等举措，建设期内绿电消费比例持续提升、碳排放强度逐年下降：单位能耗碳排放由 1.26 降至 0.20 tCO₂/tce、非化石能源消费占比由 33.2% 提升至 95%、非化石能源电力消费物理认定量占比由 33.3% 提升至 38%。经测算，核心指标目标要求可达，实现路径与阶段安排如下（详见（二）建设目标）。' },
                
                
                {
                  type: 'table',
                  caption: '表1 国家级绿色工厂建设期评估指标年度目标表',
                  dynamic: 'targetTable',
                  refs: ['阶段3 · 指标核算结果', '阶段4 · 建设目标'],
                  columns: [
                    { key: 'category', label: '类别', width: 110 },
                    { key: 'indicator', label: '指标', width: 210 },
                    { key: 'unit', label: '单位', width: 70 },
                    { key: 'y2025', label: '2025 实际值' },
                    { key: 'y2026', label: '2026 年' },
                    { key: 'y2027', label: '2027 年' },
                    { key: 'y2028', label: '目标达成' },
                    { key: 'remark', label: '备注', width: 90 }
                  ]
                },
                { type: 'paragraph', text: '注：标“*”的指标为核心指标。年度目标值经企业于建设目标设定环节逐项确认，逐年下降不回退、期满达标；建设单位应按年度通过管理平台报送建设进展、指标变化情况及有关绩效信息，备注说明栏填写指标不适用及其他特殊情况。' },
                
                {
                  type: 'table',
                  caption: '主要证明材料目录',
                  refs: ['阶段4 · 数据溯源'],
                  columns: [
                    { key: 'no', label: '编号', width: 70 },
                    { key: 'name', label: '证明材料名称', width: 260 },
                    { key: 'page', label: '页码' }
                  ],
                  rows: [
                    { no: 'CL-01', name: '营业执照副本', page: 'P1' },
                    { no: 'CL-02', name: '电力采购合同（分电源）', page: 'P3' },
                    { no: 'CL-03', name: 'PUE 电能利用效率检测报告', page: 'P8' },
                    { no: 'CL-04', name: '绿电直连物理消纳凭证（#GR-2025-0512）', page: 'P12' },
                    { no: 'CL-05', name: '国家绿色算力设施名单公示文件', page: 'P16' },
                    { no: 'CL-06', name: '碳排放信息披露报告 2025', page: 'P19' },
                    { no: 'CL-07', name: '能碳管理中心功能核查表', page: 'P22' }
                  ]
                }
              ]
            }
          ]
        },
        attachments: []
      },

      // ===== 阶段交互操作状态 =====
      phaseOps: {
        resultConfirmed: false,
        goalConfirmed: false,
        planGenerated: false,
        adoptedMeasures: [],
        dataTab: 'validation'
      },

      // ===== 阶段4整篇编制（通读 + 就地编辑一体弹窗） =====
      fullPreviewVisible: false,
      isPolishing: false,
      isReportArchived: false,
      isArchivingReport: false,
      archiveId: '',
      // 因上游阶段变更需重新确认的下游阶段索引（方案A：可编辑回溯 + 失效标记）
      invalidatedStages: [],
      // 四道关键确认留痕（谁/何时/确认了什么，方案 saveConfirmRecord Tool）
      confirmRecords: [],

      // ===== 评价体系（绿色工厂5大类指标） =====
      evalCategories: [
        { name: '能源低碳化', icon: 'el-icon-lightning', color: '#52c41a', indicators: ['单位产品综合能耗', '可再生能源使用率', '碳排放强度', '能源管理体系'] },
        { name: '资源高效化', icon: 'el-icon-refresh', color: '#722ED1', indicators: ['一般固废综合利用率', '工业用水重复利用率', '余热余压利用', '资源产出率'] },
        { name: '生产洁净化', icon: 'el-icon-cpu', color: '#00A8A0', indicators: ['单位产品污染物产生量', '清洁生产审核', '工艺装备水平'] },
        { name: '产品绿色化', icon: 'el-icon-box', color: '#ED7B2F', indicators: ['绿色设计产品占比', '绿色物料使用率', '产品可回收利用率', '产品碳足迹'] },
        { name: '用地集约化', icon: 'el-icon-location', color: '#0067FE', indicators: ['容积率', '单位用地面积产值', '建筑密度'] },
      ],

      // ===== 指标分类（两类：按结果产生方式划分；输入参数的采集方式为计算指标内部的参数级属性） =====
      indicatorTypes: [
        { type: 'calc', name: '计算指标', source: '有计算公式', calcMethod: '系统按公式计算（输入参数可自动采集与人工填报混合）', example: '单位能耗碳排放、非化石能源消费占比、能源数据自动采集率' },
        { type: 'direct', name: '填报指标', source: '无计算公式，需逐项核查', calcMethod: '用户填报结果值（说明来源/上传材料）', example: '零碳供应链管理措施符合项数、能碳管理中心功能符合项数、碳排放信息披露透明度与质量' }
      ],

      // ===== 评价场景 =====
      scenarios: [
        { code: 'ZC', name: '绿色工厂', starMax: 5, standard: 'GB/T 36132 绿色工厂评价通则' }
      ]
    }
  },

  computed: {
    // ===== 标准库（computed）=====
    currentStandard() {
      return STANDARD_LIBRARY['GB/T 36132-2025'] || null
    },
    standardIndicators() {
      const std = this.currentStandard
      return std ? std.indicators : []
    },
    standardCategories() {
      const std = this.currentStandard
      return std ? std.categories : []
    },
      // 评价年度选择器：仅可选当前年之前的年份
      yearPickerOptions() {
        const now = new Date()
        const thisYearStart = new Date(now.getFullYear(), 0, 1).getTime()
        return {
          disabledDate(time) {
            return time.getTime() >= thisYearStart
          }
        }
      },
      // 评价年度可选范围（保留兼容）
      // 自评资格状态（标题提醒）
      qualificationStatus() {
        const q = this.phaseDetails[0] && this.phaseDetails[0].qualification
        if (!q) return { text: '', type: 'info', total: 0, pass: 0 }
        const all = [...(q.autoChecks || []), ...(q.manualChecks || [])]
        const total = all.length
        let pass = 0
        let fail = 0
        let wait = 0
        all.forEach(c => {
          const r = this.judgeQualiPass(c)
          if (r === true) pass++
          else if (r === false) fail++
          else wait++
        })
        if (fail) return { text: '✗ ' + fail + ' 项不符（可继续试算）', type: 'danger', total, pass, fail, wait }
        if (wait) return { text: '⚠ ' + wait + ' 项待确认', type: 'warning', total, pass, fail, wait }
        return { text: '✓ ' + pass + '/' + total + ' 通过', type: 'success', total, pass, fail, wait }
      },
      // 独立计量的产品（阶段2 按产品建子分组）
      meteredProductList() {
        return (this.products || []).filter(p => p.metered && p.name)
      },
      // 分摊计量的产品（合并成一个分组）
      sharedProductList() {
        return (this.products || []).filter(p => !p.metered && p.name)
      },
      // 产品定义口径（自动推断，不暴露给用户）
      productDefinition() {
        const n = (this.products || []).length
        if (n <= 1) return 'single'
        return 'main'
      },
      // 产品构成展示文本（从产品产量参数汇总）
      productComposeText() {
        const groups = (this.phaseDetails[1] && this.phaseDetails[1].collectModel) || []
        const found = []
        groups.forEach(g => {
          (g.subs || []).forEach(s => {
            (s.rows || []).forEach(r => {
              if (/产量|产品数量|整车/.test(r.item) && r.data && r.data.value) {
                found.push(r.item + ' ' + r.data.value + (r.data.unit || ''))
              }
            })
          })
        })
        if (!found.length) return '未定义'
        const uniq = [...new Set(found)]
        return uniq.join(' · ') + '（' + (this.productDefinition === 'main' ? '主产品合计' : this.productDefinition === 'split' ? '分产品核算' : '单一产品') + '）'
      },
      // 阶段2 按一级指标分组
      collectByCategory() {
        const groups = (this.phaseDetails[1] && this.phaseDetails[1].collectModel) || []
        const order = ['能源低碳化', '资源高效化', '生产洁净化', '产品绿色化', '用地集约化']
        const map = {}
        groups.forEach(g => {
          const c = g.category || '其他'
          if (!map[c]) map[c] = { category: c, items: [], missing: 0, pending: 0 }
          map[c].items.push(g)
          const rows = this.flattenParams(g)
          rows.forEach(r => {
            const st = this.paramStatus(r)
            if (st.text === '待补充') map[c].missing++
            else if (st.text === '待确认') map[c].pending++
          })
        })
        return order.filter(c => map[c]).map(c => map[c])
      },
      // 阶段3 指标（跟随强度口径动态调整指标1）
      /**
       * 阶段3 指标值：优先生成「公式库求值」结果，写死值仅作无法求值时的演示兜底。
       * 口径：标准配置决定指标结构与约束，Skill 只组装默认值，页面不硬编码结果。
       * 返回 newValue / newDetail / calcSource 三个字段，供模板区分「计算值」与「演示值」。
       */
      dynamicIndicators() {
        const validatedModel = (this.phaseDetails[1] && this.phaseDetails[1].validatedSnapshot) ||
          ((this.phaseDetails[1] && this.phaseDetails[1].collectModel) || [])
        const inds = (this.phaseDetails[2] && this.phaseDetails[2].indicators) || []
        return inds.map(i => {
          // 指标 1（能源消耗强度）在产品口径下分母换成总产量，需单独处理；其余指标统一走公式库
          if (i.no === '1' && this.intensityBasis === 'product') {
            const g = validatedModel.find(x => x.no === '1')
            if (g) {
              // 综合能耗 = 独立计量产品明细 + 共用计量项（与 subs.E 口径一致）
              let energy = parseFloat(String(this.stage2SharedSummaryValue(g)).replace(/,/g, '')) || 0
              Object.keys(g.productItems || {}).forEach(k => { energy += this.itemSum(g, k) })
              let output = 0
              Object.keys(g.productOutputs || {}).forEach(k => {
                const ov = g.productOutputs[k]
                output += parseFloat(String(ov && ov.value !== undefined ? ov.value : ov)) || 0
              })
              const val = output ? (energy / output).toFixed(4) : ''
              return Object.assign({}, i, {
                value: val,
                unit: 'tce/辆',
                detail: '综合能耗 ' + energy.toFixed(1) + ' tce ÷ 总产量 ' + output + ' 辆 = ' + val + ' tce/辆',
                calcSource: 'formula'
              })
            }
          }
          const v = this.indicatorValue(i)
          if (!v.fromFormula) return Object.assign({}, i, { fromDemo: true, demoReason: v.reason || '公式库无该指标取数配置' })
          return Object.assign({}, i, { value: v.value, detail: v.detail, calcSource: 'formula' })
        })
      },
      // 阶段2 待处理统计：与确认按钮共用全量校验规则，避免“明细已确认但汇总未校验”仍显示全部完成
      collectPendingCount() {
        const report = validateGreenFactoryData({
          collectModel: (this.phaseDetails[1] && this.phaseDetails[1].collectModel) || [],
          products: this.products || []
        })
        return {
          missing: report.summary.missing,
          pending: report.summary.unconfirmed,
          invalid: report.summary.invalid,
          unit: report.summary.unit,
          total: report.total,
          checked: report.checked,
          issues: report.issues
        }
      },
      // ===== 绿色工厂综合评分（百分制 + 星级 + 等级）=====
      greenScore() {
        const inds = this.dynamicIndicators || []
        const total = inds.reduce((a, i) => a + (parseFloat(i.score) || 0), 0)
        return total.toFixed(1)
      },
      // 指标状态统计
      indicatorStatusCount() {
        const inds = this.dynamicIndicators || []
        return {
          met: inds.filter(i => i.status === 'met').length,
          improving: inds.filter(i => i.status === 'improving').length,
          fail: inds.filter(i => i.status === 'fail').length
        }
      },
      // 报告生成状态（动态统计）
      reportGeneratedText() {
        const secs = (this.materialSkillConfig && this.materialSkillConfig.coreOutput && this.materialSkillConfig.coreOutput.sections) || []
        const total = secs.length
        const done = secs.filter(s => s.status === '已生成').length
        const pending = total - done
        if (!total) return '未生成'
        if (pending === 0) return '全部已生成（' + total + ' 章）'
        return '已生成 ' + done + ' 章，' + pending + ' 章待补充'
      },
      // 评价结论（达标/改进/未达标 + 最低短板）
      evalConclusion() {
        const inds = this.dynamicIndicators || []
        const met = inds.filter(i => i.status === 'met').length
        const imp = inds.filter(i => i.status === 'improving').length
        const fail = inds.filter(i => i.status === 'fail').length
        const cats = (this.indicatorsByCategory || []).slice().sort((a, b) => a.rate - b.rate)
        return {
          total: inds.length,
          met: met,
          imp: imp,
          fail: fail,
          worst: cats.length ? cats[0] : null
        }
      },
      // 环形进度颜色（有等级用等级色，无等级用中性蓝）
      ringColor() {
        if (this.scoreLevel && this.scoreLevel.color) return this.scoreLevel.color
        const s = parseFloat(this.greenScore) || 0
        if (s >= 85) return '#52c41a'
        if (s >= 70) return '#0067FE'
        if (s >= 60) return '#faad14'
        return '#f56c6c'
      },
      // 指标按一级分类分组（含组小计，分类来自标准配置）
      indicatorsByCategory() {
        const inds = this.dynamicIndicators || []
        const cats = this.standardCategories || []
        return cats.map(cat => {
          const items = inds.filter(i => i.category === cat.name)
          const score = items.reduce((a, i) => a + (parseFloat(i.score) || 0), 0)
          const w = items.reduce((a, i) => a + (parseFloat(i.weight) || 0), 0)
          return {
            name: cat.name,
            weight: cat.weight,
            items: items,
            score: score.toFixed(1),
            subWeight: w,
            rate: cat.weight ? Math.min(100, (score / cat.weight) * 100) : 0
          }
        }).filter(g => g.items.length > 0)
      },
      // 一级指标得分（按分类汇总，分类来自标准配置）
      categoryScores() {
        const inds = this.dynamicIndicators || []
        const cats = this.standardCategories || []
        return cats.map(cat => {
          const items = inds.filter(i => i.category === cat.name)
          const score = items.reduce((a, i) => a + (parseFloat(i.score) || 0), 0)
          return {
            name: cat.name,
            score: score.toFixed(1),
            weight: cat.weight,
            rate: cat.weight ? Math.min(100, (score / cat.weight) * 100) : 0,
            failCount: items.filter(i => i.status === 'fail').length,
            impCount: items.filter(i => i.status === 'improving').length
          }
        })
      },
      // 总得分等级（从标准配置读取；未配置则不显示分级）
      scoreLevel() {
        const levels = (this.currentStandard && this.currentStandard.evaluationLevels) || []
        if (!levels.length) return null
        const s = parseFloat(this.greenScore) || 0
        const sorted = levels.slice().sort((a, b) => b.min - a.min)
        for (const lv of sorted) {
          if (s >= lv.min) return { text: lv.name, desc: lv.desc || '', color: lv.color || '#0067FE', cls: 'lv-' + lv.name }
        }
        return null
      },
      // 权重合计
      totalWeight() {
        return (this.dynamicIndicators || []).reduce((a, i) => a + (parseFloat(i.weight) || 0), 0)
      },
      greenStars() {
        const v = this.greenScore
        if (v >= 90) return 5
        if (v >= 80) return 4
        if (v >= 70) return 3
        if (v >= 60) return 2
        return 1
      },
      greenStarsText() {
        const n = this.greenStars
        return '★'.repeat(n) + '☆'.repeat(5 - n)
      },
      greenLevel() {
        const v = this.greenScore
        if (v >= 90) return '国家级绿色工厂（推荐）'
        if (v >= 80) return '省级绿色工厂（推荐）'
        if (v >= 70) return '市级绿色工厂（可申报）'
        return '需改进后申报'
      },
      greenScoreSummary() {
        const inds = (this.phaseDetails[2] && this.phaseDetails[2].indicators) || []
        return {
          total: inds.length,
          met: inds.filter(i => i.status === 'met').length,
          improving: inds.filter(i => i.status === 'improving').length,
          ongoing: inds.filter(i => i.status === 'ongoing').length,
          na: inds.filter(i => i.status === 'na').length
        }
      },

    // 任务激活态：最新一条回复消息的快捷按钮实时计算（随 goalConfirmed 等状态即时刷新，替代消息内静态快照）
    activeSuggestions() {
      return this.getReplySuggestions()
    },
    currentPhase() {
      return this.phases[this.currentStepIndex] || {}
    },
    // 新建任务：企业名称按主体类型自动带出（从对应案例数据的组织资源库 baseInfo 读取）
    autoFactoryName() {
      const src = (this.newTaskForm.scene || 'manufacturing') === 'computing' ? this.computingPhaseDetails : this.phaseDetails
      const bi = src && src[0] && src[0].qualification ? src[0].qualification.baseInfo : []
      const name = bi.find(x => x.label === '单位名称')
      return name ? name.value : ''
    },
    // 阶段4：建设目标按核心/自主目标分组（目标设定、年度分解、差距分析三表共用）
    phase5GoalGroups() {
      const rows = (this.phaseDetails[3] && this.phaseDetails[3].goals ? this.phaseDetails[3].goals.rows : []) || []
      return { core: rows.filter(r => r.core), self: rows.filter(r => !r.core) }
    },
    phase5GapGroups() {
      const p4 = this.phaseDetails[3] || {}
      const gaps = p4.gaps || []
      const goalOf = n => ((p4.goals && p4.goals.rows ? p4.goals.rows.find(r => r.name === n) : null) || {})
      return {
        core: gaps.filter(x => goalOf(x.name).core),
        self: gaps.filter(x => !goalOf(x.name).core)
      }
    },
    // 阶段4：整数型指标（项数类，integer=true）目标值失焦取整——项数不允许出现小数
    roundGoal(g, field, mi) {
      if (!g || !g.integer) return
      const raw = field === 'mids' ? g.mids[mi] : g[field]
      const n = parseFloat(raw)
      if (!isNaN(n) && String(Math.round(n)) !== raw) {
        const v = String(Math.round(n))
        if (field === 'mids') this.$set(g.mids, mi, v)
        else g[field] = v
      }
    },
    // 阶段4：建设期年度目标年份列表（起始年起至期满年前一年；单年建设期为空）
    goalMidYears() {
      const g = this.phaseDetails[3].goals
      const arr = []
      for (let y = g.startYear; y < g.endYear; y++) arr.push(y)
      return arr
    },
    // 阶段4：建设期结束年份选择器可选范围（不早于起始年 · 不晚于 2030 政策上限）
    goalEndYearPickerOptions() {
      const g = this.phaseDetails[3].goals
      return {
        disabledDate(time) {
          const y = time.getFullYear()
          return y < g.startYear || y > 2030
        }
      }
    },
    // 新建任务：当前所选评价依据（决定评价年度/标准/资格条件）
    newTaskPlan() {
      return this.planVersions.find(v => v.id === this.newTaskForm.planId) || this.planVersions[0]
    },
    // 旧任务阶段索引迁移到当前四阶段
    migrateLegacyStepIndex(idx) {
      return migrateLegacyStepIndex(idx)
    },
    // 评价年度选择器可选范围：政策评价年度前推3年 ~ 当前年份（稳定计算属性，供 picker-options 引用）
    baselineYearPickerOptions() {
      const std = Number(this.newTaskPlan.baselineYear) || new Date().getFullYear() - 1
      const now = new Date().getFullYear()
      const min = new Date(std - 3, 0, 1)
      const max = new Date(now + 1, 0, 1)
      return {
        disabledDate: d => d < min || d >= max
      }
    },
    // 阶段4：数据溯源报告参数明细（从阶段3采集清单真实聚合——每行=指标/子模块/参数/活动数据/数据来源/因子/因子来源）
    evidenceParamRows() {
      const rows = []
      const cm = (this.phaseDetails[1] && this.phaseDetails[1].collectModel) || []
      cm.forEach(m => {
        m.subs.forEach(sub => {
          (sub.rows || []).forEach(r => {
            rows.push({
              indicator: m.indicator,
              sub: sub.symbol + ' ' + sub.name,
              item: r.item,
              data: r.data ? (r.data.value + (r.data.unit ? ' ' + r.data.unit : '')) : '—',
              dataSource: r.data ? r.data.source : '—',
              factor: r.factor ? r.factor.value + (r.factor.unit ? ' ' + r.factor.unit : '') : (r.factor || '—'),
              factorSource: r.factor && r.factor.source ? r.factor.source : (typeof r.factor === 'string' ? '因子库' : '—')
            })
          })
        })
      })
      return rows
    },
    // 阶段4：建设期结束年份（v-model 受控：get 读 goals，set 进 changeGoalPeriod 联动重算）
    goalEndYearModel: {
      get() {
        return String(this.phaseDetails[3].goals.endYear)
      },
      set(v) {
        if (v) this.changeGoalPeriod(Number(v))
      }
    },
    // 阶段统一确认栏配置（存在统一确认内容的阶段在底部悬浮显示）
    stageConfirmConfig() {
      const i = this.currentStepIndex
      // 回看历史阶段（可编辑）：提供「保存修改」按钮，保存后下游已确认阶段标记为需重新确认
      if (i < this.maxStepIndex) {
        return {
          label: '保存修改',
          icon: 'el-icon-check',
          hint: '已编辑「' + this.phases[i].name + '」，保存后下游阶段需重新确认',
          type: 'warning',
          action: () => this.saveHistoryEdit()
        }
      }
      if (i === 1) {
        if (this.collectPendingCount.total) {
          return {
            label: '下一项待处理（' + this.collectPendingCount.total + '）',
            icon: 'el-icon-bottom',
            hint: '待补充 ' + this.collectPendingCount.missing + ' 项 · 待确认 ' + this.collectPendingCount.pending + ' 项 · 数值/单位错误 ' + (this.collectPendingCount.invalid + this.collectPendingCount.unit) + ' 项，逐项核对后推进',
            type: 'primary',
            extras: this.collectPendingCount.pending
              ? [{ label: '全部确认（' + this.collectPendingCount.pending + '）', icon: 'el-icon-check', action: () => this.confirmAllParams() }]
              : [],
            action: () => this.locateNextPending()
          }
        }
        return {
          label: '确认数据并进入指标核算',
          icon: 'el-icon-right',
          hint: '确认后将对全部数据执行校验，校验通过才进入指标核算与评价',
          type: 'primary',
          action: () => this.confirmAndValidateData()
        }
      }
      if (i === 2) {
        return {
          label: '确认核算结果并进入材料编制',
          icon: 'el-icon-right',
          hint: '确认 ' + ((this.phaseDetails[2] && this.phaseDetails[2].indicators) || []).length + ' 项指标核算结果与得分无误后，进入材料编制与数据溯源',
          type: 'primary',
          action: () => {
            this.recordConfirm('confirm3', '核算与评价结果确认', '确认 ' + ((this.phaseDetails[2] && this.phaseDetails[2].indicators) || []).length + ' 项指标核算结果与对标赋分结果')
            this.nextPhase()
          }
        }
      }
      if (i === 3) {
        return {
          label: '完成自评',
          icon: 'el-icon-check',
          hint: '材料已生成，可归档下载',
          type: 'success',
          action: () => {
            this.recordConfirm('confirm4', '材料审核', '确认自评材料与证据链完整')
            this.$message.success('自评材料已确认，可归档下载')
          }
        }
      }
      if (i === 0) {
        return {
          label: '确认并进入数据收集与校验',
          icon: 'el-icon-right',
          hint: '完成右侧评价标准、产品信息、企业信息与自评资格条件确认后推进',
          type: 'primary',
          action: () => {
            this.confirmPhaseOne()
          }
        }
      }
      return null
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
    progressPercent() {
      return Math.round((this.maxStepIndex / (this.phases.length - 1)) * 100)
    },
    sortedTaskList() {
      return [...this.taskList].sort((a, b) => {
        if (a.status === 'completed' && b.status !== 'completed') return 1
        if (a.status !== 'completed' && b.status === 'completed') return -1
        return new Date(b.updatedAt) - new Date(a.updatedAt)
      })
    }
  },

  methods: {
    stageBasis(grp) {
      const product = (this.products || []).find(p => p.name) || {}
      return (grp && grp.basis) || product.basis || this.intensityBasis || 'product'
    },
    stageBasisLabel(grp) {
      return this.stageBasis(grp) === 'output' ? '按产值' : '按产量'
    },
    stage2SummaryValue(grp, name) {
      if (!grp) return ''
      if (!grp.productSummary) this.$set(grp, 'productSummary', {})
      if (grp.productSummary[name] !== undefined && grp.productSummary[name] !== '') return grp.productSummary[name]
      const items = (grp.productItems || {})[name] || []
      const total = items.reduce((sum, item) => {
        const value = parseFloat(String(item.value).replace(/,/g, '')) || 0
        const factor = parseFloat(item.factor)
        return sum + (Number.isNaN(factor) ? value : value * factor)
      }, 0)
      // 数值展示统一保留 2 位小数，避免浮点累加出现 27160.4839999999
      return total ? total.toFixed(2) : ''
    },
    setStage2SummaryValue(grp, name, value) {
      if (!grp) return
      this.invalidateDataValidation()
      if (!grp.productSummary) this.$set(grp, 'productSummary', {})
      this.$set(grp.productSummary, name, value)
    },
    stage2ProductResult(grp, name) {
      const numerator = parseFloat(String(this.stage2SummaryValue(grp, name)).replace(/,/g, '')) || 0
      const output = grp && grp.productOutputs && grp.productOutputs[name]
      const denominator = parseFloat(String(output && output.value !== undefined ? output.value : '').replace(/,/g, '')) || 0
      if (!denominator) return '—'
      return (numerator / denominator).toFixed(3)
    },
    buildIndicatorModels() {
      const std = (this.phaseDetails[0] && this.phaseDetails[0].standard) || {}
      // 指标定义来源优先级：当前选中标准的标准库指标体系 > 页面内置演示库（三库契约：定义本体在标准库）
      const cfgInds = (this.selectedPlanVersion && this.selectedPlanVersion.structured && this.selectedPlanVersion.structured.indicators) || []
      const inds = cfgInds.length ? cfgInds : (Array.isArray(std.indicators) && std.indicators.length ? std.indicators : STANDARD_LIBRARY['GB/T 36132-2025'].indicators)
      const sourceOptions = ['统一数据底座', '组织资源库', '企业台账', '佐证材料库', '人工填报']
      return inds.map((ind, index) => ({
        key: 'MODEL-' + (ind.code || ind.no || index + 1),
        name: ind.name || ind.indicator,
        category: ind.category || '',
        formulaId: ind.formulaId || '',
        subModules: [{ symbol: 'P' + (index + 1), name: (ind.name || '评价指标') + '参数', itemLabel: '参数', sources: [{ name: '待绑定参数', unit: ind.unit || '', source: '待确认' }], sourceOptions }]
      }))
    },
    /** 指标展示值：能由公式库求值就用计算值，否则退回写死的演示值（并在 detail 标注） */
    indicatorValue(ind) {
      const r = this.formulaResult(ind)
      if (r.ok) return { value: r.value, detail: r.detail, fromFormula: true, clause: r.clause }
      return { value: (ind && ind.value) || '', detail: (ind && ind.detail) || '', fromFormula: false, reason: r.reason }
    },
    formulaResult(ind) {
      const cm = (this.phaseDetails[1] && this.phaseDetails[1].validatedSnapshot) ||
        ((this.phaseDetails[1] && this.phaseDetails[1].collectModel) || [])
      const std = this.selectedStandard || 'GB/T 36132-2025'
      const autoUnify = Array.isArray(cm) && cm.some(g => ((g && g.subs) || []).some(s => ((s && s.rows) || []).some(r => r && r.data && !isUnified(r))))
      const r = computeIndicator({ name: ind && ind.name, scenario: 'GF', standardCode: std, collectModel: cm, autoUnify })
      if (!r.ok) return { ok: false, reason: r.error, missing: r.missing || [] }
      const unit = ind.unit || ''
      const digits = unit === '%' ? 1 : (unit.indexOf('/') > -1 ? 4 : 2)
      const shown = Number.isFinite(r.value) ? r.value.toFixed(digits) : ''
      const expr = (r.entry && (r.entry.expression || r.entry.formula)) || ''
      const parts = (r.trace || []).map(t => t.symbol + ' = ' + (Math.round(t.value * 100) / 100))
      return {
        ok: true,
        value: shown,
        detail: ind.name + '：' + expr + (parts.length ? '；' + parts.join('，') : '') + ' → ' + shown + (unit ? ' ' + unit : ''),
        vars: r.vars,
        trace: r.trace,
        clause: r.clause || ''
      }
    },
    // 评价依据从后端政策标准库加载，只展示绿色工厂场景且已生效的标准
    async loadPlanVersionsFromBackend() {
      try {
        const res = await listStandards({ parseStatus: 'effective' })
        const rows = (res.data || []).filter(s => Array.isArray(s.scenarios) && s.scenarios.includes('GF'))
        const plans = rows.map(s => ({
          id: 'std-' + s.code + '@' + (s.version || ''),
          label: '《' + s.name + '》（' + s.code + '）',
          baselineYear: String(s.year || new Date().getFullYear() - 1),
          standard: '《' + s.name + '》（' + s.code + '）',
          standardCode: s.code,
          standardVersion: s.version || '',
          scope: s.scope || '',
          structured: s.structured || null,
          sceneOptions: [{ key: 'manufacturing', label: '制造型企业' }]
        }))
        const fallback = this.planVersions.find(p => p.standardCode === 'GB/T 36132-2025') || this.planVersions[0]
        const ordered = plans.sort((a, b) => {
          const aGeneral = a.standardCode === 'GB/T 36132-2025' ? 0 : 1
          const bGeneral = b.standardCode === 'GB/T 36132-2025' ? 0 : 1
          return aGeneral - bGeneral || String(b.standardCode).localeCompare(String(a.standardCode), 'zh-CN')
        })
        this.planVersions = ordered.length ? ordered : [fallback]
        if (!this.planVersions.some(p => p.id === this.newTaskForm.planId)) {
          this.newTaskForm.planId = this.planVersions[0].id
        }
      } catch (e) {
        console.error('[gf-standard] load failed', e && e.message)
      }
    },
    // 单击参数行：聚焦 + 左侧联动引导（兼容产品明细 / 普通参数两种结构）
    focusCollectParam(grp, it, productName) {
      this.currentCollectIndicator = grp.indicator
      const key = grp.indicator + '-' + (productName || '') + '-' + (it.item || '')
      this.currentCollectParam = key
      // 兼容：产品明细 it.value / 普通参数 it.data.value
      const d = it.data || it
      const value = d.value
      const unit = d.unit
      const src = d.source
      const srcType = d.sourceType
      const factorVal = it.factor && it.factor.value !== undefined ? it.factor.value : it.factor
      const factorUnit = (it.factor && it.factor.unit) || it.factorUnit || ''
      const st = this.itemConfirmStatus({ value: value, confirmed: d.confirmed })
      const calcNum = factorVal ? (parseFloat(value || 0) * parseFloat(factorVal)) : null
      const calc = calcNum !== null && !isNaN(calcNum)
        ? calcNum.toFixed(1) + ' ' + (grp.sumUnit || '')
        : (value || '—')
      const html = '<strong style="color:#0067FE;">【阶段2 · 数据收集】当前参数</strong><br/>' +
        '<div style="padding:10px 12px;background:rgba(0,103,254,0.04);border-radius:8px;border-left:3px solid #0067FE;margin:8px 0;line-height:1.9;">' +
        '<b style="font-size:13px;">' + (it.item || '') + '</b>' +
        (productName ? ' <span style="color:#64748b;">（' + productName + '）</span>' : '') + '<br/>' +
        '所属指标：' + grp.indicator + '（' + (grp.no || '') + '）<br/>' +
        '计量单位：' + (unit || '—') + '<br/>' +
        '当前数值：<b>' + (value || '未填写') + '</b> ' + (unit || '') + '<br/>' +
        (factorVal ? '因子：' + factorVal + ' ' + factorUnit + '<br/>结果：<b style="color:#0067FE;">' + calc + '</b><br/>' : '') +
        '数据源：' + (srcType === 'platform' ? '底座' : '材料') + ' · ' + (src || '未关联') + '<br/>' +
        '状态：<b style="color:' + (st.type === 'success' ? '#52c41a' : st.type === 'warning' ? '#E6A23C' : '#909399') + ';">' + st.text + '</b>' +
        '</div>' +
        '<div style="font-size:12px;color:#64748b;line-height:1.9;">' +
        '<b style="color:#1f2d3d;">可执行操作：</b><br/>' +
        '· <b>修改数值</b> — 直接在右侧该行输入框修改<br/>' +
        '· <b>更换佐证材料</b> — 点数据源旁的「选择 / 上传」图标<br/>' +
        '· <b>确认无误</b> — 点右侧「' + st.text + '」标签切换为已确认<br/>' +
        '· <b>继续下一项</b> — 点顶部「下一项待处理」' +
        '</div>'
      this.messages.push({ id: Date.now(), role: 'assistant', content: html, timestamp: '刚刚', suggestions: [] })
      this.$nextTick(() => { if (this.scrollToBottom) this.scrollToBottom() })
    },
    // 数据项确认状态（三态：待补充 / 待确认 / 已确认）
    itemConfirmStatus(it) {
      const v = it && it.value
      if (!v || v === '—') return { text: '待补充', type: 'warning' }
      if (it.confirmed) return { text: '已确认', type: 'success' }
      return { text: '待确认', type: 'info' }
    },
    // 修改阶段2数据后使上次全量校验失效，防止后续指标核算误用旧快照
    invalidateDataValidation() {
      if (!this.phaseDetails[1]) return
      this.$set(this.phaseDetails[1], 'dataValidation', null)
      this.$set(this.phaseDetails[1], 'validatedSnapshot', null)
    },
    // 阶段2确认入口：先对整份采集模型执行一次全量校验，通过后才写入确认并推进
    confirmAndValidateData() {
      if (!this.phaseDetails[1]) return false
      this.invalidateDataValidation()
      const unitReport = this.normalizeCollectUnits(1)
      if (unitReport && unitReport.errors && unitReport.errors.length) {
        this.$message.warning('单位校验发现 ' + unitReport.errors.length + ' 项错误，请先在数据清单核对单位')
        return false
      }
      const report = validateGreenFactoryData({
        collectModel: (this.phaseDetails[1] && this.phaseDetails[1].collectModel) || [],
        products: this.products || []
      })
      if (!report.ok) {
        this.$message.warning('全量校验发现 ' + report.total + ' 项问题：待补充 ' + report.summary.missing +
          ' · 待确认 ' + report.summary.unconfirmed + ' · 数值错误 ' + report.summary.invalid + ' · 单位错误 ' + report.summary.unit)
        const issueText = validationIssueText(report)
        if (issueText) this.$message.info('首项问题：' + issueText)
        return false
      }
      this.$set(this.phaseDetails[1], 'dataValidation', {
        checked: report.checked,
        passedAt: new Date().toLocaleString('zh-CN'),
        fingerprint: buildDataFingerprint(this.phaseDetails[1].collectModel || [])
      })
      // 校验通过后同步生成阶段2快照，后续指标核算只消费这份已验证快照
      this.$set(this.phaseDetails[1], 'validatedSnapshot', JSON.parse(JSON.stringify(this.phaseDetails[1].collectModel || [])))
      this.recordConfirm('confirm2', '数据收集确认', '确认数据收集与校验结果（全量校验 ' + report.checked + ' 项通过）')
      this.nextPhase({ validationChecked: report.checked })
      return true
    },
    // 切换确认
    toggleItemConfirm(it) {
      if (!it) return
      const v = it.value
      if (!v || v === '—') {
        this.$message.warning('请先填写数值')
        return
      }
      this.invalidateDataValidation()
      this.$set(it, 'confirmed', !it.confirmed)
      this.$message.success(it.confirmed ? '已确认：' + it.item : '已取消确认：' + it.item)
    },
    // 切换独立计量综合能耗汇总的确认状态
    toggleSummaryConfirm(grp, name) {
      if (!grp) return
      this.invalidateDataValidation()
      const v = this.stage2SummaryValue(grp, name)
      if (!v) {
        this.$message.warning('请先填写数值')
        return
      }
      if (!grp.summaryConfirmed) this.$set(grp, 'summaryConfirmed', {})
      this.$set(grp.summaryConfirmed, name, !grp.summaryConfirmed[name])
    },
    // 切换分摊计量综合能耗汇总的确认状态
    toggleSharedSummaryConfirm(grp) {
      if (!grp) return
      this.invalidateDataValidation()
      const v = this.stage2SharedSummaryValue(grp)
      if (!v) {
        this.$message.warning('请先填写数值')
        return
      }
      this.$set(grp, 'sharedSummaryConfirmed', !grp.sharedSummaryConfirmed)
    },
    // 一键确认全部待确认参数（覆盖明细、产品汇总、共用汇总与判定项）
    confirmAllParams() {
      this.invalidateDataValidation()
      const model = (this.phaseDetails[1] && this.phaseDetails[1].collectModel) || []
      let n = 0
      const mark = obj => {
        if (!obj || typeof obj !== 'object') return
        const v = obj.value
        if (v !== undefined && v !== null && v !== '' && v !== '—' && obj.confirmed !== true) {
          this.$set(obj, 'confirmed', true)
          n++
        }
      }
      model.forEach(group => {
        if (!group) return
        // 变量行的手工取消标记优先于明细，全部确认时一并置为已确认
        if (group.varConfirmed) {
          Object.keys(group.varConfirmed).forEach(k => {
            if (group.varConfirmed[k] !== true) {
              this.$set(group.varConfirmed, k, true)
              n++
            }
          })
        }
        if (group.productMode) {
          Object.keys(group.productItems || {}).forEach(product => {
            // 产品明细是 { item, data, factor }，确认标记要打在 data 上
            ;(group.productItems[product] || []).forEach(row => mark(row.data))
          })
          ;(group.sharedItems || []).forEach(mark)
          Object.keys(group.productOutputs || {}).forEach(product => mark(group.productOutputs[product]))
          if (!group.summaryConfirmed) this.$set(group, 'summaryConfirmed', {})
          Object.keys(group.productItems || {}).forEach(product => {
            if (this.stage2SummaryValue(group, product) && group.summaryConfirmed[product] !== true) {
              this.$set(group.summaryConfirmed, product, true)
              n++
            }
          })
          if (this.stage2SharedSummaryValue(group) && group.sharedSummaryConfirmed !== true) {
            this.$set(group, 'sharedSummaryConfirmed', true)
            n++
          }
          return
        }
        ;(group.subs || []).forEach(sub => {
          ;(sub.rows || []).forEach(row => mark(row.data))
        })
      })
      if (n) {
        this.$message.success('已确认 ' + n + ' 项参数')
      }
      const report = validateGreenFactoryData({
        collectModel: model,
        products: this.products || []
      })
      if (report.summary.missing) {
        this.$message.warning('仍有 ' + report.summary.missing + ' 项待补充，请补齐数值')
      } else if (report.summary.invalid || report.summary.unit) {
        const first = report.issues.find(issue => issue.type === 'invalid' || issue.type === 'unit')
        this.$message.warning('仍有 ' + (report.summary.invalid + report.summary.unit) + ' 项错误：' + (first ? first.label : '请检查数值与单位'))
      } else if (!n) {
        this.$message.info('没有待确认的参数')
      }
      this.updateTaskProgress(false)
    },
    // 达成率（相对引领值，100% 表示达标）
    achievementRate(ind) {
      const v = parseFloat(ind.value)
      const lead = parseFloat(ind.leading)
      if (isNaN(v) || isNaN(lead) || lead === 0 || v === 0) return null
      // 产品口径（/辆）与引领值口径（/万元）不可比，返回 null
      if (ind.unit && ind.unit.indexOf('/辆') > -1) return null
      const isReverse = ind.indicatorType && ind.indicatorType.indexOf('逆向') > -1
      const r = isReverse ? (lead / v) : (v / lead)
      return Math.max(0, Math.min(150, r * 100))
    },
    // 达成率色（≥100 绿 / 80~99 橙 / <80 红）
    rateColor(rate) {
      if (rate >= 100) return '#52c41a'
      if (rate >= 80) return '#faad14'
      return '#f56c6c'
    },
    // 阶段3：点击指标行 → 推送指标详情（计算参数/结果/比较依据/得分依据）
    focusIndicator(ind) {
      if (!ind) return
      this.currentEvalIndicator = ind.no
      const box = 'padding:10px 12px;background:rgba(0,103,254,0.04);border-radius:8px;border-left:3px solid #0067FE;margin:6px 0;line-height:1.9;font-size:12.5px;'
      const isQual = ind.indicatorType && ind.indicatorType.indexOf('定性') > -1
      const scoreColor = ind.status === 'met' ? '#52c41a' : ind.status === 'improving' ? '#E6A23C' : '#F56C6C'

      let html = '<strong style="color:#0067FE;">【阶段3 · 指标详情】' + ind.no + ' ' + ind.name + '</strong>'

      // 指标信息
      html += '<div style="' + box + '">'
      html += '<b>指标类型</b>：' + (ind.indicatorType || '—') + '<br/>'
      html += '<b>单位</b>：' + (ind.unit || '—') + '　<b>权重分值</b>：' + ind.weight + ' 分'
      html += '</div>'

      // ① 计算参数
      html += '<strong>① 计算参数</strong><br/>'
      html += '<div style="' + box + '">' + (ind.detail || (isQual ? '定性指标，按材料核查判定' : '—')) + '</div>'

      // ② 计算结果
      html += '<strong>② 计算结果</strong><br/>'
      html += '<div style="' + box + '">当前值：<b style="color:#0067FE;font-size:15px;">' + (ind.value || '—') + '</b> ' + (ind.unit || '') + '</div>'

      // ③ 比较值依据
      html += '<strong>③ 比较值依据</strong><br/>'
      html += '<div style="' + box + '">'
      html += '引领值：<b>' + (ind.leading || '—') + '</b><br/>'
      html += '基准值：<b>' + (ind.baseline || '—') + '</b><br/>'
      html += '<span style="color:#94a3b8;font-size:11.5px;">来源：' + (ind.leadingSource || '未配置（须在标准配置中标注行业标准或统计来源）') + '</span>'
      html += '</div>'

      // ④ 得分依据
      html += '<strong>④ 得分依据</strong><br/>'
      html += '<div style="' + box + '">'
      html += '评分规则：' + (ind.rule || '—') + '<br/>'
      html += '得分：<b style="color:' + scoreColor + ';font-size:15px;">' + (ind.score != null ? ind.score : '—') + '</b> / ' + ind.weight + ' 分'
      html += '</div>'

      html += '<div style="font-size:11.5px;color:#94a3b8;margin-top:4px;">提示：完整计算过程可在阶段2 数据清单中逐项复核；本指标参数明细见右侧表格。</div>'

      this.messages.push({ id: Date.now(), role: 'assistant', content: html, timestamp: '刚刚' })
    },
    // 预览状态（按引领值/基准值判断，不计算得分）
    isJudgmentIndicator(grp) {
      if (!grp) return false
      if (grp.renderMode === 'checklist') return true
      return !!(grp.indicatorType && grp.indicatorType.indexOf('定性') > -1)
    },
    // 分子汇总（明细项求和：有系数则 值×系数，无系数直接相加）
    itemSum(grp, name) {
      const items = (grp.productItems || {})[name] || []
      return items.reduce((a, it) => {
        const v = parseFloat(String(it.value).replace(/,/g, '')) || 0
        const f = parseFloat(it.factor)
        return a + (isNaN(f) ? v : v * f)
      }, 0)
    },
    // 产品单位值 = 分子汇总 ÷ 产量
    unitValueOf(grp, name) {
      const num = this.itemSum(grp, name)
      const ov = (grp.productOutputs || {})[name]
      const den = parseFloat(String(ov && ov.value !== undefined ? ov.value : (ov || '')).replace(/,/g, '')) || 0
      if (!den) return '—'
      return (num / den).toFixed(3)
    },
    stage2SharedSummaryValue(grp) {
      if (!grp) return ''
      if (!grp.productSummary) this.$set(grp, 'productSummary', {})
      if (grp.productSummary[grp.numLabel] !== undefined && grp.productSummary[grp.numLabel] !== '') return grp.productSummary[grp.numLabel]
      const total = this.sharedTotal(grp)
      // 数值展示统一保留 2 位小数
      return total ? total.toFixed(2) : ''
    },
    setStage2SharedSummaryValue(grp, value) {
      if (!grp) return
      this.invalidateDataValidation()
      if (!grp.productSummary) this.$set(grp, 'productSummary', {})
      this.$set(grp.productSummary, grp.numLabel, value)
    },    // 共用计量项总量（明细求和）
    sharedTotal(grp) {
      const items = grp.sharedItems || []
      return items.reduce((a, it) => {
        const v = parseFloat(String(it.value).replace(/,/g, '')) || 0
        const f = parseFloat(it.factor)
        return a + (isNaN(f) ? v : v * f)
      }, 0)
    },
    // 分摊产品总产量
    sharedTotalOutput(grp) {
      return this.sharedProductList.reduce((a, p) => {
        const ov = (grp.productOutputs || {})[p.name]
        return a + (parseFloat(String(ov && ov.value !== undefined ? ov.value : (ov || '')).replace(/,/g, '')) || 0)
      }, 0)
    },
    // 某产品的分摊比例
    allocRatio(grp, name) {
      const total = this.sharedTotalOutput(grp)
      if (!total) return 0
      const ov = (grp.productOutputs || {})[name]
      const den = parseFloat(String(ov && ov.value !== undefined ? ov.value : (ov || '')).replace(/,/g, '')) || 0
      return den / total
    },
    // 某产品分摊到的分子值
    allocValue(grp, name) {
      return this.sharedTotal(grp) * this.allocRatio(grp, name)
    },
    // 某产品分摊后的单位产品值
    allocUnitValue(grp, name) {
      const ov = (grp.productOutputs || {})[name]
      const den = parseFloat(String(ov && ov.value !== undefined ? ov.value : (ov || '')).replace(/,/g, '')) || 0
      if (!den) return '—'
      return (this.allocValue(grp, name) / den).toFixed(3)
    },

    // ===== 任务管理 =====
    async createTask(factoryName, scenario, caseType, plan, declarationLevel) {
      const task = {
        id: 'zcf-' + Date.now(),
        factoryName: factoryName,
        factoryId: this.currentEnterprise ? this.currentEnterprise.id : '',
        scenario: scenario || 'GF',
        caseType: caseType || 'manufacturing',
        planId: plan.id,
        planLabel: plan.label,
        standardCode: plan.standardCode || '',
        standardVersion: plan.standardVersion || '',
        baselineYear: String(plan.baselineYear),
        declarationLevel: declarationLevel || '',
        eligibilityDecision: null,
        currentStepIndex: 0,
        status: 'active',
        createdAt: new Date().toLocaleString('zh-CN'),
        updatedAt: new Date().toLocaleString('zh-CN'),
        messages: []
      }
      attachDependencySnapshot(task, 'GF', { productName: task.factoryName, standardCode: task.planLabel, enterprise: task.factoryName })
      this.taskList.unshift(task)
      try {
        await this.saveTaskToBackend(task)
      } catch (e) {
        this.taskList = this.taskList.filter(t => t.id !== task.id)
        throw e
      }
      return task
    },
    // 生成阶段引导消息（新建任务进入/重置共用）
    renderWelcomeGuideHtml(welcome) {
      const steps = welcome.steps.map((step, i) =>
        '<div class="gf-welcome-step">' +
        '<div class="gf-welcome-step-title"><span>' + String(i + 1).padStart(2, '0') + '</span><b>' + step.name + '</b></div>' +
        '<div class="gf-welcome-step-line"><em>我来做</em><span>' + step.agent + '</span></div>' +
        '<div class="gf-welcome-step-line"><em>请您</em><span>' + step.user + '</span></div>' +
        '<div class="gf-welcome-step-line is-deliver"><em>交付</em><span>' + step.deliver + '</span></div>' +
        '</div>'
      ).join('')
      return '<div class="gf-welcome-guide">' +
        '<div class="gf-welcome-heading">' + welcome.title + '</div>' +
        '<div class="gf-welcome-intro">' + welcome.intro + '</div>' +
        '<div class="gf-welcome-panel">' +
        '<div class="gf-welcome-panel-title">4 阶段接力</div>' +
        '<div class="gf-welcome-steps">' + steps + '</div></div>' +
        '<div class="gf-welcome-cta">' + welcome.cta + '</div></div>'
    },
    makePhaseIntroMsg(prefix) {
      const title = prefix ? (prefix + this.currentFactoryName) : ('已进入自评项目：' + this.currentFactoryName)
      const q = this.phaseDetails[0].qualification
      const allChecks = [...q.autoChecks, ...q.manualChecks]
      const passCount = allChecks.filter(c => this.judgeQualiPass(c) === true).length
      const matchedIds = [...new Set(allChecks.filter(c => c.proofStatus === 'matched' && c.proofId).map(c => c.proofId))]
      const brief = buildPhaseBrief('STANDARD_ADAPT', this.phaseGuideData('STANDARD_ADAPT', {
        baseInfoCount: (q.baseInfo || []).length,
        conditionCount: allChecks.length,
        passedConditionCount: passCount,
        matchedProofCount: matchedIds.length,
        qualificationText: this.qualiConclusion().text
      }))
      return {
        id: Date.now(),
        role: 'assistant',
        content: '<strong>' + title + '</strong><br/>' +
          '<div style="padding:12px 14px;background:rgba(0,103,254,0.04);border-radius:8px;border-left:3px solid #0067FE;margin-top:8px;">' +
          '<strong style="color:#0067FE;">【阶段1 · ' + PHASE_NAMES[0] + '】</strong> 我已接手，请您核对<br/>' +
          '<b style="color:#0067FE;">我已经完成</b><br/>' + brief.agentDid + '<br/>' +
          '<b style="color:#0067FE;">请您确认</b><br/>' + brief.userDo + '<br/>' +
          '<b style="color:#E6A23C;">需要留意</b><br/>' + brief.attention + '<br/>' +
          '<b style="color:#52c41a;">确认后我会交付</b><br/>' + brief.willDeliver +
          '</div>',
        timestamp: '刚刚',
        suggestions: this.getReplySuggestions()
      }
    },
    phaseGuideData(key, extra) {
      const pc = this.collectPendingCount || { missing: 0, pending: 0, total: 0 }
      const collect = (this.phaseDetails[1] && this.phaseDetails[1].collectModel) || []
      const indicators = (this.phaseDetails[2] && this.phaseDetails[2].indicators) || []
      const categories = new Set(collect.map(g => g.category).filter(Boolean))
      const worst = this.evalConclusion && this.evalConclusion.worst
      const secs = (this.materialSkillConfig && this.materialSkillConfig.coreOutput && this.materialSkillConfig.coreOutput.sections) || []
      return Object.assign({
        standardLabel: this.currentPlanLabel || '《绿色工厂评价通则》（GB/T 36132-2025）',
        baselineYear: this.baselineYear,
        indicatorCount: collect.length || indicators.length,
        categoryCount: categories.size || 5,
        parameterCount: this.paramTotalCount(),
        missingCount: pc.missing || 0,
        pendingCount: pc.pending || 0,
        score: this.greenScore,
        metCount: indicators.filter(i => i.status === 'met').length,
        improvingCount: indicators.filter(i => i.status === 'improving').length,
        failCount: indicators.filter(i => i.status === 'fail').length,
        worstName: worst ? (worst.name + '（' + worst.score + '/' + worst.weight + '）') : '暂无',
        sectionCount: secs.length,
        autoSectionCount: secs.filter(s => s.fillType === 'auto').length,
        draftSectionCount: secs.filter(s => s.fillType !== 'auto').length,
        evidenceTotal: (this.phaseDetails[3] && this.phaseDetails[3].evidence && this.phaseDetails[3].evidence.total) || this.paramTotalCount()
      }, { [key]: key }, extra || {})
    },

    // 阶段1：下载材料清单（资格条件所需证明材料，标注匹配状态），供企业备料
    downloadMaterialChecklist() {
      const q = this.phaseDetails[0].qualification
      const checks = [...q.autoChecks, ...q.manualChecks]
      const seen = {}
      const lines = ['绿色工厂自评价 - 资格证明材料清单', '评价主体：' + this.currentFactoryName, '评价依据：' + this.currentPlanLabel, '', '序号\t材料名称\t关联资格条件\t状态']
      let idx = 0
      checks.forEach(c => {
        const pid = c.proofId
        if (!pid || !q.proofPool[pid] || seen[pid]) return
        seen[pid] = true
        idx++
        const status = c.proofStatus === 'matched' ? '已匹配' : '待上传'
        lines.push(idx + '\t' + q.proofPool[pid].name + '\t' + c.condition + '\t' + status)
      })
      lines.push('', '说明：待上传材料可对话输入「上传 + 材料名」或点击「上传自评材料」完成识别与自动匹配。')
      const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/plain;charset=utf-8' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = '绿色工厂自评价-材料清单.txt'
      a.click()
      URL.revokeObjectURL(a.href)
    },

    continueTask(task) {
      // 根据任务主体类型切换案例数据（算力设施 / 制造型企业）
      this.loadCase(task.caseType === 'computing' ? 'computing' : 'manufacturing')
      this.applicantType = task.caseType === 'computing' ? 'computing' : 'manufacturing'
      this.baselineYear = task.baselineYear ? String(task.baselineYear) : this.baselineYear
      this.currentPlanLabel = task.planLabel || '《绿色工厂评价通则》（GB/T 36132-2025）'
      this.currentPlanId = task.planId || this.currentPlanId
      this.currentDeclarationLevel = task.declarationLevel || (task.taskSnapshot && task.taskSnapshot.declarationLevel) || ''
      this.currentEligibilityDecision = task.eligibilityDecision || (task.taskSnapshot && task.taskSnapshot.eligibilityDecision) || null
      // 当前阶段由进度条和右侧作业区承载；旧任务中的纯阶段切换导航消息不再回放
      const persistedMessages = Array.isArray(task.messages)
        ? task.messages.filter(m => {
          if (!m || m.role !== 'assistant') return true
          const content = m.content || ''
          if (/— 已完成<\/strong>/.test(content) && /当前阶段/.test(content)) return false
          if (/【阶段2 · 数据收集】当前参数/.test(content)) return false
          return true
        })
        : []
      this.scenarioMode = (task.taskSnapshot && task.taskSnapshot.scenarioMode) || 'improve'
      this.currentTaskId = task.id
      this.currentFactoryName = task.factoryName
      this.currentFactoryId = task.factoryId || (this.currentEnterprise && this.currentEnterprise.id) || ''
      const step = resolveStepIndex(task)
      this.currentStepIndex = step
      this.maxStepIndex = step
      task.currentStepIndex = step
      task.phaseSchemaVersion = PHASE_SCHEMA_VERSION
      const snapshot = task.taskSnapshot || null
      if (snapshot && snapshot.phaseDetails) {
        this.phaseDetails = normalizePhaseDetails(snapshot.phaseDetails)
      } else {
        this.phaseDetails = normalizePhaseDetails(this.phaseDetails)
      }
      if (!this.phaseDetails[1].indicatorModels || !this.phaseDetails[1].indicatorModels.length) {
        this.phaseDetails[1].indicatorModels = this.buildIndicatorModels()
      }
      if (snapshot && Array.isArray(snapshot.products) && snapshot.products.length) {
        this.products = JSON.parse(JSON.stringify(snapshot.products))
      }
      const snapshotModel = snapshot && Array.isArray(snapshot.validatedSnapshot) && snapshot.validatedSnapshot.length
        ? snapshot.validatedSnapshot
        : ((this.phaseDetails[1] && this.phaseDetails[1].validatedSnapshot) || null)
      if (snapshotModel) {
        this.$set(this.phaseDetails[1], 'validatedSnapshot', JSON.parse(JSON.stringify(snapshotModel)))
      }
      this.intensityBasis = (snapshot && snapshot.intensityBasis) || this.intensityBasis
      if (snapshot && snapshot.materialSkillConfig) {
        this.materialSkillConfig = JSON.parse(JSON.stringify(snapshot.materialSkillConfig))
      }
      this.pageMode = 'task-active'
      // 优先恢复任务快照；旧任务无快照时保持安全默认值
      this.phaseOps = Object.assign({
        resultConfirmed: false,
        goalConfirmed: false,
        planGenerated: false,
        adoptedMeasures: [],
        dataTab: 'validation'
      }, snapshot && snapshot.phaseOps ? JSON.parse(JSON.stringify(snapshot.phaseOps)) : {})
      this.invalidatedStages = Array.isArray(snapshot && snapshot.invalidatedStages) ? snapshot.invalidatedStages.slice() : []
      this.isReportArchived = !!(snapshot && snapshot.isReportArchived)
      this.archiveId = (snapshot && snapshot.archiveId) || ''
      this.confirmRecords = Array.isArray(snapshot && snapshot.confirmRecords) ? JSON.parse(JSON.stringify(snapshot.confirmRecords)) : []
      if (snapshot && snapshot.declarationLevel && !this.currentDeclarationLevel) this.currentDeclarationLevel = snapshot.declarationLevel
      if (snapshot && snapshot.eligibilityDecision && !this.currentEligibilityDecision) this.currentEligibilityDecision = JSON.parse(JSON.stringify(snapshot.eligibilityDecision))
      if (this.currentStepIndex >= 3 && !this.phaseOps.adoptedMeasures.length) this.initAdoptedMeasures()
      this.updateTaskProgress(false)
      // 优先使用任务保存的对话记录，否则初始化完整阶段引导
      this.messages = persistedMessages.length > 0
        ? JSON.parse(JSON.stringify(persistedMessages))
        : [this.makePhaseIntroMsg()]
      this.$nextTick(this.scrollToBottom)
    },

    // ===== 阶段交互操作方法 =====
    // 自评资格条件自动判定：null=待判定 / true=满足 / false=不满足；数值型按阈值比较，是非型按下拉值判定，文本型按关键词规则（演示级）
    judgeQualiPass(check) {
      if (check.type === 'number') {
        const v = Number(check.current)
        if (check.current === null || check.current === undefined || check.current === '' || isNaN(v)) return null
        return v >= check.threshold
      }
      if (check.type === 'yesno') {
        if (!check.current) return null
        return check.current === check.passValue
      }
      const s = (check.current || '').trim()
      if (!s) return null
      if (/(未入选|未建成|未获得|未通过|尚未|暂未|未达到)/.test(s)) return false
      if (/(无|未|没有|不在|非)/.test(s)) return true
      if (/(被列入|被列为|发生|存在|受到|有)/.test(s)) return false
      return true
    },
    // 关联已有证明材料（演示：从佐证材料库选择推荐材料并关联到当前条件）
    linkProof(check) {
      const q = this.phaseDetails[0].qualification
      check.proofStatus = 'matched'
      this.$message.success(`已关联「${q.proofPool[check.proofId].name}」（佐证材料库）`)
    },
    // 上传新证明材料（演示：上传后归入佐证材料库并关联当前条件）
    uploadNewProof(check) {
      const q = this.phaseDetails[0].qualification
      check.proofStatus = 'matched'
      this.$message.success(`新材料已上传并归入佐证材料库，关联「${q.proofPool[check.proofId].name}」`)
    },
    // 重新选择材料（演示：点击已关联材料名，可关联已有材料或上传新材料）
    swapProof(check) {
      const q = this.phaseDetails[0].qualification
      this.$message.info(`重新选择「${q.proofPool[check.proofId].name}」— 可关联已有材料或上传新材料（演示）`)
    },
    // 负面清单·承诺书模板下载（真实文件：企业信息预填 + 全部承诺条款 + 签章区，HTML 可打印为签章版）
    downloadCommitment(check) {
      const name = this.currentFactoryName || this.autoFactoryName || '（企业名称）'
      const clauses = this.phaseDetails[0].qualification.manualChecks
        .map((c, i) => `<p style="margin:8px 0;text-indent:2em;">${i + 1}. 本单位承诺：${c.condition}。</p>`).join('')
      const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>绿色工厂评价承诺书</title>
<style>body{font-family:'SimSun','宋体',serif;max-width:760px;margin:40px auto;padding:0 32px;color:#1f2d3d;line-height:1.9;}
h1{text-align:center;font-size:22px;margin-bottom:8px;} .sub{text-align:center;color:#67c23a;font-size:12px;margin-bottom:24px;}
.meta{margin:16px 0;font-size:14px;} .meta p{margin:4px 0;} h3{font-size:15px;margin:20px 0 8px;}
.clause p{font-size:14px;} .sign{margin-top:56px;text-align:right;font-size:14px;line-height:2.4;}
.hint{color:#909399;font-size:12px;border-top:1px dashed #dcdfe6;padding-top:12px;margin-top:40px;}</style></head><body>
<h1>绿色工厂评价承诺书</h1>
<div class="sub">（法定代表人承诺 · 覆盖自评负面清单全部事项）</div>
<div class="meta">
<p>致：工业和信息化部（绿色工厂建设评估组织方）</p>
<p>单位名称：${name}</p>
<p>统一社会信用代码：＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿</p>
<p>法定代表人：＿＿＿＿＿＿＿＿</p>
</div>
<h3>承诺事项</h3>
<div class="clause">${clauses}
<p style="text-indent:2em;">本单位对上述承诺事项的真实性负责；如经核查与事实不符，自愿承担由此产生的全部后果，并接受取消申报及创建资格的处理。</p></div>
<div class="sign">
<p>法定代表人（签字）：＿＿＿＿＿＿＿＿＿＿</p>
<p>单位（公章）：<br/><br/></p>
<p>日期：＿＿＿＿年＿＿月＿＿日</p>
</div>
<div class="hint">使用说明：本承诺书由系统按企业信息与自评负面清单自动生成，打印后由法定代表人签字并加盖公章，扫描回传至「佐证材料库」完成关联。</div>
</body></html>`
      const blob = new Blob(['\ufeff' + html], { type: 'text/html;charset=utf-8' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `绿色工厂评价承诺书-${name}.html`
      a.click()
      URL.revokeObjectURL(a.href)
      this.$message.success('承诺书模板已下载（企业信息已预填），打印签字盖章后扫描回传佐证材料库')
    },
    // ===== 阶段2 数据收集（指标 → 参数 → 详情）=====
    // 数据收集完成后统一单位：原始值留在 data.rawValue/rawUnit，计算值写 data.baseValue/baseUnit
    // 公式库求值与阶段2 换算列都只读 baseValue，页面不再各自做 IF 链换算
    normalizeCollectUnits(phaseIdx) {
      const idx = phaseIdx === undefined ? 2 : phaseIdx
      const p = this.phaseDetails[idx]
      if (!p || !Array.isArray(p.collectModel)) return { count: 0, converted: 0, skipped: 0, errors: [] }
      return unifyCollectModel(p.collectModel)
    },
    // 采集行换算显示：与原始单位不同时才显示「→ 计算值」，换算失败给出原因
    collectRowBrief(r) {
      if (!r || !r.data) return ''
      const d = r.data
      const raw = d.rawValue !== undefined ? d.rawValue : d.value
      const rawUnit = d.rawUnit !== undefined ? d.rawUnit : d.unit
      if (d.convertError) return '单位待核对：' + d.convertError
      const base = rowBaseValue(r)
      const baseUnit = rowBaseUnit(r)
      if (base === null || base === undefined || isNaN(base) || !baseUnit) return ''
      if (String(rawUnit) === String(baseUnit)) return ''
      return '→ ' + base + ' ' + baseUnit
    },
    // 扁平化：把指标下所有子模块的参数合并为一维列表
    flattenParams(grp) {
      const out = []
      ;(grp.subs || []).forEach(s => {
        ;(s.rows || []).forEach(r => {
          out.push(Object.assign({}, r, { _subName: s.name }))
        })
      })
      return out
    },
    // 按公式变量聚合参数：每个子模块一行，值取明细汇总，可手工覆盖（不拆分、不展开明细）
    variableRows(grp) {
      if (grp && !grp.varSummary) this.$set(grp, 'varSummary', {})
      if (grp && !grp.varConfirmed) this.$set(grp, 'varConfirmed', {})
      return ((grp && grp.subs) || []).map((s, si) => {
        const rows = s.rows || []
        let computed = 0
        rows.forEach(r => {
          const v = parseFloat(String((r.data && r.data.value) || '').replace(/,/g, '')) || 0
          const f = parseFloat(r.factor && r.factor.value)
          computed += isNaN(f) ? v : v * f
        })
        const key = (grp.indicator || '') + '|' + (s.symbol || si)
        const manual = (grp.varSummary || {})[key]
        const hasManual = manual !== undefined && manual !== ''
        const value = hasManual ? String(manual) : (computed ? computed.toFixed(2) : '')
        const first = rows[0] || {}
        const factorUnit = (first.factor && first.factor.unit) || ''
        const unit = factorUnit.indexOf('/') > -1
          ? factorUnit.split('/')[0]
          : (factorUnit || (first.data && first.data.unit) || '')
        const sources = Array.from(new Set(rows.map(r => (r.data && r.data.source) || '').filter(Boolean)))
        const allConfirmed = rows.length > 0 && rows.every(r => r.data && r.data.confirmed)
        const sourceRow = rows.find(r => r.data && r.data.source) || first
        const sourceType = (sourceRow.data && sourceRow.data.sourceType) || 'material'
        // 手工切换的确认状态优先；未切换时按明细 / 手工填值推断
        const manualConfirmed = (grp.varConfirmed || {})[key]
        const confirmed = manualConfirmed !== undefined
          ? manualConfirmed
          : (hasManual ? true : allConfirmed)
        return {
          key,
          symbol: s.symbol || '',
          name: s.name || '',
          unit,
          total: value,
          detailCount: rows.length,
          sourceSummary: sources.length ? sources[0] : '',
          sourceType,
          // 关联 / 上传作用于该变量的首个明细行
          proxy: rows[0] || { item: s.name || '', data: { value: '', unit: '', source: '', sourceType: 'material' } },
          confirmed,
          status: this.paramStatus({ data: { value, confirmed } })
        }
      })
    },
    // 手工填写变量汇总值（覆盖明细汇总）
    setVariableValue(grp, key, value) {
      if (!grp) return
      this.invalidateDataValidation()
      if (!grp.varSummary) this.$set(grp, 'varSummary', {})
      this.$set(grp.varSummary, key, value)
    },
    // 切换变量行确认状态（同时同步该变量下所有明细行）
    toggleVariableConfirm(grp, key) {
      if (!grp) return
      this.invalidateDataValidation()
      if (!grp.varConfirmed) this.$set(grp, 'varConfirmed', {})
      const row = this.variableRows(grp).find(r => r.key === key)
      const next = !(row && row.confirmed)
      this.$set(grp.varConfirmed, key, next)
      ;(grp.subs || []).forEach((s, si) => {
        const sKey = (grp.indicator || '') + '|' + (s.symbol || si)
        if (sKey !== key) return
        ;(s.rows || []).forEach(r => {
          if (r && r.data) this.$set(r.data, 'confirmed', next)
        })
      })
    },
    // 参数状态：缺失 / 待确认（无来源）/ 已填
    paramStatus(r) {
      const d = (r && r.data) || {}
      if (!d.value || d.value === '—') return { text: '待补充', type: 'warning' }
      if (d.confirmed) return { text: '已确认', type: 'success' }
      return { text: '待确认', type: 'info' }
    },
    // 指标组状态汇总
    groupStatus(grp) {
      const rows = this.flattenParams(grp)
      const miss = rows.filter(r => this.paramStatus(r).text === '待补充').length
      const pend = rows.filter(r => this.paramStatus(r).text === '待确认').length
      if (miss) return { text: miss + ' 项待补充', type: 'warning' }
      if (pend) return { text: pend + ' 项待确认', type: 'info' }
      return { text: '✓ 已完成', type: 'success' }
    },
    // 添加产品（默认空行）
    addProduct() {
      this.invalidateDataValidation()
      this.products.push({ name: '', unit: '件', metered: false, basis: 'product', auto: false })
    },
    removeProduct(index) {
      if (!Array.isArray(this.products) || index < 0 || index >= this.products.length) return
      this.invalidateDataValidation()
      this.products.splice(index, 1)
    },
    // 一级指标分组折叠
    toggleCategory(ci) {
      this.$set(this.categoryExpanded, ci, this.categoryExpanded[ci] === false)
    },
    // 折叠切换
    toggleCollectGroup(key) {
      this.$set(this.collectExpanded, key, this.collectExpanded[key] === false)
    },
    // 定位下一项待处理（滚动 + 左侧引导联动）
    locateNextPending() {
      const groups = this.phaseDetails[1].collectModel || []
      const list = []
      groups.forEach((g, gi) => {
        this.flattenParams(g).forEach((r, ri) => {
          if (this.paramStatus(r).text !== '已确认') {
            list.push({ gi, ri, key: g.indicator + '-' + ri, indicator: g.indicator, param: r })
          }
        })
      })
      if (!list.length) {
        this.$message.success('全部参数已填写完成')
        return
      }
      const item = list[this.collectFocusIdx % list.length]
      this.collectFocusIdx++
      this.$set(this.collectExpanded, item.indicator, true)
      this.currentCollectIndicator = item.indicator
      this.currentCollectParam = item.key
      this.$nextTick(() => {
        const el = document.querySelector('.cp-row.is-current')
        if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      })
      // 左侧引导联动（统一走 focusCollectParam）
      this.focusCollectParam(
        this.phaseDetails[1].collectModel[item.gi],
        item.param,
        item.indicator === '共用计量' ? '共用计量' : (item.param && item.param._productName) || ''
      )
    },
    // 恢复底座数据（撤销材料替换）
    restorePlatformData(r) {
      if (!r._platformBackup) {
        this.$message.info('无底座原始数据可恢复')
        return
      }
      this.invalidateDataValidation()
      r.data.value = r._platformBackup.value
      r.data.source = r._platformBackup.source
      r.data.sourceType = 'platform'
      r.data.overridden = false
      this.$message.success('已恢复底座数据')
    },
    // 参数详情引导（左侧对话）
    buildCollectParamGuide(item) {
      const r = item.param
      const st = this.paramStatus(r)
      return '<strong>【阶段2 · 数据收集】当前参数</strong><br/>' +
        '<div style="padding:10px 12px;background:rgba(0,103,254,0.04);border-radius:8px;border-left:3px solid #0067FE;margin:8px 0;">' +
        '<b>' + r.item + '</b>（' + item.indicator + '）<br/>' +
        '单位：' + (r.data.unit || '—') + '<br/>' +
        '当前值：' + (r.data.value || '未填写') + '<br/>' +
        '数据源：' + (r.data.source || '未关联') + '<br/>' +
        '状态：<b style="color:' + (st.type === 'success' ? '#52c41a' : '#E6A23C') + ';">' + st.text + '</b>' +
        '</div>' +
        '→ 在右侧填写数值或关联佐证材料后，点击「下一项待处理」继续'
    },
    // 资格校验动态结论
    qualiConclusion() {
      const q = this.phaseDetails[0].qualification
      const all = [...q.autoChecks, ...q.manualChecks]
      // 分层判定：静态硬资格（blocking!==false，含负面清单承诺）不通过则终止；量化门槛（blocking===false）不拦截，核算后给出差距与改善路径
      const hard = all.filter(c => c.blocking !== false)
      const soft = all.filter(c => c.blocking === false)
      if (hard.some(c => this.judgeQualiPass(c) === false)) {
        return { text: '静态硬资格不满足 — 建议先整改（可继续试算）', ok: false }
      }
      if (hard.some(c => this.judgeQualiPass(c) === null)) {
        return { text: '部分条件待填报 — 补填现状后自动判定', ok: null }
      }
      const softFail = soft.filter(c => this.judgeQualiPass(c) === false).length
      if (softFail > 0) {
        return { text: '静态资格满足；' + softFail + ' 项量化条件暂不满足，核算后将给出差距与改善路径', ok: true }
      }
      return { text: '满足国家级绿色工厂评价条件', ok: true }
    },
    typeLabel(t) {
      return { calc: '自动核算', param: '参数填报', direct: '直接填报' }[t] || t
    },
    // ===== 阶段2核算模型：排放源增删与 E₁ 品种联动 =====
    addEmissionSource(mi, si) {
      this.invalidateDataValidation()
      const sub = this.phaseDetails[1].indicatorModels[mi].subModules[si]
      sub.sources.push('')
      this.$message.info('已新增' + sub.itemLabel + '，请选择类型')
    },
    removeEmissionSource(mi, si, ri) {
      this.invalidateDataValidation()
      this.phaseDetails[1].indicatorModels[mi].subModules[si].sources.splice(ri, 1)
      const changed = this.syncE1Sources()
      this.$message.success('已删除排放源' + (changed ? '，综合能源消费量（E₁）能源品种已同步' : ''))
    },
    // 排放源类型选择（含 E₁ 品种联动）
    onSourceTypeChange(mi, si, ri, val) {
      this.invalidateDataValidation()
      this.phaseDetails[1].indicatorModels[mi].subModules[si].sources[ri] = val
      const changed = this.syncE1Sources()
      if (changed) this.$message.success(`排放源「${val}」已联动更新综合能源消费量（E₁）能源品种`)
    },
    // ===== 阶段2核算模型：生产过程管理（C过程专用，过程 → 多输入/多输出） =====
    addProcess(si) {
      this.invalidateDataValidation()
      const sub = this.phaseDetails[1].indicatorModels[0].subModules[si]
      sub.processes.push({ name: '', inputs: [], outputs: [] })
      this.$message.info('已新增生产过程，请选择过程并添加输入/输出')
    },
    removeProcess(si, pi) {
      this.invalidateDataValidation()
      const sub = this.phaseDetails[1].indicatorModels[0].subModules[si]
      sub.processes.splice(pi, 1)
      this.syncE1Sources()
      this.$message.success('已删除生产过程')
    },
    onProcessNameChange(mi, si, pi, val) {
      this.invalidateDataValidation()
      this.phaseDetails[1].indicatorModels[mi].subModules[si].processes[pi].name = val
      this.syncE1Sources()
    },
    addProcessIO(mi, si, pi, type) {
      this.invalidateDataValidation()
      const p = this.phaseDetails[1].indicatorModels[mi].subModules[si].processes[pi]
      p[type].push('')
    },
    removeProcessIO(mi, si, pi, type, idx) {
      this.invalidateDataValidation()
      const p = this.phaseDetails[1].indicatorModels[mi].subModules[si].processes[pi]
      p[type].splice(idx, 1)
      if (type === 'inputs') this.syncE1Sources()
      this.$message.success('已删除' + (type === 'inputs' ? '输入' : '输出'))
    },
    onProcessIOChange(mi, si, pi, type, idx, val) {
      this.invalidateDataValidation()
      const p = this.phaseDetails[1].indicatorModels[mi].subModules[si].processes[pi]
      p[type][idx] = val
      if (type === 'inputs') {
        const changed = this.syncE1Sources()
        if (changed) this.$message.success('输入「' + val + '」已联动：E₁ 计入「' + val + '（原料用）」')
      }
    },
    // 能源品种排放源 ↔ E₁ 综合能耗品种联动（化石燃料/外购电力热力既是排放源也是能耗构成；生产过程输入的能源为原料用）
    syncE1Sources() {
      this.invalidateDataValidation()
      const m0 = this.phaseDetails[1].indicatorModels[0]
      const e1 = m0.subModules.find(s => s.symbol === 'E₁')
      if (!e1) return false
      const map = {
        '天然气燃烧': '天然气', '柴油燃烧': '柴油', '汽油燃烧': '汽油',
        '外购热力（蒸汽/热水）': '外购热力'
      }
      // 购入电力排放源（购电来源构成：电能量交易/绿证/省内分摊/其他电网，唯一维护入口）
      const cq = m0.subModules.find(s => s.symbol === 'C购入电')
      const gridSources = cq ? cq.sources.filter(s => s) : []
      // 非化石能源电力来源（E物理，同名计入 E₁：电力按等价值折标）
      const m1 = this.phaseDetails[1].indicatorModels[1]
      const ephys = m1 ? m1.subModules.find(s => s.symbol === 'E物理') : null
      const elecSources = ephys ? ephys.sources.filter(s => s) : []
      // 生物质燃料燃烧 → E₁ 生物质燃料品种（能源消费计入）
      const cb = m0.subModules.find(s => s.symbol === 'C生物质')
      const hasBiomass = !!(cb && cb.sources.length > 0)
      const linked = ['C燃烧', 'C购入热']
      const varieties = []
      linked.forEach(sym => {
        const sub = m0.subModules.find(s => s.symbol === sym)
        if (sub) sub.sources.forEach(src => {
          if (src && map[src] && !varieties.includes(map[src])) varieties.push(map[src])
        })
      })
      // C购入电：任一购电来源存在 → E₁ 合并为单一「外购电力」品种
      if (gridSources.length && !varieties.includes('外购电力')) varieties.push('外购电力')
      elecSources.forEach(src => { if (!varieties.includes(src)) varieties.push(src) })
      if (hasBiomass && !varieties.includes('生物质燃料')) varieties.push('生物质燃料')
      // 生产过程输入中的化石能源 → E₁ 原料用品种
      const energyInputs = ['天然气', '柴油', '汽油', '其他化石燃料']
      const cp = m0.subModules.find(s => s.symbol === 'C过程')
      const rmVarieties = []
      if (cp && cp.processes) {
        cp.processes.forEach(p => p.inputs.forEach(inp => {
          if (energyInputs.includes(inp) && !rmVarieties.includes(inp + '（原料用）')) rmVarieties.push(inp + '（原料用）')
        }))
      }
      const allLinked = [...Object.values(map), '外购电力', ...elecSources]
      if (hasBiomass) allLinked.push('生物质燃料')
      const manual = e1.sources.filter(s => !allLinked.includes(s) && !s.endsWith('（原料用）'))
      const next = [...varieties, ...rmVarieties, ...manual]
      const changed = JSON.stringify(next) !== JSON.stringify(e1.sources)
      e1.sources = next
      // E₂ 同步：E₁ 品种剔除原料用能（E₂ 不含原料用能）
      const e2 = this.phaseDetails[1].indicatorModels[1].subModules.find(s => s.symbol === 'E₂')
      if (e2) {
        e2.sources = e1.sources.filter(s => !s.endsWith('（原料用）'))
      }
      // Ez 同步：物理认定电量清单同 E物理（官方注明"同指标1.3"）
      const m2 = this.phaseDetails[1].indicatorModels[2]
      const ez = m2 ? m2.subModules.find(s => s.symbol === 'Ez') : null
      if (ez) ez.sources = [...elecSources]
      // Q 同步：总用电量构成 = 购入电力排放源（全部，含其他电网电力）+ 物理认定来源
      const q = m2 ? m2.subModules.find(s => s.symbol === 'Q') : null
      if (q) q.sources = [...gridSources, ...elecSources]
      // 1.2 购电认定量派生：电能量/绿证/分摊 ← C购入电排放源（电量含于外购电力，此处认定来源）
      if (m1) {
        const derivePairs = [
          ['E电能量', '电能量交易非化石能源电力'],
          ['E绿证', '绿证交易认定电力'],
          ['E分摊', '省内非化石能源分摊电力']
        ]
        derivePairs.forEach(([sym, srcName]) => {
          const sub = m1.subModules.find(s => s.symbol === sym)
          if (sub) sub.sources = gridSources.includes(srcName) ? [srcName] : []
        })
      }
      // E其他 同步：生物质燃料燃烧 → 生物质能（计入非化石能源分子 R）
      const eo = m1 ? m1.subModules.find(s => s.symbol === '其他') : null
      if (eo) {
        if (hasBiomass && !eo.sources.includes('生物质能')) eo.sources.push('生物质能')
        if (!hasBiomass) {
          const bi = eo.sources.indexOf('生物质能')
          if (bi > -1) eo.sources.splice(bi, 1)
        }
      }
      // 碳清除率 Cd 同步：直接排放量 = C燃烧排放源 + C过程各过程（不含购入电/热等间接排放，不扣抵减项，不含生物质）
      const mRe = this.phaseDetails[1].indicatorModels.find(m => m.name === '碳清除率')
      const cd = mRe ? mRe.subModules.find(s => s.symbol === 'Cd') : null
      if (cd) {
        const cburn = m0.subModules.find(s => s.symbol === 'C燃烧')
        cd.sources = [
          ...(cburn ? cburn.sources.filter(s => s) : []),
          ...(cp && cp.processes ? cp.processes.map(p => p.name).filter(Boolean) : [])
        ]
      }
      return changed
    },
    // 材料识别建模（演示：模拟识别流 — loading → 已识别 → 推送摘要；目标子模块为空时自动填充并联动）
    // 阶段1·资格证明材料上传（演示：识别后归入佐证材料库并自动关联对应资格条件）
    uploadQualificationProof(proofId) {
      const q = this.phaseDetails[0].qualification
      const name = (q.proofPool[proofId] || {}).name || proofId
      const linked = [...q.autoChecks, ...q.manualChecks].filter(c => c.proofId === proofId && c.proofStatus !== 'matched')
      if (!linked.length) return
      setTimeout(() => {
        linked.forEach(c => { c.proofStatus = 'matched' })
        this.messages.push({
          id: Date.now(),
          role: 'assistant',
          timestamp: '刚刚',
          suggestions: this.getReplySuggestions(),
          content: '<strong>📄 材料识别完成：《' + name + '》</strong><br/><br/>' +
            '<div style="padding:12px 14px;background:rgba(0,103,254,0.04);border-radius:8px;border-left:3px solid #0067FE;">' +
            '<strong style="color:#0067FE;">识别结果</strong><br/>' +
            '材料已归入佐证材料库，并自动关联到 ' + linked.length + ' 项资格条件，右侧材料列状态已更新。<br/>' +
            '可继续上传其他材料，或核对右侧基本信息与资格条件后推进。' +
            '</div>'
        })
        this.updateTaskProgress()
      }, 800)
    },

    // 阶段4·核算明细区整体收缩切换
    toggleAccDetail() {
      this.accDetailExpanded = !this.accDetailExpanded
    },

    uploadMaterialForModel(idx) {
      const mh = (this.phaseDetails[1].materialHints || [])[idx]
      if (!mh) return
      if (mh.status === 'done') {
        this.$message.info('《' + mh.name + '》已完成识别，无需重复上传')
        return
      }
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = '.xlsx,.xls'
      input.onchange = async event => {
        const file = (event.target.files || [])[0]
        if (!file) return
        this.$set(mh, 'status', 'loading')
        try {
          const table = await readExcelTable(file)
          this.$set(mh, 'status', 'done')
          this.$set(mh, 'file', { name: table.fileName, sheetName: table.sheetName, columnCount: table.columnCount, rowCount: table.rowCount })
          const modelDetail = this.applyMaterialColumnsToModel(mh, table)
          const sampleText = (table.samples || []).slice(0, 3).map(sample =>
            '<div style="font-size:12px;color:#475569;margin-top:2px;">第 ' + sample.rowNumber + ' 行：' + sample.values.filter(Boolean).slice(0, 6).join(' | ') + '</div>'
          ).join('')
          this.messages.push({
            id: Date.now(),
            role: 'assistant',
            timestamp: '刚刚',
            suggestions: this.getReplySuggestions(),
            content: '<strong>📄 Excel 材料读取完成：《' + table.fileName + '》</strong><br/><br/>' +
              '<div style="padding:12px 14px;background:rgba(0,103,254,0.04);border-radius:8px;border-left:3px solid #0067FE;">' +
              '<strong style="color:#0067FE;">实际表格统计</strong><br/>' +
              formatExcelSummary(table) + '<br/>' +
              '表头所在行：第 ' + table.headerRowNumber + ' 行；读取工作表：' + table.sheetName + '（共 ' + table.sheetCount + ' 个工作表）<br/>' +
              (modelDetail || '未自动修改模型，请在右侧按实际表头核对构成明细。') +
              (sampleText ? '<br/><strong style="color:#0067FE;">样例行</strong>' + sampleText : '') +
              '<br/><span style="color:#E6A23C;">仅依据文件实际内容生成候选项，数值与口径需人工确认。</span>' +
              '</div>'
          })
        } catch (error) {
          this.$set(mh, 'status', '')
          this.$message.error(error.message || 'Excel 解析失败')
          this.messages.push({ id: Date.now(), role: 'assistant', timestamp: '刚刚', content: '<strong>Excel 读取失败</strong><br/>' + (error.message || '文件格式不支持') + '<br/>请确认文件为可读取的 .xlsx / .xls。' })
        } finally {
          event.target.value = ''
          this.updateTaskProgress()
          this.$nextTick(this.scrollToBottom)
        }
      }
      input.click()
    },
    applyMaterialColumnsToModel(mh, table) {
      const target = this.findMaterialModelTarget(mh.target)
      if (!target || !table.headers.length) return ''
      const sub = target.sub
      const current = Array.isArray(sub.sources) ? sub.sources : []
      if (current.length) return '模型已有构成项，未自动替换；请在右侧按 Excel 表头人工核对。'
      const additions = table.headers.filter(header => !current.includes(header))
      if (additions.length) {
        sub.sources = additions
        if (this.syncE1Sources) this.syncE1Sources()
        return '已按 Excel 表头生成 ' + additions.length + ' 个构成明细候选，写入「' + target.model.name + ' · ' + sub.symbol + '」。'
      }
      return 'Excel 未识别到可用表头，模型未变更。'
    },
    findMaterialModelTarget(targetText) {
      const token = String(targetText || '').split('/')[0].trim()
      for (const model of this.phaseDetails[1].indicatorModels || []) {
        for (const sub of model.subModules || []) {
          if (sub.symbol === token || token.includes(sub.symbol)) return { model, sub }
        }
      }
      return null
    },
    // 阶段3采集清单：关联/上传证明材料（关联=从佐证材料库带出，上传=新材料；演示交互）
    linkCollectProof(r, kind, type) {
      this.invalidateDataValidation()
      const target = kind === '数据' ? r.data : r.factor
      if (!target) return
      if (type === 'link') {
        const name = kind === '数据' ? '佐证材料库 · ' + r.item + '采集记录单' : '佐证材料库 · ' + r.item + '因子来源凭证'
        target.proofName = name
        this.$message.success('已关联佐证材料库材料：' + name)
        return
      }
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = '.xlsx,.xls,.pdf,.jpg,.jpeg,.png'
      input.onchange = async event => {
        const file = (event.target.files || [])[0]
        if (!file) return
        if (!isExcelFile(file)) {
          target.proofName = file.name
          this.$message.info('已登记《' + file.name + '》，未自动写入数值；请人工审核后填报')
          event.target.value = ''
          return
        }
        try {
          const table = await readExcelTable(file)
          target.proofName = file.name
          target.proofTable = table
          this.$message.success(formatExcelSummary(table) + '；请在右侧按实际列人工核对')
        } catch (error) {
          this.$message.error(error.message || 'Excel 解析失败')
        } finally {
          event.target.value = ''
        }
      }
      input.click()
    },
    // 阶段3 待补充/待确认项处理（missing 需填报数值，pending 确认数值）
    handleValItem(item) {
      if (item.status === 'missing' && (item.value === '' || item.value === null || item.value === undefined)) {
        this.$message.warning('请先填写「' + item.name + '」的数值')
        return
      }
      item.status = 'resolved'
      this.$message.success('「' + item.name + '」已' + (item.id === 'v1' ? '提交填报' : '确认') +
        (item.value !== '' ? '：' + item.value + ' ' + (item.unit || '') : ''))
    },
    pendingValCount() {
      // 兼容旧调用：统一返回全量校验问题总数（缺失 + 未确认 + 数值错误 + 单位错误）
      return (this.collectPendingCount && this.collectPendingCount.total) || 0
    },
    // 活动数据按 modelRef 指标维度分组（对齐核算模型三级结构：指标 → 排放源 → 数据值）

    // 阶段引导：统一使用“我已接手 → 请您核对 → 我会交付”的接力结构
    buildPhaseGuideHtml(key) {
      const brief = buildPhaseBrief(key, this.phaseGuideData(key))
      return '<b style="color:#0067FE;">我已经完成</b><br/>' + brief.agentDid + '<br/>' +
        '<b style="color:#0067FE;">请您确认</b><br/>' + brief.userDo + '<br/>' +
        '<b style="color:#E6A23C;">需要留意</b><br/>' + brief.attention + '<br/>' +
        '<b style="color:#52c41a;">确认后我会交付</b><br/>' + brief.willDeliver
    },
    buildValGuideHtml() {
      return this.buildPhaseGuideHtml('DATA_COLLECTION')
    },
    buildEvalGuideHtml() {
      return this.buildPhaseGuideHtml('EVALUATION')
    },
    buildReportGuideHtml() {
      return this.buildPhaseGuideHtml('MATERIAL_REPORT')
    },
    // 参数总数（动态统计）
    paramTotalCount() {
      const model = (this.phaseDetails[1] && this.phaseDetails[1].collectModel) || []
      let n = 0
      const walk = (obj) => {
        if (!obj || typeof obj !== 'object') return
        if (Array.isArray(obj)) { obj.forEach(walk); return }
        if (obj.data && 'value' in obj.data) n++
        else if ('value' in obj && ('source' in obj || 'sourceType' in obj)) n++
        Object.keys(obj).forEach(k => { if (k !== 'data') walk(obj[k]) })
      }
      model.forEach(walk)
      return n
    },
    // 下载待补充/待确认清单（txt）
    downloadValChecklist() {
      const items = (this.phaseDetails[1] && this.phaseDetails[1].validationItems) || []
      const pend = items.filter(v => v.status !== 'resolved')
      const lines = ['绿色工厂自评价 — 待补充 / 待确认清单', '生成时间：' + new Date().toLocaleString('zh-CN'), '']
      pend.forEach((v, i) => {
        lines.push((i + 1) + '. [' + (v.status === 'missing' ? '缺失' : '待确认') + '] ' + v.name + '（' + v.stage + '）')
        lines.push('    说明：' + v.label)
        lines.push('    建议提供：' + v.hint)
        lines.push('')
      })
      lines.push('已处理 ' + (items.length - pend.length) + ' 项')
      const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = '待补充待确认清单.txt'
      a.click()
      URL.revokeObjectURL(a.href)
      this.$message.success('清单已下载')
    },
    // 工具栏附件上传：Excel 读取表头/行数；PDF/图片登记后人工核对
    openGreenAttachmentPicker() {
      const el = this.$refs.greenAttachmentInput
      if (el) el.click()
    },
    async onGreenAttachmentSelected(e) {
      const file = (e.target.files || [])[0]
      if (!file) return
      const isExcel = /\\.(xlsx|xls)$/i.test(file.name)
      let detail = '已登记，请人工核对'
      if (isExcel) {
        try {
          const XLSX = await import('xlsx')
          const buffer = await file.arrayBuffer()
          const wb = XLSX.read(buffer, { type: 'array' })
          const sheet = wb.Sheets[wb.SheetNames[0]]
          const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false })
          const dataRows = (rows || []).filter(r => (r || []).some(c => String(c).trim() !== ''))
          const headers = (dataRows[0] || []).map(String).filter(Boolean)
          detail = 'Excel 已解析：' + headers.length + ' 列 / ' + Math.max(0, dataRows.length - 1) + ' 行，请人工核对字段'
        } catch (err) {
          this.$message.error('Excel 解析失败：' + (err.message || '格式不支持'))
          e.target.value = ''
          return
        }
      }
      this.messages.push({ id: Date.now(), role: 'assistant', content: '<strong>📎 附件已登记：《' + file.name + '》</strong><br/><br/>' + detail, timestamp: '刚刚' })
      this.$message.success('「' + file.name + '」' + detail)
      e.target.value = ''
    },
    // 上传佐证材料（保留兼容入口，改为真实文件选择）
    uploadValFile() {
      this.openGreenAttachmentPicker()
    },
    removeValFile(idx) {
      if (!this.phaseDetails[1].uploadedFiles) this.phaseDetails[1].uploadedFiles = []
      this.phaseDetails[1].uploadedFiles.splice(idx, 1)
      this.$message.info('已移除该文件')
    },
    // 逐项确认的材料关联（演示：关联佐证材料库已有材料 / 上传新材料）
    linkValProof(item, type) {
      const name = (item.hint || '').split('/')[0].trim()
      item.proofStatus = 'matched'
      item.proofName = name
      this.$message.success((type === 'upload' ? '新材料已上传并关联：' : '已关联佐证材料库材料：') + name)
    },
    // 阶段4「建设目标」段落文本动态生成（随建设期/评价年度联动，data 初始化阶段不可用故在 created 及建设期变更时刷新）
    syncTargetParagraph() {
      const g = this.phaseDetails[3] && this.phaseDetails[3].goals
      if (!g) return
      const text = '（二）建设目标\n建设期 ' + g.startYear + '—' + g.endYear + ' 年（建设期不晚于 2030 年政策上限），以 ' + this.baselineYear + ' 年为评价年度，围绕核心指标目标要求与企业自主建设目标提出建设目标，明确建设路线图、时间表和不同阶段建设重点。'
      const sec = this.materialSkillConfig.coreOutput.sections.find(s => s.blocks && s.blocks.some(b => b.dynamic === 'targetParagraph'))
      if (sec) {
        const block = sec.blocks.find(b => b.dynamic === 'targetParagraph')
        if (block) block.text = text
      }
    },
    // 阶段4：切换建设期（期满年）→ 重新分解中间年度目标（演示：线性插值示意，实际按措施贡献分年分解）
    changeGoalPeriod(endYear) {
      const g = this.phaseDetails[3].goals
      if (!endYear || endYear < g.startYear) {
        this.$message.warning('建设期结束年份不得早于起始年（' + g.startYear + '）')
        return
      }
      // 确认后调整建设期：自动取消确认（下游差距分析/措施推荐基于旧建设目标，须重新确认后生成）
      if (this.phaseOps.goalConfirmed) {
        this.phaseOps.goalConfirmed = false
        this.$message.info('建设期已调整，原确认结果已失效，请重新确认后生成差距分析与措施推荐')
      }
      g.endYear = endYear
      const n = endYear - g.startYear // 年度目标覆盖建设期每一年（起始年→期满年前一年；单年建设期为0）
      g.rows.forEach(r => {
        const c = parseFloat(r.current)
        const t = parseFloat(r.finalGoal)
        const arr = []
        for (let i = 1; i <= n; i++) {
          const v = c + (t - c) * (i / (n + 1))
          arr.push(r.unit === '%' ? v.toFixed(1) : v.toFixed(2))
        }
        r.mids = arr
      })
      this.$message.info('已按建设期 ' + g.startYear + '–' + endYear + ' 重新分解年度目标（演示为线性示意），可逐项调整')
      // 建设期变更 → 阶段4「建设目标」段落文本同步刷新
      this.syncTargetParagraph()
    },
    // ===== 阶段4：降碳措施减排量测算（统一四方向：新能源建设 / 设备升级改造 / 余能利用 / 碳抵消）=====
    // 年减排量 = 措施参数 × 典型减排系数（内置口径），参数可调、结果实时联动
    measureReduction(m) {
      // 余能利用：多回收项（余热 / 余压 / 可燃废气 / 余冷可同时存在）→ 逐项测算后累加
      if (m.recoveries) return m.recoveries.reduce((sum, r) => sum + this.recoveryReduction(m, r), 0)
      if (!m.calcType) return null   // 管理类措施不参与减排量测算
      const v = {}
      ;(m.params || []).forEach(p => { v[p.key] = Number(p.value) || 0 })
      const f = (m.factor && Number(m.factor.value)) || 0
      if (m.calcType === 'power') return Math.round((v.capacity || 0) * (v.hours || 0) * f)
      if (m.calcType === 'energy') return Math.round((v.energy || 0) * 10 * f)
      if (m.calcType === 'heat') return Math.round((v.heat || 0) * f)
      if (m.calcType === 'offset') return Math.round(v.amount || 0)
      return 0
    },
    // ===== 阶段4：方案章节中「随改善措施自动生成」的段落（改参数/加减措施即自动更新）=====
    wanTons(v) {
      return (Math.round((Number(v) || 0) / 1000) / 10).toFixed(1)
    },
    measureParamBrief(m) {
      const parts = (m.params || []).map(p => p.label + ' ' + p.value + ' ' + p.unit)
      if (m.recoveries && m.recoveries.length) {
        parts.push(m.recoveries.map(r => (this.recoveryOption(m, r) || {}).label || '').filter(Boolean).join(' + '))
      }
      return parts.filter(Boolean).join('、') || '—'
    },
    planBlockText(block) {
      if (!block || !block.dyn) return block ? block.text : ''
      const summary = this.adoptedMeasureSummary()
      if (block.dyn === 'mainTasks') {
        const list = summary.rows.filter(m => m.calcType)
        if (!list.length) return '（一）主要任务\n（尚未采纳降碳措施，采纳后自动生成）'
        return '（一）主要任务\n' + list.map((m, i) =>
          (i + 1) + '. ' + m.name + '（' + this.measureParamBrief(m) + '），年减碳约 ' + this.wanTons(m.reductionValue) + ' 万吨' +
          (m.contribText ? '，' + m.targetIndicator + ' ' + m.contribText : '') + '。'
        ).join('\n')
      }
      if (block.dyn === 'benefit') {
        return String(block.text).replace(/预计年减排二氧化碳约 [\d.]+ 万吨/,
          '预计年减排二氧化碳约 ' + this.wanTons(summary.total) + ' 万吨')
      }
      return block.text
    },
    // ===== 余能利用：回收项（可同时存在多种余能形式，减排量逐项测算后累加）=====
    recoveryOption(m, r) {
      return (m.subTypeOptions || []).find(o => o.value === r.subType) || {}
    },
    // 切换某项回收形式 → 系数回到该形式的典型值
    applyRecoveryType(m, r) {
      const o = this.recoveryOption(m, r)
      if (o.factor) r.factorValue = o.factor.value
    },
    addRecovery(m) {
      const o = (m.subTypeOptions || [])[0]
      if (!o) return
      m.recoveries.push({ subType: o.value, amount: o.defaultValue || 1000, factorValue: o.factor.value })
    },
    removeRecovery(m, i) {
      m.recoveries.splice(i, 1)
    },
    // 单项回收量 → 年减排量
    recoveryReduction(m, r) {
      const o = this.recoveryOption(m, r)
      if (!o.calcType) return 0
      const f = Number(r.factorValue != null ? r.factorValue : (o.factor && o.factor.value)) || 0
      const amt = Number(r.amount) || 0
      return o.calcType === 'energy' ? Math.round(amt * 10 * f) : Math.round(amt * f)
    },
    // 已采纳措施汇总：合计年减排量 + 四方向分解
    adoptedMeasureSummary() {
      const list = (this.phaseDetails[3] && this.phaseDetails[3].measures) || []
      const rows = list
        .filter(m => this.phaseOps.adoptedMeasures.includes(m.name))
        .map(m => Object.assign({}, m, { reductionValue: this.measureReduction(m) }))
      const calcRows = rows.filter(m => m.reductionValue !== null)
      const byDirection = {}
      calcRows.forEach(m => { byDirection[m.direction] = (byDirection[m.direction] || 0) + m.reductionValue })
      return {
        count: rows.length,
        calcCount: calcRows.length,
        mgmtCount: rows.length - calcRows.length,
        total: calcRows.reduce((a, m) => a + m.reductionValue, 0),
        byDirection, rows
      }
    },
    // 建设目标差距 × 已采纳措施对照：措施贡献与剩余差距随「是否采用」实时联动
    goalMeasureCompare() {
      const gaps = (this.phaseDetails[3] && this.phaseDetails[3].gaps) || []
      const rows = this.adoptedMeasureSummary().rows
      return gaps.map(g => {
        const list = rows.filter(m => m.targetIndicator === g.name)
        const gapNum = parseFloat(String(g.gap).replace(/[^\d.]/g, '')) || 0
        const unit = String(g.gap).replace(/[\d.\s]/g, '')
        const contribNum = list.reduce((a, m) => a + (Number(m.contribValue) || 0), 0)
        const remain = Math.max(0, Math.round((gapNum - contribNum) * 100) / 100)
        return Object.assign({}, g, {
          measures: list.map(m => m.name),
          contribText: list.length ? list.map(m => m.contribText).filter(Boolean).join('；') : '—',
          remainText: remain > 0 ? remain + ' ' + unit : '0（已达标）'
        })
      })
    },
    toggleAdoptMeasure(name) {
      const idx = this.phaseOps.adoptedMeasures.indexOf(name)
      if (idx > -1) {
        this.phaseOps.adoptedMeasures.splice(idx, 1)
        this.$message.info('已取消采纳该措施')
      } else {
        this.phaseOps.adoptedMeasures.push(name)
        this.$message.success('已采纳措施，纳入改善计划')
      }
    },
    // 生成改善计划（改进建议素材）
    generatePlan() {
      this.phaseOps.planGenerated = true
      this.$message.success('改善计划已生成（建设方案第四部分编制素材），进入材料编制与数据溯源')
      // 计划生成即完成阶段4全部动作，直接推进阶段4（不再单设纯导航确认）
      this.nextPhase()
    },
    // 阶段4：报告存档（归档至报告与方案库，同时标记任务完成）——关键确认④材料审核
    async handleArchiveReport() {
      if (this.isReportArchived || this.archiveId) {
        this.$message.info('本次自评材料已归档，无需重复提交')
        return
      }
      const task = this.taskList.find(t => t.id === this.currentTaskId)
      if (!task) {
        this.$message.warning('当前任务不存在，无法归档')
        return
      }
      this.updateTaskProgress()
      task.declarationLevel = this.currentDeclarationLevel || task.declarationLevel || ''
      task.eligibilityDecision = this.currentEligibilityDecision || task.eligibilityDecision || null
      const snapshot = buildTaskSnapshot({
        phaseDetails: this.phaseDetails,
        phaseOps: this.phaseOps,
        currentStepIndex: this.currentStepIndex,
        maxStepIndex: this.maxStepIndex,
        invalidatedStages: this.invalidatedStages,
        confirmRecords: this.confirmRecords,
        isReportArchived: false,
        messages: this.messages,
        products: this.products,
        intensityBasis: this.intensityBasis,
        applicantType: this.applicantType,
        scenarioMode: this.scenarioMode,
        baselineYear: this.baselineYear,
        currentPlanId: this.currentPlanId,
        currentPlanLabel: this.currentPlanLabel,
        declarationLevel: this.currentDeclarationLevel,
        eligibilityDecision: this.currentEligibilityDecision,
        materialSkillConfig: this.materialSkillConfig
      })
      const payload = buildArchivePayload({ task, score: this.greenScore, snapshot })
      this.isArchivingReport = true
      try {
        const report = await createReportArchive(payload)
        this.archiveId = report.id || archiveIdForTask(task.id)
        this.isReportArchived = true
        task.status = 'completed'
        task.archiveId = this.archiveId
        if (this.phaseDetails[3]) this.phaseDetails[3].archived = '报告与方案库 · ' + payload.name
        this.recordConfirm('confirm4', '材料审核', '确认评价指标自评表、证据链与证明材料无误，归档至报告与方案库')
        this.updateTaskProgress()
        this.$message.success('评价材料已归档至报告与方案库，可在归档记录中回查')
      } catch (error) {
        this.$message.error('归档失败：' + ((error && error.message) || '请稍后重试'))
      } finally {
        this.isArchivingReport = false
      }
    },
    // 关键确认留痕：记录谁/何时/确认了什么（方案 saveConfirmRecord Tool）
    recordConfirm(key, name, what) {
      const idx = this.confirmRecords.findIndex(r => r.key === key)
      const record = {
        key,
        name,
        what,
        operator: '张工（企业自评负责人）',
        time: new Date().toLocaleString('zh-CN')
      }
      if (idx > -1) {
        this.confirmRecords.splice(idx, 1, record)
      } else {
        this.confirmRecords.push(record)
      }
    },
    // 阶段4：方案导出（下拉：PDF / Word）
    handleExportReport(format) {
      const formatMap = {
        pdf: 'PDF 审计版',
        word: 'Word 编辑版'
      }
      this.$message.success(`正在导出 ${formatMap[format] || format} 格式建设方案，请稍候...`)
    },
    // 阶段4：专家复核（提交第三方认证机构）
    handleShareReport() {
      this.$message.success('建设方案已提交至第三方专家复核，请等待复核意见')
    },
    // 阶段4：打开章节预览/编辑器
    // 阶段4：数据溯源完整报告下载（与预览一致：参数总览 + 阶段3真实聚合的核算参数明细 + 核心指标证据链）
    downloadEvidenceReport() {
      const ev = this.phaseDetails[3].evidence
      const name = this.currentFactoryName || '企业'
      const rows = this.evidenceParamRows
      const paramTable = rows.map(r =>
        '<tr><td>' + r.indicator + '</td><td>' + r.sub + '</td><td>' + r.item + '</td><td>' + r.data + '</td><td>' + r.dataSource + '</td><td>' + r.factor + '（' + r.factorSource + '）</td></tr>'
      ).join('')
      const chainRows = this.phaseDetails[3].evidenceChain.map((ec, i) =>
        '<h3>' + (i + 1) + '. ' + ec.indicator + '（' + ec.result + ' · ' + ec.status + '）</h3>' +
        '<table class="tbl"><tr><th style="width:110px;">计算过程</th><td>' + ec.calc + '</td></tr>' +
        (ec.inputs || []).map(inp =>
          '<tr><th>输入参数</th><td>' + inp.param + ' — ' + inp.detail + '｜来源：' + inp.source + '｜可信度：' + inp.conf + '</td></tr>'
        ).join('') + '</table>'
      ).join('')
      const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>数据溯源报告-${name}</title>
<style>body{font-family:'SimSun','宋体',serif;max-width:900px;margin:40px auto;padding:0 32px;color:#1f2d3d;line-height:1.9;}
h1{text-align:center;font-size:22px;margin-bottom:8px;} .sub{text-align:center;color:#67c23a;font-size:12px;margin-bottom:24px;}
.meta{font-size:14px;border:1px solid #dcdfe6;border-radius:6px;padding:12px 16px;margin-bottom:20px;} .meta p{margin:4px 0;}
h2{font-size:15px;margin:20px 0 10px;} h3{font-size:14px;margin:18px 0 8px;} .tbl{width:100%;border-collapse:collapse;font-size:11px;}
.tbl th,.tbl td{border:1px solid #dcdfe6;padding:5px 7px;text-align:left;vertical-align:top;} .tbl th{background:#f5f7fa;font-weight:600;}
.hint{color:#909399;font-size:12px;border-top:1px dashed #dcdfe6;padding-top:12px;margin-top:40px;}</style></head><body>
<h1>数据溯源报告</h1>
<div class="sub">（绿色工厂自评价 · 证据链 SHA-256 签名防篡改）</div>
<div class="meta">
<p>企业名称：${name}</p>
<p>参数总数：${ev.total} 项（自动采集 ${ev.autoCollected} 项 · 统一数据底座；手动提供 ${ev.manualProvided} 项 · 来源凭证已归档）</p>
<p>归档位置：报告与方案库（随评价指标自评表及证明材料一并归档）</p>
</div>
<h2>一、核算输入参数溯源明细（${rows.length} 项）</h2>
<table class="tbl"><tr><th>所属指标</th><th>构成子模块</th><th>输入参数</th><th>活动数据</th><th>数据来源</th><th>因子（来源）</th></tr>
${paramTable}</table>
<p style="font-size:12px;color:#909399;">注：其余底座自动采集参数（台账级）由统一数据底座留存，不参与核算公式输入。</p>
<h2>二、核心指标证据链</h2>
${chainRows}
<div class="hint">本报告由平台自动生成：每项结果可逆向追溯至原始凭证，全部参数带来源/统计口径/计算过程/判定依据。</div>
</body></html>`
      const blob = new Blob(['\ufeff' + html], { type: 'text/html;charset=utf-8' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `数据溯源报告-${name}.html`
      a.click()
      URL.revokeObjectURL(a.href)
      this.$message.success('数据溯源报告已下载（与预览内容一致：参数明细 ' + rows.length + ' 项 + 核心指标证据链）')
    },
    // 阶段4：整篇编制弹窗（通读 + 就地编辑一体）
    openFullPreview() {
      this.fullPreviewVisible = true
    },
    // 目录跳转到指定章节（锚点滚动）
    jumpToPreviewSection(idx) {
      const el = document.getElementById('fp-sec-' + idx)
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    },
    // 段落只读渲染（自动生成章）+ 占位符高亮
    renderPlanParagraph(text) {
      const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      return esc(text || '').replace(/【(待企业补充：[^】]*)】/g, '<span class="fp-placeholder">【$1】</span>').replace(/\n/g, '<br/>')
    },
    // 阶段4：解析表格块的行数据（dynamic 标记时从上游权威源动态生成，保证单一数据入口、改动自动同步）
    // ===== 标准驱动：库访问 =====
    // 按指标名查公式
    formulaOf(indicatorName) {
      const ind = this.standardIndicators.find(i => i.name === indicatorName)
      if (!ind || !ind.formulaId) return null
      return FORMULA_LIBRARY[ind.formulaId] || null
    },
    // 按 key 查因子
    factorOf(key) {
      return FACTOR_LIBRARY[key] || null
    },
    // 按类别查因子列表
    factorsByCategory(cat) {
      return Object.keys(FACTOR_LIBRARY)
        .filter(k => FACTOR_LIBRARY[k].category === cat)
        .map(k => Object.assign({ key: k }, FACTOR_LIBRARY[k]))
    },
    // 一级指标权重
    categoryWeight(cat) {
      return { '能源低碳化': 30, '资源高效化': 30, '生产洁净化': 16, '产品绿色化': 16, '用地集约化': 8 }[cat] || 0
    },
    getTableRows(block) {
      // 评价指标评分表（GB/T 36132-2025 表 C.1 格式）
      if (block.dynamic === 'scoreTable') {
        const inds = (this.phaseDetails[2] && this.phaseDetails[2].indicators) || []
        const rows = inds.map(i => ({
          category: i.category + '（' + this.categoryWeight(i.category) + '%）',
          no: i.no,
          name: i.name,
          indicatorType: i.indicatorType,
          unit: i.unit,
          leading: i.leading,
          baseline: i.baseline,
          weight: i.weight,
          value: i.value || '—',
          score: i.score,
          evidence: i.evidence || '—',
          rule: i.rule
        }))
        const total = inds.reduce((a, i) => a + (parseFloat(i.score) || 0), 0)
        const full = inds.reduce((a, i) => a + (parseFloat(i.weight) || 0), 0)
        rows.push({
          category: '合计', no: '', name: '', indicatorType: '', unit: '', leading: '', baseline: '', value: '', evidence: '',
          weight: full, score: total.toFixed(1), rule: '综合得分 ' + total.toFixed(1) + ' / ' + full + '（强度指标按产品单位口径）'
        })
        return rows
      }
      if (block.dynamic === 'baseInfo') {
        const bi = this.phaseDetails[0].qualification.baseInfo
        const find = label => {
          const item = bi.find(x => x.label === label)
          return item ? item.value : ''
        }
        return [
          { field: '单位名称', value: find('单位名称') },
          { field: '单位地址', value: find('单位地址') },
          { field: '所属行业', value: '☑' + find('所属行业') },
          { field: '主要产品（服务）', value: find('主要产品') },
          { field: '单位性质', value: '内资（☑' + find('单位性质') + '）' },
          { field: '统一社会信用代码 / 法定代表人', value: find('统一社会信用代码') + ' / ' + find('法定代表人') },
          { field: '评价工作联系部门 / 联系人', value: find('评价工作联系部门') + ' / ' + find('联系人') },
          { field: '联系电话 / 电子邮箱', value: find('联系电话') + ' / ' + find('电子邮箱') }
        ]
      }
      // 表1：从阶段4 indicators（11项实际值/目标要求）+ 阶段4 goals（核心指标年度目标、建设期）动态生成
      if (block.dynamic === 'targetTable') {
        const goals = this.phaseDetails[3] && this.phaseDetails[3].goals
        if (!goals) return []
        const inds = (this.phaseDetails[2] && this.phaseDetails[2].indicators) || []
        // 指标元信息映射（类别/编号/单位/是否核心指标）
        const metaMap = {
          '能源消耗强度': { category: '能源低碳化', no: '1', unit: 'tce/万元', core: true },
          '碳排放强度': { category: '能源低碳化', no: '2', unit: 'tCO₂/万元', core: true },
          '可再生能源利用率': { category: '能源低碳化', no: '3', unit: '%', core: true },
          '能碳管理系统平台功能符合数量': { category: '能源低碳化', no: '4', unit: '项', core: false },
          '原材料消耗强度': { category: '资源高效化', no: '5', unit: 't/万元', core: true },
          '取水强度': { category: '资源高效化', no: '6', unit: 'm³/万元', core: true },
          '工业用水重复利用率': { category: '资源高效化', no: '7', unit: '%', core: false },
          '一般工业固体废物综合利用率': { category: '资源高效化', no: '8', unit: '%', core: false },
          '生产工艺和设备先进性': { category: '生产洁净化', no: '9', unit: '—', core: false },
          '绿色低碳改造升级项目投资额占比': { category: '生产洁净化', no: '10', unit: '%', core: false },
          '主要污染物产生或排放强度': { category: '生产洁净化', no: '11', unit: 'kg/万元', core: true },
          '绿色设计': { category: '产品绿色化', no: '12', unit: '—', core: false },
          '产品碳足迹': { category: '产品绿色化', no: '13', unit: '—', core: false },
          '土地产出率': { category: '用地集约化', no: '14', unit: '万元/m²', core: true }
        }
        // 提取实际值（去掉单位后缀，保留 9/13、可测量·可报告·可核查 等特殊值）
        const actualOf = v => {
          if (v.indexOf('（') > -1) v = v.slice(0, v.indexOf('（')) // 66.7%（2/3类）→ 66.7%
          const m = v.match(/^([0-9]+(?:\.[0-9]+)?(?:\/[0-9]+)?)/)
          return m ? m[1] : v
        }
        // 提取目标要求数值（去掉 ≤/≥/单位：≤0.2→0.2、≥90%→90、5项→5、—→—）
        const targetOf = v => {
          if (v === '—') return '—'
          const m = v.match(/([0-9]+(?:\.[0-9]+)?)/)
          return m ? m[1] : v
        }
        // 核心指标年度目标映射（从 goals.rows 找）
        const goalOf = name => {
          const g = goals.rows.find(r => r.name === name)
          return g || null
        }
        const sy = goals.startYear
        const ey = goals.endYear
        return inds.map(ind => {
          const meta = metaMap[ind.name] || { category: '', no: '', unit: '', core: false }
          const g = goalOf(ind.name)
          // 年度列动态键（y{年份}），值取 mids数组按起始年顺序对应；单年建设期无中间年列
          const row = {
            category: meta.category,
            indicator: meta.no + ' ' + ind.name + (meta.core ? ' *' : ''),
            unit: meta.unit,
            actual: actualOf(ind.value)
          }
          for (let y = sy; y < ey; y++) {
            const mi = y - sy
            row['y' + y] = (g && g.mids && g.mids[mi] !== undefined) ? g.mids[mi] : (ind.status === 'na' ? '—' : targetOf(ind.target))
          }
          row.final = g ? g.finalGoal : (ind.status === 'na' ? '—' : targetOf(ind.target))
          row.remark = meta.core ? '核心指标' : (ind.status === 'na' ? '不适用' : '企业自主目标')
          return row
        })
      }
      return block.rows || []
    },
    // 阶段4：解析表格块的列定义（targetTable 的年份列随建设期长度动态生成，保证单一数据源；单年建设期无中间年列）
    getTableColumns(block) {
      if (block.dynamic === 'targetTable') {
        const g = this.phaseDetails[3] && this.phaseDetails[3].goals
        if (!g) return block.columns || []
        const sy = g.startYear
        const ey = g.endYear
        const cols = [
          { key: 'category', label: '类别', width: 110 },
          { key: 'indicator', label: '指标', width: 210 },
          { key: 'unit', label: '单位', width: 70 },
          { key: 'actual', label: (sy - 1) + ' 实际值', width: 110 }
        ]
        for (let y = sy; y < ey; y++) cols.push({ key: 'y' + y, label: y + ' 年' })
        cols.push({ key: 'final', label: '目标达成（' + ey + '年）', width: 130 })
        cols.push({ key: 'remark', label: '备注', width: 90 })
        return cols
      }
      return block.columns || []
    },
    // 阶段4：保存章节编辑（draft 章节保存后状态更新：「草稿待补充」→「已补充」、「草稿待确认」→「已确认」；整篇弹窗内就地保存）
    saveSectionEdit(idx) {
      const sec = this.materialSkillConfig.coreOutput.sections[idx]
      if (sec && sec.fillType !== 'auto' && sec.status !== '草稿待决策') {
        sec.status = sec.status === '草稿待确认' ? '已确认' : '已补充'
      }
      this.$message.success('「' + (sec ? sec.title : '') + '」内容已保存')
    },
    // 阶段4：AI 润色（将【待企业补充/决策】占位符替换为 AI 建议内容，标注待企业确认）
    polishSection(idx) {
      const sec = this.materialSkillConfig.coreOutput.sections[idx]
      if (!sec) return
      // AI 建议映射（模拟 LLM 润色：针对占位符给出参考内容）
      const wanTotal = this.wanTons(this.adoptedMeasureSummary().total)
      const money = Math.round(Number(wanTotal) * 500 / 1000) * 1000   // 按平均碳价约 500 元/吨估算
      const polishMap = [
        { from: '【待企业补充：具体产量】', to: '【AI建议：12 万辆（参考 2025 年产量，请企业核实）】' },
        { from: '【待企业补充：工艺能耗特点与主要用能环节说明】', to: '【AI建议：冲压、焊装以电力为主，涂装为高耗能环节（天然气烘干 + 电加热），总装以电耗为主】' },
        { from: '【待企业补充：各路径已开展的具体工作与建设亮点】', to: '【AI建议：已建成分布式光伏一期并网发电，绿电直连合同已签订并逐年扩容】' },
        { from: '【待企业决策：年度目标值是否采纳智能体推荐】', to: '【AI建议：年度目标值经企业逐项确认，逐年下降不回退、期满达标】' },
        { from: '【待企业补充：重点项目投资、建设周期、建设内容】', to: '【AI建议：光伏二期 20MW 项目，投资约 1.2 亿元，2026—2027 年建设】' },
        { from: '【待企业补充：具体金额】', to: '【AI建议：约 ' + money.toLocaleString() + ' 万元/年（按 ' + wanTotal + ' 万吨 × 平均碳价测算，请企业核实）】' },
        { from: '【待企业补充：社会效益具体描述】', to: '【AI建议：带动上下游供应链协同降碳，形成可复制推广的绿色工厂建设模式】' }
      ]
      this.isPolishing = true
      setTimeout(() => {
        let hitCount = 0
        const blocks = sec.blocks || []
        blocks.forEach(b => {
          if (b.type !== 'paragraph') return
          let text = b.text
          polishMap.forEach(p => {
            if (text.indexOf(p.from) > -1) {
              text = text.split(p.from).join(p.to)
              hitCount++
            }
          })
          b.text = text
        })
        this.isPolishing = false
        this.$message.success(hitCount > 0 ? 'AI 已润色 ' + hitCount + ' 处占位符（建议内容标注为【AI建议】，请核实后保存）' : '本段无待润色占位符')
      }, 800)
    },

    // 演示任务已移除；任务列表只承载后端与用户真实创建的数据。

    deleteTask(taskId) {
      const idx = this.taskList.findIndex(t => t.id === taskId)
      if (idx > -1) {
        this.taskList.splice(idx, 1)
        this.saveTasks()
        deleteAccountingTask(taskId).catch(() => {})
      }
    },

    async loadCurrentEnterprise() {
      if (this.enterpriseLoading) return this.currentEnterprise
      this.enterpriseLoading = true
      try {
        const res = await listEnterpriseEntities()
        const rows = res && Array.isArray(res.data) ? res.data : []
        this.currentEnterprise = rows[0] || null
        if (!this.currentFactoryId && this.currentEnterprise) this.currentFactoryId = this.currentEnterprise.id
        return this.currentEnterprise
      } catch (e) {
        console.error('[gf-enterprise] load failed', e && e.message)
        return this.currentEnterprise
      } finally {
        this.enterpriseLoading = false
      }
    },
    declarationLevelText(value) {
      return declarationLevelLabel(value)
    },
    eligibilityReasonText(code) {
      const map = {
        NO_LOWER_LEVEL_REQUIRED: '市级申报不要求下一层级确认',
        LOWER_LEVEL_CONFIRMED: '已命中下一层级绿色工厂确认记录',
        LOWER_LEVEL_NOT_CONFIRMED: '未找到下一层级绿色工厂确认记录',
        CONFIRMATION_FACTORY_MISMATCH: '确认记录不属于当前企业主体',
        DECLARATION_LEVEL_REQUIRED: '任务未标记申报层级'
      }
      return map[code] || (code || '待判定')
    },
    async confirmPhaseOne() {
      if (!this.currentDeclarationLevel) {
        this.$message.warning('升级前任务未标记申报层级，可继续恢复；如需逐级资格核验，请新建任务')
        this.recordConfirm('confirm1', '资格与信息确认', '升级前任务未标记申报层级，按兼容路径继续')
        this.nextPhase()
        return
      }
      if (!this.currentTaskId) {
        this.$message.warning('当前任务尚未保存，无法确认阶段一')
        return
      }
      try {
        const updated = await confirmGreenFactoryPhaseOne(this.currentTaskId, {
          targetLevel: this.currentDeclarationLevel,
          factoryId: this.currentFactoryId || ''
        })
        this.currentEligibilityDecision = updated && updated.eligibilityDecision
          ? updated.eligibilityDecision
          : this.currentEligibilityDecision
        this.recordConfirm('confirm1', '资格与信息确认', '申报层级：' + declarationLevelLabel(this.currentDeclarationLevel) + '；逐级资格核验通过')
        this.nextPhase()
      } catch (e) {
        const decision = e && e.data && typeof e.data === 'object' ? e.data : null
        if (decision) this.currentEligibilityDecision = decision
        const reason = decision && decision.reasonCode ? this.eligibilityReasonText(decision.reasonCode) : (e && e.message ? e.message : '服务端资格核验未通过')
        this.$message.error('逐级申报资格未通过：' + reason)
        this.updateTaskProgress()
      }
    },

    // ===== 阶段切换 =====
    jumpToPhase(idx) {
      if (idx <= this.maxStepIndex) {
        this.currentStepIndex = idx
        // 仅返回当前（最高）阶段时同步任务进度；回看历史阶段不写回，防止进度回退破坏
        if (idx === this.maxStepIndex) {
          this.updateTaskProgress()
        }
      }
    },
    // 打开新建任务对话框（依据 → 主体类型默认首个 → 企业名称/评价年度带出；评价年度支持调整试算）
    // 切换评价依据：同步标准名称、评价年度与主体类型默认值
    onPlanVersionChange(planId) {
      const plan = this.planVersions.find(p => p.id === planId)
      if (!plan) return
      this.currentPlanLabel = plan.label
      this.currentPlanId = plan.id
      this.baselineYear = plan.baselineYear
      if (this.phaseDetails && this.phaseDetails[0]) {
        const std = plan.structured || {}
        this.phaseDetails[0].standard = {
          ...(this.phaseDetails[0].standard || {}),
          name: plan.standard,
          code: plan.standardCode,
          version: plan.standardVersion,
          scope: plan.scope,
          indicators: Array.isArray(std.indicators) ? JSON.parse(JSON.stringify(std.indicators)) : (this.phaseDetails[0].standard || {}).indicators
        }
      }
      this.$message.success('已切换评价依据：' + plan.standard)
    },
    async openNewTaskDialog() {
      await this.loadCurrentEnterprise()
      this.newTaskForm.planId = this.planVersions[0].id
      this.newTaskForm.scene = this.planVersions[0].sceneOptions[0].key
      this.newTaskForm.baselineYear = String(this.planVersions[0].baselineYear)
      this.newTaskForm.declarationLevel = ''
      this.showNewTaskDialog = true
    },
    // 评价年度调整确认：默认按政策文件带出，修改后提示自评材料不合规风险，确认后用于试算
    onBaselineYearChange(val) {
      if (!val || String(val) === String(this.newTaskPlan.baselineYear)) return
      const stdYear = this.newTaskPlan.baselineYear
      this.$confirm(
        `当前评价依据《${this.newTaskPlan.standard.replace(/[《》]/g, '')}》要求评价年度为 ${stdYear} 年，修改后与政策文件要求不一致，可能导致自评材料不被受理。若仅为内部试算用途，可点击「继续使用」，正式申报时请恢复为 ${stdYear} 年。`,
        '评价年度与政策要求不一致',
        { confirmButtonText: '继续使用（试算）', cancelButtonText: `恢复为 ${stdYear} 年`, type: 'warning', distinguishCancelAndClose: true }
      ).then(() => {}).catch(() => {
        this.newTaskForm.baselineYear = String(stdYear)
      })
    },
    // 确认新建任务（评价依据/主体类型/评价年度由用户确定，企业名称自动带出）
    async confirmNewTask() {
      const name = this.autoFactoryName
      const plan = this.newTaskPlan
      const baseYear = String(this.newTaskForm.baselineYear || plan.baselineYear)
      const declarationLevel = this.newTaskForm.declarationLevel
      if (!declarationLevel) {
        this.$message.warning('请选择申报层级')
        return
      }
      // 任务唯一键：企业 + 评价依据（标准/版本）+ 评价年度 + 申报层级
      const planKey = (plan.standardCode || plan.standard || '') + '@' + (plan.standardVersion || plan.version || '')
      const taskKey = t => ((t.standardCode || '') + '@' + (t.standardVersion || '')) || ((t.planLabel || t.standard || '') + '@' + (t.baselineYear || ''))
      const sameTask = this.taskList.find(t => t.factoryName === name && String(t.baselineYear) === baseYear && taskKey(t) === planKey && (t.declarationLevel || '') === declarationLevel)
      if (sameTask) {
        this.$confirm(`「${name}」已存在评价依据 ${plan.standard}、评价年度 ${baseYear} 的自评任务，是否直接进入该任务？`, '任务已存在', {
          confirmButtonText: '进入已有任务',
          cancelButtonText: '取消',
          type: 'info'
        }).then(() => {
          this.showNewTaskDialog = false
          this.continueTask(sameTask)
        }).catch(() => {})
        return
      }
      // 适用场景分组下仅评价主体类型一个维度，单选；一任务一场景，多场景需分别创建任务
      const caseType = this.newTaskForm.scene || 'manufacturing'
      let task
      try {
        task = await this.createTask(name, 'GF', caseType, plan, declarationLevel)
      } catch (e) {
        this.$message.error('自评项目创建失败：' + (e.message || '请检查后端服务'))
        return
      }
      // 评价年度以用户最终确认值为准（支持试算调整，不强制等于政策要求年）
      task.baselineYear = baseYear
      task.declarationLevel = declarationLevel
      task.factoryId = this.currentEnterprise ? this.currentEnterprise.id : (task.factoryId || '')
      task.standardCode = plan.standardCode || ''
      task.standardVersion = plan.standardVersion || ''
      task.planId = plan.id
      this.showNewTaskDialog = false
      this.$nextTick(() => {
        this.continueTask(task)
      })
      const warnSuffix = baseYear !== String(plan.baselineYear) ? '（试算评价年度，与政策要求 ' + plan.baselineYear + ' 年不一致）' : ''
      const sceneLabel = (plan.sceneOptions.find(s => s.key === caseType) || {}).label || caseType
      this.$message.success('已创建「' + name + '」自评项目（' + declarationLevelLabel(declarationLevel) + ' · ' + sceneLabel + ' · 评价年度 ' + baseYear + ' 年）' + warnSuffix)
    },
    // 首次进入核算/材料阶段时按核算结果选择默认目标模板；任务恢复不覆盖快照
    applyAutoScenario() {
      const inds = (this.phaseDetails[2] && this.phaseDetails[2].indicators) || []
      const allTarget = inds.length > 0 && inds.every(i => i.status === 'target')
      const mode = allTarget ? 'consolidate' : 'improve'
      this.applyScenarioDefaults(mode)
    },
    // 阶段4：改善措施默认全部「已采纳」（AI 推荐 = 默认纳入建设方案，用户可逐项取消采纳）
    initAdoptedMeasures() {
      const phase = this.phaseDetails[3] || {}
      this.phaseOps.adoptedMeasures = (phase.measures || []).map(m => m.name)
    },
    // 巩固提升场景使用独立目标模板；改善场景沿用当前案例模板
    applyScenarioDefaults(mode) {
      const p4 = this.phaseDetails[3]
      const source = mode === 'consolidate' ? this.consolidateScenario : null
      if (source) {
        p4.goals = JSON.parse(JSON.stringify(source.goals))
        p4.gaps = JSON.parse(JSON.stringify(source.gaps || []))
        p4.measures = JSON.parse(JSON.stringify(source.measures || []))
        p4.diagnosis = source.diagnosis
      }
      this.phaseOps.adoptedMeasures = []
      this.phaseOps.goalConfirmed = false
      this.phaseOps.planGenerated = false
      this.initAdoptedMeasures()
      this.scenarioMode = mode
    },
    // 切换完整案例数据（制造型企业 / 算力设施），整体替换 phaseDetails
    loadCase(type) {
      if (type === 'computing') {
        if (!this.manufacturingSnapshot) {
          this.manufacturingSnapshot = JSON.parse(JSON.stringify(this.phaseDetails))
          this._manufacturingMaterialConfig = JSON.parse(JSON.stringify(this.materialSkillConfig))
        }
        this.phaseDetails = normalizePhaseDetails(this.computingPhaseDetails)
        this.materialSkillConfig = JSON.parse(JSON.stringify(this.computingMaterialSkillConfig))
      } else {
        if (this.manufacturingSnapshot) {
          this.phaseDetails = normalizePhaseDetails(this.manufacturingSnapshot)
          this.materialSkillConfig = JSON.parse(JSON.stringify(this._manufacturingMaterialConfig || this.materialSkillConfig))
        } else {
          this.phaseDetails = normalizePhaseDetails(this.phaseDetails)
        }
      }
    },
    // 方案A：保存历史阶段修改，标记下游阶段需重新确认
    saveHistoryEdit() {
      const fromIdx = this.currentStepIndex
      // 标记下游（fromIdx+1 到 maxStepIndex）阶段需重新确认
      this.invalidatedStages = []
      for (let k = fromIdx + 1; k <= this.maxStepIndex; k++) {
        this.invalidatedStages.push(k)
      }
      const downstreamCount = this.invalidatedStages.length
      this.$message.warning('已保存「' + this.phases[fromIdx].name + '」的修改，下游 ' + downstreamCount + ' 个阶段需重新确认')
      // 跳回当前最高阶段
      this.currentStepIndex = this.maxStepIndex
      this.updateTaskProgress()
    },
    // 清除某阶段的失效标记（重新确认通过后调用）
    clearInvalidated(idx) {
      this.invalidatedStages = this.invalidatedStages.filter(x => x !== idx)
    },

    nextPhase(options) {
      const opts = options || {}
      if (this.currentStepIndex === 0 && this.currentDeclarationLevel && (!this.currentEligibilityDecision || this.currentEligibilityDecision.result !== 'pass')) {
        this.$message.warning('请先完成阶段一逐级申报资格确认')
        return
      }
      // 回看模式下的推进指令：恢复到当前（最高）阶段而非继续推进，防止进度回退
      if (this.currentStepIndex < this.maxStepIndex) {
        this.$message.info('正处于回看模式，已为您返回当前阶段「' + this.phases[this.maxStepIndex].name + '」')
        this.currentStepIndex = this.maxStepIndex
        this.updateTaskProgress()
        return
      }
      // 阶段3推进前置校验：待处理事项须清零（与底部确认栏一致，拦截 chat"数据确认/下一步"绕过）
      if (this.currentStepIndex === 1) {
        // 阶段确认与聊天快捷推进共用同一份全量校验，任何入口都不得绕过
        this.invalidateDataValidation()
        const unitReport = this.normalizeCollectUnits(1)
        if (unitReport && unitReport.errors && unitReport.errors.length) {
          this.$message.warning('单位校验发现 ' + unitReport.errors.length + ' 项错误，请先在数据清单核对单位')
          return
        }
        const report = validateGreenFactoryData({
          collectModel: (this.phaseDetails[1] && this.phaseDetails[1].collectModel) || [],
          products: this.products || []
        })
        if (!report.ok) {
          this.$message.warning('全量校验未通过（' + report.total + ' 项问题），请处理后再进入指标核算')
          return
        }
        this.$set(this.phaseDetails[1], 'dataValidation', {
          checked: report.checked,
          passedAt: new Date().toLocaleString('zh-CN'),
          fingerprint: buildDataFingerprint(this.phaseDetails[1].collectModel || [])
        })
        this.$set(this.phaseDetails[1], 'validatedSnapshot', JSON.parse(JSON.stringify(this.phaseDetails[1].collectModel || [])))
        opts.validationChecked = report.checked
      }
      if (this.currentStepIndex < this.phases.length - 1) {
        const prev = this.phases[this.currentStepIndex]
        const confirmIdx = this.currentStepIndex // 即将确认完成的阶段索引
        this.currentStepIndex++
        this.maxStepIndex = Math.max(this.maxStepIndex, this.currentStepIndex)
        const phase = this.phases[this.currentStepIndex]
        // 重新确认通过：清除该阶段的失效标记
        this.clearInvalidated(confirmIdx)

        // 阶段专属引导：先交代源阶段确认了什么，再给目标阶段的操作引导
        const sourceSummary = buildSourceSummary(prev.key, this.phaseGuideData(prev.key))
        const extra = this.buildPhaseGuideHtml(phase.key)
        this.messages.push({
          id: Date.now(),
          role: 'assistant',
          content: '<strong>✅ ' + prev.name + ' — 已完成</strong><br/>' +
            '<span style="color:#64748b;">' + sourceSummary + '</span>' +
            (opts.validationChecked ? '<br/><span style="color:#52c41a;">全量校验通过：' + opts.validationChecked + ' 项数据</span>' : '') + '<br/><br/>' +
            '<div style="padding:12px 14px;background:rgba(0,103,254,0.04);border-radius:8px;border-left:3px solid #0067FE;">' +
            '<strong style="color:#0067FE;">▶ 当前阶段 ' + (this.currentStepIndex + 1) + '/' + this.phases.length + ' · ' + phase.name + '</strong><br/>' +
            extra +
            '</div>',
          timestamp: '刚刚',
          suggestions: this.getReplySuggestions()
        })
        // 阶段切换导航不写入任务对话历史，只保留业务消息
        this.updateTaskProgress(false)
        this.$nextTick(this.scrollToBottom)
      }
    },

    updateTaskProgress(syncMessages = true) {
      if (!this.currentTaskId) return
      const task = this.taskList.find(t => t.id === this.currentTaskId)
      if (task) {
        task.declarationLevel = this.currentDeclarationLevel || task.declarationLevel || ''
        if (!task.eligibilityDecision) task.eligibilityDecision = this.currentEligibilityDecision || null
        task.factoryId = task.factoryId || this.currentFactoryId || ''
        if (this.pageMode === 'task-active' && syncMessages) {
          task.messages = JSON.parse(JSON.stringify(this.messages))
        }
        if (task.eligibilityDecision) this.currentEligibilityDecision = task.eligibilityDecision
        task.currentStepIndex = this.currentStepIndex
        task.phaseSchemaVersion = PHASE_SCHEMA_VERSION
        task.modelSnapshot = JSON.parse(JSON.stringify(this.phaseDetails.model || {}))
        task.taskSnapshot = buildTaskSnapshot({
          phaseDetails: this.phaseDetails,
          phaseOps: this.phaseOps,
          currentStepIndex: this.currentStepIndex,
          maxStepIndex: this.maxStepIndex,
          invalidatedStages: this.invalidatedStages,
          confirmRecords: this.confirmRecords,
          isReportArchived: this.isReportArchived,
          archiveId: this.archiveId,
          messages: task.messages || this.messages,
          products: this.products,
          intensityBasis: this.intensityBasis,
          applicantType: this.applicantType,
          scenarioMode: this.scenarioMode,
          baselineYear: this.baselineYear,
          currentPlanId: this.currentPlanId,
          currentPlanLabel: this.currentPlanLabel,
          declarationLevel: this.currentDeclarationLevel,
          eligibilityDecision: this.currentEligibilityDecision,
          materialSkillConfig: this.materialSkillConfig
        })
        task.updatedAt = new Date().toLocaleString('zh-CN')
        this.saveTasks()
      }
    },
    // ===== 持久化 =====
    saveTasks() {
      this.syncTasksToBackend()
    },
    async saveTaskToBackend(task) {
      if (!task || !task.id) throw new Error('任务缺少 ID')
      const payload = { ...task, scenarioCode: 'GF', name: task.factoryName || task.name || '', productName: task.factoryName || task.productName || '', standard: task.planLabel || task.standard || '' }
      try {
        await createAccountingTask(payload)
      } catch (e) {
        if (!e || e.status !== 409) throw e
        await updateAccountingTask(task.id, payload)
      }
      task.backendSynced = true
      return task
    },
    async syncTasksToBackend() {
      const list = Array.isArray(this.taskList) ? this.taskList : []
      for (const task of list) {
        if (!task || !task.id) continue
        const payload = { ...task, scenarioCode: 'GF', name: task.factoryName || task.name || '', productName: task.factoryName || task.productName || '', standard: task.planLabel || task.standard || '' }
        try {
          if (task.backendSynced) await updateAccountingTask(task.id, payload)
          else { await createAccountingTask(payload); task.backendSynced = true }
        } catch (e) { console.error('[gf-task] save failed', task.id, e && e.message) }
      }
    },
    async loadTasksFromBackend() {
      const res = await listAccountingTasks({ scenarioCode: 'GF' })
      if (!Array.isArray(res.data)) throw new Error('绿色工厂任务列表返回格式错误')
      this.taskList = res.data.map(task => ({ ...task, backendSynced: true }))
    },

    async loadTasks() {
      try { await this.loadTasksFromBackend() } catch (e) {
        console.error('[gf-task] load failed', e && e.message)
        this.taskList = []
      }
    },

    // ===== 辅助方法 =====
    getTaskStatusLabel(status) {
      const map = { active: '进行中', completed: '已完成', pending: '待开始' }
      return map[status] || '未知'
    },

    getTaskStatusType(status) {
      const map = { active: 'primary', completed: 'success', pending: 'info' }
      return map[status] || 'info'
    },

    getPhaseName(idx) {
      return this.phases[idx] ? this.phases[idx].name : '未知'
    },
    // 任务展示用标准简称：优先标准编号，兼容旧任务 planLabel
    getTaskStandard(task) {
      return task.standardCode || task.standard || (task.planLabel || '').replace(/^《|》$/g, '') || '未指定标准'
    },

    getLibrariesByPhase(idx) {
      return this.libraries.filter(lib => lib.stages.includes(idx))
    },

    // ===== 重置：重置当前任务的对话内容和步骤进度 =====
    resetSession() {
      if (!this.currentTaskId) return
      // 步骤回到阶段1
      this.currentStepIndex = 0
      this.inputText = ''
      this.showCmdPanel = false
      // 重置阶段操作状态
      this.phaseOps.resultConfirmed = false
      this.phaseOps.goalConfirmed = false
      this.phaseOps.planGenerated = false
      this.phaseOps.adoptedMeasures = []
      this.phaseOps.dataTab = 'validation'
      this.maxStepIndex = 0
      this.invalidatedStages = []
      this.confirmRecords = []
      this.isReportArchived = false
      this.archiveId = ''
      // 重置阶段数据（资格现状/材料关联/材料识别状态/执行过程/核算模型增删等恢复初始）
      if (this.applicantType === 'computing' && this._initialComputingPhaseDetails) {
        this.phaseDetails = normalizePhaseDetails(this._initialComputingPhaseDetails)
      } else if (this._initialPhaseDetails) {
        this.phaseDetails = normalizePhaseDetails(this._initialPhaseDetails)
      }
      // 重置任务记录
      const task = this.taskList.find(t => t.id === this.currentTaskId)
      if (task) {
        task.currentStepIndex = 0
        task.status = 'active'
        task.updatedAt = new Date().toLocaleString('zh-CN')
      }
      this.saveTasks()
      // 重置对话内容：与新建任务一致的完整阶段引导
      this.messages = [this.makePhaseIntroMsg('任务已重置 — ')]
      this.$nextTick(this.scrollToBottom)
      this.$message.success('任务已重置，对话和进度恢复到初始状态')
    },

    // ===== 历史对话 =====
    toggleHistorySidebar() {
      this.showHistorySidebar = !this.showHistorySidebar
    },

    // ===== 新手引导 =====
    startOnboarding() {
      this.showOnboarding = true
      this.onboardingStep = 0
    },

    finishOnboarding() {
      this.showOnboarding = false
      this.onboardingStep = 0
      try {
        localStorage.setItem('zcf_onboarding_done', '1')
      } catch (e) { /* ignore */ }
    },

    saveCurrentConversation() {
      if (this.messages.length === 0) return
      const title = this.currentFactoryName || this.messages[0].content.substring(0, 20)
      const conv = {
        id: 'conv-' + Date.now(),
        title: title,
        timestamp: new Date().toLocaleString('zh-CN'),
        messages: [...this.messages]
      }
      this.conversationHistory.unshift(conv)
      this.currentConversationId = conv.id
    },

    loadConversation(convId) {
      const conv = this.conversationHistory.find(c => c.id === convId)
      if (conv) {
        this.messages = [...conv.messages]
        this.currentConversationId = convId
        this.$nextTick(this.scrollToBottom)
      }
    },

    deleteConversation(convId) {
      const idx = this.conversationHistory.findIndex(c => c.id === convId)
      if (idx > -1) {
        this.conversationHistory.splice(idx, 1)
        if (this.currentConversationId === convId) {
          this.currentConversationId = null
        }
      }
    },

    newConversation() {
      this.messages = []
      this.currentConversationId = null
      this.inputText = ''
      this.currentStepIndex = 0
      // 初始欢迎消息
      this.messages.push({
        id: Date.now(),
        role: 'assistant',
        variant: 'welcome',
        content: this.renderWelcomeGuideHtml(buildWelcomeGuide()),
        timestamp: '刚刚'
      })
      this.$nextTick(this.scrollToBottom)
    },

    goBackToList() {
      this.pageMode = 'task-list'
    }
  },

  created() {
    // 保存阶段数据初始快照（非响应式），供重置时恢复
    this.phaseDetails = normalizePhaseDetails(this.phaseDetails)
    this._initialPhaseDetails = JSON.parse(JSON.stringify(this.phaseDetails))
    this.computingPhaseDetails = normalizePhaseDetails(this.computingPhaseDetails)
    this._initialComputingPhaseDetails = JSON.parse(JSON.stringify(this.computingPhaseDetails))
  },

  async mounted() {
    // 数据版本控制：结构/文案变更时清空旧缓存，避免显示旧数据
    try {
      const VER = 'gf-2026-12-11-full-data-validation'
      if (localStorage.getItem('gf_state_version') !== VER) {
        localStorage.removeItem(STORAGE_KEY)
        localStorage.setItem('gf_state_version', VER)
      }
    } catch (e) { /* ignore */ }
    await this.loadPlanVersionsFromBackend()
    await Promise.all([this.loadTasks(), this.loadCurrentEnterprise()])
    // 空任务列表保持真实空状态，不注入演示案例。
    try {
      if (!localStorage.getItem('zcf_onboarding_done')) {
        this.showOnboarding = true
      }
    } catch (e) { /* ignore */ }
  }
}













