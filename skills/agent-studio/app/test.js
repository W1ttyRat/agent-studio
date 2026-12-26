// Walks tasks through the whole studio with a fake Claude and a throwaway repository. Usage: node test.js
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { spawn, execFileSync } from 'node:child_process'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-')), repo = path.join(dir, 'game'), PORT = 20000 + process.pid % 20000 // several tests may run at once
const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
fs.mkdirSync(repo)
git('init', '-q', '-b', 'round-1'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.com')
fs.writeFileSync(path.join(repo, '.gitignore'), 'build/\n'); fs.writeFileSync(path.join(repo, 'a.txt'), 'one\n'); fs.writeFileSync(path.join(repo, 'b.txt'), 'b\n'); git('add', '.'); git('commit', '-qm', 'Start')

const fake = path.join(dir, 'fake.mjs')
fs.writeFileSync(fake, `// Plays Claude: the task text says what to do.
import fs from 'node:fs'; import { execSync } from 'node:child_process'
const p = fs.readFileSync(0, 'utf8'), say = o => console.log(JSON.stringify(o)), args = process.argv
const answer = structured_output => say({ type: 'result', structured_output })
say({ type: 'system', subtype: 'init', session_id: 's1' })
const limit = u => say({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed', unifiedWindows: { five_hour: { utilization: u, resetsAt: Date.now() / 1000 + 2 } } } })
if (p.startsWith('You are the orchestrator of a small studio that works on the test project. Review')) {
  const again = /FAULTY/.test(p) && !fs.existsSync('fixed.txt')
  answer({ verdict: again ? 'send_back' : 'approve', summary: 'Looked at it', comment: again ? 'FIX it' : '', risks: [], question: '', options: [], rules: /LEARN/.test(p) ? ['Keep it dark'] : [] })
} else if (p.startsWith('You are the orchestrator')) answer({ reply: 'Done', agents: [{ name: 'Helper', dept: 'code', account: 2, brief: 'x', model: 'opus' }], tasks: [{ title: 'Sent over', text: 'LOOK only', agent: 'Helper' }], ideas: [] })
else if (p.startsWith('You now have the editor')) {
  if (!args.some(a => a.includes('try-it'))) throw new Error('no Studio tools')
  fs.mkdirSync('build/shots', { recursive: true }); fs.writeFileSync('build/shots/a.png', 'picture'); fs.writeFileSync('secret.png', 'x'); fs.unlinkSync('secret.png')
  answer({ report: 'Seen', question: '', options: [], pictures: [{ file: 'build/shots/a.png', caption: 'The gate' }, { file: '../../../data/state.json', caption: 'no' }, { file: 'a.txt', caption: 'no' }] })
} else {
  if (/LIMIT/.test(p) && !args.includes('--resume')) { limit(.95); setTimeout(() => {}, 20000) }
  else {
    limit(.1)
    const f = /FIX/.test(p) ? 'fixed.txt' : /DELETE/.test(p) ? 'b.txt' : /LOOK/.test(p) ? '' : 'a.txt'
    if (f === 'b.txt') fs.unlinkSync(f); else if (f) fs.appendFileSync(f, process.cwd() + '\\n')
    if (f) execSync('git add -A && git commit -qm Work')
    answer({ report: 'Did it ' + (process.env.CLAUDE_CONFIG_DIR ? 'account2' : 'account1'), question: '', options: [], bench: /SEE/.test(p) ? 'the gate' : '' })
  }
}`)
const data = path.join(dir, 'data'), jobs = path.join(dir, 'jobs.txt'), busy = path.join(dir, 'busy')
const slot = path.join(dir, 'slot.mjs')
fs.writeFileSync(slot, `// Plays the test bench: busy while the file "busy" exists.
import fs from 'node:fs'
fs.appendFileSync(${JSON.stringify(jobs)}, process.argv.slice(2).filter(a => !/[\\\\/]/.test(a)).join(' ') + '\\n')
console.log(JSON.stringify(process.argv[2] === 'check' ? { busy: fs.existsSync(${JSON.stringify(busy)}) ? 'another session is using it.' : '', objects: 5, wrong: 0 } : { objects: process.argv[2] === 'push' ? 5 : 7, wrong: 0 }))`)
const agents = [['A', 'code'], ['B', 'code'], ['C', 'art'], ['D', 'design']].map(([name, dept]) => ({ name, dept }))
fs.writeFileSync(path.join(dir, 'studio.json'), JSON.stringify({
  about: 'the test project', project: 'game', port: PORT, tick: 500, claude: [process.execPath, fake], agents,
  offices: [{ name: 'Main' }, { name: 'Second', configDir: '~/.nowhere' }],
  departments: { code: { name: 'Code', ownerReview: false }, art: { name: 'Art', ownerReview: true }, design: { name: 'Design', ownerReview: true } },
  bench: { name: 'the editor', command: [process.execPath, slot], tools: ['try-it'] },
}))
const start = () => spawn(process.execPath, ['server.js'], { cwd: import.meta.dirname, stdio: 'inherit', env: { ...process.env, STUDIO_HOME: dir } })
let server = start()
const state = () => JSON.parse(fs.readFileSync(path.join(data, 'state.json'), 'utf8'))
const call = (name, body, headers = {}) => new Promise((ok, no) => {
  const r = http.request({ port: PORT, host: '127.0.0.1', path: '/api/' + name, method: 'POST', headers: { host: 'localhost:' + PORT, 'content-type': 'application/json', ...headers } }, res => { res.resume(); ok(res.statusCode) })
  r.on('error', no); r.end(JSON.stringify(body))
})
async function until(what, f) {
  for (let i = 0; i < 200 && server.exitCode === null; i++) { try { const v = f(state()); if (v) return v } catch {} await new Promise(r => setTimeout(r, 100)) }
  throw new Error('Never happened: ' + what + '\n' + JSON.stringify(state().tasks, null, 1))
}
const task = title => s => s.tasks.find(t => t.title === title)
const reaches = (title, status) => until(`${title} ${status}`, s => { const t = task(title)(s); return t?.status === status && t })
const give = async (agentId, title, text = title) => assert.equal(await call('task', { agentId, title, text }), 200)

try {
  await until('start', s => s)
  await call('settings', { autoIdeas: false })
  // strangers
  assert.equal(await call('ideas', {}, { host: 'evil.example' }), 403)
  assert.equal(await call('ideas', {}, { origin: 'https://evil.example' }), 403)
  assert.equal(await call('ideas', {}, { host: 'pc.net.ts.net', 'tailscale-user-login': 'me@x' }), 403)
  fs.writeFileSync(path.join(data, 'config.json'), '{"allowedUser":"me@x"}')
  assert.equal(await call('settings', {}, { host: 'pc.net.ts.net', 'tailscale-user-login': 'me@x' }), 200)
  assert.equal(await call('settings', {}, { host: 'pc.net.ts.net', 'tailscale-user-login': 'you@x' }), 403)
  assert.equal(await call('ideas', {}, { 'content-type': 'text/plain' }), 415)
  // code: sent back once, then merged without the owner
  await give(101, 'FAULTY')
  let t = await reaches('FAULTY', 'done')
  assert.equal(t.rounds, 1); assert.ok(git('ls-files').includes('fixed.txt')); assert.ok(!fs.existsSync(t.dir))
  // art: waits for the owner, learns, goes back and forth, keeps the owner's unsaved file
  fs.writeFileSync(path.join(repo, 'b.txt'), 'unsaved\n')
  await give(103, 'LEARN')
  await reaches('LEARN', 'owner')
  assert.equal(await call('act', { id: task('LEARN')(state()).id, act: 'sendback', comment: '' }), 400)
  await call('act', { id: task('LEARN')(state()).id, act: 'sendback', comment: 'FIX the light' })
  t = await until('second review', s => { const x = task('LEARN')(s); return x.status === 'owner' && s.decisions.length === 1 && x })
  assert.equal(state().rules.filter(r => r.text === 'Keep it dark' && r.status === 'suggested').length, 1)
  await call('act', { id: t.id, act: 'approve' })
  await reaches('LEARN', 'done').catch(() => reaches('LEARN', 'owner'))
  assert.equal(fs.readFileSync(path.join(repo, 'b.txt'), 'utf8'), 'unsaved\n')
  git('checkout', '-q', 'b.txt')
  // deleting a file needs the owner even in the code department
  await give(101, 'DELETE')
  t = await reaches('DELETE', 'owner')
  assert.match(t.review.risks[0], /b\.txt/)
  await call('act', { id: t.id, act: 'discard' })
  await reaches('DELETE', 'discarded'); assert.ok(git('branch', '--list', t.branch))
  // the orchestrator hires for account 2 and sends work there
  await call('ask', { text: 'Hire a helper' })
  t = await reaches('Sent over', 'done')
  assert.equal(t.report, 'Did it account2')
  // nothing goes to main
  git('checkout', '-q', '-b', 'main')
  await give(102, 'MAIN')
  t = await reaches('MAIN', 'owner'); assert.match(t.note, /Not merged/)
  git('checkout', '-q', 'round-1')
  await call('act', { id: t.id, act: 'approve' }); await reaches('MAIN', 'done')
  // two agents change the same line: the second one meets a conflict and is asked to solve it
  await give(103, 'same 1'); await give(104, 'same 2')
  await reaches('same 1', 'owner'); t = await reaches('same 2', 'owner')
  await call('act', { id: task('same 1')(state()).id, act: 'approve' }); await reaches('same 1', 'done')
  const before = git('rev-parse', 'HEAD')
  await call('act', { id: t.id, act: 'approve' })
  await until('conflict', s => /conflicts with/.test(task('same 2')(s).prompt))
  assert.equal(git('rev-parse', 'HEAD'), before); assert.equal(git('status', '--porcelain'), '')
  // the usage limit stops the agent, and the work goes on after the reset
  await give(101, 'LIMIT')
  await until('held', s => { const x = task('LIMIT')(s); return x.status === 'queued' && /interrupted/.test(x.next) })
  await reaches('LIMIT', 'done')
  // Studio: waits while somebody uses it, then code in, test, old scripts back, pictures kept
  fs.writeFileSync(busy, '')
  await give(103, 'SEE'); await reaches('SEE', 'to_bench')
  await until('two checks', () => fs.readFileSync(jobs, 'utf8').startsWith('check\ncheck\n'))
  assert.ok(!fs.readFileSync(jobs, 'utf8').includes('push'))
  fs.rmSync(busy)
  t = await reaches('SEE', 'owner')
  assert.match(fs.readFileSync(jobs, 'utf8'), /check\npush\nrestore\n$/)
  assert.equal(t.report, 'Seen'); assert.deepEqual(t.shots.map(s => s.caption), ['The gate']); assert.match(t.benchNote, /2 objects more/)
  assert.equal(await (await fetch(`http://localhost:${PORT}/shot?id=${t.id}&n=0`)).text(), 'picture')
  assert.equal((await fetch(`http://localhost:${PORT}/shot?id=${t.id}&n=constructor`)).status, 404)
  assert.equal(state().slot, null); assert.ok(!fs.existsSync(path.join(data, 'bench.lock')))
  const lanKey = 'k'.repeat(24), lan = Object.values(os.networkInterfaces()).flat().find(x => x.family === 'IPv4' && !x.internal)?.address
  if (lan) await assert.rejects(fetch(`http://${lan}:${PORT}/`)) // closed without a key
  // a crash in the middle of a test: the scripts go back at the next start
  server.kill(); await new Promise(r => setTimeout(r, 500))
  fs.writeFileSync(path.join(data, 'state.json'), JSON.stringify({ ...state(), slot: { id: t.id, dir: t.dir, objects: 7 } }))
  fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ lanKey }))
  server = start()
  await until('given back', s => s.slot === null && fs.readFileSync(jobs, 'utf8').endsWith('restore wait\n'))
  // the local network: only with the key, also when the request claims to come from this PC
  if (lan) {
    const get = (p, headers = {}) => new Promise((ok, no) => http.get({ host: lan, port: PORT, path: p, headers }, r => { r.resume(); ok(r) }).on('error', no))
    const cookie = 'studio=' + lanKey
    assert.equal((await get('/')).statusCode, 403)
    assert.equal((await get('/', { host: 'localhost:' + PORT })).statusCode, 403)
    assert.equal((await get('/?key=wrong')).statusCode, 403)
    assert.equal((await get('/', { cookie: 'studio=wrong' })).statusCode, 403)
    const entered = await get('/?key=' + lanKey)
    assert.equal(entered.statusCode, 302); assert.ok(entered.headers['set-cookie'][0].startsWith(cookie + '; HttpOnly'))
    assert.equal((await get('/', { cookie })).statusCode, 200)
    assert.equal(await call('ideas', {}, { host: 'evil.example', cookie }), 403)
    assert.equal((await get('/', { cookie, origin: 'http://evil.example' })).statusCode, 403)
  } else console.log('No network: the local network part was skipped')
  // another program holds the state file for a while: the studio keeps running and saves later
  if (process.platform === 'win32') {
    const lock = spawn('powershell', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${path.join(data, 'state.json')}','Open','Read','None'); 'held'; Start-Sleep 2; $f.Close()`])
    await new Promise(r => lock.stdout.once('data', r))
    assert.equal(await call('rule', { act: 'add', dept: 'all', text: 'Kept' }), 200)
    await until('saved later', s => s.rules.some(r => r.text === 'Kept'))
  }
  console.log('all good')
} finally {
  server.kill()
  await new Promise(r => setTimeout(r, 500))
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
}
