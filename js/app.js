import {pendingDrafts,writeDraft} from './drafts.js';
import {cleanTrash,clearMemoryExclusions,openDiary,readAll,setMemoryExclusion} from './database.js';
import {renderGalaxyDetail,renderYear} from './universe.js';
import {MOOD_COLORS} from './galaxy.js';
import {renderCalendar} from './calendar.js';
import {makeEditor} from './editor.js';
import {renderRecords,renderSearch} from './records.js';
import {renderObservatory} from './observatory.js';
import {renderOrbit} from './orbit.js';
import {createMemoryState} from './memory-model.js';
import {renderMemoryUniverse} from './recap.js';
import {renderSettings} from './settings.js';
import {button,byId,DEFAULT_PREFS,el,localDate,prefsValid} from './utils.js';

const PREF_KEY = 'star-diary-settings';
const main = byId('main');
const notice = byId('notice');
const dialog = byId('dialog');
const systemTheme = matchMedia('(prefers-color-scheme:dark)');
const routeSession = crypto.randomUUID();
history.scrollRestoration = 'manual';
const views = {calendar:renderCalendar,records:renderRecords,orbit:renderOrbit,search:renderSearch,observatory:renderObservatory,recap:renderMemoryUniverse,settings:renderSettings};

function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREF_KEY));
    if (prefsValid(saved)) return {...DEFAULT_PREFS,...saved};
  } catch { /* The default theme is also available when storage is disabled. */ }
  return {...DEFAULT_PREFS};
}
const app = {
  main, sceneCleanups:[], starEffects:new Map(),celestialEffects:new Map(), universe:null, universeYear:null, yearScroll:0, tab:'calendar', calendar:{}, query:'', editor:null, data:null, installEvent:null, registration:null,
  filters:{order:'desc',year:'',month:'',mood:'',category:'',tag:''},
  prefs:loadPrefs(),
  memory:createMemoryState(), recapRoute:null, memoryId:null,
  orbitRoute:{menu:'countdowns',id:null}, orbitOrder:'date', wishQuery:'',
  setCalendar(date) {
    const [year,month] = date.split('-').map(Number);
    this.calendar = {year,month,selected:date};
  },
  setPrefs(prefs) {
    this.prefs = {...DEFAULT_PREFS,...prefs};
    this.applyPrefs();
    try { localStorage.setItem(PREF_KEY,JSON.stringify(this.prefs)); return true; }
    catch { return false; }
  },
  applyPrefs() {
    const theme = this.prefs.theme === 'system' ? (systemTheme.matches ? 'dark' : 'light') : this.prefs.theme;
    document.documentElement.dataset.theme = theme;
    const root=document.documentElement;
    root.dataset.size = this.prefs.size;
    root.dataset.preset=this.prefs.cosmicPreset;
    root.dataset.stars=this.prefs.backgroundStars?'on':'off';
    root.dataset.nebula=this.prefs.nebula?'on':'off';
    root.dataset.leading=this.prefs.bodyLeading;
    root.dataset.recordView=this.prefs.recordView;
    root.dataset.motion=this.prefs.galaxyMotion?'on':'off';
    document.querySelector('meta[name=theme-color]').content = theme === 'dark' ? '#050711' : '#F6F4EF';
  },
  async refresh() { this.data = await readAll(this.db,false); },
  categoryName(id) { return this.data.categories.find(c => c.id === id)?.name || '미분류'; },
  putEntry(entry,tags,isNew) {
    if (isNew) this.starEffects.set(entry.date,'add');
    const previous = this.data.entries.find(item=>item.id===entry.id);
    if (previous && previous.date!==entry.date) this.starEffects.delete(previous.date);
    if (!this.persistenceRequested && navigator.storage?.persist) {
      this.persistenceRequested = true;
      navigator.storage.persist().catch(() => {});
    }
    this.data.entries = [...this.data.entries.filter(e => e.id !== entry.id),entry];
    const names = new Map(this.data.tags.map(t => [t.key,t]));
    for (const tag of tags) names.set(tag.key,tag);
    this.data.tags = [...names.values()].sort((a,b) => a.name.localeCompare(b.name,'ko'));
  },
  removeEntry(entry) {
    this.starEffects.set(entry.date,{color:MOOD_COLORS[entry.mood]||MOOD_COLORS.none});
    this.data.entries = this.data.entries.filter(item => item.id !== entry.id);
    this.data.memoryExclusions=this.data.memoryExclusions.filter(item=>item.id!==entry.id);
  },
  async setMemoryExcluded(id,excluded) {
    await setMemoryExclusion(this.db,id,excluded);
    this.data.memoryExclusions=this.data.memoryExclusions.filter(item=>item.id!==id);
    if(excluded)this.data.memoryExclusions.push({id});
  },
  async clearMemoryExcluded() {
    await clearMemoryExclusions(this.db);
    this.data.memoryExclusions=[];
  },
  notify(message,className) {
    notice.replaceChildren(el('p',{class:className},message));
    notice.hidden = false;
    if (this.registration?.waiting) this.announceUpdate(true);
  },
  focusMain() {
    window.scrollTo(0,0);
    main.focus({preventScroll:true});
  },
  render() {
    if (!this.data) return;
    for (const cleanup of this.sceneCleanups.splice(0)) cleanup();
    const view = this.tab==='calendar' && this.universe==='year' ? renderYear :
      this.tab==='calendar' && this.universe==='galaxy' ? renderGalaxyDetail : views[this.tab];
    main.dataset.motion = this.prefs.galaxyMotion ? 'on' : 'off';
    main.dataset.view=this.editor?'editor':this.tab;
    document.body.classList.toggle('writing-focus',!!this.editor?.node.classList.contains('editor-focused'));
    document.body.classList.toggle('has-quick-write',!this.editor&&this.tab==='calendar'&&!this.universe&&this.prefs.quickWrite==='floating');
    main.replaceChildren(this.editor?.node || view(this));
    byId('settings-back').hidden=this.tab!=='settings';
    byId('open-settings').hidden=this.tab==='settings';
    byId('today').hidden = this.tab !== 'calendar' || !!this.editor || !!this.universe;
    for (const tab of document.querySelectorAll('[data-tab]')) {
      if (tab.dataset.tab === (this.tab==='search'?'records':this.tab)) tab.setAttribute('aria-current','page');
      else tab.removeAttribute('aria-current');
    }
  },
  updateRoute(push=false) {
    const state={diary:routeSession,tab:this.tab,universe:this.universe,year:this.universeYear,
      date:this.calendar.selected,sheet:!!this.galaxySheet,scroll:push?0:window.scrollY,orbit:this.orbitRoute,scope:this.searchScope??null,recap:this.recapRoute,memoryId:this.memoryId,editorDate:this.editor?.date()??null};
    history[push?'pushState':'replaceState'](state,'');
  },
  openMemory(id) {
    this.tab='recap';
    this.universe=null;
    this.recapRoute=null;
    this.memoryId=id;
    this.updateRoute(true);
    this.render();
    this.focusMain();
  },
  openRecap(year,month) {
    this.tab='recap';
    this.universe=null;
    this.memoryId=null;
    this.recapRoute={year,month,slide:0};
    this.updateRoute(true);
    this.render();
    this.focusMain();
  },
  openAnalyticsResults(scope) {
    this.tab='search';
    this.universe=null;
    this.searchScope=scope;
    this.scopedQuery='';
    this.updateRoute(true);
    this.render();
    this.focusMain();
  },
  openOrbit(menu,id=null) {
    if (this.tab==='orbit'&&this.orbitRoute.menu===menu&&this.orbitRoute.id===id) return;
    this.updateRoute();
    this.tab='orbit';
    this.universe=null;
    this.galaxySheet=false;
    this.orbitRoute={menu,id};
    this.updateRoute(true);
    this.render();
    this.focusMain();
  },
  closeOrbitDetail(menu,group) {
    this.orbitRoute={menu,id:null};
    this.updateRoute();
    this.render();
    this.focusMain();
    if(group) byId('wish-group-'+group)?.scrollIntoView({block:'start'});
  },
  openUniverse(view,date) {
    this.updateRoute();
    this.tab='calendar';
    this.galaxySheet=false;
    if(view==='year') {
      this.universeYear=this.calendar.year;
      this.yearScroll=0;
    }
    if(date) this.setCalendar(date);
    this.universe=view;
    this.updateRoute(true);
    this.render();
    this.focusMain();
  },
  openEditor(date,recovery=null) {
    if (this.editor) return;
    if(this.saveFeedback?.parentNode===notice){
      this.saveFeedback.remove();
      notice.hidden=!notice.childElementCount;
    }
    this.updateRoute();
    this.editor = makeEditor(this,date,recovery);
    this.updateRoute(true);
    this.render();
    this.focusMain();
  },
  finishEditor(node,date,existing,sequence) {
    if(this.editor?.node===node&&this.historySequence===sequence) {
      document.activeElement?.blur();
      this.editor=null;
      this.returnDate=date;
      this.updateRoute();
      history.back();
    }
    const message=existing?'기록이 저장되었습니다.':'별이 기록되었습니다.';
    this.notify(message,'save-feedback');
    const feedback=this.saveFeedback=notice.firstElementChild;
    setTimeout(()=>{
      if(feedback.parentNode!==notice)return;
      feedback.remove();
      notice.hidden=!notice.childElementCount;
    },1800);
  },
  leaveEditor(date,message) {
    this.editor = null;
    this.returnDate=date;
    this.back();
    if (message) this.notify(message);
  },
  back() {
    if(this.galaxySheet&&!this.editor){history.back();return;}
    if (this.exiting) return;
    const surface=!this.editor&&this.universe==='galaxy'&&this.prefs.galaxyMotion&&
      !matchMedia('(prefers-reduced-motion: reduce)').matches && main.querySelector('.galaxy-surface');
    if(!surface) { history.back(); return; }
    const animation=surface.animate([{transform:'scale(1)',opacity:1},{transform:'scale(.82)',opacity:0.25}],
      {duration:480,easing:'ease-in',fill:'forwards'});
    const original=history.state;
    this.exiting=animation;
    animation.finished.then(()=>{
      if(surface.isConnected&&history.state?.universe===original.universe&&history.state?.date===original.date) history.back();
      else animation.cancel();
    }).catch(()=>{}).finally(()=>{if(this.exiting===animation)this.exiting=null;});
  },
  async handleHistory(state) {
    if(dialog.open) {
      this.updateRoute(true);
      if(dialog.dataset.busy!=='true') dialog.close('cancel');
      return;
    }
    const editor=this.editor;
    const sequence=(this.historySequence||0)+1;
    this.historySequence=sequence;
    if (editor) this.historySave ??= editor.close().finally(()=>{this.historySave=null;});
    const saved=!editor||await this.historySave;
    if(sequence!==this.historySequence) return;
    if(!saved) {
      if (this.editor===editor) this.updateRoute(true);
      return;
    }
    if (state?.diary!==routeSession) {
      this.tab='calendar';
      this.universe=null;
      this.galaxySheet=false;
      this.setCalendar(this.returnDate||localDate());
    } else {
      this.tab=state.tab;
      this.recapRoute=state.recap??null;
      this.memoryId=state.memoryId??null;
      this.searchScope=state.scope;
      this.orbitRoute=state.orbit??{menu:'countdowns',id:null};
      this.universe=state.universe;
      this.galaxySheet=!!state.sheet;
      this.universeYear=state.year;
      this.setCalendar(editor?.date()||this.returnDate||state.date);
    }
    this.returnDate=null;
    this.editor=state?.diary===routeSession&&state.editorDate?makeEditor(this,state.editorDate):null;
    this.render();
    this.focusMain();
    if(this.universe==='year'&&!this.editor)window.scrollTo(0,this.yearScroll);
    else if(!this.editor&&state?.diary===routeSession)window.scrollTo(0,state.scroll||0);
    this.updateRoute();
  },
  async navigate(tab) {
    const editor = this.editor;
    if (editor && (!await editor.close()||this.editor!==editor)) return;
    if (editor) this.setCalendar(editor.date());
    if(!editor)this.updateRoute();
    const push=!editor&&(this.tab!==tab||!!this.universe||tab==='orbit'&&!!this.orbitRoute.id||tab==='recap'&&!!(this.recapRoute||this.memoryId));
    this.editor = null;
    this.universe=null;
    this.galaxySheet=false;
    this.tab = tab;
    this.recapRoute=null;
    this.memoryId=null;
    this.searchScope=null;
    if(tab==='orbit') this.orbitRoute={menu:this.orbitRoute.menu,id:null};
    this.updateRoute(push);
    this.render();
    this.focusMain();
  },
  prompt(title,children,action,validate = () => true,{cancel=true}={}) {
    if (dialog.open) return Promise.resolve(false);
    return new Promise(resolve => {
      const dismiss=button('취소',()=>dialog.close('cancel'),{autofocus:true});
      const accept=button(action,async ()=>{
        if(dialog.dataset.busy==='true')return;
        dialog.dataset.busy='true';
        accept.disabled=dismiss.disabled=true;
        try {if(await validate())dialog.close('accept');}
        finally {
          delete dialog.dataset.busy;
          accept.disabled=dismiss.disabled=false;
        }
      },{class:'primary',autofocus:!cancel});
      const guard=event=>{if(dialog.dataset.busy==='true')event.preventDefault();};
      dialog.replaceChildren(el('div',{class:'stack'},el('h2',{id:'dialog-title'},title),children,
        el('div',{class:'row between'},cancel?dismiss:null,accept)));
      dialog.addEventListener('cancel',guard);
      dialog.addEventListener('close',() => {
        const accepted = dialog.returnValue === 'accept';
        dialog.removeEventListener('cancel',guard);
        dialog.replaceChildren();
        resolve(accepted);
        queueMicrotask(checkLocalDay);
      },{once:true});
      dialog.returnValue = 'cancel';
      dialog.showModal();
    });
  },
  confirm(title,message,action) { return this.prompt(title,[el('p',{},message)],action); },
  async install() {
    const event = this.installEvent;
    if (!event) return;
    await event.prompt();
    this.installEvent = null;
    if (!this.editor && this.tab === 'settings') this.render();
  },
  announceUpdate(keepNotice = false) {
    if (!this.registration?.waiting || notice.querySelector('#apply-update')) return;
    const apply = button('저장 후 업데이트',async () => {
      apply.disabled = true;
      const editor = this.editor;
      if (editor && !await editor.close()) {
        apply.disabled = false;
        return;
      }
      if (!this.registration.waiting) {
        apply.disabled = false;
        return;
      }
      this.reloadOnUpdate = true;
      this.registration.waiting.postMessage('APPLY_UPDATE');
    },{id:'apply-update'});
    if (!keepNotice) notice.replaceChildren();
    notice.append(el('div',{class:'row between'},el('p',{},'새 버전이 준비되었어요.'),apply));
    notice.hidden = false;
  }
};

