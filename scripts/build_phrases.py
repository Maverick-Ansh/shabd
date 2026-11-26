"""Step 3 of the data build: spoken phrases and phrasal verbs.

Candidates: members of Wiktionary's "English idioms", "English phrases", "English phrasal verbs" and
"en:Business" categories (MediaWiki API). Each candidate is searched in the same 3M real sentences
(Tatoeba conversation + Leipzig news 2023); the ones people actually say most often are kept and ranked by
frequency. Meanings come from Wiktionary (kaikki.org), ranked against the found sentences like the words.

usage: python -I scripts/build_phrases.py <raw_dir> <data_dir>
"""
import bz2, collections, glob, heapq, json, os, random, re, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np

sys.stdout.reconfigure(encoding='utf-8')
RAW, DATA = sys.argv[1], sys.argv[2]
random.seed(11)
t0 = time.time()
UA = {'User-Agent': 'vocab-app-builder/1.0'}

def http(url, tries=6):
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404 or attempt == tries - 1:
                raise
            wait = int(e.headers.get('Retry-After') or 0) or 5 * (attempt + 1)
            time.sleep(min(wait, 60))

# ---------------------------------------------------------------- 1. candidates from Wiktionary categories
CATS = {'English idioms': 'idiom', 'English phrases': 'phrase', 'English phrasal verbs': 'phrasal', 'en:Business': 'business'}
cat_path = os.path.join(RAW, 'wikt_categories.json')
if not os.path.exists(cat_path):
    members = {}
    for cat in CATS:
        cont, n = '', 0
        while True:
            q = {'action': 'query', 'list': 'categorymembers', 'cmtitle': 'Category:' + cat, 'cmlimit': '500',
                 'cmnamespace': '0', 'format': 'json'}
            if cont:
                q['cmcontinue'] = cont
            d = json.loads(http('https://en.wiktionary.org/w/api.php?' + urllib.parse.urlencode(q)))
            for m in d['query']['categorymembers']:
                members.setdefault(m['title'], []).append(cat)
                n += 1
            cont = d.get('continue', {}).get('cmcontinue')
            if not cont:
                break
            time.sleep(1.5)
        print(cat, n, flush=True)
    json.dump(members, open(cat_path, 'w', encoding='utf-8'))
members = json.load(open(cat_path, encoding='utf-8'))

A1 = set(json.load(open(os.path.join(RAW, 'xqdd_cefr-a1.json'), encoding='utf-8'))['words'])
PH_RE = re.compile(r"^[a-z][a-z' -]*[a-z]$")
cands = {}
for title, cats in members.items():
    toks = title.split()
    if not (2 <= len(toks) <= 6) or not PH_RE.match(title) or '--' in title:
        continue
    if any(t in ('sb', 'sth', 'sbd', 'smb') for t in toks):
        continue
    kind = 'phrasal' if 'English phrasal verbs' in cats else 'phrase'
    if kind == 'phrase' and len(toks) <= 2 and all(t in A1 for t in toks) and 'English idioms' not in cats:
        continue  # "thank you", "right now": beginner phrases
    cands[title] = kind
# quality filter: no wildcard phrases, no plain verb+preposition pairs, no all-beginner-word phrases
PREP = {'to', 'at', 'for', 'about', 'in', 'like', 'with', 'of', 'from', 'into', 'by', 'as', 'on'}
KEEP_ON = {'go on', 'carry on', 'move on', 'hold on', 'catch on', 'take on', 'focus on', 'rely on', 'count on', 'build on', 'follow on', 'touch on', 'work on', 'pass on', 'turn on', 'log on', 'sign on', 'weigh in', 'chip in', 'step in', 'fill in', 'kick in', 'cash in', 'opt in', 'factor in', 'phase in', 'lock in', 'set in', 'cave in', 'deal with', 'cope with', 'comply with', 'agree with', 'stick to', 'adhere to', 'amount to', 'account for', 'allow for', 'opt for', 'call for', 'stand for', 'dispose of', 'consist of', 'approve of', 'look into', 'run into', 'tap into', 'buy into', 'opt out'}
def keep(ph, kind):
    t = ph.split()
    if any(x in ('someone', 'somebody', 'something', "someone's", "something's") for x in t):
        return False
    if t[0] in ('be', 'have', 'to', 'you', 'this', 'do', 'what', 'that', 'it', "one's", 'i', 'we', 'he', 'she', 'they'):
        return False
    if kind == 'phrasal':
        return not (len(t) == 2 and t[1] in PREP and ph not in KEEP_ON)
    return not (len(t) <= 3 and all(x in A1 for x in t))
