const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');

function createAssignmentPicker() {
    const makeElement = value => ({
        value: value || '',
        classList: {
            values: new Set(['hidden']),
            toggle(name, force) {
                if (force) this.values.add(name);
                else this.values.delete(name);
            },
            add(name) { this.values.add(name); },
            remove(name) { this.values.delete(name); },
            contains(name) { return this.values.has(name); }
        },
        textContent: '',
        innerText: ''
    });
    const subjectSelect = makeElement('');
    subjectSelect.children = [];
    subjectSelect.options = subjectSelect.children;
    subjectSelect.setInnerHTML = () => {
        subjectSelect.children.length = 0;
        subjectSelect.value = '';
    };
    Object.defineProperty(subjectSelect, 'selectedIndex', {
        get() { return subjectSelect.children.findIndex(option => option.value === subjectSelect.value); }
    });
    Object.defineProperty(subjectSelect, 'innerHTML', {
        set() {
            subjectSelect.children.length = 0;
            subjectSelect.value = '';
        }
    });
    subjectSelect.appendChild = option => {
        subjectSelect.children.push(option);
        subjectSelect.options = subjectSelect.children;
        if (subjectSelect.children.length === 1) subjectSelect.value = option.value;
    };
    const elements = {
        'assign-subject': subjectSelect,
        'assign-sem': makeElement(''),
        'assign-email': makeElement(''),
        'assign-code': makeElement(''),
        'assign-name': makeElement(''),
        'assign-custom-toggle': makeElement(''),
        'assign-custom-fields': makeElement('')
    };
    const context = {
        assignmentSubjectCatalog: [],
        assignmentSubjectCustomMode: false,
        normalizeListResponse: response => Array.isArray(response) ? response
            : response && Array.isArray(response.subjects) ? response.subjects : [],
        subjectField(subject, names) {
            const keys = Object.keys(subject || {});
            for (const name of names) {
                const match = keys.find(key => key.toLowerCase().replace(/[^a-z0-9]/g, '') ===
                    name.toLowerCase().replace(/[^a-z0-9]/g, ''));
                if (match && subject[match] != null) return String(subject[match]);
            }
            return '';
        },
        $(id) { return elements[id]; },
        Option: function (label, value) {
            this.textContent = label;
            this.value = value;
            this.dataset = {};
        }
    };
    const start = appSource.indexOf('function populateAssignmentSubjectSelect() {');
    const end = appSource.indexOf('\nfunction fillMentorPhone()', start);
    assert.ok(start >= 0 && end > start, 'assignment subject picker helpers should exist');
    const customToggleStart = appSource.indexOf('function toggleAssignmentSubjectCustomMode() {');
    const customToggleEnd = appSource.indexOf("\n$('assign-custom-toggle')", customToggleStart);
    assert.ok(customToggleStart >= 0 && customToggleEnd > customToggleStart,
        'custom subject toggle helper should exist');
    vm.createContext(context);
    vm.runInContext(appSource.slice(start, end) + '\n' +
        appSource.slice(customToggleStart, customToggleEnd) +
        '\nthis.setCatalog = setAssignmentSubjectCatalog;' +
        'this.populate = populateAssignmentSubjectSelect;' +
        'this.subjectChanged = assignmentSubjectSelectionChanged;' +
        'this.toggleCustom = toggleAssignmentSubjectCustomMode;', context);
    return { context, elements };
}

test('assignment subject picker filters the catalog by semester and selects code/name', () => {
    const picker = createAssignmentPicker();
    picker.elements['assign-email'].value = 'rani@example.edu';
    picker.elements['assign-sem'].value = '5';
    picker.context.setCatalog([
        { code: 'AD-305', name: 'OOPM', semester: '3' },
        { subjectCode: 'AD-501', subjectName: 'Machine Learning', sem: '5' },
        { courseId: 'AD-701', courseTitle: 'Visualization', semester: '7' }
    ]);

    assert.deepEqual(picker.elements['assign-subject'].options.map(option => option.value), ['', 'AD-501']);
    picker.elements['assign-subject'].value = 'AD-501';
    picker.context.subjectChanged();
    assert.equal(picker.elements['assign-code'].value, 'AD-501');
    assert.equal(picker.elements['assign-name'].value, 'Machine Learning');

    picker.elements['assign-sem'].value = '3';
    picker.context.populate();
    assert.deepEqual(picker.elements['assign-subject'].options.map(option => option.value), ['', 'AD-305']);
});

test('manual custom subject entry is offered only when the selected semester has no catalog entry', () => {
    const picker = createAssignmentPicker();
    picker.elements['assign-email'].value = 'faculty@example.edu';
    picker.elements['assign-sem'].value = '8';
    picker.context.setCatalog([{ code: 'AD-501', name: 'Machine Learning', semester: '5' }]);

    assert.equal(picker.elements['assign-custom-toggle'].classList.contains('hidden'), false);
    picker.context.toggleCustom();
    assert.equal(picker.context.assignmentSubjectCustomMode, true);
    assert.equal(picker.elements['assign-custom-fields'].classList.contains('hidden'), false);
    picker.context.toggleCustom();
    assert.equal(picker.context.assignmentSubjectCustomMode, false);
    assert.equal(picker.elements['assign-custom-fields'].classList.contains('hidden'), true);
});

test('assignment card removes subject search and includes the inline add-subject form', () => {
    const index = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    assert.doesNotMatch(index, /assign-subject-search|Search subject code or name/);
    assert.match(index, /box-border flex max-w-full flex-wrap items-center gap-\[10px\] overflow-visible/);
    assert.match(index, /min-w-\[190px\] flex-\[1_1_210px\]/);
    assert.match(index, /w-\[132px\] min-w-\[132px\] max-w-\[160px\] flex-\[0_0_132px\]/);
    assert.match(index, /id="assign-sem" class="[^"]*min-w-\[132px\][^"]*shrink-0[^"]*whitespace-nowrap/);
    assert.match(index, /flex-\[1_1_220px\]/);
    assert.match(index, /id="assign-btn"[^>]*shrink-0 whitespace-nowrap/);
    assert.match(index, /id="new-subject-toggle"[^>]*>\+ Add New Subject/);
    assert.match(index, /id="new-subject-code"/);
    assert.match(index, /id="new-subject-name"/);
    assert.match(index, /id="new-subject-sem"/);
    assert.match(index, /id="new-subject-save"[^>]*>Save Subject/);
});
