/**
 * 核算公式库 API
 */
import http from './request'

export async function getFormulaCatalog() {
  const body = await http.get('/formulas/catalog')
  return body.data
}

export async function getFormulaFamily(code) {
  const body = await http.get('/formulas/families/' + encodeURIComponent(code))
  return body.data
}

export async function getFormulaModelContract(familyCode, versionCode) {
  const body = await http.get('/formulas/model-contract', { params: { familyCode, versionCode } })
  return body.data
}

export async function getFormulaObjectTypes(scenario) {
  const body = await http.get('/formulas/object-types', { params: scenario ? { scenario } : {} })
  return body.data
}

export async function createFormulaObjectType(payload) {
  const body = await http.post('/formulas/object-types', payload)
  return body.data
}

export async function updateFormulaObjectType(code, payload) {
  const body = await http.put('/formulas/object-types/' + encodeURIComponent(code), payload)
  return body.data
}

export async function deleteFormulaObjectType(code) {
  const body = await http.delete('/formulas/object-types/' + encodeURIComponent(code))
  return body.data
}

export async function getFormulaSourceObjects(objectTypeCode) {
  const body = await http.get('/formulas/source-objects', { params: objectTypeCode ? { objectTypeCode } : {} })
  return body.data
}

export async function createFormulaSourceObject(payload) {
  const body = await http.post('/formulas/source-objects', payload)
  return body.data
}

export async function getFormulaParamGroups() {
  const body = await http.get('/formulas/param-groups')
  return body.data
}

export async function getFormulaBindings() {
  const body = await http.get('/formulas/bindings')
  return body.data
}

export async function createFormulaFamily(payload) {
  const body = await http.post('/formulas/families', payload)
  return body.data
}

export async function updateFormulaFamily(code, payload) {
  const body = await http.put('/formulas/families/' + encodeURIComponent(code), payload)
  return body.data
}

export async function deleteFormulaFamily(code) {
  const body = await http.delete('/formulas/families/' + encodeURIComponent(code))
  return body.data
}

export async function createFormulaVersion(familyCode, payload) {
  const body = await http.post('/formulas/families/' + encodeURIComponent(familyCode) + '/versions', payload)
  return body.data
}

export async function updateFormulaVersion(versionCode, payload) {
  const body = await http.put('/formulas/versions/' + encodeURIComponent(versionCode), payload)
  return body.data
}

export async function publishFormulaVersion(versionCode) {
  const body = await http.post('/formulas/versions/' + encodeURIComponent(versionCode) + '/publish', {})
  return body.data
}

export async function retireFormulaVersion(versionCode, reason) {
  const body = await http.post('/formulas/versions/' + encodeURIComponent(versionCode) + '/retire', { reason: reason || '' })
  return body.data
}

export async function restoreFormulaVersion(versionCode) {
  const body = await http.post('/formulas/versions/' + encodeURIComponent(versionCode) + '/restore', {})
  return body.data
}

export async function resolveFormulaByKey(query) {
  const body = await http.get('/formulas/resolve', { params: query })
  return body.data
}

export async function getFormulaAudit(limit) {
  const body = await http.get('/formulas/audit', { params: limit ? { limit } : {} })
  return body.data
}

export async function computeFormulaVersion(versionCode, variables) {
  const body = await http.post('/formulas/compute', { versionCode, variables: variables || {} })
  return body.data
}

export async function updateFormulaSourceObject(code, payload) {
  const body = await http.put('/formulas/source-objects/' + encodeURIComponent(code), payload)
  return body.data
}

export async function deleteFormulaSourceObject(code) {
  const body = await http.delete('/formulas/source-objects/' + encodeURIComponent(code))
  return body.data
}

export async function createFormulaParamGroup(payload) {
  const body = await http.post('/formulas/param-groups', payload)
  return body.data
}

export async function updateFormulaParamGroup(code, version, payload) {
  const body = await http.put('/formulas/param-groups/' + encodeURIComponent(code) + '/' + encodeURIComponent(version), payload)
  return body.data
}

export async function createFormulaBinding(payload) {
  const body = await http.post('/formulas/bindings', payload)
  return body.data
}
export async function deleteFormulaBinding(code) {
  const body = await http.delete('/formulas/bindings/' + encodeURIComponent(code))
  return body.data
}
export async function updateFormulaBinding(code, payload) {
  const body = await http.put('/formulas/bindings/' + encodeURIComponent(code), payload)
  return body.data
}

export async function deleteFormulaParamGroup(code, version) {
  const body = await http.delete('/formulas/param-groups/' + encodeURIComponent(code) + '/' + encodeURIComponent(version))
  return body.data
}

export async function retireFormulaParamGroup(code, version) {
  const body = await http.post('/formulas/param-groups/' + encodeURIComponent(code) + '/' + encodeURIComponent(version) + '/retire')
  return body.data
}

export async function restoreFormulaParamGroup(code, version) {
  const body = await http.post('/formulas/param-groups/' + encodeURIComponent(code) + '/' + encodeURIComponent(version) + '/restore')
  return body.data
}

export async function createFormulaVariant(payload) { const body = await http.post('/formulas/variants', payload); return body.data }
export async function updateFormulaVariant(code, payload) { const body = await http.put('/formulas/variants/' + encodeURIComponent(code), payload); return body.data }
export async function deleteFormulaVariant(code) { const body = await http.delete('/formulas/variants/' + encodeURIComponent(code)); return body.data }

export async function createFormulaSourceGroup(payload) { const body = await http.post('/formulas/source-groups', payload); return body.data }
