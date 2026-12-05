// Looks: reusable styles for videos built from a narration (see recipes.js).
// A look says what the background is, where the picture sits and how subtitles, labels, titles and the
// closing card are drawn. Built-in looks live here; people save their own (brand name, end card) as JSON
// in the workspace (core/looks.mjs), on top of a built-in one.

const SEA_HTML = `<style>html,body{margin:0;height:100%;overflow:hidden}.bg{position:absolute;inset:0;background:linear-gradient(180deg,#36aed6 0%,#1784b5 32%,#0c5b88 66%,#062f4e 100%)}.ray{position:absolute;top:-8vh;height:95vh;background:linear-gradient(180deg,rgba(255,255,255,.34),rgba(255,255,255,0) 85%);transform-origin:top center;filter:blur(1.4vmax);animation:shine 7s ease-in-out infinite alternate both}@keyframes shine{from{opacity:.25}to{opacity:.85}}.blade{position:absolute;bottom:-3vh;border-radius:60% 60% 0 0/100% 100% 0 0;transform-origin:50% 100%;animation:wave 4.5s ease-in-out infinite alternate both}@keyframes wave{from{transform:rotate(-7deg)}to{transform:rotate(7deg)}}.dot{position:absolute;border-radius:50%;background:rgba(255,255,255,.55);animation:rise linear infinite both}@keyframes rise{from{transform:translateY(0);opacity:0}15%{opacity:.8}to{transform:translateY(-75vh);opacity:0}}.shade{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 35%,rgba(0,0,0,0) 40%,rgba(0,20,40,.45) 100%)}</style><div class="bg" id="bg"></div><script>var bg=document.getElementById('bg');var wide=innerWidth>innerHeight;var R=[[8,12,14],[30,9,-6],[52,15,8],[74,10,-12],[90,8,4]];R.forEach(function(r,i){var d=document.createElement('div');d.className='ray';d.style.left=r[0]+'vw';d.style.width=(wide?r[1]*0.6:r[1])+'vw';d.style.transform='rotate('+r[2]+'deg)';d.style.animationDelay=(-i*2.3)+'s';bg.appendChild(d)});var s=7;function rnd(){s=(s*9301+49297)%233280;return s/233280}var n=wide?80:46;for(var i=0;i<n;i++){var b=document.createElement('div');b.className='blade';var h=(wide?12:9)+rnd()*15;b.style.left=(i*(101/n)-1+rnd()*2)+'vw';b.style.width=(wide?0.6:1.1)+rnd()*(wide?0.7:1.2)+'vw';b.style.height=h+'vh';var g=Math.round(110+rnd()*60);b.style.background='linear-gradient(180deg,rgb(70,'+g+',60),rgb(18,70,40))';b.style.animationDelay=(-rnd()*4.5)+'s';b.style.animationDuration=(3.5+rnd()*2.5)+'s';bg.appendChild(b)}for(var j=0;j<34;j++){var p=document.createElement('div');p.className='dot';var z=0.25+rnd()*0.6;p.style.width=p.style.height=z+'vmin';p.style.left=(rnd()*100)+'vw';p.style.top=(60+rnd()*45)+'vh';p.style.animationDuration=(9+rnd()*10)+'s';p.style.animationDelay=(-rnd()*18)+'s';bg.appendChild(p)}var sh=document.createElement('div');sh.className='shade';bg.appendChild(sh);</script>`;

const DARK_HTML = `<style>html,body{margin:0;height:100%;overflow:hidden}.bg{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 30%,#2b3445 0%,#151a23 60%,#0b0e13 100%)}.glow{position:absolute;left:50%;top:40%;width:80vmin;height:80vmin;margin:-40vmin;border-radius:50%;background:radial-gradient(circle,rgba(125,211,252,.18),rgba(125,211,252,0) 70%);animation:pulse 6s ease-in-out infinite alternate both}@keyframes pulse{from{transform:scale(.9);opacity:.6}to{transform:scale(1.1);opacity:1}}</style><div class="bg"></div><div class="glow"></div>`;

