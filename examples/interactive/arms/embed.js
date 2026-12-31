(()=>{
  const frame=document.currentScript.previousElementSibling;
  if(!(frame instanceof HTMLIFrameElement))return;
  function receive(e){
    if(!frame.isConnected){window.removeEventListener("message",receive);return}
    if(e.source!==frame.contentWindow||e.data?.type!=="simon.figure.resize/1")return;
    const h=e.data.height;
    if(Number.isInteger(h)&&h>0&&h<=16384)frame.style.height=h+"px";
  }
  window.addEventListener("message",receive);
  const measure=()=>frame.contentWindow?.postMessage("simon.figure.measure/1","*");
  frame.addEventListener("load",measure);
  measure();
})();