import {localDate,monthLength,pad} from './utils.js';

export const MOOD_COLORS = Object.freeze({full:'#FFD580',waxing:'#8FE3B0',half:'#E8ECF5',crescent:'#8DA9FF',new:'#BA91E8',none:'#929DB5'});
const TAU = Math.PI*2;
const CENTER = 0.5;
const art = new Map();
const forms = ['일반 나선형','막대나선형','기울어진 나선형','고리형'];
export const monthKey = (year,month) => String(year).padStart(4,'0')+'-'+pad(month);

function randomFrom(seed) {
  return () => {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
}
export function galaxyModel(year,month) {
  const seed = Math.imul(year*12+month,0x9e3779b1)>>>0;
  const rng = randomFrom(seed);
  const kind = (year+month)%4;
  return {seed,kind,form:forms[kind],angle:(rng()-0.5)*0.85,arms:kind===1?2:2+Math.floor(rng()*2),
    twist:3.7+rng()*2,flatten:kind===2?0.48:0.85+rng()*0.09,hue:224+rng()*40};
}
function point(model,r,angle) {
  const x=r*Math.cos(angle), y=model.flatten*r*Math.sin(angle);
  return {x:CENTER+x*Math.cos(model.angle)-y*Math.sin(model.angle),
    y:CENTER+x*Math.sin(model.angle)+y*Math.cos(model.angle)};
}
function orbit(model,arm,r) {
  return arm*TAU/model.arms+model.twist*r*2;
}
export function galaxyDates(year,month) {
  const model = galaxyModel(year,month);
  const rng = randomFrom(model.seed^0xb701f892);
  const prefix = monthKey(year,month);
  const positions = [];
  for (let day=1;day<=monthLength(year,month);day++) {
    let best, spacing=-1;
    for (let candidate=0;candidate<52;candidate++) {
      const r=model.kind===3?0.32+rng()*0.115:0.15+rng()*0.305;
      const angle=model.kind===3?rng()*TAU:orbit(model,Math.floor(rng()*model.arms),r)+(rng()-0.5)*1.16;
      const next=point(model,r,angle);
      const distance=positions.reduce((min,p)=>Math.min(min,(next.x-p.x)**2+(next.y-p.y)**2),1);
      if (distance>spacing) { spacing=distance; best=next; }
    }
    positions.push({...best,day,date:prefix+'-'+pad(day)});
  }
  // Traverse the arms clockwise so nearby dates can be found while panning.
  const ordered=[...positions].sort((a,b)=>Math.atan2(a.y-CENTER,a.x-CENTER)-Math.atan2(b.y-CENTER,b.x-CENTER));
  return positions.map(({day,date},index)=>({day,date,x:ordered[index].x,y:ordered[index].y}));
}
export function starState(entry,date,today=localDate()) {
  return {written:!!entry,future:date>today,today:date===today,color:MOOD_COLORS[entry?.mood]||MOOD_COLORS.none};
}

export const GALAXY_QUALITY=Object.freeze({
  mini:{size:165,texture:112,particles:390,stars:36},
  low:{size:374,texture:235,particles:820,stars:108},
  medium:{size:528,texture:326,particles:2180,stars:165},
  high:{size:720,texture:425,particles:5750,stars:244}
});

function noiseField(random) {
  const size=64;
  const values=Float32Array.from({length:size*size},random);
  return (x,y,frequency)=>{
    const sx=x*frequency+20,sy=y*frequency+20;
    const ix=Math.floor(sx),iy=Math.floor(sy);
    let fx=sx-ix,fy=sy-iy;
    fx*=fx*(3-2*fx);fy*=fy*(3-2*fy);
    const at=(a,b)=>values[(a&63)+(b&63)*size];
    const upper=at(ix,iy)+(at(ix+1,iy)-at(ix,iy))*fx;
    const lower=at(ix,iy+1)+(at(ix+1,iy+1)-at(ix,iy+1))*fx;
    return upper+(lower-upper)*fy;
  };
}
const layer=Math.exp;
const limit=(x,min,max)=>Math.max(min,Math.min(max,x));

function paintNebula(ctx,model,profile,options,field) {
  const side=profile.texture;
  const texture=typeof OffscreenCanvas==='function'?new OffscreenCanvas(side,side):document.createElement('canvas');
  texture.width=texture.height=side;
  const tc=texture.getContext('2d');
  const cloud=tc.createImageData(side,side);
  const pixels=cloud.data;
  const ca=Math.cos(model.angle),sa=Math.sin(model.angle);
  const phaseOrigin=(model.seed%318)/100;
  const twist=1.54+model.twist*.13;
  const flatten=model.kind===2?.42:model.flatten;
  const glow={soft:.72,normal:1,strong:1.22}[options.glow]??1;
  for(let y=0,i=0;y<side;y++)for(let x=0;x<side;x++,i+=4) {
    const u=(x+.5)/side-.5,v=(y+.5)/side-.5;
    const a=u*ca+v*sa,b=-u*sa+v*ca;
    const z=b/flatten;
    const r=Math.sqrt(a*a+z*z);
    if(r>.62)continue;
    const coarse=field(a,z,9),detail=field(a+.71,z-.2,27),grain=field(a-.35,z+.37,70);
    const turbulent=coarse*.54+detail*.31+grain*.15;
    const angle=Math.atan2(z,a);
    const coil=phaseOrigin+twist*Math.log(1+r*10);
    const warp=(coarse-.5)*1.05+(detail-.5)*.27;
    const phase=(angle-coil+warp)*model.arms;
    const width=.49+.22*detail+.62*r;
    const arms=layer(-Math.pow((1-Math.cos(phase))/width,1.6)*2.9);
    const lane=layer(-Math.pow((1-Math.cos(phase+.70+(detail-.5)*.42))/.22,1.3)*2.2);
    const rim=limit((.50-r)/.105,0,1)*limit((r-.054)/.13,0,1);
    const asym=.62+.38*Math.sin(angle*1.03+phaseOrigin+.8);
    let structure=arms*rim*layer(-r*1.65)*(1.0+asym)*(1-lane*(.24+grain*.55));
    if(model.kind===1) {
      const turn=model.angle*.6+.47;
      const major=a*Math.cos(turn)+z*Math.sin(turn),minor=-a*Math.sin(turn)+z*Math.cos(turn);
      structure+=layer(-Math.pow(major/.158,4)-Math.pow(minor/(.025+.023*coarse),2))*.54*(.50+detail);
    } else if(model.kind===2) {
      const disc=layer(-r*6.3)*layer(-b*b/(.012+Math.abs(a)*.037)**2);
      const midline=layer(-Math.pow((b-.005*Math.sin(a*29)-.008)/(.006+.006*coarse),2));
      structure=(structure*.64+disc*.75)*(1-midline*.72);
    } else if(model.kind===3) {
      const radius=.351+.023*Math.cos(angle*2+.5)+.012*Math.sin(angle*3+phaseOrigin);
      structure=layer(-Math.pow((r-radius+(coarse-.5)*.058)/(.017+detail*.037),2))*(.59+detail*.69);
      structure+=layer(-Math.pow((r-.414)/.039,2))*.15*(.6+coarse);
    }
    const falloff=limit((.59-r)/.24,0,1);
    const halo=layer(-r*r*15)*(.43+turbulent*1.1) *falloff *(options.nebula===false?.08:.46);
    const cloudLight=structure*(.44+turbulent*1.02)+halo;
    const core=Math.sqrt((a+.007)**2+(z*1.8-.01)**2);
    const bulge=layer(-core*14.5)*(.55+detail*.64);
    const nucleus=layer(-core*core/0.00084)*.91;
    const dust=(1-layer(-Math.pow((b-.009+.006*Math.sin(a*45))/.012,2))*(model.kind===2?.58:.25)*detail);
    const warm=(bulge*.59+nucleus)*dust*glow;
    const light=cloudLight+warm;
    const fade=falloff*limit(light*2.45,0,.99);
    if(fade<.003)continue;
    const warmth=warm/(light+.001);
    const tinted=limit((coarse-.23)*1.13+.16*(model.hue-224)/40,0,1);
    const burst=limit((structure*(.52+turbulent)-.44)*1.29,0,1);
    const red=89+58*tinted+81*burst,green=119-14*tinted+81*burst,blue=187+27*tinted+45*burst;
    pixels[i]=red+(255-red)*warmth;
    pixels[i+1]=green+(222-green)*warmth;
    pixels[i+2]=blue+(183-blue)*warmth;
    pixels[i+3]=fade*255;
  }
  tc.putImageData(cloud,0,0);
  ctx.drawImage(texture,0,0,1,1);
}
function drawArt(model,quality,{backgroundStars=true,nebula=true,glow='normal'}={}) {
  const profile=GALAXY_QUALITY[quality]||GALAXY_QUALITY.medium;
  const {size,particles,stars}=profile;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d');
  ctx.scale(size,size);
  const field=noiseField(randomFrom(model.seed^0x85a6729b));
  const random=randomFrom(model.seed^0xbc1b5e5d);
  if(backgroundStars) for(let i=0;i<stars;i++) {
    const x=random(),y=random(),r=(.19+random()**4*1.34)/size;
    ctx.fillStyle='rgba(172,190,231,'+(.08+random()*.52)+')';
    ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();
    if(r*size>1.09) {
      ctx.fillStyle='#a7b8e820';ctx.fillRect(x-r*2.7,y-r*.25,r*5.4,r*.5);
    }
  }
  paintNebula(ctx,model,profile,{nebula,glow},field);
  const angularOffset=(model.seed%318)/100;
  const twist=1.54+model.twist*.13;
  for(let i=0;i<particles;i++) {
    const center=i%11===0;
    const ring=model.kind===3&&!center;
    const r=center?random()**1.86*.155:ring?.35+(random()+random()-1)*.102:.021+random()**.71*.45;
    const arm=Math.floor(random()*model.arms);
    const spread=(random()+random()+random()-1.5)*(.33+r*.83);
    const angle=center||ring?random()*TAU:angularOffset+arm*TAU/model.arms+twist*Math.log(1+r*10)+spread;
    const p=point(model,r,angle);
    const clump=field(p.x,p.y,21);
    if(!center&&random()>.52+clump*.65)continue;
    const intensity=.035+(random()**2)*(.26+clump*.29);
    const scale=(.22+random()**3.8*(center?1.44:1.05))/size;
    ctx.fillStyle=center?'rgba(255,226,178,'+intensity+')':
      clump>.58?'rgba(218,194,254,'+intensity+')':'rgba(175,211,255,'+intensity+')';
    ctx.fillRect(p.x,p.y,scale,scale*(model.kind===2?.72:1));
  }
  return canvas;
}

let cacheBytes=0;
const ART_BUDGET=12*1024*1024;
export function galaxyArt(year,month,quality,options={}) {
  const {backgroundStars=true,nebula=true,glow='normal'}=options;
  const key=[year,month,quality,backgroundStars,nebula,glow].join('/');
  let cached=art.get(key);
  if(cached)art.delete(key);
  else {
    cached=drawArt(galaxyModel(year,month),quality,{backgroundStars,nebula,glow});
    cacheBytes+=cached.width*cached.height*4;
  }
  art.set(key,cached);
  while(cacheBytes>ART_BUDGET&&art.size>1) {
    const oldest=art.keys().next().value,canvas=art.get(oldest);
    cacheBytes-=canvas.width*canvas.height*4;
    art.delete(oldest);
  }
  return cached;
}
export function galaxyCacheUsage() {return {items:art.size,bytes:cacheBytes};}
export function clearGalaxyCache() {art.clear();cacheBytes=0;}
