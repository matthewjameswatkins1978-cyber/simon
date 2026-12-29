// Pass-through only; host explicitly chooses whether to monitor the source.
class EarsTap extends AudioWorkletProcessor{
 constructor(){super();this.l=new Float32Array(2048);this.r=new Float32Array(2048);this.i=0}
 process(inputs,outputs){const input=inputs[0],out=outputs[0];if(!input?.length)return true;for(let c=0;c<out.length;c++)out[c].set(input[c]||input[0]);
 const l=input[0],r=input[1]||l;for(let j=0;j<l.length;j++){this.l[this.i]=l[j];this.r[this.i]=r[j];if(++this.i===this.l.length){this.port.postMessage({left:this.l,right:this.r},[this.l.buffer,this.r.buffer]);this.l=new Float32Array(2048);this.r=new Float32Array(2048);this.i=0}}return true}
}
registerProcessor('ears-tap',EarsTap);
