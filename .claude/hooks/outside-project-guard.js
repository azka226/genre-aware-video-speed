#!/usr/bin/env node
// PreToolUse hook: force a permission prompt ("ask") whenever a tool call
// touches anything outside this project folder, or runs a program that
// controls the desktop/system. Every such call needs the user's approval,
// one by one, even in auto mode. Project-internal work runs as before.
//
// Fail-safe: if anything goes wrong while checking, it asks.

'use strict';
const path = require('path');
const os = require('os');

const HOME = os.homedir();
const PROJECT = path.resolve(process.env.CLAUDE_PROJECT_DIR || path.join(__dirname, '..', '..'));

// Paths that are harmless pseudo-files, not real places.
const HARMLESS = new Set(['/dev/null', '/dev/stdin', '/dev/stdout', '/dev/stderr', '/dev/tty']);

// Programs that act on the desktop, processes or system even without a path.
const SYSTEM_PROGRAMS = [
  'kill', 'pkill', 'killall', 'systemctl', 'loginctl', 'journalctl', 'service',
  'pacman', 'paru', 'yay', 'apt', 'dnf', 'flatpak', 'snap',
  'kwriteconfig5', 'kwriteconfig6', 'kreadconfig5', 'kreadconfig6',
  'qdbus', 'qdbus6', 'dbus-send', 'busctl', 'gsettings', 'dconf',
  'xdg-open', 'xdg-mime', 'xdg-settings', 'update-desktop-database', 'kbuildsycoca6',
  'dolphin', 'plasmashell', 'kquitapp6', 'kstart', 'codium', 'vscodium', 'code',
  'crontab', 'at', 'chsh', 'passwd', 'mount', 'umount', 'nmcli', 'ufw',
  'su', 'sudo', 'doas', 'pkexec', 'which', 'whereis', 'pgrep', 'ps', 'env', 'printenv',
];

function inProject(p, cwd) {
  let s = p.replace(/^["']|["']$/g, '');
  if (s === '~' || s.startsWith('~/')) s = HOME + s.slice(1);
  s = s.replace(/^\$\{?HOME\}?/, HOME);
  if (HARMLESS.has(s)) return true;
  const abs = path.resolve(cwd || PROJECT, s);
  return abs === PROJECT || abs.startsWith(PROJECT + path.sep);
}

function checkBash(cmd, cwd) {
  const reasons = [];
  // Path-like tokens: absolute, home-relative, $HOME, or climbing with "..".
  // Must start after a separator so URLs (https://...) don't count.
  const re = /(?:^|[\s=;|&<>(`'"])((?:\/|~\/?|\$\{?HOME\}?|\.\.(?:\/|(?=[\s;|&)'"]|$)))[^\s;|&<>()`'"]*)/g;
  let m;
  while ((m = re.exec(cmd))) {
    const tok = m[1];
    if (!inProject(tok, cwd)) reasons.push(`path outside project: ${tok}`);
  }
  // Commands starting with a system-control program (also after ; && | etc).
  const prog = /(?:^|[;&|(`]|\$\()\s*(?:\w+=\S*\s+)*(?:command\s+|exec\s+|nohup\s+)?([\w.+-]+)/g;
  while ((m = prog.exec(cmd))) {
    if (SYSTEM_PROGRAMS.includes(m[1])) reasons.push(`system program: ${m[1]}`);
  }
  return reasons;
}

function main(raw) {
  const input = JSON.parse(raw);
  const tool = input.tool_name || '';
  const ti = input.tool_input || {};
  const cwd = input.cwd || PROJECT;
  let reasons = [];

  if (tool === 'Bash' || tool === 'PowerShell') {
    reasons = checkBash(String(ti.command || ''), cwd);
    if (cwd && !inProject(cwd, PROJECT)) reasons.push(`working directory outside project: ${cwd}`);
  } else {
    for (const key of ['file_path', 'path', 'notebook_path']) {
      if (typeof ti[key] === 'string' && ti[key] && !inProject(ti[key], cwd)) {
        reasons.push(`${key} outside project: ${ti[key]}`);
      }
    }
    if (typeof ti.pattern === 'string' && tool === 'Glob' && /^(\/|~)/.test(ti.pattern) && !inProject(ti.pattern, cwd)) {
      reasons.push(`pattern outside project: ${ti.pattern}`);
    }
  }

  if (reasons.length) ask([...new Set(reasons)].join('; '));
}

function ask(reason) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'ask',
      permissionDecisionReason: `Outside-project guard: ${reason}. Approve only if you want this.`,
    },
  }));
}

let data = '';
process.stdin.on('data', (c) => (data += c));
process.stdin.on('end', () => {
  try { main(data); } catch (e) { ask(`guard could not check this call (${e.message})`); }
});
