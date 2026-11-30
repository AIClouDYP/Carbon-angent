/**
 * 智能体接口
 * 响应结构沿用前端 mock 的 { code, data, message }
 */
const express = require('express')
const { ok, fail, parseJson } = require('../db')

/** 数据库行 -> 前端认识的 camelCase 对象 */
function toAgent(row) {
  return {
    id: row.id,
    name: row.name,
    icon: row.icon,
    iconBg: row.icon_bg,
    description: row.description,
    status: row.status,
    todayCompleted: row.today_completed,
    todayRunning: row.today_running,
    todayExceptions: row.today_exceptions,
    capabilities: parseJson(row.capabilities, [])
  }
}

module.exports = function createAgentsRouter(db) {
  const router = express.Router()

  // 全部智能体
  router.get('/', (req, res) => {
    const rows = db.prepare('SELECT * FROM agent ORDER BY sort_no').all()
    res.json(ok(rows.map(toAgent)))
  })

  // 单个智能体
  router.get('/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM agent WHERE id = ?').get(req.params.id)
    if (!row) return res.status(404).json(fail('智能体不存在: ' + req.params.id, 404))
    res.json(ok(toAgent(row)))
  })

  return router
}
