// Which AI apps are connected to Montaz right now. Each running MCP server (one per Claude session) keeps a small
// file in ~/.montaz/clients named after its process id: the app shows "Claude connected" while one of them runs,
// with the last thing it did. Nothing leaves the computer.
import fs from 'node:fs';
import path from 'node:path';
import { HOME_DIR } from './config.mjs';

const dir = () => path.join(HOME_DIR, 'clients');
const mine = () => path.join(dir(), `${process.pid}.json`);
let me = null;
let lastWrite = 0;

const NAMES = { 'claude-code': 'Claude Code', 'claude-ai': 'Claude', claude: 'Claude', 'claude-desktop': 'Claude' };
// ChatGPT's app and the Codex programs carry "codex" in the name they give.
const nice = (n) => NAMES[String(n || '').toLowerCase()] || (/codex|chatgpt|openai/i.test(n || '') ? 'ChatGPT' : n || 'AI');

function write() {
  try {
    fs.mkdirSync(dir(), { recursive: true });
    fs.writeFileSync(mine(), JSON.stringify(me));
    lastWrite = Date.now();
  } catch {
    /* the status line is a nicety: never let it break a tool */
  }
}

/** Called by the MCP server when it starts and when the AI app has said who it is. */
export function announce(client = '') {
  const first = !me;
  me = { ...(me || { pid: process.pid, started: new Date().toISOString() }), ...(client ? { client: nice(client) } : {}) };
  write();
  if (first) {
    const bye = () => {
      try {
        fs.unlinkSync(mine());
      } catch {
        /* already gone */
      }
    };
    process.on('exit', bye);
    // A process that is killed leaves its file behind; connectedClients() sees that the process is gone.
    for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => (bye(), process.exit(0)));
  }
}

/** A tool ran: remember which one and when (written at most every 2 s, and always for a new tool). */
export function touch(tool) {
  if (!me) return;
  const changed = me.tool !== tool;
  me.tool = tool;
  me.last = new Date().toISOString();
  if (changed || Date.now() - lastWrite > 2000) write();
}

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};

/** The AI apps connected now: [{ client, started, last?, tool? }], newest action first. Stale files are removed. */
export function connectedClients() {
  let files = [];
  try {
    files = fs.readdirSync(dir()).filter((f) => /^\d+\.json$/.test(f));
  } catch {
    return [];
  }
  const out = [];
  for (const f of files) {
    const file = path.join(dir(), f);
    try {
      const c = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Number.isInteger(c.pid) && alive(c.pid)) out.push({ client: nice(c.client), started: c.started, last: c.last || null, tool: c.tool || null });
      else fs.unlinkSync(file);
    } catch {
      /* mid-write or unreadable: skip */
    }
  }
  return out.sort((a, b) => String(b.last || b.started).localeCompare(String(a.last || a.started)));
}
