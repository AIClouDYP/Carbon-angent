import glob, os
from openpyxl import load_workbook
base = r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则"
files = glob.glob(base + r"\*.xlsx") + glob.glob(base + r"\C3610_机械行业_汽车整车\*.xlsx")
for f in files:
    wb = load_workbook(f)
    for ws in wb.worksheets:
        errors = []
        for row in ws.iter_rows():
            for cell in row:
                if isinstance(cell.value, str) and cell.value.startswith("="):
                    errors.append(cell.coordinate)
        print(os.path.basename(f), ws.title, "formulas", len(errors))
    wb.close()