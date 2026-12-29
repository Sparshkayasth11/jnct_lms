const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

class MockSheet {
    constructor(name, values) {
        this.name = name;
        this.values = values || [];
    }

    getName() { return this.name; }
    getLastRow() { return this.values.length; }
    getLastColumn() {
        return this.values.reduce((max, row) => Math.max(max, row.length), 0);
    }

    getRange(row, column, rowCount, columnCount) {
        const sheet = this;
        const rows = rowCount || 1;
        const columns = columnCount || 1;
        return {
            rowNumber: row,
            getValues() {
                return Array.from({ length: rows }, (_, rowOffset) =>
                    Array.from({ length: columns }, (_, columnOffset) => {
                        const value = (sheet.values[row + rowOffset - 1] || [])[column + columnOffset - 1];
                        return value === undefined ? '' : value;
                    })
                );
            },
            getFormulas() {
                return Array.from({ length: rows }, () => Array(columns).fill(''));
            },
            setValue(value) {
                const rowIndex = row - 1;
                const columnIndex = column - 1;
                if (!sheet.values[rowIndex]) sheet.values[rowIndex] = [];
                sheet.values[rowIndex][columnIndex] = value;
            },
            setValues(values) {
                values.forEach((valueRow, rowOffset) => {
                    sheet.values[row + rowOffset - 1] = valueRow.slice();
                });
            }
        };
    }

    appendRow(values) { this.values.push(values.slice()); }

    moveRows(range, destinationIndex) {
        const sourceIndex = range.rowNumber - 1;
        const row = this.values.splice(sourceIndex, 1)[0];
        this.values.splice(destinationIndex - 1, 0, row);
    }
}

function createBackend(options) {
    const sheets = [
        new MockSheet('Student_Performance', [
            ['Enrollment No.', 'Student Name', 'Subject Code', 'Subject Name', 'Semester', 'Marks'],
            ['M100', 'Mentee One', 'AD-607', 'Internship-III', '5', '75'],
            ['M200', 'Other Student', 'AD-706', 'Major Project - I', '5', '88'],
            ['S700', 'Semester Seven', 'AD-706', 'Major Project - I', '7', '91']
        ]),
        new MockSheet('Users', [
            ['Role', 'Enrollment', 'Login ID', 'Name', 'Semester', 'Email'],
            ['STUDENT', 'M100', 'M100', 'Mentee One', '5', 'mentee@example.edu'],
            ['STUDENT', 'S500', 'S500', 'Sem Five Student', 'Semester 5', 'student5@gmail.com'],
            ['STUDENT', 'S700', 'S700', 'Sem Seven Student', '7', 'student7@gmail.com'],
            ['STUDENT', '0131AD231067', '0131AD231067', 'Student Account', '5', 'student@gmail.com'],
            ['FACULTY', '', 'rani01', 'Prof. Rani Kushwaha', '', 'guide@example.edu'],
            ['MENTOR', '', 'MTR1', 'Mentor One', '', 'mentor@example.edu'],
            ['HOD', '', 'HOD1', 'Prof. Suraj Bhan Dangi', '', 'hod@example.edu'],
            ['FACULTY', '0131AD231067', '0131AD231067', 'Mis-tagged Student', '5', 'student@gmail.com'],
            ['', '', '', 'Unclassified Person', '', 'untyped@gmail.com']
        ]),
        new MockSheet('Students_DB', [['Role', 'Enrollment', 'Student_Name', 'Semester', 'Email']])
    ];
    const spreadsheet = {
        getSheets: () => sheets,
        getSheetByName: name => sheets.find(sheet => sheet.getName() === name) || null,
        insertSheet: name => {
            const sheet = new MockSheet(name);
            sheets.push(sheet);
            return sheet;
        }
    };
    const context = {
        console,
        LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
        ContentService: {
            MimeType: { JSON: 'application/json' },
            createTextOutput: text => ({
                text: text,
                setMimeType() { return this; }
            })
        }
    };
    vm.createContext(context);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'code.gs'), 'utf8'), context);
    context.openDb_ = () => spreadsheet;
    context.facultyPerformanceAssignmentRows_ = () => [
        {
            subjectCode: 'AD-701', facultyName: 'Prof. Rani Kushwaha',
            facultyEmail: 'guide@example.edu', facultyId: 'rani01'
        },
        {
            subjectCode: 'AD-702', facultyName: 'DEEPAK SINGH TOMAR',
            facultyEmail: 'deepak@example.edu'
        },
        {
            subjectCode: 'AD-703', facultyName: 'Mis-tagged Student',
            facultyEmail: 'student@gmail.com', facultyId: '0131AD231067'
        }
    ];
    context.mentorSemestersForSession_ = session =>
        session.email === 'mentor@example.edu' ? ['5'] : [];
    if (!options || options.useSheetStudentLoader !== true) {
        context.examFormStudents_ = semester => {
            const students = {
                '5': [
                    { enrollment: 'M100', name: 'Mentee One', semester: '5', mentorEmail: 'mentor@example.edu' },
                    { enrollment: 'M200', name: 'Other Student', semester: '5', mentorEmail: 'other@example.edu' }
                ],
                '7': [{ enrollment: 'S700', name: 'Sem Seven Student', semester: '7' }]
            };
            return students[semester] || [];
        };
    }
    context.examFormMentorMatchesStudent_ = (session, student) =>
        !student.mentorEmail || student.mentorEmail === session.email;
    context.invalidateExamFormDerivedCache_ = () => {};
    context.sheets = sheets;
    return context;
}

function assignSubject(context, faculty, semester, code, name) {
    return context.dispatchAction_('assignSubject', {
        facultyEmail: faculty.email,
        facultyName: faculty.name,
        facultyId: faculty.loginId,
        sem: semester,
        code: code,
        name: name
    }, { role: 'HOD', loginId: 'HOD1', email: 'hod@example.edu', name: 'Head' });
}

