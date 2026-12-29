const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const protectedTabs = [
    'Users', 'CERTIFICATES', 'EXAM_FORM_REQUIREMENTS', 'EXAM_FORM_STATUS',
    'EXAM_FORM_CONFIG', 'TP', 'Projects', 'Events', 'Assign_Subjects',
    'Subject_Data', 'Daily_Progress', 'General', 'Mentors', 'HOD',
    'Announcements', 'Tasks', 'Student_Profile', 'Profile_Requests',
    'Student_Files', 'README', 'Course_Completions'
];
const legacyStudent360Headers = [
    'Enrollment_No', 'Student_ID', 'Name', 'Branch', 'Current_Sem', 'Admission_No',
    'Father_Name', 'Mother_Name', 'DOB', 'Gender', 'Blood_Group', 'Category',
    'Mobile', 'Email', 'Parent_Mobile', 'Address', 'Class10_Info', 'Class12_Info',
    'JEE_Info', 'Sem_SGPA_JSON', 'CGPA', 'Active_Backlogs', 'Mentor_Remarks_JSON',
    'Achievements_JSON', 'Projects_Internships_JSON', 'Placement_JSON', 'Updated_By',
    'Updated_At'
];
const addedStudent360Headers = [
    'Aadhaar_No', 'PAN_No', 'APAAR_ABC_ID', 'Scholar_No', 'Batch_Session',
    'Dream_Company', 'LinkedIn_URL', 'GitHub_URL', 'Resume_URL',
    'Subjects_Performance_JSON'
];

class MockSheet {
    constructor(name) {
        this.name = name;
        this.values = [];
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
        return {
            getValues() {
                const values = [];
                for (let r = 0; r < rowCount; r++) {
                    const source = sheet.values[row + r - 1] || [];
                    values.push(Array.from({ length: columnCount }, (_, c) =>
                        source[column + c - 1] === undefined ? '' : source[column + c - 1]
                    ));
                }
                return values;
            },
            setValues(matrix) {
                matrix.forEach((values, r) => {
                    const rowIndex = row + r - 1;
                    if (!sheet.values[rowIndex]) sheet.values[rowIndex] = [];
                    values.forEach((value, c) => {
                        sheet.values[rowIndex][column + c - 1] = value;
                    });
                });
            }
        };
    }

    appendRow(values) {
        this.values.push(values.slice());
    }
}

function createBackend(profileRows, certificateRows, performanceRows) {
    const sheets = protectedTabs.map(name => new MockSheet(name));
    const spreadsheet = {
        inserted: [],
        getSheets() {
            return sheets;
        },
        getSheetByName(name) {
            return sheets.find(sheet => sheet.getName() === name) || null;
        },
        insertSheet(name) {
            const sheet = new MockSheet(name);
            sheets.push(sheet);
            this.inserted.push(name);
            return sheet;
        }
    };
    const context = {
        console: console,
        LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
        performanceRows: performanceRows || []
    };
    vm.createContext(context);
    const source = fs.readFileSync(path.join(root, 'code.gs'), 'utf8');
    vm.runInContext(source + `
        this.student360Headers = STUDENT_360_HEADERS_;
        openDb_ = function () { return spreadsheet; };
    `, Object.assign(context, { spreadsheet: spreadsheet }));
    context.readRows_ = sheetName => {
        if (sheetName === 'Student_Profile') return (profileRows || []).map(row => Object.assign({}, row));
        if (sheetName === 'CERTIFICATES') return (certificateRows || []).map(row => Object.assign({}, row));
        return [];
    };
    context.findStudentDetails_ = (enrollment, name) =>
        (profileRows || []).find(row =>
            String(row.EnrollmentNo || row.Enrollment || '').toLowerCase() === String(enrollment).toLowerCase()
        ) || { enrollment: enrollment, name: name || '', semester: '' };
    context.getStudentPerformanceRows_ = enrollment =>
        (performanceRows || []).filter(row => row.enrollment === enrollment);
    context.normIdentity_ = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    context.isHodAdminSession_ = session => /^(HOD|ADMIN)$/i.test(session && session.role || '');
    context.canManageStudentSemester_ = (session, semester) =>
        String(session && session.role || '').toUpperCase() === 'FACULTY' &&
        (session.semesters || []).map(String).indexOf(String(semester)) >= 0;
    return { context: context, spreadsheet: spreadsheet, sheets: sheets };
}

