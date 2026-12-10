const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync, spawn } = require('child_process')
const http = require('http')

const serverDir = path.resolve(__dirname, '../../server')
const dbFile = path.join(os.tmpdir(), 'formula-smoke-' + Date.now() + '.db')
const env = Object.assign({}, process.env, { DB_FILE: dbFile, PORT: '3102', HOST: '127.0.0.1' })

function request(method, pathname, body) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null
    const req = http.request({ hostname: '127.0.0.1', port: 3102, path: pathname, method, headers: payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {} }, res => {
      let raw = ''
      res.on('data', chunk => { raw += chunk })
      res.on('end', () => {
        let json
        try { json = JSON.parse(raw) } catch (e) { return reject(new Error('invalid json: ' + raw)) }
        if (res.statusCode >= 400) return reject(Object.assign(new Error(json.message || 'http error'), { status: res.statusCode, body: json }))
        resolve(json.data)
      })
    })
    req.on('error', reject)
    if (payload) req.write(payload)
    req.end()
  })
}

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      await request('GET', '/api/health')
      return
    } catch (e) {
      await new Promise(resolve => setTimeout(resolve, 200))
    }
  }
  throw new Error('server did not start')
}

async function main() {
  const init = spawnSync(process.execPath, ['scripts/db-init.js'], { cwd: serverDir, env, encoding: 'utf8' })
  if (init.status !== 0) throw new Error('db init failed: ' + init.stderr)
  const child = spawn(process.execPath, ['index.js'], { cwd: serverDir, env, stdio: 'ignore' })
  try {
    await waitForServer()
    const catalog = await request('GET', '/api/formulas/catalog')
    if (catalog.families.length !== 30 || catalog.versions.length !== 32) throw new Error('catalog counts mismatch')
    const contract = await request('GET', '/api/formulas/model-contract?familyCode=CALC-UTIL-FUEL-E&versionCode=' + encodeURIComponent('CALC-UTIL-FUEL-E@v1.0.0'))
    if (contract.status !== 'resolved' || !contract.parameters.length) throw new Error('model contract invalid')
    const factor = contract.parameters.find(p => p.symbol === 'EF')
    if (!factor || factor.sourceType !== 'factorLibrary' || factor.factorCode) throw new Error('factor parameter contract invalid')
    if (!contract.standardRefs[0] || !Object.prototype.hasOwnProperty.call(contract.standardRefs[0], 'standardVersion')) throw new Error('standard ref missing version field')
    const type = await request('POST', '/api/formulas/object-types', { objectTypeCode: 'OT-SMOKE', scenario: 'UTIL', name: '冒烟对象', objectCode: 'O-SMOKE', owner: '测试' })
    const edited = await request('PUT', '/api/formulas/object-types/OT-SMOKE', { name: '冒烟对象已编辑', owner: '测试', status: 'active' })
    if (edited.name !== '冒烟对象已编辑') throw new Error('object type edit failed')
    const source = await request('POST', '/api/formulas/source-objects', { sourceObjectCode: 'SRC-SMOKE', objectTypeCode: 'OT-UTIL-FUEL', name: '冒烟排放源' })
    if (!source.binding || source.binding.familyCode !== 'CALC-UTIL-FUEL-E') throw new Error('source binding inheritance failed')
    await request('DELETE', '/api/formulas/object-types/OT-SMOKE')
    console.log(JSON.stringify({ catalog: { families: catalog.families.length, versions: catalog.versions.length }, contract: { status: contract.status, parameters: contract.parameters.length, standardVersionField: Object.prototype.hasOwnProperty.call(contract.standardRefs[0], 'standardVersion') }, objectType: edited.name, sourceBinding: source.binding.familyCode }))
  } finally {
    child.kill()
    try { fs.unlinkSync(dbFile) } catch (e) {}
  }
}

main().catch(err => { console.error(err.stack || err.message); process.exit(1) })
