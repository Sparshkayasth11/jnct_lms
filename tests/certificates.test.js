const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function createBackend() {
    const certificates = [];
    const invalidationCalls = [];
    const certificateHeaders = [
        'CertificateID', 'EnrollmentNo', 'StudentName', 'Semester', 'Department',
        'Rank', 'EventName', 'EventDate', 'Category', 'IssuedBy', 'IssuedAt'
    ];
    const userHeaders = ['Role', 'LoginID', 'Name'];
    const users = [{
        Role: 'STUDENT',
        LoginID: 'S1001',
        EnrollmentNo: 'S1001',
        StudentName: 'Ada Student',
        Semester: '4',
        Department: 'CSE - AI & Data Science'
    }, {
        Role: 'FACULTY',
        LoginID: 'F10',
        Name: 'Faculty Member'
    }, {
        Role: 'FACULTY',
        LoginID: 'F20',
        Name: 'Second Faculty'
    }, {
        Role: 'FACULTY',
        LoginID: 'M10',
        Name: 'Mentor Faculty'
    }, {
        Role: 'FACULTY',
        LoginID: 'FLOCK',
        Name: 'Locked Faculty'
    }];
    const userSheet = {
        getLastRow() {
            return users.length + 1;
        },
        getLastColumn() {
            return userHeaders.length;
        },
        getRange(row, column, rowCount, columnCount) {
            const rows = rowCount || 1;
            const columns = columnCount || 1;
            return {
                getValues() {
                    const values = [];
                    for (let rowOffset = 0; rowOffset < rows; rowOffset++) {
                        const sheetRow = row + rowOffset;
                        if (sheetRow === 1) {
                            values.push(userHeaders.slice(column - 1, column - 1 + columns));
                            continue;
                        }
                        const user = users[sheetRow - 2] || {};
                        values.push(userHeaders.slice(column - 1, column - 1 + columns)
                            .map(header => user[header] || ''));
                    }
                    return values;
                },
                setValue(value) {
                    if (row === 1) {
                        userHeaders[column - 1] = value;
                        return;
                    }
                    const user = users[row - 2];
                    if (user) user[userHeaders[column - 1]] = value;
                }
            };
        }
    };
    const sheet = {
        getLastRow() {
            return certificates.length + 1;
        },
        getLastColumn() {
            return certificateHeaders.length;
        },
        getRange(row, column, rowCount, columnCount) {
            return {
                getValues() {
                    const values = [];
                    for (let offset = 0; offset < rowCount; offset++) {
                        const sheetRow = row + offset;
                        if (sheetRow === 1) {
                            values.push(certificateHeaders.slice(column - 1, column - 1 + columnCount));
                            continue;
                        }
                        const record = certificates[sheetRow - 2] || {};
                        values.push(certificateHeaders.slice(column - 1, column - 1 + columnCount)
                            .map(header => record[header] || ''));
                    }
                    return values;
                }
            };
        },
        deleteRow(rowIndex) {
            certificates.splice(rowIndex - 2, 1);
        }
    };
    const context = {
        console: console,
        certificates: certificates,
        users: users,
        userHeaders: userHeaders,
        userSheet: userSheet,
        sheet: sheet,
        certificateHeaders: certificateHeaders,
        Utilities: {
            getUuid: () => '12345678-ABCD-EFGH-IJKL-123456789012',
            formatDate: () => '2026-12-23 10:30:00'
        },
        LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
        SpreadsheetApp: { flush() {} },
        invalidationCalls: invalidationCalls
    };
    vm.createContext(context);
    const source = fs.readFileSync(path.join(__dirname, '..', 'code.gs'), 'utf8');
    vm.runInContext(source, context);
    vm.runInContext(`
        readRows_ = function (sheetName) {
        if (sheetName === 'Users') return users.map(function (row, index) {
            return Object.assign({ _rowIndex: index + 2 }, row);
        });
            if (sheetName === 'CERTIFICATES') {
                return certificates.map(function (row, index) {
                    return Object.assign({ _rowIndex: index + 2 }, row);
                });
            }
            return [];
        };
        getSheetSafe_ = function (sheetName, headers) {
            if (sheetName !== 'Users') return {};
            (headers || []).forEach(function (header) {
                if (userHeaders.map(headerKey_).indexOf(headerKey_(header)) < 0) {
                    userSheet.getRange(1, userHeaders.length + 1).setValue(header);
                }
            });
            return userSheet;
        };
        upsertRow_ = function (sheetName, headers, record) {
            certificates.push(Object.assign({}, record));
        };
        invalidateSheetCache_ = function (sheetName) {
            invalidationCalls.push(sheetName);
        };
        findExistingSheet_ = function (sheetName) {
            if (sheetName === 'Users') return userSheet;
            return sheetName === 'CERTIFICATES' ? sheet : null;
        };
    `, context);
    ['F10', 'F20', 'M10'].forEach(loginId => context.updateCertificateAccess_({
        loginId: loginId,
        certAccess: true
    }, { role: 'ADMIN', loginId: 'A1' }));
    return context;
}

