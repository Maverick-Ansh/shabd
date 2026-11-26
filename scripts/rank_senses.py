"""Step 2 of the data build: better meanings.

WordNet 3.0 often lacks the modern business sense of a word ("stakeholder" only has the betting sense),
so this step takes every sense from Wiktionary (kaikki.org wiktextract, CC BY-SA), drops obsolete / rare /
slang senses, and ranks the rest by how well each matches the word's real example sentences
(mean cosine similarity of all-MiniLM-L6-v2 embeddings). The sense people actually use today wins.
Also adds IPA pronunciation and fills missing Hindi meanings from Wiktionary translations.

usage: python -I scripts/rank_senses.py <kaikki_dir> <data_dir>
"""
import glob, json, os, re, sys, time
import numpy as np

sys.stdout.reconfigure(encoding='utf-8')
KDIR, DATA = sys.argv[1], sys.argv[2]
t0 = time.time()

POS = {'noun': 'noun', 'verb': 'verb', 'adj': 'adjective', 'adv': 'adverb'}
SKIP = {'obsolete', 'archaic', 'dated', 'rare', 'historical', 'dialectal', 'slang', 'vulgar', 'offensive',
        'derogatory', 'nonstandard', 'misspelling', 'uncommon', 'humorous', 'pejorative', 'slur', 'ethnic',
        'form-of', 'alt-of', 'abbreviation', 'initialism', 'acronym', 'plural', 'no-gloss', 'Internet',
        'euphemistic', 'poetic', 'nautical', 'heraldry'}
BAD_GLOSS = re.compile(r'^(alternative|obsolete|archaic|plural|simple past|present participle|past participle|'
                       r'third-person|comparative|superlative|misspelling|abbreviation|initialism|eye dialect)', re.I)

def wiktionary(word):
    p = os.path.join(KDIR, word + '.jsonl')
    if not os.path.exists(p) or os.path.getsize(p) == 0:
        return [], '', []
    senses, ipa_us, ipa_any, hi = [], '', '', []
    for line in open(p, encoding='utf-8'):
        e = json.loads(line)
        if e.get('word', '').lower() != word or e.get('pos') not in POS:
            continue
        for snd in e.get('sounds', []):
            ipa = snd.get('ipa')
            if not ipa:
                continue
            tags = ' '.join(snd.get('tags', []))
            if not ipa_us and ('General-American' in tags or 'US' in tags):
                ipa_us = ipa
            ipa_any = ipa_any or ipa
        for t in e.get('translations', []):
            if t.get('code') == 'hi' and t.get('word') and len(t['word'].split()) <= 3 and t['word'] not in hi:
                hi.append(t['word'])
        for s in e.get('senses', []):
            tags = set(s.get('tags', []))
            if tags & SKIP or 'form_of' in s or 'alt_of' in s or not s.get('glosses'):
                continue
            g = s['glosses'][-1].strip()
            if BAD_GLOSS.match(g) or len(g) < 8 or len(g) > 240:
                continue
            ex = [x.get('text', '') for x in s.get('examples', [])
                  if x.get('type') != 'quotation' and 15 < len(x.get('text', '')) < 140]
            d = {'p': POS[e['pos']], 't': g[0].upper() + g[1:]}
            if ex:
                d['x'] = ex[0].strip()
            if all(d['t'] != o['t'] for o in senses):
                senses.append(d)
            if len(senses) >= 12:
                break
    return senses, ipa_us or ipa_any, hi

from sentence_transformers import SentenceTransformer  # noqa: E402
model = SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2', device='cpu')

shards = {p: json.load(open(p, encoding='utf-8')) for p in sorted(glob.glob(os.path.join(DATA, 'w', '*.json')))}
jobs = []  # (entry, candidate senses)
stats = {'wiktionary': 0, 'wordnet_only': 0, 'ipa': 0, 'hindi_filled': 0, 'first_sense_changed': 0}
for shard in shards.values():
    for w, e in shard.items():
        senses, ipa, hi = wiktionary(w)
        if senses:
            stats['wiktionary'] += 1
        else:
            senses = e['d']
            stats['wordnet_only'] += 1
        if ipa:
            e['ipa'] = ipa
            stats['ipa'] += 1
        if not e['h'] and hi:
            e['h'] = hi[:3]
            stats['hindi_filled'] += 1
        jobs.append((e, senses))

# embed everything in one pass: "word: gloss" for senses, raw text for sentences
texts, spans = [], []
for e, senses in jobs:
    a = len(texts)
    texts += [f"{e['w']}: {d['t']}" for d in senses]
    b = len(texts)
    texts += e['s']
    spans.append((a, b, len(texts)))
print(f'embedding {len(texts)} texts…', flush=True)
emb = model.encode(texts, batch_size=128, normalize_embeddings=True, show_progress_bar=False)
print(f'embedded in {time.time() - t0:.0f}s', flush=True)

for (e, senses), (a, b, c) in zip(jobs, spans):
    S, X = emb[a:b], emb[b:c]
    sims = S @ X.T                                  # senses x sentences
    k = min(3, sims.shape[1])
    fit = np.sort(sims, axis=1)[:, -k:].mean(axis=1)  # how well the sense matches its best sentences
    score = fit - 0.012 * np.arange(len(senses))       # small prior for dictionary order
    order = np.argsort(-score)
    chosen, per_pos = [], {}
    for i in order:
        d = senses[i]
        if per_pos.get(d['p'], 0) >= 2:
            continue
        if any(float(S[i] @ S[j]) > 0.88 for j in chosen):
            continue
        if chosen and score[i] < score[chosen[0]] - 0.25:
            break
        chosen.append(i)
        per_pos[d['p']] = per_pos.get(d['p'], 0) + 1
        if len(chosen) == 3:
            break
    new = [senses[i] for i in chosen]
    if new[0]['t'] != e['d'][0]['t']:
        stats['first_sense_changed'] += 1
    e['d'] = new
    poses = []
    for d in new:
        if d['p'] not in poses:
            poses.append(d['p'])
    e['p'] = poses

for p, shard in shards.items():
    json.dump(shard, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
ip = os.path.join(DATA, 'index.json')
index = json.load(open(ip, encoding='utf-8'))
flat = {w: e for shard in shards.values() for w, e in shard.items()}
for r in index['words']:
    e = flat[r[0]]
    r[1], r[2], r[3] = e['p'][0], e['d'][0]['t'], (e['h'] or [''])[0]
json.dump(index, open(ip, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(stats, f'done in {time.time() - t0:.0f}s')
for w in ['stakeholder', 'leverage', 'bandwidth', 'pitch', 'candid', 'deliverable', 'scale', 'brief']:
    if w in flat:
        print(f'  {w} /{flat[w].get("ipa", "")}/: ' + ' | '.join(f"{d['p']}: {d['t']}" for d in flat[w]['d']))
