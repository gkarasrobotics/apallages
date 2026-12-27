let currentUser = null;
let authToken = null;
let allUsers = [];
let allUsersFull = [];
let settings = { serviceTypes: [], leaveTypes: [] };
let userData = { apallages: [], leaves: [], leaveTotals: {} };
let editingLeaveId = null;
let deferredPrompt = null;

async function api(method, url, body, opts = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (authToken && !opts.noAuth) headers['Authorization'] = 'Bearer ' + authToken;
    const fetchOpts = { method, headers };
    if (body !== undefined) fetchOpts.body = JSON.stringify(body);
    const res = await fetch(url, fetchOpts);
    if (res.status === 401) { forceLogout(); throw new Error('Έληξε η σύνδεση'); }
    if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Σφάλμα διακομιστή' }));
        throw new Error(err.error || 'Σφάλμα');
    }
    return res.json();
}

function escapeHtml(s) {
    if (s === null || s === undefined) return '';
    return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
function isPreviousYearDate(d) {
    if (!d) return false;
    return parseInt(d.split('-')[0], 10) < new Date().getFullYear();
}
function isCoreLeaveType(k) { return k === 'kanoniki'; }
function getLeaveTypeByKey(k) { return settings.leaveTypes.find(t => t.key === k); }
function downloadFile(content, filename, mimeType) {
    const blob = mimeType.indexOf('csv') !== -1
        ? new Blob(['\ufeff' + content], { type: mimeType })
        : new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = filename;
    document.body.appendChild(link); link.click();
    document.body.removeChild(link); URL.revokeObjectURL(url);
}
function forceLogout() {
    authToken = null; currentUser = null;
    sessionStorage.removeItem('token');
    document.getElementById('mainApp').classList.add('hidden');
    document.getElementById('loginScreen').classList.remove('hidden');
    document.getElementById('passwordInput').value = '';
}

async function init() {
    try {
        allUsers = await api('GET', '/api/users', undefined, { noAuth: true });
        settings = await api('GET', '/api/settings', undefined, { noAuth: true });
        populateLoginUsers();
        const savedToken = sessionStorage.getItem('token');
        if (savedToken) {
            authToken = savedToken;
            try {
                await api('GET', `/api/data/${sessionStorage.getItem('uid')}`);
                const savedUser = JSON.parse(sessionStorage.getItem('user') || 'null');
                if (savedUser) {
                    currentUser = savedUser;
                    showApp();
                }
            } catch (e) {
                sessionStorage.clear(); authToken = null;
            }
        }
    } catch (e) {
        console.error(e);
        alert('Σφάλμα σύνδεσης: ' + e.message);
    }
}

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
}
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    document.getElementById('installBtn').style.display = 'inline-flex';
});
window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    document.getElementById('installBtn').style.display = 'none';
});
async function installPWA() {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') document.getElementById('installBtn').style.display = 'none';
    deferredPrompt = null;
}

function populateLoginUsers() {
    const select = document.getElementById('loginUserSelect');
    select.innerHTML = allUsers.map(u => `<option value="${u.id}">${escapeHtml(u.name)} (${escapeHtml(u.rank)})</option>`).join('');
}
function showRegister() {
    document.getElementById('loginScreen').classList.add('hidden');
    document.getElementById('registerScreen').classList.remove('hidden');
}
function showLogin() {
    document.getElementById('registerScreen').classList.add('hidden');
    document.getElementById('loginScreen').classList.remove('hidden');
    document.getElementById('passwordInput').value = '';
    populateLoginUsers();
}
async function login() {
    const userId = parseInt(document.getElementById('loginUserSelect').value);
    const password = document.getElementById('passwordInput').value;
    try {
        const user = await api('POST', '/api/login', { userId, password }, { noAuth: true });
        currentUser = user;
        authToken = user.token;
        sessionStorage.setItem('token', user.token);
        sessionStorage.setItem('uid', user.id);
        sessionStorage.setItem('user', JSON.stringify({ id: user.id, name: user.name, rank: user.rank, role: user.role }));
        showApp();
    } catch (e) { alert(e.message); }
}
function showApp() {
    document.getElementById('loginScreen').classList.add('hidden');
    document.getElementById('registerScreen').classList.add('hidden');
    document.getElementById('mainApp').classList.remove('hidden');
    document.getElementById('displayUser').textContent = currentUser.name;
    document.getElementById('displayRank').textContent = currentUser.rank;
    document.getElementById('adminTab').style.display = currentUser.role === 'admin' ? 'block' : 'none';
    loadUserData();
    if (currentUser.role === 'admin') {
        loadUsersFull();
        populateAdminUserSelect();
    }
}
async function registerUser() {
    const name = document.getElementById('regName').value.trim();
    const rank = document.getElementById('regRank').value.trim();
    const pass = document.getElementById('regPass').value;
    const passConfirm = document.getElementById('regPassConfirm').value;
    if (!name || !pass) { alert('Συμπληρώστε ονοματεπώνυμο και κωδικό!'); return; }
    if (pass !== passConfirm) { alert('Οι κωδικοί δεν ταιριάζουν!'); return; }
    try {
        await api('POST', '/api/register', { name, rank, password: pass }, { noAuth: true });
        alert('Η εγγραφή ολοκληρώθηκε! Μπορείτε να συνδεθείτε.');
        document.getElementById('regName').value = '';
        document.getElementById('regRank').value = '';
        document.getElementById('regPass').value = '';
        document.getElementById('regPassConfirm').value = '';
        allUsers = await api('GET', '/api/users', undefined, { noAuth: true });
        showLogin();
    } catch (e) { alert(e.message); }
}
async function logout() {
    try { await api('POST', '/api/logout'); } catch (e) {}
    sessionStorage.clear();
    location.reload();
}

