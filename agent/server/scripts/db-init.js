/**
 * 初始化 / 重置本地数据库
 *
 * 用法：
 *   npm run db:init        首次建库：建表 + 灌种子数据（已有数据则跳过）
 *   npm run db:reset       清库重建（会删除 server/data/app.db）
 */
const fs = require('fs')
const path = require('path')
const { DB_FILE, DATA_DIR, openDb } = require('../db')
const { seedAll, SEED_VERSION } = require('../seed')
const { seedFormulaLibrary } = require('../formulaSeed')

const force = process.argv.includes('--force')

function currentSeedVersion(db) {
  try {
    const row = db.prepare('SELECT value FROM meta WHERE key = ?').get('seed_version')
    return row ? Number(row.value) : null
  } catch (e) {
    return null
  }
}

function main() {
  if (force) {
    ;['', '-wal', '-shm'].forEach((suffix) => {
      const f = DB_FILE + suffix
      if (fs.existsSync(f)) fs.unlinkSync(f)
    })
    console.log('[db] 已删除旧数据库: ' + DB_FILE)
  }

  const db = openDb()
  try {
    const existingAgents = db.prepare('SELECT COUNT(*) AS c FROM agent').get().c
    const version = currentSeedVersion(db)

    if (existingAgents > 0 && version === SEED_VERSION && !force) {
      const formulaCount = db.prepare('SELECT COUNT(*) AS c FROM formula_lib_family').get().c
      // 人工重建保护：清空过公式库（meta 标记）或显式关闭自动补种时，不再灌种子
      const manualReset = db.prepare('SELECT value FROM meta WHERE key = ?').get('formula_lib_manual_reset')
      const autoSeedOff = process.env.FORMULA_SEED_AUTO === 'off'
      if (formulaCount === 0 && !manualReset && !autoSeedOff) {
        const formulas = db.transaction(() => seedFormulaLibrary(db))()
        console.log('[db] 数据库已存在，补种公式库: 公式族 ' + formulas.families + ' 条，版本 ' + formulas.versions + ' 条')
      } else {
        console.log('[db] 数据库已存在且 seed 版本为 ' + SEED_VERSION + '，跳过。')
      }
      console.log('[db] 若想强制重建，执行: npm run db:reset')
      return
    }

    if (existingAgents > 0) {
      // 表结构在、但版本不同或强制重建：清空业务表后重灌
      db.exec(`
        DELETE FROM task_step;
        DELETE FROM task;
        DELETE FROM notification;
        DELETE FROM agent;
        DELETE FROM message;
        DELETE FROM conversation;
        DELETE FROM chat_quick_question;
        DELETE FROM chat_reply;

        DELETE FROM enterprise_info;
        DELETE FROM meta;
      `)
      console.log('[db] 已清空旧数据，准备重新灌入。')
    }

    const result = db.transaction(() => {
      const seeded = seedAll(db)
      seeded.formulas = seedFormulaLibrary(db)
      return seeded
    })()
    console.log('[db] 初始化完成 -> ' + DB_FILE)
    console.log('     智能体: ' + result.agents + ' 条')
    console.log('     任务:   ' + result.tasks.tasks + ' 条（步骤 ' + result.tasks.steps + ' 条）')
    console.log('     告警:   ' + result.notifications + ' 条')
    console.log(
      '     聊天:   快捷问题 ' + result.chat.questions + ' 条，回复模板 ' + result.chat.replies + ' 条'
    )
    console.log('     演示企业: ' + result.enterprises + ' 条')
    console.log('     公式族: ' + result.formulas.families + ' 条，公式版本: ' + result.formulas.versions + ' 条')
    console.log('[db] 数据目录: ' + DATA_DIR)
  } finally {
    db.close()
  }
}

main()
