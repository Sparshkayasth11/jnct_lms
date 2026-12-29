const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

class MockSheet {
    constructor(name, values, formulas) {
        this.name = name;
        this.values = values || [];
        this.formulas = formulas || [];
        this.writes = [];
        this.formatsCopied = [];
    }

    getName() {
        return this.name;
    }

    getLastRow() {
        return this.values.length;
    }

    getLastColumn() {
        return this.values.reduce((max, row) => Math.max(max, row.length), 0);
    }

    getRange(row, column, rowCount, columnCount) {
        const sheet = this;
        const rows = rowCount || 1;
        const columns = columnCount || 1;
        return {
            getValues() {
                return Array.from({ length: rows }, (_, rowOffset) =>
                    Array.from({ length: columns }, (_, columnOffset) => {
                        const source = sheet.values[row + rowOffset - 1] || [];
                        return source[column + columnOffset - 1] === undefined
                            ? '' : source[column + columnOffset - 1];
                    })
                );
            },
            getDisplayValues() {
                return Array.from({ length: rows }, (_, rowOffset) =>
                    Array.from({ length: columns }, (_, columnOffset) => {
                        const source = sheet.values[row + rowOffset - 1] || [];
                        const value = source[column + columnOffset - 1];
                        return value === undefined || value === null ? '' : String(value);
                    })
                );
            },
            getFormulas() {
                return Array.from({ length: rows }, (_, rowOffset) =>
                    Array.from({ length: columns }, (_, columnOffset) => {
                        const source = sheet.formulas[row + rowOffset - 1] || [];
                        return source[column + columnOffset - 1] || '';
                    })
                );
            },
            setValue(value) {
                const rowIndex = row - 1;
                const columnIndex = column - 1;
                if (!sheet.values[rowIndex]) sheet.values[rowIndex] = [];
                sheet.values[rowIndex][columnIndex] = value;
                sheet.writes.push({ row: row, column: column, value: value });
            },
            copyFormatToRange(target, startColumn, endColumn, startRow, endRow) {
                sheet.formatsCopied.push({ target, startColumn, endColumn, startRow, endRow });
            }
        };
    }

    appendRow(values) {
        this.values.push(values.slice());
        this.formulas.push(values.map(() => ''));
    }
}

function createBackend() {
    const performanceHeaders = [
        'Enrollment No.', 'Student Name', 'Subject Code', 'Subject Name', 'Semester',
        'Attendance', 'MST-1', 'MST-2', 'Assignment 1', 'Quiz 1', 'Internal', 'Calculated'
    ];
    const performanceRows = [
        ['E100', '', 'CS501', 'Data Structures', '5', '88%', '17', '', '4', '', '35', 52]
    ];
    const performanceFormulas = [
        performanceHeaders.map(() => ''),
        ['', '', '', '', '', '', '', '', '', '', '', '=SUM(G2:K2)']
    ];
    const sheets = [
        new MockSheet('Student_Performance', [performanceHeaders, ...performanceRows], performanceFormulas),
        new MockSheet('Assign_Subjects', [
            ['Faculty Email/Name', 'Subject Code', 'Subject Name', 'Semester'],
            ['teacher@example.com', 'CS501', 'Data Structures', '5'],
            ['other@example.com', 'CS502', 'Algorithms', '5']
        ]),
        new MockSheet('Subjects', [
            ['Subject Code', 'Subject Name', 'Semester'],
            ['CS501', 'Data Structures', '5'],
            ['CS502', 'Algorithms', '5']
        ])
    ];
    const spreadsheet = {
        getSheets() {
            return sheets;
        },
        getSheetByName(name) {
            return sheets.find(sheet => sheet.getName() === name) || null;
        }
    };
    const context = {
        console: console,
        LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) }
    };
    vm.createContext(context);
    const source = fs.readFileSync(path.join(__dirname, '..', 'code.gs'), 'utf8');
    vm.runInContext(source, context);
    context.openDb_ = () => spreadsheet;
    context.getUsersAll_ = () => [
        { Role: 'STUDENT', Enrollment: 'E100', Name: 'Ada Student', Semester: '5' },
        { Role: 'STUDENT', Enrollment: 'E101', Name: 'Grace Student', Semester: '5' },
        { Role: 'STUDENT', Enrollment: 'E200', Name: 'Other Semester', Semester: '6' },
        { Role: 'FACULTY', Enrollment: 'F100', Name: 'Not a student', Semester: '5' }
    ];
    context.getFacultyEmailForUser_ = user => user.email || '';
    context.invalidateCalls = [];
    context.invalidateSheetCache_ = name => context.invalidateCalls.push(name);
    context.formatSubject_ = row => ({
        subjectCode: row['Subject Code'],
        subjectName: row['Subject Name'],
        semester: row.Semester
    });
    context.sheets = sheets;
    context.performanceSheet = sheets[0];
    context.getPerformance = context.getFacultyPerformanceSheet_;
    context.savePerformance = context.saveFacultyPerformanceSheet_;
    return context;
}

