// Copyright (c) 2026 Yezi Mooyee
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(process.argv[2] || new URL('../index.html', import.meta.url), 'utf8');
const source = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.ok(source, 'inline plugin script exists');
assert.ok(!html.includes('id="mobile-more"'), 'the redundant mobile More menu is gone');
assert.match(html, /class="nav-fab-space"/, 'the bottom nav reserves the host FAB gap');
assert.match(html, /\.plain\.danger \{/, 'destructive plain buttons use the danger color');
assert.match(html, /<label class="check"><input id="exception-cancelled"/, 'the cancel-class checkbox uses the inline check layout');
assert.ok(!html.includes('assignmentTouchX'), 'the accidental swipe gesture is gone');

const elements = new Map();
const enMessages = JSON.parse(readFileSync(new URL('../i18n/en.json', import.meta.url), 'utf8'));
const zhMessages = JSON.parse(readFileSync(new URL('../i18n/zh.json', import.meta.url), 'utf8'));
const weekdaySelectIds = new Set(['weekday', 'exception-weekday', 'import-edit-weekday']);
const element = (id) => {
  if (!elements.has(id)) {
    const node = {
      id, value: '', innerHTML: '', textContent: '', hidden: false, dataset: {},
      style: { setProperty() {} }, classList: { toggle() {} },
      showModal() {}, close() {}, addEventListener() {},
    };
    if (weekdaySelectIds.has(id)) {
      // The plugin reads weekday selections through `selectedOptions` and writes
      // them through `option.selected`, so the stub keeps a real option list.
      node.options = [1, 2, 3, 4, 5, 6, 7].map((day) => ({ value: String(day), selected: false }));
      Object.defineProperty(node, 'selectedOptions', { get() { return this.options.filter((option) => option.selected); } });
      Object.defineProperty(node, 'value', {
        get() { return this.selectedOptions[0]?.value || ''; },
        set(next) { this.options.forEach((option) => { option.selected = option.value === String(next); }); },
      });
    }
    elements.set(id, node);
  }
  return elements.get(id);
};
let nextId = 0;
const persisted = new Map();
const mockTags = [];
const mockProjects = [];
let projectCreates = 0;
const mockTasks = [];
const mockArchivedTasks = [];
let tagCreates = 0;
let addTaskCount = 0;
let addedTask = null;
let updatedTask = null;
const updateCalls = [];
const snacks = [];
let hostDownload = null;
let postedDownload = null;
let darkTheme = false;
const context = {
  console, Date, TextDecoder, Blob, URL,
  crypto: { randomUUID: () => `test-${++nextId}` },
  navigator: { language: 'en-US' },
  matchMedia: () => ({ matches: false }),
  getComputedStyle: () => ({ getPropertyValue: (name) => (name === '--is-dark-theme' && darkTheme ? '1' : '') }),
  setInterval() {}, setTimeout() {}, clearTimeout() {},
  confirm: () => true,
  document: {
    body: { dataset: {}, style: { setProperty() {} } },
    documentElement: { style: {} },
    visibilityState: 'visible',
    addEventListener() {},
    getElementById: element,
    querySelectorAll: () => [],
    createElement: () => ({ textContent: '', get innerHTML() { return String(this.textContent).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;'); } }),
  },
  window: { parent: { postMessage: (data) => { postedDownload = data; } } },
  PluginAPI: {
    cfg: { platform: 'desktop', lang: { code: 'en' } },
    loadSyncedData: async (key) => persisted.get(key) || null,
    persistDataSynced: async (value, key) => persisted.set(key, value),
    getAllProjects: async () => mockProjects, getAllTags: async () => mockTags, getTasks: async () => mockTasks, getArchivedTasks: async () => mockArchivedTasks,
    addProject: async ({ title }) => { projectCreates++; const id = `p-${projectCreates}`; mockProjects.push({ id, title }); return id; },
    addTag: async ({ title }) => { tagCreates++; mockTags.push({ id: 'course-tag', title }); return 'course-tag'; },
    addTask: async (task) => {
      addedTask = task;
      addTaskCount++;
      const id = `sp-course-task-${addTaskCount}`;
      mockTasks.push({ id, ...task });
      return id;
    },
    updateTask: async (id, task) => {
      updatedTask = { id, ...task };
      updateCalls.push(updatedTask);
      const found = mockTasks.find((entry) => entry.id === id);
      if (found) Object.assign(found, task);
    },
    downloadFile: async (filename, data) => { hostDownload = { filename, data }; },
    // The plugin no longer carries its own dictionaries: the host resolves keys
    // from the plugin's i18n/en.json, which is what this mock stands in for.
    getCurrentLanguage: () => context.PluginAPI.cfg.lang.code,
    translate: async (key, params = {}) => {
      const dict = /^zh/i.test(context.PluginAPI.cfg.lang.code) ? zhMessages : enMessages;
      const text = key.split('.').reduce((value, part) => value?.[part], dict) ?? key;
      return String(text).replace(/\{\{(\w+)\}\}/g, (match, name) => name in params ? String(params[name]) : match);
    },
    showSnack(cfg) { snacks.push(cfg); },
  },
};
runInNewContext(source, context, { filename: 'index.inline.js' });
const evaluate = (expression) => runInNewContext(expression, context);

context.hostileName = 'A" onmouseover="alert(1)';
assert.equal(evaluate('esc(hostileName)'), 'A&quot; onmouseover=&quot;alert(1)');
context.hostileName = "'><img src=x onerror=alert(1)>";
assert.equal(evaluate('esc(hostileName)'), '&#39;&gt;&lt;img src=x onerror=alert(1)&gt;');
assert.equal(evaluate("safeObsidianUrl('javascript:alert(1)')"), '');
assert.equal(evaluate("safeObsidianUrl('obsidian://open?vault=notes')"), 'obsidian://open?vault=notes');
evaluate('applySettings()');
assert.equal(context.document.documentElement.style.colorScheme, 'light', 'a light host theme keeps light form controls');
darkTheme = true;
evaluate('applySettings()');
assert.equal(context.document.documentElement.style.colorScheme, 'dark', 'a dark host theme switches form controls to dark');
darkTheme = false;
evaluate('applySettings()');
assert.equal(evaluate("weekdayFromText('Monday')"), 1);
assert.equal(evaluate("weekdayFromText('月曜日')"), 1);
assert.equal(evaluate("weekdayFromText('星期五')"), 5);
assert.deepEqual(Array.from(evaluate("parseWeekSpec('1~3,5~16周').weeks")), [1,2,3,5,6,7,8,9,10,11,12,13,14,15,16]);
assert.equal(evaluate("parseWeekSpec('单周').pattern"), 'odd');
assert.equal(evaluate("parseWeekSpec('双周').pattern"), 'even');
evaluate("PluginAPI.cfg.lang.code = 'zh-CN'");
await evaluate('loadMessages()');
assert.equal(evaluate("localText('UI.EVENT_EXAM')"), '考试');
evaluate("pendingImport = { entries:[], corrected:2 }; renderImportPreview()");
assert.equal(element('import-summary').textContent, '有效 0 · 已修正 2 · 无效 0');
evaluate("PluginAPI.cfg.lang.code = 'en'");
await evaluate('loadMessages()');
assert.equal(evaluate("localText('UI.NONE')"), 'None');
assert.equal(evaluate("localText('UI.EVENT_EXAM')"), 'Exam');
evaluate('pendingImport = null');
await evaluate("sendDownload('timetable.csv', 'course data', 'DOWNLOAD_TEXT')");
assert.deepEqual(hostDownload, { filename: 'timetable.csv', data: 'course data' });
delete context.PluginAPI.downloadFile;
await evaluate("sendDownload('bridge.json', '{\"ok\":true}', 'DOWNLOAD_TEXT')");
assert.equal(postedDownload.filename, 'bridge.json');
assert.equal(postedDownload.data, '{"ok":true}');
let messageHandler;
let bridgedHostDownload;
const pluginIframe = { contentWindow: {} };
const hostWindow = { addEventListener: (_, handler) => { messageHandler = handler; }, removeEventListener() {} };
runInNewContext(readFileSync(new URL('../plugin.js', import.meta.url), 'utf8'), {
  window: hostWindow,
  document: { querySelectorAll: (selector) => selector === 'iframe[data-plugin-id="study-courses"]' ? [pluginIframe] : [] },
  PluginAPI: { downloadFile: (filename, data) => { bridgedHostDownload = { filename, data }; } },
});
messageHandler({ data: postedDownload, source: pluginIframe.contentWindow });
assert.deepEqual(bridgedHostDownload, { filename: 'bridge.json', data: '{"ok":true}' });
bridgedHostDownload = null;
messageHandler({ data: postedDownload, source: {} });
assert.equal(bridgedHostDownload, null, 'a foreign window cannot trigger a download');
messageHandler({ data: postedDownload });
assert.equal(bridgedHostDownload, null, 'a message without a source cannot trigger a download');

const structured = readFileSync(new URL('./fixtures/structured.csv', import.meta.url), 'utf8').trimEnd();
context.structured = structured;
assert.equal(evaluate('rowsToCourses(parseCsv(structured)).length'), 2);
assert.equal(evaluate('rowsToCourses(parseCsv(structured))[0].name'), '现代软件工程');

const template = readFileSync(new URL('../course-import-template.csv', import.meta.url), 'utf8').trimEnd();
context.template = template;
context.templateCourses = evaluate('validateImportedCourses(rowsToCourses(parseCsv(template))).courses');
assert.equal(context.templateCourses.length, 3, 'the shipped CSV template imports');
assert.deepEqual(Array.from(context.templateCourses[2].weekdays), [1, 3], 'the template shows a multi-weekday course');

const grid = readFileSync(new URL('./fixtures/weekly.csv', import.meta.url), 'utf8').trimEnd();
context.grid = grid;
assert.ok(evaluate('rowsToCourses(parseCsv(grid)).length') >= 1);

evaluate("state.semester = { name: 'Test', startDate: '2026-09-07', weeks: 16 }");
context.weekNow = new Date('2026-09-16T10:00:00');
assert.equal(evaluate('currentSemesterWeek(weekNow)'), 2);
evaluate('selectedWeek = 1; selectedWeekManual = false');
assert.equal(evaluate('followCurrentWeek(weekNow)'), true, 'an untouched timetable follows the current week');
assert.equal(evaluate('selectedWeek'), 2);
evaluate('selectedWeekManual = true; selectedWeek = 1');
assert.equal(evaluate('followCurrentWeek(weekNow)'), false, 'a manually chosen week is not moved');
evaluate('selectedWeekManual = false; selectedWeek = 1');
evaluate("state.courses = [{ id:'short', name:'Same course', weekday:1, startTime:'09:00', endTime:'09:45', startWeek:1, endWeek:16, pattern:'every', customWeeks:[] }, { id:'long', name:'Same course', weekday:1, startTime:'09:00', endTime:'10:30', startWeek:1, endWeek:16, pattern:'every', customWeeks:[] }]");
assert.deepEqual(Array.from(evaluate('coursesForWeek(1).map((course) => course.id)')), ['long']);
assert.equal(evaluate('conflictIds(state.courses, 1).size'), 0);
assert.equal(evaluate('courseGroups()[0].representative.id'), 'long');
evaluate("state.courses.push({ id:'other', name:'Different course', weekday:1, startTime:'10:00', endTime:'11:00', startWeek:1, endWeek:16, pattern:'every', customWeeks:[] })");
assert.deepEqual(Array.from(evaluate('conflictIds(state.courses, 1)')).sort(), ['long', 'other']);
assert.ok((await evaluate('statisticsHtml(1)')).includes('This week'));
evaluate("state.courses = [{ id:'a', name:'A', weekday:1, startTime:'09:00', endTime:'10:00', startWeek:1, endWeek:16, pattern:'every', customWeeks:[], color:'#3f51b5' }, { id:'b', name:'B', weekday:1, startTime:'09:30', endTime:'10:30', startWeek:1, endWeek:16, pattern:'every', customWeeks:[], color:'#3f51b5' }]");
assert.ok(evaluate("buildCsv().startsWith('name,teacher,location,weekday')"));
assert.ok(evaluate("buildCsv().includes('\\\"A\\\"')"));
assert.ok(evaluate("JSON.stringify({ ...state, settings }).includes('\\\"courses\\\"')"));
assert.equal(evaluate('conflictIds(state.courses, 1).size'), 2);
assert.equal(evaluate('weekStatistics(1).totalMinutes'), 120);
evaluate("state.courses[0].taskPrefix = '[A]'; state.courses[0].tagIds = ['tag-one']");
// A course task must carry a real timestamp: SP only puts a task on the schedule
// timeline when dueWithTime is set, and addTask's create payload cannot carry it.
const occurrence = evaluate('occurrenceFor(state.courses[0], 7)');
context.occurrence = occurrence;
const payload = evaluate('taskForOccurrence(state.courses[0], occurrence)');
assert.equal(payload.dueDay, null, 'the payload does not carry a day-only due date');
assert.equal(payload.dueWithTime, occurrence.start.getTime(), 'the timestamp is the class start');
assert.equal(new Date(payload.dueWithTime).getHours(), 9, 'the timestamp uses the class start hour');
assert.equal(payload.timeEstimate, 60 * 60000, 'the estimate equals the class length');
assert.equal(payload.title, '[A] A', 'the title does not repeat the start time');
assert.match(payload.notes, /Occurrence: \d{4}-\d{2}-\d{2}/, 'the notes carry the occurrence date');
// The plugin cannot create an SP repeat configuration, so the window materialises
// the current teaching week plus the next one.
// Pin the clock before Monday's 09:00 class so both occurrences in the window are
// still ahead; otherwise this test changes meaning depending on the day it runs.
const syncNow = new Date('2026-10-26T07:00:00');
context.syncNow = syncNow;
assert.equal(evaluate('syncWindowWeeks(syncNow).length'), 2, 'two teaching weeks are materialised');
mockTasks.length = 0;
const beforeSync = addTaskCount;
assert.equal(await evaluate('syncCourses([state.courses[0]], syncNow)'), true);
assert.equal(addTaskCount - beforeSync, 2, 'one task per class in the window');
const created = mockTasks.filter((task) => String(task.notes).includes('Course ID: a'));
assert.equal(created.length, 2, 'both occurrences are linked to the course');
assert.ok(created.every((task) => task.dueDay === null && typeof task.dueWithTime === 'number'), 'the follow-up update schedules each task');
assert.equal(Math.round((created[1].dueWithTime - created[0].dueWithTime) / 86400000), 7, 'the two occurrences are a week apart');
// Repeating the sync must not add copies: course id plus occurrence date is the
// identity the index looks up, because SP itself never dedupes.
const beforeRepeat = addTaskCount;
await evaluate('syncCourses([state.courses[0]], syncNow)');
assert.equal(addTaskCount, beforeRepeat, 'a second sync reuses the existing tasks');
assert.deepEqual(Array.from(addedTask.tagIds), ['tag-one', 'course-tag']);
assert.equal(tagCreates, 1, 'existing category tag is reused');
// Course tasks go into their own project: the Inbox is a real project, not a
// filter, so without this every class task piles up there.
assert.equal(evaluate('courseProjectName()'), '课程[Course]', 'the default name carries the recognisable suffix');
assert.equal(evaluate("projectNameOf('Classes', false, '[Course]')"), 'Classes', 'the suffix can be switched off');
assert.equal(evaluate("projectNameOf('', false, '')"), '课程', 'an empty name falls back to the default');
assert.equal(projectCreates, 1, 'the project is created once');
assert.ok(created.every((task) => task.projectId === 'p-1'), 'course tasks point at the course project');
assert.equal(mockProjects[0].title, '课程[Course]');
// A second sync must reuse it, not create another one.
await evaluate('syncCourses([state.courses[0]], syncNow)');
assert.equal(projectCreates, 1, 'a repeated sync reuses the existing project');
// A class that has already ended is not materialised; the next week still is.
mockTasks.length = 0;
const beforePast = addTaskCount;
context.pastNow = new Date('2026-10-26T12:00:00');
await evaluate('syncCourses([state.courses[0]], pastNow)');
assert.equal(addTaskCount - beforePast, 1, 'the finished class is skipped');
assert.equal(mockTasks.length, 1, 'only the next occurrence is created');
assert.match(String(mockTasks[0].notes), /Occurrence: 2026-11-02/, 'the remaining task is next week');
// The optional stricter mode also drops a class that is currently in progress.
mockTasks.length = 0;
evaluate('settings.skipOngoing = true');
const beforeOngoing = addTaskCount;
context.ongoingNow = new Date('2026-10-26T09:30:00');
await evaluate('syncCourses([state.courses[0]], ongoingNow)');
assert.equal(addTaskCount - beforeOngoing, 1, 'the in-progress class is skipped in the stricter mode');
assert.match(String(mockTasks[0].notes), /Occurrence: 2026-11-02/, 'only next week remains');
evaluate('settings.skipOngoing = false');
// An update that fails must not spawn a duplicate either. Refill the window
// first: the past-sync check above deliberately left only next week's task.
await evaluate('syncCourses([state.courses[0]], syncNow)');
const realUpdateTask = context.PluginAPI.updateTask;
evaluate('PluginAPI.updateTask = async () => { throw new Error("task gone"); }');
const beforeFailure = addTaskCount;
await evaluate('syncCourses([state.courses[0]], syncNow)');
assert.equal(addTaskCount, beforeFailure, 'a failing update does not create a second task');
context.PluginAPI.updateTask = realUpdateTask;
evaluate('tags = []; PluginAPI.getAllTags = undefined; PluginAPI.addTag = undefined');
assert.deepEqual(Array.from(await evaluate('courseTaskTagIds(state.courses[0])')), ['tag-one'], 'tag API fallback keeps selected tags');
evaluate("state.exceptions = [{ id:'x', courseId:'a', week:1, cancelled:true }]");
assert.equal(evaluate('conflictIds(state.courses, 1).size'), 0);
assert.equal(evaluate('weekStatistics(1).totalMinutes'), 60);
assert.equal(evaluate('occurrenceFor(state.courses[0], 1)'), null);
evaluate("state.exceptions = [{ id:'x', courseId:'a', week:1, cancelled:false, weekday:2, startTime:'14:00', endTime:'15:00', location:'New room' }]");
assert.equal(evaluate('occurrenceFor(state.courses[0], 1).course.weekday'), 2);
assert.ok(evaluate("buildIcs().includes('20260908T140000')"));

await evaluate('save()');
assert.ok(JSON.parse(persisted.get('courses')).semesters.default.exceptions.length === 1);
const beforePreview = persisted.get('courses');
await evaluate('addImportedCourses(rowsToCourses(parseCsv(structured + "\\n现代软件工程,吴老师,文附楼211,周一,09:50,11:25,1,16")))');
assert.equal(evaluate('pendingImport.entries.length'), 3);
assert.equal(evaluate('pendingImport.entries[0].conflict'), true);
assert.equal(evaluate('pendingImport.entries[2].duplicate'), true);
assert.equal(persisted.get('courses'), beforePreview, 'preview does not save');
element('import-edit-index').value = '0';
element('import-edit-name').value = 'Software Engineering Edited';
element('import-edit-weekday').value = '2';
element('import-edit-start').value = '14:00';
element('import-edit-end').value = '15:30';
element('import-edit-start-week').value = '1';
element('import-edit-end-week').value = '16';
element('import-edit-teacher').value = 'Wu';
element('import-edit-location').value = 'Room 211';
context.submitEvent = { preventDefault() {} };
evaluate("$('import-edit-form').onsubmit(submitEvent)");
assert.equal(evaluate('pendingImport.entries[0].course.name'), 'Software Engineering Edited');
assert.equal(evaluate('pendingImport.entries[0].course.weekday'), 2);
assert.equal(persisted.get('courses'), beforePreview, 'editing preview does not save');
evaluate("state.courses[1].startTime = '08:00'; settings.courseSort = 'time'");
assert.deepEqual(Array.from(evaluate('sortedCourseGroups().map((group) => group.key)')), ['b', 'a']);
evaluate("settings.courseSort = 'name'");
assert.deepEqual(Array.from(evaluate('sortedCourseGroups().map((group) => group.key)')), ['a', 'b']);

// Multi-weekday courses: one stored record, one occurrence per selected day.
const multiCourse = "{ id:'multi', name:'Multi', weekday:1, weekdays:[1,3], startTime:'08:00', endTime:'09:40', startWeek:1, endWeek:16, pattern:'every', customWeeks:[], color:'#3f51b5', location:'A101' }";
evaluate(`state.exceptions = []; state.courses = [${multiCourse}]`);
assert.deepEqual(Array.from(evaluate('courseWeekdays(state.courses[0])')), [1, 3]);
assert.deepEqual(Array.from(evaluate('coursesForWeek(1).map((course) => course.weekday)')), [1, 3]);
assert.deepEqual(Array.from(evaluate('coursesForWeek(2).map((course) => course.weekday)')), [1, 3]);
assert.equal(evaluate('weekStatistics(1).totalMinutes'), 200, 'both weekly occurrences count');
// A multi-weekday course is one stored record, but the highlight belongs to the
// Wednesday occurrence only; keying by id alone lit up Monday too.
context.highlightNow = new Date('2026-09-09T08:30:00');
assert.equal(evaluate('timetableHighlights(highlightNow).currentKey'), 'multi|3');
context.multiIcs = evaluate('buildIcs()');
assert.equal((context.multiIcs.match(/BEGIN:VEVENT/g) || []).length, 32, 'two events for each of the 16 teaching weeks');
assert.ok(context.multiIcs.includes('DTSTART:20260907T080000'), 'Monday occurrence in the calendar');
assert.ok(context.multiIcs.includes('DTSTART:20260909T080000'), 'Wednesday occurrence in the calendar');
assert.ok(context.multiIcs.includes('UID:multi-1-1@super-productivity') && context.multiIcs.includes('UID:multi-1-3@super-productivity'), 'multi-day events keep distinct UIDs');
// A single-weekday record keeps the UID its earlier exports already published.
evaluate("state.courses = [{ id:'single', name:'Single', weekday:1, startTime:'08:00', endTime:'09:40', startWeek:1, endWeek:16, pattern:'every', customWeeks:[], color:'#3f51b5' }]");
assert.ok(evaluate('buildIcs()').includes('UID:single-1@super-productivity'));
// A class exception covers the whole course in its teaching week.
evaluate(`state.courses = [${multiCourse}]; state.exceptions = [{ id:'x', courseId:'multi', week:1, cancelled:true }]`);
assert.equal(evaluate('coursesForWeek(1).length'), 0);
evaluate("state.exceptions = [{ id:'x', courseId:'multi', week:1, cancelled:false, weekday:5, startTime:'14:00', endTime:'15:00' }]");
assert.deepEqual(Array.from(evaluate('coursesForWeek(1).map((course) => course.weekday)')), [5]);
// A sourceWeekday exception is one-off: only Monday moves, Wednesday stays.
evaluate("state.exceptions = [{ id:'x', courseId:'multi', week:1, cancelled:false, sourceWeekday:1, weekday:2, startTime:'14:00', endTime:'15:00' }]");
assert.deepEqual(Array.from(evaluate('coursesForWeek(1).map((course) => course.weekday)')).sort(), [2, 3]);
assert.equal(evaluate("coursesForWeek(1).find((course) => course.weekday === 3).startTime"), '08:00', 'the untouched day keeps its time');
// Permanently moving one day splits the multi-day record and leaves the other day.
evaluate("state.courses = [" + multiCourse + "]; state.exceptions = []; selectedWeek = 1");
evaluate("openException(state.courses[0], 1)");
element('exception-permanent').checked = true;
element('exception-weekday').value = '5';
element('exception-start').value = '14:00';
element('exception-end').value = '15:00';
await evaluate("$('exception-form').onsubmit({ preventDefault() {} })");
assert.equal(evaluate('state.courses.length'), 2, 'a permanent single-day move splits the course');
assert.deepEqual(Array.from(evaluate('state.courses[0].weekdays')), [3], 'the original record keeps the other day');
assert.equal(evaluate('state.courses[1].weekday'), 5, 'the new record takes the new day');
assert.equal(evaluate('state.courses[1].startTime'), '14:00', 'the new record takes the new time');
evaluate('state.exceptions = []');
// Different weekdays never conflict; a shared weekday still does.
evaluate("state.courses = [{ id:'a', name:'A', weekday:1, weekdays:[1,3], startTime:'09:00', endTime:'10:00', startWeek:1, endWeek:16, pattern:'every', customWeeks:[], color:'#3f51b5' }, { id:'b', name:'B', weekday:2, weekdays:[2], startTime:'09:00', endTime:'10:00', startWeek:1, endWeek:16, pattern:'every', customWeeks:[], color:'#3f51b5' }]");
assert.equal(evaluate('conflictIds(state.courses, 1).size'), 0, 'Tuesday and Monday+Wednesday do not conflict');
evaluate('state.courses[1].weekdays = [3]');
assert.deepEqual(Array.from(evaluate('conflictIds(state.courses, 1)')).sort(), ['a', 'b']);
// Dropping a shorter same-name overlap must not drop that course's other days.
evaluate("state.courses = [{ id:'x1', name:'Same', weekday:1, weekdays:[1,3], startTime:'09:00', endTime:'09:30', startWeek:1, endWeek:16, pattern:'every', customWeeks:[], color:'#3f51b5' }, { id:'x2', name:'Same', weekday:1, startTime:'09:00', endTime:'10:30', startWeek:1, endWeek:16, pattern:'every', customWeeks:[], color:'#3f51b5' }]");
assert.deepEqual(Array.from(evaluate('coursesForWeek(1).map((course) => `${course.id}:${course.weekday}`)')), ['x2:1', 'x1:3']);
context.overlapIcs = evaluate('buildIcs()');
assert.ok(context.overlapIcs.includes('UID:x2-1@super-productivity'), 'the retained Monday overlap is exported');
assert.ok(context.overlapIcs.includes('UID:x1-1-3@super-productivity'), 'the dropped Monday overlap keeps its Wednesday event');
assert.ok(!context.overlapIcs.includes('UID:x1-1-1@super-productivity'), 'the shorter Monday overlap is excluded from ICS');
// A weekday list in one import column becomes one multi-day course.
context.listCsv = 'name,teacher,location,weekday,start time,end time,start week,end week\nDesign,Wu,A101,"Mon,Wed",08:00,09:40,1,16';
context.listed = evaluate('validateImportedCourses(rowsToCourses(parseCsv(listCsv)))');
assert.equal(context.listed.courses.length, 1);
assert.deepEqual(Array.from(context.listed.courses[0].weekdays), [1, 3]);
assert.equal(context.listed.courses[0].weekday, 1);
evaluate(`state.courses = [${multiCourse}]; settings.courseSort = 'time'`);
assert.ok(evaluate('buildCsv()').includes('"1,3"'), 'CSV export writes the weekday list');
// The course dialog round-trips every selected day.
evaluate('openCourse(null)');
assert.deepEqual(Array.from(element('weekday').selectedOptions).map((option) => option.value), ['1']);
evaluate('openCourse(state.courses[0])');
assert.deepEqual(Array.from(element('weekday').selectedOptions).map((option) => option.value), ['1', '3']);
evaluate('openCourse(state.courses[0], true)');
assert.equal(element('course-save').hidden, true, 'a timetable card opens the course read-only');
assert.equal(element('course-edit').hidden, false, 'the read-only view offers Edit');
evaluate("$('course-edit').onclick()");
assert.equal(element('course-save').hidden, false, 'Edit turns the same view back into the form');
element('course-id').value = '';
element('course-name').value = 'Saved multi';
element('start-time').value = '08:00';
element('end-time').value = '09:40';
element('start-week').value = '1';
element('end-week').value = '16';
await evaluate("$('course-form').onsubmit({ preventDefault() {} })");
const saved = evaluate("state.courses.find((course) => course.name === 'Saved multi')");
assert.deepEqual(Array.from(saved.weekdays), [1, 3]);
assert.equal(saved.weekday, 1, 'the first selected day stays readable to older plugin builds');
// Two timetable entries of the same course are separate tasks. Grouping them into
// one task with the other slots buried in its notes turned a 20-slot week into 12
// blocks.
evaluate("state.courses = [{ id:'c1', name:'Calc', weekday:1, startTime:'08:00', endTime:'09:40', startWeek:1, endWeek:16, pattern:'every', customWeeks:[] }, { id:'c2', name:'Calc', weekday:3, startTime:'10:00', endTime:'11:40', startWeek:1, endWeek:16, pattern:'every', customWeeks:[] }]");
mockTasks.length = 0;
const beforePerEntry = addTaskCount;
await evaluate('syncCourses(state.courses, syncNow)');
assert.equal(addTaskCount - beforePerEntry, 4, 'each entry materialises its own classes in the window');
const entryIds = mockTasks.map((task) => String(task.notes).match(/Course ID: (\S+)/)?.[1]);
assert.deepEqual(Array.from(new Set(entryIds)).sort(), ['c1', 'c2'], 'the entries keep separate links');
assert.ok(!String(addedTask.notes).includes('Sections:'), 'no section list is stuffed into the notes');
// The assignment form's due date is SP's deadline, not its planned day. addTask
// cannot carry a deadline field, so the form has to apply it with a follow-up
// updateTask call and must leave dueDay empty.
evaluate("state.courses = [{ id:'hw', name:'Paper', weekday:1, startTime:'08:00', endTime:'09:40', startWeek:1, endWeek:16, pattern:'every', customWeeks:[], color:'#3f51b5', projectId:'p-1', taskPrefix:'[Paper]' }]; state.assignments = []");
const beforeAssignment = addTaskCount;
element('assignment-course').value = 'hw';
element('assignment-title').value = 'Essay';
element('assignment-description').value = 'Line one\nLine two';
element('assignment-deadline').value = '2026-11-02T00:00';
element('assignment-estimate').value = '90';
await evaluate("$('assignment-form').onsubmit({ preventDefault() {} })");
assert.equal(addTaskCount - beforeAssignment, 1, 'one SP task per assignment');
const assignmentTask = mockTasks.find((task) => task.title === '[Paper] Essay');
assert.ok(assignmentTask, 'the assignment task keeps the course prefix');
assert.equal(assignmentTask.dueDay, evaluate('localDate(new Date())'), 'new assignments are planned today by default');
assert.equal(assignmentTask.deadlineDay, '2026-11-02', "the deadline lands in SP's deadline field");
assert.equal(assignmentTask.timeEstimate, 90 * 60000, 'the estimate is carried over');
assert.ok(updateCalls.some((call) => call.id === assignmentTask.id && call.deadlineDay === '2026-11-02'), 'the deadline is applied with updateTask');
assert.equal(evaluate(`state.assignments.find((entry) => entry.taskId === '${assignmentTask.id}')?.courseId`), 'hw', 'the assignment stays linked to its course');
assert.ok(String(assignmentTask.notes).startsWith('Line one\nLine two'), 'the user description is written before the plugin metadata');
assert.ok(String(assignmentTask.notes).includes('Course IDs: hw'), 'the plugin keeps its metadata after the description');
assert.equal(evaluate(`state.assignments.find((entry) => entry.taskId === '${assignmentTask.id}')?.description`), 'Line one\nLine two', 'the description is stored on the link');
// A description edited in SP is copied back into the plugin without overwriting the task.
assignmentTask.notes = 'Changed by the user\n\nCourse: Paper\nCourse IDs: hw';
await evaluate('syncAssignments()');
assert.equal(evaluate(`state.assignments.find((entry) => entry.taskId === '${assignmentTask.id}')?.description`), 'Changed by the user', 'the plugin adopts the user description');
assert.equal(assignmentTask.notes, 'Changed by the user\n\nCourse: Paper\nCourse IDs: hw', 'the sync does not overwrite the task notes');
// A task whose plugin link was lost is recovered from its notes during sync.
context.legacyTask = { id:'old-hw', title:'Old assignment', notes:'Course: Paper\nCourse IDs: hw', isDone:false };
evaluate("state.assignments = []; spTasks = [legacyTask];");
await evaluate('syncAssignments()');
assert.ok(evaluate("state.assignments.some((link) => link.taskId === 'old-hw' && link.courseId === 'hw')"), 'sync recovers a lost assignment link from task notes');
// A deadline may carry a time, in which case SP needs the timestamp form.
const timedDeadline = evaluate("assignmentDeadlineFields('2026-11-03T14:30')");
assert.equal(timedDeadline.deadlineDay, null, 'a timed deadline is not stored as a day-only field');
assert.equal(new Date(timedDeadline.deadlineWithTime).getHours(), 14, 'the deadline keeps its hour');
assert.equal(new Date(timedDeadline.deadlineWithTime).getMinutes(), 30, 'the deadline keeps its minute');
element('assignment-course').value = 'hw';
element('assignment-title').value = 'Timed essay';
element('assignment-deadline').value = '2026-11-03T14:30';
element('assignment-estimate').value = '30';
await evaluate("$('assignment-form').onsubmit({ preventDefault() {} })");
const timedTask = mockTasks.find((task) => task.title === '[Paper] Timed essay');
assert.ok(timedTask, 'a timed assignment is created');
assert.equal(timedTask.deadlineDay, null, 'the timed assignment has no day-only deadline');
assert.equal(timedTask.dueDay, evaluate('localDate(new Date())'), 'the timed assignment is still planned today');
assert.equal(new Date(timedTask.deadlineWithTime).getHours(), 14, 'the created assignment keeps the chosen hour');
// The Assignments view can start the same dialog; the course picker is populated
// from the course groups instead of a hidden group id.
await evaluate("openAssignment('paper')");
assert.equal(element('assignment-course').value, 'paper', 'the course picker selects the requested course');
assert.ok(element('assignment-course').innerHTML.includes('Paper'), 'the picker lists course names');
assert.ok((element('assignment-class').innerHTML.match(/<option/g) || []).length > 1, 'the class picker lists future classes');
assert.ok(element('assignment-class').innerHTML.includes('Period'), 'the class picker labels periods');
assert.ok(element('assignment-class').innerHTML.includes('Week'), 'the class picker labels teaching weeks');
assert.ok(element('assignment-class').innerHTML.includes('Monday'), 'the class picker labels weekdays');
const nextClass = evaluate("upcomingCourseOccurrences(sortedCourseGroups()[0].representative)[0].start.getTime()");
const nextClassValue = evaluate(`datetimeLocalValue(new Date(${nextClass}))`);
element('assignment-class').value = nextClassValue;
evaluate("$('assignment-class').onchange()");
assert.equal(element('assignment-deadline').value, nextClassValue, 'picking a class fills the unified deadline input');
// The assignments view joins the saved links with the live SP task, so a task
// deleted in SP is still visible and can be removed from the plugin list.
evaluate("activeView = 'assignments'");
await evaluate('render()');
const assignmentsHtml = element('assignments-view').innerHTML;
assert.ok(assignmentsHtml.includes('[Paper] Essay'), 'the view lists the created assignment');
assert.ok(assignmentsHtml.includes('2026-11-02'), 'the view shows the deadline');
assert.ok(assignmentsHtml.includes('Paper'), 'the view names the course');
// Editing writes title, deadline and estimate back through updateTask.
evaluate(`openAssignmentEdit('${assignmentTask.id}')`);
assert.equal(element('assignment-edit-title').value, 'Essay', 'the course prefix is not shown in the title editor');
assert.equal(element('assignment-edit-deadline').value, '2026-11-02T00:00');
element('assignment-edit-title').value = 'Essay v2';
element('assignment-edit-deadline').value = '2026-11-09T00:00';
element('assignment-edit-estimate').value = '45';
await evaluate("$('assignment-edit-form').onsubmit({ preventDefault() {} })");
const editedTask = mockTasks.find((task) => task.id === assignmentTask.id);
assert.equal(editedTask.title, '[Paper] Essay v2', 'the title is updated');
assert.equal(editedTask.deadlineDay, '2026-11-09', 'the deadline is updated');
assert.equal(editedTask.timeEstimate, 45 * 60000, 'the estimate is updated');
// Removing an assignment only drops the plugin link; the SP task stays.
context.assignmentAction = { dataset: { assignmentAction: 'unlink', taskId: assignmentTask.id } };
context.assignmentEvent = { target: { closest: () => context.assignmentAction } };
await evaluate("$('assignments-view').onclick(assignmentEvent)");
assert.equal(evaluate(`state.assignments.some((entry) => entry.taskId === '${assignmentTask.id}')`), false, 'the link is removed');
assert.ok(mockTasks.some((task) => task.id === assignmentTask.id), 'the SP task is not deleted');
// Auto sync: paused means no work, resumed means missing future classes are filled.
evaluate("state.courses = [{ id:'auto', name:'Auto', weekday:1, startTime:'09:00', endTime:'10:00', startWeek:1, endWeek:16, pattern:'every', customWeeks:[], color:'#3f51b5' }]; state.assignments = []; settings.autoSync = false;");
mockTasks.length = 0;
const beforeAuto = addTaskCount;
await evaluate('autoSyncTick(syncNow)');
assert.equal(addTaskCount, beforeAuto, 'paused auto sync does nothing');
evaluate('settings.autoSync = true');
await evaluate('autoSyncTick(syncNow)');
assert.ok(addTaskCount > beforeAuto, 'auto sync fills the missing window');
assert.equal(evaluate('settings.lastSyncAt'), syncNow.getTime(), 'a sync records its timestamp');
await evaluate('renderSyncStatus()');
assert.equal(element('sync-auto-badge').textContent, 'Auto sync on', 'the status names the on state');
assert.ok(element('sync-last').textContent.startsWith('Last sync (auto):'), 'the status labels the last sync as automatic');
await evaluate('syncCourses(state.courses, syncNow)');
await evaluate('renderSyncStatus()');
assert.ok(element('sync-last').textContent.startsWith('Last sync (manual):'), 'the status labels the last sync as manual');
await evaluate("$('auto-sync-toggle').onclick()");
assert.equal(evaluate('settings.autoSync'), false, 'the toggle pauses auto sync');
assert.equal(element('sync-auto-badge').textContent, 'Auto sync off', 'the status follows the toggle');
await evaluate("$('auto-sync-toggle').onclick()");
assert.equal(evaluate('settings.autoSync'), true, 'the toggle resumes auto sync');
// A missing task must stay missing: recreating it here was what restored every
// assignment the user had already completed and archived in SP.
evaluate("state.courses = [{ id:'hw', name:'Paper', weekday:1, startTime:'08:00', endTime:'09:40', startWeek:1, endWeek:16, pattern:'every', customWeeks:[], color:'#3f51b5', taskPrefix:'[Paper]' }]; state.assignments = [{ taskId:'gone-rebuild', courseId:'hw', title:'[Paper] Rebuild', description:'Rebuild me', deadline:'2026-11-06T00:00', timeEstimate:1800000 }]; spTasks = []; spArchivedTasks = [];");
const beforeRebuild = addTaskCount;
await evaluate('syncAssignments()');
assert.equal(addTaskCount, beforeRebuild, 'sync does not recreate a missing assignment task');
assert.equal(evaluate("state.assignments[0].taskId"), 'gone-rebuild', 'the record keeps its missing task id');
// An archived SP task is still a known task: show it as archived instead of
// "Task not found", and never create a second copy.
mockArchivedTasks.length = 0;
context.archivedTask = { id:'archived-hw', title:'[Paper] Archived', notes:'Course: Paper\nCourse IDs: hw', deadlineDay:'2026-11-04', isDone:true };
mockArchivedTasks.push(context.archivedTask);
evaluate("state.assignments = [{ taskId:'archived-hw', courseId:'hw' }]; spTasks = []; activeView = 'assignments';");
const beforeArchived = addTaskCount;
await evaluate('render()');
const archivedHtml = element('assignments-view').innerHTML;
assert.ok(archivedHtml.includes('[Paper] Archived'), 'an archived task stays visible');
assert.ok(archivedHtml.includes('Archived in Super Productivity'), 'the row names the archived state');
assert.equal(addTaskCount, beforeArchived, 'an archived task is not recreated');
// A missing SP task must not remove the assignment itself or its deadline.
evaluate("state.assignments = [{ taskId:'gone-task', courseId:'hw', title:'[Paper] Ghost', description:'', deadline:'2026-11-05T00:00' }]; spTasks = []; activeView = 'assignments';");
await evaluate('render()');
const ghostHtml = element('assignments-view').innerHTML;
assert.ok(ghostHtml.includes('[Paper] Ghost'), 'the assignment title survives a missing task');
assert.ok(ghostHtml.includes('2026-11-05'), 'the assignment deadline survives a missing task');
assert.ok(ghostHtml.includes('Task not found'), 'the row carries a small missing-task hint');
element('assignment-edit-title').value = 'Ghost fixed';
element('assignment-edit-deadline').value = '2026-11-08T09:00';
evaluate("openAssignmentEdit('gone-task')");
element('assignment-edit-title').value = 'Ghost fixed';
element('assignment-edit-deadline').value = '2026-11-08T09:00';
await evaluate("$('assignment-edit-form').onsubmit({ preventDefault() {} })");
assert.equal(evaluate("state.assignments[0].title"), '[Paper] Ghost fixed', 'a missing task can still be edited');
assert.equal(evaluate("state.assignments[0].deadline"), '2026-11-08T09:00', 'the edited deadline is stored on the assignment');

// Old buggy builds created several SP tasks for one assignment. They must
// collapse into one plugin row, using the first completed task's doneOn.
mockTasks.length = 0;
mockArchivedTasks.length = 0;
context.dupDone1 = { id:'dup-1', title:'[Paper] Duplicate', notes:'Course: Paper\nCourse IDs: hw', isDone:true, doneOn: Date.UTC(2026, 10, 1) };
context.dupDone2 = { id:'dup-2', title:'[Paper] Duplicate', notes:'Course: Paper\nCourse IDs: hw', isDone:true, doneOn: Date.UTC(2026, 10, 3) };
context.dupOpen = { id:'dup-3', title:'[Paper] Duplicate', notes:'Course: Paper\nCourse IDs: hw', isDone:false };
mockArchivedTasks.push(context.dupDone1, context.dupDone2);
mockTasks.push(context.dupOpen);
evaluate("state.courses = [{ id:'hw', name:'Paper', weekday:1, startTime:'08:00', endTime:'09:40', startWeek:1, endWeek:16, pattern:'every', customWeeks:[], color:'#3f51b5' }]; state.assignments = [{ taskId:'dup-1', courseId:'hw' }, { taskId:'dup-2', courseId:'hw' }, { taskId:'dup-3', courseId:'hw' }]; activeView = 'assignments';");
await evaluate('renderAssignments()');
const duplicateRows = evaluate('uniqueAssignmentRows(assignmentRows())');
assert.equal(duplicateRows.length, 1, 'duplicate SP tasks become one plugin assignment');
assert.equal(duplicateRows[0].taskId, 'dup-1', 'the first completed task is the canonical task');
assert.equal(duplicateRows[0].completedAt, Date.UTC(2026, 10, 1), 'the first completion time is kept');
assert.equal((element('assignments-view').innerHTML.match(/class="assignment-row"/g) || []).length, 1, 'the duplicate row is not rendered twice');

// A three-day course can cancel each day independently; opening the third day
// must not inherit the first day's checked cancellation.
evaluate("selectedWeek = 1; state.courses = [{ id:'math', name:'Math', weekday:1, weekdays:[1,2,4], startTime:'08:00', endTime:'09:40', startWeek:1, endWeek:16, pattern:'every', customWeeks:[], color:'#3f51b5' }]; state.exceptions = [{ courseId:'math', week:1, sourceWeekday:1, cancelled:true, weekday:1, startTime:'08:00', endTime:'09:40', location:'', teacher:'' }, { courseId:'math', week:1, sourceWeekday:2, cancelled:true, weekday:2, startTime:'08:00', endTime:'09:40', location:'', teacher:'' }];");
assert.deepEqual(Array.from(evaluate('coursesForWeek(1).map((course) => course.weekday)')), [4], 'two cancelled days do not remove the third');
evaluate("openException(state.courses[0], 4)");
assert.equal(element('exception-cancelled').checked, false, 'the third day opens unchecked');
element('exception-cancelled').checked = true;
element('exception-source-weekday').value = '4';
element('exception-week').value = '1';
await evaluate("$('exception-form').onsubmit({ preventDefault() {} })");
assert.equal(evaluate('coursesForWeek(1).length'), 0, 'all three days are cancelled independently');
assert.equal(evaluate('state.exceptions.length'), 3, 'each day keeps its own exception');

// Won't-do is done in SP but not completed for the plugin.
mockTasks.length = 0;
mockArchivedTasks.length = 0;
context.wontTask = { id:'wont-task', title:'[Paper] Won\'t do', notes:'Course: Paper\nCourse IDs: hw', isDone:true, doneOn: Date.UTC(2026, 10, 2), wontDoOn: Date.UTC(2026, 10, 2) };
mockTasks.push(context.wontTask);
evaluate("state.courses = [{ id:'hw', name:'Paper', weekday:1, startTime:'08:00', endTime:'09:40', startWeek:1, endWeek:16, pattern:'every', customWeeks:[], color:'#3f51b5' }]; state.assignments = [{ taskId:'wont-task', courseId:'hw' }]; state.archivedAssignments = []; activeView = 'assignments';");
await evaluate('renderAssignments()');
const wontRow = evaluate("assignmentRows().find((row) => row.taskId === 'wont-task')");
assert.equal(wontRow.wontDo, true, 'the row is recognized as won\'t do');
assert.equal(wontRow.completedAt, null, 'won\'t do is not a completion');

// Archiving a completed assignment must not be undone by recoverAssignmentLinks.
mockTasks.length = 0;
mockArchivedTasks.length = 0;
context.archDone = { id:'arch-done', title:'[Paper] Archived done', notes:'Course: Paper\nCourse IDs: hw', isDone:true, doneOn: Date.UTC(2026, 10, 4) };
mockArchivedTasks.push(context.archDone);
evaluate("state.assignments = [{ taskId:'arch-done', courseId:'hw' }]; state.archivedAssignments = []; activeView = 'assignments';");
await evaluate('renderAssignments()');
context.archiveEvent = { target: { closest: (selector) => selector === '#assignment-archive-completed' ? {} : null } };
await evaluate("$('assignments-view').onclick(archiveEvent)");
assert.equal(evaluate('state.assignments.length'), 0, 'the completed link leaves the active list');
assert.equal(evaluate('state.archivedAssignments.length'), 1, 'the completed link stays archived');

// Old course tasks without an Occurrence marker are found by their due date.
context.oldTask = { id:'old-task', notes:'Course ID: math', dueWithTime: new Date('2026-11-16T08:00:00').getTime() };
assert.equal(evaluate('taskLink(oldTask)'), 'math|2026-11-16', 'the due date is used as a fallback identity');

// A manual sync started while another pass is running reports progress.
snacks.length = 0;
evaluate('state.courses = [{ id:"math", name:"Math", weekday:1, weekdays:[1,2,4], startTime:"08:00", endTime:"09:40", startWeek:1, endWeek:16, pattern:"every", customWeeks:[], color:"#3f51b5" }]; isSyncingAll = true;');
await evaluate("syncCourses(state.courses, new Date(), 'manual')");
assert.ok(snacks.some((snack) => snack.msg === 'Syncing...'), 'a busy manual sync gives feedback');
evaluate('isSyncingAll = false');

console.log('parser, preview, conflicts, exceptions, ICS, synced persistence smoke passed');
