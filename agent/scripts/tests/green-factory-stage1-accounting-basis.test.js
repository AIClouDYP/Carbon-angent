const assert = require('assert')
const fs = require('fs')
const path = require('path')

const file = path.resolve(
  __dirname,
  '../../src/pages/zcip/green-factory/accounting/agent.vue'
)
const source = fs.readFileSync(file, 'utf8')
const stage1 = source.slice(
  source.indexOf('v-if="currentStepIndex === 0"'),
  source.indexOf('v-else-if="currentStepIndex === 1"')
)

assert(
  stage1.includes('product-basis-select'),
  'stage 1 product info must expose a per-product accounting basis column'
)
assert(
  stage1.includes('p.basis'),
  'stage 1 accounting basis must bind to each product'
)
assert(
  !stage1.includes('global-basis-select'),
  'stage 1 accounting basis must not be a global selector'
)
assert(
  stage1.includes('按产品产量口径核算'),
  'stage 1 must show the default product output basis label'
)
assert(
  stage1.includes('按产品产值口径核算'),
  'stage 1 must show the alternative product value basis label'
)

console.log('green-factory stage1 accounting basis test passed')
