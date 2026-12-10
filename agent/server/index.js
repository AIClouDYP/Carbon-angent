/**
 * 零碳园区智能体 · 本地开发后端
 *
 * 目的：替掉前端 src/mock 的拦截层，让数据来自真实 HTTP 接口 + SQLite，
 *       接口路径与响应体保持与 mock 完全一致，前端业务代码不用改。
 *
 * 启动：
 *   npm run db:init   # 第一次必须先建库
 *   npm run dev       # http://localhost:3001
 *
 * 前端通过 vue.config.js 的 devServer.proxy 把 /api 转发到这里。
 */
require('./loadEnv')()
const express = require('express')
const { openDb, DB_FILE } = require('./db')
const llm = require('./llm')

const PORT = Number(process.env.PORT || 3001)
const HOST = process.env.HOST || '127.0.0.1'
const aiStatus = llm.configStatus()

const db = openDb()
const app = express()

app.use(express.json({ limit: '2mb' }))

// 健康检查：便于判断「服务没起来」还是「接口写错了」
app.get('/api/health', (req, res) => {
  const agents = db.prepare('SELECT COUNT(*) AS c FROM agent').get().c
  res.json({
    code: 200,
    message: 'ok',
    data: {
      service: 'zcip-agent-server',
      db: DB_FILE,
      agents: agents,
      time: new Date().toISOString()
    }
  })
})

const { seedKnowledge } = require('./knowledgeSeeds')
const knowledgeSeedResult = seedKnowledge(db)
if (knowledgeSeedResult.templateCount || knowledgeSeedResult.processCount || knowledgeSeedResult.factorLibraryCount) {
  console.log('[server] 知识库补种:', knowledgeSeedResult)
}

app.use('/api/agents', require('./routes/agents')(db))
app.use('/api/tasks', require('./routes/tasks')(db))
app.use('/api/notifications', require('./routes/notifications')(db))
app.use('/api/chat', require('./routes/chat')(db))
app.use('/api/resources', require('./routes/resources')(db))
app.use('/api/enterprise-entities', require('./routes/enterpriseEntities')(db))

app.use('/api/accounting', require('./routes/accounting')(db))
app.use('/api/assets', require('./routes/assets')(db))
app.use('/api/standards', require('./routes/standards')(db))
app.use('/api/knowledge', require('./routes/knowledge')(db))
app.use('/api/factors', require('./routes/factors')(db))
app.use('/api/formulas', require('./routes/formulas')(db))
app.use('/api/smart-reports', require('./routes/smartReports')(db))
app.use('/api/ai', require('./routes/ai')())

// 404
app.use((req, res) => {
  res.status(404).json({ code: 404, data: null, message: '接口不存在: ' + req.originalUrl })
})

// 统一错误出口
app.use((err, req, res, next) => {
  console.error('[server]', err)
  res.status(500).json({ code: 500, data: null, message: err.message || '服务器内部错误' })
})

const server = app.listen(PORT, HOST, () => {
  console.log('[server] 本地后端已启动: http://' + HOST + ':' + PORT)
  console.log('[server] 数据库文件: ' + DB_FILE)
  console.log('[server] 健康检查:   http://' + HOST + ':' + PORT + '/api/health')
  if (!aiStatus.enabled) {
    console.warn('[server] 大模型功能未启用，缺少或待填写：' + aiStatus.missing.join('、'))
    console.warn('[server] 请先执行 npm run env:init，再在 server/.env 中填写 LLM_API_KEY')
  }
})

function shutdown() {
  server.close(() => {
    try {
      db.close()
    } catch (e) {
      /* ignore */
    }
    process.exit(0)
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