test('ensureStudent360Sheets creates only the new master tab with the exact ordered schema', () => {
    const backend = createBackend();
    const sheet = backend.context.ensureStudent360Sheets();

    assert.equal(sheet.getName(), 'STUDENT_360_MASTER');
    assert.deepEqual(Array.from(sheet.values[0]), legacyStudent360Headers.concat(addedStudent360Headers));
    assert.deepEqual(backend.spreadsheet.inserted, ['STUDENT_360_MASTER']);
    assert.deepEqual(backend.sheets.map(item => item.getName()).slice(0, protectedTabs.length), protectedTabs);
});

test('ensureStudent360Sheets appends new columns without overwriting existing rows or columns', () => {
    const backend = createBackend();
    const sheet = new MockSheet('STUDENT_360_MASTER');
    const existingHeaders = legacyStudent360Headers.concat(['Legacy_Notes']);
    const expectedHeaders = existingHeaders.concat(addedStudent360Headers);
    sheet.values = [
        existingHeaders,
        existingHeaders.map(header => ({
            Enrollment_No: 'S1001',
            Name: 'Existing Student',
            Legacy_Notes: 'Keep this value'
        }[header] || ''))
    ];
    backend.sheets.push(sheet);

    backend.context.ensureStudent360Sheets();
    assert.deepEqual(Array.from(sheet.values[0]), expectedHeaders);
    assert.equal(sheet.values[1][0], 'S1001');
    assert.equal(sheet.values[1][2], 'Existing Student');
    assert.equal(sheet.values[1][existingHeaders.indexOf('Legacy_Notes')], 'Keep this value');
    assert.deepEqual(backend.spreadsheet.inserted, []);

    backend.context.saveStudent360Section({
        enrollment: 'S1001',
        fields: { LinkedIn_URL: 'https://linkedin.example/student' }
    }, { role: 'HOD', name: 'HOD User' });
    assert.equal(sheet.values[1][existingHeaders.indexOf('Legacy_Notes')], 'Keep this value');
    assert.equal(sheet.values[1][sheet.values[0].indexOf('LinkedIn_URL')], 'https://linkedin.example/student');
});

