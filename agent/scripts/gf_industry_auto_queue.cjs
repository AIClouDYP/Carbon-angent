#!/usr/bin/env node
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { dirname, join, resolve } = require('node:path');

const agentRoot = resolve(__dirname, '..');
const projectRoot = resolve(agentRoot, '..');
const mapPath = join(agentRoot, '_verify', 'green-factory-industry-template-map.json');
const schedulerRoot = join(agentRoot, '_verify', 'gf-auto-scheduler');
function argValue(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}
const intervalMs = process.argv.includes('--no-delay') ? 0 : Number(argValue('--interval-ms', process.env.GF_INTERVAL_MS || 180000));
const limit = Number(argValue('--limit', process.env.GF_LIMIT || 0));
const runId = argValue('--run-id', process.env.GF_RUN_ID || new Date().toISOString().replace(/[:.]/g, '-'));
const runRoot = join(schedulerRoot, 'runs', runId);
const reportPath = join(runRoot, 'report.json');
const latestReportPath = join(schedulerRoot, 'latest-report.json');
const statusPath = join(schedulerRoot, 'status.json');
function sleep(ms) { if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }
function fetch(url, path) {
  const result = spawnSync('curl.exe', ['-L', '--fail', '--silent', '--show-error', '--max-time', '120', '--output', path, url], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  if (result.status !== 0 || !existsSync(path)) throw new Error((result.stderr || result.stdout || '').trim() || `Download failed: ${url}`);
  return { path, bytes: readFileSync(path).length, url };
}
function sha256(path) { return createHash('sha256').update(readFileSync(path)).digest('hex'); }
function writeJson(path, value) { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8'); }
function main() {
  if (!existsSync(mapPath)) throw new Error(`Template map not found: ${mapPath}`);
  const rows = JSON.parse(readFileSync(mapPath, 'utf8'));
  const byTemplate = new Map();
  for (const row of rows) {
    if (!byTemplate.has(row.Template)) byTemplate.set(row.Template, { ...row, aliases: [] });
    if (!byTemplate.get(row.Template).aliases.includes(row.Leaf)) byTemplate.get(row.Template).aliases.push(row.Leaf);
  }
  const industries = [...byTemplate.values()].sort((a, b) => a.Template.localeCompare(b.Template, 'zh-CN'));
  const selected = limit > 0 ? industries.slice(0, limit) : industries;
  mkdirSync(runRoot, { recursive: true });
  const report = { task: 'green-factory-industry-auto-queue', runId, startedAt: new Date().toISOString(), intervalMs, totalIndustries: industries.length, selectedIndustries: selected.length, status: 'running', completed: 0, failed: 0, industries: [] };
  writeJson(statusPath, report); writeJson(reportPath, report);
  try {
    for (let index = 0; index < selected.length; index += 1) {
      const item = selected[index];
      const safeName = item.Template.replace(/[\\/:*?"<>|]/g, '_');
      const industryRoot = join(runRoot, safeName); mkdirSync(industryRoot, { recursive: true });
      const autoPath = join(industryRoot, '评价指标表.xlsx'); const methodPath = join(industryRoot, '指标计算方法.docx');
      const autoUrl = `https://green.miit.gov.cn/202601/${encodeURIComponent(item.Template)}.xlsx`;
      const methodUrl = `https://green.miit.gov.cn/2026/${encodeURIComponent(item.MethodName)}.docx`;
      const record = { index: index + 1, template: item.Template, aliases: item.aliases, autoUrl, methodUrl, startedAt: new Date().toISOString() };
      try {
        const auto = fetch(autoUrl, autoPath); const method = fetch(methodUrl, methodPath);
        record.auto = { ...auto, sha256: sha256(autoPath) }; record.method = { ...method, sha256: sha256(methodPath) };
        record.status = 'completed'; report.completed += 1;
      } catch (error) { record.status = 'failed'; record.error = error instanceof Error ? error.message : String(error); report.failed += 1; }
      record.completedAt = new Date().toISOString(); report.industries.push(record); report.lastCompletedAt = record.completedAt;
      writeJson(reportPath, report); writeJson(latestReportPath, report); writeJson(statusPath, report);
      if (index < selected.length - 1) { const next = new Date(Date.now() + intervalMs); report.nextIndustryAt = next.toISOString(); writeJson(statusPath, report); writeJson(reportPath, report); writeJson(latestReportPath, report); const stepMs = 15000; let waitedMs = 0; while (waitedMs < intervalMs) { const chunkMs = Math.min(stepMs, intervalMs - waitedMs); sleep(chunkMs); waitedMs += chunkMs; writeJson(statusPath, { ...report, nextIndustryAt: next.toISOString(), remainingMs: Math.max(0, intervalMs - waitedMs), heartbeatAt: new Date().toISOString() }); } }
    }
    report.status = report.failed === 0 ? 'completed' : 'completed-with-errors'; report.completedAt = new Date().toISOString(); delete report.nextIndustryAt;
    writeJson(reportPath, report); writeJson(latestReportPath, report); writeJson(statusPath, report);
    console.log(JSON.stringify({ status: report.status, runId, completed: report.completed, failed: report.failed, reportPath }, null, 2));
  } catch (error) { report.status = 'failed'; report.error = error instanceof Error ? error.message : String(error); report.completedAt = new Date().toISOString(); writeJson(reportPath, report); writeJson(latestReportPath, report); writeJson(statusPath, report); console.error(JSON.stringify({ status: report.status, error: report.error, reportPath }, null, 2)); process.exitCode = 1; }
}
try { main(); } catch (error) { mkdirSync(schedulerRoot, { recursive: true }); const failure = { task: 'green-factory-industry-auto-queue', status: 'failed', error: error instanceof Error ? error.message : String(error), failedAt: new Date().toISOString() }; writeJson(statusPath, failure); console.error(JSON.stringify(failure, null, 2)); process.exitCode = 1; }



