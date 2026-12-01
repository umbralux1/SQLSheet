/* Progress is kept per browser, as a list of solved task ids ("2.10", "2.or3", ...).
   Older versions saved task positions (0, 1, 2, ...). Task ids were numbered from
   those positions, so position n is task "<lesson>.<n+1>" and old progress carries over.
   The text of a solution is kept under its own key, one per task id.
   The server puts this file into /course.js, and tests/ import it with a fake localStorage. */
(() => {
  const read = key => { try { return localStorage.getItem(key) } catch (e) { return null } };
  const write = (key, value) => {
    try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, value) } catch (e) {}
  };
  window.COURSE_PROGRESS = {
    solvedKey: lessonId => 'sqlt-solved-L' + lessonId,
    codeKey: taskId => 'sqlt-code-' + taskId,
    get(lessonId) {
      let raw = [];
      try { raw = JSON.parse(read(this.solvedKey(lessonId)) || '[]') } catch (e) {}
      return raw.map(v => typeof v === 'number' ? lessonId + '.' + (v + 1) : v);
    },
    add(lessonId, taskId) {
      const s = new Set(this.get(lessonId)); s.add(taskId);
      write(this.solvedKey(lessonId), JSON.stringify([...s]));
    },
    // solved tasks of a lesson: main tasks by default, extra practice with extra = true
    count(lesson, extra) { const s = new Set(this.get(lesson.id)); return lesson.tasks.filter(t => !!t.extra === !!extra && s.has(t.id)).length },
    // saved solutions of a lesson's tasks, including the drafts of unsolved ones
    solutions(lesson) {
      return lesson.tasks.filter(t => read(this.codeKey(t.id)) != null).length
    },
    // start a lesson again: drop its marks, old numeric ones too, and every saved solution of its tasks
    clearLesson(lesson) {
      const solved = this.get(lesson.id).length;
      const solutions = this.solutions(lesson);
      write(this.solvedKey(lesson.id), null);
      lesson.tasks.forEach(t => write(this.codeKey(t.id), null));
      return { solved, solutions };
    }
  };
})();
