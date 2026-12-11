const assert = require('assert')
const fs = require('fs')
const path = require('path')

const root = path.resolve(__dirname, '../../src/pages/zcip/green-factory/accounting')
const vue = fs.readFileSync(path.join(root, 'agent.vue'), 'utf8')
const core = fs.readFileSync(path.join(root, 'agentCoreMixin.js'), 'utf8')
const chat = fs.readFileSync(path.join(root, 'agentChatMixin.js'), 'utf8')

assert(vue.includes('buildWelcomeGuide'), 'welcome entry must consume the shared guide builder')
assert(core.includes('buildPhaseBrief'), 'phase broadcasts must consume the shared guide builder')
assert(core.includes('buildSourceSummary'), 'phase transitions must summarize the confirmed source stage')
assert(core.includes('材料编制与数据溯源'), 'phase 4 name must match the product specification')
assert(!core.includes("name: '数据溯源与材料归档'"), 'legacy phase 4 name must be removed')
assert(chat.includes('打开自评表（整篇）'), 'stage 4 shortcut must use the real page action')
assert(!chat.includes('按六章结构填充内容'), 'stage 4 copy must not describe the retired six-section template')

console.log('green-factory guide integration test passed')
