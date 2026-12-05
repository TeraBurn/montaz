// Looks: reusable styles for videos built from a narration (see recipes.js).
// A look says what the background is, where the picture sits and how subtitles, labels, titles and the
// closing card are drawn. Built-in looks live here; people save their own (brand name, end card) as JSON
// in the workspace (core/looks.mjs), on top of a built-in one.

const SEA_HTML = `<style>html,body{margin:0;height:100%;overflow:hidden}.bg{position:absolute;inset:0;background:linear-gradient(180deg,#36aed6 0%,#1784b5 32%,#0c5b88 66%,#062f4e 100%)}.ray{position:absolute;top:-8vh;height:95vh;background:linear-gradient(180deg,rgba(255,255,255,.34),rgba(255,255,255,0) 85%);transform-origin:top center;filter:blur(1.4vmax);animation:shine 7s ease-in-out infinite alternate both}@keyframes shine{from{opacity:.25}to{opacity:.85}}.blade{position:absolute;bottom:-3vh;border-radius:60% 60% 0 0/100% 100% 0 0;transform-origin:50% 100%;animation:wave 4.5s ease-in-out infinite alternate both}@keyframes wave{from{transform:rotate(-7deg)}to{transform:rotate(7deg)}}.dot{position:absolute;border-radius:50%;background:rgba(255,255,255,.55);animation:rise linear infinite both}@keyframes rise{from{transform:translateY(0);opacity:0}15%{opacity:.8}to{transform:translateY(-75vh);opacity:0}}.shade{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 35%,rgba(0,0,0,0) 40%,rgba(0,20,40,.45) 100%)}</style><div class="bg" id="bg"></div><script>var bg=document.getElementById('bg');var wide=innerWidth>innerHeight;var R=[[8,12,14],[30,9,-6],[52,15,8],[74,10,-12],[90,8,4]];R.forEach(function(r,i){var d=document.createElement('div');d.className='ray';d.style.left=r[0]+'vw';d.style.width=(wide?r[1]*0.6:r[1])+'vw';d.style.transform='rotate('+r[2]+'deg)';d.style.animationDelay=(-i*2.3)+'s';bg.appendChild(d)});var s=7;function rnd(){s=(s*9301+49297)%233280;return s/233280}var n=wide?80:46;for(var i=0;i<n;i++){var b=document.createElement('div');b.className='blade';var h=(wide?12:9)+rnd()*15;b.style.left=(i*(101/n)-1+rnd()*2)+'vw';b.style.width=(wide?0.6:1.1)+rnd()*(wide?0.7:1.2)+'vw';b.style.height=h+'vh';var g=Math.round(110+rnd()*60);b.style.background='linear-gradient(180deg,rgb(70,'+g+',60),rgb(18,70,40))';b.style.animationDelay=(-rnd()*4.5)+'s';b.style.animationDuration=(3.5+rnd()*2.5)+'s';bg.appendChild(b)}for(var j=0;j<34;j++){var p=document.createElement('div');p.className='dot';var z=0.25+rnd()*0.6;p.style.width=p.style.height=z+'vmin';p.style.left=(rnd()*100)+'vw';p.style.top=(60+rnd()*45)+'vh';p.style.animationDuration=(9+rnd()*10)+'s';p.style.animationDelay=(-rnd()*18)+'s';bg.appendChild(p)}var sh=document.createElement('div');sh.className='shade';bg.appendChild(sh);</script>`;

const DARK_HTML = `<style>html,body{margin:0;height:100%;overflow:hidden}.bg{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 30%,#2b3445 0%,#151a23 60%,#0b0e13 100%)}.glow{position:absolute;left:50%;top:40%;width:80vmin;height:80vmin;margin:-40vmin;border-radius:50%;background:radial-gradient(circle,rgba(125,211,252,.18),rgba(125,211,252,0) 70%);animation:pulse 6s ease-in-out infinite alternate both}@keyframes pulse{from{transform:scale(.9);opacity:.6}to{transform:scale(1.1);opacity:1}}</style><div class="bg"></div><div class="glow"></div>`;

const subtitleStyle = { fontFamily: 'Manrope Variable', fontSize: 44, fontWeight: 700, color: '#ffffff', background: 'rgba(8,32,54,0.86)', padding: 18, radius: 10, maxWidth: 0.84, lineHeight: 1.25, shadow: false };
const pill = { fontFamily: 'Manrope Variable', fontSize: 44, fontWeight: 800, padding: 16, radius: 14 };

