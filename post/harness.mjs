let port,version,seq
const result=document.getElementById('result')
const source=document.getElementById('source')
window.addEventListener('message',e=>{
  if(e.origin!==location.origin || e.source!==window.opener || e.data!=='post-grant') return
  port=e.ports[0]
  seq=0
  port.onmessage=({data})=>{
    version=data.version
    result.textContent=JSON.stringify(data,null,2)
  }
})
for (const b of document.querySelectorAll('button')) b.onclick=()=>{
  port?.postMessage({seq:++seq,version,op:b.id,text:source.value})
  if(b.id==='release') result.textContent='Released'
}
window.opener?.postMessage('post-ready',location.origin)