test('Mentor can batch-save only mentee records and assign a guide from the staff list', () => {
    const context = createBackend();
    const mentor = { role: 'Mentor', email: 'mentor@example.edu', loginId: 'MTR1', name: 'Mentor One' };
    assignSubject(context, mentor, '5', 'AD-607', 'Internship-III');
    assignSubject(context, mentor, '5', 'AD-706', 'Major Project - I');
    const response = context.getMentorInternshipProjectSheet_({}, mentor);
    assert.equal(response.rows.length, 3);
    const internship = response.rows.find(row => row.type === 'Internship');
    assert.equal(internship.enrollment, 'M100');
    assert.equal(internship.canEdit, true);

    const saved = context.saveMentorInternshipProjectSheet_({
        rows: [{
            key: internship.key,
            changes: {
                internshipGuide: 'guide@example.edu',
                score: '90',
                maxScore: '100',
                status: 'Verified',
                remarks: 'Reviewed'
            }
        }]
    }, mentor);
    assert.equal(saved.savedRows, 1);

    const refreshed = context.getMentorInternshipProjectSheet_({}, mentor).rows
        .find(row => row.type === 'Internship');
    assert.equal(refreshed.internshipGuide, 'Prof. Rani Kushwaha');
    assert.equal(refreshed.internshipGuideEmail, 'guide@example.edu');
    assert.equal(refreshed.score, '90');
    assert.equal(refreshed.maxScore, '100');
    assert.equal(refreshed.status, 'Verified');
    assert.equal(refreshed.remarks, 'Reviewed');

    assert.throws(() => context.saveMentorInternshipProjectSheet_({
        rows: [{ key: '5|m200|AD706', changes: { score: '1' } }]
    }, mentor), /not authorized/i);
});

test('HOD assignments need no Mentor row and appear in faculty subject and project tabs', () => {
    const context = createBackend();
    const hod = { role: 'HOD', email: 'hod@example.edu', loginId: 'HOD1', name: 'Prof. Suraj Bhan Dangi' };
    const rani = {
        role: 'FACULTY',
        email: 'guide@example.edu',
        loginId: 'rani01',
        name: 'Prof. Rani Kushwaha'
    };

    const projectAssignment = context.dispatchAction_('assignSubject', {
        facultyEmail: rani.email,
        facultyName: rani.name,
        facultyId: rani.loginId,
        sem: '5',
        code: 'AD-506',
        name: 'Minor Project 1'
    }, hod);
    assert.equal(projectAssignment.success, true);

    const internshipAssignment = context.dispatchAction_('assignSubject', {
        facultyEmail: hod.email,
        facultyName: hod.name,
        facultyId: hod.loginId,
        sem: '3',
        code: 'AD-303',
        name: 'Internship 3'
    }, hod);
    assert.equal(internshipAssignment.success, true);

    const newSubject = context.dispatchAction_('addSubject', {
        code: 'AD-888',
        name: 'Department Elective',
        semester: '8'
    }, hod);
    assert.equal(newSubject.success, true);
    assert.equal(newSubject.subject.code, 'AD-888');
    const refreshedCatalog = context.dispatchAction_('getAllSubjects', { sem: 'all' }, hod);
    assert.ok(refreshedCatalog.subjects.some(subject =>
        subject.code === 'AD-888' && subject.name === 'Department Elective' && subject.sem === '8'
    ));
    const duplicateSubject = context.dispatchAction_('addSubject', {
        code: 'ad-888',
        name: 'Duplicate',
        semester: '2'
    }, hod);
    assert.equal(duplicateSubject.success, false);
    assert.match(duplicateSubject.message, /already exists/i);

    const newSubjectAssignment = context.dispatchAction_('assignSubject', {
        facultyEmail: rani.email,
        facultyName: rani.name,
        facultyId: rani.loginId,
        sem: '8',
        code: 'AD-888',
        name: 'Department Elective'
    }, hod);
    assert.equal(newSubjectAssignment.success, true);
    const assignmentSheet = context.openDb_().getSheetByName('Assign_Subjects');
    assert.ok(assignmentSheet);
    assert.deepEqual(Array.from(assignmentSheet.values[0]), [
        'FacultyEmail', 'SubjectCode', 'SubjectName', 'Semester'
    ]);
    assert.ok(assignmentSheet.values.some(row => row.includes('AD-506') && row.includes(rani.email)));
    assert.ok(assignmentSheet.values.some(row => row.includes('AD-303') && row.includes(hod.email)));
    const assignmentOverview = context.dispatchAction_('getSubjectAssignments', { semester: 'Semester 5' }, hod);
    assert.equal(assignmentOverview.ok, true);
    assert.deepEqual(Array.from(assignmentOverview.assignments, row => row.subjectCode), ['AD-506']);
    assert.deepEqual(Object.keys(assignmentOverview.assignments[0]), [
        'facultyEmail', 'subjectCode', 'subjectName', 'semester'
    ]);
    assert.equal(assignmentOverview.assignments[0].facultyEmail, rani.email);
    assert.equal(assignmentOverview.assignments[0].subjectName, 'Minor Project 1');
    assert.equal(assignmentOverview.assignments[0].semester, '5');
    const allAssignmentRows = context.dispatchAction_('getSubjectAssignments', {}, hod);
    assert.deepEqual(Array.from(allAssignmentRows.assignments, row => row.subjectCode),
        ['AD-303', 'AD-506', 'AD-888']);
    assert.throws(() => context.dispatchAction_('getSubjectAssignments', {}, rani),
        /only HOD or Admin/i);

    const raniMaterials = context.dispatchAction_('getSubjectMaterials', {
        facultyId: rani.loginId,
        loginId: rani.loginId,
        facultyName: rani.name,
        facultyEmail: rani.email,
        role: rani.role,
        sem: 'all'
    }, rani);
    assert.ok(raniMaterials.subjects.some(subject => subject.code === 'AD-506'));

    const raniProjectView = context.getMentorInternshipProjectSheet_({}, rani);
    assert.ok(raniProjectView.assignedSubjects.some(subject =>
        subject.subjectCode === 'AD-506' && subject.type === 'Project' && subject.semester === '5'
    ));
    const surajInternshipView = context.getMentorInternshipProjectSheet_({}, hod);
    assert.ok(surajInternshipView.assignedSubjects.some(subject =>
        subject.subjectCode === 'AD-303' && subject.type === 'Internship' && subject.semester === '3'
    ));
});

