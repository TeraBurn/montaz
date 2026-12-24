// Shared settings for the app, the local server and the MCP server.
// Everything personal (API key, workspace location) lives in ~/.montaz, never in a project.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const HOME_DIR = process.env.MONTAZ_HOME || path.join(os.homedir(), '.montaz');
const CONFIG_FILE = path.join(HOME_DIR, 'config.json');

export function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch {
    return {};
  }
}

export function writeConfig(patch) {
  const next = { ...readConfig(), ...patch };
  fs.mkdirSync(HOME_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(next, null, 2));
  return next;
}

export function workspaceDir() {
  const dir = process.env.MONTAZ_WORKSPACE || readConfig().workspace || path.join(os.homedir(), 'Montaz');
  fs.mkdirSync(path.join(dir, 'projects'), { recursive: true });
  return dir;
}

export function cacheDir(name) {
  const dir = path.join(HOME_DIR, 'cache', name);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function elevenLabsKey() {
  return process.env.ELEVENLABS_API_KEY || readConfig().elevenLabsKey || '';
}

/** What the UI may know about the settings. The key itself never leaves the machine's config file. */
export function publicConfig() {
  const c = readConfig();
  return {
    workspace: workspaceDir(),
    hasElevenLabsKey: !!elevenLabsKey(),
    elevenLabsKeyFromEnv: !!process.env.ELEVENLABS_API_KEY,
    defaultVoiceId: c.defaultVoiceId || '',
    defaultVoiceName: c.defaultVoiceName || '',
    ttsModel: c.ttsModel || 'eleven_multilingual_v2',
    language: c.language || '',
    // Transcription: 'local' (whisper.cpp on this computer, free) or 'elevenlabs'; '' = ElevenLabs when there is a key.
    transcribeEngine: c.transcribeEngine === 'local' || c.transcribeEngine === 'elevenlabs' ? c.transcribeEngine : '',
    whisperModel: c.whisperModel === 'small' ? 'small' : 'turbo',
    // The AI app the person opened last from Montaz.
    assistant: c.assistant === 'chatgpt' ? 'chatgpt' : 'claude',
    // null until the user answers the one-time question; nothing is checked automatically before a yes.
    autoUpdate: typeof c.autoUpdate === 'boolean' ? c.autoUpdate : null,
    prompts: Array.isArray(c.prompts) ? c.prompts.filter((p) => typeof p === 'string') : [],
  };
}
