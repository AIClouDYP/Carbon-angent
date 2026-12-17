from docx import Document
p=r"E:\Work_pro\projects\零碳园区_智能体\98输出材料\06绿色工厂\行业细则\C3610_机械行业_汽车整车\_原始文件\C3610_真实性自我声明模板_国家级_汽车整车_2026.docx"
d=Document(p)
for x in [p.text.strip() for p in d.paragraphs if p.text.strip()]: print(x)
print('tables',len(d.tables))
for ti,t in enumerate(d.tables):
    print('TABLE',ti)
    for row in t.rows:
        print(' | '.join(c.text.strip() for c in row.cells))