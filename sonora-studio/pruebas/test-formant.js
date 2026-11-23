const fs=require('fs');
const src=fs.readFileSync(process.argv[2],'utf8');
const a=src.indexOf('function workerMain() {'), b=src.indexOf('\n  let worker = null');
const body=src.slice(a,b);
let handler; const out=[];
global.postMessage=(m)=>{ if(m.result) out.push(m.result); };
eval('('+body+')')(); handler=global.onmessage;
const sr=44100, len=sr*2, f0=150;
const env=(f)=>Math.exp(-(((f-700)/150)**2))+0.7*Math.exp(-(((f-1200)/180)**2))+0.25*Math.exp(-(((f-2600)/250)**2))+0.01;
const x=new Float32Array(len);
for(let h=1;h*f0<8000;h++){const A=env(h*f0);for(let i=0;i<len;i++)x[i]+=A*Math.sin(2*Math.PI*h*f0*i/sr)*0.1;}
function run(formants,st){out.length=0;handler({data:{id:1,task:'pitchTempo',args:{channels:[x.slice()],semitones:st,tempo:1,sr,formants}}});return out[0][0];}
// estimate envelope: harmonic amplitudes via DFT at harmonics of known f0
function peakFormant(y,f){let best=0,bf=0;for(let h=1;h*f<4000;h++){const fr=h*f;let re=0,im=0;for(let i=sr/2;i<sr*1.5;i++){re+=y[i]*Math.cos(2*Math.PI*fr*i/sr);im+=y[i]*Math.sin(2*Math.PI*fr*i/sr);}const m=Math.hypot(re,im);if(m>best){best=m;bf=fr;}}return bf;}
const st=5,f1=f0*Math.pow(2,st/12);
const ya=run(false,st), yb=run(true,st);
console.log('original formant peak ~', peakFormant(x,f0),'Hz');
console.log('sin formantes ->', peakFormant(ya,f1).toFixed(0),'Hz','len',ya.length);
console.log('con formantes ->', peakFormant(yb,f1).toFixed(0),'Hz','len',yb.length);
// pitch check: zero crossings irrelevant; check output f0 via harmonic energy at f1 vs f0
function mag(y,fr){let re=0,im=0;for(let i=sr/2;i<sr*1.5;i++){re+=y[i]*Math.cos(2*Math.PI*fr*i/sr);im+=y[i]*Math.sin(2*Math.PI*fr*i/sr);}return Math.hypot(re,im);}
console.log('energía en f0 nueva vs vieja (con formantes):', (mag(yb,f1*4)/ (mag(yb,f0*4)+1e-9)).toFixed(1));
// transient test: click train, tempo 0.8
const c=new Float32Array(sr);for(let k=0;k<4;k++){const p=k*sr/4;for(let i=0;i<200;i++)c[p+i]=Math.exp(-i/30)*(i%2?1:-1)*0.8;}
out.length=0;handler({data:{id:2,task:'pitchTempo',args:{channels:[c],semitones:0,tempo:0.8,sr}}});
const y=out[0][0];let pk=0;for(const v of y)pk=Math.max(pk,Math.abs(v));console.log('pico de los golpes tras estirar (orig 0.8):',pk.toFixed(2));
