import {button,el,entryTitle,field,fold,formatDate,localDate,MOODS,moodFor,select,sortDates} from './utils.js';

function normalized(value) {
  const segmenter = new Intl.Segmenter('ko',{granularity:'grapheme'});
  let text = '';
  const starts = [], ends = [];
  for (const {segment,index} of segmenter.segment(value)) {
    const part = fold(segment);
    text += part;
    for (let i = 0; i < part.length; i++) {
      starts.push(index);
      ends.push(index+segment.length);
    }
  }
  return {text,starts,ends};
}
export function highlight(value, query, excerpt = false) {
  if (!query) return excerpt ? value.slice(0,160) : value;
  const {text,starts,ends} = normalized(value);
  let match = text.indexOf(query);
  if (match === -1) return excerpt ? value.slice(0,160) : value;
  const first = excerpt ? Math.max(0,starts[match]-38) : 0;
  const last = excerpt ? Math.max(first+160,ends[match+query.length-1]) : value.length;
  const output = first ? ['…'] : [];
  let offset = first;
  while (match !== -1 && starts[match] < last) {
    const end = ends[match+query.length-1];
    if (starts[match] >= offset) output.push(value.slice(offset,starts[match]),el('mark',{},value.slice(starts[match],end)));
    offset = Math.max(offset,end);
    match = text.indexOf(query,match+query.length);
  }
  output.push(value.slice(offset,last));
  if (value.length > last) output.push('…');
  return output;
}
export function entryCard(app,entry,query = '') {
  const mood = moodFor(entry.mood);
  const category = app.categoryName(entry.categoryId);
  return el('button',{class:'card',type:'button',onclick:()=>app.openEditor(entry.date)},
    el('span',{class:'row between'},
      el('span',{class:'eyebrow'},formatDate(entry.date)),
      mood ? el('span',{title:mood[3],'aria-label':mood.slice(2).join(', ')},mood[1]) : null),
    el('strong',{},highlight(entryTitle(entry),query)),
    el('span',{class:'summary diary-text muted'},highlight(entry.content,query,true)),
    el('span',{class:'chips'},
      el('span',{class:'chip'},highlight(category,query)),
      entry.tags.map(tag => el('span',{class:'chip'},'#',highlight(tag,query)))));
}
function paginated(app,results,query) {
  const cards = el('div',{class:'stack'});
  const more = button('기록 더 보기',append,{class:'load-more'});
  let index = 0;
  function append() {
    const oldIndex = index;
    for (const entry of results.slice(index,index+30)) cards.append(entryCard(app,entry,query));
    index = cards.children.length;
    more.hidden = index >= results.length;
    if (oldIndex) cards.children[oldIndex]?.focus();
  }
  append();
  return el('div',{class:'stack'},cards,results.length ? null : el('p',{class:'panel muted'},'표시할 일기가 없어요.'),more);
}
export function filterEntries(entries, filter) {
  return entries.filter(e =>
    (!filter.year || e.date.slice(0,4) === filter.year) &&
    (!filter.month || e.date.slice(5,7) === filter.month) &&
    (!filter.mood || (e.mood ?? '-') === filter.mood) &&
    (!filter.category || (e.categoryId ?? '-') === filter.category) &&
    (!filter.tag || e.tags.some(tag => fold(tag) === filter.tag))
  ).sort((a,b) => filter.order === 'asc' ? sortDates(a,b) : sortDates(b,a));
}
export function renderRecords(app) {
  const filter = app.filters;
  const entries = app.data.entries;
  const results = el('div',{class:'stack'});
  function update() {
    const visible = filterEntries(entries,filter);
    results.replaceChildren(el('p',{class:'muted','aria-live':'polite'},'전체 '+entries.length+'개 · 표시 '+visible.length+'개'),paginated(app,visible));
  }
  const choices = (name,label,options) => field(label,select(options,filter[name],value => { filter[name]=value; update(); },{id:'filter-'+name}));
  const years = [...new Set(entries.map(e => e.date.slice(0,4)).concat(filter.year || []))].sort().reverse();
  const tagOptions = app.data.tags.map(t => [t.key,t.name]);
  if (filter.category && filter.category !== '-' && !app.data.categories.some(c => c.id === filter.category)) filter.category = '';
  if (filter.tag && !tagOptions.some(([key]) => key === filter.tag)) filter.tag = '';
  const display=field('보기 방식',select([['card','미리보기 카드'],['list','간결한 목록']],app.prefs.recordView,
    recordView=>app.setPrefs({...app.prefs,recordView}),{id:'record-view'}));
  const controls = el('div',{class:'grid panel record-filters'},
    choices('order','정렬',[['desc','최신순'],['asc','오래된 순']]),
    choices('year','연도',[['','모든 연도'],...years.map(y => [y,y+'년'])]),
    choices('month','월',[['','모든 월'],...Array.from({length:12},(_,i) => [String(i+1).padStart(2,'0'),(i+1)+'월'])]),
    choices('mood','기분',[['','모든 기분'],['-','선택 안 함'],...MOODS.map(([id,icon,phase]) => [id,icon+' '+phase])]),
    choices('category','카테고리',[['','모든 카테고리'],['-','미분류'],...app.data.categories.map(c => [c.id,c.name])]),
    choices('tag','태그',[['','모든 태그'],...tagOptions]),display);
  update();
  return el('section',{class:'stack records-view'},el('div',{class:'row between'},el('h1',{},'기록'),el('div',{class:'row'},button('검색',()=>app.openAnalyticsResults(null)),button('일기 쓰기',() => app.openEditor(localDate()),{class:'primary'}))), controls,results);
}
export function renderSearch(app) {
  const results = el('div',{class:'stack'});
  const scope=app.searchScope;
  const queryKey=scope?'scopedQuery':'query';
  const input = el('input',{id:'search-query',type:'search',value:app[queryKey]||'',placeholder:'제목, 본문, 태그, 카테고리',autocomplete:'off'});
  const scoped=entry=>!scope||(
    (!scope.range||entry.date>=scope.range.start&&entry.date<=scope.range.end)&&
    (scope.category===undefined||(scope.category===null
      ?!app.data.categories.some(category=>category.id===entry.categoryId):entry.categoryId===scope.category))&&
    (!scope.tag||entry.tags.some(tag=>fold(tag.trim())===scope.tag)));
  const index = app.data.entries.filter(scoped).sort((a,b) => sortDates(b,a)).map(entry => ({
    entry, terms:[entry.title,entry.content,app.categoryName(entry.categoryId),...entry.tags].map(fold)
  }));
  let frame;
  function update() {
    app[queryKey] = input.value;
    const query = fold(input.value.trim());
    if (!query&&!scope) {
      results.replaceChildren(el('p',{class:'panel muted'},'검색어를 입력해 주세요.'));
      return;
    }
    const found = index.filter(({terms}) => terms.some(term => term.includes(query))).map(({entry}) => entry);
    results.replaceChildren(el('p',{class:'muted','aria-live':'polite'},'검색 결과 '+found.length+'개'),paginated(app,found,query));
  }
  input.addEventListener('input',() => { app[queryKey] = input.value; cancelAnimationFrame(frame); frame = requestAnimationFrame(update); });
  update();
  return el('section',{class:'stack records-view'},el('div',{class:'row between'},el('h1',{},scope?scope.label:'검색'),button('돌아가기',()=>app.back())),
    scope?.range?el('p',{class:'muted'},scope.range.start+' ~ '+scope.range.end):null,
    el('div',{class:'panel'},field('일기 검색',input)),results);
}
