import json
from openpyxl import load_workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
import os

book_path = r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\C3610_机械行业_汽车整车_规则底稿.xlsx"
base = os.path.dirname(book_path)
indicators_path = os.path.join(base, "_原始文件", "official_indicator_indicators.json")
flat_path = os.path.join(base, "_原始文件", "official_indicator_flat.json")
indicators = json.load(open(indicators_path, encoding="utf-8"))
flat = json.load(open(flat_path, encoding="utf-8"))

wb = load_workbook(book_path)
ws = wb["评价指标"]
# Clear old two-row data and any stale styles in the table body.
for row in ws.iter_rows(min_row=5, max_row=ws.max_row):
    for cell in row:
        cell.value = None
# Rebuild the 20 logical indicators.
headers = ["指标编码","官方序号","一级指标","二级指标","三级指标","产品类别","指标类型","单位","计算公式","计算变量","引领值","基准值","适用条件","不适用规则","证明材料要求","官方来源","状态","备注"]
start = 5
for col, h in enumerate(headers, 2):
    ws.cell(start, col, h)
for i, item in enumerate(indicators, start + 1):
    vals = [
        f"GF-C3610-{int(item['serial']):02d}-{i-start:02d}",
        item["serial"], item["level1"], item["level2"], item["level3"],
        "；".join(item["products"]), item.get("indicatorType"), item.get("unit"),
        "待从官方指标表确认", "待从官方指标表确认", "待确认", "待确认",
        "待确认", "待确认", item.get("evidenceRequirements"), "SRC-005", "已导入官方原表",
        "按官方合并单元格展开为逻辑指标；原始行见“官方指标明细”",
    ]
    for col, v in enumerate(vals, 2):
        ws.cell(i, col, v)
end = start + len(indicators)
# Add original 46-row detail sheet.
if "官方指标明细" in wb.sheetnames:
    del wb["官方指标明细"]
raw = wb.create_sheet("官方指标明细")
raw_headers = ["原始行","一级指标","官方序号","二级指标","三级指标","产品类别或类型","指标类型","单位","计算或填报说明","指标值","证明材料","证明材料要求"]
for col,h in enumerate(raw_headers,2): raw.cell(5,col,h)
for i,row in enumerate(flat,6):
    vals=[row["sourceRow"],row["level1"],row["serial"],row["level2"],row["level3"],row["productOrType"],row["indicatorType"],row["unit"],row["note"],"",row["evidence"],row["evidenceRequirements"]]
    for col,v in enumerate(vals,2): raw.cell(i,col,v)
# Basic styling helpers.
primary="233B50"; secondary="336B87"; pale="E8EEF7"; muted="6B7280"; text="1F2937"; white="FFFFFF"
thin=Side(style="thin",color="D1D5DB")
for sh in [ws,raw]:
    sh.sheet_view.showGridLines=False
    sh["B2"].font=Font(name="Helvetica Neue",size=14,bold=True,color=primary)
    sh["B3"].font=Font(name="Helvetica Neue",size=10,color=muted)
    sh["B2"].value = "评价指标与计算要求" if sh is ws else "官方评价指标明细"
    sh["B3"].value = "评价指标" if sh is ws else "官方指标明细"
    hdr_row=5
    for col in range(2, 2+len(headers if sh is ws else raw_headers)):
        c=sh.cell(hdr_row,col)
        c.fill=PatternFill("solid",fgColor=primary)
        c.font=Font(name="Helvetica Neue",size=10,bold=True,color=white)
        c.alignment=Alignment(horizontal="center",vertical="center",wrap_text=True)
    sh.row_dimensions[hdr_row].height=36
    sh.freeze_panes="B6"
    sh.column_dimensions["A"].width=2.83
# widths and heights
widths=[20,10,16,20,34,30,14,14,28,28,14,14,22,22,65,14,18,38]
for i,w in enumerate(widths,2): ws.column_dimensions[get_column_letter(i)].width=w
for r in range(6,end+1): ws.row_dimensions[r].height=56
raw_widths=[10,16,10,20,34,30,14,14,30,14,22,65]
for i,w in enumerate(raw_widths,2): raw.column_dimensions[get_column_letter(i)].width=w
for r in range(6,6+len(flat)): raw.row_dimensions[r].height=56
# style bodies
for r in range(6,end+1):
    for c in range(2,2+len(headers)):
        cell=ws.cell(r,c); cell.font=Font(name="Helvetica Neue",size=10,color=text); cell.alignment=Alignment(vertical="center",wrap_text=True)
for r in range(6,6+len(flat)):
    for c in range(2,2+len(raw_headers)):
        cell=raw.cell(r,c); cell.font=Font(name="Helvetica Neue",size=10,color=text); cell.alignment=Alignment(vertical="center",wrap_text=True)
# status list on logical rows
from openpyxl.worksheet.datavalidation import DataValidation
dv=DataValidation(type="list",formula1='"未开始,待收集,待解析,待确认,已确认,不适用"',allow_blank=True)
ws.add_data_validation(dv); dv.add(f"Q6:Q{end}")
# freeze and print
ws.print_area=f"B2:R{end}"
raw.print_area=f"B2:M{5+len(flat)}"
wb.save(book_path)
print("updated",book_path,"logical",len(indicators),"flat",len(flat),"sheets",wb.sheetnames)