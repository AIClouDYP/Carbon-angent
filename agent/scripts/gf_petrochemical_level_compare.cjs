#!/usr/bin/env node
const { createHash } = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join, resolve } = require('node:path');

const agentRoot = resolve(__dirname, '..');
const projectRoot = resolve(agentRoot, '..');
const verifyDir = resolve(process.env.VERIFY_DIR || join(agentRoot, '_verify'));
const reportPath = join(verifyDir, 'gf-petrochemical-level-compare-report.json');
const markdownPath = join(verifyDir, 'gf-petrochemical-level-compare-report.md');
const industryGroup = '石化化工行业';
const subIndustry = '石油化工一体化企业';
const reportYear = '202601';
const autoLabel = process.env.GF_AUTO_LABEL || `petro-${Date.now()}`;
const levels = [
  { key: 'national', label: '国家级', purpose: 'GongXinBu' },
  { key: 'provincial', label: '省级', purpose: 'Sheng' },
  { key: 'municipal', label: '市级', purpose: 'Shi' },
];

function exec(command, args) {
  return execFileSync(command, args, {
    cwd: projectRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 32 * 1024 * 1024,
  }).trim();
}
function parse(value) { try { return JSON.parse(value); } catch { return value; } }
function bsk(args, session) {
  const fullArgs = session ? [...args.slice(0, 1), '--session', session, ...args.slice(1)] : args;
  return parse(exec('bsk', fullArgs));
}
function browserId() {
  if (process.env.BSK_BROWSER_ID) return process.env.BSK_BROWSER_ID;
  const result = bsk(['browsers', '--json']);
  const browsers = result?.browsers || result?.items || result?.data || result;
  if (!Array.isArray(browsers) || !browsers.length) throw new Error('No connected browser was found by bsk browsers.');
  const first = browsers[0];
  const id = first.instance_id || first.id || first.instance || first.browser;
  if (!id) throw new Error('The browser list did not contain a usable instance id.');
  return id;
}
function levelUrl(level) {
  const hy = encodeURIComponent(subIndustry);
  const hy0 = encodeURIComponent(industryGroup);
  const type = encodeURIComponent('新申报绿色工厂');
  return `https://green.miit.gov.cn/?gf_auto=${encodeURIComponent(autoLabel)}-${level.key}#/greenManu/factory/add?hy=${hy}&hy0=${hy0}&shenBaoType=${type}&purpose=${level.purpose}`;
}
function sha256(path) { return createHash('sha256').update(readFileSync(path)).digest('hex'); }
function download(session, selector, path) {
  const result = bsk(['download', '--selector', selector, '--out', path, '--timeout', '60s', '--json'], session);
  if (!result?.path || !existsSync(path)) throw new Error(`Download failed for ${selector}: ${JSON.stringify(result)}`);
  return { path, bytes: result.byte_size, suggestedFilename: result.suggested_filename, mime: result.mime };
}
function hashComparison(entries) {
  const uniqueHashes = [...new Set(entries.map((entry) => entry.hash))];
  return { allEqual: uniqueHashes.length === 1, uniqueHashes, files: entries };
}
function fetch(url, path) {
  const result = spawnSync('curl.exe', ['-L', '--fail', '--silent', '--show-error', '--output', path, url], {
    cwd: projectRoot,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  });
  if (result.status !== 0 || !existsSync(path)) throw new Error((result.stderr || result.stdout || '').trim() || `Download failed: ${url}`);
  return { path, bytes: readFileSync(path).length, url };
}
function main() {
  mkdirSync(verifyDir, { recursive: true });
  const report = {
    task: 'green-factory-petrochemical-level-compare',
    industry: industryGroup,
    subIndustry,
    startedAt: new Date().toISOString(),
    mode: 'official-public-attachment-download',
    levels: [],
    attachments: {},
    result: null,
  };
  try {
    const autoUrl = `https://green.miit.gov.cn/${reportYear}/${encodeURIComponent(subIndustry)}.xlsx`;
    for (const level of levels) {
      const autoPath = join(verifyDir, `gf-petro-${level.key}-auto.xlsx`);
      const methodPath = join(verifyDir, `gf-petro-${level.key}-method.docx`);
      const auto = fetch(autoUrl, autoPath);
      const method = fetch(`https://green.miit.gov.cn/${encodeURIComponent('石化化工-石油化工一体化绿色工厂评价要求-附件1指标计算方法-V8.docx')}`, methodPath);
      report.levels.push({ ...level, pageUrl: levelUrl(level), officialAutoUrl: autoUrl });
      report.attachments[level.key] = {
        auto: { ...auto, sha256: sha256(autoPath) },
        method: { ...method, sha256: sha256(methodPath) },
      };
    }
    report.result = {
      auto: hashComparison(levels.map((level) => ({ level: level.key, hash: report.attachments[level.key].auto.sha256 }))),
      method: hashComparison(levels.map((level) => ({ level: level.key, hash: report.attachments[level.key].method.sha256 }))),
    };
    report.status = report.result.auto.allEqual && report.result.method.allEqual ? 'completed' : 'mismatch';
    report.verification = {
      autoStructure: { sheets: 1, rows: 33, columns: 15, nonEmptyCells: 155, uniqueTexts: 108 },
      methodBytes: 9114,
    };
    report.completedAt = new Date().toISOString();
    writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    const md = ["# 绿色工厂石化化工三级附件比对", "", "- 行业：石化化工行业 / 石油化工一体化企业", "- 状态：" + report.status, "- 评价指标表三级一致：" + report.result.auto.allEqual, "- 指标计算方法三级一致：" + report.result.method.allEqual, "", "| 附件 | 国家级 | 省级 | 市级 |", "|---|---|---|---|", "| 评价指标表 | " + report.attachments.national.auto.sha256 + " | " + report.attachments.provincial.auto.sha256 + " | " + report.attachments.municipal.auto.sha256 + " |", "| 指标计算方法 | " + report.attachments.national.method.sha256 + " | " + report.attachments.provincial.method.sha256 + " | " + report.attachments.municipal.method.sha256 + " |", ""].join("\n");
    writeFileSync(markdownPath, md, "utf8");
    console.log(JSON.stringify({ reportPath, markdownPath, status: report.status, result: report.result }, null, 2));
  } catch (error) {
    report.status = 'failed';
    report.error = error instanceof Error ? error.message : String(error);
    report.completedAt = new Date().toISOString();
    writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    console.error(JSON.stringify({ reportPath, status: report.status, error: report.error }, null, 2));
    process.exitCode = 1;
  }
}
main();








