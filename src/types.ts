export type ClipType = 'video' | 'image' | 'audio' | 'text' | 'graphic';

export interface TextStyle {
  fontFamily?: string;
  fontWeight?: number;
  fontSize?: number;
  color?: string;
  stroke?: string;
  strokeWidth?: number;
  shadow?: boolean;
  background?: string;
  padding?: number;
  radius?: number;
  align?: 'left' | 'center' | 'right';
  lineHeight?: number;
  letterSpacing?: number;
  maxWidth?: number;
  uppercase?: boolean;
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
  volume?: number;
  muted?: boolean;
  x?: number;
  y?: number;
  scale?: number;
  rotation?: number;
  opacity?: number;
  fit?: 'cover' | 'contain';
  radius?: number;
  fadeIn?: number;
  fadeOut?: number;
  motion?: { from?: { x?: number; y?: number; scale?: number }; to?: { x?: number; y?: number; scale?: number }; ease?: string };
  text?: string;
  style?: TextStyle;
  anim?: string;
  html?: string;
}

export interface Track {
  id: string;
  kind: 'visual' | 'audio';
  name: string;
  clips: Clip[];
  muted?: boolean;
  hidden?: boolean;
}

export interface Word {
  text: string;
  start: number;
  end: number;
}

export interface Asset {
  id: string;
  type: 'video' | 'image' | 'audio';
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
}

export interface Captions extends TextStyle {
  enabled: boolean;
  preset: string;
  y: number;
  maxWords: number;
  maxChars: number;
  highlight?: string;
  mode?: 'highlight' | 'plain' | 'word';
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
}

export interface Config {
  workspace: string;
  hasElevenLabsKey: boolean;
  elevenLabsKeyFromEnv: boolean;
  defaultVoiceId: string;
  defaultVoiceName: string;
  ttsModel: string;
  language: string;
}
