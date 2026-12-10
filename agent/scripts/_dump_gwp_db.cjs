// 把 gwpLibrary（ESM·单一事实源）的库数据以 JSON 打到 stdout，供 Python 导出脚本复用。
// 用法：node scripts/_dump_gwp_db.cjs
const { makeGwpDb } = require('../server/knowledgeSeeds/gwpLibrary')
process.stdout.write(JSON.stringify(makeGwpDb()))
