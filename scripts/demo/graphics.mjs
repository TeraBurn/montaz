// The motion graphics of the demo video: title, counters, labels that follow the black hole, end card.
// Ordinary Montaz graphics: transparent HTML, scrubbed by time (window.onFrame), no timers.
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const data = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;
const font = data(require.resolve('@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2'), 'font/woff2');

const base = `<style>
@font-face{font-family:M;src:url(${font}) format('woff2');font-weight:200 800}
body{font-family:M,sans-serif;color:#fff}
.lab{font-size:1.15vw;letter-spacing:.34em;text-transform:uppercase;color:#ffc27a;font-weight:600}
</style>
<script>
const cl=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),out=x=>1-Math.pow(1-cl(x),4),$=s=>document.querySelector(s);
const leave=(t,d,s=.45)=>1-cl((t-(d-s))/s);
</script>`;

export const bars = `<style>i{position:absolute;left:0;right:0;height:12vh;background:#000}#u{top:0}#d{bottom:0}</style><i id="u"></i><i id="d"></i>
<script>window.onFrame=t=>{const k=1-Math.pow(1-Math.min(1,t/1.1),4);u.style.transform='translateY('+(-100*(1-k))+'%)';d.style.transform='translateY('+(100*(1-k))+'%)';};</script>`;

export const title = `${base}<style>
#w{position:absolute;left:0;right:0;top:56vh;text-align:center}
#h{font-size:8.6vw;font-weight:330;line-height:1;white-space:nowrap}
#h span{display:inline-block;background:linear-gradient(180deg,#fff 30%,#ffcf9a 100%);-webkit-background-clip:text;color:transparent;padding:0 .08em}
#s{margin-top:2.2vh}
</style><div id="w"><div id="h"></div><div id="s" class="lab">A journey to the edge of a black hole</div></div>
<script>
const T='EVENT HORIZON';h.innerHTML=[...T].map(c=>c===' '?'<span>&nbsp;</span>':'<span>'+c+'</span>').join('');const L=[...h.children];
window.onFrame=(t,d)=>{const o=leave(t,d,.5);
 L.forEach((e,i)=>{const k=out((t-.12-Math.abs(i-6)*.055)/1.1);e.style.opacity=k*o;e.style.filter='blur('+(1-k)*1.1+'vw)';e.style.transform='translateX('+(i-6)*((1-k)*1.2+t*.045)+'vw)';});
 const k=out((t-1)/.9);s.style.opacity=k*o;s.style.letterSpacing=(.34+.16*(1-k))+'em';};
</script>`;

export const flash = `<style>div{position:absolute;inset:0;background:radial-gradient(circle,#fff 0,#ffe2bd 45%,#ff9d4d 100%)}</style><div></div>
<script>const e=document.querySelector('div');window.onFrame=(t,d)=>{const k=t/d;e.style.opacity=k<.3?k/.3*.85:.85*Math.pow(1-(k-.3)/.7,2.2);};</script>`;

/** A big number that counts up, with a small heading, a line and a unit. */
export const counter = ({ heading, to, unit, seconds, size = '8vw', left = '7vw', top = '20vh' }) => `${base}<style>
#w{position:absolute;left:${left};top:${top};text-shadow:0 0 2vw rgba(0,0,0,.65)}#n{font-size:${size};font-weight:300;line-height:1.08;font-variant-numeric:tabular-nums;letter-spacing:-.02em}
#l{height:.22vh;background:linear-gradient(90deg,#ffb45e,rgba(255,180,94,0));width:34vw;transform-origin:left;margin:1.2vh 0 1.6vh}#v{font-size:1.75vw;font-weight:500;opacity:.92}
</style><div id="w"><div class="lab">${heading}</div><div id="n"></div><div id="l"></div><div id="v">${unit}</div></div>
<script>window.onFrame=(t,d)=>{const o=leave(t,d)*cl(t/.3),k=out(t/${seconds});n.textContent=Math.round(${to}*k).toLocaleString('en-US');w.style.opacity=o;l.style.transform='scaleX('+out(t/1.3)+')';w.style.transform='translateX('+(-2*(1-out(t/.8)))+'vw)';v.style.opacity=out((t-.5)/.7);};</script>`;

