import {INK_FUNCTIONS as ink} from '../src/baby/graphics/ink.js'
import {PRESS_FUNCTIONS as press} from '../src/baby/graphics/press.js'
import {FIELD_FUNCTIONS as field} from '../src/baby/graphics/field.js'
import {PIXEL_FUNCTIONS as pixel} from '../src/baby/graphics/pixel.js'
import {GEOMETRY_FUNCTIONS as geometry} from '../src/baby/graphics/geometry.js'
import {PIGMENT_FUNCTIONS as pigment} from '../src/baby/graphics/pigment.js'
import {OPTICS_FUNCTIONS as optics} from '../src/baby/graphics/optics.js'
import {VECTOR_FUNCTIONS as vector} from '../src/baby/graphics/vector.js'
// Each plate starts from the real, bounded Baby Graphics contract.
const ops=new Map([ink,press,field,pixel,geometry,pigment,optics,vector].flat().map(x=>[x.name.slice(4),x]))
const region=[{x:0,y:0},{x:320,y:0},{x:320,y:180},{x:0,y:180}]
const lens=Array.from({length:32},(_,i)=>({x:160+138*Math.cos(i*Math.PI/16),y:90+78*Math.sin(i*Math.PI/16)}))
const seed=71
const recipe=(op,...args)=>ops.get(op).impl([...args,seed],{})
const orbit=()=>recipe('geometry_opart',160,90,81,18,.82,7)
const lace=()=>recipe('ink_guilloche_family',160,90,84,11,5)
function pollen(){const base=recipe('field_phyllotaxis',160,90,135,77);return {...base,elements:base.elements.map(e=>({...e,r:e.r*2.2}))}}
function light(){
 const base=recipe('field_phyllotaxis',160,90,72,80)
 return {...base,elements:base.elements.map(e=>({...e,fill:'#fff3bb',r:e.r*1.25}))}
}
export const recipes={
 geometry_opart:['Op art',orbit],
 geometry_bauhaus:['Bauhaus',()=>recipe('geometry_bauhaus',320,180,['#ff5540','#ffd14a','#227c97','#202432'],.74)],
 geometry_wallpaper:['Mirror tiling',()=>recipe('geometry_wallpaper',[{x:1,y:0},{x:19,y:11},{x:0,y:20}],'p4m',38,5,'#e96344')],
 geometry_goldenspiral:['Golden spiral',()=>recipe('geometry_goldenspiral',160,90,166,3)],
 ink_guilloche_family:['Guilloché',lace],
 ink_engrave:['Engraving',()=>recipe('ink_engrave',region,.18,1,24,4)],
 ink_hatch:['Crosshatch',()=>recipe('ink_hatch',lens,.76,38,7,1)],
 ink_stipple:['Stipple',()=>recipe('ink_stipple',lens,.8,10)],
 ink_mesh:['Woven mesh',()=>recipe('ink_mesh',region,8,23)],
 ink_scribble:['Automatism',()=>recipe('ink_scribble',region,.85,225)],
 ink_spatter:['Ink spatter',()=>recipe('ink_spatter',region,.68,21)],
 press_woodcut:['Woodcut',()=>recipe('press_woodcut',region,.76,22,22,2)],
 press_screen:['Screen print',()=>recipe('press_screen',region,.8,'#f36251','#42dcda',18)],
 press_riso:['Risograph',()=>recipe('press_riso',[{scene:orbit(),hex:'#ff4955'},{scene:lace(),hex:'#30e9d4'}],5,.22)],
 pigment_charcoal:['Charcoal',()=>recipe('pigment_charcoal',lens,.82,18)],
 pigment_graphite:['Graphite',()=>recipe('pigment_graphite',region,.76,52,6)],
 pigment_wash:['Watercolour',()=>recipe('pigment_wash',lens,.72,8)],
 pigment_drybrush:['Dry brush',()=>recipe('pigment_drybrush',lens,.73,18)],
 pigment_gouache:['Gouache',()=>recipe('pigment_gouache',lens,'#ec643a',.75,3)],
 pixel_halftone:['Halftone',()=>recipe('pixel_halftone',region,.1,1,12,25)],
 pixel_dither:['Ordered dither',()=>recipe('pixel_dither',region,.08,.96,12)],
 pixel_plasma:['Plasma',()=>recipe('pixel_plasma',region,5,12,'#362990','#ff8a3b')],
 pixel_maze:['Bit maze',()=>recipe('pixel_maze',17,12)],
 field_flow:['Flow lines',()=>recipe('field_flow',region,54,22,84)],
 field_dla:['Dendrites',()=>recipe('field_dla',48,380)],
 field_phyllotaxis:['Phyllotaxis',pollen],
 optics_prism:['Prism',()=>recipe('optics_prism',light(),.86)],
 optics_crossstar:['Star flare',()=>recipe('optics_crossstar',light(),.72)],
 optics_bokeh:['Bokeh',()=>recipe('optics_bokeh',light(),.83)],
 vector_project3d:['Axonometric',()=>recipe('vector_project3d',160,90,92,.43,.61,'box','#36bda5')]
}

