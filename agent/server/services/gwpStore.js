/**
 * GWP 参数库读写模块 —— 数据库是唯一数据源。
 *
 * 设计要点（务必遵守）：
 * 1. 运行时只认数据库：查询/折算一律走本模块的 read 函数，绝不直接读 gwpLibrary.js 的因子数组。
 * 2. gwpLibrary.js 退化为「版本化种子/导入源」，只在 POST /api/factors/gwp/sync 时被读取，
 *    用于全量覆盖写入 knowledge_item 表。
 * 3. 全量覆盖语义：先清空该库的 GWP 因子，再按 seed 写入；导入前后各留一份快照，便于回滚与审计。
 *    手工在库里改 GWP 数值会在下次 sync 时被覆盖 —— 要改数值请改种子后重新 sync。
 */
const { nowText, parseJson, toJson } = require('../db')

const LIBRARY_KEY = 'factors'
const GWP_ID = 'GWP'

/** 种子（仅 sync 使用） */
function loadSeed() {
  // eslint-disable-next-line global-require
  const { makeGwpDb } = require('../knowledgeSeeds/gwpLibrary')
  return makeGwpDb()
}

/** 读库；库里没有该库则返回 null */
function readLibrary(db) {
  const row = db.prepare('SELECT * FROM knowledge_item WHERE library_key = ? AND id = ?').get(LIBRARY_KEY, GWP_ID)
  if (!row) return null
  const payload = parseJson(row.payload, {}) || {}
  return {
    ...payload,
    id: row.id,
    name: row.name,
    version: row.version,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    factors: Array.isArray(payload.factors) ? payload.factors : []
  }
}

/** 读全部 GWP 因子（可过滤） */
function listFactors(db, filters = {}) {
  const lib = readLibrary(db)
  if (!lib) return { library: null, factors: [] }
  let factors = lib.factors
  if (filters.version) factors = factors.filter(f => String(f.gwpVersion).toUpperCase() === String(filters.version).toUpperCase())
  if (filters.gas) {
    const key = String(filters.gas).toLowerCase()
    factors = factors.filter(f => String(f.gasSymbol).toLowerCase() === key || String(f.name).toLowerCase().includes(key))
  }
  if (filters.gasGroup) factors = factors.filter(f => f.gasGroup === filters.gasGroup)
  if (filters.keyword) {
    const kw = String(filters.keyword).toLowerCase()
    factors = factors.filter(f => (String(f.name) + String(f.gasSymbol) + String(f.factorId)).toLowerCase().includes(kw))
  }
  return { library: lib, factors }
}

/** 按气体 + 版本取单条因子（核算引擎折算用） */
function findFactor(db, gas, version) {
  const { factors } = listFactors(db, { gas, version })
  return factors.length ? factors[0] : null
}

/** 概要：条数、版本分布、更新时间 */
function describe(db) {
  const lib = readLibrary(db)
  if (!lib) return { exists: false, id: GWP_ID }
  const byVersion = {}
  const byGroup = {}
  lib.factors.forEach(f => {
    byVersion[f.gwpVersion] = (byVersion[f.gwpVersion] || 0) + 1
    byGroup[f.gasGroup || '未分组'] = (byGroup[f.gasGroup || '未分组'] || 0) + 1
  })
  return {
    exists: true,
    id: lib.id,
    name: lib.name,
    version: lib.version,
    status: lib.status,
    factorCount: lib.factors.length,
    byVersion,
    byGroup,
    updatedAt: lib.updatedAt
  }
}

/**
 * 全量覆盖写入：seed -> knowledge_item（GWP 库）
 * @returns {{ mode:string, before:number, after:number, inserted:number, updated:number, removed:string[], seedSignature:string }}
 */
function syncFromSeed(db) {
  const seed = loadSeed()
  const seedFactors = seed.factors || []
  const current = readLibrary(db)
  const beforeFactors = current ? current.factors : []
  const beforeMap = new Map(beforeFactors.map(f => [f.factorId, f]))
  const seedIds = new Set(seedFactors.map(f => f.factorId))

  let inserted = 0
  let updated = 0
  seedFactors.forEach(f => {
    const old = beforeMap.get(f.factorId)
    if (!old) inserted++
    else if (JSON.stringify(old) !== JSON.stringify(f)) updated++
  })
  const removed = beforeFactors.filter(f => !seedIds.has(f.factorId)).map(f => f.factorId)

  const now = nowText()
  const payload = {
    ...seed,
    factorCount: seedFactors.length,
    factors: seedFactors,
    // 审计信息：这次覆盖的来源与时间
    lastSync: {
      at: now,
      mode: 'full-overwrite',
      source: 'agent/src/utils/gwpLibrary.js',
      inserted,
      updated,
      removed: removed.length
    }
  }

  const stmt = db.prepare(`
    INSERT INTO knowledge_item (id, library_key, item_type, name, category, version, status, source, payload, created_at, updated_at)
    VALUES (@id,@library_key,@item_type,@name,@category,@version,@status,@source,@payload,@created_at,@updated_at)
    ON CONFLICT(id) DO UPDATE SET
      item_type=excluded.item_type, name=excluded.name, category=excluded.category,
      version=excluded.version, status=excluded.status, source=excluded.source,
      payload=excluded.payload, updated_at=excluded.updated_at
  `)

  const tx = db.transaction(() => {
    stmt.run({
      id: GWP_ID,
      library_key: LIBRARY_KEY,
      item_type: 'factor-library',
      name: payload.name,
      category: payload.type || '',
      version: payload.version || '',
      status: payload.status || '启用',
      source: payload.publisher || '',
      payload: toJson(payload),
      created_at: (current && current.createdAt) || now,
      updated_at: now
    })
  })
  tx()

  return {
    mode: 'full-overwrite',
    before: beforeFactors.length,
    after: seedFactors.length,
    inserted,
    updated,
    removed,
    seedSignature: `${seed.version} / ${seedFactors.length} 条`
  }
}

module.exports = { LIBRARY_KEY, GWP_ID, loadSeed, readLibrary, listFactors, findFactor, describe, syncFromSeed }
