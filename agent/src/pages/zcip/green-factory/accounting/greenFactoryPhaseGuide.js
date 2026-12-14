const PHASE_NAMES = [
  '标准规则适配',
  '数据收集与校验',
  '指标核算与评价',
  '材料编制与数据溯源'
]

const PHASE_STEPS = [
  {
    name: PHASE_NAMES[0],
    agent: '加载评价依据，带出企业、产品与资格材料',
    user: '核对标准、企业、产品口径和资格结论',
    deliver: '拆出本次要收集的指标清单'
  },
  {
    name: PHASE_NAMES[1],
    agent: '拆解指标参数，定位待补充和待确认项',
    user: '补齐数值、因子与数据来源，逐项确认',
    deliver: '完成数据校验，准备指标核算'
  },
  {
    name: PHASE_NAMES[2],
    agent: '完成指标计算、对标赋分和短板定位',
    user: '查看评价结果与指标对标明细，确认核算',
    deliver: '生成自评表、证据链和材料目录'
  },
  {
    name: PHASE_NAMES[3],
    agent: '汇总章节，串起四级证据链和证明材料',
    user: '补充草稿章节，通读并确认自评表',
    deliver: '归档材料，支持下载与复核'
  }
]

function text(value, fallback) {
  const s = value === undefined || value === null ? '' : String(value).trim()
  return s || fallback
}

function number(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function buildWelcomeGuide() {
  return {
    title: '您好，我是小易，您的绿色工厂自评助手',
    intro: '标准梳理、清单拆解、计算赋分和材料汇总由我接手，四个关键节点请您把关。',
    steps: PHASE_STEPS.map(step => ({ ...step })),
    cta: '开始自评，我会从「标准规则适配」接手。'
  }
}

function buildSourceSummary(key, input) {
  const data = input || {}
  if (key === 'STANDARD_ADAPT') {
    return '您已确认标准、企业和产品口径，资格初核 ' + number(data.passedConditionCount) + '/' + number(data.conditionCount) + ' 项，关联证明材料 ' + number(data.matchedProofCount) + ' 份。'
  }
  if (key === 'DATA_COLLECTION') {
    return '您已确认 ' + number(data.indicatorCount) + ' 项指标、' + number(data.parameterCount) + ' 项参数，待办已清零。'
  }
  if (key === 'EVALUATION') {
    return '您已确认 ' + number(data.indicatorCount) + ' 项核算结果，总得分 ' + text(data.score, '0') + ' 分。'
  }
  return ''
}

function buildPhaseBrief(key, input) {
  const data = input || {}
  if (key === 'STANDARD_ADAPT') {
    return {
      agentDid: '我已加载 ' + text(data.standardLabel, '当前评价标准') + '，按 ' + text(data.baselineYear, '当前评价年度') + ' 年度带出企业信息 ' + number(data.baseInfoCount) + ' 项，完成资格初核 ' + number(data.passedConditionCount) + '/' + number(data.conditionCount) + ' 项，自动匹配证明材料 ' + number(data.matchedProofCount) + ' 份。',
      userDo: '请按「评价标准 → 产品信息 → 企业信息 → 自评资格」核对，重点确认评价年度、产品核算口径和资格结论。',
      attention: text(data.qualificationText, '如有待填报条件，补齐后我会自动判定。'),
      willDeliver: '您确认后，我会拆出 ' + number(data.indicatorCount) + ' 项评价指标及对应计算参数，进入数据收集。'
    }
  }
  if (key === 'DATA_COLLECTION') {
    const pending = number(data.missingCount) + number(data.pendingCount)
    return {
      agentDid: '我已拆出 ' + number(data.indicatorCount) + ' 项指标（' + number(data.categoryCount) + ' 个一级分类）、' + number(data.parameterCount) + ' 项计算参数，当前待处理 ' + pending + ' 项（待补充 ' + number(data.missingCount) + ' · 待确认 ' + number(data.pendingCount) + '）。',
      userDo: pending
        ? '请用「下一项待处理」逐项核对数值、因子和数据来源；有值后点状态标签确认。'
        : '数据已齐，请核对汇总结果后点击「确认数据并进入指标核算」。',
      attention: pending ? '无值不能确认；底座数据可用材料替换。' : '确认后进入计算，下游结果将引用本阶段数据快照。',
      willDeliver: pending
        ? '您完成确认后，我会执行完整性校验并准备指标核算。'
        : '您点击「确认数据并进入指标核算」后，我会先对全部数据执行校验，通过后再开始计算与对标赋分。'
    }
  }
  if (key === 'EVALUATION') {
    const worst = text(data.worstName, '暂无')
    return {
      agentDid: '我已完成 ' + number(data.indicatorCount) + ' 项指标核算与对标赋分，总得分 ' + text(data.score, '0') + ' 分，达标 ' + number(data.metCount) + ' 项、改进中 ' + number(data.improvingCount) + ' 项、未达标 ' + number(data.failCount) + ' 项。',
      userDo: '请先看右侧「评价结果」，再在「指标对标明细」核对计算与得分；当前最低短板是「' + worst + '」。',
      attention: number(data.failCount) ? '未达标项会带入材料中的改进建议，确认前请核实现状值。' : '重点确认最低短板与得分是否符合实际。',
      willDeliver: '您确认后，我会生成《绿色工厂评价指标自评表》，并把结果串成四级证据链。'
    }
  }
  if (key === 'MATERIAL_REPORT') {
    return {
      agentDid: '我已汇总《绿色工厂评价指标自评表》，共 ' + number(data.sectionCount) + ' 章：已生成 ' + number(data.autoSectionCount) + ' 章、草稿 ' + number(data.draftSectionCount) + ' 章，覆盖 ' + number(data.evidenceTotal) + ' 项参数的四级证据链。',
      userDo: '请点「打开自评表（整篇）」通读，替换「待企业补充」内容并核对评分表；定稿后点击「完成自评」。',
      attention: '数据指标由系统回填；叙述与承诺类内容需要您确认，数字须与核算结果一致。',
      willDeliver: '定稿后，我会把自评表、证据链和证明材料归档至报告与方案库，并支持导出与复核。'
    }
  }
  return { agentDid: '', userDo: '', attention: '', willDeliver: '' }
}

module.exports = {
  PHASE_NAMES,
  buildWelcomeGuide,
  buildSourceSummary,
  buildPhaseBrief
}
