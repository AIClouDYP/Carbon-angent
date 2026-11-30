/**
 * 聊天接口
 *
 * 现状说明：这里回复的是从 chat_reply 表里取出的模板文案，用于本地把链路跑通。
 * 将来接真实大模型 / 真实后端时，只要把 POST /send 的实现换成模型调用或上游转发，
 * 返回结构保持 { code, data: { id, content, data, taskId, taskStatus }, message } 即可，
 * 前端无需改动。对话过程会落 conversation / message 两张表，方便后续接入上下文。
 */
const express = require('express')
const { ok, fail, parseJson, toJson, uid, nowText } = require('../db')
const llm = require('../llm')

module.exports = function createChatRouter(db) {
  const router = express.Router()

  // 快捷问题
  router.get('/quick-questions', (req, res) => {
    const rows = db.prepare('SELECT text FROM chat_quick_question ORDER BY sort_no').all()
    res.json(ok(rows.map((r) => r.text)))
  })

  // 发送消息
  router.post('/send', async (req, res) => {
    const body = req.body || {}
    const agentId = body.agentId || ''
    const content = body.content || ''
    const model = body.model || 'local-template'

    if (!agentId) return res.status(400).json(fail('缺少 agentId', 400))
    if (!content) return res.status(400).json(fail('消息内容不能为空', 400))

    // 取该智能体的回复池，按会话里已有条数轮换，做到「多问多答」不重样
    const replies = db
      .prepare('SELECT * FROM chat_reply WHERE agent_id = ? ORDER BY sort_no')
      .all(agentId)
    const fallback = db.prepare("SELECT * FROM chat_reply WHERE agent_id = '*' ORDER BY sort_no").all()
    const pool = replies.length ? replies : fallback
    if (!pool.length) return res.status(500).json(fail('回复模板为空，请先执行 npm run db:init', 500))

    // 找到或创建会话
    let conv = db
      .prepare('SELECT * FROM conversation WHERE agent_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(agentId)
    if (!conv) {
      const id = uid('conv')
      db.prepare(
        'INSERT INTO conversation (id, title, agent_id, model, created_at) VALUES (?, ?, ?, ?, ?)'
      ).run(id, content.slice(0, 20), agentId, model, Date.now())
      conv = { id: id }
    }
    const used = db
      .prepare("SELECT COUNT(*) AS c FROM message WHERE conversation_id = ? AND role = 'agent'")
      .get(conv.id).c
    const templateReply = pool[used % pool.length]
    let reply = templateReply
    let actualModel = model
    let aiFailed = null
    const llmConfig = llm.config()
    if (llm.enabled(llmConfig)) {
      try {
        const ai = await llm.chat({
          agentName: agentId,
          scenario: agentId,
          stageName: '',
          content: content
        }, llmConfig)
        if (ai && ai.text) {
          reply = { text: ai.text, payload: null }
          actualModel = ai.model || model
        }
      } catch (e) {
        aiFailed = e
      }
    }
    if (llm.enabled(llmConfig) && aiFailed) {
      return res.status(502).json(fail('模型调用失败：' + (aiFailed.message || '未知错误'), 502))
    }
    // 落库：用户消息 + 智能体回复
    const userMsgId = uid('msg')
    const agentMsgId = uid('msg')
    const now = Date.now()
    db.prepare(
      'INSERT INTO message (id, conversation_id, role, content, payload, model, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(userMsgId, conv.id, 'user', content, null, model, now)
    db.prepare(
      'INSERT INTO message (id, conversation_id, role, content, payload, model, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(agentMsgId, conv.id, 'agent', reply.text, reply.payload, actualModel, now + 1)

    const payload = parseJson(reply.payload, null)
    res.json(
      ok({
        id: agentMsgId,
        content: reply.text,
        data: payload,
        taskId: payload && payload.taskId ? payload.taskId : null,
        taskStatus: payload && payload.taskStatus ? payload.taskStatus : null,
        conversationId: conv.id,
        createdAt: nowText()
      })
    )
  })

  // 会话历史（为将来接真实模型预留，当前前端未使用）
  router.get('/messages', (req, res) => {
    const agentId = req.query.agentId
    if (!agentId) return res.status(400).json(fail('缺少 agentId', 400))
    const conv = db
      .prepare('SELECT * FROM conversation WHERE agent_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(agentId)
    if (!conv) return res.json(ok([]))
    const rows = db
      .prepare('SELECT * FROM message WHERE conversation_id = ? ORDER BY created_at')
      .all(conv.id)
    res.json(
      ok(
        rows.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          data: parseJson(m.payload, null),
          model: m.model,
          createdAt: m.created_at
        }))
      )
    )
  })

  return router
}

module.exports.toJson = toJson