cands = {ph: k for ph, k in cands.items() if keep(ph, k)}
print(len(cands), 'candidate phrases', collections.Counter(cands.values()), flush=True)

# ---------------------------------------------------------------- 2. match patterns (inflect the first word, fill placeholders)
E = json.load(open(os.path.join(RAW, 'xqdd_lemma.json'), encoding='utf-8'))['e']
forms_of = collections.defaultdict(set)
for form, v in E.items():
    head = v.split('|')[0]
    if head:
        forms_of[head].add(form)
def lemma_of(t):
    v = E.get(t)
    return (v.split('|')[0] or t) if v is not None else t

POSS = r"(?:my|your|his|her|its|our|their|one's)"
SELF = r"(?:myself|yourself|himself|herself|itself|ourselves|yourselves|themselves|oneself)"
WILD = r"(?:[A-Za-z']+(?: [A-Za-z']+){0,2})"
HOLDERS = {"one's": POSS, 'oneself': SELF, 'someone': WILD, 'somebody': WILD, 'something': WILD, "someone's": POSS}
STOP = set('a an the of to in on at for up out off down over away back and or but with by from as is be it'.split())
patterns, by_key, need = {}, collections.defaultdict(list), {}
for ph in cands:
    toks = ph.split()
    parts = []
    for i, t in enumerate(toks):
        if t in HOLDERS:
            parts.append(HOLDERS[t])
        elif i == 0:
            parts.append('(?:' + '|'.join(re.escape(f) for f in sorted(forms_of.get(t, set()) | {t}, key=len, reverse=True)) + ')')
        else:
            parts.append(re.escape(t))
    if all(t in HOLDERS for t in toks[1:]) and len(toks) == 2:
        continue  # "do something": too vague to search
    patterns[ph] = re.compile(r"(?<![A-Za-z'])" + r'\s+'.join(parts) + r"(?![A-Za-z'])", re.I)
    real = [t for t in toks if t not in HOLDERS]
    key = max(real, key=lambda t: (t not in STOP, len(t)))
    by_key[key].append(ph)
    # cheap pre-check before any regex: every fixed word must be in the sentence (first word as a lemma)
    need[ph] = frozenset({toks[0]} if toks[0] not in HOLDERS else set()) | frozenset(
        x.lower() for t in toks[1:] if t not in HOLDERS for x in re.findall(r"[A-Za-z]+", t))

# ---------------------------------------------------------------- 3. scan the real sentences
BLOCK = set('''sex sexual porn fuck fucking shit bitch rape raped naked nude suicide murder murdered killed kill killing
shooting shot stabbed corpse gun guns drunk drug drugs cocaine terror terrorist bomb massacre abuse abused penis
vagina breast prostitute damn hell racist nazi slave'''.split())
BAD_CHARS = re.compile(r'https?:|www\.|@|#|\||\[|\]|\{|\}|<|>|_|\*|=|\+|~|\^|;|\.\.\.|\s-\s|--|\d{3,}|[A-Z]{3,}')
TOK = re.compile(r"[A-Za-z]+")
hits, heaps = collections.Counter(), collections.defaultdict(list)
uid = 0

def norm(s):
    s = s.strip().replace('’', "'").replace('‘', "'").replace('“', '"').replace('”', '"')
    return re.sub(r'\s+', ' ', s.replace('—', ', ').replace('–', '-'))

def sentences():
    with bz2.open(os.path.join(RAW, 'tatoeba_eng.tsv.bz2'), 'rt', encoding='utf-8') as f:
        for line in f:
            p = line.rstrip('\n').split('\t')
            if len(p) == 3:
                yield norm(p[2]), 0.3   # conversational: preferred for "phrases people speak"
    for path in glob.glob(os.path.join(RAW, 'leipzig', '**', '*sentences.txt'), recursive=True):
        with open(path, encoding='utf-8') as f:
            for line in f:
                p = line.rstrip('\n').split('\t', 1)
                if len(p) == 2:
                    yield norm(p[1]), 0.0

