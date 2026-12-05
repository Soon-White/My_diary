import {openDiary,readAll} from './database.js';
import {renderGalaxyDetail,renderYear} from './universe.js';
import {MOOD_COLORS} from './galaxy.js';
import {renderCalendar} from './calendar.js';
import {makeEditor} from './editor.js';
import {renderRecords,renderSearch} from './records.js';
import {renderSettings} from './settings.js';
import {button,byId,DEFAULT_PREFS,el,localDate,prefsValid} from './utils.js';

const PREF_KEY = 'star-diary-settings';
const main = byId('main');
const notice = byId('notice');
const dialog = byId('dialog');
const systemTheme = matchMedia('(prefers-color-scheme:dark)');
const routeSession = crypto.randomUUID();
history.scrollRestoration = 'manual';
const views = {calendar:renderCalendar,records:renderRecords,search:renderSearch,settings:renderSettings};

function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREF_KEY));
    if (prefsValid(saved)) return {...DEFAULT_PREFS,...saved};
  } catch { /* The default theme is also available when storage is disabled. */ }
  return {...DEFAULT_PREFS};
}
const app = {
  main, sceneCleanups:[], starEffects:new Map(), universe:null, universeYear:null, yearScroll:0, tab:'calendar', calendar:{}, query:'', editor:null, data:null, installEvent:null, registration:null,
  filters:{order:'desc',year:'',month:'',mood:'',category:'',tag:''},
  prefs:loadPrefs(),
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
    document.documentElement.dataset.size = this.prefs.size;
    document.querySelector('meta[name=theme-color]').content = theme === 'dark' ? '#0B1020' : '#EEF1F8';
  },
  async refresh() { this.data = await readAll(this.db); },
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
  },
  notify(message) {
    notice.replaceChildren(el('p',{},message));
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
    main.replaceChildren(this.editor?.node || view(this));
    byId('today').hidden = this.tab !== 'calendar' || !!this.editor || !!this.universe;
    for (const tab of document.querySelectorAll('[data-tab]')) {
      if (tab.dataset.tab === this.tab) tab.setAttribute('aria-current','page');
      else tab.removeAttribute('aria-current');
    }
  },
  updateRoute(push=false) {
    const state={diary:routeSession,tab:this.tab,universe:this.universe,year:this.universeYear,
      date:this.calendar.selected,editorDate:this.editor?.date()??null};
    history[push?'pushState':'replaceState'](state,'');
  },
  openUniverse(view,date) {
    this.updateRoute();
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
  openEditor(date) {
    if (this.editor) return;
    this.updateRoute();
    this.editor = makeEditor(this,date);
    this.updateRoute(true);
    this.render();
    this.focusMain();
  },
  leaveEditor(date,message) {
    this.editor = null;
    this.returnDate=date;
    this.back();
    if (message) this.notify(message);
  },
  back() {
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
      this.setCalendar(this.returnDate||localDate());
    } else {
      this.tab=state.tab;
      this.universe=state.universe;
      this.universeYear=state.year;
      this.setCalendar(editor?.date()||this.returnDate||state.date);
    }
    this.returnDate=null;
    this.editor=state?.diary===routeSession&&state.editorDate?makeEditor(this,state.editorDate):null;
    this.updateRoute();
    this.render();
    this.focusMain();
    if(this.universe==='year'&&!this.editor) window.scrollTo(0,this.yearScroll);
  },
  async navigate(tab) {
    const editor = this.editor;
    if (editor && !await editor.close()) return;
    if (editor) this.setCalendar(editor.date());
    const push=!editor&&(this.tab!==tab||!!this.universe);
    this.editor = null;
    this.universe=null;
    this.tab = tab;
    this.updateRoute(push);
    this.render();
    this.focusMain();
  },
  prompt(title,children,action,validate = () => true) {
    if (dialog.open) return Promise.resolve(false);
    return new Promise(resolve => {
      dialog.replaceChildren(el('div',{class:'stack'},el('h2',{id:'dialog-title'},title),children,
        el('div',{class:'row between'},button('취소',() => dialog.close('cancel'),{autofocus:true}),
          button(action,() => { if (validate()) dialog.close('accept'); },{class:'primary'}))));
      dialog.addEventListener('close',() => {
        const accepted = dialog.returnValue === 'accept';
        dialog.replaceChildren();
        resolve(accepted);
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
  else app.registration?.update().catch(() => {});
});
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
for (const tab of document.querySelectorAll('[data-tab]')) {
  tab.addEventListener('click',() => app.navigate(tab.dataset.tab));
}

try {
  app.db = await openDiary();
  await app.refresh();
  app.render();
  registerOffline();
} catch (error) {
  main.replaceChildren(el('div',{class:'panel stack'},el('h1',{},'일기를 열 수 없어요'),
    el('p',{class:'error',role:'alert'},error.message || '브라우저 저장공간을 확인해 주세요.'),
    button('다시 시도',() => location.reload())));
}
