const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const KEY = 'user:' + location.port;
let me = JSON.parse(localStorage.getItem(KEY) || 'null');
async function api(url, body, method = body ? 'POST' : 'GET') {
  const r = await fetch('/api' + url, { method, body: body && JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (me?.token || '') } });
  const data = await r.json();
  if (r.status === 401) { localStorage.removeItem(KEY); me = null; }
  if (!r.ok) throw new Error(data.error);
  return data;
}
onunhandledrejection = (e) => alert(e.reason.message);
const loginView = () => `<section><h2>Log in or register</h2><input id="u" placeholder="Username">
<input id="p" type="password" placeholder="Password (6+ characters)">
<button onclick="enter('login')">Log in</button> <button onclick="enter('register')">Register</button></section>`;
async function enter(mode) {
  me = await api('/' + mode, { username: $('#u').value, password: $('#p').value });
  localStorage.setItem(KEY, JSON.stringify(me));
  render();
}
async function logout() { await api('/logout', {}).catch(() => {}); localStorage.removeItem(KEY); me = null; location.hash = ''; render(); }
function passwordForm() {
  $('#app').innerHTML = `<section><h2>Change password</h2><input id="old" type="password" placeholder="Current password"><input id="new" type="password" placeholder="New password"><button onclick="savePassword()">Save</button></section>`;
}
async function savePassword() { await api('/password', { old: $('#old').value, password: $('#new').value }); alert('Password changed'); render(); }
