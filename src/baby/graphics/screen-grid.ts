import { DataBoundaryError } from "../../core/data.js";

// Inverse-rotate the region into lattice coordinates before scanning.
// Keep the original origin and integer indices so existing dots keep their grain.
export function screenGrid(poly: readonly {x:number;y:number}[], ox:number, oy:number,
  cos:number, sin:number, cell:number, limit:number, label:string) {
  let left=Infinity, right=-Infinity, top=Infinity, bottom=-Infinity;
  for(const p of poly){
    const x=p.x-ox, y=p.y-oy;
    const u=(x*cos+y*sin)/cell, v=(y*cos-x*sin)/cell;
    left=Math.min(left,u); right=Math.max(right,u);
    top=Math.min(top,v); bottom=Math.max(bottom,v);
  }
  const c0=Math.floor(left), r0=Math.floor(top);
  const cols=Math.ceil(right)-c0, rows=Math.ceil(bottom)-r0;
  if(![c0,r0,cols,rows].every(Number.isSafeInteger) || cols>limit || rows>limit || cols*rows>limit)
    throw new DataBoundaryError("INVALID_ARGUMENT",label+" grid too fine; raise cell");
  return {c0,r0,cols,rows};
}
