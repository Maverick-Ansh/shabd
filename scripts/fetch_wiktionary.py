"""Download Wiktionary entries (kaikki.org wiktextract JSONL, CC BY-SA) for every word in data/index.json.
usage: python -I scripts/fetch_wiktionary.py <index.json> <out_dir>"""
import json, os, sys, time, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
words = [r[0] for r in json.load(open(sys.argv[1], encoding='utf-8'))['words']]
out = sys.argv[2]
os.makedirs(out, exist_ok=True)

def get(w):
    p = os.path.join(out, w + '.jsonl')
    if os.path.exists(p):
        return 'have'
    url = f'https://kaikki.org/dictionary/English/meaning/{w[0]}/{w[:2]}/{urllib.parse.quote(w)}.jsonl'
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'vocab-app-builder/1.0'})
            with urllib.request.urlopen(req, timeout=30) as r:
                data = r.read()
            open(p, 'wb').write(data)
            return 'ok'
        except urllib.error.HTTPError as e:
            if e.code == 404:
                open(p, 'wb').write(b'')
                return '404'
            time.sleep(2 + attempt * 3)
        except Exception:
            time.sleep(2 + attempt * 3)
    return 'fail'

t0 = time.time()
with ThreadPoolExecutor(6) as ex:
    res = list(ex.map(get, words))
from collections import Counter
print(Counter(res), f'{time.time() - t0:.0f}s')
