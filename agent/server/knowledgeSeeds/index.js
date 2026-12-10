const fs = require('fs')
const path = require('path')
const { toJson, nowText } = require('../db')
const gwpStore = require('../services/gwpStore')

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
  // 分时分区电碳因子：库元数据校准 + 旧小时记录一次性迁移。
  const tsRow = db.prepare("SELECT * FROM knowledge_item WHERE library_key='factors' AND id='ELEC-TS'").get()
  const tsSeed = factors.find(item => item.id === 'ELEC-TS')
  if (tsRow && tsSeed) {
    const tsPayload = JSON.parse(tsRow.payload || '{}')
    const oldRecords = Array.isArray(tsPayload.records) ? tsPayload.records : []
    const hasRecords = db.prepare('SELECT COUNT(*) AS c FROM electricity_factor_record WHERE library_id=?').get('ELEC-TS').c > 0
    if (oldRecords.length && !hasRecords) {
      const electricityStore = require('../services/electricityFactorStore')
      electricityStore.importRecords(db, { libraryId: 'ELEC-TS', mode: 'replace', records: oldRecords })
    }
    const nextPayload = { ...tsPayload, ...tsSeed, records: [], tsSummary: null }
    db.prepare('UPDATE knowledge_item SET name=?,category=?,version=?,status=?,source=?,payload=?,updated_at=? WHERE id=? AND library_key=?').run(tsSeed.name, tsSeed.type, tsSeed.version, tsSeed.status, tsSeed.publisher, toJson(nextPayload), now, 'ELEC-TS', 'factors')
    factorLibraryCount++
  }  // GWP 参数库：数据库是唯一数据源，但种子升级后必须能自动覆盖旧数据。
  // 否则库里会长期停留在历史版本（曾出现库里 10 条、代码已 42 条的分叉）。
  // 仅在「库不存在」或「库版本与种子版本不一致」时执行全量覆盖。
  const gwpLib = gwpStore.readLibrary(db)
  const gwpSeed = gwpStore.loadSeed()
  if (!gwpLib || gwpLib.version !== gwpSeed.version || (gwpLib.factors || []).length !== (gwpSeed.factors || []).length) {
    gwpStore.syncFromSeed(db)
  }
  return { templateCount, processCount, factorLibraryCount, factorCount }
}

module.exports = { seedKnowledge }
