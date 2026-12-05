import {analyticsIndex} from './analytics.js';
import {MOOD_COLORS} from './galaxy.js';
import {eligibleMemories,MEMORY_EMPTY} from './memory-model.js';
import {moonButton} from './moon.js';
import {dayDifference} from './orbit-model.js';
import {button,el,entryTitle,field,formatDate,localDate,pad,select} from './utils.js';

const elapsed=(entry,today)=>dayDifference(today,entry.date).toLocaleString('ko-KR')+'일 전';
const displayTitle=entry=>entry.title.trim()||'제목 없는 기록';
const excerpt=text=>text.length>150?text.slice(0,150)+'…':text;
const hiddenFromMemories=(app,id)=>app.data.memoryExclusions.some(item=>item.id===id);

function star(app,entry) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 48 48');
  svg.setAttribute('class','memory-star');
  svg.setAttribute('aria-hidden','true');
  const glint=document.createElementNS(svg.namespaceURI,'path');
  glint.setAttribute('d','M24 2Q28 20 46 24Q28 28 24 46Q20 28 2 24Q20 20 24 2Z');
  glint.setAttribute('fill',app.prefs.memoryMood&&entry?MOOD_COLORS[entry.mood]||MOOD_COLORS.none:'#e6d5a8');
  svg.append(glint);
  return svg;
}
function memoryCard(app,result,today) {
  if(!result)return el('p',{class:'muted'},MEMORY_EMPTY);
  const {entry,label}=result;
  return button([star(app,entry),el('span',{class:'memory-copy'},
    el('small',{class:'gold'},label||elapsed(entry,today)),
    app.prefs.memoryTitle?el('strong',{},displayTitle(entry)):null,
    el('small',{},entry.date+' · '+elapsed(entry,today)),
    app.prefs.memoryExcerpt&&entry.content?el('span',{class:'memory-excerpt'},excerpt(entry.content)):null)],
  ()=>app.openMemory(entry.id),{class:'memory-card','aria-label':app.prefs.memoryTitle?'추억 열기 · '+displayTitle(entry):'추억 열기 · '+entry.date});
}
export function memoryWidget(app) {
  if(!app.prefs.homeMemory)return null;
  const today=localDate();
  const card=el('div',{class:'stack'},memoryCard(app,app.memory.today(app.data,today),today));
  const change=button('다른 추억 보기',()=>card.replaceChildren(memoryCard(app,app.memory.today(app.data,today,true),today)),
    {disabled:eligibleMemories(app.data,today).filter(entry=>dayDifference(today,entry.date)>=7).length<2});
  return el('details',{class:'panel memory-widget',id:'home-memory',open:app.memoryExpanded??true,
    ontoggle:event=>{app.memoryExpanded=event.currentTarget.open;}},
  el('summary',{},'추억의 별'),el('div',{class:'stack'},card,change));
}

export function memoryPreview(app,id) {
  const today=localDate();
  const entry=app.data.entries.find(item=>item.id===id);
  if(!entry)return el('div',{class:'panel stack'},el('h1',{},'추억의 별'),el('p',{},MEMORY_EMPTY),button('돌아가기',()=>app.back()));
  const status=el('p',{class:'muted',role:'status'});
  const toggle=button('',async()=>{
    toggle.disabled=true;
    const excluded=!hiddenFromMemories(app,entry.id);
    try {
      await app.setMemoryExcluded(entry.id,excluded);
      refresh();
      status.textContent=excluded?'추천에서 제외했어요. 일기는 계속 보관돼요.':'추억 추천에 다시 포함했어요.';
    } catch(error) {status.textContent=error.message;}
    finally {toggle.disabled=false;}
  });
  function refresh(){toggle.textContent=hiddenFromMemories(app,entry.id)?'추억 추천에 다시 포함':'추억 추천에서 제외';}
  refresh();
  return el('section',{class:'stack'},el('div',{class:'row between'},el('h1',{},'추억의 별'),button('돌아가기',()=>app.back())),
    el('div',{class:'panel memory-preview stack'},star(app,entry),
      el('small',{class:'gold'},elapsed(entry,today)+' 빛나던 별'),el('p',{},formatDate(entry.date)),
      app.prefs.memoryTitle?el('h2',{},displayTitle(entry)):null,
      app.prefs.memoryExcerpt?el('p',{class:'diary-text'},excerpt(entry.content)):null,
      moonButton(app,entry.date),el('p',{class:'muted'},app.categoryName(entry.categoryId)+(entry.tags.length?' · #'+entry.tags.join(' #'):'')),
      el('div',{class:'actions'},toggle,button('일기 열기',()=>app.openEditor(entry.date),{class:'primary'})),status));
}

