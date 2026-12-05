import {openDiary,readAll} from './database.js';
import {createNightSky} from './night-sky.js';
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
const views = {calendar:renderCalendar,records:renderRecords,search:renderSearch,settings:renderSettings};

function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREF_KEY));
    if (prefsValid(saved)) return saved;
  } catch { /* The default theme is also available when storage is disabled. */ }
  return {...DEFAULT_PREFS};
}
const app = {
  main, sky:createNightSky(), tab:'calendar', calendar:{}, query:'', editor:null, data:null, installEvent:null, registration:null,
  filters:{order:'desc',year:'',month:'',mood:'',category:'',tag:''},
  prefs:loadPrefs(),
  setCalendar(date) {
    const [year,month] = date.split('-').map(Number);
    this.calendar = {year,month,selected:date};
  },
  setPrefs(prefs) {
    this.prefs = {...prefs};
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
    if (isNew) this.sky.added(entry.id);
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
    this.sky.removed(entry);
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
    main.replaceChildren(this.editor?.node || views[this.tab](this));
    byId('today').hidden = this.tab !== 'calendar' || !!this.editor;
    for (const tab of document.querySelectorAll('[data-tab]')) {
      if (tab.dataset.tab === this.tab) tab.setAttribute('aria-current','page');
      else tab.removeAttribute('aria-current');
    }
  },
  openEditor(date) {
    if (this.editor) return;
    this.editor = makeEditor(this,date);
    this.render();
    this.focusMain();
  },
  leaveEditor(date,message) {
    this.editor = null;
    this.setCalendar(date);
    this.render();
    this.focusMain();
    if (message) this.notify(message);
  },
  async navigate(tab) {
    const editor = this.editor;
    if (editor && !await editor.close()) return;
    if (editor) this.setCalendar(editor.date());
    this.editor = null;
    this.tab = tab;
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
