// The "footage" of the demo video: four shots of space drawn by small WebGL programs (nothing is downloaded, nothing
// is licensed from anyone). Each one is an ordinary Montaz motion graphic: it draws the picture for the time it is given.

const COMMON = `
precision highp float;
uniform vec2 R; uniform float T; uniform float D;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float h31(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*vn(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return s;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
// Stars on the sphere of directions: they bend with the light around the black hole.
vec3 stars(vec3 d){vec3 col=vec3(0);
 for(int k=0;k<3;k++){float sc=k==0?55.:k==1?110.:190.;
  vec3 a=abs(d);vec2 uv;float f;
  if(a.x>a.y&&a.x>a.z){uv=d.yz/a.x;f=d.x>0.?1.:2.;}else if(a.y>a.z){uv=d.xz/a.y;f=d.y>0.?3.:4.;}else{uv=d.xy/a.z;f=d.z>0.?5.:6.;}
  vec2 g=uv*sc*.5,id=floor(g);vec2 q=fract(g)-.5;float r=h21(id+f*37.+float(k)*91.);
  if(r>.82){vec2 o=(vec2(h21(id+f+3.1),h21(id+f+7.7))-.5)*.6;float m=pow(fract(r*57.3),6.);
   float s=exp(-dot(q-o,q-o)*(k==0?260.:110.))*(.25+2.6*m);
   col+=s*mix(vec3(1.,.78,.58),vec3(.62,.78,1.),fract(r*931.))*(k==0?1.5:.75);}}
 return col;}
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
vec3 finish(vec3 c,vec2 uv){c=aces(c);c=pow(c,vec3(1./2.2));c*=1.-.28*dot(uv,uv);
 return c+(h21(gl_FragCoord.xy+fract(T)*61.)-.5)/200.;}
`;

const ORBIT = `
float land(vec3 n){return fbm(n*2.1+vec3(4.2,1.3,7.7));}
void main(){
 vec2 uv=(gl_FragCoord.xy-.5*R)/R.y;float k=T/D;
 vec3 ro=vec3(0.,0.,-2.35+.1*k),rd=normalize(vec3(uv.x,uv.y,1.35));
 vec3 c=vec3(.28-.1*k,-1.02,0.);float rad=1.22;
 vec3 sun=normalize(vec3(.33,.015+.15*k,1.));
 vec3 oc=ro-c;float b=dot(oc,rd),q=b*b-dot(oc,oc)+rad*rad;
 vec3 col=stars(rd)*.9;
 col+=vec3(.035,.04,.10)*pow(fbm(rd*3.+2.),3.)*.9;
 float near=length(cross(oc,rd));float sd=max(dot(rd,sun),0.);
 float vis=q>0.?0.:smoothstep(0.,.03,near-rad);
 col+=vec3(1.,.82,.6)*(pow(sd,5200.)*40.+pow(sd,420.)*1.1+pow(sd,40.)*.10)*vis;
 if(q>0.){float t=-b-sqrt(q);vec3 p=ro+rd*t,n=normalize(p-c);
  vec3 m=n;m.xz=rot(.9+.10*k)*m.xz;m.yz=rot(.5)*m.yz;
  float h=land(m),l=smoothstep(.52,.56,h);
  vec3 cm=m;cm.xz=rot(.05*k)*cm.xz;float w=fbm(cm*3.+fbm(cm*5.)*1.4);float cl=smoothstep(.50,.78,w+.12*fbm(cm*14.));
  vec3 sea=vec3(.008,.045,.13),gr=mix(vec3(.05,.10,.035),vec3(.24,.17,.09),smoothstep(.56,.7,h));
  vec3 al=mix(sea,gr,l);float nl=dot(n,sun);float day=smoothstep(-.08,.35,nl);
  vec3 hv=normalize(sun-rd);float sp=pow(max(dot(n,hv),0.),70.)*(1.-l)*(1.-cl);
  vec3 s=al*day*2.6+vec3(1.,.75,.5)*sp*1.6;s=mix(s,vec3(1.05)*day*1.25+vec3(.9,.35,.14)*smoothstep(.18,0.,abs(nl-.04))*.5,cl*.85);
  float grid=fbm(m*38.)*fbm(m*9.+3.);float city=pow(smoothstep(.27,.5,grid),2.)*l*(1.-cl*.8)*smoothstep(.04,-.14,nl);
  city*=.35+1.9*step(.5,vn(m*210.));
  s+=vec3(1.,.62,.25)*city*1.1;
  float fr=pow(1.-max(dot(n,-rd),0.),3.2);
  s+=mix(vec3(1.,.36,.12),vec3(.16,.45,1.),smoothstep(-.05,.3,nl))*fr*smoothstep(-.35,.25,nl)*1.8;
  col=s+vec3(.012,.022,.05)*fr;}
 else{float a=near-rad;vec3 p=ro+rd*(-b),n=normalize(p-c);float nl=dot(n,sun);
  float lit=smoothstep(-.5,.35,nl+.35*pow(sd,6.));
  col+=(vec3(.14,.42,1.)*exp(-a*26.)*1.5+vec3(1.,.42,.16)*exp(-a*60.)*pow(sd,5.)*3.5)*lit;}
 // anamorphic streak from the sun
 vec2 sp2=sun.xy/sun.z*1.35;vec2 e=uv-sp2;
 col+=vec3(.30,.50,1.)*exp(-abs(e.y)*95.)*exp(-abs(e.x)*1.9)*.55*smoothstep(.05,.5,k);
 gl_FragColor=vec4(finish(col,uv),1.);}
`;