test('guide directory is staff-only, excludes student identities, deduplicates, and sorts', () => {
    const context = createBackend();
    const options = context.mentorInternshipProjectFaculty_();
    assert.deepEqual(Array.from(options, person => person.name), [
        'DEEPAK SINGH TOMAR',
        'Mentor One',
        'Prof. Rani Kushwaha',
        'Prof. Suraj Bhan Dangi'
    ]);
    assert.equal(options.filter(person => person.email === 'guide@example.edu').length, 1);
    assert.equal(options.some(person => /student|unclassified/i.test(person.name) ||
        /student|untyped/i.test(person.email)), false);
    assert.ok(options.every(person => ['FACULTY', 'HOD', 'ADMIN', 'MENTOR'].includes(person.role)));
});

test('getSubjectAssignments routes GET and POST actions case-insensitively and filters semesters', () => {
    const context = createBackend();
    const hod = { role: 'HOD', loginId: 'HOD1', email: 'hod@example.edu', name: 'Head' };
    assignSubject(context, { email: 'rani@example.edu', name: 'Prof. Rani Kushwaha' },
        '5', 'AD-505', 'Machine Learning');
    assignSubject(context, { email: 'suraj@example.edu', name: 'Prof. Suraj Bhan Dangi' },
        '3', 'AD-305', 'OOPM');
    context.readSession_ = () => hod;

    const getResponse = JSON.parse(context.doGet({
        parameter: { action: 'GETSUBJECTASSIGNMENTS', semester: ' Semester 5 ', token: 'test-token' }
    }).text);
    assert.equal(getResponse.success, true);
    assert.equal(getResponse.ok, true);
    assert.deepEqual(Array.from(getResponse.assignments, row => row.subjectCode), ['AD-505']);
    assert.deepEqual(Object.keys(getResponse.assignments[0]), [
        'facultyEmail', 'subjectCode', 'subjectName', 'semester'
    ]);

    const postResponse = JSON.parse(context.doPost({
        parameter: { token: 'test-token' },
        postData: {
            contents: JSON.stringify({
                action: 'getsubjectassignments',
                semester: ' Semester 3 '
            })
        }
    }).text);
    assert.equal(postResponse.success, true);
    assert.equal(postResponse.ok, true);
    assert.deepEqual(Array.from(postResponse.assignments, row => row.subjectCode), ['AD-305']);
});

test('getSubjectAssignments authorizes normalized HOD/Admin sessions, not request role claims', () => {
    const context = createBackend();
    const lowerCaseHod = context.dispatchAction_('getSubjectAssignments', {}, { role: ' hOd ' });
    const administrator = context.dispatchAction_('getSubjectAssignments', {}, { role: 'Administrator' });
    assert.equal(lowerCaseHod.ok, true);
    assert.equal(administrator.ok, true);
    assert.throws(() => context.dispatchAction_('getSubjectAssignments', {
        role: 'ADMIN',
        userRole: 'HOD'
    }, { role: 'FACULTY' }), /only HOD or Admin/i);
});

test('Internship & Projects normalizes Roman semesters and loads any semester from Students_DB', () => {
    const context = createBackend({ useSheetStudentLoader: true });
    const studentSheet = context.sheets.find(sheet => sheet.getName() === 'Students_DB');
    const users = context.sheets.find(sheet => sheet.getName() === 'Users');
    users.appendRow(['FACULTY', '', 'uma01', 'Uma Faculty', '', 'uma@example.edu']);
    context.invalidateSheetCache_('Users');
    studentSheet.appendRow(['STUDENT', 'U700', 'Semester Seven Student', 'Semester VII', 'u700@example.edu']);
    studentSheet.appendRow(['STUDENT', 'U800', 'Semester Eight Student', '8', 'u800@example.edu']);
    studentSheet.appendRow(['STUDENT', 'U900', 'Semester Nine Student', '9', 'u900@example.edu']);
    context.invalidateSheetCache_('Students_DB');

    assert.equal(context.normalizeSem('7'), '7');
    assert.equal(context.normalizeSem('Sem 7'), '7');
    assert.equal(context.normalizeSem('Semester 7'), '7');
    assert.equal(context.normalizeSem('VII'), '7');
    assert.equal(context.normalizeSem('Semester VIII'), '8');
    assert.equal(context.normalizeSem('9'), '9');
    assert.deepEqual(Array.from(context.examFormStudents_('7'), student => student.enrollment)
        .sort(), ['S700', 'U700']);
    assert.deepEqual(Array.from(context.examFormStudents_('8'), student => student.enrollment), ['U800']);
    assert.deepEqual(Array.from(context.examFormStudents_('9'), student => student.enrollment), ['U900']);

    const projectSheet = context.ensureInternshipProjectsSheet();
    projectSheet.appendRow([
        'Project', 'U700', 'Semester Seven Student', 'Semester VII', '', '',
        'Major Project - I', '', '', '', '', '', '', '', ''
    ]);
    context.invalidateSheetCache_('Internship & Projects');
    const faculty = {
        role: 'FACULTY', email: 'uma@example.edu', loginId: 'uma01', name: 'Uma Faculty'
    };
    assignSubject(context, faculty, '7', 'AD-706', 'Major Project - I');
    context.mentorSemestersForSession_ = session =>
        session.email === faculty.email ? ['7'] : [];
    context.examFormMentorMatchesStudent_ = () => true;
    const response = context.getMentorInternshipProjectSheet_({}, faculty);
    assert.ok(response.students.some(student =>
        student.enrollment === 'U700' && student.semester === '7'
    ));
    assert.ok(response.rows.some(row =>
        row.enrollment === 'U700' && row.semester === '7' && row.type === 'Project'
    ));

    const managerResponse = context.getMentorInternshipProjectSheet_({}, {
        role: 'HOD', loginId: 'HOD1', email: 'hod@example.edu', name: 'Head'
    });
    assert.ok(['7', '8', '9'].every(semester => managerResponse.semesters.includes(semester)));
});

