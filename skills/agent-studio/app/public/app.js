// The studio page: keeps the floor plan and the side panel in step with the server.
import { plan, seat, createOffice } from '/office.js'

const $ = s => document.querySelector(s)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`)
const NAMES = { idea: 'idea', queued: 'waiting', working: 'working', to_bench: 'waits to test', in_bench: 'testing', to_review: 'to be checked', reviewing: 'being checked', owner: 'needs you', done: 'done', discarded: 'discarded', failed: 'failed', stopped: 'stopped' }
let S, tab = 'orchestrator', open = null, editing = null, diff = {}, logs = {}, html = '', office, house

const agent = id => S.agents.find(a => a.id === id)
const clock = ms => new Date(ms).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })
const state = t => `<span class="state ${t.status}">${NAMES[t.status]}</span>`
const agentState = a => {
  const mine = S.tasks.filter(t => t.agentId === a.id).map(t => t.status)
  return ['in_bench', 'working', 'owner', 'failed', 'stopped', 'to_bench'].find(s => mine.includes(s)) || (mine.includes('queued') ? 'queued' : 'idle')
}
async function post(name, body) {
  const r = await fetch('/api/' + name, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
  const j = r ? await r.json().catch(() => ({})) : {}
  $('#toast').textContent = r?.ok ? '' : j.error || 'The studio does not answer. Is it running on the studio PC?'
  if (!r?.ok) setTimeout(() => { $('#toast').textContent = '' }, 7000)
  return !!r?.ok
}

// ---- floor plan ----
function floor() {
  if (!house) {
    house = plan(S.studio.departments, S.studio.offices.length > 1)
    try { office = createOffice($('#scene'), house, place) } catch (e) { console.error(e) }
    if (!office) $('#labels').classList.add('flat') // no WebGL2: rooms and agents as a plain list
  }
  const agents = []
  for (const r of house.rooms) S.agents.filter(a => (a.account === 2 ? 'office2' : a.dept) === r.key).forEach((a, seat) => agents.push({ id: a.id, room: r.key, seat, state: agentState(a), a }))
  const waiting = S.tasks.filter(t => t.status === 'owner').length
  const title = r => r.key === 'office2' ? S.studio.offices[1] : r.key === 'desk' ? `Your desk: ${waiting || 'nothing'} to review` : r.key === 'orchestrator' ? `Orchestrator: ${S.orchestrator || 'free'}` : S.depts[r.key].name
  $('h1').textContent = S.studio.name
  $('#labels').innerHTML = house.rooms.map(r => `<button class="room" data-room="${r.key}" title="${esc(title(r))}">${esc(title(r).slice(0, 44))}</button>`).join('')
    + agents.map(x => `<button class="tag ${x.state}" title="${esc(x.a.name)}" data-agent="${x.id}" aria-label="${esc(x.a.name)}, ${NAMES[x.state] || x.state}">${esc(x.a.name)}<small>${NAMES[x.state] || x.state}</small></button>`).join('')
  place.agents = agents
  if (office) office.set({ agents, papers: waiting, orchestrator: !!S.orchestrator })
  place()
}
function place() {
  if (!office || !place.agents) return
  const move = (el, [x, y], up) => { if (el) el.style.transform = `translate(${Math.max(2, Math.min(x, el.parentNode.parentNode.clientWidth - el.offsetWidth - 2))}px, ${Math.max(2, y - up)}px)` }
  for (const r of house.rooms) move($(`[data-room=${r.key}]`), office.at(r.x + 0.2, r.z ? 0.8 : 1.6, r.z + 0.1), 12)
  for (const x of place.agents) {
    const r = house.rooms.find(r => r.key === x.room), [sx, sz] = seat(r, x.seat), el = $(`[data-agent="${x.id}"]`)
    if (!el) continue
    const small = el.offsetHeight === 24, [px, py] = small ? office.at(sx, 1.9, sz) : office.at(sx, 0.35, sz + 0.55) // small: a dot over the head
    move(el, [px - el.offsetWidth / 2, py], small ? 12 : 0)
  }
}

// ---- side panel ----
const options = (list, chosen) => list.map(([v, n]) => `<option value="${v}" ${v == chosen ? 'selected' : ''}>${esc(n)}</option>`).join('')
const depts = () => Object.entries(S.depts).map(([k, d]) => [k, d.name])
const taskForm = id => `<form data-form="task"><h3>${id ? 'New task for ' + esc(agent(id).name) : 'New task'}</h3>
  ${id ? `<input type="hidden" name="agentId" value="${id}">` : `<label>Agent<select id="f-agent" name="agentId">${options(S.agents.map(a => [a.id, `${a.name}, ${S.depts[a.dept].name}${a.account === 2 ? ', ' + S.studio.offices[1] : ''}`]))}</select></label>`}
  <label>What should be done?<textarea id="f-text${id || ''}" name="text" required></textarea></label><div class="row"><button class="main">Start task</button></div></form>`
const taskRow = t => `<button class="item" data-task="${t.id}"><span>${esc(t.title)}<small>${esc(agent(t.agentId)?.name || 'former agent')}, ${esc(S.depts[t.dept].name)}</small></span>${state(t)}</button>`
const say = c => `<p class="say ${c.who}">${esc(c.text)}${c.state ? '\n(waiting for an answer)' : ''}</p>`

const panels = {
  orchestrator: () => `<h2>Orchestrator</h2>
    ${S.chat.slice(-12).map(say).join('') || '<p class="soft">Ask for new agents, hand over a larger plan, or ask how things stand.</p>'}
    <form data-form="ask"><label>Message<textarea id="f-ask" name="text" required></textarea></label><div class="row"><button class="main">Send</button><button type="button" data-do="ideas">Ask for ideas</button></div></form>
    <label class="check"><input type="checkbox" data-set="autoIdeas" ${S.autoIdeas ? 'checked' : ''}>Suggest ideas once when all work is finished</label>${S.studio.bench ? `
    <label class="check"><input type="checkbox" data-set="benchOn" ${S.benchOn ? 'checked' : ''}>Agents may use ${esc(S.studio.bench)} (switch off while you work in it)</label>` : ''}`,
  desk: () => {
    const wait = S.tasks.filter(t => t.status === 'owner'), rules = S.rules.filter(r => r.status === 'suggested'), ideas = S.tasks.filter(t => t.status === 'idea'), broken = S.tasks.filter(t => ['failed', 'stopped'].includes(t.status))
    const part = (name, list) => list.length ? `<section><h3>${name}</h3>${list.join('')}</section>` : ''
    return '<h2>Your desk</h2>' + (part('To review', wait.map(taskRow)) + part('Stopped or failed', broken.map(taskRow)) + part('Suggested rules', rules.map(ruleRow)) + part('Ideas', ideas.map(taskRow)) || '<p class="soft">Nothing waits for you.</p>')
  },
  tasks: () => `<h2>Tasks</h2>${S.agents.length ? taskForm() : ''}<section><h3>All tasks</h3>${S.tasks.slice().reverse().map(taskRow).join('') || '<p class="soft">No tasks yet.</p>'}</section>`,
  team: () => {
    const a = agent(editing) || { model: 'opus', account: 1 }
    return `<h2>Team</h2><section>${S.agents.map(x => `<button class="item" data-agent="${x.id}"><span>${esc(x.name)}<small>${esc(S.depts[x.dept].name)}, ${esc(S.studio.offices[x.account - 1])}, ${x.model}</small></span><span class="state ${agentState(x)}">${NAMES[agentState(x)] || 'idle'}</span></button>`).join('')}</section>
    <form data-form="agent" id="agent-${a.id || 'new'}"><h3>${a.id ? 'Change ' + esc(a.name) : 'New agent'}</h3>${a.id ? `<input type="hidden" name="id" value="${a.id}">` : ''}
    <label>Name<input id="a-name${a.id || ''}" name="name" maxlength="30" required value="${esc(a.name)}"></label>
    <div class="two"><label>Department<select id="a-dept${a.id || ''}" name="dept">${options(depts(), a.dept)}</select></label><label>Office<select id="a-acc${a.id || ''}" name="account">${options(S.studio.offices.map((n, i) => [i + 1, n]), a.account)}</select></label></div>
    <label>Model<select id="a-model${a.id || ''}" name="model">${options(S.models.map(m => [m, m]), a.model)}</select></label>
    <label>What is it good at?<textarea id="a-brief${a.id || ''}" name="brief">${esc(a.brief)}</textarea></label>
    <div class="row"><button class="main">${a.id ? 'Save' : 'Create agent'}</button>${a.id ? '<button type="button" data-do="newagent">Cancel</button>' : ''}</div></form>`
  },
  rules: () => `<h2>What the studio has learned</h2><p class="soft">Agents follow a rule only after you accept it.</p>
    ${['suggested', 'active'].map(s => `<section><h3>${s === 'active' ? 'In use' : 'Suggested'}</h3>${S.rules.filter(r => r.status === s).map(ruleRow).join('') || '<p class="soft">None.</p>'}</section>`).join('')}
    <form data-form="rule"><h3>Add a rule</h3><input type="hidden" name="act" value="add"><label>Rule<textarea id="r-text" name="text" required></textarea></label><label>Applies to<select id="r-dept" name="dept">${options([['all', 'All departments'], ...depts()])}</select></label><div class="row"><button class="main">Add rule</button></div></form>
    <section class="stack"><h3>Which work must wait for you</h3>${Object.entries(S.depts).map(([k, d]) => `<label class="check"><input type="checkbox" data-dept="${k}" ${d.ownerReview ? 'checked' : ''}>${esc(d.name)}</label>`).join('')}<p class="soft">The rest is merged after the orchestrator approves it. Choices, risks, deletions and changes to agent instructions always come to you.</p></section>`,
  agent: () => {
    const a = agent(open)
    if (!a) return '<p>This agent has left.</p>'
    const mine = S.tasks.filter(t => t.agentId === a.id).reverse(), now = mine.find(t => ['working', 'in_bench'].includes(t.status))
    return `<div><h2>${esc(a.name)}</h2><p class="soft">${esc(S.depts[a.dept].name)}, ${esc(S.studio.offices[a.account - 1])}, ${a.model}</p></div><p>${esc(a.brief)}</p>
      <div class="row"><button data-edit="${a.id}">Change</button><button data-fire="${a.id}">Remove</button></div>
      ${now ? `<section class="stack"><h3>Working on: ${esc(now.title)}</h3>${logBox(now.id)}<div class="row"><button data-act="stop" data-id="${now.id}">Stop</button></div></section>` : ''}
      ${taskForm(a.id)}<section><h3>Tasks</h3>${mine.map(taskRow).join('') || '<p class="soft">No tasks yet.</p>'}</section>`
  },
  task: () => {
    const t = S.tasks.find(x => x.id === open)
    if (!t) return '<p>This task is gone.</p>'
    const v = t.review, act = (name, label, main) => `<button data-act="${name}" data-id="${t.id}" ${main ? 'class="main"' : ''}>${label}</button>`
    const ask = t.status === 'owner' ? (v?.question ? v : t.question ? t : null) : null
    return `<div class="row" style="justify-content:space-between"><h2>${esc(t.title)}</h2>${state(t)}</div><p class="soft">${esc(agent(t.agentId)?.name || 'former agent')}, ${esc(S.depts[t.dept].name)}${t.branch ? ', branch ' + esc(t.branch) : ''}${t.merged ? ', merged as ' + esc(t.merged) : ''}</p>
      ${t.error ? `<p class="warn pre">${esc(t.error)}</p>` : ''}${t.note ? `<p class="warn pre">${esc(t.note)}</p>` : ''}
      ${v && ['owner', 'done', 'discarded'].includes(t.status) ? `<section class="stack"><h3>Orchestrator</h3><p class="pre">${esc(v.summary)}</p>${v.risks.map(r => `<p class="warn">Risk: ${esc(r)}</p>`).join('')}</section>` : ''}
      ${ask ? `<section class="stack"><h3>${esc(ask.question)}</h3><div class="row">${ask.options.map(o => `<button data-choose="${esc(o)}" data-id="${t.id}">${esc(o)}</button>`).join('')}</div></section>` : ''}
      ${t.status === 'owner' ? `<div class="stack"><label>Your comment<textarea id="comment-${t.id}"></textarea></label><div class="row">${act('approve', 'Approve and merge', true)}${act('sendback', 'Send back')}${act('discard', 'Discard')}</div></div>` : ''}
      <div class="row">${t.status === 'idea' ? act('start', 'Start', true) + act('discard', 'No thanks') : ''}${['failed', 'stopped'].includes(t.status) ? act('retry', t.status === 'failed' ? 'Try again' : 'Go on', true) + act('discard', 'Discard') : ''}${['queued', 'working', 'to_bench', 'in_bench'].includes(t.status) ? act('stop', 'Stop') : ''}</div>
      ${t.benchNote ? `<p class="warn">${esc(t.benchNote)}</p>` : ''}
      ${t.shots?.length ? `<section class="shots">${t.shots.map((s, i) => { const src = `/shot?id=${t.id}&n=${i}&v=${t.head || ''}`; return `<figure><a href="${src}" target="_blank"><img src="${src}" alt="${esc(s.caption)}"></a><figcaption>${esc(s.caption)}</figcaption></figure>` }).join('')}</section>` : ''}
      ${['to_bench', 'in_bench'].includes(t.status) ? `<p class="soft">To check in ${esc(S.studio.bench)}: ${esc(t.bench)}</p>` : ''}
      ${t.report ? `<details open><summary>Report</summary><p class="pre">${esc(t.report)}</p></details>` : ''}
      ${t.status === 'owner' && t.dir ? `<p class="soft">To look at it yourself, open ${esc(t.dir)}</p>` : ''}
      ${diff.id === t.id && diff.diff ? `<details ${t.status === 'owner' ? 'open' : ''}><summary>Changed files</summary><pre>${esc(diff.stat)}</pre></details><details><summary>Changes line by line</summary><pre>${diff.html}</pre></details>` : ''}
      <details><summary>Task text</summary><p class="pre">${esc(t.text)}</p></details>
      ${t.started ? `<details ${['working', 'in_bench'].includes(t.status) ? 'open' : ''}><summary>Log</summary>${logBox(t.id)}</details>` : ''}`
  },
}
const ruleRow = r => `<div class="item"><span>${esc(r.text)}<small>${r.dept === 'all' ? 'All departments' : esc(S.depts[r.dept].name)}${r.from ? ', from: ' + esc(r.from) : ''}</small></span><span class="row">${r.status === 'suggested' ? `<button class="main" data-rule="accept" data-id="${r.id}">Accept</button>` : ''}<button data-edit-rule="${r.id}">Edit</button><button data-rule="refuse" data-id="${r.id}">${r.status === 'active' ? 'Drop' : 'No'}</button></span></div>`
const logLine = l => `<span><b>${esc(l.who)}</b> ${esc(l.text)}</span>`
const logBox = id => { if (!logs[id]) loadLog(id); return `<pre id="log" data-log="${id}">${(logs[id] || []).map(logLine).join('')}</pre>` }
async function loadLog(id) { logs[id] = []; logs[id] = await fetch('/api/log?id=' + id).then(r => r.json()).catch(() => []); render() }
async function loadDiff(t) {
  const key = t.id + t.status + (t.head || '')
  if (diff.key === key || !['owner', 'done'].includes(t.status)) return
  diff = { key }
  const d = await fetch('/api/diff?id=' + t.id).then(r => r.json()).catch(() => ({}))
  const kind = l => l.startsWith('diff ') ? 'file' : /^\+(?!\+\+)/.test(l) ? 'add' : /^-(?!--)/.test(l) ? 'del' : ''
  diff = { key, id: t.id, stat: d.stat, diff: d.diff, html: (d.diff || '').split('\n').map(l => `<span class="${kind(l)}">${esc(l) || ' '}</span>`).join('') }
  render()
}

function render() {
  if (!S) return
  const waiting = S.tasks.filter(t => t.status === 'owner').length + S.rules.filter(r => r.status === 'suggested').length
  document.title = waiting ? `(${waiting}) ${S.studio.name}` : S.studio.name
  $('#tabs').innerHTML = [['orchestrator', 'Orchestrator'], ['desk', `Your desk${waiting ? ` (${waiting})` : ''}`], ['tasks', 'Tasks'], ['team', 'Team'], ['rules', 'Rules']].map(([k, n]) => `<button data-tab="${k}" ${tab === k ? 'aria-current="page"' : ''}>${n}</button>`).join('')
  $('#meters').innerHTML = S.studio.offices.map((_, i) => {
    const n = i + 1
    const l = S.limits[n], five = l && (l.fiveReset > Date.now() ? l.five : 0), pct = v => Math.round(v * 100) + '%'
    return `<span><b>Account ${n}</b> ${l ? `5 hours ${pct(five)}, week ${pct(l.week || 0)}` : 'not used yet'}${S.held[n] ? ` <span class="held">rests until ${clock(S.held[n])}</span>` : ''}</span>`
  }).join('') + (S.benchNote ? `<span><b>${esc(S.studio.bench)}</b> ${esc(S.benchNote)}</span>` : '')
  const t = tab === 'task' && S.tasks.find(x => x.id === open)
  if (t) loadDiff(t)
  $('aside').classList.toggle('wide', tab === 'task')
  const next = panels[tab]()
  if (next === html) return
  // Keep what the user is typing, what is folded open and where the logs are scrolled.
  const panel = $('#panel'), same = render.tab === tab + open, focus = document.activeElement?.id, top = panel.scrollTop
  const typed = same ? [...panel.querySelectorAll('input[id], textarea[id], select[id]')].map(e => [e.id, e.value, e.selectionStart]) : []
  const folds = same ? [...panel.querySelectorAll('details')].map(d => [d.firstChild.textContent, d.open]) : []
  const box = $('#log'), end = !box || box.scrollTop + box.clientHeight > box.scrollHeight - 30, at = box?.scrollTop
  panel.innerHTML = html = next
  for (const [id, value] of typed) { const e = document.getElementById(id); if (e) e.value = value }
  for (const d of panel.querySelectorAll('details')) { const f = folds.find(f => f[0] === d.firstChild.textContent); if (f) d.open = f[1] }
  const f = typed.find(x => x[0] === focus), e = f && document.getElementById(focus)
  if (e) { e.focus(); if (f[2] != null) e.setSelectionRange?.(f[2], f[2]) }
  if ($('#log')) $('#log').scrollTop = end ? 1e9 : at
  panel.scrollTop = same ? top : tab === 'orchestrator' ? 1e9 : 0
  render.tab = tab + open
}
function go(to, id = null) { tab = to; open = id; html = ''; render(); if (innerWidth <= 900) $('aside').scrollIntoView() }

document.addEventListener('click', async e => {
  const b = e.target.closest('button'), d = b?.dataset
  if (!d) return
  if (d.tab) go(d.tab)
  else if (d.agent) go('agent', +d.agent)
  else if (d.task) go('task', +d.task)
  else if (d.room) go(d.room === 'desk' ? 'desk' : d.room === 'orchestrator' ? 'orchestrator' : 'team')
  else if (d.edit) { editing = +d.edit; go('team'); $('form[data-form=agent]').scrollIntoView() }
  else if (d.do === 'newagent') { editing = null; go('team') }
  else if (d.do === 'ideas') post('ideas', {})
  else if (d.fire) { if (confirm(`Remove ${agent(+d.fire).name} from the team?`) && await post('fire', { id: +d.fire })) go('team') }
  else if (d.rule) post('rule', { id: +d.id, act: d.rule })
  else if (d.editRule) { const r = S.rules.find(x => x.id === +d.editRule), text = prompt('Rule', r.text); if (text?.trim()) post('rule', { id: r.id, act: 'accept', text }) }
  else if (d.choose) { const more = $('#comment-' + d.id)?.value.trim(); if (await post('act', { id: +d.id, act: 'sendback', comment: `My choice: ${d.choose}.${more ? ' ' + more : ''}` })) go('desk') }
  else if (d.act) { b.disabled = true; const ok = await post('act', { id: +d.id, act: d.act, comment: $('#comment-' + d.id)?.value }); b.disabled = false; if (ok && ['approve', 'sendback', 'discard'].includes(d.act)) go('desk') }
})
document.addEventListener('change', e => {
  const d = e.target.dataset
  if (d.set) post('settings', { [d.set]: e.target.checked })
  if (d.dept) post('settings', { dept: d.dept, ownerReview: e.target.checked })
})
document.addEventListener('submit', async e => {
  e.preventDefault()
  const f = e.target, body = Object.fromEntries(new FormData(f))
  for (const k of ['id', 'agentId']) if (body[k]) body[k] = +body[k]
  if (!await post(f.dataset.form, body)) return
  for (const x of $('#panel').querySelectorAll('textarea')) x.value = ''
  if (f.dataset.form === 'agent') { editing = null; go('team') } else f.isConnected && f.reset()
})

const events = new EventSource('/events')
events.addEventListener('state', e => { S = JSON.parse(e.data); $('#toast').textContent = ''; floor(); render() })
events.addEventListener('log', e => { const l = JSON.parse(e.data); if (logs[l.id]) { logs[l.id] = [...logs[l.id], l].slice(-400); render() } })
events.onerror = () => { $('#toast').textContent = 'No connection to the studio PC. Trying again.' }
