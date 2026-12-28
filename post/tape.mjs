// POST tape v1. Fixed dimensions and bounded output even on invalid gzip input.
// Header, then one float PCM track and 48 RGBA pictures per bar for each layer.
const speeds=[1,.5,2,-1]
// Bound the amount of canvas work between opportunities to paint.
function yieldFrames(){
 let last=performance.now()
 return async()=>{
   if(performance.now()-last<4)return
   await new Promise(resolve=>setTimeout(resolve,0))
   last=performance.now()
 }
}
async function packTape(layers,tracks,bars,speed,level,mask){
 const header=Uint8Array.of(80,79,83,84,1,bars,layers.length,speeds.indexOf(speed),Math.round(level*100),mask)
 const pause=yieldFrames()
 async function* chunks(){
   yield header
   for(let i=0;i<layers.length;i++){
     yield new Uint8Array(tracks[i].buffer)
     for(const f of layers[i]){
       if(!f)throw Error('Missing picture · record with the desk visible')
       await pause()
       const image=f.getContext('2d').getImageData(0,0,320,180)
       yield new Uint8Array(image.data.buffer)
     }
   }
 }
 const iter=chunks()
 const stream=new ReadableStream({async pull(c){
   const x=await iter.next()
   if(x.done)c.close()
   else c.enqueue(x.value)
 }})
 return new Response(stream.pipeThrough(new CompressionStream('gzip'))).blob()
}
async function unpackTape(file,cancelled){
 if(file.size>200*1024*1024)throw Error('Tape exceeds 200 MB')
 const pause=yieldFrames()
 const reader=file.stream().pipeThrough(new DecompressionStream('gzip')).getReader()
 let buf=new Uint8Array(),offset=0
 async function fill(out){
   for(let at=0;at<out.length;){
     if(offset===buf.length){
       const chunk=await reader.read()
       if(chunk.done)throw Error('Incomplete tape')
       buf=chunk.value;offset=0
     }
     const n=Math.min(out.length-at,buf.length-offset)
     out.set(buf.subarray(offset,offset+n),at);offset+=n;at+=n
   }
   return out
 }
 try{
   const h=await fill(new Uint8Array(10))
   const [,,,,,bars,count,rate,mix,mask]=h
   if(h.slice(0,5).join()!=='80,79,83,84,1'||![1,2,4].includes(bars)||count<1||count>4||rate>3||mix>100||mask>=16)
     throw Error('Invalid POST tape')
   const tracks=[],frames=[]
   for(let i=0;i<count;i++){
     const track=new Float32Array(192000*bars)
     await fill(new Uint8Array(track.buffer))
     if(!track.every(x=>Number.isFinite(x)&&Math.abs(x)<=32))throw Error('Invalid audio')
     tracks.push(track)
     const layer=[]
     for(let j=0;j<48*bars;j++){
       await pause()
       if(cancelled())throw Error()
       const f=document.createElement('canvas')
       f.width=320;f.height=180
       const image=new ImageData(320,180)
       await fill(image.data)
       f.getContext('2d').putImageData(image,0,0)
       layer.push(f)
     }
     frames.push(layer)
   }
   if(offset!==buf.length||!(await reader.read()).done)throw Error('Unexpected tape data')
   return {bars,frames,tracks,speed:speeds[rate],level:mix/100,mask}
 }finally{reader.cancel().catch(()=>{})}
}
export function tapeDeck(audio,bus,gain,clock,onLevel){
 let node,doc,pass,serial=0,speed=1,level=.7,bypass=false,running=false
 let bars=1,origin=0,mask=0,busy=false,receive=null
 let chain=false,safetyEpoch=0,loading=false
 let layers=[],slot=0,cue=null,grid=4,fade=1
 const blank=()=>({layers:[],bars:1,speed:1,level:.7,mask:0,bypass:false,name:''})
 const bank=Array.from({length:8},blank)
 function remember(){
   Object.assign(bank[slot],{layers,bars,speed,level,mask,bypass})
 }
 function use(i,start){
   slot=i;origin=start;cue=null
   ;({layers,bars,speed,level,mask,bypass}=bank[i])
   update()
 }
 function spec(i,start,a=bank[i]){
   return {index:i,origin:start,count:a.layers.length,n:a.bars*192000,speed:a.speed,level:a.level,mask:a.mask,bypass:a.bypass,fade}
 }
 // Read immutable completed layers a block at a time. Never clone the bank
 // in a single message on the audio thread.
 async function readTracks(i,a){
   const tracks=[]
   for(let k=0;k<a.layers.length;k++){
     const track=new Float32Array(a.bars*192000)
     for(let offset=0;offset<track.length;offset+=32768){
       const id=++serial
       const chunk=await new Promise((resolve,reject)=>{
         const timer=setTimeout(()=>{receive=null;reject(Error('Audio timeout'))},8000)
         receive={id,finish(data){clearTimeout(timer);receive=null;resolve(data)}}
         send({read:{i,k,offset,id}})
       })
       if(chunk?.length!==Math.min(32768,track.length-offset))throw Error('Missing audio')
       track.set(chunk,offset)
     }
     tracks.push(track)
   }
   return tracks
 }
 function commit(c){
   if(c.fresh){
     bank.splice(0,8,...c.fresh)
     grid=c.grid;fade=c.newFade
   }else bank[c.index]=c.incoming
   use(c.index,c.start)
   $('Info').textContent='Loaded · '+c.name
   c.resolve()
 }
 async function stage(epoch,index,incoming,tracks,name,fresh,h){
   if(epoch!==safetyEpoch)throw Error()
   // Finish any launch already in progress before replacing its source.
   if(cue){
     chain=false
     if(clock()<cue.start-.1){
       send({unqueue:true});cue=null
     }else while(cue)await new Promise(resolve=>setTimeout(resolve,20))
   }
   if(epoch!==safetyEpoch)throw Error()
   const transfer=[]
   for(const group of tracks){
     if(!group.length)continue
     while(group.length<4)group.push(new Float32Array(group[0].length))
     for(const track of group)transfer.push(track.buffer)
   }
   const start=running?Math.ceil((clock()+.35)/grid)*grid:0
   const launch=spec(index,start,incoming)
   if(!tracks[index].length){
     tracks[index]=Array.from({length:4},()=>new Float32Array(launch.n))
     for(const track of tracks[index])transfer.push(track.buffer)
   }
   node.port.postMessage({incoming:tracks,whole:!!fresh,launch,instant:!running},transfer)
   await new Promise(resolve=>{
     const c={index,start,fade,incoming,fresh,name,grid:h?.grid,newFade:h?.fade,resolve}
     if(!running){commit(c);return}
     cue=c
     $('Info').textContent='Ready · switching on the next boundary'
     update()
   })
 }
 function choose(i){
   if(!node||pass||busy||i===slot&&!cue)return
   const b=running?clock():0
   if(cue&&b>=cue.start-.08)return
   chain=false
   if(cue&&(cue.index===i||slot===i)){
     send({unqueue:true});cue=null;update();return
   }
   remember()
   const start=running?Math.ceil((b+.16)/grid)*grid:0
   send({launch:spec(i,start),instant:!running})
   if(!running)use(i,0)
   else{cue={index:i,start,fade};update()}
 }
 function advance(b){
   const duration=4*bars/Math.abs(speed)
   const start=origin+Math.ceil((b+.16-origin)/duration)*duration
   for(let k=1;k<8;k++){
     const index=(slot+k)%8
     if(!visible(bank[index]))continue
     const a=spec(index,start)
     // Keep enough time to schedule the following launch even at double speed.
     a.fade=Math.min(fade,2*bank[index].bars/Math.abs(a.speed))
     send({launch:a})
     cue={index,start,fade:a.fade}
     update();return
   }
   chain=false;update()
 }
 function pads(){
   remember()
   for(let i=0;i<8;i++){
     const el=$('Pad'+i),a=bank[i]
     el.disabled=busy||!!pass||!node
     if(doc.createElement){
       const thumb=doc.createElement('canvas')
       thumb.width=80;thumb.height=45
       const frame=a.layers.at(-1)?.[Math.floor(12*a.bars)]
       if(frame)thumb.getContext('2d').drawImage(frame,0,0,80,45)
       el.replaceChildren(thumb,(i+1)+(a.layers.length?'·'+a.bars+'b':' –'))
     }
     el.title=(a.name||'Tape '+(i+1))+' · '+a.layers.length+' layers'
     el.setAttribute('aria-pressed',i===slot)
     el.setAttribute('data-cued',cue?.index===i)
   }
   $('Chain').disabled=!running||busy||!!pass||(!chain&&(!!cue||!visible(bank[slot])||bank.filter(visible).length<2))
   $('Chain').setAttribute('aria-pressed',chain)
   $('Name').value=bank[slot].name
   $('Grid').value=grid;$('Fade').value=fade
   $('SaveSet').disabled=!!pass||busy||!node||!bank.some(a=>a.layers.length)
   $('OpenSet').disabled=!!pass||busy||!node
   $('Queue').textContent='LIVE '+(slot+1)+(cue?' → '+(cue.index+1):'')
   for(const id of ['Grid','Fade','Name'])$(id).disabled=busy||!!cue
 }
 function picture(main,a,p,weight){
   if(weight<=0)return
   let remaining=0
   for(let i=0;i<a.layers.length;i++)if(!(a.mask&(1<<i)))remaining++
   for(let i=0;i<a.layers.length;i++){
     if(a.mask&(1<<i))continue
     remaining--
     const f=a.layers[i][Math.floor(p*48*a.bars)]
     if(!f)continue
     main.globalAlpha=weight/(1+weight*remaining)
     main.drawImage(f,0,0,640,360)
   }
 }
 function visible(a){
   return a.bypass||!a.layers.some((_,i)=>!(a.mask&(1<<i)))?0:a.level
 }
 const $=id=>doc?.getElementById('tp'+id)
 const send=d=>node?.port.postMessage(d)
 const phase=b=>(((b-origin)*speed/(4*bars))%1+1)%1
 function update(){
   if(!$('State'))return
   pads()
   $('State').textContent=pass?'Armed':layers.length?layers.length+' / 4 layers':'Empty'
   $('Record').textContent=layers.length?'Overdub':'● Record'
   $('Bars').disabled=busy||!!pass||!!layers.length
   $('Bars').value=bars
   $('Save').disabled=busy||!!pass||!layers.length||!node
   $('Open').disabled=busy||!!pass||!node
   $('Open').textContent=layers.length?'Replace…':'Open…'
   for(let i=0;i<4;i++){
     const button=$('Layer'+i)
     button.disabled=busy||i>=layers.length
     button.setAttribute('aria-pressed',!!(mask&(1<<i)))
   }
   $('Record').disabled=busy||!running||!!pass||layers.length>=4
   $('Cancel').disabled=!pass&&!cue&&!loading&&!chain
   $('Cancel').textContent=pass?'Cancel take':chain?'End chain':loading?'Cancel load':'Cancel'
   $('Undo').disabled=busy||!layers.length||!!pass
   $('Input').disabled=!layers.length||!!pass
   $('Input').value=layers.length?'keys':'mix'
   $('Mix').disabled=busy
   $('Speed').disabled=busy||!!pass||!layers.length
   $('Speed').value=speed
   $('Mix').value=Math.round(level*100)
   $('Bypass').setAttribute('aria-pressed',bypass)
   $('Bypass').disabled=busy||!layers.length||!!pass
   if(cue)for(const k of ['Record','Bars','Undo','Speed','Mix','Input','Bypass','Layer0','Layer1','Layer2','Layer3'])$(k).disabled=true
 }
 function init(reader){
   node=new AudioWorkletNode(audio,'post-tape',{numberOfInputs:2,numberOfOutputs:1,outputChannelCount:[2]})
   bus.connect(node,0,0);reader.connect(node,4,1);for(let k=8;k<=10;k++)reader.connect(node,k,1);node.connect(gain)
   update()
   node.port.onmessage=({data})=>{
     if(data.id!=null){if(data.id===receive?.id)receive.finish(data.chunk);return}
     if(!pass||data.done!==pass.id)return
     const frames=pass.frames
     let last=frames.find(Boolean)
     for(let i=0;i<frames.length;i++){
       if(frames[i])last=frames[i]
       else frames[i]=last
     }
     layers.push(frames);pass=null;update()
   }
 }
 function bind(owner){
   doc=owner
   $('Deck').innerHTML=`<summary>TAPE · A/V <span id="tpState"></span><progress id="tpHead" max="1" value="0"></progress></summary>
   <div id="tpPads">${Array.from({length:8},(_,i)=>'<button id="tpPad'+i+'"></button>').join('')}</div>
   <div class="gbline"><b id="tpQueue"></b>
   <select id="tpGrid" aria-label="Launch boundary"><option value="1">Beat</option><option value="4">Bar</option><option value="8">2 bars</option></select>
   <select id="tpFade" aria-label="Crossfade"><option value="0">Cut</option><option value="0.5">½ beat</option><option value="1">1 beat</option><option value="2">2 beats</option><option value="4">1 bar</option></select>
   <input id="tpName" maxlength="24" placeholder="Name tape" aria-label="Tape name"></div>
   <div class="gbline"><button id="tpSaveSet">Save set</button><button id="tpOpenSet">Replace set…</button><input hidden type="file" id="tpSet" accept=".postset"><button id="tpChain" title="Cycle audible tapes in slot order">Chain</button><small>1–8 · tap twice to cancel</small></div>
   <div class="gbline"><button id="tpRecord">● Record</button><select id="tpInput" aria-label="Dub input"><option value="keys">Keys + video</option><option value="mix">Mix + video</option></select><button id="tpCancel">Cancel</button><button id="tpUndo">Undo layer</button></div>
   <div class="gbline"><button id="tpBypass">Bypass</button><select aria-label="Tape speed" id="tpSpeed"><option value="1">1×</option><option value=".5">½×</option><option value="2">2×</option><option value="-1">Reverse</option></select>
   Live <input id="tpMix" aria-label="Tape mix" type="range" min="0" max="100"> Tape</div>
   <div class="gbline"><select id="tpBars" aria-label="Tape length"><option value="1">1 bar</option><option value="2">2 bars</option><option value="4">4 bars</option></select>
   ${[0,1,2,3].map(i=>'<button class="tpLayer" id="tpLayer'+i+'" title="Mute layer '+(i+1)+'">M'+(i+1)+'</button>').join('')}
   <button id="tpSave">Save</button><button id="tpOpen">Open…</button><input hidden type="file" accept=".posttape" id="tpFile"></div>
   <small id="tpInfo">Live save & load · M mutes sound + picture</small>`
   for(let i=0;i<8;i++)$('Pad'+i).onclick=()=>choose(i)
   $('Chain').onclick=()=>{
     if(chain){
       chain=false
       if(cue&&clock()<cue.start-.08){send({unqueue:true});cue=null}
       update()
     }else{chain=true;advance(clock())}
   }
   $('Name').oninput=e=>{bank[slot].name=e.target.value}
   $('Grid').onchange=e=>{grid=+e.target.value}
   $('Fade').onchange=e=>{fade=+e.target.value}
   $('SaveSet').onclick=async()=>{
     if(busy||!!pass||!node)return
     busy=true;update()
     try{
       const selected=slot,copy=bank.map(a=>({...a}))
       const parts=[],slots=[]
       for(const [i,a] of copy.entries()){
         $('Info').textContent='Packing slot '+(i+1)+' / 8'
         const blob=a.layers.length?await packTape(a.layers,await readTracks(i,a),a.bars,a.speed,a.level,a.mask):new Blob()
         parts.push(blob)
         slots.push({name:a.name,size:blob.size,bypass:a.bypass})
       }
       const head=JSON.stringify({type:'POSTSET1',slot:selected,grid,fade,slots})+'\n'
       const link=doc.createElement('a')
       link.download='POST-'+Date.now()+'.postset'
       link.href=URL.createObjectURL(new Blob([head,...parts]))
       link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000)
       $('Info').textContent='Set download requested'
     }catch{$('Info').textContent='Save failed · bank kept'}
     finally{busy=loading=false;update()}
   }
   $('OpenSet').onclick=()=>$('Set').click()
   $('Set').onchange=async e=>{
     const file=e.target.files[0];e.target.value=''
     if(!file||busy||!!pass||!node)return
     const epoch=safetyEpoch
     busy=loading=true;update()
     try{
       const prefix=new Uint8Array(await file.slice(0,8192).arrayBuffer())
       let offset=prefix.indexOf(10)+1
       const h=JSON.parse(new TextDecoder().decode(prefix.slice(0,offset)))
       if(h.type!=='POSTSET1'||!Array.isArray(h.slots)||h.slots.length!==8||
         !Number.isInteger(h.slot)||h.slot<0||h.slot>7||![1,4,8].includes(h.grid)||![0,.5,1,2,4].includes(h.fade))throw Error()
       const fresh=[],tracks=[]
       for(const item of h.slots){
         if(typeof item.name!=='string'||item.name.length>24||typeof item.bypass!=='boolean'||
           !Number.isSafeInteger(item.size)||item.size<0||offset+item.size>file.size)throw Error()
         $('Info').textContent='Checking slot '+(fresh.length+1)+' / 8'
         const a=blank()
         if(item.size){
           const t=await unpackTape(file.slice(offset,offset+item.size),()=>epoch!==safetyEpoch)
           offset+=item.size
           Object.assign(a,{layers:t.frames,bars:t.bars,speed:t.speed,level:t.level,mask:t.mask})
           tracks.push(t.tracks)
         }else tracks.push([])
         fresh.push({...a,name:item.name,bypass:item.bypass})
       }
       if(offset!==file.size||!tracks.some(t=>t.length))throw Error()
       await stage(epoch,h.slot,fresh[h.slot],tracks,file.name,fresh,h)
     }catch{$('Info').textContent=epoch!==safetyEpoch?'Load cancelled · bank kept':'Cannot load set · bank kept'}
     finally{busy=loading=false;update()}
   }
   $('Bars').onchange=e=>{bars=+e.target.value;update()}
   for(let i=0;i<4;i++)$('Layer'+i).onclick=()=>{
     mask^=1<<i;send({mask});update()
   }
   $('Open').onclick=()=>$('File').click()
   $('File').onchange=async e=>{
     const file=e.target.files[0]
     e.target.value=''
     if(!file||busy||pass||!node)return
     const epoch=safetyEpoch
     busy=loading=true;update();$('Info').textContent='Checking tape…'
     try{
       const index=slot,t=await unpackTape(file,()=>epoch!==safetyEpoch)
       const incoming={layers:t.frames,bars:t.bars,speed:t.speed,level:t.level,mask:t.mask,bypass:false,name:bank[index].name}
       await stage(epoch,index,incoming,bank.map((_,i)=>i===index?t.tracks:[]),file.name)
     }catch{$('Info').textContent=epoch!==safetyEpoch?'Load cancelled · current tape kept':'Could not open tape · current layers kept'}
     finally{busy=loading=false;update()}
   }
   $('Save').onclick=async()=>{
     if(!node||busy||pass||!layers.length)return
     busy=true;update();$('Info').textContent='Saving tape…'
     try{
       const selected=slot,audioTape={...bank[selected]}
       const tracks=await readTracks(selected,audioTape)
       const blob=await packTape(audioTape.layers,tracks,audioTape.bars,audioTape.speed,audioTape.level,audioTape.mask)
       const a=doc.createElement('a')
       a.download='POST-'+audioTape.bars+'bar-'+Date.now()+'.posttape'
       a.href=URL.createObjectURL(blob);a.click()
       setTimeout(()=>URL.revokeObjectURL(a.href),60000)
       $('Info').textContent='Download requested · '+(blob.size/1048576).toFixed(1)+' MB'
     }catch{$('Info').textContent='Save failed · layers kept'}
     finally{busy=loading=false;update()}
   }
   $('Record').onclick=()=>{
     if(pass||!running||layers.length>=4)return
     speed=1;bypass=false
     const span=layers.length?4*bars:4
     if(!layers.length)origin=0
     const start=origin+Math.ceil((clock()+.25-origin)/span)*span,id=++serial
     if(!layers.length)origin=start
     $('Info').textContent='Live save & load · M mutes sound + picture'
     const keys=!!layers.length&&$('Input').value==='keys'
     pass={start,id,frames:new Array(48*bars)}
     send({speed,bypass,bars,origin,arm:{start,id,keys}});update()
   }
   $('Cancel').onclick=()=>{
     if(pass){send({cancel:true,count:layers.length});pass=null;update()}
     else flush()
   }
   $('Undo').onclick=()=>{
     if(pass)return
     layers.pop();mask&=(1<<layers.length)-1;send({count:layers.length,mask});update()
   }
   $('Speed').onchange=e=>{speed=+e.target.value;send({speed});bank[slot].speed=speed}
   $('Mix').oninput=e=>{if(onLevel)onLevel(+e.target.value/100);else setLevel(+e.target.value/100)}
   $('Mix').onchange=update
   $('Bypass').onclick=()=>{bypass=!bypass;send({bypass});update()}
   update()
 }
 function frame(b,main,safe){
   if(!running)return
   if(pass){
     const at=Math.floor((b-pass.start)*12)
     if($('State'))$('State').textContent=at<0?'Armed · '+Math.ceil(pass.start-b):'Recording · '+Math.min(4*bars,1+Math.floor(at/12))+'/'+(4*bars)
     if(at>=0&&at<48*bars&&!pass.frames[at]){
       const f=document.createElement('canvas')
       f.width=320;f.height=180
       f.getContext('2d').drawImage(main.canvas,0,0,320,180)
       pass.frames[at]=f
     }
   }
   if(cue&&b>=cue.start+cue.fade){
     if(cue.incoming)commit(cue)
     else use(cue.index,cue.start)
     if(chain)advance(b)
   }
   if(cue&&$('Queue'))$('Queue').textContent=(slot+1)+' → '+(cue.index+1)+(b<cue.start?' · '+Math.ceil(cue.start-b):' · FX')
   const p=phase(b)
   if($('Head'))$('Head').value=p
   if(!safe)return
   const a=bank[slot],next=cue&&(cue.incoming||bank[cue.index])
   a.level=level;a.speed=speed
   const t=cue&&b>=cue.start?(b-cue.start)/cue.fade:0
   const to=t?visible(next)*t:0,from=(1-t)*visible(a)
   if(!from&&!to)return
   main.save()
   if(from)picture(main,a,p,from/(1-to))
   if(to)picture(main,next,((b-cue.start)*next.speed/(4*next.bars)%1+1)%1,to)
   main.restore()
 }
 // A launch already past its boundary is live. Only disarm future changes.
 function flush(){
   safetyEpoch++
   chain=false
   if(cue&&clock()<cue.start){
     const cancelled=cue
     cue=null
     send({unqueue:true})
     cancelled.resolve?.()
     if($('Info'))$('Info').textContent='Tape cue cancelled · current tape kept'
   }
   update()
 }
 function setLevel(v){
   if(busy||cue)throw Error('Tape is busy')
   level=v;send({level});bank[slot].level=level
   if($('Mix'))$('Mix').value=Math.round(level*100)
 }
 function launch(number){
   const i=number-1
   if(!node||busy||pass||cue||!bank[i]?.layers.length||i===slot)throw Error('Choose a different occupied tape while idle')
   choose(i)
 }
 return {init,bind,frame,choose,launch,setLevel,flush,output:()=>node,
   visible:()=>running&&(!!cue||visible(bank[slot])>0),
   state:()=>({occupied:bank.map(a=>!!a.layers.length),slot:slot+1,bars,layers:layers.length,level,speed,bypass,mask,chain,busy,
     recording:pass?.start??null,queued:cue?{slot:cue.index+1,beat:cue.start,fade:cue.fade,loading:!!cue.incoming}:null}),
   map(map){send({map});if(!running){running=true;update()}},
   stop(){
     flush()
     if(cue?.incoming){
       send({finishImport:true});commit(cue)
     }else if(cue){
       const i=clock()>=cue.start?cue.index:slot
       send({launch:spec(i,0),instant:true});use(i,0)
     }
     origin=0;running=false;pass=null;send({stop:true,count:layers.length});update()}}
}
