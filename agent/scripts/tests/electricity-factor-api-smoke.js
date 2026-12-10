const fs = require('fs')
const os = require('os')
const path = require('path')
const http = require('http')
const { spawn, spawnSync } = require('child_process')

const serverDir = path.resolve(__dirname, '../../server')
const dbFile = path.join(os.tmpdir(), 'electricity-factor-smoke-' + Date.now() + '.db')
const port = 3104
const env = Object.assign({}, process.env, { DB_FILE: dbFile, PORT: String(port), HOST: '127.0.0.1' })

function request(method, pathname, body) {
  return new Promise((resolve, reject) => {
    const payload = body == null ? null : JSON.stringify(body)
    const req = http.request({
      hostname: '127.0.0.1', port, path: pathname, method,
      headers: payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}
    }, res => {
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
  for (let i = 0; i < 60; i++) {
    try { await request('GET', '/api/health'); return } catch (e) {}
    await new Promise(resolve => setTimeout(resolve, 150))
  }
  throw new Error('server did not start')
}

async function main() {
  const init = spawnSync(process.execPath, ['scripts/db-init.js'], { cwd: serverDir, env, encoding: 'utf8' })
  if (init.status !== 0) throw new Error('db init failed: ' + init.stderr)
  const child = spawn(process.execPath, ['index.js'], { cwd: serverDir, env, stdio: 'ignore' })
  try {
    await waitForServer()
    const records = [
      { recordId: 'm1', libraryId: 'ELEC-TS', regionCode: '11', regionName: '北京', regionLevel: 'province', granularity: 'month', period: '2026-10', hour: null, value: 0.437683384, unit: 'kgCO₂e/kWh', source: 'test' },
      { recordId: 'd1', libraryId: 'ELEC-TS', regionCode: '11', regionName: '北京', regionLevel: 'province', granularity: 'day', period: '2026-10-01', hour: null, value: 0.388084395, unit: 'kgCO₂e/kWh', source: 'test' },
      { recordId: 'h1', libraryId: 'ELEC-TS', regionCode: '11', regionName: '北京', regionLevel: 'province', granularity: 'hour', period: '2026-10-01', hour: 0, value: 0.331698031, unit: 'kgCO₂e/kWh', source: 'test' },
      { recordId: 'h24', libraryId: 'ELEC-TS', regionCode: '11', regionName: '北京', regionLevel: 'province', granularity: 'hour', period: '2026-10-01', hour: 23, value: 0.455987199, unit: 'kgCO₂e/kWh', source: 'test' }
    ]
    const imported = await request('POST', '/api/factors/electricity-records', { libraryId: 'ELEC-TS', mode: 'replace', records })
    if (imported.added !== 4 || imported.summary.total !== 4) throw new Error('replace import count mismatch')
    if (imported.summary.monthCount !== 1 || imported.summary.dayCount !== 1 || imported.summary.hourCount !== 2) throw new Error('level summary mismatch')
    const all = await request('GET', '/api/factors/electricity-records?libraryId=ELEC-TS&page=1&pageSize=20')
    if (all.total !== 4 || all.records.length !== 4) throw new Error('list count mismatch')
    if (!Array.isArray(imported.summary.regions) || imported.summary.regions[0].code !== '11') throw new Error('summary regions missing')
    if (!Array.isArray(imported.summary.levels) || imported.summary.levels.length !== 3) throw new Error('summary levels missing')
    if (imported.summary.coveragePeriod !== '2026-10 ~ 2026-10-01') throw new Error('summary coverage period mismatch')
    if (imported.summary.expectedHours !== 24 || imported.summary.actualHours !== 2) throw new Error('summary hourly completeness mismatch')
    const monthRange = await request('GET', '/api/factors/electricity-records?libraryId=ELEC-TS&periodFrom=2026-10-01&periodTo=2026-10-01')
    if (!monthRange.records.some(r => r.granularity === 'month') || !monthRange.records.some(r => r.granularity === 'day')) throw new Error('month should be included in overlapping date range')
    const month = await request('GET', '/api/factors/electricity-records?libraryId=ELEC-TS&granularity=month')
    if (month.total !== 1 || month.records[0].period !== '2026-10') throw new Error('month filter mismatch')
    const day = await request('GET', '/api/factors/electricity-records?libraryId=ELEC-TS&granularity=day&periodFrom=2026-10-01&periodTo=2026-10-01')
    if (day.total !== 1 || day.records[0].period !== '2026-10-01') throw new Error('day filter mismatch')
    const duplicate = await request('POST', '/api/factors/electricity-records', { libraryId: 'ELEC-TS', mode: 'append', records: [records[0]] })
    if (duplicate.added !== 0 || duplicate.skipped !== 1) throw new Error('append duplicate policy mismatch')
    const deleted = await request('DELETE', '/api/factors/electricity-records?libraryId=ELEC-TS')
    if (deleted.deleted !== 4) throw new Error('delete count mismatch')
    const empty = await request('GET', '/api/factors/electricity-records?libraryId=ELEC-TS')
    if (empty.total !== 0) throw new Error('delete did not clear records')
    console.log(JSON.stringify({ imported: imported.summary, month: month.total, day: day.total, duplicate: { added: duplicate.added, skipped: duplicate.skipped }, deleted: deleted.deleted }))
  } finally {
    child.kill()
    for (const suffix of ['', '-wal', '-shm']) { try { fs.unlinkSync(dbFile + suffix) } catch (e) {} }
  }
}

main().catch(err => { console.error(err.stack || err.message); process.exit(1) })