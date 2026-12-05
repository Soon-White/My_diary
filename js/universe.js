import {button,dateFromKey,dateObject,el,formatDate,localDate,monthLength,MOODS,select} from './utils.js';
import {galaxyArt,galaxyDates,galaxyModel,monthKey,MOOD_COLORS,starState} from './galaxy.js';
import {moonButton} from './moon.js';
import {renderOrbitWidgets} from './orbit.js';
import {entryCard} from './records.js';

const clamp=(value,min,max)=>Math.max(min,Math.min(value,max));
const countText=count=>count.toLocaleString('ko-KR');

export function moveMonth(app,offset) {
  const {year,month,selected}=app.calendar;
  const next=dateObject(year,month+offset,1);
  if(next.getFullYear()<1||next.getFullYear()>9999) return;
  next.setDate(Math.min(Number(selected.slice(-2)),monthLength(next.getFullYear(),next.getMonth()+1)));
  app.setCalendar(localDate(next));
  app.updateRoute();
  app.render();
}

function monthControls(app) {
  const {year,month}=app.calendar;
  const move=offset=>{
    moveMonth(app,offset);
    app.main.querySelector(offset<0?'#galaxy-prev':'#galaxy-next')?.focus();
  };
  return el('div',{class:'row between galaxy-heading'},
    button('‹',()=>move(-1),{id:'galaxy-prev','aria-label':'이전 은하',disabled:year===1&&month===1}),
    el('h1',{'aria-live':'polite'},year+'년 '+month+'월의 은하'),
    button('›',()=>move(1),{id:'galaxy-next','aria-label':'다음 은하',disabled:year===9999&&month===12}));
}
function stats(app,entries) {
  const {year,month}=app.calendar;
  return el('div',{class:'universe-stats'},
    el('p',{},'이번 달의 별 ',el('strong',{id:'galaxy-month-count'},entries.size+' / '+monthLength(year,month))),
    el('p',{},'나의 우주 ',el('strong',{id:'universe-total-count'},countText(app.data.entries.length)+'개의 별')));
}
function monthEntries(app) {
  const key=monthKey(app.calendar.year,app.calendar.month);
  return new Map(app.data.entries.filter(entry=>entry.date.startsWith(key)).map(entry=>[entry.date,entry]));
}

