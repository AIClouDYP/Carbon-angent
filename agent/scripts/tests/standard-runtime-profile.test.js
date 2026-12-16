const assert = require('assert')
const fs = require('fs')
const path = require('path')
const root = path.resolve(__dirname, '../..')
const file = path.join(root, 'src/pages/zcip/agent-center/data/runtime/standardRuntimeProfile.js')
const source = fs.readFileSync(file, 'utf8')
const compiled = source
  .replace(/export function /g, 'function ')
  .replace(/^export default .*$/m, '')
const moduleBox = { exports: {} }
new Function('module', compiled + String.fromCharCode(10) + 'module.exports = { normalizeBoundarySchema, buildStandardRuntimeProfile, evaluateCalculationContract, applyModelBlueprintToStages, buildReportSectionsFromContract, runtimeConfigVersions, validateRuntimeProfile }')(moduleBox)
const api = moduleBox.exports

const schema = api.normalizeBoundarySchema({ schema: [{ key: 'batteryModel', label: '电池型号', type: 'text' }] })
assert.strictEqual(schema[0].key, 'batteryModel')
assert.strictEqual(schema[0].label, '电池型号')

const profile = api.buildStandardRuntimeProfile({
  standardConfig: {
    code: 'EU-Battery',
    version: '2023-1542',
    runtimeProfile: {
      profileKey: 'eu-battery-2023-1542',
      calculationContract: {
        version: '2.0.0',
        metrics: [{ key: 'cf', name: '碳足迹', numerator: 'totalEmission', denominator: { type: 'field', key: 'serviceLifeDeliveredEnergy' }, unit: 'kgCO2e/kWh', primary: true }]
      }
    }
  },
  boundaryTemplate: { fields: ['serviceLifeDeliveredEnergy'], defaults: { serviceLifeDeliveredEnergy: 100 } },
  modelSkill: { modelBlueprint: { hierarchy: ['product', 'stage', 'process'], requiredProcessTypes: ['电芯制造'] } },
  skillConfigs: { 'calculation-orchestration': { version: '2.1.0', toolBindings: ['emission-calculator'] } }
})
assert.strictEqual(profile.profileKey, 'eu-battery-2023-1542')
assert.strictEqual(profile.calculationContract.metrics[0].key, 'cf')
assert.strictEqual(api.evaluateCalculationContract(profile.calculationContract, 500, { serviceLifeDeliveredEnergy: 100 }).primaryMetric.value, 5)
assert.strictEqual(profile.skillBindings['calculation-orchestration'].version, '2.1.0')
assert.strictEqual(api.applyModelBlueprintToStages([{ title: '阶段', processes: [] }], profile.modelBlueprint)[0].processes[0].name, '电芯制造')
assert.strictEqual(api.validateRuntimeProfile(profile).ok, true)
console.log('standard runtime profile tests passed')
