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
