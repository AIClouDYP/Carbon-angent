const express = require('express')
const { ok, fail, parseJson, toJson, nowText } = require('../db')

function toEntity(row) {
  return {
    id: row.id,
    skey: row.skey,
    name: row.name,
    industry: row.industry || '',
    location: row.location || '',
    mainProduct: row.main_product || '',
    unionCode: row.union_code || '',
    orgKey: row.org_key || '',
    scenarioData: parseJson(row.scenario_data, {}) || {},
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

module.exports = function createEnterpriseEntitiesRouter(db) {
  const router = express.Router()

  router.get('/', (req, res) => {
    const keyword = String(req.query.keyword || '').trim()
    const where = ['enabled = 1']
    const params = []
    if (keyword) {
      where.push('(name LIKE ? OR skey LIKE ? OR industry LIKE ?)')
      const kw = '%' + keyword + '%'
      params.push(kw, kw, kw)
    }
    const rows = db.prepare('SELECT * FROM enterprise_info WHERE ' + where.join(' AND ') + ' ORDER BY name').all(params)
    res.json(ok(rows.map(toEntity), { total: rows.length }))
  })

  router.get('/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM enterprise_info WHERE id = ? OR skey = ?').get(req.params.id, req.params.id)
    if (!row) return res.status(404).json(fail('企业不存在', 404))
    res.json(ok(toEntity(row)))
  })

  router.patch('/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM enterprise_info WHERE id = ? OR skey = ?').get(req.params.id, req.params.id)
    if (!existing) return res.status(404).json(fail('企业不存在', 404))
    const b = req.body || {}
    const scenarioCode = String(b.scenarioCode || 'GLOBAL').toUpperCase()
    const fields = b.fields && typeof b.fields === 'object' ? b.fields : {}
    const scenarioData = parseJson(existing.scenario_data, {}) || {}
    const current = scenarioData[scenarioCode] && typeof scenarioData[scenarioCode] === 'object' ? scenarioData[scenarioCode] : {}
    scenarioData[scenarioCode] = Object.assign({}, current, fields)
    db.prepare('UPDATE enterprise_info SET scenario_data = ?, updated_at = ? WHERE id = ?').run(toJson(scenarioData), nowText(), existing.id)
    res.json(ok(toEntity(db.prepare('SELECT * FROM enterprise_info WHERE id = ?').get(existing.id))))
  })

  return router
}

