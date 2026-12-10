const assert = require('assert')
const fs = require('fs')
const path = require('path')
const babel = require('@babel/core')

const root = path.resolve(__dirname, '../..')
const sourceFile = path.join(root, 'src/utils/electricityFactorGranularity.js')
const source = fs.readFileSync(sourceFile, 'utf8')
const compiled = babel.transformSync(source, {
  filename: sourceFile,
  presets: [[require.resolve('@babel/preset-env'), { targets: { node: 'current' } }]]
}).code
const moduleBox = { exports: {} }
new Function('module', 'exports', 'require', compiled)(moduleBox, moduleBox.exports, require)
const granularity = moduleBox.exports

const tests = []
function test(name, fn) { tests.push({ name, fn }) }

test('regular electricity mode never requires a temporal granularity', () => {
  assert.strictEqual(granularity.normalizeElectricityFactorMode('regular'), 'regular')
  assert.strictEqual(granularity.resolveTaskElectricityFactor({ mode: 'regular' }).granularity, null)
})

test('timespace mode requires an explicit month day or hour choice', () => {
  assert.throws(() => granularity.resolveTaskElectricityFactor({ mode: 'timespace' }), /粒度/)
  assert.strictEqual(granularity.resolveTaskElectricityFactor({ mode: 'timespace', granularity: 'month' }).granularity, 'month')
  assert.strictEqual(granularity.resolveTaskElectricityFactor({ mode: 'timespace', granularity: 'day' }).granularity, 'day')
  assert.strictEqual(granularity.resolveTaskElectricityFactor({ mode: 'timespace', granularity: 'hour' }).granularity, 'hour')
})

test('a task snapshot freezes mode granularity and source library together', () => {
  const frozen = granularity.freezeElectricityFactorSelection({ mode: 'timespace', granularity: 'day', region: '北京', availableGranularities: ['month', 'day'] })
  assert.deepStrictEqual(frozen, {
    mode: 'timespace', granularity: 'day', region: '北京', sourceLibraryId: 'ELEC-TS', frozen: true
  })
})

test('selection cannot use a granularity unavailable for the task region', () => {
  assert.throws(() => granularity.freezeElectricityFactorSelection({ mode: 'timespace', granularity: 'hour', region: '北京', availableGranularities: ['month'] }), /小时/)
})

test('detail labels and periods follow the frozen task granularity', () => {
  assert.deepStrictEqual(granularity.detailColumnsFor('month'), ['月份', '用电量', '电碳因子', '排放量'])
  assert.deepStrictEqual(granularity.detailColumnsFor('day'), ['日期', '用电量', '电碳因子', '排放量'])
  assert.deepStrictEqual(granularity.detailColumnsFor('hour'), ['日期', '小时', '用电量', '电碳因子', '排放量'])
  assert.strictEqual(granularity.periodForRecord('month', '2026-10'), '2026-10')
  assert.strictEqual(granularity.periodForRecord('hour', '2026-10-01', 23), '2026-10-01 23:00-24:00')
})

test('month and day details do not fabricate hourly records', () => {
  const monthRows = granularity.buildGranularityRows('month', '2026-01-01', '2026-03-31', 3000)
  const dayRows = granularity.buildGranularityRows('day', '2026-01-01', '2026-01-03', 300)
  const hourRows = granularity.buildGranularityRows('hour', '2026-01-01', '2026-01-03', 720)
  assert.strictEqual(monthRows.length, 3)
  assert.strictEqual(dayRows.length, 3)
  assert.strictEqual(hourRows.length, 24)
  assert.ok(monthRows.every(row => row.hour === null))
  assert.ok(dayRows.every(row => row.hour === null))
  assert.ok(hourRows.every(row => Number.isInteger(row.hour)))
})

test('green electricity is not treated as grid electricity detail', () => {
  assert.strictEqual(granularity.isGridElectricityName('外购市电'), true)
  assert.strictEqual(granularity.isGridElectricityName('光伏电力'), false)
  assert.strictEqual(granularity.isGridElectricityName('绿电'), false)
})
test('changing granularity after freeze requires returning to stage two', () => {
  const frozen = granularity.freezeElectricityFactorSelection({ mode: 'timespace', granularity: 'hour', region: '北京', availableGranularities: ['hour'] })
  assert.strictEqual(granularity.ensureSameFrozenSelection(frozen, { granularity: 'hour' }), true)
  assert.throws(() => granularity.ensureSameFrozenSelection(frozen, { granularity: 'day' }), /阶段 2/)
})

let failed = 0
tests.forEach(({ name, fn }) => {
  try { fn(); console.log('PASS', name) }
  catch (err) { failed += 1; console.error('FAIL', name); console.error(' ', err.message) }
})
console.log(`\n${tests.length - failed}/${tests.length} passed`)
process.exit(failed ? 1 : 0)