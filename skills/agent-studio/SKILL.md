---
name: agent-studio
description: Sets up and maintains Agent Studio, a local website that shows Claude agents as a small 3D office, with departments, an orchestrator that reviews their work, a review desk for the owner and rules learned from the owner's decisions. Use when the user wants an agent studio, agent office or management site for a project, wants to start a new project with a team of agents, or wants to add departments, offices, checks or a test bench to an existing studio.
---

# Agent Studio

The app is in `app/` next to this file. `create.mjs` copies it into a folder of its own, one studio per project. It needs Node 22 or newer, git, and a signed-in Claude Code. It has no other dependencies.

## New studio

1. Find out, and ask only what the files do not tell you:
   - the project folder. For a new project create it, run `git init`, add a `.gitignore` and a short README with the goal, make a first commit, and switch to a branch `work`. The project must have a commit and be on a work branch, because the studio never merges into `main` or `master`.
   - the departments that fit, up to 8, and which of them must wait for the owner's review
   - the commands that check the project (tests, linter, build)
   - whether a second office with its own Claude login is wanted
2. Run `node <this folder>/create.mjs <studio folder> <project folder> "<name>"`. Put the studio next to the project, never inside it.
3. Edit `studio.json` in the studio folder. Its fields are described in `GUIDE.md` in the same folder.
4. Run `node test.js` in the studio folder. It uses a fake Claude and costs no usage.
5. Tell the user how to start it: `start.cmd` on Windows, otherwise `npm start`. Do not start agents for them.

## Changes to an existing studio

- New department, agent seed, check or rule for everybody: edit `studio.json`, then restart. Agents listed for a department are hired once, when that department first appears. Later ones are added on the site.
- New version of the app: run `create.mjs <studio folder>` again. It keeps `studio.json`, `data/` and `work/`, and overwrites the app files, so look for local changes to them first.
- Never edit `data/state.json` while the studio is running.

## Choosing settings

- `checks` run without asking, on code the agents wrote. List only commands of the project itself. Never list `git push`, deploy or publish commands, or a bare interpreter such as `python` or `node`.
- Set `ownerReview: true` for everything that is a matter of taste and for everything the public will see.
- Rules are short and lasting. Preferences learned later come through the site, where the owner accepts them.
- A `bench` is only for a tool that a single task can use at a time, such as an open game editor or a phone on a cable. Leave it out otherwise.
- The site can start agents that run commands. It listens on this computer only, unless `lanKey` is set. For other devices use Tailscale or the key as in `GUIDE.md`, never a public tunnel.
