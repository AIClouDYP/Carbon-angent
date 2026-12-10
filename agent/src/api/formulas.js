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
