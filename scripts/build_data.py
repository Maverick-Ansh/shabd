"""Build Shabd's word data from open datasets (nothing here is hand-written content).

Sources (downloaded into a separate raw/ folder, never into the repo):
  word lists  : BSL 1.20, TSL 1.2, NAWL 1.2 (Browne & Culligan, CC BY-SA 4.0, cleaned copies from
                xqdd/highlight-new-words), GregMat 960 / Magoosh 1000 / Barron's 333 / Vocabulary.com
                Top 1000 (via Xatta-Trone/gre-words-collection)
  definitions : Princeton WordNet 3.0 (via nltk)
  sentences   : Tatoeba English sentences (CC BY 2.0 FR) + Leipzig Corpora Collection eng_news_2023_1M
  Hindi       : bdrillard/english-hindi-dictionary (CSV)
  inflections : ECDICT lemma map (MIT, via xqdd/highlight-new-words)
  basic filter: CEFR-J Wordlist 1.5 A1/A2 (Tono, TUFS; via xqdd/highlight-new-words)

usage: python -I scripts/build_data.py <raw_dir> <out_dir>
"""
import bz2, collections, csv, glob, heapq, json, os, random, re, sys, time

sys.stdout.reconfigure(encoding='utf-8')
RAW, OUT = sys.argv[1], sys.argv[2]
random.seed(7)
t0 = time.time()

from nltk.corpus import wordnet as wn  # noqa: E402

# ---------------------------------------------------------------- word lists
def read_list(name):
    p = os.path.join(RAW, name)
    if name.endswith('.json'):
        return json.load(open(p, encoding='utf-8'))['words']
    out = []
    for line in open(p, encoding='utf-8-sig'):
        w = line.strip().lstrip('﻿').split(',')[0].strip().strip('"').lower()
        if w:
            out.append(w)
    return out

LISTS = [
    dict(id='business', name='Business English', icon='briefcase',
         blurb='The core words of business: money, markets, deals, management.',
         src='Business Service List (BSL) 1.20 by Browne & Culligan, CC BY-SA 4.0',
         files=['xqdd_bsl.json']),
    dict(id='workplace', name='Workplace English', icon='building',
         blurb='Words you meet every day at the office: meetings, email, HR, travel.',
         src='TOEIC Service List (TSL) 1.2 by Browne & Culligan, CC BY-SA 4.0',
         files=['xqdd_tsl.json']),
    dict(id='power', name='Power Words', icon='bolt',
         blurb='Precise, high-impact words that make you sound sharp and articulate.',
         src="GregMat 960, Magoosh 1000 and Barron's 333 GRE lists (via Xatta-Trone/gre-words-collection)",
         files=['gre_gregmat960.csv', 'gre_magoosh1000.csv', 'gre_barrons333.csv']),
    dict(id='academic', name='Reports & Analysis', icon='chart',
         blurb='Words for reports, research, data and formal writing.',
         src='New Academic Word List (NAWL) 1.2 by Browne, Culligan & Phillips, CC BY-SA 4.0',
         files=['xqdd_nawl.json']),
    dict(id='essential', name='Essential 1000', icon='star',
         blurb='The 1000 words educated speakers use most that learners often miss.',
         src='Vocabulary.com Top 1000 (via Xatta-Trone/gre-words-collection)',
         files=['vocabcom_top1000.csv']),
]
WORD_RE = re.compile(r'^[a-z]+$')
# drop beginner words (CEFR-J A1/A2: apple, airport, birthday...) so every list is worth a professional's time
BASIC = set(read_list('xqdd_cefr-a1.json')) | set(read_list('xqdd_cefr-a2.json'))
membership = collections.defaultdict(list)
nsrc = collections.Counter()  # (list id, word) -> how many source lists agree on it
for L in LISTS:
    seen = []
    for f in L['files']:
        for w in set(read_list(f)):
            nsrc[L['id'], w] += 1
        for w in read_list(f):
            if WORD_RE.match(w) and w not in BASIC and w not in seen:
                seen.append(w)
    L['raw'] = seen
    for w in seen:
        if L['id'] not in membership[w]:
            membership[w].append(L['id'])
targets = set(membership)
print(f'{len(targets)} unique target words', {L["id"]: len(L["raw"]) for L in LISTS})

# ---------------------------------------------------------------- inflections
E = json.load(open(os.path.join(RAW, 'xqdd_lemma.json'), encoding='utf-8'))['e']
def lemma_of(tok):
    v = E.get(tok)
    if v is None:
        return tok
    head = v.split('|')[0]
    return head or tok

