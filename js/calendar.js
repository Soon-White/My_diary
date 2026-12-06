import {backupNotice} from './backup-center.js';
import {button,dateObject,el,formatDate,localDate,monthLength,pad} from './utils.js';
import {renderGalaxyHome} from './universe.js';
import {moonButton} from './moon.js';
import {memoryWidget} from './memories.js';
import {renderOrbitWidgets} from './orbit.js';
import {entryCard} from './records.js';

export function renderCalendar(app) {
  const {year,month,selected} = app.calendar;
  const prefix = String(year).padStart(4,'0')+'-'+pad(month);
  const entries = new Map(app.data.entries.filter(entry => entry.date.startsWith(prefix)).map(entry => [entry.date,entry]));
  const today = localDate();
  const days = Array.from({length:dateObject(year,month,1).getDay()}, () => el('span',{'aria-hidden':'true'}));
  const dayButtons = new Map();
  const detail = el('section',{class:'panel stack','aria-label':'선택한 날짜의 일기'});
  const renderDetail = date => {
    const entry = entries.get(date);
    const action=detail.closest('.cosmic-home')?.querySelector('#home-write');
    if(action)action.textContent=entry?'일기 편집':'일기 쓰기';
    detail.replaceChildren(el('h2',{},formatDate(date)), moonButton(app,date), entry
      ? entryCard(app,entry)
      : el('p',{class:'muted'},'아직 이 날의 별은 기록되지 않았어요.'));
  };
  for (let day = 1; day <= monthLength(year,month); day++) {
    const key = prefix+'-'+pad(day);
    const written = entries.has(key);
    const control = button(String(day),() => {
      dayButtons.get(app.calendar.selected)?.setAttribute('aria-pressed','false');
      app.calendar.selected = key;
      app.updateRoute();
      control.setAttribute('aria-pressed','true');
      renderDetail(key);
    }, {class:key === today ? 'today' : '', 'aria-label':formatDate(key)+(written ? ', 일기 있음' : ''),
      'aria-pressed':String(key === selected),'aria-current':key === today ? 'date' : null});
    if (written) control.append(el('span',{class:'star','aria-hidden':'true'},'✦'));
    dayButtons.set(key,control);
    days.push(control);
  }
  renderDetail(selected);
  function move(offset) {
    const date = dateObject(year,month+offset,1);
    if (date.getFullYear() < 1 || date.getFullYear() > 9999) return;
    const day = Math.min(Number(selected.slice(-2)),monthLength(date.getFullYear(),date.getMonth()+1));
    app.setCalendar(localDate(dateObject(date.getFullYear(),date.getMonth()+1,day)));
    app.updateRoute();
    app.render();
    app.main.querySelector(offset < 0 ? '#prev-month' : '#next-month')?.focus();
  }
  const calendar=el('section',{class:'panel calendar','aria-label':'월간 달력'},
    el('div',{class:'row between month'},
      button('‹',() => move(-1),{id:'prev-month','aria-label':'이전 달',disabled:year===1 && month===1}),
      el('h2',{'aria-live':'polite'},year+'년 '+month+'월'),
      button('›',() => move(1),{id:'next-month','aria-label':'다음 달',disabled:year===9999 && month===12})),
    el('div',{class:'week'},[...'일월화수목금토'].map(day => el('span',{},day))),
    el('div',{class:'days'},days),
    el('p',{class:'month-count muted'},'이 달에 '+entries.size+'개의 별을 기록했어요.'));
  const widgets={
    moon:()=>app.prefs.homeMoon?el('section',{class:'home-moon-band'},moonButton(app,today,'오늘의 달',new Date())):null,
    countdown:()=>renderOrbitWidgets(app,'countdown'),memory:()=>memoryWidget(app),
    calendar:()=>calendar,preview:()=>detail,wish:()=>renderOrbitWidgets(app,'wish')
  };
  const quick=app.prefs.quickWrite!=='off'?button('오늘의 별을 기록하기',()=>app.openEditor(today),
    {class:'primary home-quick '+(app.prefs.quickWrite==='floating'?'floating':''),id:'home-quick-write'}):null;
  return el('div',{class:'stack cosmic-home'},renderGalaxyHome(app),quick,backupNotice(app),
    el('div',{class:'stack home-widgets'},app.prefs.homeOrder.map(key=>{
      const widget=widgets[key]();
      if(widget)widget.dataset.widget=key;
      return widget;
    })),
    button(entries.has(selected)?'일기 편집':'일기 쓰기',()=>app.openEditor(app.calendar.selected),{class:'primary',id:'home-write'}));
}