function createScene(app,entries,detailed,onPick) {
  const {year,month,selected}=app.calendar;
  const stars=galaxyDates(year,month);
  const today=localDate();
  const canvas=el('canvas',{class:'galaxy-canvas '+(detailed?'interactive':''),
    'aria-label':detailed?'날짜별 별이 있는 은하. 아래 날짜 선택으로도 탐색할 수 있어요.':null,
    'aria-hidden':detailed?null:'true'});
  const ctx=canvas.getContext('2d');
  const later=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const animated=app.prefs.galaxyMotion&&!later;
  const activeDate=stars.some(star=>app.starEffects.has(star.date));
  let width=0,height=0,zoom=1,panX=0,panY=0,frame=0,start,selection=selected;
  let visible=false,dragged=false;
  const pointers=new Map();

  function project(star) {
    const size=Math.min(width,height)*zoom;
    return {x:width/2+panX+(star.x-0.5)*size,y:height/2+panY+(star.y-0.5)*size};
  }
  function schedule() { if(visible&&!frame) frame=requestAnimationFrame(draw); }
  function draw(now) {
    frame=0;
    if(!canvas.isConnected||!visible||!ctx) return;
    width=canvas.clientWidth;
    height=canvas.clientHeight;
    if(!width||!height) return;
    const quality=app.prefs.galaxyQuality==='auto'?(Math.min(width,height)>=430?'high':'low'):app.prefs.galaxyQuality;
    const dpr=Math.min(devicePixelRatio||1,quality==='high'?2:1.5);
    const w=Math.round(width*dpr),h=Math.round(height*dpr);
    if(canvas.width!==w) canvas.width=w;
    if(canvas.height!==h) canvas.height=h;
    ctx.setTransform(w/width,0,0,h/height,0,0);
    ctx.clearRect(0,0,width,height);
    const size=Math.min(width,height)*zoom;
    const center=project({x:0.5,y:0.5});
    const image=galaxyArt(year,month,quality);
    ctx.drawImage(image,center.x-size/2,center.y-size/2,size,size);
    if(start===undefined) start=now;
    const elapsed=animated&&activeDate ? Math.min(1,(now-start)/760) : 1;
    for(const star of stars) {
      const state=starState(entries.get(star.date),star.date,today);
      const {x,y}=project(star);
      if(x<-24||x>width+24||y<-24||y>height+24) continue;
      const effect=app.starEffects.get(star.date);
      const writing=effect==='add'&&elapsed<1;
      const erased=typeof effect==='object'&&elapsed<1;
      const bright=state.written||erased;
      const size=bright?(detailed?4:3.3):2;
      ctx.globalAlpha=writing?0.22+elapsed*0.78:erased?1-elapsed:bright?1:state.future?0.3:0.61;
      ctx.fillStyle=erased?effect.color:bright?state.color:'#9fb3da';
      if(app.prefs.galaxyGlow&&bright) {
        ctx.shadowColor=ctx.fillStyle;
        ctx.shadowBlur=6+(writing?10*Math.sin(Math.PI*elapsed):0);
      }
      ctx.beginPath();
      if(bright) {
        ctx.moveTo(x,y-size*1.45);
        ctx.quadraticCurveTo(x+1,y-1,x+size,y);
        ctx.quadraticCurveTo(x+1,y+1,x,y+size*1.45);
        ctx.quadraticCurveTo(x-1,y+1,x-size,y);
        ctx.quadraticCurveTo(x-1,y-1,x,y-size*1.45);
        ctx.fill();
      } else {
        ctx.arc(x,y,size,0,Math.PI*2);
        ctx.strokeStyle=ctx.fillStyle;
        ctx.stroke();
      }
      ctx.shadowBlur=0;
      ctx.globalAlpha=1;
      if(state.today||detailed&&star.date===selection) {
        ctx.beginPath();
        ctx.arc(x,y,state.today?9:7,0,Math.PI*2);
        ctx.strokeStyle=state.today?'#E6D5A8':'#A7B8E8';
        ctx.stroke();
      }
      if(detailed) {
        ctx.font='600 10px system-ui,sans-serif';
        ctx.textAlign='center';
        ctx.lineWidth=2.6;
        ctx.strokeStyle='#080d1b';
        ctx.fillStyle=state.future&&!bright?'#a3adbf':'#e8ecf5';
        ctx.strokeText(star.day,x,y+15);
        ctx.fillText(star.day,x,y+15);
        ctx.lineWidth=1;
      }
    }
    if(elapsed<1) schedule();
    else if(activeDate) for(const star of stars) app.starEffects.delete(star.date);
  }

  const resize=new ResizeObserver(schedule);
  const intersection=new IntersectionObserver(([item])=>{
    visible=item.isIntersecting;
    if(visible) schedule();
    else if(frame) { cancelAnimationFrame(frame); frame=0; }
  });
  resize.observe(canvas);
  intersection.observe(canvas);
  const cleanup=()=>{resize.disconnect();intersection.disconnect();if(frame)cancelAnimationFrame(frame);};
  app.sceneCleanups.push(cleanup);
  function limitPan() {
    panX=clamp(panX,-width*zoom/2,width*zoom/2);
    panY=clamp(panY,-height*zoom/2,height*zoom/2);
  }
  function zoomAt(next,x=width/2,y=height/2) {
    const ratio=clamp(next,1,4)/zoom;
    panX=x-width/2+(panX+width/2-x)*ratio;
    panY=y-height/2+(panY+height/2-y)*ratio;
    zoom*=ratio;
    limitPan();
    canvas.dataset.zoom=zoom.toFixed(2);
    schedule();
  }
  const position=event=>{
    const rect=canvas.getBoundingClientRect();
    return {x:(event.clientX-rect.left)*width/rect.width,y:(event.clientY-rect.top)*height/rect.height};
  };
  const pair=()=>{
    const [a,b]=pointers.values();
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,distance:Math.hypot(a.x-b.x,a.y-b.y)};
  };
  if(detailed) {
    canvas.dataset.zoom='1.00';
    canvas.addEventListener('pointerdown',event=>{
      if(event.button!==0||pointers.size>=2) return;
      const p=position(event);
      if(!pointers.size) dragged=false;
      else dragged=true;
      pointers.set(event.pointerId,{...p,startX:p.x,startY:p.y});
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove',event=>{
      const old=pointers.get(event.pointerId);
      if(!old) return;
      const next=position(event);
      if(pointers.size===2) {
        const before=pair();
        pointers.set(event.pointerId,{...old,...next});
        const after=pair();
        if(before.distance>3) zoomAt(zoom*after.distance/before.distance,before.x,before.y);
        panX+=after.x-before.x;
        panY+=after.y-before.y;
      } else {
        if(Math.hypot(next.x-old.startX,next.y-old.startY)>7) dragged=true;
        if(dragged) {panX+=next.x-old.x;panY+=next.y-old.y;}
        pointers.set(event.pointerId,{...old,...next});
      }
      limitPan();
      schedule();
    });
    const finish=(event,canceled)=>{
      if(!pointers.delete(event.pointerId)||pointers.size||dragged||canceled) return;
      const tap=position(event);
      let closest, distance=22;
      for(const star of stars) {
        const p=project(star);
        const gap=Math.min(Math.hypot(p.x-tap.x,p.y-tap.y),Math.hypot(p.x-tap.x,p.y+11-tap.y));
        if(gap<=distance) {closest=star;distance=gap;}
      }
      if(closest) onPick(closest.date);
    };
    canvas.addEventListener('pointerup',event=>finish(event,false));
    canvas.addEventListener('pointercancel',event=>finish(event,true));
    canvas.addEventListener('lostpointercapture',event=>finish(event,true));
  }
  return {canvas,zoomBy:factor=>zoomAt(zoom*factor),reset(){
    zoom=1;panX=panY=0;canvas.dataset.zoom='1.00';schedule();
  },focusDate(date,center=false){
    selection=date;
    const found=stars.find(star=>star.date===date);
    if(center&&found&&zoom>1) {
      const p=project(found);
      panX+=width/2-p.x;panY+=height/2-p.y;
      limitPan();
    }
    schedule();
  }};
}

