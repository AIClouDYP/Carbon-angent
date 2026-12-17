from openpyxl import load_workbook
p=r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\C3610_机械行业_汽车整车_规则底稿.xlsx"
wb=load_workbook(p,data_only=True); ws=wb["评价指标"]
missing=[]
for r in range(6,26):
    code=ws.cell(r,2).value
    vals=[ws.cell(r,c).value for c in [10,11,12]]
    if not all(vals): missing.append((code,vals))
print("rows",ws.max_row,"missing",missing)
for r in range(6,26):
    print(ws.cell(r,2).value,ws.cell(r,10).value,ws.cell(r,11).value,ws.cell(r,12).value)
wb.close()