// Explicit plot records only. Unknown shapes remain inspectable as ordinary data.
// SVG nodes and attributes are host-owned. User labels are always text.
export function plotResult(v) {
  if (!v || !["series","orbit","cells","field","flock"].includes(v.plot)) return null;
  const numeric = a => Array.isArray(a) && a.length>=2 && a.length<=2000 &&
    a.every(x=>Number.isFinite(x) && Math.abs(x)<=1e12);
  const grid=v.plot==="cells", orbit=v.plot==="orbit";
  if(grid){
    if(!Array.isArray(v.rows)||!v.rows.length||v.rows.length>128||
       !v.rows.every(r=>typeof r==="string" && r.length<=191 && r.length===v.rows[0].length && /^[01]+$/.test(r)))return null;
  }else if(v.plot==="field"||v.plot==="flock"){
    // Validated below before constructing any marks.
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
  if(v.plot==="flock"){
    const n=v.birds;
    if(!Number.isInteger(n)||n<2||n>24||!numeric(v.x)||!numeric(v.y)||v.x.length!==v.y.length||
      v.x.length%n || v.x.length<2*n || [...v.x,...v.y].some(a=>a<0||a>1))return null;
    const frames=v.x.length/n;
    text(930,34,n+" BIRDS   /   "+(frames-1)+" STEPS",gold,15,"end");
    for(let i=0;i<n;i++){
      const hue="hsl("+(163+i*12)+",78%,71%)";
      let d="";
      for(let j=i;j<v.x.length;j+=n){
        const x=40+v.x[j]*880,y=60+v.y[j]*350;
        const jump=j<n||Math.abs(v.x[j]-v.x[j-n])>0.5||Math.abs(v.y[j]-v.y[j-n])>0.5;
        d+=(jump?"M":"L")+x.toFixed(2)+" "+y.toFixed(2);
        if(j+n>=v.x.length)add("circle",{cx:x,cy:y,r:4,fill:hue});
      }
      path(d,hue,1.8);
    }
    return svg;
  }
  if(v.plot==="field"){
    const forest=v.palette==="forest";
    const colors=forest?["#1d2836","#5dd59c","#ff7949"]:
      ["#11172b","#192855","#263d77","#245595","#1b74ad","#168eb7","#24aaba","#3bc6ba",
       "#72dcb5","#b2eaa8","#ece197","#ffc47b","#fe9266","#f25650","#c73060","#80255c"];
    if((!forest&&v.palette!=="pigment")||!Array.isArray(v.rows)||!v.rows.length||v.rows.length>64||
      !v.rows.every(r=>typeof r==="string"&&r.length<=128&&r.length===v.rows[0].length&&
        (forest?/^[012]+$/:/^[0-9a-f]+$/).test(r)))return null;
    const s=Math.min(780/v.rows[0].length,350/v.rows.length);
    const group=add("g",{transform:"translate("+(960-v.rows[0].length*s)/2+" 64) scale("+s+")"});
    text(930,34,forest?"BARE   /   TREE   /   FIRE":"B   /   LOW TO HIGH",mint,15,"end");
    colors.forEach((fill,i)=>add("rect",{x:730+200*i/colors.length,y:43,width:200/colors.length,height:6,fill}));
    v.rows.forEach((row,y)=>[...row].forEach((char,x)=>group.append(node("rect",{
      x,y,width:forest?0.93:1.02,height:forest?0.93:1.02,fill:colors[parseInt(char,16)]
    }))));
    return svg;
  }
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