test('uma01 gets a manageable Semester 7 project roster while surajbhan gets only assigned internship rows', () => {
    const context = createBackend({ useSheetStudentLoader: true });
    const studentSheet = context.sheets.find(sheet => sheet.getName() === 'Students_DB');
    studentSheet.appendRow(['STUDENT', 'U700', 'Uma Project Student', 'Semester 7', 'u700@example.edu']);
    context.invalidateSheetCache_('Students_DB');

    const uma = {
        role: 'FACULTY', email: 'uma@example.edu', loginId: 'uma01', name: 'Prof. Uma Vishwakarma'
    };
    const suraj = {
        role: 'FACULTY', email: 'surajbhan@example.edu', loginId: 'surajbhan', name: 'Prof. Suraj Bhan'
    };
    assignSubject(context, uma, '7', 'AD-706', 'Major Project - I');
    assignSubject(context, suraj, '7', 'AD-607', 'Internship-III');

    const assignmentSheet = context.openDb_().getSheetByName('Assign_Subjects');
    assert.deepEqual(Array.from(assignmentSheet.values[0]), [
        'FacultyEmail', 'SubjectCode', 'SubjectName', 'Semester'
    ]);
    assignmentSheet.values.slice(1).forEach(row => {
        if (row[0] === uma.email) {
            row[0] = ' UMA@EXAMPLE.EDU ';
            row[3] = 'Semester 7';
        } else if (row[0] === suraj.email) {
            row[3] = 'Sem 7';
        }
    });

    const internshipSheet = context.ensureInternshipProjectsSheet();
    internshipSheet.appendRow([
        'Internship', 'S700', 'Semester Seven', 'Semester 7', '', '',
        'Internship-III', '', '', '', '', '', '', '', ''
    ]);
    context.invalidateSheetCache_('Internship & Projects');

    const umaResponse = context.getMentorInternshipProjectSheet_({ semester: 'Sem 7' }, uma);
    assert.deepEqual(Array.from(umaResponse.assignedSubjects, subject => [
        subject.type, subject.subjectCode, subject.semester
    ]), [['Project', 'AD-706', '7']]);
    assert.ok(umaResponse.students.some(student =>
        student.enrollment === 'U700' && student.semester === '7'
    ));
    assert.ok(umaResponse.rows.some(row =>
        row.enrollment === 'U700' && row.semester === '7' && row.type === 'Project' &&
        row.canManageGroups && row.canEditProjectGuide
    ));
    assert.ok(umaResponse.rows.every(row => row.type === 'Project' && row.semester === '7'));
    const newGroup = context.saveMentorInternshipProjectSheet_({
        rows: [{
            key: umaResponse.rows.find(row => row.enrollment === 'U700').key,
            changes: { groupId: 'G-01', groupLeader: 'U700', projectTitle: 'Major Project - I' }
        }]
    }, uma);
    assert.equal(newGroup.savedRows, 1);
    assert.equal(newGroup.savedRecords[0].Group_ID, 'G-01');
    assert.equal(context.mentorInternshipProjectGuideMatches_({
        Type: 'Major Project', Semester: 'Semester 7', Guide: ' PROF. UMA VISHWAKARMA ',
        Guide_Email: ' UMA@EXAMPLE.EDU '
    }, ['uma@example.edu', 'uma01', 'prof uma vishwakarma'].map(context.normIdentity_), 'project'), true);

    const surajResponse = context.getMentorInternshipProjectSheet_({ semester: 'Semester 7' }, suraj);
    assert.deepEqual(Array.from(surajResponse.assignedSubjects, subject => [
        subject.type, subject.subjectCode, subject.semester
    ]), [['Internship', 'AD-607', '7']]);
    assert.ok(surajResponse.rows.some(row =>
        row.enrollment === 'S700' && row.semester === '7' && row.type === 'Internship'
    ));
    assert.ok(surajResponse.rows.every(row => row.type === 'Internship' && row.semester === '7'));
});

test('Faculty guide can edit assigned project evaluation without managing groups', () => {
    const context = createBackend();
    const mentor = { role: 'Mentor', email: 'mentor@example.edu', loginId: 'MTR1', name: 'Mentor One' };
    const guideFaculty = {
        role: 'FACULTY', email: 'guide@example.edu', loginId: 'rani01', name: 'Prof. Rani Kushwaha'
    };
    assignSubject(context, mentor, '5', 'AD-706', 'Major Project - I');
    assignSubject(context, guideFaculty, '5', 'AD-706', 'Major Project - I');
    const menteeSheet = context.getMentorInternshipProjectSheet_({}, mentor);
    const project = menteeSheet.rows.find(row => row.type === 'Project');
    context.saveMentorInternshipProjectSheet_({
        rows: [{
            key: project.key,
            changes: { projectGuide: 'guide@example.edu' }
        }]
    }, mentor);

    const guide = context.getMentorInternshipProjectSheet_({}, guideFaculty);
    assert.equal(guide.rows.length, 2);
    const guideRow = guide.rows.find(row => row.enrollment === 'M100');
    const otherAssignedProject = guide.rows.find(row => row.enrollment === 'M200');
    assert.ok(guideRow);
    assert.equal(guideRow.canEditEvaluation, true);
    assert.equal(guideRow.canManageGroups, false);
    assert.equal(guideRow.canEditProjectGuide, false);
    assert.ok(otherAssignedProject);
    assert.equal(otherAssignedProject.canEditEvaluation, false);
    context.saveMentorInternshipProjectSheet_({
        rows: [{ key: guideRow.key, changes: { score: '95' } }]
    }, guideFaculty);
    assert.throws(() => context.saveMentorInternshipProjectSheet_({
        rows: [{ key: guideRow.key, changes: { projectTitle: 'Changed by guide' } }]
    }, guideFaculty),
    /not authorized/i);
});

