import {writeDraft} from './drafts.js';
import {revisionDialog} from './protection.js';
import {diaryMetadata,moonButton,phaseForKey} from './moon.js';
import {deleteEntry,saveEntry} from './database.js';
import {downloadText,tagObjects} from './backup.js';
import {button,el,entryTitle,field,fold,moodFor,MOODS,select,tagsFrom,validDate} from './utils.js';

export function makeEditor(app,date,recovery=null) {
  let saved = app.data.entries.find(e => e.date === date);
  const wasExisting=!!saved;
  const draftKey=recovery?.key??crypto.randomUUID();
  let draft = recovery?.draft ?? (saved ? {...saved,tags:[...saved.tags]} : {
    id:crypto.randomUUID(),date,title:'',content:'',mood:null,categoryId:null,tags:[],createdAt:null,updatedAt:null
  });
  let revision = recovery?1:0, committed = 0, timer, writing, deleting = false, closing = false, checkpoint = true, lastCheckpoint = 0;
  const status = el('span',{role:'status',id:'save-status'},recovery ? '복구한 초안 · 저장 전' : saved ? '저장 완료' : '작성 중');
  const stamp = el('span',{id:'save-time'});
  const count = el('span',{id:'character-count'});
  const metadata = el('div',{class:'entry-metadata stack'});
  const updateMetadata = () => metadata.replaceChildren(diaryMetadata(saved,validDate(draft.date)?draft.date:date,true),validDate(draft.date)?moonButton(app,draft.date):null);
  updateMetadata();
  const setStamp = () => { stamp.textContent = saved?.updatedAt ? '마지막 저장 '+new Date(saved.updatedAt).toLocaleTimeString('ko-KR') : ''; };
  setStamp();

  const dateInput = el('input',{id:'entry-date',type:'date',value:draft.date,min:'0001-01-01',max:'9999-12-31',required:true});
  const title = el('input',{id:'entry-title',value:draft.title,placeholder:'제목을 입력하세요 (선택)'});
  const content = el('textarea',{id:'entry-content',placeholder:'오늘의 이야기를 남겨 보세요.'},draft.content);
  const category = select([['','미분류'],...app.data.categories.map(c => [c.id,c.name])], draft.categoryId || '',
    value => change({categoryId:value || null}),{id:'entry-category'});
  const tagInput = el('input',{id:'entry-tag',list:'tag-suggestions',placeholder:'태그 입력 후 추가',autocomplete:'off'});
  tagInput.value=recovery?.pendingTag??'';
  const suggestions = el('datalist',{id:'tag-suggestions'});
  const tags = el('div',{class:'chips'});
  const moods = el('div',{class:'moods',role:'group','aria-label':'기분'});
  const deleteButton = button('일기 삭제',remove,{class:'danger'});
  const exportButton = button('TXT 내보내기',async () => {
    if (await flush() && saved) downloadText([saved],app.data.categories,saved.date);
  });
  const reader = button('본문 읽기',async () => {
    if (!await flush() || !saved) return;
    const mood = moodFor(saved.mood);
    await app.prompt(entryTitle(saved), [
      el('p',{class:'reader-orbit'},el('span',{class:'reader-star','data-mood-color':saved.mood||'none','aria-hidden':'true'},'✦'),
        '달 위상 · '+phaseForKey(saved.date).name),
      diaryMetadata(saved,saved.date),
      el('div',{class:'chips'},
        mood ? el('span',{class:'chip'},mood[1]+' '+mood[2]) : null,
        el('span',{class:'chip'},app.categoryName(saved.categoryId)),
        saved.tags.map(tag => el('span',{class:'chip'},'#'+tag))),
      el('p',{class:'diary-text reader-body'},saved.content)
    ],'닫기');
  });
  const memoryAction=button('',async()=>{
    if(!saved)return;
    const excluded=!app.data.memoryExclusions.some(item=>item.id===saved.id);
    memoryAction.disabled=true;
    try {await app.setMemoryExcluded(saved.id,excluded);updateActions();}
    catch(error){app.notify(error.message||'추억 설정을 저장하지 못했어요.');}
    finally {memoryAction.disabled=false;}
  });
  const updateActions = () => {
    deleteButton.hidden = exportButton.hidden = reader.hidden = memoryAction.hidden = !saved;
    memoryAction.textContent=app.data.memoryExclusions.some(item=>item.id===saved?.id)
      ?'추억 추천에 다시 포함':'추억 추천에서 제외';
  };
  updateActions();
  const updateCount = () => { count.textContent = [...draft.content].length+'자'; };
  updateCount();

  function drawMoods() {
    const focused = moods.contains(document.activeElement) ? document.activeElement.dataset.mood : null;
    moods.replaceChildren(...MOODS.map(([id,,phase,meaning]) => button(
      [el('span',{'aria-hidden':'true',class:'mood-orb','data-mood-color':id},'✦'),phase],
      () => { change({mood:draft.mood === id ? null : id}); drawMoods(); },
      {'data-mood':id,'aria-label':phase+' · '+meaning,'aria-pressed':String(draft.mood === id)}
    )));
    if (focused) [...moods.children].find(node => node.dataset.mood === focused)?.focus();
  }
  function drawTags() {
    tags.replaceChildren(...draft.tags.map(tag => button('#'+tag+' ×',() => {
      change({tags:draft.tags.filter(t => t !== tag)});
      drawTags();
      tagInput.focus();
    },{class:'chip','aria-label':tag+' 태그 삭제'})));
    suggestions.replaceChildren(...app.data.tags.filter(t => !draft.tags.some(tag => fold(tag) === t.key))
      .map(t => el('option',{value:t.name})));
  }
  function addTags() {
    if (!tagInput.value.trim()) return;
    const next = tagsFrom([...draft.tags,...tagInput.value.split(',')]);
    tagInput.value = '';
    if (JSON.stringify(next) !== JSON.stringify(draft.tags)) change({tags:next});
    drawTags();
    persist();
  }
  const fields = ['date','title','content','mood','categoryId','tags'];
  const equivalent = (left,right,key) => key==='tags'
    ? JSON.stringify(left.tags)===JSON.stringify(right.tags) : left[key]===right[key];
  function persist() {
    return writeDraft(draftKey,revision!==committed||tagInput.value.trim()
      ? {base:saved??null,date:saved?.date??date,draft,pendingTag:tagInput.value,time:Date.now()} : null);
  }
  function change(values) {
    if (Object.keys(values).every(key=>equivalent(draft,values,key))) return;
    Object.assign(draft,values);
    revision++;
    status.textContent = persist()?'작성 중':'작성 중 · 임시 복구 사본을 저장할 수 없어요.';
    status.classList.remove('error');
    clearTimeout(timer);
    timer = setTimeout(() => flush(false),700);
  }
  function failed(message) {
    status.textContent = '저장 실패 · '+message;
    status.classList.add('error');
    return false;
  }
  function commit(explicit=false) {
    if (!validDate(draft.date)) return Promise.resolve(failed('올바른 날짜를 선택해 주세요.'));
    if (revision === committed) return Promise.resolve(true);
    if (!saved && !draft.title.trim() && !draft.content.trim() && !draft.mood && !draft.categoryId && !draft.tags.length) {
      committed = revision;
      persist();
      status.textContent = '작성 중';
      return Promise.resolve(true);
    }
    if (saved && fields.every(key=>equivalent(saved,draft,key))) {
      committed = revision;
      persist();
      status.textContent = '저장 완료';
      status.classList.remove('error');
      return Promise.resolve(true);
    }
    const target = revision;
    const capture=checkpoint||explicit||Date.now()-lastCheckpoint>=300000;
    const previousTime = Date.parse(saved?.updatedAt);
    const time = new Date(Math.max(Date.now(),Number.isFinite(previousTime)?previousTime+1:0)).toISOString();
    const entry = {...draft,createdAt:saved?saved.createdAt??null:time,updatedAt:time};
    status.textContent = '저장 중';
    const entryTags = tagObjects(entry.tags);
    writing = saveEntry(app.db,entry,saved?.updatedAt ?? null,entryTags,capture?app.prefs.revisionLimit:0,saved??null).then(() => {
      const isNew = !saved;
      saved = entry;
      committed = target;
      persist();
      checkpoint=false;
      if(capture)lastCheckpoint=Date.now();
      app.putEntry(entry,entryTags,isNew);
      setStamp();
      updateActions();
      updateMetadata();
      status.textContent = revision === committed ? '저장 완료' : '작성 중';
      status.classList.remove('error');
      return true;
    }).catch(error => failed(error.name === 'ConstraintError'
      ? '이 날짜에 이미 일기가 있어요. 다른 날짜를 선택해 주세요.'
      : '저장 공간과 다른 탭의 변경 사항을 확인한 뒤 다시 시도해 주세요.'))
      .finally(() => { writing = null; });
    return writing;
  }
  async function flush(includePending = true) {
    if (deleting) return false;
    if (includePending) addTags();
    clearTimeout(timer);
    if (writing && !await writing) return false;
    if (deleting) return false;
    const result = await (writing || commit(includePending));
    return result && (!includePending || revision === committed || deleting || await flush());
  }
  async function remove() {
    if (!saved || deleting || closing) return;
    if (!await app.confirm('일기 삭제','이 일기는 휴지통으로 이동하며 30일 동안 복구할 수 있습니다.', '삭제')) return;
    if (deleting || closing) return;
    deleting = true;
    clearTimeout(timer);
    if (writing) await writing;
    try {
      await deleteEntry(app.db,saved);
      writeDraft(draftKey,null);
      app.removeEntry(saved);
      app.leaveEditor(saved.date,'일기를 삭제했어요.');
    } catch {
      failed('일기를 삭제하지 못했어요. 다른 탭의 변경 사항을 확인해 주세요.');
    } finally { deleting = false; }
  }
  let closeTask;
  function close() {
    if (deleting) return Promise.resolve(false);
    if(closeTask)return closeTask;
    closing=true;
    closeTask=flush().finally(()=>{closing=false;closeTask=null;});
    return closeTask;
  }
  const saveButton=button('저장',async()=>{
    if(saveButton.disabled||deleting)return;
    saveButton.disabled=true;
    const sequence=app.historySequence;
    try {
      if(!await close())return;
      if(!saved){failed('기록할 내용을 입력해 주세요.');return;}
      app.finishEditor(node,saved.date,wasExisting,sequence);
    } finally {if(node.isConnected)saveButton.disabled=false;}
  },{class:'primary'});
  dateInput.addEventListener('input',() => {change({date:dateInput.value});if(validDate(draft.date))updateMetadata();});
  title.addEventListener('input',() => change({title:title.value}));
  content.addEventListener('input',() => { change({content:content.value}); updateCount(); });
  tagInput.addEventListener('input',()=>{if(!persist())status.textContent='태그 입력 중 · 임시 복구 사본을 저장할 수 없어요.';});
  tagInput.addEventListener('keydown',event => {
    if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); addTags(); }
  });
  drawMoods();
  drawTags();
  const heading = el('h1',{},saved ? '일기 편집' : '새 일기');
  const focus=button('집중 작성',()=>{
    const on=node.classList.toggle('editor-focused');
    document.body.classList.toggle('writing-focus',on);
    focus.textContent=on?'집중 작성 종료':'집중 작성';
    focus.setAttribute('aria-pressed',String(on));
    if(on)content.focus({preventScroll:true});
  },{'aria-pressed':'false',class:'focus-switch'});
  const node = el('section',{class:'stack editor-composer'},
    el('div',{class:'row between editor-toolbar'},heading,el('div',{class:'row'},focus,button('돌아가기',() => app.back(),{class:'editor-back'}))),
    el('div',{class:'editor-writing stack'},
      el('div',{class:'entry-date-line'},field('날짜',dateInput)),
      field('제목',title),field('본문',content),
      el('div',{class:'row between editor-status'},el('small',{},status),el('small',{},count),el('small',{},stamp)),
      el('div',{class:'actions editor-save'},saveButton),
      el('div',{class:'stack editor-extras'},
        el('div',{class:'panel stack'},el('h3',{},'기분'),moods),
        el('details',{class:'panel editor-organization',open:true},el('summary',{},'카테고리 및 태그'),
          el('div',{class:'stack'},field('카테고리',category),field('태그',tagInput),suggestions,
            el('div',{class:'row'},button('태그 추가',addTags),tags))),
        el('details',{class:'panel editor-information',open:true},el('summary',{},'기록 정보'),metadata),
        el('div',{class:'actions'},deleteButton,exportButton,reader,memoryAction,button('수정 이력',async()=>{
          if(!saved||!await flush())return;
          await revisionDialog(app,saved,async version=>{
            const {title:restoredTitle,content:restoredContent,mood,categoryId,tags}=version;
            change({title:restoredTitle,content:restoredContent,mood,categoryId:app.data.categories.some(c=>c.id===categoryId)?categoryId:null,tags:[...tags]});
            title.value=draft.title;content.value=draft.content;category.value=draft.categoryId||'';
            drawMoods();drawTags();updateCount();await flush();
          });
        })))));
  return {node,flush,close,date:() => validDate(draft.date) ? draft.date : (saved?.date || date),
    hasChanges:() => revision !== committed || Boolean(tagInput.value.trim())};
}
