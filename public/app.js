let open = null, socket;
async function act(url, body, method) { await api(url, body, method); document.querySelectorAll('#app input').forEach((i) => i.value = i.defaultValue); render(); }
function connect() {
  if (socket || !me) return;
  socket = new WebSocket(location.origin.replace('http', 'ws'));
  socket.onopen = () => socket.send(me.token);
  socket.onmessage = () => render();
  socket.onclose = () => { socket = null; setTimeout(connect, 2000); };
}
function toggle(id) { open = open === id ? null : id; render(); }
function edit(id) { act('/tasks/' + id, { priority: $('#pr' + id).value, due: $('#du' + id).value, details: $('#de' + id).value }, 'PUT'); }
function drop(e, status) { e.preventDefault(); const id = +e.dataTransfer.getData('text'); if (id) act('/tasks/' + id, { status }, 'PATCH'); }
let find = '', mine = false;
async function render() {
  if (!me) { $('#nav').innerHTML = '<b>CodeAlpha Projects</b>'; $('#app').innerHTML = loginView(); return; }
  connect();
  $('#nav').innerHTML = `<b>CodeAlpha Projects</b><a href="#">Projects</a><a href="javascript:void 0" onclick="passwordForm()">Password</a><a href="#" onclick="logout();socket?.close()">Log out ${esc(me.username)}</a>`;
  const id = +location.hash.slice(1);
  const notes = await api('/notes');
  let html;
  if (!id) {
    html = `<section><input id="name" placeholder="New project name"><button onclick="act('/projects',{name:$('#name').value})">Create project</button></section>` +
      (await api('/projects')).map((p) => `<section><a href="#${p.id}">${esc(p.name)}</a></section>`).join('');
  } else {
    const p = await api('/projects/' + id);
    const comments = p.tasks.some((t) => t.id === open) ? await api(`/tasks/${open}/comments`) : [];
    const card = (t) => `<article draggable="true" ondragstart="event.dataTransfer.setData('text','${t.id}')"><b>${esc(t.title)}</b>
      <p>${t.priority} priority${t.due ? `, due ${t.due}` : ''}</p><p>${esc(t.details)}</p>
      <select aria-label="Status" onchange="act('/tasks/${t.id}',{status:this.value},'PATCH')">${['todo', 'doing', 'done'].map((s) => `<option ${s === t.status ? 'selected' : ''}>${s}</option>`).join('')}</select>
      <select aria-label="Assignee" onchange="act('/tasks/${t.id}',{assignee:this.value},'PATCH')"><option value="">Unassigned</option>${p.members.map((m) => `<option value="${m.id}" ${m.id === t.assignee ? 'selected' : ''}>${esc(m.username)}</option>`).join('')}</select>
      <button onclick="toggle(${t.id})">Details and comments</button> <button onclick="confirm('Delete this task?') && act('/tasks/${t.id}',null,'DELETE')">Delete</button>
      ${open === t.id ? `<select id="pr${t.id}" aria-label="Priority">${['low', 'medium', 'high'].map((x) => `<option ${x === t.priority ? 'selected' : ''}>${x}</option>`).join('')}</select>
      <input id="du${t.id}" type="date" aria-label="Due date" value="${t.due}"><input id="de${t.id}" placeholder="Description" value="${esc(t.details)}"><button onclick="edit(${t.id})">Save details</button>` : ''}${open === t.id ? comments.map((c) => `<p><b>${esc(c.username)}</b> ${esc(c.body)}</p>`).join('') +
      `<input id="c${t.id}" placeholder="Write a comment"><button onclick="act('/tasks/${t.id}/comments',{body:$('#c${t.id}').value})">Send</button>` : ''}</article>`;
    html = `<h2>${esc(p.name)}</h2><p>${p.tasks.filter((t) => t.status === 'done').length} of ${p.tasks.length} tasks done</p><progress max="${p.tasks.length || 1}" value="${p.tasks.filter((t) => t.status === 'done').length}"></progress><p>Members: ${p.members.map((m) => esc(m.username) + (p.owner === me.id && m.id !== me.id ? ` <button onclick="act('/projects/${id}/members/${m.id}',null,'DELETE')">Remove</button>` : '')).join(', ')}</p>
      <input id="find" placeholder="Filter tasks, then press Enter" value="${esc(find)}" onchange="find=this.value;render()"><button onclick="mine=!mine;render()">${mine ? 'Show all tasks' : 'Show my tasks'}</button>
      <section><input id="member" placeholder="Username to invite"><button onclick="act('/projects/${id}/members',{username:$('#member').value})">Add member</button>
      <input id="title" placeholder="Task title"><button onclick="act('/projects/${id}/tasks',{title:$('#title').value})">Add task</button></section>
      <div class="grid">${[['todo', 'To do'], ['doing', 'In progress'], ['done', 'Done']].map(([s, label]) => `<div ondragover="event.preventDefault()" ondrop="drop(event,'${s}')"><h3>${label}</h3>${p.tasks.filter((t) => t.status === s && t.title.toLowerCase().includes(find.toLowerCase()) && (!mine || t.assignee === me.id)).map(card).join('')}</div>`).join('')}</div>` + `<section><h3>Activity</h3>${p.activity.map((a) => `<p>${esc(a.message)}</p>`).join('') || '<p>No activity yet.</p>'}</section>`;
  }
  // keep half-typed text when a live update redraws the page
  const typed = [...document.querySelectorAll('#app input[id]')].filter((i) => i.value !== i.defaultValue).map((i) => [i.id, i.value]);
  $('#app').innerHTML = html + (notes.length ? `<section><h3>Notifications</h3>${notes.map((n) => `<p>${esc(n.message)}</p>`).join('')}</section>` : '');
  typed.forEach(([i, v]) => { const el = document.getElementById(i); if (el) el.value = v; });
}
onhashchange = render; render();
