const assert = require('assert')
const { buildModelsFromCollect } = require('../../src/pages/zcip/green-factory/accounting/greenFactoryTaskState')

const collect = [
  {
    category: '能源低碳化',
    no: '1',
    indicator: '能源消耗强度',
    formula: 'E ÷ V',
    subs: [
      { symbol: 'E', name: '综合能耗', rows: [{ item: '外购电力', data: { unit: '万kWh', source: '自动采集 · 智能电表' }, factor: { unit: 'tce/万kWh', source: '公式库 · 折标系数' } }] },
      { symbol: 'V', name: '工业总产值', rows: [{ item: '工业总产值', data: { unit: '万元', source: '自动采集 · 财务系统' } }] }
    ]
  }
]

const models = buildModelsFromCollect(collect)
assert.strictEqual(models.length, 1)
assert.strictEqual(models[0].name, '能源消耗强度')
assert.strictEqual(models[0].category, '能源低碳化')
assert.strictEqual(models[0].formula, 'E ÷ V')
assert.strictEqual(models[0].subModules.length, 2)
assert.strictEqual(models[0].subModules[0].symbol, 'E')
assert.strictEqual(models[0].subModules[0].sources[0].name, '外购电力')
assert.strictEqual(models[0].subModules[0].sources[0].unit, '万kWh')
assert(models[0].subModules[0].sources[0].source.includes('自动采集'))
assert.strictEqual(models[0].subModules[0].sources[0].factorUnit, 'tce/万kWh')
assert.notStrictEqual(models[0].subModules[0].sources, collect[0].subs[0].rows)
collect[0].subs[0].rows[0].item = '修改采集源'
assert.strictEqual(models[0].subModules[0].sources[0].name, '外购电力')
console.log('green-factory model projection test passed')