test('internship-only faculty is limited to assigned internship rows and semester', () => {
    const context = createBackend();
    const suraj = {
        role: 'FACULTY', email: 'hod@example.edu', loginId: 'HOD1', name: 'Prof. Suraj Bhan Dangi'
    };
    assignSubject(context, suraj, '5', 'AD-607', 'Internship-III');

    const response = context.getMentorInternshipProjectSheet_({}, suraj);
    assert.deepEqual(Array.from(response.assignedSubjects, subject => subject.type), ['Internship']);
    assert.ok(response.rows.length > 0);
    assert.ok(response.rows.every(row => row.type === 'Internship' && row.semester === '5'));
    assert.ok(response.rows.some(row => row.subjectCode === 'AD-607'));
});

test('project-only faculty is limited to assigned project rows and semester', () => {
    const context = createBackend();
    const rani = {
        role: 'FACULTY', email: 'guide@example.edu', loginId: 'rani01', name: 'Prof. Rani Kushwaha'
    };
    assignSubject(context, rani, '5', 'AD-706', 'Major Project - I');

    const response = context.getMentorInternshipProjectSheet_({}, rani);
    assert.deepEqual(Array.from(response.assignedSubjects, subject => subject.type), ['Project']);
    assert.ok(response.rows.length > 0);
    assert.ok(response.rows.every(row => row.type === 'Project' && row.semester === '5'));
    assert.deepEqual(Array.from(response.rows, row => row.enrollment), ['M200']);
});

test('a project assignment does not expose a different project subject in the same semester', () => {
    const context = createBackend();
    const faculty = {
        role: 'FACULTY', email: 'guide@example.edu', loginId: 'rani01', name: 'Prof. Rani Kushwaha'
    };
    assignSubject(context, faculty, '5', 'AD-506', 'Minor Project 1');

    const response = context.getMentorInternshipProjectSheet_({}, faculty);
    assert.deepEqual(Array.from(response.assignedSubjects, subject => subject.type), ['Project']);
    assert.deepEqual(Array.from(response.rows), []);
});

test('faculty assigned both categories can view each only in its assigned semester', () => {
    const context = createBackend();
    const faculty = {
        role: 'FACULTY', email: 'guide@example.edu', loginId: 'rani01', name: 'Prof. Rani Kushwaha'
    };
    assignSubject(context, faculty, '5', 'AD-607', 'Internship-III');
    assignSubject(context, faculty, '5', 'AD-706', 'Major Project - I');
    assignSubject(context, faculty, '7', 'AD-706', 'Major Project - I');

    const response = context.getMentorInternshipProjectSheet_({}, faculty);
    assert.deepEqual(Array.from(new Set(response.rows.map(row => row.type)).values()).sort(),
        ['Internship', 'Project']);
    assert.ok(response.rows.every(row => row.semester === '5' || row.semester === '7'));
    assert.ok(response.rows.some(row => row.type === 'Internship' && row.semester === '5'));
    assert.ok(response.rows.some(row => row.type === 'Project' && row.semester === '7'));
});

test('faculty with no Internship or Project assignments receives no records', () => {
    const context = createBackend();
    const faculty = {
        role: 'FACULTY', email: 'unassigned@example.edu', loginId: 'F-UNASSIGNED',
        name: 'Unassigned Faculty'
    };

    const response = context.getMentorInternshipProjectSheet_({}, faculty);
    assert.deepEqual(Array.from(response.assignedSubjects), []);
    assert.deepEqual(Array.from(response.rows), []);
});

test('HOD and ADMIN bypass faculty assignment locks and retain the complete view', () => {
    const context = createBackend();
    ['HOD', 'ADMIN'].forEach(role => {
        const response = context.getMentorInternshipProjectSheet_({}, {
            role: role, email: role.toLowerCase() + '@example.edu', loginId: role
        });
        assert.equal(response.rows.length, 6);
        assert.deepEqual(Array.from(new Set(response.rows.map(row => row.type))).sort(),
            ['Internship', 'Project']);
        assert.deepEqual(Array.from(response.semesters), ['1', '2', '3', '4', '5', '6', '7', '8']);
    });
});

test('faculty tabs provide disabled and explicit not-assigned states', () => {
    const root = path.join(__dirname, '..');
    const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
    assert.match(index, /mentorInternshipProjectInternshipLockedBadge/);
    assert.match(index, /mentorInternshipProjectProjectsLockedBadge/);
    assert.match(index, /mentorInternshipProjectAccessMessage/);
    assert.match(app, /internshipTab\.disabled = internshipLocked/);
    assert.match(app, /projectsTab\.disabled = projectsLocked/);
    assert.match(app, /No Internship\/Project assigned by HOD\/Admin/);
    assert.match(app, /mentorInternshipProjectAssignmentMatchesRow\(row, kind\)/);
    assert.match(index, /mentorInternshipProjectGroupPrompt/);
    assert.match(app, /Create G-01/);
});

test('HOD and Admin can access and batch-save all semesters', () => {
    const context = createBackend();
    const response = context.getMentorInternshipProjectSheet_({}, {
        role: 'HOD', email: 'hod@example.edu', name: 'Head'
    });
    assert.equal(response.rows.length, 6);
    assert.ok(response.rows.every(row => row.canEdit));
    assert.deepEqual(Array.from(response.semesters), ['1', '2', '3', '4', '5', '6', '7', '8']);
    const saved = context.saveMentorInternshipProjectSheet_({
        rows: [{ key: response.rows[2].key, changes: { status: 'Forwarded' } }]
    }, { role: 'ADMIN', email: 'admin@example.edu', name: 'Administrator' });
    assert.equal(saved.savedRows, 1);
});

