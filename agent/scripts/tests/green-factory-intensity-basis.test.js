const assert = require('assert')
const fs = require('fs')
const path = require('path')

const file = path.resolve(__dirname, '../../src/pages/zcip/green-factory/accounting/agent.vue')
const source = fs.readFileSync(file, 'utf8')
const stage2 = source.slice(source.indexOf('v-else-if="currentStepIndex === 1"'), source.indexOf('v-else-if="currentStepIndex === 2"'))
const stage3 = source.slice(source.indexOf('v-else-if="currentStepIndex === 2"'), source.indexOf('v-else-if="currentStepIndex === 3"'))

assert(stage2.includes('stage2-basis-switch'), 'stage 2 must expose indicator-level accounting basis switch')
assert(stage2.includes('stage2IntensityBasis(grp)'), 'stage 2 switch must bind to the indicator basis')
assert(stage3.includes('stage3BasisLabel(grp)'), 'stage 3 must show the selected basis read-only')
assert(!stage3.includes('stage2-basis-switch'), 'stage 3 must not switch accounting basis')
console.log('green-factory intensity basis test passed')