function legend(app) {
  if(!app.prefs.galaxyLegend) return null;
  return el('details',{class:'panel galaxy-legend'},el('summary',{},'별 색상 안내'),
    el('div',{class:'chips'},[...MOODS.map(([id,,,name])=>[id,name]),['none','기분 미선택']].map(([id,name])=>
      el('span',{class:'chip','data-mood-color':id},'✦ '+name))));
}

export function renderGalaxyHome(app) {
  const entries=monthEntries(app);
  const now=new Date();
  const scene=createScene(app,entries,false);
  return el('section',{class:'panel galaxy-panel stack'},
    monthControls(app),
    el('div',{class:'row galaxy-navigation'},
      button('현재 달',()=>{app.setCalendar(localDate());app.updateRoute();app.render();}),
      button('연간 우주',()=>app.openUniverse('year'))),
    button([scene.canvas,el('span',{class:'galaxy-enter'},'은하 탐색 ↗')],()=>app.openUniverse('galaxy'),
      {class:'galaxy-surface galaxy-preview','aria-label':'은하 탐색'}),
    stats(app,entries),
    renderOrbitWidgets(app),
    moonButton(app,localDate(now),'오늘의 달',now));
}
export function renderGalaxyDetail(app) {
  const entries=monthEntries(app);
  const {year,month}=app.calendar;
  const model=galaxyModel(year,month);
  const detail=el('section',{class:'panel stack galaxy-selection','aria-live':'polite'});
  const scene=createScene(app,entries,true,date=>pick(date));
  const picker=select(galaxyDates(year,month).map(({date,day})=>[
    date,day+'일'+(entries.has(date)?' · 일기 있음':'')+(date>localDate()?' · 미래':'')
  ]),app.calendar.selected,date=>pick(date,true),{id:'galaxy-date'});
  function pick(date,center=false) {
    app.calendar.selected=date;
    app.updateRoute();
    picker.value=date;
    scene.focusDate(date,center);
    const entry=entries.get(date);
    detail.replaceChildren(el('h2',{},formatDate(date)),moonButton(app,date),
      entry ? entryCard(app,entry) : el('p',{class:'muted'},'아직 빛나지 않는 별이에요.'),
      button(entry?'일기 열기':'일기 작성',()=>app.openEditor(date),{class:'primary'}));
  }
  pick(app.calendar.selected);
  const today=localDate();
  return el('div',{class:'stack galaxy-detail'},
    el('section',{class:'panel galaxy-panel stack'},
      el('div',{class:'row between'},button('돌아가기',()=>app.back()),el('small',{},model.form)),
      monthControls(app),
      el('div',{class:'galaxy-surface'},scene.canvas),
      el('div',{class:'row galaxy-navigation'},
        button('＋',()=>scene.zoomBy(1.35),{'aria-label':'확대'}),
        button('−',()=>scene.zoomBy(1/1.35),{'aria-label':'축소'}),
        button('기본 시점',()=>scene.reset()),
        button('오늘의 별',()=>{
          if(!today.startsWith(monthKey(year,month))) {
            app.setCalendar(today);app.updateRoute();app.render();
          } else pick(today,true);
        })),
      el('label',{},'날짜 선택',picker),stats(app,entries)),
    detail,legend(app));
}
export function renderYear(app) {
  const year=app.universeYear;
  const today=localDate();
  const yearPrefix=String(year).padStart(4,'0');
  const counts=new Array(12).fill(0);
  for(const {date} of app.data.entries) if(date.startsWith(yearPrefix+'-')) counts[Number(date.slice(5,7))-1]++;
  const chooseYear=year=>{
    app.universeYear=year;
    app.updateRoute();
    app.render();
  };
  const months=counts.map((count,index)=>{
    const month=index+1;
    const key=monthKey(year,month);
    const preview=el('canvas',{width:120,height:91,'aria-hidden':'true'});
    preview.getContext('2d')?.drawImage(galaxyArt(year,month,'mini'),14,-1,92,92);
    return button([el('strong',{},month+'월'),preview,el('small',{},count+' / '+monthLength(year,month)),
      key>today.slice(0,7)?el('small',{class:'future-month'},'미래'):null],
    ()=>{app.yearScroll=window.scrollY;app.openUniverse('galaxy',localDate(dateObject(year,month,1)));},
    {class:'universe-month '+(count?'has-diary':'empty-month'),'aria-current':key===today.slice(0,7)?'date':null});
  });
  return el('section',{class:'stack annual-universe'},
    el('div',{class:'row between'},button('돌아가기',()=>app.back()),button('현재 연도',()=>chooseYear(dateFromKey(today).getFullYear()))),
    el('div',{class:'row between galaxy-heading'},
      button('‹',()=>chooseYear(year-1),{'aria-label':'이전 연도',disabled:year===1}),
      el('h1',{},year+'년의 우주'),button('›',()=>chooseYear(year+1),{'aria-label':'다음 연도',disabled:year===9999})),
    el('p',{class:'muted'},'일기 '+countText(counts.reduce((sum,n)=>sum+n,0))+'개 · 기록한 달 '+counts.filter(Boolean).length+'개월'),
    el('div',{class:'universe-grid'},months));
}