for s, bonus in sentences():
    toks = TOK.findall(s)
    low = [t.lower() for t in toks]
    keys = set(low) | {lemma_of(t) for t in low}
    found = []
    for k in keys:
        for ph in by_key.get(k, ()):
            if not need[ph] <= keys:
                continue
            m = patterns[ph].search(s)
            if m:
                found.append((ph, m.group(0)))
    if not found:
        continue
    ok = (40 <= len(s) <= 180 and s[0].isupper() and s[-1] in '.!?' and not BAD_CHARS.search(s)
          and all(ord(c) < 127 for c in s) and s.count('"') % 2 == 0 and 6 <= len(toks) <= 28
          and not BLOCK.intersection(low))
    caps = sum(1 for t in toks[1:] if t[0].isupper())
    score = bonus - abs(len(toks) - 13) * 0.06 - caps * 0.3 - ('"' in s) * 0.3 - (' said' in s) * 0.3 + random.random() * 0.25
    for ph, surface in found:
        hits[ph] += 1
        if not ok:
            continue
        uid += 1
        item = (score, uid, s, surface)
        h = heaps[ph]
        if len(h) < 30:
            heapq.heappush(h, item)
        elif item > h[0]:
            heapq.heapreplace(h, item)
print(f'scan done in {time.time() - t0:.0f}s; {len(hits)} phrases found at least once', flush=True)

def pick(ph):
    chosen, sets = [], []
    for score, _, s, surface in sorted(heaps.get(ph, []), reverse=True):
        ts = set(t.lower() for t in TOK.findall(s))
        if any(len(ts & o) / len(ts | o) > 0.45 for o in sets):
            continue
        chosen.append((s, surface))
        sets.append(ts)
        if len(chosen) == 6:
            break
    return chosen

ranked = [ph for ph, _ in hits.most_common() if len(heaps.get(ph, [])) >= 4]
LIMIT = {'phrase': 700, 'phrasal': 450}
take = {'phrase': [], 'phrasal': []}
for ph in ranked:
    k = cands[ph]
    if len(take[k]) < LIMIT[k] * 1.3:   # extra room: some will lack a usable meaning
        take[k].append(ph)

# ---------------------------------------------------------------- 4. meanings from Wiktionary
KDIR = os.path.join(RAW, 'kaikki_phrases')
os.makedirs(KDIR, exist_ok=True)
def fetch(ph):
    p = os.path.join(KDIR, ph.replace(' ', '_').replace("'", '~') + '.jsonl')
    if not os.path.exists(p):
        url = f'https://kaikki.org/dictionary/English/meaning/{ph[0]}/{urllib.parse.quote(ph[:2])}/{urllib.parse.quote(ph)}.jsonl'
        try:
            data = http(url)
        except Exception:
            data = b''
        open(p, 'wb').write(data)
    return p
with ThreadPoolExecutor(6) as ex:
    paths = dict(zip(take['phrase'] + take['phrasal'], ex.map(fetch, take['phrase'] + take['phrasal'])))
print(f'meanings fetched in {time.time() - t0:.0f}s', flush=True)

SKIP = {'obsolete', 'archaic', 'dated', 'rare', 'historical', 'dialectal', 'slang', 'vulgar', 'offensive', 'derogatory',
        'nonstandard', 'misspelling', 'uncommon', 'humorous', 'pejorative', 'slur', 'ethnic', 'form-of', 'alt-of',
        'no-gloss', 'euphemistic', 'literally'}
POSN = {'phrase': 'phrase', 'verb': 'verb', 'noun': 'noun', 'adj': 'adjective', 'adv': 'adverb', 'intj': 'interjection',
        'prep_phrase': 'phrase', 'proverb': 'proverb', 'prep': 'preposition', 'conj': 'conjunction'}
H = collections.defaultdict(list)
import csv
with open(os.path.join(RAW, 'hindi_bdrillard.csv'), encoding='utf-8') as f:
    for r in csv.DictReader(f):
        e = re.sub(r'\s+', ' ', r['eword'].strip().lower())
        if ' ' in e:
            H[e].append(re.sub(r'\s+', ' ', r['hword']).strip(' .'))

def senses_of(ph):
    out, hi = [], []
    for line in open(paths[ph], encoding='utf-8'):
        try:
            e = json.loads(line)
        except Exception:
            continue
        if e.get('word', '').lower() != ph:
            continue
        for t in e.get('translations', []):
            if t.get('code') == 'hi' and t.get('word') and len(t['word'].split()) <= 4 and t['word'] not in hi:
                hi.append(t['word'])
        for s in e.get('senses', []):
            if set(s.get('tags', [])) & SKIP or 'form_of' in s or 'alt_of' in s or not s.get('glosses'):
                continue
            g = s['glosses'][-1].strip()
            if len(g) < 6 or len(g) > 220 or re.match(r'^(alternative|obsolete|used other than)', g, re.I):
                continue
            d = {'p': POSN.get(e.get('pos'), 'phrase'), 't': g[0].upper() + g[1:]}
            ex = [x.get('text', '') for x in s.get('examples', []) if x.get('type') != 'quotation' and 15 < len(x.get('text', '')) < 140]
            if ex:
                d['x'] = ex[0]
            if all(d['t'] != o['t'] for o in out):
                out.append(d)
    return out[:10], hi