test('group assignments use the existing tab schema, sort leaders first, and sync to guide and student views', () => {
    const context = createBackend();
    assert.equal(context.internshipProjectTypeSlot_('project'), 'Project');
    assert.equal(context.internshipProjectTypeSlot_(' Minor Project '), 'Project');
    assert.equal(context.internshipProjectTypeSlot_('MAJOR_PROJECT'), 'Project');
    assert.equal(context.internshipProjectTypeSlot_(' internship '), 'Internship');
    assert.equal(context.internshipProjectKind_({ SubjectCode: 'INT-3' }), 'Internship');
    assert.equal(context.internshipProjectKind_({ SubjectCode: 'MP-1' }), 'Project');
    assert.equal(context.internshipProjectKind_({
        Type: 'Internship', Project_Title: 'Major Project - I'
    }), 'Internship');
    const hod = { role: 'HOD', email: 'hod@example.edu', name: 'Head' };
    const response = context.getMentorInternshipProjectSheet_({}, hod);
    const first = response.rows.find(row => row.type === 'Project' && row.enrollment === 'M100');
    const second = response.rows.find(row => row.type === 'Project' && row.enrollment === 'M200');
    assert.ok(context.internshipProjectCompareRows_({
        Type: 'Project', Group_ID: 'G-01', Group_Leader: 'M200', Enrollment: 'M100'
    }, {
        Type: 'Project', Group_ID: 'G-01', Group_Leader: 'M200', Enrollment: 'M200'
    }) > 0);
    const saved = context.saveMentorInternshipProjectSheet_({
        rows: [first, second].map(row => ({
            key: row.key,
            changes: {
                groupId: 'G-01',
                groupLeader: 'M200',
                projectTitle: 'Vision Attendance System',
                projectGuide: 'guide@example.edu'
            }
        }))
    }, hod);
    assert.equal(saved.savedCount, 2);
    assert.equal(saved.savedRows, 2);
    assert.equal(saved.sheetName, 'Internship & Projects');
    assert.deepEqual(Array.from(saved.savedRecords, row => row.Enrollment), ['M100', 'M200']);
    assert.ok(saved.savedRecords.every(row =>
        row.Type === 'Project' && row.Group_ID === 'G-01' &&
        row.Group_Leader === 'M200' && row.Project_Title === 'Vision Attendance System' &&
        row.Guide_Name === 'Prof. Rani Kushwaha' && row.Guide_Email === 'guide@example.edu'
    ));

    const sheet = context.sheets.find(item => item.getName() === 'Internship & Projects');
    assert.deepEqual(Array.from(sheet.values[0]), [
        'Type', 'Enrollment', 'Student_Name', 'Semester', 'Group_ID', 'Group_Leader',
        'Project_Title', 'Guide_Name', 'Guide_Email', 'Score', 'Max_Marks', 'Status',
        'Remarks', 'Updated_By', 'Updated_At'
    ]);
    const projectRows = sheet.values.slice(1).filter(row => row[0] === 'Project' && row[4] === 'G-01');
    assert.deepEqual(projectRows.map(row => row[1]), ['M200', 'M100']);
    assert.ok(projectRows.every(row => row[5] === 'M200' && row[6] === 'Vision Attendance System'));
    assert.throws(() => context.saveMentorInternshipProjectSheet_({
        rows: [{ key: first.key, changes: { groupLeader: 'S700' } }]
    }, hod), /must be a student in the selected project group/i);
    assert.ok(sheet.values.slice(1).filter(row => row[0] === 'Project' && row[4] === 'G-01')
        .every(row => row[5] === 'M200'));
    sheet.values[0].push('Local_Reference');
    sheet.values.slice(1).forEach(row => row.push(row[1] === 'M100' ? 'keep-M100' : 'keep-M200'));

    assignSubject(context, {
        role: 'FACULTY',
        email: 'guide@example.edu',
        loginId: 'rani01',
        name: 'Prof. Rani Kushwaha'
    }, '5', 'AD-706', 'Major Project - I');
    const guide = context.getMentorInternshipProjectSheet_({}, {
        role: 'FACULTY', email: 'guide@example.edu', loginId: 'rani01', name: 'Prof. Rani Kushwaha'
    });
    const guideRows = guide.rows.filter(row => row.groupId === 'G-01');
    assert.equal(guideRows.length, 2);
    assert.ok(guideRows.every(row => row.canEditEvaluation && row.canEditGroupLeader && !row.canManageGroups));
    context.saveMentorInternshipProjectSheet_({
        rows: [{
            key: guideRows[0].key,
            changes: { groupLeader: 'M100', score: '95', maxScore: '100', status: 'Verified', remarks: 'Reviewed' }
        }]
    }, { role: 'FACULTY', email: 'guide@example.edu', loginId: 'rani01', name: 'Prof. Rani Kushwaha' });
    assert.ok(sheet.values.slice(1).filter(row => row[0] === 'Project' && row[4] === 'G-01')
        .every(row => row[5] === 'M100'));
    assert.equal(sheet.values.find(row => row[1] === 'M100')[15], 'keep-M100');
    assert.equal(sheet.values.find(row => row[1] === 'M200')[15], 'keep-M200');

    sheet.values.slice(1).filter(row => row[4] === 'G-01').forEach(row => {
        row[0] = row[1] === 'M100' ? 'Minor Project' : 'Major Project';
    });
    const student = context.getMentorInternshipProjectSheet_({ semester: '5' }, {
        role: 'STUDENT', enrollment: ' m100 ', loginId: ' M100 '
    });
    const studentProject = student.rows.find(row => row.type === 'Project');
    assert.equal(student.rows.filter(row => row.type === 'Project').length, 1);
    assert.equal(studentProject.groupId, 'G-01');
    assert.equal(studentProject.groupLeaderName, 'Mentee One');
    assert.deepEqual(Array.from(studentProject.groupMembers, member => member.enrollment), ['M100', 'M200']);
    assert.equal(studentProject.canEdit, false);
});

test('Student reads are semester- and identity-scoped and remain read-only', () => {
    const context = createBackend();
    const performance = context.sheets.find(sheet => sheet.getName() === 'Student_Performance');
    performance.appendRow(['S500', 'Sem Five Student', 'AD-607', 'Internship-III', '5', '66']);
    performance.appendRow(['S700', 'Sem Seven Student', 'AD-706', 'Major Project - I', '7', '91']);
    context.invalidateSheetCache_('Student_Performance');
    const response = context.getMentorInternshipProjectSheet_({ semester: 'Sem 5' }, {
        role: 'STUDENT', loginId: 'S500', enrollment: 'S500', name: 'Sem Five Student'
    });
    assert.equal(response.rows.length, 1);
    assert.equal(response.rows[0].enrollment, 'S500');
    assert.equal(response.rows[0].semester, '5');
    assert.equal(response.rows[0].canEdit, false);
    assert.deepEqual(Array.from(response.faculty), []);
    assert.throws(() => context.getMentorInternshipProjectSheet_({ semester: '7' }, {
        role: 'STUDENT', loginId: 'S500', enrollment: 'S500'
    }), /own semester/i);
    assert.throws(() => context.saveMentorInternshipProjectSheet_({
        rows: [{ key: '7|s700|ad706', changes: { score: '1' } }]
    }, { role: 'STUDENT', loginId: 'S500' }), /only assigned Mentors/i);
});

