// Drawn pieces for stories, the kind the fish videos use: a card with a big number, a thermometer, a clock ring, the
// IUCN Red List scale, the months of the year, a depth bar, the water surface seen from below, a school of small
// fish, a person and a ruler for size, a darker tint over the water, and free drawings (SVG/HTML written per video).
//
// Each one is the HTML of a graphic clip. It is drawn in reference pixels (1080×1920 for portrait, 1920×1080 for
// landscape) inside a box scaled to the frame, so positions read like the fish-videos code. Time comes only from
// window.onFrame(t) (seconds from the clip's start); nothing uses timers, and nothing uses blend modes, which are
// slow to export. Times inside (at, litAt…) are seconds from the clip's start.

export const IUCN = [
  ['LC', '#60c659'],
  ['NT', '#cce226'],
  ['VU', '#f9e814'],
  ['EN', '#fc7f3f'],
  ['CR', '#d81e05'],
  ['EW', '#542344'],
  ['EX', '#000000'],
];
export const MONTHS_EL = ['Ιαν', 'Φεβ', 'Μαρ', 'Απρ', 'Μάι', 'Ιούν', 'Ιούλ', 'Αύγ', 'Σεπ', 'Οκτ', 'Νοέ', 'Δεκ'];

/** The kinds that can stand alone in a scene's `draw` list (and, the gauges, inside a panel). */
export const DRAW_KINDS = ['thermometer', 'timer', 'redlist', 'months', 'depth', 'shoal', 'surface', 'person', 'ruler', 'drawing'];
/** The kinds that write text, so their graphic carries the fonts. */
const TEXT_KINDS = ['redlist', 'months', 'depth', 'ruler'];
export const needsFonts = (kind) => TEXT_KINDS.includes(kind);

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const js = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
// CSS colours only (no url(), no quotes): they go into style attributes and scripts.
const color = (c, d) => (typeof c === 'string' && /^[#a-z0-9(),.%\s-]+$/i.test(c) && !/url/i.test(c) ? c : d);

// Shared helpers inside a graphic: fit() scales the reference box to the frame, ap() is fish-videos' appear()
// (0 → 1 over d seconds from at, eased out), io() eases in and out, rnd() is a fixed sequence.
const LIB = (refW, seed = 11) =>
  `var R=document.getElementById('r');function fit(){var k=innerWidth/${refW};if(k>0)R.style.transform='scale('+k+')'}fit();var NS='http://www.w3.org/2000/svg';function el(p,n,a){var e=document.createElementNS(NS,n);for(var k in a)e.setAttribute(k,a[k]);p.appendChild(e);return e}function cl(x){return x<0?0:x>1?1:x}function eo(x){return x>=1?1:(1-Math.pow(2,-10*x))/(1-Math.pow(2,-10))}function ap(t,at,d){return eo(cl((t-at)/(d||.6)))}function io(x){x=cl(x);return x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2}var s=${seed};function rnd(){s=(s*9301+49297)%233280;return s/233280}`;

function page(ctx, body, script, fonts = false) {
  const [refW, refH] = ctx.ref;
  return `<style>${fonts ? ctx.fontCss || '' : ''}html,body{margin:0;height:100%;overflow:hidden}#r{position:absolute;left:0;top:0;width:${refW}px;height:${refH}px;transform-origin:0 0}#r *{box-sizing:border-box}</style><div id="r">${body}</div><script>(function(){${LIB(refW, ctx.seed)}${script}window.onFrame(0)})();</script>`;
}

/** ctx: { ref: [refW, refH], colors, fonts: { sans, serif }, fontCss } */
export function makeCtx(portrait, look, fontCss = '') {
  return { ref: portrait ? [1080, 1920] : [1920, 1080], colors: look?.colors || {}, fonts: look?.fonts || {}, fontCss };
}
const sans = (ctx) => `'${ctx.fonts.sans || 'Commissioner Variable'}',sans-serif`;

// ---------- the card ----------

/** A dark rounded card that rises in (fish-videos Panel). x, y = its top left; w, h its size. */
export function panelHtml(o, ctx) {
  const card = color(o.background, ctx.colors.card || 'rgba(4,28,46,0.8)');
  const k = o.dim ? 0.45 : 1;
  return page(ctx, `<div id="c" style="position:absolute;left:${num(o.x, 90)}px;top:${num(o.y, 400)}px;width:${num(o.w, 900)}px;height:${num(o.h, 260)}px;background:${card};border-radius:36px;border:2px solid rgba(255,255,255,.12);box-shadow:0 20px 60px rgba(0,0,0,.35)"></div>`,
    `var c=document.getElementById('c');window.onFrame=function(t){fit();var p=ap(t,0,.67);c.style.transform='translateY('+((1-p)*50).toFixed(1)+'px)';c.style.opacity=(p*${k}).toFixed(3)};`);
}

// ---------- gauges (each at its own x, y: top left) ----------

/** The width and height a gauge takes, for laying it out in a card. */
export function gaugeSize(g) {
  const k = g.kind;
  if (k === 'thermometer') { const h = num(g.size, 300); return [h * 0.55, h]; }
  if (k === 'timer') { const z = num(g.size, 300); return [z, z]; }
  if (k === 'redlist') { const c = num(g.cell, 104); return [7 * c + 6 * c * 0.08, c * 1.25]; }
  if (k === 'months') { const c = num(g.cell, 72); return [12 * c + 11 * c * 0.08, c * 0.8]; }
  return [num(g.w, 300), num(g.h, 300)];
}

const thermometer = (g, ctx) => {
  const h = num(g.size, 300);
  const w = h * 0.55;
  const top = h * 0.05;
  const bot = h * 0.78;
  const danger = color(g.color, ctx.colors.danger || '#ff4d3d');
  const ticks = [0.25, 0.45, 0.65].map((q) => `<line x1="${h * 0.27}" x2="${h * 0.33}" y1="${top + (bot - top) * q}" y2="${top + (bot - top) * q}" stroke="#fff" stroke-width="4"/>`).join('');
  const steam = [0, 1, 2].map((i) => `<path id="s${i}" d="M${h * 0.4 + i * 22} ${h * 0.2} q 10 -15 0 -30 q -10 -15 0 -30" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity="0"/>`).join('');
  return page(ctx, `<svg style="position:absolute;left:${num(g.x, 0)}px;top:${num(g.y, 0)}px;overflow:visible" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${g.steam === false ? '' : steam}<rect x="${h * 0.12}" y="${top - 10}" width="${h * 0.14}" height="${bot - top + 20}" rx="${h * 0.07}" fill="rgba(255,255,255,0.18)" stroke="#fff" stroke-width="4"/><rect id="m" x="${h * 0.155}" width="${h * 0.07}" rx="${h * 0.035}" fill="${danger}"/><circle cx="${h * 0.19}" cy="${h * 0.86}" r="${h * 0.11}" fill="${danger}" stroke="#fff" stroke-width="4"/>${ticks}</svg>`,
    `var m=document.getElementById('m'),at=${num(g.at, 0.17)},lv=${num(g.level, 0.82)};window.onFrame=function(t){fit();var f=t*30,fill=.1+(lv-.1)*io((t-at)/1.5),y=${bot}-(${bot - top})*fill;m.setAttribute('y',y.toFixed(1));m.setAttribute('height',(${bot}-y+10).toFixed(1));for(var i=0;i<3;i++){var e=document.getElementById('s'+i);if(!e)continue;var q=((f+i*20)%60)/60;e.setAttribute('transform','translate(0 '+(-q*60).toFixed(1)+')');e.setAttribute('opacity',fill>.6?(Math.sin(q*Math.PI)*.8).toFixed(2):0)}};`);
};

const timer = (g, ctx) => {
  const z = num(g.size, 300);
  const c = z / 2;
  const r = z * 0.4;
  const accent = color(g.color, ctx.colors.accent || '#ffcf4a');
  return page(ctx, `<svg style="position:absolute;left:${num(g.x, 0)}px;top:${num(g.y, 0)}px" width="${z}" height="${z}"><circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="rgba(255,255,255,0.15)" stroke-width="${z * 0.08}"/><path id="a" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="${z * 0.08}" stroke-linecap="round"/><path id="b" fill="none" stroke="${accent}" stroke-width="${z * 0.08}" stroke-linecap="round"/><line id="h" x1="${c}" y1="${c}" stroke="#fff" stroke-width="8" stroke-linecap="round"/><circle cx="${c}" cy="${c}" r="10" fill="#fff"/></svg>`,
    `var A=document.getElementById('a'),B=document.getElementById('b'),Hd=document.getElementById('h'),c=${c},r=${r},max=${num(g.max, 120)},to=${num(g.to, 90)},lit=${num(g.lit, 30)},at=${num(g.at, 0.17)};function ang(m){return m/max*Math.PI*2-Math.PI/2}function arc(a,b){if(b-a<.01)return '';var a0=ang(a),a1=ang(b);return 'M'+(c+r*Math.cos(a0))+' '+(c+r*Math.sin(a0))+' A'+r+' '+r+' 0 '+(b-a>max/2?1:0)+' 1 '+(c+r*Math.cos(a1))+' '+(c+r*Math.sin(a1))}window.onFrame=function(t){fit();var m=to*io((t-at)/2);A.setAttribute('d',arc(0,Math.min(m,lit)));B.setAttribute('d',m>lit?arc(lit,m):'');Hd.setAttribute('x2',c+r*.7*Math.cos(ang(m)));Hd.setAttribute('y2',c+r*.7*Math.sin(ang(m)))};`);
};

const redlist = (g, ctx) => {
  const cell = num(g.cell, 104);
  const cat = String(g.category || 'CR').toUpperCase();
  const ink = ctx.colors.ink || '#06243a';
  const dots = IUCN.map(([code, bg], i) => `<div id="d${i}" style="width:${cell}px;height:${cell}px;border-radius:50%;background:${bg};display:flex;align-items:center;justify-content:center;font-family:${sans(ctx)};font-weight:800;font-size:${cell * 0.32}px;color:${code === 'NT' || code === 'VU' || code === 'LC' ? ink : '#fff'};opacity:0">${code}</div>`).join('');
  return page(ctx, `<div style="position:absolute;left:${num(g.x, 0)}px;top:${num(g.y, 0) + cell * 0.12}px;display:flex;gap:${cell * 0.08}px">${dots}</div>`,
    `var codes=${js(IUCN.map((c) => c[0]))},cat=${js(cat)},at=${num(g.at, 0.17)},litAt=${num(g.litAt, num(g.at, 0.17) + 0.8)};window.onFrame=function(t){fit();var lit=ap(t,litAt,.67);for(var i=0;i<7;i++){var d=document.getElementById('d'+i),me=codes[i]===cat,p=ap(t,at+i*4/30,.47);d.style.opacity=(p*(me?1:1-lit*.55)).toFixed(3);d.style.transform=me?'scale('+(1+lit*.22).toFixed(3)+')':'none';d.style.boxShadow=me&&lit>0?'0 0 0 '+(8*lit).toFixed(1)+'px rgba(255,255,255,.9)':'0 6px 18px rgba(0,0,0,.3)'}};`, true);
};

const months = (g, ctx) => {
  const cell = num(g.cell, 72);
  const active = (Array.isArray(g.active) ? g.active : []).map(Number).filter((m) => m >= 1 && m <= 12);
  const ink = ctx.colors.ink || '#06243a';
  const accent = color(g.color, ctx.colors.accent || '#ffcf4a');
  const cells = MONTHS_EL.map((m, i) => `<div id="m${i}" style="position:relative;width:${cell}px;height:${cell * 0.8}px;border-radius:${cell * 0.18}px;display:flex;align-items:center;justify-content:center;font-family:${sans(ctx)};font-weight:800;font-size:${cell * 0.3}px;color:rgba(255,255,255,.7);border:2px solid rgba(255,255,255,.35)"><i id="b${i}" style="position:absolute;inset:0;border-radius:inherit;background:${accent};opacity:0"></i><span style="position:relative">${m}</span></div>`).join('');
  return page(ctx, `<div id="w" style="position:absolute;left:${num(g.x, 0)}px;top:${num(g.y, 0)}px;display:flex;gap:${cell * 0.08}px">${cells}</div>`,
    `var w=document.getElementById('w'),act=${js(active)},at=${num(g.at, 0.33)};window.onFrame=function(t){fit();w.style.opacity=ap(t,at-.33,.5).toFixed(3);for(var i=0;i<12;i++){var k=act.indexOf(i+1),lit=k<0?0:ap(t,at+k*.2,.33);document.getElementById('b'+i).style.opacity=lit.toFixed(3);document.getElementById('m'+i).style.color=lit>.5?${js(ink)}:'rgba(255,255,255,.7)'}};`, true);
};

const depth = (g, ctx) => {
  const x = num(g.x, 80);
  const y = num(g.y, 300);
  const h = num(g.h, 900);
  const max = num(g.max, 1000);
  const ticks = Array.isArray(g.ticks) && g.ticks.length ? g.ticks.map(Number) : [0, 0.25, 0.5, 0.75, 1].map((q) => Math.round(q * max));
  const my = (m) => y + (m / max) * h;
  const accent = color(g.color, ctx.colors.accent || '#ffcf4a');
  const danger = ctx.colors.danger || '#ff4d3d';
  const tk = ticks.map((m) => `<line x1="${x + 32}" x2="${x + 54}" y1="${my(m)}" y2="${my(m)}" stroke="#fff" stroke-width="3"/><text x="${x + 64}" y="${my(m) + 12}" font-family="${esc(ctx.fonts.sans || 'Commissioner Variable')}" font-weight="800" font-size="${num(g.size, 34)}" fill="#fff">${m.toLocaleString('el-GR')} ${esc(g.unit || 'μ.')}</text>`).join('');
  const mark = g.mark != null ? `<circle id="k" cx="${x + 13}" cy="${my(num(g.mark, 0))}" r="20" fill="${danger}" stroke="#fff" stroke-width="4" opacity="0"/>` : '';
  return page(ctx, `<svg id="v" width="${ctx.ref[0]}" height="${ctx.ref[1]}" style="position:absolute;left:0;top:0;overflow:visible"><rect x="${x}" y="${y}" width="26" height="${h}" rx="13" fill="rgba(255,255,255,0.22)"/><rect id="b" x="${x}" y="${my(num(g.from, 0))}" width="26" height="0" rx="13" fill="${accent}"/>${tk}${mark}</svg>`,
    `var v=document.getElementById('v'),b=document.getElementById('b'),k=document.getElementById('k'),at=${num(g.at, 0.33)},len=${my(num(g.to, max)) - my(num(g.from, 0))},markAt=${num(g.markAt, 1e9)};window.onFrame=function(t){fit();v.style.opacity=ap(t,at-.33,.47).toFixed(3);b.setAttribute('height',Math.max(0,len*io((t-at)/1.33)).toFixed(1));if(k)k.setAttribute('opacity',ap(t,markAt,.47).toFixed(3))};`, true);
};

const surface = (g, ctx) => {
  const W = ctx.ref[0];
  const y = num(g.y, 300);
  return page(ctx, `<svg width="${W}" height="${y + 40}" style="position:absolute;left:0;top:0"><polygon id="p" fill="${color(g.color, '#c8eef2')}" opacity="${num(g.opacity, 0.85)}"/><polyline id="l" fill="none" stroke="#fff" stroke-width="5" opacity="0.9"/></svg>`,
    `var P=document.getElementById('p'),Ln=document.getElementById('l'),W=${W},y=${y};window.onFrame=function(t){fit();var f=t*30,pts=[];for(var i=0;i<25;i++)pts.push((i/24*W).toFixed(1)+','+(y+Math.sin(i/2+f/26)*9+Math.sin(i/5-f/40)*6).toFixed(1));Ln.setAttribute('points',pts.join(' '));P.setAttribute('points','0,0 '+W+',0 '+pts.slice().reverse().join(' '))};`);
};

const shoal = (g, ctx) => {
  const count = Math.max(1, Math.min(400, Math.round(num(g.count, 120))));
  const body = 'M-50 0 C-36 -11 14 -10 36 -2 L50 -10 L46 0 L50 10 L36 2 C14 10 -36 10 -50 0 Z';
  const o = { x: num(g.x, ctx.ref[0] / 2), y: num(g.y, ctx.ref[1] / 2), ampX: num(g.ampX, 80), ampY: num(g.ampY, 30), period: num(g.period, 70), size: num(g.size, 44), spreadX: num(g.spreadX, 420), spreadY: num(g.spreadY, 150), scatter: num(g.scatter, 0) };
  const tone = Array.isArray(g.colors) && g.colors.length === 4 ? g.colors.map((c, i) => color(c, ['#4d6a60', '#c9d8d8', '#ffffff', '#dfe8ea'][i])) : ['#4d6a60', '#c9d8d8', '#ffffff', '#dfe8ea'];
  return page({ ...ctx, seed: Math.round(num(g.seed, 7)) % 233280 },
    `<svg width="${ctx.ref[0]}" height="${ctx.ref[1]}" style="position:absolute;left:0;top:0;overflow:visible;opacity:${num(g.opacity, 1)}"><defs><linearGradient id="sb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${tone[0]}"/><stop offset=".42" stop-color="${tone[1]}"/><stop offset=".6" stop-color="${tone[2]}"/><stop offset="1" stop-color="${tone[3]}"/></linearGradient><g id="f"><path d="${body}" fill="url(#sb)"/><circle cx="-38" cy="-1" r="3.2" fill="#10202a"/></g></defs><g id="all"></g></svg>`,
    `var all=document.getElementById('all'),o=${js(o)},n=${count},ms=[],i;for(i=0;i<n;i++){var a=rnd()*Math.PI*2,r=Math.sqrt(rnd()),ox=Math.cos(a)*r;var g=el(all,'g',{}),u=el(g,'use',{href:'#f'}),w=el(g,'path',{d:${js(body)},fill:'#fff'});ms.push({ox:ox,oy:Math.sin(a)*r,lag:(ox+1)*9+rnd()*4,s:.75+rnd()*.5,wig:rnd()*6.283,g:g,w:w})}var T2=o.period*.63;function th(x){var e=Math.exp(2*x);return (e-1)/(e+1)}window.onFrame=function(t){fit();var f0=t*30;ms.forEach(function(m){var f=f0-m.lag,px=o.x+o.ampX*Math.sin(f/o.period)+m.ox*o.spreadX*(1+o.scatter*1.3),py=o.y+o.ampY*Math.sin(f/T2)+m.oy*o.spreadY*(1+o.scatter*1.6)+Math.sin(f0/9+m.wig)*3,vx=(o.ampX/o.period)*Math.cos(f/o.period),vy=(o.ampY/T2)*Math.cos(f/T2),dir=o.ampX?th(vx/(o.ampX/o.period)*2.6):1,sx=-((dir<0?-1:1)*Math.max(.14,Math.abs(dir))),tilt=Math.max(-28,Math.min(28,Math.atan2(vy,Math.abs(vx)+.6)*180/Math.PI))*dir,sc=o.size/100*m.s;m.g.setAttribute('transform','translate('+px.toFixed(1)+' '+py.toFixed(1)+') rotate('+tilt.toFixed(1)+') scale('+(sc*sx).toFixed(3)+' '+sc.toFixed(3)+')');m.w.setAttribute('opacity',((1-Math.abs(dir))*.7).toFixed(2))})};`);
};

const person = (g, ctx) => {
  const height = num(g.height, 600);
  const u = height / 100;
  const fill = color(g.color, 'rgba(255,255,255,0.88)');
  return page(ctx, `<svg width="${40 * u}" height="${height + 4}" viewBox="-20 0 40 101" style="position:absolute;left:${num(g.x, 150) - 20 * u}px;top:${num(g.baseY, 1150) - height}px;opacity:${num(g.opacity, 1)}"><circle cx="0" cy="8" r="7.5" fill="${fill}"/><path d="M-9 18 C-9 16 9 16 9 18 L12 50 L8 51 L6.5 31 L5.5 58 L7 100 L1.5 100 L0 62 L-1.5 100 L-7 100 L-5.5 58 L-6.5 31 L-8 51 L-12 50 Z" fill="${fill}"/></svg>`, 'window.onFrame=function(){fit()};');
};

const ruler = (g, ctx) => {
  const x = num(g.x, 100);
  const y = num(g.y, 1200);
  const cm = Math.max(1, Math.min(400, Math.round(num(g.cm, 30))));
  const px = num(g.pxPerCm, 25);
  const step = cm > 100 ? 10 : 5;
  const ink = ctx.colors.ink || '#06243a';
  let marks = '';
  for (let k = 0; k <= cm; k++) if (cm <= 100 || k % 5 === 0) marks += `<line x1="${x + k * px}" x2="${x + k * px}" y1="${y}" y2="${y + (k % step === 0 ? 28 : 14)}" stroke="${ink}" stroke-width="${k % step === 0 ? 3 : 2}"/>`;
  for (let k = 0; k * step <= cm; k++) marks += `<text x="${x + k * step * px}" y="${y + 52}" text-anchor="middle" font-family="${esc(ctx.fonts.sans || 'Commissioner Variable')}" font-weight="800" font-size="22" fill="${ink}">${k * step === cm ? `${cm} ${esc(g.unit || 'εκ.')}` : k * step}</text>`;
  return page(ctx, `<svg width="${ctx.ref[0]}" height="${ctx.ref[1]}" style="position:absolute;left:0;top:0;overflow:visible"><g id="g" opacity="0"><rect x="${x - 24}" y="${y}" width="${cm * px + 90}" height="60" rx="10" fill="#f4ecd6"/>${marks}</g></svg>`,
    `var G=document.getElementById('g');window.onFrame=function(t){fit();G.setAttribute('opacity',ap(t,0,.6).toFixed(3))};`, true);
};

/** A free drawing (SVG or HTML) written for one video, in a box at x, y (top left) of w × h reference pixels. It may
 *  define its own window.onFrame(t, duration); it is wrapped so the box comes in with `anim` (rise, fade, pop, none). */
const drawing = (g, ctx) => {
  const anim = ['rise', 'fade', 'pop', 'none'].includes(g.anim) ? g.anim : 'fade';
  const html = String(g.html || g.svg || '');
  return page(ctx, `<div id="dw" style="position:absolute;left:${num(g.x, 0)}px;top:${num(g.y, 0)}px;width:${num(g.w, 400)}px;height:${num(g.h, 400)}px">${html}</div>`,
    `var D=document.getElementById('dw'),inner=window.onFrame,anim=${js(anim)};window.onFrame=function(t,d){fit();var p=anim==='none'?1:ap(t,0,anim==='pop'?.4:.6);D.style.opacity=p.toFixed(3);D.style.transform=anim==='rise'?'translateY('+((1-p)*50).toFixed(1)+'px)':anim==='pop'?'scale('+(.85+.15*p).toFixed(3)+')':'none';if(inner)try{inner(t,d)}catch(e){}};`);
};

const MAKERS = { thermometer, timer, redlist, months, depth, surface, shoal, person, ruler, drawing };

/** The HTML of one drawn piece. g.kind is one of DRAW_KINDS; times (at, litAt, markAt) are seconds from the clip's start. */
export function drawHtml(g, ctx) {
  const make = MAKERS[g.kind];
  if (!make) throw new Error(`Unknown drawing kind "${g.kind}". Kinds: ${DRAW_KINDS.join(', ')}.`);
  return make(g, ctx);
}

/** A darker (or tinted) layer over the water, under the pictures; fades in from `at` when given. */
export function tintHtml(o, ctx) {
  const c = color(o.color, '#020a16');
  const op = Math.max(0, Math.min(1, num(o.opacity, 0.35)));
  const at = o.at == null ? -1 : num(o.at, -1);
  return page(ctx, `<div id="tn" style="position:absolute;left:0;top:0;width:${ctx.ref[0]}px;height:${ctx.ref[1]}px;background:${c}"></div>`,
    `var T=document.getElementById('tn');window.onFrame=function(t){fit();T.style.opacity=(${op}*(${at}<0?1:ap(t,${at},.67))).toFixed(3)};`);
}
