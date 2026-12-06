import {motionSeed,startUniverseMotion} from './living-universe.js';
import {celestialLayer,celestialList,celestialSettings,monthObjects} from './celestial.js';
import {button,dateFromKey,dateObject,el,formatDate,localDate,monthLength,MOODS,select} from './utils.js';
import {galaxyArt,galaxyDates,galaxyModel,monthKey,MOOD_COLORS,starState} from './galaxy.js';
import {moonButton} from './moon.js';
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
  const stars=app.prefs.celestialHidden.includes('stars')?[]:galaxyDates(year,month);
  const today=localDate();
  const canvas=el('canvas',{class:'galaxy-canvas '+(detailed?'interactive':''),
    'aria-label':detailed?'날짜별 별이 있는 은하. 아래 날짜 선택으로도 탐색할 수 있어요.':null,
    'aria-hidden':detailed?null:'true'});
  const ctx=canvas.getContext('2d');
  const art=el('canvas',{class:'galaxy-static','aria-hidden':'true'});
  const artContext=art.getContext('2d');
  const sparkle=el('div',{class:'galaxy-sparkles','aria-hidden':'true'});
  const starsToTwinkle=stars.filter(star=>entries.has(star.date)).map(star=>{
    const dot=el('i',{'data-date':star.date});
    dot.style.setProperty('--star-tone',starState(entries.get(star.date),star.date,today).color);
    dot.style.setProperty('--star-period',(4+4*motionSeed(star.date))+'s');
    dot.style.setProperty('--star-delay',(-8*motionSeed('delay:'+star.date))+'s');
    sparkle.append(dot);
    return {star,dot};
  });
  let layer,stage,artKey;
  function attach(container,objects) {
    layer=objects;
    stage=container;
    startUniverseMotion(app,layer,sparkle);
  }
  const later=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const animated=app.prefs.galaxyMotion&&!later;
  const activeDate=stars.some(star=>app.starEffects.has(star.date));
  let width=0,height=0,zoom=1,panX=0,panY=0,frame=0,start,selection=selected;
  let visible=false,dragged=false,camera=null;
  const pointers=new Map();

  function project(star) {
    const size=Math.min(width,height)*zoom;
    return {x:width/2+panX+(star.x-0.5)*size,y:height/2+panY+(star.y-0.5)*size};
  }
  function schedule() { if(visible&&!document.hidden&&!frame) frame=requestAnimationFrame(draw); }
  function draw(now) {
    frame=0;
    if(!canvas.isConnected||!visible||document.hidden||!ctx) return;
    width=canvas.clientWidth;
    height=canvas.clientHeight;
    if(!width||!height) return;
    if(camera) {
      const t=Math.min(1,(now-camera.at)/240);
      const easing=1-(1-t)**3;
      zoom=camera.from[0]+(camera.to[0]-camera.from[0])*easing;
      panX=camera.from[1]+(camera.to[1]-camera.from[1])*easing;
      panY=camera.from[2]+(camera.to[2]-camera.from[2])*easing;
      if(t===1)camera=null;
    }
    const quality=app.prefs.galaxyQuality==='auto'?(Math.min(width,height)>=365?'high':navigator.hardwareConcurrency<=4?'low':'medium'):app.prefs.galaxyQuality;
    canvas.dataset.quality=quality;
    const dpr=Math.min(devicePixelRatio||1,quality==='high'?2:1.5);
    const w=Math.round(width*dpr),h=Math.round(height*dpr);
    if(canvas.width!==w) canvas.width=w;
    if(canvas.height!==h) canvas.height=h;
    ctx.setTransform(w/width,0,0,h/height,0,0);
    ctx.clearRect(0,0,width,height);
    const size=(detailed?Math.min(width,height):Math.min(width,height*1.17))*zoom;
    const center=project({x:0.5,y:0.5});
    const glow=app.prefs.galaxyIntensity;
    const nextArtKey=[w,h,width,height,size,center.x,center.y,quality].join('/');
    if(nextArtKey!==artKey){
      artKey=nextArtKey;
      if(art.width!==w)art.width=w;
      if(art.height!==h)art.height=h;
      artContext.setTransform(w/width,0,0,h/height,0,0);
      artContext.clearRect(0,0,width,height);
      const image=galaxyArt(year,month,quality,{backgroundStars:app.prefs.backgroundStars,nebula:app.prefs.nebula,
        glow:app.prefs.galaxyGlow?glow:'soft'});
      artContext.drawImage(image,center.x-size/2,center.y-size/2,size,size);
      if(layer)layer.style.transform='translate('+panX+'px,'+panY+'px) scale('+zoom+')';
      for(const {star,dot} of starsToTwinkle){
        const point=project(star);
        dot.style.left=point.x+'px';dot.style.top=point.y+'px';
      }
    }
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
        ctx.shadowBlur=(6+(writing?10*Math.sin(Math.PI*elapsed):0))*({soft:.45,normal:1,strong:1.5}[glow]||1);
      }
      ctx.beginPath();
      if(bright) {
        ctx.moveTo(x,y-size*1.45);
        ctx.quadraticCurveTo(x+1,y-1,x+size,y);
        ctx.quadraticCurveTo(x+1,y+1,x,y+size*1.45);
        ctx.quadraticCurveTo(x-1,y+1,x-size,y);
        ctx.quadraticCurveTo(x-1,y-1,x,y-size*1.45);
        ctx.fill();
        ctx.shadowBlur=0;ctx.lineWidth=.55;ctx.strokeStyle='#f5f1e8bb';ctx.stroke();ctx.lineWidth=1;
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
        ctx.lineWidth=state.today?1.25:1;
        ctx.stroke();
      }
      if(detailed) {
        ctx.font='650 '+(zoom>1.5?12:10)+'px system-ui,sans-serif';
        ctx.textAlign='center';
        ctx.lineWidth=2.6;
        ctx.strokeStyle='#080d1b';
        ctx.fillStyle=state.future&&!bright?'#a3adbf':'#e8ecf5';
        const label=state.today?'오늘 '+star.day:star.day;
        ctx.strokeText(label,x,y+15);
        ctx.fillText(label,x,y+15);
        ctx.lineWidth=1;
      }
    }
    if(elapsed<1||camera) schedule();
    if(elapsed===1&&activeDate) for(const star of stars) app.starEffects.delete(star.date);
  }

  const resize=new ResizeObserver(schedule);
  const intersection=new IntersectionObserver(([item])=>{
    visible=item.isIntersecting;
    if(visible) schedule();
    else if(frame) { cancelAnimationFrame(frame); frame=0; }
  });
  resize.observe(canvas);
  intersection.observe(canvas);
  const onVisibility=()=>{
    if(document.hidden&&frame){cancelAnimationFrame(frame);frame=0;}
    else if(!document.hidden)schedule();
  };
  document.addEventListener('visibilitychange',onVisibility);
  const cleanup=()=>{
    resize.disconnect();intersection.disconnect();if(frame)cancelAnimationFrame(frame);
    document.removeEventListener('visibilitychange',onVisibility);
  };
  app.sceneCleanups.push(cleanup);
  function limitPan() {
    const horizontal=Math.max(12,(width*(zoom-1))/2+width*.16);
    const vertical=Math.max(12,(height*(zoom-1))/2+height*.16);
    panX=clamp(panX,-horizontal,horizontal);
    panY=clamp(panY,-vertical,vertical);
  }
  function updateZoomLabel(value) {
    canvas.dataset.zoom=value.toFixed(2);
    const label=canvas.closest('.galaxy-panel')?.querySelector('.galaxy-zoom');
    if(label)label.textContent=Math.round(value*100)+'%';
  }
  function moveCamera(from,animate) {
    limitPan();
    const to=[zoom,panX,panY];
    updateZoomLabel(zoom);
    if(animate&&animated) {
      camera={from,to,at:performance.now()};
      [zoom,panX,panY]=from;
    } else camera=null;
    schedule();
  }
  function zoomAt(next,x=width/2,y=height/2,animate=false) {
    const from=[zoom,panX,panY];
    const ratio=clamp(next,1,4)/zoom;
    panX=x-width/2+(panX+width/2-x)*ratio;
    panY=y-height/2+(panY+height/2-y)*ratio;
    zoom*=ratio;
    moveCamera(from,animate);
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
      camera=null;
      updateZoomLabel(zoom);
      const p=position(event);
      if(!pointers.size) dragged=false;
      else dragged=true;
      pointers.set(event.pointerId,{...p,startX:p.x,startY:p.y});
      canvas.setPointerCapture(event.pointerId);
      if(stage)stage.dataset.gesturing='true';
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
      if(!pointers.delete(event.pointerId)||pointers.size)return;
      if(stage)delete stage.dataset.gesturing;
      if(dragged||canceled)return;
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
  return {canvas,art,sparkle,attach,datesAt(clientX,clientY) {
    const target=position({clientX,clientY});
    return stars.map(star=>({date:star.date,point:project(star)}))
      .filter(({point})=>Math.hypot(point.x-target.x,point.y-target.y)<=22).map(({date})=>date);
  },zoomBy:factor=>zoomAt((camera?.to[0]??zoom)*factor,width/2,height/2,true),reset(){
    const from=[zoom,panX,panY];
    zoom=1;panX=panY=0;moveCamera(from,true);
  },focusDate(date,center=false){
    selection=date;
    const found=stars.find(star=>star.date===date);
    if(center&&found&&zoom>1) {
      const from=[zoom,panX,panY],p=project(found);
      panX+=width/2-p.x;panY+=height/2-p.y;
      moveCamera(from,true);
    } else schedule();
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
  const scene=createScene(app,entries,false);
  const objects=monthObjects(app.data,app.prefs,app.calendar.year,app.calendar.month);
  const layer=celestialLayer(app,objects);
  const stage=el('div',{class:'celestial-stage'},button([scene.art,scene.canvas,scene.sparkle,el('span',{class:'galaxy-enter'},'은하 탐색 ↗')],()=>app.openUniverse('galaxy'),
    {class:'galaxy-surface galaxy-preview','aria-label':'은하 탐색'}),layer);
  scene.attach(stage,layer);
  return el('section',{class:'galaxy-panel home-galaxy stack'},
    el('div',{class:'row between sky-index'},
      el('span',{class:'eyebrow'},galaxyModel(app.calendar.year,app.calendar.month).form),
      button('연간 우주',()=>app.openUniverse('year'),{class:'sky-link'})),
    monthControls(app),
    stage,
    celestialSummary(app,objects),
    el('div',{class:'galaxy-tally'},stats(app,entries),
      button('현재 달',()=>{app.setCalendar(localDate());app.updateRoute();app.render();},{class:'sky-link'})));
}
function celestialSummary(app,objects){
  const {planets,wishes}=objects;
  const total=planets.length+wishes.length;
  const extra=Math.max(0,planets.length-3)+Math.max(0,wishes.length-3);
  return total?el('div',{class:'celestial-summary row between'},el('small',{},'이 달의 천체 · 행성 '+planets.length+' · 별똥별 '+wishes.length),
    button(extra?'+'+extra+'개의 천체':'천체 목록',()=>void celestialList(app,objects))):null;
}
export function renderGalaxyDetail(app) {
  const entries=monthEntries(app);
  const {year,month}=app.calendar;
  const model=galaxyModel(year,month);
  const objects=monthObjects(app.data,app.prefs,year,month);
  const detail=el('section',{class:'panel stack galaxy-selection','aria-live':'polite','aria-label':'선택한 날짜 미리보기'});
  const close=button('닫기',()=>app.back(),{'aria-label':'별 미리보기 닫기',class:'sheet-dismiss'});
  const scene=createScene(app,entries,true,date=>pick(date,true,true));
  const picker=select(galaxyDates(year,month).map(({date,day})=>[
    date,day+'일'+(entries.has(date)?' · 일기 있음':'')+(date>localDate()?' · 미래':'')
  ]),app.calendar.selected,date=>pick(date,true,true),{id:'galaxy-date'});
  function pick(date,center=false,reveal=false) {
    const shouldPush=reveal&&!app.galaxySheet;
    if(shouldPush)app.updateRoute();
    app.calendar.selected=date;
    if(reveal)app.galaxySheet=true;
    detail.classList.toggle('star-sheet',!!app.galaxySheet);
    close.hidden=!app.galaxySheet;
    if(reveal)app.updateRoute(shouldPush);
    picker.value=date;
    scene.focusDate(date,center);
    const entry=entries.get(date);
    detail.replaceChildren(el('div',{class:'row between'},el('h2',{},formatDate(date)),close),moonButton(app,date),
      entry ? entryCard(app,entry) : el('p',{class:'muted'},'아직 빛나지 않는 별이에요.'),
      button(entry?'일기 열기':'일기 작성',()=>app.openEditor(date),{class:'primary'}));
  }
  pick(app.calendar.selected);
  const today=localDate();
  const layer=celestialLayer(app,objects,{datesAt:scene.datesAt,onDate:date=>pick(date,true,true)});
  const stage=el('div',{class:'galaxy-surface celestial-stage'},scene.art,scene.canvas,scene.sparkle,layer);
  scene.attach(stage,layer);
  return el('div',{class:'stack galaxy-detail'},
    el('section',{class:'panel galaxy-panel stack'},
      el('div',{class:'row between'},button('돌아가기',()=>app.back()),el('small',{},model.form)),
      monthControls(app),
      stage,
      celestialSummary(app,objects),
      celestialSettings(app,hidden=>{app.setPrefs({...app.prefs,celestialHidden:hidden});const y=scrollY;app.render();scrollTo(0,y);app.main.querySelector('.celestial-filters').open=true;}),
      el('div',{class:'row galaxy-navigation'},
        el('output',{class:'galaxy-zoom','aria-label':'현재 확대 수준'},'100%'),
        button('＋',()=>scene.zoomBy(1.35),{'aria-label':'확대'}),
        button('−',()=>scene.zoomBy(1/1.35),{'aria-label':'축소'}),
        button('기본 시점',()=>scene.reset(),{title:'은하 전체 보기'}),
        button('오늘의 별',()=>{
          if(!today.startsWith(monthKey(year,month))) {
            app.setCalendar(today);app.updateRoute();app.render();
          } else pick(today,true,true);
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
    const objects=monthObjects(app.data,app.prefs,year,month,today);
    const preview=el('canvas',{width:120,height:91,'aria-hidden':'true'});
    preview.getContext('2d')?.drawImage(galaxyArt(year,month,'mini'),14,-1,92,92);
    return button([el('strong',{},month+'월'),preview,el('small',{},count+' / '+monthLength(year,month)),
      objects.planets.length||objects.wishes.length?el('small',{class:'year-celestial'},'◉ '+objects.planets.length+' · ☄ '+objects.wishes.length):null,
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
