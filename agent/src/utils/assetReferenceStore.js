import {
  normalizeAssetReferences,
  upsertAssetReference,
  removeAssetReference,
  referenceLabel
} from './assetReferenceContract'

const STORAGE_KEY = 'cfp_asset_reference_index'
const HISTORY_KEY = 'cfp_asset_reference_history'

function readIndex() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved ? JSON.parse(saved) : {}
  } catch (e) {
    return {}
  }
}

function writeIndex(index) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(index))
    return true
  } catch (e) {
    return false
  }
}

export function getAssetReferences(assetId) {
  const index = readIndex()
  return normalizeAssetReferences(index[assetId] || [])
}
export function registerAssetReference(assetId, reference) {
  if (!assetId || !reference) return false
  const index = readIndex()
  const now = new Date().toISOString()
  const next = { ...reference, createdAt: reference.createdAt || now, updatedAt: now }
  index[assetId] = upsertAssetReference(index[assetId] || [], next)
  const ok = writeIndex(index)
  appendHistory({ action: 'register', assetId, reference: next, time: now })
  return ok
}

export function releaseAssetReference(assetId, matcher = {}) {
  if (!assetId) return false
  const index = readIndex()
  const before = normalizeAssetReferences(index[assetId] || [])
  const key = matcher.referenceId || matcher.assetId || matcher.label
  const removed = before.find(item => (item.referenceId || item.assetId || item.label) === key)
  index[assetId] = removeAssetReference(index[assetId] || [], matcher)
  if (!index[assetId].length) delete index[assetId]
  const ok = writeIndex(index)
  if (removed) appendHistory({ action: 'release', assetId, reference: removed, time: new Date().toISOString() })
  return ok
}

function readHistory() {
  try {
    const saved = localStorage.getItem(HISTORY_KEY)
    return saved ? JSON.parse(saved) : []
  } catch (e) {
    return []
  }
}

export function appendHistory(entry) {
  try {
    const history = readHistory()
    history.unshift(entry)
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 500)))
  } catch (e) { /* ignore */ }
}

export function getAssetReferenceHistory(assetId) {
  return readHistory().filter(item => item.assetId === assetId)
}

export function listAssetReferences() {
  const index = readIndex()
  return Object.keys(index).map(assetId => ({
    assetId,
    references: normalizeAssetReferences(index[assetId])
  }))
}

export { referenceLabel }