# ---------------------------------------------------------------- WordNet
POS = {'n': 'noun', 'v': 'verb', 'a': 'adjective', 's': 'adjective', 'r': 'adverb'}

def clean(s):
    return s.replace('_', ' ').strip()

def wordnet_entry(word):
    items = []
    for i, s in enumerate(wn.synsets(word)):
        lem = next((l for l in s.lemmas() if l.name().lower() == word), None)
        if lem is None:
            continue
        items.append((-lem.count(), i, s, lem))
    items.sort(key=lambda x: (x[0], x[1]))
    senses, per_pos, syn, ant = [], collections.Counter(), [], []
    for _, _, s, lem in items:
        p = POS[s.pos()]
        if per_pos[p] >= 2:
            continue
        per_pos[p] += 1
        ex = next((e for e in s.examples() if re.search(r'\b' + re.escape(word[:max(4, len(word) - 2)]), e.lower())), None)
        d = {'p': p, 't': s.definition().strip()}
        if ex:
            d['x'] = ex.strip()
        senses.append(d)
        for l in s.lemmas():
            n = clean(l.name())
            if n.lower() != word and n not in syn:
                syn.append(n)
        for a in lem.antonyms():
            n = clean(a.name())
            if n not in ant:
                ant.append(n)
        if len(senses) == 3:
            break
    return senses, syn[:8], ant[:4]

# ---------------------------------------------------------------- Hindi
HPOS = {'noun': 'noun', 'verb': 'verb', 'adjective': 'adjective', 'adverb': 'adverb'}
H = collections.defaultdict(list)
with open(os.path.join(RAW, 'hindi_bdrillard.csv'), encoding='utf-8') as f:
    for r in csv.DictReader(f):
        e = r['eword'].strip().lower()
        if e in targets:
            H[e].append((r['hword'], HPOS.get(r['egrammar'].strip().lower(), '')))

def hindi_for(word, poses):
    cands = []
    for idx, (h, p) in enumerate(H.get(word, [])):
        for part in re.split(r'[,;/]', h):
            part = re.sub(r'\s+', ' ', part).strip(' .-')
            if not part or re.search(r'[A-Za-z0-9]', part):
                continue
            nwords = len(part.split())
            cands.append((p not in poses, nwords > 3, idx, part))
    cands.sort(key=lambda c: c[:3])
    short = [c for c in cands if not c[1]]
    if not short and cands:  # only long phrases exist: keep the shortest one
        short = [min(cands, key=lambda c: len(c[3]))]
    out = []
    for c in short:
        if c[3] not in out:
            out.append(c[3])
        if len(out) == 3:
            break
    return out

# ---------------------------------------------------------------- sentences
BUSINESS = set(LISTS[0]['raw']) | set(LISTS[1]['raw'])
BLOCK = set('''sex sexual sexually porn fuck fucking shit bitch rape raped naked nude suicide murder murdered
killed kill killing shooting shot stabbed corpse gun guns drunk drug drugs cocaine terror terrorist
terrorists bomb bombing massacre abuse abused penis vagina breast breasts prostitute damn hell god jesus
allah satan racist nazi slave slaves'''.split())
BAD_CHARS = re.compile(r'https?:|www\.|@|#|\||\[|\]|\{|\}|<|>|_|\*|=|\+|~|\^|;|\.\.\.|\s-\s|--|\d{3,}|[A-Z]{3,}')
TOK = re.compile(r"[A-Za-z]+")
K = 48
heaps = collections.defaultdict(list)
freq = collections.Counter()
uid = 0

def norm(s):
    s = s.strip().replace('’', "'").replace('‘', "'").replace('“', '"').replace('”', '"')
    s = s.replace('—', ', ').replace('–', '-')
    return re.sub(r'\s+', ' ', s)

def consider(s, src_bonus):
    global uid
    toks = TOK.findall(s)
    low = [t.lower() for t in toks]
    hits = {}
    for i, (t, l) in enumerate(zip(toks, low)):
        lem = l if l in targets else lemma_of(l)
        if lem in targets:
            freq[lem] += 1
            if i > 0 and t[0].isupper():
                continue  # proper-noun use ("Prime Minister", "Accord")
            hits.setdefault(lem, l)
    if not hits:
        return
    if len(s) < 40 or len(s) > 180 or not s[0].isupper() or s[-1] not in '.!?':
        return
    if BAD_CHARS.search(s) or any(ord(c) > 126 for c in s) or s.count('"') % 2 or s.count('(') != s.count(')'):
        return
    n = len(toks)
    if n < 7 or n > 30 or BLOCK.intersection(low):
        return
    caps = sum(1 for t in toks[1:] if t[0].isupper())
    biz = min(3, sum(1 for l in set(low) if l in BUSINESS))
    score = (src_bonus - abs(n - 15) * 0.07 - caps * 0.3 - bool(re.search(r'\d', s)) * 0.4
             - ('"' in s) * 0.4 - (' said' in s or ' says' in s) * 0.35 - s.count(',') * 0.08
             + biz * 0.12 + random.random() * 0.25)
    for lem, form in hits.items():
        uid += 1
        item = (score, uid, s, form)
        h = heaps[lem]
        if len(h) < K:
            heapq.heappush(h, item)
        elif item > h[0]:
            heapq.heapreplace(h, item)

