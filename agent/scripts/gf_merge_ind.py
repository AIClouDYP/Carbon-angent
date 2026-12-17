import json
from pathlib import Path
a=json.loads(Path("agent/scripts/gf_indicators_1.json").read_text(encoding="utf-8"))
b=json.loads(Path("agent/scripts/gf_indicators_2.json").read_text(encoding="utf-8"))
a["rows"].extend(b["rows"])
Path("agent/scripts/gf_indicators.json").write_text(json.dumps(a,ensure_ascii=False),encoding="utf-8")
print(len(a["rows"]))