function showTab(tabName, btn) {
    document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.getElementById(tabName).classList.add('active');
    if (btn) btn.classList.add('active');
}

function populateServiceTypeSelect() {
    const sel = document.getElementById('serviceType');
    const cur = sel.value;
    sel.innerHTML = '<option value="">Επιλέξτε...</option>' +
        settings.serviceTypes.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('');
    if (cur && settings.serviceTypes.includes(cur)) sel.value = cur;
}
function populateLeaveTypeSelect() {
    const sel = document.getElementById('leaveType');
    const cur = sel.value;
    sel.innerHTML = settings.leaveTypes.map(t => `<option value="${t.key}">${escapeHtml(t.label)}</option>`).join('');
    if (cur && settings.leaveTypes.some(t => t.key === cur)) sel.value = cur;
    toggleLeaveFields();
}

async function loadUserData() {
    userData = await api('GET', `/api/data/${currentUser.id}`);
    if (!userData.apallages) userData.apallages = [];
    if (!userData.leaves) userData.leaves = [];
    if (!userData.leaveTotals) userData.leaveTotals = {};
    populateServiceTypeSelect();
    populateLeaveTypeSelect();
    renderServiceTypesList();
    renderLeaveTypesList();
    renderApallages();
    renderLeaves();
    updateStats();
}
async function loadUsersFull() {
    try {
        allUsersFull = await api('GET', '/api/users-full');
        renderUsers();
    } catch (e) { console.error(e); }
}

async function addApallagi() {
    const serviceType = document.getElementById('serviceType').value;
    const execDate = document.getElementById('execDate').value;
    const receiveDate = document.getElementById('receiveDate').value;
    const observations = document.getElementById('observations').value;
    if (!serviceType || !execDate || !receiveDate) { alert('Συμπληρώστε όλα τα υποχρεωτικά πεδία!'); return; }
    const apallagi = { id: Date.now(), serviceType, execDate, receiveDate, observations };
    try {
        await api('POST', '/api/apallages', { userId: currentUser.id, apallagi });
        await loadUserData();
        document.getElementById('serviceType').value = '';
        document.getElementById('execDate').value = '';
        document.getElementById('receiveDate').value = '';
        document.getElementById('observations').value = '';
    } catch (e) { alert(e.message); }
}
async function deleteApallagi(id) {
    if (!confirm('Διαγραφή απαλλαγής;')) return;
    try {
        await api('DELETE', `/api/apallages/${currentUser.id}/${id}`);
        await loadUserData();
    } catch (e) { alert(e.message); }
}
function renderApallages() {
    document.getElementById('apallagesTable').innerHTML = userData.apallages.map(a => `
        <tr>
            <td data-label="Υπηρεσία"><strong>${escapeHtml(a.serviceType)}</strong></td>
            <td data-label="Εκτέλεση">${a.execDate}</td>
            <td data-label="Λήψη">${a.receiveDate}</td>
            <td data-label="Παρατηρήσεις">${escapeHtml(a.observations || '-')}</td>
            <td data-label="" class="no-print"><button class="btn btn-danger btn-sm" onclick="deleteApallagi(${a.id})">Διαγραφή</button></td>
        </tr>`).join('');
}

