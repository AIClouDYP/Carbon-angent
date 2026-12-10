/**
 * 校验 GWP 参数库在数据库中的状态（只读）
 * 用法：node scripts/check-gwp-db.js
 */
const path = require('path')
const Database = require('better-sqlite3')

const db = new Database(path.join(__dirname, '..', 'data', 'app.db'), { readonly: true })
const rows = db.prepare("SELECT id, name, version, json_extract(payload, '$.factorCount') AS c FROM knowledge_item WHERE library_key = 'factors' ORDER BY id").all()
console.log('因子库条目：')
rows.forEach(r => console.log(`  ${r.id} | ${r.name} | v ${r.version} | factorCount=${r.c}`))

const row = db.prepare("SELECT payload FROM knowledge_item WHERE library_key='factors' AND id='GWP'").get()
if (!row) {
  console.log('\nGWP 库不存在于数据库')
  process.exit(0)
}
const payload = JSON.parse(row.payload)
const byVersion = {}
const byGroup = {}
payload.factors.forEach(f => {
  byVersion[f.gwpVersion] = (byVersion[f.gwpVersion] || 0) + 1
  byGroup[f.gasGroup || '未分组'] = (byGroup[f.gasGroup || '未分组'] || 0) + 1
})
console.log('\nGWP 库：')
console.log('  条数:', payload.factors.length)
console.log('  版本:', payload.version)
console.log('  分布:', JSON.stringify(byVersion))
console.log('  分组:', JSON.stringify(byGroup))
console.log('  lastSync:', JSON.stringify(payload.lastSync || null))
const sf6 = payload.factors.find(f => f.gasSymbol === 'SF₆' && f.gwpVersion === 'AR6')
const hfc = payload.factors.find(f => f.gasSymbol === 'HFC-134a' && f.gwpVersion === 'AR6')
console.log('  SF₆(AR6):', sf6 && sf6.value, '| HFC-134a(AR6):', hfc && hfc.value)
