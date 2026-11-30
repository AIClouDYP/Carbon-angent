import * as XLSX from 'xlsx'

const norm = s => String(s || '').replace(/[\s（）()【】[\]：:、,，.。/／_-]/g, '').toLowerCase()

function pickHeader(headers, names) {
  const targets = names.map(norm)
  return headers.findIndex(h => {
    const x = norm(h)
    return targets.some(t => x === t || x.includes(t) || t.includes(x))
  })
}

function classify(text) {
  const s = String(text || '')
  if (/天然气|燃气|柴油|汽油|煤|燃料|液化气/.test(s)) return { category: '化石燃料燃烧', scope: 'scope1' }
  if (/电|热力|蒸汽/.test(s)) return { category: '净购入电力、热力排放', scope: 'scope2' }
  if (/制冷剂|灭火剂|逃逸|泄漏/.test(s)) return { category: '逃逸排放', scope: 'scope1' }
  if (/运输|差旅|物流|车辆/.test(s)) return { category: '运输与配送', scope: 'scope3' }
  if (/废弃物|危废|垃圾/.test(s)) return { category: '废弃物处理与其他', scope: 'scope3' }
  if (/工业过程|过程排放|工艺/.test(s)) return { category: '工业生产过程排放', scope: 'scope1' }
  return { category: '化石燃料燃烧', scope: 'scope1' }
}

export function readExcelFile(file) {
  return new Promise((resolve, reject) => {
    const raw = file && file.raw ? file.raw : file
    if (!raw) return reject(new Error('未取得文件'))
    const reader = new FileReader()
    reader.onload = e => {
      try {
        const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' })
        const sheet = wb.Sheets[wb.SheetNames[0]]
        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false })
        resolve((rows || []).filter(r => (r || []).some(c => String(c).trim() !== '')))
      } catch (err) {
        reject(new Error('Excel 解析失败：' + (err.message || '格式不支持')))
      }
    }
    reader.onerror = () => reject(new Error('文件读取失败'))
    reader.readAsArrayBuffer(raw)
  })
}

export function recognizeSourcesFromRows(rows) {
  const table = rows || []
  if (table.length < 2) return []
  const headers = table[0].map(String)
  const nameIdx = pickHeader(headers, ['排放源', '能源品种', '设备名称', '设施名称', '名称', '材料名称'])
  const unitIdx = pickHeader(headers, ['排放单元', '使用单元', '设施', '设备', '用能单元', '位置', '部门'])
  const categoryIdx = pickHeader(headers, ['排放类别', '类别', '范围', '分类', '排放源类别'])
  const start = nameIdx >= 0 ? 1 : 0
  const out = []
  const seen = new Set()
  table.slice(start).forEach(row => {
    const name = String(nameIdx >= 0 ? row[nameIdx] : row[0] || '').trim()
    if (!name) return
    const unit = String(unitIdx >= 0 ? row[unitIdx] : '待确认').trim() || '待确认'
    const hint = String(categoryIdx >= 0 ? row[categoryIdx] : '').trim()
    const cls = classify(hint + ' ' + name)
    const key = name + '|' + unit
    if (seen.has(key)) return
    seen.add(key)
    out.push({ name, category: hint || cls.category, scope: cls.scope, unit, checked: true, source: 'excel' })
  })
  return out
}

export function isExcelFile(file) {
  const raw = file && file.raw ? file.raw : file
  return !!raw && /\.(xlsx|xls)$/i.test(raw.name || '')
}