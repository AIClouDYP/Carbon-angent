const fs = require('fs')
const path = require('path')
const { toJson, nowText } = require('../db')

function load(name) {
  return require(path.join(__dirname, name))
}

function seedKnowledge(db) {
  const now = nowText()
  const templates = load('templates')
  const processes = load('processes')
  const factors = load('factors')
  let templateCount = 0
  let processCount = 0
  let factorLibraryCount = 0
  let factorCount = 0
  if (!db.prepare('SELECT COUNT(*) AS c FROM platform_template').get().c) {
    const stmt = db.prepare('INSERT INTO platform_template (id,name,type,scope,status,version,payload,created_at,updated_at) VALUES (@id,@name,@type,@scope,@status,@version,@payload,@created_at,@updated_at)')
    templates.forEach(item => {
      stmt.run({ id: item.id, name: item.name, type: item.type || '', scope: item.scope || '', status: item.status || '已发布', version: item.version || '', payload: toJson(item), created_at: item.createdAt || now, updated_at: now })
      templateCount++
    })
  }
  if (!db.prepare("SELECT COUNT(*) AS c FROM knowledge_item WHERE library_key = 'processes'").get().c) {
    const stmt = db.prepare('INSERT INTO knowledge_item (id,library_key,item_type,name,category,version,status,source,payload,created_at,updated_at) VALUES (@id,@library_key,@item_type,@name,@category,@version,@status,@source,@payload,@created_at,@updated_at)')
    processes.forEach(item => {
      stmt.run({ id: item.id, library_key: 'processes', item_type: 'process', name: item.name, category: item.stage || '', version: '', status: '已发布', source: item.industry || '', payload: toJson(item), created_at: now, updated_at: now })
      processCount++
    })
  }
  if (!db.prepare("SELECT COUNT(*) AS c FROM knowledge_item WHERE library_key = 'factors'").get().c) {
    const stmt = db.prepare('INSERT INTO knowledge_item (id,library_key,item_type,name,category,version,status,source,payload,created_at,updated_at) VALUES (@id,@library_key,@item_type,@name,@category,@version,@status,@source,@payload,@created_at,@updated_at)')
    factors.forEach(item => {
      const payload = { ...item, itemType: 'factor-library', factorCount: (item.factors || []).length }
      stmt.run({ id: item.id, library_key: 'factors', item_type: 'factor-library', name: item.name, category: item.type || '', version: item.version || '', status: item.status || '启用', source: item.publisher || '', payload: toJson(payload), created_at: now, updated_at: now })
      factorLibraryCount++
      factorCount += (item.factors || []).length
    })
  }
  return { templateCount, processCount, factorLibraryCount, factorCount }
}

module.exports = { seedKnowledge }
