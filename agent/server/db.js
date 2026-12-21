/**
 * 数据库连接与通用工具
 * - 数据库文件默认落在 server/data/app.db（不入库，见 .gitignore）
 * - 可用环境变量 DB_FILE 覆盖，便于测试或在别处起一份
 */
const path = require('path')
const fs = require('fs')
const Database = require('better-sqlite3')

// __dirname = <项目>/agent/server
const SERVER_DIR = __dirname
const AGENT_DIR = path.resolve(SERVER_DIR, '..')
const DATA_DIR = process.env.DB_DIR || path.join(SERVER_DIR, 'data')
const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, 'app.db')
const SCHEMA_FILE = path.join(SERVER_DIR, 'schema.sql')

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true })
}

/**
 * 打开（必要时创建）数据库，并保证表结构存在。
 * @returns {import('better-sqlite3').Database}
 */
function openDb(options) {
  const opts = options || {}
  ensureDataDir()
  const db = new Database(DB_FILE)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  if (opts.createIfMissing !== false) {
    db.exec(fs.readFileSync(SCHEMA_FILE, 'utf8'))
  }
  // 旧库清理：method_code 已废弃，保留旧库时不再使用该列
  if (opts.createIfMissing !== false) {
    const familyCols = db.prepare('PRAGMA table_info(formula_lib_family)').all().map(c => c.name)
    if (familyCols.length && familyCols.includes('method_code')) db.exec('UPDATE formula_lib_family SET method_code = NULL')
  }
  // 旧库增量字段：SQLite 的 CREATE TABLE IF NOT EXISTS 不会补列
  if (opts.createIfMissing !== false) {
    const cols = db.prepare('PRAGMA table_info(formula_lib_source_object)').all().map(c => c.name)
    if (cols.length && !cols.includes('group_code')) db.exec("ALTER TABLE formula_lib_source_object ADD COLUMN group_code TEXT DEFAULT ''")
    if (cols.length && !cols.includes('group_name')) db.exec("ALTER TABLE formula_lib_source_object ADD COLUMN group_name TEXT DEFAULT ''")
  }
  return db
}

/** 统一响应体：与前端原有 mock 保持一致，避免前端改结构 */
function ok(data, extra) {
  return Object.assign({ code: 200, data: data, message: 'ok' }, extra || {})
}

function fail(message, code) {
  return { code: code || 500, data: null, message: message || 'error' }
}

/** 安全 JSON 解析：库里存的是 TEXT，解析失败返回 null 而不是抛错 */
function parseJson(text, fallback) {
  if (text === null || text === undefined || text === '') return fallback === undefined ? null : fallback
  try {
    return JSON.parse(text)
  } catch (e) {
    return fallback === undefined ? null : fallback
  }
}

function toJson(value) {
  return value === null || value === undefined ? null : JSON.stringify(value)
}

/** 生成业务 id（不依赖 mockjs） */
function uid(prefix) {
  const rand = Math.random().toString(36).slice(2, 8)
  const stamp = Date.now().toString(36)
  return (prefix || 'id') + '-' + stamp + rand
}

/** 与项目既有格式一致的本地时间字符串 yyyy-MM-dd HH:mm:ss */
function nowText() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return (
    d.getFullYear() +
    '-' +
    p(d.getMonth() + 1) +
    '-' +
    p(d.getDate()) +
    ' ' +
    p(d.getHours()) +
    ':' +
    p(d.getMinutes()) +
    ':' +
    p(d.getSeconds())
  )
}

module.exports = {
  DB_FILE,
  DATA_DIR,
  AGENT_DIR,
  SCHEMA_FILE,
  openDb,
  ok,
  fail,
  parseJson,
  toJson,
  uid,
  nowText
}
