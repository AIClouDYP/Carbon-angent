/**
 * GWP 参数库专门的重灌脚本（不受 seed_version 跳过逻辑影响）。
 * 用法：node scripts/sync-gwp.js
 */
const { openDb } = require('../db')
const store = require('../services/gwpStore')

const db = openDb()
try {
  const report = store.syncFromSeed(db)
  console.log('[gwp] 全量覆盖完成:', JSON.stringify(report))
  console.log('[gwp] 当前库:', JSON.stringify(store.describe(db)))
} finally {
  db.close()
}