test('searchStudent360 reads current master edits and enriches certificates and attendance', () => {
    const backend = createBackend([
        { EnrollmentNo: 'S1001', Name: 'Old Profile Name', Semester: '5', Branch: 'CSE', Aadhaar_No: '123412341234' },
        {
            EnrollmentNo: 'S2002',
            Name: 'Profile Only Student',
            Semester: '4',
            Category: 'General',
            Scholar_No: 'SCH-2002',
            Batch_Session: '2022-2026',
            Email: 'student@example.test',
            Mobile: '9876543210',
            Class10Board: 'CBSE',
            Class10Year: '2018',
            Class10Percentage: '91.2',
            EntranceExamName: 'JEE Main',
            EntranceMarks: '180',
            EntranceRank: '4200'
        }
    ], [{
        CertificateID: 'CERT-1',
        EnrollmentNo: 'S1001',
        EventName: 'Hackathon',
        Rank: 'Winner'
    }], [{ enrollment: 'S1001', attendance: '88%' }, { enrollment: 'S1001', attendance: '92' }]);
    const sheet = backend.context.ensureStudent360Sheets();
    const headers = Array.from(sheet.values[0]);
    const row = headers.map(header => ({
        Enrollment_No: 'S1001',
        Name: 'Original Sheet Name',
        Current_Sem: '5',
        Branch: 'CSE',
        DOB: '2006-02-05T08:00:00.000Z',
        Aadhaar_No: '123412341234',
        PAN_No: 'ABCDE1234F',
        APAAR_ABC_ID: 'ABC-123',
        Scholar_No: 'SCH-21',
        Batch_Session: '2023-2027',
        Dream_Company: 'Example Corp',
        LinkedIn_URL: 'https://linkedin.example/student',
        GitHub_URL: 'https://github.example/student',
        Resume_URL: 'https://files.example/resume.pdf',
        Subjects_Performance_JSON: '{"5":[{"Subject_Code":"CS501","Subject_Name":"Algorithms"}]}'
    }[header] || ''));
    sheet.appendRow(row);
    sheet.values[1][headers.indexOf('Name')] = 'Manual Sheet Edit';

    const result = backend.context.searchStudent360('manual sheet', { role: 'HOD' });
    assert.equal(result.records.length, 1);
    assert.equal(result.records[0].Name, 'Manual Sheet Edit');
    assert.equal(result.records[0].Certificates[0].CertificateID, 'CERT-1');
    assert.equal(result.records[0].Attendance_Percent, 90);
    assert.equal(result.records[0].Aadhaar_No, '123412341234');
    assert.equal(result.records[0].PAN_No, 'ABCDE1234F');
    assert.equal(result.records[0].Batch_Session, '2023-2027');
    assert.equal(result.records[0].Dream_Company, 'Example Corp');
    assert.equal(result.records[0].LinkedIn_URL, 'https://linkedin.example/student');
    assert.equal(result.records[0].GitHub_URL, 'https://github.example/student');
    assert.equal(result.records[0].Resume_URL, 'https://files.example/resume.pdf');
    assert.equal(result.records[0].Subjects_Performance_JSON,
        '{"5":[{"Subject_Code":"CS501","Subject_Name":"Algorithms"}]}');
    assert.equal(result.records[0].DOB, '2006-02-05');
    sheet.values[1][headers.indexOf('Subjects_Performance_JSON')] =
        '{"5":[{"Subject_Code":"CS502","Subject_Name":"Operating Systems"}]}';
    const refreshed = backend.context.searchStudent360('manual sheet', { role: 'HOD' });
    assert.equal(JSON.parse(refreshed.records[0].Subjects_Performance_JSON)['5'][0].Subject_Code, 'CS502');
    const facultyResult = backend.context.searchStudent360('manual sheet', {
        role: 'FACULTY'
    });
    assert.equal(facultyResult.records.length, 1);
    assert.equal(facultyResult.records[0].Aadhaar_No, '************');
    assert.equal(facultyResult.records[0].PAN_No, '**********');

    const studentResult = backend.context.searchStudent360('S1001', {
        role: 'STUDENT',
        enrollment: 'S1001'
    });
    assert.equal(studentResult.records.length, 1);
    assert.equal(studentResult.records[0].Enrollment_No, 'S1001');
    assert.equal(studentResult.records[0].Aadhaar_No, '************');
    assert.equal(studentResult.records[0].PAN_No, '**********');
    assert.throws(() => backend.context.searchStudent360('S2002', {
        role: 'STUDENT',
        enrollment: 'S1001'
    }), /only their own Student 360 record/i);
    assert.throws(() => backend.context.searchStudent360('Manual Sheet Edit', {
        role: 'STUDENT',
        enrollment: 'S1001'
    }), /only their own Student 360 record/i);

    const profileOnly = backend.context.searchStudent360('Profile Only', { role: 'ADMIN' });
    assert.equal(profileOnly.records[0].Enrollment_No, 'S2002');
    assert.equal(profileOnly.records[0].Category, 'General');
    assert.equal(profileOnly.records[0].Scholar_No, 'SCH-2002');
    assert.equal(profileOnly.records[0].Batch_Session, '2022-2026');
    assert.equal(profileOnly.records[0].Email, 'student@example.test');
    assert.equal(profileOnly.records[0].Mobile, '9876543210');
    assert.deepEqual(JSON.parse(profileOnly.records[0].Class10_Info), {
        Board: 'CBSE',
        Year: '2018',
        Percentage: '91.2'
    });
    assert.deepEqual(JSON.parse(profileOnly.records[0].JEE_Info), {
        Exam: 'JEE Main',
        Marks: '180',
        Rank: '4200'
    });
});

