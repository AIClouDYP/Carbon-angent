/**
 * 冒烟测试：把 4 组接口挨个打一遍，打印关键字段。
 * 用法（后端已启动的前提下）：npm run smoke
 */
const http = require('http')

const HOST = process.env.HOST || '127.0.0.1'
const PORT = Number(process.env.PORT || 3001)

function request(method, path, body) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null
    const req = http.request(
      {
        host: HOST,
        port: PORT,
        path: path,
        method: method,
        headers: payload
          ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
          : {}
      },
      (res) => {
        let raw = ''
        res.setEncoding('utf8')
        res.on('data', (c) => (raw += c))
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(raw) })
          } catch (e) {
            reject(new Error('响应不是 JSON: ' + raw.slice(0, 200)))
          }
        })
      }
    )
    req.on('error', reject)
    if (payload) req.write(payload)
    req.end()
  })
}

const checks = []

function assert(name, cond, detail) {
  checks.push({ name: name, pass: !!cond, detail: detail })
  console.log((cond ? '  [PASS] ' : '  [FAIL] ') + name + (detail ? ' -> ' + detail : ''))
}

async function main() {
  console.log('冒烟测试 ' + HOST + ':' + PORT + '\n')

  const health = await request('GET', '/api/health')
  assert('GET /api/health', health.body.code === 200, 'agents=' + health.body.data.agents)

  const agents = await request('GET', '/api/agents')
  assert('GET /api/agents 返回 5 条', Array.isArray(agents.body.data) && agents.body.data.length === 5)
  assert(
    'GET /api/agents 字段完整',
    agents.body.data[0] && agents.body.data[0].name && Array.isArray(agents.body.data[0].capabilities),
    agents.body.data[0] && agents.body.data[0].id
  )

  const one = await request('GET', '/api/agents/carbon-accounting')
  assert('GET /api/agents/:id', one.body.code === 200 && one.body.data.id === 'carbon-accounting')

  const missing = await request('GET', '/api/agents/not-exist')
  assert('GET /api/agents/:id 不存在返回 404', missing.status === 404)

  const tasks = await request('GET', '/api/tasks')
  assert('GET /api/tasks 返回 total', typeof tasks.body.total === 'number', 'total=' + tasks.body.total)

  const running = await request('GET', '/api/tasks?status=running')
  assert(
    'GET /api/tasks?status=running 已过滤',
    running.body.data.every((t) => t.status === 'running'),
    'total=' + running.body.total
  )

  const firstId = tasks.body.data[0] && tasks.body.data[0].id
  const detail = await request('GET', '/api/tasks/' + firstId)
  assert(
    'GET /api/tasks/:id 含步骤',
    detail.body.code === 200 && Array.isArray(detail.body.data.steps),
    firstId + ' steps=' + (detail.body.data && detail.body.data.steps.length)
  )

  const notif = await request('GET', '/api/notifications')
  assert('GET /api/notifications', Array.isArray(notif.body.data), 'total=' + notif.body.total)

  const unread = await request('GET', '/api/notifications/unread-count')
  assert('GET /api/notifications/unread-count', typeof unread.body.data.count === 'number', 'count=' + unread.body.data.count)

  const pending = notif.body.data.find((n) => n.status === 'pending')
  if (pending) {
    const fine = await request('POST', '/api/notifications/' + pending.id + '/intervene', { action: '冒烟测试' })
    assert(
      'POST /api/notifications/:id/intervene',
      fine.body.code === 200 && fine.body.data.status === 'resolved',
      pending.id
    )
    // 还原，避免反复跑冒烟把数据都刷成已处理
    assert('  干预后 resolvedTime 有值', !!fine.body.data.resolvedTime)
  } else {
    assert('存在可干预的 pending 告警', false, '没有 pending 记录，请 npm run db:reset')
  }

  const quick = await request('GET', '/api/chat/quick-questions')
  assert('GET /api/chat/quick-questions', Array.isArray(quick.body.data) && quick.body.data.length > 0, 'count=' + quick.body.data.length)

  const sent = await request('POST', '/api/chat/send', {
    agentId: 'carbon-accounting',
    content: '帮我核算一下园区的碳排放',
    model: 'smoke'
  })
  assert(
    'POST /api/chat/send',
    sent.body.code === 200 && !!sent.body.data.content,
    (sent.body.data && sent.body.data.id) || sent.body.message
  )

  const bad = await request('POST', '/api/chat/send', { content: '缺少 agentId' })
  assert('POST /api/chat/send 缺参数返回 400', bad.status === 400)

  const failed = checks.filter((c) => !c.pass)
  console.log('\n结果: ' + (checks.length - failed.length) + '/' + checks.length + ' 通过')
  if (failed.length) {
    console.log('失败项: ' + failed.map((f) => f.name).join(', '))
    process.exitCode = 1
  }
}

main().catch((e) => {
  console.error('\n请求失败: ' + e.message)
  console.error('请确认后端已启动：cd server && npm run dev')
  process.exitCode = 1
})
