(function () {
    const embeddedCertificateUiCss = '__JNCT_CERTIFICATE_UI_CSS__';
    const certificateUiCssIsBundled = false;

    function certificateEscape(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function certificateDate(value) {
        const text = String(value || '').trim();
        const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (match) return match[2] + '/' + match[3] + '/' + match[1];
        const parsed = new Date(text);
        return text && !isNaN(parsed.getTime()) ? parsed.toLocaleDateString() : text;
    }

    function achievementLogo(className, src, alt, fallback) {
        const variantWrap = className === 'achievement-logo' ? '' : ' ' + className + '-wrap';
        return '<span class="achievement-logo-wrap' + variantWrap + '">' +
            '<img class="' + className + '" src="' + src + '" alt="' + certificateEscape(alt) +
            (alt ? '' : '" aria-hidden="true') +
            '" onerror="this.hidden=true;this.nextElementSibling.hidden=false">' +
            '<span class="achievement-logo-fallback" hidden>' + certificateEscape(fallback) + '</span>' +
        '</span>';
    }

    function achievementMarkup(data, preview) {
        const certificate = data || {};
        const isCourseCompletion = certificate.Template === 'course-completion';
        const department = certificate.Department || 'CSE - AI & Data Science';
        const semester = certificate.Semester ? 'Semester ' + certificate.Semester : '';
        const departmentSemester = [department, semester].filter(Boolean).join(' · ');
        const primaryLead = isCourseCompletion
            ? 'This certificate is proudly presented to'
            : 'This certificate is proudly awarded to';
        const primaryLine = '<div class="achievement-detail-row achievement-detail-row-primary">' +
            '<span class="achievement-row-label">' + primaryLead + '</span>' +
            '<span class="achievement-underline achievement-field-name">' +
                certificateEscape(certificate.StudentName || 'Student Name') + '</span>' +
            '<span class="achievement-row-label">from</span>' +
            '<span class="achievement-underline achievement-field-department">' +
                certificateEscape(departmentSemester || 'Department / Semester') + '</span>' +
            '</div>';
        const awardLine = isCourseCompletion
            ? '<span class="achievement-row-label">for successfully completing the 8-week online course in</span>' +
                '<span class="achievement-underline achievement-field-event">' +
                    certificateEscape(certificate.EventName || 'Course Title') + '</span>' +
                '<span class="achievement-row-label">on date</span>' +
                '<span class="achievement-underline achievement-field-date">' +
                    certificateEscape(certificateDate(certificate.EventDate) || 'Completion Date') + '</span>'
            : '<span class="achievement-row-label">for securing</span>' +
                '<span class="achievement-underline achievement-field-rank">' +
                    certificateEscape(certificate.Rank || 'Rank') + '</span>' +
                '<span class="achievement-row-label">rank at</span>' +
                '<span class="achievement-underline achievement-field-event">' +
                    certificateEscape(certificate.EventName || 'Event Name') + '</span>' +
                '<span class="achievement-row-label">on date</span>' +
                '<span class="achievement-underline achievement-field-date">' +
                    certificateEscape(certificateDate(certificate.EventDate) || 'Event Date') + '</span>';
        const enrollmentNumber = certificate.EnrollmentNo || '—';
        const enrollmentMarkup =
            '<p class="achievement-copy achievement-enrollment">' +
                '<span class="achievement-enrollment-label">Enrollment No.:</span>' +
                '<span class="achievement-enrollment-value">' +
                    certificateEscape(enrollmentNumber) + '</span></p>';
        const achievementMessage = isCourseCompletion
            ? 'Your dedication and consistent effort throughout the course are recognized with this certificate.'
            : 'Your outstanding performance, creativity and innovative thinking have set a benchmark of excellence.<br>' +
                'We wish you continued success in your future endeavors.';
        return '<article class="achievement-paper' + (preview ? ' is-preview' : '') + '">' +
            '<div class="achievement-inner-border"></div>' +
            '<span class="achievement-corner top-left" aria-hidden="true">❧</span>' +
            '<span class="achievement-corner top-right" aria-hidden="true">❧</span>' +
            '<span class="achievement-corner bottom-left" aria-hidden="true">❧</span>' +
            '<span class="achievement-corner bottom-right" aria-hidden="true">❧</span>' +
            '<span class="achievement-center-accent top" aria-hidden="true">✦</span>' +
            '<span class="achievement-center-accent bottom" aria-hidden="true">✦</span>' +
            '<span class="achievement-center-accent side left" aria-hidden="true">✦</span>' +
            '<span class="achievement-center-accent side right" aria-hidden="true">✦</span>' +
            '<div class="achievement-watermark" aria-hidden="true"></div>' +
            '<header class="achievement-header">' +
                achievementLogo('achievement-logo', 'assets/jnct-banner-logo.webp',
                    'Jai Narain College of Technology', 'Jai Narain College of Technology') +
                '<div class="achievement-header-right">' +
                    achievementLogo('achievement-aictc-logo', 'assets/AICTC.webp',
                        'AICTC logo', 'AICTC') +
                    achievementLogo('achievement-nba-logo', 'assets/NBA.png',
                        '', '') +
                '</div>' +
            '</header>' +
            '<div class="achievement-content">' +
                '<h1 class="achievement-institution">Jai Narain College of Technology, Bhopal</h1>' +
                '<p class="achievement-department">Department of CSE-AI &amp; Data Science</p>' +
                '<h2 class="achievement-title">Certificate</h2>' +
                '<p class="achievement-subtitle">OF ACHIEVEMENT</p>' +
                primaryLine +
                enrollmentMarkup +
                '<div class="achievement-detail-row' +
                    (isCourseCompletion
                        ? ' achievement-detail-row-course-completion'
                        : ' achievement-detail-row-award') + '">' +
                    awardLine + '</div>' +
                '<p class="achievement-copy">organized by The Department of CSE-AI &amp; Data Science,<br>' +
                    'Jai Narain College of Technology, Bhopal.</p>' +
                '<p class="achievement-message">' + achievementMessage + '</p>' +
            '</div>' +
            '<footer class="achievement-signatures">' +
                '<div><span></span><strong>Event Coordinator</strong></div>' +
                '<div><span></span><strong>Head of Department</strong></div>' +
                '<div><span></span><strong>Principal JNCT</strong></div>' +
            '</footer>' +
            (certificate.CertificateID
                ? '<p class="achievement-certificate-id">Certificate ID: ' +
                    certificateEscape(certificate.CertificateID) + '</p>' : '') +
        '</article>';
    }

    function renderAchievementCertificatePreview(container, data) {
        if (!container) return;
        container.classList.add('cert-ui-frame');
        container.innerHTML = '<div class="ach-cert-preview"><div class="achievement-preview-fit">' +
            achievementMarkup(data, true) + '</div></div>';
    }

    function certificatePrintStyles() {
        if (certificateUiCssIsBundled) return embeddedCertificateUiCss;

        const bundledStyle = document.querySelector('style[data-bundle-source="css/certificate-ui.css"]');
        if (bundledStyle) return bundledStyle.textContent || '';

        const stylesheet = Array.prototype.find.call(document.styleSheets, sheet =>
            sheet.href && /\/certificate-ui\.css(?:[?#]|$)/.test(sheet.href)
        );
        if (!stylesheet) return '';
        try {
            return Array.prototype.map.call(stylesheet.cssRules, rule => rule.cssText).join('\n');
        } catch (error) {
            throw new Error('Certificate print styles could not be read: ' + error.message);
        }
    }

    function openCertificatePrintWindow(data) {
        const popup = window.open('', '_blank');
        if (!popup) {
            if (typeof showError === 'function') showError('Allow pop-ups to view or print your certificate.');
            return;
        }
        let certificateStyles;
        try {
            certificateStyles = certificatePrintStyles();
        } catch (error) {
            popup.close();
            if (typeof showError === 'function') showError(error.message);
            return;
        }
        if (!certificateStyles) {
            popup.close();
            if (typeof showError === 'function') {
                showError('Certificate print styles are unavailable. Rebuild and reload the Google Sites embed.');
            }
            return;
        }
        certificateStyles = certificateStyles.replace(/<\/style/gi, '<\\/style');
        const markup = '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
            '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
            '<title>Certificate of Achievement</title><style>' + certificateStyles + '</style><style>' +
            'html,body{box-sizing:border-box;width:100%;min-width:0;min-height:100%;margin:0;overflow-x:hidden;background:#f1eee6}' +
            'html,body,.achievement-paper{-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
            '.cert-toolbar{position:sticky;top:0;z-index:20;display:flex;flex-wrap:wrap;align-items:center;' +
            'justify-content:center;gap:8px;width:100%;box-sizing:border-box;padding:10px 12px;' +
            'border-bottom:1px solid #d6d0c2;background:rgba(255,253,246,.97);box-shadow:0 4px 14px rgba(48,38,18,.12)}' +
            '.cert-toolbar button{flex:0 1 auto;min-width:120px;min-height:42px;padding:9px 14px;' +
            'border:1px solid #8e6d24;border-radius:8px;background:#8e6d24;color:#fff;' +
            'font:700 14px Arial,sans-serif;cursor:pointer}' +
            '.cert-toolbar .cert-download{border-color:#b08a2e;background:#fffdf6;color:#604812}' +
            '.cert-toolbar .cert-close{border-color:#9ca3af;background:#fff;color:#1f2937}' +
            '.cert-ui-frame.achievement-print-shell{box-sizing:border-box;width:100%;max-width:100%;min-height:100vh;' +
            'overflow-x:auto;overflow-y:auto;padding:12px;display:flex;flex-direction:column;align-items:center;' +
            'justify-content:flex-start;gap:12px}' +
            '.cert-ui-frame .achievement-print-fit{position:relative;box-sizing:border-box;flex:0 0 auto;' +
            'max-width:100%;overflow:visible}' +
            '.cert-ui-frame .achievement-print-fit .achievement-paper{position:absolute;top:0;left:0;' +
            'width:297mm;height:210mm;max-width:none;max-height:none;box-sizing:border-box;overflow:hidden;' +
            'transform-origin:top left}' +
            '.cert-ui-frame .achievement-detail-row-award:not(.achievement-detail-row-course-completion){display:grid;grid-template-columns:max-content max-content max-content minmax(0,1fr) max-content max-content;column-gap:10px;row-gap:0}' +
            '.cert-ui-frame .achievement-watermark{width:104mm;height:104mm}' +
            '@media(max-width:600px){.cert-toolbar{gap:7px;padding:8px}' +
            '.cert-toolbar button{flex:1 1 135px;min-width:0;padding:9px 8px}' +
            '.cert-ui-frame.achievement-print-shell{padding:8px;gap:8px}' +
            '.cert-ui-frame .achievement-print-fit{max-width:100%;overflow:visible}}' +
            '@page{size:A4 landscape;margin:0}' +
            '@media print{html,body{width:297mm;height:210mm;min-height:0;' +
            'overflow:hidden;background:#fff}.cert-toolbar{display:none!important}' +
            '.cert-ui-frame.achievement-print-shell{width:297mm;height:210mm;min-height:0;max-width:none;' +
            'overflow:hidden;padding:0;display:block}' +
            '.cert-ui-frame .achievement-print-fit{width:297mm!important;height:210mm!important;max-width:none!important;' +
            'overflow:visible!important}.cert-ui-frame .achievement-print-fit .achievement-paper{' +
            'position:relative;top:auto;left:auto;width:297mm;height:210mm;max-width:none!important;' +
            'max-height:none!important;transform:none!important;box-shadow:none}}' +
            '</style></head><body>' +
            '<div class="cert-toolbar" role="toolbar" aria-label="Certificate actions">' +
            '<button type="button" onclick="window.print()">Print / Save PDF</button>' +
            '<button type="button" class="cert-download" onclick="downloadCertificateHtml()">Download HTML</button>' +
            '<button type="button" class="cert-close" onclick="window.close()">Close</button></div>' +
            '<main class="achievement-print-shell cert-ui-frame ach-cert-print-shell">' +
            '<div class="achievement-print-fit">' + achievementMarkup(data, false) + '</div>' +
            '</main><script>function downloadCertificateHtml(){' +
            'var html="<!doctype html>\\n"+document.documentElement.outerHTML;' +
            'var blob=new Blob([html],{type:"text/html;charset=utf-8"});' +
            'var url=URL.createObjectURL(blob);var link=document.createElement("a");' +
            'link.href=url;link.download="certificate-of-achievement.html";' +
            'document.body.appendChild(link);link.click();link.remove();' +
            'window.setTimeout(function(){URL.revokeObjectURL(url);},60000);' +
            '}</script></body></html>';
        if (typeof Blob !== 'function' || !window.URL ||
            typeof window.URL.createObjectURL !== 'function') {
            popup.close();
            if (typeof showError === 'function') {
                showError('This browser cannot open the certificate preview. Reopen it in a browser with Blob URL support.');
            }
            return;
        }
        const fitCertificateToWindow = () => {
            const fit = popup.document.querySelector('.achievement-print-fit');
            const paper = popup.document.querySelector('.achievement-paper');
            const toolbar = popup.document.querySelector('.cert-toolbar');
            const shell = popup.document.querySelector('.achievement-print-shell');
            if (!fit || !paper || !toolbar || !shell || !paper.offsetWidth || !paper.offsetHeight) return;
            const viewport = popup.visualViewport;
            const documentElement = popup.document.documentElement;
            const viewportWidth = viewport && viewport.width || documentElement.clientWidth || popup.innerWidth;
            const viewportHeight = viewport && viewport.height || documentElement.clientHeight || popup.innerHeight;
            const availableWidth = Math.max(0, Math.min(viewportWidth, shell.clientWidth) - 24);
            const availableHeight = Math.max(0, viewportHeight - toolbar.offsetHeight - 36);
            const scale = Math.max(0, Math.min(
                1,
                availableWidth / paper.offsetWidth,
                availableHeight / paper.offsetHeight
            ));
            fit.style.width = paper.offsetWidth * scale + 'px';
            fit.style.height = paper.offsetHeight * scale + 'px';
            fit.style.maxWidth = '100%';
            paper.style.transformOrigin = 'top left';
            paper.style.transform = 'scale(' + scale + ')';
        };
        popup.addEventListener('load', fitCertificateToWindow);
        popup.addEventListener('resize', fitCertificateToWindow);
        if (popup.visualViewport) {
            popup.visualViewport.addEventListener('resize', fitCertificateToWindow);
        }
        let popupUrl;
        try {
            popupUrl = window.URL.createObjectURL(new Blob([markup], { type: 'text/html;charset=utf-8' }));
        } catch (error) {
            popup.close();
            if (typeof showError === 'function') {
                showError('Certificate preview could not be prepared: ' + error.message);
            }
            return;
        }
        popup.location.replace(popupUrl);
        const cleanupUrlWhenClosed = window.setInterval(() => {
            if (!popup.closed) return;
            window.clearInterval(cleanupUrlWhenClosed);
            window.URL.revokeObjectURL(popupUrl);
        }, 1000);
        fitCertificateToWindow();
        popup.focus();
    }

    let records = [];
    let certificateAccess = { certAccess: false, assignedEvent: '' };
    let studentLookup = null;
    let lookupTimer = 0;
    let lookupRequest = 0;
    let semesterManuallySelected = false;
    let previewResizeObserver = null;

    function actorRole() {
        return String(currentUser.role || getUserRole(currentUser)).trim().toUpperCase();
    }

    function isFacultyCertificateRole(role) {
        return role === 'FACULTY' || role === 'MENTOR';
    }

    function applyCertificateAccess(access) {
        const role = actorRole();
        const isFaculty = isFacultyCertificateRole(role);
        const assignedEvent = String(access && access.assignedEvent || '').trim();
        const wasAssignedEvent = certificateAccess.assignedEvent;
        const certAccess = !isFaculty || Boolean(access && access.certAccess === true);
        certificateAccess = {
            certAccess: certAccess,
            assignedEvent: isFaculty ? assignedEvent : ''
        };

        const workspace = $('certificateIssuerWorkspace');
        const lockedState = $('certificateLockedState');
        const eventInput = $('certificateEventName');
        const assignedHint = $('certificateAssignedEventHint');
        if (isFaculty && !certAccess) {
            lockedState.textContent = 'Locked — Request access from HOD/Admin.';
        }
        workspace.classList.toggle('hidden', isFaculty && !certAccess);
        lockedState.classList.toggle('hidden', !isFaculty || certAccess);
        eventInput.readOnly = isFaculty && certAccess && Boolean(assignedEvent);
        assignedHint.classList.toggle('hidden', !isFaculty || !certAccess || !assignedEvent);
        if (isFaculty && assignedEvent) {
            eventInput.value = assignedEvent;
        } else if (isFaculty && wasAssignedEvent && eventInput.value.trim() === wasAssignedEvent) {
            eventInput.value = '';
        }
        updatePreview();
    }

    function dateLabel(value) {
        return certificateDate(value);
    }

    function previewData() {
        return {
            StudentName: studentLookup && studentLookup.StudentName || '',
            EnrollmentNo: studentLookup && studentLookup.EnrollmentNo
                || $('certificateEnrollment').value.trim(),
            Semester: $('certificateSemester').value,
            Department: studentLookup && studentLookup.Department || '',
            Category: $('certificateCategory').value,
            Rank: $('certificateRank').value.trim(),
            EventName: $('certificateEventName').value.trim(),
            EventDate: $('certificateEventDate').value
        };
    }

    function updatePreview() {
        renderAchievementCertificatePreview($('certificatePreview'), previewData());
        fitCertificatePreview();
    }

    function fitCertificatePreview() {
        const frame = $('certificatePreview');
        const paper = frame.querySelector('.achievement-paper.is-preview');
        if (!paper) return;
        const availableWidth = frame.clientWidth;
        const availableHeight = frame.clientHeight;
        if (availableWidth <= 0 || availableHeight <= 0) return;
        const scale = Math.min(
            1,
            availableWidth / paper.offsetWidth,
            availableHeight / paper.offsetHeight
        );
        paper.style.transform = 'scale(' + scale + ')';
    }

    function renderIssuedRows() {
        const rows = records.slice(0, 40);
        $('certificateIssuedRows').innerHTML = rows.length ? rows.map(certificate =>
            '<tr><td><strong>' + certificateEscape(certificate.StudentName) + '</strong><small>' +
                certificateEscape(certificate.EnrollmentNo) + ' · Sem ' +
                certificateEscape(certificate.Semester) + '</small></td>' +
            '<td>' + certificateEscape(certificate.EventName) + '</td>' +
            '<td>' + certificateEscape(certificate.Category) + '</td>' +
            '<td>' + certificateEscape(certificate.Rank) + '</td>' +
            '<td>' + certificateEscape(dateLabel(certificate.EventDate)) + '</td>' +
            '<td class="certificate-row-actions">' +
                '<button type="button" class="certificate-icon-button" data-certificate-action="print" ' +
                    'data-certificate-id="' + certificateEscape(certificate.CertificateID) +
                    '" aria-label="View or download certificate"><i class="fas fa-file-arrow-down" aria-hidden="true"></i></button>' +
                    ((actorRole() === 'HOD' || actorRole() === 'ADMIN' || normCode(certificate.IssuedBy) === normCode(
                        currentUser.loginId || currentUser.id || currentUser.name
                    )) && (!isFacultyCertificateRole(actorRole()) || !certificateAccess.assignedEvent ||
                        normCode(certificate.EventName) === normCode(certificateAccess.assignedEvent))
                    ? '<button type="button" class="certificate-icon-button is-danger" data-certificate-action="delete" ' +
                    'data-certificate-id="' + certificateEscape(certificate.CertificateID) +
                        '" data-certificate-row="' + certificateEscape(certificate.RowNumber || '') +
                        '" aria-label="Delete certificate"><i class="fas fa-trash" aria-hidden="true"></i></button>' : '') +
            '</td></tr>'
        ).join('') : '<tr><td class="certificate-table-empty" colspan="6">No certificates have been issued yet.</td></tr>';
    }

    function renderStudentCards() {
        $('certificateStudentCards').innerHTML = records.length
            ? records.map(certificate =>
                '<article class="certificate-student-card">' +
                    '<div class="certificate-card-icon"><i class="fas fa-award" aria-hidden="true"></i></div>' +
                    '<div class="certificate-card-main"><p class="certificate-card-category">' +
                        certificateEscape(certificate.Category) + '</p><h3>' +
                        certificateEscape(certificate.EventName) + '</h3><p>' +
                        certificateEscape(certificate.Rank) + ' · ' +
                        certificateEscape(dateLabel(certificate.EventDate)) + '</p><small>Semester ' +
                        certificateEscape(certificate.Semester) + ' · ' +
                        certificateEscape(certificate.Department) + '</small></div>' +
                    '<button type="button" class="certificate-secondary-button" data-certificate-action="print" ' +
                        'data-certificate-id="' + certificateEscape(certificate.CertificateID) +
                        '"><i class="fas fa-file-arrow-down" aria-hidden="true"></i> View / Download PDF</button>' +
                '</article>'
            ).join('')
            : '<div class="certificate-empty-state"><i class="fas fa-award" aria-hidden="true"></i>' +
                '<h3>No certificates yet</h3><p>Your certificates will appear here after they are issued.</p></div>';
    }

    function renderFacultyCertificateAccess(faculty) {
        const rows = Array.isArray(faculty) ? faculty : [];
        $('certificateAccessRows').innerHTML = rows.length ? rows.map((item, index) => {
            const loginId = String(item.loginId || '').trim();
            const isAllowed = item.certAccess === true;
            return '<tr data-certificate-access-row data-login-id="' + certificateEscape(loginId) + '">' +
                '<td><strong>' + certificateEscape(item.name || 'Unnamed faculty') + '</strong></td>' +
                '<td>' + certificateEscape(loginId) + '</td>' +
                '<td><label class="inline-flex items-center gap-2">' +
                    '<input type="checkbox" data-certificate-access-toggle aria-label="Allow certificates for ' +
                    certificateEscape(item.name || loginId) + '"' + (isAllowed ? ' checked' : '') + '>' +
                    '<span data-certificate-access-label>' + (isAllowed ? 'Allow' : 'Lock') + '</span></label></td>' +
                '<td><input class="certificate-input" type="text" maxlength="180" ' +
                    'data-certificate-assigned-event value="' + certificateEscape(item.assignedEvent || '') +
                    '" placeholder="e.g., Fest Competition" aria-label="Assigned event for ' +
                    certificateEscape(item.name || loginId) + '"></td>' +
                '<td><button type="button" class="certificate-secondary-button" ' +
                    'data-certificate-access-save="' + index + '">Save</button></td></tr>';
        }).join('') : '<tr><td class="certificate-table-empty" colspan="5">No faculty accounts were found in the Users sheet.</td></tr>';
    }

    async function loadFacultyCertificateAccess() {
        const rows = $('certificateAccessRows');
        const message = $('certificateAccessMessage');
        rows.innerHTML = '<tr><td class="certificate-table-empty" colspan="5">Loading faculty access settings…</td></tr>';
        message.textContent = '';
        try {
            const result = await apiCall('getCertificateAccessList', {});
            renderFacultyCertificateAccess(normalizeListResponse(result && (result.faculty || result.records)));
        } catch (error) {
            rows.innerHTML = '<tr><td class="certificate-table-empty is-error" colspan="5">' +
                certificateEscape(error.serverError || error.message || 'Faculty access settings could not be loaded.') +
                '</td></tr>';
        }
    }

    async function saveFacultyCertificateAccess(button) {
        const row = button.closest('[data-certificate-access-row]');
        if (!row) throw new Error('The faculty access row could not be found.');
        const loginId = String(row.dataset.loginId || '').trim();
        const toggle = row.querySelector('[data-certificate-access-toggle]');
        const assignedEvent = row.querySelector('[data-certificate-assigned-event]').value.trim();
        if (!loginId) throw new Error('Faculty login ID is missing from this access row.');
        button.disabled = true;
        $('certificateAccessMessage').textContent = 'Saving access settings…';
        try {
            const result = await apiCall('updateCertificateAccess', {
                loginId: loginId,
                certAccess: toggle.checked,
                assignedEvent: assignedEvent
            });
            if (!result || result.success === false || result.ok === false) {
                throw new Error('The server did not confirm the faculty access update.');
            }
            $('certificateAccessMessage').textContent = 'Access settings saved for ' + loginId + '.';
        } catch (error) {
            $('certificateAccessMessage').textContent =
                error.serverError || error.message || 'Faculty access settings could not be saved.';
        } finally {
            button.disabled = false;
        }
    }

    async function showCertificates(force) {
        const role = actorRole();
        const isStudent = role === 'STUDENT';
        const isIssuer = ['FACULTY', 'MENTOR', 'HOD', 'ADMIN'].includes(role);
        const isFaculty = isFacultyCertificateRole(role);
        const isManager = role === 'HOD' || role === 'ADMIN';
        if (!isStudent && !isIssuer) throw new Error('You do not have permission to access certificates.');
        hideAllViews();
        $('certificatePanel').classList.remove('hidden');
        $('certificateAccessPanel').classList.toggle('hidden', !isManager);
        $('certificateStudentView').classList.toggle('hidden', !isStudent);
        $('certificateStaffView').classList.toggle('hidden', !isIssuer);
        $('viewTitle').textContent = isStudent ? 'Certificates' : 'Issue Certificates';
        const nav = $(isStudent ? 'btnStudentCertificates' : 'btnCertificates');
        if (nav) nav.classList.add('active');
        applyCertificateAccess(isFaculty ? null : { certAccess: true, assignedEvent: '' });
        const target = isStudent ? $('certificateStudentCards') : $('certificateIssuedRows');
        target.innerHTML = isStudent
            ? '<div class="certificate-empty-state">Loading your certificates…</div>'
            : '<tr><td class="certificate-table-empty" colspan="6">Loading certificates…</td></tr>';
        try {
            const result = await apiCall('getCertificates', {});
            records = normalizeListResponse(result && (result.records || result.forms))
                .filter(row => row && typeof row === 'object');
            if (isFaculty) applyCertificateAccess(result && result.certificateAccess);
            if (isStudent) renderStudentCards();
            else renderIssuedRows();
        } catch (error) {
            const message = error.serverError || error.message || 'Certificate records could not be loaded.';
            target.innerHTML = isStudent
                ? '<div class="certificate-empty-state is-error">' + certificateEscape(message) + '</div>'
                : '<tr><td class="certificate-table-empty is-error" colspan="6">' +
                    certificateEscape(message) + '</td></tr>';
            if (isFaculty) {
                $('certificateLockedState').textContent =
                    'Certificate access could not be verified. ' + message;
            }
        }
        if (isManager) await loadFacultyCertificateAccess();
    }

    async function lookupStudent() {
        const enrollment = $('certificateEnrollment').value.trim();
        const requestId = ++lookupRequest;
        studentLookup = null;
        $('certificateStudentName').textContent = enrollment
            ? 'Looking up student…' : 'Student name will appear after lookup.';
        updatePreview();
        if (!enrollment) return;
        try {
            const result = await apiCall('lookupStudentByEnrollment', { enrollmentNo: enrollment });
            if (requestId !== lookupRequest) return;
            const student = result && result.student;
            if (!student || !student.StudentName) throw new Error('No student was found for this enrollment number.');
            studentLookup = student;
            $('certificateStudentName').textContent = student.StudentName +
                (student.Department ? ' · ' + student.Department : '');
            if (!semesterManuallySelected && /^[1-8]$/.test(String(student.Semester || ''))) {
                $('certificateSemester').value = student.Semester;
            }
            updatePreview();
        } catch (error) {
            if (requestId !== lookupRequest) return;
            $('certificateStudentName').textContent = error.serverError || error.message || 'Student lookup failed.';
            updatePreview();
        }
    }

    async function removeCertificate(certificate) {
        const certificateId = String(certificate && certificate.CertificateID || '').trim();
        if (!certificateId) {
            showError('This certificate has no ID and cannot be deleted. Refresh the list and try again.');
            return;
        }
        if (!window.confirm('Delete this certificate? This cannot be undone.')) return;
        try {
            const result = await apiCall('deleteCertificate', {
                certificateId: certificateId,
                rowIndex: certificate.RowNumber || ''
            });
            if (!result || String(result.deletedId || '').trim() !== certificateId) {
                throw new Error('The server did not confirm deletion of certificate ' + certificateId + '.');
            }
            records = records.filter(record =>
                String(record.CertificateID || '').trim() !== result.deletedId
            );
            renderIssuedRows();
            if (typeof window.showToast === 'function') {
                window.showToast({ title: 'Certificate deleted', badge: 'DONE',
                    message: 'Certificate ' + certificateId + ' has been removed.',
                    variant: 'success' }, undefined, 'success');
            }
        } catch (error) {
            const message = error.serverError || error.message || 'Certificate could not be deleted.';
            showError(message);
            if (typeof window.showToast === 'function') {
                window.showToast({ title: 'Certificate deletion failed', badge: 'ERROR',
                    message: message, variant: 'error' }, undefined, 'error');
            }
        }
    }

    $('certificateEnrollment').addEventListener('input', () => {
        if (lookupTimer) window.clearTimeout(lookupTimer);
        lookupTimer = window.setTimeout(lookupStudent, 350);
    });
    ['certificateSemester', 'certificateCategory', 'certificateRank', 'certificateEventName', 'certificateEventDate']
        .forEach(id => $(id).addEventListener('input', updatePreview));
    $('certificateIssueForm').addEventListener('reset', () => {
        window.setTimeout(() => {
            if (lookupTimer) window.clearTimeout(lookupTimer);
            lookupTimer = 0;
            lookupRequest++;
            studentLookup = null;
            $('certificateStudentName').textContent = 'Student name will appear after lookup.';
            if (certificateAccess.assignedEvent) {
                $('certificateEventName').value = certificateAccess.assignedEvent;
            }
            updatePreview();
        }, 0);
    });
    $('certificateSemester').addEventListener('change', () => {
        semesterManuallySelected = true;
        updatePreview();
    });
    $('certificateIssueForm').addEventListener('submit', async event => {
        event.preventDefault();
        const message = $('certificateFormMessage');
        if (isFacultyCertificateRole(actorRole()) && !certificateAccess.certAccess) {
            message.textContent = 'Locked — Request access from HOD/Admin.';
            return;
        }
        const enrollment = $('certificateEnrollment').value.trim();
        if (!studentLookup || normCode(studentLookup.EnrollmentNo) !== normCode(enrollment)) {
            message.textContent = 'Wait for a successful student lookup before issuing.';
            return;
        }
        const payload = {
            enrollmentNo: enrollment,
            semester: $('certificateSemester').value,
            category: $('certificateCategory').value,
            rank: $('certificateRank').value.trim(),
            eventName: $('certificateEventName').value.trim(),
            eventDate: $('certificateEventDate').value
        };
        const button = $('certificateIssueButton');
        button.disabled = true;
        message.textContent = 'Issuing certificate…';
        try {
            const result = await apiCall('issueCertificate', payload);
            if (!result || !result.certificate) throw new Error('The server did not return the issued certificate.');
            records.unshift(result.certificate);
            renderIssuedRows();
            message.textContent = 'Certificate issued successfully.';
            if (typeof window.showToast === 'function') {
                window.showToast({ title: 'Certificate issued', badge: 'ISSUED',
                    message: result.certificate.StudentName + ' · ' + result.certificate.EventName,
                    variant: 'success' }, undefined, 'success');
            }
        } catch (error) {
            message.textContent = error.serverError || error.message || 'Certificate could not be issued.';
        } finally {
            button.disabled = false;
            updatePreview();
        }
    });
    $('certificatePanel').addEventListener('change', event => {
        const toggle = event.target.closest('[data-certificate-access-toggle]');
        if (!toggle) return;
        const label = toggle.parentElement.querySelector('[data-certificate-access-label]');
        if (label) label.textContent = toggle.checked ? 'Allow' : 'Lock';
    });
    $('certificatePanel').addEventListener('click', event => {
        const saveAccessButton = event.target.closest('[data-certificate-access-save]');
        if (saveAccessButton) {
            saveFacultyCertificateAccess(saveAccessButton).catch(error => {
                $('certificateAccessMessage').textContent =
                    error.serverError || error.message || 'Faculty access settings could not be saved.';
            });
            return;
        }
        const button = event.target.closest('[data-certificate-action]');
        if (!button) return;
        const certificateId = String(button.dataset.certificateId || '').trim();
        if (!certificateId) {
            showError('This certificate row is missing its ID. Refresh the list and try again.');
            return;
        }
        const certificate = records.find(record =>
            String(record.CertificateID || '').trim() === certificateId
        );
        if (!certificate) {
            showError('This certificate is no longer in the list. Refresh before trying again.');
            return;
        }
        if (button.dataset.certificateAction === 'print') openCertificatePrintWindow(certificate);
        else if (button.dataset.certificateAction === 'delete') removeCertificate(certificate);
    });

    if (typeof window.ResizeObserver === 'function') {
        previewResizeObserver = new window.ResizeObserver(fitCertificatePreview);
        previewResizeObserver.observe($('certificatePreview'));
    } else {
        window.addEventListener('resize', fitCertificatePreview);
    }

    window.renderAchievementCertificatePreview = renderAchievementCertificatePreview;
    window.openCertificatePrintWindow = openCertificatePrintWindow;
    window.renderAchievementCertificate = openCertificatePrintWindow;
    window.showCertificates = showCertificates;
})();
