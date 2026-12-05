import {analyticsIndex,monthRange,needsLengthPreparation,prepareLengths,yearRange} from './analytics.js';
import {memoryExplorer,memoryPreview} from './memories.js';
import {recapSummary} from './memory-model.js';
import {galaxyFigure} from './recap-art.js';
import {openRecapExport} from './recap-export.js';
import {shootingStar} from './orbit-art.js';
import {dayDifference} from './orbit-model.js';
import {button,el,entryTitle,field,localDate,pad,select} from './utils.js';

const number=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:1});
const n=value=>number.format(value);

function art(recap,classes='') {
  return el('div',{class:'recap-art '+classes},recap.month?
    galaxyFigure(recap.year,recap.month,recap.entries):atlas(recap.year));
}
function atlas(year,volumes,open) {
  return el('div',{class:'recap-atlas'},Array.from({length:12},(_,i)=>{
    const month=i+1;
    const content=[galaxyFigure(year,month,null,true),el('strong',{},month+'월'),
      volumes?el('small',{},volumes[i].count+'개'):null];
    return open&&volumes[i].start<=localDate()?button(content,()=>open(month),{class:'recap-mini-galaxy'}):
      el('div',{class:'recap-mini-galaxy'},content);
  }));
}
const amount=(value,label)=>el('div',{class:'recap-amount'},el('strong',{},value),el('span',{},label));
const facts=(...children)=>el('div',{class:'recap-facts'},children);
const prose=text=>el('p',{class:'recap-prose'},text);
const empty=text=>el('p',{class:'muted'},text||'이 기간에 남긴 일기가 없어요.');

function recapHeat(recap) {
  const months=recap.month?[recap.heat[recap.month-1]]:recap.heat;
  const cells=months.flat().map(cell=>{
    const node=el('span',{class:'recap-heat-cell','data-recorded':cell.entry?'true':null,
      'data-future':cell.future?'true':null,title:cell.date});
    if(!recap.month){node.style.gridColumn=String(cell.week+1);node.style.gridRow=String(cell.weekday+1);}
    else if(cell.day===1)node.style.gridColumnStart=String(cell.weekday+1);
    if(recap.month)node.textContent=cell.day;
    return node;
  });
  return el('div',{class:'recap-heat '+(recap.month?'monthly':'annual'),role:'img',
    'aria-label':'기록 히트맵 · 대상 날짜 '+recap.stats.recorded+'일'},cells);
}
function constellation(days) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 360 114');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('class','recap-constellation');
  const count=Math.min(days,10);
  const point=(name,attrs)=>{
    const node=document.createElementNS(svg.namespaceURI,name);
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
    svg.append(node);
  };
  if(!count)return null;
  const coords=Array.from({length:count},(_,i)=>[27+i*34,53+29*Math.sin(i*1.9)]);
  point('polyline',{points:coords.map(x=>x.join(',')).join(' '),fill:'none',stroke:'#a7b8e8','stroke-opacity':0.48});
  for(const [cx,cy] of coords) point('circle',{cx,cy,r:3,fill:'#e6d5a8'});
  return svg;
}
function categories(recap) {
  const top=recap.groups.categories.find(item=>item.id!==null);
  const tags=recap.groups.tags.slice(0,5);
  return top||tags.length?el('div',{class:'stack recap-topic'},
    top?prose(top.label+' · '+top.count+'개의 일기'):null,
    tags.length?el('div',{class:'chips'},tags.map(tag=>el('span',{class:'chip'},'#'+tag.label+' · '+n(tag.count)))):null):empty('이 기간에 남긴 카테고리와 태그가 없어요.');
}
function representativeCards(app,recap) {
  const result=recap.representatives.map(({entry,reasons})=>
    button([el('small',{class:'gold'},reasons.join(' · ')),el('strong',{},entryTitle(entry)),el('small',{},entry.date)],
      ()=>app.openEditor(entry.date),{class:'recap-entry'}));
  if(!result.length)return empty('추천 가능한 대표 일기가 없어요.');
  return el('div',{class:'stack'},result,
    !recap.month&&recap.memory?button('대표 추억 · '+recap.memory.entry.date,()=>app.openMemory(recap.memory.entry.id),
      {class:'recap-entry'}):null);
}
function milestones(recap) {
  return el('div',{class:'stack'},el('div',{class:'recap-meteor'},shootingStar()),
    facts(amount(n(recap.achieved.length),'이루어진 소원'),amount(n(recap.completed.length),'완료한 D-day')),
    recap.achieved.length?el('ul',{class:'recap-achievements'},
      recap.achieved.map(wish=>el('li',{},el('strong',{},wish.title),el('small',{},wish.achievedDate)))):empty('이 기간에 달성한 소원 기록이 없어요.'));
}
const signed=value=>(value>0?'+':'')+n(value);

