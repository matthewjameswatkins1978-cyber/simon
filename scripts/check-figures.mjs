// Reuse the standalone Chrome harness. No REPL calls after navigation.
export async function checkFigures({cdp,sessionId,js,readFileSync,pathToFileURL,assert}){
  for(const id of ["camera","arms","futures"]){
    const root="examples/interactive/"+id+"/";
    const url=pathToFileURL(root+"figure.html").href;
    await cdp("Page.navigate",{url},sessionId);
    for(let i=0;i<100;i++){
      try{if(await js("location.href")===url && await js("!!window.simonFigure"))break;}catch{}
      await new Promise(r=>setTimeout(r,50));
    }
    const expected=JSON.parse(readFileSync(root+"states.json","utf8"));
    const result=await js(`(async()=>{
      const api=window.simonFigure, start=api.read(),meta=api.describe(),img=document.querySelector("img");
      const states=[];
      function scan(index,settings){
        if(index===meta.controls.length){states.push(settings);return}
        const axis=meta.controls[index];
        for(const v of axis.values)scan(index+1,{...settings,[axis.name]:v});
      }
      scan(0,{});
      const actual=[];
      for(const settings of states){
        const {parameters,readouts}=api.set(settings);
        await img.decode();
        if(!img.naturalWidth)throw Error("Empty image");
        actual.push({parameters,readouts});
      }
      api.reset();
      let refused=false;
      try{api.set({typo:1})}catch{refused=true}
      const unchanged=api.read().index===start.index;
      document.getElementById("next").click();
      const advanced=api.read().index!==start.index;
      document.getElementById("prev").click();
      const returned=api.read().index===start.index;
      const input=document.querySelector("input");
      input.value="0";input.dispatchEvent(new Event("input"));
      const moved=api.read().parameters[meta.controls[0].name]===meta.controls[0].values[0];
      api.reset();api.play();
      await new Promise(r=>setTimeout(r,meta.stepMs+110));
      const played=api.pause().index!==start.index;
      api.reset();
      return {actual,refused,unchanged,advanced,returned,moved,played};
    })()`);
    assert.deepEqual(result.actual,expected.states);
    for(const [key,bool] of Object.entries(result))if(key!=="actual")assert.equal(bool,true,id+" "+key);
    console.log("Figure",id,result.actual.length,"states decoded and checked");
  }
}
