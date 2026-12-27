const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

function extractFunction(source, signature, nextSignature) {
    const start = source.indexOf(signature);
    const end = source.indexOf(nextSignature, start);
    assert.ok(start >= 0 && end > start, signature + ' should exist in app.js');
    return source.slice(start, end).trim();
}

function loadSummaryHelpers() {
    const source = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
    const functions = [
        extractFunction(source, 'function examRequirementItemsForSubject(record) {',
            '\nfunction examCanonicalSubjectCode'),
        extractFunction(source, 'function examBool(value) {', '\nfunction examStage('),
        extractFunction(source, 'function examHodStudentKey(value) {',
            '\nfunction examHodStudentGroups(students, records)'),
        extractFunction(source, 'function examHodStudentGroups(students, records) {',
            '\nfunction examHodFilterStudentGroups(groups, filter, activityFilter)'),
        extractFunction(source, 'function examHodFilterStudentGroups(groups, filter, activityFilter) {',
            '\nfunction examHodSortStudentGroups(groups)'),
        extractFunction(source, 'function examHodSortStudentGroups(groups) {',
            '\nfunction examHodPageStudentGroups(groups, page, pageSize)'),
        extractFunction(source, 'function examHodPageStudentGroups(groups, page, pageSize) {',
            '\nfunction examHodStudentSummary(group)'),
        extractFunction(source, 'function examHodStudentSummary(group) {', '\nfunction examHodStagePill(')
    ].join('\n\n');
    const context = {
        examRequirementItems: [
            ['AssignmentDone', 'Assignment'],
            ['QuizDone', 'Quiz'],
            ['PracticalDone', 'Practical']
        ]
    };
    vm.createContext(context);
    vm.runInContext(functions +
        '\nthis.summarize = examHodStudentSummary; this.mergeStudents = examHodStudentGroups;' +
        'this.filterStudents = examHodFilterStudentGroups; this.sortStudents = examHodSortStudentGroups;' +
        'this.pageStudents = examHodPageStudentGroups;' +
        'this.requirementItems = examRequirementItemsForSubject;', context);
    return {
        summarize: context.summarize,
        mergeStudents: context.mergeStudents,
        filterStudents: context.filterStudents,
        sortStudents: context.sortStudents,
        pageStudents: context.pageStudents,
        requirementItems: context.requirementItems
    };
}

function subject(code, state) {
    return Object.assign({
        SubjectCode: code,
        SubjectType: 'Theory',
        AssignmentDone: true,
        QuizDone: true,
        FacultyForwarded: false,
        MentorLocked: false,
        HodForwarded: false
    }, state || {});
}

test('HOD student summary counts completed subject requirements and explains pending subjects', () => {
    const summarize = loadSummaryHelpers().summarize;
    const records = [
        subject('AD-501', { FacultyForwarded: true, MentorLocked: true }),
        subject('AD-502', { AssignmentDone: false }),
        subject('AD-503', { FacultyForwarded: true, MentorLocked: true }),
        subject('AD-504', { AssignmentDone: false, QuizDone: false }),
        subject('AD-505', { FacultyForwarded: true, MentorLocked: true }),
        subject('AD-506')
    ];
    const summary = summarize({ records: records });

    assert.equal(summary.progress, '4/6 Done');
    assert.equal(summary.status, 'Pending Requirements');
    assert.match(summary.pendingReason, /AD-502 pending \(assignment\)/);
    assert.match(summary.pendingReason, /AD-504 pending \(assignment\/quiz\)/);
    assert.match(summary.pendingReason, /AD-506 pending \(faculty forward\)/);
});

