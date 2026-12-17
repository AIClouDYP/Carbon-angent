from openpyxl import load_workbook
p = r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\C3610_机械行业_汽车整车_规则底稿.xlsx"
wb=load_workbook(p, data_only=True)
for name in ['评价指标','官方指标明细']:
    ws=wb[name]
    print('SHEET',name,'rows',ws.max_row,'cols',ws.max_column)
    for r in range(5, min(ws.max_row,10)+1):
        print([ws.cell(r,c).value for c in range(2, min(ws.max_column,8)+1)])
wb.close()