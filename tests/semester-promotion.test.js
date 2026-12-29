const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

class MockSheet {
    constructor(name, values) {
        this.name = name;
        this.values = values;
        this.writes = [];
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
            getValues() {
                return Array.from({ length: rows }, (_, rowOffset) =>
                    Array.from({ length: columns }, (_, columnOffset) => {
                        const source = sheet.values[row + rowOffset - 1] || [];
                        return source[column + columnOffset - 1] === undefined
                            ? '' : source[column + columnOffset - 1];
                    })
                );
            },
            setValue(value) {
                const rowIndex = row - 1;
                const columnIndex = column - 1;
                if (!sheet.values[rowIndex]) sheet.values[rowIndex] = [];
                sheet.values[rowIndex][columnIndex] = value;
                sheet.writes.push({ row, column, value });
            }
        };
    }

    appendRow(row) { this.values.push(row.slice()); }
}

function createBackend() {
    const students = new MockSheet('Students_DB', [
        ['Enrollment No.', 'Student Name', 'Semester', 'Email'],
        ['S700', 'Seven A', '7', 'a@example.edu'],
        ['S701', 'Seven B', 'Sem 7', 'b@example.edu'],
        ['S500', 'Five', 'Semester 5', 'c@example.edu'],
        ['S300', 'Three', '3', 'd@example.edu'],
        ['S800', 'Eight', '8', 'e@example.edu'],
        ['S900', 'Graduated', 'Graduated', 'f@example.edu']
    ]);
    const audit = new MockSheet('Audit_Log', [['Timestamp', 'Actor', 'Action', 'Summary']]);
    const profile = new MockSheet('Student_Profile', [
        ['Enrollment', 'Student_Name', 'Semester'],
        ['S500', 'Five', '4']
    ]);
    const sheets = [students, audit, profile];
    const spreadsheet = {
        getSheets: () => sheets,
        getSheetByName: name => sheets.find(sheet => sheet.getName() === name) || null
    };
    const context = {
        console,
        CacheService: {
            getScriptCache: () => ({
                get: () => null,
                put() {},
                remove() {},
                removeAll() {}
            })
        },
        Utilities: { getUuid: () => 'new-session-token' },
        ContentService: {
            MimeType: { JSON: 'application/json' },
            createTextOutput: text => ({ text, setMimeType() { return this; } })
        }
    };
    vm.createContext(context);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'code.gs'), 'utf8'), context);
    context.openDb_ = () => spreadsheet;
    context.readSession_ = token => ({
        role: token === 'faculty-token' ? 'FACULTY' : token === 'admin-token' ? 'ADMIN' : 'HOD',
        loginId: token === 'admin-token' ? 'admin01' : 'hod01',
        email: 'hod@example.edu'
    });
    context.sheets = { students, audit, profile };
    return context;
}

test('semester promotion preview normalizes semester labels and never writes', () => {
    const context = createBackend();
    const response = context.dispatchAction_('promoteSemesters', {
        dryRun: true
    }, { role: 'HOD', loginId: 'hod01' });

    assert.equal(response.ok, true);
    assert.equal(response.dryRun, true);
    assert.deepEqual(Array.from(response.summary, item => [item.from, item.to, item.count]), [
        ['7', '8', 2],
        ['6', '7', 0],
        ['5', '6', 1],
        ['4', '5', 0],
        ['3', '4', 1],
        ['2', '3', 0],
        ['1', '2', 0]
    ]);
    assert.equal(context.sheets.students.writes.length, 0);
});

