import {galaxyArt,galaxyDates,MOOD_COLORS} from './galaxy.js';

export function paintGalaxy(ctx,year,month,x,y,size,entries,quality='low') {
  ctx.drawImage(galaxyArt(year,month,quality),x,y,size,size);
  if(!entries)return;
  const dates=new Map(entries.map(entry=>[entry.date,entry]));
  for(const {date,x:sx,y:sy} of galaxyDates(year,month)) {
    const entry=dates.get(date);
    if(!entry)continue;
    const color=MOOD_COLORS[entry.mood]||MOOD_COLORS.none;
    const px=x+sx*size,py=y+sy*size,r=Math.max(2,size/76);
    ctx.save();
    ctx.fillStyle=color;ctx.shadowColor=color;ctx.shadowBlur=r*1.8;
    ctx.beginPath();
    ctx.moveTo(px,py-r*1.75);ctx.lineTo(px+r,py);ctx.lineTo(px,py+r*1.75);ctx.lineTo(px-r,py);
    ctx.closePath();ctx.fill();ctx.restore();
  }
}
export function galaxyFigure(year,month,entries,mini=false) {
  const canvas=document.createElement('canvas');
  const size=mini?145:460;
  canvas.width=canvas.height=size;
  canvas.setAttribute('class',mini?'recap-galaxy-thumb':'recap-galaxy-figure');
  canvas.setAttribute('aria-hidden','true');
  paintGalaxy(canvas.getContext('2d'),year,month,0,0,size,entries,mini?'mini':'high');
  return canvas;
}