def tatoeba():
    with bz2.open(os.path.join(RAW, 'tatoeba_eng.tsv.bz2'), 'rt', encoding='utf-8') as f:
        for line in f:
            parts = line.rstrip('\n').split('\t')
            if len(parts) == 3:
                yield norm(parts[2])

def leipzig():
    for p in glob.glob(os.path.join(RAW, 'leipzig', '**', '*sentences.txt'), recursive=True):
        with open(p, encoding='utf-8') as f:
            for line in f:
                parts = line.rstrip('\n').split('\t', 1)
                if len(parts) == 2:
                    yield norm(parts[1])

n_sent = 0
for gen, bonus in ((tatoeba(), 0.2), (leipzig(), 0.0)):
    for s in gen:
        n_sent += 1
        consider(s, bonus)
print(f'scanned {n_sent} sentences in {time.time() - t0:.0f}s')

def pick_sentences(word):
    cands = sorted(heaps.get(word, []), reverse=True)
    chosen, sets, forms = [], [], collections.Counter()
    # first pass: at most 2 sentences per word form (shows -s/-ed/-ing usage); second pass: fill up
    for cap in (2, 6):
        for score, _, s, form in cands:
            if len(chosen) == 6:
                return chosen
            if forms[form] >= cap or any(s == c for c, _ in chosen):
                continue
            ts = set(t.lower() for t in TOK.findall(s))
            if any(len(ts & o) / len(ts | o) > 0.45 for o in sets):
                continue
            chosen.append((s, form))
            sets.append(ts)
            forms[form] += 1
    return chosen

# ---------------------------------------------------------------- assemble
os.makedirs(os.path.join(OUT, 'w'), exist_ok=True)
words, shards, short = {}, collections.defaultdict(dict), collections.Counter()
for w in sorted(targets):
    senses, syn, ant = wordnet_entry(w)
    if not senses:
        short['no_wordnet'] += 1
        continue
    chosen = pick_sentences(w)
    if len(chosen) < 3:
        short['lt3_sentences'] += 1
        continue
    if len(chosen) < 5:
        short['lt5_sentences'] += 1
    poses = []
    for d in senses:
        if d['p'] not in poses:
            poses.append(d['p'])
    hi = hindi_for(w, set(poses))
    if not hi:
        short['no_hindi'] += 1
    forms = sorted({f for _, f in chosen} | {w})
    entry = {'w': w, 'p': poses, 'd': senses, 'h': hi, 's': [s for s, _ in chosen],
             'f': forms, 'syn': syn, 'ant': ant, 'l': membership[w]}
    words[w] = entry
    shards[w[0]][w] = entry

kept = set(words)
rank = {w: i for i, (w, _) in enumerate(sorted(((w, freq[w]) for w in kept), key=lambda x: -x[1]))}
lists_out = []
for L in LISTS:
    ws = [w for w in L['raw'] if w in kept]
    # words most source lists agree on first (core GRE words before odd second meanings like "fell"),
    # then most frequent first = most useful first
    ws.sort(key=lambda w: (-nsrc[L['id'], w], rank[w]))
    lists_out.append({k: L[k] for k in ('id', 'name', 'icon', 'blurb', 'src')} | {'words': ws})
index = {
    'v': time.strftime('%Y%m%d'),
    'lists': lists_out,
    # compact rows for search/browse/quiz: word, pos, first definition, first Hindi, frequency rank
    'words': [[w, words[w]['p'][0], words[w]['d'][0]['t'], (words[w]['h'] or [''])[0], rank[w]] for w in sorted(kept)],
}
json.dump(index, open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
for letter, d in shards.items():
    json.dump(d, open(os.path.join(OUT, 'w', f'{letter}.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

dist = collections.Counter(len(e['s']) for e in words.values())
print(f'kept {len(kept)} / {len(targets)} words; dropped/short: {dict(short)}')
print('sentences per word:', dict(sorted(dist.items())))
print({L['id']: len(L['words']) for L in lists_out})
print(f'done in {time.time() - t0:.0f}s')
