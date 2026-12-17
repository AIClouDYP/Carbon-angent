import glob, os, sys
from openpyxl import load_workbook
base = r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则"
files = glob.glob(base + r"\*.xlsx") + glob.glob(base + r"\C3610_机械行业_汽车整车\*.xlsx")
for f in files:
    wb = load_workbook(f, data_only=False)
    print(os.path.basename(f), wb.sheetnames)
    for ws in wb.worksheets:
        print(" ", ws.title, ws.max_row, ws.max_column)
        if ws.max_column < 1:
            raise SystemExit("EMPTY SHEET: " + ws.title)
    wb.close()