async function registerOffline() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.register('./sw.js');
    app.registration = registration;
    app.announceUpdate();
    registration.addEventListener('updatefound',() => {
      const worker = registration.installing;
      worker?.addEventListener('statechange',() => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) app.announceUpdate();
      });
    });
    navigator.serviceWorker.addEventListener('controllerchange',async () => {
      if (app.reloadOnUpdate && (!app.editor || await app.editor.flush())) location.reload();
    });
  } catch { app.notify('오프라인 파일을 저장하지 못했어요. 온라인에서 다시 열어 주세요.'); }
}
app.setCalendar(localDate());
app.updateRoute();
window.addEventListener('popstate',event=>app.handleHistory(event.state));
app.applyPrefs();
systemTheme.addEventListener('change',() => app.applyPrefs());
window.addEventListener('beforeinstallprompt',event => {
  event.preventDefault();
  app.installEvent = event;
  if (!app.editor && app.tab === 'settings') app.render();
});
window.addEventListener('appinstalled',() => {
  app.installEvent = null;
  if (!app.editor && app.tab === 'settings') app.render();
});
document.addEventListener('visibilitychange',() => {
  if (document.hidden) app.editor?.flush();
  else {
    checkLocalDay();
    app.registration?.update().catch(() => {});
  }
});
let displayedDay=localDate();
let displayedOffset=new Date().getTimezoneOffset();
let dayTimer;
function checkLocalDay() {
  clearTimeout(dayTimer);
  const now=new Date();
  const today=localDate(now);
  if((today!==displayedDay||now.getTimezoneOffset()!==displayedOffset)&&!app.editor&&!dialog.open&&app.data) {
    displayedDay=today;
    displayedOffset=now.getTimezoneOffset();
    const scroll=window.scrollY;
    if(app.tab==='calendar'||app.tab==='orbit'||app.tab==='observatory'||app.tab==='recap') {
      app.render();
      window.scrollTo(0,scroll);
    }
  }
  const midnight=new Date(now);
  midnight.setHours(24,0,0,0);
  dayTimer=setTimeout(checkLocalDay,Math.min(60_000,midnight-now+50));
}
window.addEventListener('focus',checkLocalDay);
checkLocalDay();
window.addEventListener('pagehide',() => app.editor?.flush());
window.addEventListener('beforeunload',event => {
  if (app.editor?.hasChanges()) {
    app.editor.flush();
    event.preventDefault();
    event.returnValue = true;
  }
});
const viewport = window.visualViewport;
let unoccluded = {width:innerWidth,height:innerHeight};
const checkKeyboard = () => {
  const field = document.activeElement?.matches('textarea,input:not([type=file])');
  const height = viewport?.height || innerHeight;
  if (unoccluded.width !== innerWidth || !field && height >= unoccluded.height) {
    unoccluded = {width:innerWidth,height};
  }
  document.body.classList.toggle('keyboard',Boolean(field && (unoccluded.height-height > 100 || height < 490)));
};
viewport?.addEventListener('resize',checkKeyboard);
window.addEventListener('resize',checkKeyboard);
document.addEventListener('focusin',checkKeyboard);
document.addEventListener('focusout',() => requestAnimationFrame(checkKeyboard));
byId('today').addEventListener('click',() => {
  app.setCalendar(localDate());
  app.updateRoute();
  app.render();
});
byId('open-settings').addEventListener('click',()=>app.navigate('settings'));
byId('settings-back').addEventListener('click',()=>app.back());
for (const tab of document.querySelectorAll('[data-tab]')) {
  tab.addEventListener('click',() => app.navigate(tab.dataset.tab));
}