function toggleLeaveFields() {
    const typeKey = document.getElementById('leaveType').value;
    const typeObj = getLeaveTypeByKey(typeKey);
    const isCore = isCoreLeaveType(typeKey);
    document.getElementById('specialReasonGroup').classList.toggle('hidden', isCore);
    const showTotal = typeObj && typeObj.quota === null;
    document.getElementById('leaveTotalGroup').classList.toggle('hidden', !showTotal);
    const startInput = document.getElementById('leaveStart');
    const hint = document.getElementById('leaveStartHint');
    if (isCore) { startInput.required = true; hint.style.display = 'none'; }
    else { startInput.required = false; hint.style.display = 'block'; }
    if (showTotal && currentUser) {
        document.getElementById('leaveTotalInput').value = userData.leaveTotals[typeKey] || 0;
    }
}
async function addLeave() {
    const type = document.getElementById('leaveType').value;
    const start = document.getElementById('leaveStart').value;
    const days = parseInt(document.getElementById('leaveDays').value);
    const reason = document.getElementById('specialReason').value;
    const typeObj = getLeaveTypeByKey(type);
    const isCore = isCoreLeaveType(type);
    if (!days || !typeObj) { alert('Συμπληρώστε τη διάρκεια!'); return; }
    if (isCore && !start) { alert('Συμπληρώστε την ημερομηνία έναρξης!'); return; }
    let taken = true, startVal = start, endVal = '', previousYear = false;
    if (!start) {
        taken = false; startVal = ''; endVal = '';
    } else {
        if (isPreviousYearDate(start)) {
            previousYear = confirm(
                `Η ημερομηνία έναρξης (${start}) είναι προηγουμένου έτους.\n\n` +
                `Να ΜΗΝ προσμετρηθεί στο τρέχον έτος;\n\nOK = Ναι\nCancel = Όχι`
            );
        }
        const used = userData.leaves
            .filter(l => l.type === type && l.taken !== false && !l.previousYear)
            .reduce((s, l) => s + l.days, 0);
        const total = typeObj.quota !== null ? typeObj.quota : (userData.leaveTotals[type] || 0);
        const remaining = total - used;
        if (!previousYear && days > remaining) {
            if (!confirm(`Η διάρκεια (${days}) υπερβαίνει το υπόλοιπο (${remaining}). Να συνεχίσετε;`)) return;
        }
        const endDate = new Date(start);
        endDate.setDate(endDate.getDate() + days - 1);
        endVal = endDate.toISOString().split('T')[0];
    }
    const leave = {
        id: Date.now(), type, start: startVal, days, end: endVal,
        reason: isCore ? '' : reason,
        status: taken ? 'completed' : 'pending',
        taken, previousYear
    };
    try {
        await api('POST', '/api/leaves', { userId: currentUser.id, leave });
        await loadUserData();
        document.getElementById('leaveStart').value = '';
        document.getElementById('leaveDays').value = '';
        document.getElementById('specialReason').value = '';
    } catch (e) { alert(e.message); }
}
async function deleteLeave(id) {
    if (!confirm('Διαγραφή άδειας;')) return;
    try {
        await api('DELETE', `/api/leaves/${currentUser.id}/${id}`);
        await loadUserData();
    } catch (e) { alert(e.message); }
}
function openDateModal(leaveId) {
    const leave = userData.leaves.find(l => l.id === leaveId);
    if (!leave) return;
    editingLeaveId = leaveId;
    const typeObj = getLeaveTypeByKey(leave.type);
    const label = typeObj ? typeObj.label : leave.type;
    document.getElementById('modalLeaveInfo').textContent = `Άδεια: ${label} — ${leave.days} ημέρες`;
    document.getElementById('modalStartDate').value = leave.start || '';
    document.getElementById('dateModal').classList.remove('hidden');
}
function closeDateModal() {
    editingLeaveId = null;
    document.getElementById('dateModal').classList.add('hidden');
}
async function saveLeaveDate() {
    if (editingLeaveId === null) return;
    const start = document.getElementById('modalStartDate').value;
    if (!start) { alert('Επιλέξτε ημερομηνία!'); return; }
    const leave = userData.leaves.find(l => l.id === editingLeaveId);
    if (!leave) { closeDateModal(); return; }
    let previousYear = false;
    if (isPreviousYearDate(start)) {
        previousYear = confirm(
            `Η ημερομηνία (${start}) είναι προηγουμένου έτους.\n\nΝα ΜΗΝ προσμετρηθεί στο τρέχον έτος;\n\nOK = Ναι\nCancel = Όχι`
        );
    }
    const endDate = new Date(start);
    endDate.setDate(endDate.getDate() + leave.days - 1);
    try {
        await api('PUT', `/api/leaves/${currentUser.id}/${leave.id}`, {
            start, end: endDate.toISOString().split('T')[0],
            taken: true, previousYear
        });
        closeDateModal();
        await loadUserData();
    } catch (e) { alert(e.message); }
}
function renderLeaves() {
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('leavesTable').innerHTML = userData.leaves.map(l => {
        const isPending = l.taken === false || !l.start;
        let statusHtml;
        if (isPending) statusHtml = '<span class="badge-pending">⏳ Εκκρεμής</span>';
        else if (l.start <= today && l.end >= today) statusHtml = '<span style="color:#27ae60;font-weight:700;">🟢 Τρέχουσα</span>';
        else if (l.end < today) statusHtml = '<span style="color:#6c757d;">Ολοκληρώθηκε</span>';
        else statusHtml = '<span style="color:#e67e22;">Μελλοντική</span>';
        const t = getLeaveTypeByKey(l.type);
        const label = t ? t.label : l.type;
        let typeText = (!isCoreLeaveType(l.type) && l.reason)
            ? `${escapeHtml(label)} (${escapeHtml(l.reason)})`
            : escapeHtml(label);
        if (l.previousYear) typeText += ' <span class="badge-prev">Προηγ. έτους</span>';
        let actions = '';
        if (isPending) actions += `<button class="btn btn-orange btn-sm" onclick="openDateModal(${l.id})">📅 Ημ/νία</button> `;
        actions += `<button class="btn btn-danger btn-sm" onclick="deleteLeave(${l.id})">Διαγραφή</button>`;
        return `<tr>
            <td data-label="Τύπος">${typeText}</td>
            <td data-label="Έναρξη">${l.start || '—'}</td>
            <td data-label="Διάρκεια">${l.days} ημέρες</td>
            <td data-label="Λήξη">${l.end || '—'}</td>
            <td data-label="Κατάσταση">${statusHtml}</td>
            <td data-label="" class="no-print">${actions}</td>
        </tr>`;
    }).join('');
}

