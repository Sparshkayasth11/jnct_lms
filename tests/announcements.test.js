const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
const backendSource = fs.readFileSync(path.join(__dirname, '..', 'code.gs'), 'utf8');
const helperStart = appSource.indexOf('function normalizeSem(val) {');
const helperEnd = appSource.indexOf('\nfunction renderAnnouncements(', helperStart);
assert.ok(helperStart >= 0 && helperEnd > helperStart, 'announcement filtering helpers should exist in app.js');

function loadAnnouncementHelpers() {
    const context = {
        currentUser: { role: 'STUDENT' },
        studentData: { details: { Sem: 'Semester 5' } },
        getUserRole: user => String(user.role || '').toUpperCase(),
        normalizeListResponse: items => Array.isArray(items) ? items : []
    };
    vm.createContext(context);
    vm.runInContext(appSource.slice(helperStart, helperEnd) +
        '\nthis.normalize = normalizeSem; this.visible = announcementsForCurrentRole;', context);
    return context;
}

test('student announcements match normalized semesters and all-semester aliases only', () => {
    const helpers = loadAnnouncementHelpers();
    assert.deepEqual([
        'Semester 5', 'Sem 5', '5th', '5', 5, '  Semester 5  ',
        'All', 'ALL', 'All Semesters', 'All Students (All Semesters)', '*', ' * '
    ].map(helpers.normalize), [
        '5', '5', '5', '5', '5', '5', 'all', 'all', 'all', 'all', 'all', 'all'
    ]);
    const visible = helpers.visible([
        { sem: 'Sem 5', title: 'semester match' },
        { Semester: '5th', title: 'ordinal match' },
        { Semester: 5, title: 'numeric semester' },
        { semester: 'all', title: 'all' },
        { sem: 'all semesters', title: 'all semesters' },
        { Semester: 'All Students (All Semesters)', title: 'all students all semesters' },
        { Semester: '*', title: 'wildcard all' },
        { sem: 'Sem 7', title: 'other semester' },
        { sem: '', title: 'missing semester' }
    ]);

    assert.deepEqual(Array.from(visible, item => item.title), [
        'semester match', 'ordinal match', 'numeric semester', 'all', 'all semesters',
        'all students all semesters', 'wildcard all'
    ]);
});

test('students with no semester see only all-semester announcements', () => {
    const helpers = loadAnnouncementHelpers();
    helpers.studentData.details.Sem = ' ';
    const visible = helpers.visible([
        { sem: '5', title: 'semester-specific' },
        { sem: 'ALL', title: 'all-semester' },
        { sem: '', title: 'unscoped' }
    ]);

    assert.deepEqual(Array.from(visible, item => item.title), ['all-semester']);
});

test('faculty, HOD, and admin retain announcements across every semester', () => {
    const helpers = loadAnnouncementHelpers();
    const announcements = [
        { sem: '5', title: 'semester 5' },
        { sem: '7', title: 'semester 7' },
        { sem: '', title: 'unscoped' }
    ];

    ['FACULTY', 'HOD', 'ADMIN'].forEach(role => {
        helpers.currentUser.role = role;
        assert.deepEqual(Array.from(helpers.visible(announcements), item => item.title),
            ['semester 5', 'semester 7', 'unscoped']);
    });
});

function loadAnnouncementBackendHelpers() {
    const start = backendSource.indexOf('function announcementPostingRules_(session) {');
    const end = backendSource.indexOf('\nfunction appendAnnouncementRow_(record)', start);
    assert.ok(start >= 0 && end > start, 'announcement access helpers should exist in code.gs');
    const context = {
        sessionRole_: session => String(session && session.role || '').toUpperCase(),
        isHodAdminSession_: session => /^(HOD|ADMIN)$/.test(
            String(session && session.role || '').toUpperCase()
        ),
        normSemester_: value => {
            const text = String(value || '').trim().toLowerCase();
            const compact = text.replace(/[^a-z0-9]/g, '');
            if (!compact || compact === '*' ||
                /^all(?:students)?(?:all)?(?:sem(?:ester)?s?)?$/.test(compact)) return 'all';
            const match = text.match(/\d+/);
            return match ? String(Number(match[0])) : text;
        },
        val_: (record, keys) => {
            const values = Object.keys(record || {});
            const key = values.find(name =>
                keys.some(alias => name.toLowerCase().replace(/[^a-z0-9]/g, '') ===
                    alias.toLowerCase().replace(/[^a-z0-9]/g, ''))
            );
            return key ? String(record[key] || '').trim() : '';
        }
    };
    vm.createContext(context);
    vm.runInContext(backendSource.slice(start, end) + `
        this.postingRules = announcementPostingRules_;
        this.canPost = announcementCanPost_;
        this.visibleRows = announcementRowsForSession_;
    `, context);
    return context;
}

test('Faculty can post to all or a specific semester while students cannot post', () => {
    const helpers = loadAnnouncementBackendHelpers();
    const faculty = { role: 'FACULTY' };

    assert.deepEqual(JSON.parse(JSON.stringify(helpers.postingRules(faculty))), {
        all: true,
        sems: ['1', '2', '3', '4', '5', '6', '7', '8']
    });
    assert.equal(helpers.canPost(faculty, 'ALL'), true);
    assert.equal(helpers.canPost(faculty, 'Semester 5'), true);
    assert.equal(helpers.canPost(faculty, '*'), true);
    assert.equal(helpers.canPost(faculty, '9'), false);
    assert.equal(helpers.canPost({ role: 'HOD' }, 'ALL'), true);
    assert.equal(helpers.canPost({ role: 'ADMIN' }, '8'), true);
    assert.equal(helpers.canPost({ role: 'STUDENT' }, 'ALL'), false);
    assert.equal(helpers.canPost({ role: 'STUDENT' }, '5'), false);
});

