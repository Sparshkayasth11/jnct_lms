/* ============================== VIEW SWITCH ========================= */
let portalResourceRequestId = 0;
let activePortalResource = '';
let portalStudyMaterialsCache = null;
const APP_TAB_CACHE_PREFIX = 'jnct_tab_cache_v2_';
const APP_TAB_CACHE_TTL_MS = 3 * 60 * 1000;
let activeGeneralTab = '';
let assignmentSubjectCatalog = [];
let assignmentSubjectCustomMode = false;
let semesterPromotionPreviewKey = '';
let subjectAssignmentRows = [];
let subjectAssignmentLoadError = '';
let studentInternshipProjectExamData = null;
let studentInternshipProjectsRequestId = 0;
let studentInternshipProjectBadgeOwner = '';
let studentInternshipProjectBadgeRequestId = 0;
let mentorInternshipProjectRows = [];
let mentorInternshipProjectAssignedSubjects = [];
let mentorInternshipProjectFaculty = [];
let mentorInternshipProjectStudents = [];
let mentorInternshipProjectEdits = Object.create(null);
let mentorInternshipProjectRequestId = 0;
let mentorInternshipProjectSaving = false;
let mentorInternshipProjectOwner = '';
let mentorInternshipProjectTab = 'internship';
let mentorInternshipProjectMemberSelection = new Set();
let mentorInternshipProjectMemberSearch = '';
let mentorInternshipProjectLeaderSearch = '';
let mentorInternshipProjectProjectFilter = 'all';
let mentorInternshipProjectEditingGroupId = '';
let facultyPerformanceSubjects = [];
let facultyPerformanceRows = [];
let facultyPerformanceEditableColumns = [];
let facultyPerformanceSelectedKey = '';
let facultyPerformanceRequestId = 0;
let facultyPerformanceSaving = false;
let facultyPerformanceEdits = Object.create(null);
let facultyPerformanceColumnMode = 'core';
let facultyPerformancePage = 1;
let academicCalendarViewDate = new Date();
academicCalendarViewDate.setDate(1);
academicCalendarViewDate.setHours(0, 0, 0, 0);

function normalizeTabParams(payload) {
    const source = payload && typeof payload === 'object' ? payload : {};
    const read = names => {
        for (let i = 0; i < names.length; i++) {
            if (source[names[i]] !== undefined && source[names[i]] !== null) {
                return String(source[names[i]]).trim();
            }
        }
        return '';
    };
    const loginId = read(['loginId', 'enrollmentNo']) ||
        String(currentUser.loginId || currentUser.enrollment || currentUser.id || '').trim();
    const facultyId = source.facultyId !== undefined && source.facultyId !== null
        ? String(source.facultyId).trim()
        : String(currentUser.loginId || currentUser.id || '').trim();
    const studentSem = studentAnnouncementSemesterValue();
    const staffSem = $('staffSemFilter') && $('staffSemFilter').value;
    return {
        loginId: loginId.toUpperCase(),
        facultyId: facultyId.toUpperCase(),
        role: String(source.role || currentUser.role || '').trim().toUpperCase(),
        sem: normalizeSem(read(['sem']) || studentSem || staffSem || 'all') || 'all',
        subjectCode: read(['subjectCode']).toUpperCase()
    };
}

function appTabCacheKey(action, payload) {
    return APP_TAB_CACHE_PREFIX + action + '_' + JSON.stringify(normalizeTabParams(payload));
}

function readAppTabCache(action, payload) {
    try {
        const entry = JSON.parse(sessionStorage.getItem(appTabCacheKey(action, payload)) || 'null');
        if (entry && typeof entry.expiresAt === 'number' && entry.expiresAt > Date.now()) return entry.value;
        sessionStorage.removeItem(appTabCacheKey(action, payload));
    } catch (_) {}
    return undefined;
}

function writeAppTabCache(action, payload, value) {
    try {
        sessionStorage.setItem(appTabCacheKey(action, payload), JSON.stringify({
            expiresAt: Date.now() + APP_TAB_CACHE_TTL_MS,
            value: value
        }));
    } catch (_) {}
}

function clearAppTabCache(action) {
    try {
        Object.keys(sessionStorage).forEach(key => {
            if (key.indexOf(APP_TAB_CACHE_PREFIX + action) === 0) sessionStorage.removeItem(key);
        });
    } catch (_) {}
}

async function fetchTabResponse(action, payload, forceRefresh) {
    payload = payload || {};
    if (forceRefresh !== true) {
        const cached = readAppTabCache(action, payload);
        if (cached !== undefined) return cached;
    }
    const response = await load(action, forceRefresh === true, payload);
    writeAppTabCache(action, payload, response);
    return response;
}

const appOriginalStale = stale;
stale = function () {
    Array.prototype.slice.call(arguments).forEach(action => {
        if (['getMyProfile', 'getTasks', 'getAnnouncements', 'getSubjectMaterials', 'getFDPR'].indexOf(action) >= 0) {
            clearAppTabCache(action);
        }
    });
    return appOriginalStale.apply(this, arguments);
};

function hideAllViews() {
    ['welcomePanel', 'pwdPanel', 'adminPanel', 'facultyPanel', 'staffSubjectPanel', 'fdprPanel', 'staffAnnPanel', 'tasksPanel',
     'facultyPerformancePanel', 'mentorInternshipProjectsPanel', 'studentPerformancePanel', 'myCoursesPanel', 'studentInternshipProjectsPanel',
     'studentAnnPanel', 'mentorPanel', 'studentSubjectPanel', 'studentListPanel',
     'registrarPanel', 'certificatePanel', 'desktopPortalManagerPanel', 'loading']
        .forEach(id => $(id).classList.add('hidden'));
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
    clearError();
    const refresh = $('viewRefresh');
    if (refresh) refresh.classList.toggle('hidden', $('dashboardScreen').classList.contains('hidden'));
    if (window.innerWidth < 768) $('navLinksWrapper').classList.add('nav-collapsed');
}

/* ============================== LOGIN =============================== */
['loginId', 'loginPwd'].forEach(id => $(id).addEventListener('keydown', e => { if (e.key === 'Enter') attemptLogin(); }));

function normalizeAppRole(roleValue) {
    const role = String(roleValue == null ? '' : roleValue).trim().toUpperCase();
    const compact = role.replace(/[^A-Z]/g, '');
    return compact === 'REGISTAR' || compact === 'REGISTER' || compact === 'REGISTRAR'
        ? 'REGISTRAR' : role;
}

async function attemptLogin() {
    const id = $('loginId').value.trim(), pwd = $('loginPwd').value;
    if (!id || !pwd) return;
    $('loginText').classList.add('hidden');
    $('loginSpin').classList.remove('hidden'); $('loginBtn').disabled = true;
    $('loginMsg').classList.add('hidden');
    try {
        const response = await apiCall('verifyLogin', { id: id, pwd: pwd });
        const res = response || { success: false, message: 'Unable to sign in. Please try again.' };
        if (!res.success) { $('loginMsg').innerText = res.message; $('loginMsg').classList.remove('hidden'); return; }
        const authToken = String(res.token || res.sessionToken || res.authToken || '').trim();
        if (!authToken) {
            $('loginMsg').innerText = 'Sign-in succeeded without a session token. Please try again or contact the LMS administrator.';
            $('loginMsg').classList.remove('hidden');
            return;
        }
        if (typeof window.stopToastRotation === 'function') window.stopToastRotation(true);
        token = authToken;
        stale('getMyProfile', 'getTasks', 'getAnnouncements', 'getSubjectMaterials', 'getFDPR');
        const loginRole = normalizeAppRole(
            res.role || res.user && res.user.role || getUserRole(res.user || res, res)
        );
        currentUser = normalizeUser(res, res.boot);
        if (loginRole) currentUser.role = loginRole;
        if (typeof window.resetToastHistory === 'function') window.resetToastHistory();
        persistAuthSession(token, currentUser);
        $('loginPwd').value = '';
        const loginBoot = res.boot || (currentUser.role === 'STUDENT' ? res : undefined);
        await enterDashboard(loginBoot, true);
    } catch (error) {
        token = null; clearPersistedAuthSession();
        $('loginScreen').classList.remove('hidden'); $('dashboardScreen').classList.add('hidden');
        $('loginMsg').innerText = 'System Error: ' + error.message; $('loginMsg').classList.remove('hidden');
    } finally {
        $('loginText').classList.remove('hidden');
        $('loginSpin').classList.add('hidden'); $('loginBtn').disabled = false;
    }
}

async function enterDashboard(boot, fresh) {
    $('homeScreen').classList.add('hidden');
    $('loginScreen').classList.add('hidden');
    $('dashboardScreen').classList.remove('hidden');
    if (!boot) {
        $('welcomePanel').classList.add('hidden');
        if (['REGISTRAR', 'DESTOP'].indexOf(getUserRole(currentUser)) >= 0) {
            boot = {};
        } else {
            $('loading').classList.remove('hidden');
            try { boot = await load('bootstrap'); }
            finally { $('loading').classList.add('hidden'); }
        }
    }
    currentUser = normalizeUser(currentUser, boot);
    if (getUserRole(currentUser) === 'STUDENT' &&
        !normalizeListResponse(boot && (boot.subjects || boot.courses)).length &&
        !getStudentExamSubjects(boot).length) {
        const details = boot && boot.student && boot.student.details || {};
        const semester = details.Sem || details.semester || details.sem || currentUser.semester || 'all';
        $('loading').classList.remove('hidden');
        try {
            const subjectBootstrap = await load('bootstrap', true, {
                loginId: currentUser.loginId || currentUser.enrollment || currentUser.id,
                sem: semester,
                semester: semester,
                role: 'STUDENT'
            });
            const subjectList = subjectBootstrap && (
                subjectBootstrap.subjects || subjectBootstrap.courses ||
                subjectBootstrap.data && (subjectBootstrap.data.subjects || subjectBootstrap.data.courses)
            );
            boot = Object.assign({}, boot, {
                subjects: mergeCourseSubjectLists(
                    normalizeListResponse(subjectList),
                    getStudentExamSubjects(subjectBootstrap)
                )
            });
        } catch (error) {
            showError('Could not load semester subjects for My Courses: ' + error.message);
        } finally {
            $('loading').classList.add('hidden');
        }
    }
    $('profileName').innerText = currentUser.name;
    $('profileRole').innerText = currentUser.role;
    $('profileId').innerText = currentUser.id;
    if (token) persistAuthSession(token, currentUser);
    applyBoot(boot, currentUser.role);
    const dashboardRole = String(currentUser.role || '').toUpperCase();
    const isStudentDashboard = dashboardRole === 'STUDENT';
    const isRegistrarDashboard = dashboardRole === 'REGISTRAR';
    const isDesktopPortalDashboard = dashboardRole === 'DESTOP';
    if (isStudentDashboard) {
        if (typeof window.setToastRotationNotices === 'function') {
            window.setToastRotationNotices('quizzes', [{
                key: 'teacher-quiz-general',
                message: 'Quiz Assigned by Teacher: Check My Courses for assigned weekly quizzes.',
                variant: 'info'
            }]);
        }
    } else if (typeof window.stopToastRotation === 'function') window.stopToastRotation(true);
    const announcementsRequest = isRegistrarDashboard || isDesktopPortalDashboard
        ? Promise.resolve()
        : prefetchDashboardCache();
    if (isStudentDashboard) {
        announcementsRequest.then(() => {
            startStudentDashboardToastSequence(false);
        }).catch(error => {
            const hasBootAnnouncements = normalizeListResponse(studentData.announcements)
                .some(item => item && typeof item === 'object');
            if (!hasBootAnnouncements) showError('Could not load announcements: ' + error.message);
            startStudentDashboardToastSequence(!hasBootAnnouncements);
        });
    } else if (fresh && !isRegistrarDashboard && !isDesktopPortalDashboard) {
        showLoginPopup();
    }
}

function getFacultyRequestContext() {
    const loginId = String(currentUser.loginId || currentUser.id || '').trim();
    const facultyName = String(currentUser.name || currentUser.fullName || '').trim();
    const role = String(currentUser.role || getUserRole(currentUser)).trim();
    const selectedSem = $('staffSemFilter') && String($('staffSemFilter').value || '').trim();
    const sem = selectedSem || 'all';
    return {
        loginId: loginId,
        facultyId: loginId,
        facultyName: facultyName,
        facultyEmail: String(currentUser.email || '').trim(),
        role: role,
        sem: sem
    };
}

function getFdprRequestContext() {
    const context = getFacultyRequestContext();
    if (isHodAdmin()) context.facultyId = '';
    return context;
}

function getStudentRequestContext(subjectCode) {
    const loginId = String(currentUser.loginId || currentUser.enrollmentNo || currentUser.enrollment || currentUser.id || '').trim();
    const sem = normalizeSem(studentAnnouncementSemesterValue()) || 'all';
    const payload = {
        loginId: loginId,
        enrollmentNo: loginId,
        role: String(currentUser.role || getUserRole(currentUser)).trim(),
        sem: sem
    };
    if (subjectCode) payload.subjectCode = String(subjectCode).trim().toUpperCase();
    return payload;
}

function prefetchDashboardCache() {
    const role = String(currentUser.role || getUserRole(currentUser)).trim().toUpperCase();
    const requests = [];
    const profilePayload = getStudentRequestContext();
    requests.push(fetchTabResponse('getMyProfile', profilePayload, false));
    requests.push(fetchTabResponse('getTasks', {}, false));
    const announcementsPayload = role === 'STUDENT' ? profilePayload : {};
    const announcementsRequest = fetchTabResponse('getAnnouncements', announcementsPayload, false).then(response => {
        if (role === 'STUDENT') {
            const fetchedAnnouncements = normalizeListResponse(response)
                .filter(item => item && typeof item === 'object');
            studentData.announcements = fetchedAnnouncements;
            refreshStudentAnnouncementViews();
        }
        return response;
    });
    requests.push(announcementsRequest);

    if (['FACULTY', 'HOD', 'ADMIN'].indexOf(role) >= 0) {
        const facultyPayload = getFacultyRequestContext();
        requests.push(fetchTabResponse('getSubjectMaterials', facultyPayload, false));
        const fdprPayload = getFdprRequestContext();
        requests.push(fetchTabResponse('getFDPR', fdprPayload, false));
    } else {
        requests.push(fetchTabResponse('getSubjectMaterials', getStudentRequestContext(), false));
    }

    Promise.allSettled(requests);
    return announcementsRequest;
}

function applyBoot(b, role) {
    role = getUserRole({ role: role }, b) || getUserRole(currentUser, b);
    store.bootstrap = b;
    currentUser = normalizeUser(currentUser, b);
    mentorSems = normalizeMentorSemesters(b, currentUser);
    currentUser.mentorSems = mentorSems;
    $('adminPanelBtn').classList.add('hidden');
    $('facultyPanelBtn').classList.add('hidden');
    $('studentNav').classList.add('hidden');
    $('staffNav').classList.add('hidden');
    $('registrarNav').classList.add('hidden');
    $('desktopPortalNav').classList.add('hidden');
    $('certificatesNav').classList.add('hidden');
    $('profileSem').innerText = '';
    $('profileSem').classList.add('hidden');
    if (role === 'STUDENT') {
        $('studentNav').classList.remove('hidden');
        if (!b.student) throw new Error('Student data missing in server reply.');
        renderStudentInit(b.student, b);
        bootSubjects = mergeCourseSubjectLists(
            normalizeListResponse(b.subjects || b.courses),
            getStudentExamSubjects(b)
        );
        studentData.subjects = bootSubjects;
        studentData.mySubjects = bootSubjects;
        refreshStudentPerformance().catch(error => {
            showError('Could not refresh student performance: ' + error.message);
        });
        if (mentorSems.length) {
            $('profileSem').innerText = 'Mentor of ' + mentorSems.map(s => 'Sem ' + s).join(', ');
            $('profileSem').classList.remove('hidden');
        }
        return;
    }
    if (role === 'REGISTRAR') {
        $('registrarNav').classList.remove('hidden');
        showRegistrarForwardedForms(false).catch(error => {
            console.error('Could not load registrar forwarded exam forms.', error);
        });
        return;
    }
    if (role === 'DESTOP') {
        $('desktopPortalNav').classList.remove('hidden');
        showDesktopPortalTab('timetable');
        return;
    }
    if (['ADMIN', 'HOD', 'FACULTY'].indexOf(role) < 0) throw new Error("Assigned role '" + role + "' is not recognized.");
    if (mentorSems.length) {
        $('profileSem').innerText = 'Mentor of ' + mentorSems.map(s => 'Sem ' + s).join(', ');
        $('profileSem').classList.remove('hidden');
    }
    fillSemSelect('assign-sem', 'Select Semester...');
    fillSemSelect('mentor-sem', 'Select Semester...');
    setupStaffNav();
    fillSubjectDropdowns(normalizeListResponse(b.subjects || b.courses));
    bootSubjects = normalizeListResponse(b.subjects || b.courses).filter(s => s && typeof s === 'object');
    if (role === 'ADMIN' || role === 'HOD') {
        $('adminPanelBtn').classList.remove('hidden');
        popDropdowns(normalizeFacultyListResponse({
            users: responseSection(b, ['users', 'user'])
        }));
        store.getMentors = normalizeMentorAssignmentsResponse(b);
        renderMentorTable(store.getMentors);
        if (role === 'HOD') $('facultyPanelBtn').classList.remove('hidden');
        showAdminPanel(false, b);
    } else {
        $('facultyPanelBtn').classList.remove('hidden');
        showFacultyPanel();
    }
    setTimeout(() => {
        fetchTabResponse('getTasks', {}, false).then(updateTaskBadge).catch(() => {});
        fetchTabResponse('getFDPR', getFdprRequestContext(), false).catch(() => {});
    }, 400);
}

async function resetPwd() {
    alert('For account safety, password resets must be handled by the HOD/Admin. If you know your current password, use the Password tab after signing in.');
}

async function logout() {
    if (typeof window.stopToastRotation === 'function') {
        try { window.stopToastRotation(true); }
        catch (error) { console.error('Could not stop portal notifications during logout.', error); }
    }
    const oldToken = token;
    token = null; currentUser = {};
    facultyPerformanceSubjects = [];
    facultyPerformanceRows = [];
    facultyPerformanceSelectedKey = '';
    facultyPerformanceClearEdits();
    clearPersistedAuthSession();
    ['getMyProfile', 'getTasks', 'getAnnouncements', 'getSubjectMaterials', 'getFDPR'].forEach(clearAppTabCache);
    if (typeof window.showHomeLanding === 'function') window.showHomeLanding();
    else showHomeLanding();
    if (oldToken) {
        notifyLogout(oldToken).catch(error => {
            console.error('The portal could not notify the server about logout.', error);
        });
    }
}

function showSessionExpiredScreen(message) {
    token = null;
    currentUser = {};
    facultyPerformanceSubjects = [];
    facultyPerformanceRows = [];
    facultyPerformanceSelectedKey = '';
    facultyPerformanceClearEdits();
    $('dashboardScreen').classList.add('hidden');
    $('loginScreen').classList.remove('hidden');
    $('loading').classList.add('hidden');
    $('loginMsg').innerText = message || 'Session expired — please log in again.';
    $('loginMsg').classList.remove('hidden');
}

window.addEventListener('jnct-session-expired', event => {
    showSessionExpiredScreen(event && event.detail && event.detail.message);
});

window.addEventListener('pageshow', event => {
    if (event.persisted && !token) renderPortalHomeFallback();
});

(async function restoreSession() {
    const saved = readPersistedAuthSession();
    const savedSession = saved && saved.session && typeof saved.session === 'object' ? saved.session : {};
    const savedToken = saved && (saved.token || saved.sessionToken || saved.authToken
        || savedSession.token || savedSession.sessionToken || savedSession.authToken);
    if (!savedToken) { showHomeLanding(); return; }
    token = savedToken;
    currentUser = normalizeUser(saved && (saved.user || savedSession.user || saved.student), saved);
    restoring = true;
    try { await enterDashboard(null); }
    catch (e) {
        token = null; currentUser = {};
        clearPersistedAuthSession();
        setPortalElementHidden('dashboardScreen', true);
        setPortalElementHidden('loading', true);
        if (e && e.authRequired) showSessionExpiredScreen('Session expired — please log in again.');
        else showHomeLanding();
    } finally { restoring = false; }
})();

/* ============================== PASSWORD ============================ */
function showPwdPanel() {
    hideAllViews();
    $('viewTitle').innerText = 'Change Password';
    ['pwd-old', 'pwd-new', 'pwd-new2'].forEach(i => $(i).value = '');
    $('pwd-msg').innerText = ''; $('pwdPanel').classList.remove('hidden');
}

async function submitPwdChange() {
    const currentPassword = String($('pwd-old').value || '').trim();
    const newPassword = String($('pwd-new').value || '').trim();
    const repeatPassword = String($('pwd-new2').value || '').trim();
    if (!currentPassword || !newPassword || !repeatPassword) return setMsg('pwd-msg', 'Fill all fields.', 'err');
    if (newPassword.length < 8) return setMsg('pwd-msg', 'New password must be at least 8 characters.', 'err');
    if (newPassword !== repeatPassword) return setMsg('pwd-msg', 'New passwords do not match.', 'err');
    const user = normalizeUser(currentUser);
    const enrollment = user.role === 'STUDENT' || user.enrollment !== user.id
        ? String(user.enrollment || '').trim() : '';
    setMsg('pwd-msg', 'Updating...', '');
    await busy('pwd-btn', async () => {
        try {
            const result = await apiCall('changePassword', {
                currentPassword: currentPassword,
                newPassword: newPassword,
                repeatPassword: repeatPassword,
                enrollment: enrollment,
                email: String(user.email || '').trim(),
                role: String(user.role || '').trim()
            });
            setMsg('pwd-msg', result && typeof result.message === 'string'
                ? result.message : 'Password updated successfully.', 'ok');
            ['pwd-old', 'pwd-new', 'pwd-new2'].forEach(i => $(i).value = '');
        } catch (e) { setMsg('pwd-msg', e.message, 'err'); }
    });
}

/* ============================== ADMIN / HOD ========================= */
function facultySelectValue(faculty) {
    return String(faculty && (faculty.email || faculty.loginId || faculty.userId || faculty.id || faculty.name) || '').trim();
}

function sameFacultyRecord(left, right) {
    if (!left || !right) return false;
    const identityFields = ['email', 'loginId', 'userId', 'id'];
    for (let i = 0; i < identityFields.length; i++) {
        const field = identityFields[i];
        const leftValue = String(left[field] || '').trim().toLowerCase();
        const rightValue = String(right[field] || '').trim().toLowerCase();
        if (leftValue && rightValue && leftValue === rightValue) return true;
    }
    return String(left.name || '').trim().toLowerCase() === String(right.name || '').trim().toLowerCase();
}

function popDropdowns(facList) {
    const previousValues = {};
    const previousFaculty = {};
    ['assign-email', 'track-email', 'mentor-email', 'task-email'].forEach(id => {
        previousValues[id] = $(id).value;
        previousFaculty[id] = findFacultyRecord(previousValues[id]);
    });
    facList = normalizeFacultyListResponse(facList, true).filter(f => f && typeof f === 'object');
    store.getFacultyList = facList;
    const previousMentorFaculty = previousFaculty['mentor-email'];
    const previousMentorPhone = $('mentor-phone').value;
    ['assign-email', 'track-email', 'mentor-email', 'task-email'].forEach(id => {
        const sel = $(id);
        const previousValue = previousValues[id];
        sel.innerHTML = '';
        sel.appendChild(new Option('Select Faculty...', ''));
        facList.forEach(f => {
            const email = String(f.email || '').trim();
            const name = String(f.name || '').trim();
            const value = facultySelectValue(f);
            const label = name && email ? name + ' (' + email + ')' : name || email;
            if (value) sel.appendChild(new Option(label, value));
        });
        if (previousValue && Array.prototype.some.call(sel.options, option => option.value === previousValue)) {
            sel.value = previousValue;
        } else if (previousFaculty[id]) {
            const match = facList.find(faculty => sameFacultyRecord(previousFaculty[id], faculty));
            if (match) sel.value = facultySelectValue(match);
        }
    });
    fillMentorPhone();
    const selectedMentor = findFacultyRecord($('mentor-email').value);
    if (previousMentorFaculty && selectedMentor && sameFacultyRecord(previousMentorFaculty, selectedMentor)
        && !selectedMentor.phone) $('mentor-phone').value = previousMentorPhone;
}

function showFacultyListWarning(message) {
    let banner = $('facultyListWarning');
    if (!banner) {
        banner = document.createElement('div');
        banner.id = 'facultyListWarning';
        banner.className = 'hidden mb-4 rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800';
        banner.setAttribute('role', 'status');
        banner.setAttribute('aria-live', 'polite');
        $('adminPanel').prepend(banner);
    }
    banner.textContent = message;
    banner.classList.remove('hidden');
}

function clearFacultyListWarning() {
    const banner = $('facultyListWarning');
    if (!banner) return;
    banner.textContent = '';
    banner.classList.add('hidden');
}

function mergeFacultyLists(lists) {
    return mergeFacultyRecords([].concat.apply([], lists));
}

function responseSection(response, names) {
    const wanted = names.map(name => name.toLowerCase().replace(/[^a-z0-9]/g, ''));
    const queue = [response], visited = [];
    while (queue.length) {
        const value = queue.shift();
        if (!value || typeof value !== 'object' || Array.isArray(value) || visited.indexOf(value) >= 0) continue;
        visited.push(value);
        const keys = Object.keys(value);
        const key = keys.find(candidate => wanted.indexOf(candidate.toLowerCase().replace(/[^a-z0-9]/g, '')) >= 0);
        if (key !== undefined) return value[key];
        ['data', 'result'].forEach(name => {
            const nestedKey = keys.find(candidate => candidate.toLowerCase() === name);
            if (nestedKey !== undefined && value[nestedKey] && typeof value[nestedKey] === 'object') {
                queue.push(value[nestedKey]);
            }
        });
    }
    return undefined;
}

function getAdminFacultyFallback(bootstrapResponse) {
    const bootstrap = bootstrapResponse || store.bootstrap;
    return mergeFacultyLists([
        normalizeFacultyListResponse({ users: store.users || [] }),
        normalizeFacultyListResponse({ users: store.getUsers || [] }),
        normalizeFacultyListResponse({ users: responseSection(bootstrap, ['users', 'user']) }),
        normalizeFacultyListResponse(store.getFacultyList, true)
    ]);
}

function findFacultyRecord(value) {
    const key = String(value || '').trim().toLowerCase();
    return (store.getFacultyList || []).find(faculty =>
        [faculty.email, faculty.loginId, faculty.userId, faculty.id, faculty.name]
            .some(identity => String(identity || '').trim().toLowerCase() === key)) || null;
}

function populateAssignmentSubjectSelect() {
    const select = $('assign-subject');
    const semester = String($('assign-sem').value || '').replace(/\D/g, '');
    const facultySelected = Boolean($('assign-email').value);
    const semesterSubjects = assignmentSubjectCatalog.filter(subject =>
        !semester || !subject.semester || String(subject.semester).replace(/\D/g, '') === semester
    );
    const visibleSubjects = semesterSubjects;
    const previous = select.value;
    select.innerHTML = '';
    select.appendChild(new Option(
        !facultySelected ? 'Select faculty first...' : !semester ? 'Select semester first...'
            : semesterSubjects.length ? 'Select a subject...' : 'No catalog subjects for this semester',
        ''
    ));
    visibleSubjects.forEach(subject => {
        const option = new Option(subject.code + ' — ' + subject.name, subject.code);
        option.dataset.subjectName = subject.name;
        select.appendChild(option);
    });
    select.disabled = !facultySelected || !semester || !visibleSubjects.length;
    if (previous && visibleSubjects.some(subject => subject.code === previous)) {
        select.value = previous;
    } else {
        $('assign-code').value = '';
        $('assign-name').value = '';
    }

    const canUseCustom = facultySelected && Boolean(semester) && semesterSubjects.length === 0;
    const customToggle = $('assign-custom-toggle');
    customToggle.classList.toggle('hidden', !canUseCustom);
    if (!canUseCustom) assignmentSubjectCustomMode = false;
    $('assign-custom-fields').classList.toggle('hidden', !assignmentSubjectCustomMode || !canUseCustom);
    customToggle.textContent = assignmentSubjectCustomMode ? 'Choose from the catalog' : 'Enter a custom subject';
}

function setAssignmentSubjectCatalog(response) {
    const rows = normalizeListResponse(response);
    const byCode = Object.create(null);
    rows.filter(subject => subject && typeof subject === 'object').forEach(subject => {
        const code = String(subjectField(subject, [
            'code', 'subjectCode', 'subject_code', 'subCode', 'courseCode', 'courseId'
        ]) || '').trim().toUpperCase();
        if (!code) return;
        const name = String(subjectField(subject, [
            'name', 'subjectName', 'subject_name', 'title', 'courseTitle'
        ]) || code).trim();
        const semester = String(subjectField(subject, ['semester', 'sem']) || '').replace(/\D/g, '');
        const key = code.replace(/[^A-Z0-9]/g, '');
        if (!byCode[key]) {
            byCode[key] = { code: code, name: name, semester: semester };
            return;
        }
        if (byCode[key].name === byCode[key].code && name !== code) byCode[key].name = name;
        if (!byCode[key].semester && semester) byCode[key].semester = semester;
    });
    assignmentSubjectCatalog = Object.keys(byCode).map(key => byCode[key]).sort((left, right) =>
        (Number(left.semester) || 99) - (Number(right.semester) || 99) ||
        left.code.localeCompare(right.code, undefined, { numeric: true, sensitivity: 'base' })
    );
    populateAssignmentSubjectSelect();
}

function assignmentSubjectSelectionChanged() {
    const select = $('assign-subject');
    const option = select.options[select.selectedIndex];
    $('assign-code').value = select.value || '';
    $('assign-name').value = option && option.dataset.subjectName || '';
    if (select.value) {
        assignmentSubjectCustomMode = false;
        $('assign-custom-fields').classList.add('hidden');
        $('assign-custom-toggle').textContent = 'Enter a custom subject';
    }
}

function fillMentorPhone() {
    const faculty = findFacultyRecord($('mentor-email').value);
    $('mentor-phone').value = faculty ? String(faculty.phone || '') : '';
}

$('mentor-email').addEventListener('change', fillMentorPhone);

function showAdminToast(title, message, variant) {
    if (typeof window.showToast !== 'function') return;
    window.showToast({
        title: title,
        badge: variant === 'success' ? 'SUCCESS' : 'ERROR',
        message: message,
        variant: variant
    }, undefined, variant);
}

function assertMutationSucceeded(response) {
    if (!response || typeof response !== 'object'
        || (response.success !== false && response.ok !== false && response.status !== 'error')) return response;
    const error = new Error(response.message || 'The server could not complete the request.');
    error.code = response.code;
    error.actionUnsupported = /UNKNOWN_ACTION|UNSUPPORTED_ACTION/i.test(String(response.code || ''))
        || /unknown action|unsupported action|action not found/i.test(error.message);
    throw error;
}

function normalizeSubjectAssignmentRows(response) {
    return normalizeListResponse(response && response.assignments).filter(row =>
        row && typeof row === 'object'
    ).map(row => ({
        facultyEmail: String(subjectField(row, ['facultyEmail', 'email', 'teacherEmail']) || '').trim(),
        facultyName: String(subjectField(row, ['facultyName', 'teacherName', 'instructorName']) || '').trim(),
        facultyId: String(subjectField(row, ['facultyId', 'loginId', 'teacherId', 'userId']) || '').trim(),
        subjectCode: String(subjectField(row, ['subjectCode', 'subCode', 'courseCode', 'code']) || '').trim(),
        subjectName: String(subjectField(row, ['subjectName', 'subName', 'courseName', 'name']) || '').trim(),
        semester: String(subjectField(row, ['semester', 'sem']) || '').replace(/\D/g, '')
    }));
}

function subjectAssignmentFacultyLabel(assignment) {
    const faculty = findFacultyRecord(
        assignment.facultyEmail || assignment.facultyId || assignment.facultyName
    );
    return faculty && faculty.name || assignment.facultyName ||
        assignment.facultyEmail || assignment.facultyId || 'Unknown faculty';
}

function filterSubjectAssignments(rows, semester, search) {
    const selectedSemester = String(semester || 'all').replace(/\D/g, '');
    const query = String(search || '').trim().toLowerCase();
    return rows.filter(row =>
        (!selectedSemester || row.semester === selectedSemester) &&
        (!query || [
            row.subjectCode,
            row.subjectName,
            row.facultyName,
            row.facultyEmail,
            row.facultyId,
            subjectAssignmentFacultyLabel(row)
        ].join(' ').toLowerCase().indexOf(query) !== -1)
    ).sort((left, right) =>
        (Number(left.semester) || 99) - (Number(right.semester) || 99) ||
        left.subjectCode.localeCompare(right.subjectCode, undefined, {
            numeric: true, sensitivity: 'base'
        }) ||
        left.facultyEmail.localeCompare(right.facultyEmail, undefined, {
            sensitivity: 'base'
        })
    );
}

function subjectAssignmentsEmptyMessage(semester) {
    return semester && semester !== 'all'
        ? 'No subject assignments found for Semester ' + semester + '.'
        : 'No subject assignments found.';
}

function renderSubjectAssignments() {
    const semester = $('subjectAssignmentsSemester').value || 'all';
    const rows = filterSubjectAssignments(
        subjectAssignmentRows, semester, $('subjectAssignmentsSearch').value
    );
    const body = $('subjectAssignmentsBody');
    const status = $('subjectAssignmentsStatus');
    if (subjectAssignmentLoadError) {
        body.innerHTML = '<tr><td colspan="4" class="p-5 text-center font-semibold text-red-700">' +
            esc(subjectAssignmentLoadError) + '</td></tr>';
        status.textContent = subjectAssignmentLoadError;
        return;
    }
    if (!rows.length) {
        const message = subjectAssignmentsEmptyMessage(semester);
        body.innerHTML = '<tr><td colspan="4" class="p-5 text-center text-slate-500">' +
            esc(message) + '</td></tr>';
        status.textContent = message;
        return;
    }
    body.innerHTML = rows.map(row => {
        const facultyName = subjectAssignmentFacultyLabel(row);
        const facultyContact = row.facultyEmail || row.facultyId;
        return '<tr class="hover:bg-purple-50/50">' +
            '<td class="whitespace-nowrap p-3">Semester ' + esc(row.semester || '—') + '</td>' +
            '<td class="whitespace-nowrap p-3 font-semibold">' + esc(row.subjectCode || '—') + '</td>' +
            '<td class="p-3">' + esc(row.subjectName || '—') + '</td>' +
            '<td class="p-3"><span class="font-semibold">' + esc(facultyName) + '</span>' +
            (facultyContact && facultyContact !== facultyName
                ? '<span class="block text-xs text-slate-500">' + esc(facultyContact) + '</span>' : '') +
            '</td></tr>';
    }).join('');
    status.textContent = 'Showing ' + rows.length + ' subject assignment' +
        (rows.length === 1 ? '' : 's') + '.';
}

async function refreshSubjectAssignments() {
    const button = $('subjectAssignmentsRefresh');
    button.disabled = true;
    subjectAssignmentLoadError = '';
    $('subjectAssignmentsStatus').textContent = 'Loading subject assignments...';
    try {
        const response = assertMutationSucceeded(await load('getSubjectAssignments', true, {}));
        subjectAssignmentRows = normalizeSubjectAssignmentRows(response);
    } catch (error) {
        subjectAssignmentLoadError = 'Assignments could not be loaded: ' + error.message;
    } finally {
        renderSubjectAssignments();
        button.disabled = false;
    }
}

async function loadAdminToolsData(force, bootstrapResponse) {
    const errors = [];
    const results = await Promise.allSettled([
        load('getMentorsAndHod', force, {}),
        load('getFacultyList', force, {}),
        load('getAllSubjects', force, { sem: 'all' }),
        load('getSubjectAssignments', force, {})
    ]);
    const mentorHod = results[0].status === 'fulfilled' ? results[0].value : {};
    if (results[0].status === 'rejected' && !results[0].reason.actionUnsupported) {
        errors.push('Could not load mentor and HOD records: ' + results[0].reason.message);
    }
    let faculty = getAdminFacultyFallback(bootstrapResponse);
    if (results[1].status === 'fulfilled') {
        const fetchedFaculty = normalizeFacultyListResponse(results[1].value, true);
        faculty = mergeFacultyLists([fetchedFaculty, faculty]);
        if (fetchedFaculty.length) clearFacultyListWarning();
    } else {
        const error = results[1].reason;
        if (error.actionUnsupported && error.action === 'getFacultyList') {
            showFacultyListWarning('The Apps Script backend returned "' + error.message
                + '". Deploy a new Web App version that includes getFacultyList. Any available fallback faculty entries are being used.');
        } else {
            errors.push('Could not load faculty list: ' + error.message);
        }
    }
    if (results[2].status === 'fulfilled') {
        setAssignmentSubjectCatalog(results[2].value);
    } else {
        errors.push('Could not load the subject catalog: ' + results[2].reason.message);
        setAssignmentSubjectCatalog([]);
    }
    if (results[3].status === 'fulfilled') {
        try {
            const response = assertMutationSucceeded(results[3].value);
            subjectAssignmentRows = normalizeSubjectAssignmentRows(response);
            subjectAssignmentLoadError = '';
        } catch (error) {
            subjectAssignmentRows = [];
            subjectAssignmentLoadError = 'Assignments could not be loaded: ' + error.message;
            errors.push(subjectAssignmentLoadError);
        }
    } else {
        subjectAssignmentRows = [];
        subjectAssignmentLoadError = 'Assignments could not be loaded: ' + results[3].reason.message;
        errors.push(subjectAssignmentLoadError);
    }
    let mentors = normalizeMentorAssignmentsResponse(mentorHod);
    if (!mentors.length) {
        mentors = normalizeMentorAssignmentsResponse(bootstrapResponse);
    }
    if (!mentors.length) {
        try {
            mentors = normalizeMentorAssignmentsResponse(await load('getMentors', force, {}));
        } catch (error) {
            errors.push('mentor assignments: ' + error.message);
        }
    }
    store.getMentors = mentors;
    store.getMentorsAndHod = mentorHod;
    popDropdowns(faculty);
    renderSubjectAssignments();
    renderMentorTable(mentors);
    if (errors.length) showError(errors.join(' '));
}

async function showAdminPanel(force, bootstrapResponse) {
    if (!isHodAdmin()) {
        $('adminPanel').classList.add('hidden');
        showError('HOD & Admin Tools are available to HOD and Admin accounts only.');
        return;
    }
    hideAllViews();
    $('viewTitle').innerText = 'HOD & Admin Tools';
    $('adminPanel').classList.remove('hidden');
    $('adminToolsLoading').classList.remove('hidden');
    try {
        await loadAdminToolsData(force === true, bootstrapResponse);
    } finally {
        $('adminToolsLoading').classList.add('hidden');
    }
}

function semesterPromotionOptions() {
    return { graduateSemester8: $('semesterPromotionGraduate8').checked };
}

function semesterPromotionOptionKey(options) {
    return JSON.stringify(options);
}

function renderSemesterPromotionSummary(summary, prefix) {
    const rows = normalizeListResponse(summary).filter(item => item && typeof item === 'object');
    const lines = rows.map(item => 'Sem ' + item.from + ' -> ' +
        (item.to === 'Graduated' ? 'Graduated' : 'Sem ' + item.to) + ': ' +
        Number(item.count || 0) + ' students');
    $('semesterPromotionSummary').textContent = (prefix ? prefix + '\n' : '') +
        (lines.length ? lines.join('\n') : 'No semester transitions were returned.');
}

function resetSemesterPromotionPreview() {
    semesterPromotionPreviewKey = '';
    $('semesterPromotionConfirm').disabled = true;
    $('semesterPromotionSummary').textContent = 'Preview the student counts before confirming.';
    $('semesterPromotionMessage').textContent = '';
}

async function previewSemesterPromotion() {
    if (!isHodAdmin()) {
        showError('Only HOD or Admin can preview semester promotions.');
        return;
    }
    const options = semesterPromotionOptions();
    const requestKey = semesterPromotionOptionKey(options);
    const button = $('semesterPromotionPreview');
    button.disabled = true;
    $('semesterPromotionConfirm').disabled = true;
    $('semesterPromotionMessage').textContent = 'Loading current student counts...';
    try {
        const response = assertMutationSucceeded(await apiCall('promoteSemesters', Object.assign({
            dryRun: true
        }, options)));
        if (requestKey !== semesterPromotionOptionKey(semesterPromotionOptions())) return;
        if (response.dryRun !== true || !Array.isArray(response.summary)) {
            throw new Error('The server returned an invalid promotion preview.');
        }
        semesterPromotionPreviewKey = requestKey;
        renderSemesterPromotionSummary(response.summary);
        $('semesterPromotionMessage').textContent = 'Preview only; no student records were changed.';
        $('semesterPromotionConfirm').disabled = false;
    } catch (error) {
        $('semesterPromotionMessage').textContent = 'Preview failed: ' + error.message;
    } finally {
        button.disabled = false;
    }
}

function clearPromotedStudentCaches() {
    const actions = [
        'bootstrap', 'getStudentData', 'getStudentPerformance', 'getMyProfile',
        'getStudentProfile', 'searchStudent360', 'getProfileRequests',
        'getExamFormData', 'getExamFormStatus', 'getMentorInternshipProjectSheet'
    ];
    stale.apply(null, actions);
    actions.forEach(clearAppTabCache);
    studentInternshipProjectExamData = null;
}

async function confirmSemesterPromotion() {
    if (!isHodAdmin()) {
        showError('Only HOD or Admin can promote semesters.');
        return;
    }
    const options = semesterPromotionOptions();
    const requestKey = semesterPromotionOptionKey(options);
    if (!semesterPromotionPreviewKey || semesterPromotionPreviewKey !== requestKey) {
        resetSemesterPromotionPreview();
        $('semesterPromotionMessage').textContent = 'Run a new preview before confirming.';
        return;
    }
    const previewText = $('semesterPromotionSummary').textContent;
    if (!window.confirm('This will update Semester values in Students_DB. Historical performance, internship, and project rows will remain unchanged.\n\n' +
        previewText + '\n\nContinue with promotion?')) return;

    const previewButton = $('semesterPromotionPreview');
    const confirmButton = $('semesterPromotionConfirm');
    previewButton.disabled = true;
    confirmButton.disabled = true;
    $('semesterPromotionMessage').textContent = 'Applying semester promotions...';
    try {
        const response = assertMutationSucceeded(await apiCall('promoteSemesters', Object.assign({
            dryRun: false
        }, options)));
        if (response.dryRun !== false || !Array.isArray(response.summary)) {
            throw new Error('The server did not confirm a completed promotion.');
        }
        clearPromotedStudentCaches();
        semesterPromotionPreviewKey = '';
        renderSemesterPromotionSummary(response.summary, 'Promotion completed:');
        const updated = response.summary.reduce((total, item) => total + Number(item.count || 0), 0);
        $('semesterPromotionMessage').textContent = updated +
            ' student semester value(s) updated. Student and historical records outside Students_DB were not changed.';
    } catch (error) {
        $('semesterPromotionMessage').textContent = 'Promotion failed: ' + error.message;
        confirmButton.disabled = false;
    } finally {
        previewButton.disabled = false;
    }
}

$('semesterPromotionGraduate8').addEventListener('change', resetSemesterPromotionPreview);
$('semesterPromotionPreview').addEventListener('click', previewSemesterPromotion);
$('semesterPromotionConfirm').addEventListener('click', confirmSemesterPromotion);

async function submitAssignment() {
    const selectedFaculty = $('assign-email').value;
    const faculty = findFacultyRecord(selectedFaculty);
    const sem = $('assign-sem').value;
    const code = String(assignmentSubjectCustomMode
        ? $('assign-code').value : $('assign-subject').value).trim().toUpperCase();
    const name = String(assignmentSubjectCustomMode
        ? $('assign-name').value : $('assign-subject').options[$('assign-subject').selectedIndex]
            && $('assign-subject').options[$('assign-subject').selectedIndex].dataset.subjectName || '').trim();
    if (!faculty || !sem || !code || !name) {
        const message = 'Fill all fields (faculty, semester, code, name).';
        setMsg('assign-msg', message, 'err');
        showAdminToast('Subject assignment failed', message, 'error');
        return;
    }
    setMsg('assign-msg', 'Assigning...', '');
    await busy('assign-btn', async () => {
        try {
            const facultyEmail = String(faculty.email || '');
            const facultyName = String(faculty.name || selectedFaculty);
            const payload = {
                facultyEmail: facultyEmail,
                facultyName: facultyName,
                facultyId: String(faculty.loginId || faculty.userId || faculty.id || '').trim(),
                sem: sem,
                code: code,
                name: name
            };
            const result = assertMutationSucceeded(await apiCall('assignSubject', payload));

            $('assign-code').value = '';
            $('assign-name').value = '';
            assignmentSubjectCustomMode = false;
            populateAssignmentSubjectSelect();
            stale('getSubjectMaterials', 'getAssignedSubjects', 'getAllSubjects', 'getSubjectAssignments',
                'getFacultySubjects', 'getFDPR', 'getFacultyList');
            const refreshResults = await Promise.allSettled([
                refreshSubjects(),
                loadAdminToolsData(true)
            ]);
            const refreshError = refreshResults.find(item => item.status === 'rejected');
            if (refreshError) {
                const reason = refreshError.reason;
                showError('Subject was assigned, but lists could not be fully refreshed: '
                    + String(reason && reason.message || reason));
            }

            const successMessage = 'Subject assigned to Semester ' + sem + '.';
            setMsg('assign-msg', successMessage, 'ok');
            showAdminToast('Subject assigned', successMessage, 'success');
            return result;
        } catch (e) {
            setMsg('assign-msg', 'Error: ' + e.message, 'err');
            showAdminToast('Subject assignment failed', e.message, 'error');
        }
    });
}

$('assign-email').addEventListener('change', populateAssignmentSubjectSelect);
$('assign-sem').addEventListener('change', populateAssignmentSubjectSelect);
$('assign-subject').addEventListener('change', assignmentSubjectSelectionChanged);
$('subjectAssignmentsSemester').addEventListener('change', renderSubjectAssignments);
$('subjectAssignmentsSearch').addEventListener('input', renderSubjectAssignments);
$('subjectAssignmentsRefresh').addEventListener('click', refreshSubjectAssignments);
function toggleAssignmentSubjectCustomMode() {
    const semester = String($('assign-sem').value || '').replace(/\D/g, '');
    const hasCatalogForSemester = assignmentSubjectCatalog.some(subject =>
        !semester || !subject.semester || subject.semester === semester
    );
    if (hasCatalogForSemester) return;
    assignmentSubjectCustomMode = !assignmentSubjectCustomMode;
    $('assign-custom-fields').classList.toggle('hidden', !assignmentSubjectCustomMode);
    $('assign-custom-toggle').textContent = assignmentSubjectCustomMode
        ? 'Choose from the catalog' : 'Enter a custom subject';
}
$('assign-custom-toggle').addEventListener('click', toggleAssignmentSubjectCustomMode);

function toggleNewSubjectForm() {
    const panel = $('new-subject-panel');
    const opening = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !opening);
    $('new-subject-toggle').setAttribute('aria-expanded', String(opening));
    if (opening) $('new-subject-code').focus();
}

async function submitNewSubject(event) {
    event.preventDefault();
    const code = String($('new-subject-code').value || '').trim().toUpperCase();
    const name = String($('new-subject-name').value || '').trim();
    const semester = String($('new-subject-sem').value || '').trim();
    if (!code || !name || !/^[1-8]$/.test(semester)) {
        setMsg('new-subject-msg', 'Enter a subject code, name, and semester from 1 to 8.', 'err');
        return;
    }
    setMsg('new-subject-msg', 'Saving subject...', '');
    await busy('new-subject-save', async () => {
        try {
            const response = assertMutationSucceeded(await apiCall('addSubject', {
                code: code,
                name: name,
                semester: semester
            }));
            const savedSubject = response.subject || {
                code: code,
                name: name,
                semester: semester,
                sem: semester
            };
            setAssignmentSubjectCatalog(assignmentSubjectCatalog.concat([savedSubject]));
            $('assign-sem').value = semester;
            populateAssignmentSubjectSelect();
            $('assign-subject').value = code;
            assignmentSubjectSelectionChanged();
            $('new-subject-code').value = '';
            $('new-subject-name').value = '';
            $('new-subject-sem').value = '';
            setMsg('new-subject-msg', 'Subject saved and added to the assignment list.', 'ok');
            stale('getAllSubjects', 'getSubjectMaterials', 'getAssignedSubjects', 'getFacultySubjects');
            showAdminToast('Subject added', 'The subject is saved and ready to assign.', 'success');
        } catch (error) {
            setMsg('new-subject-msg', 'Error: ' + error.message, 'err');
            showAdminToast('Subject could not be added', error.message, 'error');
        }
    });
}

$('new-subject-toggle').addEventListener('click', toggleNewSubjectForm);
$('new-subject-panel').addEventListener('submit', submitNewSubject);

function renderMentorTable(list) {
    const body = $('mentorBody'), bySem = {};
    normalizeMentorAssignmentsResponse(list).filter(m => m && typeof m === 'object').forEach(m => {
        const sem = String(m.sem || m.semester || m.Sem || m.Semester || '').replace(/\D/g, '');
        if (/^[1-8]$/.test(sem)) bySem[sem] = m;
    });
    body.innerHTML = SEMS.map(s => {
        const m = bySem[s];
        return m ? '<tr>' + cell('Semester ' + s, 'font-bold text-amber-700') + cell(m.name || m.mentorName || m.Name || m.MentorName || '-', 'font-semibold') + cell(m.email || m.facultyEmail || '-') + cell(m.phone || '-') + '</tr>'
                 : '<tr>' + cell('Semester ' + s, 'font-bold text-gray-400') + '<td class="p-2 border-b text-gray-400 italic text-xs" colspan="3">No mentor assigned</td></tr>';
    }).join('');
}

async function submitMentor() {
    const sem = String($('mentor-sem').value || '').replace(/\D/g, '');
    const selectedFaculty = $('mentor-email').value;
    const faculty = findFacultyRecord(selectedFaculty);
    const email = faculty ? String(faculty.email || '').trim() : '';
    const phone = $('mentor-phone').value.trim();
    if (!sem || !faculty) return alert('Select a semester and a faculty member.');
    setMsg('mentor-msg', 'Saving...', '');
    await busy('mentor-btn', async () => {
        try {
            const mentorName = String(faculty.name || selectedFaculty).trim();
            const savedMentor = {
                sem: sem,
                mentorName: mentorName,
                email: email,
                phone: phone,
                role: 'Class Mentor'
            };
            const includeSavedMentor = rows => normalizeMentorAssignmentsResponse(rows)
                .filter(row => row.sem !== sem)
                .concat([savedMentor]);
            assertMutationSucceeded(await apiCall('saveMentor', {
                sem: sem,
                mentorName: mentorName,
                email: email,
                phone: phone,
                role: 'Class Mentor'
            }));
            setMsg('mentor-msg', 'Mentor saved for Semester ' + sem + '.', 'ok');
            $('mentor-phone').value = '';
            stale('getAnnouncements', 'getMentors', 'getMentorsAndHod');
            store.getMentors = includeSavedMentor(store.getMentors || []);
            renderMentorTable(store.getMentors);
            try {
                let refreshedMentors;
                try {
                    refreshedMentors = await load('getMentorsAndHod', true, {});
                } catch (refreshError) {
                    if (!refreshError.actionUnsupported) throw refreshError;
                }
                let mentorRows = normalizeMentorAssignmentsResponse(refreshedMentors);
                if (!mentorRows.length) {
                    mentorRows = normalizeMentorAssignmentsResponse(await load('getMentors', true, {}));
                }
                store.getMentors = includeSavedMentor(mentorRows);
                renderMentorTable(store.getMentors);
            } catch (refreshError) {
                setMsg('mentor-msg', 'Mentor saved, but assignments could not be refreshed: ' + refreshError.message, 'err');
            }
            if (email.toLowerCase() === String(currentUser.email).toLowerCase() && mentorSems.indexOf(sem) < 0) mentorSems.push(sem);
        } catch (e) { setMsg('mentor-msg', 'Error: ' + e.message, 'err'); }
    });
}

async function trackFacultyData() {
    const email = $('track-email').value;
    if (!email) return alert('Select a faculty member.');
    $('track-results').classList.add('hidden');
    await busy('track-btn', async () => {
        try {
            const data = await apiCall('getFacultyData', { email: email });
            const mBody = $('track-materials'), pBody = $('track-dpr');
            const materials = normalizeListResponse(data && data.materials).map(row => Array.isArray(row) ? row : [
                portalValue(row, ['date', 'timestamp']), '',
                portalValue(row, ['subjectCode', 'subject', 'code']),
                portalValue(row, ['category', 'type']),
                portalValue(row, ['title', 'topic', 'name']),
                portalValue(row, ['link', 'url'])
            ]).filter(row => row && row.length);
            const progress = normalizeListResponse(data && data.progress).map(row => Array.isArray(row) ? row : [
                portalValue(row, ['date', 'timestamp']), '',
                portalValue(row, ['subjectCode', 'subject', 'code']),
                portalValue(row, ['lecture', 'time', 'room']),
                portalValue(row, ['topics', 'topic', 'description'])
            ]).filter(row => row && row.length);
            mBody.innerHTML = ''; pBody.innerHTML = '';
            materials.forEach(r => {
                mBody.insertAdjacentHTML('beforeend', '<tr>' + cell(r[0]) + cell(r[2], 'font-bold text-blue-600') + cell(r[3], 'text-xs') +
                    '<td class="p-2 border-b"><a href="' + esc(safeUrl(r[5])) + '" target="_blank" rel="noopener noreferrer" class="text-blue-500 underline">' + esc(r[4]) + '</a></td></tr>');
            });
            progress.forEach(r => { pBody.insertAdjacentHTML('beforeend', '<tr>' + cell(r[0]) + cell(r[2], 'font-bold text-green-600') + cell(r[3], 'text-xs') + cell(r[4]) + '</tr>'); });
            if (!materials.length) mBody.innerHTML = '<tr><td class="p-3 text-gray-400 italic" colspan="4">No uploads yet.</td></tr>';
            if (!progress.length) pBody.innerHTML = '<tr><td class="p-3 text-gray-400 italic" colspan="4">No progress reports yet.</td></tr>';
            $('track-results').classList.remove('hidden');
        } catch (e) { alert('Error pulling tracking data: ' + e.message); }
    });
}

/* ============================== FACULTY ============================= */
function showFacultyPanel() {
    hideAllViews();
    $('viewTitle').innerText = 'Faculty Uploads';
    $('facultyPanel').classList.remove('hidden');
    if (Date.now() - subjectsLoadedAt > 60000) refreshSubjects().catch(() => {});
}

async function submitMaterial() {
    const sub = $('fac-subject').value, cat = $('fac-category').value, top = $('fac-topic').value.trim(), lnk = $('fac-url').value.trim();
    if (!sub) return alert('Select a subject.');
    if (!top || !lnk) return alert('Fill topic and link.');
    if (!/^https:\/\//i.test(lnk)) return alert('Link must start with https://');
    setMsg('mat-msg', 'Uploading...', '');
    await busy('mat-btn', async () => {
        try {
            await apiCall('submitMaterial', { sub: sub, cat: cat, topic: top, link: lnk });
            setMsg('mat-msg', 'Uploaded!', 'ok');
            $('fac-topic').value = ''; $('fac-url').value = '';
            stale('getSubjectMaterials');
        } catch (e) { setMsg('mat-msg', 'Error: ' + e.message, 'err'); }
    });
}

async function submitDPR() {
    const sub = $('dpr-subject').value, tim = $('dpr-time').value.trim(), top = $('dpr-topics').value.trim();
    if (!sub) return alert('Select a subject.');
    if (!tim || !top) return alert('Fill all details.');
    setMsg('dpr-msg', 'Submitting...', '');
    await busy('dpr-btn', async () => {
        try {
            await apiCall('submitDPR', { sub: sub, time: tim, topics: top });
            setMsg('dpr-msg', 'Progress saved!', 'ok');
            $('dpr-time').value = ''; $('dpr-topics').value = '';
            stale('getFDPR');
        } catch (e) { setMsg('dpr-msg', 'Error: ' + e.message, 'err'); }
    });
}

function normalizeSem(val) {
    const text = String(val === null || val === undefined ? '' : val).trim().toLowerCase();
    if (!text) return '';
    if (text === '*') return 'all';
    const compact = text.replace(/[^a-z0-9]/g, '');
    if (/^all(?:students)?(?:all)?(?:sem(?:ester)?s?)?$/.test(compact)) return 'all';
    const semester = compact.replace(/^sem(?:ester)?s?/, '').replace(/(?:st|nd|rd|th)$/g, '');
    if (/^\d+$/.test(semester)) return String(Number(semester));
    const romanSemesters = {
        i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6',
        vii: '7', viii: '8', ix: '9', x: '10', xi: '11', xii: '12'
    };
    return romanSemesters[semester] || text;
}

function studentAnnouncementSemesterValue() {
    const details = studentData && studentData.details;
    if (details && typeof details === 'object') {
        const key = Object.keys(details).find(name => /^(sem|semester)$/i.test(name));
        if (key) return details[key];
    }
    return currentUser && currentUser.semester || '';
}

function announcementSemesterValue(announcement) {
    if (!announcement || typeof announcement !== 'object') return '';
    const key = Object.keys(announcement).find(name => /^(sem|semester)$/i.test(name));
    return key ? announcement[key] : '';
}

function announcementsForCurrentRole(items) {
    const announcements = normalizeListResponse(items)
        .filter(item => item && typeof item === 'object');
    if (getUserRole(currentUser, studentData.details) !== 'STUDENT') return announcements;

    const studentSemester = normalizeSem(studentAnnouncementSemesterValue());
    return announcements.filter(announcement => {
        const announcementSemester = normalizeSem(announcementSemesterValue(announcement));
        return announcementSemester === 'all' ||
            Boolean(studentSemester && announcementSemester === studentSemester);
    });
}

function announcementSemesterLabel(value) {
    const semester = normalizeSem(value);
    return semester === 'all' ? 'All Semesters' : semester ? 'Sem ' + semester : '';
}

function renderAnnouncements(container, items, emptyText) {
    items = announcementsForCurrentRole(items);
    if (!items.length) { container.innerHTML = '<p class="text-gray-500">' + esc(emptyText) + '</p>'; return; }
    container.innerHTML = items.map(a => {
        const semester = announcementSemesterValue(a);
        const isAll = normalizeSem(semester) === 'all';
        const badge = '<span class="student-announcement-badge text-[10px] font-bold px-2 py-0.5 rounded-full ' + (isAll ? 'student-announcement-badge--all bg-red-100 text-red-700' : 'student-announcement-badge--semester bg-blue-100 text-blue-700') + '">' + esc(announcementSemesterLabel(semester) || '—') + '</span>';
        const link = a.link ? '<a href="' + esc(safeUrl(a.link)) + '" target="_blank" rel="noopener noreferrer" class="student-announcement-link inline-block mt-2 text-xs text-blue-600 underline"><i class="fas fa-external-link-alt mr-1"></i>Open link</a>' : '';
        return '<article class="student-announcement-card bg-white border rounded-lg p-4 shadow-sm border-l-4 ' + (isAll ? 'border-red-400' : 'border-blue-400') + '">' +
            '<div class="flex flex-wrap items-center gap-2 mb-1">' + badge + '<h3 class="student-announcement-title font-bold text-gray-800">' + esc(a.title) + '</h3></div>' +
            '<p class="student-announcement-message text-sm text-gray-700 whitespace-pre-line">' + esc(a.message) + '</p>' + link +
            '<p class="student-announcement-meta text-[11px] text-gray-400 mt-2"><i class="fas fa-user mr-1"></i>' + esc(a.by) + ' &middot; ' + esc(a.date) + '</p></article>';
    }).join('');
}

function notifyStudentAnnouncements(items) {
    const announcements = announcementsForCurrentRole(items);
    const identityFor = announcement => [
        announcement.id || announcement.announcementId || announcement.announcementID || '',
        announcementSemesterValue(announcement),
        announcement.title || '',
        announcement.date || '',
        announcement.message || '',
        announcement.by || ''
    ].map(value => String(value).trim()).join('|');
    if (typeof window.setToastRotationNotices === 'function') {
        window.setToastRotationNotices('announcements', announcements.slice(0, 3).map(announcement => {
            const rawSemester = announcementSemesterValue(announcement);
            const semester = announcementSemesterLabel(rawSemester) || 'ANNOUNCEMENT';
            return {
                key: identityFor(announcement),
                message: 'Announcements: [' + semester + '] ' + String(announcement.title || 'New announcement').trim(),
                variant: 'info'
            };
        }));
    }
}

function studentAnnouncementToastCards(items) {
    return items.map(announcement => {
        const rawSemester = announcementSemesterValue(announcement);
        const semester = announcementSemesterLabel(rawSemester) || 'ANNOUNCEMENT';
        const title = String(announcement.title || 'Announcement').trim();
        const summary = String(announcement.summary || announcement.message || announcement.description || '').trim();
        const metadata = [
            announcement.by ? 'Posted by ' + String(announcement.by).trim() : '',
            announcement.date ? String(announcement.date).trim() : ''
        ].filter(Boolean).join(' · ');
        return {
            badge: semester,
            title: title,
            message: summary,
            metadata: metadata
        };
    });
}

function refreshStudentAnnouncementViews() {
    const announcements = announcementsForCurrentRole(studentData.announcements);
    notifyStudentAnnouncements(announcements);
    if (typeof window.updateStudentAnnouncementToast === 'function') {
        window.updateStudentAnnouncementToast(studentAnnouncementToastCards(announcements));
    }
    if (announcements.length) {
        $('annCount').innerText = announcements.length;
        $('annCount').classList.remove('hidden');
    } else {
        $('annCount').classList.add('hidden');
    }
    const panel = $('studentAnnPanel');
    if (panel && !panel.classList.contains('hidden')) {
        renderAnnouncements($('annListStudent'), announcements, 'No announcements right now.');
    }
    const popup = $('popup');
    if (getUserRole(currentUser, studentData.details) === 'STUDENT' &&
        popup && !popup.classList.contains('hidden') && $('popTitle').textContent === 'Announcements') {
        if (announcements.length) popupStudent();
        else closePopup();
    }
    return announcements;
}

function startStudentDashboardToastSequence(announcementsUnavailable) {
    const announcements = announcementsForCurrentRole(studentData.announcements);
    const announcementCards = studentAnnouncementToastCards(announcements);

    if (typeof window.showToastSequence === 'function') {
        window.showToastSequence([
            {
                key: 'student-announcements',
                title: announcements.length ? 'Announcements (' + announcements.length + ')' : 'Announcements',
                badge: 'ANNOUNCEMENTS',
                message: announcements.length
                    ? ''
                    : announcementsUnavailable
                        ? 'The announcement feed could not be loaded. Use View Announcements to try again.'
                        : 'There are no active announcements right now.',
                announcements: announcementCards,
                variant: 'info',
                action: 'announcement',
                iconEmoji: '📢'
            },
            {
                key: 'teacher-quiz-course',
                title: 'Teacher Quiz / Course',
                badge: 'COURSE',
                message: 'Quiz Assigned by Teacher: Check My Courses for assigned weekly course quizzes.',
                variant: 'info',
                action: 'quiz',
                iconEmoji: '🎓'
            }
        ]);
    }
}

async function showStaffAnnouncements(force) {
    hideAllViews();
    $('btnStaffAnn').classList.add('active');
    $('viewTitle').innerText = 'Announcements';
    $('staffAnnPanel').classList.remove('hidden');
    const cached = !force && readAppTabCache('getAnnouncements', {});
    if (force === true || cached === undefined) $('loading').classList.remove('hidden');
    try {
        const response = await fetchTabResponse('getAnnouncements', {}, force === true);
        const d = response && typeof response === 'object' && !Array.isArray(response) ? response : {};
        const announcements = normalizeListResponse(response).filter(a => a && typeof a === 'object');
        const postRules = d.canPost && typeof d.canPost === 'object' ? d.canPost : {};
        const role = getUserRole(currentUser);
        const isFaculty = role === 'FACULTY';
        const canPostInStaffTab = isHodAdmin() || isFaculty;
        const canPost = {
            all: canPostInStaffTab && postRules.all === true,
            sems: canPostInStaffTab
                ? normalizeListResponse(postRules.sems).filter(s => s !== null && s !== undefined && String(s).trim())
                : []
        };
        const sel = $('ann-sem'), prev = sel.value;
        sel.innerHTML = '';
        if (canPost.all || canPost.sems.length) {
            if (canPost.all) sel.appendChild(new Option('All Students (All Semesters)', 'ALL'));
            canPost.sems.forEach(s => sel.appendChild(new Option('Semester ' + s + ' students', s)));
            if (prev && Array.prototype.some.call(sel.options, o => o.value === prev)) sel.value = prev;
            $('annPostHint').innerText = isFaculty
                ? 'As Faculty you can post announcements to all semesters or a specific semester.'
                : canPost.all ? 'As HOD you can post to all semesters or to one semester.'
                : 'You are the mentor of ' + canPost.sems.map(s => 'Semester ' + s).join(', ') + '. Students of that semester will see your post.';
            $('annPostBox').classList.remove('hidden');
        } else $('annPostBox').classList.add('hidden');
        $('annStaffInfo').innerText = announcements.length + ' announcement(s)' +
            (canPost.all || canPost.sems.length ? '' : ' · posting is unavailable for this account');
        renderAnnouncements($('annListStaff'), announcements, 'No announcements yet.');
    } catch (e) { showError('Could not load announcements: ' + e.message); }
    finally { $('loading').classList.add('hidden'); }
}

function showAnnouncementToast(title, message, variant) {
    if (typeof window.showToast !== 'function') return;
    window.showToast({
        title: title,
        badge: variant === 'success' ? 'POSTED' : variant === 'error' ? 'ERROR' : 'SAVING',
        message: message,
        variant: variant
    }, undefined, variant);
}

async function submitAnnouncement() {
    const sem = normalizeSem($('ann-sem').value), title = $('ann-title').value.trim(), msg = $('ann-msg').value.trim(), link = $('ann-link').value.trim();
    const posterEmail = String(currentUser.email || '').trim();
    const posterLoginId = String(currentUser.loginId || currentUser.id || currentUser.username || '').trim();
    const posterIdentity = posterEmail || posterLoginId;
    if (!sem) return alert('Select who the announcement is for.');
    if (!title || !msg) return alert('Enter a title and a message.');
    if (link && !/^https:\/\//i.test(link)) return alert('Link must start with https://');
    setMsg('ann-msg-out', 'Posting...', '');
    showAnnouncementToast('Posting announcement', 'Saving your announcement…', 'info');
    await busy('ann-btn', async () => {
        try {
            await apiCall('postAnnouncement', {
                sem: sem,
                title: title,
                message: msg,
                link: link,
                email: posterEmail,
                loginId: posterLoginId,
                postedBy: posterIdentity
            });
            setMsg('ann-msg-out', 'Announcement posted!', 'ok');
            showAnnouncementToast('Announcement posted', 'Your announcement is now available to its target semester.', 'success');
            $('ann-title').value = ''; $('ann-msg').value = ''; $('ann-link').value = '';
            stale('getAnnouncements');
            await showStaffAnnouncements(true);
        } catch (e) {
            setMsg('ann-msg-out', 'Error: ' + e.message, 'err');
            showAnnouncementToast('Announcement failed', e.message, 'error');
        }
    });
}

/* ------------------------ Tasks ------------------------ */
async function submitTaskAssign() {
    const email = $('task-email').value, title = $('task-title').value.trim(), due = $('task-due').value, desc = $('task-desc').value.trim();
    if (!email || !title) return alert('Select a faculty member and enter a task title.');
    setMsg('task-msg', 'Assigning...', '');
    await busy('task-btn', async () => {
        try {
            await apiCall('assignTask', { email: email, title: title, desc: desc, due: due });
            setMsg('task-msg', 'Task assigned!', 'ok');
            $('task-title').value = ''; $('task-desc').value = ''; $('task-due').value = '';
            stale('getTasks');
            showTasks(true);
        } catch (e) { setMsg('task-msg', 'Error: ' + e.message, 'err'); }
    });
}

/* ------------------------ Staff: subjects + FDPR ------------------------ */
function setupStaffNav() {
    $('staffNav').classList.remove('hidden');
    fillSemSelect('staffSemFilter', 'All Semesters');
    if (isHodAdmin()) {
        $('btnFacultyPerformance').classList.add('hidden');
        $('staffSubLabel').innerText = 'All Subjects'; $('fdprLabel').innerText = 'All Faculty FDPR'; $('tasksLabel').innerText = 'Faculty Tasks';
    } else {
        $('btnFacultyPerformance').classList.remove('hidden');
        $('staffSubLabel').innerText = 'My Subjects'; $('fdprLabel').innerText = 'My FDPR'; $('tasksLabel').innerText = 'My Tasks';
        $('fdpr-fac').classList.add('hidden'); $('fdpr-search').classList.add('md:col-span-2');
    }
}

$('fdpr-fac').addEventListener('change', renderFdpr);
$('fdpr-sub').addEventListener('change', renderFdpr);
$('fdpr-search').addEventListener('input', renderFdpr);

async function showFdpr(force) {
    hideAllViews();
    $('btnFdpr').classList.add('active');
    $('viewTitle').innerText = isHodAdmin() ? 'All Faculty Daily Progress (FDPR)' : 'My Daily Progress (FDPR)';
    $('fdprPanel').classList.remove('hidden');
    const fdprPayload = getFdprRequestContext();
    const cached = !force && readAppTabCache('getFDPR', fdprPayload);
    if (force === true || cached === undefined) $('loading').classList.remove('hidden');
    try {
        const response = await fetchTabResponse('getFDPR', fdprPayload, force === true);
        const rows = response && typeof response === 'object' && !Array.isArray(response)
            ? (response.dpr || response.fdpr || response.data || [])
            : response;
        fdprData = normalizeListResponse(rows).filter(r => r && typeof r === 'object').map(r => {
            const keys = Object.keys(r);
            const read = names => {
                for (let i = 0; i < names.length; i++) {
                    const wanted = names[i].toLowerCase().replace(/[^a-z0-9]/g, '');
                    const key = keys.find(candidate => candidate.toLowerCase().replace(/[^a-z0-9]/g, '') === wanted);
                    const value = key === undefined ? '' : r[key];
                    if (value !== '' && value !== null && value !== undefined) return String(value).trim();
                }
                return '';
            };
            const facultyName = read(['faculty', 'facultyName', 'teacherName', 'instructor', 'name']);
            const facultyEmail = read(['email', 'facultyEmail', 'teacherEmail']);
            const facultyId = read(['facultyId', 'loginId', 'teacherId', 'employeeId']);
            return Object.assign({}, r, {
                date: read(['date', 'createdAt', 'timestamp', 'reportDate']),
                faculty: facultyName || facultyEmail || facultyId,
                email: facultyEmail || facultyId || facultyName,
                sub: read(['sub', 'subjectCode', 'subject', 'code', 'courseCode']),
                subName: read(['subName', 'subjectName', 'courseName']),
                time: read(['time', 'lecture', 'period', 'room', 'lectureTime']),
                topics: read(['topics', 'topic', 'description', 'topicsCovered', 'content'])
            });
        });
        const facSel = $('fdpr-fac'), subSel = $('fdpr-sub'), prevFac = facSel.value, prevSub = subSel.value;
        facSel.innerHTML = ''; subSel.innerHTML = '';
        facSel.appendChild(new Option('All Faculty', '')); subSel.appendChild(new Option('All Subjects', ''));
        const facSeen = {}, subSeen = {};
        fdprData.forEach(r => {
            const email = String(r.email || '').trim(), subject = String(r.sub || '').trim();
            if (email && !facSeen[email]) { facSeen[email] = 1; facSel.appendChild(new Option(r.faculty || email, email)); }
            if (subject && !subSeen[subject]) { subSeen[subject] = 1; subSel.appendChild(new Option(subject + (r.subName ? ' - ' + r.subName : ''), subject)); }
        });
        if (facSeen[prevFac]) facSel.value = prevFac;
        if (subSeen[prevSub]) subSel.value = prevSub;
        renderFdpr();
    } catch (e) { showError('Could not load FDPR: ' + e.message); }
    finally { $('loading').classList.add('hidden'); }
}

function renderFdpr() {
    fdprData = normalizeListResponse(fdprData).filter(r => r && typeof r === 'object');
    const fac = $('fdpr-fac').value, sub = $('fdpr-sub').value, q = $('fdpr-search').value.trim().toLowerCase();
    const rows = fdprData.filter(r => (!fac || r.email === fac) && (!sub || r.sub === sub) &&
        (!q || [r.topics, r.time, r.faculty].map(value => String(value || '')).join(' ').toLowerCase().indexOf(q) >= 0));
    const body = $('fdprBody');
    body.innerHTML = rows.map(r => '<tr>' + cell(r.date || '', 'whitespace-nowrap') + cell(r.faculty || r.email || '', 'font-semibold text-gray-700') +
        cell((r.sub || '') + (r.subName ? ' - ' + r.subName : ''), 'font-bold text-green-600') + cell(r.time || '', 'text-xs') + cell(r.topics || '') + '</tr>').join('');
    if (!rows.length) body.innerHTML = '<tr><td class="p-3 text-gray-400 italic" colspan="5">No progress reports found.</td></tr>';
    $('fdprCount').innerText = rows.length + ' report(s) shown' + (fdprData.length >= 1000 ? ' (latest 1000)' : '');
}

function facultyPerformanceSubjectKey(subject) {
    if (!subject || typeof subject !== 'object') return '';
    const code = subjectField(subject, ['subjectCode', 'code', 'subCode']);
    const semester = subjectField(subject, ['semester', 'sem']);
    return code.toUpperCase().replace(/[^A-Z0-9]/g, '') + '|' + normalizeSem(semester);
}

function facultyPerformanceSelectedSubject() {
    const selectedValue = $('facultyPerformanceSubject').value;
    if (selectedValue === '') return null;
    const index = Number(selectedValue);
    return Number.isInteger(index) ? facultyPerformanceSubjects[index] || null : null;
}

function facultyPerformanceEscapeHtml(value) {
    return String(value === null || value === undefined ? '' : value)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function facultyPerformanceNotify(title, message, variant) {
    if (typeof window.showToast !== 'function') return;
    window.showToast({
        title: title,
        badge: variant === 'success' ? 'SUCCESS' : 'ERROR',
        message: message,
        variant: variant
    }, undefined, variant);
}

function facultyPerformanceLabIndex(header) {
    const key = String(header || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const match = key.match(/^(?:lab(?:marks?|experiment|exp)?|experiment|practical(?:marks?)?|l)(\d+)/);
    return match ? Number(match[1]) : 0;
}

function facultyPerformanceColumnKind(header) {
    const key = String(header || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (key === 'att' || key.indexOf('attendance') === 0 || key.indexOf('attpct') === 0) return 'attendance';
    if (/^(?:mst|mid|midterm)[12]/.test(key)) return 'mst';
    if (/^(?:assignment|assign|a)\d/.test(key)) return 'assignment';
    if (/^(?:quiz|q)\d/.test(key)) return 'quiz';
    if (facultyPerformanceLabIndex(header)) return 'lab';
    return 'other';
}

function facultyPerformanceColumnHint(header) {
    const key = String(header || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const kind = facultyPerformanceColumnKind(header);
    if (kind === 'attendance') return '0-100%';
    if (kind === 'mst') return /(?:1)(?:marks?|score)?$/.test(key) || /(?:mst|mid|midterm)1/.test(key)
        ? '0-20' : '0-30';
    if (kind === 'assignment') return '0-5';
    if (kind === 'quiz') return '0-20';
    if (kind === 'lab') return '0-10';
    return 'Min 0; max not set';
}

function facultyPerformanceValue(row, rowIndex, header) {
    const edits = facultyPerformanceEdits[rowIndex];
    return edits && Object.prototype.hasOwnProperty.call(edits, header)
        ? edits[header] : subjectField(row, [header]);
}

function facultyPerformanceCountEdits() {
    return Object.keys(facultyPerformanceEdits).reduce((count, rowIndex) =>
        count + Object.keys(facultyPerformanceEdits[rowIndex] || {}).length, 0);
}

function facultyPerformanceSetLoading(loading) {
    $('facultyPerformanceLoading').classList.toggle('hidden', !loading);
    $('facultyPerformanceTableWrap').setAttribute('aria-busy', String(Boolean(loading)));
}

function facultyPerformanceHasUnsavedChanges() {
    return facultyPerformanceCountEdits() > 0;
}

function facultyPerformanceClearEdits() {
    facultyPerformanceEdits = Object.create(null);
    facultyPerformanceUpdateSaveButton();
}

function facultyPerformanceVisibleColumns() {
    const mode = facultyPerformanceColumnMode;
    const hideEmptyLabs = $('facultyPerformanceHideEmptyLabs').checked;
    return facultyPerformanceEditableColumns.filter(header => {
        const kind = facultyPerformanceColumnKind(header);
        if (mode === 'core' && kind !== 'attendance' && kind !== 'mst') return false;
        if (mode === 'assignment-quiz' && kind !== 'assignment' && kind !== 'quiz') return false;
        if (mode === 'labs' && (kind !== 'lab' || facultyPerformanceLabIndex(header) < 1)) return false;
        if (hideEmptyLabs && kind === 'lab' && facultyPerformanceRows.every((row, rowIndex) =>
            !String(facultyPerformanceValue(row, rowIndex, header) || '').trim())) return false;
        return true;
    });
}

function facultyPerformanceFilteredRows() {
    const query = $('facultyPerformanceSearch').value.trim().toLowerCase();
    const pendingOnly = $('facultyPerformancePendingOnly').checked;
    return facultyPerformanceRows.map((row, index) => ({ row: row, index: index }))
        .filter(item => {
            if (query) {
                const enrollment = subjectField(item.row, ['enrollment', 'enrollmentNo', 'enrollmentNumber', 'rollNo']);
                const name = subjectField(item.row, ['studentName', 'name', 'fullName']);
                if ((enrollment + ' ' + name).toLowerCase().indexOf(query) < 0) return false;
            }
            if (pendingOnly && !facultyPerformanceEditableColumns.some(header =>
                !String(facultyPerformanceValue(item.row, item.index, header) || '').trim())) return false;
            return true;
        });
}

function facultyPerformanceUpdatePagination(filteredCount, pageCount, pageSize) {
    const start = filteredCount ? (facultyPerformancePage - 1) * pageSize + 1 : 0;
    const end = Math.min(facultyPerformancePage * pageSize, filteredCount);
    const matchLabel = filteredCount === facultyPerformanceRows.length
        ? filteredCount + ' students'
        : filteredCount + ' matching / ' + facultyPerformanceRows.length + ' students';
    $('facultyPerformancePageInfo').innerText = 'Showing ' + start + '-' + end + ' of ' +
        matchLabel + ' · Page ' + facultyPerformancePage + ' of ' + pageCount;
    $('facultyPerformancePrev').disabled = facultyPerformancePage <= 1;
    $('facultyPerformanceNext').disabled = facultyPerformancePage >= pageCount;
}

function renderFacultyPerformanceTable() {
    const columns = facultyPerformanceVisibleColumns();
    const headers = ['Enrollment No.', 'Student Name', 'Semester'].concat(columns);
    $('facultyPerformanceHead').innerHTML = headers.map((header, index) => {
        const stickyClass = index === 0 ? ' faculty-performance-sticky-1'
            : index === 1 ? ' faculty-performance-sticky-2' : '';
        const hint = index < 3 ? '' : '<small class="faculty-performance-column-hint">' +
            facultyPerformanceEscapeHtml(facultyPerformanceColumnHint(header)) + '</small>';
        return '<th scope="col" class="p-2 whitespace-nowrap' + stickyClass + '">' +
            facultyPerformanceEscapeHtml(header) + hint + '</th>';
    }).join('');

    const filtered = facultyPerformanceFilteredRows();
    const pageSizeValue = $('facultyPerformancePageSize').value;
    const pageSize = pageSizeValue === 'all' ? Math.max(filtered.length, 1) : Number(pageSizeValue) || 20;
    const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
    facultyPerformancePage = Math.min(Math.max(1, facultyPerformancePage), pageCount);
    facultyPerformanceUpdatePagination(filtered.length, pageCount, pageSize);
    if (!filtered.length) {
        const message = facultyPerformanceRows.length
            ? 'No students match the current search or filter.'
            : 'No student records found for this subject.';
        $('facultyPerformanceBody').innerHTML = '<tr><td class="p-4 text-center text-gray-400 italic" colspan="' +
            headers.length + '">' + message + '</td></tr>';
        facultyPerformanceUpdateSaveButton();
        return;
    }

    const visibleRows = filtered.slice((facultyPerformancePage - 1) * pageSize, facultyPerformancePage * pageSize);
    $('facultyPerformanceBody').innerHTML = visibleRows.map(item => {
        const rowIndex = item.index;
        const row = item.row;
        const enrollment = subjectField(row, ['enrollment', 'enrollmentNo', 'enrollmentNumber', 'rollNo']);
        const name = subjectField(row, ['studentName', 'name', 'fullName']);
        const semester = subjectField(row, ['semester', 'sem']);
        const identityCells = [enrollment, name, semester].map((value, index) => {
            const stickyClass = index === 0 ? ' faculty-performance-sticky-1'
                : index === 1 ? ' faculty-performance-sticky-2' : '';
            return '<td class="p-2 whitespace-nowrap' + stickyClass + '" title="' +
                facultyPerformanceEscapeHtml(value || '') + '">' +
                facultyPerformanceEscapeHtml(value || '-') + '</td>';
        }).join('');
        const valueCells = columns.map(header => {
            const original = subjectField(row, [header]);
            const value = facultyPerformanceValue(row, rowIndex, header);
            const escaped = facultyPerformanceEscapeHtml(value);
            const hint = facultyPerformanceColumnHint(header);
            return '<td class="p-2"><input type="text" inputmode="decimal" class="faculty-performance-input tabular-nums" ' +
                'aria-label="' + facultyPerformanceEscapeHtml(enrollment + ' ' + header) + '" ' +
                'title="Expected range: ' + facultyPerformanceEscapeHtml(hint) + '" ' +
                'placeholder="' + facultyPerformanceEscapeHtml(hint) + '" ' +
                'data-performance-input="true" data-row-index="' + rowIndex + '" ' +
                'data-header-name="' + facultyPerformanceEscapeHtml(header) + '" ' +
                'data-original="' + facultyPerformanceEscapeHtml(original) + '" value="' + escaped + '"></td>';
        }).join('');
        return '<tr>' + identityCells + valueCells + '</tr>';
    }).join('');
    facultyPerformanceUpdateSaveButton();
}

async function loadFacultyPerformanceRows() {
    const subject = facultyPerformanceSelectedSubject();
    if (!subject) {
        facultyPerformanceSetLoading(false);
        facultyPerformanceRows = [];
        facultyPerformanceEditableColumns = [];
        $('facultyPerformanceInfo').innerText = 'Select an assigned subject to view student performance.';
        $('facultyPerformanceHead').innerHTML = '';
        $('facultyPerformanceBody').innerHTML = '';
        facultyPerformancePage = 1;
        facultyPerformanceUpdatePagination(0, 1, 20);
        setMsg('facultyPerformanceStatus', '', '');
        facultyPerformanceUpdateSaveButton();
        return false;
    }
    const requestId = ++facultyPerformanceRequestId;
    const subjectCode = subjectField(subject, ['subjectCode', 'code', 'subCode']);
    const semester = subjectField(subject, ['semester', 'sem']);
    facultyPerformanceSelectedKey = facultyPerformanceSubjectKey(subject);
    $('facultyPerformanceInfo').innerText = subjectCode + ' - ' +
        subjectField(subject, ['subjectName', 'name']) +
        (semester ? '  |  Semester ' + semester : '');
    setMsg('facultyPerformanceStatus', 'Loading student performance...', '');
    facultyPerformanceSetLoading(true);
    try {
        const response = assertMutationSucceeded(await apiCall('getFacultyPerformanceSheet', {
            facultyEmail: String(currentUser.email || '').trim(),
            subjectCode: subjectCode,
            semester: semester
        }));
        if (requestId !== facultyPerformanceRequestId ||
            $('facultyPerformancePanel').classList.contains('hidden')) return false;
        facultyPerformanceRows = Array.isArray(response.rows) ? response.rows : [];
        facultyPerformanceEditableColumns = Array.isArray(response.editableColumns)
            ? response.editableColumns : [];
        renderFacultyPerformanceTable();
        setMsg('facultyPerformanceStatus',
            facultyPerformanceRows.length + ' student record(s) loaded.', '');
        facultyPerformanceUpdateSaveButton();
        return true;
    } catch (error) {
        if (requestId === facultyPerformanceRequestId &&
            !$('facultyPerformancePanel').classList.contains('hidden')) {
            facultyPerformanceRows = [];
            facultyPerformanceEditableColumns = [];
            $('facultyPerformanceHead').innerHTML = '';
            $('facultyPerformanceBody').innerHTML =
                '<tr><td class="p-4 text-center text-red-600" colspan="3">' +
                facultyPerformanceEscapeHtml(error.message) + '</td></tr>';
            facultyPerformanceUpdatePagination(0, 1, 20);
            setMsg('facultyPerformanceStatus', 'Could not load student performance.', 'err');
            facultyPerformanceNotify('Could not load performance', error.message, 'error');
        }
        return false;
    } finally {
        if (requestId === facultyPerformanceRequestId) facultyPerformanceSetLoading(false);
    }
}

async function showFacultyPerformance() {
    if (isHodAdmin()) return showStaffProfiles(false);
    if (facultyPerformanceSaving) return;
    if (facultyPerformanceHasUnsavedChanges()) {
        if (!window.confirm('Reloading Student Performance will discard unsaved changes. Continue?')) return;
        facultyPerformanceClearEdits();
    }
    const previousSubject = facultyPerformanceSelectedSubject();
    const previousKey = facultyPerformanceSubjectKey(previousSubject) || facultyPerformanceSelectedKey;
    hideAllViews();
    $('btnFacultyPerformance').classList.add('active');
    $('viewTitle').innerText = 'Student Performance Entry';
    $('facultyPerformancePanel').classList.remove('hidden');
    const requestId = ++facultyPerformanceRequestId;
    facultyPerformanceSubjects = [];
    facultyPerformanceRows = [];
    facultyPerformanceEditableColumns = [];
    $('facultyPerformanceSubject').disabled = true;
    $('facultyPerformanceSubject').innerHTML = '<option value="">Loading assigned subjects...</option>';
    $('facultyPerformanceHead').innerHTML = '';
    $('facultyPerformanceBody').innerHTML = '';
    setMsg('facultyPerformanceStatus', 'Loading assigned subjects...', '');
    facultyPerformanceSetLoading(true);
    try {
        const response = assertMutationSucceeded(await apiCall('getFacultyPerformanceSheet', {
            facultyEmail: String(currentUser.email || '').trim()
        }));
        if (requestId !== facultyPerformanceRequestId ||
            $('facultyPerformancePanel').classList.contains('hidden')) return;
        facultyPerformanceSubjects = Array.isArray(response.subjects) ? response.subjects : [];
        const select = $('facultyPerformanceSubject');
        select.innerHTML = '';
        facultyPerformanceSubjects.forEach((subject, index) => {
            const code = subjectField(subject, ['subjectCode', 'code', 'subCode']);
            const name = subjectField(subject, ['subjectName', 'name']) || code;
            const semester = subjectField(subject, ['semester', 'sem']);
            const label = code + ' - ' + name + (semester ? ' (Semester ' + semester + ')' : '');
            select.appendChild(new Option(label, String(index)));
        });
        if (!facultyPerformanceSubjects.length) {
            select.appendChild(new Option('No assigned subjects available', ''));
            facultyPerformanceSelectedKey = '';
            facultyPerformanceRows = [];
            facultyPerformanceEditableColumns = [];
            $('facultyPerformanceInfo').innerText = '';
            $('facultyPerformanceBody').innerHTML =
                '<tr><td class="p-4 text-center text-gray-400 italic" colspan="3">No assigned subjects were found.</td></tr>';
            facultyPerformancePage = 1;
            facultyPerformanceUpdatePagination(0, 1, 20);
            facultyPerformanceUpdateSaveButton();
            setMsg('facultyPerformanceStatus', 'No assigned subjects available.', '');
            return;
        }
        const selectedIndex = facultyPerformanceSubjects.findIndex(subject =>
            facultyPerformanceSubjectKey(subject) === previousKey);
        select.value = String(selectedIndex >= 0 ? selectedIndex : 0);
        facultyPerformanceSelectedKey = facultyPerformanceSubjectKey(facultyPerformanceSelectedSubject());
        select.disabled = false;
        await loadFacultyPerformanceRows();
    } catch (error) {
        if (requestId === facultyPerformanceRequestId &&
            !$('facultyPerformancePanel').classList.contains('hidden')) {
            $('facultyPerformanceBody').innerHTML =
                '<tr><td class="p-4 text-center text-red-600" colspan="3">' +
                facultyPerformanceEscapeHtml(error.message) + '</td></tr>';
            facultyPerformanceUpdatePagination(0, 1, 20);
            setMsg('facultyPerformanceStatus', 'Could not load assigned subjects.', 'err');
            facultyPerformanceNotify('Could not load assigned subjects', error.message, 'error');
        }
    } finally {
        if (requestId === facultyPerformanceRequestId) $('facultyPerformanceSubject').disabled = false;
        if (requestId === facultyPerformanceRequestId) facultyPerformanceSetLoading(false);
    }
}

function refreshFacultyPerformance() {
    return showFacultyPerformance(true);
}

function facultyPerformanceUpdateSaveButton() {
    const editCount = facultyPerformanceCountEdits();
    const button = $('facultyPerformanceSave');
    const badge = $('facultyPerformanceUnsavedBadge');
    if (badge) {
        badge.textContent = editCount + ' unsaved';
        badge.classList.toggle('hidden', editCount === 0);
    }
    if (button) button.disabled = facultyPerformanceSaving || editCount === 0;
}

async function saveFacultyPerformance() {
    if (facultyPerformanceSaving) return;
    const subject = facultyPerformanceSelectedSubject();
    if (!subject || !facultyPerformanceHasUnsavedChanges()) {
        setMsg('facultyPerformanceStatus', 'There are no changes to save.', '');
        return;
    }
    const rows = Object.keys(facultyPerformanceEdits).map(index => {
        const source = facultyPerformanceRows[Number(index)] || {};
        return {
            enrollment: subjectField(source, ['enrollment', 'enrollmentNo', 'enrollmentNumber', 'rollNo']),
            studentName: subjectField(source, ['studentName', 'name', 'fullName']),
            semester: subjectField(source, ['semester', 'sem']) || subjectField(subject, ['semester', 'sem']),
            subjectCode: subjectField(subject, ['subjectCode', 'code', 'subCode']),
            values: Object.assign({}, facultyPerformanceEdits[index])
        };
    });
    const selector = $('facultyPerformanceSubject');
    facultyPerformanceSaving = true;
    selector.disabled = true;
    facultyPerformanceUpdateSaveButton();
    setMsg('facultyPerformanceStatus', 'Saving changes...', '');
    try {
        const response = assertMutationSucceeded(await apiCall('saveFacultyPerformanceSheet', {
            facultyEmail: String(currentUser.email || '').trim(),
            subjectCode: subjectField(subject, ['subjectCode', 'code', 'subCode']),
            semester: subjectField(subject, ['semester', 'sem']),
            rows: rows
        }));
        facultyPerformanceClearEdits();
        facultyPerformanceNotify('Performance saved',
            (response.savedRows || rows.length) + ' student record(s) saved.', 'success');
        await loadFacultyPerformanceRows();
    } catch (error) {
        setMsg('facultyPerformanceStatus', 'Could not save changes: ' + error.message, 'err');
        facultyPerformanceNotify('Could not save performance', error.message, 'error');
    } finally {
        facultyPerformanceSaving = false;
        selector.disabled = false;
        facultyPerformanceUpdateSaveButton();
    }
}

$('facultyPerformanceSubject').addEventListener('change', () => {
    const nextKey = facultyPerformanceSubjectKey(facultyPerformanceSelectedSubject());
    if (facultyPerformanceHasUnsavedChanges() && nextKey !== facultyPerformanceSelectedKey) {
        if (!window.confirm('Switching subjects will discard unsaved changes. Continue?')) {
            const previousIndex = facultyPerformanceSubjects.findIndex(subject =>
                facultyPerformanceSubjectKey(subject) === facultyPerformanceSelectedKey);
            if (previousIndex >= 0) $('facultyPerformanceSubject').value = String(previousIndex);
            return;
        }
        facultyPerformanceClearEdits();
    }
    loadFacultyPerformanceRows();
});
$('facultyPerformanceColumnModes').addEventListener('click', event => {
    const button = event.target.closest('button[data-column-mode]');
    if (!button) return;
    facultyPerformanceColumnMode = button.dataset.columnMode;
    $('facultyPerformanceColumnModes').querySelectorAll('button[data-column-mode]').forEach(item => {
        const active = item === button;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-pressed', String(active));
    });
    facultyPerformancePage = 1;
    renderFacultyPerformanceTable();
});
$('facultyPerformanceHideEmptyLabs').addEventListener('change', () => {
    facultyPerformancePage = 1;
    renderFacultyPerformanceTable();
});
$('facultyPerformanceSearch').addEventListener('input', () => {
    facultyPerformancePage = 1;
    renderFacultyPerformanceTable();
});
$('facultyPerformancePendingOnly').addEventListener('change', () => {
    facultyPerformancePage = 1;
    renderFacultyPerformanceTable();
});
$('facultyPerformancePageSize').addEventListener('change', () => {
    facultyPerformancePage = 1;
    renderFacultyPerformanceTable();
});
$('facultyPerformancePrev').addEventListener('click', () => {
    facultyPerformancePage = Math.max(1, facultyPerformancePage - 1);
    renderFacultyPerformanceTable();
});
$('facultyPerformanceNext').addEventListener('click', () => {
    facultyPerformancePage++;
    renderFacultyPerformanceTable();
});
$('facultyPerformanceBody').addEventListener('input', event => {
    const input = event.target.closest('[data-performance-input]');
    if (!input) return;
    const rowIndex = input.dataset.rowIndex;
    const header = input.dataset.headerName;
    const edits = facultyPerformanceEdits[rowIndex] || (facultyPerformanceEdits[rowIndex] = {});
    if (input.value === input.dataset.original) {
        delete edits[header];
        if (!Object.keys(edits).length) delete facultyPerformanceEdits[rowIndex];
    } else {
        edits[header] = input.value;
    }
    facultyPerformanceUpdateSaveButton();
});
$('facultyPerformanceBody').addEventListener('change', () => {
    if (!$('facultyPerformancePendingOnly').checked) return;
    const active = document.activeElement;
    const rowIndex = active && active.dataset && active.dataset.rowIndex;
    const header = active && active.dataset && active.dataset.headerName;
    renderFacultyPerformanceTable();
    if (rowIndex === undefined || header === undefined) return;
    const inputs = Array.from($('facultyPerformanceBody').querySelectorAll('[data-performance-input]'));
    const next = inputs.find(input =>
        input.dataset.rowIndex === rowIndex && input.dataset.headerName === header) ||
        inputs.find(input => input.dataset.headerName === header) || inputs[0];
    if (next) next.focus({ preventScroll: true });
});

/* ============================== STUDENT ============================= */
function studentMetricValue(sources, names) {
    for (let s = 0; s < sources.length; s++) {
        const source = sources[s];
        if (!source || typeof source !== 'object' || Array.isArray(source)) continue;
        const keys = Object.keys(source);
        for (let i = 0; i < names.length; i++) {
            const normalizedName = names[i].toLowerCase().replace(/[^a-z0-9]/g, '');
            const matches = keys.filter(candidate => candidate.toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedName);
            for (let j = 0; j < matches.length; j++) {
                const value = source[matches[j]];
                if (value !== null && value !== undefined && typeof value !== 'object') {
                    const text = String(value).trim();
                    if (text && !/^(undefined|null)$/i.test(text)) return value;
                }
            }
        }
    }
    return '';
}

function renderStudentSummary(d, response, attendanceRows) {
    attendanceRows = Array.isArray(attendanceRows) ? attendanceRows : [];
    const responseStudent = response && response.student && typeof response.student === 'object'
        ? response.student
        : response && response.data && response.data.student && typeof response.data.student === 'object'
            ? response.data.student
            : {};
    const summaryAttendance = attendanceRows.find(row =>
        !subjectField(row, ['subjectCode', 'code', 'subCode', 'Sub_Code', 'subject']));
    const performanceSources = [
        d.performance,
        responseStudent.performance,
        responseStudent.marks,
        response && response.performance,
        response && response.marks,
        response && response.data && response.data.performance,
        response && response.data && response.data.marks
    ].reduce((rows, value) => rows.concat(Array.isArray(value) ? value : []), []);
    const recordSources = [
        d.details,
        responseStudent.details,
        response && response.details,
        response && response.data && response.data.details,
        d,
        responseStudent,
        response && response.data && response.data.student,
        response && response.data,
        response
    ];
    const overallAttendance = studentMetricValue(
        recordSources.concat(summaryAttendance ? [summaryAttendance] : []),
        ['attendance', 'attendancePercent', 'attendancePercentage', 'Att']
    );
    const sources = [
        d.details,
        responseStudent.details,
        response && response.details,
        response && response.data && response.data.details,
        d,
        responseStudent,
        response && response.data && response.data.attendance,
        response && response.attendance,
        response
    ].concat(summaryAttendance ? [summaryAttendance] : [], attendanceRows, performanceSources);
    const semester = studentMetricValue(sources, ['Semester', 'sem', 'Sem']);
    const daysPresent = studentMetricValue(sources, ['daysPresent', 'presentDays', 'days']);
    const sgpa = studentMetricValue(sources, ['currentSGPA', 'currentSemesterSGPA', 'SGPA']);
    const cgpa = studentMetricValue(sources, ['CGPA']);
    $('sSem').innerText = semester === '' ? '-' : semester;
    $('sAtt').innerText = overallAttendance === '' ? '-' : String(overallAttendance) + (/^\s*\d+(?:\.\d+)?\s*$/.test(String(overallAttendance)) ? '%' : '');
    $('sDays').innerText = daysPresent === '' ? '-' : daysPresent;
    $('sSgpa').innerText = sgpa === '' ? '-' : sgpa;
    $('sCgpa').innerText = cgpa === '' ? '-' : cgpa;
    if (semester !== '') {
        $('profileSem').innerText = 'Semester ' + semester;
        $('profileSem').classList.remove('hidden');
    }
}

let activePerformanceSubject = 'all';
let renderActivePerformancePanel = function () {};

function isInternshipOrProject(entry) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
    const code = String(subjectField(entry, [
        'subjectCode', 'code', 'subCode', 'Sub_Code', 'courseCode', 'courseId', 'id'
    ]) || '').trim();
    const title = String(subjectField(entry, [
        'subjectName', 'subName', 'name', 'courseName', 'subjectTitle', 'title', 'subject',
        'requirementLabel', 'requirementType', 'projectTitle', 'type'
    ]) || '').trim();
    const type = String(subjectField(entry, ['type', 'category']) || '').trim();
    const identity = (code + ' ' + title + ' ' + type).trim().toLowerCase();
    const searchableIdentity = identity.replace(/[_-]+/g, ' ');
    const normalizedCode = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    return normalizedCode === 'AD607' || normalizedCode === 'AD706' ||
        /\bad[\s-]*607\b|\bad[\s-]*706\b/.test(identity) ||
        /\b(?:internship|industrial\s+training|training|major\s+project|minor\s+project)\b/.test(searchableIdentity) ||
        /\bproject\s*-\s*/.test(identity) ||
        /\bproject\s+i{1,2}\b/.test(searchableIdentity);
}

function studentPerformanceSubjectCode(entry) {
    return String(subjectField(entry, [
        'subjectCode', 'code', 'subCode', 'Sub_Code', 'courseCode', 'courseId', 'id'
    ]) || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function studentPerformanceSubjectVisible(entry) {
    if (normalizeAppRole(currentUser && currentUser.role) !== 'STUDENT') return true;
    if (isInternshipOrProject(entry)) return false;
    if (normalizeSem(studentAnnouncementSemesterValue()) !== '7') return true;
    return ['AD701', 'AD702B', 'AD703A'].indexOf(studentPerformanceSubjectCode(entry)) >= 0;
}

function studentPerformanceSubjects(entries) {
    const subjects = normalizeListResponse(entries)
        .filter(entry => entry && typeof entry === 'object' && !Array.isArray(entry))
        .filter(studentPerformanceSubjectVisible);
    if (normalizeAppRole(currentUser && currentUser.role) !== 'STUDENT' ||
        normalizeSem(studentAnnouncementSemesterValue()) !== '7') return subjects;

    const seen = Object.create(null);
    return subjects.filter(entry => {
        const code = studentPerformanceSubjectCode(entry);
        if (!code || seen[code]) return false;
        seen[code] = true;
        return true;
    });
}

function studentInternshipProjectTypeSlot(entry) {
    const type = String(subjectField(entry, [
        'type', 'category', 'requirementType', 'subjectType'
    ]) || '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
    if (type === 'internship') return 'internship';
    if (/^(?:minor |major )?project$/.test(type)) return 'project';
    const code = studentPerformanceSubjectCode(entry);
    if (code === 'AD607') return 'internship';
    if (code === 'AD706') return 'project';
    const title = String(subjectField(entry, [
        'projectTitle', 'subjectName', 'subName', 'name', 'courseName', 'subjectTitle',
        'title', 'requirementLabel', 'requirementType'
    ]) || '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
    if (/\binternship\b|\bindustrial training\b|\btraining\b/.test(title)) return 'internship';
    return /\bproject\b/.test(title) ? 'project' : '';
}

function studentInternshipProjectRecords(performance, examResponse, semester) {
    const targetSemester = normalizeSem(semester || studentAnnouncementSemesterValue());
    const details = studentData && studentData.details || {};
    const enrollment = String(details.enrollment || details.Enrollment ||
        currentUser.enrollment || currentUser.enrollmentNo || '').toString().trim().toUpperCase();
    const recordsByKey = Object.create(null);
    const records = [];
    const append = source => {
        if (!source || typeof source !== 'object' || Array.isArray(source) ||
            !isInternshipOrProject(source)) return;
        const rowSemester = normalizeSem(subjectField(source, ['semester', 'sem']));
        if (targetSemester && rowSemester && rowSemester !== targetSemester) return;
        const rowEnrollment = String(subjectField(source, [
            'enrollment', 'enrollmentNo', 'enrollmentNumber', 'studentId', 'studentEnrollment'
        ])).toString().trim().toUpperCase();
        if (enrollment && rowEnrollment !== enrollment) return;
        const title = String(subjectField(source, [
            'projectTitle', 'subjectName', 'subName', 'name', 'courseName', 'subjectTitle',
            'title', 'requirementLabel', 'requirementType', 'subject', 'type'
        ]) || '').trim();
        const category = studentInternshipProjectTypeSlot(source);
        if (!category) return;
        const code = studentPerformanceSubjectCode(source);
        const identity = rowEnrollment || enrollment;
        const key = identity
            ? category + '|' + (rowSemester || targetSemester) + '|' + identity
            : code || 'TITLE-' + title.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!key) return;
        const existingRecord = recordsByKey[key];
        if (!existingRecord) {
            const record = Object.assign({}, source);
            if (!rowSemester && targetSemester) record.semester = targetSemester;
            recordsByKey[key] = record;
            records.push(record);
            return;
        }
        Object.keys(source).forEach(field => {
            const value = source[field];
            if (value !== null && value !== undefined && String(value).trim() !== '') {
                existingRecord[field] = value;
            }
        });
    };

    normalizeListResponse(performance).forEach(append);
    normalizeListResponse(examResponse && examResponse.records).forEach(append);
    normalizeListResponse(examResponse && examResponse.requirements).forEach(append);
    normalizeListResponse(examResponse && examResponse.mentorRows).forEach(append);
    return records;
}

function mentorInternshipProjectResponseMessage(response, fallback) {
    if (!response || typeof response !== 'object') return fallback;
    const error = response.error;
    const nestedMessage = error && typeof error === 'object'
        ? error.message || error.error || error.reason || error.details : '';
    const message = (typeof error === 'string' ? error : nestedMessage) ||
        response.serverError || response.message || response.reason || response.details;
    return String(message || fallback);
}

function studentInternshipProjectStatus(record) {
    const explicit = subjectField(record, [
        'status', 'stage', 'currentStage', 'evaluationStatus', 'submissionStatus', 'reviewStatus'
    ]);
    if (explicit) return explicit;
    const completed = subjectField(record, [
        'completed', 'isCompleted', 'done', 'internshipDone', 'majorProjectDone'
    ]);
    if (completed) return examBool(completed) ? 'Completed' : 'Pending';
    if (examBool(subjectField(record, ['hodForwarded']))) return 'Forwarded by HOD';
    if (examBool(subjectField(record, ['mentorLocked']))) return 'Forwarded to HOD';
    if (examBool(subjectField(record, ['facultyForwarded']))) return 'Forwarded';
    return '-';
}

function renderStudentInternshipProjectCards(records) {
    if (!records.length) {
        return '<p class="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">No internship or project records found for this semester.</p>';
    }
    const orderedRecords = records.slice().sort((left, right) => {
        const leftOrder = studentInternshipProjectTypeSlot(left) === 'project' ? 0 : 1;
        const rightOrder = studentInternshipProjectTypeSlot(right) === 'project' ? 0 : 1;
        return leftOrder - rightOrder;
    });
    return '<div class="grid grid-cols-1 gap-4">' + orderedRecords.map(record => {
        const code = subjectField(record, [
            'subjectCode', 'code', 'subCode', 'Sub_Code', 'courseCode', 'courseId'
        ]) || '-';
        const title = subjectField(record, [
            'projectTitle',
            'subjectName', 'subName', 'name', 'courseName', 'subjectTitle', 'title',
            'requirementLabel', 'requirementType'
        ]) || '-';
        const type = String(subjectField(record, ['type', 'category']) || title).toLowerCase();
        const isInternship = /internship|industrial training|training/.test(type);
        const semester = normalizeSem(subjectField(record, ['semester', 'sem'])) || '-';
        const score = subjectField(record, [
            'score', 'marks', 'marksObtained', 'totalMarks', 'projectScore',
            'projectMarks', 'internshipScore', 'internshipMarks', 'grade', 'evaluation'
        ]) || '-';
        const maxScore = subjectField(record, ['maxScore', 'maximumScore', 'maxMarks']);
        const notes = subjectField(record, [
            'evaluationNotes', 'evaluationNote', 'notes', 'remark', 'remarks', 'feedback', 'comments'
        ]) || '-';
        const internshipGuide = subjectField(record, [
            'internshipGuide', 'internshipGuideName', 'internshipGuideEmail', 'guideName', 'guideEmail'
        ]);
        const projectGuide = subjectField(record, [
            'projectGuide', 'projectGuideName', 'projectGuideEmail', 'guideName', 'guideEmail'
        ]);
        const groupId = subjectField(record, ['groupId']);
        const leader = subjectField(record, ['groupLeaderName']) ||
            subjectField(record, ['groupLeader']) || '';
        const groupMembers = Array.isArray(record.groupMembers) ? record.groupMembers : [];
        const status = studentInternshipProjectStatus(record);
        const statusTone = /complete|verified|approved/i.test(status) ? 'is-complete'
            : /forward|submitted|review/i.test(status) ? 'is-progress'
                : /pending|not started/i.test(status) ? 'is-pending' : 'is-neutral';
        const groupMemberChips = groupMembers.map(member => {
            const name = String(member.name || member.enrollment || '').trim();
            return name ? '<span class="student-internship-project-member-chip" title="' +
                esc(name) + '">' + esc(name) + '</span>' : '';
        }).filter(Boolean).join('');
        const groupDetails = isInternship ? (
            '<div class="student-internship-project-field rounded-lg bg-slate-50 p-3"><dt class="text-xs font-semibold text-slate-500">Internship Guide</dt>' +
                '<dd class="mt-1 break-words text-sm font-bold text-slate-800">' +
                    esc(internshipGuide || '-') + '</dd></div>'
        ) : (
            '<div class="student-internship-project-field rounded-lg bg-slate-50 p-3"><dt class="text-xs font-semibold text-slate-500">Group ID</dt>' +
                '<dd class="mt-1 break-words text-sm font-bold text-slate-800">' + esc(groupId || '-') + '</dd></div>' +
            '<div class="student-internship-project-field rounded-lg bg-slate-50 p-3"><dt class="text-xs font-semibold text-slate-500">Group Leader</dt>' +
                '<dd class="mt-1 flex min-w-0 flex-col items-start gap-2 text-sm font-bold text-slate-800">' +
                    (leader ? '<span class="student-internship-project-leader-pill">Leader</span>' : '') +
                    '<span class="student-internship-project-leader-name" title="' + esc(leader || '-') + '">' +
                    esc(leader || '-') + '</span></dd></div>' +
            '<div class="student-internship-project-field rounded-lg bg-slate-50 p-3"><dt class="text-xs font-semibold text-slate-500">Project Guide</dt>' +
                '<dd class="mt-1 break-words text-sm font-bold text-slate-800">' + esc(projectGuide || '-') + '</dd></div>' +
            '<div class="student-internship-project-field student-internship-project-field--members rounded-lg bg-slate-50 p-3"><dt class="text-xs font-semibold text-slate-500">Group Members</dt>' +
                '<dd class="student-internship-project-members mt-2">' +
                    (groupMemberChips || '<span class="text-sm text-slate-500">-</span>') + '</dd></div>'
        );
        return '<article class="student-internship-project-card rounded-xl border border-slate-200 bg-white p-4 shadow-sm">' +
            '<div class="flex flex-wrap items-start justify-between gap-3">' +
                '<div class="min-w-0"><p class="text-xs font-bold uppercase tracking-wide text-slate-500">' +
                    esc(code === '-' ? (isInternship ? 'Internship' : 'Project') : code) +
                    '</p><h3 class="mt-1 break-words text-base font-extrabold text-slate-900">' +
                    esc(title) + '</h3></div>' +
                '<span class="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800">Semester ' +
                    esc(semester) + '</span></div>' +
            '<dl class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">' +
                '<div class="student-internship-project-field rounded-lg bg-slate-50 p-3"><dt class="text-xs font-semibold text-slate-500">Status / Stage</dt>' +
                    '<dd class="mt-2"><span class="student-internship-project-status ' + statusTone + '">' +
                        esc(status) + '</span></dd></div>' +
                '<div class="student-internship-project-field rounded-lg bg-slate-50 p-3"><dt class="text-xs font-semibold text-slate-500">Score / Marks</dt>' +
                    '<dd class="student-internship-project-score mt-1 break-words text-sm font-bold text-slate-800">' +
                        esc(maxScore ? score + ' / ' + maxScore : score) + '</dd></div>' +
                groupDetails +
            '</dl><p class="mt-3 break-words text-sm text-slate-600"><b>Evaluation notes:</b> ' +
                esc(notes) + '</p></article>';
    }).join('') + '</div>';
}

function setStudentInternshipProjectCount(count) {
    const badge = $('studentInternshipProjectCount');
    if (!badge) return;
    badge.textContent = String(count);
    badge.removeAttribute('title');
    badge.classList.remove('hidden');
}

async function showStudentInternshipProjects(forceRefresh) {
    if (normalizeAppRole(currentUser && currentUser.role) !== 'STUDENT') {
        showError('Internship & Projects is available to student accounts only.');
        return;
    }
    const requestId = ++studentInternshipProjectsRequestId;
    const requestOwner = String(currentUser.enrollment || currentUser.enrollmentNo ||
        currentUser.loginId || currentUser.id || '').trim().toUpperCase();
    const semester = normalizeSem(studentAnnouncementSemesterValue());
    if (forceRefresh === true) studentInternshipProjectExamData = null;
    hideAllViews();
    $('btnStudentInternshipProjects').classList.add('active');
    $('viewTitle').innerText = 'Internship & Projects';
    $('studentInternshipProjectsPanel').classList.remove('hidden');
    $('studentInternshipProjectsSemester').textContent = semester
        ? 'Semester ' + semester : 'Current semester is unavailable.';
    $('studentInternshipProjectsMessage').textContent = '';
    $('studentInternshipProjectsList').innerHTML =
        '<p class="text-sm text-slate-500">Loading internship and project records...</p>';
    const refreshButton = $('studentInternshipProjectsRefresh');
    refreshButton.disabled = true;
    if (!/^\d+$/.test(semester) || Number(semester) < 1) {
        $('studentInternshipProjectsList').innerHTML =
            '<p class="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">Your semester could not be determined, so records cannot be filtered safely.</p>';
        refreshButton.disabled = false;
        setStudentInternshipProjectCount(0);
        return;
    }

    const performanceRequest = forceRefresh === true || !Array.isArray(studentData.performance) ||
        !studentData.performance.length
        ? refreshStudentPerformance(true) : Promise.resolve();
    const results = await Promise.allSettled([
        performanceRequest,
        apiCall('getExamFormData', { sem: semester }),
        apiCall('getMentorInternshipProjectSheet', { semester: semester })
    ]);
    const currentOwner = String(currentUser.enrollment || currentUser.enrollmentNo ||
        currentUser.loginId || currentUser.id || '').trim().toUpperCase();
    if (requestId !== studentInternshipProjectsRequestId || requestOwner !== currentOwner ||
        normalizeAppRole(currentUser && currentUser.role) !== 'STUDENT' ||
        semester !== normalizeSem(studentAnnouncementSemesterValue())) return;

    const errors = [];
    if (results[0].status === 'rejected') {
        errors.push('Performance records could not be refreshed: ' +
            mentorInternshipProjectResponseMessage(
                results[0].reason, 'Performance records could not be refreshed.'
            ));
    }
    const cachedData = Object.assign({}, studentInternshipProjectExamData || {});
    if (results[1].status === 'fulfilled') {
        const response = results[1].value;
        if (response && response.success === false) {
            errors.push(mentorInternshipProjectResponseMessage(response, 'Exam Form status could not be loaded.'));
        } else {
            cachedData.records = response && response.records || [];
            cachedData.requirements = response && response.requirements || [];
        }
    } else {
        errors.push('Exam Form status could not be loaded: ' +
            mentorInternshipProjectResponseMessage(
                results[1].reason, 'Exam Form status could not be loaded.'
            ));
    }
    if (results[2].status === 'fulfilled') {
        const response = results[2].value;
        if (response && response.success === false) {
            errors.push(mentorInternshipProjectResponseMessage(response, 'Guide assignments could not be loaded.'));
        } else {
            cachedData.mentorRows = normalizeListResponse(response && (response.rows || response.records));
            studentInternshipProjectBadgeOwner = studentInternshipProjectBadgeKey();
        }
    } else {
        errors.push('Guide assignments could not be loaded: ' +
            mentorInternshipProjectResponseMessage(
                results[2].reason, 'Guide assignments could not be loaded.'
            ));
    }
    studentInternshipProjectExamData = cachedData;

    const records = studentInternshipProjectRecords(
        studentData.performance, studentInternshipProjectExamData, semester
    );
    setStudentInternshipProjectCount(records.length);
    $('studentInternshipProjectsMessage').textContent = errors.join(' ');
    $('studentInternshipProjectsList').innerHTML = renderStudentInternshipProjectCards(records);
    refreshButton.disabled = false;
}

function mentorInternshipProjectRole() {
    return typeof getUserRole === 'function'
        ? getUserRole(currentUser, studentData && studentData.details)
        : normalizeAppRole(currentUser && currentUser.role);
}

function mentorInternshipProjectSubjectKind(subject) {
    const type = String(subject && (subject.type || subject.category || '') || '')
        .trim().toLowerCase().replace(/[_-]+/g, ' ');
    if (/\binternship\b|\bindustrial training\b|\btraining\b/.test(type)) return 'Internship';
    if (/\bproject\b/.test(type)) return 'Project';
    const code = String(subject && (subject.subjectCode || subject.code || subject.courseCode) || '')
        .toUpperCase().replace(/\s+/g, '');
    const name = String(subject && (subject.subjectName || subject.name || subject.title) || '')
        .toLowerCase().replace(/[_-]+/g, ' ');
    if (/^AD-?607$|^INT(?:ERN)?[-_]/.test(code) ||
        /\binternship\b|\bindustrial training\b|\btraining\b/.test(name)) return 'Internship';
    if (/^AD-?706$|^(?:MP|MPRJ|PROJ|PROJECT|MAJORPROJECT|MINORPROJECT)[-_]/.test(code) ||
        /\bproject\b/.test(name)) return 'Project';
    return '';
}

function mentorInternshipProjectSubjectNameKey(value) {
    const key = String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const match = key.match(/^(.*?)(viii|vii|vi|iv|v|iii|ii|i)$/);
    if (!match || !/(internship|project)$/.test(match[1])) return key;
    const numerals = { i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8' };
    return match[1] + numerals[match[2]];
}

function mentorInternshipProjectAssignmentMatchesRow(row, kind) {
    if (isHodAdmin()) return true;
    const rowSemester = normalizeSem(row && (row.semester || row.sem));
    const rowCode = String(row && (row.subjectCode || row.subCode || row.courseCode || row.code) || '')
        .toLowerCase().replace(/[^a-z0-9]/g, '');
    let recordName = String(row && (row.subjectName || row.courseName) || '');
    if (!rowCode && kind === 'Project' &&
        !/\b(?:minor|major)\s+project\b|\bproject\s*(?:[ivx]+|\d+)\b/i.test(recordName)) {
        recordName = '';
    }
    const rowName = mentorInternshipProjectSubjectNameKey(recordName);
    return mentorInternshipProjectAssignedSubjects.some(subject => {
        if (mentorInternshipProjectSubjectKind(subject) !== kind) return false;
        const assignedSemester = normalizeSem(subject.semester || subject.sem);
        if (rowSemester && assignedSemester && rowSemester !== assignedSemester) return false;
        const assignedCode = String(subject.subjectCode || subject.code || '')
            .toLowerCase().replace(/[^a-z0-9]/g, '');
        const assignedName = mentorInternshipProjectSubjectNameKey(subject.subjectName || subject.name);
        if (rowCode && assignedCode) {
            return rowCode === assignedCode || Boolean(rowName && assignedName && rowName === assignedName);
        }
        if (rowCode) return Boolean(rowName && assignedName && rowName === assignedName);
        if (rowName && assignedName) return rowName === assignedName;
        return true;
    });
}

function mentorInternshipProjectTabAccess() {
    if (isHodAdmin()) return { internship: true, projects: true };
    const semester = normalizeSem($('mentorInternshipProjectSemester').value);
    return {
        internship: mentorInternshipProjectAssignedSubjects.some(subject =>
            mentorInternshipProjectSubjectKind(subject) === 'Internship' &&
            (!semester || normalizeSem(subject.semester || subject.sem) === semester)
        ),
        projects: mentorInternshipProjectAssignedSubjects.some(subject =>
            mentorInternshipProjectSubjectKind(subject) === 'Project' &&
            (!semester || normalizeSem(subject.semester || subject.sem) === semester)
        )
    };
}

function mentorInternshipProjectOwnerKey() {
    return [
        mentorInternshipProjectRole(),
        currentUser && (currentUser.loginId || currentUser.enrollment || currentUser.id || currentUser.email || currentUser.name)
    ].map(value => String(value || '').trim().toLowerCase()).join('|');
}

function mentorInternshipProjectDirtyCount() {
    return Object.keys(mentorInternshipProjectEdits).reduce((count, key) =>
        count + Object.keys(mentorInternshipProjectEdits[key] || {}).length, 0);
}

function mentorInternshipProjectFacultyOptions(records) {
    const allowedRoles = ['FACULTY', 'HOD', 'ADMIN', 'MENTOR', 'CLASS MENTOR', 'HEAD OF DEPARTMENT'];
    const options = normalizeFacultyListResponse(records).filter(person => {
        const role = String(person.role || person.userRole || person.designation || '')
            .toUpperCase().replace(/[^A-Z]+/g, ' ').trim();
        if (allowedRoles.indexOf(role) < 0 || /\bSTUDENT\b|\bTRAINEE\b/.test(role)) return false;
        const identities = [
            person.name, person.email, person.loginId, person.id,
            person.enrollment, person.enrollmentNo, person.enrollmentNumber
        ];
        return !identities.some(value => /^0131[A-Z0-9]{6,}$/i.test(String(value || '').trim()));
    });
    const unique = [];
    options.forEach(person => {
        const name = String(person.name || '').trim();
        const email = String(person.email || '').trim();
        const nameKey = name.toLowerCase();
        const emailKey = email.toLowerCase();
        const duplicate = unique.find(existing =>
            (emailKey && String(existing.email || '').trim().toLowerCase() === emailKey) ||
            (nameKey && String(existing.name || '').trim().toLowerCase() === nameKey)
        );
        if (!duplicate) unique.push(person);
    });
    unique.sort((left, right) => {
        const a = String(left.name || left.email || '').toLowerCase();
        const b = String(right.name || right.email || '').toLowerCase();
        return a < b ? -1 : a > b ? 1 : 0;
    });
    return unique;
}

function mentorInternshipProjectGuideValue(row, kind) {
    return String(row[kind + 'GuideEmail'] || row[kind + 'GuideLoginId'] || row[kind + 'Guide'] ||
        (row.type === (kind === 'internship' ? 'Internship' : 'Project') ? row.guideEmail || row.guideName : '') || '');
}

function mentorInternshipProjectPendingValue(row, field, fallback) {
    const edits = mentorInternshipProjectEdits[row.key] || {};
    return Object.prototype.hasOwnProperty.call(edits, field) ? edits[field] : fallback;
}

function mentorInternshipProjectDefaultTitle(semester) {
    const semesterValue = normalizeSem(semester);
    if (!semesterValue || semesterValue.toLowerCase() === 'all') return '';
    const savedLabel = mentorInternshipProjectRows.find(row => {
        if (!mentorInternshipProjectIsProjectRow(row) ||
            normalizeSem(row.semester) !== semesterValue) return false;
        const title = String(mentorInternshipProjectPendingValue(
            row, 'projectTitle', row.projectTitle || row.subjectName || ''
        )).trim();
        return /\b(?:minor|major)\s+project\b/i.test(title);
    });
    if (savedLabel) {
        return String(mentorInternshipProjectPendingValue(
            savedLabel, 'projectTitle', savedLabel.projectTitle || savedLabel.subjectName
        )).trim();
    }
    const assignedLabel = mentorInternshipProjectAssignedSubjects.find(subject =>
        mentorInternshipProjectSubjectKind(subject) === 'Project' &&
        normalizeSem(subject.semester || subject.sem) === semesterValue &&
        /\b(?:minor|major)\s+project\b/i.test(String(subject.subjectName || subject.name || ''))
    );
    if (assignedLabel) return String(assignedLabel.subjectName || assignedLabel.name).trim();
    if (semesterValue === '5' || semesterValue === '6') return 'Minor Project';
    if (semesterValue === '7' || semesterValue === '8') return 'Major Project';
    return semesterValue && semesterValue !== 'all' ? 'Project' : '';
}

function mentorInternshipProjectAutofillGroupTitle(semester) {
    const title = $('mentorInternshipProjectGroupTitle');
    const oldAutoValue = title.dataset.autoFillValue || '';
    const stillAutoFilled = title.dataset.autoFilled === 'true' && title.value === oldAutoValue;
    if (title.value.trim() && !stillAutoFilled) return;
    const defaultTitle = mentorInternshipProjectDefaultTitle(
        semester === undefined ? $('mentorInternshipProjectSemester').value : semester
    );
    if (!defaultTitle) {
        if (stillAutoFilled) title.value = '';
        return;
    }
    title.value = defaultTitle;
    title.dataset.autoFilled = 'true';
    title.dataset.autoFillValue = defaultTitle;
}

function mentorInternshipProjectGuideOptions(selectedValue) {
    const selectedIdentity = String(selectedValue || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const options = mentorInternshipProjectFaculty.map(person => {
        const value = String(person.email || person.loginId || person.name || '');
        const label = String(person.name || person.email || person.loginId || '');
        const selected = Boolean(selectedIdentity) && [person.email, person.loginId, person.name]
            .some(identity => String(identity || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '') === selectedIdentity);
        return '<option value="' + esc(value) + '"' + (selected ? ' selected' : '') + '>' +
            esc(person.email && person.email !== label ? label + ' — ' + person.email : label) + '</option>';
    });
    return '<option value=""' + (selectedIdentity ? '' : ' selected') + '>Select Guide</option>' + options.join('');
}

function mentorInternshipProjectGuideSelect(row, kind, editable) {
    const field = kind + 'Guide';
    const edits = mentorInternshipProjectEdits[row.key] || {};
    const currentValue = Object.prototype.hasOwnProperty.call(edits, field)
        ? edits[field] : mentorInternshipProjectGuideValue(row, kind);
    const originalValue = mentorInternshipProjectGuideValue(row, kind);
    return '<select class="mentor-internship-project-guide-select rounded border border-slate-300 bg-white px-2 py-1.5 text-sm disabled:bg-slate-100" ' +
        'data-internship-project-field="' + field + '" data-record-key="' + esc(row.key) +
        '" data-original="' + esc(originalValue) + '"' + (editable ? '' : ' disabled') + '>' +
        mentorInternshipProjectGuideOptions(currentValue) + '</select>';
}

function mentorInternshipProjectInput(row, field, value, placeholder, multiline, editable) {
    const edits = mentorInternshipProjectEdits[row.key] || {};
    const original = value === null || value === undefined ? '' : String(value);
    const current = Object.prototype.hasOwnProperty.call(edits, field) ? edits[field] : original;
    const tag = multiline ? 'textarea' : 'input';
    const extra = multiline ? ' rows="2"' : ' type="text" value="' + esc(current) + '"';
    const opening = '<' + tag + extra + ' class="mentor-internship-project-input mentor-internship-project-input--' +
        esc(field) + ' w-full min-w-[100px] rounded border border-slate-300 bg-white px-2 py-1.5 text-sm disabled:bg-slate-100" ' +
        'data-internship-project-field="' + field + '" data-record-key="' + esc(row.key) +
        '" data-original="' + esc(original) + '" placeholder="' + esc(placeholder) + '"' +
        (editable ? '' : ' disabled') + '>';
    return opening + (multiline ? esc(current) + '</textarea>' : '');
}

function updateMentorInternshipProjectDirtyState() {
    const count = mentorInternshipProjectDirtyCount();
    const save = $('mentorInternshipProjectSave');
    const discard = $('mentorInternshipProjectDiscard');
    const badge = $('mentorInternshipProjectUnsaved');
    save.disabled = count === 0 || mentorInternshipProjectSaving;
    discard.disabled = count === 0 || mentorInternshipProjectSaving;
    save.innerHTML = '<i class="fas fa-save mr-1" aria-hidden="true"></i> Save Changes (' + count + ')';
    badge.textContent = count ? count + ' unsaved changes' : '';
    badge.classList.toggle('hidden', count === 0);
}

function mentorInternshipProjectSelectedStudents() {
    const semester = $('mentorInternshipProjectSemester').value;
    const assignedGroups = mentorInternshipProjectAssignedProjectGroups();
    const groupedEnrollmentSet = new Set(assignedGroups.keys());
    const editingGroupId = mentorInternshipProjectActiveEditingGroupId();
    return mentorInternshipProjectStudents.filter(student =>
        (semester === 'all' || student.semester === semester) &&
        mentorInternshipProjectMemberSelection.has(String(student.enrollment)) &&
        mentorInternshipProjectStudentCanBePicked(
            student, groupedEnrollmentSet, assignedGroups, editingGroupId
        )
    );
}

function mentorInternshipProjectNormalizeGroupId(value) {
    return String(value || '').trim().toLowerCase();
}

function mentorInternshipProjectNormalizeEnrollment(value) {
    return String(value || '').trim().toUpperCase();
}

function mentorInternshipProjectIsProjectRow(row) {
    const type = String(subjectField(row, ['type', 'category', 'requirementType']) || '')
        .trim().toLowerCase().replace(/[_-]+/g, ' ');
    const title = String(subjectField(row, [
        'projectTitle', 'subjectName', 'subjectCode', 'code'
    ]) || '').trim().toLowerCase().replace(/[_-]+/g, ' ');
    return /\bproject\b/.test(type) || /\bproject\b/.test(title) ||
        /^ad-?706$/i.test(String(subjectField(row, ['subjectCode', 'code']) || '').trim());
}

function mentorInternshipProjectAssignedProjectGroups() {
    const assignments = new Map();
    mentorInternshipProjectRows.filter(mentorInternshipProjectIsProjectRow).forEach(row => {
        const groupId = String(mentorInternshipProjectPendingValue(row, 'groupId', row.groupId || '')).trim();
        const enrollment = mentorInternshipProjectNormalizeEnrollment(row.enrollment);
        if (!groupId || !enrollment) return;
        if (!assignments.has(enrollment)) assignments.set(enrollment, new Set());
        assignments.get(enrollment).add(groupId);
    });
    return assignments;
}

function mentorInternshipProjectActiveEditingGroupId() {
    const enteredGroupId = $('mentorInternshipProjectGroupId').value.trim();
    return mentorInternshipProjectNormalizeGroupId(enteredGroupId) ===
        mentorInternshipProjectNormalizeGroupId(mentorInternshipProjectEditingGroupId)
        ? mentorInternshipProjectEditingGroupId : '';
}

function mentorInternshipProjectStudentCanBePicked(
    student, groupedEnrollmentSet, assignedGroups, editingGroupId
) {
    const enrollment = mentorInternshipProjectNormalizeEnrollment(student.enrollment);
    if (!groupedEnrollmentSet.has(enrollment)) return true;
    const groups = assignedGroups.get(enrollment);
    return Boolean(editingGroupId) && Array.from(groups).every(groupId =>
        mentorInternshipProjectNormalizeGroupId(groupId) ===
            mentorInternshipProjectNormalizeGroupId(editingGroupId)
    );
}

function mentorInternshipProjectAssignedSearchNotice(query) {
    const needle = String(query || '').trim().toLowerCase();
    if (!needle) return '';
    const semester = $('mentorInternshipProjectSemester').value;
    const editingGroupId = mentorInternshipProjectActiveEditingGroupId();
    const assignments = mentorInternshipProjectAssignedProjectGroups();
    const match = mentorInternshipProjectStudents.find(student => {
        if (semester !== 'all' && student.semester !== semester) return false;
        const studentMatches = (String(student.enrollment) + ' ' + String(student.name || ''))
            .toLowerCase().includes(needle);
        if (!studentMatches) return false;
        const groups = assignments.get(mentorInternshipProjectNormalizeEnrollment(student.enrollment));
        return groups && Array.from(groups).some(groupId =>
            !editingGroupId || mentorInternshipProjectNormalizeGroupId(groupId) !==
                mentorInternshipProjectNormalizeGroupId(editingGroupId)
        );
    });
    if (!match) return '';
    const groups = assignments.get(mentorInternshipProjectNormalizeEnrollment(match.enrollment));
    const groupId = Array.from(groups || []).find(value =>
        !editingGroupId || mentorInternshipProjectNormalizeGroupId(value) !==
            mentorInternshipProjectNormalizeGroupId(editingGroupId)
    );
    return groupId ? 'Already in ' + groupId : 'Already assigned to a Project group.';
}

function renderMentorInternshipProjectGroupLeaderOptions() {
    const select = $('mentorInternshipProjectGroupLeader');
    const selected = select.value;
    const semester = $('mentorInternshipProjectSemester').value;
    const assignedGroups = mentorInternshipProjectAssignedProjectGroups();
    const groupedEnrollmentSet = new Set(assignedGroups.keys());
    const editingGroupId = mentorInternshipProjectActiveEditingGroupId();
    const candidates = mentorInternshipProjectStudents.filter(student =>
        (semester === 'all' || student.semester === semester) &&
        mentorInternshipProjectStudentCanBePicked(
            student, groupedEnrollmentSet, assignedGroups, editingGroupId
        )
    );
    const needle = mentorInternshipProjectLeaderSearch.trim().toLowerCase();
    const students = candidates.filter(student =>
        !needle || (String(student.enrollment) + ' ' + String(student.name || ''))
            .toLowerCase().includes(needle)
    );
    const selectedStudent = candidates.find(student =>
        String(student.enrollment) === selected
    );
    if (selectedStudent && !students.some(student =>
        String(student.enrollment) === selected
    )) students.unshift(selectedStudent);
    select.innerHTML = '<option value="">Choose Group Leader first</option>' + students.map(student =>
        '<option value="' + esc(student.enrollment) + '">' +
        esc(student.name + ' (' + student.enrollment + ') - Sem ' + student.semester) + '</option>'
    ).join('');
    if (students.some(student => String(student.enrollment) === selected)) select.value = selected;
    const badge = $('mentorInternshipProjectLeaderBadge');
    const leader = students.find(student => String(student.enrollment) === select.value);
    badge.textContent = leader ? 'Leader: ' + leader.name : 'Leader: not selected';
    const notice = $('mentorInternshipProjectLeaderAssignmentNotice');
    notice.textContent = mentorInternshipProjectAssignedSearchNotice(mentorInternshipProjectLeaderSearch);
    notice.classList.toggle('hidden', !notice.textContent);
}

function renderMentorInternshipProjectGroupMembers() {
    const container = $('mentorInternshipProjectGroupMembers');
    const semester = $('mentorInternshipProjectSemester').value;
    const assignedGroups = mentorInternshipProjectAssignedProjectGroups();
    const groupedEnrollmentSet = new Set(assignedGroups.keys());
    const editingGroupId = mentorInternshipProjectActiveEditingGroupId();
    const semesterStudents = mentorInternshipProjectStudents.filter(student =>
        semester === 'all' || student.semester === semester
    );
    const unassignedCount = semesterStudents.filter(student =>
        !groupedEnrollmentSet.has(mentorInternshipProjectNormalizeEnrollment(student.enrollment))
    ).length;
    $('mentorInternshipProjectGroupMembersLabel').textContent =
        '2. Group Members (Unassigned: ' + unassignedCount + ')';
    const needle = mentorInternshipProjectMemberSearch.trim().toLowerCase();
    const students = semesterStudents.filter(student =>
        mentorInternshipProjectStudentCanBePicked(
            student, groupedEnrollmentSet, assignedGroups, editingGroupId
        ) &&
        (!needle || (String(student.enrollment) + ' ' + String(student.name || ''))
            .toLowerCase().includes(needle))
    );
    const notice = $('mentorInternshipProjectMemberAssignmentNotice');
    notice.textContent = mentorInternshipProjectAssignedSearchNotice(mentorInternshipProjectMemberSearch);
    notice.classList.toggle('hidden', !notice.textContent);
    const leader = $('mentorInternshipProjectGroupLeader').value;
    const selectedCount = mentorInternshipProjectSelectedStudents().length;
    $('mentorInternshipProjectMemberCount').textContent = 'Selected (' + selectedCount + ')';
    $('mentorInternshipProjectClearMembers').disabled =
        selectedCount <= (leader && mentorInternshipProjectMemberSelection.has(leader) ? 1 : 0);
    container.innerHTML = students.length ? students.map(student => {
        const enrollment = String(student.enrollment);
        const isLeader = enrollment === leader;
        const checked = isLeader || mentorInternshipProjectMemberSelection.has(enrollment);
        if (isLeader) mentorInternshipProjectMemberSelection.add(enrollment);
        return '<label class="flex min-h-8 items-center gap-2 rounded px-2 py-1 text-sm hover:bg-blue-50">' +
            '<input type="checkbox" class="rounded border-slate-400" data-project-group-member="' +
            esc(enrollment) + '"' + (checked ? ' checked' : '') + (isLeader ? ' disabled' : '') + '>' +
            '<span class="min-w-0 flex-1 truncate">' + esc(enrollment + ' — ' + student.name) + '</span>' +
            (isLeader ? '<span class="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">Leader</span>' : '') +
            '</label>';
    }).join('') : '<p class="p-2 text-sm text-slate-500">No unassigned students match this semester and search.</p>';
}

function renderMentorInternshipProjectGroupControls(renderOptions) {
    const bar = $('mentorInternshipProjectGroupBar');
    const canManage = mentorInternshipProjectRows.some(row => row.canManageGroups);
    if (mentorInternshipProjectTab !== 'projects' || !canManage) {
        bar.classList.add('hidden');
        return;
    }
    bar.classList.remove('hidden');
    if (renderOptions !== true) return;
    const normalizedSemester = normalizeSem($('mentorInternshipProjectSemester').value);
    const hasGroup = mentorInternshipProjectRows.some(row =>
        mentorInternshipProjectSubjectKind(row) === 'Project' &&
        (normalizedSemester === 'all' || normalizeSem(row.semester) === normalizedSemester) &&
        mentorInternshipProjectPendingValue(row, 'groupId', row.groupId || '')
    );
    const prompt = $('mentorInternshipProjectGroupPrompt');
    const title = mentorInternshipProjectDefaultTitle(normalizedSemester);
    prompt.textContent = hasGroup ? '' :
        'No project group has been created for ' +
        (normalizedSemester === 'all' ? 'the selected semesters' : 'Semester ' + normalizedSemester) +
        '. Create G-01' + (title ? ' (' + title + ')' : '') + ' using this builder.';
    prompt.classList.toggle('hidden', hasGroup);
    const guide = $('mentorInternshipProjectGroupGuide');
    const currentGuide = guide.value;
    guide.innerHTML = mentorInternshipProjectGuideOptions(currentGuide);
    mentorInternshipProjectAutofillGroupTitle();
    const leader = $('mentorInternshipProjectGroupLeader').value;
    const semester = $('mentorInternshipProjectSemester').value;
    if (leader && mentorInternshipProjectStudents.some(student =>
        String(student.enrollment) === leader &&
        (semester === 'all' || student.semester === semester)
    )) mentorInternshipProjectMemberSelection.add(leader);
    renderMentorInternshipProjectGroupLeaderOptions();
    renderMentorInternshipProjectGroupMembers();
}

function setMentorInternshipProjectTab(tab) {
    const requestedTab = tab === 'projects' ? 'projects' : 'internship';
    const access = mentorInternshipProjectTabAccess();
    const requestedAllowed = access[requestedTab];
    if (requestedAllowed) {
        mentorInternshipProjectTab = requestedTab;
    } else if (access.internship || access.projects) {
        mentorInternshipProjectTab = access.internship ? 'internship' : 'projects';
    } else {
        mentorInternshipProjectTab = requestedTab;
    }
    const internship = mentorInternshipProjectTab === 'internship';
    const internshipTab = $('mentorInternshipProjectInternshipTab');
    const projectsTab = $('mentorInternshipProjectProjectsTab');
    const internshipLocked = !access.internship;
    const projectsLocked = !access.projects;
    internshipTab.disabled = internshipLocked;
    projectsTab.disabled = projectsLocked;
    internshipTab.setAttribute('aria-disabled', internshipLocked ? 'true' : 'false');
    projectsTab.setAttribute('aria-disabled', projectsLocked ? 'true' : 'false');
    internshipTab.setAttribute('aria-selected', access.internship && internship ? 'true' : 'false');
    projectsTab.setAttribute('aria-selected', access.projects && !internship ? 'true' : 'false');
    internshipTab.className = (internship && access.internship
        ? 'rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white'
        : 'rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700') +
        (internshipLocked ? ' cursor-not-allowed opacity-60' : '');
    projectsTab.className = (!internship && access.projects
        ? 'rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white'
        : 'rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700') +
        (projectsLocked ? ' cursor-not-allowed opacity-60' : '');
    $('mentorInternshipProjectInternshipLockedBadge').classList.toggle('hidden', !internshipLocked);
    $('mentorInternshipProjectProjectsLockedBadge').classList.toggle('hidden', !projectsLocked);
    const accessMessage = !access.internship && !access.projects
        ? 'No Internship/Project assigned by HOD/Admin. Both tabs are locked.'
        : !requestedAllowed
            ? (requestedTab === 'internship' ? 'Internship' : 'Projects') +
                ' tab is locked: no matching subject is assigned for this semester.'
            : !access.internship
                ? 'Internship tab is locked: no matching subject is assigned for this semester.'
                : !access.projects
                    ? 'Projects tab is locked: no matching subject is assigned for this semester.'
                    : '';
    const accessMessageElement = $('mentorInternshipProjectAccessMessage');
    accessMessageElement.textContent = accessMessage;
    accessMessageElement.classList.toggle('hidden', !accessMessage);
    renderMentorInternshipProjectGroupControls(true);
    renderMentorInternshipProjectRows();
}

function applyMentorInternshipProjectGroup() {
    const groupId = $('mentorInternshipProjectGroupId').value.trim();
    let projectTitle = $('mentorInternshipProjectGroupTitle').value.trim();
    const projectGuide = $('mentorInternshipProjectGroupGuide').value;
    const students = mentorInternshipProjectSelectedStudents();
    const leader = $('mentorInternshipProjectGroupLeader').value;
    const message = $('mentorInternshipProjectGroupMessage');
    const editingGroupId = mentorInternshipProjectActiveEditingGroupId();
    if (!projectTitle) {
        const selectedSemester = students.length ? students[0].semester :
            $('mentorInternshipProjectSemester').value;
        projectTitle = mentorInternshipProjectDefaultTitle(selectedSemester);
        if (projectTitle) {
            const titleInput = $('mentorInternshipProjectGroupTitle');
            titleInput.value = projectTitle;
            titleInput.dataset.autoFilled = 'true';
            titleInput.dataset.autoFillValue = projectTitle;
        }
    }
    const existingTargetGroup = mentorInternshipProjectRows.some(row =>
        mentorInternshipProjectIsProjectRow(row) &&
        mentorInternshipProjectNormalizeGroupId(
            mentorInternshipProjectPendingValue(row, 'groupId', row.groupId || '')
        ) === mentorInternshipProjectNormalizeGroupId(groupId)
    );
    if (existingTargetGroup && !editingGroupId) {
        message.textContent = 'Load this existing group before editing its members.';
        return;
    }
    const semesters = new Set(students.map(student => student.semester).filter(Boolean));
    if (!groupId || !projectTitle || !students.length || !leader) {
        message.textContent = 'Enter a Group ID and Project Title, select students, and choose a Group Leader.';
        return;
    }
    if (semesters.size !== 1) {
        message.textContent = 'Choose students from one semester for each project group.';
        return;
    }
    const selectedEnrollments = new Set(students.map(student =>
        mentorInternshipProjectNormalizeEnrollment(student.enrollment)
    ));
    if (!selectedEnrollments.has(mentorInternshipProjectNormalizeEnrollment(leader))) {
        message.textContent = 'The Group Leader must be one of the selected students.';
        return;
    }
    const existingGroupRows = editingGroupId ? mentorInternshipProjectRows.filter(row =>
        mentorInternshipProjectIsProjectRow(row) &&
        mentorInternshipProjectNormalizeGroupId(
            mentorInternshipProjectPendingValue(row, 'groupId', row.groupId || '')
        ) === mentorInternshipProjectNormalizeGroupId(editingGroupId)
    ) : [];
    existingGroupRows.filter(row =>
        !selectedEnrollments.has(mentorInternshipProjectNormalizeEnrollment(row.enrollment)) &&
        row.canManageGroups
    ).forEach(row => {
        const edits = mentorInternshipProjectEdits[row.key] ||
            (mentorInternshipProjectEdits[row.key] = {});
        Object.assign(edits, {
            groupId: '',
            groupLeader: '',
            projectTitle: '',
            projectGuide: ''
        });
    });
    students.forEach(student => {
        const row = mentorInternshipProjectRows.find(item =>
            mentorInternshipProjectIsProjectRow(item) && item.semester === student.semester &&
            String(item.enrollment).toUpperCase() === String(student.enrollment).toUpperCase()
        );
        if (!row || !row.canManageGroups) return;
        const edits = mentorInternshipProjectEdits[row.key] ||
            (mentorInternshipProjectEdits[row.key] = {});
        Object.assign(edits, {
            groupId: groupId,
            groupLeader: leader,
            projectTitle: projectTitle,
            projectGuide: projectGuide
        });
    });
    mentorInternshipProjectEditingGroupId = groupId;
    message.textContent = 'Group assignment staged. Use Save Changes to apply it.';
    renderMentorInternshipProjectGroupControls(true);
    renderMentorInternshipProjectRows();
}

function loadMentorInternshipProjectGroup() {
    const enteredGroupId = $('mentorInternshipProjectGroupId').value.trim();
    const message = $('mentorInternshipProjectGroupMessage');
    if (!enteredGroupId) {
        message.textContent = 'Enter a Group ID to load its current members.';
        return;
    }
    const targetKey = mentorInternshipProjectNormalizeGroupId(enteredGroupId);
    const groupRows = mentorInternshipProjectRows.filter(row =>
        mentorInternshipProjectIsProjectRow(row) &&
        mentorInternshipProjectNormalizeGroupId(
            mentorInternshipProjectPendingValue(row, 'groupId', row.groupId || '')
        ) === targetKey
    );
    if (!groupRows.length) {
        mentorInternshipProjectEditingGroupId = '';
        renderMentorInternshipProjectGroupControls(true);
        message.textContent = 'No saved or staged project group was found with ID ' + enteredGroupId + '.';
        return;
    }
    const semester = $('mentorInternshipProjectSemester').value;
    const scopedRows = groupRows.filter(row => semester === 'all' || row.semester === semester);
    const groupSemesters = new Set(scopedRows.map(row => row.semester).filter(Boolean));
    if (!scopedRows.length || groupSemesters.size > 1) {
        message.textContent = 'Choose a single semester before loading this group.';
        return;
    }
    const groupId = String(mentorInternshipProjectPendingValue(
        scopedRows[0], 'groupId', scopedRows[0].groupId || enteredGroupId
    )).trim();
    mentorInternshipProjectEditingGroupId = groupId;
    $('mentorInternshipProjectGroupId').value = groupId;
    mentorInternshipProjectMemberSelection = new Set(scopedRows.map(row => String(row.enrollment)));
    const title = mentorInternshipProjectPendingValue(
        scopedRows[0], 'projectTitle', scopedRows[0].projectTitle || ''
    );
    $('mentorInternshipProjectGroupTitle').value = title;
    renderMentorInternshipProjectGroupControls(true);
    if (!title) mentorInternshipProjectAutofillGroupTitle(
        groupSemesters.size ? Array.from(groupSemesters)[0] : semester
    );

    const rawLeader = String(mentorInternshipProjectPendingValue(
        scopedRows[0], 'groupLeader', scopedRows[0].groupLeader || ''
    )).trim();
    const leaderStudent = mentorInternshipProjectStudents.find(student =>
        String(student.enrollment).toUpperCase() === rawLeader.toUpperCase() ||
        String(student.name || '').toLowerCase() === rawLeader.toLowerCase()
    );
    const leaderSelect = $('mentorInternshipProjectGroupLeader');
    leaderSelect.value = leaderStudent ? String(leaderStudent.enrollment) : '';
    if (leaderSelect.value) mentorInternshipProjectMemberSelection.add(leaderSelect.value);
    renderMentorInternshipProjectGroupLeaderOptions();
    const currentGuide = String(mentorInternshipProjectPendingValue(
        scopedRows[0], 'projectGuide', scopedRows[0].projectGuide || ''
    ) || '');
    const normalizedGuide = currentGuide.toLowerCase().replace(/[^a-z0-9]/g, '');
    const guide = normalizedGuide && mentorInternshipProjectFaculty.find(person =>
        [person.email, person.loginId, person.name].some(value =>
            String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedGuide
        )
    );
    $('mentorInternshipProjectGroupGuide').value = guide
        ? String(guide.email || guide.loginId || guide.name || '') : '';
    renderMentorInternshipProjectGroupMembers();
    message.textContent = 'Loaded ' + groupId + ' with ' + scopedRows.length +
        ' member(s). Changes remain staged until Save Changes.';
}

function makeMentorInternshipProjectLeader(rowKey) {
    const row = mentorInternshipProjectRows.find(item => item.key === rowKey);
    const groupId = row && mentorInternshipProjectPendingValue(row, 'groupId', row.groupId || '');
    if (!row || !groupId || !row.canEditGroupLeader) return;
    mentorInternshipProjectRows.filter(item =>
        mentorInternshipProjectIsProjectRow(item) && item.semester === row.semester &&
        mentorInternshipProjectPendingValue(item, 'groupId', item.groupId || '') === groupId &&
        item.canEditGroupLeader
    ).forEach(member => {
        const edits = mentorInternshipProjectEdits[member.key] ||
            (mentorInternshipProjectEdits[member.key] = {});
        edits.groupLeader = row.enrollment;
    });
    renderMentorInternshipProjectRows();
}

function renderMentorInternshipProjectRows() {
    const semester = $('mentorInternshipProjectSemester').value;
    const kind = mentorInternshipProjectTab === 'internship' ? 'Internship' : 'Project';
    const assignedSubjects = mentorInternshipProjectAssignedSubjects.filter(subject =>
        mentorInternshipProjectSubjectKind(subject) === kind &&
        (semester === 'all' || normalizeSem(subject.semester || subject.sem) === normalizeSem(semester))
    );
    const assignedContainer = $('mentorInternshipProjectAssignedSubjects');
    assignedContainer.classList.toggle('hidden', !assignedSubjects.length);
    assignedContainer.innerHTML = assignedSubjects.length
        ? '<div class="rounded-lg border border-blue-200 bg-blue-50 p-3">' +
            '<p class="mb-2 text-xs font-extrabold uppercase tracking-wide text-blue-900">Subjects assigned to you</p>' +
            '<div class="flex flex-wrap gap-2">' + assignedSubjects.map(subject =>
                '<span class="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm font-semibold text-slate-800">' +
                '<span>' + esc(subject.subjectCode) + ' — ' + esc(subject.subjectName) + '</span>' +
                '<span class="text-xs font-bold text-blue-700">Sem ' + esc(subject.semester) + '</span></span>'
            ).join('') + '</div></div>'
        : '';
    const rows = mentorInternshipProjectRows.filter(row =>
        mentorInternshipProjectSubjectKind(row) === kind &&
        (semester === 'all' || normalizeSem(row.semester) === normalizeSem(semester)) &&
        mentorInternshipProjectAssignmentMatchesRow(row, kind)
    );
    const head = $('mentorInternshipProjectHead');
    const body = $('mentorInternshipProjectRows');
    const table = $('mentorInternshipProjectTable');
    table.classList.toggle('is-internship', kind === 'Internship');
    table.parentElement.classList.toggle('mentor-ip-internship-scroll', kind === 'Internship');
    const projectFilters = $('mentorInternshipProjectProjectFilters');
    projectFilters.classList.toggle('hidden', kind !== 'Project');
    renderMentorInternshipProjectGroupControls(false);
    head.innerHTML = mentorInternshipProjectTab === 'internship'
        ? '<tr><th class="mentor-ip-sticky-col mentor-ip-sticky-col--enrollment p-3">Enrollment</th>' +
            '<th class="mentor-ip-sticky-col mentor-ip-sticky-col--student p-3">Student Name</th>' +
            '<th class="p-3">Semester</th><th class="p-3">Internship Guide</th>' +
            '<th class="p-3">Score / Max</th><th class="p-3">Status</th><th class="p-3">Remarks</th></tr>'
        : '<tr><th class="mentor-ip-sticky-col mentor-ip-sticky-col--project-identity p-2">Student / Semester</th><th class="p-2">Project Group / Title</th>' +
            '<th class="p-2">Project Guide</th><th class="p-2">Score / Max</th>' +
            '<th class="p-2">Status</th><th class="p-2">Remarks</th><th class="p-2">Group Leader</th></tr>';
    if (kind === 'Project') {
        $('mentorInternshipProjectProjectFilter').value = mentorInternshipProjectProjectFilter;
    }
    const renderRow = row => {
        const rawStudentName = String(row.studentName || '').trim();
        const studentName = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawStudentName) ? '' : rawStudentName;
        const student = '<td class="mentor-ip-sticky-col mentor-ip-sticky-col--project-identity p-2 align-middle">' +
            '<span class="font-bold text-slate-900">' + esc(row.enrollment || '-') +
            '</span><span class="mx-1 text-slate-400">|</span>' +
            '<span class="text-slate-700">' + esc(studentName || '-') + '</span><span class="ml-2">' +
            '<span class="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-800">Sem ' +
            esc(row.semester || '-') + '</span></span></td>';
        const semesterBadge = '<span class="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-800">Sem ' +
            esc(row.semester || '-') + '</span>';
        const score = '<div class="flex min-w-[125px] items-center gap-1">' +
            mentorInternshipProjectInput(row, 'score', row.score, 'Score', false, row.canEditEvaluation) +
            '<span class="text-slate-400">/</span>' +
            mentorInternshipProjectInput(row, 'maxScore', row.maxScore, 'Max', false, row.canEditEvaluation) + '</div>';
        const status = mentorInternshipProjectInput(row, 'status', row.status, 'Status', false, row.canEditEvaluation);
        const remarks = mentorInternshipProjectInput(row, 'remarks', row.remarks, 'Remarks', false, row.canEditEvaluation);
        if (kind === 'Internship') {
            return '<tr><td class="mentor-ip-sticky-col mentor-ip-sticky-col--enrollment whitespace-nowrap p-2 align-middle font-bold text-slate-900">' + esc(row.enrollment || '-') +
                '</td><td class="mentor-ip-sticky-col mentor-ip-sticky-col--student break-words p-2 align-middle">' + esc(studentName || '-') + '</td>' +
                '<td class="p-2 align-middle">' + semesterBadge + '</td>' +
                '<td class="p-2 align-middle">' + mentorInternshipProjectGuideSelect(
                    row, 'internship', row.canEditInternshipGuide
                ) + '</td><td class="p-2 align-middle">' + score + '</td>' +
                '<td class="p-2 align-middle">' + status + '</td><td class="p-2 align-middle">' + remarks + '</td></tr>';
        }
        const title = mentorInternshipProjectPendingValue(row, 'projectTitle',
            row.projectTitle || row.subjectName || '-') || '-';
        const groupId = mentorInternshipProjectPendingValue(row, 'groupId', row.groupId || '');
        const leader = mentorInternshipProjectPendingValue(row, 'groupLeader', row.groupLeader || '');
        const isLeader = String(leader || '').toUpperCase() === String(row.enrollment || '').toUpperCase();
        const guideCell = row.canEditProjectGuide
            ? mentorInternshipProjectGuideSelect(row, 'project', true)
            : '<span class="whitespace-nowrap text-sm font-semibold text-slate-700">' + esc(row.projectGuide || '-') + '</span>';
        const leaderCell = (isLeader
            ? '<span class="inline-flex rounded-full bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-800">Leader</span>'
            : '<span class="inline-flex rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">Member</span>') +
            (row.canEditGroupLeader && groupId && !isLeader
                ? '<button type="button" class="ml-1 rounded border border-amber-300 px-2 py-1 text-[10px] font-bold text-amber-800" ' +
                    'data-make-project-leader="' + esc(row.key) + '">Make Leader</button>' : '');
        return '<tr>' + student + '<td class="max-w-[230px] p-2 align-middle">' +
            (groupId ? '<span class="mr-1 rounded bg-indigo-50 px-2 py-1 text-[10px] font-bold text-indigo-800">' + esc(groupId) + '</span>' :
                '<span class="mr-1 rounded bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">Unassigned</span>') +
            '<span class="truncate text-slate-700" title="' + esc(title) + '">' + esc(title) + '</span></td>' +
            '<td class="p-2 align-middle">' + guideCell + '</td><td class="p-2 align-middle">' + score + '</td>' +
            '<td class="p-2 align-middle">' + status + '</td><td class="p-2 align-middle">' + remarks + '</td>' +
            '<td class="whitespace-nowrap p-2 align-middle">' + leaderCell + '</td></tr>';
    };
    if (!rows.length) {
        const emptyMessage = kind === 'Project' && assignedSubjects.length
            ? 'No project group has been created for this semester. Use + Create / Assign Group above to create G-01' +
                (mentorInternshipProjectDefaultTitle(semester) ?
                    ' (' + mentorInternshipProjectDefaultTitle(semester) + ')' : '') + '.'
            : 'No ' + (kind === 'Internship' ? 'internship' : 'project') +
                (assignedSubjects.length ? ' student records yet for this semester.' : ' records found for this semester.');
        body.innerHTML = '<tr><td colspan="7" class="p-6 text-center text-sm text-slate-500">' +
            esc(emptyMessage) + '</td></tr>';
        updateMentorInternshipProjectDirtyState();
        return;
    }
    if (kind === 'Internship') {
        body.innerHTML = rows.map(renderRow).join('');
    } else {
        const grouped = rows.filter(row =>
            mentorInternshipProjectPendingValue(row, 'groupId', row.groupId || '')
        ).sort((left, right) => {
            const leftGroup = String(mentorInternshipProjectPendingValue(left, 'groupId', left.groupId || '')).toLowerCase();
            const rightGroup = String(mentorInternshipProjectPendingValue(right, 'groupId', right.groupId || '')).toLowerCase();
            if (leftGroup !== rightGroup) return leftGroup < rightGroup ? -1 : 1;
            const leftLeader = String(mentorInternshipProjectPendingValue(left, 'groupLeader', left.groupLeader || '')).toUpperCase() ===
                String(left.enrollment || '').toUpperCase();
            const rightLeader = String(mentorInternshipProjectPendingValue(right, 'groupLeader', right.groupLeader || '')).toUpperCase() ===
                String(right.enrollment || '').toUpperCase();
            if (leftLeader !== rightLeader) return leftLeader ? -1 : 1;
            return String(left.enrollment || '').localeCompare(String(right.enrollment || ''));
        });
        const unassigned = rows.filter(row =>
            !mentorInternshipProjectPendingValue(row, 'groupId', row.groupId || '')
        );
        if (mentorInternshipProjectProjectFilter === 'grouped') {
            body.innerHTML = grouped.length ? grouped.map(renderRow).join('') :
                '<tr><td colspan="7" class="p-6 text-center text-sm text-slate-500">No assigned project groups found.</td></tr>';
        } else if (mentorInternshipProjectProjectFilter === 'unassigned') {
            body.innerHTML = unassigned.length ? unassigned.map(renderRow).join('') :
                '<tr><td colspan="7" class="p-6 text-center text-sm text-slate-500">No unassigned project students found.</td></tr>';
        } else {
            const unassignedSection = unassigned.length
                ? '<tr><td colspan="7" class="p-2"><details class="rounded-lg border border-slate-200 bg-slate-50">' +
                    '<summary class="cursor-pointer px-3 py-2 text-sm font-bold text-slate-700">Unassigned Students (' +
                    unassigned.length + ')</summary><div class="overflow-x-auto border-t border-slate-200"><table class="w-full min-w-[900px] text-left text-xs">' +
                    '<thead class="bg-slate-100">' + head.innerHTML + '</thead><tbody class="divide-y divide-slate-100">' +
                    unassigned.map(renderRow).join('') + '</tbody></table></div></details></td></tr>'
                : '';
            body.innerHTML = (grouped.length ? grouped.map(renderRow).join('') : '') + unassignedSection;
            if (!grouped.length && !unassigned.length) {
                body.innerHTML = '<tr><td colspan="7" class="p-6 text-center text-sm text-slate-500">No project records found for this semester.</td></tr>';
            }
        }
    }
    updateMentorInternshipProjectDirtyState();
}

async function loadMentorInternshipProjectSheet() {
    const requestId = ++mentorInternshipProjectRequestId;
    const requestOwner = mentorInternshipProjectOwnerKey();
    const refresh = $('mentorInternshipProjectRefresh');
    refresh.disabled = true;
    $('mentorInternshipProjectMessage').textContent = 'Loading internship and project records...';
    try {
        const response = await apiCall('getMentorInternshipProjectSheet', {});
        if (requestId !== mentorInternshipProjectRequestId || requestOwner !== mentorInternshipProjectOwnerKey()) return;
        if (!response || response.success === false) {
            throw new Error(mentorInternshipProjectResponseMessage(
                response, 'Internship and project records could not be loaded.'
            ));
        }
        mentorInternshipProjectRows = normalizeListResponse(response.rows || response.records);
        mentorInternshipProjectAssignedSubjects = normalizeListResponse(response.assignedSubjects);
        mentorInternshipProjectFaculty = mentorInternshipProjectFacultyOptions(response.faculty);
        mentorInternshipProjectStudents = normalizeListResponse(response.students).filter(student =>
            student && student.enrollment && Number(normalizeSem(student.semester)) > 0
        ).map(student => Object.assign({}, student, {
            semester: normalizeSem(student.semester)
        }));
        const semesters = normalizeListResponse(response.semesters).map(value =>
            normalizeSem(typeof value === 'object' ? value.semester || value.sem : value)
        ).filter(value => /^\d+$/.test(value) && Number(value) > 0);
        const selector = $('mentorInternshipProjectSemester');
        const previous = selector.value;
        const includeAll = isHodAdmin();
        const options = includeAll ? ['<option value="all">All Semesters</option>'] : [];
        semesters.forEach(value => options.push('<option value="' + esc(value) + '">Semester ' + esc(value) + '</option>'));
        selector.innerHTML = options.join('');
        if (previous && (previous === 'all' && includeAll || semesters.indexOf(previous) >= 0)) {
            selector.value = previous;
        } else if (includeAll) {
            selector.value = 'all';
        } else if (semesters.length) {
            selector.value = semesters[0];
        }
        setMentorInternshipProjectTab(mentorInternshipProjectTab);
        $('mentorInternshipProjectMessage').textContent = '';
    } catch (error) {
        if (requestId === mentorInternshipProjectRequestId && requestOwner === mentorInternshipProjectOwnerKey()) {
            if (mentorInternshipProjectRows.length) {
                renderMentorInternshipProjectRows();
            } else {
                $('mentorInternshipProjectRows').innerHTML =
                    '<tr><td colspan="7" class="p-6 text-center text-sm text-slate-500">No records loaded. Use Refresh to try again.</td></tr>';
            }
            $('mentorInternshipProjectMessage').textContent =
                'Records could not be loaded: ' + mentorInternshipProjectResponseMessage(
                    error, 'Use Refresh to try again.'
                );
        }
    } finally {
        if (requestId === mentorInternshipProjectRequestId && requestOwner === mentorInternshipProjectOwnerKey()) {
            refresh.disabled = false;
        }
    }
}

async function showMentorInternshipProjects(forceRefresh) {
    const role = mentorInternshipProjectRole();
    if (!['FACULTY', 'MENTOR', 'HOD', 'ADMIN'].includes(role)) {
        showError('Internship & Projects is available to Faculty, Mentors, HOD, and Admin accounts.');
        return;
    }
    const owner = mentorInternshipProjectOwnerKey();
    if (owner !== mentorInternshipProjectOwner) {
        mentorInternshipProjectOwner = owner;
        mentorInternshipProjectRequestId++;
        mentorInternshipProjectRows = [];
        mentorInternshipProjectAssignedSubjects = [];
        mentorInternshipProjectFaculty = [];
        mentorInternshipProjectStudents = [];
        mentorInternshipProjectEdits = Object.create(null);
        mentorInternshipProjectMemberSelection = new Set();
        mentorInternshipProjectMemberSearch = '';
        mentorInternshipProjectLeaderSearch = '';
        mentorInternshipProjectSaving = false;
    }
    if (forceRefresh === true && mentorInternshipProjectDirtyCount() &&
        !window.confirm('Discard your unsaved internship and project changes and refresh?')) return;
    if (forceRefresh === true) mentorInternshipProjectEdits = Object.create(null);
    hideAllViews();
    $('btnMentorInternshipProjects').classList.add('active');
    $('viewTitle').innerText = 'Internship & Projects';
    $('mentorInternshipProjectsPanel').classList.remove('hidden');
    updateMentorInternshipProjectDirtyState();
    await loadMentorInternshipProjectSheet();
}

function discardMentorInternshipProjects() {
    mentorInternshipProjectEdits = Object.create(null);
    renderMentorInternshipProjectRows();
    $('mentorInternshipProjectMessage').textContent = 'Unsaved changes were discarded.';
}

async function saveMentorInternshipProjects() {
    const changes = Object.keys(mentorInternshipProjectEdits).map(key => ({
        key: key,
        changes: Object.assign({}, mentorInternshipProjectEdits[key])
    }));
    if (!changes.length || mentorInternshipProjectSaving) return;
    const requestOwner = mentorInternshipProjectOwnerKey();
    mentorInternshipProjectSaving = true;
    updateMentorInternshipProjectDirtyState();
    $('mentorInternshipProjectMessage').textContent = 'Saving changes...';
    try {
        const response = await apiCall('saveMentorInternshipProjectSheet', { rows: changes });
        if (requestOwner !== mentorInternshipProjectOwnerKey()) return;
        if (!response || response.success === false) {
            throw new Error(mentorInternshipProjectResponseMessage(
                response, 'Internship and project changes could not be saved.'
            ));
        }
        mentorInternshipProjectEdits = Object.create(null);
        await loadMentorInternshipProjectSheet();
        $('mentorInternshipProjectMessage').textContent =
            'Saved ' + Number(response.savedRows || changes.length) + ' record(s).';
    } catch (error) {
        if (requestOwner === mentorInternshipProjectOwnerKey()) {
            $('mentorInternshipProjectMessage').textContent =
                'Save failed: ' + mentorInternshipProjectResponseMessage(error, 'Retry the save.');
        }
    } finally {
        if (requestOwner === mentorInternshipProjectOwnerKey()) {
            mentorInternshipProjectSaving = false;
            updateMentorInternshipProjectDirtyState();
        }
    }
}

$('mentorInternshipProjectRows').addEventListener('input', event => {
    const control = event.target.closest('[data-internship-project-field]');
    if (!control || control.disabled) return;
    const key = control.dataset.recordKey;
    const field = control.dataset.internshipProjectField;
    const original = control.dataset.original || '';
    const value = control.value;
    const edits = mentorInternshipProjectEdits[key] || (mentorInternshipProjectEdits[key] = {});
    if (value === original) delete edits[field];
    else edits[field] = value;
    if (!Object.keys(edits).length) delete mentorInternshipProjectEdits[key];
    updateMentorInternshipProjectDirtyState();
});
$('mentorInternshipProjectRows').addEventListener('change', event => {
    const control = event.target.closest('[data-internship-project-field]');
    if (!control || control.disabled) return;
    const key = control.dataset.recordKey;
    const field = control.dataset.internshipProjectField;
    const original = control.dataset.original || '';
    const value = control.value;
    const edits = mentorInternshipProjectEdits[key] || (mentorInternshipProjectEdits[key] = {});
    if (value === original) delete edits[field];
    else edits[field] = value;
    if (!Object.keys(edits).length) delete mentorInternshipProjectEdits[key];
    updateMentorInternshipProjectDirtyState();
});
$('mentorInternshipProjectSemester').addEventListener('change', () => {
    setMentorInternshipProjectTab(mentorInternshipProjectTab);
});
$('mentorInternshipProjectGroupLeaderSearch').addEventListener('input', event => {
    mentorInternshipProjectLeaderSearch = event.target.value;
    renderMentorInternshipProjectGroupLeaderOptions();
});
$('mentorInternshipProjectGroupId').addEventListener('input', () => {
    renderMentorInternshipProjectGroupLeaderOptions();
    renderMentorInternshipProjectGroupMembers();
});
$('mentorInternshipProjectLoadGroup').addEventListener('click', loadMentorInternshipProjectGroup);
$('mentorInternshipProjectGroupLeader').addEventListener('change', event => {
    const leader = event.target.value;
    if (leader) mentorInternshipProjectMemberSelection.add(leader);
    renderMentorInternshipProjectGroupLeaderOptions();
    renderMentorInternshipProjectGroupMembers();
});
$('mentorInternshipProjectGroupMemberSearch').addEventListener('input', event => {
    mentorInternshipProjectMemberSearch = event.target.value;
    renderMentorInternshipProjectGroupMembers();
});
$('mentorInternshipProjectGroupMembers').addEventListener('change', event => {
    const checkbox = event.target.closest('[data-project-group-member]');
    if (!checkbox || checkbox.disabled) return;
    const enrollment = checkbox.dataset.projectGroupMember;
    if (checkbox.checked) mentorInternshipProjectMemberSelection.add(enrollment);
    else mentorInternshipProjectMemberSelection.delete(enrollment);
    renderMentorInternshipProjectGroupMembers();
});
$('mentorInternshipProjectClearMembers').addEventListener('click', () => {
    const leader = $('mentorInternshipProjectGroupLeader').value;
    mentorInternshipProjectMemberSelection = new Set(leader ? [leader] : []);
    renderMentorInternshipProjectGroupMembers();
});
$('mentorInternshipProjectProjectFilter').addEventListener('change', event => {
    mentorInternshipProjectProjectFilter = event.target.value;
    renderMentorInternshipProjectRows();
});
$('mentorInternshipProjectRows').addEventListener('click', event => {
    const button = event.target.closest('[data-make-project-leader]');
    if (button) makeMentorInternshipProjectLeader(button.dataset.makeProjectLeader);
});

function showStudentPerformance(forceRefresh) {
    hideAllViews();
    $('btnPerf').classList.add('active');
    $('viewTitle').innerText = 'My Academic Performance';
    $('studentPerformancePanel').classList.remove('hidden');

    const normalizeCode = value => String(value == null ? '' : value).toUpperCase().replace(/[^A-Z0-9]/g, '');
    const codeOf = row => subjectField(row, ['subjectCode', 'code', 'subCode', 'Sub_Code', 'subject']);
    const field = (row, names) => subjectField(row, names);
    const formatCode = value => {
        const code = String(value || '');
        const match = code.match(/^([A-Z]+)[-_ ]?(\d+)$/i);
        return match ? match[1].toUpperCase() + '-' + match[2] : code;
    };
    const studentEnrollment = normalizeCode(currentUser.enrollment || currentUser.id ||
        studentData.details && (studentData.details.enrollment || studentData.details.Enrollment) || '');
    const rowsBySubject = Object.create(null);
    normalizeListResponse(studentData.performance)
        .filter(row => row && typeof row === 'object' && !Array.isArray(row))
        .filter(row => {
            const rowEnrollment = normalizeCode(field(row, ['enrollment', 'enrollmentNo', 'enrollmentNumber', 'studentId', 'studentEnrollment']));
            return !studentEnrollment || !rowEnrollment || rowEnrollment === studentEnrollment;
        })
        .filter(studentPerformanceSubjectVisible)
        .forEach(row => {
            const code = normalizeCode(codeOf(row));
            if (!code) return;
            rowsBySubject[code] = Object.assign({}, rowsBySubject[code] || {}, row);
        });

    const subjects = Object.keys(rowsBySubject).map(key => {
        const row = rowsBySubject[key];
        const rawCode = codeOf(row) || key;
        return {
            key: key,
            row: row,
            code: formatCode(rawCode),
            name: field(row, ['subjectName', 'subName', 'name']) || formatCode(rawCode)
        };
    });
    const numericMark = value => {
        if (value === '' || value === null || value === undefined) return null;
        const number = Number(String(value).replace(/,/g, '').trim().replace(/%$/, ''));
        return Number.isFinite(number) ? number : null;
    };
    const indexedValue = (row, type, index) => {
        const collectionName = type === 'quiz' ? 'quizzes' : type + 's';
        const collectionKey = Object.keys(row).find(key => key.toLowerCase().replace(/[^a-z0-9]/g, '') === collectionName);
        const collection = collectionKey === undefined ? null : row[collectionKey];
        if (Array.isArray(collection) && collection[index - 1] !== '' && collection[index - 1] !== null && collection[index - 1] !== undefined) {
            return collection[index - 1];
        }
        const aliases = type === 'assignment'
            ? ['A' + index, 'assignment' + index, 'assign' + index, 'assignmentMarks' + index, 'assignmentScore' + index]
            : type === 'quiz'
                ? ['Q' + index, 'quiz' + index, 'quizMarks' + index, 'quizScore' + index]
                : ['L' + index, 'lab' + index, 'labExp' + index, 'labExperiment' + index, 'experiment' + index, 'labMarks' + index];
        return field(row, aliases);
    };
    const markSummary = row => {
        let earned = 0, possible = 0;
        const add = (value, max) => {
            const mark = numericMark(value);
            if (mark === null) return;
            earned += mark;
            possible += max;
        };
        add(field(row, ['mst1', 'mst_1', 'mst 1']), 20);
        add(field(row, ['mst2', 'mst_2', 'mst 2']), 30);
        for (let i = 1; i <= 5; i++) {
            add(indexedValue(row, 'assignment', i), 5);
            add(indexedValue(row, 'quiz', i), 20);
        }
        for (let i = 1; i <= 10; i++) add(indexedValue(row, 'lab', i), 10);
        return possible ? { earned: earned, possible: possible, percent: earned / possible * 100 } : null;
    };
    const attendanceValue = row => {
        const value = field(row, ['att', 'attendance', 'attendancePercent', 'attendancePercentage']);
        return value === '' ? '-' : value + (/^\s*\d+(?:\.\d+)?\s*$/.test(String(value)) ? '%' : '');
    };
    const displayMark = value => value === '' || value === null || value === undefined ? '-' : value;
    const markupBoxes = (row, type, count) => {
        const labels = type === 'lab'
            ? Array.from({ length: count }, (_, index) => 'Lab ' + (index + 1))
            : Array.from({ length: count }, (_, index) => (type === 'assignment' ? 'A' : 'Q') + (index + 1));
        return '<div class="performance-mark-list performance-mark-list-' + type + ' min-w-0 max-w-full">' + labels.map((label, index) =>
            '<div class="performance-mark"><span>' + label + '</span><b>' + esc(displayMark(indexedValue(row, type, index + 1))) + '</b></div>'
        ).join('') + '</div>';
    };
    const attendanceNumbers = subjects.map(subject => {
        const value = field(subject.row, ['att', 'attendance', 'attendancePercent', 'attendancePercentage']);
        const match = String(value == null ? '' : value).trim().match(/^(\d+(?:\.\d+)?)\s*%?$/);
        if (!match) return null;
        const percentage = Number(match[1]);
        return percentage >= 0 && percentage <= 100 ? percentage : null;
    }).filter(value => value !== null);
    if (attendanceNumbers.length) {
        const averageAttendance = attendanceNumbers.reduce((sum, value) => sum + value, 0) / attendanceNumbers.length;
        $('sAtt').innerText = Number(averageAttendance.toFixed(1)).toString() + '%';
    } else {
        $('sAtt').innerText = '-';
    }

    const tabs = $('studentPerformanceTabs');
    const tabRows = [{ key: 'all', code: 'All Subjects', name: 'Semester overview' }].concat(subjects.map(subject => ({
        key: subject.key,
        code: subject.code,
        name: subject.name
    })));
    if (!tabRows.some(tab => tab.key === activePerformanceSubject)) activePerformanceSubject = 'all';
    tabs.innerHTML = tabRows.map((tab, index) =>
        '<button type="button" class="performance-tab" role="tab" id="performance-tab-' + index +
        '" aria-controls="studentMarksGrid" aria-selected="' + String(tab.key === activePerformanceSubject) +
        '" data-performance-subject="' + esc(tab.key) + '">' +
        '<span class="performance-tab-code">' + esc(tab.code) + '</span>' +
        '<span class="performance-tab-name">' + esc(tab.name) + '</span></button>'
    ).join('');
    tabs.scrollLeft = 0;

    const renderOverview = () => {
        if (!subjects.length) {
            $('studentMarksGrid').innerHTML = '<div class="performance-empty">No subject records found yet.</div>';
            return;
        }
        const tableRows = subjects.map(subject => {
            const row = subject.row;
            const summary = markSummary(row);
            const internal = field(row, ['internal', 'internalMarks', 'internalAssessment', 'internalAssessmentMarks', 'internalScore', 'internalTotal', 'internalObtained', 'internalEvaluation', 'sessional', 'sessionalMarks', 'IA', 'IA marks']);
            return '<tr><th scope="row"><b>' + esc(subject.code) + '</b><span>' + esc(subject.name) + '</span></th>' +
                '<td>' + esc(attendanceValue(row)) + '</td>' +
                '<td>' + esc(displayMark(field(row, ['mst1', 'mst_1', 'mst 1']))) + '</td>' +
                '<td>' + esc(displayMark(field(row, ['mst2', 'mst_2', 'mst 2']))) + '</td>' +
                '<td>' + esc(summary ? summary.earned.toFixed(1) + ' / ' + summary.possible.toFixed(1) : '-') + '</td>' +
                '<td>' + esc(displayMark(internal)) + '</td></tr>';
        }).join('');
        $('studentMarksGrid').innerHTML = '<div class="performance-table-wrap" role="region" aria-label="Subject marks table; scroll horizontally to view all columns" tabindex="0"><table class="performance-table">' +
            '<thead><tr><th scope="col">Subject</th><th scope="col">Attendance</th><th scope="col">MST-1</th><th scope="col">MST-2</th><th scope="col">Known marks</th><th scope="col">Internal</th></tr></thead>' +
            '<tbody>' + tableRows + '</tbody></table></div>';
    };
    const renderDetail = subject => {
        const row = subject.row;
        const attendance = attendanceValue(row);
        const internal = field(row, ['internal', 'internalMarks', 'internalAssessment', 'internalAssessmentMarks', 'internalScore', 'internalTotal', 'internalObtained', 'internalEvaluation', 'sessional', 'sessionalMarks', 'IA', 'IA marks']);
        const semester = field(row, ['semester', 'sem']);
        const mst1 = field(row, ['mst1', 'mst_1', 'mst 1']);
        const mst2 = field(row, ['mst2', 'mst_2', 'mst 2']);
        $('studentMarksGrid').innerHTML =
            '<article class="performance-subject-card">' +
                '<header class="performance-subject-heading"><div><p class="performance-eyebrow">Subject breakdown</p>' +
                    '<h2>' + esc(subject.name) + ' <span>' + esc(subject.code) + '</span></h2>' +
                    (semester ? '<p class="performance-subject-semester">Semester ' + esc(semester) + '</p>' : '') +
                '</div><div class="performance-subject-badges"><span class="performance-attendance">Attendance ' + esc(attendance) + '</span></div></header>' +
                '<div class="performance-breakdown-grid">' +
                    '<section class="performance-breakdown"><h3>Mid-semester tests</h3><div class="performance-mark-list">' +
                        '<div class="performance-mark"><span>MST-1 <small>/ 20</small></span><b>' + esc(displayMark(mst1)) + '</b></div>' +
                        '<div class="performance-mark"><span>MST-2 <small>/ 30</small></span><b>' + esc(displayMark(mst2)) + '</b></div></div></section>' +
                    '<section class="performance-breakdown"><h3>Assignments <small>5 marks each</small></h3>' + markupBoxes(row, 'assignment', 5) + '</section>' +
                    '<section class="performance-breakdown"><h3>Quizzes <small>20 marks each</small></h3>' + markupBoxes(row, 'quiz', 5) + '</section>' +
                    '<section class="performance-breakdown"><h3>Lab marks <small>10 experiments</small></h3>' + markupBoxes(row, 'lab', 10) + '</section>' +
                    '<section class="performance-breakdown performance-internal"><h3>Internal assessment</h3>' +
                        '<div class="performance-mark"><span>Internal marks</span><b>' + esc(displayMark(internal)) + '</b></div></section>' +
                '</div></article>';
    };
    const renderActivePanel = () => {
        const selected = tabs.querySelector('[data-performance-subject="' + activePerformanceSubject + '"]');
        if (selected) $('studentMarksGrid').setAttribute('aria-labelledby', selected.id);
        if (activePerformanceSubject === 'all') renderOverview();
        else {
            const subject = subjects.find(item => item.key === activePerformanceSubject);
            if (subject) renderDetail(subject);
            else renderOverview();
        }
    };
    renderActivePerformancePanel = renderActivePanel;
    if (!tabs.dataset.performanceBound) {
        tabs.addEventListener('click', event => {
            const button = event.target.closest('button[data-performance-subject]');
            if (!button) return;
            activePerformanceSubject = button.dataset.performanceSubject;
            tabs.querySelectorAll('.performance-tab').forEach(tab =>
                tab.setAttribute('aria-selected', String(tab === button))
            );
            renderActivePerformancePanel();
        });
        tabs.dataset.performanceBound = 'true';
    }
    renderActivePanel();
    if (forceRefresh === true && normalizeAppRole(currentUser.role) === 'STUDENT') {
        refreshStudentPerformance(true).catch(error =>
            showError('Could not refresh My Performance: ' + error.message)
        );
    }
}

function studentInternshipProjectBadgeKey() {
    const user = currentUser || {};
    const details = studentData && studentData.details || {};
    return [
        normalizeAppRole(user.role),
        user.enrollment || user.enrollmentNo || user.loginId || user.id || details.enrollment || '',
        normalizeSem(studentAnnouncementSemesterValue())
    ].map(value => String(value || '').trim().toLowerCase()).join('|');
}

function refreshStudentInternshipProjectBadge() {
    if (normalizeAppRole(currentUser && currentUser.role) !== 'STUDENT') return;
    const semester = normalizeSem(studentAnnouncementSemesterValue());
    if (!/^\d+$/.test(semester) || Number(semester) < 1) return;
    const owner = studentInternshipProjectBadgeKey();
    if (studentInternshipProjectBadgeOwner === owner) return;
    studentInternshipProjectBadgeOwner = owner;
    const requestId = ++studentInternshipProjectBadgeRequestId;
    apiCall('getMentorInternshipProjectSheet', { semester: semester }).then(response => {
        if (requestId !== studentInternshipProjectBadgeRequestId ||
            owner !== studentInternshipProjectBadgeKey()) return;
        if (!response || response.success === false) {
            throw new Error(mentorInternshipProjectResponseMessage(
                response, 'Internship and project records could not be loaded.'
            ));
        }
        studentInternshipProjectExamData = Object.assign({}, studentInternshipProjectExamData || {}, {
            mentorRows: normalizeListResponse(response.rows || response.records)
        });
        setStudentInternshipProjectCount(studentInternshipProjectRecords(
            studentData.performance, studentInternshipProjectExamData, semester
        ).length);
    }).catch(error => {
        if (requestId !== studentInternshipProjectBadgeRequestId ||
            owner !== studentInternshipProjectBadgeKey()) return;
        const panel = $('studentInternshipProjectsPanel');
        if (panel && !panel.classList.contains('hidden')) {
            $('studentInternshipProjectsMessage').textContent =
                'Internship and project count could not be refreshed: ' +
                    mentorInternshipProjectResponseMessage(error, 'Use Refresh to retry.');
        } else {
            const badge = $('studentInternshipProjectCount');
            if (badge) badge.title = 'Count may be incomplete. Open Internship & Projects to refresh.';
        }
    });
}

function renderStudentSubjectNav(performance) {
    const subNav = $('studentSubjectNavs');
    subNav.innerHTML = '';
    setStudentInternshipProjectCount(studentInternshipProjectRecords(
        performance, studentInternshipProjectExamData, studentAnnouncementSemesterValue()
    ).length);
    refreshStudentInternshipProjectBadge();
    studentPerformanceSubjects(performance).forEach(p => {
        const button = document.createElement('button');
        button.className = 'nav-btn';
        const code = subjectField(p, ['subjectCode', 'code', 'subCode', 'Sub_Code', 'subject']);
        if (!code) return;
        button.dataset.sub = code;
        button.innerHTML = '<i class="fas fa-book w-6"></i> ';
        button.appendChild(document.createTextNode(code));
        const semester = subjectField(p, ['semester', 'sem']);
        if (semester) {
            const label = document.createElement('span');
            label.className = 'ml-2 text-[10px] bg-gray-100 text-gray-500 rounded px-1.5 py-0.5';
            label.textContent = 'Sem ' + semester;
            button.appendChild(label);
        }
        subNav.appendChild(button);
    });
}

function normalizeHodProfiles(rows) {
    const records = Array.isArray(rows) ? rows : rows && typeof rows === 'object' ? [rows] : [];
    return records.filter(item => item && typeof item === 'object' && !Array.isArray(item))
        .map(item => {
            const name = subjectField(item, ['name', 'fullName', 'facultyName', 'hodName', 'displayName']);
            return name ? Object.assign({}, item, { name: name }) : null;
        })
        .filter(Boolean);
}

function renderStudentInit(d, response) {
    d = d && typeof d === 'object' ? d : {};
    d.details = d.details && typeof d.details === 'object' ? d.details : {};
    studentInternshipProjectExamData = null;
    const performanceSource = response || d;
    const existingPerformance = normalizeStudentPerformanceRows(d);
    d.performance = normalizeStudentPerformanceRows(performanceSource);
    if (!d.performance.length) d.performance = existingPerformance;
    const enrollment = String(currentUser.enrollment || currentUser.id || d.details.enrollment || d.details.Enrollment || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const attendanceRows = normalizeStudentAttendanceRows(performanceSource).filter(row => {
        const rowEnrollment = String(subjectField(row, ['enrollment', 'enrollmentNo', 'enrollmentNumber', 'studentId', 'studentEnrollment'])).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        return !enrollment || !rowEnrollment || rowEnrollment === enrollment;
    });
    if (enrollment) {
        d.performance = d.performance.filter(row => {
            const rowEnrollment = String(subjectField(row, ['enrollment', 'enrollmentNo', 'enrollmentNumber', 'studentId', 'studentEnrollment'])).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
            return !rowEnrollment || rowEnrollment === enrollment;
        });
    }
    attendanceRows.forEach(row => {
        const code = String(subjectField(row, ['subjectCode', 'code', 'subCode', 'Sub_Code', 'subject'])).toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!code) return;
        const match = d.performance.findIndex(performanceRow =>
            String(subjectField(performanceRow, ['subjectCode', 'code', 'subCode', 'Sub_Code', 'subject'])).toUpperCase().replace(/[^A-Z0-9]/g, '') === code);
        if (match >= 0) {
            const merged = Object.assign({}, row);
            Object.keys(d.performance[match]).forEach(field => {
                const value = d.performance[match][field];
                if (value !== '' && value !== null && value !== undefined) merged[field] = value;
            });
            d.performance[match] = merged;
        }
        else d.performance.push(row);
    });
    d.announcements = normalizeListResponse(d.announcements).filter(a => a && typeof a === 'object');
    const bootMentors = responseSection(response, ['mentors', 'mentor']);
    const mentorRows = bootMentors !== undefined ? bootMentors : d.mentors || d.mentor;
    d.mentors = normalizeMentorAssignmentsResponse({
        mentors: Array.isArray(mentorRows) ? mentorRows : mentorRows ? [mentorRows] : []
    });
    d.mentor = d.mentors[0] || null;
    const bootHod = responseSection(response, ['hod', 'hods']);
    const hodRows = bootHod !== undefined ? bootHod : d.hod;
    d.hod = normalizeHodProfiles(hodRows);
    d.general = normalizeListResponse(d.general).filter(g => g && typeof g === 'object');
    d.materials = d.materials && typeof d.materials === 'object' && !Array.isArray(d.materials) ? d.materials : {};
    studentData = d;
    refreshStudentAnnouncementViews();
    renderStudentSummary(d, response, attendanceRows);
    if (d.details.Photo_URL) {
        const img = document.createElement('img');
        img.src = d.details.Photo_URL; img.className = 'w-full h-full object-cover'; img.referrerPolicy = 'no-referrer';
        $('profileIcon').innerHTML = ''; $('profileIcon').appendChild(img);
    }
    renderStudentSubjectNav(d.performance);
    showStudentPerformance();
}

async function refreshStudentPerformance(force) {
    const enrollmentNo = String(currentUser.enrollment || currentUser.loginId || currentUser.id || '').trim();
    const response = await load('getStudentPerformance', force === true, {
        loginId: enrollmentNo,
        enrollmentNo: enrollmentNo,
        role: String(currentUser.role || '').trim()
    });
    const rows = normalizeStudentPerformanceRows(response);
    const details = response && response.student && response.student.details
        || response && response.details
        || response && response.data && response.data.student && response.data.student.details
        || response && response.data && response.data.details;
    if (details && typeof details === 'object' && !Array.isArray(details)) {
        studentData.details = Object.assign({}, studentData.details, details);
    }
    refreshStudentAnnouncementViews();
    const enrollment = String(currentUser.enrollment || currentUser.id || studentData.details.enrollment || studentData.details.Enrollment || '')
        .trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    studentData.performance = rows.filter(row => {
        const rowEnrollment = String(subjectField(row, ['enrollment', 'enrollmentNo', 'enrollmentNumber', 'studentId', 'studentEnrollment']))
            .trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        return !enrollment || !rowEnrollment || rowEnrollment === enrollment;
    });
    const attendanceRows = normalizeStudentAttendanceRows(response).filter(row => {
        const rowEnrollment = String(subjectField(row, ['enrollment', 'enrollmentNo', 'enrollmentNumber', 'studentId', 'studentEnrollment']))
            .trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        return !enrollment || !rowEnrollment || rowEnrollment === enrollment;
    });
    attendanceRows.forEach(row => {
        const code = String(subjectField(row, ['subjectCode', 'code', 'subCode', 'Sub_Code', 'subject'])).toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!code) return;
        const index = studentData.performance.findIndex(item =>
            String(subjectField(item, ['subjectCode', 'code', 'subCode', 'Sub_Code', 'subject'])).toUpperCase().replace(/[^A-Z0-9]/g, '') === code);
        if (index >= 0) {
            const merged = Object.assign({}, row);
            Object.keys(studentData.performance[index]).forEach(key => {
                const value = studentData.performance[index][key];
                if (value !== '' && value !== null && value !== undefined) merged[key] = value;
            });
            studentData.performance[index] = merged;
        } else studentData.performance.push(row);
    });
    renderStudentSubjectNav(studentData.performance);
    renderStudentSummary(studentData, response, normalizeStudentAttendanceRows(response));
    if (!$('studentPerformancePanel').classList.contains('hidden')) showStudentPerformance();
}

async function showStudentAnnouncements(btn, force) {
    hideAllViews();
    if (btn) btn.classList.add('active');
    $('viewTitle').innerText = 'Announcements';
    $('studentAnnPanel').classList.remove('hidden');
    $('loading').classList.remove('hidden');
    try {
        const response = await fetchTabResponse('getAnnouncements', getStudentRequestContext(), force === true);
        studentData.announcements = normalizeListResponse(response).filter(item => item && typeof item === 'object');
        refreshStudentAnnouncementViews();
    } catch (error) {
        showError('Could not load announcements: ' + error.message);
        renderAnnouncements($('annListStudent'), [], 'Announcements could not be loaded.');
    } finally {
        $('loading').classList.add('hidden');
    }
}

async function showMentorInfo(btn, force) {
    hideAllViews();
    if (btn) btn.classList.add('active');
    $('viewTitle').innerText = 'Mentor & HOD';
    const sem = String(studentData.details && (studentData.details.Sem || studentData.details.semester || studentData.details.sem) || '').replace(/\D/g, '').trim();
    const loginId = String(currentUser.loginId || currentUser.enrollment || currentUser.id || '').trim();
    const role = String(currentUser.role || getUserRole(currentUser)).trim();
    $('loading').classList.remove('hidden');
    try {
        const request = {
            sem: sem,
            loginId: loginId,
            enrollmentNo: loginId,
            role: role
        };
        let response = {};
        try {
            response = await load('getMentorsAndHod', force === true, request);
        } catch (error) {
            if (!error.actionUnsupported) throw error;
            try {
                response = await load('getMentors', force === true, request);
            } catch (mentorError) {
                if (!mentorError.actionUnsupported) throw mentorError;
            }
        }
        let mentorRows = responseSection(response, ['mentors', 'mentor']);
        let hodRows = responseSection(response, ['hod', 'hods']);
        const hasRecords = value => Array.isArray(value) ? value.length > 0 : Boolean(value);
        if (!hasRecords(mentorRows) || !hasRecords(hodRows)) {
            try {
                const studyData = await load('getStudyMaterialsData', force === true, request);
                const studyMentors = responseSection(studyData, ['mentors', 'mentor']);
                const studyHod = responseSection(studyData, ['hod', 'hods']);
                if (!hasRecords(mentorRows)) mentorRows = studyMentors;
                if (!hasRecords(hodRows)) hodRows = studyHod;
            } catch (error) {
                if (!error.actionUnsupported) throw error;
            }
        }
        const mentorList = normalizeMentorAssignmentsResponse({
            mentors: mentorRows === undefined ? response
                : Array.isArray(mentorRows) ? mentorRows : [mentorRows]
        });
        const matchingMentors = mentorList.filter(item =>
            !sem || String(item.sem || item.semester || '').replace(/\D/g, '') === sem
        );
        if (matchingMentors.length) {
            studentData.mentors = matchingMentors;
            studentData.mentor = matchingMentors[0];
        } else if (mentorRows !== undefined) {
            studentData.mentors = [];
            studentData.mentor = null;
        }
        if (hodRows !== undefined) {
            studentData.hod = normalizeHodProfiles(hodRows);
        }
    } catch (e) {
        showError('Could not refresh Mentor & HOD: ' + e.message);
    } finally {
        $('loading').classList.add('hidden');
    }
    const contactRow = (label, value, icon, href) => {
        const content = href
            ? '<a class="mentor-contact-value" href="' + href + '">' + esc(value) + '</a>'
            : '<span class="mentor-contact-value">' + esc(value) + '</span>';
        return '<div class="mentor-contact-row"><span class="mentor-contact-icon"><i class="fas ' + icon + '" aria-hidden="true"></i></span>' +
            '<div class="mentor-contact-copy"><span class="mentor-contact-label">' + label + '</span>' + content + '</div></div>';
    };
    const person = (p, type, roleLabel, icon) => {
        const rows = [];
        const email = portalValue(p, ['email', 'facultyEmail']);
        const phone = portalValue(p, ['phone', 'mobile', 'contactNumber']);
        const cabin = portalValue(p, ['cabin', 'room', 'office']);
        const qualification = portalValue(p, ['qualification', 'qualifications']);
        const message = portalValue(p, ['message', 'note', 'about']);
        const name = portalValue(p, ['name', 'fullName', 'mentorName', 'facultyName']) || 'Information not available';
        const designation = portalValue(p, ['role', 'designation', 'desig']);
        if (email) rows.push(contactRow('Email', email, 'fa-envelope', 'mailto:' + esc(email)));
        if (phone) {
            const tel = phone.replace(/[^\d+]/g, '');
            rows.push(contactRow('Phone', phone, 'fa-phone', tel ? 'tel:' + esc(tel) : ''));
        }
        if (cabin) rows.push(contactRow('Cabin', cabin, 'fa-door-open', ''));
        const designationMarkup = designation && designation.toLowerCase() !== roleLabel.toLowerCase()
            ? '<p class="mentor-card-designation">' + esc(designation) + '</p>'
            : '';
        const qualificationMarkup = qualification
            ? '<div class="mentor-qualification"><span class="mentor-qualification-icon"><i class="fas fa-graduation-cap" aria-hidden="true"></i></span>' +
                '<div class="mentor-qualification-copy"><span class="mentor-qualification-label">Qualification</span>' +
                '<span class="mentor-qualification-value">' + esc(qualification) + '</span></div></div>'
            : '';
        const messageMarkup = message
            ? '<blockquote class="mentor-message"><div class="mentor-message-heading"><i class="fas fa-quote-left" aria-hidden="true"></i><span>Message</span></div>' +
                '<p>' + esc(message) + '</p></blockquote>'
            : '';
        return '<article class="mentor-card mentor-card--' + type + '"><header class="mentor-card-header">' +
            '<div class="mentor-card-avatar"><i class="fas ' + icon + '" aria-hidden="true"></i></div>' +
            '<div class="mentor-card-title-block"><span class="mentor-role-tag">' + esc(roleLabel) + '</span>' +
            '<h3 class="mentor-card-name">' + esc(name) + '</h3>' + designationMarkup + '</div></header>' +
            (rows.length ? '<div class="mentor-card-body">' + rows.join('') + '</div>' : '') +
            qualificationMarkup + messageMarkup + '</article>';
    };
    const emptyCard = (type, roleLabel, title, description, icon) =>
        '<article class="mentor-card mentor-card--' + type + ' mentor-card--empty"><header class="mentor-card-header">' +
        '<div class="mentor-card-avatar"><i class="fas ' + icon + '" aria-hidden="true"></i></div>' +
        '<div class="mentor-card-title-block"><span class="mentor-role-tag">' + esc(roleLabel) + '</span>' +
        '<h3 class="mentor-card-name">' + esc(title) + '</h3><p class="mentor-empty-copy">' + esc(description) + '</p>' +
        '</div></header></article>';
    const uniquePeople = people => {
        const seen = new Set();
        return people.filter(person => {
            const email = portalValue(person, ['email', 'facultyEmail']).toLowerCase();
            const name = portalValue(person, ['name', 'fullName', 'mentorName', 'facultyName']).toLowerCase();
            const phone = portalValue(person, ['phone', 'mobile', 'contactNumber']).replace(/\D/g, '');
            const keys = [];
            if (email) keys.push('email:' + email);
            if (name && phone) keys.push('person:' + name + '|' + phone);
            else if (!email && name) keys.push('name:' + name);
            if (!keys.length && phone) keys.push('phone:' + phone);
            if (!keys.length) return true;
            if (keys.some(key => seen.has(key))) return false;
            keys.forEach(key => seen.add(key));
            return true;
        });
    };
    let html = '';
    const mentorSource = studentData.mentors || (studentData.mentor ? [studentData.mentor] : []);
    const mentors = uniquePeople(normalizeListResponse(mentorSource).filter(item => item && typeof item === 'object'));
    const mentorRole = 'CLASS MENTOR' + (sem ? ' (SEMESTER ' + sem + ')' : '');
    if (mentors.length) mentors.forEach(mentor => {
        html += person(mentor, 'mentor', mentorRole, 'fa-user-tie');
    });
    else html += emptyCard(
        'mentor',
        mentorRole,
        'No mentor assigned',
        sem ? 'A class mentor has not been assigned for Semester ' + sem + ' yet.' : 'Your semester is not set yet.',
        'fa-user-tie'
    );
    const hodList = uniquePeople(normalizeListResponse(studentData.hod).filter(h => h && typeof h === 'object'));
    hodList.forEach(h => { html += person(h, 'hod', 'HEAD OF DEPARTMENT', 'fa-user-shield'); });
    if (!hodList.length) {
        html += emptyCard(
            'hod',
            'HEAD OF DEPARTMENT',
            'Details unavailable',
            'Head of Department details are not available yet.',
            'fa-user-shield'
        );
    }
    $('mentorCards').innerHTML = html;
    $('mentorPanel').classList.remove('hidden');
}

async function loadGeneral(tabName, btn, force) {
    hideAllViews();
    if (btn) btn.classList.add('active');
    activeGeneralTab = tabName;
    $('viewTitle').innerText = tabName.replace('_', ' ');
    const list = $('simpleList');
    const calendar = $('academicCalendarView');
    const isAcademicCalendar = tabName.toLowerCase().replace(/[\s-]+/g, '_') === 'academic_calendar';
    list.innerHTML = '';
    list.classList.toggle('hidden', isAcademicCalendar);
    calendar.classList.toggle('hidden', !isAcademicCalendar);
    $('studentListPanel').classList.remove('hidden');
    $('loading').classList.remove('hidden');
    try {
        const action = isAcademicCalendar ? 'getAcademicCalendar' : 'getPortalSection';
        const response = await fetchTabResponse(action, action === 'getPortalSection' ? { section: tabName } : {}, force === true);
        const items = normalizeListResponse(response).filter(item => item && typeof item === 'object');
        studentData.general = items.map(item => Object.assign({}, item, { tab: tabName }));
        if (isAcademicCalendar) {
            renderAcademicCalendar(calendar, items);
        } else if (items.length === 0) {
            list.innerHTML = '<p class="text-gray-500">No updates currently available.</p>';
        } else {
            items.forEach(item => {
                const title = item.topic || item.title || item.name || item.event || 'Update';
                const href = item.link || item.url || '';
                const markup = href
                    ? `<li><a href="${esc(safeUrl(href))}" target="_blank" rel="noopener noreferrer" class="student-list-item flex items-center gap-3 p-4 bg-white shadow-sm border rounded hover:border-blue-300 group"><i class="student-list-item-icon fas fa-external-link-alt text-gray-300 group-hover:text-blue-500"></i><span class="student-list-item-title font-semibold text-gray-700">${esc(title)}</span></a></li>`
                    : `<li><div class="student-list-item flex items-center gap-3 p-4 bg-white shadow-sm border rounded"><i class="student-list-item-icon fas fa-calendar-check text-gray-300"></i><span class="student-list-item-title font-semibold text-gray-700">${esc(title)}</span></div></li>`;
                list.insertAdjacentHTML('beforeend', markup);
            });
        }
    } catch (error) {
        showError('Could not load ' + tabName.replace('_', ' ') + ': ' + error.message);
        if (isAcademicCalendar) renderAcademicCalendar(calendar, []);
        else list.innerHTML = '<p class="text-red-600">Data could not be loaded.</p>';
    } finally {
        $('loading').classList.add('hidden');
    }
}

function academicCalendarDate(value) {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
        return new Date(value.getFullYear(), value.getMonth(), value.getDate());
    }
    const text = String(value || '').trim();
    if (!text) return null;

    if (/^\d{4}-\d{1,2}-\d{1,2}T/i.test(text)) {
        const timestamp = new Date(text);
        return Number.isNaN(timestamp.getTime())
            ? null
            : new Date(timestamp.getFullYear(), timestamp.getMonth(), timestamp.getDate());
    }

    let match = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (match) {
        const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
        return date.getFullYear() === Number(match[1]) &&
            date.getMonth() === Number(match[2]) - 1 &&
            date.getDate() === Number(match[3]) ? date : null;
    }

    match = text.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})(?:[ T].*)?$/);
    if (match) {
        let day = Number(match[1]);
        let month = Number(match[2]);
        if (day <= 12 && month > 12) {
            const swap = day;
            day = month;
            month = swap;
        }
        const year = Number(match[3]);
        const date = new Date(year, month - 1, day);
        return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
            ? date
            : null;
    }

    const parsed = new Date(text);
    return Number.isNaN(parsed.getTime())
        ? null
        : new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

function academicCalendarDateKey(date) {
    return date.getFullYear() + '-' +
        String(date.getMonth() + 1).padStart(2, '0') + '-' +
        String(date.getDate()).padStart(2, '0');
}

function renderAcademicCalendar(container, items) {
    const viewDate = new Date(academicCalendarViewDate.getFullYear(), academicCalendarViewDate.getMonth(), 1);
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const monthTitle = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(viewDate);
    const today = new Date();
    const todayKey = academicCalendarDateKey(today);
    const firstWeekdayOffset = (new Date(year, month, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const numberOfCells = Math.ceil((firstWeekdayOffset + daysInMonth) / 7) * 7;
    const eventsByDate = Object.create(null);

    normalizeListResponse(items).filter(item => item && typeof item === 'object').forEach(item => {
        const dateValue = portalValue(item, ['date', 'eventDate', 'startDate', 'datetime']);
        const date = academicCalendarDate(dateValue);
        if (!date) return;
        const key = academicCalendarDateKey(date);
        if (!eventsByDate[key]) eventsByDate[key] = [];
        eventsByDate[key].push(item);
    });

    const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const weekdayMarkup = weekdays.map(day =>
        '<div class="academic-calendar-weekday" role="columnheader">' + day + '</div>'
    ).join('');
    let weeksMarkup = '';
    for (let start = 0; start < numberOfCells; start += 7) {
        let daysMarkup = '';
        for (let offset = 0; offset < 7; offset++) {
            const index = start + offset;
            const date = new Date(year, month, 1 - firstWeekdayOffset + index);
            const dateKey = academicCalendarDateKey(date);
            const isCurrentMonth = date.getMonth() === month;
            const isToday = isCurrentMonth && dateKey === todayKey;
            const label = new Intl.DateTimeFormat(undefined, {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                year: 'numeric'
            }).format(date);
            const dayEvents = eventsByDate[dateKey] || [];
            const eventMarkup = dayEvents.map(item => {
                const title = portalValue(item, ['title', 'name', 'topic', 'event', 'eventName', 'subject']) || 'Calendar event';
                const rawLink = portalResourceLink(item);
                const link = rawLink ? safeUrl(rawLink) : '';
                return link
                    && link !== '#'
                    ? '<a class="academic-calendar-event" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer" title="' + esc(title) + '">' + esc(title) + '</a>'
                    : '<span class="academic-calendar-event" title="' + esc(title) + '">' + esc(title) + '</span>';
            }).join('');
            daysMarkup += '<div class="academic-calendar-day' + (isCurrentMonth ? '' : ' is-outside-month') +
                (isToday ? ' is-today' : '') + '" role="gridcell" aria-label="' + esc(label) +
                '"' + (isToday ? ' aria-current="date"' : '') + '><time class="academic-calendar-date" datetime="' +
                dateKey + '">' + date.getDate() + '</time><div class="academic-calendar-events">' + eventMarkup + '</div></div>';
        }
        weeksMarkup += '<div class="academic-calendar-week" role="row">' + daysMarkup + '</div>';
    }

    container.innerHTML =
        '<section class="academic-calendar-card" aria-label="Academic calendar">' +
        '<header class="academic-calendar-header">' +
        '<div><p class="academic-calendar-eyebrow">ACADEMIC CALENDAR</p>' +
        '<h2 class="academic-calendar-month" aria-live="polite">' + esc(monthTitle) + '</h2></div>' +
        '<div class="academic-calendar-controls" role="group" aria-label="Calendar navigation">' +
        '<button type="button" class="academic-calendar-control" data-calendar-action="prev" aria-label="Previous month">&lt; Prev</button>' +
        '<button type="button" class="academic-calendar-control academic-calendar-today" data-calendar-action="today">Today</button>' +
        '<button type="button" class="academic-calendar-control" data-calendar-action="next" aria-label="Next month">Next &gt;</button>' +
        '</div></header>' +
        '<div class="academic-calendar-grid" role="grid" aria-label="' + esc(monthTitle) + '">' +
        '<div class="academic-calendar-weekdays" role="row">' + weekdayMarkup + '</div>' +
        '<div class="academic-calendar-weeks">' + weeksMarkup + '</div></div></section>';

    container.querySelectorAll('[data-calendar-action]').forEach(button => {
        button.addEventListener('click', () => {
            const action = button.dataset.calendarAction;
            if (action === 'today') {
                academicCalendarViewDate = new Date();
            } else {
                const direction = action === 'prev' ? -1 : 1;
                academicCalendarViewDate = new Date(year, month + direction, 1);
            }
            renderAcademicCalendar(container, items);
        });
    });
}

/* ============================ WELCOME POP-UP ============================ */
const isStudent = () => getUserRole(currentUser, studentData.details) === 'STUDENT';
const annKey = a => 'a|' + a.sem + '|' + a.title + '|' + a.date;
const NT = { fresh: {} };
const todayLocal = () => { const d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
function goTo(t) {
    if (t === 'ann') return showStudentAnnouncements(document.getElementById('btnStuAnn'));
    if (t === 'tasks') return showTasks(false);
}

let popReturn = null, popGoFn = null;
function openPopup(o) {
    $('popIcon').textContent = o.icon; $('popTitle').textContent = o.title; $('popSub').textContent = o.sub || '';
    $('popBody').innerHTML = o.html;
    const g = $('popGo');
    if (o.goLabel) { g.textContent = o.goLabel; g.classList.remove('hidden'); popGoFn = o.go; } else { g.classList.add('hidden'); popGoFn = null; }
    popReturn = document.activeElement;
    const popup = $('popup');
    if (popup.parentElement !== document.body) document.body.appendChild(popup);
    popup.classList.remove('hidden');
    $('popBody').scrollTop = 0;
    $('popClose').focus();
}
function closePopup() {
    $('popup').classList.add('hidden');
    try { if (popReturn && popReturn.focus) popReturn.focus(); } catch (e) { /* ignore */ }
}
$('popClose').addEventListener('click', closePopup);
$('popGo').addEventListener('click', () => { const f = popGoFn; closePopup(); if (f) f(); });
$('popup').addEventListener('click', e => { if (e.target === $('popup')) closePopup(); });
document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (!$('popup').classList.contains('hidden')) closePopup(); }
    if (e.key === 'Tab' && !$('popup').classList.contains('hidden')) {
        const f = Array.prototype.filter.call($('popup').querySelectorAll('button'), b => b.offsetParent !== null);
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
});

function showLoginPopup() { if (isStudent()) popupStudent(); else popupStaff(); }

function popupStudent() {
    const items = announcementsForCurrentRole(studentData.announcements);
    const sem = studentAnnouncementSemesterValue();
    if (!items.length) return;
    const shown = items.slice(0, 8);
    const html = shown.map(a => {
        const semester = announcementSemesterValue(a);
        const all = normalizeSem(semester) === 'all', isNew = !!NT.fresh[annKey(a)];
        return '<div class="nt-card ' + (all ? 'nt-red' : 'nt-blue') + '"><div class="nt-row"><span class="nt-pill">' + esc(announcementSemesterLabel(semester) || 'Notice') + '</span>' + (isNew ? '<span class="nt-pill nt-new">NEW</span>' : '') + '</div>' +
            '<h3>' + esc(a.title) + '</h3><p>' + esc(a.message) + '</p>' +
            (a.link ? '<a href="' + esc(safeUrl(a.link)) + '" target="_blank" rel="noopener noreferrer">Open link</a>' : '') +
            '<small>' + esc(a.by) + ' &middot; ' + esc(a.date) + '</small></div>';
    }).join('') + (items.length > shown.length ? '<p class="nt-hint">+ ' + (items.length - shown.length) + ' more in Announcements</p>' : '');
    openPopup({ icon: '\u{1F4E2}', title: 'Announcements', sub: 'Hello ' + (currentUser.name || '') + (sem ? ', here is the latest for Semester ' + sem : ''), html: html, goLabel: 'Open all announcements', go: () => goTo('ann') });
}

async function popupStaff() {
    const hod = isHodAdmin(), me = String(currentUser.email || '').toLowerCase();
    openPopup({ icon: '\u{1F5C2}️', title: 'Work assigned to you', sub: 'Hello ' + (currentUser.name || ''), html: '<p class="nt-hint">Fetching your work...</p>', goLabel: hod ? 'Open Faculty Tasks' : 'Open My Tasks', go: () => goTo('tasks') });
    let tasks = [];
    try { tasks = normalizeTasksResponse(await fetchTabResponse('getTasks', {}, false)); } catch (e) { /* show what we have */ }
    if ($('popup').classList.contains('hidden')) return;
    const today = todayLocal(), card = (t, who) => {
        const over = t.due && t.due < today, due = t.due === today;
        return '<div class="nt-card ' + (over ? 'nt-red' : 'nt-amber') + '"><div class="nt-row">' + (over ? '<span class="nt-pill nt-new">OVERDUE</span>' : due ? '<span class="nt-pill nt-new">DUE TODAY</span>' : '<span class="nt-pill">PENDING</span>') + '</div>' +
            '<h3>' + esc(t.title) + '</h3>' + (t.desc ? '<p>' + esc(t.desc.length > 160 ? t.desc.slice(0, 160) + '...' : t.desc) + '</p>' : '') +
            '<small>' + esc(who) + (t.due ? ' &middot; Due ' + esc(t.due) : '') + '</small></div>';
    };
    const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999');
    const mine = tasks.filter(t => t.email === me && t.status !== 'Submitted').sort(byDue);
    let html = '';
    if (mine.length) html += '<h4 class="nt-h">Pending work (' + mine.length + ')</h4>' + mine.slice(0, 6).map(t => card(t, 'Assigned by ' + (t.by || 'HOD'))).join('') + (mine.length > 6 ? '<p class="nt-hint">+ ' + (mine.length - 6) + ' more in My Tasks</p>' : '');
    else if (hod) {
        const pend = tasks.filter(t => t.status !== 'Submitted').sort(byDue);
        html += '<h4 class="nt-h">Tasks waiting on faculty (' + pend.length + ')</h4>' + (pend.length ? pend.slice(0, 5).map(t => card(t, 'Assigned to ' + (t.faculty || t.email))).join('') + (pend.length > 5 ? '<p class="nt-hint">+ ' + (pend.length - 5) + ' more in Faculty Tasks</p>' : '') : '<p class="nt-hint">Every assigned task has been submitted.</p>');
    } else html += '<p class="nt-hint">You have no pending tasks right now.</p>';
    mentorSems = normalizeListResponse(mentorSems);
    bootSubjects = normalizeListResponse(bootSubjects).filter(s => s && typeof s === 'object');
    if (mentorSems.length) html += '<h4 class="nt-h">Mentor duty</h4><div class="nt-card nt-blue"><h3>You are the mentor of ' + mentorSems.map(s => 'Semester ' + s).join(', ') + '</h3><p>You can post announcements and approve profile updates for these students.</p></div>';
    if (bootSubjects.length) html += '<h4 class="nt-h">Subjects assigned (' + bootSubjects.length + ')</h4><div class="nt-chips">' + bootSubjects.slice(0, 12).map(s => '<span>' + esc((s.sem || s.semester ? 'Sem ' + (s.sem || s.semester) + ' · ' : '') + (s.code || s.subjectCode || '') + ' ' + (s.name || s.title || '')) + '</span>').join('') + '</div>';
    $('popBody').innerHTML = html;
    $('popSub').textContent = 'Hello ' + (currentUser.name || '') + (mine.length ? ', you have ' + mine.length + ' pending' : '');
}

/* ============================ PROFILE MODULE ============================ */
READ_ACTIONS.push('getMyProfile', 'getStudentProfile', 'getProfileRequests');

// extend the existing view-switcher and boot code (no other edits needed)
const _hideViews = hideAllViews;
hideAllViews = function () { _hideViews(); ['studentProfilePanel', 'staffProfilePanel'].forEach(id => $(id).classList.add('hidden')); };
function staffProfilesAvailableToRole(role) {
    return ['FACULTY', 'HOD', 'ADMIN'].indexOf(String(role || '').toUpperCase()) >= 0;
}
const _applyBoot = applyBoot;
applyBoot = function (b, role) {
    _applyBoot(b, role);
    if (staffProfilesAvailableToRole(role)) {
        $('btnStaffProf').classList.remove('hidden');
        apiCall('getProfileRequests').then(l => setPfBadge(l.length)).catch(() => {});
    } else {
        $('btnStaffProf').classList.add('hidden');
    }
};
function setPfBadge(n) { const b = $('pfBadge'); if (n > 0) { b.innerText = n; b.classList.remove('hidden'); } else b.classList.add('hidden'); }

const PF_TITLES = { Basic: 'Basic Details', Family: 'Family', '10th': '10th Details', '12th': '12th Details', Diploma: 'Diploma (Polytechnic)', PG: 'Graduation (PG students)',
    Entrance: 'Entrance Exam', Academic: 'Semester Results (SGPA / Backlogs)', Skills: 'Skill Certification', Contact: 'Contact & IDs', Address: 'Address', Career: 'Career' };
const statusPill = s => '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full ' +
    ({ Approved: 'bg-green-100 text-green-700', Verified: 'bg-green-100 text-green-700', Rejected: 'bg-red-100 text-red-700' }[s] || 'bg-yellow-100 text-yellow-700') + '">' + esc(s) + '</span>';

function profileFieldGroup(key) {
    const name = String(key || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (/father|mother|parent|guardian|family/.test(name)) return 'Family';
    if (/10th|tenth|ssc|highschool|class10/.test(name)) return '10th';
    if (/12th|twelfth|hsc|intermediate|class12/.test(name)) return '12th';
    if (/diploma|polytechnic/.test(name)) return 'Diploma';
    if (/postgraduation|undergraduation|graduation|degree|pgcourse|ugcourse/.test(name)) return 'PG';
    if (/entrance|jee|cet|entranceexam/.test(name)) return 'Entrance';
    if (/sgpa|cgpa|backlog|semesterresult|academic/.test(name)) return 'Academic';
    if (/skill|certificate|achievement|sport/.test(name)) return 'Skills';
    if (/address|city|state|pincode|postalcode/.test(name)) return 'Address';
    if (/career|placement|internship|company|job/.test(name)) return 'Career';
    if (/aadhar|aadhaar|mobile|phone|email|contact|identity/.test(name)) return 'Contact';
    return 'Basic';
}

function profileFieldEditableForStudent(field) {
    const key = String(field && field.k || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const label = String(field && field.l || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const group = field && field.g || profileFieldGroup(field && (field.k || field.l));
    const names = [key, label];
    const has = pattern => names.some(name => pattern.test(name));

    if (names.indexOf('bloodgroup') !== -1) return true;
    if (has(/^(skillcertification(name)?|certificationagency(name)?|durationofthecourse|durationofcourse)$/) ||
        (group === 'Skills' && has(/^(courseduration|certificationduration)$/))) return true;
    if (has(/^(aadhar|aadharnumber|aadhaar|aadhaarnumber|pan|pannumber|email|emailid|studentemail|studentemailid|studentcontactnumber|studentphone(number)?|studentmobile(number)?|studentwhatsapp(number)?|parents?contact(number)?|parents?phone(number)?|parents?mobile(number)?)$/)) return true;
    if (group === 'Address' && has(/^(city|state|pincode|postalcode|zipcode)$/)) return true;
    if (has(/^(permanentaddress|currentaddress)$/) ||
        (group === 'Career' && has(/^(gapinstudies|dreamcompany)$/)) ||
        has(/^(gapinstudies|dreamcompany)$/)) return true;
    return false;
}

function profileFieldLabel(key) {
    return String(key || '')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/[_-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function normalizeProfileViewData(profile) {
    const data = profile && typeof profile === 'object' && !Array.isArray(profile) ? profile : {};
    const meta = normalizeListResponse(data.meta).filter(field => field && typeof field === 'object');
    const values = data.values && typeof data.values === 'object' && !Array.isArray(data.values)
        ? data.values
        : {};
    if (meta.length) return Object.assign({}, data, { meta: meta, values: values });

    const source = Object.keys(values).length
        ? values
        : data.details && typeof data.details === 'object' && !Array.isArray(data.details)
            ? data.details
            : data;
    const hidden = /^(?:password.*|pwd|token.*|secret.*|credential.*|hash|role|userrole|loginid|username|createdat|updatedat|timestamp)$/i;
    const fields = Object.keys(source).filter(key =>
        !String(key).startsWith('_') &&
        !hidden.test(key.replace(/[^a-z0-9]/gi, '')) &&
        (typeof source[key] === 'string' || typeof source[key] === 'number' || typeof source[key] === 'boolean')
    );
    return Object.assign({}, data, {
        meta: fields.map(key => ({ k: key, l: profileFieldLabel(key), g: profileFieldGroup(key) })),
        values: source
    });
}

function pfSections(meta, vals, editable) {
    meta = normalizeListResponse(meta).filter(f => f && typeof f === 'object');
    vals = vals && typeof vals === 'object' && !Array.isArray(vals) ? vals : {};
    return Object.keys(PF_TITLES).map(g => {
const fs = meta.filter(f => f.g === g);
if (!fs.length) return '';
if (!editable && fs.every(f => !vals[f.k])) return '';
return '<div class="pf-section-card bg-white border rounded-xl shadow-sm p-4 mb-4"><h3 class="pf-section-title font-bold text-gray-800 border-b pb-2 mb-3">' + esc(PF_TITLES[g]) + '</h3><div class="grid grid-cols-1 md:grid-cols-2 gap-3">' +
    fs.map(f => {
        const v = vals[f.k] || '';
    if (editable && profileFieldEditableForStudent(f)) return '<label class="pf-field-label text-xs font-bold text-gray-500">' + esc(f.l) + ' <span class="pf-edit-hint text-green-600">(you can edit)</span><input data-k="' + esc(f.k) + '" data-old="' + esc(v) + '" value="' + esc(v) + '" class="pf-in mt-1 w-full p-2 border rounded text-sm font-normal text-gray-800"></label>';
    if (editable) return '<label class="pf-field-label text-xs font-bold text-gray-500">' + esc(f.l) + ' <i class="fas fa-lock text-gray-400 ml-1" aria-label="Locked"></i><input value="' + esc(v) + '" disabled readonly aria-readonly="true" class="pf-locked mt-1 w-full p-2 border border-gray-200 rounded text-sm font-normal text-gray-500 bg-gray-100 cursor-not-allowed"></label>';
        return '<div class="pf-field"><div class="pf-field-label text-xs font-bold text-gray-500">' + esc(f.l) + (editable ? ' <i class="fas fa-lock text-gray-300"></i>' : '') + '</div><div class="pf-view-value text-sm text-gray-800 p-2 bg-gray-50 border rounded min-h-[36px] break-words">' + esc(v || '-') + '</div></div>';
    }).join('') + '</div></div>';
    }).join('');
}

function pfFileRows(files, canReview) {
    files = normalizeListResponse(files).filter(f => f && typeof f === 'object');
    if (!files.length) return '<p class="text-sm text-gray-400 italic">No files uploaded.</p>';
    return files.map(f => '<div class="pf-file-card bg-white border rounded-lg p-3 flex flex-col md:flex-row md:items-center gap-2" data-fid="' + esc(f.id) + '">' +
'<div class="flex-1 min-w-0"><div class="flex flex-wrap items-center gap-2"><span class="text-[10px] font-bold bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full">' + esc(f.cat) + '</span>' + statusPill(f.status) +
'<b class="text-sm text-gray-800 break-words">' + esc(f.title) + '</b></div>' +
'<p class="pf-file-meta text-[11px] text-gray-400 mt-1">' + esc(f.date) + (f.by ? ' · reviewed by ' + esc(f.by) : '') + (f.remark ? ' · Remark: ' + esc(f.remark) : '') + '</p></div>' +
(f.link ? '<a href="' + esc(safeUrl(f.link)) + '" target="_blank" rel="noopener noreferrer" class="text-xs text-blue-600 underline whitespace-nowrap"><i class="fas fa-external-link-alt mr-1"></i>Open</a>' : '') +
(canReview ? '<input class="pf-rem p-1 border rounded text-xs" placeholder="Remark (needed to reject)"><button class="pf-fv bg-green-600 text-white text-xs px-3 py-1 rounded font-bold" data-d="Verified">Verify</button><button class="pf-fv bg-red-500 text-white text-xs px-3 py-1 rounded font-bold" data-d="Rejected">Reject</button>' : '') +
'</div>').join('');
}

const STUDENT360_SECTIONS = [
    { id: 'personal', label: 'Personal & Contact' },
    { id: 'schooling', label: 'Schooling & Entrance (10th/12th/JEE)' },
    { id: 'mentor', label: 'Mentor Reviews' },
    { id: 'achievements', label: 'Certifications, Projects & Internships' },
    { id: 'placement', label: 'Placement & Career Links' },
    { id: 'subjects', label: 'Subjects & Assessments' }
];
let student360CurrentResults = [];
let student360CurrentRecord = null;
let student360SearchRequestId = 0;
let student360SubjectsEditor = null;

function student360ParseJson(value) {
    if (value && typeof value === 'object') return value;
    const text = String(value || '').trim();
    if (!text) return null;
    try { return JSON.parse(text); } catch (error) { return null; }
}

function student360DisplayValue(value) {
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'object') {
        try { return JSON.stringify(value, null, 2); } catch (error) { return String(value); }
    }
    return String(value);
}

function student360Initials(value) {
    const names = String(value || '').trim().split(/\s+/).filter(Boolean);
    if (!names.length) return 'ST';
    return (names.length > 1
        ? names[0].charAt(0) + names[names.length - 1].charAt(0)
        : names[0].slice(0, 2)).toUpperCase();
}

function student360Field(label, value, valueClass) {
    return '<div data-student360-field-card class="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3.5" style="border-color:#e2e8f0;background:#f8fafc;overflow-wrap:anywhere;">' +
        '<dt class="text-[11px] font-bold uppercase tracking-wide text-slate-500">' + esc(label) + '</dt>' +
        '<dd class="mt-1 min-w-0 whitespace-pre-wrap break-words text-sm leading-5 text-slate-800 ' +
        esc(valueClass || '') + '" style="min-width:0;overflow-wrap:anywhere;">' +
        esc(student360DisplayValue(value)) + '</dd></div>';
}

function student360SensitiveField(label, field, value) {
    if (!value) return student360Field(label, value);
    if (!isHodAdmin()) return student360Field(label, student360SensitiveMask(field));
    return '<div data-student360-field-card class="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3.5" style="border-color:#e2e8f0;background:#f8fafc;overflow-wrap:anywhere;">' +
        '<dt class="text-[11px] font-bold uppercase tracking-wide text-slate-500">' + esc(label) + '</dt>' +
        '<dd class="mt-1 flex min-w-0 flex-wrap items-center gap-2 text-sm text-slate-800" style="min-width:0;overflow-wrap:anywhere;">' +
        '<span data-student360-sensitive-value="' + field + '">' + student360SensitiveMask(field) + '</span>' +
        '<button type="button" class="rounded border border-slate-300 px-2 py-1 text-xs font-bold text-blue-700" ' +
        'data-student360-sensitive-toggle="' + field + '" aria-pressed="false">Reveal</button></dd></div>';
}

function student360SensitiveMask(field) {
    return field === 'Aadhaar_No' ? '•••• •••• ••••' : '••••••••••';
}

function student360NormalizedKey(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function student360InfoValue(info, aliases) {
    if (!info || typeof info !== 'object') return '';
    const keys = Object.keys(info);
    const wanted = aliases.map(student360NormalizedKey);
    const match = keys.find(key => wanted.indexOf(student360NormalizedKey(key)) >= 0);
    return match === undefined ? '' : info[match];
}

function student360InfoObject(value) {
    const parsed = student360ParseJson(value);
    if (parsed && typeof parsed === 'object') return parsed;
    if (typeof value !== 'string') return null;
    const info = {};
    value.split(/[;,\n|]+/).forEach(part => {
        const pair = part.match(/^\s*([^:=]+?)\s*[:=]\s*(.+?)\s*$/);
        if (pair) info[pair[1]] = pair[2];
    });
    return Object.keys(info).length ? info : null;
}

function student360StructuredInfo(title, value, fields, rawFallbackIndex) {
    const info = student360InfoObject(value);
    const additionalIndex = fields.findIndex(field =>
        field.aliases.map(student360NormalizedKey).indexOf('additionaldetails') >= 0
    );
    const fieldHtml = fields.map((field, index) => {
        const extracted = student360InfoValue(info, field.aliases);
        return student360Field(field.label,
            extracted !== '' ? extracted
                : !info && index === additionalIndex ? value
                    : !info && index === rawFallbackIndex ? value : extracted);
    }).join('');
    const details = info && additionalIndex < 0
        ? Object.keys(info).some(key => fields.every(field =>
            field.aliases.map(student360NormalizedKey).indexOf(student360NormalizedKey(key)) < 0
        ))
            ? student360Field('Additional details', info) : ''
        : !info && !fields.some(field => field.aliases.map(student360NormalizedKey)
            .indexOf('additionaldetails') >= 0) && value && rawFallbackIndex !== 0
                ? student360Field('Additional details', value) : '';
    return '<section data-student360-detail-card class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" style="border-color:#e2e8f0;"><h4 class="mb-3 text-sm font-extrabold text-slate-800">' +
        esc(title) + '</h4><dl class="grid grid-cols-1 gap-3 sm:grid-cols-3">' + fieldHtml + details + '</dl></section>';
}

function student360CareerLink(label, value) {
    if (typeof value !== 'string' || !/^https:\/\/\S+$/i.test(value)) {
        return student360Field(label, value);
    }
    return '<div class="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3.5" style="border-color:#e2e8f0;background:#f8fafc;overflow-wrap:anywhere;">' +
        '<dt class="text-[11px] font-bold uppercase tracking-wide text-slate-500">' + esc(label) + '</dt>' +
        '<dd class="mt-1 min-w-0 break-all text-sm"><a class="font-semibold text-blue-700 underline" href="' +
        esc(safeUrl(value)) + '" target="_blank" rel="noopener noreferrer">' + esc(value) + '</a></dd></div>';
}

function student360BatchLabel(value) {
    return student360DisplayValue(value).replace(/(\d{4})\s*[-–—]\s*(\d{4})/, '$1–$2');
}

function student360FormatUpdatedAt(value) {
    if (!value) return '';
    const date = value instanceof Date ? new Date(value.getTime()) : new Date(String(value));
    if (!Number.isFinite(date.getTime())) return student360DisplayValue(value);
    return new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC'
    }).format(date);
}

function student360BacklogMeta(value) {
    if (value === null || value === undefined || String(value).trim() === '' ||
        String(value).trim() === '—' || String(value).trim() === '-') {
        return { label: '—', classes: 'bg-slate-100 text-slate-500' };
    }
    const text = String(value).trim();
    if (/^(0+|none|no|nil|n\/a)$/i.test(text)) {
        return { label: 'None', classes: 'bg-emerald-100 text-emerald-800' };
    }
    return { label: text, classes: 'bg-rose-100 text-rose-800' };
}

function student360MetricCard(label, value, accent, valueClass, isBacklog, accentName) {
    const displayed = isBacklog
        ? student360BacklogMeta(value)
        : { label: student360DisplayValue(value), classes: '' };
    const valueHtml = isBacklog
        ? '<strong class="mt-2 inline-flex max-w-full items-center rounded-full px-3 py-1 text-base font-bold leading-5 ' +
            displayed.classes + '" data-student360-backlog data-status="' +
            (displayed.label === 'None' ? 'none' : displayed.label === '—' ? 'unknown' : 'active') +
            '">' + esc(displayed.label) + '</strong>'
        : '<strong class="mt-2 block min-w-0 break-words text-base font-bold leading-5 text-slate-900 ' +
            esc(valueClass || '') + '" style="min-width:0;overflow-wrap:anywhere;">' +
            esc(displayed.label) + '</strong>';
    return '<div data-student360-kpi data-accent="' + esc(accentName || 'blue') +
        '" class="flex h-full min-h-[98px] min-w-0 flex-col rounded-xl border border-slate-200 border-l-4 border-t-2 bg-white p-3.5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md ' +
        accent + '" style="box-sizing:border-box;min-width:0;overflow-wrap:anywhere;">' +
        '<span class="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">' + esc(label) +
        '</span>' + valueHtml + '</div>';
}

function student360SemesterRows(record) {
    const raw = student360ParseJson(record.Sem_SGPA_JSON);
    const map = {};
    if (Array.isArray(raw)) {
        raw.forEach(item => {
            if (!item || typeof item !== 'object') return;
            const sem = String(item.sem || item.semester || item.Sem || '').replace(/\D/g, '');
            if (sem) map[sem] = item;
        });
    } else if (raw && typeof raw === 'object') {
        Object.keys(raw).forEach(key => {
            const sem = String(key).replace(/\D/g, '');
            if (sem) map[sem] = raw[key];
        });
    }
    return Array.from({ length: 8 }, (_, index) => {
        const sem = String(index + 1);
        const item = map[sem];
        const details = item && typeof item === 'object' ? item : {};
        const backlogValue = details.backlogs !== undefined ? details.backlogs
            : details.Backlogs !== undefined ? details.Backlogs
                : details.activeBacklogs !== undefined ? details.activeBacklogs : '—';
        const sgpaValue = details.sgpa !== undefined ? details.sgpa
            : details.SGPA !== undefined ? details.SGPA
                : typeof item === 'string' || typeof item === 'number' ? item : '—';
        const backlog = student360BacklogMeta(backlogValue);
        const emptySgpa = sgpaValue === '' || sgpaValue === null || sgpaValue === undefined ||
            sgpaValue === '—' || sgpaValue === '-';
        return '<tr class="' + (index % 2 ? 'bg-slate-50/80' : 'bg-white') + '">' +
            '<th class="border-t border-slate-100 px-3 py-1.5 text-left text-xs font-semibold text-slate-600">Sem ' +
            sem + '</th><td class="border-t border-slate-100 px-3 py-1.5 text-center text-sm font-medium ' +
            (emptySgpa || sgpaValue === '—' || sgpaValue === '-' ? 'text-slate-400' : 'text-slate-800') +
            '"><span data-student360-sgpa-pill data-empty="' + String(emptySgpa) + '">' +
            esc(student360DisplayValue(sgpaValue)) + '</span>' +
            '</td><td class="border-t border-slate-100 px-3 py-1.5 text-center"><span data-student360-backlog data-status="' +
            (backlog.label === 'None' ? 'none' : backlog.label === '—' ? 'unknown' : 'active') +
            '" class="inline-flex max-w-full items-center rounded-full px-2.5 py-0.5 text-xs font-bold ' +
            backlog.classes + '">' + esc(backlog.label) + '</span></td></tr>';
    }).join('');
}

const STUDENT360_SUBJECT_FIELDS = [
    { key: 'Subject_Code', label: 'Subject Code' },
    { key: 'Subject_Name', label: 'Subject Name' },
    { key: 'Subject_Type', label: 'Subject Type' },
    { key: 'Credits', label: 'Credits' },
    { key: 'Faculty', label: 'Faculty' },
    { key: 'Attendance_Percent', label: 'Attendance %' },
    { key: 'Attended', label: 'Attended' },
    { key: 'Conducted', label: 'Conducted' },
    { key: 'MST_1', label: 'MST-1', maxKey: 'MST_1_Max', defaultMax: '' },
    { key: 'MST_2', label: 'MST-2', maxKey: 'MST_2_Max', defaultMax: '' },
    { key: 'Assignment', label: 'Assignment', maxKey: 'Assignment_Max', defaultMax: '5' },
    { key: 'Quiz', label: 'Quiz', maxKey: 'Quiz_Max', defaultMax: '5' },
    { key: 'Practical_Lab', label: 'Practical / Lab', maxKey: 'Practical_Lab_Max', defaultMax: '10' },
    { key: 'Internal_Total', label: 'Internal Total' },
    { key: 'Remarks', label: 'Remarks' }
];

const STUDENT360_SUBJECT_LEGACY_MARKS = {
    Assignment: [
        { key: 'Assignment_1', maxKey: 'Assignment_1_Max' },
        { key: 'Assignment_2', maxKey: 'Assignment_2_Max' },
        { key: 'assignment1', maxKey: 'assignment1Max' },
        { key: 'assignment1', maxKey: 'assignment1_max' },
        { key: 'assignment2', maxKey: 'assignment2Max' },
        { key: 'assignment2', maxKey: 'assignment2_max' }
    ],
    Quiz: [
        { key: 'Quiz_1', maxKey: 'Quiz_1_Max' },
        { key: 'Quiz_2', maxKey: 'Quiz_2_Max' },
        { key: 'quiz1', maxKey: 'quiz1Max' },
        { key: 'quiz1', maxKey: 'quiz1_max' },
        { key: 'quiz2', maxKey: 'quiz2Max' },
        { key: 'quiz2', maxKey: 'quiz2_max' }
    ]
};

function student360SubjectStoredMark(subject, field) {
    if (subject && Object.prototype.hasOwnProperty.call(subject, field.key)) {
        return {
            value: subject[field.key],
            max: field.maxKey ? subject[field.maxKey] : undefined,
            legacy: false
        };
    }
    const legacyMarks = STUDENT360_SUBJECT_LEGACY_MARKS[field.key] || [];
    for (let index = 0; index < legacyMarks.length; index++) {
        const legacy = legacyMarks[index];
        if (subject && subject[legacy.key] !== undefined && subject[legacy.key] !== null &&
            String(subject[legacy.key]).trim() !== '') {
            const legacyMax = legacyMarks.find(candidate =>
                candidate.key === legacy.key && candidate.maxKey &&
                subject[candidate.maxKey] !== undefined && subject[candidate.maxKey] !== null
            );
            return {
                value: subject[legacy.key],
                max: legacyMax ? subject[legacyMax.maxKey] : undefined,
                legacy: true
            };
        }
    }
    return {
        value: subject && subject[field.key],
        max: subject && field.maxKey ? subject[field.maxKey] : undefined,
        legacy: false
    };
}

function student360SubjectSemester(record) {
    return student360SemesterNumber(record && record._subjectsSelectedSemester, '') ||
        student360SemesterNumber(record && record.Current_Sem, '') || '1';
}

function student360SubjectsForSemester(record, semester) {
    const parsed = student360ParseJson(record && record.Subjects_Performance_JSON);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return [];
    const rows = parsed[semester] || parsed['Sem ' + semester] || [];
    return Array.isArray(rows) ? rows.filter(row => row && typeof row === 'object' && !Array.isArray(row)) : [];
}

function student360SubjectValue(subject, key) {
    const field = STUDENT360_SUBJECT_FIELDS.find(item => item.key === key);
    const mark = field && field.maxKey
        ? student360SubjectStoredMark(subject, field)
        : { value: subject && subject[key] };
    const value = mark.value;
    if (value === undefined || value === null || value === '') return '—';
    if (key === 'Attendance_Percent') return String(value).replace(/%$/, '') + '%';
    if (field && field.maxKey && /^-?\d+(?:\.\d+)?$/.test(String(value).trim())) {
        const storedMax = mark.max;
        const max = storedMax === undefined || storedMax === null
            ? field.defaultMax : String(storedMax).trim();
        if (max && /^-?\d+(?:\.\d+)?$/.test(max)) return String(value).trim() + '/' + max;
    }
    return student360DisplayValue(value);
}

function student360SubjectCard(subject) {
    const title = subject.Subject_Name || subject.Subject_Code || 'Subject';
    const attendanceDetails = [subject.Attended, subject.Conducted].filter(value =>
        value !== undefined && value !== null && String(value).trim() !== ''
    );
    const fields = STUDENT360_SUBJECT_FIELDS.filter(field =>
        !['Subject_Name', 'Subject_Code', 'Attended', 'Conducted'].includes(field.key)
    ).map(field =>
        '<div class="min-w-0"><dt class="text-[10px] font-bold uppercase tracking-wide text-slate-500">' +
        esc(field.label) + '</dt><dd class="mt-0.5 break-words text-sm text-slate-800">' +
        esc(student360SubjectValue(subject, field.key)) + '</dd></div>'
    ).join('');
    return '<article class="min-w-0 rounded-lg border border-slate-200 bg-white p-3">' +
        '<h4 class="break-words font-bold text-slate-800">' + esc(title) + '</h4>' +
        '<p class="mb-3 mt-0.5 text-xs text-slate-500">' + esc(subject.Subject_Code || 'No subject code') +
        (attendanceDetails.length ? ' · Attended / Conducted: ' + esc(attendanceDetails.join(' / ')) : '') +
        '</p><dl class="grid min-w-0 grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">' + fields + '</dl></article>';
}

function student360SubjectsScreenSection(record) {
    const semester = student360SubjectSemester(record);
    const options = Array.from({ length: 8 }, (_, index) => String(index + 1)).map(value =>
        '<option value="' + value + '"' + (semester === value ? ' selected' : '') + '>Sem ' + value + '</option>'
    ).join('');
    const subjects = student360SubjectsForSemester(record, semester);
    return '<div class="mb-3 flex flex-wrap items-center justify-between gap-2">' +
        '<p class="text-sm text-slate-600">Semester-wise subjects, attendance and assessment summary.</p>' +
        '<label class="flex items-center gap-2 text-sm font-bold text-slate-700">Semester' +
        '<select class="rounded-md border border-slate-300 bg-white px-3 py-2" data-student360-subject-semester aria-label="Subjects and assessments semester">' +
        options + '</select></label></div>' +
        (subjects.length
            ? '<div class="grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-2">' + subjects.map(student360SubjectCard).join('') + '</div>'
            : '<p class="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-500">No subjects or assessments are recorded for Sem ' +
                semester + '.</p>');
}

function student360SubjectsPdfSection(record) {
    return Array.from({ length: 8 }, (_, index) => {
        const semester = String(index + 1);
        const subjects = student360SubjectsForSemester(record, semester);
        return '<section class="mt-3"><h3 class="mb-2 font-bold text-slate-800">Sem ' + semester + '</h3>' +
            (subjects.length
                ? '<div class="grid grid-cols-1 gap-2 sm:grid-cols-2">' +
                    subjects.map(student360SubjectCard).join('') + '</div>'
                : '<p class="text-sm text-slate-500">No subjects recorded.</p>') + '</section>';
    }).join('');
}

function student360RecordSection(record, section) {
    if (section === 'personal') {
        return '<dl class="grid grid-cols-1 gap-3 sm:grid-cols-2">' +
            student360Field('Father Name', record.Father_Name, 'capitalize') +
            student360Field('Mother Name', record.Mother_Name, 'capitalize') +
            student360Field('Date of Birth', student360NormalizeDob(record.DOB)) +
            student360Field('Gender', record.Gender, 'capitalize') +
            student360Field('Blood Group', record.Blood_Group) +
            student360Field('Admission No.', record.Admission_No) +
            student360Field('APAAR / ABC ID', record.APAAR_ABC_ID) +
            student360SensitiveField('Aadhaar', 'Aadhaar_No', record.Aadhaar_No) +
            student360SensitiveField('PAN', 'PAN_No', record.PAN_No) +
            student360Field('Mobile', record.Mobile) +
            student360Field('Email', record.Email) +
            student360Field('Parent Mobile', record.Parent_Mobile) +
            student360Field('Address', record.Address) + '</dl>';
    }
    if (section === 'schooling') {
        return '<div class="space-y-3">' +
            student360StructuredInfo('Class 10', record.Class10_Info, [
                { label: 'School / College Name', aliases: ['schoolcollegename', 'schoolname', 'college', 'collegename', 'institution'] },
                { label: 'Board', aliases: ['board', 'boardname', 'educationboard', 'class10board', 'tenthboard'] },
                { label: 'Year', aliases: ['year', 'passingyear', 'yearofpassing', 'class10year', 'tenthyear'] },
                { label: 'Percentage / Marks', aliases: ['percentagemarks', 'percentage', 'percent', 'marks', 'markspercentage', 'percentageofmarks', 'class10percentage', 'tenthpercentage'] },
                { label: 'Additional Details', aliases: ['additionaldetails', 'details', 'legacytext', 'preservedfieldsjson'] }
            ]) +
            student360StructuredInfo('Class 12', record.Class12_Info, [
                { label: 'School / College Name', aliases: ['schoolcollegename', 'schoolname', 'college', 'collegename', 'institution'] },
                { label: 'Board', aliases: ['board', 'boardname', 'educationboard', 'class12board', 'twelfthboard'] },
                { label: 'Year', aliases: ['year', 'passingyear', 'yearofpassing', 'class12year', 'twelfthyear'] },
                { label: 'Percentage / Marks', aliases: ['percentagemarks', 'percentage', 'percent', 'marks', 'markspercentage', 'percentageofmarks', 'class12percentage', 'twelfthpercentage'] },
                { label: 'Additional Details', aliases: ['additionaldetails', 'details', 'legacytext', 'preservedfieldsjson'] }
            ]) +
            student360StructuredInfo('Entrance Exam', record.JEE_Info, [
                { label: 'Exam Name', aliases: ['exam', 'examname', 'entranceexam', 'entranceexamname', 'examtype', 'name'] },
                { label: 'Marks / Percentile', aliases: ['marks', 'score', 'exammarks', 'markspercentile', 'percentile', 'percentage'] },
                { label: 'Rank', aliases: ['rank', 'allindiarank', 'air'] },
                { label: 'Additional Details', aliases: ['additionaldetails', 'details', 'legacytext', 'preservedfieldsjson'] }
            ], 0) + '</div>';
    }
    if (section === 'mentor') {
        const parsed = student360ParseJson(record.Mentor_Remarks_JSON);
        const remarks = parsed && typeof parsed === 'object' ? parsed : {};
        const predefined = [
            ['Academic Progress', ['academic', 'academicprogress', 'academics']],
            ['Attendance', ['attendance', 'attendanceandpunctuality']],
            ['Participation', ['participation', 'engagement']],
            ['Career Guidance', ['career', 'careerguidance']]
        ];
        const used = Object.create(null);
        const predefinedHtml = predefined.map(item => {
            const key = Object.keys(remarks).find(name =>
                item[1].indexOf(String(name).toLowerCase().replace(/[^a-z0-9]/g, '')) >= 0
            );
            if (key) used[key] = true;
            return student360Field(item[0], key ? remarks[key] : '');
        }).join('');
        const custom = Array.isArray(remarks) ? remarks.map((item, index) =>
            student360Field(item && (item.title || item.label) || 'Custom remark ' + (index + 1),
                item && (item.remark || item.value || item.text))
        ).join('') : Object.keys(remarks).filter(key => !used[key]).map(key =>
            student360Field(key, remarks[key])
        ).join('');
        return '<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">' + predefinedHtml + custom + '</div>';
    }
    if (section === 'achievements') {
        const certificates = normalizeListResponse(record.Certificates).filter(item => item && typeof item === 'object');
        const certHtml = certificates.length
            ? '<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">' + certificates.map(item =>
                '<article class="rounded-xl border border-blue-100 bg-gradient-to-br from-blue-50 to-white p-3.5 shadow-sm"><strong class="text-sm text-blue-900">' +
                esc(item.EventName || item.CertificateID || 'Certificate') + '</strong><p class="mt-1 text-xs text-blue-800">' +
                esc([item.Rank, item.Category, item.EventDate
                    ? student360FormatUpdatedAt(item.EventDate) : ''].filter(Boolean).join(' · ') ||
                    'Certificate record') +
                '</p></article>').join('') + '</div>'
            : '<p class="text-sm text-slate-500">No certificate records found.</p>';
        return '<h4 class="mb-2 font-bold text-slate-800">Certifications</h4>' + certHtml +
            '<dl class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">' +
            student360Field('Achievements', student360ParseJson(record.Achievements_JSON) || record.Achievements_JSON) +
            student360Field('Projects & Internships', student360ParseJson(record.Projects_Internships_JSON) || record.Projects_Internships_JSON) +
            '</dl>';
    }
    if (section === 'subjects') return student360SubjectsScreenSection(record);
    const certificates = normalizeListResponse(record.Certificates).filter(item => item && typeof item === 'object');
    const certificateSummary = certificates.length
        ? certificates.map(item => esc(item.EventName || item.CertificateID || 'Certificate')).join(', ')
        : 'No certificate records found.';
    return '<dl class="grid grid-cols-1 gap-3 sm:grid-cols-2">' +
        student360Field('Dream Company', record.Dream_Company) +
        student360CareerLink('LinkedIn', record.LinkedIn_URL) +
        student360CareerLink('GitHub', record.GitHub_URL) +
        student360CareerLink('Resume', record.Resume_URL) +
        student360Field('Other Placement Details', student360ParseJson(record.Placement_JSON) || record.Placement_JSON) +
        '</dl><section class="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm" style="border-color:#e2e8f0;">' +
        '<h4 class="font-bold text-slate-800">Certifications, Projects &amp; Internships</h4>' +
        '<p class="mt-2 text-sm text-slate-700"><strong>Certifications:</strong> ' + certificateSummary + '</p>' +
        '<dl class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">' +
        student360Field('Achievements', student360ParseJson(record.Achievements_JSON) || record.Achievements_JSON) +
        student360Field('Projects & Internships', student360ParseJson(record.Projects_Internships_JSON) || record.Projects_Internships_JSON) +
        '</dl></section>';
}

function student360PdfDocument(record) {
    const attendance = record.Attendance_Percent === '' || record.Attendance_Percent === undefined
        ? '—' : Number(record.Attendance_Percent).toFixed(1) + '%';
    const generatedDate = new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
    }).format(new Date());
    const sections = STUDENT360_SECTIONS.map(section =>
        '<section class="report-section"><h2>' + esc(section.label) + '</h2>' +
        (section.id === 'subjects'
            ? student360SubjectsPdfSection(record)
            : student360RecordSection(record, section.id)) + '</section>'
    ).join('');
    const metric = (label, value) =>
        '<div class="report-kpi"><span>' + esc(label) + '</span><strong>' +
        esc(student360DisplayValue(value)) + '</strong></div>';
    return '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<title>Student 360 Academic Profile - ' + esc(record.Enrollment_No) + '</title><style>' +
        '@page{size:A4 portrait;margin:14mm}' +
        '*{box-sizing:border-box}body{margin:0;color:#1e293b;font:10pt/1.45 Arial,Helvetica,sans-serif}' +
        '.report-header{padding:0 0 12px;border-bottom:3px solid #1e3a8a;margin-bottom:14px}' +
        '.report-header h1{margin:0;color:#172554;font-size:19pt;line-height:1.2}' +
        '.report-header p{margin:4px 0 0;color:#475569;font-size:10pt}' +
        '.report-meta{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;margin-top:12px}' +
        '.report-meta div,.report-kpi{min-width:0;padding:8px 9px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;overflow-wrap:anywhere}' +
        '.report-meta span,.report-kpi span{display:block;color:#64748b;font-size:7.5pt;font-weight:700;text-transform:uppercase;letter-spacing:.05em}' +
        '.report-meta strong,.report-kpi strong{display:block;margin-top:3px;color:#0f172a;font-size:9pt;overflow-wrap:anywhere}' +
        '.report-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;margin:12px 0 16px}' +
        '.report-kpi{border-top:2px solid #6366f1}' +
        '.report-section{margin:16px 0 0;break-inside:auto}' +
        '.report-section>h2{margin:0 0 8px;padding:6px 9px;border-left:4px solid #4f46e5;background:#eef2ff;color:#1e1b4b;font-size:12pt;break-after:avoid}' +
        '.report-section-title{margin:0;color:#1e1b4b;font-size:12pt}' +
        '.report-section h3,.report-section h4{color:#1e3a8a}' +
        '.report-section dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin:0}' +
        '.report-section dl>div{min-width:0;padding:7px 8px;border:1px solid #dbe3ee;border-radius:5px;background:#fff;break-inside:avoid;overflow-wrap:anywhere}' +
        '.report-section dt{color:#64748b;font-size:7pt;font-weight:700;letter-spacing:.04em;text-transform:uppercase}' +
        '.report-section dd{margin:3px 0 0;color:#1e293b;font-size:9pt;overflow-wrap:anywhere}' +
        'table{width:100%;border-collapse:collapse;font-size:9pt}thead{background:#e8edfb;color:#1e293b}' +
        'th,td{padding:5px 7px;border:1px solid #cbd5e1;text-align:left}tbody tr:nth-child(even){background:#f8fafc}' +
        'a{color:#1d4ed8;overflow-wrap:anywhere}button{display:none!important}' +
        '.report-section article,.report-section>section{break-inside:avoid}' +
        '@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}.report-section>h2{break-after:avoid}}' +
        '@media(max-width:620px){.report-meta,.report-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}' +
        '</style></head><body><main>' +
        '<header class="report-header"><h1>JNCT Bhopal — CSE (AI&amp;DS) | Student 360° Academic Profile</h1>' +
        '<div class="report-meta">' +
        '<div><span>Enrollment No.</span><strong>' + esc(record.Enrollment_No) + '</strong></div>' +
        '<div><span>Batch</span><strong>' + esc(student360BatchLabel(record.Batch_Session)) + '</strong></div>' +
        '<div><span>Scholar No.</span><strong>' + esc(record.Scholar_No) + '</strong></div>' +
        '<div><span>Generated</span><strong>' + esc(generatedDate) + '</strong></div>' +
        '</div></header><section><h2 class="report-section-title">KPI Summary</h2><div class="report-kpis">' +
        metric('CGPA', record.CGPA) +
        metric('Active Backlogs', student360BacklogMeta(record.Active_Backlogs).label) +
        metric('Attendance', attendance) +
        metric('Dream Company', record.Dream_Company) +
        '</div></section><section class="report-section"><h2>Semester-wise SGPA &amp; Backlogs</h2>' +
        '<table><thead><tr><th>Semester</th><th>SGPA</th><th>Backlogs</th></tr></thead><tbody>' +
        student360SemesterRows(record) + '</tbody></table></section>' + sections +
        '</main></body></html>';
}

function student360CanEdit(record) {
    if (isHodAdmin()) return true;
    const role = String(currentUser.role || getUserRole(currentUser)).toUpperCase();
    return role === 'FACULTY';
}

function openStudent360Pdf(record) {
    const printWindow = window.open('about:blank', '_blank');
    if (!printWindow) {
        showError('The PDF report could not open. Allow pop-ups for this site and try again.');
        return;
    }
    try {
        printWindow.document.open();
        printWindow.document.write(student360PdfDocument(record));
        printWindow.document.close();
        printWindow.focus();
        window.setTimeout(() => printWindow.print(), 350);
    } catch (error) {
        printWindow.close();
        showError('Could not prepare the Student 360 PDF: ' + String(error.message || error));
    }
}

function renderStudent360Card(record, target) {
    student360CurrentRecord = record;
    const canEdit = student360CanEdit(record);
    const cardTarget = typeof target === 'string' ? $(target) : target || $('student360Card');
    const tabs = STUDENT360_SECTIONS.map((section, index) =>
        '<button type="button" class="rounded-full border px-3.5 py-2 text-xs font-bold transition-all duration-200 hover:-translate-y-px hover:shadow-sm ' +
        (index === 0 ? 'border-blue-700 bg-blue-700 text-white shadow-sm' : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-800') +
        '" data-student360-tab="' + section.id + '" aria-selected="' + (index === 0 ? 'true' : 'false') + '">' +
        esc(section.label) + '</button>'
    ).join('');
    const panels = STUDENT360_SECTIONS.map((section, index) =>
        '<section id="student360Section-' + section.id + '" data-student360-panel="' + section.id + '" class="' + (index ? 'hidden ' : '') +
        'mt-4" role="tabpanel">' + student360RecordSection(record, section.id) + '</section>'
    ).join('');
    const attendance = record.Attendance_Percent === '' || record.Attendance_Percent === undefined
        ? '—' : Number(record.Attendance_Percent).toFixed(1) + '%';
    const semesterLabel = student360DisplayValue(record.Current_Sem);
    const updatedAt = student360FormatUpdatedAt(record.Updated_At);
    cardTarget.innerHTML =
        '<article data-student360-card data-student360-card-enrollment="' + esc(record.Enrollment_No) +
        '" class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">' +
        '<header class="bg-gradient-to-r from-blue-950 via-blue-900 to-blue-700 px-5 py-5 text-white sm:px-7 sm:py-6">' +
        '<div class="flex flex-wrap items-start justify-between gap-5"><div data-student360-hero-main class="flex min-w-0 flex-1 items-start gap-4">' +
        '<span data-student360-avatar aria-hidden="true">' + esc(student360Initials(record.Name || record.Enrollment_No)) +
        '</span><div class="min-w-0 flex-1"><h2 class="break-words text-xl font-extrabold sm:text-2xl">' +
        esc(record.Name || record.Enrollment_No) + '</h2>' +
        '<p class="mt-1 break-all text-sm font-medium text-blue-100">Enrollment No. ' + esc(record.Enrollment_No) + '</p>' +
        '<div data-student360-meta class="mt-3 flex flex-wrap gap-2">' +
        [
            record.Branch ? { label: 'Branch · ' + record.Branch, valueClass: '' } : null,
            { label: 'Sem · ' + (semesterLabel === '—' ? '—' : /\bsem\b/i.test(semesterLabel) ? semesterLabel : semesterLabel + ' SEM'), valueClass: '' },
            record.Category ? { label: 'Category · ' + record.Category, valueClass: 'capitalize' } : null,
            record.Batch_Session ? { label: 'Batch · ' + student360BatchLabel(record.Batch_Session), valueClass: '' } : null
        ].filter(Boolean).map(item =>
            '<span class="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-white/95 backdrop-blur-md ' +
            item.valueClass + '">' + esc(item.label) + '</span>'
        ).join('') +
        '</div>' + (updatedAt ? '<p class="mt-3 text-xs font-medium tracking-wide text-blue-100/80">UPDATED · ' +
            esc(updatedAt) + '</p>' : '') + '</div></div>' +
        '<div class="flex shrink-0 flex-wrap gap-2">' +
        '<button type="button" data-student360-pdf class="rounded-lg border border-white/50 bg-white/10 px-4 py-2.5 text-sm font-extrabold text-white shadow-sm backdrop-blur transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-white/70">' +
        '<i class="fas fa-file-pdf mr-1" aria-hidden="true"></i> Download PDF</button>' +
        (canEdit ? '<button type="button" id="student360EditButton" class="rounded-lg bg-white px-4 py-2.5 text-sm font-extrabold text-blue-900 shadow-sm transition hover:bg-blue-50">' +
            '<i class="fas fa-edit mr-1" aria-hidden="true"></i> Edit / Add Data</button>' : '') +
        '</div></div></header>' +
        '<section data-student360-kpis class="grid auto-rows-fr grid-cols-2 gap-3 border-b border-slate-100 bg-slate-50 p-4 sm:grid-cols-4 sm:gap-3.5 sm:p-5 2xl:grid-cols-8">' +
        student360MetricCard('Scholar No.', record.Scholar_No, '', 'break-all', false, 'blue') +
        student360MetricCard('Batch', student360BatchLabel(record.Batch_Session), '', '', false, 'blue') +
        student360MetricCard('Enrollment No.', record.Enrollment_No, '', 'font-mono', false, 'blue') +
        student360MetricCard('Current CGPA', record.CGPA, '', '', false, 'emerald') +
        student360MetricCard('Active Backlogs', record.Active_Backlogs, '', '', true, 'red') +
        student360MetricCard('Attendance', attendance, '', '', false, 'emerald') +
        student360MetricCard('Dream Company', record.Dream_Company, '', '', false, 'violet') +
        '</section>' +
        '<section data-student360-semester-summary class="p-4 sm:p-5"><div class="mb-3 flex flex-wrap items-end justify-between gap-2"><h3 class="text-sm font-extrabold text-slate-800">Semester-wise SGPA & Backlogs</h3>' +
        '<span class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Sem 1–8</span></div>' +
        '<div class="overflow-x-auto rounded-xl border border-slate-200"><table class="w-full min-w-[320px] border-separate border-spacing-0 text-sm"><thead><tr class="bg-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-500">' +
        '<th class="px-3 py-2.5 text-left">Semester</th><th class="px-3 py-2.5 text-center">SGPA</th><th class="px-3 py-2.5 text-center">Backlogs</th>' +
        '</tr></thead><tbody>' + student360SemesterRows(record) + '</tbody></table></div></section>' +
        '<nav class="mx-4 flex flex-wrap gap-2 rounded-xl bg-slate-50 p-2.5 sm:mx-5" role="tablist" aria-label="Student information sections">' +
        tabs + '</nav><div class="px-4 pb-4">' + panels + '</div></article>';
}

function selectStudent360Tab(button) {
    const card = button.closest('[data-student360-card]');
    if (!card) return;
    const selected = button.dataset.student360Tab;
    STUDENT360_SECTIONS.forEach(section => {
        const tab = card.querySelector('[data-student360-tab="' + section.id + '"]');
        const panel = card.querySelector('[data-student360-panel="' + section.id + '"]');
        if (!tab || !panel) return;
        const active = section.id === selected;
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
        tab.classList.toggle('border-blue-700', active);
        tab.classList.toggle('bg-blue-700', active);
        tab.classList.toggle('text-white', active);
        tab.classList.toggle('border-slate-200', !active);
        tab.classList.toggle('bg-white', !active);
        tab.classList.toggle('text-slate-600', !active);
        panel.classList.toggle('hidden', !active);
    });
}

function student360SelectSubjectSemester(select) {
    const card = select.closest('[data-student360-card]');
    if (!card) return;
    const enrollment = card.dataset.student360CardEnrollment;
    const record = student360CurrentResults.find(item => item.Enrollment_No === enrollment) ||
        (student360CurrentRecord && student360CurrentRecord.Enrollment_No === enrollment
            ? student360CurrentRecord : null);
    if (!record) return;
    record._subjectsSelectedSemester = select.value;
    const panel = card.querySelector('[data-student360-panel="subjects"]');
    if (panel) panel.innerHTML = student360SubjectsScreenSection(record);
}

async function searchStudent360Profiles(query) {
    const search = String(query || '').trim();
    if (!search) {
        $('student360SearchMessage').textContent = 'Enter an enrollment number or name to search.';
        $('student360SearchResults').innerHTML = '';
        $('student360Card').innerHTML = '';
        return [];
    }
    const requestId = ++student360SearchRequestId;
    $('student360SearchButton').disabled = true;
    $('student360SearchMessage').textContent = 'Searching student records…';
    $('student360SearchResults').innerHTML = '';
    $('student360Card').innerHTML = '';
    $('pfView').innerHTML = '';
    try {
        const response = await apiCall('searchStudent360', { query: search });
        if (requestId !== student360SearchRequestId) return [];
        student360CurrentResults = normalizeListResponse(response && (response.records || response.items))
            .filter(record => record && typeof record === 'object');
        if (!student360CurrentResults.length) {
            $('student360SearchMessage').textContent = 'No student matched "' + search + '".';
            return [];
        }
        $('student360SearchMessage').textContent = student360CurrentResults.length +
            ' student record(s) found. Select a result to view details.';
        $('student360SearchResults').innerHTML = student360CurrentResults.map(record =>
            '<button type="button" class="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left hover:border-blue-300 hover:bg-blue-50" data-student360-enrollment="' +
            esc(record.Enrollment_No) + '"><span class="font-bold text-slate-800">' +
            esc(record.Name || record.Enrollment_No) + '</span><span class="font-mono text-xs text-slate-500">' +
            esc(record.Enrollment_No) + ' · Sem ' + esc(record.Current_Sem || '—') + '</span></button>'
        ).join('');
        renderStudent360Card(student360CurrentResults[0]);
        return student360CurrentResults;
    } catch (error) {
        if (requestId !== student360SearchRequestId) return [];
        $('student360SearchMessage').textContent = 'Search failed: ' + String(error.message || error);
        throw error;
    } finally {
        if (requestId === student360SearchRequestId) $('student360SearchButton').disabled = false;
    }
}

const STUDENT360_EDIT_GROUPS = [
    { title: 'Student & academic identity', fields: ['Student_ID', 'Name', 'Branch', 'Current_Sem', 'Admission_No', 'Scholar_No', 'Batch_Session', 'Category'] },
    { title: 'Personal & contact', fields: ['Father_Name', 'Mother_Name', 'DOB', 'Gender', 'Blood_Group', 'APAAR_ABC_ID', 'Aadhaar_No', 'PAN_No', 'Mobile', 'Email', 'Parent_Mobile', 'Address'] },
    { title: 'Schooling & entrance', fields: ['Class10_Info', 'Class12_Info', 'JEE_Info'] },
    { title: 'Academic summary', fields: ['Sem_SGPA_JSON', 'CGPA', 'Active_Backlogs'] },
    { title: 'Career & placement', fields: ['Dream_Company', 'LinkedIn_URL', 'GitHub_URL', 'Resume_URL'] }
];
const STUDENT360_ADVANCED_FIELDS = [
    'Mentor_Remarks_JSON', 'Achievements_JSON',
    'Projects_Internships_JSON', 'Placement_JSON'
];
const STUDENT360_INFO_EDITOR_FIELDS = {
    Class10_Info: {
        title: 'Class 10',
        fields: [
            { key: 'School_College_Name', label: 'School / College Name', aliases: ['schoolcollegename', 'schoolname', 'college', 'collegename', 'institution'] },
            { key: 'Board', label: 'Board', aliases: ['board', 'boardname', 'educationboard', 'class10board', 'tenthboard'] },
            { key: 'Passing_Year', label: 'Passing Year', aliases: ['passingyear', 'year', 'yearofpassing', 'class10year', 'tenthyear'] },
            { key: 'Percentage_Marks', label: 'Percentage / Marks', aliases: ['percentagemarks', 'percentage', 'percent', 'marks', 'markspercentage', 'percentageofmarks', 'class10percentage', 'tenthpercentage'] }
        ]
    },
    Class12_Info: {
        title: 'Class 12 / Diploma',
        fields: [
            { key: 'School_College_Name', label: 'School / College Name', aliases: ['schoolcollegename', 'schoolname', 'college', 'collegename', 'institution'] },
            { key: 'Board', label: 'Board', aliases: ['board', 'boardname', 'educationboard', 'class12board', 'twelfthboard'] },
            { key: 'Passing_Year', label: 'Passing Year', aliases: ['passingyear', 'year', 'yearofpassing', 'class12year', 'twelfthyear'] },
            { key: 'Percentage_Marks', label: 'Percentage / Marks', aliases: ['percentagemarks', 'percentage', 'percent', 'marks', 'markspercentage', 'percentageofmarks', 'class12percentage', 'twelfthpercentage'] }
        ]
    },
    JEE_Info: {
        title: 'Entrance Exam (JEE / Other)',
        fields: [
            { key: 'Exam_Name', label: 'Exam Name', aliases: ['examname', 'exam', 'entranceexam', 'entranceexamname', 'examtype', 'jeename', 'name'] },
            { key: 'Marks_Percentile', label: 'Marks / Percentile', aliases: ['markspercentile', 'marks', 'score', 'exammarks', 'entrancemarks', 'jeemarks', 'percentile', 'percentage'] },
            { key: 'Rank', label: 'Rank', aliases: ['rank', 'allindiarank', 'air', 'entrancerank', 'jeerank'] }
        ]
    }
};
const STUDENT360_JSON_FIELDS = [
    'Sem_SGPA_JSON', 'Mentor_Remarks_JSON', 'Achievements_JSON',
    'Projects_Internships_JSON', 'Placement_JSON'
];
const STUDENT360_LONG_FIELDS = [
    'Address', 'Mentor_Remarks_JSON', 'Achievements_JSON',
    'Projects_Internships_JSON', 'Placement_JSON'
];
const STUDENT360_SENSITIVE_FIELDS = ['Aadhaar_No', 'PAN_No'];

function student360EditorText(value) {
    if (value === undefined || value === null || value === '') return '';
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

function student360NormalizeDob(value) {
    if (value instanceof Date && Number.isFinite(value.getTime())) {
        return value.toISOString().slice(0, 10);
    }
    const text = String(value === null || value === undefined ? '' : value).trim();
    const match = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/);
    if (!match) return '';
    const date = match[1] + '-' + match[2] + '-' + match[3];
    const parsed = new Date(date + 'T00:00:00Z');
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date
        ? date : '';
}

function student360PlainObject(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function student360EditorPreservedValue(info) {
    const raw = student360InfoValue(info, ['preservedfieldsjson']);
    return student360PlainObject(student360ParseJson(raw));
}

function student360StructuredInfoEditorData(field, value) {
    const config = STUDENT360_INFO_EDITOR_FIELDS[field];
    const info = student360InfoObject(value);
    const parsedJson = student360ParseJson(value);
    const knownKeys = [];
    config.fields.forEach(item => {
        [item.key].concat(item.aliases).forEach(key => knownKeys.push(student360NormalizedKey(key)));
    });
    ['additionaldetails', 'details', 'legacytext', 'preservedfieldsjson'].forEach(key => knownKeys.push(key));
    const preserved = Object.assign(Object.create(null), student360EditorPreservedValue(info));
    if (info) {
        Object.keys(info).forEach(key => {
            if (knownKeys.indexOf(student360NormalizedKey(key)) < 0) preserved[key] = info[key];
        });
    }
    const values = {};
    let hasMappedValue = false;
    config.fields.forEach(item => {
        const fieldValue = student360InfoValue(info, [item.key].concat(item.aliases));
        values[item.key] = student360EditorText(fieldValue);
        if (values[item.key] !== '') hasMappedValue = true;
    });
    let additional = student360EditorText(student360InfoValue(info, [
        'additionaldetails', 'details', 'legacytext'
    ]));
    const isJsonObject = parsedJson && typeof parsedJson === 'object' && !Array.isArray(parsedJson);
    if (!additional && value !== '' && !isJsonObject && !hasMappedValue) additional = student360EditorText(value);
    return { values: values, additional: additional, preserved: preserved };
}

function student360StructuredInfoEditor(field, value) {
    const config = STUDENT360_INFO_EDITOR_FIELDS[field];
    const data = student360StructuredInfoEditorData(field, value);
    return '<fieldset class="min-w-0 rounded-lg border border-slate-200 bg-white p-3 sm:col-span-2" style="box-sizing:border-box;min-width:0;overflow-wrap:anywhere;"><legend class="px-1 text-sm font-extrabold text-slate-700">' +
        esc(config.title) + '</legend><input type="hidden" data-student360-field="' + field +
        '" data-old="' + esc(student360EditorText(value)) + '" value="' + esc(student360EditorText(value)) + '">' +
        '<div class="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">' +
        config.fields.map(item =>
            '<label class="min-w-0 text-xs font-bold text-slate-600" style="min-width:0;overflow-wrap:anywhere;">' + esc(item.label) +
            '<input type="text" data-student360-info-owner="' + field + '" data-student360-info-key="' +
            item.key + '" data-old="' + esc(data.values[item.key]) + '" value="' + esc(data.values[item.key]) +
            '" class="mt-1 box-border w-full min-w-0 max-w-full rounded-md border border-slate-300 p-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" style="box-sizing:border-box;width:100%;min-width:0;max-width:100%;overflow-wrap:anywhere;"></label>'
        ).join('') +
        '<label class="min-w-0 text-xs font-bold text-slate-600 sm:col-span-2" style="min-width:0;overflow-wrap:anywhere;">Additional / legacy details<textarea data-student360-info-owner="' +
        field + '" data-student360-info-key="Additional_Details" data-old="' + esc(data.additional) +
        '" rows="2" class="mt-1 box-border w-full min-w-0 max-w-full rounded-md border border-slate-300 p-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" style="box-sizing:border-box;width:100%;min-width:0;max-width:100%;overflow-wrap:anywhere;">' +
        esc(data.additional) + '</textarea></label>' +
        '<input type="hidden" data-student360-info-preserved="' + field + '" value="' +
        esc(JSON.stringify(data.preserved)) + '">' +
        '</div></fieldset>';
}

function student360SemesterNumber(value, fallback) {
    const match = String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '')
        .match(/^(?:sem(?:ester)?)?([1-8])$/);
    return match ? match[1] : fallback ? String(fallback) : '';
}

function student360SemesterEditorData(value) {
    const parsed = student360ParseJson(value);
    const rows = Object.create(null);
    const preserved = Object.create(null);
    let legacy = '';
    const addRow = (semester, item) => {
        const sem = student360SemesterNumber(semester, '');
        if (!sem) return;
        const row = item && typeof item === 'object' && !Array.isArray(item) ? item : {};
        const known = ['sem', 'semester', 'sgpa', 'backlog', 'backlogs', 'activebacklogs'];
        const rowPreserved = Object.create(null);
        Object.keys(row).forEach(key => {
            if (known.indexOf(student360NormalizedKey(key)) < 0) rowPreserved[key] = row[key];
        });
        rows[sem] = {
            sgpa: student360EditorText(item && typeof item === 'object'
                ? student360InfoValue(item, ['sgpa']) : item),
            backlogs: student360EditorText(student360InfoValue(item, [
                'backlogs', 'backlog', 'activebacklogs'
            ])),
            preserved: rowPreserved
        };
    };
    if (Array.isArray(parsed)) {
        parsed.forEach((item, index) => {
            const semester = item && typeof item === 'object'
                ? student360InfoValue(item, ['semester', 'sem']) : '';
            addRow(semester || index + 1, item);
        });
    } else if (parsed && typeof parsed === 'object') {
        Object.keys(parsed).forEach(key => {
            const normalized = student360NormalizedKey(key);
            if (normalized === 'legacydata' || normalized === 'additionaldetails') {
                legacy = student360EditorText(parsed[key]);
                return;
            }
            if (normalized === 'preservedfieldsjson') {
                Object.assign(preserved, student360PlainObject(student360ParseJson(parsed[key])));
                return;
            }
            const sem = student360SemesterNumber(key, '');
            if (sem) addRow(sem, parsed[key]);
            else preserved[key] = parsed[key];
        });
    } else if (value !== '') {
        legacy = student360EditorText(value);
    }
    return { rows: rows, legacy: legacy, preserved: preserved };
}

function student360SemesterEditor(value) {
    const data = student360SemesterEditorData(value);
    const rows = Array.from({ length: 8 }, (_, index) => {
        const semester = String(index + 1);
        const row = data.rows[semester] || { sgpa: '', backlogs: '', preserved: {} };
        return '<tr class="border-t border-slate-200"><th class="px-2 py-2 text-left text-xs font-bold text-slate-700">Sem ' +
            semester + '</th><td class="px-2 py-2"><input type="text" inputmode="decimal" data-student360-sem-sgpa="' +
            semester + '" data-old="' + esc(row.sgpa) + '" value="' + esc(row.sgpa) +
            '" class="box-border w-full min-w-0 max-w-full rounded border border-slate-300 p-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" style="box-sizing:border-box;width:100%;min-width:0;max-width:100%;overflow-wrap:anywhere;" aria-label="Semester ' + semester + ' SGPA"></td>' +
            '<td class="px-2 py-2"><input type="text" data-student360-sem-backlog="' + semester +
            '" data-old="' + esc(row.backlogs) + '" value="' + esc(row.backlogs) +
            '" placeholder="None or subject code" class="box-border w-full min-w-0 max-w-full rounded border border-slate-300 p-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" style="box-sizing:border-box;width:100%;min-width:0;max-width:100%;overflow-wrap:anywhere;" aria-label="Semester ' +
            semester + ' backlog"></td><td class="hidden"><input type="hidden" data-student360-sem-preserved="' +
            semester + '" value="' + esc(JSON.stringify(row.preserved)) + '"></td></tr>';
    }).join('');
    return '<fieldset class="min-w-0 rounded-lg border border-slate-200 bg-white p-3 sm:col-span-2" style="box-sizing:border-box;min-width:0;overflow-wrap:anywhere;"><legend class="px-1 text-sm font-extrabold text-slate-700">Semester-wise SGPA &amp; Backlogs</legend>' +
        '<input type="hidden" data-student360-field="Sem_SGPA_JSON" data-old="' +
        esc(student360EditorText(value)) + '" value="' + esc(student360EditorText(value)) + '">' +
        '<div class="min-w-0 overflow-x-auto"><table class="w-full min-w-[560px] text-sm"><thead><tr class="bg-slate-50 text-xs uppercase text-slate-500">' +
        '<th class="px-2 py-2 text-left">Semester</th><th class="px-2 py-2 text-left">SGPA</th><th class="px-2 py-2 text-left">Backlog</th><th class="hidden"></th>' +
        '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
        '<details class="mt-3 rounded-lg border border-slate-200 px-3 py-2"><summary class="cursor-pointer text-xs font-bold text-slate-600">Additional / legacy semester details</summary>' +
        '<label class="mt-2 block min-w-0 text-xs font-bold text-slate-600" style="min-width:0;overflow-wrap:anywhere;">Legacy details<textarea data-student360-sem-legacy data-old="' +
        esc(data.legacy) + '" rows="2" class="mt-1 box-border w-full min-w-0 max-w-full rounded-md border border-slate-300 p-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" style="box-sizing:border-box;width:100%;min-width:0;max-width:100%;overflow-wrap:anywhere;">' +
        esc(data.legacy) + '</textarea></label></details><input type="hidden" data-student360-sem-preserved-top value="' +
        esc(JSON.stringify(data.preserved)) + '"></fieldset>';
}

function student360ReadPreservedJson(element) {
    if (!element) return {};
    return student360PlainObject(student360ParseJson(element.value));
}

function student360StructuredInfoChanged(field) {
    return Array.from(document.querySelectorAll(
        '#student360EditFields [data-student360-info-owner="' + field + '"]'
    )).some(input => input.value.trim() !== input.dataset.old);
}

function student360SerializeStructuredInfo(field) {
    const value = {};
    document.querySelectorAll('#student360EditFields [data-student360-info-owner="' + field + '"]')
        .forEach(input => {
            const next = input.value.trim();
            if (next) value[input.dataset.student360InfoKey] = next;
        });
    const preserved = student360ReadPreservedJson(document.querySelector(
        '#student360EditFields [data-student360-info-preserved="' + field + '"]'
    ));
    if (Object.keys(preserved).length) value.Preserved_Fields_JSON = JSON.stringify(preserved);
    return Object.keys(value).length ? JSON.stringify(value) : '';
}

function student360SemesterEditorChanged() {
    return Array.from(document.querySelectorAll(
        '#student360EditFields [data-student360-sem-sgpa], #student360EditFields [data-student360-sem-backlog], #student360EditFields [data-student360-sem-legacy]'
    )).some(input => input.value.trim() !== input.dataset.old);
}

function student360SerializeSemesterEditor() {
    const value = {};
    for (let semester = 1; semester <= 8; semester++) {
        const key = String(semester);
        const sgpa = document.querySelector('[data-student360-sem-sgpa="' + key + '"]').value.trim();
        const backlog = document.querySelector('[data-student360-sem-backlog="' + key + '"]').value.trim();
        const row = student360ReadPreservedJson(document.querySelector(
            '[data-student360-sem-preserved="' + key + '"]'
        ));
        row.sgpa = sgpa;
        row.backlogs = backlog;
        value[key] = row;
    }
    const legacy = document.querySelector('[data-student360-sem-legacy]').value.trim();
    if (legacy) value.Legacy_Data = legacy;
    const preserved = student360ReadPreservedJson(document.querySelector(
        '[data-student360-sem-preserved-top]'
    ));
    if (Object.keys(preserved).length) value.Preserved_Fields_JSON = JSON.stringify(preserved);
    return JSON.stringify(value);
}

function student360SubjectsEditorData(value) {
    const parsed = student360ParseJson(value);
    const semesters = Object.create(null);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return semesters;
    Object.keys(parsed).forEach(key => {
        const semester = student360SemesterNumber(key, '');
        if (!semester || !Array.isArray(parsed[key])) return;
        semesters[semester] = parsed[key].filter(subject =>
            subject && typeof subject === 'object' && !Array.isArray(subject)
        ).map(subject => {
            const clean = {};
            Object.keys(STUDENT360_SUBJECT_LEGACY_MARKS).forEach(fieldKey => {
                STUDENT360_SUBJECT_LEGACY_MARKS[fieldKey].forEach(legacy => {
                    [legacy.key, legacy.maxKey].forEach(legacyKey => {
                        if (legacyKey && subject[legacyKey] !== undefined && subject[legacyKey] !== null) {
                            clean[legacyKey] = String(subject[legacyKey]);
                        }
                    });
                });
            });
            STUDENT360_SUBJECT_FIELDS.forEach(field => {
                const mark = field.maxKey ? student360SubjectStoredMark(subject, field) : null;
                const fieldValue = mark ? mark.value : subject[field.key];
                if (fieldValue !== undefined && fieldValue !== null) {
                    clean[field.key] = String(fieldValue);
                }
                if (field.maxKey) {
                    const maxValue = subject[field.maxKey];
                    clean[field.maxKey] = maxValue === undefined || maxValue === null
                        ? mark && mark.legacy && mark.max !== undefined && mark.max !== null
                            ? String(mark.max) : field.defaultMax
                        : String(maxValue);
                }
            });
            return clean;
        });
    });
    return semesters;
}

function student360SubjectsEditorCapture() {
    if (!student360SubjectsEditor) return;
    const semester = student360SubjectsEditor.selected;
    const subjects = student360SubjectsEditor.semesters[semester] || [];
    document.querySelectorAll('#student360SubjectsEditor [data-student360-subject-field]').forEach(input => {
        const index = Number(input.dataset.student360SubjectIndex);
        const field = input.dataset.student360SubjectField;
        if (!Number.isInteger(index) || !subjects[index] ||
            !STUDENT360_SUBJECT_FIELDS.some(item => item.key === field)) return;
        subjects[index][field] = input.value.trim();
    });
    document.querySelectorAll('#student360SubjectsEditor [data-student360-subject-max-field]').forEach(input => {
        const index = Number(input.dataset.student360SubjectIndex);
        const field = input.dataset.student360SubjectMaxField;
        if (!Number.isInteger(index) || !subjects[index] ||
            !STUDENT360_SUBJECT_FIELDS.some(item => item.maxKey === field)) return;
        subjects[index][field] = input.value.trim();
    });
    student360SubjectsEditor.semesters[semester] = subjects;
}

function student360SerializeSubjectsEditor() {
    student360SubjectsEditorCapture();
    return student360SerializeSubjectsData(student360SubjectsEditor.semesters);
}

function student360SerializeSubjectsData(semesters) {
    const serialized = {};
    Object.keys(semesters || {}).sort((left, right) =>
        Number(left) - Number(right)
    ).forEach(semester => {
        const subjects = (semesters[semester] || []).map(subject => {
            const clean = {};
            let hasSubjectData = false;
            STUDENT360_SUBJECT_FIELDS.forEach(field => {
                const value = String(subject[field.key] || '').trim();
                if (value) {
                    clean[field.key] = value;
                    hasSubjectData = true;
                }
                if (field.maxKey) {
                    const max = String(subject[field.maxKey] || '').trim();
                    if (max) clean[field.maxKey] = max;
                }
            });
            Object.keys(STUDENT360_SUBJECT_LEGACY_MARKS).forEach(fieldKey => {
                if (!String(subject[fieldKey] || '').trim()) return;
                STUDENT360_SUBJECT_LEGACY_MARKS[fieldKey].forEach(legacy => {
                    [legacy.key, legacy.maxKey].forEach(legacyKey => {
                        if (legacyKey && subject[legacyKey] !== undefined && subject[legacyKey] !== null) {
                            const value = String(subject[legacyKey]).trim();
                            if (value) clean[legacyKey] = value;
                        }
                    });
                });
            });
            return hasSubjectData ? clean : null;
        }).filter(Boolean);
        if (subjects.length) serialized[semester] = subjects;
    });
    return JSON.stringify(serialized);
}

function student360NewSubjectEditorData() {
    const subject = {};
    STUDENT360_SUBJECT_FIELDS.forEach(field => {
        subject[field.key] = '';
        if (field.maxKey) subject[field.maxKey] = field.defaultMax;
    });
    return subject;
}

function student360NumericMark(value) {
    const text = String(value === undefined || value === null ? '' : value).trim();
    if (!/^-?\d+(?:\.\d+)?$/.test(text)) return null;
    const number = Number(text);
    return Number.isFinite(number) ? number : null;
}

function student360SubjectMarkWarning(score, max) {
    const obtained = student360NumericMark(score);
    const maximum = student360NumericMark(max);
    return obtained !== null && maximum !== null && obtained > maximum;
}

function student360SubjectMarkEditorMarkup(field, subject, index) {
    const score = student360EditorText(subject[field.key]);
    const max = student360EditorText(subject[field.maxKey]);
    const overMax = student360SubjectMarkWarning(score, max);
    const fraction = score.trim()
        ? score.trim() + (max.trim() ? ' / ' + max.trim() : '')
        : 'Enter mark' + (max.trim() ? ' / ' + max.trim() : '');
    return '<div data-student360-subject-mark-row class="min-w-0 rounded-lg border border-slate-200 bg-white p-2.5">' +
        '<div class="grid min-w-0 grid-cols-[minmax(0,1fr)_76px] items-end gap-2">' +
        '<label class="min-w-0 text-xs font-bold text-slate-600">' + esc(field.label) +
        '<input type="text" inputmode="decimal" data-student360-subject-field="' + field.key +
        '" data-student360-subject-index="' + index + '" data-student360-score-component value="' +
        esc(score) + '" class="mt-1 box-border w-full min-w-0 rounded-md border border-slate-300 p-2 text-sm" aria-label="' +
        esc(field.label) + ' obtained marks"></label>' +
        '<label class="min-w-0 text-[10px] font-bold text-slate-500">Max / out of' +
        '<input type="text" inputmode="decimal" data-student360-subject-max-field="' + field.maxKey +
        '" data-student360-subject-index="' + index + '" value="' + esc(max) +
        '" placeholder="—" class="mt-1 box-border w-full min-w-0 rounded-md border border-slate-300 p-2 text-sm" aria-label="' +
        esc(field.label) + ' maximum marks"></label></div>' +
        '<output data-student360-subject-fraction class="mt-1 block text-xs font-semibold text-blue-700" aria-live="polite">' +
        esc(fraction) + '</output><p data-student360-subject-over-max' + (overMax ? '' : ' hidden') +
        ' class="mt-1 text-[11px] font-semibold text-amber-700" role="status">Obtained marks exceed the maximum; bonus marks are allowed.</p></div>';
}

function student360UpdateSubjectMarkPreview(input) {
    const row = input.closest('[data-student360-subject-mark-row]');
    if (!row) return;
    const score = row.querySelector('[data-student360-score-component]').value.trim();
    const max = row.querySelector('[data-student360-subject-max-field]').value.trim();
    const preview = row.querySelector('[data-student360-subject-fraction]');
    const warning = row.querySelector('[data-student360-subject-over-max]');
    preview.textContent = score ? score + (max ? ' / ' + max : '') : 'Enter mark' + (max ? ' / ' + max : '');
    warning.hidden = !student360SubjectMarkWarning(score, max);
}

function student360AutoCalculateInternal(button) {
    const card = button.closest('article');
    const scores = Array.from(card.querySelectorAll('[data-student360-score-component]'))
        .map(input => student360NumericMark(input.value))
        .filter(value => value !== null);
    const status = card.querySelector('[data-student360-internal-status]');
    if (!scores.length) {
        status.textContent = 'Enter numeric marks before calculating the total.';
        return;
    }
    const total = Math.round(scores.reduce((sum, value) => sum + value, 0) * 100) / 100;
    const totalInput = card.querySelector('[data-student360-subject-field="Internal_Total"]');
    totalInput.value = String(total);
    status.textContent = 'Calculated total: ' + total;
}

function student360SubjectsEditorMarkup() {
    if (!student360SubjectsEditor) return '';
    const semester = student360SubjectsEditor.selected;
    const subjects = student360SubjectsEditor.semesters[semester] || [];
    const options = Array.from({ length: 8 }, (_, index) => String(index + 1)).map(value =>
        '<option value="' + value + '"' + (semester === value ? ' selected' : '') +
        '>Sem ' + value + '</option>'
    ).join('');
    const cards = subjects.map((subject, index) => {
        const fields = STUDENT360_SUBJECT_FIELDS.map(field => {
            const value = student360EditorText(subject[field.key]);
            const common = 'data-student360-subject-field="' + field.key +
                '" data-student360-subject-index="' + index + '"';
            if (field.maxKey) return student360SubjectMarkEditorMarkup(field, subject, index);
            if (field.key === 'Subject_Type') {
                return '<label class="min-w-0 text-xs font-bold text-slate-600">' + esc(field.label) +
                    '<select ' + common + ' class="mt-1 box-border w-full min-w-0 rounded-md border border-slate-300 p-2 text-sm">' +
                    '<option value="">Select type</option>' +
                    ['Theory', 'Practical', 'Project'].map(type =>
                        '<option value="' + type + '"' + (value === type ? ' selected' : '') + '>' +
                        type + '</option>'
                    ).join('') + '</select></label>';
            }
            return '<label class="min-w-0 text-xs font-bold text-slate-600">' + esc(field.label) +
                '<input type="text" ' + common + ' value="' + esc(value) +
                '" class="mt-1 box-border w-full min-w-0 rounded-md border border-slate-300 p-2 text-sm"></label>';
        }).join('');
        return '<article class="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-3">' +
            '<div class="mb-3 flex items-center justify-between gap-2"><h4 class="font-bold text-slate-800">Subject ' +
            (index + 1) + '</h4><button type="button" data-student360-subject-remove="' + index +
            '" class="rounded border border-red-200 px-3 py-1.5 text-xs font-bold text-red-700">Remove</button></div>' +
            '<div class="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">' +
            fields + '</div><div class="mt-3 flex flex-wrap items-center gap-2">' +
            '<button type="button" data-student360-auto-internal="' + index +
            '" class="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-800">Auto-Calculate Internal</button>' +
            '<span data-student360-internal-status="' + index +
            '" class="text-xs text-slate-500" aria-live="polite">Sums numeric MST, assignment, quiz and practical marks.</span>' +
            '</div></article>';
    }).join('');
    return '<fieldset data-student360-subject-editor class="min-w-0 rounded-lg border border-slate-200 bg-white p-3 md:col-span-2" style="box-sizing:border-box;min-width:0;">' +
        '<legend class="px-1 text-sm font-extrabold text-slate-700">Subjects &amp; Assessments</legend>' +
        '<div class="mb-3 flex flex-wrap items-center justify-between gap-2">' +
        '<label class="flex items-center gap-2 text-xs font-bold text-slate-600">Semester' +
        '<select data-student360-subject-editor-semester class="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" aria-label="Edit semester subjects">' +
        options + '</select></label>' +
        '<button type="button" data-student360-subject-add class="rounded-md bg-blue-700 px-3 py-2 text-sm font-bold text-white">+ Add Subject</button>' +
        '</div><div id="student360SubjectsEditor" class="grid min-w-0 grid-cols-1 gap-3">' +
        (cards || '<p class="text-sm text-slate-500">No subjects added for Sem ' + semester + '.</p>') +
        '</div></fieldset>';
}

function student360RenderSubjectsEditor() {
    const editor = document.querySelector('#student360EditFields [data-student360-subject-editor]');
    if (editor) editor.outerHTML = student360SubjectsEditorMarkup();
}

function student360AdvancedJsonEditor() {
    const fields = STUDENT360_ADVANCED_FIELDS.map(field => {
        const value = student360EditorText(student360CurrentRecord[field]);
        return '<label class="block min-w-0 text-xs font-bold text-slate-600" style="min-width:0;overflow-wrap:anywhere;">' +
            esc(profileFieldLabel(field)) + '<textarea data-student360-field="' + field +
            '" data-old="' + esc(value) + '" rows="4" class="mt-1 box-border w-full min-w-0 max-w-full rounded-md border border-slate-300 p-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" style="box-sizing:border-box;width:100%;min-width:0;max-width:100%;overflow-wrap:anywhere;">' +
            esc(value) + '</textarea><span class="mt-1 block font-normal text-slate-400">Advanced editing; enter valid JSON.</span></label>';
    }).join('');
    return '<details class="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-3 md:col-span-2" style="box-sizing:border-box;min-width:0;overflow-wrap:anywhere;">' +
        '<summary class="cursor-pointer font-bold text-slate-700">Advanced / Raw JSON</summary>' +
        '<div class="mt-3 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">' +
        fields + '</div></details>';
}

function openStudent360Editor() {
    if (!student360CurrentRecord || !student360CanEdit(student360CurrentRecord)) return;
    student360SubjectsEditor = {
        semesters: student360SubjectsEditorData(student360CurrentRecord.Subjects_Performance_JSON),
        original: student360SubjectsEditorData(student360CurrentRecord.Subjects_Performance_JSON),
        selected: student360SemesterNumber(student360CurrentRecord.Current_Sem, '') || '1'
    };
    const firstSemester = Object.keys(student360SubjectsEditor.semesters)
        .sort((left, right) => Number(left) - Number(right))[0];
    if (!student360SubjectsEditor.semesters[student360SubjectsEditor.selected] && firstSemester) {
        student360SubjectsEditor.selected = firstSemester;
    }
    $('student360ModalEnrollment').textContent = 'Enrollment No. ' + student360CurrentRecord.Enrollment_No;
    $('student360SaveMessage').textContent = '';
    $('student360EditFields').innerHTML = STUDENT360_EDIT_GROUPS.map(group =>
        '<fieldset class="min-w-0 rounded-lg border border-slate-200 bg-white p-3" style="box-sizing:border-box;min-width:0;overflow-wrap:anywhere;"><legend class="px-1 text-sm font-extrabold text-slate-700">' +
        esc(group.title) + '</legend><div class="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">' +
        group.fields.filter(field => isHodAdmin() || STUDENT360_SENSITIVE_FIELDS.indexOf(field) < 0).map(field => {
            const rawValue = student360CurrentRecord[field];
            if (STUDENT360_INFO_EDITOR_FIELDS[field]) {
                return student360StructuredInfoEditor(field, rawValue);
            }
            if (field === 'Sem_SGPA_JSON') return student360SemesterEditor(rawValue);
            const actualValue = field === 'DOB'
                ? student360NormalizeDob(rawValue) : student360EditorText(rawValue);
            const isLong = STUDENT360_LONG_FIELDS.indexOf(field) >= 0;
            const isJson = STUDENT360_JSON_FIELDS.indexOf(field) >= 0;
            const isSensitive = STUDENT360_SENSITIVE_FIELDS.indexOf(field) >= 0;
            const control = isLong
                ? '<textarea data-student360-field="' + field + '" data-old="' + esc(actualValue) +
                    '" rows="' + (isJson ? 4 : 2) + '" class="mt-1 box-border w-full min-w-0 max-w-full rounded-md border border-slate-300 p-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" style="box-sizing:border-box;width:100%;min-width:0;max-width:100%;overflow-wrap:anywhere;">' +
                    esc(actualValue) + '</textarea>'
                : '<input' + (field === 'DOB' ? ' type="date"' : isSensitive ? ' type="password" autocomplete="off"' : ' type="text"') +
                    ' data-student360-field="' + field + '" data-old="' + esc(actualValue) + '"' +
                    (field === 'DOB' ? ' data-original="' + esc(student360EditorText(rawValue)) + '"' : '') +
                    ' value="' + esc(actualValue) + '" class="mt-1 box-border w-full min-w-0 max-w-full rounded-md border border-slate-300 p-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" style="box-sizing:border-box;width:100%;min-width:0;max-width:100%;overflow-wrap:anywhere;">';
            return '<label class="block min-w-0 text-xs font-bold text-slate-600" style="min-width:0;overflow-wrap:anywhere;">' + esc(profileFieldLabel(field)) +
                control + (isJson ? '<span class="mt-1 block font-normal text-slate-400">Enter valid JSON.</span>' : '') +
                '</label>';
        }).join('') + '</div></fieldset>'
    ).join('') + student360SubjectsEditorMarkup() + student360AdvancedJsonEditor();
    $('student360Modal').classList.remove('hidden');
}

function closeStudent360Editor() {
    $('student360Modal').classList.add('hidden');
}

async function saveStudent360Edit(event) {
    event.preventDefault();
    student360SubjectsEditorCapture();
    const fields = {};
    document.querySelectorAll('#student360EditFields [data-student360-field]').forEach(input => {
        const field = input.dataset.student360Field;
        if (STUDENT360_INFO_EDITOR_FIELDS[field]) {
            if (student360StructuredInfoChanged(field)) fields[field] = student360SerializeStructuredInfo(field);
        } else if (field === 'Sem_SGPA_JSON') {
            if (student360SemesterEditorChanged()) fields[field] = student360SerializeSemesterEditor();
        } else if (field === 'DOB') {
            const dateOnly = student360NormalizeDob(input.value);
            if (dateOnly !== input.dataset.old ||
                (input.dataset.original && dateOnly && input.dataset.original !== dateOnly)) {
                fields[field] = dateOnly;
            }
        } else if (input.value.trim() !== input.dataset.old) {
            fields[field] = input.value.trim();
        }
    });
    const subjects = student360SerializeSubjectsEditor();
    const originalSubjects = student360SerializeSubjectsData(student360SubjectsEditor.original);
    if (subjects !== originalSubjects) fields.Subjects_Performance_JSON = subjects;
    if (!Object.keys(fields).length) {
        $('student360SaveMessage').textContent = 'No changes to save.';
        return;
    }
    const button = $('student360SaveButton');
    button.disabled = true;
    $('student360SaveMessage').textContent = 'Saving Student 360 data…';
    try {
        const response = await apiCall('saveStudent360Section', {
            enrollment: student360CurrentRecord.Enrollment_No,
            fields: fields
        });
        if (response && response.success === false) throw new Error(response.message || 'The data could not be saved.');
        const enrollment = student360CurrentRecord.Enrollment_No;
        closeStudent360Editor();
        $('student360SearchMessage').textContent = response.message || 'Student 360 data saved.';
        try {
            await searchStudent360Profiles(enrollment);
        } catch (refreshError) {
            $('student360SearchMessage').textContent =
                'Student data was saved, but refreshing the card failed: ' +
                String(refreshError.message || refreshError);
        }
    } catch (error) {
        $('student360SaveMessage').textContent = 'Save failed: ' + String(error.message || error);
    } finally {
        button.disabled = false;
    }
}

/* ---------------------------- STUDENT: My Profile ---------------------------- */
let myProfileRequestId = 0;
async function showMyProfile(force) {
    const requestId = ++myProfileRequestId;
    hideAllViews();
    $('btnMyProf').classList.add('active'); $('viewTitle').innerText = 'My Profile';
    $('studentProfilePanel').classList.remove('hidden');
    const payload = getStudentRequestContext();
    $('loading').classList.remove('hidden');
    $('pfMine').innerHTML = '<div class="py-8 text-center text-sm font-semibold text-slate-500"><i class="fas fa-spinner fa-spin mr-2" aria-hidden="true"></i>Loading your Student 360 profile…</div>';
    try {
        const enrollment = String(payload.enrollmentNo || '').trim();
        if (!enrollment) throw new Error('Your account does not have an enrollment number linked to it.');
        const response = await apiCall('searchStudent360', { query: enrollment });
        if (requestId !== myProfileRequestId) return;
        const records = normalizeListResponse(response && (response.records || response.items))
            .filter(record => record && typeof record === 'object');
        const ownKey = student360NormalizedKey(enrollment);
        const profile = records.find(record =>
            student360NormalizedKey(record.Enrollment_No) === ownKey
        );
        if (!profile) {
            $('pfMine').innerHTML = '<div class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your Student 360 profile is not available yet. Please contact HOD/Admin to add your profile data.</div>';
            return;
        }
        renderStudent360Card(profile, $('pfMine'));
    }
    catch (e) {
        if (requestId !== myProfileRequestId) return;
        $('pfMine').innerHTML = '<div class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">Could not load your Student 360 profile: ' +
            esc(e.message) + ' <button type="button" class="ml-2 underline font-bold" onclick="showMyProfile(true)">Retry</button></div>';
        showError('Could not load profile: ' + e.message);
    }
    finally { if (requestId === myProfileRequestId) $('loading').classList.add('hidden'); }
}

function renderMyProfile(d) {
    d = normalizeProfileViewData(d);
    d.files = normalizeListResponse(d.files);
    const q = d.request;
    let banner = '<div class="pf-help-banner bg-blue-50 border border-blue-100 rounded p-3 text-sm text-blue-900 mb-4"><i class="fas fa-info-circle mr-1"></i>Grey (locked) details come from the college records. Details marked <b>(you can edit)</b> are sent to your mentor for approval before they are saved.</div>';
    if (q) banner += '<div class="pf-request-card border rounded p-3 text-sm mb-4 bg-white">Last update request: ' + statusPill(q.status) + ' <span class="pf-request-date text-gray-400 text-xs">' + esc(q.date) + '</span>' +
(q.status === 'Pending' ? '<p class="pf-request-hint text-xs text-gray-500 mt-1">Waiting for mentor approval. Submitting again replaces this request.</p>' : '') +
(q.remark ? '<p class="pf-request-remark text-xs text-gray-600 mt-1">Mentor remark: ' + esc(q.remark) + '</p>' : '') + '</div>';
    $('pfMine').innerHTML = banner + pfSections(d.meta, d.values, true) +
'<div class="mb-8"><button id="pf-save" class="bg-green-600 text-white px-6 py-2 rounded font-bold w-full md:w-auto"><i class="fas fa-paper-plane mr-1"></i> Submit changes for approval</button><span id="pf-save-msg" class="text-sm font-bold ml-3"></span></div>' +
'<h3 class="pf-achievement-heading font-bold text-lg text-gray-800 mb-2"><i class="fas fa-award mr-1"></i> Certificates, Sports & Achievements</h3>' +
'<div class="pf-upload-panel bg-blue-50 border border-blue-100 rounded-lg p-4 mb-4"><div class="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">' +
'<select id="pf-cat" class="p-2 border rounded"><option>Certificate</option><option>Sports</option><option>Achievement</option><option>Other</option></select>' +
'<input id="pf-title" maxlength="150" class="p-2 border rounded md:col-span-2" placeholder="Title (e.g. Python Certificate - NPTEL)"></div>' +
'<div class="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3"><input type="file" id="pf-file" accept=".pdf,.jpg,.jpeg,.png" class="p-1 border rounded bg-white text-sm"><input type="url" id="pf-link" class="p-2 border rounded" placeholder="...or paste https:// link"></div>' +
'<button id="pf-up" class="bg-blue-600 text-white px-6 py-2 rounded font-bold">Upload</button><span id="pf-up-msg" class="text-sm font-bold ml-3"></span><p class="pf-upload-hint text-[11px] text-gray-500 mt-2">PDF / JPG / PNG, max 4 MB. Your mentor and HOD can open and verify it.</p></div>' +
'<div id="pfMyFiles" class="space-y-2">' + pfFileRows(d.files, false) + '</div>';
    $('pf-save').onclick = savePfChanges; $('pf-up').onclick = uploadPfFile;
}

async function savePfChanges() {
    const changes = {};
    document.querySelectorAll('#pfMine .pf-in').forEach(i => { if (i.value.trim() !== i.dataset.old) changes[i.dataset.k] = i.value.trim(); });
    if (!Object.keys(changes).length) return setMsg('pf-save-msg', 'You have not changed anything.', 'err');
    setMsg('pf-save-msg', 'Submitting...', '');
    await busy('pf-save', async () => {
try { await apiCall('saveProfileChanges', { changes: changes }); stale('getMyProfile'); await showMyProfile(true); setMsg('pf-save-msg', 'Sent to your mentor for approval.', 'ok'); }
catch (e) { setMsg('pf-save-msg', 'Error: ' + e.message, 'err'); }
    });
}

function fileToB64(file) {
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(new Error('Could not read the file.')); r.readAsDataURL(file); });
}

async function uploadPfFile() {
    const cat = $('pf-cat').value, title = $('pf-title').value.trim(), link = $('pf-link').value.trim(), file = $('pf-file').files[0];
    if (!title) return setMsg('pf-up-msg', 'Enter a title.', 'err');
    if (!file && !link) return setMsg('pf-up-msg', 'Choose a file or paste a link.', 'err');
    if (file && file.size > 4 * 1024 * 1024) return setMsg('pf-up-msg', 'File is larger than 4 MB.', 'err');
    if (!file && !/^https:\/\//i.test(link)) return setMsg('pf-up-msg', 'Link must start with https://', 'err');
    setMsg('pf-up-msg', 'Uploading...', '');
    await busy('pf-up', async () => {
try {
    const body = { cat: cat, title: title };
    if (file) { body.data = await fileToB64(file); body.mime = file.type; body.fname = file.name; } else body.link = link;
    await apiCall('uploadStudentFile', body);
    stale('getMyProfile'); await showMyProfile(true); setMsg('pf-up-msg', 'Uploaded!', 'ok');
} catch (e) { setMsg('pf-up-msg', 'Error: ' + e.message, 'err'); }
    });
}

/* ------------------------ MENTOR / HOD: Student Profiles ------------------------ */
async function showStaffProfiles(force) {
    const role = String(currentUser.role || getUserRole(currentUser)).toUpperCase();
    if (!isHodAdmin() && role !== 'FACULTY') {
        showError('Student Profiles are available to Faculty, HOD, and Admin accounts only.');
        return;
    }
    hideAllViews();
    $('btnStaffProf').classList.add('active'); $('viewTitle').innerText = 'Student Profiles';
    $('staffProfilePanel').classList.remove('hidden'); $('loading').classList.remove('hidden');
    try {
const list = normalizeListResponse(await apiCall('getProfileRequests')).filter(r => r && typeof r === 'object');
setPfBadge(list.length); $('pfReqCount').innerText = '(' + list.length + ')';
$('pfReq').innerHTML = list.length ? list.map(r =>
    '<div class="bg-white border border-l-4 border-yellow-400 rounded-lg p-4" data-rid="' + esc(r.id) + '"><div class="flex flex-wrap justify-between gap-2"><div><b class="text-gray-800">' + esc(r.name || r.enr) + '</b> <span class="text-xs font-mono text-gray-500">' + esc(r.enr) + '</span> <span class="text-[10px] bg-gray-100 px-2 py-0.5 rounded">Sem ' + esc(r.sem) + '</span></div><span class="text-xs text-gray-400">' + esc(r.date) + '</span></div>' +
    '<div class="mt-2 text-sm space-y-1">' + normalizeListResponse(r.changes).filter(c => c && typeof c === 'object').map(c => '<div><span class="text-gray-500">' + esc(c.l) + ':</span> <s class="text-red-400">' + esc(c.old || '-') + '</s> &rarr; <b class="text-green-700">' + esc(c.nw || '-') + '</b></div>').join('') + '</div>' +
    '<div class="mt-3 flex flex-col md:flex-row gap-2"><input class="pf-rem flex-1 p-2 border rounded text-sm" placeholder="Remark (required to reject)"><button class="pf-rv bg-green-600 text-white px-4 py-2 rounded font-bold text-sm" data-d="Approved">Approve</button><button class="pf-rv bg-red-500 text-white px-4 py-2 rounded font-bold text-sm" data-d="Rejected">Reject</button><button class="pf-view bg-gray-100 border px-4 py-2 rounded font-bold text-sm text-gray-700" data-e="' + esc(r.enr) + '">View profile</button></div></div>'
).join('') : '<p class="text-gray-500 text-sm">No pending requests.</p>';
    } catch (e) { showError('Could not load requests: ' + e.message); }
    finally { $('loading').classList.add('hidden'); }
}

let pfCurrent = '';
let staffProfileRequestId = 0;
function student360LegacyField(profile, names) {
    const values = profile && profile.values && typeof profile.values === 'object'
        ? profile.values : {};
    const desired = names.map(name => String(name).toLowerCase().replace(/[^a-z0-9]/g, ''));
    const key = Object.keys(values).find(value =>
        desired.indexOf(String(value).toLowerCase().replace(/[^a-z0-9]/g, '')) >= 0
    );
    return key ? values[key] : '';
}

async function openStaffProfile(enr) {
    enr = String(enr || '').trim();
    if (!enr) return alert('Enter an enrollment number.');
    const requestId = ++staffProfileRequestId;
    $('student360SearchQuery').value = enr;
    $('pfView').innerHTML = '<div class="loader"></div>'; clearError();
    try {
let records = [];
try {
    records = await searchStudent360Profiles(enr);
} catch (searchError) {
    console.error('Student 360 search failed while opening a legacy profile.', searchError);
}
if (requestId !== staffProfileRequestId) return;
const d = await apiCall('getStudentProfile', { enr: enr });
if (requestId !== staffProfileRequestId) return;
const profile = d && typeof d === 'object' ? (d.profile || d.data || d.user || d) : {};
profile.files = normalizeListResponse(profile.files);
profile.requests = normalizeListResponse(profile.requests).filter(r => r && typeof r === 'object');
pfCurrent = enr;
const key = String(enr).toUpperCase().replace(/[^A-Z0-9]/g, '');
const selected = records.find(record =>
    String(record.Enrollment_No || '').toUpperCase().replace(/[^A-Z0-9]/g, '') === key
);
const fallback = selected || {
    Enrollment_No: profile.enr || enr,
    Student_ID: student360LegacyField(profile, ['Student_ID', 'StudentID']),
    Name: profile.name || student360LegacyField(profile, ['Name', 'FullName', 'StudentName']),
    Branch: student360LegacyField(profile, ['Branch', 'Department']),
    Current_Sem: profile.sem || '',
    Admission_No: student360LegacyField(profile, ['Admission_No', 'AdmissionNumber']),
    Aadhaar_No: student360LegacyField(profile, ['Aadhaar_No', 'AadhaarNumber', 'AadhaarCardNo', 'AadharNo', 'AadharCardNo']),
    PAN_No: student360LegacyField(profile, ['PAN_No', 'PANNumber', 'PANCardNo']),
    APAAR_ABC_ID: student360LegacyField(profile, ['APAAR_ABC_ID', 'APAAR', 'ABCID']),
    Scholar_No: student360LegacyField(profile, ['Scholar_No', 'ScholarNo']),
    Batch_Session: student360LegacyField(profile, ['Batch_Session', 'BatchSession', 'Batch']),
    Dream_Company: student360LegacyField(profile, ['Dream_Company', 'DreamCompany']),
    Father_Name: student360LegacyField(profile, ['Father_Name', 'FatherName']),
    Mother_Name: student360LegacyField(profile, ['Mother_Name', 'MotherName']),
    DOB: student360LegacyField(profile, ['DOB', 'DateOfBirth']),
    Gender: student360LegacyField(profile, ['Gender']),
    Blood_Group: student360LegacyField(profile, ['Blood_Group', 'BloodGroup']),
    Category: student360LegacyField(profile, ['Category']),
    Mobile: student360LegacyField(profile, ['Mobile', 'StudentMobile', 'StudentPhone']),
    Email: student360LegacyField(profile, ['Email', 'StudentEmail']),
    Parent_Mobile: student360LegacyField(profile, ['Parent_Mobile', 'ParentMobile']),
    LinkedIn_URL: student360LegacyField(profile, ['LinkedIn_URL', 'LinkedIn']),
    GitHub_URL: student360LegacyField(profile, ['GitHub_URL', 'GitHub']),
    Resume_URL: student360LegacyField(profile, ['Resume_URL', 'Resume']),
    Address: student360LegacyField(profile, ['Address', 'PermanentAddress']),
    Class10_Info: student360LegacyField(profile, ['Class10_Info', '10thDetails', 'TenthDetails']),
    Class12_Info: student360LegacyField(profile, ['Class12_Info', '12thDetails', 'TwelfthDetails']),
    JEE_Info: student360LegacyField(profile, ['JEE_Info', 'JEE', 'EntranceExam']),
    Sem_SGPA_JSON: student360LegacyField(profile, ['Sem_SGPA_JSON', 'SemesterResults', 'SGPA']),
    CGPA: student360LegacyField(profile, ['CGPA']),
    Active_Backlogs: student360LegacyField(profile, ['Active_Backlogs', 'Backlogs']),
    Mentor_Remarks_JSON: '',
    Achievements_JSON: '',
    Projects_Internships_JSON: '',
    Placement_JSON: '',
    Certificates: []
};
renderStudent360Card(fallback);
$('pfView').innerHTML = '<section class="rounded-xl border border-slate-200 bg-white p-4">' +
    '<h3 class="mb-3 font-bold text-slate-800"><i class="fas fa-folder-open mr-1"></i> Documents &amp; profile update history</h3>' +
    '<h4 class="mb-2 text-sm font-bold text-slate-600">Uploaded files</h4>' +
    '<div id="pfStaffFiles" class="space-y-2 mb-5">' + pfFileRows(profile.files, true) + '</div>' +
    '<h4 class="mb-2 text-sm font-bold text-slate-600">Update history</h4>' +
    (profile.requests.length ? profile.requests.map(r => '<p class="text-xs text-gray-600 mb-1">' +
        statusPill(r.status) + ' ' + esc(r.date) + ' &middot; ' +
        Object.keys(r.changes && typeof r.changes === 'object' ? r.changes : {}).length +
        ' field(s)' + (r.remark ? ' &middot; ' + esc(r.remark) : '') + '</p>').join('') :
        '<p class="text-xs text-gray-400">None.</p>') + '</section>';
$('pfView').scrollIntoView({ behavior: 'smooth' });
    } catch (e) {
        if (requestId !== staffProfileRequestId) return;
        $('pfView').innerHTML = '<div class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">Could not load the complete student profile: ' +
            esc(e.message) + ' <button type="button" class="pf-retry-profile ml-2 underline font-bold" data-enrollment="' +
            esc(enr) + '">Retry</button></div>';
        showError(e.message);
    }
}

$('staffProfilePanel').addEventListener('click', async e => {
    const closeStudent360 = e.target.closest('[data-student360-close]');
    if (closeStudent360 || e.target.id === 'student360Modal') return closeStudent360Editor();
    const autoInternal = e.target.closest('[data-student360-auto-internal]');
    if (autoInternal) {
        student360AutoCalculateInternal(autoInternal);
        return;
    }
    const addSubject = e.target.closest('[data-student360-subject-add]');
    if (addSubject && student360SubjectsEditor) {
        student360SubjectsEditorCapture();
        const semester = student360SubjectsEditor.selected;
        if (!student360SubjectsEditor.semesters[semester]) student360SubjectsEditor.semesters[semester] = [];
        student360SubjectsEditor.semesters[semester].push(student360NewSubjectEditorData());
        student360RenderSubjectsEditor();
        return;
    }
    const removeSubject = e.target.closest('[data-student360-subject-remove]');
    if (removeSubject && student360SubjectsEditor) {
        student360SubjectsEditorCapture();
        const semester = student360SubjectsEditor.selected;
        student360SubjectsEditor.semesters[semester].splice(
            Number(removeSubject.dataset.student360SubjectRemove), 1
        );
        student360RenderSubjectsEditor();
        return;
    }
    const pdfStudent360 = e.target.closest('[data-student360-pdf]');
    if (pdfStudent360 && student360CurrentRecord) return openStudent360Pdf(student360CurrentRecord);
    const editStudent360 = e.target.closest('#student360EditButton');
    if (editStudent360) return openStudent360Editor();
    const sensitiveToggle = e.target.closest('[data-student360-sensitive-toggle]');
    if (sensitiveToggle && isHodAdmin()) {
        const field = sensitiveToggle.dataset.student360SensitiveToggle;
        if (STUDENT360_SENSITIVE_FIELDS.indexOf(field) < 0 || !student360CurrentRecord) return;
        const revealed = sensitiveToggle.getAttribute('aria-pressed') === 'true';
        const value = revealed
            ? student360SensitiveMask(field)
            : student360DisplayValue(student360CurrentRecord[field]);
        const valueElement = sensitiveToggle.parentElement.querySelector(
            '[data-student360-sensitive-value="' + field + '"]'
        );
        if (valueElement) valueElement.textContent = value;
        sensitiveToggle.setAttribute('aria-pressed', revealed ? 'false' : 'true');
        sensitiveToggle.textContent = revealed ? 'Reveal' : 'Hide';
        return;
    }
    const tab = e.target.closest('[data-student360-tab]');
    if (tab) {
        selectStudent360Tab(tab);
        return;
    }
    const result = e.target.closest('[data-student360-enrollment]');
    if (result) {
        const enrollment = result.dataset.student360Enrollment;
        const record = student360CurrentResults.find(item => item.Enrollment_No === enrollment);
        if (record) renderStudent360Card(record);
        return;
    }
    const retryProfile = e.target.closest('.pf-retry-profile');
    const view = e.target.closest('.pf-view'), rv = e.target.closest('.pf-rv'), fv = e.target.closest('.pf-fv');
    if (retryProfile) return openStaffProfile(retryProfile.dataset.enrollment);
    if (view) return openStaffProfile(view.dataset.e);
    const btn = rv || fv;
    if (!btn) return;
    const box = btn.closest(rv ? '[data-rid]' : '[data-fid]');
    const remark = box.querySelector('.pf-rem').value.trim();
    if (btn.dataset.d === 'Rejected' && !remark) return alert('Please write a short reason for rejecting.');
    btn.disabled = true;
    try {
if (rv) { await apiCall('reviewProfileRequest', { id: box.dataset.rid, decision: btn.dataset.d, remark: remark }); await showStaffProfiles(true); }
else { await apiCall('reviewFile', { id: box.dataset.fid, decision: btn.dataset.d, remark: remark }); }
if (pfCurrent) openStaffProfile(pfCurrent);
    } catch (err) { btn.disabled = false; alert('Error: ' + err.message); }
});
$('studentProfilePanel').addEventListener('click', e => {
    const pdfStudent360 = e.target.closest('[data-student360-pdf]');
    if (pdfStudent360 && student360CurrentRecord) {
        openStudent360Pdf(student360CurrentRecord);
        return;
    }
    const tab = e.target.closest('[data-student360-tab]');
    if (tab) selectStudent360Tab(tab);
});
$('staffProfilePanel').addEventListener('change', event => {
    const semester = event.target.closest('[data-student360-subject-semester]');
    if (semester) student360SelectSubjectSemester(semester);
});
$('studentProfilePanel').addEventListener('change', event => {
    const semester = event.target.closest('[data-student360-subject-semester]');
    if (semester) student360SelectSubjectSemester(semester);
});
$('student360EditFields').addEventListener('change', event => {
    const semester = event.target.closest('[data-student360-subject-editor-semester]');
    if (!semester || !student360SubjectsEditor) return;
    student360SubjectsEditorCapture();
    student360SubjectsEditor.selected = semester.value;
    if (!student360SubjectsEditor.semesters[semester.value]) {
        student360SubjectsEditor.semesters[semester.value] = [];
    }
    student360RenderSubjectsEditor();
});
$('student360EditFields').addEventListener('input', event => {
    if (event.target.matches('[data-student360-score-component], [data-student360-subject-max-field]')) {
        student360UpdateSubjectMarkPreview(event.target);
    }
});
$('student360SearchForm').addEventListener('submit', event => {
    event.preventDefault();
    searchStudent360Profiles($('student360SearchQuery').value).catch(error =>
        console.error('Student 360 search failed.', error)
    );
});
$('student360EditForm').addEventListener('submit', saveStudent360Edit);

const PORTAL_CREDIT_STUDENTS = [
    { name: 'Sparsh Srivastava', enrollment: '0131AD231067', role: 'Lead Developer & System Architecture', guidedBy: 'Prof. Ravinder Tanwar (HOD - CSE - AI & Data Science)', contribution: 'End-to-end portal UI, Apps Script sync, role workflows, embed build & deployment' }
];
const PORTAL_RESOURCES = {
    'study-materials': { heading: 'Study Materials', back: 'Study Materials', description: 'Browse public curriculum and available course resources.', action: 'getStudyMaterialsData', loading: 'Loading study materials...' },
    timetable: { heading: 'Timetable', back: 'Timetable', description: 'Department timetable and class schedule.', action: 'getPortalTabItems', tabKey: 'timetable', loading: 'Syncing timetable...' },
    events: { heading: 'Events', back: 'Events', description: 'Department events, activities, and announcements.', action: 'getPortalTabItems', tabKey: 'events', loading: 'Loading departmental events...' },
    projects: { heading: 'Projects', back: 'Projects', description: 'Projects and student work from the department.', action: 'getPortalTabItems', tabKey: 'projects', loading: 'Loading department projects...' },
    'scheme-syllabus': { heading: 'Scheme and Syllabus', back: 'Scheme and Syllabus', description: 'Program scheme and syllabus documents.', action: 'getPortalTabItems', tabKey: 'scheme-syllabus', loading: 'Loading scheme and syllabus...' },
    'academic-calendar': { heading: 'Academic Calendar', back: 'Academic Calendar', description: 'Academic sessions, semester schedules, and calendar links.', action: 'getPortalTabItems', tabKey: 'academic-calendar', loading: 'Loading academic calendar...' },
    'training-placement': { heading: 'T & P', back: 'T & P', description: 'Training, placement, and career resources.', action: 'getPortalTabItems', tabKey: 'training-placement', loading: 'Loading training and placement information...' },
    'co-po-pso': { heading: 'CO-PO-PSO', back: 'CO-PO-PSO', description: 'Course and program outcome information.', action: 'getPortalTabItems', tabKey: 'co-po-pso', loading: 'Loading program outcomes...' },
    sdg: { heading: 'SDG', back: 'SDG', description: 'Sustainable Development Goal highlights and department mappings.', action: 'getPortalTabItems', tabKey: 'sdg', loading: 'Loading SDG information...' },
    credits: { heading: 'Credits', back: 'Credits', description: 'Contributors and acknowledgements for the department portal.', embeddedRenderer: renderPortalCredits }
};
const DESKTOP_PORTAL_TABS = [
    { key: 'timetable', label: 'Timetable', title: 'Timetable' },
    { key: 'events', label: 'Events', title: 'Events' },
    { key: 'projects', label: 'Projects', title: 'Projects' },
    { key: 'scheme-syllabus', label: 'Scheme and Syllabus', title: 'Scheme and Syllabus' },
    { key: 'academic-calendar', label: 'Academic Calendar', title: 'Academic Calendar' },
    { key: 'training-placement', label: 'T & P', title: 'Training & Placement' },
    { key: 'co-po-pso', label: 'CO-PO-PSO', title: 'CO-PO-PSO' },
    { key: 'sdg', label: 'SDG', title: 'SDG' },
    { key: 'instagram', label: 'Instagram', title: 'Instagram' }
];
let desktopPortalActiveTab = 'timetable';
let desktopPortalItems = [];
let desktopPortalSaving = false;
let desktopInstagramSaving = false;
let portalInstagramConfigCache = null;
let portalInstagramConfigPending = null;

function desktopPortalTab(tabKey) {
    const key = String(tabKey || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return DESKTOP_PORTAL_TABS.find(tab => tab.key.toLowerCase().replace(/[^a-z0-9]/g, '') === key) || null;
}

function setDesktopPortalMessage(message, isError) {
    const element = $('desktopPortalItemMessage');
    element.innerText = message || '';
    element.classList.toggle('text-red-700', Boolean(isError));
    element.classList.toggle('text-green-700', Boolean(message) && !isError);
    element.classList.toggle('text-gray-600', !message);
}

async function showDesktopPortalTab(tabKey, refresh) {
    const tab = desktopPortalTab(tabKey);
    if (!tab) return;
    const role = String(currentUser.role || getUserRole(currentUser)).toUpperCase();
    if (tab.key === 'instagram' && role !== 'DESTOP') {
        showError('The Instagram settings tab is available to the DESTOP portal manager only.');
        return;
    }
    desktopPortalActiveTab = tab.key;
    hideAllViews();
    $('desktopPortalManagerPanel').classList.remove('hidden');
    $('viewRefresh').classList.add('hidden');
    $('viewTitle').innerText = 'Portal Content Manager';
    document.querySelectorAll('[data-desktop-portal-tab]').forEach(button => {
        button.classList.toggle('active', button.dataset.desktopPortalTab === tab.key);
    });
    const instagramTab = tab.key === 'instagram';
    $('desktopPortalContentFormSection').classList.toggle('hidden', instagramTab);
    $('desktopPortalItemsSection').classList.toggle('hidden', instagramTab);
    $('desktopInstagramSettings').classList.toggle('hidden', !instagramTab);
    if (instagramTab) {
        $('desktopPortalFormHelp').innerText = 'Manage the Instagram link shown on the Home page.';
        return loadDesktopInstagramConfig(refresh === true);
    }
    $('desktopPortalFormHelp').innerText = 'Manage public ' + tab.title + ' content.';
    if (!refresh) {
        resetDesktopPortalItemForm();
    }
    return loadDesktopPortalItems();
}

function validPortalInstagramUrl(value) {
    const url = String(value || '').trim();
    return url.length <= 500 && /^https?:\/\/[^/\s?#]+(?:[/?#][^\s]*)?$/i.test(url);
}

function applyPortalInstagramConfig(config) {
    const link = $('homeInstagramLink');
    const label = $('homeInstagramLabel');
    if (!link || !label) return;
    const url = config && validPortalInstagramUrl(config.url) ? config.url.trim() : '';
    link.href = url || 'https://www.instagram.com/';
    const handle = String(config && config.label || '').trim();
    label.textContent = handle ? 'Instagram · ' + handle : 'Instagram';
}

async function loadPortalInstagramConfig(force) {
    if (!force && portalInstagramConfigCache) {
        applyPortalInstagramConfig(portalInstagramConfigCache);
        return portalInstagramConfigCache;
    }
    if (!force && portalInstagramConfigPending) return portalInstagramConfigPending;
    const request = apiCall('getPortalConfig', {}, { portal: true }).then(response => {
        assertMutationSucceeded(response);
        const config = response && response.config && response.config.instagram || {};
        portalInstagramConfigCache = {
            url: validPortalInstagramUrl(config.url) ? String(config.url).trim() : '',
            label: String(config.label || '').trim()
        };
        applyPortalInstagramConfig(portalInstagramConfigCache);
        return portalInstagramConfigCache;
    }).catch(error => {
        applyPortalInstagramConfig(null);
        throw error;
    }).finally(() => {
        if (portalInstagramConfigPending === request) portalInstagramConfigPending = null;
    });
    portalInstagramConfigPending = request;
    return request;
}

async function loadDesktopInstagramConfig(force) {
    const message = $('desktopInstagramMessage');
    message.textContent = 'Loading saved Instagram settings...';
    try {
        const config = await loadPortalInstagramConfig(force === true);
        $('desktopInstagramUrl').value = config.url;
        $('desktopInstagramLabel').value = config.label;
        message.textContent = config.url ? 'Saved Instagram link loaded.' :
            'No saved link yet. The Home page is using its default Instagram link.';
    } catch (error) {
        message.textContent = 'Could not load Instagram settings: ' + String(error.message || error);
    }
}

async function saveDesktopInstagramConfig(event) {
    if (event) event.preventDefault();
    if (String(currentUser.role || getUserRole(currentUser)).toUpperCase() !== 'DESTOP') {
        setDesktopInstagramMessage('Only the DESTOP portal manager can update this link.', true);
        return;
    }
    const url = $('desktopInstagramUrl').value.trim();
    const label = $('desktopInstagramLabel').value.trim();
    if (!validPortalInstagramUrl(url)) {
        setDesktopInstagramMessage('Enter a valid URL beginning with http:// or https://.', true);
        return;
    }
    if (label.length > 80) {
        setDesktopInstagramMessage('Display labels must be 80 characters or fewer.', true);
        return;
    }
    if (desktopInstagramSaving) return;
    desktopInstagramSaving = true;
    $('desktopInstagramSave').disabled = true;
    setDesktopInstagramMessage('Saving Instagram settings...', false);
    try {
        assertMutationSucceeded(await apiCall('saveInstagramPortalConfig', {
            url: url,
            label: label
        }));
        portalInstagramConfigCache = null;
        portalInstagramConfigPending = null;
        await loadPortalInstagramConfig(true);
        setDesktopInstagramMessage('Instagram link saved and Home page updated.', false);
    } catch (error) {
        setDesktopInstagramMessage('Could not save Instagram settings: ' +
            String(error && error.message || 'Unknown error'), true);
        console.error('Could not save DESTOP Instagram settings.', error);
    } finally {
        desktopInstagramSaving = false;
        $('desktopInstagramSave').disabled = false;
    }
}

function setDesktopInstagramMessage(message, isError) {
    const element = $('desktopInstagramMessage');
    element.textContent = message || '';
    element.classList.toggle('text-red-700', Boolean(isError));
    element.classList.toggle('text-green-700', Boolean(message) && !isError);
    element.classList.toggle('text-gray-600', !message);
}

async function loadDesktopPortalItems() {
    const tab = desktopPortalTab(desktopPortalActiveTab);
    if (!tab) return false;
    $('desktopPortalItems').innerHTML = '<div class="rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm text-gray-600">Loading items...</div>';
    try {
        const response = assertMutationSucceeded(await apiCall(
            'getPortalTabItems', { tabKey: tab.key }, { portal: true }
        ));
        desktopPortalItems = Array.isArray(response && response.items)
            ? response.items
            : portalResponseItems(response).filter(item => item && typeof item === 'object');
        renderDesktopPortalItems();
        return true;
    } catch (error) {
        desktopPortalItems = [];
        $('desktopPortalItemsCount').innerText = '';
        $('desktopPortalItems').innerHTML = '<div class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">' +
            esc('Could not load portal content: ' + (error && error.message || 'Unknown error')) + '</div>';
        console.error('Could not load DESTOP portal content.', error);
        return false;
    }
}

function renderDesktopPortalItems() {
    $('desktopPortalItemsCount').innerText = desktopPortalItems.length + ' item' +
        (desktopPortalItems.length === 1 ? '' : 's');
    if (!desktopPortalItems.length) {
        $('desktopPortalItems').innerHTML = portalEmptyState('No records uploaded yet.');
        return;
    }
    $('desktopPortalItems').innerHTML = desktopPortalItems.map(item => {
        const itemId = portalValue(item, ['id', 'itemId']);
        const title = portalValue(item, ['title']) || 'Untitled';
        const category = portalValue(item, ['category', 'role']);
        const semester = portalValue(item, ['semester']);
        const description = portalValue(item, ['description', 'contribution', 'techStack']);
        const rawUrl = portalResourceLink(item);
        const normalizedUrl = rawUrl ? safeUrl(rawUrl) : '';
        const url = normalizedUrl === '#' ? '' : normalizedUrl;
        const metadata = [category, semester].filter(Boolean).join(' · ');
        return '<article class="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">' +
            '<div class="flex flex-wrap items-start justify-between gap-3">' +
                '<div class="flex min-w-0 items-start gap-3">' +
                    '<span class="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700"><i class="fas fa-link" aria-hidden="true"></i></span>' +
                    '<div class="min-w-0"><div class="flex flex-wrap items-center gap-2"><h3 class="font-extrabold text-gray-900">' + esc(title) + '</h3>' +
                        (portalValue(item, ['badge', 'tag']) ? '<span class="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-extrabold text-amber-800">' + esc(portalValue(item, ['badge', 'tag'])) + '</span>' : '') +
                        '</div>' +
                        (metadata ? '<p class="mt-1 text-xs font-semibold text-gray-500">' + esc(metadata) + '</p>' : '') +
                        (description ? '<p class="mt-2 whitespace-pre-wrap text-sm leading-6 text-gray-600">' + esc(description) + '</p>' : '') +
                    '</div>' +
                '</div>' +
                '<div class="flex shrink-0 flex-wrap items-center gap-2">' +
                    (url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" class="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-bold text-blue-800">Open Link <i class="fas fa-chevron-right ml-1" aria-hidden="true"></i></a>' : '') +
                    '<button type="button" data-item-id="' + esc(itemId) + '" onclick="editDesktopPortalItemFromButton(this)" class="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-bold text-gray-700">Edit</button>' +
                    '<button type="button" data-item-id="' + esc(itemId) + '" onclick="deleteDesktopPortalItemFromButton(this)" class="rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-bold text-red-700">Delete</button>' +
                '</div>' +
            '</div>' +
        '</article>';
    }).join('');
}

function desktopPortalInitials(name) {
    return String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2)
        .map(part => part.charAt(0).toUpperCase()).join('') || '?';
}

function resetDesktopPortalItemForm() {
    $('desktopPortalItemForm').reset();
    $('desktopPortalItemId').value = '';
    setDesktopPortalMessage('', false);
}

function editDesktopPortalItemFromButton(button) {
    const item = desktopPortalItems.find(candidate =>
        portalValue(candidate, ['id', 'itemId']) === String(button && button.dataset.itemId || '')
    );
    if (!item) {
        setDesktopPortalMessage('That item is no longer in the list. Refresh and try again.', true);
        return;
    }
    $('desktopPortalItemId').value = portalValue(item, ['id', 'itemId']);
    $('desktopPortalItemTitle').value = portalValue(item, ['title']);
    $('desktopPortalItemCategory').value = portalValue(item, ['category', 'role']);
    $('desktopPortalItemSemester').value = portalValue(item, ['semester']);
    $('desktopPortalItemUrl').value = portalValue(item, ['url', 'link']);
    $('desktopPortalItemBadge').value = portalValue(item, ['badge', 'tag']);
    $('desktopPortalItemDescription').value =
        portalValue(item, ['description', 'contribution', 'techStack']);
    setDesktopPortalMessage('Editing "' + portalValue(item, ['title']) + '".', false);
    $('desktopPortalItemTitle').focus({ preventScroll: true });
}

async function saveDesktopPortalItem(event) {
    if (event) event.preventDefault();
    if (desktopPortalSaving) return;
    const tab = desktopPortalTab(desktopPortalActiveTab);
    if (!tab) return;
    const item = {
        tabKey: tab.key,
        id: $('desktopPortalItemId').value.trim(),
        title: $('desktopPortalItemTitle').value.trim(),
        category: $('desktopPortalItemCategory').value.trim(),
        semester: $('desktopPortalItemSemester').value.trim(),
        url: $('desktopPortalItemUrl').value.trim(),
        badge: $('desktopPortalItemBadge').value.trim(),
        description: $('desktopPortalItemDescription').value.trim()
    };
    desktopPortalSaving = true;
    $('desktopPortalItemSave').disabled = true;
    $('desktopPortalItemSave').innerText = 'Saving...';
    setDesktopPortalMessage('', false);
    try {
        assertMutationSucceeded(await apiCall('savePortalTabItem', { tabKey: tab.key, item: item }));
        resetDesktopPortalItemForm();
        const refreshed = await loadDesktopPortalItems();
        setDesktopPortalMessage(refreshed ? 'Portal content saved.' : 'Saved, but the list could not be refreshed. Use Refresh to retry.', !refreshed);
    } catch (error) {
        setDesktopPortalMessage('Could not save portal content: ' + (error && error.message || 'Unknown error'), true);
        console.error('Could not save DESTOP portal content.', error);
    } finally {
        desktopPortalSaving = false;
        $('desktopPortalItemSave').disabled = false;
        $('desktopPortalItemSave').innerHTML = '<i class="fas fa-save mr-1"></i> Save Changes';
    }
}

async function deleteDesktopPortalItemFromButton(button) {
    const id = String(button && button.dataset.itemId || '');
    const item = desktopPortalItems.find(candidate => portalValue(candidate, ['id', 'itemId']) === id);
    if (!item) return setDesktopPortalMessage('That item is no longer in the list. Refresh and try again.', true);
    if (!window.confirm('Delete "' + portalValue(item, ['title']) + '"?')) return;
    try {
        assertMutationSucceeded(await apiCall('deletePortalTabItem', {
            tabKey: desktopPortalActiveTab,
            id: id
        }));
        if ($('desktopPortalItemId').value === id) resetDesktopPortalItemForm();
        const refreshed = await loadDesktopPortalItems();
        setDesktopPortalMessage(refreshed ? 'Portal content deleted.' : 'Deleted, but the list could not be refreshed. Use Refresh to retry.', !refreshed);
    } catch (error) {
        setDesktopPortalMessage('Could not delete portal content: ' + (error && error.message || 'Unknown error'), true);
        console.error('Could not delete DESTOP portal content.', error);
    }
}

async function refreshPortalResourceView() {
    const config = PORTAL_RESOURCES[activePortalResource];
    if (!config) return;
    if (config.tabKey && typeof stale === 'function') stale('getPortalTabItems');
    await showPortalResource(activePortalResource);
}
const PORTAL_EVENT_CATEGORIES = ['Seminars', 'Workshops & Symposia', 'Academic Defenses', 'Innovation & Hackathons', 'Student Activities'];
let portalEventItems = [];
let portalEventPeriod = 'upcoming';
let portalEventCategory = '';
let portalStudyState = { semester: '1', subjectCode: '', view: 'subjects' };
const STUDY_VISITOR_STORAGE_KEY = 'jnct_study_visitor_v2';
const STUDY_VISITOR_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
let studyVisitorProfileMemory = null;
const PORTAL_THEME_STORAGE_KEY = 'jnct_public_portal_theme_v1';

function applyPortalTheme(theme, persist) {
    const selectedTheme = theme === 'dark' ? 'dark' : 'light';
    const dark = selectedTheme === 'dark';
    document.documentElement.dataset.portalTheme = selectedTheme;
    ['portalThemeToggle', 'dashboardThemeToggle'].forEach(id => {
        const button = $(id);
        if (!button) return;
        const label = dark ? 'Light mode' : 'Dark mode';
        button.setAttribute('aria-label', 'Switch to ' + (dark ? 'light' : 'dark') + ' mode');
        button.setAttribute('aria-pressed', String(dark));
        button.title = 'Switch to ' + (dark ? 'light' : 'dark') + ' mode';
        button.innerHTML = '<i class="fas fa-' + (dark ? 'sun' : 'moon') +
            '" aria-hidden="true"></i><span>' + label + '</span>';
    });
    if (!persist) return;
    try {
        localStorage.setItem(PORTAL_THEME_STORAGE_KEY, selectedTheme);
    } catch (error) {
        showError('Theme preference could not be saved: ' + String(error && error.message || error));
    }
}

function initializePortalTheme() {
    let theme = 'light';
    try {
        theme = localStorage.getItem(PORTAL_THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
    } catch (error) {
        showError('Theme preference could not be loaded: ' + String(error && error.message || error));
    }
    applyPortalTheme(theme, false);
}

function togglePortalTheme() {
    const currentTheme = document.documentElement.dataset.portalTheme === 'dark' ? 'dark' : 'light';
    applyPortalTheme(currentTheme === 'dark' ? 'light' : 'dark', true);
}

function setPortalElementHidden(id, hidden) {
    const element = $(id);
    if (!element) return null;
    element.classList.toggle('hidden', Boolean(hidden));
    return element;
}

function showHomeLanding() {
    portalResourceRequestId++;
    activePortalResource = '';
    setPortalElementHidden('dashboardScreen', true);
    setPortalElementHidden('loginScreen', true);
    setPortalElementHidden('homeScreen', false);
    setPortalElementHidden('homeView', false);
    setPortalElementHidden('portalLauncherView', true);
    setPortalElementHidden('portalResourceView', true);
    setPortalElementHidden('homeCredits', true);
    setPortalElementHidden('popup', true);
    setPortalElementHidden('studyVisitorModal', true);
    [
        'welcomePanel', 'pwdPanel', 'adminPanel', 'facultyPanel', 'staffSubjectPanel',
        'facultyPerformancePanel', 'mentorInternshipProjectsPanel', 'fdprPanel', 'staffAnnPanel', 'tasksPanel', 'studentPerformancePanel',
        'myCoursesPanel', 'studentInternshipProjectsPanel', 'studentAnnPanel', 'mentorPanel', 'studentSubjectPanel',
        'studentListPanel', 'studentProfilePanel', 'staffProfilePanel', 'registrarPanel', 'loading'
    ].forEach(id => setPortalElementHidden(id, true));
    if (document.body) document.body.style.overflow = '';
    try { window.scrollTo({ top: 0, behavior: 'auto' }); }
    catch (error) { console.warn('Could not reset portal scroll after returning home.', error); }
}

function showPortalLauncher() {
    portalResourceRequestId++;
    activePortalResource = '';
    setPortalElementHidden('dashboardScreen', true);
    setPortalElementHidden('loginScreen', true);
    setPortalElementHidden('homeScreen', false);
    setPortalElementHidden('homeView', true);
    setPortalElementHidden('portalLauncherView', false);
    setPortalElementHidden('portalResourceView', true);
    setPortalElementHidden('homeCredits', false);
    setPortalElementHidden('popup', true);
    setPortalElementHidden('studyVisitorModal', true);
    if (typeof loadPortalInstagramConfig === 'function') {
        loadPortalInstagramConfig(false).catch(error =>
            console.error('Could not refresh the Home Instagram link.', error)
        );
    }
    if (document.body) document.body.style.overflow = '';
    try { window.scrollTo({ top: 0, behavior: 'auto' }); }
    catch (error) { console.warn('Could not reset portal scroll after opening the launcher.', error); }
}

function showLmsLogin() {
    portalResourceRequestId++;
    activePortalResource = '';
    setPortalElementHidden('studyVisitorModal', true);
    setPortalElementHidden('homeScreen', true);
    setPortalElementHidden('dashboardScreen', true);
    setPortalElementHidden('loginScreen', false);
    try { window.scrollTo({ top: 0, behavior: 'auto' }); }
    catch (error) { console.warn('Could not reset portal scroll before login.', error); }
    const loginId = $('loginId');
    if (loginId && typeof loginId.focus === 'function') loginId.focus();
}

function portalResponseItems(response) {
    if (Array.isArray(response)) return response;
    if (!response || typeof response !== 'object') return [];
    if (Array.isArray(response.items)) return response.items;
    if (Array.isArray(response.records)) return response.records;
    if (Array.isArray(response.events)) return response.events;
    if (Array.isArray(response.projects)) return response.projects;
    if (Array.isArray(response.timetable)) return response.timetable;
    if (Array.isArray(response.calendar)) return response.calendar;
    if (Array.isArray(response.schemes)) return response.schemes;
    if (Array.isArray(response.schemeSyllabus)) return response.schemeSyllabus;
    if (Array.isArray(response.data)) return response.data;
    return normalizeListResponse(response);
}

function portalResourceHasItems(key, response) {
    if (key === 'study-materials' && typeof normalizePortalStudyMaterials === 'function') {
        return Boolean(response && typeof response === 'object'
            && ['subjects', 'materials', 'general', 'mentors', 'hod', 'items', 'schemeSyllabus']
                .some(name => responseSection(response, [name]) !== undefined));
    }
    if (key === 'scheme-syllabus' && response && Array.isArray(response.schemeSyllabus)) return true;
    return portalResponseItems(response).length > 0;
}

async function requestPortalResource(key) {
    const config = PORTAL_RESOURCES[key];
    if (config.tabKey) {
        const response = await apiCall('getPortalTabItems', { tabKey: config.tabKey }, { portal: true });
        return { response: response, action: 'getPortalTabItems' };
    }
    const attempts = [];
    if (key === 'study-materials') {
        attempts.push({ action: 'getStudyMaterialsData' });
        attempts.push({ action: 'getPublicStudyResources' });
    } else {
        if (config.action !== 'getPortalResources') attempts.push({ action: config.action });
        attempts.push({ action: 'getPortalResources', payload: { section: config.section || key } });
    }
    let lastError = null, emptyResponse = null, emptyAction = '';
    for (let i = 0; i < attempts.length; i++) {
        const attempt = attempts[i];
        try {
            const response = await apiCall(attempt.action, attempt.payload, { portal: true });
            if (portalResourceHasItems(key, response)) return { response: response, action: attempt.action };
            if (emptyResponse === null) {
                emptyResponse = response;
                emptyAction = attempt.action;
            }
        } catch (error) {
            lastError = error;
            if (error && error.transient) throw error;
        }
    }
    if (emptyResponse !== null) return { response: emptyResponse, action: emptyAction, fallbackError: lastError };
    throw lastError || new Error('The resource endpoint returned no response.');
}

async function showPortalResource(key, focusSearch, skipVisitorTracking) {
    const config = PORTAL_RESOURCES[key];
    if (!config) return showPortalLauncher();
    activePortalResource = key;
    const requestId = ++portalResourceRequestId;
    $('dashboardScreen').classList.add('hidden');
    $('loginScreen').classList.add('hidden');
    $('homeScreen').classList.remove('hidden');
    $('homeView').classList.add('hidden');
    $('portalLauncherView').classList.add('hidden');
    $('portalResourceView').classList.remove('hidden');
    $('homeCredits').classList.add('hidden');
    const isStudyMaterials = key === 'study-materials';
    const isManagedPortalTab = Boolean(config.tabKey || config.embeddedRenderer);
    $('portalResourceBackRow').classList.toggle('hidden', isStudyMaterials);
    $('portalTabTopActions').classList.toggle('hidden', !isManagedPortalTab);
    $('portalResourceTopTitle').innerText = config.heading;
    $('portalResourceHeading').classList.toggle('hidden', isManagedPortalTab);
    $('portalResourceBack').innerText = isManagedPortalTab ? 'Back to Home' : '< ' + config.back;
    $('portalGenericResourceHeading').classList.toggle('hidden', isStudyMaterials || isManagedPortalTab);
    $('studyPortalHeader').classList.toggle('hidden', !isStudyMaterials);
    $('studyPortalFooter').classList.toggle('hidden', !isStudyMaterials);
    $('portalResourceHeading').innerText = config.heading;
    $('portalResourceDescription').innerText = config.description;
    if (isStudyMaterials) updateStudyVisitorGreeting();
    $('portalResourceMessage').classList.add('hidden');
    $('portalResourceMessage').innerHTML = '';
    $('portalResourceContent').className = key === 'study-materials' ? 'study-portal-content' : '';
    $('portalResourceContent').innerHTML = '';
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (isStudyMaterials) {
        initializeStudyVisitor(skipVisitorTracking);
        if (!getStudyVisitorProfile()) {
            $('portalResourceLoading').classList.add('hidden');
            return;
        }
        if (portalStudyMaterialsCache) renderPortalStudyMaterials(portalStudyMaterialsCache);
    }
    if (focusSearch) setTimeout(() => {
        const search = $('portalStudySearch');
        if (search) search.focus({ preventScroll: true });
    }, 0);
    if (typeof config.embeddedRenderer === 'function') {
        $('portalResourceLoading').classList.add('hidden');
        $('portalResourceContent').innerHTML = config.embeddedRenderer();
        return;
    }
    $('portalResourceLoadingText').innerText = config.loading;
    $('portalResourceLoading').classList.remove('hidden');
    try {
        const result = await requestPortalResource(key);
        if (requestId !== portalResourceRequestId || activePortalResource !== key) return;
        $('portalResourceLoading').classList.add('hidden');
        if (key === 'study-materials') {
            portalStudyMaterialsCache = result.response;
            renderPortalStudyMaterials(result.response);
        } else {
            renderPortalResource(key, result.response, result.action);
        }
        if (result.action !== config.action && key !== 'study-materials') {
            showPortalResourceNotice('Showing data returned by the portal-resources fallback.');
        }
    } catch (error) {
        if (requestId !== portalResourceRequestId || activePortalResource !== key) return;
        $('portalResourceLoading').classList.add('hidden');
        if (key === 'study-materials') {
            renderPortalStudyMaterials({ schemeSyllabus: [], materials: [] });
            showPortalResourceNotice('Study material data could not be loaded: ' + portalErrorDetail(error));
            return;
        }
        if (key === 'scheme-syllabus') {
            renderPortalSchemes([]);
            showPortalResourceNotice('Scheme and syllabus data could not be loaded: ' + portalErrorDetail(error));
            return;
        }
        if (key === 'events') {
            portalEventItems = [];
            portalEventPeriod = 'upcoming';
            portalEventCategory = '';
            renderPortalEvents();
            showPortalResourceNotice('Live event records could not be loaded: ' + portalErrorDetail(error));
            return;
        }
        if (key === 'co-po-pso') {
            renderPortalResource(key, { items: [] });
            showPortalResourceNotice('Live outcome mappings could not be loaded; showing the department outcomes configured on the Home view.');
            return;
        }
        $('portalResourceContent').innerHTML = '<div class="bg-white border border-amber-200 rounded-xl p-5"><h3 class="font-bold text-gray-800">Resource data is unavailable</h3><p class="text-sm text-gray-600 mt-2">' +
            esc(error && error.message ? error.message : 'The connected backend did not return this resource.') +
            '</p><div class="flex flex-wrap gap-3 mt-4"><button type="button" class="bg-blue-700 text-white px-4 py-2 rounded-lg font-bold" onclick="showPortalResource(\'' + key + '\')">Retry</button><button type="button" class="bg-gray-100 text-gray-700 px-4 py-2 rounded-lg font-bold" onclick="showLmsLogin()">Open LMS</button></div></div>';
    } finally {
        $('portalResourceLoading').classList.add('hidden');
    }
}

function showPortalResourceNotice(message) {
    $('portalResourceMessage').innerText = message;
    $('portalResourceMessage').classList.remove('hidden');
}

function portalErrorDetail(error) {
    const message = error && error.message ? error.message : 'the backend is unavailable';
    return String(message).replace(/[.!?]+$/, '') + '.';
}

function portalValue(item, names) {
    if (!item || typeof item !== 'object') return '';
    if (typeof subjectField === 'function') return subjectField(item, names);
    const keys = Object.keys(item);
    for (let i = 0; i < names.length; i++) {
        const wanted = names[i].toLowerCase().replace(/[^a-z0-9]/g, '');
        const key = keys.find(candidate => candidate.toLowerCase().replace(/[^a-z0-9]/g, '') === wanted);
        const value = key === undefined ? '' : item[key];
        if (value !== undefined && value !== null && String(value).trim()) return String(value).trim();
    }
    return '';
}

function portalResourceLink(item) {
    return portalValue(item, ['link', 'url', 'driveUrl', 'driveLink', 'googleDriveLink', 'fileUrl', 'fileLink', 'documentUrl', 'resourceLink', 'hyperlink']);
}

function portalEmptyState(message) {
    return '<div class="bg-white border border-gray-200 rounded-xl p-6 text-center"><i class="fas fa-folder-open text-3xl text-gray-300" aria-hidden="true"></i><p class="text-gray-600 font-semibold mt-3">' +
        esc(message) + '</p></div>';
}

function renderPortalTabItems(items) {
    const records = (Array.isArray(items) ? items : []).filter(item =>
        item && typeof item === 'object' && portalValue(item, ['title'])
    );
    if (!records.length) {
        $('portalResourceContent').innerHTML = portalEmptyState('No records uploaded yet.');
        return;
    }
    $('portalResourceContent').innerHTML = '<div class="space-y-3">' + records.map(item => {
        const title = portalValue(item, ['title']);
        const rawUrl = portalResourceLink(item);
        const normalizedUrl = rawUrl ? safeUrl(rawUrl) : '';
        const url = normalizedUrl === '#' ? '' : normalizedUrl;
        const category = portalValue(item, ['category', 'role']);
        const semester = portalValue(item, ['semester']);
        const description = portalValue(item, ['description', 'contribution', 'techStack']);
        const badge = portalValue(item, ['badge', 'tag']);
        const metadata = [category, semester].filter(Boolean).join(' · ');
        return '<' + (url ? 'a' : 'article') +
            ' class="home-info-card portal-public-resource-card"' +
            (url ? ' href="' + esc(url) + '" target="_blank" rel="noopener noreferrer"' : '') + '>' +
            '<span class="home-card-icon home-card-icon-blue" aria-hidden="true"><i class="fas fa-link"></i></span>' +
            '<span class="portal-public-resource-copy"><span class="portal-public-resource-title">' + esc(title) + '</span>' +
                (badge ? '<span class="portal-public-resource-badge">' + esc(badge) + '</span>' : '') +
                (metadata ? '<span class="portal-public-resource-meta">' + esc(metadata) + '</span>' : '') +
                (description ? '<span class="portal-public-resource-description">' + esc(description) + '</span>' : '') +
            '</span>' +
            (url ? '<i class="fas fa-chevron-right portal-public-resource-chevron" aria-hidden="true"></i>' : '') +
        '</' + (url ? 'a' : 'article') + '>';
    }).join('') + '</div>';
}

function renderPortalResource(key, response, action) {
    if (key === 'study-materials') return renderPortalStudyMaterials(response);
    const items = portalResponseItems(response).filter(item => item && typeof item === 'object');
    if (PORTAL_RESOURCES[key] && PORTAL_RESOURCES[key].tabKey) {
        return renderPortalTabItems(items);
    }
    if (key === 'timetable') return renderPortalTimetable(items);
    if (key === 'events') {
        portalEventItems = items;
        portalEventPeriod = 'upcoming';
        portalEventCategory = '';
        return renderPortalEvents();
    }
    if (key === 'projects') return renderPortalCards(items, 'No project records are available yet.');
    if (key === 'scheme-syllabus') {
        const schemes = response && Array.isArray(response.schemeSyllabus) ? response.schemeSyllabus : items;
        return renderPortalSchemes(schemes);
    }
    if (key === 'academic-calendar') return renderPortalCards(items, 'No academic calendar records are available yet.');
    if (key === 'training-placement') return renderPortalCards(items, 'Training and placement information is not available yet.');
    if (key === 'co-po-pso') {
        $('portalResourceContent').innerHTML = items.length
            ? renderPortalCards(items, 'No outcome records are available yet.')
            : $('programOutcomes').innerHTML;
    }
}

function renderPortalSdg() {
    const mappings = [
        ['SDG 4', 'Quality Education', 'Build inclusive AI and Data Science learning through accessible study resources, practical labs, and project-based learning.', 'fa-book-open'],
        ['SDG 5', 'Gender Equality', 'Encourage equitable participation, representation, and leadership in computing, AI, and data science.', 'fa-venus'],
        ['SDG 8', 'Decent Work and Economic Growth', 'Develop career-ready digital skills through internships, industry projects, entrepreneurship, and lifelong learning.', 'fa-briefcase'],
        ['SDG 9', 'Industry, Innovation and Infrastructure', 'Apply computing, analytics, and responsible AI to prototype useful solutions and strengthen digital innovation.', 'fa-industry'],
        ['SDG 10', 'Reduced Inequalities', 'Consider accessibility, representative data, and bias evaluation so data-driven tools serve diverse communities.', 'fa-people-arrows-left-right'],
        ['SDG 11', 'Sustainable Cities and Communities', 'Explore data-informed approaches to urban mobility, public services, safety, and resilient communities.', 'fa-city'],
        ['SDG 12', 'Responsible Consumption and Production', 'Promote efficient computing and thoughtful use of data, devices, and digital infrastructure.', 'fa-recycle'],
        ['SDG 13', 'Climate Action', 'Use data analysis and predictive methods to investigate environmental change and climate resilience.', 'fa-leaf'],
        ['SDG 16', 'Peace, Justice and Strong Institutions', 'Practice privacy, transparency, security, accountability, and human oversight in AI systems.', 'fa-scale-balanced'],
        ['SDG 17', 'Partnerships for the Goals', 'Connect students, faculty, industry, and communities through collaborative learning and applied projects.', 'fa-handshake']
    ];
    return '<div class="space-y-5">' +
        '<section class="home-info-card">' +
            '<div class="home-card-heading"><span class="home-card-icon home-card-icon-blue"><i class="fas fa-earth-asia" aria-hidden="true"></i></span>' +
                '<div><span class="home-card-overline">CSE · AI &amp; DATA SCIENCE</span><h3>Learning with responsible impact</h3></div></div>' +
            '<p class="portal-static-description mt-4 text-sm leading-7">These highlights connect computing education, AI, and Data Science with selected United Nations Sustainable Development Goals. They are illustrative areas for learning and projects, not a claim of formal certification or measured impact.</p>' +
            '<button type="button" class="home-outline-button mt-5" onclick="showHomeLanding()"><i class="fas fa-arrow-left" aria-hidden="true"></i> Back to Home</button>' +
        '</section>' +
        '<div class="home-outcomes-grid">' + mappings.map(item =>
            '<article class="home-outcome-card"><div class="home-outcome-heading">' +
                '<span class="home-card-icon"><i class="fas ' + item[3] + '" aria-hidden="true"></i></span>' +
                '<div><span class="home-card-overline">' + item[0] + '</span><h3>' + item[1] + '</h3></div></div>' +
                '<div class="home-outcome-list"><p><b>' + item[0] + '</b><span>' + item[2] + '</span></p></div></article>'
        ).join('') + '</div></div>';
}

function renderPortalCredits() {
    const teamContent = PORTAL_CREDIT_STUDENTS.length
        ? '<div class="portal-credits-grid">' + PORTAL_CREDIT_STUDENTS.map(student => {
            const name = student.name;
            return '<article class="portal-credits-contributor">' +
                '<span class="portal-credit-avatar" aria-hidden="true">' + esc(desktopPortalInitials(name)) + '</span>' +
                '<div class="portal-credits-contributor-body"><h3>' + esc(name) + '</h3>' +
                    '<span class="portal-credit-role">' + esc(student.role) + '</span>' +
                    (student.enrollment ? '<p class="portal-credit-meta tabular-nums"><i class="fas fa-id-card" aria-hidden="true"></i> ' + esc(student.enrollment) + '</p>' : '') +
                    '<p class="portal-credit-guide"><i class="fas fa-user-check" aria-hidden="true"></i><span>Guided by</span><strong>' + esc(student.guidedBy) + '</strong></p>' +
                    '<p class="portal-credit-note">' + esc(student.contribution) + '</p>' +
                '</div>' +
            '</article>';
        }).join('') + '</div>'
        : '<article class="portal-credits-empty"><span class="portal-credits-empty-mark"><i class="fas fa-feather-pointed" aria-hidden="true"></i></span>' +
            '<div><span class="home-card-overline">THE PEOPLE BEHIND THE PORTAL</span>' +
                '<h3>Contributor stories are coming into focus.</h3>' +
                '<p>Student and contributor highlights will appear here as the team adds them.</p></div></article>';
    const tools = [
        ['Google Apps Script', 'Backend API & Sheet Sync'],
        ['Google Sheets', 'Database & Role Tabs'],
        ['Google Sites', 'Portal Hosting & Embed'],
        ['HTML5 / CSS3 / JavaScript', 'UI, Light/Dark Theme & State'],
        ['Node.js', '<code>build-embed.js</code> &amp; <code>node --test</code>'],
        ['VS Code', 'Development & Workflow']
    ];

    return '<div class="portal-credits-layout">' +
        '<section class="portal-credits-hero">' +
            '<div class="portal-credits-hero-mark"><i class="fas fa-graduation-cap" aria-hidden="true"></i></div>' +
            '<div class="portal-credits-hero-copy"><span class="home-card-overline">CSE · AI &amp; DATA SCIENCE</span>' +
                '<div class="portal-credits-hero-title-row"><h2>Digital Department LMS</h2><span class="portal-credits-version">VERSION 1.0.0</span></div>' +
            '</div>' +
        '</section>' +
        '<section class="portal-credits-leadership-grid">' +
            '<article class="portal-credits-feature-card"><span class="home-card-overline">CONCEPT &amp; DIRECTION</span>' +
                '<h2>Prof. Ravinder Tanwar</h2><p>HOD - CSE - AI &amp; Data Science</p></article>' +
            '<article class="portal-credits-feature-card"><span class="home-card-overline">DESIGN &amp; DEVELOPMENT</span>' +
                '<h2>Faculty Lead</h2><p>Prof. Ravinder Tanwar (HOD - CSE - AI &amp; Data Science)</p></article>' +
        '</section>' +
        '<section class="portal-credits-team"><div class="portal-credits-section-heading">' +
            '<span class="home-card-overline">DESIGN &amp; DEVELOPMENT</span><h2>Student Team</h2>' +
            '<p>Recognizing the students and contributors whose ideas, skills, and care shape this portal.</p></div>' +
            teamContent +
        '</section>' +
        '<section class="portal-credits-acknowledgements">' +
            '<span class="portal-credits-ack-icon"><i class="fas fa-hands-holding-circle" aria-hidden="true"></i></span>' +
            '<div><span class="home-card-overline">DATA INPUT &amp; ACKNOWLEDGEMENTS</span>' +
                '<p>All CSE - AI &amp; Data Science - TGs and subject teachers of JNCT CSE - AI &amp; Data Science Department</p></div>' +
        '</section>' +
        '<section class="portal-credits-tools"><div class="portal-credits-section-heading">' +
            '<span class="home-card-overline">TOOLS &amp; STACK USED</span><h2>Built and run with</h2></div>' +
            '<div class="portal-credits-stack-grid">' + tools.map(tool =>
                '<article class="portal-credits-stack-card"><div class="portal-credits-stack-heading"><span class="portal-credits-stack-dot" aria-hidden="true"></span><span class="portal-credits-stack-pill">' + esc(tool[0]) + '</span></div>' +
                    '<p>' + (tool[0] === 'Node.js' ? tool[1] : esc(tool[1])) + '</p></article>'
            ).join('') + '</div>' +
        '</section>' +
    '</div>';
}

function getStudyVisitorProfile() {
    try {
        const stored = localStorage.getItem(STUDY_VISITOR_STORAGE_KEY);
        const profile = JSON.parse(stored || 'null');
        if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return studyVisitorProfileMemory;
        const cleanProfile = {
            name: String(profile.name || '').trim(),
            college: String(profile.college || '').trim(),
            email: String(profile.email || '').trim()
        };
        if (!cleanProfile.name || !cleanProfile.college || !STUDY_VISITOR_EMAIL_PATTERN.test(cleanProfile.email)) {
            return studyVisitorProfileMemory;
        }
        if (stored !== JSON.stringify(cleanProfile)) {
            localStorage.setItem(STUDY_VISITOR_STORAGE_KEY, JSON.stringify(cleanProfile));
        }
        studyVisitorProfileMemory = cleanProfile;
        return cleanProfile;
    } catch (_) {
        return studyVisitorProfileMemory;
    }
}

function updateStudyVisitorGreeting() {
    const profile = getStudyVisitorProfile();
    $('studyVisitorGreeting').innerText = profile
        ? 'Hi, ' + profile.name + ' · ' + profile.email
        : 'Hi, visitor';
    $('studyVisitorChangeDetails').innerText = profile ? 'Edit details' : 'Add details';
}

function openStudyVisitorProfile(profile) {
    const saved = profile || getStudyVisitorProfile();
    $('studyVisitorName').value = saved && saved.name || '';
    $('studyVisitorCollege').value = saved && saved.college || '';
    $('studyVisitorEmail').value = saved && saved.email || '';
    $('studyVisitorMessage').innerText = '';
    $('studyVisitorMessage').classList.add('hidden');
    $('studyVisitorCancel').innerText = saved ? 'Cancel' : 'Back to Portal';
    $('studyVisitorCancel').classList.remove('hidden');
    $('studyVisitorTitle').innerText = saved ? 'Update Visitor Registration' : 'Visitor Registration Required';
    $('studyVisitorSubmitText').innerText = saved ? 'Save details' : 'Register & Continue';
    $('studyVisitorModal').classList.remove('hidden');
    if (!saved) $('studyVisitorName').focus();
}

function editStudyVisitorProfile() {
    openStudyVisitorProfile(getStudyVisitorProfile());
}

function closeStudyVisitorProfile() {
    if (getStudyVisitorProfile()) {
        $('studyVisitorModal').classList.add('hidden');
        return;
    }
    if (activePortalResource === 'study-materials') showPortalLauncher();
}

async function submitStudyVisitorProfile(event) {
    event.preventDefault();
    $('studyVisitorMessage').classList.add('hidden');
    const profile = {
        name: $('studyVisitorName').value.trim(),
        college: $('studyVisitorCollege').value.trim(),
        email: $('studyVisitorEmail').value.trim()
    };
    const invalidField = !profile.name ? 'studyVisitorName'
        : !profile.college ? 'studyVisitorCollege'
        : !profile.email || !STUDY_VISITOR_EMAIL_PATTERN.test(profile.email) ? 'studyVisitorEmail'
        : '';
    if (invalidField) {
        const message = invalidField === 'studyVisitorName' ? 'Enter your name to continue.'
            : invalidField === 'studyVisitorCollege' ? 'Enter your college name to continue.'
            : 'Enter a valid email address to continue.';
        $('studyVisitorMessage').innerText = message;
        $('studyVisitorMessage').classList.remove('hidden');
        $(invalidField).focus();
        return;
    }
    const button = $('studyVisitorSubmit');
    const previous = getStudyVisitorProfile();
    button.disabled = true;
    $('studyVisitorSubmitText').innerText = 'Saving...';
    try {
        await saveStudyVisitorRegistration(profile);
        studyVisitorProfileMemory = profile;
        try {
            localStorage.setItem(STUDY_VISITOR_STORAGE_KEY, JSON.stringify(profile));
        } catch (_) {
            // The registration is recorded; retain the profile in memory if storage is blocked.
        }
        updateStudyVisitorGreeting();
        $('studyVisitorModal').classList.add('hidden');
        $('portalResourceMessage').classList.add('hidden');
        if (!previous && activePortalResource === 'study-materials') {
            showPortalResource('study-materials', false, true);
        }
    } catch (error) {
        $('studyVisitorMessage').innerText = 'Registration could not be completed: ' +
            portalErrorDetail(error);
        $('studyVisitorMessage').classList.remove('hidden');
    } finally {
        button.disabled = false;
        $('studyVisitorSubmitText').innerText = previous ? 'Save details' : 'Register & Continue';
    }
}

async function saveStudyVisitorRegistration(profile) {
    const timestamp = formatStudyVisitorTimestamp();
    const result = await apiRegisterStudyVisitor({
        name: profile.name,
        college: profile.college,
        email: profile.email,
        lastSeen: timestamp,
        timestamp: timestamp
    });
    if (!result || typeof result !== 'object'
        || !(result.success === true || result.ok === true || result.status === 'success')) {
        throw new Error(result && result.message || 'The server did not confirm your registration.');
    }
}

async function recordStudyVisitorVisit(profile) {
    try {
        await saveStudyVisitorRegistration(profile);
    } catch (error) {
        showPortalResourceNotice('Your registered details could not be synchronized with the portal: ' + portalErrorDetail(error));
    }
}

function initializeStudyVisitor(skipVisitTracking) {
    const profile = getStudyVisitorProfile();
    if (profile && profile.name && profile.college && profile.email) {
        if (!skipVisitTracking) recordStudyVisitorVisit(profile);
    } else {
        openStudyVisitorProfile(null);
    }
}

$('studyVisitorForm').addEventListener('submit', submitStudyVisitorProfile);
$('studyVisitorModal').addEventListener('click', event => {
    if (event.target === $('studyVisitorModal') && !getStudyVisitorProfile()) {
        $('studyVisitorMessage').innerText = 'Registration is required before you can access Study Materials.';
        $('studyVisitorMessage').classList.remove('hidden');
    }
});
document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !$('studyVisitorModal').classList.contains('hidden')
        && !getStudyVisitorProfile()) {
        event.preventDefault();
    }
});

function getCachedPortalStudyMaterials() {
    return portalStudyMaterialsCache || { subjects: [], materials: [], general: [], mentors: [], hod: [] };
}

function portalStudyRows(value, context, depth) {
    context = context || {};
    depth = depth || 0;
    if (depth > 8 || value == null) return [];
    if (Array.isArray(value)) {
        return value.reduce((rows, item) => rows.concat(portalStudyRows(item, context, depth + 1)), []);
    }
    if (typeof value !== 'object') return [];
    if (portalValue(value, ['code', 'subjectCode', 'subjectName', 'name', 'fullName', 'mentorName', 'facultyName', 'title', 'email'])) {
        return [Object.assign({}, context, value)];
    }
    return Object.keys(value).reduce((rows, key) => {
        const nextContext = Object.assign({}, context);
        const semester = key.match(/^(?:sem(?:ester)?\s*)?([1-8])(?:st|nd|rd|th)?$/i);
        if (semester) nextContext.semester = semester[1];
        else if (!nextContext.subjectCode && /^[A-Z]{1,8}\d{2,5}$/.test(normCode(key))) nextContext.subjectCode = key;
        return rows.concat(portalStudyRows(value[key], nextContext, depth + 1));
    }, []);
}

function portalStoredMentorResponses() {
    const actions = ['getStudyMaterialsData', 'getMentorsAndHod', 'getMentors', 'bootstrap'];
    return Object.keys(store)
        .filter(key => actions.some(action => key === action || key.indexOf(action + '_') === 0))
        .map(key => store[key]);
}

function portalMentorRowsFromResponses(responses) {
    const rows = [];
    const visited = [];
    function collect(value, depth) {
        if (depth > 8 || value == null) return;
        if (Array.isArray(value)) {
            rows.push.apply(rows, portalStudyRows(value));
            return;
        }
        if (typeof value !== 'object' || visited.indexOf(value) >= 0) return;
        visited.push(value);
        Object.keys(value).forEach(key => {
            const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
            if (normalized === 'mentors' || normalized === 'mentor') {
                rows.push.apply(rows, portalStudyRows(value[key]));
            } else if (['data', 'result', 'bootstrap', 'getmentors', 'getmentorsandhod', 'getstudymaterialsdata']
                .indexOf(normalized) >= 0) {
                collect(value[key], depth + 1);
            }
        });
    }
    responses.forEach(response => collect(response, 0));
    const merged = [];
    rows.forEach(row => {
        const semester = portalStudySemesterNorm(portalValue(row, [
            'sem', 'semester', 'semesterNo', 'semNo', 'mentorSemester'
        ]));
        const email = portalValue(row, ['email', 'facultyEmail']).toLowerCase();
        const name = normCode(portalValue(row, ['name', 'mentorName', 'facultyName', 'fullName']));
        const index = merged.findIndex(existing => {
            const existingSemester = portalStudySemesterNorm(portalValue(existing, [
                'sem', 'semester', 'semesterNo', 'semNo', 'mentorSemester'
            ]));
            const existingEmail = portalValue(existing, ['email', 'facultyEmail']).toLowerCase();
            const existingName = normCode(portalValue(existing, ['name', 'mentorName', 'facultyName', 'fullName']));
            return semester === existingSemester && (
                (email && existingEmail && email === existingEmail)
                || ((!email || !existingEmail) && name && existingName && name === existingName)
            );
        });
        if (index < 0) {
            merged.push(Object.assign({}, row));
            return;
        }
        Object.keys(row).forEach(key => {
            const value = row[key];
            if (value !== undefined && value !== null && String(value).trim()
                && (merged[index][key] === undefined || merged[index][key] === null || !String(merged[index][key]).trim())) {
                merged[index][key] = value;
            }
        });
    });
    return merged;
}

async function ensurePortalMentorsForSemester(semester) {
    const matchesSemester = row => portalStudySemesterNorm(portalValue(row, [
        'sem', 'semester', 'semesterNo', 'semNo', 'mentorSemester'
    ])) === semester;
    const availableRows = () => portalMentorRowsFromResponses(
        [portalStudyMaterialsCache].concat(portalStoredMentorResponses())
    );
    if (availableRows().some(matchesSemester)) return;

    const errors = [];
    for (const action of ['getMentorsAndHod', 'getMentors']) {
        try {
            const response = await load(action, false, { sem: semester });
            if (portalMentorRowsFromResponses([response]).some(matchesSemester)) return;
        } catch (error) {
            if (!error.actionUnsupported) errors.push(error.message);
        }
    }
    if (errors.length) {
        showPortalResourceNotice('Mentor information could not be refreshed: ' + errors.join('; '));
    }
}

function portalStudyCategory(value) {
    const key = String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const categories = {
        lectureplan: 'Lecture Plan',
        subjectnotes: 'Subject Notes',
        notes: 'Subject Notes',
        assignments: 'Assignments',
        assignment: 'Assignments',
        importantlinks: 'Important Links',
        importantlink: 'Important Links',
        questionbank: 'Important Links',
        links: 'Important Links',
        labrecord: 'Lab Record',
        lab: 'Lab Record',
        quizzes: 'Quizzes',
        quiz: 'Quizzes',
        rgpvpapers: 'RGPV Papers',
        rgpvpaper: 'RGPV Papers',
        rgpvoldpapers: 'RGPV Papers',
        rgpvoldpaper: 'RGPV Papers',
        rgpvquestionpapers: 'RGPV Papers',
        pyq: 'RGPV Papers',
        oldpaper: 'RGPV Papers',
        papers: 'RGPV Papers',
        paper: 'RGPV Papers'
    };
    return categories[key] || '';
}

function normalizePublicStudyData(response) {
    let source = response && typeof response === 'object' && !Array.isArray(response) ? response : {};
    if (!['subjects', 'materials', 'general', 'mentors', 'hod', 'items']
        .some(name => responseSection(source, [name]) !== undefined)) {
        const nested = responseSection(source, ['data']);
        if (nested && typeof nested === 'object') source = nested;
    }
    let subjects = portalStudyRows(responseSection(source, ['subjects']));
    let materials = responseSection(source, ['materials']);
    if (materials === undefined) materials = responseSection(source, ['items']);
    if (materials === undefined) {
        const legacy = typeof normalizePortalStudyMaterials === 'function'
            ? normalizePortalStudyMaterials(source)
            : {};
        materials = legacy.items || legacy.materials || [];
        if (!subjects.length) subjects = portalStudyRows(legacy.subjects);
    }
    subjects = subjects.map(subject => Object.assign({}, subject, {
        code: portalValue(subject, ['subjectCode', 'subject_code', 'code', 'courseCode', 'id']),
        name: portalValue(subject, ['subjectName', 'name', 'title', 'courseTitle']) ||
            portalValue(subject, ['subjectCode', 'subject_code', 'code', 'courseCode', 'id']),
        semester: portalValue(subject, ['semester', 'sem', 'semesterNo', 'semNo'])
    })).filter(subject => subject.code || subject.name);
    const records = [];
    const visited = [];
    function collect(value, context, depth) {
        if (depth > 8 || value == null) return;
        if (Array.isArray(value)) {
            value.forEach(item => collect(item, context, depth + 1));
            return;
        }
        if (typeof value !== 'object' || visited.indexOf(value) >= 0) return;
        visited.push(value);
        const category = portalValue(value, ['category', 'type', 'section']) || context.category || '';
        const link = portalResourceLink(value);
        const title = portalValue(value, ['topic', 'title', 'fileName', 'documentName', 'name']);
        if (link || (category && title)) {
            records.push(Object.assign({}, context, value, {
                category: portalStudyCategory(category) || category,
                subjectCode: portalValue(value, ['subjectCode', 'subject_code', 'code', 'courseCode']) || context.subjectCode || '',
                subjectName: portalValue(value, ['subjectName', 'courseTitle']) || context.subjectName || '',
                semester: portalValue(value, ['semester', 'sem', 'semesterNo', 'semNo']) || context.semester || ''
            }));
            return;
        }
        Object.keys(value).forEach(key => {
            const matchingSubject = subjects.find(subject =>
                normCode(subject.code) === normCode(key)
                || String(subject.name || '').toLowerCase() === key.toLowerCase());
            const categoryName = portalStudyCategory(key);
            const semMatch = key.match(/^(?:sem(?:ester)?\s*)?([1-8])(?:st|nd|rd|th)?$/i);
            const nextContext = Object.assign({}, context);
            if (matchingSubject) {
                nextContext.subjectCode = matchingSubject.code;
                nextContext.subjectName = matchingSubject.name;
                nextContext.semester = matchingSubject.semester;
            } else if (categoryName) {
                nextContext.category = categoryName;
            } else if (semMatch) {
                nextContext.semester = semMatch[1];
            } else if (!nextContext.subjectCode && /^[A-Z]{1,8}\d{2,5}$/.test(normCode(key))) {
                nextContext.subjectCode = key;
            }
            collect(value[key], nextContext, depth + 1);
        });
    }
    collect(materials, {}, 0);
    subjects.forEach(subject => {
        const nestedMaterials = responseSection(subject, ['materials', 'files', 'resources']);
        if (nestedMaterials !== undefined) collect(nestedMaterials, {
            subjectCode: subject.code,
            subjectName: subject.name,
            semester: subject.semester
        }, 0);
    });
    subjects.forEach(subject => {
        if (subject.semester) return;
        const code = String(subject.code || '').toUpperCase();
        const matchingMaterial = records.find(item =>
            normCode(portalValue(item, ['subjectCode', 'subject_code', 'code', 'courseCode'])) === normCode(code)
            && String(portalValue(item, ['semester', 'sem']) || '').replace(/[^0-9]/g, ''));
        const materialSemester = matchingMaterial && portalValue(matchingMaterial, ['semester', 'sem']);
        const codeSemester = code.match(/^[A-Z]{1,8}[-_ ]?([1-8])\d{2,}/);
        subject.semester = materialSemester || (codeSemester ? codeSemester[1] : '');
    });
    const generalSource = responseSection(source, ['general']);
    const general = portalStudyRows(generalSource);
    let mentors = portalMentorRowsFromResponses([response].concat(portalStoredMentorResponses()));
    let hod = portalStudyRows(responseSection(source, ['hod', 'hods']));
    if (!mentors.length) {
        mentors = portalStudyRows(responseSection(generalSource, ['mentors', 'mentor', 'mentorinformation']));
        if (!mentors.length) mentors = general.filter(person => /mentor/i.test(portalValue(person, ['role', 'designation', 'type'])));
    }
    if (!hod.length) {
        hod = portalStudyRows(responseSection(generalSource, ['hod', 'hods', 'hodinformation']));
        if (!hod.length) hod = general.filter(person => /\bhod\b|head of department/i.test(portalValue(person, ['role', 'designation', 'type'])));
    }
    return { subjects: subjects, materials: records, general: general, mentors: mentors, hod: hod };
}

function portalStudyInitials(name) {
    const cleanName = String(name || '').replace(/^(professor|prof|dr|mr|mrs|ms)\.?\s+/i, '').trim();
    const parts = cleanName.split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

function renderPortalStudyPerson(person, role) {
    const name = portalValue(person, ['name', 'fullName', 'mentorName', 'facultyName']) || 'Class Mentor';
    const email = portalValue(person, ['email', 'facultyEmail']);
    const phone = portalValue(person, ['phone', 'mobile', 'contactNumber']);
    const cabin = portalValue(person, ['cabin', 'room', 'office']);
    const emailMarkup = email
        ? '<a href="mailto:' + esc(email) + '">' + esc(email) + '</a>'
        : '';
    const phoneMarkup = phone
        ? '<p class="study-profile-detail"><i class="fas fa-phone" aria-hidden="true"></i><span>' + esc(phone) + '</span></p>'
        : '';
    const cabinMarkup = cabin
        ? '<p class="study-profile-detail"><i class="fas fa-map-marker-alt" aria-hidden="true"></i><span>' + esc(cabin) + '</span></p>'
        : '';
    const qualification = portalValue(person, ['qualification', 'qualifications']);
    const message = portalValue(person, ['message', 'note', 'about']);
    const extraDetails = role === 'Head of Department'
        ? [qualification ? '<p class="study-profile-extra"><strong>Qualification</strong> ' + esc(qualification) + '</p>' : '',
            message ? '<p class="study-profile-extra"><strong>Message</strong> ' + esc(message) + '</p>' : ''].join('')
        : '';
    const roleLabel = role === 'Head of Department' ? 'HEAD OF DEPARTMENT' : 'CLASS MENTOR';
    const searchText = [name, roleLabel, email, phone, cabin, qualification, message].join(' ');
    return '<article class="study-profile-card" data-study-item data-search="' + esc(searchText) + '">' +
        '<div class="study-profile-avatar" aria-hidden="true">' + esc(portalStudyInitials(name)) + '</div>' +
        '<div class="study-profile-body"><span class="study-profile-role">' + roleLabel + '</span>' +
        '<h3>' + esc(name) + '</h3>' + (emailMarkup ? '<p class="study-profile-email">' + emailMarkup + '</p>' : '') +
        phoneMarkup + cabinMarkup + extraDetails + '</div></article>';
}

function portalStudySemesterNorm(value) {
    return String(value == null ? '' : value).replace(/[^0-9]/g, '');
}

function portalStudyDisplayName(subject) {
    const name = String(subject && subject.name || '').trim();
    const code = normCode(subject && subject.code);
    if (!code || !name) return name;
    let matched = 0, index = 0;
    while (index < name.length && matched < code.length) {
        const character = name.charAt(index);
        if (/[A-Za-z0-9]/.test(character)) {
            if (character.toUpperCase() !== code.charAt(matched)) return name;
            matched++;
        }
        index++;
    }
    if (matched !== code.length || (index < name.length && /[A-Za-z0-9]/.test(name.charAt(index)))) return name;
    const remainder = name.slice(index).replace(/^[\s.:|/_-]+/, '').trim();
    return remainder || (normCode(name) === code ? '' : name);
}

function renderPortalStudyMaterials(response) {
    const data = normalizePublicStudyData(response || getCachedPortalStudyMaterials());
    portalStudyMaterialsCache = response || portalStudyMaterialsCache;
    const searchValue = $('portalStudySearch') ? $('portalStudySearch').value : '';
    const derivedSubjects = data.subjects.slice();
    data.materials.forEach(item => {
        const code = portalValue(item, ['subjectCode', 'subject_code', 'code']);
        const name = portalValue(item, ['subjectName', 'subject', 'courseTitle']) || code;
        if (!code && !name) return;
        if (!derivedSubjects.some(subject =>
            (normCode(subject.code) && normCode(subject.code) === normCode(code))
            || (name && String(subject.name || '').trim().toLowerCase() === name.trim().toLowerCase()))) {
            derivedSubjects.push({
                code: code || name,
                name: name,
                semester: portalValue(item, ['semester', 'sem'])
            });
        }
    });
    const semester = portalStudySemesterNorm(portalStudyState.semester) || '1';
    const subjects = derivedSubjects.filter(subject => {
        const sem = portalStudySemesterNorm(subject.semester);
        return !sem || sem === semester;
    });
    if (!subjects.some(subject => normCode(subject.code) === normCode(portalStudyState.subjectCode))) {
        portalStudyState.subjectCode = subjects.length ? String(subjects[0].code) : '';
    }
    const selected = subjects.find(subject => normCode(subject.code) === normCode(portalStudyState.subjectCode));
    const names = ['Subject Notes', 'Important Links', 'Lab Record', 'Quizzes', 'RGPV Papers'];
    let mainContent = '';
    if (portalStudyState.view === 'mentor' || portalStudyState.view === 'hod') {
        let people = portalStudyState.view === 'mentor' ? data.mentors : data.hod;
        if (portalStudyState.view === 'mentor') {
            people = people.filter(person => {
                const personSem = portalStudySemesterNorm(portalValue(person, [
                    'semester', 'sem', 'semesterNo', 'semNo', 'mentorSemester'
                ]));
                return personSem === semester;
            });
        } else {
            const primaryHod = people.find(person =>
                /\bhod\b|head of department/i.test(portalValue(person, ['role', 'designation', 'type']))) || people[0];
            people = primaryHod ? [primaryHod] : [];
        }
        const role = portalStudyState.view === 'mentor' ? 'Class Mentor' : 'Head of Department';
        const emptyMessage = portalStudyState.view === 'mentor'
            ? 'Class Mentor Information is not available yet.'
            : 'Head of Department information is not available yet.';
        const heading = portalStudyState.view === 'mentor'
            ? 'Mentor Information - ' + semester + (semester === '1' ? 'st' : semester === '2' ? 'nd' : semester === '3' ? 'rd' : 'th') + ' Semester'
            : 'HOD Information';
        const subtitle = portalStudyState.view === 'mentor'
            ? 'Your class mentor and teacher. Contact them for guidance and leave requests.'
            : 'Head of Department contact and profile information.';
        mainContent = '<div class="study-main-heading"><h2>' + esc(heading) + '</h2><p>' + esc(subtitle) + '</p></div>' +
            (people.length ? '<div class="study-profile-list">' + people.map(person =>
                renderPortalStudyPerson(Object.assign({}, person, {
                    role: portalValue(person, ['role', 'designation', 'desig']) || role
                }), role)).join('') + '</div>'
                : portalEmptyState(emptyMessage));
    } else if (!selected) {
        mainContent = portalEmptyState('No subjects are assigned to this semester yet.');
    } else {
        const code = normCode(selected.code);
        const subjectName = String(selected.name || '').toLowerCase();
        const materialRows = data.materials.filter(item => {
            const itemCode = normCode(portalValue(item, ['subjectCode', 'subject_code', 'code', 'courseCode']));
            const itemName = portalValue(item, ['subjectName', 'subject', 'courseTitle']).toLowerCase();
            const itemSemester = portalStudySemesterNorm(portalValue(item, [
                'semester', 'sem', 'semesterNo', 'semNo'
            ]));
            const semesterMatches = !itemSemester || itemSemester === semester;
            return semesterMatches && (
                (itemCode && itemCode === code)
                || (itemName && itemName === subjectName && (!itemCode || itemCode === code))
                || (!itemCode && !itemName && subjects.length === 1)
            );
        });
        const displayName = portalStudyDisplayName(selected);
        const facultyName = portalValue(selected, ['facultyName', 'faculty', 'teacherName', 'instructorName']);
        const subjectHeading = [selected.code, displayName].filter(Boolean).join(' - ');
        mainContent = '<div class="study-main-heading"><h2>' + esc(subjectHeading || selected.name || selected.code) + '</h2><p>' +
            (facultyName ? 'Faculty: ' + esc(facultyName) + ' | ' : '') + 'Semester ' + esc(semester) + '</p></div>';
        mainContent += '<div class="study-material-grid">' + names.map(name => {
            const items = materialRows.filter(item => portalStudyCategory(portalValue(item, ['category', 'type'])) === name);
            const searchText = [name].concat(items.map(item =>
                [portalValue(item, ['topic', 'title', 'name', 'fileName']), portalResourceLink(item)].join(' ')
            )).join(' ');
            const links = items.length ? '<ul class="study-material-links">' + items.map(item => {
                const title = portalValue(item, ['topic', 'title', 'name', 'fileName', 'documentName']) || 'Untitled resource';
                const url = safeUrl(portalResourceLink(item));
                return '<li data-study-item data-search="' + esc(title + ' ' + name) + '">' +
                    (url !== '#'
                        ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(title) +
                            ' <i class="fas fa-arrow-up-right-from-square" aria-hidden="true"></i></a>'
                        : '<span>' + esc(title) + ' <small>Link unavailable</small></span>') + '</li>';
            }).join('') + '</ul>'
                : '<p class="study-material-empty">No files available.</p>';
            return '<section class="study-material-card" data-study-item data-search="' + esc(searchText) + '">' +
                '<h3>' + esc(name) + '</h3>' + links + '</section>';
        }).join('') + '</div>';
    }
    const semesterOptions = Array.from({ length: 8 }, (_, index) => {
        const value = String(index + 1);
        const suffix = value === '1' ? 'st' : value === '2' ? 'nd' : value === '3' ? 'rd' : 'th';
        return '<option value="' + value + '"' + (semester === value ? ' selected' : '') + '>' + value + suffix + ' Semester</option>';
    }).join('');
    const subjectButtons = subjects.length ? subjects.map(subject => {
        const value = String(subject.code || subject.name);
        const displayName = portalStudyDisplayName(subject);
        const relatedText = data.materials.filter(item =>
            normCode(portalValue(item, ['subjectCode', 'subject_code', 'code', 'courseCode'])) === normCode(value)
        ).map(item => [portalValue(item, ['topic', 'title', 'name']), portalValue(item, ['category'])].join(' ')).join(' ');
        return '<button type="button" class="study-portal-nav-button study-portal-subject ' +
            (portalStudyState.view === 'subjects' && normCode(value) === normCode(portalStudyState.subjectCode) ? 'active' : '') +
            '" data-study-subject="' + esc(value) + '" data-search="' + esc(subject.name + ' ' + subject.code + ' ' + relatedText) + '">' +
            '<strong>' + esc(subject.code || displayName) + '</strong>' +
            (displayName ? '<small>' + esc(displayName) + '</small>' : '') + '</button>';
    }).join('') : '<p class="px-3 py-2 text-xs text-gray-500">No subjects found for this semester.</p>';
    const mentorActive = portalStudyState.view === 'mentor';
    const hodActive = portalStudyState.view === 'hod';
    $('portalResourceContent').className = 'study-portal-content';
    $('portalResourceContent').innerHTML = '<div class="study-portal-layout">' +
        '<aside class="study-portal-sidebar">' +
        '<label class="study-sidebar-label" for="portalStudySemester">SEMESTER<select id="portalStudySemester">' + semesterOptions + '</select></label>' +
        '<label class="study-sidebar-label" for="portalStudySearch">SEARCH MATERIALS<input id="portalStudySearch" type="search" placeholder="Search topics..." autocomplete="off" aria-label="Search topics"></label>' +
        '<section class="study-sidebar-section"><h2>GENERAL INFO</h2>' +
        '<button type="button" class="study-portal-nav-button ' + (mentorActive ? 'active' : '') + '" data-study-view="mentor">Mentor Information</button>' +
        '<button type="button" class="study-portal-nav-button ' + (hodActive ? 'active' : '') + '" data-study-view="hod">HOD Information</button></section>' +
        '<section class="study-sidebar-section study-sidebar-subjects"><h2>SUBJECTS</h2><nav>' + subjectButtons + '</nav></section></aside>' +
        '<main class="study-portal-main">' + mainContent +
        '<p id="portalStudyEmpty" class="study-search-empty hidden">No materials match this search.</p></main></div>';
    $('portalStudySearch').value = searchValue;
    applyPortalStudySearch();
}

function applyPortalStudySearch() {
    const search = $('portalStudySearch');
    const query = search ? search.value.trim().toLowerCase() : '';
    const items = Array.prototype.slice.call(document.querySelectorAll('#portalResourceContent [data-study-item], #portalResourceContent [data-study-subject]'));
    let visibleResources = 0;
    items.forEach(item => {
        const matches = !query || (item.textContent + ' ' + (item.dataset.search || '')).toLowerCase().indexOf(query) >= 0;
        item.classList.toggle('hidden', !matches);
        if (matches && item.matches('[data-study-item]')) visibleResources++;
    });
    const empty = $('portalStudyEmpty');
    if (empty) empty.classList.toggle('hidden', !query || visibleResources > 0);
}

function renderStudyAccordion(title, subtitle, items, color, isScheme) {
    const records = items.length ? items.map(item => renderStudyMaterial(item, isScheme, false)).join('') : '<p class="text-gray-600 font-semibold">No files uploaded yet.</p>';
    return '<details class="study-accordion" data-study-item><summary><span class="study-summary-icon ' + color + '"><i class="fas fa-book-open" aria-hidden="true"></i></span><span><b>' +
        esc(title) + '</b><small>' + esc(subtitle) + '</small></span><i class="fas fa-chevron-down study-chevron" aria-hidden="true"></i></summary><div class="study-accordion-body">' +
        records + '</div></details>';
}

function renderStudySemesterGroup(title, semesters, semItems) {
    const nested = semesters.map(sem => {
        const label = sem + (sem === 3 ? 'RD' : 'TH') + ' SEMESTER';
        const items = semItems(String(sem));
        const searchText = items.map(item => [item.subjectCode || portalValue(item, ['subject_code', 'code', 'subject']), portalValue(item, ['category']), portalValue(item, ['title'])].join(' ')).join(' ');
        return '<details class="study-semester-item" data-study-item data-search="' + esc(label + ' ' + searchText) + '"><summary>' + label + ' <i class="fas fa-chevron-down study-chevron" aria-hidden="true"></i></summary><div>' +
            (items.length ? items.map(item => renderStudyMaterial(item, false, true)).join('') : '<p class="text-gray-600 font-semibold">No files uploaded yet.</p>') +
            '</div></details>';
    }).join('');
    return '<details class="study-accordion" data-study-item><summary><span class="study-summary-icon ' + (title === 'Odd Sem' ? 'tile-indigo' : 'tile-emerald') +
        '"><i class="fas fa-layer-group" aria-hidden="true"></i></span><span><b>' + title + '</b><small>' +
        semesters.map(sem => sem + (sem === 3 ? 'RD' : 'TH')).join(', ') + ' Semester resources</small></span><i class="fas fa-chevron-down study-chevron" aria-hidden="true"></i></summary>' +
        '<div class="study-accordion-body study-semester-list">' + nested + '</div></details>';
}

function renderStudyMaterial(item, isScheme, showSubject) {
    const title = portalValue(item, ['topic', 'title', 'name', 'fileName', 'documentName', 'subjectCode']) || 'Untitled resource';
    const subject = portalValue(item, ['subjectCode', 'subject_code', 'code', 'subject']);
    const category = portalValue(item, ['category', 'type']);
    const branch = portalValue(item, ['branch']);
    const semester = portalValue(item, ['sem', 'semester']);
    const by = portalValue(item, ['by', 'faculty', 'facultyName', 'author', 'uploadedBy']);
    const date = portalValue(item, ['date', 'timestamp', 'uploadedAt', 'createdAt']);
    const link = safeUrl(portalResourceLink(item));
    const metadata = [by, date].filter(Boolean).map(esc).join(' · ');
    const open = link !== '#'
        ? '<a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer" class="text-blue-700 font-bold text-xs hover:underline">' + (isScheme ? 'Open document ↗' : 'Open / Download ↗') + '</a>'
        : '<span class="text-xs text-gray-500">Link unavailable</span>';
    const searchText = [title, subject, category, branch, semester].join(' ');
    return '<article class="bg-white border border-gray-200 rounded-lg p-3 mb-2" data-study-item data-search="' + esc(searchText) + '">' +
        '<div class="flex items-start justify-between gap-2">' +
        (showSubject && subject ? '<span class="text-xs font-bold text-gray-500">' + esc(subject) + '</span>' : '') +
        '<h4 class="text-sm font-bold text-gray-800">' + esc(title) + '</h4>' +
        (category ? '<span class="shrink-0 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold px-2 py-1">' + esc(category) + '</span>' : '') +
        (isScheme && /^(true|yes|1)$/i.test(portalValue(item, ['isNew', 'new'])) ? '<span class="nt-pill nt-new">NEW</span>' : '') + '</div>' +
        (metadata ? '<p class="text-[11px] text-gray-500 mt-1">' + metadata + '</p>' : '') + '<div class="mt-2">' + open + '</div></article>';
}

function renderPortalTimetable(items) {
    if (!items.length) {
        $('portalResourceContent').innerHTML = portalEmptyState('No timetable records are available yet.');
        return;
    }
    const columns = [
        ['Day', ['day', 'weekday']],
        ['Time', ['time', 'timeSlot', 'period']],
        ['Semester', ['sem', 'semester', 'class']],
        ['Subject', ['subject', 'subjectName', 'subjectCode', 'course']],
        ['Faculty', ['faculty', 'facultyName', 'teacher']],
        ['Room', ['room', 'venue', 'location']]
    ];
    $('portalResourceContent').innerHTML = '<div class="overflow-x-auto bg-white border border-gray-200 rounded-xl"><table class="min-w-full text-left text-sm"><thead class="bg-gray-50 text-xs uppercase text-gray-500"><tr>' +
        columns.map(column => '<th class="p-3">' + column[0] + '</th>').join('') + '</tr></thead><tbody class="divide-y">' +
        items.map(item => '<tr>' + columns.map(column => '<td class="p-3">' + esc(portalValue(item, column[1]) || '-') + '</td>').join('') + '</tr>').join('') +
        '</tbody></table></div>';
}

function renderPortalEvents() {
    const periodLabel = portalEventPeriod === 'past' ? 'Past Events' : 'Upcoming Events';
    const categoryButtons = PORTAL_EVENT_CATEGORIES.map(category => '<button type="button" data-event-category="' + esc(category) +
        '" class="portal-event-category-button w-full text-left px-3 py-2 rounded-lg text-sm font-semibold ' +
        (portalEventCategory === category ? 'is-active bg-blue-700 text-white' : 'text-gray-600 hover:bg-gray-100') +
        '">' + esc(category) + '</button>').join('');
    const now = new Date(); now.setHours(0, 0, 0, 0);
    const filtered = portalEventItems.filter(item => {
        const dateValue = portalValue(item, ['date', 'eventDate', 'startDate', 'datetime']);
        const date = dateValue ? new Date(dateValue) : null;
        const isPast = date && !isNaN(date.getTime()) && date < now;
        const periodMatch = portalEventPeriod === 'past' ? isPast : !isPast;
        const category = portalValue(item, ['category', 'type', 'eventType']).toLowerCase().replace(/[^a-z0-9]/g, '');
        const selectedCategory = portalEventCategory.toLowerCase().replace(/[^a-z0-9]/g, '');
        return periodMatch && (!selectedCategory || category === selectedCategory);
    });
    const cards = filtered.length ? renderPortalCardsMarkup(filtered, 'No events match these filters.')
        : portalEmptyState('No ' + periodLabel.toLowerCase() + (portalEventCategory ? ' in ' + portalEventCategory : '') + ' are available.');
    $('portalResourceContent').innerHTML = '<div class="portal-events-layout grid grid-cols-1 lg:grid-cols-[250px_minmax(0,1fr)] gap-4"><aside class="portal-events-sidebar bg-white border border-gray-200 rounded-xl p-4 h-fit">' +
        '<h2 class="portal-events-sidebar-title text-sm font-extrabold tracking-wide text-gray-800 mb-3">JNCT CSE-AI&amp;DS EVENTS</h2>' +
        '<div class="portal-events-period-list space-y-1"><button type="button" data-event-period="upcoming" class="portal-event-period-button w-full text-left px-3 py-2 rounded-lg text-sm font-bold ' +
        (portalEventPeriod === 'upcoming' ? 'is-active bg-blue-700 text-white' : 'text-gray-600 hover:bg-gray-100') + '">Upcoming Events</button>' +
        '<button type="button" data-event-period="past" class="portal-event-period-button w-full text-left px-3 py-2 rounded-lg text-sm font-bold ' +
        (portalEventPeriod === 'past' ? 'is-active bg-blue-700 text-white' : 'text-gray-600 hover:bg-gray-100') + '">Past Events</button></div>' +
        '<h3 class="portal-events-sidebar-label text-[11px] font-extrabold tracking-widest text-gray-400 mt-5 mb-2">CATEGORIES</h3><div class="portal-events-category-list space-y-1">' + categoryButtons + '</div></aside>' +
        '<section class="portal-events-main min-w-0"><div class="portal-events-heading flex items-center justify-between mb-3"><h2 class="portal-events-title text-xl font-extrabold text-gray-800">' + periodLabel + '</h2><button type="button" class="portal-events-refresh text-sm text-blue-700 font-bold" onclick="showPortalResource(\'events\')">Refresh</button></div>' +
        '<div class="portal-event-results space-y-3">' + cards + '</div></section></div>';
}

function renderPortalCards(items, emptyMessage) {
    $('portalResourceContent').innerHTML = items.length
        ? '<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">' + renderPortalCardsMarkup(items, emptyMessage) + '</div>'
        : portalEmptyState(emptyMessage);
}

function renderPortalCardsMarkup(items, emptyMessage) {
    if (!items.length) return portalEmptyState(emptyMessage);
    return items.map(item => {
        const title = portalValue(item, ['title', 'name', 'topic', 'eventName', 'projectName', 'subject']) || 'Untitled record';
        const date = portalValue(item, ['date', 'eventDate', 'startDate', 'session', 'semester']);
        const category = portalValue(item, ['category', 'type', 'status']);
        const description = portalValue(item, ['description', 'details', 'summary', 'message']);
        const link = safeUrl(portalResourceLink(item));
        const open = link !== '#'
            ? '<a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-2 text-blue-700 font-bold text-sm mt-3">Open <i class="fas fa-arrow-up-right-from-square" aria-hidden="true"></i></a>'
            : '';
        return '<article class="bg-white border border-gray-200 rounded-xl p-4 shadow-sm"><div class="flex items-start justify-between gap-3"><h3 class="font-bold text-gray-800">' + esc(title) + '</h3>' +
            (category ? '<span class="shrink-0 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold px-2 py-1">' + esc(category) + '</span>' : '') + '</div>' +
            (date ? '<p class="text-xs font-semibold text-gray-500 mt-2">' + esc(date) + '</p>' : '') +
            (description ? '<p class="text-sm text-gray-600 mt-2 whitespace-pre-line">' + esc(description) + '</p>' : '') +
            open + '</article>';
    }).join('');
}

function renderPortalSchemes(items) {
    const records = items.filter(item => item && typeof item === 'object').slice().sort((a, b) => {
        const semA = Number((portalValue(a, ['sem', 'semester']).match(/\d+/) || [0])[0]);
        const semB = Number((portalValue(b, ['sem', 'semester']).match(/\d+/) || [0])[0]);
        return semA - semB || portalValue(a, ['type']).localeCompare(portalValue(b, ['type']));
    });
    if (!records.length) {
        $('portalResourceContent').innerHTML = portalEmptyState('No files uploaded yet.');
        return;
    }
    $('portalResourceContent').innerHTML = '<div class="home-study-list">' + records.map(item => {
        const title = portalValue(item, ['title', 'name', 'fileName', 'documentName', 'topic']) || 'Untitled resource';
        const branch = portalValue(item, ['branch']);
        const sem = portalValue(item, ['sem', 'semester']);
        const type = portalValue(item, ['type']);
        const link = safeUrl(portalResourceLink(item));
        const action = link !== '#'
            ? '<a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer" class="text-blue-700 font-bold text-xs hover:underline">Open document ↗</a>'
            : '<span class="text-xs text-gray-500">Link unavailable</span>';
        const isNew = /^(true|yes|1)$/i.test(portalValue(item, ['isNew', 'new']));
        return '<article class="bg-white border border-gray-200 rounded-lg p-3 mb-2"><div class="flex items-start justify-between gap-2"><h4 class="text-sm font-bold text-gray-800">' +
            esc(title) + '</h4>' + (type ? '<span class="rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold px-2 py-1">' + esc(type) + '</span>' : '') +
            (isNew ? '<span class="nt-pill nt-new">NEW</span>' : '') + '</div><p class="text-[11px] text-gray-500 mt-1">' +
            esc([branch, sem ? 'Semester ' + sem : ''].filter(Boolean).join(' · ')) + '</p><div class="mt-2">' + action + '</div></article>';
    }).join('') + '</div>';
}

document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || !target.closest('#portalResourceContent')) return;
    const period = target.closest('[data-event-period]');
    const category = target.closest('[data-event-category]');
    const studyView = target.closest('[data-study-view]');
    const studySubject = target.closest('[data-study-subject]');
    if (period) {
        portalEventPeriod = period.dataset.eventPeriod;
        renderPortalEvents();
    } else if (category) {
        portalEventCategory = portalEventCategory === category.dataset.eventCategory ? '' : category.dataset.eventCategory;
        renderPortalEvents();
    } else if (studyView) {
        portalStudyState.view = studyView.dataset.studyView;
        if (portalStudyState.view === 'mentor') {
            const requestId = portalResourceRequestId;
            ensurePortalMentorsForSemester(portalStudySemesterNorm(portalStudyState.semester) || '1')
                .catch(error => showPortalResourceNotice('Mentor information could not be loaded: ' + error.message))
                .finally(() => {
                    if (requestId === portalResourceRequestId && activePortalResource === 'study-materials') {
                        renderPortalStudyMaterials(portalStudyMaterialsCache);
                    }
                });
        } else {
            renderPortalStudyMaterials(portalStudyMaterialsCache);
        }
    } else if (studySubject) {
        portalStudyState.view = 'subjects';
        portalStudyState.subjectCode = studySubject.dataset.studySubject;
        renderPortalStudyMaterials(portalStudyMaterialsCache);
    }
});

document.addEventListener('change', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || !target.closest('#portalResourceContent') || target.id !== 'portalStudySemester') return;
    portalStudyState.semester = target.value;
    portalStudyState.view = 'subjects';
    portalStudyState.subjectCode = '';
    renderPortalStudyMaterials(portalStudyMaterialsCache);
});

document.addEventListener('input', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (target && target.closest('#portalResourceContent') && target.id === 'portalStudySearch') applyPortalStudySearch();
});

function openLandingResource(resource) {
    const destinations = {
        study: 'study-materials',
        schemes: 'scheme-syllabus',
        outcomes: 'co-po-pso',
        sdg: 'sdg',
        credits: 'credits'
    };
    if (resource === 'login') return showLmsLogin();
    if (resource === 'about') {
        showHomeLanding();
        $('aboutDepartment').scrollIntoView({ behavior: 'smooth' });
        return;
    }
    if (destinations[resource]) return showPortalResource(destinations[resource]);
    return showPortalLauncher();
}

async function refreshActiveTab(force) {
    if (force !== true) return;
    if (!$('portalResourceView').classList.contains('hidden')) {
        const key = activePortalResource || 'study-materials';
        if (typeof stale === 'function') stale('getStudyMaterialsData', 'getPublicStudyResources', 'getStudyMaterials', 'getPortalResources');
        return showPortalResource(key, false);
    }
    const refreshingAdmin = !$('adminPanel').classList.contains('hidden');
    if (!refreshingAdmin) stale('bootstrap');
    stale(
        'getStudentPerformance', 'getMyProfile', 'getFacultyList', 'getMentors', 'getMentorsAndHod', 'getCourses',
        'getSubjectMaterials', 'getMaterials', 'getFDPR', 'getDPR', 'getTasks',
        'getAssignedSubjects', 'getAllSubjects', 'getFacultySubjects'
    );
    ['getMyProfile', 'getTasks', 'getAnnouncements', 'getSubjectMaterials', 'getFDPR'].forEach(clearAppTabCache);
    if (refreshingAdmin) {
        const refreshResults = await Promise.allSettled([showAdminPanel(true), refreshSubjects()]);
        const failed = refreshResults.find(result => result.status === 'rejected');
        if (failed) {
            const reason = failed.reason;
            showError('Could not fully refresh HOD & Admin Tools: ' + String(reason && reason.message || reason));
        }
        return;
    }
    if (!$('studentProfilePanel').classList.contains('hidden')) return showMyProfile(true);
    if (!$('myCoursesPanel').classList.contains('hidden')) return showMyCourses(true);
    if (!$('mentorInternshipProjectsPanel').classList.contains('hidden')) return showMentorInternshipProjects(true);
    if (!$('studentInternshipProjectsPanel').classList.contains('hidden')) return showStudentInternshipProjects(true);
    if (!$('mentorPanel').classList.contains('hidden')) return showMentorInfo(null, true);
    if (!$('studentAnnPanel').classList.contains('hidden')) return showStudentAnnouncements(null, true);
    if (!$('studentListPanel').classList.contains('hidden')) return loadGeneral(activeGeneralTab || 'Academic_Calendar', null, true);
    if (!$('studentSubjectPanel').classList.contains('hidden')) {
        const active = document.querySelector('#studentSubjectNavs button.active');
        return loadStudentSubject(active ? active.dataset.sub : '', active, true);
    }
    if (!$('examWorkflowPanel').classList.contains('hidden')) return showExamWorkflow(true);
    if (!$('certificatePanel').classList.contains('hidden')) return showCertificates(true);
    if (!$('registrarPanel').classList.contains('hidden')) return showRegistrarForwardedForms(true);
    if (!$('staffSubjectPanel').classList.contains('hidden')) return showStaffSubjects(true);
    if (!$('facultyPerformancePanel').classList.contains('hidden')) return showFacultyPerformance(true);
    if (!$('fdprPanel').classList.contains('hidden')) return showFdpr(true);
    if (!$('studentPerformancePanel').classList.contains('hidden')) return refreshStudentPerformance(true);
    if (!$('welcomePanel').classList.contains('hidden')) return enterDashboard(null, false);
}

initializePortalTheme();

window.resetPwd = resetPwd;
window.attemptLogin = attemptLogin;
window.showHomeLanding = showHomeLanding;
window.showPortalLauncher = showPortalLauncher;
window.showPortalResource = showPortalResource;
window.showLmsLogin = showLmsLogin;
window.togglePortalTheme = togglePortalTheme;
window.openLandingResource = openLandingResource;
window.showPwdPanel = showPwdPanel;
window.logout = logout;
window.showAdminPanel = showAdminPanel;
window.showFacultyPanel = showFacultyPanel;
window.showTasks = showTasks;
window.showStaffAnnouncements = showStaffAnnouncements;
window.showStaffSubjects = showStaffSubjects;
window.showFacultyPerformance = showFacultyPerformance;
window.showMentorInternshipProjects = showMentorInternshipProjects;
window.saveMentorInternshipProjects = saveMentorInternshipProjects;
window.discardMentorInternshipProjects = discardMentorInternshipProjects;
window.refreshFacultyPerformance = refreshFacultyPerformance;
window.showFdpr = showFdpr;
window.showStaffProfiles = showStaffProfiles;
window.showStudentPerformance = showStudentPerformance;
window.showStudentInternshipProjects = showStudentInternshipProjects;
window.showMyProfile = showMyProfile;
window.showStudentAnnouncements = showStudentAnnouncements;
window.showMentorInfo = showMentorInfo;
window.refreshActiveTab = refreshActiveTab;
window.loadGeneral = loadGeneral;
window.submitPwdChange = submitPwdChange;
window.submitAssignment = submitAssignment;
window.submitMentor = submitMentor;
window.trackFacultyData = trackFacultyData;
window.submitMaterial = submitMaterial;
window.submitDPR = submitDPR;
window.submitAnnouncement = submitAnnouncement;
window.submitTaskAssign = submitTaskAssign;
window.openStaffProfile = openStaffProfile;

const PORTAL_HISTORY_STATE_KEY = '__jnctPortalRoute_v1';
let portalHistoryLastRoute = null;
let portalHistoryRestoreDepth = 0;
let portalHistoryScrollTimer = 0;

function portalScrollTop() {
    return window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
}

function portalElementIsVisible(id) {
    const element = $(id);
    return Boolean(element && !element.classList.contains('hidden'));
}

function currentPortalRoute() {
    if (portalElementIsVisible('homeScreen')) {
        if (portalElementIsVisible('portalResourceView')) {
            return { screen: 'resource', key: activePortalResource || 'study-materials' };
        }
        if (portalElementIsVisible('portalLauncherView')) return { screen: 'launcher' };
        return { screen: 'home' };
    }
    if (portalElementIsVisible('loginScreen')) return { screen: 'login' };
    if (portalElementIsVisible('dashboardScreen')) {
        const panels = [
            ['pwdPanel', 'password'],
            ['adminPanel', 'admin'],
            ['facultyPanel', 'faculty'],
            ['staffSubjectPanel', 'staff-subjects'],
            ['facultyPerformancePanel', 'faculty-performance'],
            ['mentorInternshipProjectsPanel', 'staff-internship-projects'],
            ['fdprPanel', 'fdpr'],
            ['staffAnnPanel', 'staff-announcements'],
            ['tasksPanel', 'tasks'],
            ['studentPerformancePanel', 'performance'],
            ['myCoursesPanel', 'courses'],
            ['studentInternshipProjectsPanel', 'internship-projects'],
            ['studentAnnPanel', 'student-announcements'],
            ['mentorPanel', 'mentor'],
            ['studentSubjectPanel', 'subject'],
            ['studentListPanel', 'general'],
            ['studentProfilePanel', 'student-profile'],
            ['staffProfilePanel', pfCurrent ? 'staff-profile' : 'staff-profiles'],
            ['examWorkflowPanel', 'exam-form'],
            ['registrarPanel', 'registrar-forwarded-forms'],
            ['desktopPortalManagerPanel', 'desktop-portal']
        ];
        for (let i = 0; i < panels.length; i++) {
            if (!portalElementIsVisible(panels[i][0])) continue;
            const route = { screen: 'dashboard', view: panels[i][1] };
            if (route.view === 'desktop-portal') route.tabKey = desktopPortalActiveTab;
            if (route.view === 'subject') {
                const activeSubject = document.querySelector('#studentSubjectNavs button.active[data-sub]');
                route.subjectCode = activeSubject ? activeSubject.dataset.sub : '';
            }
            if (route.view === 'general') route.tabName = activeGeneralTab || 'Academic_Calendar';
            if (route.view === 'staff-profile') route.enrollment = pfCurrent;
            return route;
        }
        const role = String(currentUser && currentUser.role || '').toUpperCase();
        const fallbackRoute = {
            screen: 'dashboard',
            view: role === 'STUDENT' ? 'performance'
                : role === 'REGISTRAR' ? 'registrar-forwarded-forms'
                    : role === 'DESTOP' ? 'desktop-portal'
                    : role === 'FACULTY' ? 'faculty' : 'admin'
        };
        if (role === 'DESTOP') fallbackRoute.tabKey = desktopPortalActiveTab;
        return fallbackRoute;
    }
    return null;
}

function portalHasVisibleView() {
    if (portalElementIsVisible('homeScreen')) {
        return portalElementIsVisible('homeView') ||
            portalElementIsVisible('portalLauncherView') ||
            portalElementIsVisible('portalResourceView');
    }
    if (portalElementIsVisible('loginScreen')) return true;
    if (portalElementIsVisible('dashboardScreen')) {
        return ['welcomePanel', 'pwdPanel', 'adminPanel', 'facultyPanel', 'staffSubjectPanel',
            'facultyPerformancePanel', 'mentorInternshipProjectsPanel', 'fdprPanel', 'staffAnnPanel', 'tasksPanel', 'studentPerformancePanel', 'myCoursesPanel',
            'studentInternshipProjectsPanel',
            'studentAnnPanel', 'mentorPanel', 'studentSubjectPanel', 'studentListPanel',
            'studentProfilePanel', 'staffProfilePanel', 'examWorkflowPanel', 'registrarPanel',
            'desktopPortalManagerPanel', 'loading']
            .some(portalElementIsVisible);
    }
    return false;
}

function renderPortalHomeFallback() {
    try {
        if (typeof window.showHomeLanding === 'function') {
            invokeWithoutPortalHistory(() => window.showHomeLanding());
        } else {
            activePortalResource = '';
            setPortalElementHidden('dashboardScreen', true);
            setPortalElementHidden('loginScreen', true);
            setPortalElementHidden('homeScreen', false);
            setPortalElementHidden('homeView', false);
            setPortalElementHidden('portalLauncherView', true);
            setPortalElementHidden('portalResourceView', true);
            setPortalElementHidden('homeCredits', true);
            setPortalElementHidden('popup', true);
            if (document.body) document.body.style.overflow = '';
        }
    } catch (error) {
        console.error('Could not render the public portal view after navigation.', error);
        activePortalResource = '';
        setPortalElementHidden('dashboardScreen', true);
        setPortalElementHidden('loginScreen', true);
        setPortalElementHidden('homeScreen', false);
        setPortalElementHidden('homeView', false);
        setPortalElementHidden('portalLauncherView', true);
        setPortalElementHidden('portalResourceView', true);
        setPortalElementHidden('homeCredits', true);
        setPortalElementHidden('popup', true);
        if (document.body) document.body.style.overflow = '';
    }
    portalHistoryLastRoute = { screen: 'home' };
}

function writePortalHistoryState(route, scrollTop, replace) {
    if (!route || !window.history || typeof window.history.pushState !== 'function') return false;
    try {
        const currentState = window.history.state && typeof window.history.state === 'object'
            ? window.history.state
            : {};
        const state = Object.assign({}, currentState);
        state[PORTAL_HISTORY_STATE_KEY] = { route: route, scrollTop: scrollTop };
        if (replace) window.history.replaceState(state, '');
        else window.history.pushState(state, '');
        return true;
    } catch (error) {
        console.warn('Portal navigation history is unavailable in this embed.', error);
        return false;
    }
}

function recordPortalRoute(route, previousScrollTop) {
    if (!route || portalHistoryRestoreDepth) return;
    const sameRoute = portalHistoryLastRoute &&
        JSON.stringify(portalHistoryLastRoute) === JSON.stringify(route);
    if (sameRoute) return;
    if (portalHistoryLastRoute) {
        writePortalHistoryState(portalHistoryLastRoute, previousScrollTop, true);
        writePortalHistoryState(route, 0, false);
    } else {
        writePortalHistoryState(route, 0, true);
    }
    portalHistoryLastRoute = route;
}

function trackPortalNavigation(name, makeRoute) {
    const original = window[name];
    if (typeof original !== 'function') return;
    window[name] = function () {
        const previousScrollTop = portalScrollTop();
        const result = original.apply(this, arguments);
        recordPortalRoute(makeRoute.apply(null, arguments), previousScrollTop);
        return result;
    };
}

function savePortalHistoryScrollPosition() {
    if (portalHistoryScrollTimer) window.clearTimeout(portalHistoryScrollTimer);
    portalHistoryScrollTimer = 0;
    const state = window.history && window.history.state;
    const currentEntry = state && state[PORTAL_HISTORY_STATE_KEY];
    if (currentEntry && currentEntry.route) {
        writePortalHistoryState(currentEntry.route, portalScrollTop(), true);
    }
}

function schedulePortalHistoryScrollSave() {
    if (portalHistoryScrollTimer) window.clearTimeout(portalHistoryScrollTimer);
    portalHistoryScrollTimer = window.setTimeout(savePortalHistoryScrollPosition, 160);
}

function invokeWithoutPortalHistory(callback) {
    portalHistoryRestoreDepth++;
    try {
        return callback();
    } finally {
        portalHistoryRestoreDepth--;
    }
}

function renderPortalHistoryRoute(route, scrollTop) {
    if (!route || typeof route !== 'object') route = { screen: 'home' };
    if (route.screen === 'dashboard' && !token) route = { screen: 'home' };
    portalHistoryLastRoute = route;
    let render;
    if (route.screen === 'home') render = () => window.showHomeLanding();
    else if (route.screen === 'launcher') render = () => window.showPortalLauncher();
    else if (route.screen === 'login') render = () => window.showLmsLogin();
    else if (route.screen === 'resource' && PORTAL_RESOURCES[route.key]) {
        render = () => window.showPortalResource(route.key);
    } else if (route.screen === 'dashboard') {
        const views = {
            password: () => window.showPwdPanel(),
            admin: () => window.showAdminPanel(false),
            faculty: () => window.showFacultyPanel(),
            'staff-subjects': () => window.showStaffSubjects(false),
            'faculty-performance': () => window.showFacultyPerformance(true),
            'staff-internship-projects': () => window.showMentorInternshipProjects(false),
            fdpr: () => window.showFdpr(false),
            'staff-announcements': () => window.showStaffAnnouncements(false),
            tasks: () => window.showTasks(false),
            performance: () => window.showStudentPerformance(true),
            'student-profile': () => window.showMyProfile(false),
            courses: () => window.showMyCourses(false),
            'internship-projects': () => window.showStudentInternshipProjects(false),
            'student-announcements': () => window.showStudentAnnouncements(null, false),
            mentor: () => window.showMentorInfo(null, false),
            subject: () => window.loadStudentSubject(route.subjectCode || '', null, false),
            general: () => window.loadGeneral(route.tabName || 'Academic_Calendar', null, false),
            'staff-profiles': () => window.showStaffProfiles(false),
            'staff-profile': () => Promise.resolve(window.showStaffProfiles(false))
                .then(() => invokeWithoutPortalHistory(() => window.openStaffProfile(route.enrollment))),
            'exam-form': () => window.showExamWorkflow(false),
            certificates: () => window.showCertificates(false),
            'registrar-forwarded-forms': () => window.showRegistrarForwardedForms(false),
            'desktop-portal': () => window.showDesktopPortalTab(route.tabKey || 'timetable')
        };
        render = views[route.view];
    }
    if (typeof render !== 'function') render = () => window.showHomeLanding();
    let result;
    try {
        result = invokeWithoutPortalHistory(render);
    } catch (error) {
        console.error('Could not restore the previous portal view.', error);
        renderPortalHomeFallback();
        return;
    }
    const finishRestore = () => {
        try {
            if (!portalHasVisibleView()) renderPortalHomeFallback();
            const targetScrollTop = Number(scrollTop);
            if (Number.isFinite(targetScrollTop) && targetScrollTop >= 0) {
                window.scrollTo({ top: targetScrollTop, behavior: 'auto' });
            }
            if (!token && route.screen === 'home') {
                writePortalHistoryState(route, targetScrollTop || 0, true);
            }
        } catch (error) {
            console.error('Could not finish restoring the previous portal view.', error);
            renderPortalHomeFallback();
        }
    };
    if (result && typeof result.then === 'function') {
        result.then(finishRestore, error => {
            console.error('Could not finish restoring the previous portal view.', error);
            renderPortalHomeFallback();
        });
    } else finishRestore();
}

function restorePortalRouteFromHistory(event) {
    if (portalHistoryScrollTimer) window.clearTimeout(portalHistoryScrollTimer);
    portalHistoryScrollTimer = 0;
    try {
        const state = event && event.state && event.state[PORTAL_HISTORY_STATE_KEY];
        const route = state && state.route || portalHistoryLastRoute || currentPortalRoute() || { screen: 'home' };
        if (JSON.stringify(route) === JSON.stringify(portalHistoryLastRoute) && portalHasVisibleView()) return;
        renderPortalHistoryRoute(route, state && state.scrollTop);
    } catch (error) {
        console.error('Could not handle portal back/forward navigation.', error);
        renderPortalHomeFallback();
    }
}

function ensurePortalViewAfterHashChange() {
    if (portalHistoryScrollTimer) window.clearTimeout(portalHistoryScrollTimer);
    portalHistoryScrollTimer = 0;
    try {
        if (portalHasVisibleView()) return;
        const state = window.history && window.history.state &&
            window.history.state[PORTAL_HISTORY_STATE_KEY];
        renderPortalHistoryRoute(
            state && state.route || portalHistoryLastRoute || { screen: 'home' },
            state && state.scrollTop
        );
    } catch (error) {
        console.error('Could not recover the portal view after a hash change.', error);
        renderPortalHomeFallback();
    }
}

function initializePortalNavigationHistory() {
    const initialRoute = currentPortalRoute() || { screen: 'home' };
    portalHistoryLastRoute = initialRoute;
    writePortalHistoryState(initialRoute, portalScrollTop(), true);
    [
        ['showHomeLanding', () => ({ screen: 'home' })],
        ['showPortalLauncher', () => ({ screen: 'launcher' })],
        ['showLmsLogin', () => ({ screen: 'login' })],
        ['showPortalResource', key => PORTAL_RESOURCES[key]
            ? { screen: 'resource', key: key }
            : { screen: 'launcher' }],
        ['showPwdPanel', () => ({ screen: 'dashboard', view: 'password' })],
        ['showAdminPanel', () => ({ screen: 'dashboard', view: 'admin' })],
        ['showFacultyPanel', () => ({ screen: 'dashboard', view: 'faculty' })],
        ['showStaffSubjects', () => ({ screen: 'dashboard', view: 'staff-subjects' })],
        ['showFdpr', () => ({ screen: 'dashboard', view: 'fdpr' })],
        ['showStaffAnnouncements', () => ({ screen: 'dashboard', view: 'staff-announcements' })],
        ['showTasks', () => ({ screen: 'dashboard', view: 'tasks' })],
        ['showStudentPerformance', () => ({ screen: 'dashboard', view: 'performance' })],
        ['showMyProfile', () => ({ screen: 'dashboard', view: 'student-profile' })],
        ['showMyCourses', () => ({ screen: 'dashboard', view: 'courses' })],
        ['showStudentInternshipProjects', () => ({ screen: 'dashboard', view: 'internship-projects' })],
        ['showStudentAnnouncements', () => ({ screen: 'dashboard', view: 'student-announcements' })],
        ['showMentorInfo', () => ({ screen: 'dashboard', view: 'mentor' })],
        ['loadStudentSubject', subjectCode => ({
            screen: 'dashboard', view: 'subject', subjectCode: String(subjectCode || '')
        })],
        ['loadGeneral', tabName => ({
            screen: 'dashboard', view: 'general', tabName: String(tabName || 'Academic_Calendar')
        })],
        ['showStaffProfiles', () => ({ screen: 'dashboard', view: 'staff-profiles' })],
        ['openStaffProfile', enrollment => enrollment
            ? { screen: 'dashboard', view: 'staff-profile', enrollment: String(enrollment) }
            : null],
        ['showRegistrarForwardedForms', () => ({ screen: 'dashboard', view: 'registrar-forwarded-forms' })],
        ['showCertificates', () => ({ screen: 'dashboard', view: 'certificates' })],
        ['showDesktopPortalTab', tabKey => {
            const tab = desktopPortalTab(tabKey);
            return { screen: 'dashboard', view: 'desktop-portal', tabKey: tab ? tab.key : 'timetable' };
        }]
    ].forEach(item => trackPortalNavigation(item[0], item[1]));
    window.addEventListener('popstate', restorePortalRouteFromHistory);
    window.addEventListener('hashchange', ensurePortalViewAfterHashChange);
    window.addEventListener('scroll', schedulePortalHistoryScrollSave, { passive: true });
    window.addEventListener('pagehide', savePortalHistoryScrollPosition);
}

initializePortalNavigationHistory();

/* ---------------------- Exam Form Forward workflow ---------------------- */
let examWorkflowRecords = [];
let examWorkflowStudents = [];
let examWorkflowStandaloneRequirements = [];
let examWorkflowConfig = {};
let examWorkflowAssignedCodes = [];
let examWorkflowRequestId = 0;
let examWorkflowPage = 1;
let examWorkflowPageSize = 25;
let examWorkflowStandalonePage = 1;
let examWorkflowStandalonePageSize = 25;
let examWorkflowEnabled = false;
let examWorkflowIsMentor = false;
let examWorkflowMentorSemestersResolved = false;
let examWorkflowMentorSemesterUser = '';
let examWorkflowActiveTab = 'subjects';
let examWorkflowLoadedSemester = '';
let examWorkflowPendingChanges = Object.create(null);
let examWorkflowSaveInProgress = false;
let examWorkflowPendingOwner = '';
const examRequirementItems = [
    ['AssignmentDone', 'Assignment'],
    ['QuizDone', 'Quiz'],
    ['PracticalDone', 'Practical']
];
const examFacultyStatusFields = {
    assignmentdone: 'AssignmentDone',
    quizdone: 'QuizDone',
    practicaldone: 'PracticalDone',
    forward: 'FacultyForwarded'
};

function examPendingChangeKey(enrollment, subjectCode) {
    return JSON.stringify([
        String(enrollment || '').trim().toUpperCase(),
        examCanonicalSubjectCode(subjectCode)
    ]);
}

function examSetPendingFacultyChange(pendingChanges, records, enrollment, subjectCode, field, value) {
    const actionField = String(field || '').toLowerCase();
    const recordField = examFacultyStatusFields[actionField];
    if (!recordField) throw new Error('Unknown faculty exam status field.');
    const key = examPendingChangeKey(enrollment, subjectCode);
    const record = records.find(item =>
        examPendingChangeKey(item.EnrollmentNo, item.SubjectCode) === key
    );
    if (!record) throw new Error('The selected subject record is no longer available.');
    const normalizedValue = Boolean(value);
    const changes = pendingChanges[key] || {
        enrollment: String(enrollment || '').trim(),
        subjectCode: examCanonicalSubjectCode(subjectCode),
        changes: Object.create(null)
    };
    if (examBool(record[recordField]) === normalizedValue) {
        delete changes.changes[actionField];
    } else {
        changes.changes[actionField] = normalizedValue;
    }
    if (Object.keys(changes.changes).length) pendingChanges[key] = changes;
    else delete pendingChanges[key];
    return pendingChanges;
}

function examPendingFacultyValue(record, field) {
    const actionField = Object.keys(examFacultyStatusFields).find(key =>
        examFacultyStatusFields[key] === field
    );
    if (!actionField) return undefined;
    const pending = examWorkflowPendingChanges[
        examPendingChangeKey(record.EnrollmentNo, record.SubjectCode)
    ];
    return pending && Object.prototype.hasOwnProperty.call(pending.changes, actionField)
        ? pending.changes[actionField] : undefined;
}

function examRecordHasPendingChanges(record) {
    const pending = examWorkflowPendingChanges[
        examPendingChangeKey(record.EnrollmentNo, record.SubjectCode)
    ];
    return Boolean(pending && Object.keys(pending.changes).length);
}

function examPendingFacultyChangeCount(pendingChanges) {
    return Object.keys(pendingChanges).reduce((count, key) =>
        count + Object.keys(pendingChanges[key].changes).length, 0
    );
}

function examPendingFacultyUpdates(pendingChanges) {
    return Object.keys(pendingChanges).map(key => ({
        enrollment: pendingChanges[key].enrollment,
        subjectCode: pendingChanges[key].subjectCode,
        changes: Object.assign({}, pendingChanges[key].changes)
    }));
}

function examIsStandaloneSubjectRecord(record) {
    const name = String(record.SubjectName || '').trim().toLowerCase();
    const type = String(record.SubjectType || record.Type || record.CourseType ||
        record.SubjectCategory || record.Category || '').toLowerCase();
    const identity = [
        record.SubjectCode, name, type
    ].join(' ').toLowerCase();
    return /\b(internship|intern)\b/.test(identity)
        || /\b(minor|major)\s*[- ]?\s*project\b/.test(identity)
        || /\bproject\b/.test(type)
        || /^project(?:\s+(?:work|i|ii|iii|iv|[1-4]))?$/.test(name);
}

function examRequirementItemsForSubject(record) {
    const type = String(record.SubjectType || record.Type || record.CourseType ||
        record.SubjectCategory || record.Category || '').toLowerCase();
    const name = String(record.SubjectName || '').toLowerCase();
    const codeHasLabSuffix = /(?:[\s._/:-]+lab)\s*$/i.test(
        String(record.SubjectCode || '').replace(/[()[\]{},.;:]/g, ' ').trim()
    );
    const practicalFieldPresent = Object.prototype.hasOwnProperty.call(record, 'PracticalDone')
        && record.PracticalDone !== null && String(record.PracticalDone).trim() !== '';
    const hasPracticalConfig = Object.prototype.hasOwnProperty.call(record, 'PracticalConfigured');
    const hasPractical = hasPracticalConfig
        ? examBool(record.PracticalConfigured)
        : practicalFieldPresent
            || codeHasLabSuffix
            || /\b(lab|laboratory|practical|viva|workshop)\b/.test(type + ' ' + name);
    return examRequirementItems.filter(item =>
        item[0] !== 'PracticalDone' || hasPractical
    );
}

function examCanonicalSubjectCode(value) {
    const withoutVariant = String(value || '').trim().toUpperCase()
        .replace(/[()[\]{},.;:]/g, ' ')
        .replace(/(?:[\s._/:-]+(?:MIS|LINUX|LAB))+\s*$/i, '')
        .trim();
    const parts = withoutVariant.match(/[A-Z]+|\d+/g);
    return parts ? parts.join('-') : withoutVariant.replace(/\s+/g, ' ');
}

function examHasSubjectVariantSuffix(value) {
    return /(?:[\s._/:-]+(?:MIS|LINUX|LAB))+\s*$/i.test(
        String(value || '').replace(/[()[\]{},.;:]/g, ' ').trim()
    );
}

function examSubjectHasPracticalComponent(record) {
    return examRequirementItemsForSubject(record).some(item => item[0] === 'PracticalDone');
}

function examApprovalStageRank(record) {
    if (examBool(record.HodForwarded)) return 3;
    if (examBool(record.MentorLocked)) return 2;
    if (examBool(record.FacultyForwarded)) return 1;
    const stage = String(record.CurrentStage || '').trim().toLowerCase();
    if (/completed|^hod\s+(forwarded|approved)|^forwarded by hod/.test(stage)) return 3;
    if (/^forwarded to hod|mentor|locked/.test(stage)) return 2;
    if (/ready|faculty.*forward|forwarded/.test(stage)) return 1;
    return 0;
}

function examUniqueSubjectRecords(records) {
    const groups = Object.create(null);
    const orderedGroups = [];
    records.forEach((record, index) => {
        const code = examCanonicalSubjectCode(record.SubjectCode);
        const enrollment = String(record.EnrollmentNo || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        const semester = String(record.Semester || '').replace(/\D/g, '');
        const key = enrollment + '|' + semester + '|' + (code || 'record-' + index);
        if (!groups[key]) {
            groups[key] = { record: record, code: code, records: [] };
            orderedGroups.push(groups[key]);
        }
        groups[key].records.push(record);
    });
    return orderedGroups.map(group => {
        const preferred = group.records.find(record =>
            !examHasSubjectVariantSuffix(record.SubjectCode)
            && examCanonicalSubjectCode(record.SubjectCode) === group.code) || group.record;
        const merged = Object.assign({}, preferred);
        merged.SubjectCode = group.code || merged.SubjectCode;
        const hasPractical = group.records.some(examSubjectHasPracticalComponent);
        [
            'AssignmentDone', 'QuizDone', 'FacultyForwarded', 'MentorLocked', 'HodForwarded'
        ].forEach(field => {
            merged[field] = group.records.some(record => examBool(record[field]));
        });
        merged.PracticalDone = hasPractical
            ? group.records.some(record => examBool(record.PracticalDone))
            : '';
        const stageRank = Math.max.apply(null, group.records.map(examApprovalStageRank));
        merged.HodForwarded = stageRank >= 3;
        merged.MentorLocked = stageRank >= 2;
        merged.FacultyForwarded = stageRank >= 1;
        if (hasPractical && group.records.some(record =>
            /\b(theory|lecture)\b/i.test(String(record.SubjectType || record.Type || '')))) {
            merged.SubjectType = 'Theory and Practical';
        } else if (hasPractical) {
            merged.SubjectType = 'Practical';
        }
        ['FacultyBy', 'MentorBy', 'HodBy'].forEach((field, index) => {
            const flag = ['FacultyForwarded', 'MentorLocked', 'HodForwarded'][index];
            if (merged[flag]) {
                const source = group.records.find(record => examBool(record[flag]) && record[field]);
                if (source) merged[field] = source[field];
            }
        });
        merged.CurrentStage = examStage([merged]);
        return merged;
    });
}

function examUniqueStudentSubjects(records) {
    return examUniqueSubjectRecords(records);
}

function examBool(value) {
    return value === true || value === 1 || /^(true|yes|1)$/i.test(String(value || '').trim());
}

function examStage(records) {
    if (records.length && records.every(record => examBool(record.HodForwarded))) return 'Completed';
    if (records.length && records.every(record => examBool(record.MentorLocked))) return 'Forwarded to HOD';
    if (records.length && records.every(record => examBool(record.FacultyForwarded))) return 'Ready for Mentor';
    return 'Awaiting Faculty';
}

function examGroupByStudent(records) {
    const groups = Object.create(null);
    records.forEach(record => {
        const key = String(record.EnrollmentNo || '').trim();
        if (!key) return;
        if (!groups[key]) groups[key] = { enrollment: key, name: record.StudentName || key, records: [] };
        groups[key].records.push(record);
    });
    return Object.keys(groups).map(key => {
        groups[key].records.sort((a, b) => String(a.SubjectCode).localeCompare(String(b.SubjectCode)));
        groups[key].stage = examStage(groups[key].records);
        return groups[key];
    }).sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

function examStudentProgress(stage) {
    const steps = ['Faculty', 'Mentor', 'HOD', 'Completed'];
    const stageIndex = {
        'Awaiting Faculty': 0,
        'Ready for Mentor': 1,
        'Forwarded to HOD': 2,
        'Completed': 3
    };
    const numericStep = Number(stage);
    const current = Number.isFinite(numericStep)
        ? Math.max(0, Math.min(3, Math.ceil(numericStep) - 1))
        : stageIndex[stage] === undefined ? 0 : stageIndex[stage];
    const completed = stage === 'Completed' || numericStep >= 4;
    return '<ol class="exam-progress-steps" aria-label="Exam form approval progress">' +
        steps.map((label, index) => {
            const done = index < current || (completed && index === 3);
            const state = done ? ' is-done' : index === current ? ' is-current' : '';
            return '<li class="exam-progress-step' + state + '"' +
                (index === current && !completed ? ' aria-current="step"' : '') + '><span class="exam-progress-dot">' +
                (done ? '<i class="fas fa-check" aria-hidden="true"></i>' : index + 1) +
                '</span><span class="exam-progress-label">' + label + '</span></li>';
        }).join('') + '</ol>';
}

function examHodStudentKey(value) {
    return String(value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function examHodStudentGroups(students, records) {
    const groups = Object.create(null);
    function ensureGroup(enrollment, name) {
        const key = examHodStudentKey(enrollment);
        if (!key) return null;
        if (!groups[key]) {
            groups[key] = {
                enrollment: String(enrollment).trim(),
                name: String(name || enrollment).trim(),
                records: []
            };
        } else if ((!groups[key].name || groups[key].name === groups[key].enrollment) && name) {
            groups[key].name = String(name).trim();
        }
        return groups[key];
    }
    (students || []).forEach(student => {
        ensureGroup(
            student.enrollment || student.EnrollmentNo || student.enrollmentno,
            student.name || student.StudentName || student.studentname
        );
    });
    (records || []).forEach(record => {
        const group = ensureGroup(
            record.EnrollmentNo || record.enrollment || record.enrollmentno,
            record.StudentName || record.name || record.studentname
        );
        if (group) group.records.push(record);
    });
    return Object.keys(groups).map(key => groups[key])
        .sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

function examHodFilterStudentGroups(groups, filter, activityFilter) {
    activityFilter = activityFilter || 'all';
    return groups.filter(group => {
        const matchesStatus = filter === 'forwarded'
            ? group.status === 'Forwarded to HOD'
            : filter === 'not-forwarded'
                ? group.status !== 'Forwarded to HOD' && group.status !== 'HOD Done'
                : filter === 'done'
                    ? group.status === 'HOD Done' : true;
        const matchesActivity = activityFilter === 'activity'
            ? group.hasActivity : activityFilter === 'none' ? !group.hasActivity : true;
        return matchesStatus && matchesActivity;
    });
}

function examHodSortStudentGroups(groups) {
    const priority = group => group.status === 'HOD Done' ? 0
        : group.status === 'Forwarded to HOD' ? 1 : 2;
    return groups.slice().sort((a, b) => priority(a) - priority(b)
        || String(a.name).localeCompare(String(b.name))
        || String(a.enrollment).localeCompare(String(b.enrollment)));
}

function examHodPageStudentGroups(groups, page, pageSize) {
    const pageCount = Math.max(1, Math.ceil(groups.length / pageSize));
    const currentPage = Math.min(Math.max(1, page), pageCount);
    const start = (currentPage - 1) * pageSize;
    return {
        page: currentPage,
        pageCount: pageCount,
        start: start,
        rows: groups.slice(start, start + pageSize)
    };
}

function examHodStudentSummary(group) {
    const records = group.records || [];
    const hasRecords = records.length > 0;
    const allFaculty = hasRecords && records.every(record => examBool(record.FacultyForwarded));
    const allMentor = hasRecords && records.every(record => examBool(record.MentorLocked));
    const allHod = hasRecords && records.every(record => examBool(record.HodForwarded));
    const doneCount = records.filter(record => {
        const requirements = examRequirementItemsForSubject(record);
        return requirements.length && requirements.every(item => examBool(record[item[0]]));
    }).length;
    const hasFormActivity = records.some(record =>
        examRequirementItemsForSubject(record).some(item => examBool(record[item[0]])) ||
        examBool(record.FacultyForwarded) || examBool(record.MentorLocked) ||
        examBool(record.HodForwarded)
    );
    const allRequirementsDone = hasRecords && doneCount === records.length;
    let status = 'Pending Requirements';
    if (allHod) status = 'HOD Done';
    else if (allMentor) status = 'Forwarded to HOD';
    else if (allRequirementsDone && allFaculty) status = 'Awaiting Mentor';

    let pendingReason = '—';
    if (!hasRecords || !hasFormActivity) {
        pendingReason = 'No exam form submitted yet';
    } else if (status === 'Awaiting Mentor') {
        pendingReason = 'Completed — Awaiting Mentor forward';
    } else if (status === 'Pending Requirements') {
        const reasons = [];
        records.forEach(record => {
            const subjectCode = String(record.SubjectCode || 'Subject').trim();
            const missing = examRequirementItemsForSubject(record)
                .filter(item => !examBool(record[item[0]]));
            if (missing.length) {
                reasons.push(subjectCode + ' pending (' +
                    missing.map(item => item[1].toLowerCase()).join('/') + ')');
            } else if (!examBool(record.FacultyForwarded)) {
                reasons.push(subjectCode + ' pending (faculty forward)');
            } else if (!examBool(record.MentorLocked)) {
                reasons.push(subjectCode + ' pending (mentor forward)');
            } else if (!examBool(record.HodForwarded)) {
                reasons.push(subjectCode + ' pending (HOD forward)');
            }
        });
        pendingReason = reasons.length
            ? reasons.join('; ')
            : 'Pending subject requirements';
    }

    return {
        progress: doneCount + '/' + records.length + ' Done',
        status: status,
        pendingReason: pendingReason,
        hasActivity: hasFormActivity
    };
}

function examHodStagePill(status) {
    const state = status === 'HOD Done' ? 'is-complete'
        : status === 'Forwarded to HOD' ? 'is-advanced' : 'is-pending';
    return '<span class="exam-stage-pill ' + state + '">' + esc(status) + '</span>';
}

function examPopulateSubjectFilter() {
    const filter = $('examSubjectFilter');
    const selected = examCanonicalSubjectCode(filter.value);
    const sourceCodes = examWorkflowIsMentor && examWorkflowActiveTab === 'subjects'
        ? examWorkflowAssignedCodes
        : examWorkflowAssignedCodes.concat(examWorkflowRecords.map(record => record.SubjectCode));
    const codes = sourceCodes
        .map(examCanonicalSubjectCode).filter(Boolean)
        .filter((code, index, list) => list.indexOf(code) === index)
        .sort((a, b) => a.localeCompare(b));
    filter.innerHTML = '<option value="">All subjects</option>' + codes.map(code =>
        '<option value="' + esc(code) + '">' + esc(code) + '</option>'
    ).join('');
    filter.value = codes.indexOf(selected) >= 0 ? selected : '';
}

function examFilteredRecords() {
    const query = $('examRecordSearch').value.trim().toLowerCase();
    const subject = $('examSubjectFilter').value;
    const stage = $('examStageFilter').value;
    let records = examWorkflowRecords;
    if (examWorkflowIsMentor && examWorkflowActiveTab === 'subjects') {
        const assigned = examWorkflowAssignedCodes.map(examCanonicalSubjectCode);
        records = records.filter(record =>
            assigned.indexOf(examCanonicalSubjectCode(record.SubjectCode)) >= 0
        );
    }
    const groups = Object.create(null);
    examGroupByStudent(examUniqueSubjectRecords(examWorkflowRecords))
        .forEach(group => { groups[group.enrollment] = group; });
    records = examUniqueSubjectRecords(records);
    return records.filter(record => {
        const name = String(record.StudentName || '').toLowerCase();
        const enrollmentValue = String(record.EnrollmentNo || '').trim();
        const enrollment = enrollmentValue.toLowerCase();
        const group = groups[enrollmentValue];
        const currentStage = examWorkflowIsMentor && group ? group.stage : examStage([record]);
        const matchesStage = stage === 'All'
            || (stage === 'Pending' && currentStage === 'Awaiting Faculty')
            || (stage === 'Forwarded' && currentStage !== 'Awaiting Faculty');
        return (!query || name.indexOf(query) >= 0 || enrollment.indexOf(query) >= 0)
            && (!subject || examCanonicalSubjectCode(record.SubjectCode) === subject)
            && matchesStage;
    }).sort((a, b) =>
        String(a.StudentName || '').localeCompare(String(b.StudentName || ''))
        || String(a.EnrollmentNo || '').localeCompare(String(b.EnrollmentNo || ''))
        || String(a.SubjectCode || '').localeCompare(String(b.SubjectCode || ''))
    );
}

function examCanEditFacultyRecord(record, role, isMentor) {
    if (role !== 'FACULTY') return false;
    const code = examCanonicalSubjectCode(record.SubjectCode);
    if (examWorkflowAssignedCodes.length) {
        return examWorkflowAssignedCodes.map(examCanonicalSubjectCode).indexOf(code) >= 0;
    }
    return !isMentor;
}

function examCanManageRequirements(record, role) {
    if (role === 'HOD' || role === 'ADMIN') return false;
    if (role !== 'FACULTY') return false;
    if (examWorkflowIsMentor && examWorkflowActiveTab !== 'subjects') return false;
    return examCanEditFacultyRecord(record, role, examWorkflowIsMentor)
        && !examBool(record.MentorLocked) && !examBool(record.HodForwarded);
}

function examCanForwardFacultyRecord(record, role) {
    if (examWorkflowIsMentor && examWorkflowActiveTab !== 'subjects') return false;
    const isMentor = role === 'FACULTY'
        && examWorkflowIsMentor;
    return examCanEditFacultyRecord(record, role, isMentor)
        && !examBool(record.MentorLocked) && !examBool(record.HodForwarded);
}

function examStagePill(stage, compact) {
    const complete = stage === 'Completed';
    const advanced = stage === 'Forwarded to HOD' || stage === 'Ready for Mentor';
    const compactStage = {
        'Awaiting Faculty': 'Awaiting Faculty',
        'Ready for Mentor': 'For mentor',
        'Forwarded to HOD': 'Forwarded to HOD',
        'Completed': 'Complete'
    };
    return '<span class="exam-stage-pill ' + (complete ? 'is-complete' : advanced ? 'is-advanced' : 'is-pending') +
        '" title="' + esc(stage) + '">' + esc(compact ? compactStage[stage] || stage : stage) + '</span>';
}

function examRecordFlag(record, field, label, editable, locked, compact) {
    const shortLabel = { Assignment: 'A', Quiz: 'Q', Practical: 'P' }[label] || label;
    const pendingValue = examPendingFacultyValue(record, field);
    const completed = examBool(pendingValue === undefined ? record[field] : pendingValue);
    if (editable) {
        const actionField = { Assignment: 'assignmentdone', Quiz: 'quizdone', Practical: 'practicaldone' }[label];
        return '<label class="exam-inline-check' + (completed ? ' is-complete' : '') + '" title="' + esc(label) + '">' +
            '<input type="checkbox" data-exam-field="' + actionField +
            '" data-exam-enrollment="' + esc(record.EnrollmentNo) + '" data-exam-code="' +
            esc(record.SubjectCode) + '" aria-label="' + esc(label + ' for ' +
                (record.StudentName || record.EnrollmentNo || 'student')) + '" ' +
            (completed ? 'checked ' : '') + (!examWorkflowEnabled || locked ? 'disabled ' : '') +
            '><span>' + esc(compact ? shortLabel : label) + '</span></label>';
    }
    return '<span class="exam-flag ' + (completed ? 'is-done' : 'is-waiting') +
        '" title="' + esc(label + ': ' + (completed ? 'Done' : 'Pending')) + '">' +
        (compact ? shortLabel + (completed ? '+' : '-') : esc(label) + ': ' +
            (completed ? 'Done' : 'Pending')) + '</span>';
}

function examRequirementControls(record, editable, locked, compact) {
    return '<div class="exam-requirements">' + examRequirementItems.map(item =>
        examRecordFlag(record, item[0], item[1], editable, locked, compact)
    ).join('') + '</div>';
}

function examFacultyForwardAction(record, compact) {
    const pendingValue = examPendingFacultyValue(record, 'FacultyForwarded');
    const forwarded = examBool(pendingValue === undefined ? record.FacultyForwarded : pendingValue);
    const canForward = examWorkflowEnabled
        && !examBool(record.MentorLocked) && !examBool(record.HodForwarded);
    return '<label class="exam-inline-check exam-forward-check' + (!canForward ? ' is-disabled' : '') +
        (forwarded ? ' is-complete' : '') + '" title="Forward this subject">' +
        '<input type="checkbox" data-exam-field="forward" data-exam-enrollment="' +
        esc(record.EnrollmentNo) + '" data-exam-code="' + esc(record.SubjectCode) +
        '" aria-label="Forward ' + esc(record.StudentName || record.EnrollmentNo) + ' for ' +
        esc(record.SubjectCode) + '" ' +
        (forwarded ? 'checked ' : '') +
        (!canForward ? 'disabled ' : '') +
        '><span>' + (compact ? 'Fwd' : 'Forward') + '</span></label>';
}

function examStudentAction(group, role, enabled, showGroupAction, compact) {
    if (!group) return '';
    const allFaculty = group.records.length && group.records.every(record => examBool(record.FacultyForwarded));
    const allMentor = group.records.length && group.records.every(record => examBool(record.MentorLocked));
    const completed = group.records.length && group.records.every(record => examBool(record.HodForwarded));
    if (role === 'HOD' || role === 'ADMIN') {
        if (!showGroupAction) return '<span class="exam-action-note">Form action on first subject</span>';
        return completed
            ? '<span class="exam-action-state">HOD done</span>'
            : '<button type="button" class="exam-form-action exam-row-action is-hod" data-action="hod" data-enrollment="' +
                esc(group.enrollment) + '" ' + (!enabled || !allMentor
                    ? 'disabled title="Mentor must forward every subject first"' : '') +
                '>' + (compact ? 'HOD' : 'Approve / Forward') + '</button>';
    }
    if (examWorkflowIsMentor && examWorkflowActiveTab === 'summary') {
        if (!showGroupAction) return '<span class="exam-action-note">Form action on first subject</span>';
        return allMentor
            ? '<span class="exam-action-state">Forwarded to HOD</span>'
            : '<button type="button" class="exam-form-action exam-row-action is-mentor" data-action="mentor" data-enrollment="' +
                esc(group.enrollment) + '" ' + (!enabled || !allFaculty
                    ? 'disabled title="All subjects must be forwarded by faculty first"' : '') +
                '>' + (compact ? 'Forward' : 'Forward to HOD') + '</button>';
    }
    return '';
}

function examRenderRecordRow(record, group, role, enabled, showGroupAction, mobile) {
    const enrollment = String(record.EnrollmentNo || '').trim();
    const rowKey = examPendingChangeKey(record.EnrollmentNo, record.SubjectCode);
    const dirtyClass = examRecordHasPendingChanges(record) ? ' is-dirty' : '';
    const canManage = examCanManageRequirements(record, role);
    const canForward = examCanForwardFacultyRecord(record, role);
    const isFacultyMentor = role === 'FACULTY' && examWorkflowIsMentor;
    const locked = !enabled || (role === 'FACULTY' && !isFacultyMentor
        && (examBool(record.MentorLocked) || examBool(record.HodForwarded)))
        || ((role === 'HOD' || role === 'ADMIN') && examBool(record.HodForwarded));
    const stage = examWorkflowIsMentor && group ? group.stage : examStage([record]);
    const subject = mobile
        ? '<span class="exam-mobile-subject" title="' + esc(record.SubjectName || '') + '">' + esc(record.SubjectCode || '—') + '</span>'
        : '<span class="exam-subject-code">' + esc(record.SubjectCode || '—') + '</span><span class="exam-subject-name">' +
            esc(record.SubjectName || '') + '</span>';
    const actions = [
        canForward ? examFacultyForwardAction(record, mobile) : '',
        examStudentAction(group, role, enabled, showGroupAction, mobile)
    ].filter(Boolean).join('');
    const enrollmentHtml = '<span class="exam-record-enrollment">' + esc(enrollment || '—') + '</span>';
    const studentHtml = '<span class="exam-record-student">' + esc(record.StudentName || 'Unknown student') + '</span>';
    if (mobile) {
        return '<article class="exam-mobile-row' + dirtyClass + '" data-exam-row-key="' + esc(rowKey) +
            '"><div class="exam-mobile-primary">' + studentHtml + enrollmentHtml +
            '</div><div class="exam-mobile-secondary">' + subject + examStagePill(stage, true) +
            '</div>' + examRequirementControls(record, canManage, locked, true) +
            '<div class="exam-mobile-actions">' + actions + '</div></article>';
    }
    return '<tr class="' + dirtyClass.trim() + '" data-exam-row-key="' + esc(rowKey) +
        '"><td>' + studentHtml + '</td><td>' + enrollmentHtml + '</td><td class="exam-subject-cell">' + subject +
        '</td><td class="exam-requirements-cell">' + examRequirementControls(record, canManage, locked, false) +
        '</td><td>' + examStagePill(stage, true) +
        '</td><td><div class="exam-row-actions">' + actions + '</div></td></tr>';
}

function examFilteredStandaloneGroups() {
    const query = $('examStandaloneSearch').value.trim().toLowerCase();
    const groups = Object.create(null);
    examWorkflowStandaloneRequirements.forEach(requirement => {
        const enrollment = String(requirement.EnrollmentNo || '').trim();
        if (!groups[enrollment]) {
            groups[enrollment] = {
                enrollment: enrollment,
                name: requirement.StudentName || enrollment,
                requirements: []
            };
        }
        groups[enrollment].requirements.push(requirement);
    });
    return Object.keys(groups).map(enrollment => groups[enrollment])
        .filter(group => !query || [group.name, group.enrollment]
            .concat(group.requirements.map(requirement => requirement.RequirementLabel))
            .join(' ').toLowerCase().indexOf(query) >= 0)
        .sort((a, b) => String(a.name).localeCompare(String(b.name))
            || a.enrollment.localeCompare(b.enrollment));
}

function examRenderStandaloneStaffRequirements(groups) {
    const cards = groups.map(group => {
        return '<article class="exam-standalone-card"><div class="exam-standalone-student">' +
            '<strong>' + esc(group.name) + '</strong><span>' + esc(group.enrollment) + '</span></div>' +
            '<div class="exam-standalone-items">' + group.requirements.map(requirement =>
                '<label class="exam-standalone-toggle' +
                (examBool(requirement.Completed) ? ' is-complete' : '') +
                (!examWorkflowEnabled ? ' is-disabled' : '') + '">' +
                '<input type="checkbox" data-exam-standalone="true" data-exam-enrollment="' +
                esc(group.enrollment) + '" data-exam-requirement="' + esc(requirement.RequirementType) +
                '" aria-label="' + esc(requirement.RequirementLabel + ' for ' + group.name) + '" ' +
                (examBool(requirement.Completed) ? 'checked ' : '') +
                (!examWorkflowEnabled ? 'disabled ' : '') + '><span>' +
                esc(requirement.RequirementLabel) + '</span></label>'
            ).join('') + '</div></article>';
    }).join('');
    return cards
        ? '<section class="exam-standalone-section"><h3>Standalone requirements</h3>' +
            '<div class="exam-standalone-grid">' + cards + '</div></section>'
        : '<p class="exam-empty-state">No standalone requirements match this search.</p>';
}

function examRenderStandaloneStudentRequirements() {
    if (!examWorkflowStandaloneRequirements.length) return '';
    const cards = examWorkflowStandaloneRequirements.map(requirement => {
        const completed = examBool(requirement.Completed);
        return '<article class="exam-status-card exam-standalone-student-card' +
            (completed ? ' is-forwarded' : ' is-pending') + '">' +
            '<div class="exam-subject-card-heading"><div class="exam-subject-title">' +
            '<span class="exam-subject-code">' + esc(requirement.RequirementLabel) +
            '</span><span class="exam-subject-name">Standalone requirement</span></div>' +
            '<span class="exam-student-status-pill' + (completed ? ' is-forwarded' : ' is-pending') + '">' +
            (completed ? 'Completed' : 'Pending') + '</span></div>' +
            (!completed ? '<p class="exam-pending-requirements"><b>Missing:</b> ' +
                esc(requirement.RequirementLabel) + '</p>' : '') + '</article>';
    }).join('');
    return '<section class="exam-standalone-section exam-standalone-student-section">' +
        '<h3>Standalone requirements</h3><div class="exam-standalone-grid">' + cards + '</div></section>';
}

function examRenderHodStudentRecords() {
    const groups = examHodSortStudentGroups(examHodStudentGroups(
        examWorkflowStudents, examWorkflowRecords
    ).map(group =>
        Object.assign(group, examHodStudentSummary(group))
    ));
    const filtered = examHodFilterStudentGroups(
        groups, $('examHodStudentFilter').value, $('examHodActivityFilter').value
    );
    const pagination = examHodPageStudentGroups(
        filtered, examWorkflowPage, examWorkflowPageSize
    );
    examWorkflowPage = pagination.page;
    $('examPaginationSummary').textContent = filtered.length
        ? 'Showing ' + (pagination.start + 1) + '–' +
            Math.min(pagination.start + pagination.rows.length, filtered.length) +
            ' of ' + filtered.length + ' students · page ' + pagination.page +
            ' of ' + pagination.pageCount
        : '0 students';
    $('examPagePrev').disabled = pagination.page <= 1;
    $('examPageNext').disabled = pagination.page >= pagination.pageCount;
    const eligible = groups.filter(group => group.status === 'Forwarded to HOD');
    $('examHodBulkToolbar').classList.remove('hidden');
    $('examHodBulkForward').disabled = !examWorkflowEnabled || !eligible.length;
    $('examHodBulkForward').title = eligible.length
        ? 'Approve and forward all mentor-forwarded forms'
        : 'No mentor-forwarded forms are ready';
    $('examHodBulkCount').textContent = eligible.length
        ? eligible.length + ' form(s) ready for final forwarding'
        : 'No forms are awaiting HOD forwarding.';
    const doneCount = groups.filter(group => group.status === 'HOD Done').length;
    $('examStatusSummary').textContent = groups.length + ' enrolled students · ' +
        eligible.length + ' Forwarded to HOD · ' + doneCount + ' HOD done · ' +
        (groups.length - eligible.length - doneCount) + ' Not Forwarded';

    const actionFor = group => examStudentAction(group, 'HOD', examWorkflowEnabled, true, false);
    const pendingFor = group => group.pendingReason === '—'
        ? '—' : '<span class="exam-pending-requirements">' + esc(group.pendingReason) + '</span>';
    const cellStyle = 'padding: 0.38rem 0.55rem;';
    const tableRows = pagination.rows.map(group =>
        '<tr><td style="' + cellStyle + '"><span class="exam-record-student">' + esc(group.name || 'Unknown student') +
            '</span></td><td style="' + cellStyle + '"><span class="exam-record-enrollment">' + esc(group.enrollment) +
            '</span></td><td style="' + cellStyle + '"><strong>' + esc(group.progress) + '</strong></td><td style="' +
            cellStyle + '">' + examHodStagePill(group.status) + '</td><td style="' + cellStyle + '">' + pendingFor(group) +
            '</td><td style="' + cellStyle + '"><div class="exam-row-actions">' + actionFor(group) + '</div></td></tr>'
    ).join('');
    const mobileRows = pagination.rows.map(group =>
        '<article class="exam-mobile-row"><div class="exam-mobile-primary">' +
            '<span class="exam-record-student">' + esc(group.name || 'Unknown student') +
            '</span><span class="exam-record-enrollment">' + esc(group.enrollment) +
            '</span></div><div class="exam-mobile-secondary"><strong>' + esc(group.progress) +
            '</strong>' + examHodStagePill(group.status) + '</div><p class="exam-pending-requirements">' +
            '<b>Pending Reason:</b> ' + esc(group.pendingReason) +
            '</p><div class="exam-mobile-actions">' + actionFor(group) + '</div></article>'
    ).join('');
    const tableMarkup = filtered.length
        ? '<div class="exam-table-scroll" style="max-height: 520px; overflow-y: auto; overflow-x: auto">' +
            '<table class="exam-record-table" style="min-width: 960px; table-layout: fixed">' +
            '<colgroup><col style="width: 18%"><col style="width: 13%"><col style="width: 10%">' +
            '<col style="width: 17%"><col style="width: 32%"><col style="width: 10%"></colgroup>' +
            '<thead><tr>' + ['Student', 'Enrollment', 'Progress', 'Status / Stage', 'Pending Reason', 'Action']
                .map(label => '<th style="position: sticky; top: 0; z-index: 2; background: #f8fafc; padding: 0.45rem 0.55rem;">' +
                    label + '</th>').join('') +
            '</tr></thead><tbody>' + tableRows +
            '</tbody></table></div><div class="exam-mobile-list" style="max-height: 520px; overflow-y: auto">' +
            mobileRows + '</div>'
        : '<p class="exam-empty-state">' + (groups.length
            ? 'No students match this filter.'
            : 'No enrolled students are available for this semester.') + '</p>';
    $('examStudentList').innerHTML = tableMarkup;
    $('examSummaryList').innerHTML = '';
}

function examRenderStaffRecords() {
    const role = String(currentUser.role || getUserRole(currentUser)).toUpperCase();
    if (role === 'HOD') {
        examRenderHodStudentRecords();
        return;
    }
    const filtered = examFilteredRecords();
    const pageCount = Math.max(1, Math.ceil(filtered.length / examWorkflowPageSize));
    examWorkflowPage = Math.min(Math.max(1, examWorkflowPage), pageCount);
    const start = (examWorkflowPage - 1) * examWorkflowPageSize;
    const rows = filtered.slice(start, start + examWorkflowPageSize);
    const groups = Object.create(null);
    examGroupByStudent(examWorkflowRecords).forEach(group => { groups[group.enrollment] = group; });
    const seenEnrollments = Object.create(null);
    const tableRows = rows.map(record => {
        const enrollment = String(record.EnrollmentNo || '').trim();
        const showAction = !seenEnrollments[enrollment];
        seenEnrollments[enrollment] = true;
        return examRenderRecordRow(record, groups[enrollment], role, examWorkflowEnabled, showAction, false);
    }).join('');
    const seenMobileEnrollments = Object.create(null);
    const mobileRows = rows.map(record => {
        const enrollment = String(record.EnrollmentNo || '').trim();
        const showAction = !seenMobileEnrollments[enrollment];
        seenMobileEnrollments[enrollment] = true;
        return examRenderRecordRow(record, groups[enrollment], role, examWorkflowEnabled, showAction, true);
    }).join('');
    $('examPaginationSummary').textContent = filtered.length
        ? 'Showing ' + (start + 1) + '–' + Math.min(start + rows.length, filtered.length) +
            ' of ' + filtered.length + ' subject records · page ' + examWorkflowPage + ' of ' + pageCount
        : '0 subject records';
    $('examPagePrev').disabled = examWorkflowPage <= 1;
    $('examPageNext').disabled = examWorkflowPage >= pageCount;
    const emptyMessage = examWorkflowIsMentor && examWorkflowActiveTab === 'summary'
        ? 'No forwarded subject records are available for this mentor group.'
        : (role === 'HOD' || role === 'ADMIN')
            ? 'No mentor-forwarded forms are awaiting HOD review.'
            : examWorkflowIsMentor && examWorkflowActiveTab === 'subjects'
                ? 'No subjects are assigned to you for teaching in this semester.'
                : role === 'FACULTY'
                    ? 'No subjects are assigned to your faculty account for this semester.'
                    : 'No exam form records match these filters.';
    const tableMarkup = rows.length
        ? '<div class="exam-table-scroll"><table class="exam-record-table"><colgroup>' +
            '<col class="exam-col-student"><col class="exam-col-enrollment"><col class="exam-col-subject">' +
            '<col class="exam-col-requirements"><col class="exam-col-stage"><col class="exam-col-action"></colgroup><thead><tr>' +
            '<th>Student</th><th>Enrollment</th><th>Subject</th><th>Requirements</th>' +
            '<th>Stage</th><th>Action</th></tr></thead><tbody>' + tableRows +
            '</tbody></table></div><div class="exam-mobile-list">' + mobileRows + '</div>'
        : '<p class="exam-empty-state">' + esc(emptyMessage) + '</p>';
    $('examHodBulkToolbar').classList.toggle('hidden', role !== 'HOD' && role !== 'ADMIN');
    if (examWorkflowIsMentor && examWorkflowActiveTab === 'summary') {
        const groupsForSummary = examGroupByStudent(examWorkflowRecords);
        const eligible = groupsForSummary.filter(group =>
            group.records.length && group.records.every(record => examBool(record.FacultyForwarded)) &&
            !group.records.every(record => examBool(record.MentorLocked)) &&
            !group.records.every(record => examBool(record.HodForwarded))
        );
        const forwardedCount = examWorkflowRecords.filter(record => examBool(record.FacultyForwarded)).length;
        const hodForwardedCount = examWorkflowRecords.filter(record => examBool(record.MentorLocked)).length;
        $('examSummaryCounts').textContent = forwardedCount + ' of ' + examWorkflowRecords.length +
            ' subjects forwarded by faculty · ' + hodForwardedCount + ' forwarded to HOD · ' +
            eligible.length + ' student form(s) ready';
        $('examBulkMentorForward').disabled = !examWorkflowEnabled || !eligible.length;
        $('examBulkMentorForward').title = eligible.length
            ? 'Forward all eligible student forms to HOD'
            : 'No complete faculty-forwarded forms are ready';
        $('examSummaryList').innerHTML = tableMarkup;
        $('examStudentList').innerHTML = '';
    } else {
        $('examStudentList').innerHTML = tableMarkup;
        $('examSummaryList').innerHTML = '';
    }
    if (role === 'HOD' || role === 'ADMIN') {
        const eligible = examGroupByStudent(examWorkflowRecords).filter(group =>
            group.records.length && group.records.every(record => examBool(record.MentorLocked)) &&
            !group.records.every(record => examBool(record.HodForwarded))
        );
        $('examHodBulkForward').disabled = !examWorkflowEnabled || !eligible.length;
        $('examHodBulkForward').title = eligible.length
            ? 'Approve and forward all mentor-forwarded forms'
            : 'No mentor-forwarded forms are ready';
        $('examHodBulkCount').textContent = eligible.length
            ? eligible.length + ' form(s) ready for final forwarding'
            : 'No forms are awaiting HOD forwarding.';
    }
    if (examWorkflowIsMentor) {
        const standaloneGroups = examFilteredStandaloneGroups();
        const standalonePageCount = Math.max(1,
            Math.ceil(standaloneGroups.length / examWorkflowStandalonePageSize));
        examWorkflowStandalonePage = Math.min(
            Math.max(1, examWorkflowStandalonePage), standalonePageCount);
        const standaloneStart = (examWorkflowStandalonePage - 1) * examWorkflowStandalonePageSize;
        const standalonePage = standaloneGroups.slice(
            standaloneStart, standaloneStart + examWorkflowStandalonePageSize);
        $('examStandalonePaginationSummary').textContent = standaloneGroups.length
            ? 'Showing ' + (standaloneStart + 1) + '–' +
                Math.min(standaloneStart + standalonePage.length, standaloneGroups.length) +
                ' of ' + standaloneGroups.length + ' students · page ' +
                examWorkflowStandalonePage + ' of ' + standalonePageCount
            : '0 students';
        $('examStandalonePagePrev').disabled = examWorkflowStandalonePage <= 1;
        $('examStandalonePageNext').disabled = examWorkflowStandalonePage >= standalonePageCount;
        $('examStandaloneStaff').innerHTML = examRenderStandaloneStaffRequirements(standalonePage);
    } else {
        $('examStandaloneStaff').innerHTML = '';
    }
    examUpdateFacultySaveControls();
}

function examUpdateFacultySaveControls() {
    const actions = $('examFacultySaveActions');
    const saveButton = $('examFacultySaveButton');
    const discardButton = $('examFacultyDiscardButton');
    const role = String(currentUser.role || getUserRole(currentUser)).toUpperCase();
    const visible = role === 'FACULTY' && examWorkflowActiveTab === 'subjects';
    const count = examPendingFacultyChangeCount(examWorkflowPendingChanges);
    actions.classList.toggle('hidden', !visible);
    saveButton.textContent = 'Save Changes (' + count + ')';
    saveButton.disabled = !count || examWorkflowSaveInProgress;
    discardButton.disabled = !count || examWorkflowSaveInProgress;
    $('examFacultyUnsavedCount').textContent = count + ' unsaved change' + (count === 1 ? '' : 's');
}

function examConfirmPendingExamChanges(message) {
    if (!examPendingFacultyChangeCount(examWorkflowPendingChanges)) return true;
    if (!window.confirm(message)) return false;
    examWorkflowPendingChanges = Object.create(null);
    examUpdateFacultySaveControls();
    return true;
}

function examSetStaffTab(tab) {
    const allowed = ['subjects', 'summary', 'standalone'];
    const active = examWorkflowIsMentor && allowed.indexOf(tab) >= 0 ? tab : 'subjects';
    examWorkflowActiveTab = active;
    $('examSubjectsTab').classList.toggle('hidden', !examWorkflowAssignedCodes.length);
    [['subjects', 'examSubjectsTab'], ['summary', 'examSummaryTab'],
        ['standalone', 'examStandaloneTab']].forEach(item => {
        const selected = active === item[0];
        $(item[1]).classList.toggle('is-active', selected);
        $(item[1]).setAttribute('aria-selected', selected ? 'true' : 'false');
    });
    $('examSubjectsPanel').classList.toggle('hidden', active !== 'subjects');
    $('examSummaryPanel').classList.toggle('hidden', active !== 'summary');
    $('examStandalonePanel').classList.toggle('hidden', active !== 'standalone');
    $('examRecordsControls').classList.toggle('hidden', active === 'standalone');
    examUpdateFacultySaveControls();
}

function refreshExamStandaloneList(resetPage) {
    if (resetPage) examWorkflowStandalonePage = 1;
    examRenderStaffRecords();
}

function examRenderSemesterConfig(config, disabled) {
    $('examSemesterToggles').innerHTML = SEMS.map(sem =>
        '<label class="inline-flex items-center gap-2 rounded border border-purple-200 bg-white px-3 py-2 text-sm font-semibold text-purple-900">' +
        '<input type="checkbox" class="exam-semester-switch" role="switch" aria-label="Enable Semester ' + sem +
        '" aria-checked="' + (config[sem] === true ? 'true' : 'false') + '" data-exam-sem-toggle="' + sem + '" ' +
        (config[sem] === true ? 'checked ' : '') + (disabled ? 'disabled ' : '') +
        '> Semester ' + sem + ' <span class="text-xs text-gray-500">' + (config[sem] === true ? 'Enabled' : 'Disabled') +
        '</span></label>'
    ).join('');
}

function examToast(message, variant) {
    if (typeof window.showToast === 'function') {
        window.showToast({ title: variant === 'error' ? 'Exam form update failed' : 'Exam form status',
            badge: variant === 'error' ? 'ERROR' : variant === 'success' ? 'SAVED' : 'INFO',
            message: message, variant: variant || 'info' }, undefined, variant || 'info');
    }
}

function examErrorDetails(error) {
    const details = error && error.details;
    if (!details) return '';
    return typeof details === 'string' ? details : JSON.stringify(details);
}

async function showExamWorkflow(force) {
    const requestId = ++examWorkflowRequestId;
    const role = String(currentUser.role || getUserRole(currentUser)).toUpperCase();
    const pendingOwner = [
        role,
        currentUser.loginId || currentUser.id || currentUser.email || ''
    ].join('|').toUpperCase();
    if (examWorkflowPendingOwner && examWorkflowPendingOwner !== pendingOwner) {
        examWorkflowPendingChanges = Object.create(null);
    }
    examWorkflowPendingOwner = pendingOwner;
    const workflowWasVisible = !$('examWorkflowPanel').classList.contains('hidden');
    if (!workflowWasVisible) examWorkflowActiveTab = 'subjects';
    examUpdateFacultySaveControls();
    hideAllViews();
    $('examWorkflowPanel').classList.remove('hidden');
    const student = role === 'STUDENT';
    const button = student ? $('btnStudentExam') : $('btnExamWorkflow');
    if (button) button.classList.add('active');
    $('viewTitle').innerText = student ? 'Exam Form Status' : 'Exam Form Forward';
    $('examStudentStatus').classList.toggle('hidden', !student);
    $('examStudentList').classList.toggle('hidden', student);
    $('examRecordsControls').classList.toggle('hidden', student);
    $('examRecordFilters').classList.toggle('hidden', role === 'HOD');
    $('examExportActions').classList.toggle('hidden', role === 'HOD');
    $('examHodStudentFilterBar').classList.toggle('hidden', role !== 'HOD');
    $('examWorkflowTabs').classList.add('hidden');
    $('examSubjectsPanel').classList.toggle('hidden', student);
    $('examStandalonePanel').classList.add('hidden');
    $('examSummaryPanel').classList.add('hidden');
    $('examHodBulkToolbar').classList.add('hidden');
    examWorkflowIsMentor = false;
    $('examSemesterConfig').classList.toggle('hidden', !isHodAdmin());
    $('examSemSelect').classList.toggle('hidden', student);
    if (isHodAdmin()) {
        examRenderSemesterConfig(examWorkflowConfig, false);
    }
    $('examStatusSummary').textContent = 'Loading semester status…';
    $('examStudentList').innerHTML = '<p class="exam-status-card text-sm text-gray-500">Loading exam form data…</p>';
    $('examStandaloneStaff').innerHTML = '';
    $('examStudentStatus').innerHTML = '<p class="exam-status-card text-sm text-gray-500">Loading exam form data…</p>';
    const help = $('examWorkflowHelp');
    help.textContent = student
        ? 'Track each subject and the current approval stage of your exam form.'
        : isHodAdmin()
            ? 'Enable semesters, review subject requirements, and forward mentor-locked forms.'
            : 'Review assigned subjects, complete requirements, and forward forms to the mentor.';

    if (student) {
        const details = studentData.details || {};
        const sem = String(details.Sem || details.semester || details.sem || currentUser.semester || '').replace(/\D/g, '');
        if (sem) $('examSemSelect').value = sem;
    } else {
        const select = $('examSemSelect');
        const previous = select.value;
        select.innerHTML = '';
        SEMS.forEach(sem => select.appendChild(new Option('Semester ' + sem, sem)));
        if (previous && SEMS.indexOf(previous) >= 0) select.value = previous;
        else if (!isHodAdmin() && mentorSems.length && SEMS.indexOf(String(mentorSems[0])) >= 0) {
            select.value = String(mentorSems[0]);
        } else if (currentUser.semester && SEMS.indexOf(String(currentUser.semester)) >= 0) {
            select.value = String(currentUser.semester);
        }
    }
    $('loading').classList.remove('hidden');
    try {
        const studentDetails = studentData.details || {};
        const requestedSem = student
            ? String(studentDetails.Sem || studentDetails.semester || studentDetails.sem || currentUser.semester || '1').replace(/\D/g, '')
            : ($('examSemSelect').value || String(currentUser.semester || '1'));
        const response = await apiCall('getExamFormData', {
            sem: requestedSem || '1'
        });
        if (requestId !== examWorkflowRequestId) return;
        const availableMentorSemesters = normalizeListResponse(response && response.mentorSemesters)
            .map(value => String(value).replace(/\D/g, ''))
            .filter(value => SEMS.indexOf(value) >= 0);
        const mentorSemesterUser = String(currentUser.loginId || currentUser.id || currentUser.email || '');
        if (mentorSemesterUser !== examWorkflowMentorSemesterUser) {
            examWorkflowMentorSemesterUser = mentorSemesterUser;
            examWorkflowMentorSemestersResolved = false;
        }
        if (!examWorkflowMentorSemestersResolved) {
            examWorkflowMentorSemestersResolved = true;
            if (role === 'FACULTY' && availableMentorSemesters.length &&
                availableMentorSemesters.indexOf(String(response && response.semester || requestedSem)) < 0) {
                $('examSemSelect').value = availableMentorSemesters[0];
                return showExamWorkflow(true);
            }
        }
        examWorkflowRecords = examUniqueSubjectRecords(normalizeListResponse(response && (
            response.records !== undefined ? response.records : response.students
        ))
            .filter(record => record && typeof record === 'object'
                && !examIsStandaloneSubjectRecord(record)));
        examWorkflowStudents = role === 'HOD'
            ? normalizeListResponse(response && response.students)
                .filter(student => student && typeof student === 'object')
            : [];
        examWorkflowConfig = response && response.config
            && typeof response.config === 'object' && !Array.isArray(response.config)
            ? response.config : {};
        examWorkflowAssignedCodes = normalizeListResponse(response && response.assignedSubjectCodes)
            .map(examCanonicalSubjectCode).filter(Boolean)
            .filter((code, index, list) => list.indexOf(code) === index);
        examWorkflowStandaloneRequirements = normalizeListResponse(response && response.requirements)
            .filter(requirement => requirement && typeof requirement === 'object');
        const sem = String(response && response.semester || $('examSemSelect').value);
        examWorkflowLoadedSemester = sem;
        examWorkflowIsMentor = !student && role === 'FACULTY' && response.isMentor === true;
        const enabled = response && response.enabled === true;
        examWorkflowEnabled = enabled;
        $('examWorkflowTabs').classList.toggle('hidden', !examWorkflowIsMentor);
        $('examSummaryTab').classList.toggle('hidden', !examWorkflowIsMentor);
        $('examStandaloneTab').classList.toggle('hidden', !examWorkflowIsMentor);
        if (student) {
            $('examSubjectsPanel').classList.add('hidden');
            $('examStandalonePanel').classList.add('hidden');
        } else {
            $('examSubjectsPanel').classList.remove('hidden');
            examSetStaffTab(examWorkflowIsMentor
                ? (examWorkflowAssignedCodes.length ? examWorkflowActiveTab : 'summary')
                : 'subjects');
                help.textContent = examWorkflowIsMentor
                    ? 'Review My Subjects, faculty-forwarded forms, and Internship & Project requirements for your mentees.'
                : isHodAdmin()
                    ? 'Enable semesters, review subject requirements, and forward mentor-locked forms.'
                    : 'Review subject requirements and forward assigned forms.';
        }
        $('examStatusSummary').textContent = 'Semester ' + sem + ' · ' +
            (enabled ? 'Enabled' : 'Disabled') + ' · ' + examWorkflowRecords.length + ' subject record(s)';
        if (student) {
            const stage = String(response && response.stage || examStage(examWorkflowRecords));
            const studentSubjects = examUniqueStudentSubjects(examWorkflowRecords);
            const forwardedCount = studentSubjects.filter(record => examBool(record.FacultyForwarded)).length;
            const totalCount = studentSubjects.length;
            $('examStudentStatus').innerHTML = '<section class="exam-overall-card">' +
                '<div class="exam-overall-heading"><div><div class="exam-overall-eyebrow">Overall stage</div>' +
                '<h2 class="exam-overall-stage">' + esc(stage) + '</h2></div>' +
                '<span class="exam-subject-count">' + forwardedCount + ' / ' + totalCount +
                ' Subjects Forwarded</span></div>' + examStudentProgress(stage) +
                '<p class="exam-overall-description">' + (stage === 'Awaiting Faculty'
                    ? 'Follow up with faculty for any subject still marked Pending.'
                    : stage === 'Ready for Mentor'
                        ? 'All faculty have forwarded. Your mentor is reviewing your form.'
                        : stage === 'Forwarded to HOD'
                            ? 'Your mentor has locked the form. It is waiting for HOD forwarding.'
                            : stage === 'Completed' ? 'Your exam form has been forwarded by the HOD.'
                                : 'Your exam form is being processed.') + '</p></section>' +
                (studentSubjects.length ? '<div class="exam-student-subjects">' + studentSubjects.map(record => {
                    const forwarded = examBool(record.FacultyForwarded);
                    const facultyEmail = String(record.FacultyEmail || '').trim();
                    const faculty = facultyEmail
                        ? '<a class="exam-faculty-chip" href="mailto:' + esc(facultyEmail) + '"><i class="fas fa-envelope" aria-hidden="true"></i>' +
                            esc(facultyEmail) + '</a>'
                        : '<span class="exam-faculty-name">' + esc(record.FacultyName || 'Assigned faculty') + '</span>';
                    const missingRequirements = examRequirementItemsForSubject(record)
                        .filter(item => !examBool(record[item[0]]));
                    const pendingReason = !forwarded
                        ? '<p class="exam-pending-requirements"><b>Missing:</b> ' +
                            (missingRequirements.length
                                ? '<span>' + missingRequirements.map(item => esc(item[1])).join(', ') + '</span>'
                                : '<span>None; awaiting faculty forwarding.</span>') + '</p>'
                        : '';
                    return '<article class="exam-status-card' + (forwarded ? ' is-forwarded' : ' is-pending') + '">' +
                        '<div class="exam-subject-card-heading"><div class="exam-subject-title"><span class="exam-subject-code">' +
                        esc(record.SubjectCode || '—') + '</span><span class="exam-subject-name">' +
                        esc(record.SubjectName || '') + '</span></div>' +
                        '<span class="exam-student-status-pill' + (forwarded ? ' is-forwarded' : ' is-pending') + '">' +
                        (forwarded ? 'Forwarded' : 'Pending') + '</span></div>' +
                        '<div class="exam-faculty-contact">' + faculty + '</div>' +
                        '<div class="exam-approval-pills"><span class="exam-mini-pill' +
                        (examBool(record.MentorLocked) ? ' is-done' : ' is-pending') + '"><span>Mentor</span><b>' +
                        (examBool(record.MentorLocked) ? 'Locked' : 'Pending') + '</b></span>' +
                        '<span class="exam-mini-pill' + (examBool(record.HodForwarded) ? ' is-done' : ' is-pending') +
                        '"><span>HOD</span><b>' + (examBool(record.HodForwarded) ? 'Forwarded' : 'Pending') +
                        '</b></span></div>' + pendingReason + '</article>';
                }).join('') + '</div>' : '<p class="exam-no-subjects">No exam subjects are currently listed for your semester.</p>');
            $('examStudentStatus').insertAdjacentHTML('beforeend',
                examRenderStandaloneStudentRequirements());
        } else {
            examRenderSemesterConfig(examWorkflowConfig, false);
            examPopulateSubjectFilter();
            examRenderStaffRecords();
        }
    } catch (error) {
        if (requestId !== examWorkflowRequestId) return;
        if (error.authRequired || error.code === 'AUTH_REQUIRED' || error.code === 'SESSION_EXPIRED') {
            showSessionExpiredScreen('Session expired — please log in again.');
            return;
        }
        const target = student ? $('examStudentStatus') : $('examStudentList');
        const displayedError = String(error.serverError || error.message || 'Exam form data request failed.');
        const details = examErrorDetails(error);
        const backendStack = String(error.backendStack || '').slice(0, 1800);
        const missingBackendDiagnostic = error.code === 'BACKEND_REQUEST_FAILED' && !details;
        const endpointUrl = String(error.url || APP_SCRIPT_URL);
        const diagnostic = [
            'Action: ' + String(error.action || 'getExamFormData'),
            error.code ? 'Code: ' + String(error.code) : '',
            error.httpStatus === undefined ? '' : 'HTTP status: ' + error.httpStatus,
            error.backendStatus ? 'Backend status: ' + error.backendStatus : '',
            details ? 'Details: ' + details : '',
            backendStack ? 'Server stack: ' + backendStack : ''
        ].filter(Boolean).join('\n');
        target.innerHTML = '<div class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">' +
            'Could not load exam form data: ' + esc(displayedError) +
            (missingBackendDiagnostic
                ? '<p class="mt-2">The backend did not provide diagnostic details. This page is calling <code class="break-all">' +
                    esc(endpointUrl) + '</code>. Verify this is the current Apps Script Web App deployment, deploy a new version if needed, and retry.</p>'
                : '') +
            (diagnostic ? '<pre class="mt-2 whitespace-pre-wrap break-words text-xs">' + esc(diagnostic) + '</pre>' : '') +
            ' <button type="button" class="ml-2 underline font-bold" onclick="showExamWorkflow(true)">Retry</button></div>';
        console.error('Exam form data load failed.', {
            action: error.action || 'getExamFormData',
            endpointUrl: endpointUrl,
            url: endpointUrl,
            tokenPresent: error.tokenPresent,
            sessionTokenPresent: error.sessionTokenPresent,
            authTokenPresent: error.authTokenPresent,
            token: error.maskedToken || '(not available)',
            sessionToken: error.maskedSessionToken || '(not available)',
            authToken: error.maskedAuthToken || '(not available)',
            httpStatus: error.httpStatus,
            backendStatus: error.backendStatus,
            message: displayedError,
            details: error.details,
            stack: error.backendStack || error.stack,
            raw: error.rawText || error.responseText
        });
    } finally {
        if (requestId === examWorkflowRequestId) $('loading').classList.add('hidden');
    }
}

async function saveExamChange(action, payload, button) {
    const requestId = examWorkflowRequestId;
    const semester = String(payload.sem || payload.semester || '');
    if (button) button.disabled = true;
    examToast('Saving to Google Sheets…', 'info');
    try {
        const response = await apiCall(action, payload);
        assertMutationSucceeded(response);
        if (requestId !== examWorkflowRequestId || semester !== String($('examSemSelect').value)) return;
        examToast('Saved to Google Sheets.', 'success');
        await showExamWorkflow(true);
    } catch (error) {
        if (requestId !== examWorkflowRequestId || semester !== String($('examSemSelect').value)) return;
        examToast(error.message, 'error');
        if (button) button.disabled = false;
        await showExamWorkflow(true);
        showError('Could not save exam form status (' + action + ', semester ' + semester + '): ' + error.message);
    }
}

async function saveExamFacultyChanges() {
    if (examWorkflowSaveInProgress) return;
    const updates = examPendingFacultyUpdates(examWorkflowPendingChanges);
    if (!updates.length) return;
    const requestId = examWorkflowRequestId;
    const semester = String($('examSemSelect').value || '');
    examWorkflowSaveInProgress = true;
    examUpdateFacultySaveControls();
    examToast('Saving changes...', 'info');
    try {
        const response = await apiCall('updateExamFormForward', {
            sem: semester,
            updates: updates
        });
        assertMutationSucceeded(response);
        if (requestId !== examWorkflowRequestId || semester !== String($('examSemSelect').value)) return;
        examWorkflowPendingChanges = Object.create(null);
        examToast('Saved to Google Sheets.', 'success');
        await showExamWorkflow(true);
    } catch (error) {
        if (requestId !== examWorkflowRequestId || semester !== String($('examSemSelect').value)) return;
        examToast(error.message, 'error');
        showError('Could not save exam form changes (semester ' + semester + '): ' + error.message);
    } finally {
        examWorkflowSaveInProgress = false;
        examUpdateFacultySaveControls();
    }
}

function downloadExamCsv(scope) {
    const rows = scope === 'all' ? examWorkflowRecords.slice() : examFilteredRecords();
    const fields = ['Semester', 'EnrollmentNo', 'StudentName', 'SubjectCode', 'SubjectName', 'AssignmentDone',
        'QuizDone', 'PracticalDone', 'FacultyForwarded', 'FacultyBy', 'MentorLocked', 'MentorBy',
        'HodForwarded', 'HodBy', 'CurrentStage'];
    const quote = value => '"' + String(value == null ? '' : value).replace(/"/g, '""') + '"';
    const stageByEnrollment = Object.create(null);
    examGroupByStudent(examWorkflowRecords).forEach(group => {
        stageByEnrollment[group.enrollment] = group.stage;
    });
    const csv = [fields.map(quote).join(',')].concat(rows.map(row => {
        const stage = stageByEnrollment[String(row.EnrollmentNo || '').trim()] || 'Awaiting Faculty';
        const values = Object.assign({}, row, { CurrentStage: stage });
        return fields.map(field => quote(values[field])).join(',');
    })).join('\r\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'exam-form-forward-semester-' + $('examSemSelect').value +
        (scope === 'all' ? '-full' : '-filtered') + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    examToast('CSV download started.', 'success');
}

let registrarForwardedRows = [];
let registrarForwardedLoaded = false;

function renderRegistrarForwardedForms() {
    const query = String($('registrarSearch').value || '').trim().toLowerCase();
    const semester = String($('registrarSemester').value || '');
    const rows = registrarForwardedRows.filter(row =>
        (!semester || String(row.Semester || '') === semester) &&
        (!query || [row.EnrollmentNumber, row.StudentName]
            .some(value => String(value || '').toLowerCase().indexOf(query) >= 0))
    );
    $('registrarCount').textContent = rows.length + (rows.length === 1 ? ' forwarded form' : ' forwarded forms');
    $('registrarRows').innerHTML = rows.length
        ? rows.map(row => '<tr>' +
            '<td>' + esc(row.EnrollmentNumber) + '</td>' +
            '<td>' + esc(row.StudentName) + '</td>' +
            '<td>Semester ' + esc(row.Semester) + '</td>' +
            '<td>' + esc(row.Branch || '—') + '</td>' +
            '<td>' + esc(row.SubjectsForwarded) + '</td>' +
            '<td><span class="registrar-status">' + esc(row.Status) + '</span></td>' +
            '</tr>').join('')
        : '<tr><td class="registrar-empty" colspan="6">No HOD-forwarded exam forms match these filters.</td></tr>';
}

async function showRegistrarForwardedForms(force) {
    if (String(currentUser.role || getUserRole(currentUser)).toUpperCase() !== 'REGISTRAR') {
        throw new Error('Registrar access is required to view forwarded exam forms.');
    }
    hideAllViews();
    $('btnRegistrarForms').classList.add('active');
    $('viewTitle').textContent = 'Forwarded Exam Forms';
    $('registrarPanel').classList.remove('hidden');
    if (registrarForwardedLoaded && force !== true) {
        renderRegistrarForwardedForms();
        return;
    }
    $('registrarMessage').textContent = 'Loading forwarded forms…';
    $('registrarRows').innerHTML = '';
    try {
        const response = await apiCall('getRegistrarForwardedForms', {});
        registrarForwardedRows = normalizeListResponse(response && response.records)
            .filter(row => row && typeof row === 'object');
        registrarForwardedLoaded = true;
        const selectedSemester = $('registrarSemester').value;
        const semesters = registrarForwardedRows.map(row => String(row.Semester || ''))
            .filter(Boolean)
            .filter((value, index, list) => list.indexOf(value) === index)
            .sort((a, b) => Number(a) - Number(b));
        $('registrarSemester').innerHTML = '<option value="">All semesters</option>' +
            semesters.map(value => '<option value="' + esc(value) + '">Semester ' + esc(value) + '</option>').join('');
        $('registrarSemester').value = semesters.indexOf(selectedSemester) >= 0 ? selectedSemester : '';
        $('registrarMessage').textContent = '';
        renderRegistrarForwardedForms();
    } catch (error) {
        $('registrarMessage').textContent = 'Could not load forwarded exam forms: ' +
            (error.serverError || error.message || 'Unknown backend error.');
        $('registrarRows').innerHTML =
            '<tr><td class="registrar-empty" colspan="6">Forwarded forms could not be loaded.</td></tr>';
        throw error;
    }
}

function downloadRegistrarCsv() {
    const query = String($('registrarSearch').value || '').trim().toLowerCase();
    const semester = String($('registrarSemester').value || '');
    const rows = registrarForwardedRows.filter(row =>
        (!semester || String(row.Semester || '') === semester) &&
        (!query || [row.EnrollmentNumber, row.StudentName]
            .some(value => String(value || '').toLowerCase().indexOf(query) >= 0))
    );
    const fields = [
        ['Enrollment Number', 'EnrollmentNumber'],
        ['Student Name', 'StudentName'],
        ['Semester', 'Semester'],
        ['Branch', 'Branch'],
        ['Subjects Forwarded', 'SubjectsForwarded'],
        ['Status', 'Status']
    ];
    const quote = value => '"' + String(value == null ? '' : value).replace(/"/g, '""') + '"';
    const csv = [fields.map(field => quote(field[0])).join(',')].concat(
        rows.map(row => fields.map(field => quote(row[field[1]])).join(','))
    ).join('\r\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'registrar-forwarded-exam-forms.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

$('registrarSearch').addEventListener('input', renderRegistrarForwardedForms);
$('registrarSemester').addEventListener('change', renderRegistrarForwardedForms);

$('examSemSelect').addEventListener('change', () => {
    if (examWorkflowSaveInProgress) {
        $('examSemSelect').value = examWorkflowLoadedSemester;
        return;
    }
    if (!examConfirmPendingExamChanges('Discard unsaved Exam Form Forward changes and switch semester?')) {
        $('examSemSelect').value = examWorkflowLoadedSemester;
        return;
    }
    examWorkflowPage = 1;
    examWorkflowStandalonePage = 1;
    showExamWorkflow(true);
});
$('examRefreshButton').addEventListener('click', () => {
    if (examWorkflowSaveInProgress ||
        !examConfirmPendingExamChanges('Discard unsaved Exam Form Forward changes and refresh?')) return;
    showExamWorkflow(true);
});
function refreshExamRecordList(resetPage) {
    if (resetPage) examWorkflowPage = 1;
    examRenderStaffRecords();
}
$('examRecordSearch').addEventListener('input', () => refreshExamRecordList(true));
$('examSubjectFilter').addEventListener('change', () => refreshExamRecordList(true));
$('examStageFilter').addEventListener('change', () => refreshExamRecordList(true));
$('examHodStudentFilter').addEventListener('change', () => refreshExamRecordList(true));
$('examHodActivityFilter').addEventListener('change', () => refreshExamRecordList(true));
$('examPageSize').addEventListener('change', () => {
    examWorkflowPageSize = Number($('examPageSize').value) === 50 ? 50 : 25;
    refreshExamRecordList(true);
});
$('examPagePrev').addEventListener('click', () => {
    if (examWorkflowPage > 1) {
        examWorkflowPage -= 1;
        refreshExamRecordList(false);
    }
});
$('examPageNext').addEventListener('click', () => {
    examWorkflowPage += 1;
    refreshExamRecordList(false);
});
$('examWorkflowTabs').addEventListener('click', event => {
    const button = event.target.closest('[data-exam-tab]');
    if (!button || !examWorkflowIsMentor) return;
    if (examWorkflowSaveInProgress) return;
    if (button.dataset.examTab !== examWorkflowActiveTab &&
        !examConfirmPendingExamChanges('Discard unsaved Exam Form Forward changes and switch tabs?')) return;
    examSetStaffTab(button.dataset.examTab);
    examPopulateSubjectFilter();
    examRenderStaffRecords();
    examRenderStaffRecords();
});
$('examStandaloneSearch').addEventListener('input', () => refreshExamStandaloneList(true));
$('examStandalonePageSize').addEventListener('change', () => {
    examWorkflowStandalonePageSize = Number($('examStandalonePageSize').value) === 50 ? 50 : 25;
    refreshExamStandaloneList(true);
});
$('examStandalonePagePrev').addEventListener('click', () => {
    if (examWorkflowStandalonePage > 1) {
        examWorkflowStandalonePage -= 1;
        refreshExamStandaloneList(false);
    }
});
$('examStandalonePageNext').addEventListener('click', () => {
    examWorkflowStandalonePage += 1;
    refreshExamStandaloneList(false);
});
$('examStudentList').addEventListener('change', event => {
    const input = event.target.closest('[data-exam-field]');
    if (!input) return;
    if (input.type === 'checkbox') {
        const toggle = input.closest('.exam-inline-check');
        if (toggle) toggle.classList.toggle('is-complete', input.checked);
    }
    const role = String(currentUser.role || getUserRole(currentUser)).toUpperCase();
    if (role === 'FACULTY' && examWorkflowActiveTab === 'subjects') {
        examSetPendingFacultyChange(
            examWorkflowPendingChanges,
            examWorkflowRecords,
            input.dataset.examEnrollment,
            input.dataset.examCode,
            input.dataset.examField,
            input.checked
        );
        const row = input.closest('[data-exam-row-key]');
        if (row) row.classList.toggle('is-dirty', Boolean(
            examWorkflowPendingChanges[row.dataset.examRowKey]
        ));
        examUpdateFacultySaveControls();
        return;
    }
    return saveExamChange('updateExamFormForward', {
        sem: $('examSemSelect').value,
        enrollment: input.dataset.examEnrollment,
        subjectCode: input.dataset.examCode,
        field: input.dataset.examField,
        value: input.type === 'checkbox' ? input.checked : input.value.trim()
    });
    $('examFacultySaveButton').addEventListener('click', saveExamFacultyChanges);
    $('examFacultyDiscardButton').addEventListener('click', () => {
        if (examWorkflowSaveInProgress) return;
        examWorkflowPendingChanges = Object.create(null);
        examUpdateFacultySaveControls();
        examRenderStaffRecords();
    });
});
$('examStandaloneStaff').addEventListener('change', event => {
    const input = event.target.closest('[data-exam-standalone]');
    if (!input) return;
    const toggle = input.closest('.exam-standalone-toggle');
    if (toggle) toggle.classList.toggle('is-complete', input.checked);
    return saveExamChange('updateExamFormRequirement', {
        sem: $('examSemSelect').value,
        enrollment: input.dataset.examEnrollment,
        requirement: input.dataset.examRequirement,
        value: input.checked
    });
});
$('examStudentList').addEventListener('click', event => {
    const button = event.target.closest('.exam-form-action');
    if (!button) return;
    event.preventDefault();
    const action = button.dataset.action === 'hod' ? 'forwardByHod' : 'forwardByMentor';
    saveExamChange(action, {
        sem: $('examSemSelect').value,
        enrollment: button.dataset.enrollment
    }, button);
});
$('examSummaryList').addEventListener('click', event => {
    const button = event.target.closest('.exam-form-action');
    if (!button) return;
    event.preventDefault();
    saveExamChange('forwardByMentor', {
        sem: $('examSemSelect').value,
        enrollment: button.dataset.enrollment
    }, button);
});
$('examBulkMentorForward').addEventListener('click', event => {
    const groups = examGroupByStudent(examWorkflowRecords).filter(group =>
        group.records.length && group.records.every(record => examBool(record.FacultyForwarded)) &&
        !group.records.every(record => examBool(record.MentorLocked)) &&
        !group.records.every(record => examBool(record.HodForwarded))
    );
    if (!groups.length) return;
    saveExamChange('bulkForwardByMentor', {
        sem: $('examSemSelect').value,
        enrollments: groups.map(group => group.enrollment)
    }, event.currentTarget);
});
$('examHodBulkForward').addEventListener('click', event => {
    const groups = examGroupByStudent(examWorkflowRecords).filter(group =>
        group.records.length && group.records.every(record => examBool(record.MentorLocked)) &&
        !group.records.every(record => examBool(record.HodForwarded))
    );
    if (!groups.length) return;
    saveExamChange('bulkForwardByHod', {
        sem: $('examSemSelect').value,
        enrollments: groups.map(group => group.enrollment)
    }, event.currentTarget);
});
$('examSemesterToggles').addEventListener('change', event => {
    const input = event.target.closest('[data-exam-sem-toggle]');
    if (!input) return;
    input.setAttribute('aria-checked', input.checked ? 'true' : 'false');
    saveExamChange('saveExamFormConfig', { sem: input.dataset.examSemToggle, enabled: input.checked }, input);
});

const examWorkflowHideViews = hideAllViews;
hideAllViews = function () {
    examWorkflowHideViews();
    $('examWorkflowPanel').classList.add('hidden');
};
const examWorkflowApplyBoot = applyBoot;
applyBoot = function (boot, role) {
    examWorkflowApplyBoot(boot, role);
    role = getUserRole({ role: role }, boot) || getUserRole(currentUser, boot);
    const student = role === 'STUDENT';
    $('btnStudentExam').classList.toggle('hidden', !student);
    $('btnExamWorkflow').classList.toggle('hidden', student || !['FACULTY', 'HOD', 'ADMIN'].includes(role));
    $('certificatesNav').classList.toggle('hidden', !['FACULTY', 'MENTOR', 'HOD', 'ADMIN'].includes(role));
};
window.showExamWorkflow = showExamWorkflow;
window.downloadExamCsv = downloadExamCsv;
window.showRegistrarForwardedForms = showRegistrarForwardedForms;
window.downloadRegistrarCsv = downloadRegistrarCsv;
trackPortalNavigation('showExamWorkflow', () => ({ screen: 'dashboard', view: 'exam-form' }));