test('looks up student identity and issues a certificate using sheet details', () => {
    const backend = createBackend();
    const session = { role: 'FACULTY', loginId: 'F10', name: 'Faculty Member' };
    const lookup = backend.lookupStudentByEnrollmentAction_({ enrollmentNo: 'S1001' }, session);
    assert.deepEqual(
        { ok: lookup.ok, success: lookup.success, status: lookup.status },
        { ok: true, success: true, status: 'ok' }
    );
    assert.equal(lookup.student.StudentName, 'Ada Student');
    assert.equal(lookup.student.Department, 'CSE - AI & Data Science');

    const result = backend.issueCertificate_({
        enrollmentNo: 'S1001',
        semester: '4',
        category: 'Competition',
        rank: '1st',
        eventName: 'Hackathon',
        eventDate: '2026-12-20'
    }, session);
    assert.deepEqual(
        { ok: result.ok, success: result.success, status: result.status },
        { ok: true, success: true, status: 'ok' }
    );
    assert.equal(result.certificate.StudentName, 'Ada Student');
    assert.equal(result.certificate.Department, 'CSE - AI & Data Science');
    assert.equal(backend.certificates.length, 1);
});

test('student certificate reads are restricted to the session enrollment', () => {
    const backend = createBackend();
    backend.certificates.push(
        { CertificateID: 'C1', EnrollmentNo: 'S1001', StudentName: 'Ada Student', EventName: 'Hackathon' },
        { CertificateID: 'C2', EnrollmentNo: 'S2002', StudentName: 'Other Student', EventName: 'Contest' }
    );
    const result = backend.getCertificates_({}, { role: 'STUDENT', enrollment: 'S1001' });
    assert.deepEqual(
        { ok: result.ok, success: result.success, status: result.status },
        { ok: true, success: true, status: 'ok' }
    );
    assert.equal(result.records.length, 1);
    assert.equal(result.records[0].CertificateID, 'C1');
});

test('students cannot issue certificates', () => {
    const backend = createBackend();
    assert.throws(() => backend.issueCertificate_({
        enrollmentNo: 'S1001',
        semester: '4',
        category: 'Fest',
        rank: 'Winner',
        eventName: 'Cultural Fest',
        eventDate: '2026-12-20'
    }, { role: 'STUDENT', enrollment: 'S1001' }), /permission to access certificates/i);
});

