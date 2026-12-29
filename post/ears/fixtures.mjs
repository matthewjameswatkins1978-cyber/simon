// Reproducible, deliberately synthetic genre-inspired diagnostic mixes.
// All melodies/chords and waveforms here are original procedural fixtures;
// no sampled recordings, external material, or claims of genre authenticity.
export const fixtureNames=['rock','swing','electronic','ambient','funk-7','acoustic'];
export function* fixture(name,{rate=24000,seconds=12,block=1024}={}){
 if(!fixtureNames.includes(name))throw Error('Unknown fixture');
 let seed=1234567;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)*2-1;
 const bpm={rock:120,swing:144,electronic:128,ambient:72,'funk-7':110,acoustic:90}[name],beat=60/bpm;
 const notes=[48,55,51,58,53,60,55,62],freq=m=>440*2**((m-69)/12);
 const sin=(f,t)=>Math.sin(2*Math.PI*f*t);
 let n=0;
 while(n<seconds*rate){
  const size=Math.min(block,Math.ceil(seconds*rate)-n),L=new Float32Array(size),R=new Float32Array(size);
  for(let i=0;i<size;i++,n++){
   let t=n/rate,b=t/beat,j=Math.floor(b),u=(b-j)*beat,sub=b%1,bar=Math.floor(j/(name==='funk-7'?7:4)),root=notes[bar%notes.length],f=freq(root),v=rand();
   let kick=0,snr=0,hat=0,bass=0,pad=0,lead=0;
   if(name!=='ambient'&&name!=='acoustic'){
    if(name==='electronic'||j%2===0||name==='funk-7'&&j%7===5)kick=.42*Math.sin(2*Math.PI*(48*u+2.7*(1-Math.exp(-u*30))))*Math.exp(-u*19);
    if(j%2===1)snr=.19*v*Math.exp(-u*24);
    const hatphase=(name==='swing'?(sub<2/3?sub:sub-2/3):sub%0.5)*beat;
    hat=.07*v*Math.exp(-hatphase*70);
   }
   const bassTime=name==='funk-7'?(sub%0.75)*beat:u;
   bass=(name==='ambient'?.035:.19)*sin(f/2,t)*Math.exp(-bassTime*(name==='ambient'?1:4));
   const sustain=name==='ambient'?.18:name==='acoustic'?.10:.11;
   const env=name==='ambient'?(.7+.3*sin(.11,t)):Math.exp(-u*(name==='acoustic'?4:1.5));
   for(const interval of [0,3,7])pad+=sustain*env*sin(freq(root+interval),t)/3;
   const leadF=freq(root+12+[0,7,3,10][j%4]);
   lead=(name==='swing'?.13:name==='acoustic'?.09:.045)*sin(leadF,t+.00012*sin(5,t))*Math.exp(-u*4);
   if(name==='rock')lead+=.06*Math.tanh(2*sin(leadF,t))*Math.exp(-u*5);
   const drum=kick+snr+hat;L[i]=drum+bass+pad+lead*.8;R[i]=drum+bass+pad*.74+lead*1.2;
  }yield [L,R]
 }
}
