const { nowText, uid, parseJson, toJson } = require('../db')

const LIBRARY_ID = 'ELEC-TS'
const GRANULARITIES = ['month', 'day', 'hour']

function normalizeLevel(value, hour) {
  const level = String(value || '').trim().toLowerCase()
  if (GRANULARITIES.includes(level)) return level
  return hour === null || hour === undefined || hour === '' ? '' : 'hour'
}

function normalizePeriod(level, value) {
  const raw = String(value || '').trim()
  if (level === 'month') {
    let match = raw.match(/^(\d{4})(\d{2})$/)
    if (!match) match = raw.match(/^(\d{4})-(\d{1,2})$/)
    if (!match) return ''
    const month = Number(match[2])
    if (month < 1 || month > 12) return ''
    return match[1] + '-' + String(month).padStart(2, '0')
  }
  let match = raw.match(/^(\d{4})(\d{2})(\d{2})$/)
  if (!match) match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (!match) return ''
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  if (date.getFullYear() !== Number(match[1]) || date.getMonth() !== Number(match[2]) - 1 || date.getDate() !== Number(match[3])) return ''
  return match[1] + '-' + String(match[2]).padStart(2, '0') + '-' + String(match[3]).padStart(2, '0')
}

function normalizeRecord(input, libraryId) {
  const item = input || {}
  const level = normalizeLevel(item.granularity, item.hour)
  if (!level) throw new Error('granularity 必须为 month、day 或 hour')
  const period = normalizePeriod(level, item.period || item.date)
  if (!period) throw new Error('period 格式无效')
  let hour = null
  if (level === 'hour') {
    hour = Number(item.hour)
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new Error('小时必须为 0~23')
  }
  const value = Number(item.value)
  if (!Number.isFinite(value) || value < 0) throw new Error('因子值必须为非负数')
  const regionCode = String(item.regionCode || '').trim()
  if (!regionCode) throw new Error('regionCode 必填')
  return {
    recordId: String(item.recordId || uid('EFR')),
    libraryId: String(item.libraryId || libraryId || LIBRARY_ID),
    regionCode,
    regionName: String(item.regionName || regionCode),
    regionLevel: String(item.regionLevel || 'province'),
    parentCode: item.parentCode == null ? null : String(item.parentCode),
    grid: item.grid == null ? null : String(item.grid),
    granularity: level,
    period,
    hour,
    value,
    unit: String(item.unit || 'kgCO₂e/kWh'),
    quality: item.quality == null ? '' : String(item.quality),
    source: item.source == null ? '' : String(item.source),
    generationMix: item.generationMix || null
  }
}

