#!/usr/bin/env node
/**
 * 核算公式库设计种子契约测试。
 * 运行：node scripts/tests/formula-library-v2.test.js
 */
const assert = require('assert')
const fs = require('fs')
const path = require('path')
const babel = require('@babel/core')

const root = path.resolve(__dirname, '../..')
const sourceFile = path.join(root, 'src/pages/zcip/agent-center/data/formulaLibraryV2.js')
const source = fs.readFileSync(sourceFile, 'utf8')
const compiled = babel.transformSync(source, {
  filename: sourceFile,
  presets: [[require.resolve('@babel/preset-env'), { targets: { node: 'current' } }]]
}).code
const moduleBox = { exports: {} }
new Function('module', 'exports', 'require', compiled)(moduleBox, moduleBox.exports, require)
const lib = moduleBox.exports

const tests = []
function test(name, fn) {
  tests.push({ name, fn })
}

test('seed contains explicit object types, source objects, parameter groups and bindings', () => {
  assert.ok(Array.isArray(lib.V2_OBJECT_TYPES) && lib.V2_OBJECT_TYPES.length > 0)
  assert.ok(Array.isArray(lib.V2_SOURCE_OBJECTS) && lib.V2_SOURCE_OBJECTS.length > 0)
  assert.ok(Array.isArray(lib.V2_PARAM_GROUPS) && lib.V2_PARAM_GROUPS.length > 0)
  assert.ok(Array.isArray(lib.V2_OBJECT_BINDINGS) && lib.V2_OBJECT_BINDINGS.length > 0)
  const fuelType = lib.V2_OBJECT_TYPES.find(t => t.objectTypeCode === 'OT-UTIL-FUEL')
  assert.ok(fuelType, '燃料燃烧对象类型应存在')
})

test('formula families carry stable semantic fields required by the business contract', () => {
  const fuel = lib.V2_FAMILIES.find(f => f.familyCode === 'CALC-UTIL-FUEL-E')
  for (const key of ['indicatorCode', 'kind', 'boundary', 'method']) {
    assert.ok(fuel[key], `公式族缺少 ${key}`)
  }
  const pcf = lib.V2_FAMILIES.find(f => f.familyCode === 'CALC-PCF-CFP')
  assert.strictEqual(pcf.layer, 'product')
})

test('parameter group fields expose symbol, unit, dimension and required contract', () => {
  const group = lib.V2_PARAM_GROUPS.find(g => g.paramGroupCode === 'PG-FUEL-COMBUSTION')
  group.fields.forEach(field => {
    for (const key of ['symbol', 'name', 'unit', 'dimension', 'required']) {
      assert.ok(Object.prototype.hasOwnProperty.call(field, key), `${field.symbol || '字段'} 缺少 ${key}`)
    }
  })
})

test('source object creation inherits family and parameter group from object type', () => {
  const result = lib.createSourceObject({
    sourceObjectCode: 'SRC-LNG',
    objectTypeCode: 'OT-UTIL-FUEL',
    name: '液化天然气'
  }, lib.V2_FAMILIES, lib.V2_PARAM_GROUPS, lib.V2_OBJECT_BINDINGS)
  assert.strictEqual(result.ok, true)
  assert.strictEqual(result.binding.familyCode, 'CALC-UTIL-FUEL-E')
  assert.strictEqual(result.binding.paramGroupVersion, 'v1.0.0')
})

test('catalog search supports family code, standard formula code and indicator name', () => {
  const families = lib.V2_FAMILIES
  const versions = lib.V2_VERSIONS
  assert.ok(lib.matchesFamilySearch(families.find(f => f.familyCode === 'CALC-ORG-FUEL-E'), versions, 'CALC-ORG-FUEL-E'))
  assert.ok(lib.matchesFamilySearch(families.find(f => f.familyCode === 'CALC-PCF-CFP'), versions, 'FL-P22'))
  assert.ok(lib.matchesFamilySearch(families.find(f => f.familyCode === 'CALC-PCF-CFP'), versions, '产品碳足迹'))
})

test('product layer filter does not cross flow, process and product levels', () => {
  const families = lib.V2_FAMILIES
  assert.strictEqual(lib.matchesProductLayer(families.find(f => f.familyCode === 'CALC-PCF-FLOW-E'), 'flow'), true)
  assert.strictEqual(lib.matchesProductLayer(families.find(f => f.familyCode === 'CALC-PCF-FLOW-E'), 'product'), false)
  assert.strictEqual(lib.matchesProductLayer(families.find(f => f.familyCode === 'CALC-PCF-PROC-E'), 'process'), true)
  assert.strictEqual(lib.matchesProductLayer(families.find(f => f.familyCode === 'CALC-PCF-PROC-E'), 'flow'), false)
})

test('model-build contract returns structured parameter requirements without concrete factor codes', () => {
  const fuel = lib.V2_FAMILIES.find(f => f.familyCode === 'CALC-UTIL-FUEL-E')
  const version = lib.V2_VERSIONS.find(v => v.versionCode === 'CALC-UTIL-FUEL-E@v1.0.0')
  const result = lib.buildModelContract(fuel, version, lib.V2_FAMILIES, lib.V2_VERSIONS)
  assert.strictEqual(result.status, 'resolved')
  assert.strictEqual(result.versionCode, version.versionCode)
  assert.ok(Array.isArray(result.parameters) && result.parameters.length > 0)
  const factor = result.parameters.find(p => p.symbol === 'EF')
  assert.strictEqual(factor.sourceType, 'factorLibrary')
  assert.ok(factor.sourceRole)
  assert.strictEqual(Object.prototype.hasOwnProperty.call(factor, 'factorCode'), false)
})

test('aggregation contract keeps rule scope separate from scenario model instances', () => {
  const total = lib.V2_FAMILIES.find(f => f.familyCode === 'CALC-ORG-TOTAL-E')
  const version = lib.V2_VERSIONS.find(v => v.familyCode === total.familyCode)
  const result = lib.buildModelContract(total, version, lib.V2_FAMILIES, lib.V2_VERSIONS)
  assert.ok(result.aggregation)
  assert.strictEqual(result.aggregation.operator, 'sum')
  assert.strictEqual(result.aggregation.scopeSource, 'scenarioModel')
})

test('standard references expose version and formula code for policy-library lookup', () => {
  const fuel = lib.V2_FAMILIES.find(f => f.familyCode === 'CALC-UTIL-FUEL-E')
  const version = lib.V2_VERSIONS.find(v => v.versionCode === 'CALC-UTIL-FUEL-E@v1.0.0')
  const ref = lib.buildModelContract(fuel, version, lib.V2_FAMILIES, lib.V2_VERSIONS).standardRefs[0]
  assert.ok(ref.standardCode)
  assert.ok(Object.prototype.hasOwnProperty.call(ref, 'standardVersion'))
  assert.ok(ref.clause)
  assert.ok(ref.standardFormulaCode)
})

let failed = 0
tests.forEach(({ name, fn }) => {
  try {
    fn()
    console.log('✓', name)
  } catch (err) {
    failed += 1
    console.error('✗', name)
    console.error(' ', err.message)
  }
})
console.log(`\n${tests.length - failed}/${tests.length} passed`)
process.exit(failed ? 1 : 0)