test('performance frontend and API scripts parse', () => {
    ['js/app.js', 'js/api.js'].forEach(file => {
        const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
        assert.doesNotThrow(() => new vm.Script(source), file + ' should be valid JavaScript');
    });
});

test('performance field grouping and range hints cover core, assignments, quizzes, and labs', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
    const start = source.indexOf('function facultyPerformanceLabIndex(header) {');
    const end = source.indexOf('\nfunction facultyPerformanceValue(', start);
    assert.ok(start >= 0 && end > start, 'performance column helpers should exist');
    const context = {};
    vm.createContext(context);
    vm.runInContext(source.slice(start, end) +
        '\nthis.columnKind = facultyPerformanceColumnKind; this.columnHint = facultyPerformanceColumnHint;' +
        'this.labIndex = facultyPerformanceLabIndex;', context);

    assert.equal(context.columnKind('Attendance (%)'), 'attendance');
    assert.equal(context.columnKind('MST-1'), 'mst');
    assert.equal(context.columnKind('Assignment 3'), 'assignment');
    assert.equal(context.columnKind('Q2'), 'quiz');
    assert.equal(context.columnKind('Lab Exp 5'), 'lab');
    [['L1', 1], ['L2', 2], ['L3', 3], ['L4', 4], ['L10', 10],
        ['Lab 1', 1], ['Lab 4', 4], ['Lab 10', 10]].forEach(([header, index]) => {
        assert.equal(context.columnKind(header), 'lab', header + ' should be grouped as a lab');
        assert.equal(context.labIndex(header), index, header + ' should map to its lab number');
    });
    assert.equal(context.columnHint('MST-1'), '0-20');
    assert.equal(context.columnHint('MST-2'), '0-30');
    assert.equal(context.columnHint('L5'), '0-10');
});

