/**
 * PCF 标准自动匹配：产品库字段 -> 已生效 PCF 标准。
 *
 * 匹配顺序：
 * 1. 产品名称/品类/型号与标准适用范围的明确行业关键词命中；
 * 2. 标准名称中的行业关键词命中；
 * 3. 只有唯一可用标准时才允许兜底。
 *
 * 匹配不到或存在歧义时返回 matched=false，由调用方阻止创建，避免静默套用错误标准。
 */

function textOf(value) {
  return String(value || '').trim()
}

function normalize(text) {
  return textOf(text).toLowerCase().replace(/\s+/g, '')
}

function keywordHits(text, keywords) {
  const haystack = normalize(text)
  if (!haystack) return 0
  return keywords.reduce((count, keyword) => {
    const token = normalize(keyword)
    return token && haystack.indexOf(token) > -1 ? count + 1 : count
  }, 0)
}

/** 已知产品行业词与标准适用范围词；新增产品类型时可在此扩展。 */
const PRODUCT_RULES = [
  {
    key: 'passenger-car',
    productWords: ['乘用车', '纯电动乘用车', '新能源汽车', '汽车', '整车', '车型', 'SU7', 'YU7'],
    standardWords: ['乘用车', 'M1类车辆', 'M1 类车辆', '车辆', '整车']
  }
]

function productText(product) {
  return [product && product.name, product && product.category, product && product.specs, product && product.description]
    .filter(Boolean).join(' ')
}

function standardText(std) {
  return [std && std.name, std && std.code, std && std.scope, std && std.scopeExcluded, std && std.desc]
    .filter(Boolean).join(' ')
}

function scoreStandard(product, std) {
  const pText = productText(product)
  const sText = standardText(std)
  let score = 0
  const reasons = []
  PRODUCT_RULES.forEach(rule => {
    const productHits = keywordHits(pText, rule.productWords)
    const standardHits = keywordHits(sText, rule.standardWords)
    if (productHits && standardHits) {
      score += 100 + Math.min(productHits, 3) + Math.min(standardHits, 3)
      reasons.push('产品与标准适用范围均命中' + rule.key)
    }
  })
  // 标准名称中的具体产品词（如乘用车）命中优先级较高
  const explicitHits = keywordHits(sText, [product && product.category, product && product.name, product && product.specs])
  if (explicitHits) {
    score += explicitHits * 20
    reasons.push('产品信息命中标准名称或适用范围')
  }
  return { score, reasons }
}

export function isPcfStandardUsable(std) {
  return !!(std && std.parseStatus === 'effective' &&
    Array.isArray(std.scenarios) && std.scenarios.indexOf('PCF') > -1 &&
    std.structured && std.structured.scenarioKind === 'PCF' &&
    std.structured.kind === 'accounting')
}

/**
 * @param {object} product 企业产品
 * @param {Array} standards 政策标准库全量标准
 * @returns {{matched:boolean, standard?:object, reason:string, candidates:Array}}
 */
export function matchPcfStandard(product, standards) {
  const usable = (Array.isArray(standards) ? standards : []).filter(isPcfStandardUsable)
  if (!product) return { matched: false, reason: '请选择企业产品', candidates: usable }
  if (!usable.length) return { matched: false, reason: '标准库中没有已生效的产品碳足迹核算标准', candidates: [] }

  const ranked = usable
    .map(std => {
      const result = scoreStandard(product, std)
      return { standard: std, score: result.score, reasons: result.reasons }
    })
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score)

  if (!ranked.length) {
    return {
      matched: false,
      reason: '未找到适用于「' + (product.category || product.name) + '」的已生效产品碳足迹标准，请先在产品标准库补充对应标准',
      candidates: usable
    }
  }
  if (ranked.length > 1 && ranked[0].score === ranked[1].score) {
    return {
      matched: false,
      reason: '存在多条同等适用的产品碳足迹标准，请完善产品类别或标准适用范围后再创建任务',
      candidates: ranked.map(item => item.standard)
    }
  }
  if (usable.length === 1 && ranked[0].score <= 0) {
    return { matched: true, standard: usable[0], reason: '标准库当前仅有唯一可用标准', candidates: usable }
  }
  return {
    matched: true,
    standard: ranked[0].standard,
    reason: ranked[0].reasons.join('；') || '产品与标准适用范围匹配',
    candidates: ranked.map(item => item.standard)
  }
}