const NEBULA = `
void main(){
 vec2 uv=(gl_FragCoord.xy-.5*R)/R.y;float k=T/D;
 vec3 rd=normalize(vec3(uv*rot(.12*k-.1),1.1));vec3 ro=vec3(.3,.1,T*.42);
 vec3 col=vec3(0);float tr=1.;float dt=.06;float j=h21(gl_FragCoord.xy)*dt;
 for(int i=0;i<64;i++){float t=.35+float(i)*dt+j;vec3 p=ro+rd*t;
  float tun=length(p.xy-vec2(.3,.1));
  float w=fbm(p*1.5);float f1=fbm(p*2.6+w*2.4);float rg=1.-abs(2.*fbm(p*3.4+w*1.6+7.)-1.);
  float d=f1*.75+rg*.30-.69+.20*smoothstep(.1,1.3,tun);
  if(d>0.){d=min(d*9.,1.6);float g=vn(p*1.3+5.);
   vec3 c=mix(vec3(.05,.16,.80),vec3(.95,.10,.34),smoothstep(.35,.60,g));c=mix(c,vec3(1.,.50,.14),smoothstep(.55,.78,vn(p*2.1+11.)));
   c=mix(c,vec3(.03,.55,.62),smoothstep(.62,.8,vn(p*1.4+23.))*.8);
   float edge=exp(-d*2.4);
   col+=tr*d*dt*c*(.10+3.4*edge*edge);tr*=exp(-d*dt*7.5);}
  if(tr<.02)break;}
 vec3 core=vec3(1.,.86,.75)*(pow(max(rd.z,0.),160.)*.35+pow(max(rd.z,0.),22.)*.05);
 col+=tr*(stars(rd)*1.2)+core*(.3+.6*tr);
 // near stars that stream past
 for(int l=0;l<5;l++){float z=fract(float(l)/5.+T*.26);float s=mix(9.,.5,z);vec2 g=uv*s+float(l)*17.3;vec2 id=floor(g),f=fract(g)-.5;
  float r=h21(id);vec2 o=(vec2(h21(id+1.7),h21(id+9.1))-.5)*.7;vec2 q=f-o;vec2 dir=normalize(uv+1e-4);
  float along=dot(q,dir),across=dot(q,vec2(-dir.y,dir.x));
  float st=exp(-across*across*26000./s)*exp(-along*along*260./s);
  col+=step(.80,r)*st*smoothstep(0.,.35,z)*smoothstep(1.,.8,z)*vec3(.8,.9,1.)*.9;}
 gl_FragColor=vec4(finish(col*1.25,uv),1.);}
`;