test('HOD/Admin can list and update faculty certificate access, while faculty defaults to locked', () => {
    const backend = createBackend();
    const lockedUser = backend.users.find(user => user.LoginID === 'FLOCK');
    lockedUser.CertAccess = 'YES';
    const lockedAccess = backend.certificateAccessForSession_({
        role: 'FACULTY',
        loginId: 'FLOCK'
    });
    assert.equal(lockedAccess.certAccess, false);
    assert.equal(lockedAccess.assignedEvent, '');
    assert.equal(backend.certificateAccessForSession_({
        role: 'ADMIN',
        loginId: 'FLOCK'
    }).certAccess, true);

    const listed = backend.getCertificateAccessList_({ role: 'HOD', loginId: 'H1' });
    const lockedFaculty = listed.faculty.find(row => row.loginId === 'FLOCK');
    assert.deepEqual(
        { name: lockedFaculty.name, certAccess: lockedFaculty.certAccess, assignedEvent: lockedFaculty.assignedEvent },
        { name: 'Locked Faculty', certAccess: false, assignedEvent: '' }
    );
    assert.throws(() => backend.getCertificateAccessList_({ role: 'FACULTY', loginId: 'F10' }),
        /Only HOD or Admin/i);
    assert.throws(() => backend.updateCertificateAccess_({
        loginId: 'FLOCK',
        certAccess: true
    }, { role: 'FACULTY', loginId: 'F10' }), /Only HOD or Admin/i);

    const updated = backend.updateCertificateAccess_({
        loginId: 'FLOCK',
        certAccess: true,
        assignedEvent: 'Fest Competition'
    }, { role: 'ADMIN', loginId: 'A1' });
    assert.equal(updated.faculty.certAccess, true);
    assert.equal(updated.faculty.assignedEvent, 'Fest Competition');
    assert.ok(backend.userHeaders.includes('CertAccess'));
    assert.ok(backend.userHeaders.includes('AssignedEvent'));
    const savedAccess = backend.certificateAccessForSession_({
        role: 'FACULTY',
        loginId: 'FLOCK'
    });
    assert.equal(savedAccess.certAccess, true);
    assert.equal(savedAccess.assignedEvent, 'Fest Competition');
});

test('faculty certificate issue and delete enforce access and assigned event server-side', () => {
    const backend = createBackend();
    const issuePayload = {
        enrollmentNo: 'S1001',
        semester: '4',
        category: 'Competition',
        rank: 'Winner',
        eventName: 'Robotics Challenge',
        eventDate: '2026-12-20'
    };
    const lockedFaculty = { role: 'FACULTY', loginId: 'FLOCK' };
    assert.throws(() => backend.issueCertificate_(issuePayload, lockedFaculty),
        /Certificate access is locked/i);
    backend.certificates.push({
        CertificateID: 'LOCKED-CERT',
        EnrollmentNo: 'S1001',
        EventName: 'Robotics Challenge',
        IssuedBy: 'FLOCK'
    });
    assert.throws(() => backend.deleteCertificate_({ certificateId: 'LOCKED-CERT' }, lockedFaculty),
        /Certificate access is locked/i);

    backend.updateCertificateAccess_({
        loginId: 'F10',
        certAccess: true,
        assignedEvent: 'Fest Competition'
    }, { role: 'HOD', loginId: 'H1' });
    assert.throws(() => backend.issueCertificate_(issuePayload, { role: 'FACULTY', loginId: 'F10' }),
        /assigned event/i);
    const assignedIssue = backend.issueCertificate_(Object.assign({}, issuePayload, {
        eventName: 'fest competition'
    }), { role: 'FACULTY', loginId: 'F10' });
    assert.equal(assignedIssue.certificate.EventName, 'fest competition');

    backend.certificates.push({
        CertificateID: 'ASSIGNED-CERT',
        EnrollmentNo: 'S1001',
        EventName: 'Different Event',
        IssuedBy: 'F10'
    });
    assert.throws(() => backend.deleteCertificate_({ certificateId: 'ASSIGNED-CERT' }, {
        role: 'FACULTY',
        loginId: 'F10'
    }), /assigned event/i);
    backend.certificates.push({
        CertificateID: 'MATCHED-EVENT-CERT',
        EnrollmentNo: 'S1001',
        EventName: 'Fest Competition',
        IssuedBy: 'F10'
    });
    assert.equal(backend.deleteCertificate_({ certificateId: 'MATCHED-EVENT-CERT' }, {
        role: 'FACULTY',
        loginId: 'F10'
    }).deletedId, 'MATCHED-EVENT-CERT');
});

    test('rejects invalid event dates and normalizes mentor access', () => {
        const backend = createBackend();
        assert.equal(backend.sessionRole_({ role: ' MENTOR ' }), 'FACULTY');
        assert.throws(() => backend.issueCertificate_({
            enrollmentNo: 'S1001',
            semester: '4',
            category: 'Fest',
            rank: 'Winner',
            eventName: 'Cultural Fest',
            eventDate: '2026-02-31'
        }, { role: 'MENTOR', loginId: 'M10' }), /valid event date/i);
    });

