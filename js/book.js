import {galaxyArt} from './galaxy.js';
import {phaseForKey} from './moon.js';
import {button,el,entryTitle,field,formatDate,localDate,moodFor,select} from './utils.js';

export function diarySelection(data) {
  const start=el('input',{type:'date',id:'export-start'});
  const end=el('input',{type:'date',id:'export-end'});
  const month=el('input',{type:'month'});
  const year=el('input',{type:'number',min:1,max:9999});
  const tag=select([['','모든 태그'],...data.tags.map(row=>[row.name,row.name])],'');
  const category=select([['','모든 카테고리'],['none','미분류'],...data.categories.map(row=>[row.id,row.name])],'');
  const selected=new Set();
  const filter=select([['all','전체 기간'],['year','특정 연도'],['month','특정 월'],['range','기간 지정'],['chosen','개별 일기']],'all');
  const summary=el('p',{role:'status'});
  const rows=el('div',{class:'selection-rows'});
  const list=el('details',{},el('summary',{},'일기 선택'),rows);
  const matches=entry=>{
    if(category.value&&(entry.categoryId??'none')!==category.value)return false;
    if(tag.value&&!entry.tags.includes(tag.value))return false;
    if(filter.value==='year')return !!year.value&&entry.date.slice(0,4)===year.value.padStart(4,'0');
    if(filter.value==='month')return !!month.value&&entry.date.slice(0,7)===month.value;
    if(filter.value==='range')return !!start.value&&!!end.value&&entry.date>=start.value&&entry.date<=end.value;
    if(filter.value==='chosen')return selected.has(entry.id);
    return true;
  };
  const fields={
    year:field('연도',year),month:field('월',month),
    range:el('div',{class:'grid'},field('시작일',start),field('종료일',end)),chosen:list
  };
  const node=el('div',{class:'stack'},field('내보낼 일기 범위',filter),Object.values(fields),
    field('카테고리',category),field('태그',tag),summary);
  function update(){
    for(const [key,control] of Object.entries(fields))control.hidden=key!==filter.value;
    summary.textContent='범위에 해당하는 일기 '+data.entries.filter(matches).length+'개';
  }
  list.addEventListener('toggle',()=>{
    if(!list.open||rows.childElementCount)return;
    for(const row of [...data.entries].sort((a,b)=>b.date.localeCompare(a.date))){
      const check=el('input',{type:'checkbox'});
      check.addEventListener('change',()=>{if(check.checked)selected.add(row.id);else selected.delete(row.id);update();});
      rows.append(field(row.date+' · '+entryTitle(row),check));
    }
  });
  node.addEventListener('input',update);
  node.addEventListener('change',update);
  update();
  return {node,matches,summary};
}
export function checkField(label,checked=false) {
  const input=el('input',{type:'checkbox',checked});
  return {input,node:field(label,input)};
}

export async function bookDialog(app,data) {
  const selection=diarySelection(data);
  const title=el('input',{value:'별의 기록 일기책',maxlength:100});
  const theme=select([['moon','달빛 일기책'],['deep','심우주 일기책'],['white','미니멀 일기책']],'moon');
  const sort=select([['asc','날짜 오름차순'],['desc','날짜 내림차순']],'asc');
  const size=select([['12','12pt'],['14','14pt'],['16','16pt']],'12');
  const leading=select([['1.5','좁게'],['1.8','보통'],['2.1','넓게']],'1.8');
  const options=Object.fromEntries(Object.entries({cover:'표지',toc:'목차',mood:'기분',phase:'달 위상',tags:'카테고리 및 태그',timestamps:'작성 및 수정 시각',page:'새 페이지마다 일기 구분'})
    .map(([key,label])=>[key,checkField(label,key==='cover'||key==='toc')]));
  if(!await app.prompt('PDF 일기책 만들기',[selection.node,field('일기책 제목',title),field('디자인',theme),
    el('div',{class:'grid'},field('정렬',sort),field('글자 크기',size),field('줄 간격',leading)),
    el('div',{class:'grid'},Object.values(options).map(item=>item.node)),
    el('p',{},'미리보기에서 시스템 인쇄를 열고 PDF로 저장을 선택하세요. 텍스트는 선택하고 검색할 수 있어요.')],'일기책 미리보기'))return;
  const entries=data.entries.filter(selection.matches).sort((a,b)=>(sort.value==='asc'?1:-1)*a.date.localeCompare(b.date));
  if(!entries.length){app.notify('범위에 일기가 없어요.');return;}
  if(entries.length>1000||entries.reduce((sum,row)=>sum+row.content.length,0)>3_000_000){
    app.notify('일기책이 너무 커요. 월별 또는 연도별로 나누어 만들어 주세요.');return;
  }
  app.notify('일기책 미리보기를 준비하고 있어요.');
  const chosen=key=>options[key].input.checked;
  const name=title.value.trim()||'별의 기록 일기책';
  const book=el('article',{class:'printed-book','data-book-theme':theme.value,'aria-label':'일기책 미리보기'});
  book.style.setProperty('--book-size',size.value+'pt');
  book.style.setProperty('--book-leading',leading.value);
  let illustration;
  if(chosen('cover')){
    const date=entries[0]?.date??localDate();
    illustration=el('canvas',{width:360,height:360,'aria-label':'기록을 담은 은하'});
    illustration.getContext('2d').drawImage(galaxyArt(Number(date.slice(0,4)),Number(date.slice(5,7)),'medium'),0,0,360,360);
    book.append(el('header',{class:'book-cover'},el('p',{},'별의 기록'),el('h1',{},name),
      illustration,
      el('p',{},[entries.at(0).date,entries.at(-1).date].sort().join(' ~ ')),el('p',{},entries.length+'편의 일기')));
  }
  if(chosen('toc'))book.append(el('nav',{class:'book-toc'},el('h2',{},'목차'),
    el('ol',{},entries.map((entry,index)=>el('li',{},el('a',{href:'#book-entry-'+index},entry.date+' · '+entryTitle(entry)))))));
  const categories=new Map(data.categories.map(row=>[row.id,row.name]));
  for(const [index,entry] of entries.entries()){
    const meta=[
      chosen('mood')&&entry.mood?moodFor(entry.mood)[3]:null,
      chosen('phase')?phaseForKey(entry.date).name:null,
      chosen('tags')?[categories.get(entry.categoryId),...entry.tags.map(tag=>'#'+tag)].filter(Boolean).join(' · '):null,
      chosen('timestamps')?[entry.createdAt,entry.updatedAt].filter(Boolean).map(time=>new Date(time).toLocaleString('ko-KR')).join(' / '):null
    ].filter(Boolean);
    book.append(el('section',{id:'book-entry-'+index,class:'book-entry'+(chosen('page')?' book-break':'')},
      el('time',{dateTime:entry.date},formatDate(entry.date)),
      el('h2',{},entry.title),meta.length?el('p',{class:'book-meta'},meta.join(' · ')):null,el('p',{class:'book-body'},entry.content)));
    if(index%100===99)await new Promise(resolve=>setTimeout(resolve,0));
  }
  const surface=el('div',{class:'book-print-surface'});
  document.body.append(surface);
  const print=()=>{
    surface.replaceChildren(book.cloneNode(true));
    if(illustration)surface.querySelector('.book-cover canvas').getContext('2d').drawImage(illustration,0,0);
    window.print();
  };
  const preview=el('div',{class:'book-preview'},book);
  try{await app.prompt('일기책 미리보기',[button('시스템 인쇄 · PDF 저장',print),preview],'닫기',()=>true,{cancel:false});}
  finally{surface.remove();}
}
