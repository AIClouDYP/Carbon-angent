const assert = require('assert')
const {
  PHASE_SCHEMA_VERSION,
  migrateLegacyStepIndex,
  resolveStepIndex,
  normalizePhaseDetails,
  buildTaskSnapshot,
  buildArchivePayload
} = require('../../src/pages/zcip/green-factory/accounting/greenFactoryTaskState')

function test(name, fn) {
  fn()
  console.log('[PASS] ' + name)
}

test('旧四阶段索引迁移为五阶段索引', () => {
  assert.strictEqual(PHASE_SCHEMA_VERSION, 3)
  assert.strictEqual(migrateLegacyStepIndex(0), 0)
  assert.strictEqual(migrateLegacyStepIndex(1), 2)
  assert.strictEqual(migrateLegacyStepIndex(2), 3)
  assert.strictEqual(migrateLegacyStepIndex(3), 4)
  assert.strictEqual(resolveStepIndex({ phaseSchemaVersion: 2, currentStepIndex: 3 }), 3)
})

test('旧四阶段数据迁移后内容不丢失', () => {
  const source = {
    model: { indicatorModels: [{ name: '能源消耗强度模型' }] },
    0: { standard: { code: 'GB/T 36132-2025' } },
    1: { collectModel: [{ indicator: '能源消耗强度' }] },
    2: { indicators: [{ no: '1', value: '0.0028' }] },
    3: { evidence: { total: 132 }, evidenceChain: [{ indicator: '能源消耗强度' }] }
  }
  const migrated = normalizePhaseDetails(source)

  assert.strictEqual(migrated[0].standard.code, 'GB/T 36132-2025')
  assert.strictEqual(migrated[1].indicatorModels[0].name, '能源消耗强度模型')
  assert.strictEqual(migrated[2].collectModel[0].indicator, '能源消耗强度')
  assert.strictEqual(migrated[3].indicators[0].value, '0.0028')
  assert.strictEqual(migrated[4].evidence.total, 132)
  assert.strictEqual(migrated.model, migrated[1])
})

test('任务快照保存采集、核算、确认与归档状态', () => {
  const snapshot = buildTaskSnapshot({
    phaseDetails: normalizePhaseDetails({
      0: {},
      1: { collectModel: [{ indicator: '能源消耗强度' }] },
      2: { indicators: [{ no: '1', score: 8 }] },
      3: { evidence: { total: 132 }, evidenceChain: [] }
    }),
    phaseOps: { dataTab: 'validation', adoptedMeasures: ['光伏扩容'] },
    currentStepIndex: 4,
    maxStepIndex: 4,
    invalidatedStages: [3, 4],
    confirmRecords: [{ key: 'confirm3', name: '核算与评价结果确认' }],
    isReportArchived: true,
    archiveId: 'gf-report-task-1',
    products: [{ name: 'SU7' }],
    materialSkillConfig: { coreOutput: { sections: [{ title: '评分表' }] } }
  })

  assert.strictEqual(snapshot.phaseSchemaVersion, PHASE_SCHEMA_VERSION)
  assert.strictEqual(snapshot.phaseDetails[2].collectModel[0].indicator, '能源消耗强度')
  assert.strictEqual(snapshot.phaseDetails[3].indicators[0].score, 8)
  assert.strictEqual(snapshot.phaseDetails[4].evidence.total, 132)
  assert.deepStrictEqual(snapshot.invalidatedStages, [3, 4])
  assert.strictEqual(snapshot.confirmRecords[0].key, 'confirm3')
  assert.strictEqual(snapshot.isReportArchived, true)
  assert.strictEqual(snapshot.archiveId, 'gf-report-task-1')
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
    snapshot: { phaseDetails: { 4: { evidence: { total: 132 } } } }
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

console.log('green-factory task state tests passed')