test('empty sheets return an ok empty records list and both routers return diagnostics', () => {
    const context = createBackend();
    const performance = context.sheets.find(sheet => sheet.getName() === 'Student_Performance');
    performance.values = [performance.values[0]];
    context.invalidateSheetCache_('Student_Performance');
    context.examFormStudents_ = () => [];
    const mentor = { role: 'Mentor', email: 'mentor@example.edu', loginId: 'MTR1', name: 'Mentor One' };
    const empty = context.dispatchAction_('getMentorInternshipProjectSheet', {}, mentor);
    assert.equal(empty.ok, true);
    assert.deepEqual(Array.from(empty.records), []);
    assert.deepEqual(Array.from(empty.rows), []);

    context.readSession_ = () => mentor;
    const getResponse = JSON.parse(context.doGet({
        parameter: { action: 'getMentorInternshipProjectSheet', token: 'valid' }
    }).text);
    assert.equal(getResponse.ok, true);
    assert.deepEqual(Array.from(getResponse.records), []);

    const postGetResponse = JSON.parse(context.doPost({
        parameter: {},
        postData: { contents: JSON.stringify({ action: 'getMentorInternshipProjectSheet', token: 'valid' }) }
    }).text);
    assert.equal(postGetResponse.ok, true);
    assert.deepEqual(Array.from(postGetResponse.records), []);

    const postResponse = JSON.parse(context.doPost({
        parameter: {},
        postData: { contents: JSON.stringify({ action: 'saveMentorInternshipProjectSheet', token: 'valid', rows: [] }) }
    }).text);
    assert.equal(postResponse.ok, false);
    assert.match(postResponse.message, /Choose between 1 and 200/i);
    assert.equal(postResponse.action, 'saveMentorInternshipProjectSheet');

    const wrongMethod = JSON.parse(context.doGet({
        parameter: { action: 'saveMentorInternshipProjectSheet', token: 'valid' }
    }).text);
    assert.equal(wrongMethod.ok, false);
    assert.match(wrongMethod.message, /must be called with POST/i);
});

