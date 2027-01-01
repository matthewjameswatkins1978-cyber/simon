import {studies} from "../exhibit/print-studies.js";
import {BUILTINS,typeToString} from "./core/index.js";
import {ALL_STD_LIBRARIES} from "./stdlib/index.js";
import {printArguments,printCatalog,offlineLimits} from "../exhibit/print.js";

const circle='scene.circle(40,40,18,"#d94829","none")';
const points='print.points([0,0,40,80,80,0])';
const samples:Record<string,string>={
  "scene.empty":'scene.empty("#ffffff")',
  "scene.style":'scene.style('+circle+',"#ffffff","#132630",0.8,2)',
  "scene.add":'scene.add(scene.empty("#ffffff"),'+circle+')',
  "scene.replace":'scene.replace(print.group(['+circle+']),0,'+circle+')',
  "scene.clear":'scene.clear(print.group(['+circle+']))',
  "scene.compose":'scene.compose(scene.empty("#ffffff"),print.group(['+circle+']))',
  "scene.circle":circle,"scene.line":'scene.line(0,0,80,80,"#132630",2)',
  "scene.rect":'scene.rect(10,10,60,40,"#132630","none")',
  "scene.polygon":'scene.polygon('+points+',"#132630","none")',
  "scene.polyline":'scene.polyline('+points+',"#132630",2)',
  "scene.text":'scene.text(20,40,"Noon","#132630",18)',
  "scene.translate":"scene.translate("+circle+",10,8)",
  "scene.rotate":"scene.rotate("+circle+",30)",
  "scene.scale":"scene.scale("+circle+",2,2)",
  "print.paper":'print.paper(3000,1000,"#fff6da")',
  "print.layer":'print.layer("Sun",print.group(['+circle+']))',
  "print.group":"print.group(["+circle+"])",
  "print.points":points,
  "print.clebsch_lines":"print.clebsch_lines()", "print.clebsch_sections":"print.clebsch_sections()",
  "print.project3":"print.project3([1,0,0],30,15,20,0,50,50)",
  "print.dot":"print.dot([1,2],[3,4])", "print.cross":"print.cross([1,0,0],[0,1,0])",
  "print.clip_ball":"print.clip_ball([0,0,0],[1,0,0],1)",
  "print.qr":"print.qr([[1,2],[3,4]],0.000000001)",
  "print.null_space":"print.null_space([[1,2,3]],0.000000001)",
  "print.solve":"print.solve([[1,2],[3,4]],[2,4],0.000000001)",
  "print.matrix_product":"print.matrix_product([[1,2]],[[3],[4]])",
  "print.factor_square":"print.factor_square([[1,2],[3,4]],0.000000001)",
  "print.trace":'print.trace([30,70,40],0,80,"#132630",2)',
  "clock.phase":"clock.phase(1250,5000)"
};