test('faculty can delete only their own certificate while HOD can delete issued rows', () => {
    const backend = createBackend();
    backend.certificates.push(
        { CertificateID: 'C1', EnrollmentNo: 'S1001', IssuedBy: 'F10' },
        { CertificateID: 'C2', EnrollmentNo: 'S1001', IssuedBy: 'F20' }
    );
    assert.throws(() => backend.deleteCertificate_({ certificateId: 'C2' }, {
        role: 'FACULTY', loginId: 'F10'
    }), /only certificates you issued/i);
    const deletedOwn = backend.deleteCertificate_({ certificateId: 'C1' }, { role: 'FACULTY', loginId: 'F10' });
    const deletedOther = backend.deleteCertificate_({ certificateId: 'C2' }, { role: 'HOD', loginId: 'H1' });
    assert.equal(deletedOwn.deletedId, 'C1');
    assert.equal(deletedOwn.status, 'ok');
    assert.equal(deletedOther.ok, true);
    assert.equal(backend.invalidationCalls.filter(name => name === 'CERTIFICATES').length, 5);
    assert.equal(backend.certificates.length, 0);
});

test('delete matches the exact certificate ID when the submitted sheet row is stale', () => {
    const backend = createBackend();
    backend.certificates.push(
        { CertificateID: 'C1', EnrollmentNo: 'S1001', IssuedBy: 'F10' },
        { CertificateID: 'C2', EnrollmentNo: 'S1001', IssuedBy: 'F10' }
    );
    const result = backend.deleteCertificate_({
        certificateId: 'C2',
        rowIndex: 2
    }, { role: 'FACULTY', loginId: 'F10' });
    assert.equal(result.deletedId, 'C2');
    assert.deepEqual(backend.certificates.map(row => row.CertificateID), ['C1']);
});

test('delete reports an error when the sheet row remains after deleteRow', () => {
    const backend = createBackend();
    backend.certificates.push({
        CertificateID: 'C1',
        EnrollmentNo: 'S1001',
        IssuedBy: 'F10'
    });
    backend.sheet.deleteRow = function () {};
    assert.throws(() => backend.deleteCertificate_({
        certificateId: 'C1',
        rowIndex: 2
    }, { role: 'FACULTY', loginId: 'F10' }), /remains in CERTIFICATES after deletion/i);
});

test('admin can issue, list, and delete certificates issued by other staff', () => {
    const backend = createBackend();
    const admin = { role: 'ADMIN', loginId: 'A1' };
    backend.certificates.push({
        CertificateID: 'C1',
        EnrollmentNo: 'S1001',
        StudentName: 'Ada Student',
        IssuedBy: 'F20'
    });
    const issued = backend.issueCertificate_({
        enrollmentNo: 'S1001',
        semester: '4',
        category: 'Competition',
        rank: 'Winner',
        eventName: 'Robotics Challenge',
        eventDate: '2026-12-20'
    }, admin);
    assert.equal(issued.ok, true);
    assert.equal(backend.getCertificates_({}, admin).records.length, 2);
    assert.equal(backend.deleteCertificate_({ certificateId: 'C1' }, admin).success, true);
    assert.equal(backend.certificates.length, 1);
});
