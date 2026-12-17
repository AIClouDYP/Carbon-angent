from openpyxl import load_workbook
p = r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\_原始文件\C3610_评价指标表_国家级_汽车整车_2026.xlsx"
wb = load_workbook(p, data_only=False)
ws = wb['Sheet1']
print('MERGES')
for rng in ws.merged_cells.ranges:
    print(str(rng), ws.cell(rng.min_row,rng.min_col).value)
print('ROWS 20-49')
for r in range(20, 50):
    vals=[]
    for c in range(1,14):
        v=ws.cell(r,c).value
        if v is not None:
            vals.append(f"{ws.cell(r,c).coordinate}={v!r}")
    if vals:
        print(' | '.join(vals))
wb.close()