# Zero to Hero — אנגלית מאפס לגיבור 🦸

An interactive game that teaches English to Hebrew speakers. Players start from zero (the ABCs) and work up to fluent conversation ("hero") by **reading, listening, typing and speaking**.

## Play

No build step and no dependencies. Open `index.html` in a browser, or serve the folder:

```bash
npm start        # http://localhost:8080
```

Use Chrome or Edge for speaking exercises (Web Speech API). On other browsers speaking exercises are skipped automatically, and players can turn them off in Settings.

## How it works

- **18 units, 54 lessons.** The path runs from the alphabet through greetings, numbers, colors, family, food, animals, home and verbs, then *to be*, present simple, questions, present continuous, past, future, travel phrases and conversational expressions.
- **3 lessons per unit:** *Learn* (new items with Hebrew-letter pronunciation), *Practice* (the rest of the unit) and *Challenge* (a test with mostly typing and speaking).
- **Exercise types:**
  - intro card with audio (normal and slow 🐢)
  - multiple choice in three directions: English→Hebrew, Hebrew→English, listen→meaning
  - match pairs
  - translate by typing (tolerates small typos and contractions: `don't` = `do not`)
  - dictation
  - sentence building from word tiles
  - speaking through the microphone, scored by similarity
- **Game layer:**
  - 5 hearts per lesson; a wrong answer comes back again at the end of the lesson
  - stars, XP and ranks (Zero → Beginner → Learner → Speaker → Advanced → Fluent → Hero)
  - daily streak
  - a review mode built from the player's mistakes
- Each unit has a short Hebrew grammar tip (💡).
- Progress is saved in `localStorage`.

## Code

| File | Purpose |
|---|---|
| `js/data.js` | Curriculum (units, items, tips) and ranks |
| `js/engine.js` | Pure logic: answer checking, lesson generation, scoring, unlocks, streaks |
| `js/app.js` | UI, text-to-speech, speech recognition, persistence |
| `tests/engine.test.js` | Engine and curriculum tests (`npm test`) |

To add content, add a unit or items in `js/data.js`. The tests check that every lesson still generates valid exercises.