test('faculty performance UI includes sticky identities, grouped columns, filters, and paging', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
    [
        'data-column-mode="all"',
        'data-column-mode="core"',
        'data-column-mode="assignment-quiz"',
        'data-column-mode="labs"',
        'Labs (L1–L10+)',
        'facultyPerformanceHideEmptyLabs',
        'facultyPerformanceSearch',
        'facultyPerformancePendingOnly',
        'facultyPerformancePageSize',
        'facultyPerformanceUnsavedBadge'
    ].forEach(control => assert.ok(html.includes(control), control + ' should be available'));
    assert.match(css, /\.faculty-performance-table thead\s*\{\s*position:\s*sticky;\s*top:\s*0;\s*z-index:\s*3;/);
    assert.match(css, /\.faculty-performance-table \.faculty-performance-sticky-1\s*\{\s*left:\s*0;/);
    assert.match(css, /\.faculty-performance-table \.faculty-performance-sticky-2\s*\{\s*left:\s*142px;/);
    assert.match(css, /\.faculty-performance-input\s*\{\s*width:\s*72px;/);
    assert.match(html, /id="facultyPerformanceTableWrap"[^>]*aria-busy="false"[\s\S]*?id="facultyPerformanceLoading"[\s\S]*?Fetching Data\.\.\./);
    const mobileTableStyles = css.slice(
        css.indexOf('.faculty-performance-column-hint {'),
        css.indexOf('\n.registrar-toolbar', css.indexOf('.faculty-performance-column-hint {'))
    );
    assert.match(mobileTableStyles, /@media \(max-width: 640px\)[\s\S]*?faculty-performance-sticky-1,[\s\S]*?faculty-performance-sticky-2\s*\{\s*position:\s*static/);
    assert.match(mobileTableStyles, /\.faculty-performance-table \.faculty-performance-input\s*\{[^}]*height:\s*40px/);
    assert.match(css, /\.faculty-performance-table-wrap\s*\{[^}]*position:\s*relative[^}]*min-height:\s*180px/);
    assert.match(css, /\.faculty-performance-loading\s*\{[^}]*position:\s*absolute[^}]*inset:\s*0/);
});

test('faculty performance fetch indicator stays inside the panel and does not use the global loading layer', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
    const loadStart = source.indexOf('async function loadFacultyPerformanceRows() {');
    const loadEnd = source.indexOf('\nasync function showFacultyPerformance()', loadStart);
    const showStart = loadEnd;
    const showEnd = source.indexOf('\nfunction refreshFacultyPerformance()', showStart);
    assert.ok(loadStart >= 0 && loadEnd > loadStart && showEnd > showStart);
    const loadingCode = source.slice(loadStart, loadEnd) + source.slice(showStart, showEnd);
    assert.match(loadingCode, /facultyPerformanceSetLoading\(true\)/);
    assert.match(loadingCode, /facultyPerformanceSetLoading\(false\)/);
    assert.doesNotMatch(loadingCode, /\$\('loading'\)/);
    assert.match(source, /function facultyPerformanceSetLoading\(loading\)[\s\S]*?facultyPerformanceLoading[\s\S]*?facultyPerformanceTableWrap/);
});

const faculty = {
    role: 'FACULTY',
    email: 'teacher@example.com',
    name: 'Teacher',
    loginId: 'T100'
};

test('faculty read is assignment-scoped and includes roster entries with dynamic headers', () => {
    const backend = createBackend();
    const response = backend.dispatchAction_('getFacultyPerformanceSheet', {
        facultyEmail: faculty.email,
        subjectCode: 'CS501',
        semester: '5'
    }, faculty);
    assert.deepEqual(Array.from(response.subjects, subject => subject.subjectCode), ['CS501']);
    assert.deepEqual(Array.from(response.rows, row => row.enrollment), ['E100', 'E101'],
        JSON.stringify(response));
    assert.equal(response.rows[0].studentName, 'Ada Student');
    assert.equal(response.rows[0]['Student Name'], 'Ada Student');
    assert.equal(response.rows[0]['MST-1'], '17');
    assert.equal(response.rows[0]['Calculated'], '52');
    assert.equal(response.rows[1]['Attendance'], '');
    assert.ok(Array.from(response.editableColumns).includes('MST-1'));
    assert.ok(!Array.from(response.editableColumns).includes('Calculated'));
    assert.ok(!Array.from(response.editableColumns).includes('Enrollment No.'));

    const mentorResponse = backend.getPerformance({
        facultyEmail: faculty.email,
        subjectCode: 'CS501',
        semester: '5'
    }, { role: 'Mentor', email: faculty.email, loginId: 'MTR1' });
    assert.deepEqual(Array.from(mentorResponse.rows, row => row.enrollment), ['E100', 'E101']);
});

test('save updates only edited cells and appends new keyed rows without touching other columns', () => {
    const backend = createBackend();
    const sheet = backend.performanceSheet;
    const updated = backend.dispatchAction_('saveFacultyPerformanceSheet', {
        facultyEmail: faculty.email,
        subjectCode: 'CS501',
        semester: '5',
        rows: [{
            enrollment: 'E100',
            subjectCode: 'CS501',
            values: { Attendance: '90%' }
        }]
    }, faculty);

    assert.equal(updated.updatedRows, 1);
    assert.deepEqual(sheet.writes, [{ row: 2, column: 6, value: '90%' }]);
    assert.equal(sheet.values[1][7], '');
    assert.equal(sheet.values[1][11], 52);
    assert.equal(sheet.formulas[1][11], '=SUM(G2:K2)');

    const inserted = backend.savePerformance({
        facultyEmail: faculty.email,
        subjectCode: 'CS501',
        semester: '5',
        rows: [{
            enrollment: 'E101',
            studentName: 'Grace Student',
            semester: '5',
            subjectCode: 'CS501',
            values: { 'MST-1': '18' }
        }]
    }, faculty);

    assert.equal(inserted.insertedRows, 1);
    assert.deepEqual(sheet.values[2], [
        'E101', 'Grace Student', 'CS501', 'Data Structures', '5', '', '18', '', '', '', '', ''
    ]);
    assert.equal(sheet.formatsCopied.length, 1);
    assert.deepEqual(backend.invalidateCalls, ['Student_Performance', 'Student_Performance']);
});

test('faculty cannot read or save another faculty subject; HOD and ADMIN cannot access performance entry', () => {
    const backend = createBackend();
    assert.throws(() => backend.getPerformance({
        facultyEmail: faculty.email,
        subjectCode: 'CS502',
        semester: '5'
    }, faculty), /not assigned/);
    assert.throws(() => backend.getPerformance({
        facultyEmail: 'other@example.com',
        subjectCode: 'CS501',
        semester: '5'
    }, faculty), /does not match/);
    assert.throws(() => backend.savePerformance({
        facultyEmail: faculty.email,
        subjectCode: 'CS502',
        semester: '5',
        rows: []
    }, faculty), /not assigned/);
    assert.throws(() => backend.getPerformance({}, { role: 'STUDENT', email: 'student@example.com' }),
        /Only Faculty or Mentors/);

    ['HOD', 'ADMIN'].forEach(role => {
        const manager = { role: role, email: role.toLowerCase() + '@example.com' };
        assert.throws(() => backend.getPerformance({
            subjectCode: 'CS502', semester: '5'
        }, manager), /Only Faculty or Mentors/);
        assert.throws(() => backend.savePerformance({
            subjectCode: 'CS501', semester: '5', rows: []
        }, manager), /Only Faculty or Mentors/);
    });
});

test('staff performance navigation hides the view for HOD/Admin and redirects direct calls to Student Profiles', async () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
    const navStart = source.indexOf('function setupStaffNav() {');
    const navEnd = source.indexOf("\n$('fdpr-fac')", navStart);
    const showStart = source.indexOf('async function showFacultyPerformance() {');
    const showEnd = source.indexOf('\nfunction refreshFacultyPerformance()', showStart);
    assert.ok(navStart >= 0 && navEnd > navStart && showEnd > showStart);
    assert.match(source, /function staffProfilesAvailableToRole\(role\) \{[\s\S]*?'FACULTY', 'HOD', 'ADMIN'[\s\S]*?\}/);
    assert.match(source, /if \(staffProfilesAvailableToRole\(role\)\) \{[\s\S]*?\$\('btnStaffProf'\)\.classList\.remove\('hidden'\)/);
    const navCode = source.slice(navStart, navEnd);
    const showCode = source.slice(showStart, showEnd);

    ['HOD', 'ADMIN', 'FACULTY', 'MENTOR'].forEach(role => {
        const elements = Object.create(null);
        const element = id => elements[id] || (elements[id] = {
            innerText: '',
            classList: {
                classes: new Set(),
                add(name) { this.classes.add(name); },
                remove(name) { this.classes.delete(name); },
                contains(name) { return this.classes.has(name); },
                toggle(name, force) {
                    if (force) this.classes.add(name);
                    else this.classes.delete(name);
                }
            }
        });
        const context = {
            $: element,
            fillSemSelect() {},
            isHodAdmin: () => role === 'HOD' || role === 'ADMIN'
        };
        vm.createContext(context);
        vm.runInContext(navCode, context);
        context.setupStaffNav();
        assert.equal(element('btnFacultyPerformance').classList.contains('hidden'),
            role === 'HOD' || role === 'ADMIN', role + ' navigation visibility');
    });

    for (const role of ['HOD', 'ADMIN']) {
        let redirected = false;
        const context = {
            isHodAdmin: () => true,
            showStaffProfiles(force) {
                assert.equal(force, false);
                redirected = true;
                return 'Student Profiles';
            },
            facultyPerformanceSaving: false,
            facultyPerformanceRequestId: 0,
            facultyPerformanceHasUnsavedChanges() {
                assert.fail('manager view calls must redirect before checking editable state');
            }
        };
        vm.createContext(context);
        vm.runInContext(showCode, context);
        assert.equal(await context.showFacultyPerformance(), 'Student Profiles', role);
        assert.equal(redirected, true, role + ' direct access should redirect');
    }

    const facultyElements = Object.create(null);
    const facultyElement = id => facultyElements[id] || (facultyElements[id] = {
        classList: {
            add() {}, remove() {}, contains() { return false; }
        },
        appendChild() {},
        innerHTML: '',
        innerText: '',
        disabled: false
    });
    const facultyContext = {
        isHodAdmin: () => false,
        facultyPerformanceSaving: false,
        facultyPerformanceRequestId: 0,
        facultyPerformanceHasUnsavedChanges: () => false,
        facultyPerformanceSelectedSubject: () => null,
        facultyPerformanceSubjectKey: () => '',
        facultyPerformanceSelectedKey: '',
        facultyPerformanceSubjects: [],
        facultyPerformanceRows: [],
        facultyPerformanceEditableColumns: [],
        facultyPerformancePage: 1,
        currentUser: { email: 'teacher@example.com' },
        hideAllViews() {},
        $: facultyElement,
        setMsg() {},
        facultyPerformanceSetLoading() {},
        facultyPerformanceUpdatePagination() {},
        facultyPerformanceUpdateSaveButton() {},
        assertMutationSucceeded: value => value,
        apiCall: async () => ({ subjects: [] }),
        Option: function (label, value) { this.label = label; this.value = value; },
        window: {}
    };
    vm.createContext(facultyContext);
    vm.runInContext(showCode, facultyContext);
    await facultyContext.showFacultyPerformance();
    assert.equal(facultyElement('facultyPerformancePanel').classList.contains('hidden'), false);
    assert.equal(facultyElement('viewTitle').innerText, 'Student Performance Entry');
});

test('save rejects formula input and duplicate enrollment-subject sheet rows', () => {
    const backend = createBackend();
    assert.throws(() => backend.savePerformance({
        subjectCode: 'CS501',
        semester: '5',
        rows: [{ enrollment: 'E100', values: { 'MST-1': '=1+1' } }]
    }, faculty), /Formula values are not allowed/);
    assert.throws(() => backend.savePerformance({
        subjectCode: 'CS501',
        semester: '5',
        rows: [{ enrollment: 'E100', values: { Calculated: '99' } }]
    }, faculty), /not editable/);

    backend.performanceSheet.values.push(backend.performanceSheet.values[1].slice());
    backend.performanceSheet.formulas.push(backend.performanceSheet.formulas[1].slice());
    assert.throws(() => backend.savePerformance({
        subjectCode: 'CS501',
        semester: '5',
        rows: [{ enrollment: 'E100', values: { 'MST-1': '19' } }]
    }, faculty), /Multiple Student_Performance rows match/);
});