/** Labels with leader lines. They stay on the picture: the camera's distance is worked out as in the "Black hole" shot. */
export const callouts = ({ offset, shot }) => `${base}<style>
svg{position:absolute;inset:0;width:100%;height:100%}path{fill:none;stroke:#ffd9ac;stroke-width:2}circle{fill:none;stroke:#ffd9ac;stroke-width:2}circle.p{fill:#fff;stroke:none}
.c{position:absolute;white-space:nowrap;text-shadow:0 0 1.2vw #000,0 0 .4vw #000}.c b{display:block;font-size:2.1vw;font-weight:600;line-height:1.2}.c span{font-size:1.25vw;color:#ffd9ac}
</style><svg id="g" viewBox="0 0 1920 1080"></svg><div id="t"></div>
<script>
// x, y on the picture in units of the shadow's radius; the label's place in pixels; when it comes in.
const C=[{a:[-.74,-.70],l:[330,265],at:0,b:'Photon ring',s:'light caught in orbit',r:1},{a:[2.25,-.18],l:[1590,365],at:.9,b:'Accretion disk',s:'gas at millions of degrees'},{a:[.28,.62],l:[1360,815],at:1.8,b:'Event horizon',s:'the point of no return'}];
g.innerHTML=C.map(()=>'<path/><circle class="p" r="5"/><circle/>').join('');
t.innerHTML=C.map(c=>'<div class="c"><b>'+c.b+'</b><span>'+c.s+'</span></div>').join('');
const E=[...t.children];
window.onFrame=(tm,d)=>{const k=cl((tm+${offset})/${shot}),e=k*k*(3-2*k),R=286*15.5/(24+(15.5-24)*e),o=leave(tm,d);
 C.forEach((c,i)=>{const q=tm-c.at,p=out(q/.9),x=960+c.a[0]*R,y=540+c.a[1]*R,[lx,ly]=c.l,ex=c.r?lx+14:lx-14;
  const P=g.children[i*3],D=g.children[i*3+1],O=g.children[i*3+2],mx=c.r?lx+110:lx-70;
  P.setAttribute('d','M'+x+' '+y+' L'+mx+' '+ly+' L'+ex+' '+ly);const L=P.getTotalLength();P.style.strokeDasharray=L;P.style.strokeDashoffset=L*(1-p);P.style.opacity=q<0?0:o*.9;
  for(const n of [D,O]){n.setAttribute('cx',x);n.setAttribute('cy',y);n.style.opacity=q<0?0:o;}
  const pu=q>0?(q%1.6)/1.6:0;O.setAttribute('r',7+26*pu);O.style.opacity=q<0?0:o*(1-pu);
  const z=out((q-.35)/.7);E[i].style.cssText='opacity:'+z*o+';top:'+(ly/10.8-2.6)+'vh;'+(c.r?'right:'+(100-lx/19.2)+'vw;text-align:right':'left:'+lx/19.2+'vw')+';transform:translateY('+(1-z)*1.6+'vh)';});};
</script>`;

export const endCard = (icon) => `${base}<style>
#w{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 42%,#10242b 0,#04080b 48%,#000 100%)}
canvas{position:absolute;inset:0;width:100%;height:100%}img{width:12vw;filter:drop-shadow(0 0 4vw rgba(45,212,191,.55));position:relative}
#n{font-size:8vw;font-weight:700;letter-spacing:-.03em;line-height:1.15;margin-top:1.4vh;position:relative}#p{font-size:2.5vw;font-weight:400;position:relative}#q{margin-top:3.4vh;font-size:1.35vw;font-weight:600;color:#5eead4;letter-spacing:.06em;position:relative}
</style><div id="w"><canvas id="k" width="1920" height="1080"></canvas><img id="i" src="${data(icon, 'image/png')}"><div id="n">Montaz</div><div id="p">Describe the video. Claude edits it.</div><div id="q">Free and open source · Windows · macOS</div></div>
<script>
const x=k.getContext('2d');const rn=i=>{const s=Math.sin(i*127.1+3.7)*43758.5453;return s-Math.floor(s);};
window.onFrame=(t,d)=>{x.clearRect(0,0,1920,1080);
 for(let j=0;j<420;j++){const a=rn(j)*6.2832,z=(rn(j+900)+t*.05)%1,r=90+1150*z*z,s=.6+2*z;x.globalAlpha=Math.min(1,z*1.6)*(1-z*.5)*cl(t/.5)*.8;x.fillStyle=j%5?'#cfe9ff':'#ffd2a0';x.beginPath();x.arc(960+Math.cos(a)*r,450+Math.sin(a)*r,s,0,7);x.fill();}
 w.style.opacity=cl(t/.25);const a=out((t-.1)/.8);i.style.opacity=a;i.style.transform='scale('+(.6+.4*a)+')';
 [[n,.3],[p,.6],[q,.95]].forEach(([e,s])=>{const z=out((t-s)/.8);e.style.opacity=z;e.style.transform='translateY('+(1-z)*3+'vh)';});};
</script>`;
