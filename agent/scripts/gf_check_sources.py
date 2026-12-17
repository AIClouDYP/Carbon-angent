from openpyxl import load_workbook
p=r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\_02_官方来源登记.xlsx"
wb=load_workbook(p,data_only=True); ws=wb["官方来源登记"]
for r in range(5,ws.max_row+1):
    print([ws.cell(r,c).value for c in range(2,15)])
wb.close()