test('live promotion is descending, updates only Semester, and optionally graduates Semester 8', () => {
    const context = createBackend();
    const students = context.sheets.students;
    students.values.push(['S600', 'Six', '6', 'g@example.edu']);
    const before = students.values.map(row => row.slice());

    const response = context.dispatchAction_('promoteSemesters', {
        dryRun: false,
        graduateSemester8: true
    }, { role: 'ADMIN', loginId: 'admin01' });

    assert.equal(response.ok, true);
    assert.equal(response.dryRun, false);
    assert.deepEqual(students.values.slice(1).map(row => row[2]), [
        '8', '8', '6', '4', 'Graduated', 'Graduated', '7'
    ]);
    assert.equal(students.writes.length, 6);
    assert.ok(students.writes.every(write => write.column === 3));
    students.values.forEach((row, index) => {
        assert.deepEqual(row.filter((_, column) => column !== 2),
            before[index].filter((_, column) => column !== 2));
    });
    assert.equal(context.sheets.audit.values.length, 2);
    assert.match(context.sheets.audit.values[1][3], /7 -> 8: 2/);
    assert.match(context.sheets.audit.values[1][3], /8 -> Graduated: 1/);
    const details = context.findStudentDetails_('S500', 'Five');
    assert.equal(context.normalizeSem(context.val_(details, ['semester', 'sem'])), '6');
    const session = context.createSession_({
        Role: 'STUDENT',
        LoginID: 'S500',
        Enrollment: 'S500',
        Semester: '5',
        Name: 'Five'
    });
    assert.equal(context.normalizeSem(session.semester), '6');
    const student360 = context.student360EnrichProfile_({
        Enrollment_No: 'S500',
        Current_Sem: '4'
    }, [], { [context.normIdentity_('S500')]: '6' });
    assert.equal(student360.Current_Sem, '6');
});

test('promotion is HOD/Admin-only in dispatch and both request routes', () => {
    const context = createBackend();
    assert.throws(() => context.dispatchAction_('promoteSemesters', { dryRun: true }, {
        role: 'FACULTY'
    }), /Only HOD or Admin/i);

    const getPreview = JSON.parse(context.doGet({
        parameter: { action: 'promoteSemesters', token: 'hod-token', dryRun: 'true' }
    }).text);
    assert.equal(getPreview.ok, true);
    assert.equal(getPreview.dryRun, true);
    assert.equal(context.sheets.students.writes.length, 0);

    const rejectedGet = JSON.parse(context.doGet({
        parameter: { action: 'promoteSemesters', token: 'faculty-token', dryRun: 'true' }
    }).text);
    assert.equal(rejectedGet.ok, false);

    const rejectedPost = JSON.parse(context.doPost({
        parameter: {},
        postData: { contents: JSON.stringify({
            action: 'promoteSemesters',
            token: 'faculty-token',
            dryRun: false
        }) }
    }).text);
    assert.equal(rejectedPost.ok, false);
    assert.equal(context.sheets.students.writes.length, 0);

    const forbiddenGetWrite = JSON.parse(context.doGet({
        parameter: { action: 'promoteSemesters', token: 'admin-token', dryRun: 'false' }
    }).text);
    assert.equal(forbiddenGetWrite.ok, false);
    assert.match(forbiddenGetWrite.message, /POST/i);
    assert.equal(context.sheets.students.writes.length, 0);

    const livePost = JSON.parse(context.doPost({
        parameter: {},
        postData: { contents: JSON.stringify({
            action: 'promoteSemesters',
            token: 'admin-token',
            dryRun: false
        }) }
    }).text);
    assert.equal(livePost.ok, true);
    assert.equal(livePost.dryRun, false);
    assert.equal(context.sheets.students.values[1][2], '8');
});

test('HOD & Admin tools expose preview, optional graduation, and explicit confirmation', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    const app = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
    assert.match(html, /id="semesterPromotionCard"/);
    assert.match(html, /id="semesterPromotionGraduate8" type="checkbox"/);
    assert.doesNotMatch(html, /id="semesterPromotionGraduate8"[^>]*checked/);
    assert.match(html, /id="semesterPromotionPreview"[^>]*>[\s\S]*?Preview Promotion/);
    assert.match(html, /id="semesterPromotionConfirm"[^>]*disabled[^>]*>[\s\S]*?Confirm &amp; Promote/);
    assert.match(app, /apiCall\('promoteSemesters', Object\.assign\(\{\s*dryRun: true/);
    assert.match(app, /window\.confirm\('This will update Semester values in Students_DB/);
    assert.match(app, /clearPromotedStudentCaches/);
});
