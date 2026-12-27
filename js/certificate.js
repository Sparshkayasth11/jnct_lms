(function () {
    function certificateEscape(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function courseCertificateStyles() {
        const bundledStyle = document.querySelector(
            'style[data-bundle-source="css/course-completion-certificate.css"]'
        );
        if (bundledStyle) return bundledStyle.textContent || '';

        const stylesheet = Array.prototype.find.call(document.styleSheets, sheet =>
            sheet.href && /\/course-completion-certificate\.css(?:[?#]|$)/.test(sheet.href)
        );
        if (!stylesheet) return '';
        try {
            return Array.prototype.map.call(stylesheet.cssRules, rule => rule.cssText).join('\n');
        } catch (error) {
            throw new Error('Course completion certificate styles could not be read: ' + error.message);
        }
    }

    function courseCertificateMarkup(details) {
        return '<main class="certificate-shell"><article class="certificate-page">' +
            '<img class="certificate-banner-logo" src="assets/jnct-banner-logo.webp" ' +
                'alt="JNCT banner logo">' +
            '<img class="certificate-watermark" src="assets/jnct-watermark-emblem.webp" alt="" aria-hidden="true">' +
            '<div class="certificate-content">' +
            '<p class="certificate-kicker">ONLINE COURSE COMPLETION</p>' +
            '<h1 class="certificate-heading">CERTIFICATE OF COMPLETION</h1>' +
            '<div class="certificate-rule" aria-hidden="true"></div>' +
            '<p class="certificate-body">This certificate is proudly presented to</p>' +
            '<h2 class="certificate-recipient-name">' +
                certificateEscape(details.studentName || 'Student Name') + '</h2>' +
            '<p class="certificate-enrollment"><strong>Enrollment Number:</strong> <span>' +
                certificateEscape(details.enrollmentNumber || '—') + '</span></p>' +
            '<p class="certificate-body">of the Department of Computer Science &amp; Engineering ' +
                '(Artificial Intelligence &amp; Data Science), JNCT, Bhopal, for successfully completing an 8-week online course.</p>' +
            '<section class="certificate-course-banner" aria-label="Course title">' +
                '<span class="certificate-course-label">COURSE TITLE</span><strong class="certificate-course-title">' +
                    certificateEscape(details.courseTitle || 'Online Course') + '</strong></section>' +
            '<table class="certificate-details"><thead><tr><th scope="col">Course Detail</th>' +
                '<th scope="col">Information</th></tr></thead><tbody>' +
                '<tr><th scope="row">Course Duration</th><td>8 Weeks</td></tr>' +
                '<tr><th scope="row">Department</th><td>Artificial Intelligence &amp; Data Science</td></tr>' +
                '<tr><th scope="row">Course Mode</th><td>Online</td></tr>' +
                '<tr><th scope="row">Issue Date</th><td>' +
                    certificateEscape(details.issueDate || '—') + '</td></tr>' +
                '<tr><th scope="row">Institution</th><td>JNCT, Bhopal</td></tr>' +
            '</tbody></table>' +
            '<p class="certificate-body">We appreciate the dedication, commitment and enthusiasm demonstrated during the course and wish the student continued success in future academic and professional endeavors.</p>' +
            '<footer class="certificate-footer"><div class="certificate-signatory">' +
                '<span class="certificate-footer-signature-line"></span>' +
                '<strong class="certificate-signatory-name">Prof. Ravinder Tanwar</strong>' +
                '<span class="certificate-signatory-role">AUTHORIZED SIGNATORY</span>' +
                '<span>HOD, CSE (AI&amp;DS)</span><span>JNCT, Bhopal</span></div></footer>' +
            '</div>' +
            '</article></main>';
    }

    function openCourseCompletionCertificate(details) {
        const popup = window.open('', '_blank');
        if (!popup) {
            if (typeof showError === 'function') showError('Allow pop-ups to view or print your certificate.');
            return;
        }

        let certificateStyles;
        try {
            certificateStyles = courseCertificateStyles();
        } catch (error) {
            popup.close();
            if (typeof showError === 'function') showError(error.message);
            return;
        }
        if (!certificateStyles) {
            popup.close();
            if (typeof showError === 'function') {
                showError('Course completion certificate styles are unavailable. Reload the latest portal embed.');
            }
            return;
        }

        const printStyles = 'body{margin:0;background:#e8e5de;font-family:Arial,Helvetica,sans-serif}' +
            '.cert-toolbar{position:sticky;top:0;z-index:10;display:flex;flex-wrap:wrap;justify-content:center;gap:10px;' +
            'padding:12px 16px;border-bottom:1px solid #cbd5e1;background:rgba(248,250,252,.96);' +
            'box-shadow:0 4px 14px rgba(15,23,42,.12);backdrop-filter:blur(8px)}' +
            '.cert-toolbar button{min-height:40px;padding:9px 16px;border:1px solid #1e3a8a;' +
            'border-radius:8px;background:#1e3a8a;color:#fff;font-weight:700;cursor:pointer}' +
            '.cert-toolbar .cert-close{border-color:#94a3b8;background:#fff;color:#1e293b}' +
            '.cert-toolbar .cert-save{border-color:#2563eb;background:#fff;color:#1e3a8a}' +
            '.certificate-shell{padding:24px 16px}' +
            '.certificate-shell .certificate-page{width:min(100%,900px)!important;max-width:900px!important;' +
            'min-height:1100px!important;margin:24px auto!important;padding:36px!important;line-height:1.6!important}' +
            '.certificate-shell .certificate-content{line-height:1.6!important}' +
            '.certificate-shell .certificate-kicker{margin:20px 0 18px!important;letter-spacing:.18em!important;line-height:1.5!important}' +
            '.certificate-shell .certificate-heading{margin:0 0 18px!important;letter-spacing:.1em!important}' +
            '.certificate-shell .certificate-body{margin:18px 0!important;line-height:1.6!important}' +
            '.certificate-shell .certificate-recipient-name{margin:16px 0!important}' +
            '.certificate-shell .certificate-enrollment{margin:12px 0 20px!important}' +
            '.certificate-shell .certificate-course-banner{margin:22px 0!important;padding:18px!important}' +
            '.certificate-shell .certificate-details{margin:18px 0!important}' +
            '.certificate-shell .certificate-details th,.certificate-shell .certificate-details td{padding:12px 14px!important}' +
            '.certificate-shell .certificate-footer{justify-content:flex-end!important;margin-top:32px!important;' +
            'padding:18px 0 8px!important}' +
            '.certificate-shell .certificate-signatory{width:100%!important;max-width:560px!important;flex:0 1 auto!important;' +
            'margin-left:auto!important;align-items:flex-end!important;text-align:right!important;line-height:1.55!important}' +
            '.certificate-shell .certificate-footer-signature-line{margin-left:auto!important;margin-right:0!important}' +
            '*,*::before,*::after{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}' +
            '@media(max-width:600px){.cert-toolbar{top:0;gap:8px;padding:8px}' +
            '.cert-toolbar button{flex:1 1 135px;min-width:0;padding:9px 10px}' +
            '.certificate-shell{padding:12px 8px}' +
            '.certificate-shell .certificate-footer{margin-top:24px!important;padding-top:14px!important}' +
            '.certificate-shell .certificate-signatory{max-width:100%!important}' +
            '.certificate-shell .certificate-footer-signature-line{max-width:100%!important}' +
            '.certificate-shell .certificate-page{min-height:0!important;padding:24px 18px!important}}' +
            '@page{size:A4 portrait;margin:8mm}' +
            '@media print{html,body{width:194mm;height:281mm;margin:0!important;padding:0!important;' +
            'background:#fbf8ef!important}.cert-toolbar{display:none!important}' +
            '.certificate-shell .certificate-page{display:flex!important;flex-direction:column!important;' +
            'width:194mm!important;height:281mm!important;min-height:281mm!important;' +
            'padding:8mm 9mm!important;margin:0 auto!important;overflow:hidden!important;line-height:1.6!important}' +
            '.certificate-shell .certificate-banner-logo{max-height:32mm!important;margin:0 auto 3mm!important;' +
            'object-fit:contain!important}' +
            '.certificate-shell .certificate-content{display:flex!important;min-height:0!important;' +
            'flex:1 1 auto!important;flex-direction:column!important;align-items:center!important;line-height:1.6!important}' +
            '.certificate-shell .certificate-kicker{margin:3mm 0 4mm!important;letter-spacing:.18em!important;line-height:1.5!important}' +
            '.certificate-shell .certificate-heading{margin:0 0 3mm!important;line-height:1.2!important}' +
            '.certificate-shell .certificate-rule{margin:0 auto 3mm!important}' +
            '.certificate-shell .certificate-body{margin:2.5mm 0!important;line-height:1.6!important}' +
            '.certificate-shell .certificate-recipient-name{margin:2mm 0!important}' +
            '.certificate-shell .certificate-enrollment{margin:1.5mm 0 2.5mm!important}' +
            '.certificate-shell .certificate-course-banner{margin:4mm 0!important;padding:3mm!important}' +
            '.certificate-shell .certificate-details{margin:3mm 0!important;border:1px solid #526579!important;' +
            'border-collapse:collapse!important;table-layout:fixed!important}' +
            '.certificate-shell .certificate-details th,.certificate-shell .certificate-details td{' +
            'padding:2.5mm 3.7mm!important;border:1px solid #526579!important}' +
            '.certificate-shell .certificate-footer{justify-content:flex-end!important;gap:0!important;' +
            'margin-top:auto!important;padding:6mm 0 3mm!important}' +
            '.certificate-shell .certificate-signatory{width:100%!important;max-width:90mm!important;' +
            'flex:0 1 90mm!important;margin-left:auto!important;align-items:flex-end!important;' +
            'text-align:right!important;line-height:1.55!important}' +
            '.certificate-shell .certificate-footer-signature-line{margin-left:auto!important;margin-right:0!important}' +
            '.certificate-shell .certificate-page .certificate-watermark{display:block!important;' +
            'visibility:visible!important;position:absolute!important;top:50%!important;left:50%!important;' +
            'z-index:0!important;transform:translate(-50%,-50%)!important;opacity:.07!important;' +
            'pointer-events:none!important;mix-blend-mode:multiply!important;' +
            '-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}}';
        const markup = '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
            '<meta name="viewport" content="width=device-width,initial-scale=1">' +
            '<title>Online Course Completion Certificate</title><style>' +
            certificateStyles.replace(/<\/style/gi, '<\\/style') + '</style><style>' +
            printStyles + '</style></head><body>' +
            '<div class="cert-toolbar" role="toolbar" aria-label="Certificate actions">' +
            '<button type="button" onclick="window.print()">Print / Save PDF</button>' +
            '<button type="button" class="cert-save" onclick="downloadCertificateCopy()">Download HTML</button>' +
            '<button type="button" class="cert-close" onclick="window.close()">Close</button></div>' +
            '<script>function downloadCertificateCopy(){' +
            'var html="<!doctype html>\\n"+document.documentElement.outerHTML;' +
            'var blob=new Blob([html],{type:"text/html;charset=utf-8"});' +
            'var url=URL.createObjectURL(blob);var link=document.createElement("a");' +
            'link.href=url;link.download="course-completion-certificate.html";' +
            'document.body.appendChild(link);link.click();link.remove();' +
            'window.setTimeout(function(){URL.revokeObjectURL(url);},60000);' +
            '}</script>' +
            courseCertificateMarkup(details) +
            '</body></html>';
        popup.document.open();
        popup.document.write(markup);
        popup.document.close();
        popup.focus();
    }

    function renderCourseCertificate(certificate) {
        const details = certificate || {};
        const completedWeeks = Array.isArray(details.completedWeeks)
            ? details.completedWeeks.map(Number)
            : [];
        const courseCompleted = [1, 2, 3, 4, 5, 6, 7, 8]
            .every(week => completedWeeks.indexOf(week) >= 0);
        if (!courseCompleted) {
            if (typeof showError === 'function') {
                showError('Complete all 8 course weeks before generating the certificate.');
            }
            return;
        }
        if (typeof window.openCourseCompletionCertificate !== 'function') {
            if (typeof showError === 'function') {
                showError('The certificate print window is unavailable. Reload the latest portal embed.');
            }
            return;
        }
        window.openCourseCompletionCertificate(details);
    }

    window.openCourseCompletionCertificate = openCourseCompletionCertificate;
    window.renderCourseCertificate = renderCourseCertificate;
})();
