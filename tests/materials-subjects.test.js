const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

class MockSheet {
    constructor(name, rows) {
        this.name = name;
        this.rows = rows;
    }

    getName() {
        return this.name;
    }

    getLastRow() {
        return this.rows.length;
    }

    getLastColumn() {
        return this.rows.reduce((max, row) => Math.max(max, row.length), 0);
    }

    getRange(row, column, rowCount, columnCount) {
        return {
            getValues: () => Array.from({ length: rowCount }, (_, rowOffset) =>
                Array.from({ length: columnCount }, (_, columnOffset) =>
                    (this.rows[row + rowOffset - 1] || [])[column + columnOffset - 1] || ''
                )
            )
        };
    }
}

function createBackend() {
    const sheets = [
        new MockSheet('Subjects', [
            ['Code', 'Name', 'Sem', 'FacultyId', 'FacultyName', 'FacultyEmail'],
            ['AD-101', 'Fundamentals', '1', 'F1', 'Faculty One', 'one@example.com'],
            ['AD-305', 'Database Systems', '3', 'F2', 'Faculty Two', 'two@example.com']
        ]),
        new MockSheet('Assign_Subjects', [
            ['FacultyId', 'FacultyEmail', 'SubjectCode', 'SubjectName', 'Semester'],
            ['F1', 'one@example.com', 'AD-101', 'Fundamentals', '1'],
            ['F2', 'two@example.com', 'AD-501', 'Machine Learning', '5']
        ]),
        new MockSheet('Scheme_Syllabus', [
            ['Subject Code', 'Subject Name', 'Semester'],
            ['AD-701', 'Data Visualization', '7']
        ]),
        new MockSheet('Course_Content', [
            ['CourseId', 'CourseTitle', 'Week', 'ModuleJson'],
            ['AD-702', 'Business Intelligence', '1', '{}']
        ]),
        new MockSheet('Subject_Data', [
            ['Subject Code', 'Semester', 'Category', 'Title', 'Link', 'Faculty Email'],
            ['AD-305', '3', 'Notes', 'Database notes', 'https://example.com/notes', 'two@example.com'],
            ['AD-702', '7', 'Assignments', 'BI assignment', 'https://example.com/assignment', 'other@example.com']
        ])
    ];
    const spreadsheet = {
        getSheets: () => sheets,
        getSheetByName: name => sheets.find(sheet => sheet.getName() === name) || null
    };
    const context = {};
    vm.createContext(context);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'code.gs'), 'utf8'), context);
    context.openDb_ = () => spreadsheet;
    context.getFacultyEmailForUser_ = user => user.email || '';
    return context;
}

test('HOD and ADMIN Materials endpoint returns the full sorted department catalogue', () => {
    const backend = createBackend();
    ['hOd', 'aDmIn'].forEach(role => {
        const response = backend.dispatchAction_('getSubjectMaterials', {
            sem: 'all',
            facultyId: 'F1',
            facultyEmail: 'one@example.com'
        }, { role: role, loginId: 'F1', email: 'one@example.com' });

        assert.deepEqual(Array.from(response.subjects, subject => subject.code), [
            'AD-101', 'AD-305', 'AD-501', 'AD-701', 'AD-702'
        ]);
        assert.deepEqual(Array.from(response.materials, material => material.subjectCode), [
            'AD-305', 'AD-702'
        ]);
    });
});

test('Manager semester selection includes Course_Content codes and semester materials', () => {
    const backend = createBackend();
    const response = backend.dispatchAction_('getSubjectMaterials', {
        sem: 'Semester 7',
        facultyEmail: 'one@example.com'
    }, { role: 'ADMIN', email: 'one@example.com' });

    assert.deepEqual(Array.from(response.subjects, subject => subject.code), ['AD-701', 'AD-702']);
    assert.deepEqual(Array.from(response.materials, material => material.subjectCode), ['AD-702']);
});

test('HOD role with semester ALL receives department subjects from Semesters 3, 5, and 7', () => {
    const backend = createBackend();
    const response = backend.dispatchAction_('getSubjectMaterials', {
        role: 'HOD',
        semester: 'ALL',
        loginId: 'hod01',
        facultyName: 'HOD User'
    }, { role: 'HOD', loginId: 'hod01', name: 'HOD User' });

    assert.deepEqual(Array.from(response.subjects, subject => subject.sem), [
        '1', '3', '5', '7', '7'
    ]);
    assert.ok(['3', '5', '7'].every(semester =>
        response.subjects.some(subject => String(subject.sem) === semester)
    ));
});