test('HOD summary identifies rows with no exam-form activity as not submitted', () => {
    const summarize = loadSummaryHelpers().summarize;
    const summary = summarize({
        records: [
            subject('AD-501', { AssignmentDone: false, QuizDone: false }),
            subject('AD-502', {
                AssignmentDone: false,
                QuizDone: false,
                PracticalDone: false
            })
        ]
    });

    assert.equal(summary.progress, '0/2 Done');
    assert.equal(summary.status, 'Pending Requirements');
    assert.equal(summary.pendingReason, 'No exam form submitted yet');
});

test('HOD summary distinguishes awaiting mentor, forwarded to HOD, and HOD done', () => {
    const summarize = loadSummaryHelpers().summarize;
    const completedSubject = subject('AD-501', {
        FacultyForwarded: true,
        MentorLocked: true,
        HodForwarded: true
    });
    const awaitingMentor = summarize({
        records: [Object.assign({}, completedSubject, { MentorLocked: false, HodForwarded: false })]
    });
    const forwardedToHod = summarize({
        records: [Object.assign({}, completedSubject, { HodForwarded: false })]
    });
    const hodDone = summarize({ records: [completedSubject] });

    assert.equal(awaitingMentor.status, 'Awaiting Mentor');
    assert.equal(awaitingMentor.pendingReason, 'Completed — Awaiting Mentor forward');
    assert.equal(forwardedToHod.status, 'Forwarded to HOD');
    assert.equal(forwardedToHod.pendingReason, '—');
    assert.equal(hodDone.status, 'HOD Done');
    assert.equal(hodDone.pendingReason, '—');
});

test('HOD roster merge keeps semester students with no exam-form records', () => {
    const helpers = loadSummaryHelpers();
    const done = subject('AD-501', {
        EnrollmentNo: '0131AD231067',
        StudentName: 'SPARSH SRIVASTAVA',
        FacultyForwarded: true,
        MentorLocked: true,
        HodForwarded: true
    });
    const groups = helpers.mergeStudents([
        { enrollment: '0131AD231067', name: 'SPARSH SRIVASTAVA' },
        { enrollment: '0131AD231068', name: 'PENDING STUDENT' }
    ], [done]);

    assert.equal(groups.length, 2);
    assert.equal(groups[0].name, 'PENDING STUDENT');
    assert.equal(groups[0].records.length, 0);
    assert.equal(helpers.summarize(groups[0]).pendingReason, 'No exam form submitted yet');
    assert.equal(helpers.summarize(groups[1]).status, 'HOD Done');
});

test('HOD status filters separate actionable, pending, and completed students', () => {
    const filterStudents = loadSummaryHelpers().filterStudents;
    const groups = [
        { status: 'Forwarded to HOD', hasActivity: true },
        { status: 'Pending Requirements', hasActivity: true },
        { status: 'Awaiting Mentor', hasActivity: true },
        { status: 'Pending Requirements', hasActivity: false },
        { status: 'HOD Done', hasActivity: true }
    ];

    assert.equal(filterStudents(groups, 'all').length, 5);
    assert.deepEqual(Array.from(filterStudents(groups, 'forwarded'), group => group.status),
        ['Forwarded to HOD']);
    assert.deepEqual(Array.from(filterStudents(groups, 'not-forwarded'), group => group.status),
        ['Pending Requirements', 'Awaiting Mentor', 'Pending Requirements']);
    assert.deepEqual(Array.from(filterStudents(groups, 'done'), group => group.status), ['HOD Done']);
    assert.equal(filterStudents(groups, 'all', 'activity').length, 4);
    assert.equal(filterStudents(groups, 'all', 'none').length, 1);
});

