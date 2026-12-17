import fs from "node:fs/promises";
import path from "node:path";
import { SpreadsheetFile, Workbook } from "@oai/artifact-tool";

const root = "E:\\Work_pro\\projects\\零碳园区_智能体\\98输出材料\\06绿色工厂\\行业细则";
const industry = path.join(root, "C3610_机械行业_汽车整车");
const raw = path.join(industry, "_原始文件");
const font = "Helvetica Neue";
const color = { primary: "#233B50", secondary: "#336B87", pale: "#E8EEF7", text: "#1F2937", muted: "#6B7280", line: "#D1D5DB", warn: "#FFF7E6" };
const statuses = ["未开始", "待收集", "待解析", "待确认", "已确认", "不适用"];

function create(name) {
  const workbook = Workbook.create();
  return { workbook, sheet: workbook.worksheets.add(name) };
}
function title(sheet, heading, tab, last) {
  sheet.showGridLines = false;
  sheet.getRange("A1").format.columnWidth = 2.83203125;
  sheet.getRange("B2").values = [[heading]];
  sheet.getRange("B3").values = [[tab]];
  sheet.getRange("B2").format.font = { name: font, size: 14, bold: true, color: color.primary };
  sheet.getRange("B3").format.font = { name: font, size: 10, color: color.muted };
  sheet.getRange(`B2:${last}2`).format.borders = { bottom: { style: "thin", color: color.secondary } };
}
function table(sheet, start, headers, rows, widths, height = 36) {
  const last = String.fromCharCode(66 + headers.length - 1);
  const header = `B${start}:${last}${start}`;
  sheet.getRange(header).values = [headers];
  sheet.getRange(header).format = { fill: color.primary, font: { name: font, size: 10, bold: true, color: "#FFFFFF" }, horizontalAlignment: "center", verticalAlignment: "center", wrapText: true };
  sheet.getRange(header).format.rowHeight = 32;
  if (rows.length) {
    const body = `B${start + 1}:${last}${start + rows.length}`;
    sheet.getRange(body).values = rows;
    sheet.getRange(body).format = { font: { name: font, size: 10, color: color.text }, verticalAlignment: "center", wrapText: true };
    sheet.getRange(body).format.rowHeight = height;
  }
  widths.forEach((width, index) => sheet.getRangeByIndexes(0, index + 1, 1, 1).format.columnWidth = width);
  return `${last}${start + rows.length}`;
}
function validate(sheet, range) {
  sheet.getRange(range).dataValidation = { rule: { type: "list", values: statuses } };
}
function sourceRows() {
  return [
    ["SRC-001", "工业节能与绿色发展管理平台 · 绿色工厂（梯度培育）", "工业和信息化部", "2026-12-14", "国家级/省级/市级", "以账号可见范围为准", "通用", "2026", "https://green.miit.gov.cn/#/greenManu/factory", "已查看入口", "待确认", "官方申报入口；需保存四表原始文件"],
    ["SRC-002", "机械行业 / 汽车整车 · 行业范围说明", "工业和信息化部", "2026-12-14", "国家级/省级", "不涉及", "机械行业 / 汽车整车", "2026", "https://green.miit.gov.cn/#/greenManu/factory", "已解析", "已确认", "M1、M2、M3、N1、N2、N3；行业代码 C3610"],
    ["SRC-003", "企业基本信息表", "工业和信息化部", "待获取", "国家级", "不涉及", "机械行业 / 汽车整车", "2026", "待保存官方原始文件", "未开始", "待确认", "需下载官方原始表"],
    ["SRC-004", "基本要求表", "工业和信息化部", "待获取", "国家级", "不涉及", "机械行业 / 汽车整车", "2026", "待保存官方原始文件", "未开始", "待确认", "需确认层级与地区差异"],
    ["SRC-005", "评价指标表", "工业和信息化部", "待获取", "国家级", "不涉及", "机械行业 / 汽车整车", "2026", "待保存官方原始文件", "未开始", "待确认", "需保留产品类别与单位"],
    ["SRC-006", "真实性承诺模板", "工业和信息化部", "待获取", "国家级", "不涉及", "机械行业 / 汽车整车", "2026", "待保存官方原始文件", "未开始", "待确认", "需确认签署与盖章要求"],
    ["SRC-007", "绿色工厂指标计算过程表及其附件模板", "工业和信息化部", "待获取", "国家级", "不涉及", "通用", "2026", "待保存官方原始文件", "未开始", "待确认", "公共附件模板"],
    ["SRC-008", "可再生能源电力消费核算清单模板", "工业和信息化部", "待获取", "国家级", "不涉及", "通用", "2026", "待保存官方原始文件", "未开始", "待确认", "公共附件模板"]
  ];
}
function sourceSheet(sheet, name) {
  title(sheet, "官方来源登记", name, "M");
  table(sheet, 5, ["来源编号", "文件或页面名称", "发布机关", "发布或获取日期", "申报层级", "申报地区", "行业", "评价年度", "官方链接或本地路径", "解析状态", "核对状态", "备注"], sourceRows(), [12, 42, 24, 18, 18, 20, 28, 12, 52, 14, 14, 44], 38);
  validate(sheet, "K6:K13");
  sheet.freezePanes.freezeRows(5);
}
async function save(workbook, file) {
  workbook.recalculate();
  const output = await SpreadsheetFile.exportXlsx(workbook);
  await output.save(file);
}
async function dirs() {
  await fs.mkdir(root, { recursive: true });
  await fs.mkdir(industry, { recursive: true });
  await fs.mkdir(raw, { recursive: true });
}
function indexBook() {
  const { workbook, sheet } = create("行业索引");
  title(sheet, "绿色工厂行业规则索引", "行业索引", "M");
  sheet.getRange("B5").values = [["目录规范"]];
  sheet.getRange("B5").format.font = { name: font, size: 10, bold: true, color: color.primary };
  sheet.getRange("C5:M5").merge();
  sheet.getRange("C5").values = [["行业代码_一级行业_细分行业；行业代码采用 GB/T 4754 小类四位代码。"]];
  sheet.getRange("C5").format.font = { name: font, size: 10, italic: true, color: color.muted };
  table(sheet, 7, ["行业代码", "一级行业", "细分行业", "适用范围", "产品类别", "国家规则", "省级规则", "市级规则", "规则底稿", "负责人", "最近更新", "备注"], [["C3610", "机械行业", "汽车整车", "汽车整车制造企业；M1、M2、M3、N1、N2、N3 类车辆", "M1/M2/M3/N1/N2/N3", "待收集", "待确认", "待确认", "C3610_机械行业_汽车整车_规则底稿.xlsx", "", "2026-12-14", "首个样板行业；规则尚未完整定稿"]], [12, 16, 18, 46, 24, 14, 14, 14, 38, 12, 14, 40], 36);
  ["G8", "H8", "I8"].forEach(a => { sheet.getRange(a).dataValidation = { rule: { type: "list", values: ["未开始", "待收集", "待解析", "待确认", "已确认", "沿用上级", "不适用"] } }; });
  sheet.freezePanes.freezeRows(7);
  return workbook;
}
function baselineBook() {
  const { workbook, sheet } = create("国家公共基线");
  title(sheet, "绿色工厂国家公共规则基线", "国家公共基线", "K");
  let row = 5;
  const sections = [
    ["企业基本信息字段", [["字段编码", "字段名称", "字段类型", "是否必填", "适用行业", "适用层级", "数据来源", "官方来源", "状态", "备注"], ["BASE-001", "工厂名称", "文本", "是", "全部", "国家基础", "自主：组织资源库；代理：外部营业执照", "待关联官方文件", "待确认", "须与营业执照一致"], ["BASE-002", "统一社会信用代码", "文本", "是", "全部", "国家基础", "自主：组织资源库；代理：外部营业执照", "待关联官方文件", "待确认", ""], ["BASE-003", "通讯地址", "文本", "是", "全部", "国家基础", "自主：组织资源库；代理：外部材料或人工录入", "待关联官方文件", "待确认", ""], ["BASE-004", "企业性质", "枚举", "是", "全部", "国家基础", "自主：组织资源库；代理：外部材料或人工录入", "待关联官方文件", "待确认", ""], ["BASE-005", "企业规模", "枚举", "是", "全部", "国家基础", "自主：组织资源库；代理：外部材料或人工录入", "待关联官方文件", "待确认", ""]]],
    ["基本要求", [["要求编码", "要求名称", "官方原文", "判定方式", "证明材料", "文件格式", "是否必需", "官方来源", "状态", "备注"], ["BR-LEGAL-001", "依法设立及近三年无重大事故", "待从官方基本要求表原样录入", "是/否 + 材料核查", "待关联官方基本要求表", "待确认", "是", "待关联官方文件", "待解析", ""], ["BR-MGMT-001", "绿色制造管理职责", "待从官方基本要求表原样录入", "材料核查", "待关联官方基本要求表", "待确认", "是", "待关联官方文件", "待解析", ""], ["BR-PLAN-001", "绿色低碳发展中长期规划及年度目标", "待从官方基本要求表原样录入", "材料核查", "待关联官方基本要求表", "待确认", "是", "待关联官方文件", "待解析", ""], ["BR-COMMIT-001", "真实性承诺", "待从官方承诺模板原样录入", "签署盖章文件核查", "真实性承诺函", "PDF", "是", "待关联官方文件", "待解析", "由被评价企业签署"]]]
  ];
  for (const [name, data] of sections) {
    sheet.getRange(`B${row}:K${row}`).merge();
    sheet.getRange(`B${row}`).values = [[name]];
    sheet.getRange(`B${row}:K${row}`).format = { fill: color.pale, font: { name: font, size: 10, bold: true, color: color.primary } };
    row += 1;
    const headers = data[0];
    const rows = data.slice(1);
    const last = table(sheet, row, headers, rows, [16, 32, 52, 20, 36, 16, 12, 34, 14, 36], 32);
    validate(sheet, `J${row + 1}:J${row + rows.length}`);
    row = Number(last.replace(/[A-Z]/g, "")) + 2;
  }
  sheet.freezePanes.freezeRows(4);
  return workbook;
}
function sourceBook() {
  const { workbook, sheet } = create("官方来源登记");
  sourceSheet(sheet, "官方来源登记");
  return workbook;
}
function industryBook() {
  const workbook = Workbook.create();
  const cover = workbook.worksheets.add("封面");
  title(cover, "C3610 机械行业 汽车整车", "封面", "C");
  cover.getRange("B5:C12").values = [["行业代码", "C3610"], ["一级行业", "机械行业"], ["细分行业", "汽车整车"], ["适用范围", "汽车整车制造企业；M1、M2、M3、N1、N2、N3 类车辆"], ["官方依据", "工业和信息化部绿色工厂申报行业范围说明"], ["整理状态", "国家公共规则待收集；行业规则待核对；地方规则待确认"], ["最近更新", "2026-12-14"], ["使用说明", "本工作簿为规则采集与核对底稿。未标记“已确认”的内容不得作为正式申报规则使用。"]];
  cover.getRange("B5:B12").format.font = { name: font, size: 10, bold: true, color: color.primary };
  cover.getRange("C5:C12").format.font = { name: font, size: 10, color: color.text };
  cover.getRange("C5:C12").format.wrapText = true;
  cover.getRange("C5:C12").format.verticalAlignment = "center";
  cover.getRange("B5:C12").format.rowHeight = 34;
  cover.getRange("C9").format.fill = color.warn;
  cover.getRange("B5:C12").format.borders = { preset: "outside", style: "thin", color: color.secondary };
  cover.getRange("B5:C12").format.borders = { insideHorizontal: { style: "thin", color: color.line } };
  cover.getRange("B5").format.columnWidth = 18;
  cover.getRange("C5").format.columnWidth = 80;
  const sources = workbook.worksheets.add("官方来源");
  sourceSheet(sources, "官方来源");
  const scope = workbook.worksheets.add("行业范围与产品");
  title(scope, "行业范围与产品类别", "行业范围与产品", "K");
  const products = ["M1", "M2", "M3", "N1", "N2", "N3"].map(p => ["C3610", "机械行业", "汽车整车", p, "汽车整车制造企业；本评价要求适用于 M1、M2、M3、N1、N2、N3 类车辆", "产品类别", "待从官方指标表确认", "SRC-002", "待确认", "需关联指标表和产量单位"]);
  table(scope, 5, ["行业代码", "一级行业", "细分行业", "产品类别", "官方适用范围", "指标核算对象", "数据来源", "官方来源", "状态", "备注"], products, [12, 16, 18, 14, 60, 18, 22, 14, 14, 34], 38);
  scope.freezePanes.freezeRows(5);
  const base = workbook.worksheets.add("企业基本信息");
  title(base, "企业基本信息表字段", "企业基本信息", "L");
  const baseRows = [["BASE-001", "工厂名称", "文本", "是", "C3610", "否", "组织资源库", "外部营业执照", "SRC-003", "待确认", "须与营业执照一致"], ["BASE-002", "统一社会信用代码", "文本", "是", "C3610", "否", "组织资源库", "外部营业执照", "SRC-003", "待确认", ""], ["BASE-003", "通讯地址", "文本", "是", "C3610", "否", "组织资源库", "外部材料或人工录入", "SRC-003", "待确认", ""], ["BASE-004", "申报单位资格", "枚举", "是", "C3610", "否", "组织资源库", "外部材料或人工录入", "SRC-003", "待确认", "独立法人/视同法人独立核算单位"], ["BASE-005", "所属行业", "文本", "是", "C3610", "是", "组织资源库", "人工确认", "SRC-002", "已确认", "机械行业"], ["BASE-006", "细分行业", "文本", "是", "C3610", "是", "组织资源库", "人工确认", "SRC-002", "已确认", "汽车整车"], ["BASE-007", "所属国民经济行业分类", "文本", "是", "C3610", "是", "组织资源库", "外部材料或人工录入", "SRC-002", "已确认", "C3610"], ["BASE-008", "主要产品及产品类别", "表格", "是", "C3610", "是", "组织资源库", "外部材料或人工录入", "待关联", "待确认", "需区分 M1/M2/M3/N1/N2/N3"], ["BASE-009", "企业性质", "枚举", "是", "C3610", "否", "组织资源库", "外部材料或人工录入", "SRC-003", "待确认", ""], ["BASE-010", "企业规模", "枚举", "是", "C3610", "否", "组织资源库", "外部材料或人工录入", "SRC-003", "待确认", ""]];
  table(base, 5, ["字段编码", "字段名称", "字段类型", "是否必填", "适用行业", "行业扩展", "自主办理来源", "代理办理来源", "官方来源", "状态", "备注"], baseRows, [14, 30, 12, 12, 14, 14, 22, 28, 14, 14, 44], 38);
  validate(base, "K6:K15");
  base.freezePanes.freezeRows(5);
  const basic = workbook.worksheets.add("基本要求");
  title(basic, "基本要求与证明材料", "基本要求", "L");
  const basicRows = [["BR-LEGAL-001", "依法设立及近三年无重大事故", "待从官方基本要求表原样录入", "是/否 + 材料核查", "待关联", "PDF/图片", "近三年", "是", "SRC-004", "待解析", ""], ["BR-MGMT-001", "绿色制造管理职责", "待从官方基本要求表原样录入", "材料核查", "待关联", "PDF/图片", "待确认", "是", "SRC-004", "待解析", ""], ["BR-PLAN-001", "绿色低碳发展中长期规划及年度目标", "待从官方基本要求表原样录入", "材料核查", "待关联", "PDF/图片", "待确认", "是", "SRC-004", "待解析", ""], ["BR-COMMIT-001", "真实性承诺", "待从官方承诺模板原样录入", "签署盖章文件核查", "真实性承诺函", "PDF", "本次申报", "是", "SRC-006", "待解析", "由被评价企业签署"]];
  table(basic, 5, ["要求编码", "要求名称", "官方原文", "判定方式", "证明材料", "材料格式", "材料有效期", "是否必需", "官方来源", "状态", "备注"], basicRows, [16, 34, 60, 20, 36, 18, 16, 12, 14, 14, 38], 48);
  validate(basic, "K6:K9");
  basic.freezePanes.freezeRows(5);
  const indicators = workbook.worksheets.add("评价指标");
  title(indicators, "评价指标与计算要求", "评价指标", "Q");
  const indicatorRows = [["GF-C3610-001", "能源低碳化", "能源消耗强度", "单位产品综合能耗", "M1", "逆向定量", "待确认", "待从官方指标表录入", "待从官方指标表录入", "待确认", "待确认", "待确认", "待确认", "待关联", "SRC-005", "待解析", "官方页面已显示 M1 类别和 kgce/辆；须以原表为准"], ["GF-C3610-002", "能源低碳化", "碳排放强度", "单位产品碳排放量", "M1", "逆向定量", "待确认", "待从官方指标表录入", "待从官方指标表录入", "待确认", "待确认", "待确认", "待确认", "待关联", "SRC-005", "待解析", "官方页面已显示 M1 类别和 kgCO2/辆；须以原表为准"]];
  table(indicators, 5, ["指标编码", "一级指标", "二级指标", "三级指标", "产品类别", "指标类型", "单位", "计算公式", "计算变量", "引领值", "基准值", "适用条件", "不适用规则", "证明材料", "官方来源", "状态", "备注"], indicatorRows, [18, 16, 18, 24, 14, 14, 14, 28, 28, 14, 14, 22, 22, 26, 14, 14, 50], 56);
  validate(indicators, "P6:P7");
  indicators.freezePanes.freezeRows(5);
  const commitment = workbook.worksheets.add("真实性承诺");
  title(commitment, "真实性承诺模板要求", "真实性承诺", "K");
  table(commitment, 5, ["模板编码", "适用层级", "申报地区", "适用行业", "评价年度", "签署人", "盖章要求", "文件格式", "官方来源", "状态", "备注"], [["COMMIT-C3610", "国家级/省级/市级", "按任务", "C3610", "2026", "待确认", "待确认", "PDF", "SRC-006", "待确认", "由被评价企业签署并盖章；不得由代理机构代签"]], [20, 20, 20, 16, 14, 16, 24, 14, 14, 14, 48], 48);
  validate(commitment, "J6");
  commitment.freezePanes.freezeRows(5);
  const differences = workbook.worksheets.add("国家省市差异");
  title(differences, "国家、省级与市级规则差异", "国家省市差异", "M");
  table(differences, 5, ["基础规则编码", "规则类型", "国家要求", "省级要求", "市级要求", "差异操作", "适用地区", "官方来源", "影响范围", "是否冲突", "确认人", "状态"], [["BR-LEGAL-001", "基本要求", "待从国家表确认", "待确认", "待确认", "人工确认", "按任务", "待关联", "基本要求/材料", "待判断", "", "待确认"]], [18, 16, 30, 30, 30, 18, 20, 20, 24, 14, 14, 14], 42);
  validate(differences, "M6");
  differences.freezePanes.freezeRows(5);
  const issues = workbook.worksheets.add("待确认事项");
  title(issues, "待确认事项", "待确认事项", "K");
  table(issues, 5, ["事项编号", "事项", "影响范围", "当前依据", "需要的确认", "负责人", "截止日期", "优先级", "状态", "备注"], [["ISS-001", "省级/市级基本要求是否与国家级不同", "基本要求、材料包", "官方入口已核实层级选择；未见层级差异表", "对照省级/市级申报表逐项确认", "", "", "高", "待确认", ""], ["ISS-002", "市级是否按地级市进一步细分", "申报地区、规则包", "官方入口只要求选择层级和行业", "确认地方通知与系统规则覆盖状态", "", "", "高", "待确认", ""], ["ISS-003", "汽车整车完整指标清单", "评价指标、计算、材料", "官方页面只展示部分指标", "获取完整评价指标表并录入", "", "", "高", "待确认", ""], ["ISS-004", "真实性承诺签署与盖章要求", "承诺模板、预检", "官方提示需下载模板、填写、盖章、上传PDF", "确认逐页盖章或骑缝章要求", "", "", "中", "待确认", ""]], [12, 40, 28, 48, 44, 14, 14, 12, 14, 38], 42);
  issues.getRange("I6:I9").dataValidation = { rule: { type: "list", values: ["未开始", "待确认", "已确认", "不适用"] } };
  issues.freezePanes.freezeRows(5);
  return workbook;
}
async function main() {
  await dirs();
  await save(indexBook(), path.join(root, "_00_行业总索引.xlsx"));
  await save(baselineBook(), path.join(root, "_01_国家公共基线.xlsx"));
  await save(sourceBook(), path.join(root, "_02_官方来源登记.xlsx"));
  await save(industryBook(), path.join(industry, "C3610_机械行业_汽车整车_规则底稿.xlsx"));
  console.log("COMPLETE");
}
await main();