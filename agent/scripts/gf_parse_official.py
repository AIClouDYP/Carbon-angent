from openpyxl import load_workbook
p = r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\_原始文件\C3610_评价指标表_国家级_汽车整车_2026.xlsx"
wb = load_workbook(p, data_only=False)
print("sheets", wb.sheetnames)
for ws in wb.worksheets:
    print("sheet", ws.title, "rows", ws.max_row, "cols", ws.max_column, "merged", len(ws.merged_cells.ranges))
    for r in range(1, min(ws.max_row, 20) + 1):
        vals=[]
        for c in range(1, min(ws.max_column, 12) + 1):
            v=ws.cell(r,c).value
            if v is not None:
                vals.append(f"{ws.cell(r,c).coordinate}={v}")
        if vals:
            print(" | ".join(vals))