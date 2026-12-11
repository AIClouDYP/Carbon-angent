const assert = require('assert')
const fs = require('fs')
const path = require('path')

const file = path.resolve(__dirname, '../../src/pages/zcip/green-factory/accounting/agent.vue')
const source = fs.readFileSync(file, 'utf8')
const stage1 = source.slice(source.indexOf('v-if="currentStepIndex === 0"'), source.indexOf('v-else-if="currentStepIndex === 1"'))
assert(stage1.includes('product-basis-select'), 'stage 1 products must expose an accounting basis selector')
assert(stage1.includes('p.basis'), 'product basis must be persisted on each product')
console.log('green-factory product basis test passed')

const mixin = fs.readFileSync(path.resolve(__dirname, '../../src/pages/zcip/green-factory/accounting/agentCoreMixin.js'), 'utf8')
assert(mixin.includes("basis: 'product'"), 'restored products must default to product basis')