function renderLeaveStats() {
    const grid = document.getElementById('leaveStatsGrid');
    let html = '';
    settings.leaveTypes.forEach(t => {
        const used = userData.leaves
            .filter(l => l.type === t.key && l.taken !== false && !l.previousYear)
            .reduce((s, l) => s + l.days, 0);
        const pendingDays = userData.leaves
            .filter(l => l.type === t.key && l.taken === false)
            .reduce((s, l) => s + l.days, 0);
        const total = t.quota !== null ? t.quota : (userData.leaveTotals[t.key] || 0);
        let remaining = total - used;
        if (remaining < 0) remaining = 0;
        const color = t.key === 'kanoniki'
            ? 'linear-gradient(135deg,#27ae60 0%,#229954 100%)'
            : 'linear-gradient(135deg,#f39c12 0%,#e67e22 100%)';
        const warn = used > total && total > 0
            ? '<div style="color:#fff;background:rgba(0,0,0,0.25);padding:3px 8px;border-radius:4px;margin-top:6px;font-size:11px;">Υπέρβαση!</div>'
            : '';
        const pendingNote = pendingDays > 0
            ? `<div style="font-size:11px;opacity:0.95;margin-top:3px;">⏳ ${pendingDays} ημέρες</div>` : '';
        html += `<div class="stat-card" style="background:${color};">
            <h3>${escapeHtml(t.label)}${t.quota !== null ? ' (' + t.quota + ')' : ''}</h3>
            <div class="number">${remaining}</div>
            <small>Χρήση: ${used}/${total}</small>
            ${pendingNote}${warn}
        </div>`;
    });
    grid.innerHTML = html;
}
function updateStats() {
    const today = new Date();
    const m = today.getMonth(), y = today.getFullYear();
    const todayStr = today.toISOString().split('T')[0];
    document.getElementById('totalApallages').textContent = userData.apallages.length;
    document.getElementById('monthApallages').textContent =
        userData.apallages.filter(a => new Date(a.receiveDate).getMonth() === m).length;
    document.getElementById('yearApallages').textContent =
        userData.apallages.filter(a => new Date(a.receiveDate).getFullYear() === y).length;
    const pending = userData.apallages.filter(a => a.receiveDate > todayStr);
    document.getElementById('pendingApallages').textContent = pending.length;
    document.getElementById('apallagesRemainingMsg').innerHTML = pending.length > 0
        ? `<div class="alert alert-warning">📌 <strong>Υπόλοιπο Απαλλαγών:</strong> ${pending.length} εκκρεμείς.</div>` : '';
    renderLeaveStats();
    const current = userData.leaves.find(l => l.taken !== false && l.start && l.start <= todayStr && l.end >= todayStr);
    const info = document.getElementById('currentLeaveInfo');
    if (current) {
        const t = getLeaveTypeByKey(current.type);
        const label = t ? t.label : current.type;
        info.innerHTML = `<div class="current-leave">⚠️ <strong>Τρέχουσα Άδεια:</strong> ${escapeHtml(label)} (${current.start} → ${current.end}, ${current.days} ημ.)</div>`;
    } else info.innerHTML = '';
}