export function memoryExplorer(app) {
  const today=localDate(),entries=eligibleMemories(app.data,today);
  const state=app.memoryBrowse??={mode:'today',year:today.slice(0,4),month:today.slice(5,7),id:null};
  const output=el('div',{class:'stack'});
  const year=el('input',{type:'number',min:1,max:9999,value:Number(state.year),id:'memory-year'});
  const months=select(Array.from({length:12},(_,i)=>[pad(i+1),(i+1)+'월']),state.month,value=>{state.month=value;state.id=null;draw();},{id:'memory-month'});
  const yearField=field('추억 연도',year),monthField=field('추억 월',months);
  year.addEventListener('change',()=>{
    const value=Number(year.value);
    if(value>=1&&value<=9999&&Number.isInteger(value))state.year=String(value).padStart(4,'0');
    year.value=Number(state.year);state.id=null;draw();
  });
  const picker=select([['today','오늘의 추억'],['same','같은 날짜의 과거 기록'],['random','무작위 추억'],
    ['year','특정 연도의 추억'],['month','특정 월의 추억']],state.mode,value=>{state.mode=value;state.id=null;draw();},{id:'memory-mode'});
  function draw() {
    yearField.hidden=state.mode!=='year';
    monthField.hidden=state.mode!=='month';
    if(state.mode==='today'){
      const result=app.memory.today(app.data,today);
      output.replaceChildren(memoryCard(app,result,today),button('다른 추억 만나기',()=>{
        app.memory.today(app.data,today,true);draw();
      },{disabled:entries.filter(entry=>dayDifference(today,entry.date)>=7).length<2}));
      return;
    }
    let pool=entries;
    if(state.mode==='same')pool=entries.filter(entry=>entry.date.slice(5)===today.slice(5));
    if(state.mode==='year')pool=entries.filter(entry=>entry.date.startsWith(state.year+'-'));
    if(state.mode==='month')pool=entries.filter(entry=>entry.date.slice(5,7)===state.month);
    const current=pool.find(entry=>entry.id===state.id)||
      (state.mode==='random'?app.memory.browse(pool):pool.at(-1));
    state.id=current?.id??null;
    const list=pool.filter(entry=>entry.id!==state.id).slice(-8).reverse();
    output.replaceChildren(memoryCard(app,current?{entry:current}:null,today),
      button('다른 추억 만나기',()=>{state.id=app.memory.browse(pool,state.id)?.id??null;draw();},{disabled:pool.length<2}),
      state.mode!=='random'&&list.length?el('div',{class:'stack'},el('small',{},'다른 날짜 · '+pool.length+'개'),
        list.map(entry=>button(entry.date,()=>{state.id=entry.id;draw();},{class:'observation-link'}))):null);
  }
  draw();
  return el('section',{class:'panel stack',id:'memory-explorer'},el('h2',{},'추억의 별'),
    field('추억 탐색 방식',picker),el('div',{class:'grid'},yearField,monthField),output);
}

export function exclusionSettings(app,guard) {
  const list=el('div',{class:'stack'});
  function draw() {
    const index=analyticsIndex(app.data.entries);
    const flagged=new Set(app.data.memoryExclusions.map(item=>item.id));
    const entries=index.entries.filter(item=>flagged.has(item.id));
    list.replaceChildren(...entries.map(entry=>el('div',{class:'row between'},
      el('span',{},entry.date+' · '+entryTitle(entry)),
      button('다시 포함',guard(async()=>{await app.setMemoryExcluded(entry.id,false);draw();}),{'aria-label':entry.date+' 다시 포함'}))));
    if(!entries.length)list.append(el('p',{class:'muted'},'제외한 일기가 없어요.'));
    if(entries.length)list.append(button('전체 해제',guard(async()=>{
      if(await app.confirm('추천 제외 전체 해제','제외한 일기를 모두 추천에 다시 포함할까요?','전체 해제')){
        await app.clearMemoryExcluded();draw();
      }
    })));
  }
  draw();
  return el('details',{class:'memory-exclusions'},el('summary',{},'추억 추천 제외 목록'),list);
}
