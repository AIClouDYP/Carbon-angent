/**
 * GWP 参数库接口 —— 全部读写都落在数据库（knowledge_item 表）。
 *
 *   GET  /api/factors/gwp              读库：库概要 + 因子列表（可 filter）
 *   GET  /api/factors/gwp/:factorId    读库：单条因子
 *   POST /api/factors/gwp/sync         全量覆盖：把种子（gwpLibrary.js）写进数据库
 *   POST /api/factors/gwp/convert      折算：分气体排放量 -> CO2e（因子全部从库里取）
 */
const express = require('express')
const { ok, fail } = require('../db')
const store = require('../services/gwpStore')

const SCENARIO_ROUTING = {
  defaultVersion: 'AR6',
  byScenario: {
    cbam: 'AR5',
    'eu-cbam': 'AR5',
    pef: 'AR6',
    'footprint-eu': 'AR6',
    footprint: 'AR6',
    'org-accounting': 'AR6',
    'park-accounting': 'AR6',
    'green-factory': 'AR6',
    'zero-carbon-factory': 'AR6',
    zcf: 'AR6',
    'beijing-carbon': 'AR5'
  },
  byStandard: { 'ISO14064-1': 'AR6', 'GB/T 32150': 'AR5', CBAM: 'AR5', PEF: 'AR6' }
}

function resolveVersion(context = {}) {
  const standards = Array.isArray(context.standardCodes) ? context.standardCodes : []
  for (const code of standards) {
    const hit = SCENARIO_ROUTING.byStandard[String(code || '').trim()]
    if (hit) return hit
  }
  const scenarios = Array.isArray(context.scenarioCodes) ? context.scenarioCodes : [context.scenario]
  for (const code of scenarios) {
    const hit = SCENARIO_ROUTING.byScenario[String(code || '').trim().toLowerCase()]
    if (hit) return hit
  }
  return SCENARIO_ROUTING.defaultVersion
}

module.exports = function createFactorRouter(db) {
  const router = express.Router()

  const electricityStore = require('../services/electricityFactorStore')

  router.get('/electricity-records', (req, res) => {
    const result = electricityStore.listRecords(db, req.query || {})
    res.json(ok(result, { total: result.total }))
  })

  router.post('/electricity-records', (req, res) => {
    try {
      const result = electricityStore.importRecords(db, req.body || {})
      res.json(ok(result))
    } catch (e) {
      res.status(400).json(fail(e.message || '写入电碳因子失败', 400))
    }
  })

  router.delete('/electricity-records', (req, res) => {
    const deleted = electricityStore.deleteByLibrary(db, (req.query || {}).libraryId)
    res.json(ok({ deleted }))
  })
  router.get('/gwp', (req, res) => {
    const result = store.listFactors(db, req.query || {})
    if (!result.library) {
      return res.status(404).json(fail('GWP 参数库尚未入库，请先调用 POST /api/factors/gwp/sync', 404))
    }
    res.json(ok(
      { library: store.describe(db), factors: result.factors },
      { total: result.factors.length }
    ))
  })

  router.get('/gwp/summary', (req, res) => {
    const summary = store.describe(db)
    res.json(ok(summary))
  })

  router.get('/gwp/:factorId', (req, res) => {
    const { factors } = store.listFactors(db, {})
    const hit = factors.find(f => f.factorId === req.params.factorId)
    if (!hit) return res.status(404).json(fail('因子不存在', 404))
    res.json(ok(hit))
  })

  // 全量覆盖入库（幂等，可重复执行）
  router.post('/gwp/sync', (req, res) => {
    try {
      const report = store.syncFromSeed(db)
      res.json(ok({ ...report, summary: store.describe(db) }))
    } catch (e) {
      res.status(500).json(fail('入库失败：' + (e && e.message), 500))
    }
  })

  // 分气体折算：所有 GWP 因子从库里取，库里没有就报错而不是回落到代码常量
  router.post('/gwp/convert', (req, res) => {
    const body = req.body || {}
    const gases = Array.isArray(body.gases) ? body.gases : []
    if (!gases.length) return res.status(400).json(fail('gases 不能为空', 400))

    const version = String(body.gwpVersion || resolveVersion(body.context || {})).toUpperCase()
    const lib = store.readLibrary(db)
    if (!lib) return res.status(404).json(fail('GWP 参数库尚未入库', 404))

    const pool = lib.factors.filter(f => String(f.gwpVersion).toUpperCase() === version)
    if (!pool.length) return res.status(404).json(fail(`库中没有 ${version} 版本的因子`, 404))

    const guards = []
    let total = 0
    const details = gases.map(item => {
      const gas = String((item && item.gas) || '').trim()
      const amount = Number((item && item.amount) || 0)
      let candidates = pool.filter(f => String(f.gasSymbol).toLowerCase() === gas.toLowerCase())
      if (!candidates.length) candidates = pool.filter(f => String(f.name).toLowerCase().includes(gas.toLowerCase()))

      let hit = null
      if (candidates.length === 1) {
        hit = candidates[0]
      } else if (candidates.length > 1 && item && item.sourceKind) {
        const want = item.sourceKind === 'fossil' ? '化石源' : '非化石源'
        hit = candidates.find(f => String(f.techInfo).includes(want)) || null
      }
      if (candidates.length > 1 && !hit) {
        guards.push({ id: version === 'AR6' ? 'GWP-CH4-NO-SPLIT-AR6' : 'GWP-CH4-SPLIT-AR5', level: 'block', gas })
      }
      if (!hit && !candidates.length) guards.push({ id: 'GWP-GAS-NOT-FOUND', level: 'block', gas })

      const factor = hit ? Number(hit.value) : 0
      total += amount * factor
      return { gas, amount, factor, factorId: hit ? hit.factorId : null, co2e: amount * factor, matched: !!hit }
    })

    res.json(ok({ total, version, libraryVersion: lib.version, details, guards }))
  })

  return router
}
