const assert = require('assert')
const fs = require('fs')
const path = require('path')
const parser = require('@babel/parser')
const file = path.resolve(__dirname, '../../src/pages/zcip/green-factory/accounting/agentCoreMixin.js')
const ast = parser.parse(fs.readFileSync(file, 'utf8'), { sourceType: 'module' })
const component = ast.program.body.find(n => n.type === 'ExportDefaultDeclaration').declaration
const methods = component.properties.find(p => p.key && p.key.name === 'methods').value.properties
assert(methods.some(p => p.key && p.key.name === 'stageBasisLabel'), 'stageBasisLabel must be a Vue method')
console.log('green-factory stage basis method test passed')
