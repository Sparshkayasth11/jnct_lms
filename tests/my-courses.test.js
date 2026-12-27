const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const coursesSource = fs.readFileSync(path.join(root, 'js', 'courses.js'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');

function loadCourseAllowlistHelpers() {
    const appStart = appSource.indexOf('function normalizeSem(val) {');
    const appEnd = appSource.indexOf('\nfunction studentAnnouncementSemesterValue', appStart);
    const courseStart = coursesSource.indexOf('const SEMESTER_SEVEN_MY_COURSES = [');
    const courseEnd = coursesSource.indexOf('\nfunction renderMyCourses(courses)', courseStart);
    assert.ok(appStart >= 0 && appEnd > appStart, 'semester normalizer should exist in app.js');
    assert.ok(courseStart >= 0 && courseEnd > courseStart, 'course allowlist helpers should exist in courses.js');

    const context = {
        currentUser: { role: 'student', semester: 'Semester 7' },
        studentData: { details: { Semester: 'Semester 7' } },
        getUserRole: user => String(user && user.role || '').toUpperCase(),
        normalizeListResponse: value => Array.isArray(value) ? value : [],
        isExamCourseSubject: value => Boolean(value && typeof value === 'object'),
        normalizedSubjectCode: value => String(value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, ''),
        subjectField: (subject, names) => {
            if (!subject || typeof subject !== 'object') return '';
            const keys = Object.keys(subject);
            for (const name of names) {
                const normalizedName = name.toLowerCase().replace(/[^a-z0-9]/g, '');
                const key = keys.find(item =>
                    item.toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedName
                );
                const value = key === undefined ? null : subject[key];
                if (value !== null && value !== undefined && String(value).trim()) {
                    return String(value).trim();
                }
            }
            return '';
        }
    };
    vm.createContext(context);
    vm.runInContext(appSource.slice(appStart, appEnd), context);
    vm.runInContext(coursesSource.slice(courseStart, courseEnd) +
        '\nthis.filterCourses = myCoursesForCurrentStudent;', context);
    return context;
}

test('Semester 7 students get only the three canonical courses, in order, without variants', () => {
    const helpers = loadCourseAllowlistHelpers();
    const courses = [
        { courseId: 'AD-701', examSubjectCode: 'AD-701', courseTitle: 'Wrong title' },
        { courseId: 'AD-701-DC', examSubjectCode: 'AD-701 DC', courseTitle: 'Data Communications' },
        { courseId: 'AD-702-A', examSubjectCode: 'AD-702(A)', courseTitle: 'Wrong elective' },
        { courseId: 'AD-702-B', examSubjectCode: 'AD-702(B)', courseTitle: 'BI' },
        { courseId: 'AD-702-B-DUP', examSubjectCode: 'AD-702 (B)', courseTitle: 'Duplicate' },
        { courseId: 'AD-702-C', examSubjectCode: 'AD-702(C)', courseTitle: 'Other elective' },
        { courseId: 'AD-703-A', examSubjectCode: 'AD-703(A)', courseTitle: 'Visualization' },
        { courseId: 'AD-703-B', examSubjectCode: 'AD-703(B)', courseTitle: 'Other open elective' },
        { courseId: 'AD-703-C', examSubjectCode: 'AD-703(C)', courseTitle: 'Other open elective' },
        { courseId: 'AD-703-D', examSubjectCode: 'AD-703(D)', courseTitle: 'Other open elective' },
        { courseId: 'AD-607', examSubjectCode: 'AD-607', courseTitle: 'Old course' },
        { courseId: 'AD-606', examSubjectCode: 'AD-606', courseTitle: 'Old course' }
    ];
    const result = helpers.filterCourses(courses);

    assert.equal(result.length, 3);
    assert.deepEqual(Array.from(result, course => course.examSubjectCode),
        ['AD-701', 'AD-702(B)', 'AD-703(A)']);
    assert.deepEqual(Array.from(result, course => course.courseTitle), [
        'AI for Computer Vision', 'Business Intelligence', 'Data Visualization'
    ]);
    assert.deepEqual(Array.from(result, course => course.category), [
        'Department / Theory', 'Department Elective', 'Open Elective'
    ]);
    assert.deepEqual(Array.from(result, course => course.semester), ['7', '7', '7']);
});

test('Semester 5 students and non-student roles keep the existing course filtering', () => {
    const helpers = loadCourseAllowlistHelpers();
    const courses = [
        { courseId: 'AD-501', examSubjectCode: 'AD-501' },
        { courseId: 'AD-507', examSubjectCode: 'AD-507' }
    ];

    helpers.studentData.details.Semester = '5th';
    assert.deepEqual(Array.from(helpers.filterCourses(courses), course => course.courseId),
        ['AD-501', 'AD-507']);
    helpers.studentData.details.Semester = '7';
    helpers.currentUser.role = 'FACULTY';
    assert.deepEqual(Array.from(helpers.filterCourses(courses), course => course.courseId),
        ['AD-501', 'AD-507']);
});

test('My Courses badge is updated from the allowlisted rendered array', () => {
    assert.match(coursesSource, /myCourses = myCoursesForCurrentStudent\(courses\);\s*updateCourseCount\(myCourses\.length\)/);
    assert.match(coursesSource, /const currentCourseScope = currentEnrollment \+ '\\|' \+ studentCourseSemester\(\)/);
});
