# Shabd · शब्द

A calm phone app for building professional English for corporate life: business and workplace words,
sharp "power words", the vocabulary of reports and analysis, and the **spoken phrases and phrasal verbs**
people actually use. The home screen is a full-screen **swipe feed**: one word per screen on a soft,
sunlit background (five scenes, including a night one); swipe up for the next, double-tap to save.

Every word comes with:
- its **meaning** (up to 3 senses with part of speech, picked by how the word is really used today) and IPA pronunciation
- **5 to 6 real example sentences** taken from real text, with the word highlighted and read aloud on tap
- a **2 to 3 word Hindi meaning**
- similar words and opposites

You can **save** words, sort them into your own **labels** ("Client calls", "Emails", "Interview"...),
get **new words every day**, and **practise** with flashcards (spaced repetition), a meaning quiz,
fill-the-blank on real sentences, and Hindi → English.

**Use it:** install the APK from [Releases](../../releases) on Android, or open the web app at
https://maverick-ansh.github.io/shabd/ and choose "Add to Home screen".

## Where the words come from

Nothing in the word data is hand-written. `scripts/build_data.py` assembles it from open datasets:

| What | Source | License |
|---|---|---|
| Business English list | Business Service List (BSL) 1.20, Browne & Culligan | CC BY-SA 4.0 |
| Workplace English list | TOEIC Service List (TSL) 1.2, Browne & Culligan | CC BY-SA 4.0 |
| Reports & Analysis list | New Academic Word List (NAWL) 1.2, Browne, Culligan & Phillips | CC BY-SA 4.0 |
| Power Words list | GregMat 960, Magoosh 1000, Barron's 333 (via Xatta-Trone/gre-words-collection) | as published |
| Essential 1000 list | Vocabulary.com Top 1000 (same collection) | as published |
| Beginner-word filter | CEFR-J Wordlist 1.5, A1 + A2 (Tono, TUFS) | free with attribution |
| Meanings, IPA pronunciation | Wiktionary via kaikki.org (wiktextract), senses ranked against the real sentences with all-MiniLM-L6-v2 | CC BY-SA 4.0 |
| Synonyms, opposites, fallback meanings | Princeton WordNet 3.0 | WordNet license |
| Example sentences | Tatoeba (CC BY 2.0 FR) + Leipzig Corpora Collection, eng_news_2023_1M | see sites |
| Hindi meanings | bdrillard/english-hindi-dictionary | as published |
| Spoken Phrases, Phrasal Verbs | Wiktionary categories (English idioms / phrases / phrasal verbs), ranked by frequency in the same 3M sentences | CC BY-SA 4.0 |
| Word forms (-s, -ed, -ing) | ECDICT lemma map, skywind3000 | MIT |
| Font | Cormorant Garamond (via Fontsource) | OFL 1.1 |

Cleaned BSL/TSL/NAWL/CEFR copies come from xqdd/highlight-new-words.
Sentences are chosen automatically (length, no names or numbers, business context preferred, no near-duplicates),
so occasionally a sentence uses another sense of the word.

## Build

```bash
# 1. data (needs the raw downloads listed at the top of build_data.py, plus `pip install nltk`)
python -I scripts/build_data.py <raw_dir> data                 # lists + sentences + Hindi
python -I scripts/fetch_wiktionary.py data/index.json <raw_dir>/kaikki
python -I scripts/rank_senses.py <raw_dir>/kaikki data          # modern meanings + IPA (pip install sentence-transformers)
python -I scripts/build_phrases.py <raw_dir> data               # spoken phrases + phrasal verbs
npm test                                                         # data integrity

# 2. Android (CI does this on every push; tag vX.Y.Z for a GitHub Release with the APK)
npm ci && npm run android:sync
```

The app is plain HTML/CSS/ES modules (no bundler) wrapped with Capacitor 8.
Saved words, labels and progress stay on the phone (localStorage mirrored to Android Preferences),
with export/import backup in Settings.
