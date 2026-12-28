const express = require('express'), crypto = require('crypto'), path = require('path');
const { DatabaseSync } = require('node:sqlite');
module.exports = (schema) => {
  const db = new DatabaseSync(path.join(__dirname, 'data.db'));
  db.exec(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE COLLATE NOCASE, salt TEXT, hash TEXT);
  CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER);` + schema);
  const run = (s, ...a) => db.prepare(s).run(...a);
  const get = (s, ...a) => db.prepare(s).get(...a);
  const all = (s, ...a) => db.prepare(s).all(...a);
  const app = express();
  const hits = new Map();
  setInterval(() => hits.clear(), 60000).unref();
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
    if (['/api/login', '/api/register'].includes(req.path)) {
      const n = (hits.get(req.ip) || 0) + 1; hits.set(req.ip, n);
      if (n > 20) return res.status(429).json({ error: 'Too many attempts. Wait a minute.' });
    }
    next();
  });
  app.use(express.json());
  app.use(express.static(path.join(__dirname, 'public')));
  app.use('/api', (req, res, next) => { req.body = req.body || {}; next(); });
  const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
  const text = (v, max = 2000) => (typeof v === 'string' && v.trim()) ? v.trim().slice(0, max) : fail(400, 'Please fill in all fields');
  const userFor = (t) => get('SELECT u.id, u.username FROM sessions s JOIN users u ON u.id=s.user_id WHERE token=?', String(t || ''));
  const auth = (req, res, next) => {
    req.user = userFor((req.headers.authorization || '').slice(7));
    req.user ? next() : res.status(401).json({ error: 'Please log in' });
  };
  const hash = (p, salt) => crypto.scryptSync(p, salt, 32).toString('hex');
  const session = (id, username) => {
    const token = crypto.randomBytes(24).toString('hex');
    run('INSERT INTO sessions VALUES(?,?)', token, id);
    return { token, id, username };
  };
  app.post('/api/register', (req, res) => {
    const u = text(req.body.username, 30), p = text(req.body.password, 100);
    if (p.length < 6) fail(400, 'Password needs at least 6 characters');
    if (get('SELECT 1 FROM users WHERE username=?', u)) fail(409, 'Username is taken');
    const salt = crypto.randomBytes(16).toString('hex');
    const r = run('INSERT INTO users(username,salt,hash) VALUES(?,?,?)', u, salt, hash(p, salt));
    res.json(session(Number(r.lastInsertRowid), u));
  });
  app.post('/api/login', (req, res) => {
    const user = get('SELECT * FROM users WHERE username=?', text(req.body.username, 30));
    if (!user || hash(text(req.body.password, 100), user.salt) !== user.hash) fail(401, 'Wrong username or password');
    res.json(session(user.id, user.username));
  });
  app.post('/api/logout', auth, (req, res) => { run('DELETE FROM sessions WHERE token=?', req.headers.authorization.slice(7)); res.json({}); });
  app.post('/api/password', auth, (req, res) => {
    const u = get('SELECT * FROM users WHERE id=?', req.user.id), p = text(req.body.password, 100);
    if (hash(text(req.body.old, 100), u.salt) !== u.hash) fail(400, 'Current password is wrong');
    if (p.length < 6) fail(400, 'Password needs at least 6 characters');
    const salt = crypto.randomBytes(16).toString('hex');
    run('UPDATE users SET salt=?, hash=? WHERE id=?', salt, hash(p, salt), u.id);
    run('DELETE FROM sessions WHERE user_id=? AND token<>?', u.id, req.headers.authorization.slice(7));
    res.json({});
  });
  const start = (port) => {
    app.use((e, req, res, next) => res.status(e.status || 500).json({ error: e.status ? e.message : 'Server error' }));
    return app.listen(process.env.PORT || port, () => console.log(`Open http://localhost:${process.env.PORT || port}`));
  };
  return { app, db, run, get, all, auth, userFor, text, fail, start };
};
