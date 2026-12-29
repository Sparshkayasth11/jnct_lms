const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const appSource = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');

function createViewer() {
    const elements = {
        subjectAssignmentsSemester: { value: 'all' },
        subjectAssignmentsSearch: { value: '' },
        subjectAssignmentsBody: { innerHTML: '' },
        subjectAssignmentsStatus: { textContent: '' }
    };
    const context = {
        subjectAssignmentRows: [],
        subjectAssignmentLoadError: '',
        store: { getFacultyList: [] },
        normalizeListResponse: value => Array.isArray(value) ? value : [],
        subjectField(row, names) {
            const wanted = names.map(name => name.toLowerCase().replace(/[^a-z0-9]/g, ''));
            const key = Object.keys(row || {}).find(candidate =>
                wanted.includes(candidate.toLowerCase().replace(/[^a-z0-9]/g, ''))
            );
            return key ? row[key] : '';
        },
        findFacultyRecord(value) {
            const identity = String(value || '').toLowerCase();
            return context.store.getFacultyList.find(faculty =>
                [faculty.email, faculty.loginId, faculty.id, faculty.name]
                    .some(candidate => String(candidate || '').toLowerCase() === identity)
            ) || null;
        },
        esc(value) {
            return String(value || '').replace(/[&<>"']/g, character => ({
                '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
            })[character]);
        },
        $(id) { return elements[id]; }
    };
    const start = appSource.indexOf('function normalizeSubjectAssignmentRows(response) {');
    const end = appSource.indexOf('\nasync function refreshSubjectAssignments()', start);
    assert.ok(start >= 0 && end > start, 'assignment overview helpers should exist');
    vm.createContext(context);
    vm.runInContext(appSource.slice(start, end) +
        '\nthis.normalizeRows = normalizeSubjectAssignmentRows;' +
        'this.filterRows = filterSubjectAssignments;' +
        'this.emptyMessage = subjectAssignmentsEmptyMessage;' +
        'this.render = renderSubjectAssignments;', context);
    return { context, elements };
}

test('assignment overview filters by semester and resolves faculty names', () => {
    const viewer = createViewer();
    viewer.context.store.getFacultyList = [
        { email: 'rani@example.edu', name: 'Prof. Rani Kushwaha' },
        { email: 'suraj@example.edu', name: 'Prof. Suraj Bhan Dangi' }
    ];
    viewer.context.subjectAssignmentRows = viewer.context.normalizeRows({
        assignments: [
            { Semester: '7', SubjectCode: 'AD-701', SubjectName: 'Visualization', FacultyEmail: 'suraj@example.edu' },
            { Semester: '5', SubjectCode: 'AD-501', SubjectName: 'Machine Learning', FacultyEmail: 'rani@example.edu' },
            { Semester: '3', SubjectCode: 'AD-305', SubjectName: 'OOPM', FacultyEmail: 'suraj@example.edu' }
        ]
    });

    viewer.elements.subjectAssignmentsSemester.value = '5';
    viewer.context.render();
    assert.match(viewer.elements.subjectAssignmentsBody.innerHTML, /AD-501/);
    assert.match(viewer.elements.subjectAssignmentsBody.innerHTML, /Prof\. Rani Kushwaha/);
    assert.doesNotMatch(viewer.elements.subjectAssignmentsBody.innerHTML, /AD-305|AD-701/);
    assert.equal(viewer.elements.subjectAssignmentsStatus.textContent, 'Showing 1 subject assignment.');

    const searched = viewer.context.filterRows(
        viewer.context.subjectAssignmentRows, 'all', 'suraj bhan'
    );
    assert.deepEqual(Array.from(searched, row => row.subjectCode), ['AD-305', 'AD-701']);
});

test('assignment overview displays a semester-specific empty state', () => {
    const viewer = createViewer();
    viewer.context.subjectAssignmentRows = viewer.context.normalizeRows({ assignments: [] });
    viewer.elements.subjectAssignmentsSemester.value = '5';
    viewer.context.render();

    assert.match(viewer.elements.subjectAssignmentsBody.innerHTML, /No subject assignments found for Semester 5/);
    assert.equal(viewer.context.emptyMessage('all'), 'No subject assignments found.');
});

test('HOD/Admin assignment viewer exposes semester filter, search, refresh, and responsive table', () => {
    const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
    assert.match(index, /Assigned Subjects Overview/);
    assert.match(index, /id="subjectAssignmentsSemester"/);
    assert.match(index, /id="subjectAssignmentsSearch"/);
    assert.match(index, /id="subjectAssignmentsRefresh"/);
    assert.match(index, /overflow-x-auto/);
    assert.match(app, /load\('getSubjectAssignments', force, \{\}\)/);
    assert.match(app, /stale\([^;]*getSubjectAssignments/);
});

test('assignment request uses the backend action and POST JSON contract; semester select does not clip', () => {
    const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const api = fs.readFileSync(path.join(root, 'js', 'api.js'), 'utf8');
    const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');

    assert.match(app, /load\('getSubjectAssignments',\s*(?:true|force),\s*\{\}\)/);
    assert.match(api, /'getSubjectAssignments'/);
    assert.match(api, /requestUrl\.searchParams\.set\('action', action\)/);
    assert.match(api, /method:\s*'POST'/);
    assert.match(api, /JSON\.stringify\(Object\.assign\(\{\}, requestPayload,\s*\{\s*action:\s*action/);
    assert.match(api, /authToken = publicAction \? null : activeAuthToken\(requestPayload\)/);
    assert.match(api, /requestUrl\.searchParams\.set\('token', authToken\)/);
    assert.match(api, /requestUrl\.searchParams\.set\('sessionToken', authToken\)/);
    assert.match(api, /requestUrl\.searchParams\.set\('authToken', authToken\)/);
    assert.match(api, /token:\s*authToken,\s*sessionToken:\s*authToken,\s*authToken:\s*authToken/);
    assert.match(index, /id="assign-sem" class="[^"]*min-w-\[132px\][^"]*shrink-0[^"]*whitespace-nowrap/);
    assert.match(index, /w-\[132px\] min-w-\[132px\] max-w-\[160px\] flex-\[0_0_132px\]/);
});
