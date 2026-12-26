// Creates a studio in a folder, or updates the app in an existing one; studio.json, data/ and work/ are never overwritten.
// Usage: node create.mjs <studio folder> [project folder] [studio name]
import fs from 'node:fs'
import path from 'node:path'

const [folder, project, name = 'Agent Studio'] = process.argv.slice(2)
if (!folder) { console.error('Usage: node create.mjs <studio folder> [project folder] [studio name]'); process.exit(1) }
const to = path.resolve(folder), settings = path.join(to, 'studio.json')
if (!fs.existsSync(settings)) {
  if (!project || !fs.existsSync(project)) { console.error('Give the folder of the project the agents will work on.'); process.exit(1) }
  if (fs.existsSync(to) && fs.readdirSync(to).length) { console.error(`${to} is not empty and has no studio.json. Choose another folder.`); process.exit(1) }
  fs.mkdirSync(to, { recursive: true })
  const department = (name, ownerReview, more) => ({ name, ownerReview, ...more })
  fs.writeFileSync(settings, JSON.stringify({
    name, project: path.resolve(project), about: `the project ${path.basename(path.resolve(project))}`, port: 4600,
    offices: [{ name: 'Main office' }],
    departments: {
      code: department('Code', false),
      design: department('Design', true),
      testing: department('Testing', false),
      marketing: department('Marketing', true, { decor: 'board', tools: ['WebSearch', 'WebFetch'], notes: 'Write texts, plans and picture briefs as files in marketing/. Never contact anybody or post anything. No invented numbers, quotes, reviews or promises; name the source of every fact from the web.' }),
    },
    agents: [
      { name: 'Coder', dept: 'code', brief: 'Features and fixes.' },
      { name: 'Designer', dept: 'design', brief: 'Look, wording and ease of use.' },
      { name: 'Tester', dept: 'testing', brief: 'Runs the checks, looks for bugs and reports them.' },
      { name: 'Marketer', dept: 'marketing', brief: 'Product page, release notes and posts.' },
    ],
    checks: [], allow: [], rules: [],
  }, null, 2) + '\n')
}
const app = path.join(import.meta.dirname, 'app')
fs.cpSync(app, to, { recursive: true, filter: f => !['data', 'work', 'studio.json'].includes(path.relative(app, f)) })
const port = JSON.parse(fs.readFileSync(settings, 'utf8')).port || 4600
fs.writeFileSync(path.join(to, 'start.cmd'), `@echo off\r\nrem Starts the studio and opens it in the browser. Closing this window stops all agents.\r\ncd /d "%~dp0"\r\nstart "" http://localhost:${port}\r\nnode server.js\r\npause\r\n`)
if (!fs.existsSync(path.join(to, '.gitignore'))) fs.writeFileSync(path.join(to, '.gitignore'), 'data/\nwork/\n.env\n__pycache__/\n')
console.log(`Ready: ${to}\nSettings: ${settings}\nStart: node server.js in that folder, or start.cmd on Windows, then http://localhost:${port}`)
