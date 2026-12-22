const assert = require('assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync, spawn } = require('child_process')
const http = require('http')

const serverDir = path.resolve(__dirname, '../../server')
const dbFile = path.join(os.tmpdir(), 'gf-level-api-' + Date.now() + '.db')
const env = Object.assign({}, process.env, { DB_FILE: dbFile, PORT: '3117', HOST: '127.0.0.1' })

function request(method, pathname, body) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null
    const req = http.request({ hostname: '127.0.0.1', port: 3117, path: pathname, method, headers: payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {} }, res => {
      let raw = ''
      res.on('data', chunk => { raw += chunk })
      res.on('end', () => {
        let json
        try { json = JSON.parse(raw) } catch (error) { return reject(new Error('invalid json: ' + raw)) }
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
    try { await request('GET', '/api/health'); return } catch (error) { await new Promise(resolve => setTimeout(resolve, 200)) }
  }
  throw new Error('server did not start')
}

function task(id, level, extra) {
  return Object.assign({ id, scenarioCode: 'GF', name: '测试工厂', productName: '测试工厂', standard: 'GB/T 36132-2025', status: 'active', currentStepIndex: 0, factoryId: 'demo-xiaomi-auto', baselineYear: '2025', declarationLevel: level }, extra || {})
}

async function expectStatus(fn, status) {
  try { await fn(); throw new Error('expected HTTP ' + status) } catch (error) { assert.strictEqual(error.status, status) }
}

async function main() {
  const init = spawnSync(process.execPath, ['scripts/db-init.js'], { cwd: serverDir, env, encoding: 'utf8' })
  if (init.status !== 0) throw new Error('db init failed: ' + init.stderr)
  const child = spawn(process.execPath, ['index.js'], { cwd: serverDir, env, stdio: 'ignore' })
  try {
    await waitForServer()
    await expectStatus(() => request('POST', '/api/accounting/tasks', task('gf-no-level', '')), 400)
    await request('POST', '/api/accounting/tasks', task('gf-muni', 'municipal'))
    await request('POST', '/api/accounting/tasks', task('gf-prov', 'provincial'))
    await request('POST', '/api/accounting/tasks', task('gf-nat', 'national'))
    const list = await request('GET', '/api/accounting/tasks?scenarioCode=GF')
    assert.strictEqual(list.filter(row => ['gf-muni', 'gf-prov', 'gf-nat'].includes(row.id)).length, 3, 'three levels coexist')
    await expectStatus(() => request('POST', '/api/accounting/tasks', task('gf-muni', 'municipal')), 409)
    const muni = await request('POST', '/api/accounting/green-factory/tasks/gf-muni/confirm-phase-one', {})
    assert.strictEqual(muni.eligibilityDecision.result, 'pass')
    assert.strictEqual(muni.eligibilityDecision.reasonCode, 'NO_LOWER_LEVEL_REQUIRED')
    await expectStatus(() => request('POST', '/api/accounting/green-factory/tasks/gf-prov/confirm-phase-one', {}), 409)
    const prov = await request('GET', '/api/accounting/tasks/gf-prov')
    assert.strictEqual(prov.currentStepIndex, 0, 'blocked task stays at phase one')
    await expectStatus(() => request('PUT', '/api/accounting/tasks/gf-muni', { declarationLevel: 'national' }), 409)
    const snapshot = muni.eligibilityDecision
    const updated = await request('PUT', '/api/accounting/tasks/gf-muni', { eligibilityDecision: { result: 'blocked' }, currentStepIndex: 1 })
    assert.deepStrictEqual(updated.eligibilityDecision, snapshot, 'confirmed eligibility snapshot is immutable')
    console.log(JSON.stringify({ levelsCoexist: true, blockedStayAtPhaseOne: true, snapshotPreserved: true }))
  } finally {
    child.kill()
    try { fs.unlinkSync(dbFile) } catch (error) {}
  }
}

main().catch(error => { console.error(error.stack || error.message); process.exit(1) })
