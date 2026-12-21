// One JSON line per incoming event or outgoing command. Never run peer text.
import {createInterface} from 'node:readline'
import {connect} from './peer.mjs'
const stdin=createInterface({input:process.stdin,terminal:false})
const lines=stdin[Symbol.asyncIterator]()
const code=(await lines.next()).value
const peer=await connect(code,process.argv[2]||'Assistant')
console.log(JSON.stringify({kind:'connected'}))
let grant,version,seq=0
async function listen(){
 for(;;){
   const m=await peer.read()
   if(!m)continue
   if(m.kind==='grant'){grant=m.grant;seq=0;version=m.version}
   if(m.kind==='result'&&m.grant===grant)version=m.data.version
   const {grant:hidden,...safe}=m
   console.log(JSON.stringify(safe))
 }
}
listen().catch(()=>{console.log('{"kind":"disconnected"}');stdin.close();process.stdin.unref?.()})
for await(const line of lines){
 try{
   const msg=JSON.parse(line)
   if(msg.op==='close')break
   if(msg.kind==='reply')await peer.send(msg)
   else if(grant&&['draft','submit','inspect','release'].includes(msg.op)){
     await peer.send({kind:'operate',grant,command:{op:msg.op,text:msg.text,version,seq:++seq}})
   }else console.log('{"error":"Request prompt control in POST first"}')
 }catch{console.log('{"error":"Check JSON or session"}')}
}
await peer.close().catch(()=>{})
stdin.close()