test('staff see all announcement rows while students see only ALL or their own semester', () => {
    const helpers = loadAnnouncementBackendHelpers();
    const rows = [
        { Semester: 'Sem 5', Title: 'semester match' },
        { Semester: '5th', Email: '', Title: 'blank author' },
        { Sem: '7', Title: 'other semester' },
        { Sem: 'All Students (All Semesters)', Title: 'all semester' },
        { Sem: '*', Title: 'wildcard all' },
        { Sem: '', Title: 'unscoped' }
    ];

    assert.equal(helpers.visibleRows(rows, { role: 'FACULTY' }).length, 6);
    assert.deepEqual(Array.from(helpers.visibleRows(rows, {
        role: 'STUDENT', semester: 'Semester 5'
    }), row => row.Title), ['semester match', 'blank author', 'all semester', 'wildcard all']);
    assert.deepEqual(Array.from(helpers.visibleRows(rows, {
        role: 'STUDENT', semester: ''
    }), row => row.Title), ['all semester', 'wildcard all']);
});

test('backend semester normalization accepts the same semester and ALL aliases', () => {
    const start = backendSource.indexOf('function normalizeSem(value) {');
    const end = backendSource.indexOf('\nfunction sheetNameKey_', start);
    assert.ok(start >= 0 && end > start, 'backend semester normalizer should exist in code.gs');
    const context = {
        norm_: value => String(value === undefined || value === null ? '' : value).trim().toLowerCase()
    };
    vm.createContext(context);
    vm.runInContext(backendSource.slice(start, end) +
        '\nthis.normalize = normalizeSem; this.normalizeLegacy = normSemester_;', context);

    assert.deepEqual([
        'Semester 5', 'Sem 5', '5th', '5', 5, '  Semester 5  ',
        'All', 'ALL', 'All Semesters', 'All Students (All Semesters)', '*', ' * '
    ].map(context.normalize), [
        '5', '5', '5', '5', '5', '5', 'all', 'all', 'all', 'all', 'all', 'all'
    ]);
    assert.equal(context.normalizeLegacy(''), 'all');
});

test('announcement posting fills existing header aliases without changing sheet columns', () => {
    const start = backendSource.indexOf('function appendAnnouncementRow_(record) {');
    const end = backendSource.indexOf('\nfunction formatAnnouncement_', start);
    assert.ok(start >= 0 && end > start, 'announcement sheet writer should exist in code.gs');
    const headers = [
        'Announcement_ID', 'Email', 'CreatedAt', 'TargetSemester', 'Heading',
        'Body', 'URL', 'Posted_By', 'Author', 'Extra'
    ];
    let written = null;
    const context = {
        SHEET_NAMES: { ANNOUNCEMENTS: 'Announcements' },
        findExistingSheet_: () => ({
            getLastRow: () => 1,
            getLastColumn: () => headers.length,
            getRange: () => ({ getValues: () => [headers] }),
            appendRow: values => { written = values; }
        }),
        headerKey_: value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, ''),
        invalidateSheetCache_: () => {}
    };
    vm.createContext(context);
    vm.runInContext(backendSource.slice(start, end) +
        '\nthis.append = appendAnnouncementRow_;', context);
    context.append({
        id: 'ANN-1',
        postedBy: 'faculty@example.test',
        facultyEmail: 'faculty@example.test',
        date: '2026-12-27T00:00:00.000Z',
        sem: '5',
        title: 'Update',
        message: 'Important',
        link: 'https://example.test'
    });

    assert.deepEqual(headers, [
        'Announcement_ID', 'Email', 'CreatedAt', 'TargetSemester', 'Heading',
        'Body', 'URL', 'Posted_By', 'Author', 'Extra'
    ]);
    assert.deepEqual(Array.from(written), [
        'ANN-1', 'faculty@example.test', '2026-12-27T00:00:00.000Z', '5',
        'Update', 'Important', 'https://example.test', 'faculty@example.test',
        'faculty@example.test', ''
    ]);
});

test('Faculty Announcements tab enables the shared post form and refresh feedback', () => {
    assert.match(appSource, /As Faculty you can post announcements to all semesters or a specific semester/);
    assert.match(appSource, /showAnnouncementToast\('Posting announcement'/);
    assert.match(appSource, /showAnnouncementToast\('Announcement posted'/);
    assert.match(appSource, /await showStaffAnnouncements\(true\)/);
    assert.match(appSource, /showAnnouncementToast\('Announcement failed'/);
    assert.match(appSource, /email: posterEmail,[\s\S]*?loginId: posterLoginId,[\s\S]*?postedBy: posterIdentity/);
    assert.match(appSource, /const sem = normalizeSem\(\$\('ann-sem'\)\.value\)/);
    assert.match(appSource, /const announcements = announcementsForCurrentRole\(studentData\.announcements\);[\s\S]*?\$\('annCount'\)\.innerText = announcements\.length/);
    assert.match(backendSource, /announcementRowsForSession_\(rows, session\)\.map\(formatAnnouncement_\)/);
    assert.match(backendSource, /announcementCanPost_\(session, requestedSem\)/);
    assert.match(backendSource, /val_\(session, \['email', 'loginId', 'id', 'username'\]\)/);
    assert.match(backendSource, /const sem = normalizedSem;/);
    assert.match(backendSource, /appendAnnouncementRow_\(row\)/);
});