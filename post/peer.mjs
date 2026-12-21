// Run in a trusted local harness. Keep both credentials in memory.
export async function connect(code,name){
  let token
  async function call(op,data){
    const r=await fetch('http://127.0.0.1:47823/bridge',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,code,token,name,data})})
    const msg=await r.json()
    if(!r.ok)throw Error(String(msg))
    return msg
  }
  token=(await call('join')).token
  return {read:()=>call('read'),send:data=>call('send',data),close:()=>call('close')}
}