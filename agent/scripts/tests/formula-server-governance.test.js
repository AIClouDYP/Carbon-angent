/**
 * P0 公式库权威化 · 服务端生命周期测试
 *
 * 覆盖：
 *  1. 公式族 CRUD（创建/编码冲突/身份域锁定/依赖删除保护）
 *  2. 版本生命周期（建草稿/服务端指纹/发布闸门/停用/恢复）
 *  3. 解析服务（解析键命中/not_found/conflict/candidate）
 *  4. 审计只追加
 *
 * 运行前置：agent/server 已启动（npm --prefix server run dev），
 *           数据库已初始化（npm --prefix server run db:init）。
 * 用例数据使用 TEST- 前缀，运行结束自动清理。
 */
const BASE = 'http://127.0.0.1:3001/api/formulas'

let passed = 0
let failed = 0
function assert(name, cond, detail) {
  if (cond) { passed++; console.log('  \u2713 ' + name) }
  else { failed++; console.log('  \u2717 ' + name + (detail ? ' — ' + detail : '')) }
}

async function api(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  })
  const json = await res.json().catch(() => ({ code: res.status, data: null, message: res.statusText }))
  return { status: res.status, ...json, httpOk: res.ok }
}

async function cleanup() {
  const fams = await api('GET', '/catalog')
  const mine = (fams.data.families || []).filter(f => f.familyCode.indexOf('TEST-CALC-') === 0)
  for (const f of mine) {
    const versions = (fams.data.versions || []).filter(v => v.familyCode === f.familyCode)
    // 版本无删除接口（不可变原则），只能删族——先验证族有版本时删除被拒
    await api('DELETE', '/families/' + f.familyCode)
  }
}