function renderServiceTypesList() {
    document.getElementById('serviceTypesList').innerHTML = settings.serviceTypes.map((t, i) => `
        <div class="manage-item">
            <span>${escapeHtml(t)}</span>
            ${settings.serviceTypes.length > 1 ? `<button class="btn btn-danger btn-sm" onclick="deleteServiceType(${i})">Διαγραφή</button>` : ''}
        </div>`).join('');
}
async function addServiceType() {
    const val = document.getElementById('newServiceType').value.trim();
    if (!val) { alert('Εισάγετε όνομα!'); return; }
    try {
        settings.serviceTypes = await api('POST', '/api/service-types', { label: val });
        document.getElementById('newServiceType').value = '';
        renderServiceTypesList();
        populateServiceTypeSelect();
    } catch (e) { alert(e.message); }
}
async function deleteServiceType(index) {
    if (!confirm(`Διαγραφή "${settings.serviceTypes[index]}";`)) return;
    try {
        settings.serviceTypes = await api('DELETE', `/api/service-types/${index}`);
        renderServiceTypesList();
        populateServiceTypeSelect();
    } catch (e) { alert(e.message); }
}
function renderLeaveTypesList() {
    const protectedKeys = ['kanoniki', 'special'];
    document.getElementById('leaveTypesList').innerHTML = settings.leaveTypes.map(t => `
        <div class="manage-item">
            <span>${escapeHtml(t.label)} ${t.quota !== null ? '(' + t.quota + ')' : '(οριζόμενο)'}</span>
            ${protectedKeys.includes(t.key)
                ? '<span style="color:#999;font-size:12px;">Προστατευμένο</span>'
                : `<button class="btn btn-danger btn-sm" onclick="deleteLeaveType('${t.key}')">Διαγραφή</button>`}
        </div>`).join('');
}
async function addLeaveType() {
    const label = document.getElementById('newLeaveTypeLabel').value.trim();
    if (!label) { alert('Εισάγετε όνομα!'); return; }
    try {
        settings.leaveTypes = await api('POST', '/api/leave-types', { label });
        document.getElementById('newLeaveTypeLabel').value = '';
        renderLeaveTypesList();
        populateLeaveTypeSelect();
    } catch (e) { alert(e.message); }
}
async function deleteLeaveType(key) {
    if (!confirm('Διαγραφή τύπου άδειας;')) return;
    try {
        await api('DELETE', `/api/leave-types/${key}`);
        settings = await api('GET', '/api/settings');
        await loadUserData();
        if (currentUser.role === 'admin') renderAdminUserData();
    } catch (e) { alert(e.message); }
}
async function saveLeaveTotal() {
    if (!currentUser) return;
    const typeKey = document.getElementById('leaveType').value;
    const typeObj = getLeaveTypeByKey(typeKey);
    if (!typeObj || typeObj.quota !== null) return;
    const val = parseInt(document.getElementById('leaveTotalInput').value) || 0;
    userData.leaveTotals[typeKey] = val;
    try {
        await api('PUT', `/api/leave-totals/${currentUser.id}/${typeKey}`, { value: val });
        updateStats();
    } catch (e) { alert(e.message); }
}

