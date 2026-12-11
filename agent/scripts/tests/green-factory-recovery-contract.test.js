const assert = require('assert')
const fs = require('fs')
const path = require('path')
const parser = require('@babel/parser')

const file = path.resolve(__dirname, '../../src/pages/zcip/green-factory/accounting/agentCoreMixin.js')
const source = fs.readFileSync(file, 'utf8')
const ast = parser.parse(source, { sourceType: 'module', plugins: ['objectRestSpread'] })
const component = ast.program.body.find(node => node.type === 'ExportDefaultDeclaration').declaration
const methodsProperty = component.properties.find(prop => prop.type === 'ObjectProperty' && prop.key && prop.key.name === 'methods')
const methodNames = methodsProperty.value.properties
  .filter(prop => prop.type === 'ObjectMethod')
  .map(prop => prop.key && prop.key.name)
const jumpToPhase = methodsProperty.value.properties.find(prop => prop.type === 'ObjectMethod' && prop.key && prop.key.name === 'jumpToPhase')
const stageBasisLabel = methodsProperty.value.properties.find(prop => prop.type === 'ObjectMethod' && prop.key && prop.key.name === 'stageBasisLabel')
const stage2SummaryValue = methodsProperty.value.properties.find(prop => prop.type === 'ObjectMethod' && prop.key && prop.key.name === 'stage2SummaryValue')

assert(methodNames.includes('buildIndicatorModels'), 'continueTask recovery dependency must be a direct Vue method')
assert(methodNames.includes('jumpToPhase'), 'jumpToPhase must be a direct Vue method')
assert(stageBasisLabel, 'stageBasisLabel must be a direct Vue method')
assert(stage2SummaryValue, 'stage2SummaryValue must be a direct Vue method')

console.log('green-factory recovery contract test passed')
