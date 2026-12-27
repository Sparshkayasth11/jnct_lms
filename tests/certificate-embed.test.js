const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const root = path.join(__dirname, '..');

test('print-window generator embeds certificate styles and all logos in the Google Sites bundle', () => {
    const embed = fs.readFileSync(path.join(root, 'jnct-lms-google-site-embed.html'), 'utf8');
    const scriptMatch = embed.match(
        /<script data-bundle-source="js\/certificates\.js">([\s\S]*?)<\/script>/
    );
    const courseScriptMatch = embed.match(
        /<script data-bundle-source="js\/certificate\.js">([\s\S]*?)<\/script>/
    );
    const certificateStylesMatch = embed.match(
        /<style data-bundle-source="css\/certificate-ui\.css">([\s\S]*?)<\/style>/
    );
    assert.ok(scriptMatch, 'certificate generator script should be bundled');
    assert.ok(courseScriptMatch, 'course completion certificate adapter should be bundled');
    assert.ok(certificateStylesMatch, 'certificate UI stylesheet should be bundled separately');

    const script = scriptMatch[1];
    assert.match(
        courseScriptMatch[1],
        /style\[data-bundle-source="css\/course-completion-certificate\.css"\]/
    );
    assert.doesNotMatch(courseScriptMatch[1], /style\[data-bundle-source="data:text\/css;base64,/);
    const sourceScript = fs.readFileSync(path.join(root, 'js', 'certificates.js'), 'utf8');
    const builderSource = fs.readFileSync(path.join(root, 'build-embed.js'), 'utf8');
    const retiredAccreditationLabels = [
        ['LNCT', 'GROUP'].join(' '),
        ['NBA', 'ACCREDITED'].join(' ')
    ];
    assert.doesNotMatch(embed, /BUILD-CHECK|cert-preview-build-check|v-cert-ui-fix/);
    assert.match(embed, /<style data-bundle-source="css\/certificate\.css">/);
    assert.match(embed, /<style data-bundle-source="css\/certificate-ui\.css">/);
    assert.match(
        embed,
        /<div class="cert-preview-stage">\s*<div id="certificatePreview" class="certificate-preview-frame"><\/div>\s*<\/div>/
    );
    assert.match(sourceScript, /class="ach-cert-preview"><div class="achievement-preview-fit"/);
    assert.match(sourceScript, /const availableWidth = frame\.clientWidth;/);
    assert.match(sourceScript, /const availableHeight = frame\.clientHeight;/);
    assert.match(sourceScript, /availableWidth \/ paper\.offsetWidth/);
    assert.match(sourceScript, /availableHeight \/ paper\.offsetHeight/);
    assert.match(sourceScript, /paper\.style\.transform = 'scale\(' \+ scale \+ '\)';/);
    const previewFitStart = sourceScript.indexOf('    function fitCertificatePreview() {');
    const previewFitEnd = sourceScript.indexOf('\n    function renderIssuedRows()', previewFitStart);
    assert.ok(previewFitStart >= 0 && previewFitEnd > previewFitStart, 'responsive preview fit function should exist');
    assert.match(sourceScript.slice(previewFitStart, previewFitEnd), /transform.*scale\(/);
    assert.doesNotMatch(sourceScript, /frame\.style\.height|availableWidth \/ 1122/);
    assert.doesNotMatch(builderSource, /BUILD-CHECK|cert-preview-build-check/);
    assert.ok(
        embed.indexOf('<style data-bundle-source="css/certificate.css">')
            < embed.indexOf('<style data-bundle-source="css/certificate-ui.css">'),
        'certificate-ui.css should follow the legacy certificate stylesheet'
    );
    assert.match(script, /function openCertificatePrintWindow/);
    assert.match(script, /class="achievement-print-shell cert-ui-frame ach-cert-print-shell"/);
    assert.match(script, /container\.classList\.add\('cert-ui-frame'\)/);
    assert.match(script, /name="viewport" content="width=device-width, initial-scale=1\.0"/);
    assert.match(script, /class="cert-toolbar"/);
    assert.match(script, /Print \/ Save PDF/);
    assert.match(script, /Download HTML/);
    assert.match(script, /downloadCertificateHtml/);
    assert.match(script, /flex-wrap:wrap/);
    assert.match(script, /max-width:100%;min-height:100vh/);
    assert.match(script, /overflow-x:auto;overflow-y:auto/);
    assert.match(script, /popup\.location\.replace\(popupUrl\)/);
    assert.match(script, /window\.URL\.createObjectURL\(new Blob\(/);
    assert.doesNotMatch(sourceScript, /popup\.document\.(?:open|write|close)\(/);
    assert.doesNotMatch(script, /BUILD-CHECK|cert-preview-build-check|v-cert-ui-fix/);
    assert.equal((sourceScript.match(/function openCertificatePrintWindow\s*\(/g) || []).length, 1);
    assert.equal((sourceScript.match(/const markup = '<!doctype html>/g) || []).length, 1);
    assert.equal((builderSource.match(/function openCertificatePrintWindow\s*\(/g) || []).length, 0);
    assert.doesNotMatch(builderSource, /popup\.document\.write/);
    assert.match(script, /@page\{size:A4 landscape;margin:0\}/);
    assert.match(script, /\.cert-ui-frame \.achievement-detail-row-award:not\(\.achievement-detail-row-course-completion\)\{display:grid;grid-template-columns:max-content max-content max-content minmax\(0,1fr\) max-content max-content;column-gap:10px;row-gap:0\}/);
    assert.match(script, /\.achievement-center-accent/);
    assert.match(script, /<div class="achievement-watermark"/);
    assert.doesNotMatch(script, /<img class="achievement-watermark"/);
    assert.match(script, /background-image: url/);
    assert.match(script, /opacity: 0\.05/);
    assert.match(script, /achievement-print-fit/);
    assert.match(script, /fitCertificateToWindow/);
    assert.match(script, /transform:none!important/);
    assert.doesNotMatch(script, /<link rel="stylesheet"/);
    assert.doesNotMatch(script, /assets\/(?:AICTC|jnct-banner-logo|jnct-watermark-emblem)\.webp/);
    assert.doesNotMatch(sourceScript, /33\s*<sup>\s*rd/i);
    retiredAccreditationLabels.forEach(label => {
        assert.ok(!script.includes(label), label + ' must not appear in the print template');
        assert.ok(!sourceScript.includes(label), label + ' must not appear in the source template');
    });

    assert.doesNotMatch(script, /33\s*<sup>\s*rd/i);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-watermark\s*\{[^}]*z-index:\s*0[^}]*opacity:\s*0\.05[^}]*pointer-events:\s*none[^}]*user-select:\s*none/);
    assert.match(certificateStylesMatch[1], /@page\s*\{\s*size:\s*A4 landscape;\s*margin:\s*0;/);
    assert.doesNotMatch(certificateStylesMatch[1], /\.achievement-accreditation/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-header\s*\{[^}]*min-height:\s*82px[^}]*padding:\s*10px 18px/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-header\s*\{[^}]*display:\s*flex/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-header\s*\{[^}]*justify-content:\s*space-between/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-header\s*\{[^}]*align-items:\s*center/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-header\s*\{[^}]*flex-wrap:\s*nowrap[^}]*gap:\s*16px/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-header-right\s*\{[^}]*display:\s*flex[^}]*align-items:\s*center[^}]*justify-content:\s*flex-end[^}]*gap:\s*24px[^}]*flex-shrink:\s*0/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-logo-wrap\s*\{[^}]*height:\s*62px[^}]*flex:\s*1 1 auto/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-logo\s*\{[^}]*max-height:\s*62px/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-nba-logo\s*\{[^}]*height:\s*62px/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-aictc-logo-wrap\s*\{[^}]*width:\s*62px[^}]*height:\s*62px/);
    assert.match(certificateStylesMatch[1], /\.cert-preview-stage\s*\{[^}]*width:\s*100%/);
    assert.match(certificateStylesMatch[1], /\.cert-preview-stage\s*\{[^}]*aspect-ratio:\s*297\s*\/\s*210/);
    assert.match(script, /@page\{size:A4 landscape;margin:0\}/);
    assert.match(script, /width:297mm;height:210mm;max-width:none;max-height:none/);
    assert.match(script, /max-width:none!important/);
    assert.match(script, /max-height:none!important/);
    assert.match(script, /@media\(max-width:600px\)/);
    assert.match(script, /\.cert-toolbar\{display:none!important\}/);
    assert.match(sourceScript, /popup\.location\.replace\(popupUrl\)/);
    assert.match(sourceScript, /if \(!popup\.closed\) return;[\s\S]*?revokeObjectURL\(popupUrl\)/);
    assert.match(sourceScript, /popup\.addEventListener\('load', fitCertificateToWindow\)/);
    assert.match(script, /availableWidth \/ paper\.offsetWidth/);
    assert.match(script, /availableHeight \/ paper\.offsetHeight/);
    assert.match(certificateStylesMatch[1], /grid-template-columns:\s*repeat\(3,\s*1fr\)/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-paper/);
    assert.match(certificateStylesMatch[1], /\.certificate-preview-frame\.cert-ui-frame/);
    assert.match(certificateStylesMatch[1], /#view-certificates\s*\{[^}]*width:\s*100%[^}]*min-width:\s*0[^}]*max-width:\s*100%/);
    assert.doesNotMatch(certificateStylesMatch[1], /#view-certificates\s*\{[^}]*aspect-ratio:/);
    assert.match(certificateStylesMatch[1], /\.certificate-staff-grid\s*\{[^}]*min-width:\s*0[^}]*max-width:\s*100%/);
    assert.match(certificateStylesMatch[1], /\.certificate-preview-frame\.cert-ui-frame \.achievement-preview-fit\s*\{[^}]*width:\s*100%[^}]*max-width:\s*100%[^}]*height:\s*auto[^}]*aspect-ratio:\s*297\s*\/\s*210/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-paper\s*\{[^}]*width:\s*1122px[^}]*height:\s*793px/);
    assert.doesNotMatch(certificateStylesMatch[1].split('@media print')[0], /width:\s*297mm|height:\s*210mm/);
    assert.doesNotMatch(certificateStylesMatch[1], /cert-preview-build-check|achievement-preview-build-stamp/);
    assert.equal(
        (certificateStylesMatch[1].match(/(?:^|,)\s*\.achievement-[\w-]+/g) || []).length,
        0,
        'achievement rules should all be scoped under .cert-ui-frame'
    );
    assert.match(certificateStylesMatch[1], /gap:\s*44px/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-signatures\s*\{[^}]*bottom:\s*62px/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-certificate-id\s*\{[^}]*right:\s*82px[^}]*bottom:\s*24px/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-detail-row\s*\{[^}]*flex-wrap:\s*nowrap[^}]*gap:\s*6px 10px[^}]*width:\s*100%[^}]*max-width:\s*940px[^}]*margin:\s*16px auto[^}]*line-height:\s*1\.7[^}]*text-align:\s*center/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-detail-row-primary\s*\{[^}]*margin-top:\s*24px/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-detail-row-award\s*\{[^}]*margin-top:\s*14px/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-detail-row-award:not\(\.achievement-detail-row-course-completion\)\s*\{[^}]*display:\s*grid[^}]*grid-template-columns:\s*max-content max-content max-content minmax\(0,\s*1fr\) max-content max-content/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-row-label\s*\{[^}]*flex:\s*0 0 auto[^}]*white-space:\s*nowrap/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-underline\s*\{[^}]*display:\s*inline-block[^}]*flex:\s*0 0 auto[^}]*min-width:\s*60px[^}]*padding:\s*0 10px 2px[^}]*white-space:\s*nowrap/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-field-event\s*\{[^}]*flex:\s*0 1 auto[^}]*min-width:\s*0[^}]*overflow-wrap:\s*anywhere[^}]*white-space:\s*normal/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-message\s*\{[^}]*margin:\s*18px auto 0[^}]*max-width:\s*860px[^}]*line-height:\s*1\.75/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-copy\.achievement-enrollment\s*\{[^}]*display:\s*flex[^}]*align-items:\s*baseline[^}]*justify-content:\s*center[^}]*font-size:\s*16px[^}]*text-align:\s*center/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-enrollment-label\s*\{[^}]*color:\s*#681e2c[^}]*font-weight:\s*600/);
    assert.match(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-enrollment-value\s*\{[^}]*border-bottom:\s*1\.5px solid #a1323d[^}]*color:\s*#681e2c[^}]*font-size:\s*17px[^}]*font-weight:\s*700/);
    assert.match(sourceScript, /const enrollmentNumber = certificate\.EnrollmentNo \|\| '—';/);
    assert.match(sourceScript, /const enrollmentMarkup =\s*'<p class="achievement-copy achievement-enrollment">' \+/);
    assert.match(sourceScript, /achievement-enrollment-label">Enrollment No\.:<\/span>/);
    assert.match(sourceScript, /achievement-enrollment-value">'\s*\+\s*certificateEscape\(enrollmentNumber\)/);
    assert.match(sourceScript, /Enrollment No\.:<\/span>/);
    assert.match(sourceScript, /certificateEscape\(enrollmentNumber\) \+ '<\/span><\/p>'/);
    assert.match(sourceScript, /primaryLine \+\s*enrollmentMarkup \+\s*'<div class="achievement-detail-row' \+\s*\(isCourseCompletion[\s\S]*?' achievement-detail-row-award'\)\s*\+\s*'">'\s*\+/);
    assert.match(sourceScript, /'<div class="achievement-watermark" aria-hidden="true"><\/div>'/);
    assert.doesNotMatch(sourceScript, /OLOG|NAR|مع/);
    assert.doesNotMatch(certificateStylesMatch[1], /\.cert-ui-frame \.achievement-paper[^}]*user-select:\s*none/);
    const headerMarkup = sourceScript.match(
        /'<header class="achievement-header">([\s\S]*?)<\/header>' \+/
    );
    assert.ok(headerMarkup, 'header markup should exist');
    assert.doesNotMatch(headerMarkup[1], /NBA Accredited/);
    const logoOrder = [
        "achievementLogo('achievement-logo'",
        "achievementLogo('achievement-aictc-logo'",
        "achievementLogo('achievement-nba-logo'"
    ].map(logo => headerMarkup[1].indexOf(logo));
    assert.ok(logoOrder[0] >= 0 && logoOrder[0] < logoOrder[1] && logoOrder[1] < logoOrder[2]);
    assert.match(sourceScript, /achievementLogo\('achievement-nba-logo', 'assets\/NBA\.png',\s*''\s*,\s*''\)/);
    const signatureMarkup = sourceScript.match(
        /'<footer class="achievement-signatures">([\s\S]*?)<\/footer>' \+/
    );
    assert.ok(signatureMarkup, 'signature footer markup should exist');
    assert.equal((signatureMarkup[1].match(/<div><span><\/span><strong>/g) || []).length, 3);
    assert.match(signatureMarkup[1], /Event Coordinator/);
    assert.match(signatureMarkup[1], /Head of Department/);
    assert.match(signatureMarkup[1], /Principal JNCT/);
    assert.doesNotMatch(signatureMarkup[1], /AICTE|AICTC|NBA|Certificate ID/);
    assert.match(sourceScript, /showError\(message\)/);
    assert.match(sourceScript, /Certificate deletion failed/);
    assert.match(courseScriptMatch[1], /window\.openCourseCompletionCertificate/);
    assert.doesNotMatch(courseScriptMatch[1], /openCertificatePrintWindow/);
    assert.match(courseScriptMatch[1], /certificateStyles\.replace[\s\S]*printStyles/);
    assert.match(courseScriptMatch[1], /\.cert-toolbar\{display:none!important\}/);

    const markupStart = sourceScript.indexOf('    function achievementMarkup(data, preview) {');
    const markupEnd = sourceScript.indexOf('\n    function renderAchievementCertificatePreview', markupStart);
    assert.ok(markupStart >= 0 && markupEnd > markupStart, 'shared preview/print markup function should exist');
    const renderMarkup = vm.runInNewContext(
        '(' + sourceScript.slice(markupStart, markupEnd).trim() + ')',
        {
            certificateEscape: value => String(value == null ? '' : value)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#039;'),
            certificateDate: value => value,
            achievementLogo: () => '<span></span>'
        }
    );
    const rendered = renderMarkup({
        StudentName: 'SPARSH SRIVASTAVA',
        EnrollmentNo: '0131AD231067',
        Department: 'CSE - AI & Data Science',
        Semester: 5,
        Rank: '1st',
        EventName: 'Quiz',
        EventDate: '2026-12-23',
        CertificateID: 'TEST'
    }, false);
    const renderedText = rendered.replace(/<[^>]*>/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/\s+/g, ' ')
        .trim();
    assert.ok(renderedText.includes(
        'This certificate is proudly awarded to SPARSH SRIVASTAVA from CSE - AI & Data Science · Semester 5'
    ));
    assert.ok(renderedText.includes('Enrollment No.: 0131AD231067'));
    assert.ok(renderedText.includes('for securing 1st rank at Quiz on date 2026-12-23'));
    assert.match(rendered, /class="achievement-row-label">This certificate is proudly awarded to<\/span>/);
    assert.match(rendered, /class="achievement-underline achievement-field-department">CSE - AI &amp; Data Science · Semester 5<\/span>/);
    assert.match(rendered, /class="achievement-underline achievement-field-rank">1st<\/span>/);
    assert.match(rendered, /class="achievement-underline achievement-field-event">Quiz<\/span>/);
    assert.match(rendered, /class="achievement-underline achievement-field-date">2026-12-23<\/span>/);
    assert.match(rendered, /class="achievement-enrollment-label">Enrollment No\.:<\/span><span class="achievement-enrollment-value">0131AD231067<\/span>/);
    const previewRendered = renderMarkup({
        StudentName: 'SPARSH SRIVASTAVA',
        Department: 'CSE - AI & Data Science',
        Semester: 5,
        Rank: '1st',
        EventName: 'Quiz',
        EventDate: '2026-12-23',
        CertificateID: 'TEST'
    }, true);
    assert.doesNotMatch(previewRendered, /BUILD-CHECK|cert-preview-build-check|achievement-preview-build-stamp|v-cert-ui-fix/);
    assert.doesNotMatch(rendered, /BUILD-CHECK|cert-preview-build-check|achievement-preview-build-stamp|v-cert-ui-fix/);
    assert.equal((renderedText.match(/SPARSH SRIVASTAVA/g) || []).length, 1);
    assert.match(rendered, /class="achievement-watermark" aria-hidden="true"><\/div>/);
    assert.doesNotMatch(renderedText, /द्धिावान लभते ज्ञानम्/);

    [
        { file: 'AICTC.webp', mime: 'image/webp' },
        { file: 'NBA.png', mime: 'image/png' },
        { file: 'jnct-banner-logo.webp', mime: 'image/webp' },
        { file: 'jnct-watermark-emblem.webp', mime: 'image/webp' }
    ].forEach(asset => {
        const base64 = fs.readFileSync(path.join(root, 'assets', asset.file)).toString('base64');
        const dataUri = 'data:' + asset.mime + ';base64,' + base64;
        assert.ok(
            script.includes(dataUri),
            asset.file + ' should be inlined in the print-window generator'
        );
        if (asset.file === 'jnct-banner-logo.webp' || asset.file === 'jnct-watermark-emblem.webp') {
            assert.ok(
                courseScriptMatch[1].includes(dataUri),
                asset.file + ' should be inlined in the course completion print-window generator'
            );
        }
        assert.ok(embed.includes(dataUri), asset.file + ' should be inlined in the main embed');
    });
});