// Literal examples are executed against the real print profile in plate.test.
const callbacks:Record<string,[string,string]>={
  map:["x:num) -> num { x*2 }","[1,2]"],
  map_ctx:["x:num,k:num) -> num { x*k }","[1,2],3"],
  filter:["x:num) -> bool { x>1 }","[1,2]"],
  filter_ctx:["x:num,k:num) -> bool { x>k }","[1,2],1"],
  fold:["x:num,y:num) -> num { x+y }","[1,2],0"],
  scan:["x:num,y:num) -> num { x+y }","[1,2],0"],
  zip_with:["x:num,y:num) -> num { x+y }","[1,2],[3,4]"],
  and_then:["x:num) -> Option<num> { at_opt([1,2],x) }","at_opt([1],0)"],
  map_err:['x:text) -> text { text.trim(x) }','ok_or(at_opt([1],2)," missing ")'],
  or_else:[") -> Option<num> { at_opt([1],0) }","at_opt([1],2)"],
  unwrap_or_else:[") -> num { 0 }","at_opt([1],2)"]
};
for(const [name,[fn,input]] of Object.entries(callbacks)){
  samples[name]='// @print\nfn apply('+fn+'\non render() -> list<action> {\n  let result='+name+'('+input+',apply)\n  [print.paper(100,100,"#ffffff"),print.layer("Dot",print.group(['+circle+']))]\n}';
}
samples["connect.envelope_check"]='connect.envelope_check({arrivalOrder:0,channel:1,epoch:0,has_arrival_order:false,has_epoch:false,has_id:false,has_key:true,has_offset:false,has_priority:false,has_stale_frames:false,has_target:false,has_value:true,id:"",key:60,kind:"note_on",offsetInBlock:0,onsetSample:0,priority:0,schema:"simon.connect.live-envelope.v1",seq:1,sourceId:"keys",staleAfterFrames:0,target:"",value:0.5})';
const pat="[pattern.note(0,0.8,rat(1,4))]";
const events="pattern.onsets("+pat+",rat(0,1))";
const track='pattern.track("A","sine","12-edo",'+events+')';
const pt="{x:1,y:2}";
const argsByGroup:Record<string,Record<string,string>>={
  core:{repeat:"3,8",concat:"[1],[2]",flatten:"[[1],[2]]",range:"0,4",reverse:"[1,2]",slice:"[1,2],0,1",contains:"[1,2],2",
    rotate:"[1,2],1",interleave:"[1,2],[3,4]",cycle:"[1,2],4",euclid:"3,8",rat:"1,4",hold:"3,rat(1,4)",gather:"[2,4],[1]",len:"[1,2]",
    at:"[3],0",at_or:"[3],2,0",at_opt:"[3],0",unwrap_or:"at_opt([3],0),0",ok_or:'at_opt([3],0),"missing"',
    min:"2,4",max:"3,8",clamp:"5,0,1",bool_to_text:"true",str_len:'"hello"'},
  text:{slice:'"paper",0,2',contains:'"paper","pa"',split:'"a,b",","',join:'["a","b"],","',trim:'" hi "',parse_num_or:'"5",0'},
  math:{mod:"9,4",lerp:"2,8,0.5",atan2:"1,2",step_symplectic_euler:"1,0,2,0.01",step_verlet_harmonic:"1,0,2,0.01",osc_bake:"2,0.1,0.01,1,0",sum_compensated:"[1,2,3]"},
  time:{rat:"1,4",to_ticks:"rat(1,4),96",in_window:"rat(1,4),rat(0,1),rat(1,1)"},
  rand:{int:"42,0,8",weighted:"42,[1,2]"},
  gfx:{apply_pt:"gfx.mat_id(),"+pt,mat_inv:"gfx.mat_id()",mat_mul:"gfx.mat_id(),gfx.mat_scale(2,2)",
    turtle_path:'[{kind:"fwd",val:4}],gfx.mat_id()',bezier_pts:[pt,pt,pt,pt,8].join(","),bezier_path:[pt,pt,pt,pt,0.1].join(","),
    hsl_hex:"120,0.5,0.5",edt_mask:"[[true,false]]",edt_sample:"gfx.edt_mask([[true,false]]),0,0"},
  music:{scale_degree:"0,[0,2,4],2",scale_degree_edo:"0,[0,2,4],12,1",degree_of_step:"0,[0,2,4],12,2",scale_chord:"0,[0,2,4,7],12,1",
    step_to_midi:'2,"12-edo"',step_to_hz:'2,"12-edo"',cents_of:'2,"12-edo"',voice_lead:"[0,4],[2,5]",step_to_hz_edo:"0,12,440"},
  pattern:{note:"0,0.8,rat(1,4)",rest:"rat(1,4)",total_duration:pat,onsets:pat+",rat(0,1)",reverse:pat,euclid:"3,8,rat(1,1),[0,2,4]",
    query_window:events+",rat(0,1),rat(1,1)",stack:events+","+events,with_pitches:pat+",[2]",scale_time:pat+",rat(2,1)",canon:events+",2,rat(1,4)",
    chord:"[0,4,7],rat(1,4),0.8",track:'"A","sine","12-edo",'+events,arrange:"120,["+track+"]"},
  print:{curve:"[0,0,40,80,60,80,80,0]",tint:'print.group(['+circle+']),"#cc4400"',detail:'"Sun",print.group(['+circle+']),600',
    readout:'"Angle",45',mask:'"Sun",print.group(['+circle+']),'+points},
  console:{draw_circle:'40,40,16,"#112233"',draw_line:'0,0,40,40,"#112233"',draw_rect:'0,0,60,40,"#112233"'},
  maths:{eco_trails:"7,4,0.1,1",eco_flock:"7,8,4,0.5,0.2",eco_forest:"7,4,0.1,0.01",eco_pigment:"7,4,0.04,0.06",
    dyn_logistic:"0.2,3.8,8",dyn_lorenz:"1,1,1,28,0.01,8",dyn_cells:'30,15,"1",4,true',dyn_synchrony:"[1,2],[0,1],0.5,0.01,8",
    prob_binomial:"6,0.5,3",sim_binomial:"7,20,6,0.5,3",sim_bootstrap_mean:"7,20,[1,2,3]",sim_markov:"7,8,0,0.2,0.7",
    stats_summarize:"[1,2,3]",stats_quantile:"[1,2,3],0.5",stats_percentiles:"[1,2,3],[0.5]",stats_histogram:"[1,2,3],4,0,4",
    curves_resample:points+",true,8,0",predicates_orient2d:[pt,pt,pt,0.000001].join(","),predicates_polygon_area:points+",0.000001",
    predicates_point_in_polygon:pt+","+points+",0.000001",predicates_remove_degenerate_edges:points+",0.000001,true",
    poisson_disc_sample:"20,20,3,7,10,8,false",spring_trajectory:"0,1,0,0.4,0.01,8,1,20"},
  connect:{check:'"hz","hz",0,0',convert:'[1,2],"deg_to_rad",120',route:"[0,1],0,1,10,20",mix:"[0,1],[1,0],0.5,0.5",envelope_priority:'"note_on"',mask_frame:"2,64"}
};
for(const {name,source} of studies)samples[name]=source;
function example(name:string,args:readonly string[]){
  if(samples[name])return samples[name];
  const [group,key]=name.includes(".")?name.split("."):["core",name];
  let values=argsByGroup[group!]?.[key!];
  if(values===undefined){
    if(group==="time")values="rat(1,4),rat(1,2)";
    else if(group==="pattern")values=pat+",1";
    else if(name.startsWith("math.osc_"))values="math.osc_bake(2,0,0.01,1,0)";
    else if(name.startsWith("maths.gamut_"))values="0.6,0.1,40";
    else if(name.startsWith("maths.stats_sample"))values="7,8,0,1";
    else values=args.map((_,i)=>String(i+1)).join(",");
  }
  return name+"("+values+")";
}
const entries=[
  ...BUILTINS.map(f=>({name:f.name,module:"core",signature:f.signature,summary:f.summary,args:f.paramNames})),
  ...ALL_STD_LIBRARIES.flatMap(l=>l.functions.map(f=>({name:f.name,module:l.id,version:f.version,summary:f.summary,
    signature:f.name+"("+f.params.map(p=>p.name+": "+typeToString(p.type)).join(", ")+") -> "+typeToString(f.returnType),
    args:f.params.map(p=>p.name)}))),
  ...printCatalog.map(f=>({...f,args:printArguments(f.name)}))
];
export const catalog=entries.map(({args,...f})=>({...f,profile:"print",
  example:example(f.name,args),
  exampleKind:samples[f.name]?.startsWith("//")?"programme":"expression"}));
export const printInfo={side:16384,coordinate:100000,marksPerLayer:500,pointsPerMark:256,
  normal:{marks:3500,fuel:1500000,allocations:80000,actions:33,svgChars:1300000},
  heavy:{marks:10000,fuel:offlineLimits.maxFuel,allocations:offlineLimits.maxAllocations,actions:offlineLimits.maxActions,svgChars:5000000},
  png:{side:8192,pixels:8388608},proofs:{cover:1440,column:680,phone:360}};

function distance(a:string,b:string){
  let row=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=0;i<a.length;i++){
    const next=[i+1];
    for(let j=0;j<b.length;j++)next.push(Math.min(row[j+1]!+1,next[j]!+1,row[j]!+Number(a[i]!==b[j])));
    row=next;
  }
  return row[b.length]!;
}
export function nearest(name:string){
  if(!name||name.length>100)return [];
  return catalog.map(f=>({name:f.name,d:distance(name,f.name)}))
    .filter(x=>x.d<=Math.max(2,Math.ceil(name.length/3))).sort((a,b)=>a.d-b.d).slice(0,3).map(x=>x.name);
}
