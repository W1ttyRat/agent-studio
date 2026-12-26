# Agent Studio

A Claude Code plugin that gives a project its own small studio: a local website where Claude agents sit in a 3D office and you manage them.

![The office with its departments](office.jpg)

- **Departments and agents.** Hire agents with a form, or ask the orchestrator to.
- **Two reviews.** The orchestrator checks all work first. You then see what you chose to see, plus every open question and risk.
- **Safe merges.** Each task has its own git worktree and branch. Nothing is merged into `main` or pushed.
- **It learns.** Your comments and choices become suggested rules. Agents follow only those you accept.
- **Any project.** Software, games, websites or texts, as long as it is a git repository.

## Install

In Claude Code:

```
/plugin marketplace add W1ttyRat/agent-studio
/plugin install agent-studio@agent-studio
```

## Start a new project with it

1. Make an empty folder for the project and open Claude Code in it.
2. Type `/agent-studio:agent-studio`, or say it in your own words. Tell Claude what the project is and which departments you want. For example:

   > Start a new project with an agent studio. It is a recipe website called Pantry. I want departments for code, design, testing and marketing. Design and marketing must wait for my review.

3. Claude asks for what is missing, prepares the git repository with a first commit and a work branch, creates the studio in a folder next to the project, fills in its settings and runs the test.
4. Start the studio: double-click `start.cmd` in the studio folder, or run `npm start` there. The page opens at http://localhost:4600.
5. Give the first task. On the tab Orchestrator, describe what you want built and ask it to split the work into tasks. Or click an agent and write a task for it.
6. When a task shows "needs you", open Your desk. Approve it, choose an answer, or send it back with a comment.
7. Accept or refuse the rules the studio suggests on the tab Rules. That is how the team learns your taste.

Approved work is merged into the work branch of your project. Merge that branch into `main` yourself when you are happy with it.

**Existing project:** open Claude Code in its folder and say "Set up an agent studio for this project". It needs at least one commit and a work branch, for example `git switch -c work`.

**Several projects:** each gets a studio of its own. Give each another `port` in its `studio.json`.

**Without the plugin:** clone this repository, then run

```
node skills/agent-studio/create.mjs <studio folder> <project folder> "<name>"
```

and edit `studio.json` in the studio folder.

**New version:** update the plugin, then ask Claude to "update the agent studio". Your settings, tasks and rules stay.

## Requirements

It needs Node 22 or newer, git and a signed-in Claude Code. There are no other dependencies. Agents use your normal Claude usage. Developed and tested on Windows; macOS and Linux are untested.

All settings are in [GUIDE.md](skills/agent-studio/app/GUIDE.md). Test with `npm test` in `skills/agent-studio/app`; it uses a fake Claude and costs nothing.

## Safety

Agents edit files and run the commands you list in `checks`. The site listens on your own computer only. Do not put it behind a public tunnel. The guide explains private access from your other devices.

## License

[MIT](LICENSE)