export function recapSlides(app,recap) {
  const {stats,month,year,streak,volumes}=recap;
  const peak=Math.max(...recap.habits.diaryDays);
  const day=['월','화','수','목','금','토','일'][recap.habits.diaryDays.indexOf(peak)];
  const best=metric=>volumes?.reduce((a,b)=>b[metric]>=a[metric]?b:a);
  const intro=month?year+'년 '+month+'월, 당신이 남긴 별빛':year+'년, 당신이 남긴 우주';
  const cover={id:'cover',title:month?'한 달의 은하':'한 해의 우주',render:()=>el('div',{class:'recap-cover stack'},
    el('p',{class:'recap-kicker'},recap.partial?'진행 중인 기간의 중간 회고':'별의 기록 · '+(month?'월간 회고':'연간 회고')),
    el('p',{class:'recap-hero-text'},intro),art(recap),stats.count?null:empty())};
  const stars={id:'stars',title:month?'한 달의 별':'당신이 만든 별들',render:()=>el('div',{class:'stack recap-stars'},
    amount(n(stats.count),'개의 별'),prose(stats.count?'이 기간에 남긴 일기가 하나의 밤하늘에 모였어요.':'이 기간에 남긴 별이 없어요.'),
    facts(amount(n(stats.rate)+'%','기록률'),amount(month?n(stats.days)+'일':n(stats.months)+'개월',month?'집계 기준 일수':'기록이 있는 달')),
    month?art(recap):null)};
  const words={id:'words',title:month?'이야기의 길이':'한 해의 이야기',render:()=>el('div',{class:'stack recap-words'},
    amount(n(stats.words)+'자','본문에 남긴 이야기'),facts(amount(n(stats.average)+'자','평균 길이'),amount(n(stats.longestCount)+'자','가장 긴 본문')),
    !month&&stats.longest&&stats.longestCount>0&&!app.data.memoryExclusions.some(item=>item.id===stats.longest.id)?
      button('가장 긴 이야기 열기',()=>app.openEditor(stats.longest.date),{class:'recap-entry'}):null)};
  const trail={id:'streak',title:month?'이어진 시간':'시간의 흔적',render:()=>el('div',{class:'stack'},
    constellation(streak.longest?.days||0),facts(amount(n(streak.longest?.days||0)+'일','최장 연속'),amount(n(stats.recorded)+'일','기록한 날짜')),
    streak.longest?prose(streak.longest.start+' ~ '+streak.longest.end):null,recapHeat(recap))};
  const records={id:'representatives',title:month?'기억에 남은 별':'특별했던 별들',render:()=>representativeCards(app,recap)};
  const wishes={id:'wishes',title:month?'이루어진 소원':'소원의 궤적',render:()=>milestones(recap)};
  const end={id:'ending',title:month?'당신의 은하':'한 해의 우주 완성',render:()=>el('div',{class:'stack recap-ending'},
    art(recap),amount(n(stats.count)+'개','이 기간의 별'),
    prose(stats.count?(month?'당신이 남긴 모든 순간은 하나의 은하가 되었어요.':'수많은 순간이 모여 당신만의 우주가 되었습니다.'):
      '기록이 쌓이면 이곳에서 다시 만날 수 있어요.'),
    month?button('이달의 은하 탐색',()=>app.openUniverse('galaxy',recap.range.start)):null)};
  if(month)return [cover,stars,words,trail,{id:'groups',title:'자주 남긴 이야기',render:()=>categories(recap)},records,
    ...(recap.achieved.length||recap.completed.length?[wishes]:[]),end];
  return [cover,stars,words,{id:'volume',title:'열두 개의 은하',render:()=>el('div',{class:'stack'},
    atlas(year,volumes,month=>app.openRecap(year,month)),
    stats.count?el('p',{class:'recap-prose'},'일기 개수 최다 · '+best('count').label+' '+n(best('count').count)+'개'):null,
    stats.words?el('p',{class:'recap-prose'},'본문 글자 수 최다 · '+best('words').label+' '+n(best('words').words)+'자'):null)},
    trail,{id:'habits',title:'기록하는 당신',render:()=>el('div',{class:'stack'},
      facts(amount(peak?day+'요일':'—','가장 자주 기록한 요일'),
        amount(recap.habits.peak===null?'—':pad(recap.habits.peak)+'시','가장 자주 기록한 시간대')),
      el('small',{class:'muted'},'시간대는 최초 작성 시각 기준 · 시각이 없는 일기 '+recap.habits.excluded+'개 제외'),
      categories(recap))},
    records,wishes,...(recap.prior?[{id:'compare',title:'이전 해와의 비교',render:()=>el('div',{class:'stack'},
      prose('비교 기간 · '+recap.previous.start+' ~ '+recap.previous.end),
      facts(amount(signed(stats.count-recap.prior.count)+'개','일기 개수 차이'),
        amount(signed(stats.words-recap.prior.words)+'자','본문 글자 수 차이'),
        amount(signed(stats.rate-recap.prior.rate)+'%p','기록률 차이')))}]:[]),end];
}

