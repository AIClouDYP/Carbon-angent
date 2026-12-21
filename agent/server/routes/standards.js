/**
 * 政策标准库接口。
 */
const express = require('express')
const { ok, fail, parseJson, toJson, nowText } = require('../db')

function keyOf(code, version) { return String(code || '') + '@@' + String(version || '') }
function toStandard(row) {
  const payload = parseJson(row.payload, {}) || {}
  return { ...payload, code: row.code, version: row.version, name: row.name, type: row.type, scope: row.scope, issuer: row.issuer, year: row.year, status: row.status, parseStatus: row.parse_status, createdAt: row.created_at, updatedAt: row.updated_at }
}

module.exports = function createStandardsRouter(db) {
  const router = express.Router()
  function formulaLinksFor(standard) {
    const formulas = (standard.structured && Array.isArray(standard.structured.formulas)) ? standard.structured.formulas : []
    const families = db.prepare('SELECT * FROM formula_lib_family ORDER BY family_code').all()
    const versions = db.prepare('SELECT * FROM formula_lib_version ORDER BY version_code').all()
    const familyByCode = {}
    families.forEach(row => {
      const payload = parseJson(row.payload, {}) || {}
      familyByCode[row.family_code] = { familyCode: row.family_code, name: payload.name || row.name || '', indicator: payload.indicator || '', status: payload.familyStatus || row.status || '' }
    })
    const versionsByFormula = {}
    versions.forEach(row => {
      const payload = parseJson(row.payload, {}) || {}
      ;(payload.standardRefs || []).forEach(ref => {
        const formulaCode = ref && (ref.formulaCode || ref.standardFormulaCode)
        if (!formulaCode) return
        if (!versionsByFormula[formulaCode]) versionsByFormula[formulaCode] = []
        versionsByFormula[formulaCode].push({ versionCode: row.version_code, status: payload.status || row.status || '', familyCode: row.family_code })
      })
    })
    return formulas.map(formula => {
      const formulaCode = formula.code || formula.formulaCode || ''
      const linkedVersions = formulaCode ? (versionsByFormula[formulaCode] || []) : []
      const published = linkedVersions.find(v => v.status === 'published') || linkedVersions[0] || null
      return {
        formulaCode, name: formula.name || '', expression: formula.expression || '', clause: formula.clauseRef || formula.clause || '', resultIndicator: formula.resultIndicator || '', resultUnit: formula.resultUnit || '', linked: !!linkedVersions.length, familyCode: published ? published.familyCode : '', familyName: published && familyByCode[published.familyCode] ? familyByCode[published.familyCode].name : '', versionCode: published ? published.versionCode : '', versionStatus: published ? published.status : '', candidates: linkedVersions.map(v => ({ familyCode: v.familyCode, familyName: familyByCode[v.familyCode] ? familyByCode[v.familyCode].name : '', versionCode: v.versionCode, status: v.status }))
      }
    })
  }

  router.get('/', (req, res) => {
    const where = []
    const params = []
    if (req.query.scope) { where.push('scope = ?'); params.push(req.query.scope) }
    if (req.query.parseStatus) { where.push('parse_status = ?'); params.push(req.query.parseStatus) }
    if (req.query.keyword) { where.push('(code LIKE ? OR name LIKE ?)'); const kw = '%' + req.query.keyword + '%'; params.push(kw, kw) }
    const rows = db.prepare('SELECT * FROM policy_standard' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY updated_at DESC').all(params)
    res.json(ok(rows.map(toStandard), { total: rows.length }))
  })

  router.get('/:code/formula-links', (req, res) => {
    const version = req.query.version || ''
    const row = db.prepare('SELECT * FROM policy_standard WHERE code = ? AND version = ?').get(req.params.code, version)
    if (!row) return res.status(404).json(fail('标准不存在', 404))
    const standard = toStandard(row)
    const links = formulaLinksFor(standard)
    res.json(ok({ standardCode: standard.code, standardVersion: standard.version, formulas: links, summary: { total: links.length, linked: links.filter(x => x.linked).length, missing: links.filter(x => !x.linked).length } }))
  })

  router.post('/bulk', (req, res) => {
    const list = Array.isArray(req.body) ? req.body : (req.body && req.body.items)
    if (!Array.isArray(list)) return res.status(400).json(fail('请求体必须是标准数组', 400))
    const stmt = db.prepare('INSERT OR REPLACE INTO policy_standard (code,version,name,type,scope,issuer,year,status,parse_status,payload,created_at,updated_at) VALUES (@code,@version,@name,@type,@scope,@issuer,@year,@status,@parse_status,@payload,@created_at,@updated_at)')
    const now = nowText()
    const tx = db.transaction(items => {
      items.forEach(item => {
        if (!item || !item.code || !item.name) return
        stmt.run({ code: item.code, version: item.version || '', name: item.name, type: item.type || '', scope: item.scope || '', issuer: item.issuer || '', year: item.year || '', status: item.status || '', parse_status: item.parseStatus || '', payload: toJson(item), created_at: item.createdAt || now, updated_at: now })
      })
    })
    tx(list)
    res.json(ok({ count: list.length }))
  })

  router.post('/', (req, res) => {
    const b = req.body || {}
    if (!b.code || !b.name) return res.status(400).json(fail('code 和 name 必填', 400))
    const now = nowText()
    db.prepare('INSERT OR REPLACE INTO policy_standard (code,version,name,type,scope,issuer,year,status,parse_status,payload,created_at,updated_at) VALUES (@code,@version,@name,@type,@scope,@issuer,@year,@status,@parse_status,@payload,@created_at,@updated_at)').run({ code: b.code, version: b.version || '', name: b.name, type: b.type || '', scope: b.scope || '', issuer: b.issuer || '', year: b.year || '', status: b.status || '', parse_status: b.parseStatus || '', payload: toJson(b), created_at: b.createdAt || now, updated_at: now })
    const row = db.prepare('SELECT * FROM policy_standard WHERE code = ? AND version = ?').get(b.code, b.version || '')
    res.json(ok(toStandard(row)))
  })

  router.put('/:code', (req, res) => {
    const code = req.params.code
    const version = req.query.version || ''
    const existing = db.prepare('SELECT * FROM policy_standard WHERE code = ? AND version = ?').get(code, version)
    if (!existing) return res.status(404).json(fail('标准不存在', 404))
    const b = { ...(parseJson(existing.payload, {}) || {}), ...(req.body || {}), code, version }
    db.prepare('UPDATE policy_standard SET name=@name,type=@type,scope=@scope,issuer=@issuer,year=@year,status=@status,parse_status=@parse_status,payload=@payload,updated_at=@updated_at WHERE code=@code AND version=@version').run({ code, version, name: b.name || existing.name, type: b.type !== undefined ? b.type : existing.type, scope: b.scope !== undefined ? b.scope : existing.scope, issuer: b.issuer !== undefined ? b.issuer : existing.issuer, year: b.year !== undefined ? b.year : existing.year, status: b.status !== undefined ? b.status : existing.status, parse_status: b.parseStatus !== undefined ? b.parseStatus : existing.parse_status, payload: toJson(b), updated_at: nowText() })
    res.json(ok(toStandard(db.prepare('SELECT * FROM policy_standard WHERE code = ? AND version = ?').get(code, version))))
  })

  router.delete('/:code', (req, res) => {
    const version = req.query.version || ''
    const info = db.prepare('DELETE FROM policy_standard WHERE code = ? AND version = ?').run(req.params.code, version)
    if (!info.changes) return res.status(404).json(fail('标准不存在', 404))
    res.json(ok({ code: req.params.code, version }))
  })

  return router
}
