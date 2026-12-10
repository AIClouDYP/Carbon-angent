const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync, spawn } = require('child_process')
const http = require('http')

const serverDir = path.resolve(__dirname, '../../server')
const dbFile = path.join(os.tmpdir(), 'gf-archive-' + Date.now() + '.db')
const env = Object.assign({}, process.env, { DB_FILE: dbFile, PORT: '3103', HOST: '127.0.0.1' })

function request(method, pathname, body) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null
    const req = http.request({
      hostname: '127.0.0.1',
      port: 3103,
      path: pathname,
      method,
      headers: payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}
    }, res => {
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
    try {
      await request('GET', '/api/health')
      return
    } catch (error) {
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
    const payload = {
      id: 'gf-report-task-archive-test',
      reportNo: 'GF-task-archive-test',
      name: '测试工厂-绿色工厂评价指标自评表',
      type: '绿色工厂',
      typeLabel: '绿色工厂自评价',
      subject: '测试工厂',
      standard: '《绿色工厂评价通则》（GB/T 36132-2025）',
      period: '2025',
      status: '已归档',
      sourceAgent: '绿色工厂自评价智能体',
      payload: { taskId: 'task-archive-test', score: '88.6' }
    }
    const first = await request('POST', '/api/accounting/reports', payload)
    assert(first.id === payload.id, 'first archive id')
    assert(first.subject === '测试工厂', 'first archive subject')
    const second = await request('POST', '/api/accounting/reports', Object.assign({}, payload, { name: '测试工厂-重复归档' }))
    assert(second.id === payload.id, 'second archive id')
    assert(second.name === '测试工厂-重复归档', 'second archive updates record')
    const rows = await request('GET', '/api/accounting/reports?type=' + encodeURIComponent('绿色工厂'))
    assert(rows.filter(row => row.id === payload.id).length === 1, 'archive count remains one')
    console.log(JSON.stringify({ id: first.id, count: rows.filter(row => row.id === payload.id).length, name: second.name }))
  } finally {
    child.kill()
    try { fs.unlinkSync(dbFile) } catch (error) {}
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

main().catch(error => {
  console.error(error.stack || error.message)
  process.exit(1)
})