test('course completion certificates use isolated markup and separately bundled styles', () => {
    const embed = fs.readFileSync(path.join(root, 'jnct-lms-google-site-embed.html'), 'utf8');
    const courseScript = fs.readFileSync(path.join(root, 'js', 'certificate.js'), 'utf8');
    const bundledCourseScript = embed.match(
        /<script data-bundle-source="js\/certificate\.js">([\s\S]*?)<\/script>/
    );
    const courseStyles = fs.readFileSync(
        path.join(root, 'css', 'course-completion-certificate.css'),
        'utf8'
    );
    const achievementStyles = fs.readFileSync(
        path.join(root, 'css', 'achievement-certificate.css'),
        'utf8'
    );
    const courseCssBlock = embed.match(
        /<style data-bundle-source="css\/course-completion-certificate\.css">([\s\S]*?)<\/style>/
    );
    const achievementCssBlock = embed.match(
        /<style data-bundle-source="css\/achievement-certificate\.css">([\s\S]*?)<\/style>/
    );
    assert.ok(courseCssBlock, 'course completion CSS should be bundled in its own style block');
    assert.ok(bundledCourseScript, 'course completion script should be bundled');
    assert.ok(achievementCssBlock, 'achievement CSS should be bundled in its own style block');
    assert.notEqual(courseCssBlock.index, achievementCssBlock.index);
    assert.match(courseCssBlock[1], /\.certificate-page/);
    assert.match(achievementCssBlock[1], /\.ach-cert-preview/);
    assert.match(courseStyles, /\.certificate-course-title/);
    assert.match(courseStyles, /@page\s*\{\s*size:\s*letter portrait/);
    assert.match(achievementStyles, /\.ach-cert-print-shell/);
    assert.match(courseScript, /window\.print\(\)/);
    assert.doesNotMatch(courseScript, /openCertificatePrintWindow|achievementMarkup|achievement-paper/);

    const markupStart = courseScript.indexOf('    function courseCertificateMarkup(details) {');
    const markupEnd = courseScript.indexOf('\n    function openCourseCompletionCertificate', markupStart);
    assert.ok(markupStart >= 0 && markupEnd > markupStart, 'course-only markup renderer should exist');
    const renderCourseMarkup = vm.runInNewContext(
        '(' + courseScript.slice(markupStart, markupEnd).trim() + ')',
        {
            certificateEscape: value => String(value == null ? '' : value)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#039;')
        }
    );
    const rendered = renderCourseMarkup({
        studentName: 'A Student',
        enrollmentNumber: '0131AD231067',
        courseTitle: 'Intro to <AI>',
        issueDate: '2026-12-25'
    });
    assert.match(rendered, /class="certificate-course-banner"[^>]*>[\s\S]*COURSE TITLE<\/span><strong class="certificate-course-title">/);
    assert.match(rendered, /class="certificate-details"/);
    assert.equal((rendered.match(/<table\b/g) || []).length, 1);
    assert.doesNotMatch(rendered, /Course Details|about:blank/);
    assert.match(rendered, /class="certificate-banner-logo" src="assets\/jnct-banner-logo\.webp"/);
    assert.match(rendered, /class="certificate-watermark" src="assets\/jnct-watermark-emblem\.webp"/);
    assert.match(rendered, /This certificate is proudly presented to/);
    assert.match(rendered, /of the Department of Computer Science &amp; Engineering \(Artificial Intelligence &amp; Data Science\), JNCT, Bhopal, for successfully completing an 8-week online course\./);
    assert.match(rendered, /Course Duration<\/th><td>8 Weeks/);
    assert.match(rendered, /Department<\/th><td>Artificial Intelligence &amp; Data Science/);
    assert.match(rendered, /Course Mode<\/th><td>Online/);
    assert.match(rendered, /Issue Date<\/th><td>2026-12-25/);
    assert.match(rendered, /Institution<\/th><td>JNCT, Bhopal/);
    assert.equal((rendered.match(/<tr><th scope="row">/g) || []).length, 5);
    assert.match(rendered, /We appreciate the dedication, commitment and enthusiasm demonstrated during the course and wish the student continued success in future academic and professional endeavors\./);
    assert.match(rendered, /Prof\. Ravinder Tanwar/);
    assert.match(rendered, /HOD, CSE \(AI&amp;DS\)/);
    assert.match(rendered, /Intro to &lt;AI&gt;/);
    assert.match(rendered, /certificate-footer-signature-line"><\/span>[\s\S]*Prof\. Ravinder Tanwar/);
    assert.doesNotMatch(rendered, /Verified Online Certification|JNCT Completions Portal|certificate-portal/);
    assert.match(rendered, /ONLINE COURSE COMPLETION/);
    assert.match(rendered, /CERTIFICATE OF COMPLETION/);
    assert.match(rendered, /Enrollment Number:<\/strong>/);
    assert.match(rendered, /<th scope="col">Course Detail<\/th><th scope="col">Information<\/th>/);
    assert.doesNotMatch(rendered, /achievement-|ach-cert-/);
    assert.match(courseCssBlock[1], /\.certificate-banner-logo\s*\{/);
    assert.match(courseCssBlock[1], /\.certificate-watermark\s*\{[^}]*opacity:\s*0\.05/);

    let printedDocument = '';
    const popup = {
        document: {
            open() {},
            write(markup) { printedDocument = markup; },
            close() {}
        },
        focus() {}
    };
    const context = {
        document: {
            querySelector: selector => selector ===
                'style[data-bundle-source="css/course-completion-certificate.css"]'
                ? { textContent: courseStyles }
                : null,
            styleSheets: []
        },
        window: { open: () => popup }
    };
    vm.runInNewContext(bundledCourseScript[1], context);
    context.window.renderCourseCertificate({
        completedWeeks: [1, 2, 3, 4, 5, 6, 7, 8],
        studentName: 'A Student',
        enrollmentNumber: '0131AD231067',
        courseTitle: 'Intro to AI',
        issueDate: '2026-12-25'
    });
    assert.match(printedDocument, /<head>[\s\S]*<style>[\s\S]*\.certificate-page/);
    assert.match(printedDocument, /@page\s*\{\s*size:\s*A4 portrait;\s*margin:\s*10mm/);
    assert.match(printedDocument, /-webkit-print-color-adjust:exact!important/);
    assert.match(printedDocument, /print-color-adjust:exact!important/);
    assert.match(printedDocument, /@page\{size:A4 portrait;margin:8mm\}/);
    assert.match(printedDocument, /\.cert-toolbar\{position:sticky;top:0;z-index:10;display:flex;flex-wrap:wrap/);
    assert.match(printedDocument, /@media\(max-width:600px\)\{\.cert-toolbar/);
    assert.match(printedDocument, /@media print[\s\S]*?\.cert-toolbar\{display:none!important\}/);
    assert.match(printedDocument, /Print \/ Save PDF/);
    assert.match(printedDocument, /onclick="window\.print\(\)"/);
    assert.match(printedDocument, /class="cert-save" onclick="downloadCertificateCopy\(\)">Download HTML/);
    assert.match(printedDocument, /onclick="window\.close\(\)">Close/);
    assert.match(printedDocument, /function downloadCertificateCopy\(\)[\s\S]*?new Blob\(/);
    assert.match(printedDocument, /\.certificate-shell \.certificate-page \.certificate-watermark\{display:block!important;visibility:visible!important;position:absolute!important;top:50%!important;left:50%!important;[\s\S]*opacity:\.07!important/);
    assert.match(printedDocument, /width:194mm!important;height:281mm!important;min-height:281mm!important;padding:8mm 9mm!important/);
    assert.match(printedDocument, /certificate-details th,\.certificate-shell \.certificate-details td\{padding:2\.5mm 3\.7mm!important;border:1px solid #526579!important\}/);
    assert.match(printedDocument, /certificate-footer\{justify-content:flex-end!important;gap:0!important;margin-top:auto!important;padding:6mm 0 3mm!important\}/);
    assert.match(printedDocument, /certificate-signatory\{width:100%!important;max-width:90mm!important;flex:0 1 90mm!important;margin-left:auto!important;align-items:flex-end!important;text-align:right!important;line-height:1\.55!important\}/);
    assert.match(printedDocument, /class="certificate-banner-logo" src="data:image\/webp;base64,/);
    assert.match(printedDocument, /class="certificate-watermark" src="data:image\/webp;base64,/);
    assert.doesNotMatch(printedDocument, /Verified Online Certification|JNCT Completions Portal/);
    assert.match(printedDocument, /AUTHORIZED SIGNATORY/);
    assert.match(printedDocument, /onclick="window\.print\(\)"/);
    assert.match(printedDocument, /class="certificate-page"/);
});

test('faculty certificate access is wired through the role-aware UI, API, and backend', () => {
    const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
    const api = fs.readFileSync(path.join(root, 'js', 'api.js'), 'utf8');
    const certificateScript = fs.readFileSync(path.join(root, 'js', 'certificates.js'), 'utf8');
    const backend = fs.readFileSync(path.join(root, 'code.gs'), 'utf8');

    const coursesPosition = index.indexOf('id="btnMyCourses"');
    const studentCertificatesPosition = index.indexOf('id="btnStudentCertificates"');
    const generalInfoPosition = index.indexOf('General Info');
    assert.ok(coursesPosition >= 0 && coursesPosition < studentCertificatesPosition);
    assert.ok(studentCertificatesPosition < generalInfoPosition);
    assert.match(index, /id="certificatesNav"[\s\S]*?id="btnCertificates"/);
    assert.match(index, /id="certificateAccessPanel"[\s\S]*?Faculty Certificate Access/);
    assert.match(index, /id="certificateLockedState"[\s\S]*?Locked — Request access from HOD\/Admin/);
    assert.match(index, /id="certificateAssignedEventHint"[\s\S]*?Assigned by HOD\/Admin/);
    assert.match(certificateScript, /placeholder="e\.g\., Fest Competition"/);

    assert.match(api, /'getCertificateAccessList'/);
    assert.match(api, /'updateCertificateAccess'/);
    assert.match(certificateScript, /apiCall\('getCertificateAccessList'/);
    assert.match(certificateScript, /apiCall\('updateCertificateAccess'/);
    assert.match(certificateScript, /eventInput\.readOnly = isFaculty && certAccess && Boolean\(assignedEvent\)/);
    assert.match(certificateScript, /certificateIssueForm'\)\.addEventListener\('reset'/);
    assert.match(app, /certificatesNav'\)\.classList\.toggle\('hidden', !\['FACULTY', 'MENTOR', 'HOD', 'ADMIN'\]\.includes\(role\)\)/);

    assert.match(backend, /const CERTIFICATE_ACCESS_HEADERS_ = \['CertAccess', 'AssignedEvent'\]/);
    assert.match(backend, /function getCertificateAccessList_\(session\)/);
    assert.match(backend, /function updateCertificateAccess_\(p, session\)/);
    assert.match(backend, /function requireFacultyCertificateAccess_\(session\)/);
    assert.match(backend, /function requireAssignedCertificateEvent_\(access, eventName\)/);
    assert.match(backend, /requireAssignedCertificateEvent_\(access, eventName\)/);
    assert.match(backend, /requireAssignedCertificateEvent_\(access, val_\(record, \['eventname'\]\)\)/);
});
