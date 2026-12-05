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

function radial(ctx,x,y,rx,ry,stops,angle=0) {
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  ctx.scale(rx,ry);
  const gradient=ctx.createRadialGradient(0,0,0,0,0,1);
  for(const [offset,color] of stops) gradient.addColorStop(offset,color);
  ctx.fillStyle=gradient;
  ctx.fillRect(-1,-1,2,2);
  ctx.restore();
}
function drawArt(model,quality) {
  const size={mini:150,low:380,high:680}[quality];
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  const c=canvas.getContext('2d');
  const rng=randomFrom(model.seed);
  c.scale(size,size);
  for(let i=0;i<(quality==='mini'?55:135);i++) {
    c.fillStyle='rgba(181,202,246,'+(0.1+rng()*0.48)+')';
    const radius=(0.23+rng()*0.48)/size;
    c.beginPath();
    c.arc(rng(),rng(),radius,0,TAU);
    c.fill();
  }
  radial(c,0.5,0.5,0.45,0.29,[[0,'#3c4a796e'],[1,'#31447700']],model.angle);
  const sampleCount={mini:25,low:68,high:112}[quality];
  const particles={mini:280,low:1750,high:4200}[quality];
  const arms=model.kind===3?1:model.arms;
  for (let arm=0;arm<arms;arm++) {
    for (let i=0;i<sampleCount;i++) {
      const t=i/sampleCount;
      const r=model.kind===3?0.37:0.05+0.4*t;
      const p=point(model,r,model.kind===3?t*TAU:orbit(model,arm,r));
      const hue=model.hue+19*Math.sin(t*5+arm);
      const strength=(quality==='mini'?0.21:0.13)*(1-t*0.46);
      radial(c,p.x,p.y,0.047+0.021*t,0.027+0.024*t,
        [[0,'hsla('+hue+',68%,65%,'+strength+')'],[1,'hsla('+hue+',75%,50%,0)']],model.angle);
    }
  }
  if(model.kind===1) radial(c,0.5,0.5,0.17,0.043,[[0,'#fff3d5a0'],[0.45,'#e6be8d74'],[1,'#e6be8d00']],model.angle+0.35);
  for(let i=0;i<particles;i++) {
    const t=rng(), arm=Math.floor(rng()*arms);
    const r=model.kind===3?0.37+(rng()+rng()-1)*0.098:0.033+0.42*t;
    const scatter=(rng()+rng()+rng()-1.5)*(0.32+0.45*t);
    const p=point(model,r,model.kind===3?t*TAU:orbit(model,arm,r)+scatter);
    const hue=model.hue+24*Math.sin(t*8);
    const alpha=0.04+rng()*0.37;
    c.fillStyle=t<0.16&&model.kind!==3?'rgba(255,227,185,'+alpha+')':'hsla('+hue+',76%,74%,'+alpha+')';
    const radius=(0.28+rng()*0.85)/size;
    c.fillRect(p.x,p.y,radius*1.4,radius);
  }
  radial(c,0.5,0.5,0.16,0.12,
    [[0,'#fff3d5'],[0.11,'#fff3d5e6'],[0.25,'#f4c69096'],[0.48,'#c79c8663'],[1,'#ae86ae00']],model.angle);
  radial(c,0.5,0.5,0.028,0.019,[[0,'#fffdf4'],[1,'#fff3d500']],model.angle);
  return canvas;
}
export function galaxyArt(year,month,quality) {
  const key=[year,month,quality].join('/');
  let cached=art.get(key);
  if(cached) art.delete(key);
  else cached=drawArt(galaxyModel(year,month),quality);
  art.set(key,cached);
  if(art.size>30) art.delete(art.keys().next().value);
  return cached;
}
