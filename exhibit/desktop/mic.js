class VoiceInput extends AudioWorkletProcessor {
  process(inputs){
    const data=inputs[0]?.[0];
    if(data){
      const pcm=new Int16Array(data.length);
      for(let i=0;i<data.length;i++)pcm[i]=Math.max(-1,Math.min(1,data[i]))*32767;
      this.port.postMessage(pcm,[pcm.buffer]);
    }
    return true;
  }
}
registerProcessor("voice-input",VoiceInput);
