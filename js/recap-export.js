import {button,el,field,select} from './utils.js';
import {paintGalaxy} from './recap-art.js';

const PRIVACY=[
  ['title','일기 제목'],['body','일기 본문 일부'],['category','카테고리'],['tags','태그'],
  ['wish','소원 제목 및 내용'],['countdown','D-day 제목'],['dates','개인 기록의 날짜']
];
const n=value=>Number(value).toLocaleString('ko-KR',{maximumFractionDigits:1});

export function exportText(recap,slide,selected,app,format) {
  const period=recap.year+'년'+(recap.month?' '+recap.month+'월':'');
  const stats=recap.stats;
  const notes=[];
  if(format==='slide'){
    if(slide.id==='streak')notes.push('최장 연속 '+n(recap.streak.longest?.days||0)+'일');
    if(slide.id==='volume')notes.push('기록이 있는 달 '+recap.stats.months+'개월');
    if(slide.id==='wishes')notes.push('이루어진 소원 '+recap.achieved.length+'개 · 완료한 D-day '+recap.completed.length+'개');
    if(slide.id==='words')notes.push('평균 '+n(stats.average)+'자 · 가장 긴 이야기 '+n(stats.longestCount)+'자');
    if(slide.id==='compare'&&recap.prior)notes.push('이전 해 대비 일기 '+n(stats.count-recap.prior.count)+'개 · 본문 '+n(stats.words-recap.prior.words)+'자');
  }
  const related=format==='poster'||['representatives','words','habits','groups'].includes(slide.id);
  if(related) {
    for(const {entry} of recap.representatives.slice(0,2)) {
      if(selected.has('title')&&entry.title?.trim())notes.push('일기 · '+entry.title.trim());
      if(selected.has('body')&&entry.content.trim())notes.push(entry.content.trim().replace(/\s+/gu,' ').slice(0,130));
      if(selected.has('category'))notes.push('카테고리 · '+app.categoryName(entry.categoryId));
      if(selected.has('tags')&&entry.tags.length)notes.push('태그 · #'+entry.tags.join(' #'));
      if(selected.has('dates'))notes.push('기록 날짜 · '+entry.date);
    }
  }
  if(format==='poster'||slide.id==='wishes') {
    if(selected.has('wish'))for(const wish of recap.achieved.slice(0,2)){
      notes.push('소원 · '+wish.title);
      if(wish.content?.trim())notes.push(wish.content.trim().replace(/\s+/gu,' ').slice(0,85));
      if(selected.has('dates'))notes.push('달성 날짜 · '+wish.achievedDate);
    }
    if(selected.has('countdown'))for(const item of recap.completed.slice(0,2)){
      notes.push('D-day · '+item.title);
      if(selected.has('dates'))notes.push('완료 날짜 · '+item.completedDate);
    }
  }
  return {period,heading:format==='slide'?slide.title:recap.month?'한 달의 별빛':'한 해의 별빛',
    metrics:[n(stats.count)+'개의 별',n(stats.words)+'자',n(stats.rate)+'% 기록률'],notes};
}

function writeWrapped(ctx,value,x,y,maxWidth,lineHeight,limit) {
  const lines=[];
  let line='';
  const characters=[...String(value)];
  let used=0;
  for(const char of characters) {
    if(line&&ctx.measureText(line+char).width>maxWidth) {
      lines.push(line.trim());
      if(lines.length===limit)break;
      line='';
    }
    line+=char;used++;
  }
  if(lines.length<limit&&line)lines.push(line.trim());
  if(used<characters.length&&lines.length) {
    let last=lines.at(-1);
    while(last&&ctx.measureText(last+'…').width>maxWidth)last=last.slice(0,-1);
    lines[lines.length-1]=last+'…';
  }
  for(const [index,text] of lines.entries())ctx.fillText(text,x,y+index*lineHeight);
  return lines.length*lineHeight;
}

