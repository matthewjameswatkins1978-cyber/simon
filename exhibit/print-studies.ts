// Executable, editable examples. All rendering is done by SIMON.
const samples: Record<string,string> = {
  ink_hatch:"field,0.69,32,7,1.3,seed",
  ink_stipple:"field,0.54,9,seed",
  ink_engrave:"field,0.06,0.96,-22,4,seed",
  ink_guilloche:"150,100,67,9,5,seed",
  ink_guilloche_family:"150,100,68,13,6,seed",
  ink_scribble:"field,0.72,236,seed",
  ink_stipple_flow:"field,4,8,seed",
  ink_mesh:"field,7,34,seed",
  ink_spatter:"field,0.85,44,seed",
  press_woodcut:"field,0.72,18,18,4,seed",
  press_riso:'[{scene:block,hex:"#f44726"},{scene:disc,hex:"#18468a"}],14,0.45,seed',
  press_letterpress:"block,1,seed",
  press_bleed:"block,0.97,seed",
  press_paper:"300,200,1,seed",
  press_screen:'field,0.65,"#e73524","#00508b",12,seed',
  press_emboss:"block,1,seed",
  pixel_halftone:"field,0.95,0.04,10,28,seed",
  optics_duotone:'field,0,1,"#092846","#f9b65e",9,seed',
  optics_grain:"lights,0.95,seed",
  optics_bloom:"lights,0.9,seed",
  optics_vignette:"lights,0.95,seed",
  optics_tonecurve:'lights,"crush",0.93,seed',
  optics_bokeh:"lights,0.92,seed",
  optics_crossstar:"lights,0.8,seed",
  optics_prism:"lights,1,seed",
  optics_lightleak:"lights,1,seed",
  optics_expose:"lights,-1.5",
  pigment_graphite:"field,0.82,-33,3,seed",
  pigment_charcoal:"field,0.87,42,seed",
  pigment_wash:"field,0.82,7,seed",
  pigment_drybrush:"field,0.64,41,seed",
  pigment_smudge:"block,0.88,seed",
  pigment_glaze:'field,"#f8a247","#d33a63",6,seed',
  pigment_gouache:'field,"#156c76",0.9,3,seed',
  pigment_diffuse:'print.points([70,80,135,110,193,88,220,124]),300,200,"#264cb5",0.85,10,seed'
};

export const studies = Object.entries(samples).map(([id,args])=>{
  const name="gfx."+id;
  const lines=["// @print","// "+name,"on render(e:{seed:num}) -> list<action> {","  let seed = 37+floor(e.seed)"];
  if(args.includes("lights")) lines.push('  let lights = print.group([scene.circle(71,104,9,"#ffedb9","none"),scene.circle(150,68,12,"#fffdea","none"),scene.circle(214,143,15,"#b1edfe","none"),scene.circle(120,146,7,"#e17958","none")])');
  if(args.includes("field")) lines.push("  let field = print.points([45,100,95,22,255,22,205,178,45,178])");
  if(args.includes("block")) lines.push('  let block = print.group([scene.rect(50,34,55,132,"#c33e26","none"),scene.circle(175,100,66,"#c33e26","none")])');
  if(args.includes("disc")) lines.push('  let disc = print.group([scene.circle(140,100,51,"#00508b","none")])');
  lines.push('  [print.paper(300,200,"#f4edda"),','   print.layer("Impression",'+name+'('+args+'))]','}');
  if(args.includes("lights"))lines[lines.length-3]=lines[lines.length-3]!.replace("#f4edda","#28334c");
  return {id,name,source:lines.join("\n")+"\n"};
});
