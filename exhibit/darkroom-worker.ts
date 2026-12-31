import { analyse, develop, maxPixels } from "./darkroom.js";

// Inspect dimensions before allocating a decoded bitmap. Only PNG and
// JPEG are admitted. Browsers handle EXIF orientation at decode time.
function dimensions(bytes:DataView){
  if(bytes.getUint32(0)===0x89504e47 && bytes.getUint32(4)===0x0d0a1a0a && bytes.getUint32(12)===0x49484452)
    return [bytes.getUint32(16),bytes.getUint32(20)];
  if(bytes.getUint16(0)===0xffd8){
    let i=2;
    while(i+8<bytes.byteLength && bytes.getUint8(i++)===255){
      while(bytes.getUint8(i)===255)i++;
      const tag=bytes.getUint8(i++),len=bytes.getUint16(i);
      if(len<2 || tag===218)break;
      if([192,193,194].includes(tag))return [bytes.getUint16(i+5),bytes.getUint16(i+3)];
      i+=len;
    }
  }
  throw Error("Use a JPEG or PNG photograph.");
}

async function open(file:Blob){
  if(!(file instanceof Blob)||file.size>24*1024*1024||file.size<24)throw Error("Select a JPEG or PNG up to 24 MiB.");
  const [w=0,h=0]=dimensions(new DataView(await file.arrayBuffer()));
  if(!w||!h||w*h>maxPixels||Math.max(w,h)>8192)throw Error("Up to 8 megapixels and 8192 pixels per side.");
  const bmp=await createImageBitmap(file);
  try{
    const {width,height}=bmp;
    if(width*height!==w*h)throw Error("Decoded dimensions disagree with file");
    const ctx=new OffscreenCanvas(width,height).getContext("2d")!;
    ctx.drawImage(bmp,0,0);
    const frame={width,height,data:ctx.getImageData(0,0,width,height).data};
    return {status:"ok",frame,stats:analyse(frame)};
  }finally{bmp.close();}
}
self.onmessage=async ({data})=>{
  try{
    const result=data.file?await open(data.file):develop(data.source,data.original,data.second);
    self.postMessage(result,{transfer:result.frame?[result.frame.data.buffer]:[]});
  }catch(e){
    self.postMessage({status:"error",error:{code:"DARKROOM",message:String(e)}});
  }
};
