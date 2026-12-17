import json
from openpyxl import load_workbook
p = r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\_原始文件\C3610_评价指标表_国家级_汽车整车_2026.xlsx"
wb = load_workbook(p, data_only=True)
ws = wb['Sheet1']

def merged_value(cell):
    for rng in ws.merged_cells.ranges:
        if cell.coordinate in rng:
            return ws.cell(rng.min_row, rng.min_col).value
    return cell.value

# Forward-fill major fields by row and keep product-category row expansion.
records=[]
for r in range(4, 50):
    a = merged_value(ws.cell(r,1))
    b = merged_value(ws.cell(r,2))
    c = merged_value(ws.cell(r,3))
    d = merged_value(ws.cell(r,4))
    e = merged_value(ws.cell(r,5))
    g = merged_value(ws.cell(r,7))
    h = merged_value(ws.cell(r,8))
    i = merged_value(ws.cell(r,9))
    j = merged_value(ws.cell(r,10))
    k = merged_value(ws.cell(r,11))
    l = merged_value(ws.cell(r,12))
    if not (d or c or e):
        continue
    records.append({
        'sourceRow': r, 'level1': a, 'serial': b, 'level2': c, 'level3': d,
        'productOrType': e, 'indicatorType': g, 'unit': h, 'calculationOrNote': i,
        'targetOrResult': j, 'evidence': k, 'evidenceRequirements': l
    })
out = r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\_原始文件\official_indicator_expanded.json"
with open(out,'w',encoding='utf-8') as f:
    json.dump(records,f,ensure_ascii=False,indent=2)
print('records',len(records))
print(out)
wb.close()