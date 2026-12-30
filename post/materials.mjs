// Decode user-selected local data into bounded, immutable show resources.
import {describeFrame} from './optical.mjs'
const fail=message=>{throw new Error(message)}
const checkSize=(w,h,max)=>{if(!w||!h||w*h>max||Math.max(w,h)>8192)fail('Image dimensions exceed the preview budget')}
function imageSize(view){
 const u=i=>view.getUint8(i),short=i=>view.getUint16(i)
 if(view.getUint32(0)===0x89504e47&&view.getUint32(4)===0x0d0a1a0a)
   return [view.getUint32(16),view.getUint32(20),'image/png']
 if(short(0)===0xffd8){
   for(let i=2;i+9<view.byteLength;){
     if(u(i)!==255)break
     if(u(i+1)===255){i++;continue}
     if([192,193,194].includes(u(i+1)))return [short(i+7),short(i+5),'image/jpeg']
     const n=short(i+2)
     if(n<2)break
     i+=n+2
   }
 }
 fail('Choose a PNG, JPEG, MP4 or PCM WAV')
}
function wavInfo(v){
 const word=i=>v.getUint16(i,true),n=i=>v.getUint32(i,true)
 let fmt=0,bytes=0
 for(let i=12;i+8<=v.byteLength;){
   const len=n(i+4)
   if(len>v.byteLength-i-8)fail('Truncated WAV')
   if(v.getUint32(i)===0x666d7420&&len>=16){
     if(fmt)fail('Multiple WAV formats')
     fmt=i+8
   }
   if(v.getUint32(i)===0x64617461){
     if(bytes)fail('Multiple WAV streams')
     bytes=len
   }
   i+=8+len+(len&1)
 }
 if(!fmt||!bytes||word(fmt)!==1||![1,2].includes(word(fmt+2))||word(fmt+14)!==16||![44100,48000].includes(n(fmt+4)))
   fail('Use mono or stereo 16-bit PCM WAV at 44.1 or 48 kHz')
 const duration=bytes/(n(fmt+4)*2*word(fmt+2))
 if(duration<.5||duration>16)fail('WAV must be 0.5–16 seconds')
 return duration
}
function fit(ctx,image,w,h,transparent=false){
 ctx.clearRect(0,0,640,360)
 if(!transparent){ctx.fillStyle='#000';ctx.fillRect(0,0,640,360)}
 const scale=Math.min(640/w,360/h)
 ctx.drawImage(image,(640-w*scale)/2,(360-h*scale)/2,w*scale,h*scale)
}
function waitFor(video,event){
 return new Promise((resolve,reject)=>{
   const finish=error=>{
     clearTimeout(timer)
     video.onerror=video['on'+event]=null
     if(error)reject(Error(error));else resolve()
   }
   const timer=setTimeout(()=>finish('Video decoder timed out'),5000)
   video.onerror=()=>finish('Unsupported MP4 or damaged movie')
   video['on'+event]=()=>finish()
 })
}
async function movie(file,canvas,start,progress){
 const video=document.createElement('video'),frames=[]
 const url=URL.createObjectURL(file)
 video.muted=true;video.preload='auto'
 try{
   const load=waitFor(video,'loadeddata')
   video.src=url
   await load
   const {videoWidth:w,videoHeight:h,duration}=video
   checkSize(w,h,1920*1080)
   if(!Number.isFinite(duration)||duration-start<.25)fail('Choose an earlier start with at least 0.25 s left')
   const count=Math.min(96,Math.floor((duration-start)*24+.0001))
   const ctx=canvas.getContext('2d'),begin=performance.now()
   for(let i=0;i<count;i++){
     if(performance.now()-begin>30000)fail('Clip took too long to prepare')
     const ready=waitFor(video,'seeked')
     video.currentTime=start+(i+.5)/24
     await ready
     fit(ctx,video,w,h)
     frames.push(await createImageBitmap(canvas))
     progress(i+1,count)
   }
   return frames
 }catch(e){for(const f of frames)f.close();throw e}
 finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(url)}
}
export async function decodeLocal(file,start,audio,existing,progress){
 if(!file||file.size<24||file.size>64*1024*1024)fail('Choose one file up to 64 MiB')
 if(!Number.isFinite(start)||start<0||start>86400)fail('Invalid clip start')
 const data=await file.arrayBuffer(),v=new DataView(data)
 const video=v.getUint32(4)===0x66747970
 const wav=v.getUint32(0)===0x52494646&&v.getUint32(8)===0x57415645
 const digest=await crypto.subtle.digest('SHA-256',data)
 const hash=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')
 const id=hash+(video?'@'+start:'')
 if(existing.has(id))return existing.get(id)
 const items=[...existing.values()].filter(x=>!x.builtin)
 const kind=video?'video':wav?'audio':'still'
 if(items.filter(x=>x.kind===kind).length>=({video:2,still:6,audio:3})[kind])
   fail('Session limit reached for '+kind+' · remove an unused item')
 const base={id,name:file.name.slice(0,120),kind,hash,start:video?start:0}
 if(wav){
   if(file.size>4*1024*1024)fail('WAV exceeds 4 MiB')
   const duration=wavInfo(v)
   const buffer=await audio.decodeAudioData(data)
   if(buffer.numberOfChannels>2||Math.abs(buffer.duration-duration)>.001)fail('WAV profile mismatch')
   return {...base,buffer,duration}
 }
 const canvas=document.createElement('canvas')
 canvas.width=640;canvas.height=360
 if(video){
   const frames=await movie(new Blob([data],{type:'video/mp4'}),canvas,start,progress)
   try{return {...base,frames,duration:frames.length/24,optical:describeFrame(frames[0],document.createElement('canvas'))}}catch(e){for(const f of frames)f.close();throw e}
 }
 const [w,h,type]=imageSize(v)
 checkSize(w,h,16000000)
 const image=await createImageBitmap(new Blob([data],{type}))
 try{fit(canvas.getContext('2d'),image,image.width,image.height,true)}
 finally{image.close()}
 const frame=await createImageBitmap(canvas)
 try{return {...base,frames:[frame],optical:describeFrame(frame,document.createElement('canvas'))}}catch(e){frame.close();throw e}
}