export function drawRecapImage(canvas,recap,text,shape,slide=null,celestial=false) {
  const width=1080,height=shape==='square'?1080:1920;
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d'),size=height===1080?410:740;
  const gradient=ctx.createLinearGradient(0,0,width,height);
  gradient.addColorStop(0,'#080d1b');gradient.addColorStop(0.53,'#171f3b');gradient.addColorStop(1,'#0b1020');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,width,height);
  ctx.strokeStyle='#364668';ctx.lineWidth=2;
  ctx.strokeRect(37,37,width-74,height-74);
  for(let i=0;i<95;i++){
    const x=53+(i*109)%970,y=60+(i*173)%Math.round(height-125);
    ctx.fillStyle=i%5?'#a7b8e855':'#e6d5a8aa';
    ctx.fillRect(x,y,i%5?2:4,i%5?2:4);
  }
  ctx.textAlign='center';
  ctx.fillStyle='#a7b8e8';ctx.font='600 29px system-ui';
  ctx.fillText('별의 기록  ·  '+text.period,540,height===1080?100:145);
  ctx.fillStyle='#fff3d5';ctx.font='750 58px system-ui';
  writeWrapped(ctx,text.heading,540,height===1080?180:259,920,67,2);
  const top=height===1080?220:355;
  if(recap.month)paintGalaxy(ctx,recap.year,recap.month,(width-size)/2,top,size,null,'high');
  else {
    const tile=size/4;
    for(let month=1;month<=12;month++){
      const column=(month-1)%4,row=Math.floor((month-1)/4);
      paintGalaxy(ctx,recap.year,month,(width-size)/2+column*tile,top+row*tile,tile,null,'low');
    }
  }
  if(slide?.id==='streak'&&recap.streak.longest) {
    const count=Math.min(recap.streak.longest.days,10);
    const points=Array.from({length:count},(_,index)=>[390+index*34,top+size*.55+24*Math.sin(index*1.9)]);
    ctx.strokeStyle='#a7b8e8';ctx.lineWidth=2;ctx.beginPath();
    for(const [i,[x,y]] of points.entries())if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);
    ctx.stroke();
    ctx.fillStyle='#fff3d5';
    for(const [x,y] of points){ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();}
  }
  if(slide?.id==='wishes'&&recap.achieved.length) {
    ctx.strokeStyle='#f4d59a';ctx.lineWidth=4;ctx.beginPath();
    ctx.moveTo(366,top+size*.65);ctx.quadraticCurveTo(495,top+size*.62,687,top+size*.31);ctx.stroke();
    ctx.fillStyle='#fff3d5';ctx.beginPath();ctx.arc(687,top+size*.31,7,0,Math.PI*2);ctx.fill();
  }
  if(celestial) {
    const y=top+size*.23;
    if(recap.completed.length){
      ctx.strokeStyle='#f0ce90';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(190,y,37,13,-.42,0,2*Math.PI);ctx.stroke();
      ctx.fillStyle='#ffd580';ctx.beginPath();ctx.arc(211,y-13,9,0,2*Math.PI);ctx.fill();
    }
    if(recap.achieved.length){
      ctx.strokeStyle='#ffd580';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(845,y+25);ctx.quadraticCurveTo(899,y+15,929,y-22);ctx.stroke();
      ctx.fillStyle='#fff3d5';ctx.beginPath();ctx.arc(929,y-22,7,0,2*Math.PI);ctx.fill();
    }
  }
  const metricY=top+(recap.month?size:size*0.75)+(height===1080?14:46);
  ctx.font='700 37px system-ui';
  ctx.fillStyle='#e6d5a8';
  text.metrics.forEach((metric,index)=>ctx.fillText(metric,254+index*286,metricY));
  ctx.strokeStyle='#5168a4';ctx.beginPath();ctx.moveTo(130,metricY+37);ctx.lineTo(950,metricY+37);ctx.stroke();
  ctx.fillStyle='#e8ecf5';ctx.font='500 28px system-ui';
  const fallback=slide?.id==='streak'?'날짜마다 이어진 별빛':'기억의 우주';
  let y=metricY+91;
  const available=height-110;
  const lines=text.notes.length?text.notes:[fallback];
  for(const line of lines) {
    if(y>available-38)break;
    y+=writeWrapped(ctx,line,540,y,847,38,Math.min(2,Math.floor((available-y)/38)))+10;
  }
  ctx.fillStyle='#a7b8e8';ctx.font='600 23px system-ui';ctx.fillText('STAR DIARY   /   MEMORY UNIVERSE',540,height-64);
}

function toPng(canvas) {
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('PNG를 생성하지 못했어요.')),'image/png'));
}

export async function openRecapExport(app,recap,slide) {
  const canvas=el('canvas',{class:'recap-png-preview','aria-label':'내보낼 회고 PNG 미리보기'});
  const format=select([['poster',recap.month?'월간 요약 포스터':'연간 요약 포스터'],['slide','현재 슬라이드']],
    'poster',draw,{id:'recap-export-format'});
  const shape=select([['portrait','세로형 1080 × 1920'],['square','정사각형 1080 × 1080']],'portrait',draw,{id:'recap-image-shape'});
  const celestial=el('input',{type:'checkbox',onchange:draw});
  const disclosure=el('p',{class:'muted','aria-live':'polite'});
  const error=el('p',{class:'error',role:'alert'});
  const selected=new Set();
  const choices=PRIVACY.map(([key,label])=>{
    const box=el('input',{type:'checkbox','data-export-private':key,onchange:event=>{
      if(event.currentTarget.checked)selected.add(key);
      else selected.delete(key);
      draw();
    }});
    return el('label',{class:'orbit-check'},box,el('span',{},label));
  });
  function draw() {
    const text=exportText(recap,slide,selected,app,format.value);
    drawRecapImage(canvas,recap,text,shape.value,format.value==='slide'?slide:null,celestial.checked);
    disclosure.textContent=selected.size?'선택한 개인정보 · '+PRIVACY.filter(([key])=>selected.has(key)).map(([,label])=>label).join(', '):
      '기본 이미지에는 일기·소원·D-day의 개인 내용이 들어가지 않아요.';
  }
  const filename=()=> 'star-diary-'+recap.year+(recap.month?'-'+String(recap.month).padStart(2,'0'):'')+'-'+format.value+'.png';
  const share=navigator.share&&navigator.canShare?button('PNG 공유',async()=>{
    try {
      const file=new File([await toPng(canvas)],filename(),{type:'image/png'});
      if(!navigator.canShare({files:[file]})){
        error.textContent='이 환경에서는 파일 공유를 지원하지 않아요. PNG 저장을 이용해 주세요.';
        return;
      }
      await navigator.share({files:[file]});
    } catch(failure) {if(failure.name!=='AbortError')error.textContent='공유를 완료하지 못했어요. PNG 저장을 이용해 주세요.';}
  }):null;
  draw();
  await app.prompt('회고 이미지 미리보기',[
    el('div',{class:'grid'},field('내보내기 형식',format),field('이미지 크기',shape)),
    canvas,disclosure,field('완료한 목표와 달성한 소원의 천체 장식',celestial),
    el('details',{class:'recap-privacy'},el('summary',{},'이미지에 포함할 개인정보'),el('div',{class:'grid'},choices)),
    share,error
  ],'PNG 저장',async()=>{
    try {
      const url=URL.createObjectURL(await toPng(canvas));
      const link=el('a',{href:url,download:filename()});
      document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30_000);
      return true;
    } catch (failure) {error.textContent=failure.message||'이미지를 저장하지 못했어요.';return false;}
  });
  canvas.width=canvas.height=0;
}