test('Materials subject dropdown sorts all semesters and strictly filters a selected semester', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'courses.js'), 'utf8');
    const start = source.indexOf('function normalizedSubjectCode(value) {');
    const end = source.indexOf('\nfunction fillSubjectDropdowns(subjects)', start);
    const selectStart = source.indexOf('function fillStaffSubjectSelect() {');
    const selectEnd = source.indexOf('\nfunction logMySubjectsDebug()', selectStart);
    assert.ok(start >= 0 && end > start && selectStart >= 0 && selectEnd > selectStart);

    function runFilter(semester) {
        const elements = {
            staffSemFilter: { value: semester },
            staffSubSelect: {
                value: '',
                children: [],
                set innerHTML(value) {
                    this.children = [];
                    this.value = '';
                },
                appendChild(option) {
                    this.children.push(option);
                    if (!this.value) this.value = option.value;
                }
            },
            staffMaterialsGrid: { innerHTML: '' },
            staffSubInfo: { innerText: '' },
            viewTitle: { innerText: '' }
        };
        const context = {
            staffData: {
                subjects: [
                    { code: 'AD-701', name: 'Visualization', sem: '7' },
                    { code: 'AD-305', name: 'Database Systems', sem: '3' },
                    { code: 'AD-501', name: 'Machine Learning', sem: '5' }
                ]
            },
            normalizeStaffSubjectData: value => value,
            normalizeListResponse: value => Array.isArray(value) ? value : [],
            isHodAdmin: () => true,
            $: id => elements[id],
            Option: function (label, value) { return { label: label, value: value }; },
            renderStaffSubject() {}
        };
        vm.createContext(context);
        vm.runInContext(source.slice(start, end) + source.slice(selectStart, selectEnd) +
            '\nthis.fill = fillStaffSubjectSelect;', context);
        context.fill();
        return elements.staffSubSelect.children.map(option => option.value);
    }

    assert.deepEqual(runFilter('All Semesters'), ['AD-305', 'AD-501', 'AD-701']);
    assert.deepEqual(runFilter('Semester 5'), ['AD-501']);
});

test('Materials API normalization retains subject catalogs beside items and alternate response keys', () => {
    const apiSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'api.js'), 'utf8');
    const responsePayloadStart = apiSource.indexOf('function responsePayload(res, fields) {');
    const listStart = apiSource.indexOf('function normalizeListResponse(res) {');
    const listEnd = apiSource.indexOf('\nfunction ', listStart + 10);
    const fieldStart = apiSource.indexOf('function apiNormalizedKey(value) {');
    const fieldEnd = apiSource.indexOf('\nfunction apiSubjectList(value)', fieldStart);
    const catalogueStart = apiSource.indexOf('function subjectCatalogueResponseRows(value, depth) {');
    const catalogueEnd = apiSource.indexOf('\nfunction normalizeAnnouncementsResponse', catalogueStart);
    const materialsStart = apiSource.indexOf('function normalizeSubjectMaterialsResponse(res) {');
    const materialsEnd = apiSource.indexOf('\nfunction normalizeTasksResponse', materialsStart);
    assert.ok(responsePayloadStart >= 0 && listStart > responsePayloadStart && listEnd > listStart);
    assert.ok(fieldStart >= 0 && fieldEnd > fieldStart && catalogueStart > 0 && catalogueEnd > catalogueStart);
    assert.ok(materialsStart > 0 && materialsEnd > materialsStart);

    const context = {};
    vm.createContext(context);
    vm.runInContext(
        apiSource.slice(responsePayloadStart, responsePayloadStart + apiSource.slice(responsePayloadStart).indexOf('\nfunction normalizeListResponse')) +
        apiSource.slice(listStart, listEnd) +
        apiSource.slice(fieldStart, fieldEnd) +
        apiSource.slice(catalogueStart, catalogueEnd) +
        apiSource.slice(materialsStart, materialsEnd) +
        '\nthis.normalizeMaterials = normalizeSubjectMaterialsResponse;',
        context
    );
    const subjectRows = [
        { subjectCode: 'AD-305', subjectName: 'OOPM', semester: '3' },
        { code: 'AD-501', name: 'Machine Learning', sem: '5' },
        { courseId: 'AD-701', courseTitle: 'Visualization', semester: '7' }
    ];
    const materials = [{ subjectCode: 'AD-305', category: 'Notes', title: 'Chapter 1' }];
    const normalized = context.normalizeMaterials({
        subjects: subjectRows,
        items: materials,
        materials: materials
    });
    assert.deepEqual(Array.from(normalized.subjects, subject => subject.subjectCode || subject.code || subject.courseId),
        ['AD-305', 'AD-501', 'AD-701']);
    assert.deepEqual(Array.from(normalized.items, item => item.subjectCode), ['AD-305']);

    ['catalog', 'materialsSubjects', 'rows'].forEach(key => {
        const alternate = context.normalizeMaterials({ items: materials, data: { [key]: subjectRows } });
        assert.deepEqual(Array.from(alternate.subjects, subject =>
            subject.subjectCode || subject.code || subject.courseId), ['AD-305', 'AD-501', 'AD-701']);
    });
});

test('HOD Tools loading indicator is scoped to the panel and requests settle in parallel', () => {
    const appSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    assert.match(html, /id="adminToolsLoading"[\s\S]*?Loading HOD &amp; Admin tools/);
    const loaderStart = appSource.indexOf('async function loadAdminToolsData(force, bootstrapResponse) {');
    const loaderEnd = appSource.indexOf('\nasync function showAdminPanel', loaderStart);
    const panelStart = loaderEnd;
    const panelEnd = appSource.indexOf('\nasync function submitAssignment()', panelStart);
    assert.ok(loaderStart >= 0 && loaderEnd > loaderStart && panelEnd > panelStart);
    const adminLoader = appSource.slice(loaderStart, panelEnd);
    assert.match(adminLoader, /Promise\.allSettled/);
    assert.match(adminLoader, /\$\('adminToolsLoading'\)/);
    assert.doesNotMatch(adminLoader, /\$\('loading'\)/);
});

test('Faculty Materials endpoint remains assignment-scoped even if the request claims ADMIN', () => {
    const backend = createBackend();
    const response = backend.dispatchAction_('getSubjectMaterials', {
        role: 'ADMIN',
        facultyId: 'F1',
        facultyEmail: 'one@example.com',
        sem: 'all'
    }, { role: 'FACULTY', loginId: 'F1', email: 'one@example.com' });

    assert.deepEqual(Array.from(response.subjects, subject => subject.code), ['AD-101']);
});
