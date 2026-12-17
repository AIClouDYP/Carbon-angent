from openpyxl import load_workbook
import json
p = r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\_原始文件\C3610_评价指标表_国家级_汽车整车_2026.xlsx"
out = r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\_原始文件\official_indicator_rows.json"
wb = load_workbook(p, data_only=False)
ws = wb['Sheet1']
rows=[]
for r in range(4, 50):
    row={"excel_row":r}
    for c in range(1,14):
        cell=ws.cell(r,c)
        if cell.value is not None:
            row[cell.coordinate]=cell.value
    rows.append(row)
with open(out,'w',encoding='utf-8') as f:
    json.dump(rows,f,ensure_ascii=False,indent=2)
print(out)
wb.close()