function slideshow(app,recap) {
  const slides=recapSlides(app,recap);
  const section=el('section',{class:'recap-show stack',id:'recap-show',
    'data-motion':app.prefs.galaxyMotion&&app.prefs.recapMotion?'on':'off'});
  const stage=el('div',{class:'recap-stage',id:'recap-slide',tabindex:'-1','aria-live':'polite'});
  const pages=el('p',{id:'recap-page',role:'status'});
  const title=el('h1',{},recap.year+'년'+(recap.month?' '+recap.month+'월':'')+' 회고');
  const progress=el('progress',{max:slides.length,'aria-label':'회고 진행'});
  const prev=button('이전',()=>show(app.recapRoute.slide-1));
  const next=button('다음',()=>show(app.recapRoute.slide+1),{class:'primary'});
  const restart=button('처음부터 다시 보기',()=>show(0));
  const exportButton=button('이미지 저장',()=>openRecapExport(app,recap,slides[app.recapRoute.slide]));
  const jump=select(slides.map((slide,index)=>[index,(index+1)+'. '+slide.title]),app.recapRoute.slide,value=>show(Number(value)),{id:'recap-jump'});
  let touch=null;
  stage.addEventListener('pointerdown',event=>{
    if(!event.isPrimary||event.target.closest('button,a,input,select'))return;
    touch={x:event.clientX,y:event.clientY,id:event.pointerId};
    stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointerup',event=>{
    if(!touch||touch.id!==event.pointerId)return;
    const dx=event.clientX-touch.x,dy=event.clientY-touch.y;
    touch=null;
    if(Math.abs(dx)>=54&&Math.abs(dx)>Math.abs(dy)*1.55)show(app.recapRoute.slide+(dx<0?1:-1));
  });
  stage.addEventListener('pointercancel',()=>{touch=null;});
  section.addEventListener('keydown',event=>{
    if(event.target.closest('select,input')||!['ArrowLeft','ArrowRight'].includes(event.key))return;
    event.preventDefault();
    show(app.recapRoute.slide+(event.key==='ArrowLeft'?-1:1));
  });
  function show(index,focus=true) {
    const i=Math.max(0,Math.min(index,slides.length-1));
    const slide=slides[i];
    app.recapRoute={...app.recapRoute,slide:i};
    app.updateRoute();
    pages.textContent=(i+1)+' / '+slides.length+' 페이지';
    progress.value=i+1;
    jump.value=String(i);
    prev.disabled=i===0;next.disabled=i===slides.length-1;
    restart.hidden=i!==slides.length-1;
    stage.replaceChildren(el('article',{class:'recap-frame stack slide-'+slide.id},el('h2',{},slide.title),slide.render()));
    stage.scrollTop=0;
    if(focus)stage.focus({preventScroll:true});
  }
  section.append(el('div',{class:'row between'},title,button('회고 종료',()=>app.back())),
    el('div',{class:'recap-progress'},progress,pages),stage,
    el('div',{class:'row between'},prev,next),
    field('페이지 이동',jump),el('div',{class:'actions'},restart,exportButton));
  show(app.recapRoute.slide,false);
  return section;
}