// Light rays are bent step by step around the hole (Schwarzschild), so the back of the disk shows above and below it.
const hole = (camera) => `
vec4 disk(vec3 p,vec3 v){float r=length(p.xz);float in0=2.55,out0=9.5;if(r<in0||r>out0)return vec4(0);
 float a=atan(p.z,p.x);float om=5.2/pow(r,1.5);float cyc=3.;float acc=0.;
 for(int i=0;i<2;i++){float ph=fract(T/cyc+float(i)*.5);float w=1.-abs(2.*ph-1.);float an=a+om*(ph*cyc+3.)+float(i)*2.1;
  vec3 q=vec3(cos(an)*r,sin(an)*r,0.);vec3 s=vec3(q.xy*.42,r*2.6);
  acc+=w*(.65*fbm(vec3(r*3.4,cos(an)*2.2,sin(an)*2.2))+.6*fbm(s*1.5)-.12);}
 float rings=.75+.35*vn(vec3(r*9.,2.,1.));float n=pow(clamp(acc*1.28,0.,1.6),2.4)*rings;
 float x=(r-in0)/(out0-in0);float e=smoothstep(0.,.05,x)*pow(1.-x,1.7);
 vec3 vel=normalize(vec3(-p.z,0.,p.x));float beta=.62/sqrt(r*.42);float dop=1./(1.+beta*dot(vel,normalize(v)));float b=pow(dop,2.6);
 float heat=clamp(1.25-x*1.35,0.,1.2)*mix(.8,1.12,clamp(dop-.5,0.,1.));
 vec3 c=mix(vec3(.75,.10,.015),vec3(1.,.42,.10),smoothstep(0.,.55,heat));c=mix(c,vec3(1.,.66,.32),smoothstep(.55,1.15,heat));c=mix(c,vec3(1.,.90,.74),smoothstep(1.15,1.9,heat*dop));
 float dens=e*n;return vec4(c*dens*min(b,2.6)*.95*(.30+1.5*heat*heat),clamp(dens*2.4,0.,.96));}
void main(){
 vec2 uv=(gl_FragCoord.xy-.5*R)/R.y;float k=T/D;float e=k*k*(3.-2.*k);
 ${camera}
 vec3 f=normalize(ta-ro),s=normalize(cross(f,vec3(sin(roll),cos(roll),0.))),u=cross(s,f);
 vec3 v=normalize(uv.x*s+uv.y*u+zoom*f);vec3 p=ro;
 vec3 hv=cross(p,v);float h2=dot(hv,hv);vec3 col=vec3(0);float tr=1.;float mn=1e3;bool fell=false;
 p+=v*.05*h21(gl_FragCoord.xy);
 for(int i=0;i<260;i++){float r=length(p);mn=min(mn,r);if(r<1.){fell=true;break;}if(r>34.&&dot(p,v)>0.)break;
  float st=clamp(.085*r,.03,1.4);if(abs(p.y)<.6&&r<11.)st=min(st,.05+.22*abs(p.y)/max(abs(v.y),.12)+.05*r*.4);
  vec3 a=-1.5*h2*p/pow(r,5.);vec3 v2=v+a*st;vec3 q=p+v2*st;
  if(p.y*q.y<0.){float m=p.y/(p.y-q.y);vec4 d=disk(mix(p,q,m),v2);col+=tr*d.rgb;tr*=1.-d.a;}
  // thin glowing gas just above the disk
  float rr=length(q.xz);if(rr>2.4&&rr<9.)col+=tr*vec3(1.,.42,.14)*exp(-abs(q.y)*9.)*.030*st*pow(1.-(rr-2.4)/6.6,2.)*1.6;
  p=q;v=v2;if(tr<.02)break;}
 if(!fell){vec3 d=normalize(v);vec3 sky=stars(d)*1.25;float g=fbm(d*2.4+3.);float band=exp(-pow(dot(d,normalize(vec3(.35,1.,.22)))*2.8,2.));
  sky+=mix(vec3(.05,.07,.20),vec3(.32,.10,.16),g)*band*pow(g,2.)*.22;col+=tr*sky;}
 col+=tr*vec3(1.,.72,.42)*exp(-pow((mn-1.52)*15.,2.))*.9*(fell?0.:1.);
 gl_FragColor=vec4(finish(col,uv),1.);}
`;