// The "ocean" look: a drawn underwater scene whose colour sets the mood. The back layer (water, light rays, specks)
// sits under the pictures; the front layer (bubbles, darker edges) over them. Time comes from window.onFrame.
export const OCEAN_MOODS = {
  shallow: ['#47c1d6', '#137aa0', '#06395a'],
  deep: ['#14678e', '#073b5e', '#021626'],
  warm: ['#7fd0c4', '#1f8a9b', '#0b4560'],
  danger: ['#3b4f63', '#2a1f33', '#14070f'],
  barren: ['#8aa3a8', '#4f6670', '#232f36'],
};
const OCEAN_LIB = `var W=innerWidth,H=innerHeight,u=Math.min(W,H)/1080,o=document.getElementById('o'),s=11;function rnd(){s=(s*9301+49297)%233280;return s/233280}var NS='http://www.w3.org/2000/svg';function svg(b){var e=document.createElementNS(NS,'svg');e.setAttribute('width',W);e.setAttribute('height',H);e.style.cssText='position:absolute;left:0;top:0'+(b?';mix-blend-mode:screen':'');o.appendChild(e);return e}function el(p,n,a){var e=document.createElementNS(NS,n);for(var k in a)e.setAttribute(k,a[k]);p.appendChild(e);return e}`;
// The seabed under a scene: sand along the bottom, then rocks and/or a meadow (Posidonia ribbons or bushy algae)
// whose blades sway. Drawn in the back layer, so the fish swim in front of it.
export const SEABEDS = ['sand', 'rocks', 'posidonia', 'algae'];
const SEABED_JS = (kinds, o = {}) => {
  const k = (n) => (kinds.includes(n) ? 1 : 0);
  const num = (v) => (Number.isFinite(+v) && v !== '' && v != null ? +v : null);
  const y = num(o.y);
  const count = num(o.count);
  const height = num(o.height);
  return `(function(){var sb=svg(),BY=${y != null ? `${y}*H/(W>H?1080:1920)` : 'H*(W>H?0.8:0.86)'},sp=s;s=23;
var df=el(sb,'defs',{}),sg=el(df,'linearGradient',{id:'sand',x1:0,y1:0,x2:0,y2:1});el(sg,'stop',{offset:0,'stop-color':'#d9c79c'});el(sg,'stop',{offset:1,'stop-color':'#6d6248'});
var rg=el(df,'linearGradient',{id:'rock',x1:0,y1:0,x2:.3,y2:1});el(rg,'stop',{offset:0,'stop-color':'#5d6a6e'});el(rg,'stop',{offset:1,'stop-color':'#1d2427'});
var meadow=${k('posidonia') || k('algae') ? 1 : 0},algae=${k('algae')},rocks=${k('rocks')};
var blades=[],i,n=meadow?${count != null ? Math.round(count) : 'Math.round((W>H?110:70))'}:0,bl=el(sb,'g',{opacity:.92});
if(rocks){[[0,.3],[.72,1]].forEach(function(r,j){var x0=r[0]*W,x1=r[1]*W,c=4;for(var q=0;q<c;q++){var cx=x0+(q+.5)/c*(x1-x0)+(rnd()-.5)*60*u,rr=(130+rnd()*120)*u,d='M'+(cx-rr*1.3)+' '+(BY+40*u);for(var m=0;m<9;m++){var a=Math.PI+m/8*Math.PI,r2=rr*(.8+rnd()*.35);d+=' L'+(cx+Math.cos(a)*r2*1.2)+' '+(BY+Math.sin(a)*r2*.85)}d+=' L'+(cx+rr*1.3)+' '+(BY+40*u)+' Z';el(sb,'path',{d:d,fill:'url(#rock)',stroke:'#2a3134','stroke-width':3*u,'stroke-linejoin':'round',opacity:.85+rnd()*.15})}})}
for(i=0;i<n;i++){var sh=rnd();blades.push({x:rnd()*W,h:${height != null ? height / 1.1 : '(algae?200:300)'}*u*(.5+rnd()*.6),w:(algae?16+rnd()*14:9+rnd()*6)*u,lean:(rnd()-.5)*.5,ph:rnd()*6.283,y:BY+rnd()*30*u,e:el(bl,'path',{fill:algae?'hsl('+(55+sh*40)+','+(40+sh*20)+'%,'+(24+sh*14)+'%)':'hsl('+(110+sh*30)+','+(45+sh*15)+'%,'+(22+sh*14)+'%)'})})}
var d='M0 '+BY;for(var x=0;x<=W;x+=Math.max(1,W/8))d+=' Q'+(x+W/16)+' '+(BY+(rnd()-.5)*50*u)+' '+(x+W/8)+' '+BY;el(sb,'path',{d:d+' L'+W+' '+H+' L0 '+H+' Z',fill:'url(#sand)'});
var ox=[];if(meadow&&!algae)for(i=0;i<10;i++){var bb=blades[Math.floor(rnd()*blades.length)];if(bb)ox.push({b:bb,r:(1.5+rnd()*2.5)*u,sp:(1.2+rnd())*u,off:rnd()*400,e:el(sb,'circle',{fill:'rgba(255,255,255,.18)',stroke:'rgba(255,255,255,.7)','stroke-width':.8*u})})}
s=sp;var prev=window.onFrame;window.onFrame=function(t){if(prev)prev(t);var f=t*30;ox.forEach(function(q,k){var top=q.b.y-q.b.h,d=(q.off+f*q.sp)%(top+60*u),y=top-d;q.e.setAttribute('cx',(q.b.x+Math.sin(q.b.lean)*q.b.h+Math.sin(f/10+k)*4*u).toFixed(1));q.e.setAttribute('cy',y.toFixed(1));q.e.setAttribute('r',q.r);q.e.setAttribute('opacity',Math.max(0,Math.min(1,y/(H*.2))).toFixed(2))});blades.forEach(function(b){var sw=Math.sin(f/22+b.ph)*.18+b.lean,tx=b.x+Math.sin(sw)*b.h,ty=b.y-Math.cos(sw)*b.h,mx=b.x+Math.sin(sw*.5)*b.h*.5,my=b.y-b.h*.55;b.e.setAttribute('d','M'+(b.x-b.w/2)+' '+b.y+' Q'+(mx-b.w/2)+' '+my+' '+tx+' '+ty+' Q'+(mx+b.w/2)+' '+my+' '+(b.x+b.w/2)+' '+b.y+' Z')})};})();`;
};
export const oceanBackHtml = (mood = 'shallow', seabed = []) => {
  const c = OCEAN_MOODS[mood] || OCEAN_MOODS.shallow;
  // seabed: "posidonia+rocks", a list, or { kind: "sand+algae", y (px of the frame), count (blades), height (px) }
  let opt = seabed && typeof seabed === 'object' && !Array.isArray(seabed) ? seabed : {};
  const list = opt.kind ?? opt.kinds ?? seabed;
  const items = Array.isArray(list) ? list : [list];
  // Items may be names or {kind, y, count, height}: their options are gathered (y for the sand, count/height for the blades).
  for (const it of items) if (it && typeof it === 'object') opt = { ...opt, ...it };
  const kinds = items.flatMap((x) => String((x && typeof x === 'object' ? x.kind : x) || '').split(/[+, ]+/)).filter((x) => SEABEDS.includes(x));
  return `<style>html,body{margin:0;height:100%;overflow:hidden}</style><div id="o" style="position:absolute;inset:0;background:linear-gradient(180deg,${c[0]} 0%,${c[1]} 45%,${c[2]} 100%)"></div><script>${OCEAN_LIB}var rs=svg(1),g=el(el(rs,'defs',{}),'linearGradient',{id:'ray',x1:0,y1:0,x2:0,y2:1});el(g,'stop',{offset:0,'stop-color':'#fff','stop-opacity':.35});el(g,'stop',{offset:1,'stop-color':'#fff','stop-opacity':0});var rays=[],dots=[],i;for(i=0;i<7;i++)rays.push({x:rnd()*W,w:(60+rnd()*160)*u,sp:.004+rnd()*.006,ph:rnd()*6.283,e:el(rs,'polygon',{fill:'url(#ray)'})});var ps=svg();for(i=0;i<70;i++)dots.push({x:rnd()*W,y:rnd()*H,vx:(rnd()-.5)*.3*u,vy:(-.05-rnd()*.25)*u,e:el(ps,'circle',{r:(1+rnd()*2.5)*u,fill:'#fff',opacity:.25})});window.onFrame=function(t){var f=t*30;rays.forEach(function(r){var w=Math.sin(f*r.sp+r.ph),x=r.x+w*60*u;r.e.setAttribute('points',x+',0 '+(x+r.w)+',0 '+(x+r.w*.4+260*u+w*80*u)+','+H+' '+(x-120*u+w*80*u)+','+H);r.e.setAttribute('opacity',.35+.25*Math.sin(f*r.sp*2+r.ph))});dots.forEach(function(d){d.e.setAttribute('cx',((d.x+d.vx*f)%W+W)%W);d.e.setAttribute('cy',((d.y+d.vy*f)%H+H)%H)})};${kinds.length ? SEABED_JS(kinds, opt) : ''}window.onFrame(0);</script>`;
};
// The front layer: bubbles over the pictures. Each one has a bright rim and a glint, wobbles as it rises (big ones
// rise faster) and fades out near the surface; a few thin trails of tiny bubbles rise too. Then the darker edges.
export const OCEAN_FRONT_HTML = `<style>html,body{margin:0;height:100%;overflow:hidden}</style><div id="o" style="position:absolute;inset:0"></div><script>${OCEAN_LIB}var bs=svg(),df=el(bs,'defs',{}),bg=el(df,'radialGradient',{id:'bub',cx:.5,cy:.5,r:.5});el(bg,'stop',{offset:0,'stop-color':'#fff','stop-opacity':.04});el(bg,'stop',{offset:.75,'stop-color':'#fff','stop-opacity':.1});el(bg,'stop',{offset:1,'stop-color':'#fff','stop-opacity':.45});
var bub=[],i,j;function make(r,x,sp,off,trail){var g=el(bs,'g',{}),c=el(g,'ellipse',{fill:'url(#bub)',stroke:'rgba(255,255,255,.6)','stroke-width':Math.max(1,r*.14)}),h=el(g,'ellipse',{fill:'#fff',opacity:.75});return{r:r,x:x,sp:sp,off:off,ph:rnd()*6.283,trail:trail,g:g,c:c,h:h}}
for(i=0;i<16;i++){var r=(3+rnd()*10)*u;bub.push(make(r,rnd()*W,(1+r/u/12*1.6)*u,rnd()*H*2,0))}
for(j=0;j<3;j++){var tx=(.12+rnd()*.76)*W,toff=rnd()*H*2;for(i=0;i<7;i++)bub.push(make((1.4+rnd()*1.6)*u,tx,2.2*u,toff+i*26*u,1))}
var v=document.createElement('div');v.style.cssText='position:absolute;inset:0;background:radial-gradient(ellipse at 50% 40%,transparent 55%,rgba(0,10,20,.45) 100%)';o.appendChild(v);
window.onFrame=function(t){var f=t*30,L=H*2;bub.forEach(function(b,k){var d=(b.off+f*b.sp)%L,y=H+40*u-d,x=b.x+Math.sin((f+k*20)/(b.trail?9:18)+b.ph)*(b.trail?5:10)*u,w=Math.sin(f/4+b.ph)*.07,top=Math.max(0,Math.min(1,y/(H*.18))),bot=Math.max(0,Math.min(1,(H+40*u-y)/(60*u)));
b.g.setAttribute('transform','translate('+x.toFixed(1)+' '+y.toFixed(1)+')');b.g.setAttribute('opacity',(top*bot).toFixed(3));b.c.setAttribute('rx',(b.r*(1+w)).toFixed(2));b.c.setAttribute('ry',(b.r*(1-w)).toFixed(2));
b.h.setAttribute('cx',(-b.r*.35).toFixed(2));b.h.setAttribute('cy',(-b.r*.38).toFixed(2));b.h.setAttribute('rx',(b.r*.26).toFixed(2));b.h.setAttribute('ry',(b.r*.16).toFixed(2))})};window.onFrame(0);</script>`;
export const dimHtml = (alpha) => `<div style="position:absolute;inset:0;background:rgba(2,30,50,${alpha})"></div>`;

