// Session PCM stays outside pattern snapshots. Each bank keeps its own trim and play mode.
function save(doc,pcm){
 const bytes=new ArrayBuffer(44+pcm.length*2),v=new DataView(bytes)
 const tag=(offset,text)=>[...text].forEach((c,i)=>v.setUint8(offset+i,c.charCodeAt(0)))
 tag(0,'RIFF');v.setUint32(4,bytes.byteLength-8,true);tag(8,'WAVEfmt ')
 v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true)
 v.setUint32(24,48000,true);v.setUint32(28,96000,true);v.setUint16(32,2,true);v.setUint16(34,16,true)
 tag(36,'data');v.setUint32(40,pcm.length*2,true)
 for(let i=0;i<pcm.length;i++)v.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,pcm[i]))*32767),true)
 const a=doc.createElement('a')
 a.download='POST-sample.wav';a.href=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}))
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}

export function sampler(doc,{audio,grabBar,shelf,store},read,edit,play,close){
 const $=id=>doc.getElementById(id),panel=$('sampler')
 panel.innerHTML=`
 <div class="gbline"><button id="spLoad">Load audio</button><input type="file" id="spFile" accept="audio/*" hidden>
 <button id="spGrab" disabled title="Capture the next complete bar of the mix">Grab bar</button><button id="spSave" title="Export original sample">WAV ↓</button><i></i><button id="spDone">Piano roll →</button></div>
 <div class="gbline"><select id="spSlot" aria-label="Session samples"></select><span id="spTime"></span></div>
 <canvas id="spWave" width="800" height="110" aria-label="Sample waveform"></canvas>
 <div class="gbline"><label>In <input type="range" min="0" max="990" id="spIn"></label><label>Out <input type="range" min="10" max="1000" id="spOut"></label></div>
 <div class="gbline"><select id="spMode" aria-label="Playback"><option>Keys</option><option>16 slices</option></select><label>Root <select id="spRoot"></select></label><i></i><button id="spReverse">Reverse</button><button id="spLoop">Loop</button><button id="spGrit">12-bit</button></div>
 <div id="spPads"></div><div class="gbline"><button id="spLay" title="Replace the chord grid with slices 1–16. Undo restores the previous notes.">Lay 16</button><div id="spStatus" role="status"></div></div>`
 const canvas=$('spWave'),ctx=canvas.getContext('2d'),state=()=>read().work.keys.sample
 const label=k=>['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][k%12]+(Math.floor(k/12)-1)
 const say=t=>$('spStatus').textContent=t
 let busy=false,peaks,previous
 function draw(s){
   const pcm=shelf[s.id-1]?.pcm
   ctx.fillStyle='#10161e';ctx.fillRect(0,0,800,110)
   if(!pcm){
     ctx.fillStyle='#8ce4cf';ctx.font='24px monospace'
     ctx.fillText('LOAD AUDIO  /  GRAB NEXT BAR',190,62);return
   }
   if(previous!==pcm){
     previous=pcm;peaks=new Float32Array(800)
     for(let i=0;i<pcm.length;i++){
       const j=Math.floor(800*i/pcm.length)
       peaks[j]=Math.max(peaks[j],Math.abs(pcm[i]))
     }
   }
   ctx.fillStyle='#1b393d';ctx.fillRect(s.lo*.8,0,(s.hi-s.lo)*.8,110)
   for(let i=0;i<800;i++){
     ctx.fillStyle=i<s.lo*.8||i>=s.hi*.8?'#405062':'#80edce'
     const h=Math.max(1,peaks[i]*52)
     ctx.fillRect(i,55-h,1,2*h)
   }
   const n=s.slices?16:1
   ctx.fillStyle='#ffae72'
   for(let j=0;j<=n;j++)ctx.fillRect(Math.min(798,(s.lo+(s.hi-s.lo)*j/n)*.8),0,2,110)
 }
 const change=values=>edit('sample',{...state(),...values},3)
 function choose(id){change({id,lo:0,hi:1000,reverse:false,loop:false,root:60})}
 async function load(file){
   if(busy)return
   busy=true
   const bank=read().bank,original=read().work.keys
   try{
     if(shelf.length>=16)throw Error('16 sounds loaded · save WAVs before restarting')
     let pcm
     if(file){
       if(file.size>16*1024*1024)throw Error('Use a file under 16 MB')
       say('Decoding…')
       const b=await audio.decodeAudioData(await file.arrayBuffer())
       pcm=new Float32Array(Math.min(48000*12,b.length))
       for(let c=0;c<b.numberOfChannels;c++){
         const x=b.getChannelData(c)
         for(let i=0;i<pcm.length;i++)pcm[i]+=x[i]/b.numberOfChannels
       }
     }else{
       say('Armed · capturing the next full bar…')
       pcm=await grabBar()
     }
     if(pcm.length<960)throw Error('Choose at least 20 ms of sound')
     let peak=0
     for(const x of pcm)peak=Math.max(peak,Math.abs(x))
     if(!Number.isFinite(peak)||peak<.00001)throw Error('Silent input · check the mix')
     const id=store(pcm,file?.name||'Mix bar '+(shelf.length+1))
     const active=bank===read().bank&&original===read().work.keys
     if(active)choose(id)
     say(!active?'Added to session · select it above':pcm.length===576000?'First 12 seconds loaded':'Ready · Start to play · WAV ↓ saves the source')
   }catch(e){say(e.message)}
   finally{busy=false;sync()}
 }
 $('spDone').onclick=close
 $('spLay').onclick=()=>{
   edit('laySlices',true,3)
   say('Grid replaced · Apply now or Undo')
 }
 $('spLoad').onclick=()=>$('spFile').click()
 $('spFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)load(f)}
 $('spGrab').onclick=()=>load()
 $('spSave').onclick=()=>save(doc,shelf[state().id-1].pcm)
 $('spSlot').onchange=e=>choose(+e.target.value)
 for(let k=24;k<=96;k++)$('spRoot').add(new Option(label(k),k))
 $('spRoot').onchange=e=>change({root:+e.target.value})
 $('spMode').onchange=e=>change({slices:!!e.target.selectedIndex})
 for(const k of ['Reverse','Loop','Grit']){
   const prop=k.toLowerCase()
   $('sp'+k).onclick=()=>change({[prop]:!state()[prop]})
 }
 for(const id of ['spIn','spOut']){
   const trim=()=>id==='spIn'?{lo:Math.min(state().hi-10,+$(id).value)}:{hi:Math.max(state().lo+10,+$(id).value)}
   $(id).oninput=()=>draw({...state(),...trim()})
   $(id).onchange=()=>change(trim())
 }
 const pads=Array.from({length:16},(_,i)=>{
   const b=doc.createElement('button')
   b.onclick=()=>play(60+i)
   $('spPads').append(b)
   return b
 })
 function sync(){
   const s=state(),item=shelf[s.id-1],slot=$('spSlot')
   slot.replaceChildren(new Option('Choose a session sample','0'))
   slot.options[0].disabled=true
   shelf.forEach(({name},i)=>slot.add(new Option((i+1)+' · '+name,i+1)))
   slot.value=s.id
   $('spTime').textContent=item?(item.pcm.length/48000).toFixed(2)+' s':'12 s max'
   $('spIn').value=s.lo;$('spOut').value=s.hi
   $('spMode').selectedIndex=Number(s.slices);$('spRoot').value=s.root
   for(const k of ['Reverse','Loop','Grit'])$('sp'+k).setAttribute('aria-pressed',s[k.toLowerCase()])
   $('spLay').disabled=!item
   for(const id of ['spSave','spIn','spOut','spMode','spReverse','spLoop','spGrit'])$(id).disabled=!item
   $('spRoot').disabled=!item||s.slices
   pads.forEach((b,i)=>{b.disabled=!item||read().work.keys.voice!==6;b.textContent=s.slices?i+1:label(60+i)})
   draw(s)
 }
 say('16 session slots · save WAVs before closing POST')
 return sync
}
