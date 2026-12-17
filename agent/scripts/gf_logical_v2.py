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
out=[]
serial=None
for r in range(4,50):
    b=val(r,2)
    if b is not None: serial=b
    d=val(r,4)
    if not d: continue
    key=(serial,val(r,3),d)
    if out and out[-1]['key']==key:
        if val(r,5) and val(r,5) not in out[-1]['products']: out[-1]['products'].append(val(r,5))
        if val(r,7) and not out[-1]['type']: out[-1]['type']=val(r,7)
        if val(r,8) and not out[-1]['unit']: out[-1]['unit']=val(r,8)
        if val(r,12) and not out[-1]['req']: out[-1]['req']=val(r,12)
        out[-1]['rows'].append(r)
    else:
        out.append({'key':key,'serial':serial,'level1':val(r,1),'level2':val(r,3),'level3':d,'products':[val(r,5)] if val(r,5) else [],'type':val(r,7),'unit':val(r,8),'req':val(r,12),'rows':[r]})
path=r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\_原始文件\official_indicator_logical_v2.json"
json.dump(out,open(path,'w',encoding='utf-8'),ensure_ascii=False,indent=2)
print('logical',len(out))
wb.close()