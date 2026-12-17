from pathlib import Path
from hashlib import sha256
from openpyxl import load_workbook
p=Path(r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\C3610_机械行业_汽车整车_规则底稿.xlsx")
wb=load_workbook(p,data_only=True)
print("SIZE",p.stat().st_size)
print("SHA",sha256(p.read_bytes()).hexdigest())
print("SHEETS",len(wb.sheetnames),wb.sheetnames)
for n in ["企业基本信息","基本要求","评价指标","官方指标明细","真实性承诺","附件清单"]:
    ws=wb[n]
    print(n,"rows",ws.max_row,"cols",ws.max_column,"first",ws["B6"].value,"last",ws.cell(ws.max_row,2).value)
wb.close()