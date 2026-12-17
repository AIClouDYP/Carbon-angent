import { FileBlob, SpreadsheetFile } from "@oai/artifact-tool";
const base = "E:\\Work_pro\\projects\\零碳园区_智能体\\98输出材料\\06绿色工厂\\行业细则";
const files = [
  "_00_行业总索引.xlsx",
  "_01_国家公共基线.xlsx",
  "_02_官方来源登记.xlsx",
  "C3610_机械行业_汽车整车\\C3610_机械行业_汽车整车_规则底稿.xlsx",
];
for (const rel of files) {
  const file = await FileBlob.load(`${base}\\${rel}`);
  const wb = await SpreadsheetFile.importXlsx(file);
  const info = await wb.inspect({ kind: "sheet", include: "name", maxChars: 3000 });
  console.log(rel, info.ndjson.trim());
}