const SANS = 'Commissioner Variable';
const SERIF = 'Literata Variable';
const INK = '#06243a';
const ACCENT = '#ffcf4a';
const chip = (size, background, color = '#ffffff') => ({ fontFamily: SANS, fontWeight: 600, fontSize: size, lineHeight: 1.15, color, background, padding: size * 0.6, radius: size * 0.5, boxShadow: '0 10px 30px rgba(0,0,0,0.25)', nowrap: true, valign: 'top' });

const subtitleStyle = { fontFamily: 'Manrope Variable', fontSize: 44, fontWeight: 700, color: '#ffffff', background: 'rgba(8,32,54,0.86)', padding: 18, radius: 10, maxWidth: 0.84, lineHeight: 1.25, shadow: false };
const pill = { fontFamily: 'Manrope Variable', fontSize: 44, fontWeight: 800, padding: 16, radius: 14 };

export const BUILTIN_LOOKS = {
  ocean: {
    description: 'Drawn underwater scene with moods (shallow, deep, warm, danger, barren): light rays, specks, bubbles. Cut-out photos swim gently; rounded labels pop in on the spoken word; serif headlines rise; rings mark spots on the photo. Made for nature and fish stories (make_story).',
    fonts: { sans: SANS, serif: SERIF },
    colors: { ink: INK, accent: ACCENT, danger: '#ff4d3d', card: 'rgba(4,28,46,0.8)', blue: '#2d7fc1', pink: '#c94f80', leaf: '#5fbf6a' },
    background: { html: oceanBackHtml('shallow') },
    brand: { text: '', icon: '', style: { fontFamily: SANS, fontWeight: 600, fontSize: 32, color: '#ffffff', textShadow: '0 2px 10px rgba(0,0,0,0.5)', anchor: 'left' } },
    photo: { fit: 'contain', zoom: 0.04 },
    subtitles: { style: { fontFamily: SANS, fontWeight: 600, fontSize: 54, lineHeight: 1.3, color: '#ffffff', background: 'rgba(0,12,22,0.62)', padding: 28, radius: 14, maxWidth: 0.87, balance: true, valign: 'bottom', shadow: false } },
    title: { style: { fontFamily: SERIF, fontWeight: 700, fontSize: 88, lineHeight: 1.05, color: '#ffffff', shadow: 'soft', maxWidth: 0.9, valign: 'top' } },
    name: { style: { fontFamily: SERIF, fontWeight: 700, fontSize: 124, lineHeight: 1.05, color: '#ffffff', shadow: 'soft', valign: 'top' }, latin: { fontFamily: SERIF, fontWeight: 400, italic: true, fontSize: 44, color: '#ffffff', shadow: false, valign: 'top' } },
    labels: { yellow: chip(48, ACCENT, INK), dark: chip(48, 'rgba(4,28,46,0.8)'), red: chip(48, '#ff4d3d'), white: chip(48, '#ffffff', INK) },
    chip: chip(48, 'rgba(4,28,46,0.8)'),
    endCard: {
      title: { fontFamily: SERIF, fontWeight: 700, fontSize: 87, lineHeight: 1.1, color: '#ffffff', textShadow: '0 4px 24px rgba(0,0,0,0.5)', maxWidth: 0.87, balance: true, valign: 'top' },
      pill: { fontFamily: SANS, fontWeight: 600, fontSize: 42, lineHeight: 1.15, color: INK, background: ACCENT, padding: 32, radius: 60, nowrap: true, valign: 'top' },
      url: { fontFamily: SANS, fontWeight: 600, fontSize: 46, color: '#ffffff', textShadow: '0 2px 16px rgba(0,0,0,0.6)', valign: 'top' },
    },
    // Positions in pixels of a 1080×1920 (portrait) or 1920×1080 (landscape) frame.
    story: {
      portrait: { headline: 290, chips: 330, chipRow: 105, fish: { y: 820, width: 900 }, reveal: { fish: 860, name: 290, alt: 480, latin: 1180 }, subtitles: 1450, safeBottom: 400, brand: { x: 60, y: 150, icon: 76, size: 32 }, full: { top: 300, card: 960 }, cta: { top: 330, scale: 0.95 } },
      landscape: { headline: 120, chips: 150, chipRow: 95, fish: { y: 600, width: 1100 }, reveal: { fish: 600, name: 110, alt: 290, latin: 930 }, subtitles: 1016, safeBottom: 0, brand: { x: 48, y: 40, icon: 64, size: 26, right: true }, full: { top: 90, card: 1000 }, cta: { top: 120, scale: 0.85 } },
    },
    layout: {
      portrait: { brand: [0.139, 0.098], photo: { y: 0.427, scale: 0.889 }, title: 0.151, labels: 0.172, labelRow: 0.055, name: 0.151, subtitles: 0.755, endCard: [0.313, 0.426, 0.476] },
      landscape: { brand: [0.12, 0.067], photo: { y: 0.556, scale: 0.68 }, title: 0.111, labels: 0.139, labelRow: 0.088, name: 0.102, subtitles: 0.94, endCard: [0.3, 0.5, 0.6] },
    },
    ambience: { volume: 0.16 },
    loudness: -14,
  },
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