test('saveStudent360Section upserts fields and records audit metadata without allowing unauthorized writes', () => {
    const backend = createBackend([
        { EnrollmentNo: 'S1001', Name: 'Ada Student', Semester: '5' }
    ]);
    const session = { role: 'HOD', name: 'HOD User' };
    const first = backend.context.saveStudent360Section({
        enrollment: 'S1001',
        fields: {
            Name: 'Ada Student',
            Current_Sem: '5',
            DOB: '2006-02-05T08:00:00.000Z',
            CGPA: '8.7',
            Scholar_No: 'SCH-21',
            Batch_Session: '2023-2027',
            Aadhaar_No: '123412341234',
            PAN_No: 'ABCDE1234F',
            APAAR_ABC_ID: 'ABC-123',
            Dream_Company: 'Example Corp',
            LinkedIn_URL: 'https://linkedin.example/student',
            GitHub_URL: 'https://github.example/student',
            Resume_URL: 'https://files.example/resume.pdf',
            Sem_SGPA_JSON: '{"1":{"sgpa":8.4,"backlogs":0}}',
            Mentor_Remarks_JSON: '{"academic":"Good"}',
            Subjects_Performance_JSON: '{"5":[{"Subject_Code":"CS501","Subject_Name":"Algorithms","Subject_Type":"Theory","Assignment":"3","Assignment_Max":"5","Quiz":"4","Quiz_Max":"5","Assignment_1":"2","Assignment_1_Max":"5","assignment2":"4","Practical_Lab":"7","Practical_Lab_Max":"10","MST_1":"18","MST_1_Max":"20"}]}'
        }
    }, session);
    assert.equal(first.record.Updated_By, 'HOD User');
    assert.ok(first.record.Updated_At);
    assert.equal(first.record.DOB, '2006-02-05');
    assert.equal(JSON.parse(first.record.Subjects_Performance_JSON)['5'][0].Subject_Type, 'Theory');
    assert.equal(JSON.parse(first.record.Subjects_Performance_JSON)['5'][0].Assignment, '3');
    assert.equal(JSON.parse(first.record.Subjects_Performance_JSON)['5'][0].Assignment_1_Max, '5');
    assert.equal(JSON.parse(first.record.Subjects_Performance_JSON)['5'][0].assignment2, '4');
    assert.equal(JSON.parse(first.record.Subjects_Performance_JSON)['5'][0].MST_1_Max, '20');

    const second = backend.context.saveStudent360Section({
        enrollment: 'S1001',
        fields: { CGPA: '8.9' }
    }, session);
    const master = backend.context.ensureStudent360Sheets();
    assert.equal(master.getLastRow(), 2);
    assert.equal(second.record.Name, 'Ada Student');
    assert.equal(second.record.CGPA, '8.9');
    assert.equal(second.record.Aadhaar_No, '123412341234');
    assert.equal(second.record.Batch_Session, '2023-2027');
    assert.equal(JSON.parse(second.record.Subjects_Performance_JSON)['5'][0].Subject_Code, 'CS501');
    const facultyUpdate = backend.context.saveStudent360Section({
        enrollment: 'S1001',
        fields: { Dream_Company: 'Example Corp' }
    }, { role: 'FACULTY', semesters: [] });
    assert.equal(facultyUpdate.record.Dream_Company, 'Example Corp');
    assert.equal(facultyUpdate.record.Aadhaar_No, '************');
    assert.equal(facultyUpdate.record.PAN_No, '**********');

    assert.throws(() => backend.context.saveStudent360Section({
        enrollment: 'S1001',
        fields: { Sem_SGPA_JSON: '{invalid' }
    }, session), /valid JSON/i);
    assert.throws(() => backend.context.saveStudent360Section({
        enrollment: 'S1001',
        fields: { Subjects_Performance_JSON: '{"9":[]}' }
    }, session), /semester keys 1–8/i);
    assert.throws(() => backend.context.saveStudent360Section({
        enrollment: 'S1001',
        fields: { DOB: 'not-a-date' }
    }, session), /YYYY-MM-DD/i);
    assert.throws(() => backend.context.saveStudent360Section({
        enrollment: 'S1001',
        fields: { Name: 'Unauthorized' }
    }, { role: 'STUDENT' }), /Only Faculty, HOD, or Admin/i);
    assert.throws(() => backend.context.saveStudent360Section({
        enrollment: 'S1001',
        fields: { PAN_No: 'ABCDE1234F' }
    }, { role: 'FACULTY', semesters: [] }), /HOD\/Admin/i);
});

