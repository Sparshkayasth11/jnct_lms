const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');

function createStudentViewContext() {
    const normalizeStart = appSource.indexOf('function normalizeSem(val) {');
    const normalizeEnd = appSource.indexOf('\nfunction studentAnnouncementSemesterValue', normalizeStart);
    const helperStart = appSource.indexOf('function isInternshipOrProject(entry) {');
    const helperEnd = appSource.indexOf('\nfunction mentorInternshipProjectRole', helperStart);
    assert.ok(normalizeStart >= 0 && normalizeEnd > normalizeStart, 'semester normalizer should exist');
    assert.ok(helperStart >= 0 && helperEnd > helperStart, 'student performance filters should exist');

    const context = {
        currentUser: { role: 'STUDENT', semester: 'Sem 7' },
        studentData: { details: { Semester: 'Sem 7' } },
        studentInternshipProjectExamData: null,
        normalizeAppRole: role => String(role || '').trim().toUpperCase(),
        normalizeListResponse: value => Array.isArray(value) ? value : [],
        subjectField: (entry, names) => {
            if (!entry || typeof entry !== 'object') return '';
            const keys = Object.keys(entry);
            for (const name of names) {
                const normalizedName = name.toLowerCase().replace(/[^a-z0-9]/g, '');
                const key = keys.find(candidate =>
                    candidate.toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedName
                );
                const value = key === undefined ? null : entry[key];
                if (value !== null && value !== undefined && String(value).trim()) {
                    return String(value).trim();
                }
            }
            return '';
        }
    };
    context.studentAnnouncementSemesterValue = () =>
        context.studentData.details.Semester || context.currentUser.semester || '';
    vm.createContext(context);
    vm.runInContext(appSource.slice(normalizeStart, normalizeEnd), context);
    vm.runInContext(appSource.slice(helperStart, helperEnd) +
        '\nthis.performanceFilter = studentPerformanceSubjects;' +
        '\nthis.isInternshipOrProject = isInternshipOrProject;', context);
    return context;
}

const sampleEntries = [
    { subjectCode: 'AD-701', subjectName: 'AI for Computer Vision' },
    { subjectCode: 'AD-701 DC', subjectName: 'Data Communications' },
    { subjectCode: 'AD-702(B)', subjectName: 'Business Intelligence' },
    { subjectCode: 'AD-702(A)', subjectName: 'Other department elective' },
    { subjectCode: 'AD-702(C)', subjectName: 'Other department elective' },
    { subjectCode: 'AD-702(D)', subjectName: 'Other department elective' },
    { subjectCode: 'AD-703(A)', subjectName: 'Data Visualization' },
    { subjectCode: 'AD-703(B)', subjectName: 'Other open elective' },
    { subjectCode: 'AD-703(C)', subjectName: 'Other open elective' },
    { subjectCode: 'AD-703(D)', subjectName: 'Other open elective' },
    { subjectCode: 'AD-607', subjectName: 'Major Project' },
    { subjectCode: 'AD-706', subjectName: 'Industrial Training' },
    { subjectCode: 'AD-501', subjectName: 'Operating Systems' },
    { subjectCode: 'AD-502', subjectName: 'Project Management' },
    { subjectCode: 'AD-503', subjectName: 'Training Data Analysis' },
    { subjectCode: 'AD-504', subjectName: 'Internship' },
    { subjectCode: 'AD-505', subjectName: 'Major Project' },
    { subjectCode: 'AD-506', subjectName: 'Minor Project' },
    { subjectCode: 'AD-507', subjectName: 'Project - I' },
    { subjectCode: 'AD-508', subjectName: 'Project II' },
    { subjectCode: 'AD-509', subjectName: 'Duplicate regular subject' }
];

test('Internship and project matcher recognizes requested titles and known course codes', () => {
    const context = createStudentViewContext();
    const excluded = sampleEntries.filter(entry => context.isInternshipOrProject(entry))
        .map(entry => entry.subjectCode);
    assert.deepEqual(Array.from(excluded), [
        'AD-607', 'AD-706', 'AD-503', 'AD-504', 'AD-505', 'AD-506', 'AD-507', 'AD-508'
    ]);
    assert.equal(context.isInternshipOrProject({ code: 'ad-501', title: 'Industrial Training' }), true);
    assert.equal(context.isInternshipOrProject({ subjectName: 'AD-706' }), true);
    assert.equal(context.isInternshipOrProject({ subjectCode: 'AD-502', subjectName: 'Project Management' }), false);
});

test('all semesters exclude internship and project rows while Semester 7 keeps only unique allowlisted subjects', () => {
    const context = createStudentViewContext();
    const performanceRows = sampleEntries.concat([
        { subjectCode: 'AD-701', subjectName: 'Duplicate AD-701 row' }
    ]);
    context.studentData.details.Semester = 'Semester 5';
    const semesterFive = Array.from(context.performanceFilter(performanceRows), entry => entry.subjectCode);
    assert.ok(semesterFive.includes('AD-701 DC'));
    assert.ok(semesterFive.includes('AD-502'));
    assert.ok(semesterFive.includes('AD-509'));
    assert.equal(semesterFive.some(code => ['AD-607', 'AD-706', 'AD-503', 'AD-504',
        'AD-505', 'AD-506', 'AD-507', 'AD-508'].includes(code)), false);

    context.studentData.details.Semester = '7th';
    const semesterSeven = Array.from(context.performanceFilter(performanceRows), entry => entry.subjectCode);
    assert.deepEqual(semesterSeven, ['AD-701', 'AD-702(B)', 'AD-703(A)']);
});

test('Student MY SUBJECTS navigation uses the same filter and Semester 7 deduplication', () => {
    const context = createStudentViewContext();
    const nav = {
        innerHTML: '',
        children: [],
        appendChild(element) { this.children.push(element); }
    };
    context.$ = id => id === 'studentSubjectNavs' ? nav : null;
    context.refreshStudentInternshipProjectBadge = () => {};
    context.document = {
        createElement: () => ({
            dataset: {},
            children: [],
            appendChild(value) { this.children.push(value); }
        }),
        createTextNode: value => ({ textContent: value })
    };
    const navStart = appSource.indexOf('function renderStudentSubjectNav(performance) {');
    const navEnd = appSource.indexOf('\nfunction normalizeHodProfiles', navStart);
    assert.ok(navStart >= 0 && navEnd > navStart, 'student subject navigation renderer should exist');
    vm.runInContext(appSource.slice(navStart, navEnd), context);
    context.renderStudentSubjectNav(sampleEntries.concat([
        { subjectCode: 'AD-701', subjectName: 'Duplicate AD-701 row' }
    ]));
    assert.deepEqual(Array.from(nav.children, button => button.dataset.sub),
        ['AD-701', 'AD-702(B)', 'AD-703(A)']);
});

test('My Performance filters rows before building both pills and the overview table', () => {
    const start = appSource.indexOf('function showStudentPerformance(forceRefresh) {');
    const end = appSource.indexOf('\nfunction renderStudentSubjectNav', start);
    const renderer = appSource.slice(start, end);
    assert.match(renderer, /\.filter\(studentPerformanceSubjectVisible\)/);
    assert.match(renderer, /const tabRows = .*subjects\.map/);
    assert.match(renderer, /const tableRows = subjects\.map/);
});
