export type ClipType = 'video' | 'image' | 'audio' | 'text' | 'graphic' | 'ring' | 'lottie';

export interface TextStyle {
  fontFamily?: string;
  fontWeight?: number;
  fontSize?: number;
  color?: string;
  stroke?: string;
  strokeWidth?: number;
  /** true: a dark shadow · 'soft': a wide soft glow under headlines. */
  shadow?: boolean | 'soft';
  /** CSS text-shadow / box-shadow, in pixels of a 1080-wide frame. */
  textShadow?: string;
  boxShadow?: string;
  italic?: boolean;
  /** Keep on one line (labels). */
  nowrap?: boolean;
  /** Even line lengths when the text wraps. */
  balance?: boolean;
  /** Which edge of the text sits at y: the middle (default), its top or its bottom. */
  valign?: 'middle' | 'top' | 'bottom';
  /** Which edge of the text sits at x: the middle (default), its left or its right. */
  anchor?: 'center' | 'left' | 'right';
  background?: string;
  padding?: number;
  radius?: number;
  align?: 'left' | 'center' | 'right';
  lineHeight?: number;
  letterSpacing?: number;
  maxWidth?: number;
  uppercase?: boolean;
}

/** Colour correction (shared/colour.js): only the settings that change something. */
export interface Grade {
  exposure?: number;
  contrast?: number;
  gamma?: number;
  saturation?: number;
  temperature?: number;
  tint?: number;
  shadows?: number;
  highlights?: number;
  black?: number;
  white?: number;
  /** The id of a .cube file in the project, and how much of it (0–1). */
  lut?: string;
  lutAmount?: number;
}

export interface Clip {
  id: string;
  type: ClipType;
  name?: string;
  start: number;
  duration: number;
  assetId?: string;
  in?: number;
  speed?: number;
  /** Speed along the clip (shared/speed.js): `at` in seconds of the file. */
  ramp?: { at: number; speed: number }[];
  volume?: number;
  /** Music under speech: the part of its volume left while someone speaks (0.35); ramps of duckRamp seconds. */
  duck?: number;
  duckRamp?: number;
  muted?: boolean;
  x?: number;
  y?: number;
  scale?: number;
  rotation?: number;
  opacity?: number;
  fit?: 'cover' | 'contain';
  radius?: number;
  grade?: Grade;
  fadeIn?: number;
  fadeOut?: number;
  motion?: { keys?: MotionKey[]; t0?: number; t1?: number; from?: { x?: number; y?: number; scale?: number }; to?: { x?: number; y?: number; scale?: number }; ease?: string };
  text?: string;
  style?: TextStyle;
  anim?: string;
  html?: string;
  /** Graphics: one of the ready ones (shared/graphics.js) and its words, numbers and colours, instead of HTML. */
  piece?: { id: string; [field: string]: string | number | boolean };
  /** Pictures: gentle swimming (1 = normal), mirrored, soft drop shadow. */
  swim?: number;
  seed?: string;
  flip?: boolean;
  shadow?: boolean;
  /** Rings: the picture clip they sit on; x, y, rx, ry are then fractions of that picture. */
  target?: string;
  rx?: number;
  ry?: number;
  color?: string;
  strokeWidth?: number;
  dashed?: boolean;
  /** A glow (a ring clip): a line through these points, offsets from x, y in units of rx. */
  points?: [number, number][];
  /** Clips with the same group are one block (an end card): moved and timed together. */
  group?: string;
  /** The text style it was made with (a project style or a built-in one). */
  preset?: string;
  /** A transition into this clip from the clip that ends where it starts, on the same track. */
  transition?: { kind: string; duration: number };
  /** Animations (lottie): play again from the start when the clip is longer than the animation. */
  loop?: boolean;
}

export interface Track {
  id: string;
  kind: 'visual' | 'audio';
  name: string;
  clips: Clip[];
  muted?: boolean;
  hidden?: boolean;
  /** 'subtitles': its text clips are exported as SRT/VTT when there is no transcript. */
  role?: string;
}

export interface Word {
  text: string;
  start: number;
  end: number;
}

export interface Asset {
  id: string;
  type: 'video' | 'image' | 'audio' | 'lottie' | 'lut';
  name: string;
  path: string;
  proxy?: string;
  duration: number;
  width: number;
  height: number;
  fps?: number;
  hasAudio?: boolean;
  missing?: boolean;
  transcript?: { language?: string; source?: string; words: Word[] };
  generated?: { by: string; text?: string; prompt?: string; voiceId?: string };
  /** What was found in the file, in its own seconds (core/moments.mjs). */
  bangs?: { t: number; by: 'sound' | 'picture' | 'both'; sure: boolean; loud?: number }[];
  bangsWay?: number;
  beats?: { bpm: number; times: number[]; strong: number; clear: boolean };
  /** A cleaned copy of another asset (core/audioclean.mjs): the original's id and the preset used. */
  cleanOf?: string;
  /** A copy of a part of another asset with its picture repaired (shared/repair.js). */
  repair?: { of: string; start: number; end: number; zoom?: number; shake?: [number, number]; grain?: number[] } & Repairs;
  /** A copy of a part of another asset with in-between pictures (shared/smooth.js). */
  smooth?: { of: string; start: number; end: number; fps: number; times: number; slow: [number, number][] };
  clean?: string;
}