test('legacy getStudentProfile response masks government IDs for faculty', () => {
    const backend = createBackend();
    backend.context.studentProfileForClient_ = () => ({
        enr: 'S1001',
        sem: '5',
        values: { Aadhaar_No: '123412341234', PAN_No: 'ABCDE1234F' },
        meta: []
    });

    const response = backend.context.dispatchAction_('getStudentProfile', { enr: 'S1001' }, {
        role: 'FACULTY',
        semesters: ['5']
    });
    assert.equal(response.values.Aadhaar_No, '************');
    assert.equal(response.values.PAN_No, '**********');
});

test('Faculty can search and load student profiles without mentor-semester assignment', () => {
    const backend = createBackend([
        { EnrollmentNo: 'S1001', Name: 'Ada Student', Semester: '5' }
    ]);
    const master = backend.context.ensureStudent360Sheets();
    const headers = Array.from(master.values[0]);
    master.appendRow(headers.map(header => ({
        Enrollment_No: 'S1001',
        Name: 'Ada Student',
        Current_Sem: '5',
        Aadhaar_No: '123412341234',
        PAN_No: 'ABCDE1234F'
    }[header] || '')));

    const faculty = { role: 'FACULTY', name: 'Course Faculty', semesters: [] };
    const search = backend.context.searchStudent360('S1001', faculty);
    assert.equal(search.records.length, 1);
    assert.equal(search.records[0].Name, 'Ada Student');
    assert.equal(search.records[0].Aadhaar_No, '************');
    assert.equal(search.records[0].PAN_No, '**********');

    backend.context.studentProfileForClient_ = () => ({
        enr: 'S1001',
        sem: '5',
        values: {},
        meta: []
    });
    const profile = backend.context.dispatchAction_('getStudentProfile', {
        enr: 'S1001'
    }, faculty);
    assert.equal(profile.enr, 'S1001');
});

