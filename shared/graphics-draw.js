// Draws the ready graphics of shared/graphics.js. Each is the HTML of a graphic clip, made anew whenever the piece
// changes. Sizes are reference pixels, 1080 on the shorter side of the picture, so a piece looks the same in every
// format. Time comes only from window.onFrame(t, duration); nothing uses timers, blend modes or live filters over the
// whole picture, which are slow to export. The fonts it names are put in by Stage.tsx.
//
// Everything a person or a file brings (words, colours, numbers) goes through pieceValues, esc and js.
import { PIECES, chartRows, pieceValues } from './graphics.js';
import { ICONS, ICON_BOX } from './icon-data.js';
import { findPlace, fitCamera, mapHtml } from './maps.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const js = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
const greek = (s) => /[\u0370-\u03ff\u1f00-\u1fff]/.test(s);
const LINE = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';

/** An icon as SVG, 1em big, in the colour of the text around it. `key` keeps the masks of two icons apart. */
export function iconSvg(name, key = '') {
  if (!Object.prototype.hasOwnProperty.call(ICONS, name)) return '';
  const shapes = ICONS[name][2].replace(/~/g, LINE).replace(/(id="|url\(#)/g, `$1${key}`);
  return `<svg class="ic" viewBox="${ICON_BOX}" width="1em" height="1em" fill="none">${shapes}</svg>`;
}

/** Black or white letters, whichever reads better on this colour. */
function on(colour) {
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(colour)?.[1];
  if (!h) return '#fff';
  const [r, g, b] = (h.length === 3 ? [...h].map((c) => c + c) : h.match(/../g)).map((x) => parseInt(x, 16) / 255);
  return 0.3 * r + 0.59 * g + 0.11 * b > 0.6 ? '#10161d' : '#fff';
}

// The helpers inside a piece. W, H: the picture in reference pixels. ap() rises 0 → 1 from `at` over `d` seconds, pop()
// goes a little over 1 first, out() falls to 0 in the last moments of the clip. snug() makes the box #b smaller until
// it fits the picture and its words fit the box (unless `loose`): once per size, and again when the fonts are in. A frame can run before it has a size: that does
// not count. widest() writes the longest words the box will hold, where they change (a number that counts).
const LIB = `var R=document.getElementById('r'),W=1080,H=1080,was='',loose=0,widest=null;
function $(i){return document.getElementById(i)}
function cl(x){return x<0?0:x>1?1:x}
function eo(x){return x>=1?1:(1-Math.pow(2,-10*x))/(1-Math.pow(2,-10))}
function io(x){x=cl(x);return x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2}
function ap(t,at,d){return eo(cl((t-at)/(d||.6)))}
function pop(t,at,d){var x=cl((t-at)/(d||.55))-1;return x<=-1?0:1+2.6*x*x*x+1.6*x*x}
function out(t,d,n){n=n||.4;return d>n*2?1-io((t-(d-n))/n):1}
var sd=7;function rnd(){sd=(sd*9301+49297)%233280;return sd/233280}
function fit(){var w=innerWidth||1080,h=innerHeight||1080,u=Math.min(w,h)/1080;W=w/u;H=h/u;
  R.style.width=W+'px';R.style.height=H+'px';R.style.transform='scale('+u+')';R.className=h>w?'p':'l';
  var now=W+'/'+H+'/'+(document.fonts?document.fonts.status:'');if(now!==was&&snug())was=now}
function snug(){var b=$('b');if(!b)return 1;if(!innerWidth||!b.offsetWidth)return 0;if(widest)widest();b.style.fontSize='';var base=parseFloat(getComputedStyle(b).fontSize),k=1;
  for(var i=0;i<6;i++){var f=Math.min((W-100)/b.scrollWidth,(H*.86)/b.scrollHeight,loose||b.scrollWidth<b.offsetWidth+2?1:b.offsetWidth/b.scrollWidth);if(f>=1)break;k*=f*.99;b.style.fontSize=base*k+'px'}return 1}
function each(c,f){var a=document.querySelectorAll?document.querySelectorAll(c):[];for(var i=0;i<a.length;i++)f(a[i],i,a.length)}
function rise(c,t,at,gap){each(c,function(e,i){var p=ap(t,at+i*(gap||.07),.8);e.style.transform='translateY('+((1-p)*112).toFixed(2)+'%)'})}
function op(e,v){if(e)e.style.opacity=cl(v).toFixed(3)}
`;

const CSS = `html,body{margin:0;height:100%;overflow:hidden}#r{position:absolute;left:0;top:0;transform-origin:0 0;overflow:hidden}#r *{box-sizing:border-box}
.pos{position:absolute;inset:0;display:flex;padding:84px 90px}.p .pos{padding:210px 64px 430px}
.pos.middle{align-items:center;justify-content:center;padding:50px;text-align:center}.p .pos.middle{padding:50px}
.bottom{align-items:flex-end;justify-content:center}.bottom-left{align-items:flex-end}.bottom-right{align-items:flex-end;justify-content:flex-end}
.top{align-items:flex-start;justify-content:center}.top-left{align-items:flex-start}.top-right{align-items:flex-start;justify-content:flex-end}
#b{flex:none;max-width:min(1500px,100%);line-height:1.14}.p #b{max-width:min(952px,100%)}
.ic{display:block;flex:none}.sha{text-shadow:0 .03em .22em rgba(0,0,0,.6)}.cap{text-transform:uppercase;letter-spacing:.03em}
.w{display:inline-block;overflow:hidden;vertical-align:top;padding:.12em .04em .16em;margin:-.12em -.04em -.16em}.w>span{display:inline-block}
#sh{position:absolute;inset:0;opacity:0}`;

function page(v, body, script, css = '') {
  const words = Object.values(v).filter((x) => typeof x === 'string').join(' ');
  return `<style>${CSS}#b{font-family:"${v.font || 'Manrope Variable'}",system-ui,sans-serif;color:${v.ink || '#fff'}}${css}</style><div id="r"${greek(words) ? ' lang="el"' : ''}>${body}</div><script>(function(){${LIB}${script}window.onFrame(0,0);
// That first look asked for the fonts and was measured without them.
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(function(){was=''})})();</script>`;
}

/** A frame function that fits the page first. */
const frame = (code) => `window.onFrame=function(t,d){fit();var o=out(t,d);${code}};`;
const words = (s, cls = 'i') => esc(s).split(/\s+/).filter(Boolean).map((w) => `<span class="w"><span class="${cls}">${w}</span></span>`).join(' ');
const SHADE = `op($('sh'),ap(t,0,.7)*o);`;
const shadeDiv = (v, colour = '#04080d') => (v.shade > 0 ? `<div id="sh"><div style="position:absolute;inset:0;background:${colour};opacity:${v.shade}"></div></div>` : '<div id="sh"></div>');

/** The map's place for one line of a route: a name it knows, or "Name 39.30, 21.75". */
function stopOf(line) {
  const m = line.match(/^(.*?)[\s:,(]*(-?\d{1,2}(?:[.,]\d+)?)\s*°?\s*[,;\s]\s*(-?\d{1,3}(?:[.,]\d+)?)\s*°?\)?$/);
  if (m) {
    const [lat, lon] = [m[2], m[3]].map((x) => Number(x.replace(',', '.')));
    return { text: m[1].trim(), lonlat: [lon, lat] };
  }
  const found = findPlace(line);
  return found ? { text: line, lonlat: [found[1][0], found[1][1]] } : { text: line, lonlat: null };
}
const rowsOf = (s) => String(s).split('\n').map((x) => x.trim()).filter(Boolean);
const stopsOf = (s) => rowsOf(s).slice(0, 12).map(stopOf);
const onMap = ([lon, lat]) => lon >= -20 && lon <= 50 && lat >= -5 && lat <= 58;

/** What keeps a piece from being drawn as meant, in words for a person or an AI app; null when all is well. */
export function pieceProblem(piece) {
  const v = pieceValues(piece);
  if (!v) return { code: 'unknown' };
  const empty = Object.entries(PIECES[piece.id].fields).find(([k, f]) => f.need && !v[k].trim());
  if (empty) return { code: 'empty', field: empty[0] };
  if (piece.id === 'bars' && !chartRows(v.rows).length) return { code: 'rows', field: 'rows' };
  if (piece.id === 'route') {
    const stops = stopsOf(v.stops);
    const lost = stops.filter((s) => !s.lonlat).map((s) => s.text);
    if (lost.length) return { code: 'places', field: 'stops', names: lost };
    const off = stops.filter((s) => !onMap(s.lonlat)).map((s) => s.text);
    if (off.length) return { code: 'off', field: 'stops', names: off };
  }
  return null;
}

/** The same in English, for the tools. */
export function problemText(piece) {
  const p = pieceProblem(piece);
  if (!p) return '';
  if (p.code === 'empty') return `"${piece.id}" needs "${p.field}".`;
  if (p.code === 'rows') return `"${piece.id}": rows are "name: number", one per line.`;
  if (p.code === 'places') return `The map does not know ${p.names.map((n) => `"${n}"`).join(', ')}: write the latitude and longitude after the name, "Name 39.30, 21.75".`;
  if (p.code === 'off') return `${p.names.map((n) => `"${n}"`).join(', ')}: outside the map (Europe and the Mediterranean, latitude -5 to 58, longitude -20 to 50).`;
  return `No ready graphic "${piece?.id}".`;
}

const MAP_LOOKS = {
  sea: {},
  paper: { sea0: '#c9dcd8', sea1: '#b4ccc9', sea2: '#9dbab8', land: '#f6eeda', landEdge: '#b9a57c' },
  night: { sea0: '#13233a', sea1: '#0b1728', sea2: '#060d18', land: '#2b3d52', landEdge: '#4d6680', border: 'rgba(160,190,220,.35)' },
};

// A hand's line: points a little off their place, joined softly. Three such lines take turns, so it seems alive.
const HAND = `var NS='http://www.w3.org/2000/svg';
function rough(p,seed,amp){sd=seed;var q=p.map(function(a){return[a[0]+(rnd()-.5)*amp,a[1]+(rnd()-.5)*amp]}),s='M'+q[0][0].toFixed(1)+' '+q[0][1].toFixed(1);
  if(q.length<4)return s+q.slice(1).map(function(a){return'L'+a[0].toFixed(1)+' '+a[1].toFixed(1)}).join('');
  for(var i=1;i<q.length-1;i++){var e=i===q.length-2?q[i+1]:[(q[i][0]+q[i+1][0])/2,(q[i][1]+q[i+1][1])/2];s+='Q'+q[i][0].toFixed(1)+' '+q[i][1].toFixed(1)+' '+e[0].toFixed(1)+' '+e[1].toFixed(1)}return s}
function draw(id,p,k,t,amp){[id,id+'s'].forEach(function(n){var e=$(n);if(!e)return;e.setAttribute('d',rough(p,11+37*(Math.floor(t*6)%3),amp));e.style.strokeDashoffset=(1-k).toFixed(4);e.style.visibility=k>0?'visible':'hidden'})}
function along(a,b,n){var o=[];for(var i=0;i<=n;i++)o.push([a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n]);return o}
`;
// Every line twice: a dark one below, so that it reads on any picture.
const strokes = (ids, colour, w) => `<svg id="sv" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible" fill="none" stroke-linecap="round" stroke-linejoin="round">${ids.map((i) => `<path id="${i}s" pathLength="1" stroke-dasharray="1 2" stroke="#000" stroke-opacity=".38" stroke-width="${w + 7}"/>`).join('')}${ids.map((i) => `<path id="${i}" pathLength="1" stroke-dasharray="1 2" stroke="${colour}" stroke-width="${w}"/>`).join('')}</svg>`;

const DRAW = {
  'label-bar': (v) => {
    const right = /right/.test(v.place);
    return page(v, `<div class="pos ${v.place}"><div id="b" class="${v.box ? '' : 'sha'}"><i id="bar"></i><div id="tx"><div id="in"><div id="a">${esc(v.title)}</div>${v.sub ? `<div id="s">${esc(v.sub)}</div>` : ''}</div></div></div></div>`,
      frame(`var p=ap(t,.15,.7)*o,q=ap(t,.35,.7);$('bar').style.transform='scaleY('+(ap(t,0,.4)*(o>.02?1:o*50)).toFixed(3)+')';
      $('tx').style.clipPath='inset(0 ${right ? '0 0 ' : ''}'+((1-p)*100).toFixed(2)+'%${right ? '' : ' 0 0'})';$('in').style.transform='translateX('+(${right ? '' : '-'}(1-q)*60).toFixed(1)+'px)';if($('s'))op($('s'),ap(t,.5,.6));`),
      `#b{display:flex;${right ? 'flex-direction:row-reverse;text-align:right;' : 'text-align:left;'}font-size:${60 * v.size}px}#bar{flex:none;width:.2em;background:${v.color};border-radius:.1em}
      #tx{${v.box ? 'background:rgba(9,15,22,.78);' : ''}padding:.32em .62em .38em}#a{font-weight:750}#s{font-size:.6em;font-weight:500;opacity:0;color:${v.box ? v.color : v.ink};margin-top:.15em}`);
  },
  'label-line': (v) => {
    const side = /right/.test(v.place) ? 'right' : /left/.test(v.place) ? 'left' : 'center';
    return page(v, `<div class="pos ${v.place}"><div id="b" class="sha"><div id="a">${words(v.title)}</div><i id="ln"></i>${v.sub ? `<div id="s">${esc(v.sub)}</div>` : ''}</div></div>`,
      frame(`op($('b'),o);rise('.i',t,.1,.08);$('ln').style.transform='scaleX('+(io(t/.75)*o).toFixed(4)+')';if($('s')){var q=ap(t,.6,.7);op($('s'),q);$('s').style.transform='translateY('+((1-q)*-18).toFixed(1)+'px)'}`),
      `#b{text-align:${side};font-size:${62 * v.size}px}#a{font-weight:700}#ln{display:block;height:.09em;margin:.2em 0 .24em;background:${v.color};border-radius:9px;transform-origin:${side} 50%}#s{font-size:.56em;font-weight:500}`);
  },
  'label-pill': (v) => page(v, `<div class="pos ${v.place}"><div id="b"><div id="pl">${v.icon ? `<span id="ci">${iconSvg(v.icon)}</span>` : ''}<span id="a">${esc(v.title)}</span></div></div></div>`,
    frame(`var p=ap(t,.25,.7)*o,k=pop(t,0,.5)*(o>.3?1:o/.3);$('pl').style.clipPath='inset(0 '+((1-p)*${v.icon ? 'Math.max(0,100-100*$(\'pl\').offsetHeight/($(\'pl\').offsetWidth||1))' : '100'}).toFixed(2)+'% 0 0 round 99px)';$('b').style.transform='scale('+Math.max(0,k).toFixed(3)+')';op($('a'),ap(t,.4,.5));`),
    `#b{font-size:${52 * v.size}px;transform-origin:${/right/.test(v.place) ? '100%' : /left/.test(v.place) ? '0' : '50%'} 50%}#pl{display:flex;align-items:center;gap:.4em;background:rgba(9,15,22,.8);border-radius:99px;padding:.22em .8em .22em ${v.icon ? '.22em' : '.8em'}}#ci{flex:none;display:flex;align-items:center;justify-content:center;width:1.55em;height:1.55em;border-radius:50%;background:${v.color};color:${on(v.color)}}#ci .ic{width:1em;height:1em}#a{font-weight:700;white-space:nowrap}`),
  place: (v) => {
    const mid = v.place === 'middle';
    const right = /right/.test(v.place);
    return page(v, `<div class="pos ${v.place}"><div id="b" class="sha"><div id="pin"><i id="rg"></i><span id="ci">${iconSvg(v.icon || 'map-pin')}</span></div><div><div id="a">${words(v.title)}</div>${v.sub ? `<div id="s">${esc(v.sub)}</div>` : ''}</div></div></div>`,
      frame(`op($('b'),o);var x=cl(t/.42),y=x<1?-(1-x*x)*260:-Math.abs(Math.sin((t-.42)*9))*34*Math.exp(-(t-.42)*5.5);$('ci').style.transform='translateY('+y.toFixed(1)+'px)';op($('ci'),t/.15);
      var q=cl((t-.42)/.9);$('rg').style.transform='scale('+(.2+q*1.5).toFixed(3)+')';op($('rg'),t<.42?0:(1-q)*.8);rise('.i',t,.45,.08);if($('s'))op($('s'),ap(t,.85,.7));`),
      `#b{display:flex;align-items:center;gap:${mid ? '.1em' : '.35em'};${mid ? 'flex-direction:column;' : right ? 'flex-direction:row-reverse;text-align:right;' : 'text-align:left;'}font-size:${(mid ? 96 : 62) * v.size}px}
      #pin{position:relative;flex:none;color:${v.color}}#ci{display:block;font-size:1.5em;filter:drop-shadow(0 .05em .08em rgba(0,0,0,.5))}#ci .ic path{stroke-width:2.4}#rg{position:absolute;left:10%;right:10%;bottom:-.12em;height:.5em;border:.07em solid ${v.color};border-radius:50%;opacity:0}
      #a{font-weight:800}#s{font-size:.5em;font-weight:500;margin-top:.2em}`);
  },
  'title-rise': (v) => page(v, `${shadeDiv(v)}<div class="pos ${v.place}"><div id="b" class="sha">${v.kicker ? `<div id="k">${esc(v.kicker)}</div>` : ''}<div id="a" class="${v.capitals ? 'cap' : ''}">${words(v.title)}</div>${v.sub ? `<div id="s">${esc(v.sub)}</div>` : ''}</div></div>`,
    frame(`${SHADE}op($('b'),o);if($('k')){var p=ap(t,0,.7);op($('k'),p);$('k').style.letterSpacing=(.32-.14*p).toFixed(3)+'em'}rise('.i',t,.2,.11);if($('s'))op($('s'),ap(t,.7+.11*${rowsOf(v.title.replace(/\s+/g, '\n')).length},.8));`),
    `#b{font-size:${118 * v.size}px;text-align:${/left/.test(v.place) ? 'left' : /right/.test(v.place) ? 'right' : 'center'}}#k{font-size:.32em;font-weight:700;text-transform:uppercase;color:${v.color};margin-bottom:.7em}#a{font-weight:800;line-height:1.08;text-wrap:balance}#s{font-size:.38em;font-weight:500;margin-top:.6em}`),
  'title-frame': (v) => page(v, `${shadeDiv(v)}<div class="pos middle"><div id="b" class="sha"><i class="h" style="top:0;transform-origin:0 0"></i><i class="v" style="right:0;transform-origin:0 0"></i><i class="h" style="bottom:0;transform-origin:100% 0"></i><i class="v" style="left:0;transform-origin:0 100%"></i><div id="tx">${v.kicker ? `<div id="k">${esc(v.kicker)}</div>` : ''}<div id="a" class="${v.capitals ? 'cap' : ''}">${esc(v.title)}</div>${v.sub ? `<div id="s">${esc(v.sub)}</div>` : ''}</div></div></div>`,
    frame(`${SHADE}op($('b'),o);var p=io(t/1.3);each('.h',function(e){e.style.transform='scaleX('+p.toFixed(4)+')'});each('.v',function(e){e.style.transform='scaleY('+p.toFixed(4)+')'});
    var q=ap(t,.55,1);op($('tx'),q);$('tx').style.transform='scale('+(1.06-.06*q+t*.004).toFixed(4)+')';`),
    `#b{position:relative;font-size:${92 * v.size}px;padding:.75em 1em .8em}.h,.v{position:absolute;background:${v.color}}.h{left:0;right:0;height:.045em}.v{top:0;bottom:0;width:.045em}#k{font-size:.34em;font-weight:500;margin-bottom:.45em}#a{font-weight:700;line-height:1.1;text-wrap:balance}#s{font-size:.38em;font-weight:500;margin-top:.55em}`),
  'end-card': (v) => page(v, `${shadeDiv(v, v.background)}<div class="pos middle"><div id="b">${v.icon ? `<div id="ci">${iconSvg(v.icon)}</div>` : ''}<div id="a">${words(v.title)}</div>${v.sub ? `<div id="s">${esc(v.sub)}</div>` : ''}${v.button ? `<div id="bt"><span id="bx">${esc(v.button)}</span></div>` : ''}</div></div>`,
    frame(`op($('sh'),ap(t,0,.7));if($('ci')){var k=pop(t,.15);$('ci').style.transform='scale('+Math.max(0,k*(1+.045*Math.sin(t*4)*cl(t-1))).toFixed(3)+')'}rise('.i',t,.3,.09);if($('s'))op($('s'),ap(t,.8,.8));
    if($('bx')){var q=pop(t,1.1,.5),pr=Math.abs(t-2.1)<.16?1-.07*(1-Math.abs(t-2.1)/.16):1;$('bx').style.transform='scale('+(Math.max(0,q)*pr).toFixed(3)+')'}`),
    `#b{font-size:${96 * v.size}px}#ci{display:flex;justify-content:center;font-size:1.5em;color:${v.color};margin-bottom:.18em}#a{font-weight:800;line-height:1.1;text-wrap:balance}#s{font-size:.44em;font-weight:500;margin-top:.55em;opacity:0}#bt{margin-top:.75em}#bx{display:inline-block;font-size:.46em;font-weight:750;padding:.55em 1.3em;border-radius:99px;background:${v.color};color:${on(v.color)}}`),
  counter: (v) => {
    const comma = v.numbers === 'comma' || (v.numbers === 'auto' && greek(v.unit + v.label));
    return page(v, `${shadeDiv(v)}<div class="pos ${v.place}"><div id="b" class="sha">${v.icon ? `<div id="ci">${iconSvg(v.icon)}</div>` : ''}<div id="a"><span id="n"></span>${v.unit ? `<span id="un">${esc(v.unit)}</span>` : ''}</div>${v.label ? `<div id="s">${esc(v.label)}</div>` : ''}</div></div>`,
      `var A=${js(v.from)},B=${js(v.to)},D=${Math.round(v.decimals)},T=${js(comma ? '.' : ',')},C=${js(comma ? ',' : '.')};
      function nf(x){var s=Math.abs(x).toFixed(D).split('.');return(x<0&&Number(s.join('.'))?'\\u2212':'')+s[0].replace(/\\B(?=(\\d{3})+(?!\\d))/g,T)+(s[1]?C+s[1]:'')}
      widest=function(){$('n').textContent=nf(Math.abs(B)>Math.abs(A)?B:A)};
      ${frame(`${SHADE}var L=Math.min(2.2,Math.max(.5,(d||4)*.5)),x=cl((t-.15)/L),e=1-Math.pow(1-x,4);$('n').textContent=nf(x>=1?B:A+(B-A)*e);
      var p=ap(t,0,.6);op($('b'),p*o);$('b').style.transform='translateY('+((1-p)*50).toFixed(1)+'px)';$('a').style.transform='scale('+(x>=1?1+.05*Math.sin(cl((t-.15-L)/.3)*Math.PI):1).toFixed(4)+')';if($('s'))op($('s'),ap(t,.35,.7));`)}`,
      `#b{font-size:${190 * v.size}px;text-align:${/left/.test(v.place) ? 'left' : /right/.test(v.place) ? 'right' : 'center'}}#ci{font-size:.55em;color:${v.color};margin-bottom:.1em;display:flex;justify-content:${/left/.test(v.place) ? 'flex-start' : /right/.test(v.place) ? 'flex-end' : 'center'}}#a{font-weight:800;line-height:1;white-space:nowrap;font-variant-numeric:tabular-nums}#un{font-size:.42em;color:${v.color};margin-left:.2em}#s{font-size:.25em;font-weight:600;margin-top:.4em}`);
  },
  bars: (v) => {
    const rows = chartRows(v.rows);
    const decimals = Math.min(2, Math.max(0, ...rows.map((r) => (String(r.value).split('.')[1] || '').length)));
    const comma = greek(v.rows + v.title + v.unit);
    return page(v, `<div class="pos middle"><div id="b">${v.title ? `<div id="ti">${esc(v.title)}</div>` : ''}<div id="g">${rows.map((r) => `<div class="nm">${esc(r.name)}</div><div class="tr"><i class="fi"></i></div><div class="va"></div>`).join('')}</div></div></div>`,
      `var V=${js(rows.map((r) => r.value))},M=Math.max.apply(null,V.concat(1e-9)),D=${decimals};
      function nf(x){var s=x.toFixed(D).split('.');return s[0].replace(/\\B(?=(\\d{3})+(?!\\d))/g,${js(comma ? '.' : ',')})+(s[1]?${js(comma ? ',' : '.')}+s[1]:'')+${js(v.unit ? ' ' + v.unit : '')}}
      widest=function(){each('.va',function(e,i){e.textContent=nf(V[i])})};
      ${frame(`var p=ap(t,0,.6);op($('b'),p*o);$('b').style.transform='translateY('+((1-p)*50).toFixed(1)+'px)';each('.fi',function(e,i){var q=ap(t,.35+i*.14,1.3);e.style.transform='scaleX('+(q*V[i]/M).toFixed(4)+')'});
      each('.va',function(e,i){var q=ap(t,.35+i*.14,1.3);e.textContent=nf(V[i]*q);op(e,q*3)});each('.nm',function(e,i){op(e,ap(t,.25+i*.14,.5))});`)}`,
      `#b{font-size:${46 * v.size}px;text-align:left;background:rgba(8,14,22,${v.shade});border-radius:.8em;padding:1em 1.2em 1.1em;width:${v.size > 1 ? 'auto' : '1240px'};min-width:18em}.p #b{width:${v.size > 1 ? 'auto' : '940px'}}#ti{font-weight:800;font-size:1.2em;margin-bottom:.7em}
      #g{display:grid;grid-template-columns:max-content minmax(4em,1fr) max-content;align-items:center;gap:.5em .7em}.nm{font-weight:600;max-width:9em;overflow-wrap:anywhere}.tr{height:.85em;border-radius:.3em;background:rgba(255,255,255,.12);overflow:hidden}.fi{display:block;height:100%;background:${v.color};border-radius:.3em;transform-origin:0 0}.va{font-weight:750;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}`);
  },
  countdown: (v) => page(v, `${shadeDiv(v)}<div class="pos ${v.place}"><div id="b" class="sha"><svg id="rg" viewBox="0 0 100 100" fill="none"><circle cx="50" cy="50" r="45" stroke="rgba(0,0,0,.35)" stroke-width="7"/><circle id="ar" cx="50" cy="50" r="45" pathLength="1" stroke="${v.color}" stroke-width="6" stroke-linecap="round" stroke-dasharray="1 2" transform="rotate(-90 50 50)"/></svg><div id="n"></div>${v.end ? `<div id="e">${esc(v.end)}</div>` : ''}</div></div>`,
    `loose=1;var N=${Math.round(v.seconds)};function f(s){return s<60?String(s):Math.floor(s/60)+':'+('0'+s%60).slice(-2)}
    ${frame(`${SHADE}var left=N-t,s=Math.max(0,Math.ceil(left-1e-6)),run=left>1e-6,k=ap(t,0,.4),z=run?left-Math.floor(left-1e-6):0;$('n').textContent=f(s);$('n').style.fontSize=(N<60?1:.54)+'em';
    op($('n'),run||!$('e')?k:0);$('n').style.transform='scale('+(1+.28*Math.pow(cl(z*2-1),2)).toFixed(3)+')';op($('rg'),(run?1:$('e')?1-(t-N)/.25:1)*k*o);$('ar').style.strokeDashoffset=(1-cl(left/N)).toFixed(4);op($('b'),o);
    if($('e')){var q=pop(t,N,.45);op($('e'),run?0:1);$('e').style.transform='scale('+Math.max(0,q).toFixed(3)+')'}`)}`,
    `#b{position:relative;width:2.3em;height:2.3em;font-size:${190 * v.size}px;font-weight:800}#rg{position:absolute;inset:0;width:100%;height:100%}#n,#e{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-variant-numeric:tabular-nums;line-height:1}#e{color:${v.color};${v.end.length > 7 ? 'font-size:.36em;left:-3.2em;right:-3.2em;text-align:center;line-height:1.1' : 'white-space:nowrap'}}`),
  facts: (v) => {
    const rows = rowsOf(v.rows).slice(0, 6).map((l) => {
      const m = l.match(/^\[([a-z-]+)\]\s*(.*)$/);
      return m && Object.prototype.hasOwnProperty.call(ICONS, m[1]) ? [m[1], m[2]] : ['', l];
    });
    return page(v, `<div class="pos ${v.place}"><div id="b">${v.title ? `<div id="ti">${esc(v.title)}</div>` : ''}${rows.map(([i, l], k) => `<div class="ro"><span class="ci">${i ? iconSvg(i, `k${k}`) : '<i class="dt"></i>'}</span><span>${esc(l)}</span></div>`).join('')}</div></div>`,
      frame(`var p=ap(t,0,.6);op($('b'),p*o);$('b').style.transform='translateY('+((1-p)*50).toFixed(1)+'px)';var step=Math.min(.55,Math.max(.12,((d||6)*.55)/${Math.max(1, rows.length)}));
      each('.ro',function(e,i){var q=ap(t,.35+i*step,.6);op(e,q);e.style.transform='translateX('+((1-q)*-46).toFixed(1)+'px)'});each('.ci',function(e,i){e.style.transform='scale('+Math.max(0,pop(t,.35+i*step,.5)).toFixed(3)+')'});`),
      `#b{font-size:${52 * v.size}px;text-align:left;background:rgba(8,14,22,${v.shade});border-radius:.7em;padding:.85em 1.2em .95em}#ti{font-weight:800;font-size:1.15em;margin-bottom:.45em}.ro{display:flex;align-items:center;gap:.55em;padding:.26em 0;font-weight:600}.ci{flex:none;width:1.25em;color:${v.color};font-size:1.1em;display:flex;justify-content:center}.dt{width:.4em;height:.4em;border-radius:50%;background:${v.color}}`);
  },
  route: (v, o) => {
    const stops = stopsOf(v.stops).filter((s) => s.lonlat && onMap(s.lonlat));
    const d = o.duration;
    const pts = stops.map((s) => s.lonlat);
    const cam = fitCamera(pts, o.width / o.height);
    cam.zoom = Math.min(cam.zoom, 10) * (o.width > o.height ? 0.95 : 0.9);
    // The line leaves when the map has come closer and arrives a moment before the end; every stop's name comes as the line gets there.
    const t0 = Math.min(1, d * 0.2);
    const t1 = Math.max(t0 + 0.3, Math.min(d - 1.2, t0 + 2 + stops.length * 1.5));
    const far = [0];
    for (let i = 1; i < pts.length; i++) far.push(far[i - 1] + Math.hypot((pts[i][0] - pts[i - 1][0]) * Math.cos((pts[i][1] * Math.PI) / 180), pts[i][1] - pts[i - 1][1]));
    const when = (f) => t0 + (t1 - t0) * (f < 0.5 ? Math.cbrt(f / 4) : 1 - Math.cbrt((1 - f) * 2) / 2);
    return mapHtml({
      colors: { ...MAP_LOOKS[v.look], accent: v.color },
      camera: [{ t: 0, ...cam, zoom: cam.zoom * 0.72 }, { t: Math.min(d * 0.35, 2), ...cam }],
      labels: stops.map((s, i) => ({ text: s.text, lonlat: s.lonlat, kind: 'pin', t: i ? when(far[i] / (far[far.length - 1] || 1)) - 0.15 : Math.min(0.4, d * 0.1) })),
      routes: pts.length > 1 ? [{ points: pts, t0, t1 }] : [],
    });
  },
  arrow: (v) => page(v, `${strokes(['l', 'h'], v.color, 11 * Math.sqrt(v.size))}${v.title ? `<div id="tx" class="sha">${esc(v.title)}</div>` : ''}`,
    `${HAND}var X=${v.x},Y=${v.y},sx=${/left/.test(v.from) ? -1 : 1},way=${/top/.test(v.from) ? -1 : 1},S=${v.size};
    ${frame(`var x=$('tx'),w=x&&x.offsetWidth||0,h=x&&x.offsetHeight||0,sy=way,L=330*S;
    // No room for the word on that side of the tip: the arrow comes from the other one.
    if((sy<0?Y*H:H-Y*H)<h+130)sy=Y>.5?-1:1;
    var a=[X*W+sx*14,Y*H+sy*14],dx=Math.min(L*.86,Math.max(60,sx<0?a[0]-90:W-90-a[0])),dy=Math.min(L*.72,Math.max(60,sy<0?a[1]-130:H-130-a[1])),b=[a[0]+sx*dx,a[1]+sy*dy],c=[a[0]+sx*dx*.25,a[1]+sy*dy*.95],p=[];
    for(var i=0;i<=9;i++){var k=i/9,m=1-k;p.push([m*m*b[0]+2*m*k*c[0]+k*k*a[0],m*m*b[1]+2*m*k*c[1]+k*k*a[1]])}
    draw('l',p,io((t-.15)/.6),t,7);var g=Math.atan2(a[1]-c[1],a[0]-c[0]),z=62*Math.sqrt(S);
    draw('h',[[a[0]-z*Math.cos(g-.55),a[1]-z*Math.sin(g-.55)],a,[a[0]-z*Math.cos(g+.55),a[1]-z*Math.sin(g+.55)]],io((t-.65)/.3),t,5);op($('sv'),o);
    if(x){var q=pop(t,.05,.45);x.style.transform='translate('+Math.max(30,Math.min(W-30-w,b[0]-w/2)).toFixed(1)+'px,'+(sy<0?b[1]-h-14:b[1]+14).toFixed(1)+'px) rotate(-3deg) scale('+Math.max(0,q).toFixed(3)+')';op(x,o)}`)}`,
    `#tx{position:absolute;left:0;top:0;max-width:760px;font:750 ${58 * v.size}px/1.12 "${v.font}",system-ui,sans-serif;color:${v.color};text-align:center;width:max-content}`),
  mark: (v) => {
    const parts = v.shape === 'cross' || v.shape === 'underline' ? ['l', 'h'] : ['l'];
    const code = {
      circle: `var p=[];for(var i=0;i<=26;i++){var g=(-115+i*15.4)*Math.PI/180,k=1+.05*(i/26-.5);p.push([cx+rx*k*Math.cos(g),cy+ry*k*Math.sin(g)])}draw('l',p,io((t-.05)/.8),t,Math.min(9,rx*.06));`,
      box: `var c=[[cx-rx,cy-ry],[cx+rx,cy-ry],[cx+rx,cy+ry],[cx-rx,cy+ry],[cx-rx,cy-ry-10]],p=[];for(var i=0;i<4;i++){var q=along(c[i],c[i+1],5);p=p.concat(q)}draw('l',p,io((t-.05)/.9),t,5);`,
      underline: `draw('l',along([cx-rx,cy],[cx+rx,cy-6],6),io((t-.05)/.4),t,8);draw('h',along([cx+rx*.94,cy+${v.line * 1.9}],[cx-rx*.7,cy+${v.line * 1.9}+6],6),io((t-.42)/.4),t,8);`,
      cross: `draw('l',along([cx-rx,cy-ry],[cx+rx,cy+ry],5),io((t-.05)/.3),t,8);draw('h',along([cx+rx,cy-ry],[cx-rx,cy+ry],5),io((t-.36)/.3),t,8);`,
    }[v.shape];
    return page(v, strokes(parts, v.color, v.line), `${HAND}${frame(`var cx=${v.x}*W,cy=${v.y}*H,rx=${v.width / 2}*W,ry=${v.height / 2}*H;${code}op($('sv'),o);`)}`);
  },
  icon: (v) => page(v, `<div class="pos ${v.place}"><div id="b" class="sha"><div id="ci">${iconSvg(v.icon || 'heart')}</div>${v.title ? `<div id="a">${words(v.title)}</div>` : ''}</div></div>`,
    frame(`op($('b'),o);var k=pop(t,0,.6);$('ci').style.transform='scale('+Math.max(0,k*(1+.03*Math.sin(t*3)*cl(t-.8))).toFixed(3)+') rotate('+((1-ap(t,0,.7))*-25).toFixed(2)+'deg)';rise('.i',t,.35,.08);`),
    `#b{display:flex;flex-direction:column;align-items:center;gap:.35em;font-size:${64 * v.size}px;text-align:center}#ci{display:flex;align-items:center;justify-content:center;${v.round ? `width:4em;height:4em;border-radius:50%;background:${v.color};color:${v.ink};box-shadow:0 .2em .7em rgba(0,0,0,.35)` : `color:${v.color};filter:drop-shadow(0 .06em .12em rgba(0,0,0,.5))`}}#ci .ic{width:${v.round ? 2.3 : 3.8}em;height:${v.round ? 2.3 : 3.8}em}#a{font-weight:750}`),
  grain: (v) => page(v, `${v.warm ? `<div class="fu" style="background:rgba(255,160,72,${(v.warm * 0.22).toFixed(3)})"></div>` : ''}${v.corners ? `<div class="fu" style="background:radial-gradient(ellipse at 50% 50%,transparent 52%,rgba(0,0,0,${(v.corners * 0.9).toFixed(3)}) 118%)"></div>` : ''}<canvas id="c" class="fu"></canvas>`,
    // Four pieces of noise, made once; every 24th of a second another one lies somewhere else.
    `var c=$('c'),g=c.getContext&&c.getContext('2d'),N=[];if(g)for(var n=0;n<4;n++){var q=document.createElement('canvas');q.width=q.height=256;var x=q.getContext('2d'),m=x.createImageData(256,256);
    for(var i=0;i<m.data.length;i+=4){var r=(rnd()+rnd()+rnd())/1.5-1,w=r>0?255:0;m.data[i]=m.data[i+1]=m.data[i+2]=w;m.data[i+3]=Math.min(255,Math.abs(r)*${(v.amount * 190).toFixed(1)})}x.putImageData(m,0,0);N.push(q)}
    window.onFrame=function(t){fit();if(!g)return;var w=innerWidth,h=innerHeight;if(c.width!==w||c.height!==h){c.width=w;c.height=h}g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,w,h);if(!w||!h)return;
    var f=Math.floor(t*24+.001);sd=(f*7919+13)%233280;rnd();var k=Math.max(1,Math.min(w,h)/1080)*1.35,ox=Math.floor(rnd()*256),oy=Math.floor(rnd()*256);g.setTransform(k,0,0,k,-ox*k,-oy*k);g.fillStyle=g.createPattern(N[f%4],'repeat');g.fillRect(0,0,w/k+256,h/k+256)};`,
    '.fu{position:absolute;inset:0;width:100%;height:100%}'),
  leak: (v) => page(v, '<i class="k"></i><i class="k"></i><i class="k"></i>',
    `var B=[[0,.9,1.15,.1],[.1,.55,.8,-.25],[.22,.34,.6,.3]];${frame(`var x=d?t/d:0,z=Math.max(W,H);each('.k',function(e,i){var b=B[i],k=cl((x-b[0]*.5)/(1-b[0]*.5)),s=b[1]*z*1.25;
    e.style.width=s+'px';e.style.height=s*b[2]*1.5+'px';var px=-.75*s+(W+.5*s)*k;e.style.transform='translate('+(${v.from === 'right' ? 'W-s-px' : 'px'}).toFixed(1)+'px,'+(H*(.5+b[3])-s*b[2]*.75).toFixed(1)+'px) rotate('+(14*(i-1)+k*20).toFixed(2)+'deg)';op(e,Math.pow(Math.sin(k*Math.PI),.8)*${v.amount})});`)}`,
    `.k{position:absolute;left:0;top:0;border-radius:50%;opacity:0;background:radial-gradient(closest-side,color-mix(in srgb,${v.color} 88%,#fff) 0%,color-mix(in srgb,${v.color} 62%,transparent) 42%,transparent 100%)}.k:nth-child(2){background:radial-gradient(closest-side,rgba(255,244,214,.95),rgba(255,196,110,.5) 45%,transparent)}.k:nth-child(3){background:radial-gradient(closest-side,rgba(255,92,92,.75),rgba(255,70,110,.3) 55%,transparent)}`),
  camcorder: (v) => page(v, `<div id="b" class="sha"><i class="co" style="left:0;top:0;border-width:.1em 0 0 .1em"></i><i class="co" style="right:0;top:0;border-width:.1em .1em 0 0"></i><i class="co" style="left:0;bottom:0;border-width:0 0 .1em .1em"></i><i class="co" style="right:0;bottom:0;border-width:0 .1em .1em 0"></i>
    <div class="t" style="left:1em;top:.8em"><i id="dot"></i>REC</div><div class="t" style="right:1em;top:.8em"><span id="bat"><i></i><i></i><i></i></span></div><div class="t" id="tl">${esc(v.title)}</div><div class="t" style="right:1em;bottom:.8em" id="tc"></div></div>`,
    `function two(n){return('0'+n).slice(-2)}function snug(){}${frame(`var s=Math.floor(${v.start}+t+.0001);$('tc').textContent=two(Math.floor(s/3600)%100)+':'+two(Math.floor(s/60)%60)+':'+two(s%60);op($('dot'),t%1<.55?1:0);op($('b'),1);`)}`,
    `#b{position:absolute;inset:56px;max-width:none!important;font:600 ${46 * v.size}px/1 "Roboto Condensed Variable",system-ui,sans-serif;color:${v.color};letter-spacing:.06em}.p #b{inset:130px 44px 210px}.co{position:absolute;width:1.6em;height:1.6em;border:0 solid ${v.color};opacity:.85}.t{position:absolute;display:flex;align-items:center;font-variant-numeric:tabular-nums;white-space:nowrap}
    #tl{left:1em;bottom:.7em;display:block;max-width:calc(100% - 8em);padding:.1em 0;overflow:hidden;text-overflow:ellipsis}#dot{width:.62em;height:.62em;border-radius:50%;background:#ff3b30;margin-right:.35em}#bat{display:flex;gap:.08em;padding:.1em;width:1.7em;height:.85em;border:.07em solid ${v.color};border-radius:.12em}#bat i{flex:1;background:${v.color}}#bat i:last-child{opacity:.25}`),
  cinema: (v) => page(v, '<i id="u"></i><i id="d"></i>',
    `${frame(`var p=${v.slide ? 'd?io(t/.8)*out(t,d,.8):1' : '1'};$('u').style.transform='translateY('+((p-1)*101).toFixed(2)+'%)';$('d').style.transform='translateY('+((1-p)*101).toFixed(2)+'%)';`)}`,
    `#u,#d{position:absolute;left:-2px;right:-2px;height:${(v.share * 100).toFixed(2)}%;background:${v.color}}#u{top:-1px}#d{bottom:-1px}`),
  confetti: (v) => page(v, '<canvas id="c" style="position:absolute;inset:0;width:100%;height:100%"></canvas>',
    `var c=$('c'),g=c.getContext&&c.getContext('2d'),C=${js([v.color, '#ff5d73', '#4cc9f0', '#80ed99', '#ffffff', '#b388ff'])},Q=[];for(var i=0;i<${Math.round(150 * v.amount)};i++)Q.push([rnd(),rnd(),rnd(),rnd(),rnd(),rnd(),rnd()]);
    window.onFrame=function(t,d){fit();if(!g)return;var w=innerWidth,h=innerHeight,u=Math.min(w,h)/1080;if(c.width!==w||c.height!==h){c.width=w;c.height=h}g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,w,h);g.globalAlpha=d?out(t,d,.7):1;
    Q.forEach(function(q,i){var x,y,a;${v.from === 'top'
      ? 'a=t-q[0]*Math.max(.5,(d||5)*.6);if(a<0)return;x=q[1]*W+Math.sin(a*(1+q[2]*2)+q[3]*6)*50;y=-40+a*(300+q[4]*260)*Math.max(1,H/1500);'
      : "a=t-q[0]*.35-(i%3===0?.5:0);if(a<0)return;var s=i%2?1:-1,k=1.5+q[6],f=(1-Math.exp(-k*a))/k;x=(s<0?-20:W+20)-s*f*(500+q[1]*1500)*Math.max(.62,W/1500);y=H*.86-f*(1000+q[2]*1700)*Math.max(1,H/1500)+a*a*70+a*(150+q[4]*170);x+=Math.sin(a*3+q[3]*6)*18;"}
      if(y>H+40)return;var z=11+q[5]*13;g.setTransform(u,0,0,u,x*u,y*u);g.rotate(q[3]*6+a*(q[2]-.5)*7);g.scale(1,Math.cos(a*(4+q[1]*7)+q[0]*6));g.fillStyle=C[i%C.length];if(i%4===0){g.beginPath();g.arc(0,0,z*.55,0,7);g.fill()}else g.fillRect(-z*.8,-z*.42,z*1.6,z*.84)})};`),
};

/** The HTML of a piece for a picture of this size and a clip this long; '' for one that does not exist. */
export function pieceHtml(piece, { width = 1920, height = 1080, duration = 4 } = {}) {
  const v = pieceValues(piece);
  return v ? DRAW[piece.id](v, { width, height, duration }) : '';
}
