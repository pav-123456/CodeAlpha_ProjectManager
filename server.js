const { WebSocketServer } = require('ws');
const { app, run, get, all, auth, userFor, text, fail, start } = require('./common')(`
CREATE TABLE IF NOT EXISTS projects(id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE IF NOT EXISTS members(project_id INTEGER, user_id INTEGER, PRIMARY KEY(project_id,user_id));
CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY, project_id INTEGER, title TEXT, status TEXT DEFAULT 'todo', assignee INTEGER, priority TEXT DEFAULT 'medium', due TEXT DEFAULT '', details TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS comments(id INTEGER PRIMARY KEY, task_id INTEGER, user_id INTEGER, body TEXT);
CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY, project_id INTEGER, message TEXT);
CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY, user_id INTEGER, message TEXT);`);
let wss;
const isMember = (p, u) => get('SELECT 1 FROM members WHERE project_id=? AND user_id=?', p, u);
const check = (p, u) => isMember(p, u) ? p : fail(403, 'You are not in this project');
const task = (req) => {
  const t = get('SELECT * FROM tasks WHERE id=?', Number(req.params.id)) || fail(404, 'Task not found');
  check(t.project_id, req.user.id); return t;
};
const notify = (user, from, msg) => user && user !== from && run('INSERT INTO notes(user_id,message) VALUES(?,?)', user, msg);
const changed = (pid) => wss.clients.forEach((c) => c.userId && isMember(pid, c.userId) && c.send('changed'));
const log = (req, pid, what) => run('INSERT INTO activity(project_id,message) VALUES(?,?)', pid, `${req.user.username} ${what}`);
const owner = (pid) => get('SELECT user_id FROM members WHERE project_id=? ORDER BY rowid LIMIT 1', pid).user_id;
app.get('/api/projects', auth, (req, res) => res.json(all('SELECT p.* FROM projects p JOIN members m ON m.project_id=p.id WHERE m.user_id=?', req.user.id)));
app.post('/api/projects', auth, (req, res) => {
  const id = Number(run('INSERT INTO projects(name) VALUES(?)', text(req.body.name, 80)).lastInsertRowid);
  run('INSERT INTO members VALUES(?,?)', id, req.user.id); res.json({ id });
});
app.get('/api/projects/:id', auth, (req, res) => {
  const id = check(Number(req.params.id), req.user.id);
  res.json({ ...get('SELECT * FROM projects WHERE id=?', id),
    members: all('SELECT u.id, u.username FROM users u JOIN members m ON m.user_id=u.id WHERE project_id=?', id),
    tasks: all('SELECT * FROM tasks WHERE project_id=?', id), owner: owner(id),
    activity: all('SELECT message FROM activity WHERE project_id=? ORDER BY id DESC LIMIT 15', id) });
});
app.post('/api/projects/:id/members', auth, (req, res) => {
  const id = check(Number(req.params.id), req.user.id);
  const u = get('SELECT id FROM users WHERE username=?', text(req.body.username, 30)) || fail(404, 'No user with that name');
  if (run('INSERT OR IGNORE INTO members VALUES(?,?)', id, u.id).changes) notify(u.id, req.user.id, `${req.user.username} added you to a project`);
  changed(id); res.json({});
});
app.post('/api/projects/:id/tasks', auth, (req, res) => {
  const id = check(Number(req.params.id), req.user.id);
  run('INSERT INTO tasks(project_id,title) VALUES(?,?)', id, text(req.body.title, 120));
  log(req, id, `added task "${req.body.title}"`);
  changed(id); res.json({});
});
app.patch('/api/tasks/:id', auth, (req, res) => {
  const t = task(req), status = req.body.status ?? t.status;
  const assignee = req.body.assignee === undefined ? t.assignee : Number(req.body.assignee) || null;
  if (!['todo', 'doing', 'done'].includes(status)) fail(400, 'Invalid status');
  if (assignee) check(t.project_id, assignee);
  run('UPDATE tasks SET status=?, assignee=? WHERE id=?', status, assignee, t.id);
  log(req, t.project_id, `updated "${t.title}" (${status})`);
  if (assignee !== t.assignee) notify(assignee, req.user.id, `${req.user.username} assigned you "${t.title}"`);
  changed(t.project_id); res.json({});
});
app.get('/api/tasks/:id/comments', auth, (req, res) => res.json(all('SELECT c.body, u.username FROM comments c JOIN users u ON u.id=c.user_id WHERE task_id=? ORDER BY c.id', task(req).id)));
app.post('/api/tasks/:id/comments', auth, (req, res) => {
  const t = task(req);
  run('INSERT INTO comments(task_id,user_id,body) VALUES(?,?,?)', t.id, req.user.id, text(req.body.body, 500));
  notify(t.assignee, req.user.id, `${req.user.username} commented on "${t.title}"`);
  changed(t.project_id); res.json({});
});
app.get('/api/notes', auth, (req, res) => res.json(all('SELECT * FROM notes WHERE user_id=? ORDER BY id DESC LIMIT 10', req.user.id)));
app.put('/api/tasks/:id', auth, (req, res) => {
  const t = task(req), { priority, due, details } = req.body;
  if (!['low', 'medium', 'high'].includes(priority) || !/^(\d{4}-\d\d-\d\d)?$/.test(due)) fail(400, 'Invalid priority or date');
  run('UPDATE tasks SET priority=?, due=?, details=? WHERE id=?', priority, due, String(details || '').slice(0, 1000), t.id);
  changed(t.project_id); res.json({});
});
app.delete('/api/tasks/:id', auth, (req, res) => {
  const t = task(req);
  run('DELETE FROM comments WHERE task_id=?', t.id); run('DELETE FROM tasks WHERE id=?', t.id);
  changed(t.project_id); res.json({});
});
app.delete('/api/projects/:id/members/:user', auth, (req, res) => {
  const id = check(Number(req.params.id), req.user.id), user = Number(req.params.user);
  if (owner(id) !== req.user.id || user === req.user.id) fail(403, 'Only the owner can remove other members');
  run('DELETE FROM members WHERE project_id=? AND user_id=?', id, user);
  run('UPDATE tasks SET assignee=NULL WHERE project_id=? AND assignee=?', id, user);
  log(req, id, 'removed a member'); changed(id); res.json({});
});
wss = new WebSocketServer({ server: start(3003), maxPayload: 1024 });
wss.on('connection', (ws) => ws.on('message', (m) => { ws.userId = userFor(m.toString())?.id; }));
