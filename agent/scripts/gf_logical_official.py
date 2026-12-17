import json
from openpyxl import load_workbook
p = r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\_原始文件\C3610_评价指标表_国家级_汽车整车_2026.xlsx"
wb = load_workbook(p, data_only=True)
ws = wb['Sheet1']
# collapse product rows into one logical indicator row where the official table uses a product-category block
out=[]
serial=None
for r in range(4,50):
    val = lambda c: (lambda cell: next((ws.cell(rng.min_row,rng.min_col).value for rng in ws.merged_cells.ranges if cell.coordinate in rng), cell.value))(ws.cell(r,c))
    b=val(2)
    if b is not None: serial=b
    level1=val(1); level2=val(3); level3=val(4); product=val(5); typ=val(7); unit=val(8); req=val(12)
    if not level3: continue
    if out and out[-1]['serial']==serial and out[-1]['level3']==level3:
        if product and product not in out[-1]['productCategories']:
            out[-1]['productCategories'].append(product)
        if typ and not out[-1]['indicatorType']: out[-1]['indicatorType']=typ
        if unit and not out[-1]['unit']: out[-1]['unit']=unit
        if req and not out[-1]['evidenceRequirements']: out[-1]['evidenceRequirements']=req
    else:
        out.append({'serial':serial,'level1':level1,'level2':level2,'level3':level3,'productCategories':[product] if product else [],'indicatorType':typ,'unit':unit,'evidenceRequirements':req,'sourceRows':[r]})
    out[-1]['sourceRows'].append(r)
print('logical indicators',len(out))
for x in out:
    print(x['serial'],x['level1'],'/',x['level2'],'/',x['level3'],'| products:',x['productCategories'],'| type:',x['indicatorType'],'| unit:',x['unit'])
path=r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\_原始文件\official_indicator_logical.json"
with open(path,'w',encoding='utf-8') as f: json.dump(out,f,ensure_ascii=False,indent=2)
wb.close()