import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// The progress code runs in the browser: localStorage, window.COURSE. The tests give it fakes.
function storage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key),
    snapshot: () => Object.fromEntries(data),
  };
}

globalThis.window = {};
globalThis.localStorage = storage();

const here = path.dirname(fileURLToPath(import.meta.url));
await import(pathToFileURL(path.join(here, '..', 'static', 'progress.js')).href);
const progress = globalThis.window.COURSE_PROGRESS;

const lesson = { id: 7, tasks: [{ id: '7.1' }, { id: '7.2' }, { id: '7.3', extra: true }] };

test.beforeEach(() => { globalThis.localStorage = storage() });

test('get: урок без прогресса — пустой список', () => {
  assert.deepEqual(progress.get(7), []);
});

test('get: сломанный JSON не ломает страницу', () => {
  globalThis.localStorage = storage({ 'sqlt-solved-L7': '{nope' });
  assert.deepEqual(progress.get(7), []);
});

test('add: добавляет задачу один раз и сохраняет список', () => {
  progress.add(7, '7.1');
  progress.add(7, '7.1');
  assert.deepEqual(progress.get(7), ['7.1']);
  assert.deepEqual(JSON.parse(globalThis.localStorage.getItem('sqlt-solved-L7')), ['7.1']);
});

test('get: старые числовые позиции читаются как id задач урока', () => {
  globalThis.localStorage = storage({ 'sqlt-solved-L2': '[0,2]' });
  assert.deepEqual(progress.get(2), ['2.1', '2.3']);
});

test('count: основные задачи и дополнительная практика считаются отдельно', () => {
  globalThis.localStorage = storage({ 'sqlt-solved-L7': '["7.1","7.3"]' });
  assert.equal(progress.count(lesson), 1);
  assert.equal(progress.count(lesson, true), 1);
});

test('clearLesson: снимает отметки и удаляет решения только этого урока', () => {
  globalThis.localStorage = storage({
    'sqlt-solved-L7': '["7.1","7.3"]',
    'sqlt-code-7.1': 'SELECT 1;',
    'sqlt-code-7.3': 'SELECT 3;',
    'sqlt-solved-L8': '["8.1"]',
    'sqlt-code-8.1': 'SELECT 8;',
    'sqlt-draft-en': 'SELECT draft;',
    'sqlt-lang': 'ru',
  });
  progress.clearLesson(lesson);
  const left = globalThis.localStorage.snapshot();
  assert.equal(left['sqlt-solved-L7'], undefined);
  assert.equal(left['sqlt-code-7.1'], undefined);
  assert.equal(left['sqlt-code-7.3'], undefined);
  assert.equal(left['sqlt-solved-L8'], '["8.1"]');
  assert.equal(left['sqlt-code-8.1'], 'SELECT 8;');
  assert.equal(left['sqlt-draft-en'], 'SELECT draft;');
  assert.equal(left['sqlt-lang'], 'ru');
});

test('clearLesson: удаляет старые числовые отметки урока', () => {
  globalThis.localStorage = storage({ 'sqlt-solved-L7': '[0,2]', 'sqlt-code-7.1': 'SELECT 1;' });
  assert.deepEqual(progress.clearLesson(lesson), { solved: 2, solutions: 1 });
  const left = globalThis.localStorage.snapshot();
  assert.equal(left['sqlt-solved-L7'], undefined);
  assert.equal(left['sqlt-code-7.1'], undefined);
});

test('clearLesson: возвращает, сколько снято отметок и удалено решений', () => {
  globalThis.localStorage = storage({
    'sqlt-solved-L7': '["7.1","7.2","7.3"]',
    'sqlt-code-7.1': 'SELECT 1;',
    'sqlt-code-7.2': 'SELECT 2;',
  });
  assert.deepEqual(progress.clearLesson(lesson), { solved: 3, solutions: 2 });
});

test('clearLesson: повторный сброс ничего не ломает', () => {
  globalThis.localStorage = storage({ 'sqlt-solved-L7': '["7.1"]', 'sqlt-code-7.1': 'SELECT 1;' });
  progress.clearLesson(lesson);
  assert.deepEqual(progress.clearLesson(lesson), { solved: 0, solutions: 0 });
  assert.deepEqual(progress.get(7), []);
});

test('clearLesson: удаляет черновик нерешённой задачи', () => {
  globalThis.localStorage = storage({ 'sqlt-code-7.2': 'SELECT 2' });
  progress.clearLesson(lesson);
  assert.equal(globalThis.localStorage.getItem('sqlt-code-7.2'), null);
});

test('solutions: считает сохранённые решения задач урока', () => {
  globalThis.localStorage = storage({
    'sqlt-code-7.1': 'SELECT 1;',
    'sqlt-code-7.3': 'SELECT 3;',
    'sqlt-code-8.1': 'SELECT 8;',
  });
  assert.equal(progress.solutions(lesson), 2);
});
