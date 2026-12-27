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

function createBackend() {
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
        ])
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
    context.examFormMentorMatchesStudent_ = (session, student) =>
        !student.mentorEmail || student.mentorEmail === session.email;
    context.invalidateExamFormDerivedCache_ = () => {};
    context.sheets = sheets;
    return context;
}

test('Mentor can batch-save only mentee records and assign a guide from the staff list', () => {
    const context = createBackend();
    const mentor = { role: 'Mentor', email: 'mentor@example.edu', loginId: 'MTR1', name: 'Mentor One' };
    const response = context.getMentorInternshipProjectSheet_({}, mentor);
    assert.equal(response.rows.length, 2);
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

test('Faculty guide can edit assigned project evaluation without managing groups', () => {
    const context = createBackend();
    const mentor = { role: 'Mentor', email: 'mentor@example.edu', loginId: 'MTR1', name: 'Mentor One' };
    const menteeSheet = context.getMentorInternshipProjectSheet_({}, mentor);
    const project = menteeSheet.rows.find(row => row.type === 'Project');
    context.saveMentorInternshipProjectSheet_({
        rows: [{
            key: project.key,
            changes: { projectGuide: 'guide@example.edu' }
        }]
    }, mentor);

    const guide = context.getMentorInternshipProjectSheet_({}, {
        role: 'FACULTY', email: 'guide@example.edu', loginId: 'rani01', name: 'Prof. Rani Kushwaha'
    });
    assert.equal(guide.rows.length, 1);
    assert.equal(guide.rows[0].enrollment, 'M100');
    assert.equal(guide.rows[0].canEditEvaluation, true);
    assert.equal(guide.rows[0].canManageGroups, false);
    assert.equal(guide.rows[0].canEditProjectGuide, false);
    context.saveMentorInternshipProjectSheet_({
        rows: [{ key: guide.rows[0].key, changes: { score: '95' } }]
    }, { role: 'FACULTY', email: 'guide@example.edu', loginId: 'rani01', name: 'Prof. Rani Kushwaha' });
    assert.throws(() => context.saveMentorInternshipProjectSheet_({
        rows: [{ key: guide.rows[0].key, changes: { projectTitle: 'Changed by guide' } }]
    }, { role: 'FACULTY', email: 'guide@example.edu', loginId: 'rani01', name: 'Prof. Rani Kushwaha' }),
    /not authorized/i);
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
    const mobileTableStyles = styles.slice(styles.lastIndexOf('@media (max-width: 640px)'));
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
        mentorInternshipProjectIsProjectRow: row => /project/i.test(row.type),
        mentorInternshipProjectPendingValue: (row, field, fallback) => row[field] || fallback
    };
    vm.createContext(context);
    vm.runInContext(app.slice(start, end), context);
    assert.equal(context.mentorInternshipProjectDefaultTitle('5'), 'Minor Project');
    assert.equal(context.mentorInternshipProjectDefaultTitle('7'), 'Major Project');
    assert.equal(context.mentorInternshipProjectDefaultTitle('all'), '');
    context.mentorInternshipProjectRows.push({
        type: 'Minor Project', semester: '5', projectTitle: 'Minor Project - II'
    });
    assert.equal(context.mentorInternshipProjectDefaultTitle('5'), 'Minor Project - II');
    assert.equal(context.mentorInternshipProjectDefaultTitle('6'), 'Minor Project');
});
