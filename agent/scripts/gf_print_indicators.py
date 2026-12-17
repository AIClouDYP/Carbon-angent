from openpyxl import load_workbook
from pathlib import Path
p=Path(r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\C3610_机械行业_汽车整车_规则底稿.xlsx")
wb=load_workbook(p,data_only=True)
ws=wb["评价指标"]
for r in range(5,26):
    print(r,[ws.cell(r,c).value for c in [2,3,4,5,6,7,8,16,17]])
wb.close()