const fs=require('fs')
const path=require('node:path')
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'first-jam-'))
console.log(dir)
const {sin,cos,PI,exp,hypot}=Math
const w=640,h=360,frame=Buffer.alloc(w*h*3)
for(let n=0;n<96;n++){
 const t=n*2*PI/96
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
 const i=(y*w+x)*3,u=x/w,v=y/h,d=hypot(x-395,y-146)
 const sun=d<79&& (y<153||y%8>1)?1:0,g=exp(-d/112)
 frame[i]=12+135*g+sun*104;frame[i+1]=13+32*g+sun*113;frame[i+2]=37+23*g+sun*47
 }
 for(let k=0;k<78;k++)for(let x=0;x<w;x++){
 const u=x/w,v=k/78,a=sin(8*u+v*4+t),z=cos(u*12-v*3-t)
 const y=Math.round(186+v*207+38*a+16*z+9*sin(20*u+t+v*9)+5*cos(34*u+v*6-t))
 for(let j=0;j<14&&y+j<h;j++){
 const i=((y+j)*w+x)*3,l=exp(-j*1.05),c=(a+1)/2
 frame[i]=9+l*(62+157*c);frame[i+1]=10+l*(165-106*c);frame[i+2]=29+l*(191-52*c)
 }
 }
 fs.writeFileSync(dir+'/frame'+String(n).padStart(2,'0')+'.rgb',frame)
}
const pcm=Buffer.alloc(192000*2)
for(let i=0;i<192000;i++){
 const t=i/48000,b=t%.5,s=t%.25,f=[110,164.81,220,329.63,146.83,220,293.66,246.94,98,146.83,196,293.66,130.81,196,261.63,329.63][Math.floor(t*4)]
 const v=.38*sin(2*PI*(52*b+2*(1-exp(-35*b))))*exp(-11*b)+.19*(sin(2*PI*f*s)+.4*sin(4*PI*f*s))*exp(-13*s)*(1-exp(-900*s))+.05*sin(23000*s+10*sin(13400*s))*exp(-60*s)
 pcm.writeInt16LE(Math.round(v*29000),i*2)
}
fs.writeFileSync(dir+'/loop.pcm',pcm)

