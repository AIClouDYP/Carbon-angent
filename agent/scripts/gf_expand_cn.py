import json
from openpyxl import load_workbook
p = r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\_原始文件\C3610_评价指标表_国家级_汽车整车_2026.xlsx"
wb=load_workbook(p,data_only=True)
ws=wb['Sheet1']
def val(r,c):
    cell=ws.cell(r,c)
    for rng in ws.merged_cells.ranges:
        if cell.coordinate in rng:
            return ws.cell(rng.min_row,rng.min_col).value
    return cell.value
rows=[]
for r in range(4,50):
    d=val(r,4)
    e=val(r,5)
    if not d: continue
    rows.append([r,val(r,1),val(r,2),val(r,3),d,e,val(r,7),val(r,8),val(r,9),val(r,10),val(r,11),val(r,12)])
out=r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\_原始文件\official_indicator_expanded_cn.json"
json.dump(rows,open(out,'w',encoding='utf-8'),ensure_ascii=False,indent=2)
print('rows',len(rows))