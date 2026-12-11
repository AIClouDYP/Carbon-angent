const assert = require('assert')
const fs = require('fs')
const path = require('path')
const babel = require('@babel/core')

const root = path.resolve(__dirname, '../..')

function loadMixin(relativeFile) {
  const sourceFile = path.join(root, relativeFile)
  const compiled = babel.transformSync(fs.readFileSync(sourceFile, 'utf8'), {
    filename: sourceFile,
    configFile: false,
    babelrc: false,
    presets: [[require.resolve('@babel/preset-env'), { targets: { node: 'current' }, modules: 'commonjs' }]]
  }).code
  const moduleBox = { exports: {} }
  new Function('module', 'exports', 'require', compiled)(moduleBox, moduleBox.exports, () => ({}))
  return moduleBox.exports.default
}

const core = loadMixin('src/pages/zcip/org-accounting/accounting/agentCoreMixin.js')
const chat = loadMixin('src/pages/zcip/org-accounting/accounting/agentChatMixin.js')
function createContext() {
  const context = {
    standards: [
      { code: 'GHG Protocol', name: 'GHG Protocol' },
      { code: 'ISO 14064-1', name: 'ISO 14064-1' }
    ],
    boundaryConfig: {
      lifecycleScope: 'equity',
      classificationScheme: 'ghg-scopes',
      selectedClassificationKeys: ['scope1', 'scope2', 'scope3'],
      timeBoundary: '2024-01-01 - 2024-12-31'
    },
    validationItems: [
      { type: 'completeness', status: 'resolved', statusLabel: '已处理' }
    ],
    periodRange: ['2026-01-01', '2026-12-31'],
    currentTaskId: null,
    taskList: [],
    $set(target, key, value) { target[key] = value },
    $message: { success() {} }
  }
  const methods = Object.assign({}, core.methods, chat.methods)
  Object.keys(methods).forEach(name => {
    if (typeof methods[name] === 'function') context[name] = methods[name].bind(context)
  })
  context.initChatFlow = () => {}
  return context
}

const context = createContext()
context.resetSession()

assert.strictEqual(context.currentStepIndex, 0)
assert.strictEqual(context.selectedStandard, 'GHG Protocol')
assert.strictEqual(context.boundaryConfig.lifecycleScope, 'operational')
assert.deepStrictEqual(context.boundaryConfig.selectedClassificationKeys, ['scope1', 'scope2'])
assert.strictEqual(context.boundaryConfig.timeBoundary, '2026-01-01 - 2026-12-31')
assert.ok(context.modelStages.some(stage => stage.key === 'fuel'))
assert.strictEqual(context.validationItems.length, 4)

const legacyContext = createContext()
legacyContext.continueTask({
  id: 'legacy-task',
  standard: 'ISO 14064-1',
  currentStepIndex: 3
})

assert.strictEqual(legacyContext.currentTaskId, 'legacy-task')
assert.strictEqual(legacyContext.selectedStandard, 'ISO 14064-1')
assert.strictEqual(legacyContext.currentStepIndex, 3)
assert.strictEqual(legacyContext.isModelBuilt, true)
assert.strictEqual(legacyContext.pageMode, 'task-active')

console.log('org accounting reset and legacy task profile tests passed')
