from openpyxl import load_workbook
p=r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\C3610_机械行业_汽车整车_规则底稿.xlsx"
wb=load_workbook(p,data_only=True)
for name in ["企业基本信息","基本要求","评价指标","官方指标明细","真实性承诺","附件清单"]:
    ws=wb[name]
    blank=[]
    for r in range(6,ws.max_row+1):
        if all(ws.cell(r,c).value in (None,"") for c in range(2,ws.max_column+1)):
            blank.append(r)
    print(name,"rows",ws.max_row,"blank_rows",blank)
wb.close()