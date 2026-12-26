# Agent Studio guide

## Start
Run `start.cmd` on Windows or `npm start`, then open the address it prints. Stopping it stops all agents; their work goes on at the next start.

## How work flows
Agent, orchestrator, then you if the department requires it (tab Rules), then a merge into the branch the project folder is on. Never into `main` or `master`.
- Each task has its own worktree in `work/` and its own branch `studio/<number>`. Discarded tasks keep their branch.
- Questions, risks, deleted files and changed agent instructions always come to you.
- When an account reaches its usage limit setting, it rests until the reset.
- Agents are not allowed to push, and are told not to publish, deploy or contact anybody.
- Rules are suggested from your own words and decisions, and used only after you accept them.

## studio.json

| Field | Meaning |
|---|---|
| `name`, `port` | Title of the site and its port |
| `project` | Folder of the git repository the agents work on |
| `about` | What the project is, as the end of "a small studio that works on ..." |
| `departments` | Up to 8. Key: short lowercase word. `name`, `ownerReview`, and optional `notes` (instructions), `tools` (extra Claude tools such as `WebSearch`) and `decor` (`servers`, `easel`, `game`, `screen`, `board`) |
| `agents` | First team: `name`, `dept`, `brief`, optional `model` (`opus`, `sonnet`, `haiku`) and `office` (1 or 2) |
| `offices` | One or two: `name`, optional `configDir`. A second office uses another Claude login of yours: sign in once with `CLAUDE_CONFIG_DIR` set to that folder |
| `checks` | Commands that must pass before an agent finishes |
| `allow` | Other commands agents may run without asking |
| `rules` | Rules for everybody |
| `status` | Optional hint for the orchestrator, such as where the plan is |
| `orchestrator`, `agentsAtOnce`, `usageLimit` | Model of the orchestrator (`opus`), agents at once per office (2), share of the 5-hour window at which an office rests (0.9) |
| `claude` | Path of the Claude program, if it is not found by itself |
| `bench` | Optional shared test bench, see below |

## Other devices
1. Install Tailscale on this computer and on the other device, sign in to both, then run `tailscale serve --bg 4600` once on this computer.
2. Create `data/config.json` with your own Tailscale login: `{ "allowedUser": "name@example.com" }`. Everybody else is refused.
3. Open the address that `tailscale serve status` shows.

Without Tailscale, on a home network you trust:
1. Put a random key of at least 20 letters or digits in `data/config.json`: `{ "lanKey": "..." }`, and restart the studio.
2. Let the port through the firewall for private networks only.
3. On the other device, open the address with the key that the studio prints when it starts. It is needed once per browser.

This is plain http, so others on the same network could read the traffic. Use it only at home, and never forward the port in the router.

Never use `tailscale funnel` or another public tunnel: whoever reaches the page can start agents on this computer.

## Test bench
For a tool that only one task may use at a time, such as an open game editor. The agent finishes its work, waits for the bench, tests there and hands in pictures.

```json
"bench": {
  "name": "the editor",
  "command": ["python", "bench.py"],
  "tools": ["python tools/editor.py"],
  "prompt": "What the agent must know about the tool.",
  "pictures": "build/shots",
  "generated": [],
  "minutes": 20
}
```

You write the command. It runs in the studio folder and prints one JSON object:
- `check <project>`: `{"busy": "", "objects": 12}`, or the reason in `busy` while somebody else uses it
- `push <project> <task folder>`: keeps what the bench holds now and puts the task's work in; `{"objects": 12, "wrong": 0}`
- `restore <project> [wait]`: puts back what was kept, also after a crash; same answer. With `wait` it must return `{"error": "why"}` while somebody else uses the bench.

`objects` is any count that shows whether a test left something behind. `generated` lists files that the tool itself rewrites, which are then not counted as the agent's work.
