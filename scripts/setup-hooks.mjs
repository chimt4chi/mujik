// Part of npm install: use the hooks in .githooks. Skipped where there is no git checkout (e.g. some build servers).
import { execFileSync } from 'node:child_process';

try { execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { stdio: 'ignore' }); } catch { /* not a git checkout */ }
