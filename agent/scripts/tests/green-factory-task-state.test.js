const assert = require('assert')
const {
  PHASE_SCHEMA_VERSION,
  migrateLegacyStepIndex,
  resolveStepIndex,
  normalizePhaseDetails,
  buildTaskSnapshot,
  buildArchivePayload,
  declarationLevelLabel
} = require('../../src/pages/zcip/green-factory/accounting/greenFactoryTaskState')

function test(name, fn) {
  fn()
  console.log('[PASS] ' + name)
}

test('旧五阶段索引迁移为四阶段索引', () => {
  assert.strictEqual(PHASE_SCHEMA_VERSION, 4)
  assert.strictEqual(migrateLegacyStepIndex(0), 0)
  assert.strictEqual(migrateLegacyStepIndex(1), 1)
  assert.strictEqual(migrateLegacyStepIndex(2), 1)
  assert.strictEqual(migrateLegacyStepIndex(3), 2)
  assert.strictEqual(resolveStepIndex({ phaseSchemaVersion: 4, currentStepIndex: 3 }), 3)
  assert.strictEqual(resolveStepIndex({ phaseSchemaVersion: 3, currentStepIndex: 4 }), 3)
})

test('旧阶段数据迁移后内容不丢失', () => {
  const source = {
    __phaseSchemaVersion: 3,
    0: { standard: { code: 'GB/T 36132-2025' } },
    1: { indicatorModels: [{ name: '能源消耗强度模型' }] },
    2: { collectModel: [{ indicator: '能源消耗强度' }] },
    3: { indicators: [{ no: '1', value: '0.0028' }] },
    4: { evidence: { total: 132 }, evidenceChain: [{ indicator: '能源消耗强度' }] }
  }
  const migrated = normalizePhaseDetails(source)

  assert.strictEqual(migrated[0].standard.code, 'GB/T 36132-2025')
  assert.strictEqual(migrated[1].collectModel[0].indicator, '能源消耗强度')
  assert.strictEqual(migrated[2].indicators[0].value, '0.0028')
  assert.strictEqual(migrated[3].evidence.total, 132)
  assert.strictEqual(migrated[4], undefined)
})

test('任务快照保存采集、核算、确认与归档状态', () => {
  const snapshot = buildTaskSnapshot({
    phaseDetails: normalizePhaseDetails({
      __phaseSchemaVersion: 4,
      0: {},
      1: { collectModel: [{ indicator: '能源消耗强度' }] },
      2: { indicators: [{ no: '1', score: 8 }] },
      3: { evidence: { total: 132 }, evidenceChain: [] }
    }),
    phaseOps: { dataTab: 'validation', adoptedMeasures: ['光伏扩容'] },
    currentStepIndex: 3,
    maxStepIndex: 3,
    invalidatedStages: [2, 3],
    confirmRecords: [{ key: 'confirm3', name: '核算与评价结果确认' }],
    isReportArchived: true,
    archiveId: 'gf-report-task-1',
    products: [{ name: 'SU7', basis: 'product' }],
    materialSkillConfig: { coreOutput: { sections: [{ title: '评分表' }] } }
  })

  assert.strictEqual(snapshot.phaseSchemaVersion, PHASE_SCHEMA_VERSION)
  assert.strictEqual(snapshot.phaseDetails[1].collectModel[0].indicator, '能源消耗强度')
  assert.strictEqual(snapshot.phaseDetails[2].indicators[0].score, 8)
  assert.strictEqual(snapshot.phaseDetails[3].evidence.total, 132)
  assert.deepStrictEqual(snapshot.invalidatedStages, [2, 3])
  assert.strictEqual(snapshot.confirmRecords[0].key, 'confirm3')
  assert.strictEqual(snapshot.isReportArchived, true)
  assert.strictEqual(snapshot.archiveId, 'gf-report-task-1')
  assert.strictEqual(snapshot.products[0].basis, 'product')
})

test('空对话任务不继承旧对话', () => {
  const snapshot = buildTaskSnapshot({ messages: [], currentStepIndex: 0, maxStepIndex: 0 })
  assert.deepStrictEqual(snapshot.messages, [])
})

test('用户取消全部措施后恢复不自动重新勾选', () => {
  const snapshot = buildTaskSnapshot({
    phaseDetails: normalizePhaseDetails({
      __phaseSchemaVersion: 4,
      0: {},
      1: { collectModel: [] },
      2: { indicators: [] },
      3: { evidence: { total: 1 }, measures: [{ name: '措施A' }] }
    }),
    phaseOps: { adoptedMeasures: [], goalConfirmed: true },
    currentStepIndex: 3
  })
  assert.deepStrictEqual(snapshot.phaseOps.adoptedMeasures, [])
  assert.strictEqual(snapshot.phaseOps.goalConfirmed, true)
})

test('同一任务归档载荷 ID 稳定，重复归档不新增记录', () => {
  const options = {
    task: {
      id: 'task-1',
      factoryName: '示例工厂',
      baselineYear: '2025',
      planLabel: '《绿色工厂评价通则》（GB/T 36132-2025）'
    },
    score: '88.6',
    snapshot: { phaseDetails: { 3: { evidence: { total: 132 } } } }
  }
  const first = buildArchivePayload(options)
  const second = buildArchivePayload(options)

  assert.strictEqual(first.id, 'gf-report-task-1')
  assert.strictEqual(first.id, second.id)
  assert.strictEqual(first.reportNo, 'GF-task-1')
  assert.strictEqual(first.subject, '示例工厂')
  assert.strictEqual(first.payload.taskId, 'task-1')
  assert.strictEqual(first.payload.score, '88.6')
})

test('全量校验通过记录随任务快照保存', () => {
  const snapshot = buildTaskSnapshot({
    phaseDetails: { 1: { collectModel: [], dataValidation: { checked: 132, passedAt: '2026-12-11 12:00:00' }, validatedSnapshot: [{ indicator: '已验证指标' }] } }
  })
  assert.strictEqual(snapshot.dataValidation.checked, 132)
  assert.strictEqual(snapshot.validatedSnapshot[0].indicator, '已验证指标')
})

test('任务快照保存申报层级与资格判定', () => {
  const snapshot = buildTaskSnapshot({
    declarationLevel: 'provincial',
    eligibilityDecision: { targetLevel: 'provincial', result: 'pass', confirmationId: 'c1', ruleVersion: 'GF-ELIG-1.0' }
  })
  assert.strictEqual(snapshot.declarationLevel, 'provincial')
  assert.strictEqual(snapshot.eligibilityDecision.result, 'pass')
  assert.strictEqual(declarationLevelLabel('national'), '国家级')
  assert.strictEqual(declarationLevelLabel(''), '层级未标记')
})

console.log('green-factory task state tests passed')