from sentence_transformers import SentenceTransformer  # noqa: E402
model = SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2', device='cpu')
entries = {}
for kind in ('phrase', 'phrasal'):
    lid = 'phrases' if kind == 'phrase' else 'phrasal'
    for ph in take[kind]:
        if sum(1 for e in entries.values() if e['l'] == [lid]) >= LIMIT[kind]:
            break
        senses, hi = senses_of(ph)
        chosen = pick(ph)
        if not senses or len(chosen) < 4:
            continue
        sents = [s for s, _ in chosen]
        S = model.encode([f'{ph}: {d["t"]}' for d in senses], normalize_embeddings=True)
        X = model.encode(sents, normalize_embeddings=True)
        fit = np.sort(S @ X.T, axis=1)[:, -3:].mean(axis=1) - 0.012 * np.arange(len(senses))
        order = [int(i) for i in np.argsort(-fit)]
        best = [order[0]] + [i for i in order[1:2] if fit[i] > fit[order[0]] - 0.12 and float(S[i] @ S[order[0]]) < 0.88]
        hindi = (H.get(ph, []) + hi)
        hindi = [h for i, h in enumerate(hindi) if h and h not in hindi[:i] and not re.search(r'[A-Za-z]', h)][:3]
        entries[ph] = {'w': ph, 'p': ['phrasal verb' if kind == 'phrasal' else 'phrase'], 'd': [senses[i] for i in best],
                       'h': hindi, 's': sents, 'f': sorted({x for _, x in chosen} | {ph}), 'syn': [], 'ant': [],
                       'l': [lid], 'n': hits[ph]}
print({k: sum(1 for e in entries.values() if e['l'][0] == k) for k in ('phrases', 'phrasal')},
      'with Hindi:', sum(1 for e in entries.values() if e['h']), flush=True)

# ---------------------------------------------------------------- 5. merge into the app data
ip = os.path.join(DATA, 'index.json')
index = json.load(open(ip, encoding='utf-8'))
index['lists'] = [l for l in index['lists'] if l['id'] not in ('phrases', 'phrasal')]
index['words'] = [r for r in index['words'] if ' ' not in r[0]]
index['lists'] += [
    {'id': 'phrases', 'name': 'Spoken Phrases', 'icon': 'chat',
     'blurb': 'Idioms and expressions people really say, most common first.',
     'src': 'Wiktionary categories "English idioms" and "English phrases", ranked by how often they occur in 3M real sentences (Tatoeba + Leipzig news 2023)',
     'words': [p for p in sorted(entries, key=lambda p: -entries[p]['n']) if entries[p]['l'] == ['phrases']]},
    {'id': 'phrasal', 'name': 'Phrasal Verbs', 'icon': 'link',
     'blurb': 'Follow up, reach out, figure out: the verbs of everyday office talk.',
     'src': 'Wiktionary category "English phrasal verbs", ranked by frequency in the same 3M sentences',
     'words': [p for p in sorted(entries, key=lambda p: -entries[p]['n']) if entries[p]['l'] == ['phrasal']]},
]
base = len(index['words'])
for i, p in enumerate(sorted(entries, key=lambda p: -entries[p]['n'])):
    e = entries[p]
    index['words'].append([p, e['p'][0], e['d'][0]['t'], (e['h'] or [''])[0], base + i])
index['words'].sort(key=lambda r: r[0])
json.dump(index, open(ip, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
shards = collections.defaultdict(dict)
for p, e in entries.items():
    e.pop('n')
    shards[p[0]][p] = e
for letter, d in shards.items():
    sp = os.path.join(DATA, 'w', f'{letter}.json')
    cur = {k: v for k, v in json.load(open(sp, encoding='utf-8')).items() if ' ' not in k} if os.path.exists(sp) else {}
    cur.update(d)
    json.dump(cur, open(sp, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(f'done in {time.time() - t0:.0f}s')
for p in index['lists'][-2]['words'][:25] + index['lists'][-1]['words'][:15]:
    print(f'  {p}: {entries[p]["d"][0]["t"][:80]} | {entries[p]["h"][:2]}')