function showPendingDrafts() {
  const drafts=pendingDrafts();
  if(!drafts.length){notice.hidden=true;return;}
  const open=async record=>{
    await app.refresh();
    const current=app.data.entries.find(entry=>entry.id===record.draft.id);
    const occupied=app.data.entries.some(entry=>entry.date===record.draft.date&&entry.id!==record.draft.id);
    // An interrupted save can have committed before the recovery copy was removed.
    const same=current&&['date','title','content','mood','categoryId','tags'].every(key=>
      JSON.stringify(current[key])===JSON.stringify(record.draft[key]));
    if(same&&!record.pendingTag){
      writeDraft(record.key,null);showPendingDrafts();return;
    }
    if(occupied||JSON.stringify(current??null)!==JSON.stringify(record.base)){
      const copied=el('textarea',{readonly:true,rows:8,'aria-label':'복구할 본문'},record.draft.content);
      const remove=await app.prompt('초안과 저장된 일기가 달라요',[
        el('p',{},'다른 날짜의 일기나 새로 저장된 버전을 덮어쓰지 않았어요. 필요한 제목과 본문을 복사해 주세요.'),
        el('p',{},record.draft.title),copied
      ],'초안 삭제');
      if(remove) writeDraft(record.key,null);
      showPendingDrafts();return;
    }
    app.openEditor(record.date,record);
    notice.hidden=true;
  };
  notice.replaceChildren(el('p',{},'저장되지 않은 초안이 있어요.'),
    ...drafts.map(record=>button('초안 복구 · '+(record.draft.date||record.date),()=>void open(record).catch(()=>app.notify('초안을 열지 못했어요. 다시 시도해 주세요.')))));
  notice.hidden=false;
}

try {
  app.db = await openDiary();
  await cleanTrash(app.db).catch(()=>{});
  await app.refresh();
  app.render();
  showPendingDrafts();
  registerOffline();
} catch (error) {
  main.replaceChildren(el('div',{class:'panel stack'},el('h1',{},'일기를 열 수 없어요'),
    el('p',{class:'error',role:'alert'},error.message || '브라우저 저장공간을 확인해 주세요.'),
    button('다시 시도',() => location.reload())));
}
