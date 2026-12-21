const palette=['#65bcff','#ffb340','#b496ff','#62dba7','#ff8295','#fff3ce']
const counts={a:1,one:1,two:2,three:3,four:4,five:5,six:6}
const colours={red:'#fb5963',blue:'#65bcff',green:'#62dba7',orange:'#ff9346',yellow:'#ffe15e',white:'#ffffff',purple:'#b496ff'}
export function drawing(text,previous){
 const s=text.trim().toLowerCase().replace(/[.!]$/,'').replace(/,/g,' and ').replace(/\s+/g,' ')
 if(!/^(draw|make|create|add|show|paint|give)\b/.test(s))return null
 let rest=s.replace(/^(draw|make|create|add|show|paint|give) (me )?((a |an )?(nice |beautiful |simple )?(drawing|picture|image|design|scene)( with| of| containing)? )?/,'')
 const items=/^add /.test(s)&&previous?previous.elements.map(e=>({...e})):[]
 for(const part of rest.split(/ (?:and|plus) /)){
   const match=/^(?:(a|one|two|three|four|five|six|[1-6]) )?(?:(red|blue|green|orange|yellow|white|purple) )?(circle|square)s?$/.exec(part)
   if(!match)return null
   const n=counts[match[1]]||Number(match[1]||1)
   for(let j=0;j<n;j++){
     const i=items.length
     if(i>=12)return null
     const [x,y]=[[342,240],[558,240],[160,126],[740,354],[736,104],[164,373]][i]||[240+85*(i-6),240]
     const radius=i<2?142:i<6?62:37
     items.push({shape:match[3]==='square'?'rect':'circle',cx:x,cy:y,r:radius,x:x-radius,y:y-radius,width:radius*2,height:radius*2,fill:colours[match[2]]||palette[i%6],opacity:0.91})
   }
 }
 if(items.length===1)Object.assign(items[0],{cx:450,x:308})
 return {kind:'scene',width:900,height:480,background:'#101c32',elements:items}
}
export function source(scene){
 const rec=obj=>'{ '+Object.entries(obj).map(([k,v])=>k+': '+JSON.stringify(v)).join(', ')+' }'
 return '{ kind: "scene", width: 900, height: 480, background: "#101c32", elements: [\n'+scene.elements.map(rec).join(',\n')+'\n] }'
}
export function natural(s){
 return /^(?:please|draw|make|create|add|show|give|explain|what|where|why|how|can|could|would|tell|change|move|paint|animate|write|help|turn|remove|describe|build|design|try|do|is|who|when|which)\s+[a-z]/i.test(s.trim())
}
export function render(v,p){
 if(!p?.valid||!p.renderPermitted||p.role!=='scene'||!p.mechanisms.includes('svg_dom'))return
 const make=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag)
 const svg=make('svg')
 const w=v.width??320,h=v.height??240
 if(![w,h].every(n=>Number.isFinite(n)&&n>0&&n<=8192))return
 svg.setAttribute('viewBox','0 0 '+w+' '+h)
 svg.setAttribute('role','img')
 svg.setAttribute('aria-label','Drawing with '+v.elements.length+' elements')
 svg.style.backgroundColor=v.background
 let count=0
 function add(parent,e){
   const tag=e.shape??e.type
   if(++count>500||!['circle','rect','line','polygon','polyline','text','group'].includes(tag))throw Error()
   const node=make(tag==='group'?'g':tag)
   for(const key of ['cx','cy','r','x','y','x1','x2','y1','y2','width','height','opacity','strokeWidth','size']){
     if(Number.isFinite(e[key]))node.setAttribute(({strokeWidth:'stroke-width',size:'font-size'})[key]||key,e[key])
   }
   for(const key of ['fill','stroke'])if(typeof e[key]==='string'&&/^(none|#[a-f0-9]{6})$/i.test(e[key]))node.setAttribute(key,e[key])
   if(tag==='text')node.textContent=e.content||''
   if(tag==='group')for(const child of e.children)add(node,child)
   if(tag==='polygon'||tag==='polyline')node.setAttribute('points',e.points.map(pt=>[pt.x,pt.y].join(',')).join(' '))
   parent.append(node)
 }
 try{for(const e of v.elements)add(svg,e)}catch{return}
 return svg
}
export function admit(raw){
 try{
   const a=JSON.parse(raw.replace(/^\x60{3}json\s*|\s*\x60{3}$/g,''))
   if(a.kind!=='scene'||!Array.isArray(a.elements)||!a.elements.length||a.elements.length>24)return
   const elements=a.elements.map(e=>{
     if(!['circle','rect'].includes(e.shape)||typeof e.fill!=='string'||!/^#[0-9a-f]{6}$/i.test(e.fill))throw Error()
     const result={shape:e.shape,fill:e.fill}
     for(const k of ['cx','cy','r','x','y','width','height','opacity']){
       const n=e[k]??(k==='opacity'?1:0)
       if(!Number.isFinite(n)||Math.abs(n)>4096)throw Error()
       result[k]=n
     }
     if(e.shape==='circle'?!(result.r>0):!(result.width>0&&result.height>0))throw Error()
     return result
   })
   return {kind:'scene',width:900,height:480,background:'#101c32',elements}
 }catch{return}
}
