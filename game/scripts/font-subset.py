"""Run from game/ with fonttools and brotli. Rebuild offline display type."""
import json
import os
import re
import subprocess
from io import BytesIO
from pathlib import Path
from urllib.parse import quote

from fontTools.ttLib import TTFont
from fontTools.merge import Merger
from tempfile import TemporaryDirectory


def fetch(url):
    return subprocess.check_output(["curl.exe" if os.name=="nt" else "curl", "-fsSL", "--retry", "2", "--max-time", "30", url])


def words(obj):
    if isinstance(obj, str):
        yield obj
    elif isinstance(obj, dict):
        for child in obj.values():
            yield from words(child)
    elif isinstance(obj, list):
        for child in obj:
            yield from words(child)


used = set(chr(code) for code in range(32, 127))
for path in Path("src/i18n/locales").glob("*.json"):
    used.update("".join(words(json.loads(path.read_text("utf-8")))))
chars = "".join(sorted(used))
with TemporaryDirectory() as temp:
    parts=[]
    for i in range(0,len(chars),300):
        url="https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@700&text="+quote(chars[i:i+300],safe="")
        css=fetch(url).decode()
        link=re.search(r"url\((https://fonts\.gstatic\.com/[^)]+)\)",css)[1]
        font=TTFont(BytesIO(fetch(link)))
        path=Path(temp)/f"{i}.ttf"
        font.flavor=None
        font.save(path)
        parts.append(str(path))
    result=Merger().merge(parts)
    missing=used-set(map(chr,result.getBestCmap()))
    print("System fallback:",ascii("".join(sorted(missing))))
    if any("\u4e00"<=ch<="\u9fff" for ch in missing):
        raise ValueError("Missing CJK glyph")
    result.flavor="woff2"
    result.save("public/fonts/temple-serif.woff2")
