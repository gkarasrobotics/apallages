const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
app.use(express.json());

const DATA_DIR = path.join(__dirname, 'data');
const sessions = new Map();

function readJson(file) {
    const p = path.join(DATA_DIR, file);
    if (!fs.existsSync(p)) return null;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
}
function writeJson(file, data) {
    fs.writeFileSync(path.join(DATA_DIR, file), JSON.stringify(data, null, 2), 'utf8');
}
function getUserById(id) {
    return readJson('users.json').find(u => u.id === id);
}

function auth(req, res, next) {
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    if (!token || !sessions.has(token)) return res.status(401).json({ error: 'Μη εξουσιοδοτημένη πρόσβαση' });
    req.userId = sessions.get(token);
    next();
}
function adminOnly(req, res, next) {
    const u = getUserById(req.userId);
    if (!u || u.role !== 'admin') return res.status(403).json({ error: 'Απαιτούνται δικαιώματα διαχειριστή' });
    next();
}

const send = (file) => (req, res) => res.sendFile(path.join(__dirname, file));
app.get('/', send('index.html'));
app.get('/app.js', send('app.js'));
app.get('/manifest.json', send('manifest.json'));
app.get('/sw.js', send('sw.js'));
app.get('/icon.svg', send('icon.svg'));

app.get('/api/users', (req, res) => {
    const users = readJson('users.json');
    res.json(users.map(u => ({ id: u.id, name: u.name, rank: u.rank, role: u.role })));
});

app.post('/api/login', (req, res) => {
    const { userId, password } = req.body;
    const user = readJson('users.json').find(u => u.id === userId && u.password === password);
    if (!user) return res.status(401).json({ error: 'Λάθος κωδικός!' });
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, user.id);
    res.json({ id: user.id, name: user.name, rank: user.rank, role: user.role, token });
});

app.post('/api/logout', (req, res) => {
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    sessions.delete(token);
    res.json({ ok: true });
});

app.post('/api/register', (req, res) => {
    const { name, rank, password } = req.body;
    if (!name || !password) return res.status(400).json({ error: 'Συμπληρώστε όνομα και κωδικό!' });
    if (password.length < 4) return res.status(400).json({ error: 'Ο κωδικός πρέπει να έχει τουλάχιστον 4 χαρακτήρες!' });
    const users = readJson('users.json');
    if (users.some(u => u.name.toLowerCase() === name.toLowerCase())) return res.status(400).json({ error: 'Υπάρχει ήδη χρήστης!' });
    const newUser = { id: Date.now(), name, rank: rank || 'Χωρίς βαθμό', password, role: 'user' };
    users.push(newUser);
    writeJson('users.json', users);
    res.json({ id: newUser.id, name: newUser.name, rank: newUser.rank, role: newUser.role });
});

app.get('/api/settings', (req, res) => res.json(readJson('settings.json')));

app.get('/api/users-full', auth, adminOnly, (req, res) => {
    res.json(readJson('users.json'));
});

app.post('/api/users', auth, adminOnly, (req, res) => {
    const { name, rank, password } = req.body;
    if (!name || !password) return res.status(400).json({ error: 'Συμπληρώστε όνομα και κωδικό!' });
    const users = readJson('users.json');
    if (users.some(u => u.name.toLowerCase() === name.toLowerCase())) return res.status(400).json({ error: 'Υπάρχει ήδη!' });
    const newUser = { id: Date.now(), name, rank: rank || 'Χωρίς βαθμό', password, role: 'user' };
    users.push(newUser);
    writeJson('users.json', users);
    res.json(newUser);
});

app.delete('/api/users/:id', auth, adminOnly, (req, res) => {
    const id = parseInt(req.params.id);
    const users = readJson('users.json');
    const user = users.find(u => u.id === id);
    if (!user) return res.status(404).json({ error: 'Δεν βρέθηκε' });
    if (user.role === 'admin') return res.status(400).json({ error: 'Δεν επιτρέπεται' });
    writeJson('users.json', users.filter(u => u.id !== id));
    const data = readJson('data.json');
    delete data[id];
    writeJson('data.json', data);
    res.json({ ok: true });
});

app.post('/api/service-types', auth, (req, res) => {
    const { label } = req.body;
    const settings = readJson('settings.json');
    if (settings.serviceTypes.some(t => t.toLowerCase() === label.toLowerCase())) return res.status(400).json({ error: 'Υπάρχει ήδη!' });
    settings.serviceTypes.push(label);
    writeJson('settings.json', settings);
    res.json(settings.serviceTypes);
});

app.delete('/api/service-types/:index', auth, (req, res) => {
    const idx = parseInt(req.params.index);
    const settings = readJson('settings.json');
    if (settings.serviceTypes.length <= 1) return res.status(400).json({ error: 'Τελευταίο είδος' });
    settings.serviceTypes.splice(idx, 1);
    writeJson('settings.json', settings);
    res.json(settings.serviceTypes);
});

