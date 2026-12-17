import json
base = r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\_原始文件"
ind = json.load(open(base + r"\official_indicator_logical.json", encoding="utf-8"))
rows=[]
for item in ind:
    rows.append([item["serial"],item["level1"],item["level2"],item["level3"],"；".join(item.get("productCategories") or []),item.get("indicatorType") or "",item.get("unit") or "",item.get("evidenceRequirements") or "",",".join(map(str,item.get("sourceRows") or []))])
json.dump(rows,open(base + r"\official_indicator_matrix.json","w",encoding="utf-8"),ensure_ascii=False,indent=2)
print("logical rows",len(rows))