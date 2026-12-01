# SQL Sheet

SQL trainer. Students' queries run on real PostgreSQL in the browser (PGlite, WebAssembly). Commands: `make`. Overview: `README.md`. Course plan (done, next, open questions): `COURSE_PLAN.md`; update it when lessons or their order change.

## Architecture: PostgreSQL only in the browser

Moved from SQLite (sql.js) to PGlite on 2026-11-05 (commit `90bfb90`), because the course should teach PostgreSQL without running a database server.

- **Engine seam.** Pages reach the database only through `static/pg-engine.js` (`run`, `reset`, `tables`). The planned server-backed engine for concurrency lessons implements these same methods.
- **Shared result format.** `static/pg-core.js` runs in both the browser worker and `scripts/pg_bridge.mjs`, so a student's rows and the expected rows always match in format. Change value conversion only there, then run `make results`.
- **Server has no database.** `/api/check` compares against `course_results.json`, because Python cannot run PGlite and Render has no Node. Students never receive answers; the file is read on the server, and only `previews` and `examples` go to `/course.js`.
- **Lessons page** draws tables and examples from those results and loads no WASM.

## Rules

- After changing a lesson's data, answers, examples or conditions: `make results`, then commit `course_results.json` with `course.py`.
- Task `id`s stay stable when a task is rewritten: saved progress and collaboration use them.
- The PGlite version in `package.json` and `static/pg-worker.js` stays identical.
- Lesson text comes in `en` and `ru`, and describes PostgreSQL behaviour.
- Unless a lesson sets `check: "values"`, the server compares column names too. Name every required column in the task text, and give aggregates an explicit `AS alias` (`total`, `order_count`), so the check stays unambiguous.

## Frontend conventions (`static/index.html`)

- **`serial()`** gives every database action a turn, which keeps databases identical across a collaboration room. Wrap entry points (buttons, shared events) in it. A step already in its turn calls the next step directly and awaits it; going through `serial()` from inside a turn deadlocks.
- **`static/textsel.js`** shares selected text (theory on `/lessons`, the task statement in `#note`). A selection is a list of DOM paths from the page's root plus text offsets, painted in an overlay; the server stores the latest one per user and relays it. It is separate from the Yjs editor cursors in `#sql`. Pages with a new root element must pass it to `createSelectionSharing` and filter by the page descriptor (lesson, task, language).
- **Progress** is `static/progress.js`, which the server puts into `/course.js`: solved task ids per lesson (`sqlt-solved-L<lesson id>`) and the saved solution of each task (`sqlt-code-<task id>`), both in `localStorage`. It holds no server data and is imported by `tests/`; re-render the page after changing either key. The **Reset progress** button on `/lessons` calls `clearLesson`: it drops the lesson's marks and the saved solutions of all its tasks, main and extra, and the page redraws in place.
- **Folded section theory** in `#note` is shared as a `fold` action (`{kind:'fold', id, part, open}`) in the room log. `folds` in the frontend remembers the state by the id of the task that owns the element (the first task of the section for the theory, because every task in a section shows the same text), not by position in the note: the note is rebuilt on every task and language change, and a late joiner gets the actions from the log. A click on `<summary>` inside `#note` is intercepted by the room click handler, like a button.
- **`tableData`** is a copy of all tables, refreshed after each query, so drawing stays synchronous. Read it through `tables()`, `tableInfo()`, `tableOf()`.
- Boolean values in generated SQL use `sqlBool`: a bare `NULL` has no type in PostgreSQL.

## PGlite gotchas

- `statement_timeout` has no effect. `PgEngine` stops a long query by terminating the worker after 20 s, which loses the data, so the caller reseeds (`e.timedOut`).
- `affectedRows` accumulates across a multi-statement `exec`; `runSql` takes the difference.
- `numeric` becomes a JS number: `2.50` shows as `2.5`, and very long values lose precision.
- `rewrite` tasks: the browser computes the condition's values and the server compares them, so a student could fake them, as with ordinary task results.

## Verifying a change

`make test` runs the JavaScript tests in `tests/` on Node's own runner; the one seam is the progress code, imported with a fake `localStorage`. The repo has no tests for the Python side: `make check` checks structure and that results are fresh; `make results` runs all SQL. To exercise the real path, run each task's answer in the browser through `db.run` and POST it to `/api/check`, with answers from `/api/answers/<id>` after a teacher login. All 285 tasks passed this way on 2026-11-05, lessons 4 (aggregates, 30 tasks) and 5 (GROUP BY, 38 tasks) on 2026-11-11, and lesson 6 (JOIN, 35 tasks) on 2026-11-15. `db.run` returns a list of results; send the last one's `columns` and `rows`. Clear `sqlt-*` keys from `localStorage` afterwards.

The reset button was checked in the browser on 2026-12-01 on lesson 6 (30 main and 5 extra tasks): with two main tasks and one extra solved plus four saved solutions, the confirmation named 3 and 4; cancelling changed nothing; confirming removed the lesson's keys and all four solutions, kept another lesson's marks and solution, the free draft and the language, showed "0 of 30", no `✓`, the extra block folded, "Start lesson" and a disabled button. An old numeric mark that no longer matches a task still enabled the button and was removed. With nothing to reset the button stays focusable and reads its hint to a screen reader; Enter does nothing. It also works in Russian.

Text selection sharing (`static/textsel.js`) was checked on 2026-11-15 in two tabs with the same `?room=`: the highlight and its name tag appear, clearing the selection hides it, another lesson/language hides it, a renamed user updates the tag, scrolling and a resize keep the boxes on their words, and a late joiner receives the stored selection. Shared section theory (the `fold` action) was checked the same day in two tabs: opening and closing it in one tab changes the other tab, it stays open when moving between tasks of the same section, and a newcomer receives the fold action from the room log.

## Open as of 2026-11-05

- Pushed to `main`, but the Render deploy is unconfirmed: the site's address is unknown (`sql-sheet.onrender.com` returns 404). Ask the user for it.
- First load from an empty cache and phones are unmeasured (about 15 MB before compression; about 1.2 s to start with the engine cached).
- Concurrency lessons (locks, isolation levels) need several connections, which PGlite lacks. Decision: most lessons stay on PGlite, and those lessons get a separate real PostgreSQL. Not built yet.
- Branch `feat/pglite` is merged and can be deleted.

## Agent skills

### Issue tracker

GitHub issues in `umbralux1/SQLSheet`, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
