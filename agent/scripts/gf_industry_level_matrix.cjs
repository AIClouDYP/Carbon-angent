#!/usr/bin/env node
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { dirname, join, resolve } = require('node:path');
const agentRoot = resolve(__dirname, '..');
const mapPath = join(agentRoot, '_verify', 'green-factory-industry-template-map.json');
const root = join(agentRoot, '_verify', 'gf-level-matrix');
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback; };
const runId = arg('--run-id', new Date().toISOString().replace(/[:.]/g, '-'));
const limit = Number(arg('--limit', 0));
const intervalMs = Number(arg('--interval-ms', process.env.GF_INTERVAL_MS || 0));
const reportPath = join(root, 'runs', runId, 'matrix.json');
const latestPath = join(root, 'latest-matrix.json');
const statusPath = join(root, 'status.json');
const levels = [{ key: 'national', label: '国家级', purpose: 'GongXinBu' }, { key: 'provincial', label: '省级', purpose: 'Sheng' }, { key: 'municipal', label: '市级', purpose: 'Shi' }];
function sleep(ms) { if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }
function sha256(path) { return createHash('sha256').update(readFileSync(path)).digest('hex'); }
function writeJson(path, value) { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8'); }
function fetch(url, path) { const r = spawnSync('curl.exe', ['-L', '--fail', '--silent', '--show-error', '--max-time', '120', '--output', path, url], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }); if (r.status !== 0 || !existsSync(path)) throw new Error((r.stderr || r.stdout || '').trim() || `Download failed: ${url}`); return { path, bytes: readFileSync(path).length, url }; }
function compare(entries) { const uniqueHashes = [...new Set(entries.map((e) => e.sha256))]; return { allEqual: uniqueHashes.length === 1, uniqueHashes, byLevel: Object.fromEntries(entries.map((e) => [e.level, e.sha256])) }; }
function summarize(items, report) { const count = (fn) => items.filter(fn).length; return { totalIndustries: report.totalIndustries, processedIndustries: items.length, completedIndustries: count((x) => x.status === 'completed'), failedIndustries: count((x) => x.status === 'failed'), differentIndustries: count((x) => x.status === 'different'), auto: { allEqual: count((x) => x.comparison?.auto?.allEqual === true), different: count((x) => x.comparison?.auto?.allEqual === false), incomplete: count((x) => !x.comparison?.auto) }, method: { allEqual: count((x) => x.comparison?.method?.allEqual === true), different: count((x) => x.comparison?.method?.allEqual === false), incomplete: count((x) => !x.comparison?.method) } }; }
function main() {
  const rows = JSON.parse(readFileSync(mapPath, 'utf8')); const byTemplate = new Map();
  for (const row of rows) { if (!byTemplate.has(row.Template)) byTemplate.set(row.Template, { ...row, aliases: [] }); if (!byTemplate.get(row.Template).aliases.includes(row.Leaf)) byTemplate.get(row.Template).aliases.push(row.Leaf); }
  const industries = [...byTemplate.values()].sort((a, b) => a.Template.localeCompare(b.Template, 'zh-CN')); const selected = limit > 0 ? industries.slice(0, limit) : industries;
  mkdirSync(dirname(reportPath), { recursive: true });
  const report = { task: 'green-factory-industry-level-matrix', runId, startedAt: new Date().toISOString(), intervalMs, totalIndustries: industries.length, selectedIndustries: selected.length, levels, status: 'running', completed: 0, failed: 0, industries: [], summary: summarize([], { totalIndustries: industries.length }) };
  writeJson(reportPath, report); writeJson(latestPath, report); writeJson(statusPath, report);
  try {
    for (let index = 0; index < selected.length; index += 1) {
      const item = selected[index]; const safeName = item.Template.replace(/[\\/:*?"<>|]/g, '_'); const industryRoot = join(root, 'runs', runId, safeName); mkdirSync(industryRoot, { recursive: true });
      const record = { index: index + 1, template: item.Template, aliases: item.aliases, startedAt: new Date().toISOString(), levels: {}, attachments: {} };
      try {
        for (const level of levels) { const levelRoot = join(industryRoot, level.key); mkdirSync(levelRoot, { recursive: true }); const autoUrl = `https://green.miit.gov.cn/202601/${encodeURIComponent(item.Template)}.xlsx`; const methodUrl = `https://green.miit.gov.cn/2026/${encodeURIComponent(item.MethodName)}.docx`; const autoPath = join(levelRoot, '评价指标表.xlsx'); const methodPath = join(levelRoot, '指标计算方法.docx'); const auto = fetch(autoUrl, autoPath); const method = fetch(methodUrl, methodPath); record.levels[level.key] = { key: level.key, label: level.label, purpose: level.purpose, pageUrl: `https://green.miit.gov.cn/#/greenManu/factory/add?hy=${encodeURIComponent(item.Template)}&hy0=${encodeURIComponent(item.Template)}&shenBaoType=${encodeURIComponent('新申报绿色工厂')}&purpose=${level.purpose}`, autoUrl, methodUrl }; record.attachments[level.key] = { auto: { ...auto, sha256: sha256(autoPath) }, method: { ...method, sha256: sha256(methodPath) } }; }
        record.comparison = { auto: compare(levels.map((level) => ({ level: level.key, ...record.attachments[level.key].auto }))), method: compare(levels.map((level) => ({ level: level.key, ...record.attachments[level.key].method }))) };
        record.status = record.comparison.auto.allEqual && record.comparison.method.allEqual ? 'completed' : 'different'; if (record.status === 'completed') report.completed += 1; else report.failed += 1;
      } catch (error) { record.status = 'failed'; record.error = error instanceof Error ? error.message : String(error); report.failed += 1; }
      record.completedAt = new Date().toISOString(); report.industries.push(record); report.lastCompletedAt = record.completedAt; report.summary = summarize(report.industries, report);
      writeJson(reportPath, report); writeJson(latestPath, report); writeJson(statusPath, report);
      if (index < selected.length - 1) { const next = new Date(Date.now() + intervalMs); report.nextIndustryAt = next.toISOString(); writeJson(reportPath, report); writeJson(latestPath, report); writeJson(statusPath, report); let waited = 0; while (waited < intervalMs) { const chunk = Math.min(15000, intervalMs - waited); sleep(chunk); waited += chunk; writeJson(statusPath, { ...report, nextIndustryAt: next.toISOString(), remainingMs: intervalMs - waited, heartbeatAt: new Date().toISOString() }); } }
    }
    report.status = report.failed === 0 ? 'completed' : 'completed-with-differences'; report.completedAt = new Date().toISOString(); delete report.nextIndustryAt; writeJson(reportPath, report); writeJson(latestPath, report); writeJson(statusPath, report); require('node:child_process').execFileSync(process.execPath, [join(__dirname, 'export_gf_level_matrix.cjs')], { cwd: agentRoot, stdio: 'ignore' }); const csvRows = ['行业,别名,指标表国家级,指标表省级,指标表市级,指标表三级一致,计算方法国家级,计算方法省级,计算方法市级,计算方法三级一致']; for (const item of report.industries) { const a=item.comparison?.auto?.byLevel||{}; const m=item.comparison?.method?.byLevel||{}; const vals=[item.template,item.aliases.join(' / '),a.national,a.provincial,a.municipal,item.comparison?.auto?.allEqual,m.national,m.provincial,m.municipal,item.comparison?.method?.allEqual]; csvRows.push(vals.map(v=>String(v ?? '').replaceAll('"','""')).map(v=>'"'+v+'"').join(',')); } writeFileSync(join(root,'latest-matrix.csv'),csvRows.join('\n')+'\n','utf8'); console.log(JSON.stringify({ status: report.status, runId, completed: report.completed, failed: report.failed, summary: report.summary, reportPath }, null, 2));
  } catch (error) { report.status = 'failed'; report.error = error instanceof Error ? error.message : String(error); report.completedAt = new Date().toISOString(); writeJson(reportPath, report); writeJson(latestPath, report); writeJson(statusPath, report); console.error(JSON.stringify({ status: report.status, error: report.error, reportPath }, null, 2)); process.exitCode = 1; }
}
try { main(); } catch (error) { mkdirSync(root, { recursive: true }); const failure = { task: 'green-factory-industry-level-matrix', status: 'failed', error: error instanceof Error ? error.message : String(error), failedAt: new Date().toISOString() }; writeJson(statusPath, failure); console.error(JSON.stringify(failure, null, 2)); process.exitCode = 1; }



