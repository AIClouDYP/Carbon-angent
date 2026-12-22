const LEVELS = {
  municipal: { label: '市级', requiredLevel: '' },
  provincial: { label: '省级', requiredLevel: 'municipal' },
  national: { label: '国家级', requiredLevel: 'provincial' }
};
const RULE_VERSION = 'GF-ELIG-1.0'
function normalizeLevel(value) {
  const key = String(value || '').trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(LEVELS, key) ? key : '';
}
function normalizeConfirmation(item) {
  const row = item && typeof item === 'object' ? item : {};
  const status = String(row.status || '').trim().toLowerCase();
  return {
    confirmationId: String(row.confirmationId || row.id || '').trim(),
    factoryId: String(row.factoryId || row.enterpriseId || '').trim(),
    level: normalizeLevel(row.level || row.declarationLevel),
    status: status === 'confirmed' || status === '有效' || status === '已确认' ? 'confirmed' : 'unconfirmed',
    confirmedAt: String(row.confirmedAt || row.date || '').trim(),
    sourceType: String(row.sourceType || '').trim(),
    sourceNo: String(row.sourceNo || '').trim(),
    evidenceIds: Array.isArray(row.evidenceIds) ? row.evidenceIds.map(String) : []
  };
}
function evaluateEligibility(input) {
  const options = input || {};
  const targetLevel = normalizeLevel(options.targetLevel || options.declarationLevel);
  const factoryId = String(options.factoryId || options.enterpriseId || '').trim();
  const base = {
    targetLevel,
    requiredLevel: targetLevel ? LEVELS[targetLevel].requiredLevel : '',
    result: 'blocked',
    reasonCode: '',
    confirmationId: '',
    ruleVersion: RULE_VERSION,
    evaluatedAt: options.evaluatedAt || new Date().toISOString(),
    factoryId
  };
  if (!targetLevel) return Object.assign(base, { reasonCode: 'DECLARATION_LEVEL_REQUIRED' });
  if (targetLevel === 'municipal') return Object.assign(base, { result: 'pass', reasonCode: 'NO_LOWER_LEVEL_REQUIRED' });
  const source = Array.isArray(options.confirmations) ? options.confirmations : (options.enterprise && options.enterprise.scenarioData && options.enterprise.scenarioData.GF && Array.isArray(options.enterprise.scenarioData.GF.greenFactoryConfirmations) ? options.enterprise.scenarioData.GF.greenFactoryConfirmations : []);
  const candidates = source.map(normalizeConfirmation).filter(row => row.level === base.requiredLevel);
  const valid = candidates.find(row => row.status === 'confirmed' && (!row.factoryId || !factoryId || row.factoryId === factoryId));
  if (valid) return Object.assign(base, { result: 'pass', reasonCode: 'LOWER_LEVEL_CONFIRMED', confirmationId: valid.confirmationId });
  const wrongFactory = candidates.some(row => row.status === 'confirmed' && factoryId && row.factoryId && row.factoryId !== factoryId);
  return Object.assign(base, { reasonCode: wrongFactory ? 'CONFIRMATION_FACTORY_MISMATCH' : 'LOWER_LEVEL_NOT_CONFIRMED' });
}
module.exports = { LEVELS, RULE_VERSION, normalizeLevel, normalizeConfirmation, evaluateEligibility };