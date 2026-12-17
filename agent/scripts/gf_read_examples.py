from openpyxl import load_workbook
from pathlib import Path
base=Path(r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\_原始文件")
for f in sorted(base.glob('*示例*.xlsx')):
    wb=load_workbook(f,data_only=True)
    print('FILE',f.name,wb.sheetnames)
    for ws in wb.worksheets:
        print(' SHEET',ws.title,ws.max_row,ws.max_column)
        for r in range(1,min(ws.max_row,12)+1):
            vals=[ws.cell(r,c).value for c in range(1,min(ws.max_column,8)+1)]
            if any(v is not None for v in vals): print('  ',vals)
    wb.close()