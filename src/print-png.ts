import {spawnSync} from "node:child_process";
import {existsSync,writeFileSync,mkdtempSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {pathToFileURL} from "node:url";
import {createHash} from "node:crypto";

export function pngSize(width:number,height:number){
  if(![width,height].every(n=>Number.isInteger(n)&&n>0&&n<=8192)||width*height>8388608)
    throw Error("PNG limit: 8192 per side, 8,388,608 pixels (32 MiB raw RGBA)");
  return {width,height,rgbaBytes:4*width*height};
}
export function pngHash(buf:Buffer){return createHash("sha256").update(buf).digest("hex");}

// Keep the SVG in an image context. Only the fixed, local canvas encoder runs.
export function raster(svg:string,w:number,h:number){
  pngSize(w,h);
  const browser=[process.env.CHROME_PATH,"C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe","/usr/bin/chromium","/usr/bin/google-chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find(p=>p&&existsSync(p));
  if(!browser)throw Error("PNG requires a local Chromium browser. Set CHROME_PATH or export SVG.");
  const dir=mkdtempSync(join(tmpdir(),"simon-plate-"));
  try{
    const file=join(dir,"raster.html");
    // Rasterise the viewBox directly at the requested resolution.
    const viewport=svg.replace(/^(<svg\b[^>]*?) width="[^"]+" height="[^"]+"/,'$1 width="'+w+'" height="'+h+'"');
    const data=Buffer.from(viewport).toString("base64");
    writeFileSync(file,`<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; script-src 'unsafe-inline'">
<body><canvas width="${w}" height="${h}"></canvas><script>
const c=document.querySelector("canvas"),i=new Image();
i.onload=()=>{c.getContext("2d").drawImage(i,0,0,c.width,c.height);document.body.textContent=c.toDataURL("image/png")};
i.src="data:image/svg+xml;base64,${data}";</script>`);
    const r=spawnSync(browser,["--headless=new","--disable-gpu","--disable-background-networking","--no-first-run",
      "--user-data-dir="+join(dir,"profile"),"--virtual-time-budget=3000","--dump-dom",pathToFileURL(file).href],
      {windowsHide:true,encoding:"utf8",timeout:20000,maxBuffer:52000000});
    const dataUrl=r.stdout?.match(/<body>data:image\/png;base64,([A-Za-z0-9+/=]+)<\/body>/);
    if(r.status!==0||!dataUrl)throw Error("Local PNG export failed or exceeded 20 seconds");
    const png=Buffer.from(dataUrl[1]!,"base64");
    if(png.readUInt32BE(16)!==w||png.readUInt32BE(20)!==h)throw Error("PNG dimensions differ");
    return png;
  }finally{rmSync(dir,{force:true,recursive:true,maxRetries:6,retryDelay:100});}
}