app.post('/api/leave-types', auth, (req, res) => {
    const { label } = req.body;
    const settings = readJson('settings.json');
    if (settings.leaveTypes.some(t => t.label.toLowerCase() === label.toLowerCase())) return res.status(400).json({ error: 'Υπάρχει ήδη!' });
    settings.leaveTypes.push({ key: 'custom_' + Date.now(), label, quota: null });
    writeJson('settings.json', settings);
    res.json(settings.leaveTypes);
});

app.delete('/api/leave-types/:key', auth, (req, res) => {
    const { key } = req.params;
    if (['kanoniki','special'].includes(key)) return res.status(400).json({ error: 'Δεν επιτρέπεται!' });
    const settings = readJson('settings.json');
    settings.leaveTypes = settings.leaveTypes.filter(t => t.key !== key);
    writeJson('settings.json', settings);
    const data = readJson('data.json');
    Object.keys(data).forEach(uid => {
        if (data[uid].leaves) data[uid].leaves = data[uid].leaves.filter(l => l.type !== key);
        if (data[uid].leaveTotals) delete data[uid].leaveTotals[key];
    });
    writeJson('data.json', data);
    res.json({ ok: true });
});

app.get('/api/data/:userId', auth, (req, res) => {
    const targetId = parseInt(req.params.userId);
    const me = getUserById(req.userId);
    if (me.role !== 'admin' && targetId !== req.userId) return res.status(403).json({ error: 'Δεν επιτρέπεται' });
    const data = readJson('data.json');
    res.json(data[targetId] || { apallages: [], leaves: [], leaveTotals: {} });
});

app.get('/api/all-data', auth, adminOnly, (req, res) => res.json(readJson('data.json')));

app.post('/api/apallages', auth, (req, res) => {
    const { userId, apallagi } = req.body;
    const me = getUserById(req.userId);
    if (me.role !== 'admin' && userId !== req.userId) return res.status(403).json({ error: 'Δεν επιτρέπεται' });
    const data = readJson('data.json');
    if (!data[userId]) data[userId] = { apallages: [], leaves: [], leaveTotals: {} };
    data[userId].apallages.push(apallagi);
    writeJson('data.json', data);
    res.json(apallagi);
});

app.delete('/api/apallages/:userId/:id', auth, (req, res) => {
    const { userId, id } = req.params;
    const me = getUserById(req.userId);
    if (me.role !== 'admin' && parseInt(userId) !== req.userId) return res.status(403).json({ error: 'Δεν επιτρέπεται' });
    const data = readJson('data.json');
    if (!data[userId]) return res.status(404).json({ error: 'not found' });
    data[userId].apallages = data[userId].apallages.filter(a => String(a.id) !== String(id));
    writeJson('data.json', data);
    res.json({ ok: true });
});

app.post('/api/leaves', auth, (req, res) => {
    const { userId, leave } = req.body;
    const me = getUserById(req.userId);
    if (me.role !== 'admin' && userId !== req.userId) return res.status(403).json({ error: 'Δεν επιτρέπεται' });
    const data = readJson('data.json');
    if (!data[userId]) data[userId] = { apallages: [], leaves: [], leaveTotals: {} };
    data[userId].leaves.push(leave);
    writeJson('data.json', data);
    res.json(leave);
});

app.put('/api/leaves/:userId/:id', auth, (req, res) => {
    const { userId, id } = req.params;
    const me = getUserById(req.userId);
    if (me.role !== 'admin' && parseInt(userId) !== req.userId) return res.status(403).json({ error: 'Δεν επιτρέπεται' });
    const { start, end, taken, previousYear } = req.body;
    const data = readJson('data.json');
    if (!data[userId]) return res.status(404).json({ error: 'not found' });
    const leave = data[userId].leaves.find(l => String(l.id) === String(id));
    if (!leave) return res.status(404).json({ error: 'not found' });
    leave.start = start;
    leave.end = end;
    leave.taken = taken;
    leave.previousYear = previousYear;
    writeJson('data.json', data);
    res.json(leave);
});

app.delete('/api/leaves/:userId/:id', auth, (req, res) => {
    const { userId, id } = req.params;
    const me = getUserById(req.userId);
    if (me.role !== 'admin' && parseInt(userId) !== req.userId) return res.status(403).json({ error: 'Δεν επιτρέπεται' });
    const data = readJson('data.json');
    if (!data[userId]) return res.status(404).json({ error: 'not found' });
    data[userId].leaves = data[userId].leaves.filter(l => String(l.id) !== String(id));
    writeJson('data.json', data);
    res.json({ ok: true });
});

app.put('/api/leave-totals/:userId/:key', auth, (req, res) => {
    const { userId, key } = req.params;
    const me = getUserById(req.userId);
    if (me.role !== 'admin' && parseInt(userId) !== req.userId) return res.status(403).json({ error: 'Δεν επιτρέπεται' });
    const { value } = req.body;
    const data = readJson('data.json');
    if (!data[userId]) data[userId] = { apallages: [], leaves: [], leaveTotals: {} };
    if (!data[userId].leaveTotals) data[userId].leaveTotals = {};
    data[userId].leaveTotals[key] = value;
    writeJson('data.json', data);
    res.json({ ok: true });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`✅ Server: http://localhost:${PORT}`));