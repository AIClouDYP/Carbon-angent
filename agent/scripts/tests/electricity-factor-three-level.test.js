const assert = require('assert')
const fs = require('fs')
const path = require('path')
const babel = require('@babel/core')

const root = path.resolve(__dirname, '../..')
const sourceFile = path.join(root, 'src/utils/electricityFactorService.js')
const source = fs.readFileSync(sourceFile, 'utf8')
const compiled = babel.transformSync(source, {
  filename: sourceFile,
  presets: [[require.resolve('@babel/preset-env'), { targets: { node: 'current' } }]]
}).code
const moduleBox = { exports: {} }
const localRequire = request => request === './regionDict' ? require(path.join(root, 'src/utils/regionDict.js')) : require(request)
new Function('module', 'exports', 'require', compiled)(moduleBox, moduleBox.exports, localRequire)
const service = moduleBox.exports

const SAMPLE_CSV = [
  '日期,单位,小时,碳排因子',
  '202610,北京,月,0.437683384',
  '20261001,北京,1,0.331698031',
  '20261001,北京,24,0.455987199',
  '20261001,北京,日,0.388084395',
  '20261002,北京,1,0.454287494'
].join('\n')

const tests = []
function test(name, fn) { tests.push({ name, fn }) }

test('parses date-unit-hour-factor into three independent levels', () => {
  const result = service.parseImportText(SAMPLE_CSV)
  assert.deepStrictEqual(result.errors, [])
  assert.deepStrictEqual(result.records.map(r => [r.granularity, r.period, r.hour]), [
    ['month', '2026-10', null],
    ['hour', '2026-10-01', 0],
    ['hour', '2026-10-01', 23],
    ['day', '2026-10-01', null],
    ['hour', '2026-10-02', 0]
  ])
  assert.strictEqual(result.records[0].regionName, '北京')
  assert.strictEqual(result.records[0].unit, 'kgCO₂e/kWh')
})

test('uses explicit granularity in the uniqueness key', () => {
  const records = service.parseImportText(SAMPLE_CSV).records
  const keys = records.map(service.electricityRecordKey)
  assert.strictEqual(new Set(keys).size, records.length)
  assert.ok(keys.includes('11|month|2026-10|'))
  assert.ok(keys.includes('11|day|2026-10-01|'))
  assert.ok(keys.includes('11|hour|2026-10-01|0'))
  assert.ok(keys.includes('11|hour|2026-10-01|23'))
})

test('accepts legacy headers as hourly records', () => {
  const result = service.parseImportText(['区域,日期,小时,碳排放因子', '北京,20261001,1,0.33'].join('\n'))
  assert.strictEqual(result.errors.length, 0)
  assert.strictEqual(result.records[0].granularity, 'hour')
  assert.strictEqual(result.records[0].hour, 0)
})

test('rejects invalid month day and hour values', () => {
  const result = service.parseImportText([
    '日期,单位,小时,碳排因子',
    '202613,北京,月,0.4',
    '20260231,北京,日,0.4',
    '20261001,北京,25,0.4',
    '20261001,北京,月,0.4'
  ].join('\n'))
  assert.strictEqual(result.records.length, 0)
  assert.strictEqual(result.errors.length, 4)
  assert.match(result.errors[0].message, /月份/)
  assert.match(result.errors[1].message, /日期/)
  assert.match(result.errors[2].message, /小时/)
  assert.match(result.errors[3].message, /月份/)
})

test('coverage report counts each level independently', () => {
  const report = service.buildCoverageReport(service.parseImportText(SAMPLE_CSV).records, [])
  assert.strictEqual(report.monthCount, 1)
  assert.strictEqual(report.dayCount, 1)
  assert.strictEqual(report.hourCount, 3)
  assert.strictEqual(report.monthPeriodCount, 1)
  assert.strictEqual(report.datePeriodCount, 1)
})

test('month and day records do not participate in hourly completeness', () => {
  const report = service.buildCoverageReport(service.parseImportText(SAMPLE_CSV).records, [])
  assert.strictEqual(report.expectedHours, 48)
  assert.strictEqual(report.actualHours, 3)
})

test('template demonstrates all three source levels', () => {
  const lines = service.buildTemplateCSV(false).split(/\r?\n/)
  assert.strictEqual(lines[0], '日期,单位,小时,碳排因子')
  assert.ok(lines.some(line => line.includes(',月,')))
  assert.ok(lines.some(line => line.includes(',日,')))
  assert.ok(lines.some(line => /,\d+,/.test(line)))
})

let failed = 0
tests.forEach(({ name, fn }) => {
  try { fn(); console.log('PASS', name) }
  catch (err) { failed += 1; console.error('FAIL', name); console.error(' ', err.message) }
})
console.log(`${tests.length - failed}/${tests.length} passed`)
process.exit(failed ? 1 : 0)