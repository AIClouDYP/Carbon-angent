#!/usr/bin/env node
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const { join, resolve } = require('node:path');
const root = join(resolve(__dirname, '..'), '_verify', 'gf-level-matrix');
const input = join(root, 'latest-matrix.json');
if (!existsSync(input)) throw new Error(`Matrix report not found: ${input}`);
const report = JSON.parse(readFileSync(input, 'utf8'));
const cell = (value) => '"' + String(value ?? '').replaceAll('"', '""') + '"';
const rows = [['行业','别名','指标表国家级','指标表省级','指标表市级','指标表三级一致','计算方法国家级','计算方法省级','计算方法市级','计算方法三级一致','状态']];
for (const item of report.industries) { const a=item.comparison?.auto?.byLevel||{}; const m=item.comparison?.method?.byLevel||{}; rows.push([item.template,item.aliases.join(' / '),a.national,a.provincial,a.municipal,item.comparison?.auto?.allEqual,m.national,m.provincial,m.municipal,item.comparison?.method?.allEqual,item.status]); }
const csvPath=join(root,'latest-matrix.csv'); writeFileSync(csvPath,rows.map(row=>row.map(cell).join(',')).join('\n')+'\n','utf8');
const md=['# 绿色工厂行业国家级、省级、市级三级附件对比矩阵','',`- 运行编号：${report.runId}`,`- 状态：${report.status}`,`- 已处理行业：${report.industries.length} / ${report.totalIndustries}`,`- 已完成且三级一致：${report.summary.completedIndustries}`,`- 三级存在差异：${report.summary.differentIndustries}`,`- 失败：${report.summary.failedIndustries}`,'','| 序号 | 行业 | 指标表三级一致 | 计算方法三级一致 | 状态 |','|---:|---|---|---|---|',...report.industries.map(item=>`| ${item.index} | ${item.template} | ${item.comparison?.auto?.allEqual ?? '未完成'} | ${item.comparison?.method?.allEqual ?? '未完成'} | ${item.status} |`),''].join('\n');
const mdPath=join(root,'latest-matrix.md'); writeFileSync(mdPath,md,'utf8');
console.log(JSON.stringify({input,csvPath,mdPath,processed:report.industries.length,total:report.totalIndustries},null,2));