const WIDE = hole(`float an=-.55+.50*e;float di=mix(24.,15.5,e);float el=mix(.17,.085,e);
 vec3 ro=di*vec3(sin(an)*cos(el),sin(el),-cos(an)*cos(el)),ta=vec3(0.,0.,0.);float roll=mix(-.20,-.10,e);float zoom=1.55;`);
const FALL = hole(`float an=.25+.75*e;float di=mix(11.5,3.6,k*k);float el=mix(.42,.16,e);
 vec3 ro=di*vec3(sin(an)*cos(el),sin(el),-cos(an)*cos(el)),ta=vec3(0.);float roll=mix(.10,.55,e);float zoom=mix(1.15,.85,e);`);

/** A motion graphic that fills the frame with one shader. Bloom is added by drawing the picture again, blurred. */
const page = (frag) => `<style>canvas{position:absolute;inset:0;width:100%;height:100%}#b{mix-blend-mode:screen;opacity:.55;filter:blur(1.5vw) brightness(1.15) contrast(1.35)}#c{mix-blend-mode:screen;opacity:.3;filter:blur(.35vw)}</style>
<canvas id="a"></canvas><canvas id="b"></canvas><canvas id="c"></canvas>
<script>
const a=document.getElementById('a'),b=document.getElementById('b'),c=document.getElementById('c');
const gl=a.getContext('webgl',{preserveDrawingBuffer:true,antialias:false,alpha:false});
let P;
function sh(t,s){const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));gl.attachShader(P,o);}
try{P=gl.createProgram();sh(gl.VERTEX_SHADER,'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}');sh(gl.FRAGMENT_SHADER,${JSON.stringify(COMMON + frag)});
gl.linkProgram(P);gl.useProgram(P);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.bindAttribLocation(P,0,'p');gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
}catch(e){document.body.innerHTML='<pre style="color:#f66;font-size:2vw">'+e.message+'</pre>';}
window.onFrame=(t,d)=>{const s=devicePixelRatio||1,w=Math.round(innerWidth*s),h=Math.round(innerHeight*s);
 if(a.width!==w||a.height!==h){a.width=w;a.height=h;b.width=c.width=w>>1;b.height=c.height=h>>1;}
 gl.viewport(0,0,w,h);const u=n=>gl.getUniformLocation(P,n);gl.uniform2f(u('R'),w,h);gl.uniform1f(u('T'),t);gl.uniform1f(u('D'),d);gl.drawArrays(gl.TRIANGLES,0,3);gl.finish();
 for(const k of [b,c])k.getContext('2d').drawImage(a,0,0,k.width,k.height);};
</script>`;

/** Name, seconds and the graphic of each shot, in the order they are used. */
export const SHOTS = [
  { name: 'Earth orbit.mp4', seconds: 5, html: page(ORBIT) },
  { name: 'Nebula.mp4', seconds: 4.5, html: page(NEBULA) },
  { name: 'Black hole.mp4', seconds: 8, html: page(WIDE) },
  { name: 'The fall.mp4', seconds: 5, html: page(FALL) },
];