test('Staff panel, student guide display, batch controls, and route integration are present', () => {
    const app = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    const styles = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
    const api = fs.readFileSync(path.join(__dirname, '..', 'js', 'api.js'), 'utf8');
    const backend = fs.readFileSync(path.join(__dirname, '..', 'code.gs'), 'utf8');
    assert.match(html, /id="btnMentorInternshipProjects"/);
    assert.match(html, /id="mentorInternshipProjectSave"[\s\S]*?Save Changes \(0\)/);
    assert.match(html, /id="mentorInternshipProjectDiscard"/);
    assert.match(html, /id="mentorInternshipProjectRefresh"/);
    assert.match(html, /id="mentorInternshipProjectInternshipTab"/);
    assert.match(html, /id="mentorInternshipProjectProjectsTab"/);
    assert.match(html, /id="mentorInternshipProjectGroupLeaderSearch"/);
    assert.match(html, /id="mentorInternshipProjectLoadGroup"/);
    assert.match(html, /id="mentorInternshipProjectGroupMemberSearch"/);
    assert.match(html, /id="mentorInternshipProjectGroupMembers"[\s\S]*?max-h-\[180px\]/);
    assert.match(html, /id="mentorInternshipProjectMemberCount"/);
    assert.match(html, /id="mentorInternshipProjectGroupMembersLabel"/);
    assert.match(html, /id="mentorInternshipProjectLeaderAssignmentNotice"/);
    assert.match(html, /id="mentorInternshipProjectMemberAssignmentNotice"/);
    assert.doesNotMatch(html, /id="mentorInternshipProjectGroupStudents" multiple/);
    assert.match(html, /id="mentorInternshipProjectGroupLeader"/);
    assert.ok(html.indexOf('id="mentorInternshipProjectGroupLeaderSearch"') <
        html.indexOf('id="mentorInternshipProjectGroupMemberSearch"'));
    assert.match(html, /id="mentorInternshipProjectProjectFilter"[\s\S]*?value="all"[\s\S]*?value="grouped"[\s\S]*?value="unassigned"/);
    assert.match(html, /minmax\(0,1fr\)_minmax\(0,1\.3fr\)_minmax\(0,1fr\)/);
    assert.match(html, /id="mentorInternshipProjectTable" class="mentor-internship-project-grid/);
    assert.match(html, /class="mentor-ip-table-scroll overflow-x-auto/);
    assert.match(html, /id="mentorInternshipProjectActions" class="mentor-ip-actions sticky top-0/);
    assert.match(html, /student-internship-projects-shell/);
    assert.match(html, /sticky top-0 z-20/);
    assert.match(html, /onclick="applyMentorInternshipProjectGroup\(\)"/);
    assert.match(app, /mentorInternshipProjectMemberSelection\.add\(leader\)/);
    assert.match(app, /function mentorInternshipProjectAssignedProjectGroups/);
    assert.match(app, /function mentorInternshipProjectIsProjectRow/);
    assert.match(app, /new Set\(assignedGroups\.keys\(\)\)/);
    assert.match(app, /function mentorInternshipProjectStudentCanBePicked/);
    assert.match(app, /function loadMentorInternshipProjectGroup/);
    assert.match(app, /Already in /);
    assert.match(app, /Unassigned: ' \+ unassignedCount/);
    assert.match(app, /data-project-group-member/);
    assert.match(app, /mentorInternshipProjectProjectFilter === 'grouped'/);
    assert.match(app, /mentorInternshipProjectProjectFilter === 'unassigned'/);
    assert.match(app, /Unassigned Students \('/);
    assert.match(app, /function makeMentorInternshipProjectLeader/);
    assert.match(app, /apiCall\('saveMentorInternshipProjectSheet'/);
    assert.match(backend, /savedCount: staged\.length/);
    assert.match(backend, /savedRecords: savedRecords/);
    assert.match(app, /apiCall\('getMentorInternshipProjectSheet'/);
    assert.match(app, /'staff-internship-projects': \(\) => window\.showMentorInternshipProjects\(false\)/);
    assert.match(app, /const error = response\.error/);
    assert.match(app, /No records loaded\. Use Refresh to try again\./);
    assert.match(app, /Internship Guide/);
    assert.match(app, /Project Guide/);
    assert.match(app, /mentorInternshipProjectGuideOptions\(selectedValue\)[\s\S]*?Boolean\(selectedIdentity\)/);
    assert.match(app, /Select Guide/);
    assert.match(app, /mentor-ip-internship-scroll/);
    assert.match(app, /mentor-ip-sticky-col--project-identity/);
    assert.match(app, /test\(rawStudentName\) \? '' : rawStudentName/);
    assert.match(styles, /\.mentor-ip-sticky-col--enrollment/);
    assert.match(styles, /\.mentor-ip-sticky-col--student/);
    assert.match(styles, /\.mentor-ip-sticky-col--project-identity/);
    assert.match(styles, /th:nth-child\(3\)[\s\S]*?min-width: 240px/);
    assert.match(styles, /\.mentor-ip-internship-scroll[\s\S]*?max-height: min\(68vh, 720px\)/);
    assert.match(styles, /\.mentor-ip-internship-scroll thead th[\s\S]*?position: sticky/);
    const projectGridMobileRule = styles.indexOf('.mentor-internship-project-grid .mentor-ip-sticky-col');
    const mobileTableStyles = styles.slice(styles.lastIndexOf(
        '@media (max-width: 640px)', projectGridMobileRule
    ));
    assert.match(mobileTableStyles, /\.mentor-internship-project-grid \.mentor-ip-sticky-col\s*\{[^}]*position:\s*static !important/);
    assert.match(mobileTableStyles, /\.mentor-internship-project-grid:not\(\.is-internship\) th:nth-child\(5\)[\s\S]*?min-width: 180px/);
    assert.match(styles, /\.mentor-ip-table-scroll\s*\{[^}]*-webkit-overflow-scrolling:\s*touch/);
    assert.match(mobileTableStyles, /#mentorInternshipProjectGroupBar \.grid\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    assert.match(mobileTableStyles, /#mentorInternshipProjectGroupMembers label\s*\{[^}]*min-height:\s*40px/);
    assert.match(mobileTableStyles, /#mentorInternshipProjectGroupLeaderSearch ~ \.mentor-internship-project-leader-pill\s*\{[^}]*overflow-wrap:\s*anywhere/);
    assert.match(styles, /html\[data-portal-theme="dark"\] \.student-internship-projects-shell/);
    assert.match(styles, /\.student-internship-project-member-chip/);
    assert.match(styles, /\.student-internship-project-score[\s\S]*?font-variant-numeric: tabular-nums/);
    assert.match(api, /'getMentorInternshipProjectSheet'/);
    assert.match(api, /backendError\.error/);
    assert.match(api, /'CLASS MENTOR'/);
    assert.match(app, /mentorInternshipProjectFacultyOptions\(response\.faculty\)/);
    assert.doesNotMatch(app, /if \(currentValue && !hasCurrent\)/);
});

test('group title defaults respect semester labels and stay blank for All semesters', () => {
    const app = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
    const start = app.indexOf('function mentorInternshipProjectDefaultTitle(semester) {');
    const end = app.indexOf('\nfunction mentorInternshipProjectAutofillGroupTitle', start);
    assert.ok(start >= 0 && end > start, 'project title helper should exist');
    const context = {
        mentorInternshipProjectRows: [],
        mentorInternshipProjectAssignedSubjects: [{
            type: 'Project', subjectName: 'Major Project - I', semester: 'Semester 7'
        }],
        mentorInternshipProjectIsProjectRow: row => /project/i.test(row.type),
        mentorInternshipProjectPendingValue: (row, field, fallback) => row[field] || fallback,
        normalizeSem: value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '')
            .replace(/^semester|^sem/, ''),
        mentorInternshipProjectSubjectKind: subject => /project/i.test(subject.type) ? 'Project' : ''
    };
    vm.createContext(context);
    vm.runInContext(app.slice(start, end), context);
    assert.equal(context.mentorInternshipProjectDefaultTitle('5'), 'Minor Project');
    assert.equal(context.mentorInternshipProjectDefaultTitle('7'), 'Major Project - I');
    assert.equal(context.mentorInternshipProjectDefaultTitle('all'), '');
    context.mentorInternshipProjectRows.push({
        type: 'Minor Project', semester: '5', projectTitle: 'Minor Project - II'
    });

    assert.equal(context.mentorInternshipProjectDefaultTitle('5'), 'Minor Project - II');
    assert.equal(context.mentorInternshipProjectDefaultTitle('6'), 'Minor Project');
});

test('Internship & Projects frontend normalizes Roman and future semester values for group pools', () => {
    const app = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
    const start = app.indexOf('function normalizeSem(val) {');
    const end = app.indexOf('\nfunction studentAnnouncementSemesterValue', start);
    assert.ok(start >= 0 && end > start, 'shared semester normalization helper should exist');
    const context = {};
    vm.createContext(context);
    vm.runInContext(app.slice(start, end), context);
    assert.equal(context.normalizeSem('7'), '7');
    assert.equal(context.normalizeSem('Sem 7'), '7');
    assert.equal(context.normalizeSem('Semester 7'), '7');
    assert.equal(context.normalizeSem('VII'), '7');
    assert.equal(context.normalizeSem('Semester VIII'), '8');
    assert.equal(context.normalizeSem('Semester 9'), '9');
    assert.match(app, /student && student\.enrollment && Number\(normalizeSem\(student\.semester\)\) > 0/);
    assert.ok(app.includes('.filter(value => /^\\d+$/.test(value) && Number(value) > 0)'));
});
