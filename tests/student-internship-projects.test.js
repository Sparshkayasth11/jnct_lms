const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const appSource = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
const htmlSource = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function createInternshipViewContext() {
    const normalizeStart = appSource.indexOf('function normalizeSem(val) {');
    const normalizeEnd = appSource.indexOf('\nfunction studentAnnouncementSemesterValue', normalizeStart);
    const helperStart = appSource.indexOf('function isInternshipOrProject(entry) {');
    const helperEnd = appSource.indexOf('\nfunction mentorInternshipProjectRole', helperStart);
    assert.ok(normalizeStart >= 0 && normalizeEnd > normalizeStart, 'semester normalizer should exist');
    assert.ok(helperStart >= 0 && helperEnd > helperStart, 'internship/project view helpers should exist');

    const context = {
        currentUser: { role: 'STUDENT', enrollment: 'STU-1', semester: '7' },
        studentData: { details: { enrollment: 'STU-1', semester: '7' } },
        normalizeAppRole: role => String(role || '').trim().toUpperCase(),
        normalizeListResponse: value => Array.isArray(value) ? value : [],
        examBool: value => /^(true|1|yes|done|completed|verified)$/i.test(String(value || '').trim()),
        esc: value => String(value == null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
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
        context.studentData.details.semester || context.currentUser.semester || '';
    vm.createContext(context);
    vm.runInContext(appSource.slice(normalizeStart, normalizeEnd), context);
    vm.runInContext(appSource.slice(helperStart, helperEnd) +
        '\nthis.buildRecords = studentInternshipProjectRecords;' +
        '\nthis.getTypeSlot = studentInternshipProjectTypeSlot;' +
        '\nthis.renderCards = renderStudentInternshipProjectCards;' +
        '\nthis.getStatus = studentInternshipProjectStatus;', context);
    return context;
}

test('dedicated view combines only this student’s internship/project performance and Exam Form records', () => {
    const context = createInternshipViewContext();
    const performance = [
        { enrollment: 'STU-1', semester: '7', subjectCode: 'AD-607', subjectName: 'Internship-III', marks: '82', evaluationNotes: 'Industry review' },
        { enrollment: 'STU-1', semester: '7', subjectCode: 'AD-706', subjectName: 'Major Project - I', marks: '88' },
        { enrollment: 'STU-1', semester: '7', subjectCode: 'AD-701', subjectName: 'AI for Computer Vision', marks: '91' },
        { enrollment: 'STU-1', semester: '6', subjectCode: 'AD-606', subjectName: 'Internship-II', marks: '78' }
    ];
    const examResponse = {
        records: [
            { EnrollmentNo: 'STU-1', Semester: '7', SubjectCode: 'AD-607', SubjectName: 'Internship-III', CurrentStage: 'Forwarded to HOD' },
            { EnrollmentNo: 'OTHER', Semester: '7', SubjectCode: 'AD-706', SubjectName: 'Major Project - I', CurrentStage: 'Pending' }
        ],
        requirements: [
            { EnrollmentNo: 'STU-1', Semester: '7', RequirementType: 'MAJOR_PROJECT', RequirementLabel: 'Major Project', Completed: true },
            { EnrollmentNo: 'STU-1', Semester: '6', RequirementType: 'INTERNSHIP', RequirementLabel: 'Internship', Completed: false }
        ],
        mentorRows: [
            {
                enrollment: 'STU-1', semester: '7', type: 'Internship', subjectCode: 'AD-607',
                subjectName: 'Internship-III', score: '90', status: 'Verified',
                internshipGuide: 'Guide One'
            },
            {
                enrollment: ' stu-1 ', semester: '7', type: 'Minor Project', subjectCode: 'AD-706',
                subjectName: 'Major Project - I', projectTitle: 'Vision Attendance System',
                groupId: 'G-01', groupLeader: 'STU-1', groupLeaderName: 'Student One',
                score: '90', status: 'Verified', guideName: 'Guide Two',
                projectGuide: 'Guide Two',
                groupMembers: [
                    { enrollment: 'STU-1', name: 'Student One' },
                    { enrollment: 'STU-2', name: 'Student Two' }
                ]
            },
            { enrollment: 'OTHER', semester: '7', type: 'Project', subjectCode: 'AD-706', groupId: 'G-02' }
        ]
    };
    const records = context.buildRecords(performance, examResponse, '7');

    assert.equal(context.getTypeSlot({ Type: 'Project' }), 'project');
    assert.equal(context.getTypeSlot({ Type: 'Minor Project' }), 'project');
    assert.equal(context.getTypeSlot({ Type: 'MAJOR_PROJECT' }), 'project');
    assert.equal(context.getTypeSlot({ Type: 'Internship', Project_Title: 'Major Project - I' }), 'internship');
    assert.equal(records.length, 2);
    assert.equal(records[0].CurrentStage, 'Forwarded to HOD');
    assert.equal(records[0].marks, '82');
    assert.equal(records[0].score, '90');
    assert.equal(records[0].internshipGuide, 'Guide One');
    assert.equal(records[0].evaluationNotes, 'Industry review');
    assert.equal(records[1].score, '90');
    assert.equal(records[1].projectTitle, 'Vision Attendance System');
    assert.equal(records[1].groupId, 'G-01');
    assert.equal(records[1].groupLeaderName, 'Student One');
    assert.equal(records[1].projectGuide, 'Guide Two');
    assert.deepEqual(Array.from(records[1].groupMembers, member => member.name), [
        'Student One', 'Student Two'
    ]);
    assert.equal(records.some(record => record.enrollment === 'OTHER'), false);
    assert.equal(records[1].RequirementLabel, 'Major Project');
    assert.equal(context.getStatus(records[1]), 'Verified');
});

test('cards show stage, score, notes and semester without MST columns', () => {
    const context = createInternshipViewContext();
    const markup = context.renderCards([{
        SubjectCode: 'AD-706',
        SubjectName: 'Major Project - I',
        Semester: '7',
        CurrentStage: 'Submitted',
        Score: '88',
        EvaluationNotes: 'Reviewed'
    }]);

    assert.match(markup, /AD-706/);
    assert.match(markup, /Major Project - I/);
    assert.match(markup, /Semester 7/);
    assert.match(markup, /Submitted/);
    assert.match(markup, /88/);
    assert.match(markup, /Reviewed/);
    assert.match(markup, /Group ID/);
    assert.match(markup, /Group Leader/);
    assert.match(markup, /Project Guide/);
    assert.match(markup, /Group Members/);
    assert.doesNotMatch(markup, /Internship Guide/);
    assert.doesNotMatch(markup, /MST-1|MST-2/);
    assert.match(context.renderCards([]), /No internship or project records found for this semester/);
});

test('Project card maps saved sheet aliases and group members', () => {
    const context = createInternshipViewContext();
    const markup = context.renderCards([{
        Type: 'Major Project',
        Enrollment: 'STU-1',
        Semester: '7',
        Group_ID: 'G-01',
        Group_Leader: 'STU-1',
        Group_Leader_Name: 'Student One',
        Project_Title: 'Vision Attendance System',
        Guide_Name: 'Project Guide',
        Guide_Email: 'guide@example.edu',
        Score: '88',
        Max_Marks: '100',
        Status: 'Verified',
        Remarks: 'Reviewed',
        groupMembers: [
            { enrollment: 'STU-1', name: 'Student One' },
            { enrollment: 'STU-2', name: 'Student Two' }
        ]
    }]);

    assert.match(markup, /Vision Attendance System/);
    assert.match(markup, /G-01/);
    assert.match(markup, /Student One/);
    assert.match(markup, /Project Guide/);
    assert.match(markup, /88 \/ 100/);
    assert.match(markup, /Verified/);
    assert.match(markup, /Reviewed/);
    assert.match(markup, /Student Two/);
});

test('Internship cards show only the Internship Guide and evaluation fields', () => {
    const context = createInternshipViewContext();
    const markup = context.renderCards([{
        Type: 'Internship',
        Student_Name: 'Mentee One',
        Semester: '5',
        Guide_Name: 'Prof. Rani Kushwaha',
        Status: 'Verified',
        Score: '90',
        Max_Marks: '100',
        Remarks: 'Industry review'
    }]);
    assert.match(markup, /Internship Guide/);
    assert.match(markup, /Prof\. Rani Kushwaha/);
    assert.doesNotMatch(markup, /Group ID|Group Leader|Project Guide|Group Members/);
});

test('Project cards render above internship cards and show the full group leader name', () => {
    const context = createInternshipViewContext();
    const longLeaderName = 'Alexandra Student Name with Several Words';
    const markup = context.renderCards([
        { Type: 'Internship', SubjectCode: 'AD-607', SubjectName: 'Internship-III', Semester: '7' },
        {
            Type: 'Major Project', SubjectCode: 'AD-706', SubjectName: 'Major Project - I',
            Semester: '7', Group_Leader_Name: longLeaderName
        }
    ]);

    assert.ok(markup.indexOf('AD-706') < markup.indexOf('AD-607'));
    assert.match(markup, new RegExp(longLeaderName));
    assert.match(markup, /student-internship-project-leader-name/);
});

test('Student sidebar, refresh, and navigation history expose the dedicated view', () => {
    assert.match(htmlSource, /id="studentNav"[\s\S]*?id="btnStudentInternshipProjects"[\s\S]*?Internship &amp; Projects/);
    assert.match(htmlSource, /id="studentInternshipProjectCount"/);
    assert.match(htmlSource, /id="studentInternshipProjectsRefresh"[\s\S]*?showStudentInternshipProjects\(true\)/);
    assert.match(htmlSource, /id="studentInternshipProjectsPanel"/);
    assert.match(appSource, /apiCall\('getExamFormData', \{ sem: semester \}\)/);
    assert.match(appSource, /apiCall\('getMentorInternshipProjectSheet', \{ semester: semester \}\)/);
    assert.match(appSource, /if \(forceRefresh === true\) studentInternshipProjectExamData = null/);
    assert.match(appSource, /rowEnrollment !== enrollment/);
    assert.match(appSource, /studentPerformanceSubjects\(performance\)\.forEach/);
    assert.match(appSource, /\['studentInternshipProjectsPanel', 'internship-projects'\]/);
    assert.match(appSource, /'internship-projects': \(\) => window\.showStudentInternshipProjects\(false\)/);
});
