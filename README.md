# Bio Final Drill

An adaptive drill app for the BSC 2011 cumulative final (Ch 20–57). It has 385 questions, and your full answer history is kept in a plain text file.

## Run it

```bash
python3 serve.py
```

This opens http://localhost:8000. Every answer is added to `progress.txt` in this folder as you go, so all you have to do is commit it. To use it on your phone over the same Wi-Fi, run `python3 serve.py --lan` and open the address it prints.

No Python? Double-click `index.html` instead. In Chrome or Edge, tap **Connect progress.txt** once and the app saves straight to the file. In Safari or Firefox, use **Download progress.txt** when you're done and replace the copy in this folder.

## Files

| File | What it is |
|---|---|
| `index.html`, `app.js` | The app |
| `questions.js` | The question bank, one object per question. Edit it or add to it freely. |
| `progress.txt` | **Your memory file.** One line per answer, plus your notes and settings |
| `serve.py` | A tiny local server that writes to `progress.txt` (standard library only) |

### progress.txt format

```
2026-12-05T18:09:23.373Z  b22-r01  right  weak
2026-12-05T18:09:34.968Z  b32-x04  miss   mix
@note b31-x04 Ascomycetes = sac fungi; basidiomycetes = club
@skip 57
@endless on
```

The file is append-only, and when a note or `@skip` line repeats, the last one wins. You can edit it by hand. Git diffs show exactly what you studied in each session.

## How it adapts

- **Scores that move as you work.** Each chapter score is based on your last 3 tries at every question you've seen in that chapter, with the newest try counting most. Fixing an old miss raises the score right away. **Readiness** is the average of the chapter scores, weighted by how many questions each chapter has.
- **Live scoreboard during a set.** Each chapter's bar shows where it started this session (dark tick) and where it is now, with a +/− chip after every answer.
- **Endless mode (on by default).** Questions keep coming with no set breaks until you press **Stop** or Esc. Once every question in the drill has come up, they start repeating, but never one of the last few you saw. Turn the switch off on the start screen to go back to sets of 10. Your choice is saved in progress.txt as `@endless on|off`.
- **Picked one question at a time.** The next question is chosen from your scores as they stand after the last answer, so the weakest chapters come up most.
- **Misses come back** three questions later in the same session, up to twice.
- **Easing off.** In Weak chapters, once a chapter is at 80%+ with 3 right in a row, it comes up less often. A test-weak chapter (25, 28, 31, 33, 34, 57) is marked **cleared** at 85%.
- **Notes.** After any question you can write a note to yourself. It appears the next time that question comes up and in the Flagged list.
- **History.** The *Readiness over time* chart has one point per study session. Each chapter has a sparkline and an arrow showing the change since this morning.