function openSlideShow(app,route) {
  const today=localDate();
  const {year,month}=route;
  const range=month?monthRange(year,month):yearRange(year);
  if(range.start>today)return el('section',{class:'panel stack'},el('h1',{},'회고를 열 수 없어요'),
    empty('미래 기간의 회고는 아직 생성할 수 없어요.'),button('돌아가기',()=>app.back()));
  const index=analyticsIndex(app.data.entries);
  const entries=month?index.byMonth.get(range.start.slice(0,7))||[]:[
    ...(index.byYear.get(range.start.slice(0,4))||[]),...(index.byYear.get(String(year-1).padStart(4,'0'))||[])
  ];
  if(!needsLengthPreparation(entries))return slideshow(app,recapSummary(app.data,year,month,today));
  const loading=el('div',{class:'panel stack'},el('p',{role:'status'},'이 기간의 별빛을 모으는 중이에요.'),
    button('회고 종료',()=>app.back()));
  setTimeout(async()=>{
    await prepareLengths(entries,()=>loading.isConnected);
    if(loading.isConnected)loading.replaceWith(slideshow(app,recapSummary(app.data,year,month,today)));
  },0);
  return loading;
}

function recapChooser(app) {
  const today=localDate(),currentYear=Number(today.slice(0,4));
  const index=analyticsIndex(app.data.entries);
  const state=app.recapSelection??={year:currentYear};
  const year=el('input',{type:'number',id:'recap-year',inputmode:'numeric',min:1,max:9999,value:state.year});
  const months=el('div',{class:'recap-choices'});
  function draw() {
    const chosen=state.year;
    months.replaceChildren(...Array.from({length:12},(_,i)=>{
      const month=i+1, range=monthRange(chosen,month),future=range.start>today;
      const entries=(index.byMonth.get(range.start.slice(0,7))||[]).filter(entry=>entry.date<=today);
      const end=range.end>today?today:range.end;
      const rate=future?0:entries.length/(dayDifference(end,range.start)+1)*100;
      return el('article',{class:'recap-choice'},
        el('h3',{},month+'월'),galaxyFigure(chosen,month,null,true),
        el('small',{},future?'미래 기간':entries.length?entries.length+'개 · '+n(rate)+'%':'기록 없음 · 0%'),
        !future&&end===today&&end<range.end?el('small',{class:'gold'},'중간 회고'):null,
        button('회고 보기',()=>app.openRecap(chosen,month),{disabled:future,'aria-label':month+'월 회고 보기'}));
    }));
  }
  year.addEventListener('change',()=>{
    const value=Number(year.value);
    if(Number.isInteger(value)&&value>=1&&value<=9999)state.year=value;
    year.value=state.year;draw();
  });
  draw();
  const years=[...new Set([currentYear,...app.data.entries.filter(entry=>entry.date<=today).map(entry=>Number(entry.date.slice(0,4))),
    ...app.data.wishes.filter(wish=>wish.achievedDate&&wish.achievedDate<=today).map(wish=>Number(wish.achievedDate.slice(0,4))),
    ...app.data.countdowns.filter(item=>item.completedDate&&item.completedDate<=today).map(item=>Number(item.completedDate.slice(0,4)))])]
    .sort((a,b)=>b-a);
  return el('div',{class:'stack'},el('section',{class:'panel stack'},el('div',{class:'row between'},el('h2',{},'월간 회고'),field('회고 연도',year)),
    el('small',{class:'muted'},'연도를 바꿔 과거의 월간 회고를 탐색할 수 있어요.'),months),
    el('section',{class:'panel stack'},el('h2',{},'연간 회고'),years.map(value=>{
      const count=(index.byYear.get(String(value).padStart(4,'0'))||[]).filter(entry=>entry.date<=today).length;
      return button([el('strong',{},value+'년 연간 회고'),el('small',{},count+'개'+(value===currentYear&&today<yearRange(value).end?' · 중간 회고':''))],
        ()=>app.openRecap(value,null),{class:'recap-entry'});
    })));
}

export function renderMemoryUniverse(app) {
  if(app.recapRoute)return openSlideShow(app,app.recapRoute);
  if(app.memoryId)return memoryPreview(app,app.memoryId);
  return el('div',{class:'stack memory-universe'},el('section',{class:'panel memory-intro stack'},
    el('h1',{},'기억의 우주'),prose('시간이 지나 다시 빛나는 이야기')),
    memoryExplorer(app),recapChooser(app));
}