async function addUser() {
    const name = document.getElementById('newUserName').value.trim();
    const rank = document.getElementById('newUserRank').value.trim();
    const pass = document.getElementById('newUserPass').value;
    if (!name || !pass) { alert('Συμπληρώστε όνομα και PIN!'); return; }
    try {
        await api('POST', '/api/users', { name, rank, password: pass });
        document.getElementById('newUserName').value = '';
        document.getElementById('newUserRank').value = '';
        document.getElementById('newUserPass').value = '';
        allUsers = await api('GET', '/api/users', undefined, { noAuth: true });
        populateLoginUsers();
        await loadUsersFull();
        populateAdminUserSelect();
        alert('Ο χρήστης προστέθηκε!');
    } catch (e) { alert(e.message); }
}
async function deleteUser(id) {
    if (currentUser && id === currentUser.id) { alert('Δεν μπορείτε να διαγράψετε τον εαυτό σας!'); return; }
    if (!confirm('Διαγραφή χρήστη και των δεδομένων του;')) return;
    try {
        await api('DELETE', `/api/users/${id}`);
        allUsers = await api('GET', '/api/users', undefined, { noAuth: true });
        populateLoginUsers();
        await loadUsersFull();
        populateAdminUserSelect();
    } catch (e) { alert(e.message); }
}
function renderUsers() {
    const showPins = document.getElementById('showPinsToggle')?.checked || false;
    document.getElementById('usersTable').innerHTML = allUsersFull.map(u => `
        <tr>
            <td data-label="Όνομα">${escapeHtml(u.name)}</td>
            <td data-label="Βαθμός">${escapeHtml(u.rank)}</td>
            <td data-label="Ρόλος">${u.role === 'admin' ? 'Διαχειριστής' : 'Χρήστης'}</td>
            <td data-label="PIN">${showPins
                ? `<span class="pin-box">${escapeHtml(u.password)}</span>`
                : '<span class="pin-hidden">••••••</span>'}</td>
            <td data-label="" class="no-print">${u.role === 'admin' ? '-' : `<button class="btn btn-danger btn-sm" onclick="deleteUser(${u.id})">Διαγραφή</button>`}</td>
        </tr>`).join('');
}
function populateAdminUserSelect() {
    const select = document.getElementById('adminUserSelect');
    select.innerHTML = allUsers.map(u => `<option value="${u.id}">${escapeHtml(u.name)} (${escapeHtml(u.rank)})</option>`).join('');
    renderAdminUserData();
}
async function renderAdminUserData() {
    const userId = parseInt(document.getElementById('adminUserSelect').value);
    const user = allUsers.find(u => u.id === userId);
    if (!user) return;
    const ud = await api('GET', `/api/data/${userId}`);
    const apallages = ud.apallages || [];
    const leaves = ud.leaves || [];
    let summary = '';
    settings.leaveTypes.forEach(t => {
        const used = leaves.filter(l => l.type === t.key && l.taken !== false && !l.previousYear).reduce((s, l) => s + l.days, 0);
        const total = t.quota !== null ? t.quota : (ud.leaveTotals && ud.leaveTotals[t.key]) || 0;
        let rem = total - used; if (rem < 0) rem = 0;
        summary += `${escapeHtml(t.label)}: υπόλοιπο <strong>${rem}</strong> (${used}/${total}) &nbsp;|&nbsp; `;
    });
    const today = new Date().toISOString().split('T')[0];
    const apHtml = apallages.length ? `<table class="responsive"><thead><tr><th>Υπηρεσία</th><th>Εκτέλεση</th><th>Λήψη</th><th>Παρατηρήσεις</th></tr></thead><tbody>${apallages.map(a => `<tr><td data-label="Υπηρεσία">${escapeHtml(a.serviceType)}</td><td data-label="Εκτέλεση">${a.execDate}</td><td data-label="Λήψη">${a.receiveDate}</td><td data-label="Παρατηρήσεις">${escapeHtml(a.observations || '-')}</td></tr>`).join('')}</tbody></table>` : '<p style="color:#666;">Δεν υπάρχουν απαλλαγές.</p>';
    const lvHtml = leaves.length ? `<table class="responsive"><thead><tr><th>Τύπος</th><th>Έναρξη</th><th>Διάρκεια</th><th>Λήξη</th><th>Κατάσταση</th></tr></thead><tbody>${leaves.map(l => {
        const isPending = l.taken === false || !l.start;
        const status = isPending ? '⏳ Εκκρεμής' : (l.start <= today && l.end >= today ? '🟢 Τρέχουσα' : (l.end < today ? 'Ολοκληρώθηκε' : 'Μελλοντική'));
        const t = getLeaveTypeByKey(l.type); const label = t ? t.label : l.type;
        let typeText = (!isCoreLeaveType(l.type) && l.reason) ? `${escapeHtml(label)} (${escapeHtml(l.reason)})` : escapeHtml(label);
        if (l.previousYear) typeText += ' <span class="badge-prev">Προηγ. έτους</span>';
        return `<tr><td data-label="Τύπος">${typeText}</td><td data-label="Έναρξη">${l.start || '—'}</td><td data-label="Διάρκεια">${l.days} ημέρες</td><td data-label="Λήξη">${l.end || '—'}</td><td data-label="Κατάσταση">${status}</td></tr>`;
    }).join('')}</tbody></table>` : '<p style="color:#666;">Δεν υπάρχουν άδειες.</p>';
    document.getElementById('adminUserData').innerHTML = `
        <div class="admin-user-box">
            <h4>👤 ${escapeHtml(user.name)} — ${escapeHtml(user.rank)}</h4>
            <div class="sub">${summary}</div>
            <h4>📋 Απαλλαγές</h4>${apHtml}
            <h4 style="margin-top:20px;">🏖️ Άδειες</h4>${lvHtml}
        </div>`;
}