test('Student Profiles navigation is enabled for Faculty, HOD, and Admin only', () => {
    const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
    const declaration = app.match(/function staffProfilesAvailableToRole\(role\) \{[\s\S]*?\n\}/);
    assert.ok(declaration);
    const context = {};
    vm.createContext(context);
    vm.runInContext(declaration[0] +
        '\nthis.available = staffProfilesAvailableToRole;', context);
    assert.equal(context.available('FACULTY'), true);
    assert.equal(context.available('HOD'), true);
    assert.equal(context.available('ADMIN'), true);
    assert.equal(context.available('STUDENT'), false);
    assert.match(app, /async function showStaffProfiles\(force\) \{[\s\S]*?role !== 'FACULTY'/);
});

test('Faculty can edit any displayed Student 360 profile, while students cannot', () => {
    const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
    const declaration = app.match(/function student360CanEdit\(record\) \{[\s\S]*?\n\}/);
    assert.ok(declaration);
    const context = {
        currentUser: { role: 'FACULTY' },
        mentorSems: [],
        isHodAdmin: () => false,
        getUserRole: user => user.role
    };
    vm.createContext(context);
    vm.runInContext(declaration[0] +
        '\nthis.canEdit = student360CanEdit;', context);
    assert.equal(context.canEdit({ Current_Sem: '7' }), true);
    context.currentUser.role = 'STUDENT';
    assert.equal(context.canEdit({ Current_Sem: '7' }), false);
    assert.match(app, /student360CanEdit\(record\)[\s\S]*?Edit \/ Add Data/);
});

test('Student Profiles exposes search, organized Student 360 sections, and an edit form', () => {
    const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
    const styles = fs.readFileSync(path.join(root, 'css', 'student360.css'), 'utf8');
    const api = fs.readFileSync(path.join(root, 'js', 'api.js'), 'utf8');
    assert.match(index, /Student Information Search/);
    assert.match(index, /id="student360SearchForm"/);
    assert.match(index, /id="student360EditForm"/);
    assert.match(app, /Personal &amp; Contact|Personal & Contact/);
    assert.match(app, /Schooling & Entrance \(10th\/12th\/JEE\)/);
    assert.match(app, /Edit \/ Add Data/);
    assert.match(app, /APAAR \/ ABC ID/);
    assert.match(app, /Dream Company/);
    assert.match(app, /data-student360-sensitive-toggle/);
    assert.match(app, /School \/ College Name/);
    assert.match(app, /Passing Year/);
    assert.match(app, /Marks \/ Percentile/);
    assert.match(app, /data-student360-sem-sgpa/);
    assert.match(app, /student360SerializeStructuredInfo/);
    assert.match(app, /student360SerializeSemesterEditor/);
    assert.match(app, /student360NormalizeDob/);
    assert.match(app, /type="date"/);
    assert.match(app, /Advanced \/ Raw JSON/);
    assert.match(app, /grid-cols-\[minmax\(0,1fr\)\]/);
    assert.match(index, /max-height:88vh/);
    assert.match(index, /overflow-y:auto;overflow-x:hidden;flex:1 1 auto/);
    assert.match(app, /Scholar_No/);
    assert.match(app, /Batch_Session/);
    assert.match(app, /LinkedIn_URL/);
    assert.match(app, /GitHub_URL/);
    assert.match(app, /Resume_URL/);
    assert.match(app, /Subjects &amp; Assessments/);
    assert.match(app, /data-student360-subject-semester/);
    assert.match(app, /data-student360-subject-add/);
    assert.match(app, /data-student360-subject-remove/);
    assert.match(app, /data-student360-subject-max-field/);
    assert.match(app, /data-student360-auto-internal/);
    assert.match(app, /data-student360-subject-over-max/);
    assert.match(app, /Subjects_Performance_JSON/);
    assert.match(app, /Class 10/);
    assert.match(app, /Percentage \/ Marks/);
    assert.match(api, /'searchStudent360'/);
    assert.match(app, /data-student360-pdf/);
    assert.match(app, /data-student360-avatar/);
    assert.match(app, /student360Initials/);
    assert.match(app, /data-student360-kpis/);
    assert.match(app, /data-student360-sgpa-pill/);
    assert.match(index, /css\/student360\.css/);
    assert.match(styles, /data-student360-card/);
    assert.match(styles, /translateY\(-2px\)/);
    assert.match(styles, /aria-selected="true"/);
    assert.match(app, /@page\{size:A4 portrait;margin:14mm\}/);
    const myProfile = app.match(/async function showMyProfile\(force\) \{[\s\S]*?\n\}/);
    assert.ok(myProfile);
    assert.match(myProfile[0], /apiCall\('searchStudent360'/);
    assert.match(myProfile[0], /renderStudent360Card\(profile, \$\('pfMine'\)\)/);
});

test('Student 360 DOB normalization strips ISO time and timezone components', () => {
    const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
    const declaration = app.match(/function student360NormalizeDob\(value\) \{[\s\S]*?\n\}/);
    assert.ok(declaration, 'DOB normalizer should be present in the Student 360 UI');
    const normalize = vm.runInNewContext('(' + declaration[0] + ')');
    assert.equal(normalize('2006-02-05T08:00:00.000Z'), '2006-02-05');
    assert.equal(normalize('2006-02-05'), '2006-02-05');
    assert.equal(normalize('not-a-date'), '');
});

test('Student 360 card formats audit dates and backlog states for display', () => {
    const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
    const dateDeclaration = app.match(/function student360FormatUpdatedAt\(value\) \{[\s\S]*?\n\}/);
    const backlogDeclaration = app.match(/function student360BacklogMeta\(value\) \{[\s\S]*?\n\}/);
    assert.ok(dateDeclaration, 'Updated date formatter should be present');
    assert.ok(backlogDeclaration, 'Backlog display helper should be present');

    const formatDate = vm.runInNewContext('(' + dateDeclaration[0] + ')');
    const backlogMeta = vm.runInNewContext('(' + backlogDeclaration[0] + ')');
    assert.equal(formatDate('2026-12-23T20:17:07.716Z'), '23 Dec 2026');
    assert.equal(formatDate('Thu Dec 24 2026 13:30:00 GMT+0530 (India Standard Time)'), '24 Dec 2026');
    assert.equal(backlogMeta(0).label, 'None');
    assert.match(backlogMeta(0).classes, /emerald/);
    assert.equal(backlogMeta('BT-102').label, 'BT-102');
    assert.match(backlogMeta('BT-102').classes, /rose/);
    assert.equal(backlogMeta('').label, '—');
    assert.match(backlogMeta('').classes, /slate/);
});

test('Student 360 subject scores use single fields and read legacy assignment and quiz slots', () => {
    const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
    const fields = app.match(/const STUDENT360_SUBJECT_FIELDS = \[[\s\S]*?\n\];/);
    const legacyFields = app.match(/const STUDENT360_SUBJECT_LEGACY_MARKS = \{[\s\S]*?\n\};/);
    const storedMark = app.match(/function student360SubjectStoredMark\(subject, field\) \{[\s\S]*?\n\}/);
    const value = app.match(/function student360SubjectValue\(subject, key\) \{[\s\S]*?\n\}/);
    const editorData = app.match(/function student360SubjectsEditorData\(value\) \{[\s\S]*?\n\}/);
    const serializeData = app.match(/function student360SerializeSubjectsData\(semesters\) \{[\s\S]*?\n\}/);
    assert.ok(fields, 'Subject field defaults should be present');
    assert.ok(legacyFields, 'Legacy assignment and quiz fields should be mapped');
    assert.ok(storedMark, 'Legacy score values should resolve without changing canonical fields');
    assert.ok(value, 'Subject score display helper should be present');
    assert.ok(editorData, 'Legacy subject marks should load into the simplified editor');
    assert.ok(serializeData, 'Simplified subject marks should serialize for saving');
    const context = {
        student360DisplayValue: item => String(item === undefined || item === null ? '—' : item),
        esc: item => String(item === undefined || item === null ? '' : item),
        student360ParseJson: item => JSON.parse(item),
        student360SemesterNumber: item => String(item).replace(/^Sem\s*/i, '')
    };
    vm.createContext(context);
    vm.runInContext(fields[0] + '\n' + legacyFields[0] + '\n' + storedMark[0] + '\n' + value[0] +
        '\n' + editorData[0] + '\n' + serializeData[0] +
        '\n' + app.match(/function student360SubjectCard\(subject\) \{[\s\S]*?\n\}/)[0] +
        '\nthis.subjectValue = student360SubjectValue; this.subjectFields = STUDENT360_SUBJECT_FIELDS;' +
        'this.subjectCard = student360SubjectCard; this.editSubjects = student360SubjectsEditorData;' +
        'this.serializeSubjects = student360SerializeSubjectsData;', context);

    const fieldKeys = Array.from(context.subjectFields, field => field.key);
    assert.equal(fieldKeys.filter(key => key === 'Assignment').length, 1);
    assert.equal(fieldKeys.filter(key => key === 'Quiz').length, 1);
    assert.equal(fieldKeys.some(key => /^(Assignment|Quiz)_[12]$/.test(key)), false);
    assert.equal(context.subjectValue({ Assignment: '3' }, 'Assignment'), '3/5');
    assert.equal(context.subjectValue({ Quiz: '4', Quiz_Max: '10' }, 'Quiz'), '4/10');
    assert.equal(context.subjectValue({ Practical_Lab: '7' }, 'Practical_Lab'), '7/10');
    assert.equal(context.subjectValue({ MST_1: '18' }, 'MST_1'), '18');
    assert.equal(context.subjectValue({ MST_1: '18', MST_1_Max: '20' }, 'MST_1'), '18/20');
    assert.equal(context.subjectValue({ assignment1: '3', assignment2: '4' }, 'Assignment'), '3/5');
    assert.equal(context.subjectValue({ Assignment_1: '', Assignment_2: '4', Assignment_2_Max: '8' }, 'Assignment'), '4/8');
    assert.equal(context.subjectValue({ quiz2: '2', quiz2Max: '10' }, 'Quiz'), '2/10');
    assert.equal(context.subjectValue({ assignment1: '3', assignment1_max: '8' }, 'Assignment'), '3/8');
    assert.equal(context.subjectValue({ Assignment: 'bonus', Assignment_Max: '5' }, 'Assignment'), 'bonus');
    assert.equal(context.subjectValue({ Assignment: '3', Assignment_Max: '' }, 'Assignment'), '3');
    const editorSubjects = context.editSubjects(JSON.stringify({
        5: [{ Assignment_1: '3', Assignment_1_Max: '5', Assignment_2: '2', Quiz_2: '4' }]
    }));
    assert.equal(editorSubjects['5'][0].Assignment, '3');
    assert.equal(editorSubjects['5'][0].Assignment_Max, '5');
    assert.equal(editorSubjects['5'][0].Quiz, '4');
    const savedSubjects = JSON.parse(context.serializeSubjects(editorSubjects))['5'][0];
    assert.equal(savedSubjects.Assignment, '3');
    assert.equal(savedSubjects.Quiz, '4');
    assert.equal(savedSubjects.Assignment_2, '2');
    assert.equal(savedSubjects.Quiz_2, '4');
    const card = context.subjectCard({
        Subject_Name: 'Algorithms',
        Assignment: '3',
        Quiz: '4',
        Practical_Lab: '7'
    });
    assert.match(card, /Assignment<\/dt>/);
    assert.match(card, /Quiz<\/dt>/);
    assert.doesNotMatch(card, /Assignment-[12]|Quiz-[12]/);
});

test('Student 360 PDF includes all sections and the full semester table', () => {
    const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
    const declaration = app.match(/function student360PdfDocument\(record\) \{[\s\S]*?\n\}/);
    assert.ok(declaration, 'PDF document builder should be present');
    const sections = [
        { id: 'personal', label: 'Personal & Contact' },
        { id: 'schooling', label: 'Schooling & Entrance' },
        { id: 'mentor', label: 'Mentor Reviews' },
        { id: 'achievements', label: 'Certifications, Projects & Internships' },
        { id: 'placement', label: 'Placement & Career Links' },
        { id: 'subjects', label: 'Subjects & Assessments' }
    ];
    const buildPdf = vm.runInNewContext('(' + declaration[0] + ')', {
        STUDENT360_SECTIONS: sections,
        esc: value => String(value === undefined || value === null ? '' : value),
        student360RecordSection: (record, section) => '<article>ALL_SECTION_' + section + '</article>',
        student360SubjectsPdfSection: () => '<article>ALL_SEMESTER_SUBJECTS</article>',
        student360SemesterRows: () => '<tr><td>Sem 1</td></tr><tr><td>Sem 8</td></tr>',
        student360DisplayValue: value => String(value === undefined || value === null || value === '' ? '—' : value),
        student360BatchLabel: value => String(value || '—'),
        student360BacklogMeta: value => ({ label: String(value || 'None') })
    });
    const html = buildPdf({
        Enrollment_No: 'S1001',
        Batch_Session: '2023-2027',
        Scholar_No: 'SCH-1',
        CGPA: '8.5',
        Active_Backlogs: '0',
        Attendance_Percent: '91',
        Dream_Company: 'Example Corp'
    });
    assert.match(html, /JNCT Bhopal — CSE \(AI&amp;DS\) \| Student 360° Academic Profile/);
    sections.filter(section => section.id !== 'subjects').forEach(section =>
        assert.ok(html.includes('ALL_SECTION_' + section.id))
    );
    assert.ok(html.includes('ALL_SEMESTER_SUBJECTS'));
    assert.match(html, /Sem 1/);
    assert.match(html, /Sem 8/);
    assert.match(html, /@page\{size:A4 portrait;margin:14mm\}/);
});
