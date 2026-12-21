import {randomBytes} from 'node:crypto'
const key=()=>randomBytes(24).toString('hex')
export function relay(origin){
  const sessions=new Map()
  function clear(s){
    sessions.delete(s.code)
    for(const end of Object.values(s.wait)) end?.(null)
  }
  const reap=()=>{for(const s of sessions.values()) if(Date.now()>s.until)clear(s)}
  setInterval(reap,5000).unref()
  return async(req,res)=>{
    const send=(status,data)=>{if(!res.writableEnded)res.writeHead(status,{'Cache-Control':'no-store','Content-Type':'application/json'}).end(JSON.stringify(data))}
    if(req.method!=='POST'||req.headers['content-type']!=='application/json'||(req.headers.origin && req.headers.origin!==origin))return send(403,'Local requests only')
    try{
      let raw=''
      req.setEncoding('utf8')
      for await(const part of req){raw+=part;if(raw.length>65536)return send(413,'Too large')}
      const {op,token,code,data,name}=JSON.parse(raw)
      reap()
      if(op==='invite' && req.headers.origin===origin){
        if(sessions.size>=8)return send(429,'Too many open invites')
        const s={code:key().slice(0,24),ui:key(),until:Date.now()+120000,wait:{},uiQueue:[],aiQueue:[]}
        sessions.set(s.code,s)
        return send(200,{code:s.code,token:s.ui})
      }
      const s=sessions.get(code)
      if(!s)return send(403,'Expired or unknown pairing')
      const put=(side,msg)=>{
        if(s.wait[side])s.wait[side](msg)
        else if(s[side+'Queue'].length<8)s[side+'Queue'].push(msg)
        else return send(429,'Queue full')
      }
      if(op==='join'&&!req.headers.origin&&!s.ai&&typeof name==='string'&&/^[A-Za-z][\w-]{0,23}$/.test(name)){
        s.ai=key();s.until=Date.now()+900000
        put('ui',{kind:'joined',name})
        return send(200,{token:s.ai})
      }
      const side=token===s.ui?'ui':token&&token===s.ai?'ai':null
      if(!side)return send(403,'Access denied')
      if(op==='close'){clear(s);return send(200,true)}
      if(op==='send'&&s.ai&&data&&typeof data==='object'){
        put(side==='ui'?'ai':'ui',data)
        return send(200,true)
      }
      if(op!=='read'||s.wait[side])return send(409,'Invalid operation or reader busy')
      const q=s[side+'Queue']
      if(q.length)return send(200,q.shift())
      const finish=msg=>{clearTimeout(timer);delete s.wait[side];send(200,msg)}
      const timer=setTimeout(()=>finish(null),15000)
      s.wait[side]=finish
      res.on('close',()=>{if(s.wait[side]===finish)finish(null)})
    }catch{send(400,'Invalid request')}
  }
}