# SQL Sheet

**English** · [Русский](#русский)

An SQL trainer that runs real PostgreSQL in the browser ([PGlite](https://pglite.dev), PostgreSQL compiled to WebAssembly) and shows
query results as a spreadsheet: column letters, row numbers, a formula bar,
sum/average/count for the selection, and highlighting of inserted and updated rows.

The interface, lessons and sample database are available in English (default) and
Russian. Switch with the EN / RU buttons in the top right; the choice is remembered.
Switching the language reloads the sample database in that language.

## Commands

Everything is in the `Makefile`; run `make` to see the list.

| Command | What it does |
|---|---|
| `make install` | Create `venv/` and install the dependencies |
| `make run` | Start locally with auto-reload on http://127.0.0.1:8001 (`PORT=8002 make run` for another port) |
| `make run-lan` | Start for other computers on your network and print the address to share |
| `make start` | Start like Render does, without reload |
| `make open` | Open the trainer and the lessons page in the browser |
| `make results` | After changing a lesson: run all its SQL on PostgreSQL and save the expected results to `course_results.json` (needs Node); commit that file |
| `make check` | Check the code and the lessons, that `course_results.json` is up to date, and that answers stay hidden |
| `make test` | Run the JavaScript tests in `tests/` (Node); covers the progress code |
| `make deploy` | Run the checks and tests, refuse if something is not committed, then push to GitHub; Render deploys from there |
| `make deploy-hook` | Ask Render to redeploy right away (`RENDER_DEPLOY_HOOK=<url> make deploy-hook`) |
| `make status` | Show uncommitted files and commits not pushed yet |
| `make clean` | Remove Python caches |

## Run

```bash
source venv/bin/activate
uvicorn main:app --reload            # http://127.0.0.1:8000/
uvicorn main:app --reload --port 8001  # if port 8000 is taken
```

An internet connection is required: the PostgreSQL engine and fonts load from a CDN.

The deployed app needs only Python. Node is used by `make results` and `make test`: the server has no
database and checks a student's result against `course_results.json`, worked out on the same
PGlite version as the browser uses (`package.json` and `static/pg-worker.js` must name the same one).
Pages reach the database only through `static/pg-engine.js`, so a lesson that needs several real
connections can get a server-backed engine with the same methods.

## Structure

- `main.py` — FastAPI app, serves the pages, `/course.js`, `/api/*` and the collaboration socket
- `static/index.html` — the whole trainer (HTML + CSS + JS)
- `static/lessons.html` — the course page: theory, tables and tasks
- `static/progress.js` — how much of each lesson is solved, and the saved solutions, in the browser; the server puts it into `/course.js` and the tests import it
- `static/textsel.js` — shared text selections for collaboration rooms
- Translations (`T`), sample data (`SEED`) and lessons (`LESSONS`) are at the top of the `<script>` in `index.html`

## Lessons

`/lessons` is the course page: two courses, SQL Foundations (14 lessons) and SQL for
Analytics (10 lessons), and for each ready lesson
the theory, its tables, tasks and answers for teachers. **Solve** opens the trainer
with that lesson's database (`/?lesson=1&task=3`); after **Run** the result is
checked against the reference answer. Progress and the text of a solution are saved in the browser.
Next to the progress bar, **Reset progress** clears this lesson's marks and saved solutions
after a confirmation; other lessons, the trainer's free draft and the language stay as they are.

What is ready and what comes next: `COURSE_PLAN.md` (in Russian).

All course content lives in `course.py`. To add a lesson, fill in its
`theory`, `seed`, `tables` and `tasks` (each task needs an `answer` query) and set
`available: true`.

**After any change to a lesson's data, answers, examples or conditions:**

1. Run `make results`. It runs all the course's SQL on PostgreSQL and rewrites
   `course_results.json`. If a query fails, it names the task and does not write the file.
2. Commit `course_results.json` together with `course.py`. The server checks students'
   results against this file, so without it they would be checked against the old answers.

If you forget, `make check` fails with "run `make results`", and so does `make deploy`,
because it runs the check first. Changes to texts alone do not need this.

### Teacher account

Answers are visible only to the teacher: log in at the bottom of a lesson on
`/lessons` with the user **teacher**. The password comes from the
`TEACHER_PASSWORD` environment variable; without it the default is `sql2026`,
so set your own on Render (**Environment → Add variable**). Answers never reach
students' browsers: the trainer sends a student's result to `/api/check` and the
server compares it with the answer.

## Working together

Two or more people work on the same page in real time. Everything is shared:
the query text as it is typed, text cursors and selections, mouse pointers,
selected cells and ranges, running queries, the database itself, the open
sheet, the current lesson, the language, the semicolon mode and whether the
section theory is folded open. Selected text of the task statement is
highlighted for everyone in the colour of the person who selected it.

The Lessons page is shared too: the same room link works on both pages, and
links (**Solve**, **Trainer**, **Lessons**, **All lessons**) take everyone in the
room along. On `/lessons` scrolling, the chosen lesson, the language, mouse
pointers and selected theory/task text are shared: a highlight appears with the
name of whoever made it and disappears when they clear the selection.

1. Start the server so other computers on your network can reach it:
   ```bash
   uvicorn main:app --reload --host 0.0.0.0 --port 8001
   ```
2. Open the page using your computer's network address, not `127.0.0.1`
   (find it with `ipconfig getifaddr en0` on macOS), e.g. `http://192.168.1.20:8001/`.
3. The address bar gets a `?room=…` part. Click **Copy invite link** and send it.
   Everyone with the same link is in the same room.

The server keeps a log of every shared action and sends actions to everyone in
the same order, so all participants end up with identical databases; someone who
joins later replays the log. Rooms are kept in the server's memory and disappear
when the last person leaves or the server restarts.

## Deploy to Render

The repository is ready for [Render](https://render.com): `render.yaml` describes
the service, `requirements.txt` lists the dependencies and `.python-version`
pins Python 3.11.

1. Push the project to GitHub (or GitLab / Bitbucket).
2. In the Render dashboard choose **New → Blueprint** and pick the repository.
   Render reads `render.yaml` and creates the `sql-sheet` web service.
3. Wait for the first deploy, then open `https://<name>.onrender.com`.

Without the Blueprint, create a **Web Service** by hand with:

| Setting | Value |
|---|---|
| Language | Python 3 |
| Build Command | `pip install -r requirements.txt` |
| Start Command | `uvicorn main:app --host 0.0.0.0 --port $PORT` |
| Health Check Path | `/healthz` |

Notes:
- Keep **one instance**. Collaboration rooms live in the server's memory, so two
  instances would split people into different rooms.
- On the **free plan** the service sleeps after 15 minutes without traffic and
  the next visit takes a few seconds to wake it. A restart clears all rooms;
  the database in each browser is unaffected and the page reconnects by itself.

---

## Русский

Тренажёр SQL: запросы выполняются в настоящем PostgreSQL прямо в браузере ([PGlite](https://pglite.dev), PostgreSQL в WebAssembly),
а результат показывается как лист Excel — буквы столбцов, номера строк, строка формул,
сумма/среднее по выделению, подсветка добавленных и изменённых строк.

Интерфейс, уроки и учебная база есть на английском (по умолчанию) и русском.
Язык переключается кнопками EN / RU справа вверху и запоминается.
При смене языка учебная база загружается заново на выбранном языке.

### Запуск

```bash
source venv/bin/activate
uvicorn main:app --reload --port 8001
```

Открой http://127.0.0.1:8001/. Нужен интернет: движок PostgreSQL и шрифты загружаются с CDN.

Развёрнутому приложению нужен только Python. Node нужен для `make results` и `make test`.

### Совместная работа

Несколько человек работают на одной странице в реальном времени. Общее всё:
текст запроса по мере набора, курсоры и выделения в редакторе, указатели мыши,
выделенные клетки и диапазоны, запуск запросов, сама база данных, открытый лист,
текущий урок, язык, режим точки с запятой и раскрыта ли теория секции.
Выделенный текст условия задания подсвечивается у всех участников цветом того,
кто его выделил.

Страница уроков тоже общая: одна ссылка на комнату работает на обеих страницах,
а переходы («Решить», «Тренажёр», «Уроки», «Все уроки») уводят за собой всех
участников. На `/lessons` общие прокрутка, выбранный урок, язык, курсоры мыши и
выделение текста теории или заданий: подсветка появляется у остальных с именем
того, кто выделил, и исчезает, когда выделение снято.

1. Запусти сервер так, чтобы к нему могли подключиться другие компьютеры в сети:
   ```bash
   uvicorn main:app --reload --host 0.0.0.0 --port 8001
   ```
2. Открой страницу по сетевому адресу компьютера, а не `127.0.0.1`
   (на macOS: `ipconfig getifaddr en0`), например `http://192.168.1.20:8001/`.
3. В адресе появится `?room=…`. Нажми **Скопировать ссылку** и отправь её.
   Все, кто открыл одну ссылку, работают в одной комнате.

Сервер ведёт журнал общих действий и раздаёт их всем в одном порядке, поэтому
базы у всех участников одинаковые; кто подключился позже, проигрывает журнал.
Комнаты хранятся в памяти сервера и пропадают, когда все вышли или сервер
перезапустился.

### Развёртывание на Render

1. Залей проект на GitHub.
2. В Render: **New → Blueprint**, выбери репозиторий. Render прочитает `render.yaml`
   и сам создаст сервис.
3. После первого деплоя открой `https://<имя>.onrender.com`.

Держи **один экземпляр** сервиса: комнаты хранятся в памяти. На бесплатном плане
сервис засыпает через 15 минут без посетителей и просыпается за несколько секунд;
при перезапуске комнаты очищаются.

### Уроки

`/lessons` — страница курса: два курса, «Основы SQL» (14 уроков) и «SQL для аналитиков»
(10 уроков), а для готовых уроков теория, таблицы,
задания и ответы для преподавателя. Кнопка **Решить** открывает тренажёр с базой урока
(`/?lesson=1&task=3`), и после **Выполнить** результат сверяется с эталонным ответом.
Прогресс и текст решения хранятся в браузере. Рядом с полосой прогресса кнопка
**Сбросить прогресс** после подтверждения снимает отметки урока и удаляет его сохранённые
решения; другие уроки, свободный черновик тренажёра и язык не меняются.
Весь контент курса — в `course.py`: чтобы добавить урок, заполни `theory`,
`seed`, `tables`, `tasks` (у каждого задания нужен `answer`) и поставь `available: true`.

Что готово и что дальше — в `COURSE_PLAN.md`.

**После любого изменения данных, ответов, примеров или условий урока:**

1. Запусти `make results`. Команда прогонит весь SQL курса на PostgreSQL и перезапишет
   `course_results.json`. Если запрос падает, она назовёт задание и не запишет файл.
2. Закоммить `course_results.json` вместе с `course.py`. Сервер сверяет результаты учеников
   с этим файлом, и без него они будут проверяться по старым ответам.

Если забыть, `make check` упадёт с сообщением «run `make results`», а с ним и `make deploy`,
потому что он сначала запускает проверку. Для правки только текстов это не нужно.

### Преподаватель

Ответы видит только преподаватель: внизу урока на `/lessons` войди под логином
**teacher**. Пароль задаётся переменной окружения `TEACHER_PASSWORD`, по умолчанию
`sql2026`. На Render задай свой пароль: **Environment → Add variable**. Ответы
не попадают в браузер ученика: тренажёр отправляет результат на `/api/check`,
и сервер сам сравнивает его с ответом.

### Команды

Все команды в `Makefile`, список — `make`. Основные: `make install` (окружение и зависимости),
`make run` (запуск на порту 8001), `make run-lan` (запуск для других компьютеров в сети),
`make results` (после изменения урока: прогнать его SQL на PostgreSQL и сохранить эталоны в `course_results.json`, нужен Node), `make check` (проверка кода, уроков и актуальности эталонов), `make test` (тесты JavaScript в `tests/`), `make deploy` (проверка и тесты, затем push
на GitHub, откуда Render развернёт новую версию).
