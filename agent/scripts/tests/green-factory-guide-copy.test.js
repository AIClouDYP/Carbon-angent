const assert = require('assert')
const fs = require('fs')
const {
  PHASE_NAMES,
  buildWelcomeGuide,
  buildSourceSummary,
  buildPhaseBrief
} = require('../../src/pages/zcip/green-factory/accounting/greenFactoryPhaseGuide')

function test(name, fn) {
  fn()
  console.log('[PASS] ' + name)
}

test('欢迎语说明小易与用户的阶段接力', () => {
  const welcome = buildWelcomeGuide()
  assert.strictEqual(welcome.title, '您好，我是小易，您的绿色工厂自评助手')
  assert(welcome.intro.includes('标准梳理、清单拆解、计算赋分和材料汇总由我接手'))
  assert(welcome.intro.includes('四个关键节点请您把关'))
  assert.deepStrictEqual(welcome.steps.map(step => step.name), PHASE_NAMES)
  assert(welcome.steps.every(step => step.agent && step.user))
  assert.strictEqual(welcome.cta, '开始自评，我会从「标准规则适配」接手。')
})

test('阶段1说明已准备内容、用户核对项和下一阶段产出', () => {
  const brief = buildPhaseBrief('STANDARD_ADAPT', {
    standardLabel: '《绿色工厂评价通则》（GB/T 36132-2025）',
    baselineYear: '2025',
    baseInfoCount: 11,
    conditionCount: 14,
    passedConditionCount: 12,
    matchedProofCount: 6,
    indicatorCount: 14,
    qualificationText: '部分条件待填报 — 补填现状后自动判定'
  })
  assert(brief.agentDid.includes('《绿色工厂评价通则》（GB/T 36132-2025）'))
  assert(brief.agentDid.includes('企业信息 11 项'))
  assert(brief.agentDid.includes('资格初核 12/14 项'))
  assert(brief.agentDid.includes('证明材料 6 份'))
  assert(brief.userDo.includes('评价标准 → 产品信息 → 企业信息 → 自评资格'))
  assert(brief.userDo.includes('评价年度、产品核算口径'))
  assert(brief.willDeliver.includes('14 项评价指标'))
  assert(brief.attention.includes('部分条件待填报'))
})

test('阶段2按实时待办引导用户补值并说明数据确认动作', () => {
  const pending = buildPhaseBrief('DATA_COLLECTION', {
    indicatorCount: 14, categoryCount: 5, parameterCount: 132,
    missingCount: 7, pendingCount: 9
  })
  const ready = buildPhaseBrief('DATA_COLLECTION', {
    indicatorCount: 14, categoryCount: 5, parameterCount: 132,
    missingCount: 0, pendingCount: 0
  })
  assert(pending.agentDid.includes('14 项指标'))
  assert(pending.agentDid.includes('132 项计算参数'))
  assert(pending.agentDid.includes('待处理 16 项'))
  assert(pending.userDo.includes('下一项待处理'))
  assert(pending.userDo.includes('数值、因子和数据来源'))
  assert(pending.willDeliver.includes('完整性校验'))
  assert(ready.willDeliver.includes('确认数据并进入指标核算'))
  assert(ready.willDeliver.includes('全部数据执行校验'), 'ready guidance must explain full-data validation before calculation')
  const chatSource = fs.readFileSync(require('path').resolve(__dirname, '../../src/pages/zcip/green-factory/accounting/agentChatMixin.js'), 'utf8')
  assert(chatSource.includes('数值/单位错误'), 'data list explanation must include numeric and unit errors')
})

test('阶段3使用页面真实区块并说明确认后的材料产出', () => {
  const brief = buildPhaseBrief('EVALUATION', {
    indicatorCount: 14, score: '88.6', metCount: 8,
    improvingCount: 5, failCount: 1, worstName: '用地集约化 · 土地产出率'
  })
  assert(brief.agentDid.includes('总得分 88.6 分'))
  assert(brief.agentDid.includes('达标 8 项'))
  assert(brief.userDo.includes('评价结果'))
  assert(brief.userDo.includes('指标对标明细'))
  assert(brief.userDo.includes('用地集约化 · 土地产出率'))
  assert(brief.willDeliver.includes('《绿色工厂评价指标自评表》'))
  assert(brief.willDeliver.includes('四级证据链'))
  assert(!brief.willDeliver.includes('核算明细'))
})

test('阶段4使用统一产出名称并指向真实查看按钮', () => {
  const brief = buildPhaseBrief('MATERIAL_REPORT', {
    sectionCount: 7, autoSectionCount: 4,
    draftSectionCount: 3, evidenceTotal: 132
  })
  assert.strictEqual(PHASE_NAMES[3], '材料编制与数据溯源')
  assert(brief.agentDid.includes('共 7 章'))
  assert(brief.agentDid.includes('已生成 4 章'))
  assert(brief.agentDid.includes('草稿 3 章'))
  assert(brief.agentDid.includes('132 项参数'))
  assert(brief.userDo.includes('打开自评表（整篇）'))
  assert(brief.userDo.includes('待企业补充'))
  assert(brief.willDeliver.includes('报告与方案库'))
  assert(!brief.willDeliver.includes('评价报告初稿'))
})

test('阶段交接摘要明确用户已经确认的成果', () => {
  assert(buildSourceSummary('STANDARD_ADAPT', {
    baseInfoCount: 11, conditionCount: 14,
    passedConditionCount: 12, matchedProofCount: 6,
    qualificationText: '可继续自评'
  }).includes('您已确认标准、企业和产品口径'))
  assert(buildSourceSummary('DATA_COLLECTION', {
    indicatorCount: 14, parameterCount: 132
  }).includes('您已确认 14 项指标、132 项参数'))
  assert(buildSourceSummary('EVALUATION', {
    indicatorCount: 14, score: '88.6'
  }).includes('您已确认 14 项核算结果，总得分 88.6 分'))
})

console.log('green-factory guide copy tests passed')
