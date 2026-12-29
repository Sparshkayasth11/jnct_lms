const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
const api = fs.readFileSync(path.join(root, 'js', 'api.js'), 'utf8');
const backend = fs.readFileSync(path.join(root, 'code.gs'), 'utf8');
const styles = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

test('launcher exposes SDG and Credits tiles, with only Instagram and About Dept in the info strip', () => {
    const launcherStart = html.indexOf('<section id="portalLauncherView"');
    const launcherEnd = html.indexOf('</section>', launcherStart);
    const launcher = html.slice(launcherStart, launcherEnd);
    const infoStart = launcher.indexOf('<div class="home-info-row">');
    const infoEnd = launcher.indexOf('</div>', infoStart);
    const infoStrip = launcher.slice(infoStart, infoEnd);

    assert.match(launcher, /showPortalResource\('sdg'\)[\s\S]*?>SDG<\/span>/);
    assert.match(launcher, /showPortalResource\('credits'\)[\s\S]*?>Credits<\/span>/);
    assert.match(infoStrip, /Instagram/);
    assert.match(infoStrip, /About Dept/);
    assert.doesNotMatch(infoStrip, /Credits/);
});

test('eight public resource views load sheet-backed records and refresh explicitly', () => {
    [
        'timetable', 'events', 'projects', 'scheme-syllabus', 'academic-calendar',
        'training-placement', 'co-po-pso', 'sdg'
    ].forEach(tabKey => {
        const key = tabKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        assert.match(app, new RegExp("['\"]?" + key + "['\"]?:\\s*\\{[^}]*action:\\s*['\"]getPortalTabItems['\"][^}]*tabKey:\\s*['\"]" + key + "['\"]"));
    });
    assert.match(api, /'getPortalTabItems'/);
    assert.match(app, /function renderPortalTabItems\(items\)/);
    assert.match(app, /portalEmptyState\('No records uploaded yet\.'\)/);
    assert.match(html, /onclick="refreshPortalResourceView\(\)"/);
    assert.match(app, /async function refreshPortalResourceView\(\)/);
    assert.match(app, /stale\('getPortalTabItems'\)[\s\S]*?showPortalResource\(activePortalResource\)/);
    assert.match(app, /credits:[\s\S]*?embeddedRenderer:\s*renderPortalCredits/);
    assert.doesNotMatch(app.slice(app.indexOf("credits: {"), app.indexOf("\n};", app.indexOf("credits: {"))), /action:|tabKey:/);
    assert.match(app, /if \(typeof config\.embeddedRenderer === 'function'\)[\s\S]*?portalResourceLoading[\s\S]*?config\.embeddedRenderer\(\)[\s\S]*?return;/);
});

