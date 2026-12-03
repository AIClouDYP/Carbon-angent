/**
 * 种子数据写入：把前端 src/mock/*.js 的数据灌进 SQLite。
 * 只写数据表，不删表；调用方负责事务与「是否已有数据」的判定。
 */
const { toJson } = require('./db')

const SEED_VERSION = 1

function seedAgents(db) {
  const { getAgentsSeed } = require('./mock-source')
  const agents = getAgentsSeed()
  const stmt = db.prepare(
    `INSERT INTO agent (id, name, icon, icon_bg, description, status,
       today_completed, today_running, today_exceptions, capabilities, sort_no)
     VALUES (@id, @name, @icon, @icon_bg, @description, @status,
       @today_completed, @today_running, @today_exceptions, @capabilities, @sort_no)`
  )
  agents.forEach((a, i) => {
    stmt.run({
      id: a.id,
      name: a.name,
      icon: a.icon || null,
      icon_bg: a.iconBg || null,
      description: a.description || null,
      status: a.status || 'online',
      today_completed: a.todayCompleted || 0,
      today_running: a.todayRunning || 0,
      today_exceptions: a.todayExceptions || 0,
      capabilities: toJson(a.capabilities || []),
      sort_no: i
    })
  })
  return agents.length
}

function seedTasks(db) {
  const { getTasksSeed } = require('./mock-source')
  const { tasks } = getTasksSeed()
  const taskStmt = db.prepare(
    `INSERT INTO task (id, agent_id, agent_name, type, status, start_time, duration, summary, sort_no)
     VALUES (@id, @agent_id, @agent_name, @type, @status, @start_time, @duration, @summary, @sort_no)`
  )
  const stepStmt = db.prepare(
    `INSERT INTO task_step (step_id, task_id, step_no, name, detail, status, start_time, duration, result)
     VALUES (@step_id, @task_id, @step_no, @name, @detail, @status, @start_time, @duration, @result)`
  )
  let stepCount = 0
  tasks.forEach((t, i) => {
    taskStmt.run({
      id: t.id,
      agent_id: t.agentId || '',
      agent_name: t.agentName || null,
      type: t.type || null,
      status: t.status || 'pending',
      start_time: t.startTime || null,
      duration: t.duration || 0,
      summary: t.summary || null,
      sort_no: i
    })
    ;(t.steps || []).forEach((s, j) => {
      stepCount++
      stepStmt.run({
        step_id: s.id || t.id + '-step-' + j,
        task_id: t.id,
        step_no: j,
        name: s.name || '',
        detail: s.detail || null,
        status: s.status || 'pending',
        start_time: s.startTime || null,
        duration: s.duration || 0,
        result: s.result === undefined ? null : s.result
      })
    })
  })
  return { tasks: tasks.length, steps: stepCount }
}

function seedNotifications(db) {
  const { getNotificationsSeed } = require('./mock-source')
  const list = getNotificationsSeed()
  const stmt = db.prepare(
    `INSERT INTO notification (id, agent_id, agent_name, title, description, severity, status,
       time, suggested_action, business_page, task_id, intervention_options, resolved_time, sort_no)
     VALUES (@id, @agent_id, @agent_name, @title, @description, @severity, @status,
       @time, @suggested_action, @business_page, @task_id, @intervention_options, @resolved_time, @sort_no)`
  )
  list.forEach((n, i) => {
    stmt.run({
      id: n.id,
      agent_id: n.agentId || null,
      agent_name: n.agentName || null,
      title: n.title || '',
      description: n.description || null,
      severity: n.severity || 'low',
      status: n.status || 'pending',
      time: n.time || null,
      suggested_action: n.suggestedAction || null,
      business_page: n.businessPage || null,
      task_id: n.taskId || null,
      intervention_options: toJson(n.interventionOptions || []),
      resolved_time: n.resolvedTime || null,
      sort_no: i
    })
  })
  return list.length
}

/**
 * 演示企业资料：所有业务场景共用，场景补充数据保存在 scenario_data 中。
 */
function seedEnterpriseInfo(db) {
  const now = new Date().toISOString()
  const scenarioData = {
    ORG: { annualRevenueWan: 3650000, energyConsumptionTce: 34418, cleanEnergyRatio: 18.6 },
    BJ: { keyUnit: true, quotaStatus: '已纳入' },
    ZCF: { employees: 12000, factoryArea: 720000 },
    GF: { employees: 12000, greenFactoryLevel: '国家级' }
  }
  db.prepare(`INSERT INTO enterprise_info
    (id,skey,name,industry,location,main_product,union_code,org_key,scenario_data,enabled,created_at,updated_at)
    VALUES (@id,@skey,@name,@industry,@location,@main_product,@union_code,@org_key,@scenario_data,1,@now,@now)
    ON CONFLICT(skey) DO UPDATE SET
      name=excluded.name, industry=excluded.industry, location=excluded.location,
      main_product=excluded.main_product, union_code=excluded.union_code,
      org_key=excluded.org_key, enabled=1, updated_at=excluded.updated_at`).run({
    id: 'demo-xiaomi-auto',
    skey: 'DEMO-XIAOMI-AUTO-001',
    name: '小米汽车科技有限公司',
    industry: '汽车制造',
    location: '北京经济技术开发区',
    main_product: '智能电动汽车',
    union_code: 'DEMO-UNION-CODE-001',
    org_key: 'DEMO-YIZHUANG-PARK-001',
    scenario_data: toJson(scenarioData),
    now
  })
  return 1
}
function seedChat(db) {
  const { getChatSeed } = require('./mock-source')
  const { quickQuestions, agentReplies, defaultReply } = getChatSeed()

  const qStmt = db.prepare('INSERT INTO chat_quick_question (text, sort_no) VALUES (?, ?)')
  ;(quickQuestions || []).forEach((q, i) => qStmt.run(q, i))

  const rStmt = db.prepare(
    'INSERT INTO chat_reply (id, agent_id, sort_no, text, payload) VALUES (?, ?, ?, ?, ?)'
  )
  let count = 0
  Object.keys(agentReplies || {}).forEach((agentId) => {
    ;(agentReplies[agentId] || []).forEach((r, i) => {
      count++
      rStmt.run(agentId + '-' + i, agentId, i, r.text || '', toJson(r.data || null))
    })
  })
  if (defaultReply) {
    count++
    rStmt.run('* -0', '*', 0, defaultReply.text || '', toJson(defaultReply.data || null))
  }
  return { questions: (quickQuestions || []).length, replies: count }
}

/**
 * 主入口：写入全部种子并记录版本。
 */
function seedAll(db) {
  const result = {}
  result.agents = seedAgents(db)
  result.tasks = seedTasks(db)
  result.notifications = seedNotifications(db)
  result.chat = seedChat(db)
  result.enterprises = seedEnterpriseInfo(db)
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(
    'seed_version',
    String(SEED_VERSION)
  )
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(
    'seeded_at',
    new Date().toISOString()
  )
  return result
}
module.exports = { seedAll, seedEnterpriseInfo, SEED_VERSION }
