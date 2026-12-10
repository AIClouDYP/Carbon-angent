import http from './request'

export async function getKnowledgeStats() {
  const body = await http.get('/knowledge/stats')
  return body.data || {}
}

export async function listKnowledgeItems(libraryKey, filters) {
  const body = await http.get('/knowledge/' + encodeURIComponent(libraryKey), { params: filters || {} })
  return { data: body.data || [], total: body.total || (body.data || []).length }
}

export async function bulkUpsertKnowledgeItems(libraryKey, items) {
  const body = await http.post('/knowledge/' + encodeURIComponent(libraryKey) + '/bulk', items)
  return body.data
}

export async function createKnowledgeItem(libraryKey, payload) {
  const body = await http.post('/knowledge/' + encodeURIComponent(libraryKey), payload)
  return body.data
}

export async function updateKnowledgeItem(libraryKey, id, payload) {
  const body = await http.put('/knowledge/' + encodeURIComponent(libraryKey) + '/' + encodeURIComponent(id), payload)
  return body.data
}

export async function deleteKnowledgeItem(libraryKey, id) {
  const body = await http.delete('/knowledge/' + encodeURIComponent(libraryKey) + '/' + encodeURIComponent(id))
  return body.data
}
// ===== GWP 参数库（数据库为唯一数据源）=====
export async function getGwpLibrary(params) {
  const body = await http.get('/factors/gwp', { params: params || {} })
  return body.data || { library: null, factors: [] }
}

export async function getGwpSummary() {
  const body = await http.get('/factors/gwp/summary')
  return body.data || {}
}

export async function syncGwpLibrary() {
  const body = await http.post('/factors/gwp/sync', {})
  return body.data
}

export async function convertGwp(gases, context) {
  const body = await http.post('/factors/gwp/convert', { gases: gases || [], context: context || {} })
  return body.data
}

// 删除整库（库为准后，前端删库必须真正删库，否则刷新会“复活”）—— 与上面 deleteKnowledgeItem 重复，已移除重复导出

// ===== 分时分区电碳因子（月 / 日 / 小时独立明细）=====
export async function listElectricityFactorRecords(params) {
  const body = await http.get('/factors/electricity-records', { params: params || {} })
  return body.data || { records: [], total: 0, summary: {} }
}

export async function importElectricityFactorRecords(payload) {
  const body = await http.post('/factors/electricity-records', payload || {})
  return body.data
}

export async function clearElectricityFactorRecords(libraryId) {
  const body = await http.delete('/factors/electricity-records', { params: { libraryId } })
  return body.data
}