export const BUILTIN_LOOKS = {
  sea: {
    description: 'Underwater: blue depth with light rays, swaying seagrass and bubbles. Cut-out photos (transparent PNG) float in the middle. Made for nature and fish videos.',
    background: { html: SEA_HTML },
    brand: { text: '', style: { fontFamily: 'Manrope Variable', fontSize: 30, fontWeight: 700, color: '#ffffff', shadow: true } },
    photo: { fit: 'contain', zoom: 0.08 },
    subtitles: { style: subtitleStyle },
    title: { style: { fontFamily: 'Noto Serif Variable', fontSize: 80, fontWeight: 800, color: '#ffffff', shadow: true, maxWidth: 0.8, lineHeight: 1.1 } },
    name: { style: { fontFamily: 'Noto Serif Variable', fontSize: 120, fontWeight: 800, color: '#ffffff', shadow: true }, latin: { fontFamily: 'Noto Serif Variable', fontSize: 40, fontWeight: 400, color: '#d8eef7' } },
    labels: {
      yellow: { ...pill, color: '#1b2a38', background: '#f7c948' },
      dark: { ...pill, color: '#ffffff', background: 'rgba(8,32,54,0.86)' },
      red: { ...pill, color: '#ffffff', background: '#c0392b' },
      white: { ...pill, color: '#0b1220', background: '#ffffff' },
    },
    endCard: {
      title: { fontFamily: 'Noto Serif Variable', fontSize: 100, fontWeight: 800, color: '#ffffff', shadow: true, maxWidth: 0.8, lineHeight: 1.1 },
      pill: { ...pill, fontSize: 42, color: '#1b2a38', background: '#f7c948' },
      url: { fontFamily: 'Manrope Variable', fontSize: 56, fontWeight: 800, color: '#ffffff', shadow: true },
    },
    layout: {
      portrait: { brand: [0.25, 0.045], photo: { y: 0.43, scale: 1.35 }, title: 0.135, labels: 0.135, labelRow: 0.062, name: 0.13, subtitles: 0.79, endCard: [0.36, 0.465, 0.53] },
      landscape: { brand: [0.12, 0.06], photo: { y: 0.46, scale: 0.8 }, title: 0.13, labels: 0.12, labelRow: 0.085, name: 0.13, subtitles: 0.87, endCard: [0.36, 0.52, 0.62] },
    },
  },
  studio: {
    description: 'Dark studio: a soft glow on deep grey. Works with any photo or cut-out; neutral for talks, products and explainers.',
    background: { html: DARK_HTML },
    brand: { text: '', style: { fontFamily: 'Inter Variable', fontSize: 30, fontWeight: 700, color: '#e2e8f0' } },
    photo: { fit: 'contain', zoom: 0.06 },
    subtitles: { style: { ...subtitleStyle, fontFamily: 'Inter Variable', background: 'rgba(0,0,0,0.7)' } },
    title: { style: { fontFamily: 'Manrope Variable', fontSize: 84, fontWeight: 800, color: '#ffffff', shadow: true, maxWidth: 0.82, lineHeight: 1.1 } },
    name: { style: { fontFamily: 'Manrope Variable', fontSize: 110, fontWeight: 800, color: '#ffffff', shadow: true }, latin: { fontFamily: 'Inter Variable', fontSize: 38, fontWeight: 400, color: '#cbd5e1' } },
    labels: {
      yellow: { ...pill, fontFamily: 'Inter Variable', color: '#111827', background: '#fde047' },
      dark: { ...pill, fontFamily: 'Inter Variable', color: '#ffffff', background: 'rgba(255,255,255,0.14)' },
      red: { ...pill, fontFamily: 'Inter Variable', color: '#ffffff', background: '#dc2626' },
      white: { ...pill, fontFamily: 'Inter Variable', color: '#111827', background: '#ffffff' },
    },
    endCard: {
      title: { fontFamily: 'Manrope Variable', fontSize: 96, fontWeight: 800, color: '#ffffff', shadow: true, maxWidth: 0.8, lineHeight: 1.1 },
      pill: { ...pill, fontFamily: 'Inter Variable', fontSize: 40, color: '#111827', background: '#fde047' },
      url: { fontFamily: 'Inter Variable', fontSize: 52, fontWeight: 800, color: '#ffffff' },
    },
    layout: {
      portrait: { brand: [0.25, 0.045], photo: { y: 0.43, scale: 1.2 }, title: 0.135, labels: 0.135, labelRow: 0.062, name: 0.13, subtitles: 0.8, endCard: [0.36, 0.465, 0.53] },
      landscape: { brand: [0.12, 0.06], photo: { y: 0.46, scale: 0.8 }, title: 0.13, labels: 0.12, labelRow: 0.085, name: 0.13, subtitles: 0.87, endCard: [0.36, 0.52, 0.62] },
    },
  },
};

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

/** Deep merge: `over` wins; arrays and strings replace. */
export function mergeLook(base, over) {
  if (!isObj(over)) return base;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = isObj(v) && isObj(base?.[k]) ? mergeLook(base[k], v) : v;
  return out;
}

/** A saved look is { base: 'sea', ...changes }. Returns the full look. */
export function resolveLook(look, saved = {}) {
  const seen = new Set();
  const get = (name) => {
    if (seen.has(name)) throw new Error(`Look "${name}" refers to itself.`);
    seen.add(name);
    if (BUILTIN_LOOKS[name]) return BUILTIN_LOOKS[name];
    const s = saved[name];
    if (!s) throw new Error(`No look called "${name}". Looks: ${[...Object.keys(BUILTIN_LOOKS), ...Object.keys(saved)].join(', ')}.`);
    return mergeLook(get(s.base || 'sea'), s);
  };
  return typeof look === 'string' ? get(look) : mergeLook(get(look?.base || 'sea'), look || {});
}

export const lookSummary = (name, l) => `${name}${l.base ? ` (based on ${l.base})` : ''}: ${l.description || ''}${l.brand?.text ? ` Brand: "${l.brand.text}".` : ''}${l.endCard?.default?.title ? ` End card: "${l.endCard.default.title}".` : ''}`;