test('HOD list sorts completed and forwarded students first and paginates 61 rows', () => {
    const helpers = loadSummaryHelpers();
    const sorted = helpers.sortStudents([
        { status: 'Pending Requirements', name: 'A pending' },
        { status: 'Forwarded to HOD', name: 'B forwarded' },
        { status: 'HOD Done', name: 'Z completed' }
    ]);
    assert.deepEqual(Array.from(sorted, group => group.status),
        ['HOD Done', 'Forwarded to HOD', 'Pending Requirements']);

    const groups = Array.from({ length: 61 }, (_, index) => ({ index: index }));
    const first = helpers.pageStudents(groups, 1, 25);
    const second = helpers.pageStudents(groups, 2, 25);
    const third = helpers.pageStudents(groups, 3, 25);
    assert.equal(first.rows.length, 25);
    assert.equal(second.rows.length, 25);
    assert.equal(third.rows.length, 11);
    assert.equal(third.pageCount, 3);
    assert.equal(helpers.pageStudents(groups, 9, 25).page, 3);
});

test('HOD view has required status filters and retains the existing bulk-forward action', () => {
    const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
    const backend = fs.readFileSync(path.join(root, 'code.gs'), 'utf8');
    assert.match(index, /id="examHodStudentFilter"[\s\S]*?All Students[\s\S]*?Forwarded to HOD[\s\S]*?Not Forwarded[\s\S]*?HOD Done/);
    assert.match(index, /Has Form \/ Activity[\s\S]*?No Form Submitted/);
    assert.match(app, /if \(role === 'HOD'\) \{\s*examRenderHodStudentRecords\(\);\s*return;/);
    assert.match(app, /examHodPageStudentGroups\(\s*filtered,\s*examWorkflowPage,\s*examWorkflowPageSize/);
    assert.match(backend, /if \(role === 'HOD'\) \{\s*return \{[\s\S]*?records: allRecords, students: students/);
    assert.match(app, /saveExamChange\('bulkForwardByHod',\s*\{\s*sem: \$\('examSemSelect'\)\.value,\s*enrollments:/);
});

test('My Subjects shows Practical alongside Assignment and Quiz only when configured', () => {
    const itemsFor = loadSummaryHelpers().requirementItems;
    const configured = itemsFor({
        SubjectType: 'Theory',
        PracticalConfigured: true,
        PracticalDone: false
    }).map(item => item[0]);
    const unconfigured = itemsFor({
        SubjectType: 'Theory',
        PracticalConfigured: false,
        PracticalDone: false
    }).map(item => item[0]);
    const legacyLab = itemsFor({
        SubjectType: 'Lab',
        PracticalDone: false
    }).map(item => item[0]);

    assert.deepEqual(Array.from(configured), ['AssignmentDone', 'QuizDone', 'PracticalDone']);
    assert.deepEqual(Array.from(unconfigured), ['AssignmentDone', 'QuizDone']);
    assert.deepEqual(Array.from(legacyLab), ['AssignmentDone', 'QuizDone', 'PracticalDone']);
});

test('Exam Form row renderer always shows unchecked Practical when configuration is absent', () => {
    const source = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
    const functions = [
        extractFunction(source, 'function examRecordFlag(record, field, label, editable, locked, compact) {',
            '\nfunction examRequirementControls'),
        extractFunction(source, 'function examRequirementControls(record, editable, locked, compact) {',
            '\nfunction examFacultyForwardAction')
    ].join('\n\n');
    const context = {
        examRequirementItems: [
            ['AssignmentDone', 'Assignment'],
            ['QuizDone', 'Quiz'],
            ['PracticalDone', 'Practical']
        ],
        examPendingFacultyValue: () => undefined,
        examBool: value => value === true || String(value || '').toLowerCase() === 'true',
        examWorkflowEnabled: true,
        esc: value => String(value || '')
    };
    vm.createContext(context);
    vm.runInContext(functions + '\nthis.renderRequirements = examRequirementControls;', context);

    const html = context.renderRequirements({
        EnrollmentNo: 'E1001',
        SubjectCode: 'AD-502',
        StudentName: 'Student',
        PracticalConfigured: false
    }, true, false, false);
    const fields = Array.from(html.matchAll(/data-exam-field="([^"]+)"/g), match => match[1]);
    const practicalInput = html.match(/<input type="checkbox" data-exam-field="practicaldone"[^>]*>/);

    assert.deepEqual(fields, ['assignmentdone', 'quizdone', 'practicaldone']);
    assert.ok(practicalInput);
    assert.doesNotMatch(practicalInput[0], /\bchecked\b/);
});

test('Exam Form practical support detects both header aliases without adding a legacy status column', () => {
    const source = fs.readFileSync(path.join(root, 'code.gs'), 'utf8');
    const start = source.indexOf('function examFormSheetHeaders_(');
    const end = source.indexOf('\nfunction examFormHasSubjectVariantSuffix_', start);
    assert.ok(start >= 0 && end > start, 'practical header helpers should exist in code.gs');
    const sheets = {
        EXAM_FORM_STATUS: ['EnrollmentNo', 'AssignmentDone', 'QuizDone'],
        EXAM_FORM_REQUIREMENTS: ['Semester', 'EnrollmentNo', 'SubjectCode', 'Practical_Done']
    };
    const context = {
        SHEET_NAMES: {
            EXAM_FORM_STATUS: 'EXAM_FORM_STATUS',
            EXAM_FORM_REQUIREMENTS: 'EXAM_FORM_REQUIREMENTS'
        },
        EXAM_FORM_HEADERS_: ['EnrollmentNo', 'AssignmentDone', 'QuizDone', 'PracticalDone'],
        EXAM_FORM_REQUIREMENT_HEADERS_: ['Semester', 'EnrollmentNo', 'RequirementType', 'Completed'],
        findExistingSheet_: name => sheets[name] ? {
            getLastRow: () => 1,
            getLastColumn: () => sheets[name].length,
            getRange: () => ({ getValues: () => [sheets[name]] })
        } : null,
        headerKey_: value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '')
    };
    vm.createContext(context);
    vm.runInContext(source.slice(start, end) + `
        this.headersForStatus = examFormStatusEnsureHeaders_;
        this.practicalStorage = examFormPracticalStorage_;
    `, context);

    assert.deepEqual(Array.from(context.headersForStatus()),
        ['EnrollmentNo', 'AssignmentDone', 'QuizDone']);
    assert.deepEqual(JSON.parse(JSON.stringify(context.practicalStorage())), {
        statusHeader: '',
        requirementHeader: 'Practical_Done',
        requirementSubjectCode: true
    });

    sheets.EXAM_FORM_STATUS = ['EnrollmentNo', 'Practical'];
    assert.deepEqual(JSON.parse(JSON.stringify(context.practicalStorage())), {
        statusHeader: 'Practical',
        requirementHeader: 'Practical_Done',
        requirementSubjectCode: true
    });
});

test('Practical fallback updates only the matching requirements cell', () => {
    const source = fs.readFileSync(path.join(root, 'code.gs'), 'utf8');
    const start = source.indexOf('function examFormPracticalRequirementKey_(');
    const end = source.indexOf('\nfunction examFormMergeSubjectAliases_', start);
    assert.ok(start >= 0 && end > start, 'practical requirement update helpers should exist in code.gs');
    const headers = ['Semester', 'EnrollmentNo', 'SubjectCode', 'Practical_Done', 'Notes'];
    const grid = [
        headers,
        ['5', 'E1001', 'CS-501', false, 'preserve this row'],
        ['5', 'E1002', 'CS-501', false, 'leave untouched']
    ];
    const context = {
        SHEET_NAMES: { EXAM_FORM_REQUIREMENTS: 'EXAM_FORM_REQUIREMENTS' },
        EXAM_FORM_REQUIREMENT_HEADERS_: headers,
        Utilities: { formatDate: () => 'timestamp' },
        examFormPracticalStorage_: () => ({
            statusHeader: '',
            requirementHeader: 'Practical_Done',
            requirementSubjectCode: true
        }),
        examFormSheetHeaders_: () => headers,
        examFormIdentity_: value => String(value || '').trim().toLowerCase(),
        examFormCanonicalSubjectCode_: value => String(value || '').trim().toUpperCase(),
        normSemester_: value => String(value || '').replace(/\D/g, ''),
        headerKey_: value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, ''),
        val_: (row, keys) => {
            const wanted = keys.map(key => key.toLowerCase().replace(/[^a-z0-9]/g, ''));
            const actual = Object.keys(row || {}).find(key =>
                wanted.indexOf(key.toLowerCase().replace(/[^a-z0-9]/g, '')) >= 0
            );
            return actual ? row[actual] : '';
        },
        parseBool_: value => value === true || String(value || '').toLowerCase() === 'true',
        readRows_: () => grid.slice(1).map((row, index) => Object.assign({ _rowIndex: index + 2 },
            Object.fromEntries(headers.map((header, column) => [header, row[column]])))),
        findExistingSheet_: () => ({
            getLastRow: () => grid.length,
            getRange: (row, column) => ({
                setValue: value => { grid[row - 1][column - 1] = value; },
                setValues: values => {
                    values.forEach((newRow, rowIndex) => {
                        grid[row - 1 + rowIndex] = newRow.slice();
                    });
                }
            })
        }),
        invalidateSheetCache_: () => {}
    };
    vm.createContext(context);
    vm.runInContext(source.slice(start, end), context);
    context.examFormUpdatePracticalRequirement_('5', 'E1001', 'CS-501', true);

    assert.equal(grid[1][3], true);
    assert.equal(grid[1][4], 'preserve this row');
    assert.equal(grid[2][3], false);
    assert.equal(grid[2][4], 'leave untouched');

    context.examFormUpdatePracticalRequirement_('5', 'E1003', 'CS-501', true);
    assert.deepEqual(grid[3], ['5', 'E1003', 'CS-501', true, '']);
});

test('Practical requirement configuration applies to every student of the subject', () => {
    const source = fs.readFileSync(path.join(root, 'code.gs'), 'utf8');
    const start = source.indexOf('function examFormPracticalRequirementKey_(');
    const end = source.indexOf('\nfunction examFormPracticalRequirementsByKey_', start);
    assert.ok(start >= 0 && end > start, 'practical subject configuration helper should exist in code.gs');
    const context = {
        val_: (row, keys) => {
            const wanted = keys.map(key => key.toLowerCase());
            const actual = Object.keys(row || {}).find(key => wanted.indexOf(key.toLowerCase()) >= 0);
            return actual ? row[actual] : '';
        },
        normSemester_: value => String(value || '').replace(/\D/g, ''),
        examFormIdentity_: value => String(value || '').trim().toLowerCase(),
        examFormCanonicalSubjectCode_: value => String(value || '').trim().toUpperCase()
    };
    vm.createContext(context);
    vm.runInContext(source.slice(start, end) +
        '\nthis.subjectCodes = examFormPracticalSubjectCodes_;', context);

    const configured = context.subjectCodes([
        { Semester: '5', EnrollmentNo: 'E1001', SubjectCode: 'AD-502', Practical_Done: false },
        { Semester: '5', EnrollmentNo: 'E1002', SubjectCode: 'AD-502', Practical_Done: false },
        { Semester: '6', EnrollmentNo: 'E1003', SubjectCode: 'AD-503', Practical_Done: false }
    ], '5');

    assert.equal(configured['ad-502'], true);
    assert.equal(configured['ad-503'], undefined);
});

function loadFacultyPendingHelpers() {
    const source = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
    const start = source.indexOf('function examPendingChangeKey(');
    const end = source.indexOf('\nfunction examIsStandaloneSubjectRecord', start);
    assert.ok(start >= 0 && end > start, 'faculty pending-change helpers should exist in app.js');
    const context = {
        examCanonicalSubjectCode: value => String(value || '').trim().toUpperCase(),
        examBool: value => value === true || String(value || '').toLowerCase() === 'true' ||
            String(value || '') === '1',
        examFacultyStatusFields: {
            assignmentdone: 'AssignmentDone',
            quizdone: 'QuizDone',
            practicaldone: 'PracticalDone',
            forward: 'FacultyForwarded'
        }
    };
    vm.createContext(context);
    vm.runInContext(source.slice(start, end) + `
        this.setPending = examSetPendingFacultyChange;
        this.countPending = examPendingFacultyChangeCount;
        this.buildUpdates = examPendingFacultyUpdates;
    `, context);
    return context;
}

test('Faculty checkbox edits stay pending, batch by student/subject, and clear when reverted', () => {
    const helpers = loadFacultyPendingHelpers();
    const pending = Object.create(null);
    const records = [{
        EnrollmentNo: 'E1001',
        SubjectCode: 'CS-501',
        AssignmentDone: false,
        QuizDone: false,
        PracticalDone: false
    }];

    helpers.setPending(pending, records, 'E1001', 'cs-501', 'assignmentdone', true);
    helpers.setPending(pending, records, 'E1001', 'CS-501', 'quizdone', true);
    helpers.setPending(pending, records, 'E1001', 'CS-501', 'practicaldone', true);
    assert.equal(helpers.countPending(pending), 3);
    assert.deepEqual(JSON.parse(JSON.stringify(helpers.buildUpdates(pending))), [{
        enrollment: 'E1001',
        subjectCode: 'CS-501',
        changes: { assignmentdone: true, quizdone: true, practicaldone: true }
    }]);

    helpers.setPending(pending, records, 'E1001', 'CS-501', 'assignmentdone', false);
    assert.equal(helpers.countPending(pending), 2);
    helpers.setPending(pending, records, 'E1001', 'CS-501', 'quizdone', false);
    assert.equal(helpers.countPending(pending), 1);
    helpers.setPending(pending, records, 'E1001', 'CS-501', 'practicaldone', false);
    assert.equal(helpers.countPending(pending), 0);
});

test('Faculty My Subjects uses one batch save while HOD and standalone paths retain existing saves', () => {
    const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
    const backend = fs.readFileSync(path.join(root, 'code.gs'), 'utf8');
    assert.match(index, /id="examFacultySaveButton"[^>]*class="exam-faculty-save-button"[^>]*>Save Changes \(0\)/);
    assert.match(app, /\nasync function saveExamFacultyChanges\(\) \{[\s\S]*?examToast\('Saving changes\.\.\.', 'info'\)[\s\S]*?apiCall\('updateExamFormForward'/);
    assert.match(app, /\$\('examFacultySaveButton'\)\.addEventListener\('click',\s*saveExamFacultyChanges\)/);
    assert.match(app, /role === 'FACULTY' && examWorkflowActiveTab === 'subjects'[\s\S]*?examSetPendingFacultyChange\([\s\S]*?return;\s*\}\s*return saveExamChange\('updateExamFormForward'/);
    assert.match(app, /apiCall\('updateExamFormForward',\s*\{\s*sem: semester,\s*updates: updates/);
    assert.match(backend, /action === 'setExamFacultyStatus' && Object\.prototype\.hasOwnProperty\.call\(p, 'updates'\)/);
    assert.match(backend, /fields\.forEach\(field =>\s*\{\s*const actionField = String\(field\)\.toLowerCase\(\);\s*examFormApplyFacultyStatus_\(record, actionField, changes\[field\], enrollment, sem, session\)/);
    assert.match(app, /\$\('examStandaloneStaff'\)\.addEventListener\('change'[\s\S]*?saveExamChange\('updateExamFormRequirement'/);
});

function loadExamFacultyBatchBackend() {
    const source = fs.readFileSync(path.join(root, 'code.gs'), 'utf8');
    const start = source.indexOf('function examFormApplyFacultyStatus_(');
    const end = source.indexOf('\nfunction changeExamFormBulk_(', start);
    assert.ok(start >= 0 && end > start, 'faculty status and batch handlers should exist in code.gs');
    const saved = [];
    const context = {
        isHodAdminSession_: () => false,
        examFormCanMentor_: () => false,
        examFormAssignmentForSession_: (session, sem, code) =>
            session.assigned.indexOf(code) >= 0,
        examFormRequirementFields_: record => record.PracticalConfigured
            ? ['AssignmentDone', 'QuizDone', 'PracticalDone']
            : ['AssignmentDone', 'QuizDone'],
        examFormCanonicalSubjectCode_: value => String(value || '').trim().toUpperCase(),
        examFormPracticalStorage_: () => ({
            statusHeader: 'PracticalDone',
            requirementHeader: '',
            requirementSubjectCode: false
        }),
        examFormStudents_: () => [],
        examFormMentorMatchesStudent_: () => false,
        examFormIdentity_: value => String(value || '').trim().toLowerCase(),
        examFormConfig_: () => ({ '5': true }),
        examFormCurrentRows_: () => context.rows,
        examFormStage_: rows => rows.every(row => row.AssignmentDone && row.QuizDone)
            ? 'Ready for Mentor' : 'Awaiting Faculty',
        examFormSaveRecord_: record => saved.push(Object.assign({}, record)),
        parseBool_: value => value === true || String(value || '').toLowerCase() === 'true',
        val_: (record, keys) => {
            const wanted = keys.map(key => key.toLowerCase());
            const actual = Object.keys(record || {}).find(key => wanted.indexOf(key.toLowerCase()) >= 0);
            return actual ? record[actual] : '';
        },
        LockService: {
            getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} })
        },
        rows: [
            {
                EnrollmentNo: 'E1001', SubjectCode: 'CS-501',
                AssignmentDone: false, QuizDone: false,
                PracticalDone: false, PracticalConfigured: false
            },
            {
                EnrollmentNo: 'E1001', SubjectCode: 'CS-502',
                AssignmentDone: false, QuizDone: false,
                PracticalDone: false, PracticalConfigured: true
            }
        ]
    };
    vm.createContext(context);
    vm.runInContext(source.slice(start, end), context);
    context.saved = saved;
    return context;
}

test('Exam Form backend validates and saves a subject batch once per affected student row', () => {
    const backend = loadExamFacultyBatchBackend();
    const session = { role: 'FACULTY', assigned: ['CS-501', 'CS-502'], name: 'Faculty User' };
    const response = backend.changeExamFormFacultyStatusBatch_('5', [
        {
            enrollment: 'E1001', subjectCode: 'CS-501',
            changes: { assignmentdone: true, practicaldone: true }
        },
        { enrollment: 'E1001', subjectCode: 'CS-502', changes: { quizdone: true } }
    ], session);

    assert.equal(response.success, true);
    assert.equal(backend.saved.length, 2);
    assert.equal(backend.saved[0].AssignmentDone, true);
    assert.equal(backend.saved[0].PracticalDone, true);
    assert.equal(backend.saved[1].QuizDone, true);
    assert.ok(backend.saved.every(record => record.CurrentStage === 'Awaiting Faculty'));
});

test('Exam Form backend rejects an unauthorized batch without writing sheet rows', () => {
    const backend = loadExamFacultyBatchBackend();
    const session = { role: 'FACULTY', assigned: ['CS-501'], name: 'Faculty User' };

    assert.throws(() => backend.changeExamFormFacultyStatusBatch_('5', [
        { enrollment: 'E1001', subjectCode: 'CS-501', changes: { assignmentdone: true } },
        { enrollment: 'E1001', subjectCode: 'CS-502', changes: { quizdone: true } }
    ], session), /not allowed to update this subject requirements/);
    assert.equal(backend.saved.length, 0);
});
