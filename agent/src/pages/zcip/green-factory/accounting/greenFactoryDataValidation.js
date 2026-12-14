/**
 * 绿色工厂阶段2全量数据校验。
 * 每次确认进入指标核算前重新扫描整份采集模型，不依赖页面汇总计数。
 */
function isBlank(value) {
  return value === undefined || value === null || String(value).trim() === '' || String(value).trim() === '—'
}

function isNumericValue(value) {
  return /^[-+]?(\d+(?:\.\d+)?|\.\d+)$/.test(String(value).replace(/,/g, '').trim())
}

function isQualitativeValue(value) {
  return ['符合', '不符合', '部分符合', '是', '否', '已开展', '未开展', '已实施', '未实施', '已取得', '未取得', '满足', '不满足'].includes(String(value).trim())
}

function dataValueOf(container, key) {
  const value = container && container[key]
  return value && typeof value === 'object' ? value.value : value
}

function numeric(value) {
  return parseFloat(String(value == null ? '' : value).replace(/,/g, '')) || 0
}

function computedProductTotal(group, product) {
  return (group.productItems[product] || []).reduce((sum, row) => {
    const value = numeric(row && row.value)
    const factor = row && row.factor !== undefined && row.factor !== null && row.factor !== '' ? numeric(row.factor) : NaN
    return sum + (Number.isNaN(factor) ? value : value * factor)
  }, 0)
}

function computedSharedTotal(group) {
  return (group.sharedItems || []).reduce((sum, row) => {
    const value = numeric(row && row.value)
    const factor = row && row.factor !== undefined && row.factor !== null && row.factor !== '' ? numeric(row.factor) : NaN
    return sum + (Number.isNaN(factor) ? value : value * factor)
  }, 0)
}

function validateGreenFactoryData(input) {
  const model = input && Array.isArray(input.collectModel) ? input.collectModel : []
  const products = input && Array.isArray(input.products) ? input.products : []
  const issues = []
  const summary = { missing: 0, unconfirmed: 0, invalid: 0, unit: 0 }
  let checked = 0

  const check = (row, group, productName, options) => {
    if (!row || !row.data) return
    const opts = options || {}
    checked++
    const data = row.data
    const label = [group.indicator, productName, row.item].filter(Boolean).join(' · ')
    if (isBlank(data.value)) {
      summary.missing++
      issues.push({ type: 'missing', indicator: group.indicator, item: row.item, label: label + ' 未填写数值' })
      return
    }
    if (data.unitDim === '' && !data.convertQualitative && !data.convertError && isNumericValue(data.value) && data.rawUnit && data.baseUnit === '') {
      summary.unit++
      issues.push({ type: 'unit', indicator: group.indicator, item: row.item, label: label + ' 单位未完成换算' })
      return
    }
    if (data.convertError) {
      summary.unit++
      issues.push({ type: 'unit', indicator: group.indicator, item: row.item, label: label + ' 单位换算失败：' + data.convertError })
      return
    }
    if (!isNumericValue(data.value) && !data.convertQualitative && !isQualitativeValue(data.value)) {
      summary.invalid++
      issues.push({ type: 'invalid', indicator: group.indicator, item: row.item, label: label + ' 数值格式错误' })
      return
    }
    if (opts.confirmed !== true && data.confirmed !== true) {
      summary.unconfirmed++
      issues.push({ type: 'unconfirmed', indicator: group.indicator, item: row.item, label: label + ' 尚未确认' })
    }
  }

  model.forEach(group => {
    if (!group) return
    if (group.productMode) {
      Object.keys(group.productItems || {}).forEach(product => {
        ;(group.productItems[product] || []).forEach(row => check(row, group, product))
      })
      ;(group.sharedItems || []).forEach(row => check(row, group, '共用计量', { confirmed: group.sharedSummaryConfirmed === true }))
      Object.keys(group.productOutputs || {}).forEach(product => check(group.productOutputs[product], group, product + ' 产量'))
      const basis = group.basis || (products.find(p => p && p.name) || {}).basis || 'product'
      const productList = products.filter(p => p && p.name && basis === 'product' && p.basis !== 'output')
      if (basis === 'product') {
        const productNames = new Set([
          ...Object.keys(group.productItems || {}),
          ...productList.filter(p => p.metered).map(p => p.name)
        ])
        productNames.forEach(product => {
          const hasItems = !!((group.productItems || {})[product] || []).length
          const metered = productList.some(p => p.name === product && p.metered)
          if (metered && !hasItems) {
            summary.missing++
            issues.push({ type: 'missing', indicator: group.indicator, item: '独立计量明细', label: group.indicator + ' · ' + product + ' 缺少独立计量明细' })
          }
          const summaryValue = !isBlank(dataValueOf(group.productSummary, product))
            ? dataValueOf(group.productSummary, product)
            : String(computedProductTotal(group, product))
          if (isBlank(summaryValue)) {
            summary.missing++
            issues.push({ type: 'missing', indicator: group.indicator, item: group.numLabel || '汇总值', label: group.indicator + ' · ' + product + ' ' + (group.numLabel || '汇总值') + ' 未填写' })
          } else if ((group.summaryConfirmed || {})[product] !== true) {
            summary.unconfirmed++
            issues.push({ type: 'unconfirmed', indicator: group.indicator, item: group.numLabel || '汇总值', label: group.indicator + ' · ' + product + ' ' + (group.numLabel || '汇总值') + ' 尚未确认' })
          }
        })
        if ((group.sharedItems || []).length) {
          const sharedValue = !isBlank(dataValueOf(group.productSummary, group.numLabel))
            ? dataValueOf(group.productSummary, group.numLabel)
            : String(computedSharedTotal(group))
          if (isBlank(sharedValue)) {
            summary.missing++
            issues.push({ type: 'missing', indicator: group.indicator, item: group.numLabel || '共用合计', label: group.indicator + ' · 分摊计量 ' + (group.numLabel || '合计') + ' 未填写' })
          } else if (group.sharedSummaryConfirmed !== true) {
            summary.unconfirmed++
            issues.push({ type: 'unconfirmed', indicator: group.indicator, item: group.numLabel || '共用合计', label: group.indicator + ' · 分摊计量 ' + (group.numLabel || '合计') + ' 尚未确认' })
          }
        }
      }
      return
    }
    (group.subs || []).forEach(sub => {
      (sub.rows || []).forEach(row => check(row, group, ''))
    })
  })

  const total = summary.missing + summary.unconfirmed + summary.invalid + summary.unit
  return { ok: total === 0, checked, total, issues, summary }
}

function buildDataFingerprint(model) {
  const input = JSON.stringify(model || [])
  let hash = 2166136261
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function validationIssueText(report) {
  const first = report && Array.isArray(report.issues) ? report.issues[0] : null
  return first ? first.label : ''
}

module.exports = { validateGreenFactoryData, validationIssueText, buildDataFingerprint }
