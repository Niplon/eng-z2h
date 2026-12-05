# Zero to Hero — אנגלית מאפס לגיבור 🦸

An interactive game that teaches English to Hebrew speakers. Players start from zero (the ABCs) and work up to fluent conversation ("hero") by **reading, listening, typing and speaking**.

## Play

Live: https://niplon.github.io/eng-z2h/ — on a phone, use "Add to Home Screen" to install it. It works offline after the first visit.

Locally, the content loads from JSON, so serve the folder rather than opening `index.html` directly:

```bash
npm start                     # http://localhost:8080
# or: python3 -m http.server 8080
```

Speaking exercises use speech recognition where the browser supports it (Chrome, Edge, Android). Elsewhere, including most iPhone browsers, they fall back to **record and compare**: the student records themselves, plays it back next to the model audio, and marks themselves. Speaking never costs points.

## How it works

- **27 units, 120 short lessons** (at most 12 steps each), including a 9-unit phonics track that alternates with the word units. Each unit opens with a Hebrew grammar tip, introduces 3–4 new items per lesson, and ends with a challenge. The path runs from the alphabet and letter sounds (phonics: sounds through keywords and pictures, blending, letter tiles, long vowels, sight words) through everyday vocabulary to *to be*, tenses, questions, travel phrases and conversational expressions.
- **Exercise types:**
  - new-item card with audio (normal and slow 🐢)
  - multiple choice: English→Hebrew, Hebrew→English, listen→meaning, and the English-only listen→pick-what-you-heard
  - match pairs
  - translation typing and dictation (small typos and contractions are accepted)
  - sentence building from word tiles
  - speaking
- **Built for learners with learning difficulties:**
  - Every Hebrew instruction and tip has a 🔈 read-aloud button, plus an "always read aloud" setting.
  - No hearts by default. A wrong answer just comes back once at the end of the lesson.
  - Larger text and extra-spacing options.
- **Optional aids** (Settings): Hebrew-letter pronunciation guide, translation exercises, challenge mode with hearts.
- **Test out (⏩):** any unit can be skipped by passing its challenge (8 of 10).
- **Placement test:** about 10 minutes, adaptive, offered on first launch (and in Settings). It scores letter names, letter sounds, decoding, spelling, vocabulary and listening separately, and lets students skip units they already know. Teachers see the result on the student's page.
- **Progress:** XP, ranks, stars, daily streak, words known, accuracy per skill, and a review of mistakes. Each item's learning state (Leitner box) is tracked for the spaced repetition planned in the roadmap.
- **Classes:** students join with the class code, a name and a 4-digit PIN (no email). Progress syncs to the teacher and works offline. Guests can still play without an account.
- **Teacher dashboard** (`teacher.html`):
  - classes and join links
  - roster with activity, current stage, words known and minutes practised
  - each student's skills and difficulties
  - per-student accommodations the student can't override
  - PIN reset
  - the class's hardest items
  - CSV export

  One-time server setup: [`docs/supabase-setup.md`](docs/supabase-setup.md).

## Code

| Path | Purpose |
|---|---|
| `content/course.json` | Units (order, title, icon, tip, item ids) and ranks |
| `content/items.json` | All items, one per line, with stable ids (`unit.slug`) |
| `js/placement.js`, `content/placement.json` | Placement test logic and question banks |
| `js/engine.js` | Pure logic: content loading, answer checking, lesson generation, item state, unlocks, save migration |
| `js/app.js` | UI, English and Hebrew text-to-speech, speech recognition and recording, persistence |
| `js/cloud.js`, `js/config.js` | Student accounts and offline-first sync with Supabase |
| `teacher.html`, `teacher.css`, `js/teacher.js` | Teacher dashboard |
| `supabase/schema.sql`, `supabase/tests/` | Database tables, row-level security, RPCs, and their security tests |
| `vendor/supabase.js` | supabase-js v2 (MIT), bundled so the app works offline |
| `sw.js`, `manifest.webmanifest`, `icons/` | Installable app and offline cache (bump `VERSION` in `sw.js` on each release) |
| `tests/*.test.js` | Engine, content and placement tests (`npm test`) |

To add content, add items to `content/items.json` and reference their ids from a unit in `content/course.json`. Never change an existing id: students' progress is stored by id. The tests check that every id resolves and every lesson still builds.
