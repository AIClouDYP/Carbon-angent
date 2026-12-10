/**
 * GWP 接口端到端验证（需服务已在 PORT 运行）
 * 用法：node scripts/verify-gwp-api.js [port]
 */
const http = require('http')

const PORT = Number(process.argv[2] || process.env.PORT || 4177)

function req(method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null
    const r = http.request({
      host: '127.0.0.1',
      port: PORT,
      path,
      method,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}
    }, res => {
      let buf = ''
      res.on('data', c => { buf += c })
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(buf) }) } catch (e) { resolve({ status: res.statusCode, body: buf }) }
      })
    })
    r.on('error', reject)
    if (data) r.write(data)
    r.end()
  })
}

async function main() {
  const results = []

  const all = await req('GET', '/api/factors/gwp')
  results.push(['GET /gwp 全量读库', all.status === 200 && all.body.data.factors.length === 42, `status=${all.status} count=${all.body.data && all.body.data.factors.length}`])

  const ar5 = await req('GET', '/api/factors/gwp?version=AR5')
  results.push(['GET /gwp?version=AR5', ar5.status === 200 && ar5.body.total === 16, `total=${ar5.body.total}`])

  const ch4 = await req('GET', '/api/factors/gwp?gas=CH%E2%82%84&version=AR6')
  results.push(['GET /gwp?gas=CH₄&version=AR6', ch4.status === 200 && ch4.body.total === 2, `total=${ch4.body.total}`])

  const one = await req('GET', '/api/factors/gwp/GWP-CV-006')
  results.push(['GET /gwp/GWP-CV-006 (SF₆)', one.status === 200 && one.body.data.value === '25200', `value=${one.body.data && one.body.data.value}`])

  const c1 = await req('POST', '/api/factors/gwp/convert', {
    gases: [{ gas: 'CH₄', amount: 100, sourceKind: 'fossil' }, { gas: 'N₂O', amount: 1 }, { gas: 'CO₂', amount: 1000 }],
    context: { scenario: 'org-accounting' }
  })
  results.push(['POST /convert AR6 路由', c1.status === 200 && c1.body.data.total === 4253 && c1.body.data.version === 'AR6', `total=${c1.body.data && c1.body.data.total} version=${c1.body.data && c1.body.data.version}`])

  const c2 = await req('POST', '/api/factors/gwp/convert', {
    gases: [{ gas: 'CH₄', amount: 100 }, { gas: 'N₂O', amount: 1 }],
    context: { standardCodes: ['CBAM'] }
  })
  results.push(['POST /convert CBAM→AR5', c2.status === 200 && c2.body.data.total === 3065 && c2.body.data.version === 'AR5', `total=${c2.body.data && c2.body.data.total} version=${c2.body.data && c2.body.data.version}`])

  const c3 = await req('POST', '/api/factors/gwp/convert', {
    gases: [{ gas: 'CH₄', amount: 100 }],
    context: { scenario: 'org-accounting' }
  })
  results.push(['POST /convert 甲烷未拆分熔断', c3.status === 200 && (c3.body.data.guards || []).some(g => g.id === 'GWP-CH4-NO-SPLIT-AR6'), `guards=${JSON.stringify(c3.body.data && c3.body.data.guards)}`])

  const c4 = await req('POST', '/api/factors/gwp/convert', {
    gases: [{ gas: '不存在的气体', amount: 1 }],
    context: {}
  })
  results.push(['POST /convert 未知气体熔断', c4.status === 200 && (c4.body.data.guards || []).some(g => g.id === 'GWP-GAS-NOT-FOUND'), `guards=${JSON.stringify(c4.body.data && c4.body.data.guards)}`])

  const sync = await req('POST', '/api/factors/gwp/sync', {})
  results.push(['POST /sync 幂等', sync.status === 200 && sync.body.data.after === 42 && sync.body.data.inserted === 0, `inserted=${sync.body.data && sync.body.data.inserted} updated=${sync.body.data && sync.body.data.updated}`])

  let failed = 0
  results.forEach(([name, pass, detail]) => {
    if (!pass) failed++
    console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  (${detail})`)
  })
  console.log(`\n${results.length - failed}/${results.length} 通过`)
  process.exit(failed ? 1 : 0)
}

main().catch(e => { console.error('请求失败:', e.message); process.exit(1) })
