// Explicit plot records only. Unknown shapes remain inspectable as ordinary data.
// SVG nodes and attributes are host-owned. User labels are always text.
export function plotResult(v) {
  if (!v || !["series","orbit","cells"].includes(v.plot)) return null;
  const numeric = a => Array.isArray(a) && a.length>=2 && a.length<=2000 &&
    a.every(x=>Number.isFinite(x) && Math.abs(x)<=1e12);
  const grid=v.plot==="cells", orbit=v.plot==="orbit";
  if(grid){
    if(!Array.isArray(v.rows)||!v.rows.length||v.rows.length>128||
       !v.rows.every(r=>typeof r==="string" && r.length<=191 && r.length===v.rows[0].length && /^[01]+$/.test(r)))return null;
  }else if(orbit){
    if(!numeric(v.x)||!numeric(v.y)||v.x.length!==v.y.length)return null;
  }else if(!numeric(v.a)||(v.b!==undefined&&(!numeric(v.b)||v.b.length!==v.a.length)))return null;

  function node(tag,attrs) {
    const el=document.createElementNS("http://www.w3.org/2000/svg",tag);
    for(const [k,value] of Object.entries(attrs))el.setAttribute(k,String(value));
    return el;
  }
  const svg=node("svg",{viewBox:"0 0 960 440",width:960,height:440,role:"img"});
  function add(tag,attrs){const el=node(tag,attrs);svg.append(el);return el;}
  const ink="#f2eee6",mint="#69e0cc",gold="#ffb567",muted="#a9b9cb";
  function text(x,y,str,fill=muted,size=15,anchor="start"){
    add("text",{x,y,fill,"font-size":size,"font-family":"Consolas,monospace","text-anchor":anchor}).textContent=str;
  }
  const label=(s,fallback)=>typeof s==="string" ? s.slice(0,22) : fallback;
  const title=typeof v.title==="string"?v.title.slice(0,35):v.plot;
  svg.setAttribute("aria-label",title);
  add("rect",{width:960,height:440,fill:"#10151f"});
  text(30,35,title,ink,22);
  const path=(d,stroke,width)=>add("path",{d,fill:"none",stroke,"stroke-width":width,"stroke-linejoin":"round"});
  if(grid){
    const h=v.rows.length,w=v.rows[0].length,s=Math.min(890/w,352/h);
    text(930,34,(Number.isInteger(v.rule)?"RULE "+v.rule+"   /   ":"")+w+" CELLS   /   "+(h-1)+" STEPS",mint,15,"end");
    const x=(960-w*s)/2;
    const g=add("g",{transform:"translate("+x+" 58) scale("+s+")"});
    for(let i=0;i<h;i++){
      let d="";
      for(let j=0;j<w;j++)if(v.rows[i][j]==="1")d+="M"+j+" "+i+"h.94v.94h-.94Z";
      if(d)g.append(node("path",{d,fill:"hsl("+(171+109*i/h)+",76%,72%)"}));
    }
    text(30,429,"GENERATION 0 AT TOP",muted,13);
    return svg;
  }
  const ax=label(v.labelA,orbit?"x":"A"),by=label(v.labelB,orbit?"y":"B");
  const n=orbit?v.x.length:v.a.length;
  const all=orbit?v.y:v.a.concat(v.b??[]);
  const lo=Math.min(...all),hi=Math.max(...all);
  const minX=orbit?Math.min(...v.x):0,maxX=orbit?Math.max(...v.x):n-1;
  const low=orbit?lo:Math.min(0,lo),high=orbit?hi:Math.max(1,hi);
  const fmt=x=>String(Number(x.toPrecision(4)));
  const X=x=>minX===maxX?500:80+840*((x-minX)/(maxX-minX));
  const Y=y=>low===high?225:392-330*((y-low)/(high-low));
  for(let k=0;k<=4;k++){
    const y=392-330*k/4;
    path("M80 "+y+"H920","#293548",1);
    text(70,y+5,fmt(low+(high-low)*k/4),muted,13,"end");
  }
  text(80,419,fmt(minX));text(920,419,fmt(maxX),muted,15,"end");
  text(500,421,orbit?ax:"STEP",muted,15,"middle");
  function trace(ys,xs,colour,width){
    const coords=ys.map((y,i)=>X(xs?xs[i]:i).toFixed(2)+" "+Y(y).toFixed(2));
    path("M"+coords.join("L"),colour,width);
  }
  if(orbit){
    text(920,34,by+" vs "+ax+"   /   "+n+" SAMPLES",mint,15,"end");
    trace(v.y,v.x,mint,1.6);
    add("circle",{cx:X(v.x[n-1]),cy:Y(v.y[n-1]),r:4,fill:gold});
  }else{
    text(670,34,ax,mint,16,"end");
    if(v.b){text(920,34,by,gold,16,"end");trace(v.b,null,gold,4);}
    trace(v.a,null,mint,2.4);
  }
  return svg;
}
