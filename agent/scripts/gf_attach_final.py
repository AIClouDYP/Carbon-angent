from openpyxl import load_workbook
p=r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\C3610_机械行业_汽车整车_规则底稿.xlsx"
wb=load_workbook(p,data_only=True)
ws=wb["附件清单"]
print(ws.max_row,ws.max_column)
for r in range(6,ws.max_row+1):
    print(r,[ws.cell(r,c).value for c in range(2,9)])
wb.close()