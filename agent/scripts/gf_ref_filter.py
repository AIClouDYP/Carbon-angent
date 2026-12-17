from openpyxl import load_workbook
p=r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\_原始文件\C3610_参考标准清单_国家级_汽车整车_2026.xlsx"
wb=load_workbook(p,data_only=True)
for s in wb.sheetnames:
    ws=wb[s]
    print("SHEET",s)
    for r in range(1,ws.max_row+1):
        vals=[ws.cell(r,c).value for c in range(1,6)]
        text=" ".join(str(v) for v in vals if v)
        if any(k in text for k in ["汽车","整车","乘用车","涂装"]):
            print(vals)
wb.close()