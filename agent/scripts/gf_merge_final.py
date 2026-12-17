import json
from pathlib import Path
a=json.loads(Path("agent/scripts/gf_indicators.json").read_text(encoding="utf-8"))
e=json.loads(Path("agent/scripts/gf_indicators_extra.json").read_text(encoding="utf-8"))
by={r[0]:r for r in a["rows"]}
for r in e["rows"]: by[r[0]]=r
# order by official serial and original code suffix
a["rows"]=sorted(by.values(),key=lambda r:(int(r[1]),int(r[0].split("-")[-1])))
Path("agent/scripts/gf_indicators_final.json").write_text(json.dumps(a,ensure_ascii=False),encoding="utf-8")
print(len(a["rows"]),[r[0] for r in a["rows"]])