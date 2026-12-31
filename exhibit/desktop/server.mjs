// Windows desktop host. No arbitrary paths, proxy URLs or tool execution.
import http from 'node:http';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';

const root=import.meta.dirname, test=process.argv.includes('--test-host');
const key=process.env.OPENAI_API_KEY;
delete process.env.OPENAI_API_KEY;
const model='gpt-6-luna', token=randomBytes(32).toString('hex');
const html=readFileSync(join(root,'SIMON.html'),'utf8')
  .replace('SIMON · Live REPL','SIMON · Luna Studio')
  .replace('</head>','<link rel="stylesheet" href="/luna.css"></head>')
  .replace('</body>','<script src="/luna.js" data-session="'+token+'"></script></body>');
const files=new Map([['/', ['text/html',html]],['/favicon.ico',['image/x-icon',readFileSync(join(root,'SIMON.ico'))]]]);
for(const f of ['luna.js','mic.js','luna.css'])files.set('/'+f,[f.endsWith('css')?'text/css':'text/javascript',readFileSync(join(root,f))]);
const speech=Buffer.from(readFileSync(join(root,'speech.ps1'),'utf8'),'utf16le').toString('base64');
const guide=join(root,'LUNA.md');
const schema={type:'object',additionalProperties:false,required:['intent','reply','find','replace'],properties:{
  intent:{type:'string',enum:['build','preview','answer']},reply:{type:'string'},find:{type:'string'},replace:{type:'string'}
}};
const failure=message=>Object.assign(new Error(message),{public:true});
async function ask(body,signal){
  if(!key)throw failure('No API key available. Set OPENAI_API_KEY for this Windows user and reopen SIMON.');
  if(!body.instruction?.trim?.() || body.instruction.length>4096)throw failure('Enter up to 4096 characters.');
  const r=await fetch('https://api.openai.com/v1/chat/completions',{
    method:'POST',redirect:'error',signal,headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
    body:JSON.stringify({model,store:false,reasoning_effort:'low',max_completion_tokens:2600,
      messages:[{role:'developer',content:readFileSync(guide,'utf8')},{role:'user',content:JSON.stringify(body)}],
      response_format:{type:'json_schema',json_schema:{name:'simon_luna',strict:true,schema}}})
  });
  if(!r.ok)throw failure(({401:'Check the Windows API key.',403:'This project cannot use Luna.',429:'Luna is rate limited or out of API credit. Try again later.'})[r.status]||'Luna API returned '+r.status+'. Try again.');
  const result=await r.json();
  const msg=result.choices?.[0];
  if(msg?.finish_reason!=='stop'||!msg.message?.content)throw failure('Incomplete reply. Try a smaller change.');
  const answer=JSON.parse(msg.message.content);
  if(!['build','preview','answer'].includes(answer.intent)||!['find','replace','reply'].every(k=>typeof answer[k]==='string'))throw failure('Unexpected reply format.');
  return {...answer,model:result.model||model};
}
function transcribe(bytes,signal){
  if(bytes.length<3200||bytes.length%2)throw failure('Record a longer phrase.');
  return new Promise((resolve,reject)=>{
    const child=spawn(join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),
      ['-NoProfile','-NonInteractive','-EncodedCommand',speech],{windowsHide:true,signal});
    let text='';
    child.stdout.setEncoding('utf8').on('data',data=>{text+=data});
    child.stderr.resume();
    child.on('error',reject);
    child.stdin.on('error',()=>{});
    child.stdin.end(bytes);
    child.on('close',code=>{
      if(code)reject(failure('Windows English speech recognition is unavailable. Type or use Win + H.'));
      else if(!text.trim())reject(failure('No clear words detected. Try again closer to the mic.'));
      else {try{resolve(JSON.parse(text));}catch{reject(failure("Cannot decode dictation. Try again."));}}
    });
  });
}

let origin,lastSeen=Date.now(),busy=false,requests=0;
const server=http.createServer(async(req,res)=>{
  const send=(code,data)=>{if(!res.destroyed){res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data));}};
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Permissions-Policy','microphone=(self), camera=(), geolocation=()');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; worker-src 'self' blob:; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  if('http://'+req.headers.host!==origin)return send(403,{});
  if(req.method==='GET'&&files.has(req.url)){
    const [type,content]=files.get(req.url);
    res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});res.end(content);return;
  }
  if(req.method!=='POST'||req.headers.origin!==origin||req.headers['x-simon']!==token)return send(403,{});
  lastSeen=Date.now();
  if(req.url==='/alive')return send(200,{model,configured:!!key});
  const mic=req.url==='/speech';
  if(!mic&&req.url!=='/ask')return send(404,{});
  if(req.headers['content-type']!==(mic?'application/octet-stream':'application/json'))return send(415,{});
  if(busy)return send(429,{error:'Another request is running.'});
  if(!mic && requests>=100)return send(429,{error:'Session limit reached. Reopen SIMON for another session.'});
  busy=true;
  const cancel=new AbortController();
  const timer=setTimeout(()=>cancel.abort(),45000);
  res.on('close',()=>{if(!res.writableEnded)cancel.abort();});
  try{
    let n=0;const chunks=[];
    for await(const chunk of req){
      n+=chunk.length;
      if(n>(mic?1000000:96000))return send(413,{error:'Input too large. Shorten the recording or draft.'});
      chunks.push(chunk);
    }
    const data=Buffer.concat(chunks);
    if(!mic)requests++;
    const answer=await (mic?transcribe(data,cancel.signal):ask(JSON.parse(data.toString('utf8')),cancel.signal));
    send(200,answer);
  }catch(e){send(502,{error:e.public?e.message:cancel.signal.aborted?'Timed out. Try a shorter request.':'Cannot reach Luna or process this request. Check the connection and retry.'});}
  finally{clearTimeout(timer);busy=false;}
});
server.requestTimeout=15000;
server.on('error',err=>{if(err.code==='EADDRINUSE')server.listen(0,'127.0.0.1');else throw err;});
server.on('listening',()=>{
  origin='http://127.0.0.1:'+server.address().port;
  if(test)console.log(origin);
  else {
    const chrome=join(process.env.ProgramFiles,'Google/Chrome/Application/chrome.exe');
    if(!existsSync(chrome))throw Error('Chrome required');
    spawn(chrome,['--app='+origin+'/','--start-maximized'],{detached:true,stdio:'ignore'}).unref();
  }
  setInterval(()=>{if(!busy&&Date.now()-lastSeen>180000)process.exit(0);},30000);
});
server.listen(test?0:47339,'127.0.0.1');