test('mobile launcher and resource headers stay compact, and credits text stays within cards', () => {
    const creditsMobileEnd = styles.lastIndexOf('@media (max-width: 380px)');
    const mobileStyles = styles.slice(styles.lastIndexOf('@media (max-width: 640px)', creditsMobileEnd));
    assert.match(mobileStyles, /#homeScreen \.home-header\s*\{[^}]*min-height:\s*64px[^}]*flex-direction:\s*row/);
    assert.match(mobileStyles, /#homeScreen \.home-nav > a,[\s\S]*?#homeScreen \.home-nav-link\s*\{\s*display:\s*none/);
    assert.match(mobileStyles, /#homeScreen \.home-tiles-grid\s*\{[^}]*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    assert.match(mobileStyles, /#portalResourceBackRow\s*\{[^}]*flex-wrap:\s*wrap[^}]*gap:\s*8px/);
    assert.match(mobileStyles, /portal-credits-stack-card p,[\s\S]*?portal-credits-stack-card code[\s\S]*?overflow-wrap:\s*anywhere[\s\S]*?word-break:\s*break-word/);
    assert.match(mobileStyles, /\.portal-credit-meta\s*\{[^}]*white-space:\s*nowrap/);
});

test('phone tab strips stay single-line and launcher tiles and controls fit their wrappers', () => {
    const mobileStyles = styles.slice(styles.lastIndexOf('@media (max-width: 640px)'));
    assert.match(mobileStyles, /#mentorInternshipProjectsPanel \[role="tablist"\][\s\S]*?flex-wrap:\s*nowrap[\s\S]*?overflow-x:\s*auto[\s\S]*?-webkit-overflow-scrolling:\s*touch/);
    assert.match(mobileStyles, /\.exam-workflow-tab[\s\S]*?padding:\s*7px 10px[\s\S]*?font-size:\s*12\.5px[\s\S]*?white-space:\s*nowrap/);
    assert.match(mobileStyles, /#homeScreen \.home-tiles-grid\s*\{[^}]*gap:\s*8px/);
    assert.match(mobileStyles, /#homeScreen \.home-tile\s*\{[^}]*min-height:\s*90px[^}]*padding:\s*11px 8px/);
    assert.match(mobileStyles, /#homeScreen \.home-tile:last-child:nth-child\(odd\)\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/);
    assert.match(mobileStyles, /#dashboardScreen input,[\s\S]*?max-width:\s*100%/);
    assert.match(mobileStyles, /\.mentor-ip-table-scroll,[\s\S]*?overflow-x:\s*auto[\s\S]*?-webkit-overflow-scrolling:\s*touch/);
    assert.match(mobileStyles, /#dashboardScreen \.glass-card[\s\S]*?padding:\s*12px/);
});

test('backing out of visitor registration restores the launcher instead of leaving the modal over an empty resource view', () => {
    const launcherStart = app.indexOf('function showPortalLauncher() {');
    const launcherEnd = app.indexOf('\nfunction showLmsLogin()', launcherStart);
    const closeStart = app.indexOf('function closeStudyVisitorProfile() {');
    const closeEnd = app.indexOf('\nasync function submitStudyVisitorProfile', closeStart);
    assert.ok(launcherStart >= 0 && launcherEnd > launcherStart);
    assert.ok(closeStart >= 0 && closeEnd > closeStart);

    let modalHidden = false;
    let launcherShown = false;
    const context = {
        portalResourceRequestId: 0,
        activePortalResource: 'study-materials',
        document: { body: { style: {} } },
        window: { scrollTo() {} },
        setPortalElementHidden(id, hidden) {
            if (id === 'studyVisitorModal') modalHidden = hidden;
            if (id === 'portalLauncherView') launcherShown = !hidden;
        },
        getStudyVisitorProfile: () => null,
        showPortalLauncher() {
            modalHidden = true;
            launcherShown = true;
        },
        $: () => ({ classList: { add() { modalHidden = true; } } })
    };
    vm.createContext(context);
    vm.runInContext(app.slice(launcherStart, launcherEnd) +
        app.slice(closeStart, closeEnd) +
        '\nthis.openLauncher = showPortalLauncher; this.closeVisitor = closeStudyVisitorProfile;', context);

    context.openLauncher();
    assert.equal(modalHidden, true);
    assert.equal(launcherShown, true);
    assert.equal(context.activePortalResource, '');

    modalHidden = false;
    launcherShown = false;
    context.activePortalResource = 'study-materials';
    context.closeVisitor();
    assert.equal(modalHidden, true);
    assert.equal(launcherShown, true);
});

test('public resource cards preserve optional links and show the required empty state', () => {
    const rendererStart = app.indexOf('function renderPortalTabItems(items) {');
    const rendererEnd = app.indexOf('\nfunction renderPortalResource(', rendererStart);
    assert.ok(rendererStart >= 0 && rendererEnd > rendererStart);
    const content = { innerHTML: '' };
    const context = {
        $: () => content,
        esc: value => String(value == null ? '' : value).replace(/[&<>"']/g, character => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[character]),
        portalValue: (item, names) => {
            for (const name of names) {
                if (item[name] != null && String(item[name]).trim()) return String(item[name]).trim();
            }
            return '';
        },
        safeUrl: value => /^https:\/\//i.test(String(value || '')) ? String(value) : '#',
        portalResourceLink: item => item.url || '',
        portalEmptyState: message => '<p>' + message + '</p>'
    };
    vm.createContext(context);
    vm.runInContext(app.slice(rendererStart, rendererEnd) +
        '\nthis.renderItems = renderPortalTabItems;', context);

    context.renderItems([
        { title: 'No link', category: 'Developer' },
        { title: 'Linked item', url: 'https://example.org/resource', badge: 'NEW' }
    ]);
    assert.match(content.innerHTML, /No link/);
    assert.match(content.innerHTML, /Linked item/);
    assert.match(content.innerHTML, /href="https:\/\/example\.org\/resource"/);
    assert.doesNotMatch(content.innerHTML, /href="#"/);

    context.renderItems([]);
    assert.equal(content.innerHTML, '<p>No records uploaded yet.</p>');
});

test('Credits public view renders embedded contributor data, guidance, acknowledgements, and tools without links', () => {
    const dataStart = app.indexOf('const PORTAL_CREDIT_STUDENTS = [');
    const rendererStart = app.indexOf('function renderPortalCredits() {');
    const rendererEnd = app.indexOf('\nfunction getStudyVisitorProfile()', rendererStart);
    assert.ok(dataStart >= 0 && rendererStart > dataStart && rendererEnd > rendererStart);
    const context = {
        esc: value => String(value == null ? '' : value).replace(/[&<>"']/g, character => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[character]),
        portalValue: (item, names) => {
            for (const name of names) {
                if (item[name] != null && String(item[name]).trim()) return String(item[name]).trim();
            }
            return '';
        },
        desktopPortalInitials: name => String(name).trim().split(/\s+/).slice(0, 2)
            .map(part => part.charAt(0).toUpperCase()).join('')
    };
    vm.createContext(context);
    vm.runInContext(app.slice(dataStart, app.indexOf('const PORTAL_RESOURCES', dataStart)) +
        app.slice(rendererStart, rendererEnd) +
        '\nthis.renderCredits = renderPortalCredits;', context);

    const populated = context.renderCredits();
    [
        'Digital Department LMS',
        'VERSION 1.0.0', 'CONCEPT &amp; DIRECTION',
        'Prof. Ravinder Tanwar', 'HOD - CSE - AI &amp; Data Science',
        'Faculty Lead', 'Student Team', 'SS', 'Sparsh Srivastava',
        'Lead Developer &amp; System Architecture', '0131AD231067',
        'Guided by', 'Prof. Ravinder Tanwar (HOD - CSE - AI &amp; Data Science)',
        'End-to-end portal UI, Apps Script sync, role workflows, embed build &amp; deployment',
        'DATA INPUT &amp; ACKNOWLEDGEMENTS',
        'All CSE - AI &amp; Data Science - TGs and subject teachers of JNCT CSE - AI &amp; Data Science Department',
        'TOOLS &amp; STACK USED', 'Google Apps Script', 'Backend API &amp; Sheet Sync',
        'Google Sheets', 'Database &amp; Role Tabs', 'Google Sites', 'Portal Hosting &amp; Embed',
        'HTML5 / CSS3 / JavaScript', 'UI, Light/Dark Theme &amp; State',
        'Node.js', 'build-embed.js', 'node --test',
        'VS Code'
    ].forEach(text => assert.ok(populated.includes(text), 'Credits view should include ' + text));
    assert.equal((populated.match(/Sparsh Srivastava/g) || []).length, 1);
    assert.match(populated, /portal-credit-meta tabular-nums/);
    assert.doesNotMatch(populated, /Sem 5|semester/);
    assert.doesNotMatch(populated, /href=/);
    assert.doesNotMatch(populated, /Git &amp; GitHub|GitHub Copilot|Gemini/);
    assert.match(styles, /grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(210px,\s*1fr\)\)/);
    assert.match(styles, /portal-credits-contributor:hover[\s\S]*?transform:\s*translateY\(-2px\)/);
    assert.match(styles, /html\[data-portal-theme="dark"\] \.portal-credits-layout/);
});

test('DESTOP has its dedicated portal manager and backend-protected sheet actions', () => {
    const managerTabs = Array.from(html.matchAll(/data-desktop-portal-tab="([^"]+)"/g), match => match[1]);
    assert.deepEqual(managerTabs, [
        'timetable', 'events', 'projects', 'scheme-syllabus', 'academic-calendar',
        'training-placement', 'co-po-pso', 'sdg', 'instagram'
    ]);
    const navStart = html.indexOf('<div id="desktopPortalNav"');
    const navEnd = html.indexOf('</div>', navStart);
    const adminStart = html.indexOf('<div id="adminPanel"');
    const adminEnd = html.indexOf('</div>', adminStart);
    assert.ok(navStart >= 0 && navEnd > navStart);
    assert.match(html.slice(navStart, navEnd), /data-desktop-portal-tab="instagram"/);
    assert.doesNotMatch(html.slice(adminStart, adminEnd), /data-desktop-portal-tab="instagram"/);
    assert.match(app, /if \(role === 'DESTOP'\) \{\s*\$\('desktopPortalNav'\)\.classList\.remove\('hidden'\)/);
    assert.match(html, /id="desktopPortalItemForm"/);
    assert.match(html, /id="desktopInstagramForm" onsubmit="saveDesktopInstagramConfig\(event\)"/);
    assert.match(html, /id="desktopInstagramUrl" type="url" required pattern="https\?:\/\/\.\+"/);
    assert.match(html, /id="desktopInstagramLabel" type="text"/);
    assert.match(html, /id="desktopInstagramSave"[^>]*>[\s\S]*?Save Changes/);
    assert.match(app, /function validPortalInstagramUrl\(value\)/);
    assert.match(app, /apiCall\('saveInstagramPortalConfig'/);
    assert.match(app, /portalInstagramConfigCache = null;[\s\S]*?loadPortalInstagramConfig\(true\)/);
    assert.doesNotMatch(html, /data-desktop-portal-tab="credits"|desktopPortalCredits/);
    assert.doesNotMatch(app, /desktopPortalCredits|creditsTab/);
    assert.doesNotMatch(backend.slice(backend.indexOf('const DESKTOP_PORTAL_TABS_'), backend.indexOf('};', backend.indexOf('const DESKTOP_PORTAL_TABS_'))), /credits:/);
    assert.match(styles, /portal-credits-contributor/);
    assert.match(styles, /portal-credits-hero/);
    assert.match(html, /id="desktopPortalItems"/);
    assert.match(app, /function showDesktopPortalTab\(tabKey, refresh\)/);
    assert.match(app, /function saveDesktopPortalItem\(event\)/);
    assert.match(app, /function deleteDesktopPortalItemFromButton\(button\)/);
    assert.match(backend, /'DESTOP', 'ADMIN', 'HOD'/);
    assert.match(backend, /function ensureDesktopPortalSheets\(\)/);
    assert.match(backend, /function getPortalTabItems_\(/);
    assert.match(backend, /function savePortalTabItem_\(/);
    assert.match(backend, /function deletePortalTabItem_\(/);
    assert.match(backend, /function saveInstagramPortalConfig_\(p, session\) \{[\s\S]*?sessionRole_\(session\) !== 'DESTOP'/);
});

test('Instagram settings validate URLs and persist only for DESTOP while public config reads them', () => {
    const appDeclaration = app.match(/function validPortalInstagramUrl\(value\) \{[\s\S]*?\n\}/);
    const applyDeclaration = app.match(/function applyPortalInstagramConfig\(config\) \{[\s\S]*?\n\}/);
    assert.ok(appDeclaration);
    assert.ok(applyDeclaration);
    const elements = {
        homeInstagramLink: { href: '' },
        homeInstagramLabel: { textContent: '' }
    };
    const appContext = { $: id => elements[id] };
    vm.createContext(appContext);
    vm.runInContext(appDeclaration[0] + '\n' + applyDeclaration[0] +
        '\nthis.validInstagramUrl = validPortalInstagramUrl;' +
        'this.applyInstagramConfig = applyPortalInstagramConfig;', appContext);
    assert.equal(appContext.validInstagramUrl('https://www.instagram.com/jnct.example'), true);
    assert.equal(appContext.validInstagramUrl('http://instagram.example/page'), true);
    assert.equal(appContext.validInstagramUrl('ftp://instagram.example/page'), false);
    assert.equal(appContext.validInstagramUrl('https://'), false);
    appContext.applyInstagramConfig({
        url: 'https://www.instagram.com/jnct.example',
        label: '@jnct.example'
    });
    assert.equal(elements.homeInstagramLink.href, 'https://www.instagram.com/jnct.example');
    assert.equal(elements.homeInstagramLabel.textContent, 'Instagram · @jnct.example');
    appContext.applyInstagramConfig({ url: '', label: '' });
    assert.equal(elements.homeInstagramLink.href, 'https://www.instagram.com/');
    assert.equal(elements.homeInstagramLabel.textContent, 'Instagram');

    const properties = Object.create(null);
    const context = {
        console,
        PropertiesService: {
            getScriptProperties: () => ({
                getProperty: key => properties[key] || '',
                setProperty: (key, value) => { properties[key] = value; }
            })
        },
        ContentService: {
            MimeType: { JSON: 'application/json' },
            createTextOutput: text => ({ text, setMimeType() { return this; } })
        }
    };
    vm.createContext(context);
    vm.runInContext(backend, context);
    const saved = context.dispatchAction_('saveInstagramPortalConfig', {
        url: 'https://www.instagram.com/jnct.example',
        label: '@jnct.example'
    }, { role: 'DESTOP' });
    assert.equal(saved.success, true);
    assert.deepEqual(JSON.parse(JSON.stringify(context.getPortalConfig_())).config.instagram, {
        url: 'https://www.instagram.com/jnct.example',
        label: '@jnct.example'
    });
    assert.throws(() => context.dispatchAction_('saveInstagramPortalConfig', {
        url: 'javascript:alert(1)'
    }, { role: 'DESTOP' }), /valid Instagram URL/i);
    ['ADMIN', 'HOD', 'FACULTY'].forEach(role => {
        assert.throws(() => context.dispatchAction_('saveInstagramPortalConfig', {
            url: 'https://www.instagram.com/other'
        }, { role }), /DESTOP portal manager/i);
    });

    context.readSession_ = () => ({ role: 'DESTOP' });
    const post = JSON.parse(context.doPost({
        parameter: {},
        postData: { contents: JSON.stringify({
            action: 'saveInstagramPortalConfig',
            token: 'destop-token',
            url: 'http://instagram.example/jnct',
            label: 'Department Instagram'
        }) }
    }).text);
    assert.equal(post.success, true);
    assert.equal(properties.PORTAL_INSTAGRAM_URL, 'http://instagram.example/jnct');
    assert.equal(properties.PORTAL_INSTAGRAM_LABEL, 'Department Instagram');
});
