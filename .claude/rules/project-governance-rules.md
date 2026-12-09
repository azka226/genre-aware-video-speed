# Project non-negotiables

Always apply. Auto-loaded into every session and subagent — keep this file short.
General-purpose: copy unchanged, then add project-specific items at the bottom.

## 1. Never guess
Never guess a column name, sheet name, cell range, file pairing or library API.
Confirm against the actual file header / installed version first. A guessed
name that happens to exist produces a plausible wrong result.

## 2. Small, verified steps
One function or one change at a time, spot-checked on a few known cases before
scaling up. Verify by running on real sample data, not only by reading code.

## 3. Show the diff before writing outputs
Never overwrite a processed/result file without showing what will change first.

## 4. When corrected, update the rule file
A correction that changes how the work is done goes into `CLAUDE.md` or the
relevant `.claude/rules/` file — don't just fix it silently.

## 5. Report outcomes faithfully
If a check was skipped, say so. If a number could not be verified, say so.
Never present an unexplained difference as an expected one.

## 6. Keep `.claude/rules/` tiny
Only always-needed rules auto-load. Task-specific rules go in a separate folder
(e.g. `.claude/task-rules/`) and are read on demand.

<!-- Project-specific non-negotiables below -->
