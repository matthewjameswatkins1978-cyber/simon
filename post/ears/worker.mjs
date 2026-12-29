import {createEars} from './core.mjs';
let ears;
self.onmessage=({data:d})=>{try{
 if(d.type==='init'){ears=createEars(d.options);postMessage({type:'ready'})}
 else if(d.type==='profile'){ears.setProfile(d.profile)}
 else if(d.type==='block'){let last,onset=false;ears.push(d.left,d.right,x=>{last=x;onset ||= x.estimated.onset});postMessage({type:'frame',frame:last,onset})}
}catch(e){postMessage({type:'error',message:e.message})}};