function buildXlsHtml(bodyHtml) {
    return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
    <head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;}table{border-collapse:collapse;width:100%;margin-top:10px;margin-bottom:20px;}th,td{border:1px solid #333;padding:6px;text-align:left;}th{background:#667eea;color:#fff;}h2,h3,h4{color:#333;}</style>
    </head><body>${bodyHtml}</body></html>`;
}
function exportToExcel(type) {
    const ud = userData;
    let filename = '', body = '';
    if (type === 'apallages') {
        filename = `apallages_${currentUser.name}_${new Date().toISOString().split('T')[0]}.xls`;
        body = `<h2>Απαλλαγές - ${escapeHtml(currentUser.name)}</h2><table><tr><th>Υπηρεσία</th><th>Εκτέλεση</th><th>Λήψη</th><th>Παρατηρήσεις</th></tr>${ud.apallages.map(a => `<tr><td>${escapeHtml(a.serviceType)}</td><td>${a.execDate}</td><td>${a.receiveDate}</td><td>${escapeHtml(a.observations || '-')}</td></tr>`).join('')}</table>`;
    } else {
        filename = `adeies_${currentUser.name}_${new Date().toISOString().split('T')[0]}.xls`;
        const today = new Date().toISOString().split('T')[0];
        body = `<h2>Άδειες - ${escapeHtml(currentUser.name)}</h2><table><tr><th>Τύπος</th><th>Έναρξη</th><th>Διάρκεια</th><th>Λήξη</th><th>Κατάσταση</th></tr>${ud.leaves.map(l => {
            const t = getLeaveTypeByKey(l.type); const label = t ? t.label : l.type;
            const isPending = l.taken === false || !l.start;
            const status = isPending ? 'Εκκρεμής' : (l.start <= today && l.end >= today ? 'Τρέχουσα' : (l.end < today ? 'Ολοκληρώθηκε' : 'Μελλοντική'));
            return `<tr><td>${escapeHtml(label)}</td><td>${l.start || '—'}</td><td>${l.days} ημέρες</td><td>${l.end || '—'}</td><td>${status}</td></tr>`;
        }).join('')}</table>`;
    }
    downloadFile(buildXlsHtml(body), filename, 'application/vnd.ms-excel');
}
function exportToWord(type) {
    const ud = userData;
    const header = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>Εξαγωγή</title><style>body{font-family:Arial,sans-serif;}table{border-collapse:collapse;width:100%;margin-top:20px;}th,td{border:1px solid #333;padding:8px;text-align:left;}th{background-color:#667eea;color:white;}h1{color:#333;}.header-info{background:#f0f0f0;padding:10px;margin-bottom:20px;}</style></head><body><h1>Σύστημα Διαχείρισης Απαλλαγών & Αδειών</h1><div class="header-info"><strong>Χρήστης:</strong> ${escapeHtml(currentUser.name)} | <strong>Βαθμός:</strong> ${escapeHtml(currentUser.rank)} | <strong>Ημ/νία:</strong> ${new Date().toLocaleDateString('el-GR')}</div>`;
    let html = '', filename = '';
    if (type === 'apallages') {
        filename = `apallages_${currentUser.name}_${new Date().toISOString().split('T')[0]}.doc`;
        html = header + `<h2>📋 Απαλλαγές</h2><table><tr><th>Υπηρεσία</th><th>Εκτέλεση</th><th>Λήψη</th><th>Παρατηρήσεις</th></tr>${ud.apallages.map(a => `<tr><td>${escapeHtml(a.serviceType)}</td><td>${a.execDate}</td><td>${a.receiveDate}</td><td>${escapeHtml(a.observations || '-')}</td></tr>`).join('')}</table></body></html>`;
    } else {
        filename = `adeies_${currentUser.name}_${new Date().toISOString().split('T')[0]}.doc`;
        const today = new Date().toISOString().split('T')[0];
        html = header + `<h2>🏖️ Άδειες</h2><table><tr><th>Τύπος</th><th>Έναρξη</th><th>Διάρκεια</th><th>Λήξη</th><th>Κατάσταση</th></tr>${ud.leaves.map(l => {
            const t = getLeaveTypeByKey(l.type); const label = t ? t.label : l.type;
            const isPending = l.taken === false || !l.start;
            const status = isPending ? 'Εκκρεμής' : (l.start <= today && l.end >= today ? 'Τρέχουσα' : (l.end < today ? 'Ολοκληρώθηκε' : 'Μελλοντική'));
            return `<tr><td>${escapeHtml(label)}</td><td>${l.start || '—'}</td><td>${l.days} ημέρες</td><td>${l.end || '—'}</td><td>${status}</td></tr>`;
        }).join('')}</table></body></html>`;
    }
    downloadFile(html, filename, 'application/msword');
}
async function exportAllToExcel() {
    const allData = await api('GET', '/api/all-data');
    let body = `<h2>Πλήρης Αναφορά - ${new Date().toLocaleDateString('el-GR')}</h2>`;
    allUsers.forEach(user => {
        const ud = allData[user.id] || { apallages: [], leaves: [] };
        body += `<h3>${escapeHtml(user.name)} (${escapeHtml(user.rank)})</h3>`;
        body += `<h4>Απαλλαγές</h4><table><tr><th>Υπηρεσία</th><th>Εκτέλεση</th><th>Λήψη</th><th>Παρατηρήσεις</th></tr>${(ud.apallages || []).map(a => `<tr><td>${escapeHtml(a.serviceType)}</td><td>${a.execDate}</td><td>${a.receiveDate}</td><td>${escapeHtml(a.observations || '-')}</td></tr>`).join('')}</table>`;
        body += `<h4>Άδειες</h4><table><tr><th>Τύπος</th><th>Έναρξη</th><th>Διάρκεια</th><th>Λήξη</th></tr>${(ud.leaves || []).map(l => {
            const t = getLeaveTypeByKey(l.type); const label = t ? t.label : l.type;
            return `<tr><td>${escapeHtml(label)}</td><td>${l.start || '—'}</td><td>${l.days} ημέρες</td><td>${l.end || '—'}</td></tr>`;
        }).join('')}</table>`;
    });
    downloadFile(buildXlsHtml(body), `πληρης_αναφορα_${new Date().toISOString().split('T')[0]}.xls`, 'application/vnd.ms-excel');
}
async function exportAllToWord() {
    const allData = await api('GET', '/api/all-data');
    let html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>Πλήρης Αναφορά</title><style>body{font-family:Arial,sans-serif;}table{border-collapse:collapse;width:100%;margin-top:20px;margin-bottom:30px;}th,td{border:1px solid #333;padding:8px;text-align:left;}th{background-color:#667eea;color:white;}h1{color:#333;}h2{color:#667eea;margin-top:30px;}</style></head><body><h1>Πλήρης Αναφορά</h1><p>Ημ/νία: ${new Date().toLocaleDateString('el-GR')}</p>`;
    allUsers.forEach(user => {
        const ud = allData[user.id] || { apallages: [], leaves: [] };
        html += `<h2>👤 ${escapeHtml(user.name)} (${escapeHtml(user.rank)})</h2>`;
        html += `<h3>Απαλλαγές</h3><table><tr><th>Υπηρεσία</th><th>Εκτέλεση</th><th>Λήψη</th><th>Παρατηρήσεις</th></tr>${(ud.apallages || []).map(a => `<tr><td>${escapeHtml(a.serviceType)}</td><td>${a.execDate}</td><td>${a.receiveDate}</td><td>${escapeHtml(a.observations || '-')}</td></tr>`).join('')}</table>`;
        html += `<h3>Άδειες</h3><table><tr><th>Τύπος</th><th>Έναρξη</th><th>Διάρκεια</th><th>Λήξη</th></tr>${(ud.leaves || []).map(l => {
            const t = getLeaveTypeByKey(l.type); const label = t ? t.label : l.type;
            return `<tr><td>${escapeHtml(label)}</td><td>${l.start || '—'}</td><td>${l.days} ημέρες</td><td>${l.end || '—'}</td></tr>`;
        }).join('')}</table>`;
    });
    html += '</body></html>';
    downloadFile(html, `πληρης_αναφορα_${new Date().toISOString().split('T')[0]}.doc`, 'application/msword');
}

document.getElementById('passwordInput').addEventListener('keypress', e => { if (e.key === 'Enter') login(); });
['regPass', 'regPassConfirm'].forEach(id => {
    document.getElementById(id).addEventListener('keypress', e => { if (e.key === 'Enter') registerUser(); });
});
document.getElementById('leaveTotalInput').addEventListener('change', saveLeaveTotal);
document.getElementById('dateModal').addEventListener('click', (e) => {
    if (e.target.id === 'dateModal') closeDateModal();
});

init();