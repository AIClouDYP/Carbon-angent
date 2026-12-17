import fs from "node:fs/promises";
import { FileBlob, SpreadsheetFile } from "@oai/artifact-tool";
const base = "E:\\Work_pro\\projects\\零碳园区_智能体\\98输出材料\\06绿色工厂\\行业细则\\C3610_机械行业_汽车整车";
const file = await FileBlob.load(`${base}\\C3610_机械行业_汽车整车_规则底稿.xlsx`);
const wb = await SpreadsheetFile.importXlsx(file);
for (const name of ["封面", "行业范围与产品", "企业基本信息", "基本要求", "评价指标", "真实性承诺", "国家省市差异", "待确认事项"]) {
  const png = await wb.render({ sheetName: name, autoCrop: "all", scale: 1, format: "png" });
  await fs.writeFile(`${base}\\preview_${name}.png`, new Uint8Array(await png.arrayBuffer()));
  console.log(name);
}