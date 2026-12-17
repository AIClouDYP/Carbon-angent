from openpyxl import load_workbook
from pathlib import Path
from hashlib import sha256
p=Path(r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\C3610_机械行业_汽车整车_规则底稿.xlsx")
wb=load_workbook(p)
ws=wb["附件清单"]
for r in range(6,17):
    path=ws.cell(r,5).value
    if path and Path(path).exists():
        ws.cell(r,6,sha256(Path(path).read_bytes()).hexdigest())
wb.save(p)
print("saved")