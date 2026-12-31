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
    const heights=[];
    for(const width of [320,390,600,980]){
      await cdp("Emulation.setDeviceMetricsOverride",{width,height:900,deviceScaleFactor:1,mobile:false},sessionId);
      await js("document.querySelector('img').decode()");
      const size=await js("[document.documentElement.scrollWidth,Math.ceil(document.body.getBoundingClientRect().height)]");
      assert.ok(size[0]<=width,id+" horizontal overflow at "+width);
      heights.push([width,size[1]]);
    }
    if(id==="futures"){
      const tiny=expected.states.find(s=>s.readouts["Distance apart"]>0&&s.readouts["Distance apart"]<1e-10);
      const raw=await js("simonFigure.set("+JSON.stringify(tiny.parameters)+").readouts");
      assert.deepEqual(raw,tiny.readouts);
      assert.equal(await js("document.querySelector('dd:last-child').textContent"),"0.00000000");
    }
    if(id==="camera")assert.equal(await js("document.querySelector('dd').textContent"),"0.75 x");
    await cdp("Page.navigate",{url:pathToFileURL(root+"embed.html").href},sessionId);
    await new Promise(r=>setTimeout(r,350));
    for(const [width,h] of heights){
      await cdp("Emulation.setDeviceMetricsOverride",{width,height:900,deviceScaleFactor:1,mobile:false},sessionId);
      await new Promise(r=>setTimeout(r,200));
      const frameHeight=await js("document.querySelector('iframe').offsetHeight");
      console.log(id,width,h,frameHeight);
      assert.ok(Math.abs(frameHeight-h)<=2,id+" embedded height mismatch at "+width);
    }
    console.log("Figure",id,result.actual.length,"states decoded and checked");
  }
}
