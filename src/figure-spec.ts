interface Axis {name:string;label:string;values:number[];start:number}
interface ReadoutFormat {unit?:string; precision?:number; nearZero?:number}
interface Spec {readouts?:Record<string,ReadoutFormat>;title:string;question:string;caption:string;alt:string;stepMs:number;controls:Axis[]}
export const figureInfo={
  format:"simon.figure/1",header:"// @print followed by // @figure and one line of JSON",
  fields:["title","question","caption","alt","stepMs","controls"],
  readouts:{optional:true,key:"exact print.readout label",unit:"text",precision:"decimal places 0..15",nearZero:"absolute inclusive threshold, display only"},
  axis:{name:"render field",label:"reader-facing label",values:"2..120 distinct numbers",start:"one value"},
  limits:{states:120,controls:3,ms:[80,5000],svgBytes:12000000},
  api:["describe","read","set","play","pause","reset"],example:"examples/interactive/futures.simon"
};

function label(s:unknown){
  return typeof s==="string"&&s.trim().length>0&&s.length<=480;
}
export function describeFigure(source:string):Spec{
  if(new TextEncoder().encode(source).length>65536)throw Error("Source exceeds 64 KiB");
  const line=/^\s*\/\/\s*@print[ \t]*\r?\n\/\/[ \t]*@figure[ \t]+(.+)$/m.exec(source);
  if(!line||line.index!==0)throw Error(figureInfo.header);
  const spec:Spec=JSON.parse(line[1]!);
  if(!spec||![spec.title,spec.question,spec.alt,spec.caption].every(label)||
    !Number.isInteger(spec.stepMs)||spec.stepMs<80||spec.stepMs>5000||
    !Array.isArray(spec.controls)||spec.controls.length<1||spec.controls.length>3)
    throw Error("Expected title, question, alt, caption, stepMs (80..5000) and 1..3 controls");
  if(spec.readouts!==undefined){
    if(!spec.readouts||typeof spec.readouts!=="object"||Array.isArray(spec.readouts))throw Error("Expected readout formats keyed by label");
    for(const [key,f] of Object.entries(spec.readouts)){
      if(!key.trim()||!f||typeof f!=="object"||Array.isArray(f)||Object.keys(f).some(k=>!["unit","precision","nearZero"].includes(k))
        ||(f.unit!==undefined&&(typeof f.unit!=="string"||f.unit.length>32))
        ||(f.precision!==undefined&&(!Number.isInteger(f.precision)||f.precision<0||f.precision>15))
        ||(f.nearZero!==undefined&&(!Number.isFinite(f.nearZero)||f.nearZero<0)))
        throw Error("Invalid readout format for "+key);
    }
  }
  const names=new Set<string>();
  let count=1;
  for(const a of spec.controls){
    if(!a||typeof a.name!=="string"||!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(a.name)||names.has(a.name)||!label(a.label)
      ||!Array.isArray(a.values)||a.values.length<2||!a.values.every(Number.isFinite)
      ||new Set(a.values).size!==a.values.length||!a.values.includes(a.start))
      throw Error("Use unique named controls with a label, distinct numeric values and a listed start");
    names.add(a.name);
    count*=a.values.length;
    if(count>120)throw Error("Limit the product of control lengths to 120 states");
  }
  return spec;
}

export function defaults(source:string):Record<string,number>{
  if(!/^\s*\/\/\s*@print[ \t]*\r?\n\/\/[ \t]*@figure\b/.test(source))return {};
  return Object.fromEntries(describeFigure(source).controls.map(a=>[a.name,a.start]));
}