/** What core/machine.mjs says of this computer. */
export interface Computer {
  hardware: { cpu: string; cores: number; threads: number; memory: number; graphics: string[]; slowness: number };
  busy: number;
  memory: number;
  battery: boolean;
  disks: { disk: string; free: number; uses: string[] }[];
  jobs: { id: string; name: string; progress: number }[];
  speeds: { factor: number | null; known: number };
  /** Seconds one finished minute takes to export: plain footage, and with titles or graphics all along. */
  can: { name: string; plain: number; drawn: number }[];
  fit: 'all' | 'hd' | 'small';
}
/** A small copy that the window plays in place of a heavy or unknown file (core/light.mjs). */
export interface LightCopy { state: 'ready' | 'waiting' | 'making' | 'failed' | 'stopped'; progress: number; error?: string }

/** What is repaired in a picture, and how strongly. */
export type Level = 'light' | 'medium' | 'strong';
/** Where a picture is at one moment (shared/motion.js): `at` is a second of the file for videos, else into the clip. */
export interface MotionKey { at: number; x: number; y: number; scale: number }
export interface Repairs { steady?: Level; denoise?: Level; dehaze?: Level; sharpen?: Level }

/** What check-for-noise found in one file (core/audioclean.mjs analyzeNoise). */
export interface NoiseReport {
  assetId: string;
  name: string;
  clean?: string;
  original?: string;
  empty?: boolean;
  voiceDb: number;
  floorDb: number;
  snr: number;
  pauseSeconds: number;
  hum: number | null;
  clicksPerMin: number;
  findings: string[];
  advice: string | null;
}

export interface Captions extends TextStyle {
  enabled: boolean;
  preset: string;
  y: number;
  maxWords: number;
  maxChars: number;
  highlight?: string;
  /** 'color' paints the spoken word in the highlight colour; 'box' puts it on a highlight-coloured box. */
  highlightStyle?: 'color' | 'box';
  /** The spoken word grows a little as it is said. */
  wordPop?: boolean;
  /** highlight: the line is shown, the spoken word lights up · plain · word: one word at a time · reveal: words appear as they are said. */
  mode?: 'highlight' | 'plain' | 'word' | 'reveal';
}

export interface Project {
  schema: number;
  id: string;
  name: string;
  width: number;
  height: number;
  fps: number;
  background: string;
  rev: number;
  assets: Record<string, Asset>;
  tracks: Track[];
  captions: Captions;
  /** Spoken words with their times, when there is no transcript (e.g. from subtitles or an imported story). */
  words?: { w: string; t: number }[];
  /** Loudness the export brings the sound to, in LUFS (e.g. -14 for YouTube). */
  loudness?: number;
  /** Text styles from the project's look, by name. */
  styles?: Record<string, { label?: string; style: TextStyle; anim?: string; opacity?: number }>;
}

export interface ProjectInfo {
  id: string;
  name: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
  modified: number;
  path: string;
  /** The picture it is known by: a moment of one of its files. */
  cover?: { asset: string; at: number; full: boolean } | null;
}

export interface Config {
  workspace: string;
  hasElevenLabsKey: boolean;
  elevenLabsKeyFromEnv: boolean;
  defaultVoiceId: string;
  defaultVoiceName: string;
  ttsModel: string;
  language: string;
  autoUpdate: boolean | null;
  transcribeEngine: '' | 'local' | 'elevenlabs';
  whisperModel: 'turbo' | 'small';
  /** The person's own requests for the AI panel. */
  prompts?: string[];
  /** The AI app opened last from Montaz. */
  assistant?: AiApp;
}

/** The AI apps Montaz can open by itself. */
export type AiApp = 'claude' | 'chatgpt';

/** Which AI apps are on this computer, and how they are connected by hand. */
export interface Assistants {
  folder: string;
  /** null in a browser: there Montaz cannot open them. */
  apps: Record<AiApp, boolean> | null;
  mcp: { command: string; args: string[]; env?: Record<string, string> };
  codex: string;
  claudeCommand: string;
}

/** A kind of video (shared/kinds.js, or the person's own) with the notes the person keeps about it. */
export interface Kind {
  id: string;
  icon: string;
  name: { en: string; el: string };
  what: { en: string; el: string } | null;
  own: boolean;
  notes: string;
}

/** What is in a folder with footage. */
export interface Footage {
  folder: string;
  videos: number;
  photos: number;
  sounds: number;
  seconds: number;
  bytes: number;
  copies: number;
  pieces: number;
  away: number;
}

export interface WhisperStatus {
  model: string;
  modelReady: boolean;
  modelSize: number;
  program: boolean;
  canInstallProgram: boolean;
  programSize: number;
  howToInstall: string;
  progress: { stage: 'download' | 'transcribe'; label: string; done: number; total: number } | null;
  error: string;
}

export interface UpdateStatus {
  state: 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error';
  current: string;
  latest: string;
  percent: number;
  notes: string;
  url: string;
  installable: boolean;
  error: string;
  checkedAt: number;
  automatic: boolean;
}
