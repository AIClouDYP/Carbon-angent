const assert = require('assert')
const { PHASE_NAMES, buildWelcomeGuide } = require('../../src/pages/zcip/green-factory/accounting/greenFactoryPhaseGuide')

const welcome = buildWelcomeGuide()
assert.deepStrictEqual(welcome.steps.map(step => step.name), PHASE_NAMES)
assert.strictEqual(welcome.steps.length, 4, 'welcome must stay at four stages')
assert(welcome.steps.every(step => step.agent && step.user && step.deliver), 'every stage must explain agent action, user confirmation, and delivery')
console.log('green-factory phase copy test passed')
