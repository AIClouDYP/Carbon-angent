const assert = require('assert')
const { normalizeLevel, evaluateEligibility } = require('../../shared/greenFactoryEligibility')

function test(name, fn) { fn(); console.log('[PASS] ' + name) }

test('层级枚举只接受三级值', () => {
  assert.strictEqual(normalizeLevel('Municipal'), 'municipal')
  assert.strictEqual(normalizeLevel('invalid'), '')
})

test('市级直接通过', () => {
  const d = evaluateEligibility({ targetLevel: 'municipal', factoryId: 'f1' })
  assert.strictEqual(d.result, 'pass')
  assert.strictEqual(d.reasonCode, 'NO_LOWER_LEVEL_REQUIRED')
})

test('省级要求市级确认且只匹配本企业', () => {
  const blocked = evaluateEligibility({ targetLevel: 'provincial', factoryId: 'f1', confirmations: [] })
  assert.strictEqual(blocked.result, 'blocked')
  const passed = evaluateEligibility({ targetLevel: 'provincial', factoryId: 'f1', confirmations: [{ confirmationId: 'c1', factoryId: 'f1', level: 'municipal', status: 'confirmed' }] })
  assert.strictEqual(passed.result, 'pass')
  assert.strictEqual(passed.confirmationId, 'c1')
})

test('国家级不能由市级确认代替省级确认', () => {
  const d = evaluateEligibility({ targetLevel: 'national', factoryId: 'f1', confirmations: [{ confirmationId: 'c1', factoryId: 'f1', level: 'municipal', status: 'confirmed' }] })
  assert.strictEqual(d.result, 'blocked')
  assert.strictEqual(d.reasonCode, 'LOWER_LEVEL_NOT_CONFIRMED')
})

test('确认记录归属错误会明确返回原因', () => {
  const d = evaluateEligibility({ targetLevel: 'provincial', factoryId: 'f1', confirmations: [{ confirmationId: 'c1', factoryId: 'f2', level: 'municipal', status: 'confirmed' }] })
  assert.strictEqual(d.result, 'blocked')
  assert.strictEqual(d.reasonCode, 'CONFIRMATION_FACTORY_MISMATCH')
})

console.log('green-factory eligibility tests passed')