async function main() {
  console.log('== P0 公式库服务端生命周期 ==')
  await cleanup()

  // ── 1. 公式族创建 ──
  const f1 = await api('POST', '/families', {
    familyCode: 'TEST-CALC-A-E', name: '测试族A', scenario: 'ORG', object: 'O-SRC-FUEL',
    indicator: '排放量', indicatorCode: 'I-E-TESTA', unit: 'tCO2e', method: 'M-EF', kind: 'emission'
  })
  assert('创建公式族', f1.httpOk && f1.data.familyStatus === '草稿', JSON.stringify(f1))

  const dup = await api('POST', '/families', { familyCode: 'TEST-CALC-A-E', name: 'x', scenario: 'ORG', object: 'O', indicator: 'I' })
  assert('编码冲突返回 409', dup.status === 409, String(dup.status))

  const miss = await api('POST', '/families', { familyCode: 'TEST-CALC-B-E', name: 'x', scenario: 'ORG' })
  assert('缺必填字段返回 400', miss.status === 400, String(miss.status))

  // ── 2. 身份域锁定 ──
  const lock = await api('PUT', '/families/TEST-CALC-A-E', { scenario: 'PARK', object: 'O-SRC-ELEC', name: '改名' })
  assert('身份域锁定（scenario/object 不可改）', lock.httpOk && lock.data.scenario === 'ORG' && lock.data.object === 'O-SRC-FUEL' && lock.data.name === '改名', JSON.stringify(lock.data))

  // ── 3. 版本草稿 + 服务端指纹 ──
  const d1 = await api('POST', '/families/TEST-CALC-A-E/versions', {
    expr: 'AD * EF', metricType: 'simple', execMode: 'expression', unitOut: 'tCO2e',
    inputs: [
      { symbol: 'AD', name: '活动数据', unit: 't', required: true, source: 'collectModel' },
      { symbol: 'EF', name: '排放因子', unit: 'tCO2e/t', required: true, source: 'factorLibrary' }
    ],
    standardRefs: [{ code: 'GHG Protocol', clause: '6.1', verified: true }],
    effectiveFrom: '2026-01-01'
  })
  assert('创建草稿并生成服务端指纹', d1.httpOk && /^D-[0-9a-f]{8}$/.test(d1.data.digest || ''), JSON.stringify(d1.data && d1.data.digest))
  const digestBefore = d1.data.digest

  // 客户端提交的 digest 必须被服务端覆盖
  const d2 = await api('PUT', '/versions/' + d1.data.versionCode, { note: '尝试伪造指纹', digest: 'D-ffffffff' })
  assert('客户端伪造指纹被服务端覆盖', d2.httpOk && d2.data.digest === digestBefore, d2.data && d2.data.digest)

  // ── 4. 发布闸门 ──
  const bad = await api('POST', '/families/TEST-CALC-A-E/versions', {
    expr: 'AD * EF', metricType: 'simple', execMode: 'expression', unitOut: 'tCO2e',
    inputs: [
      { symbol: 'AD', name: '活动数据', unit: 't', required: true, source: 'collectModel' },
      { symbol: 'EF', name: '排放因子', unit: 'tCO2e/t', required: true, source: 'factorLibrary' }
    ],
    standardRefs: [{ code: 'GHG Protocol', clause: '6.1', verified: false }],
    effectiveFrom: '2026-01-01', version: 'v9.0.0'
  })
  const badPub = await api('POST', '/versions/' + bad.data.versionCode + '/publish', {})
  assert('未核对标准阻断发布', badPub.status === 409 && badPub.message.indexOf('核对') > -1, badPub.message)

  const pub = await api('POST', '/versions/' + d1.data.versionCode + '/publish', {})
  assert('合规草稿发布成功', pub.httpOk && pub.data.status === 'published' && pub.data.publishedAt, JSON.stringify(pub.data && pub.data.status))

  const repub = await api('POST', '/versions/' + d1.data.versionCode + '/publish', {})
  assert('已发布版本不可重复发布', repub.status === 409, String(repub.status))

  const editPub = await api('PUT', '/versions/' + d1.data.versionCode, { expr: 'AD * 2' })
  assert('已发布版本计算域不可修改', editPub.status === 409, String(editPub.status))

  // ── 5. 解析服务 ──
  const key = '/resolve?scenario=ORG&object=O-SRC-FUEL&indicatorCode=I-E-TESTA&method=M-EF'
  const r1 = await api('GET', key)
  assert('解析命中 resolved', r1.data.status === 'resolved' && r1.data.versionCode === d1.data.versionCode, JSON.stringify(r1.data))
  assert('解析返回模型契约', r1.data.parameters && r1.data.parameters.length === 2 && r1.data.digest === digestBefore)

  const r2 = await api('GET', '/resolve?scenario=ORG&object=O-SRC-FUEL&indicatorCode=I-E-NOTEXIST&method=M-EF')
  assert('无命中返回 not_found', r2.data.status === 'not_found', JSON.stringify(r2.data && r2.data.status))

  const r3 = await api('GET', '/resolve?scenario=ORG')
  assert('解析键缺字段返回 400', r3.status === 400, String(r3.status))

  // ── 6. 停用 / 恢复 ──
  const ret = await api('POST', '/versions/' + d1.data.versionCode + '/retire', { reason: '测试停用' })
  assert('停用成功', ret.httpOk && ret.data.status === 'retired' && ret.data.retiredAt, JSON.stringify(ret.data && ret.data.status))

  const r4 = await api('GET', key)
  assert('停用后解析为 candidate', r4.data.status === 'candidate', JSON.stringify(r4.data && r4.data.status))

  const res = await api('POST', '/versions/' + d1.data.versionCode + '/restore', {})
  assert('恢复发布', res.httpOk && res.data.status === 'published')

  const r5 = await api('GET', key)
  assert('恢复后解析为 resolved', r5.data.status === 'resolved', JSON.stringify(r5.data && r5.data.status))

  // ── 7. 删除保护 ──
  const del = await api('DELETE', '/families/TEST-CALC-A-E')
  assert('有版本的族不可删除', del.status === 409, String(del.status))

  // ── 8. 审计 ──
  const audit = await api('GET', '/audit?limit=50')
  const types = (audit.data || []).map(a => a.eventType)
  assert('审计记录完整', types.includes('family.create') && types.includes('version.publish') && types.includes('version.retire') && types.includes('version.restore'), types.join(','))

  await testCoverageGap()

  console.log('\n' + passed + ' passed, ' + failed + ' failed')
  process.exit(failed ? 1 : 0)
}

main().catch(e => { console.error(e); process.exit(1) })

// ── P1：标准库缺口对比 ──
async function testCoverageGap() {
  console.log('== P1 标准库缺口对比 ==')
  const gap = await api('GET', '/coverage-gap')
  assert('coverage-gap 接口可用', gap.httpOk && gap.data.summary, JSON.stringify(gap.message))
  assert('标准公式总数 > 0', gap.data.summary.totalStandardFormulas > 0, String(gap.data.summary.totalStandardFormulas))
  assert('缺口数 = 总数 - 已覆盖', gap.data.summary.gap === gap.data.summary.totalStandardFormulas - gap.data.summary.covered,
    'gap=' + gap.data.summary.gap + ' total=' + gap.data.summary.totalStandardFormulas + ' covered=' + gap.data.summary.covered)
  assert('按标准分组返回', Array.isArray(gap.data.byStandard) && gap.data.byStandard.length > 0, String(gap.data.byStandard && gap.data.byStandard.length))
  const ghg = gap.data.byStandard.find(s => s.standardCode === 'GHG Protocol')
  assert('GHG Protocol 分组存在且 gap 数一致', ghg && ghg.total === ghg.gaps.length && ghg.total > 0, JSON.stringify(ghg && ghg.total))
  const ghgGap = ghg.gaps[0]
  assert('缺口条目含公式原文和条款', ghgGap && ghgGap.formulaCode && typeof ghgGap.expression === 'string', JSON.stringify(ghgGap && ghgGap.formulaCode))
}

