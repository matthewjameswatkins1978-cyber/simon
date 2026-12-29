// POST Ears v0.1 — original zero-dependency, causal stereo feature extractor.
// No clock authority, audio playback, external services or synthesis.
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const finite=x=>Number.isFinite(x)?x:0;
const db=x=>20*Math.log10(Math.max(x,1e-9));
const level=x=>clamp((db(x)+65)/62);
const median=a=>{a.sort((a,b)=>a-b);return a[a.length>>1]};
const smooth=(a,b,dt,seconds)=>a+(b-a)*(1-Math.exp(-dt/seconds));
export const bands=Object.freeze([30,80,160,320,640,1280,2560,5120,10240,20000]);
export const featureVersion='post.ears.v1';
export function createEars({sampleRate=48000,windowSize=4096,hopSize=1024,profile={},tempoEstimator=null}={}){
 if(!Number.isFinite(sampleRate)||sampleRate<8000||sampleRate>96000||![1024,2048,4096].includes(windowSize)||!Number.isInteger(hopSize)||hopSize<128||hopSize>windowSize)throw Error('Invalid analysis configuration');
 const N=windowSize,K=N/2,dt=hopSize/sampleRate, hz=sampleRate/N;
 const left=new Float32Array(N),right=new Float32Array(N),re=new Float64Array(N),im=new Float64Array(N);
 const win=Float64Array.from({length:N},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(N-1)));
 const rev=Uint16Array.from({length:N},(_,i)=>{let x=i,r=0;for(let n=N;n>1;n>>=1){r=(r<<1)|(x&1);x>>=1}return r});
 const wr=Float64Array.from({length:K},(_,i)=>Math.cos(-2*Math.PI*i/N)),wi=Float64Array.from({length:K},(_,i)=>Math.sin(-2*Math.PI*i/N));
 const spec=new Float64Array(K),prev=new Float64Array(K),hist=Array.from({length:9},()=>new Float64Array(K));
 const hs=new Float64Array(K),ps=new Float64Array(K),tmp=new Array(9),freq=new Array(9);
 let p=0,total=0,since=0,frames=0,fluxMean=0,fluxDev=0,lastOn=-Infinity,hits=[],energyFast=0,energySlow=0,novelty=0,oldChroma=Array(12).fill(0),bpm=null,tempoConfidence=0;
 let config={gain:1,threshold:2.5,silenceDb:-60};setProfile(profile);
 function setProfile(v){for(const [k,min,max] of [['gain',.1,10],['threshold',1,8],['silenceDb',-85,-25]])if(k in v){if(!Number.isFinite(v[k])||v[k]<min||v[k]>max)throw Error('Invalid profile '+k);config[k]=v[k]}return {...config}}
 function fft(ring){for(let j=0;j<N;j++){re[rev[j]]=ring[(p+j)%N]*win[j];im[rev[j]]=0}
   for(let size=2;size<=N;size*=2){let half=size/2,step=N/size;for(let b=0;b<N;b+=size)for(let j=0;j<half;j++){let a=b+j,c=a+half,k=j*step,u=re[c]*wr[k]-im[c]*wi[k],v=re[c]*wi[k]+im[c]*wr[k];re[c]=re[a]-u;im[c]=im[a]-v;re[a]+=u;im[a]+=v}}
 }
 function tempo(now){
   hits=hits.filter(t=>now-t<12*sampleRate);
   if(hits.length<5){bpm=null;tempoConfidence=0;return}
   if(tempoEstimator){const est=tempoEstimator(hits,sampleRate,{minBpm:55,maxBpm:185});tempoConfidence=clamp(finite(est.confidence));bpm=tempoConfidence>.25?est.bpm:null;return}
   // Vote from successive and second-neighbour intervals; prefer the observed pulse.
   const votes=new Float64Array(131);let count=0;
   for(let i=1;i<hits.length;i++)for(let d=1;d<=Math.min(i,2);d++){let b=60*sampleRate*d/(hits[i]-hits[i-d]);while(b<55)b*=2;while(b>185)b/=2;let k=Math.round(b)-55;for(let u=-2;u<=2;u++)if(k+u>=0&&k+u<votes.length)votes[k+u]+=(1-Math.abs(u)/3)/d;count+=1/d}
   let best=0;for(let k=1;k<votes.length;k++)if(votes[k]>votes[best])best=k;
   tempoConfidence=clamp(votes[best]/count);bpm=tempoConfidence>=.38?best+55:null;
 }
 function read(){
   let l2=0,r2=0,cross=0,peak=0;for(let i=0;i<N;i++){let l=left[i],r=right[i];l2+=l*l;r2+=r*r;cross+=l*r;peak=Math.max(peak,Math.abs(l),Math.abs(r))}
   const rms=Math.sqrt((l2+r2)/(2*N)),silent=db(rms*config.gain)<config.silenceDb;
   fft(left);for(let k=0;k<K;k++)spec[k]=re[k]**2+im[k]**2;
   fft(right);for(let k=0;k<K;k++)spec[k]=(spec[k]+re[k]**2+im[k]**2)/(N*N*.375);
   let sum=0,centroid=0,logsum=0,flux=0,prior=0,lowFlux=0,midFlux=0,highFlux=0;const bandPower=Array(9).fill(0);
   for(let k=1;k<K;k++){let f=k*hz,v=spec[k],m=Math.sqrt(v),delta=Math.max(0,m-prev[k]);sum+=v;centroid+=v*f;logsum+=Math.log(v+1e-15);flux+=delta;prior+=prev[k];prev[k]=m;if(f<160)lowFlux+=delta;else if(f<2500)midFlux+=delta;else highFlux+=delta;let b=0;while(b<8&&f>=bands[b+1])b++;if(f>=bands[0]&&f<bands[9])bandPower[b]+=v}
   const fluxValue=clamp(flux/(prior+.015),0,4),threshold=Math.max(.08,fluxMean+config.threshold*Math.max(.025,fluxDev));
   const onset=!silent&&frames>4&&fluxValue>threshold&&total-lastOn>sampleRate*.09;
   if(onset){lastOn=total;hits.push(total);if(hits.length>128)hits.shift();tempo(total)}
   if(total-lastOn>sampleRate*3){bpm=null;tempoConfidence=0;hits=[]}
   fluxDev=smooth(fluxDev,Math.abs(fluxValue-fluxMean),dt,.65);fluxMean=smooth(fluxMean,fluxValue,dt,.8);
   const slot=frames%hist.length;hist[slot].set(spec);let n=Math.min(frames+1,hist.length),harm=0,perc=0,residual=0;
   // Causal median masks: past-only temporal median (horizontal) versus frequency median (vertical).
   // Broad overlapping sources remain estimates, not isolated instruments.
   for(let k=1;k<K;k++){
     tmp.length=n;for(let j=0;j<n;j++)tmp[j]=hist[j][k];let h=median(tmp);
     freq.length=9;for(let j=0;j<9;j++)freq[j]=spec[clamp(k+j-4,1,K-1)];let q=median(freq);
     let a=h*h,b=q*q,den=a+b+1e-25;let hm=a/den,pm=b/den;
     hs[k]=spec[k]*hm;ps[k]=spec[k]*pm;harm+=hs[k]*hm;perc+=ps[k]*pm;residual+=spec[k]*(1-hm*hm-pm*pm);
   }
   const chroma=Array(12).fill(0);let tonal=0;
   for(let k=2;k<K-1;k++){let f=k*hz;if(f<65||f>3500||hs[k]<=hs[k-1]||hs[k]<hs[k+1])continue;let a=Math.log(hs[k-1]+1e-15),b=Math.log(hs[k]+1e-15),c=Math.log(hs[k+1]+1e-15),off=clamp(.5*(a-c)/(a-2*b+c||1),-.5,.5);let midi=69+12*Math.log2((k+off)*hz/440),pitch=((Math.round(midi)%12)+12)%12;chroma[pitch]+=hs[k];tonal+=hs[k]}
   if(tonal>0&&!silent)for(let i=0;i<12;i++)chroma[i]/=tonal;else chroma.fill(0);
   const tonalConfidence=silent?0:clamp(tonal/(sum+1e-12));let chord=null,chordConfidence=0;
   if(tonalConfidence>.08){let best=-1,runner=-1;for(let root=0;root<12;root++)for(let minor of [false,true]){let value=chroma[root]+chroma[(root+(minor?3:4))%12]+chroma[(root+7)%12];if(value>best){runner=best;best=value;chord={root,quality:minor?'minor':'major'}}else if(value>runner)runner=value}chordConfidence=clamp((best-runner)*3)*tonalConfidence;if(chordConfidence<.08)chord=null}
   energyFast=smooth(energyFast,level(rms*config.gain),dt,.4);energySlow=smooth(energySlow,level(rms*config.gain),dt,4);
   let change=0;for(let i=0;i<12;i++)change+=Math.abs(chroma[i]-oldChroma[i]);oldChroma=chroma.slice();novelty=smooth(novelty,clamp(change*.5+Math.abs(energyFast-energySlow)),dt,.8);
   const pulse=silent?0:Math.exp(-Math.max(0,total-lastOn)/sampleRate*9);
   const correlation=l2*r2>1e-16?clamp(cross/Math.sqrt(l2*r2),-1,1):null;
   const out={kind:featureVersion,frame:total,time:total/sampleRate,windowSeconds:N/sampleRate,silent,measured:{rms,peak,level:silent?0:level(rms*config.gain),bands:bandPower.map(v=>silent?0:level(Math.sqrt(v)*config.gain)),centroidHz:silent?0:centroid/(sum+1e-15),flatness:silent?0:clamp(Math.exp(logsum/(K-1))/(sum/(K-1)+1e-15)),balance:silent?0:(r2-l2)/(r2+l2+1e-15),width:silent?0:clamp((l2+r2-2*cross)/(2*(l2+r2)+1e-15)),correlation},estimated:{harmonic:silent?0:clamp(harm/(sum+1e-15)),percussive:silent?0:clamp(perc/(sum+1e-15)),residual:silent?0:clamp(residual/(sum+1e-15)),onset,pulse,lowAttack:onset?lowFlux/(flux+1e-12):0,midAttack:onset?midFlux/(flux+1e-12):0,highAttack:onset?highFlux/(flux+1e-12):0,bpm:silent?null:bpm,tempoConfidence:silent?0:tempoConfidence,chroma,tonalConfidence,chord,chordConfidence,energyFast,energySlow,novelty}};
   frames++;return out
 }
 function push(L,R=L,emit=()=>{}){if(!L||!R||L.length!==R.length||L.length>65536)throw Error('Invalid stereo block');for(let i=0;i<L.length;i++){left[p]=finite(L[i]);right[p]=finite(R[i]);p=(p+1)%N;total++;since++;if(total>=N&&since>=hopSize){since=0;emit(read())}}}
 return {push,setProfile,get profile(){return {...config}},get frame(){return total}};
}
