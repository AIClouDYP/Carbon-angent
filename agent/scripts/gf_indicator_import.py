import json
from openpyxl import load_workbook
p = r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\_原始文件\C3610_评价指标表_国家级_汽车整车_2026.xlsx"
wb=load_workbook(p,data_only=True); ws=wb['Sheet1']
def val(r,c):
    cell=ws.cell(r,c)
    for rng in ws.merged_cells.ranges:
        if cell.coordinate in rng: return ws.cell(rng.min_row,rng.min_col).value
    return cell.value
logical=[]
for r in range(4,50):
    if not val(r,4): continue
    logical.append({'sourceRow':r,'level1':val(r,1),'serial':val(r,2),'level2':val(r,3),'level3':val(r,4),'productOrType':val(r,5),'indicatorType':val(r,7),'unit':val(r,8),'note':val(r,9),'evidence':val(r,11),'evidenceRequirements':val(r,12)})
# Collapse exact same serial/level2/level3 into a logical indicator; preserve product-category values.
out=[]
for row in logical:
    key=(row['serial'],row['level2'],row['level3'])
    if out and out[-1]['_key']==key:
        if row['productOrType'] and row['productOrType'] not in out[-1]['products']:
            out[-1]['products'].append(row['productOrType'])
        if row['indicatorType'] and not out[-1]['indicatorType']: out[-1]['indicatorType']=row['indicatorType']
        if row['unit'] and not out[-1]['unit']: out[-1]['unit']=row['unit']
        if row['evidenceRequirements'] and not out[-1]['evidenceRequirements']: out[-1]['evidenceRequirements']=row['evidenceRequirements']
        out[-1]['sourceRows'].append(row['sourceRow'])
    else:
        out.append({'_key':key,'serial':row['serial'],'level1':row['level1'],'level2':row['level2'],'level3':row['level3'],'products':[row['productOrType']] if row['productOrType'] else [],'indicatorType':row['indicatorType'],'unit':row['unit'],'evidenceRequirements':row['evidenceRequirements'],'sourceRows':[row['sourceRow']]})
for x in out: x.pop('_key',None)
base=r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\_原始文件"
json.dump(logical,open(base+r"\official_indicator_flat.json",'w',encoding='utf-8'),ensure_ascii=False,indent=2)
json.dump(out,open(base+r"\official_indicator_indicators.json",'w',encoding='utf-8'),ensure_ascii=False,indent=2)
print('flat',len(logical),'indicators',len(out))
wb.close()