function fromRow(row) {
  return {
    recordId: row.record_id,
    libraryId: row.library_id,
    regionCode: row.region_code,
    regionName: row.region_name,
    regionLevel: row.region_level,
    parentCode: row.parent_code,
    grid: row.grid,
    granularity: row.granularity,
    period: row.period,
    hour: row.hour,
    value: row.value,
    unit: row.unit,
    quality: row.quality,
    source: row.source,
    generationMix: parseJson(row.generation_mix, null),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function insertOrReplace(db, record) {
  const now = nowText()
  const existing = db.prepare('SELECT record_id, created_at FROM electricity_factor_record WHERE library_id=? AND region_code=? AND granularity=? AND period=? AND hour IS ?').get(record.libraryId, record.regionCode, record.granularity, record.period, record.hour)
  const recordId = existing ? existing.record_id : record.recordId
  db.prepare(`
    INSERT INTO electricity_factor_record (record_id,library_id,region_code,region_name,region_level,parent_code,grid,granularity,period,hour,value,unit,quality,source,generation_mix,created_at,updated_at)
    VALUES (@record_id,@library_id,@region_code,@region_name,@region_level,@parent_code,@grid,@granularity,@period,@hour,@value,@unit,@quality,@source,@generation_mix,@created_at,@updated_at)
    ON CONFLICT(library_id,region_code,granularity,period,hour) DO UPDATE SET
      region_name=excluded.region_name,region_level=excluded.region_level,parent_code=excluded.parent_code,
      grid=excluded.grid,value=excluded.value,unit=excluded.unit,quality=excluded.quality,
      source=excluded.source,generation_mix=excluded.generation_mix,updated_at=excluded.updated_at
  `).run({
    record_id: recordId, library_id: record.libraryId, region_code: record.regionCode,
    region_name: record.regionName, region_level: record.regionLevel, parent_code: record.parentCode,
    grid: record.grid, granularity: record.granularity, period: record.period, hour: record.hour,
    value: record.value, unit: record.unit, quality: record.quality, source: record.source,
    generation_mix: toJson(record.generationMix), created_at: (existing && existing.created_at) || now, updated_at: now
  })
  return existing ? 'updated' : 'inserted'
}

function importRecords(db, payload) {
  const body = payload || {}
  const libraryId = String(body.libraryId || LIBRARY_ID)
  const list = Array.isArray(body.records) ? body.records : []
  if (!list.length) throw new Error('records 不能为空')
  const mode = body.mode === 'replace' ? 'replace' : 'append'
  let added = 0
  let updated = 0
  let skipped = 0
  const errors = []
  const seen = new Set()
  const tx = db.transaction(() => {
    if (mode === 'replace') db.prepare('DELETE FROM electricity_factor_record WHERE library_id=?').run(libraryId)
    list.forEach((input, index) => {
      try {
        const record = normalizeRecord(input, libraryId)
        const key = [record.libraryId, record.regionCode, record.granularity, record.period, record.hour == null ? '' : record.hour].join('|')
        if (seen.has(key)) { skipped++; return }
        seen.add(key)
        if (mode === 'append') {
          const exists = db.prepare('SELECT 1 FROM electricity_factor_record WHERE library_id=? AND region_code=? AND granularity=? AND period=? AND hour IS ?').get(record.libraryId, record.regionCode, record.granularity, record.period, record.hour)
          if (exists) { skipped++; return }
        }
        const result = insertOrReplace(db, record)
        if (result === 'inserted') added++
        else updated++
      } catch (e) {
        errors.push({ index, message: e.message })
      }
    })
  })
  tx()
  return { mode, added, updated, skipped, errors, summary: summarize(db, libraryId) }
}

function whereFor(filters) {
  const where = ['library_id = ?']
  const params = [String(filters.libraryId || LIBRARY_ID)]
  if (filters.granularity) { where.push('granularity = ?'); params.push(String(filters.granularity)) }
  if (filters.regionCode) { where.push('region_code = ?'); params.push(String(filters.regionCode)) }
  if (filters.regionLevel) { where.push('region_level = ?'); params.push(String(filters.regionLevel)) }
  const from = String(filters.periodFrom || '').slice(0, 10)
  const to = String(filters.periodTo || '').slice(0, 10)
  if (from) {
    where.push("(CASE granularity WHEN 'month' THEN period || '-01' ELSE period END) >= ?")
    params.push(from)
  }
  if (to) {
    where.push("(CASE granularity WHEN 'month' THEN period || '-01' ELSE period END) <= ?")
    params.push(to)
  }
  return { sql: where.join(' AND '), params }
}function listRecords(db, filters) {
  const f = filters || {}
  const condition = whereFor(f)
  const page = Math.max(1, Number(f.page) || 1)
  const pageSize = Math.min(500, Math.max(1, Number(f.pageSize) || 50))
  const total = db.prepare('SELECT COUNT(*) AS c FROM electricity_factor_record WHERE ' + condition.sql).get(...condition.params).c
  const rows = db.prepare('SELECT * FROM electricity_factor_record WHERE ' + condition.sql + ' ORDER BY period DESC, granularity ASC, region_name ASC, hour ASC LIMIT ? OFFSET ?').all(...condition.params, pageSize, (page - 1) * pageSize)
  return { records: rows.map(fromRow), total, page, pageSize, summary: summarize(db, f.libraryId) }
}

function summarize(db, libraryId) {
  const id = String(libraryId || LIBRARY_ID)
  const rows = db.prepare('SELECT granularity, COUNT(*) AS c, COUNT(DISTINCT region_code) AS regions, COUNT(DISTINCT period) AS periods, MIN(value) AS minValue, MAX(value) AS maxValue FROM electricity_factor_record WHERE library_id=? GROUP BY granularity').all(id)
  const summary = { libraryId: id, total: 0, monthCount: 0, dayCount: 0, hourCount: 0, regionCount: 0, monthPeriodCount: 0, datePeriodCount: 0, hourPeriodCount: 0, expectedHours: 0, actualHours: 0, missingHours: 0, coveragePeriod: '', min: null, max: null, regions: [], levels: [] }
  rows.forEach(row => {
    summary.total += row.c
    if (row.granularity === 'month') { summary.monthCount = row.c; summary.monthPeriodCount = row.periods }
    if (row.granularity === 'day') { summary.dayCount = row.c; summary.datePeriodCount = row.periods }
    if (row.granularity === 'hour') { summary.hourCount = row.c; summary.hourPeriodCount = row.periods; summary.actualHours = row.c }
    if (summary.min == null || row.minValue < summary.min) summary.min = row.minValue
    if (summary.max == null || row.maxValue > summary.max) summary.max = row.maxValue
    summary.levels.push({ granularity: row.granularity, count: row.c })
  })
  const regions = db.prepare('SELECT region_code, region_name, region_level, COUNT(*) AS c FROM electricity_factor_record WHERE library_id=? GROUP BY region_code, region_name, region_level ORDER BY region_name').all(id)
  summary.regions = regions.map(row => ({ code: row.region_code, name: row.region_name, level: row.region_level, count: row.c }))
  summary.regionCount = summary.regions.length
  const hourPeriods = db.prepare("SELECT COUNT(DISTINCT period) AS c FROM electricity_factor_record WHERE library_id=? AND granularity='hour'").get(id).c
  summary.expectedHours = summary.regionCount * hourPeriods * 24
  summary.missingHours = Math.max(0, summary.expectedHours - summary.actualHours)
  const bounds = db.prepare('SELECT MIN(period) AS start, MAX(period) AS end FROM electricity_factor_record WHERE library_id=?').get(id)
  summary.coveragePeriod = bounds.start && bounds.end ? bounds.start + ' ~ ' + bounds.end : ''
  return summary
}
function deleteByLibrary(db, libraryId) {
  return db.prepare('DELETE FROM electricity_factor_record WHERE library_id=?').run(String(libraryId || LIBRARY_ID)).changes
}

module.exports = { LIBRARY_ID, GRANULARITIES, normalizeRecord, fromRow, importRecords, listRecords, summarize, deleteByLibrary }