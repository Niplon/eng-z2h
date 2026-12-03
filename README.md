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

- **18 units, 75 short lessons** (at most 12 steps each). Each unit opens with a Hebrew grammar tip, introduces 3–4 new items per lesson, and ends with a challenge. The path runs from the alphabet through everyday vocabulary to *to be*, tenses, questions, travel phrases and conversational expressions.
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
- **Progress:** XP, ranks, stars, daily streak, words known, accuracy per skill, and a review of mistakes. Each item's learning state (Leitner box) is tracked for the spaced repetition planned in the roadmap.
- Progress is saved on the device for now. Student accounts and a teacher dashboard are next; see [`ROADMAP.md`](ROADMAP.md).

## Code

| Path | Purpose |
|---|---|
| `content/course.json` | Units (order, title, icon, tip, item ids) and ranks |
| `content/items.json` | All items, one per line, with stable ids (`unit.slug`) |
| `js/engine.js` | Pure logic: content loading, answer checking, lesson generation, item state, unlocks, save migration |
| `js/app.js` | UI, English and Hebrew text-to-speech, speech recognition and recording, persistence |
| `sw.js`, `manifest.webmanifest`, `icons/` | Installable app and offline cache (bump `VERSION` in `sw.js` on each release) |
| `tests/engine.test.js` | Engine and content tests (`npm test`) |

To add content, add items to `content/items.json` and reference their ids from a unit in `content/course.json`. Never change an existing id: students' progress is stored by id. The tests check that every id resolves and every lesson still builds.
