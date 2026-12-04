# Required agent skills

The detail behind the rule in [`AGENTS.md`](../AGENTS.md#required-agent-skills), which holds the install command.

- **Both skills are named in the command.** As Claude Code plugins, `vocdoni-contributing` depends on
  `vocdoni-comments`, but the `skills` CLI does not follow that dependency.
- **Keep the `-a claude-code codex` list.** The skills land in `.agents/skills/` (read by Codex, Gemini CLI, Copilot,
  OpenCode and others) with symlinks in `.claude/skills/` for Claude Code, plus a `skills-lock.json`. All three are
  git-ignored, unlike the project skills, so never commit them.
- **Read the skills after installing.** Most agents only pick up new skills when a session starts, so read both
  `.agents/skills/<name>/SKILL.md` files in the session that installed them.
- **The install is per checkout.** Every clone or git worktree needs its own, since the files are git-ignored. To
  update, re-run the same command.
- **`DISABLE_TELEMETRY=1`** turns off the usage data the `skills` CLI otherwise sends on each run.
- **Claude Code users may install the plugin instead:** `claude plugin marketplace add vocdoni/skills`, then
  `claude plugin install vocdoni-contributing@vocdoni`. It also installs `vocdoni-comments`, and its hooks apply both
  skills in every session and subagent.
