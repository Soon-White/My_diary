import {analyticsIndex,entryLengths,growthVolumes,habits,inRange,lengthBand,monthRange,monthlyVolumes,needsLengthPreparation,orbitSummary,prepareLengths,
  PERIODS,previousRange,SECTIONS,selectRange,streaks,summarize,usageGroups,WEEKDAYS,yearCells,yearlyVolumes,yearRange} from './analytics.js';
import {button,el,entryTitle,field,formatDate,localDate,MOODS,moodFor,pad,select,validDate} from './utils.js';

const number=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:1});
const n=value=>number.format(value);
const percent=value=>n(value)+'%';
const dateText=date=>date?formatDate(date):'—';
const dateRange=range=>range.start+' ~ '+range.end;
const empty=()=>el('p',{class:'muted'},'표시할 기록이 없어요.');
const choices=(label,id,options,value,change)=>field(label,select(options,value,change,{id}));
const dateInput=(label,id,value)=>field(label,el('input',{type:'date',id,value,min:'0001-01-01',max:'9999-12-31'}));

function readout(label,value,icon) {
  return el('div',{class:'observatory-stat'},el('dt',{},icon?el('span',{'aria-hidden':'true'},icon+' '):null,el('span',{},label)),el('dd',{},value));
}
function detail(app,state,id,title,factory) {
  if(app.prefs.observatoryHidden.includes(id))return null;
  const open=state.open[id]??['summary','heat','volume'].includes(id);
  const body=el('div',{class:'observatory-content stack'});
  const section=el('details',{class:'panel observatory-section',id:'observation-'+id,open},
    el('summary',{},el('h2',{},title)),body);
  function load(){if(section.open&&!body.hasChildNodes())body.append(factory());}
  section.addEventListener('toggle',()=>{state.open[id]=section.open;load();});
  load();
  return section;
}

function summaryView(stats,run,range) {
  const cards=[
    ['저장된 일기',n(stats.count)+'개','✦'],['누적 본문',n(stats.words)+'자','☾'],
    ['평균 일기 길이',n(stats.average)+'자'],['가장 긴 일기',stats.longest?n(stats.longestCount)+'자':'—'],
    ['가장 짧은 일기',stats.count?n(stats.minCount)+'자':'—'],['기록률',percent(stats.rate)],
    ['기록한 날짜',n(stats.recorded)+'일'],['기록하지 않은 날짜',n(stats.missing)+'일'],
    ['현재 연속 · 전체',n(run.current)+'일'],['최장 연속 · 전체',n(run.longest?.days||0)+'일'],
    ['최초 일기',stats.first?.date||'—'],['최근 일기',stats.last?.date||'—'],
    ['기록이 있는 월',n(stats.months)+'개월'],['기록이 있는 연도',n(stats.years)+'개']
  ];
  return el('div',{class:'stack'},el('p',{class:'muted'},range?dateRange(range):'기간을 선택해 주세요.'),
    el('dl',{class:'observatory-stats',id:'core-stats'},cards.map(args=>readout(...args))),
    el('p',{class:'muted'},'오늘까지 '+n(stats.days)+'일이 집계 대상이에요. 미래 일기 '+n(stats.future)+'개는 저장 개수에 포함되며 기록률과 연속 기록에서는 제외돼요.'));
}

function heatView(app,state,index,today,mode) {
  const panel=el('div',{class:'stack'});
  const region=el('div',{class:'stack'});
  const details=el('div',{class:'heat-preview stack','aria-live':'polite'});
  const year=el('input',{type:'number',inputmode:'numeric',min:1,max:9999,value:state.heatYear,id:'heat-year'});
  const todayYear=Number(today.slice(0,4));
  const direct=dateInput('날짜 선택','heat-date',state.heatDate);
  const directInput=direct.querySelector('input');
  const totals=el('p',{class:'muted',id:'heat-year-total'});
  const modes=[['written','작성 여부'],['length','본문 글자 수'],['mood','기분별 색상']];
  const modeSelect=choices('셀 색상','heat-mode',modes,state.heatMode,value=>{state.heatMode=value;draw();});
  const layoutSelect=choices('히트맵 보기','heat-layout',[['annual','연간 한눈에'],['monthly','월별 확대']],
    state.heatLayout,value=>{state.heatLayout=value;draw();});
  const nav=el('div',{class:'row between'},
    button('‹',()=>setYear(state.heatYear-1),{'aria-label':'히트맵 이전 연도'}),
    field('히트맵 연도',year),
    button('›',()=>setYear(state.heatYear+1),{'aria-label':'히트맵 다음 연도'}),
    button('현재 연도',()=>setYear(todayYear)));
  const legends={
    written:[['empty','미작성'],['written','작성 완료']],
    length:[['empty','미작성'],['zero','0자'],['small','1~100자'],['medium','101~300자'],['large','301~600자'],['largest','601자 이상']],
    mood:[['empty','미작성'],...MOODS.map(([id,,,meaning])=>[id,meaning]),['none','기분 미선택']]
  };
  function setYear(next,keep=false) {
    if(!Number.isInteger(next)||next<1||next>9999) { year.value=state.heatYear;return; }
    state.heatYear=next;
    year.value=next;
    if(!keep)state.heatDate=next===todayYear?today:yearRange(next).start;
    draw();
  }
  function showDate(date) {
    state.heatDate=date;
    directInput.value=date;
    for(const node of region.querySelectorAll('[aria-pressed=true]'))node.setAttribute('aria-pressed','false');
    region.querySelector('[data-date="'+date+'"]')?.setAttribute('aria-pressed','true');
    const entry=index.byDate.get(date), mood=moodFor(entry?.mood);
    details.replaceChildren(el('h3',{},formatDate(date)),
      entry?el('div',{class:'stack'},el('strong',{},entryTitle(entry)),
        el('p',{class:'muted'},'작성 완료 · 본문 '+n(entryLengths(entry)[mode])+'자 · '+(mood?mood[1]+' '+mood[3]:'기분 미선택')),
        el('p',{class:'muted'},app.categoryName(entry.categoryId)+(entry.tags.length?' · #'+entry.tags.join(' #'):''))):
        el('p',{class:'muted'},date>today?'미래 날짜 · 아직 일기가 없어요.':'아직 이 날짜의 일기가 없어요.'),
      button(entry?'일기 열기':'이 날짜에 일기 쓰기',()=>app.openEditor(date),{class:'primary'}));
  }
  function dayCell(cell,monthly=false) {
    const color=state.heatMode==='length'?lengthBand(cell.entry,mode):
      cell.entry?(state.heatMode==='mood'?cell.entry.mood||'none':'written'):'empty';
    const node=button(monthly?String(cell.day):'',()=>showDate(cell.date),{
      class:'heat-cell','data-color':color,'data-date':cell.date,'data-future':cell.future?'true':null,
      'aria-current':cell.today?'date':null,'aria-pressed':String(cell.date===state.heatDate),
      'aria-label':formatDate(cell.date)+(cell.entry?' · 작성 완료':' · 미작성')+(cell.future?' · 미래':''),
      tabindex:monthly?null:'-1'
    });
    if(!monthly) {node.style.gridColumn=String(cell.week+2);node.style.gridRow=String(cell.weekday+1);}
    else if(cell.day===1)node.style.gridColumnStart=String(cell.weekday+1);
    return node;
  }
  function draw() {
    const months=yearCells(state.heatYear,index,today);
    const cells=months.flat();
    const count=cells.filter(cell=>cell.entry).length;
    const elapsed=cells.filter(cell=>!cell.future);
    const recorded=elapsed.filter(cell=>cell.entry).length;
    totals.textContent=state.heatYear+'년 · 일기 '+n(count)+'개 · 기록 '+recorded+' / '+elapsed.length+
      '일 · '+percent(elapsed.length?recorded/elapsed.length*100:0);
    const legend=el('div',{class:'heat-legend'},legends[state.heatMode].map(([color,label])=>
      el('span',{},el('span',{class:'heat-swatch','data-color':color,'aria-hidden':'true'}),label)),
      el('span',{},el('span',{class:'heat-swatch','data-future':'true','aria-hidden':'true'}),'미래 날짜'));
    if(state.heatLayout==='monthly') {
      region.replaceChildren(legend,el('div',{class:'heat-months'},months.map((days,i)=>
        el('section',{class:'heat-month'},el('h3',{},(i+1)+'월'),
          el('div',{class:'heat-weekdays','aria-hidden':'true'},WEEKDAYS.map(day=>el('span',{},day))),
          el('div',{class:'heat-month-grid'},days.map(cell=>dayCell(cell,true)))))));
    } else {
      const labels=el('div',{class:'heat-month-labels','aria-hidden':'true'},months.map((days,i)=>{
        const label=el('span',{},(i+1)+'월');
        label.style.gridColumn=String(days[0].week+2);
        return label;
      }));
      const weekdays=WEEKDAYS.map((day,i)=>{
        const label=el('span',{class:'heat-day-label','aria-hidden':'true'},day);
        label.style.gridRow=String(i+1);
        return label;
      });
      region.replaceChildren(legend,el('div',{class:'heat-annual-scroll',tabindex:0,'aria-label':'요일별 연간 히트맵. 날짜 선택 또는 월별 확대도 이용할 수 있어요.'},
        el('div',{class:'heat-annual'},labels,el('div',{class:'heat-annual-grid'},weekdays,cells.map(cell=>dayCell(cell))))));
      region.querySelector('.heat-annual').style.setProperty('--heat-weeks',months.at(-1).at(-1).week+1);
    }
    showDate(state.heatDate);
  }
  year.addEventListener('change',()=>setYear(Number(year.value)));
  directInput.addEventListener('change',()=>{
    if(!validDate(directInput.value)) {directInput.value=state.heatDate;return;}
    const chosen=Number(directInput.value.slice(0,4));
    state.heatDate=directInput.value;
    if(chosen!==state.heatYear)setYear(chosen,true);
    else showDate(directInput.value);
  });
  draw();
  panel.append(nav,el('div',{class:'grid'},modeSelect,layoutSelect),totals,direct,details,region);
  return panel;
}

function barChart(rows,{legend,format=n,value=row=>row.value,read=row=>row.label+' · '+format(value(row))}) {
  if(!rows.length)return empty();
  const out=el('p',{class:'chart-readout','aria-live':'polite'},'막대를 선택하면 수치를 볼 수 있어요.');
  const max=rows.reduce((highest,row)=>Math.max(highest,value(row)??0),1);
  const chart=el('div',{class:'observatory-bars',role:'group','aria-label':legend});
  chart.append(...rows.map(row=>{
    const amount=value(row);
    const bar=el('span',{class:'chart-bar','aria-hidden':'true'});
    bar.style.setProperty('--bar-pct',((amount??0)/max*100)+'%');
    return button([el('span',{class:'chart-value'},amount===null?'—':format(amount)),
      el('span',{class:'chart-track','aria-hidden':'true'},bar),el('span',{class:'chart-label'},row.label)],
    event=>{
      chart.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
      event.currentTarget.setAttribute('aria-pressed','true');
      out.textContent=read(row);
    },{class:'chart-point','aria-label':read(row),'aria-pressed':'false'});
  }));
  return el('div',{class:'stack chart-box'},el('div',{class:'chart-scroll'},chart),out);
}
const SVG='http://www.w3.org/2000/svg';
function svg(name,attrs) {
  const node=document.createElementNS(SVG,name);
  for(const [key,val] of Object.entries(attrs))node.setAttribute(key,val);
  return node;
}
function lineChart(points) {
  if(!points.length)return empty();
  const max=points.at(-1).count, first=points[0], last=points.at(-1);
  const at=date=>Date.parse(date+'T00:00:00Z');
  const start=at(first.date),span=Math.max(1,at(last.date)-start);
  const graph=svg('svg',{viewBox:'0 0 500 165',role:'img','aria-label':'날짜에 따른 누적 일기 수'});
  graph.append(svg('path',{d:'M24 19 V141 H477','class':'growth-axis'}));
  const plotted=points.map(({date,count})=>[24+453*(at(date)-start)/span,141-122*count/max]);
  graph.append(svg('polyline',{points:plotted.map(point=>point.join(',')).join(' '),class:'growth-line'}));
  const output=el('p',{class:'chart-readout','aria-live':'polite'},last.date+' · 누적 '+n(max)+'개');
  const picker=choices('누적 수치를 확인할 날짜','growth-date',points.map(point=>[point.date,point.date]),
    last.date,date=>set(points.findIndex(point=>point.date===date)));
  const dots=[];
  function set(index) {
    picker.querySelector('select').value=points[index].date;
    output.textContent=points[index].date+' · 누적 '+n(points[index].count)+'개';
    dots.forEach((dot,i)=>dot.classList.toggle('selected',i===index));
  }
  // Keep the line at full precision and bound the number of interactive SVG markers.
  const step=Math.max(1,Math.ceil(points.length/60));
  for(const [i,[cx,cy]] of plotted.entries()) {
    if(i%step&&i!==points.length-1)continue;
    const dot=svg('circle',{cx,cy,r:4,class:'growth-dot'});
    const touch=svg('circle',{cx,cy,r:12,fill:'transparent'});
    touch.addEventListener('click',()=>set(i));
    graph.append(dot,touch);
    dots[i]=dot;
  }
  return el('div',{class:'stack chart-box'},el('p',{class:'muted'},first.date+' ~ '+last.date+' · '+n(max)+'개'),graph,picker,output);
}
function volumeView(state,index,today,mode) {
  const area=el('div',{class:'stack'});
  const year=el('input',{type:'number',min:1,max:9999,inputmode:'numeric',id:'volume-year',value:state.volumeYear});
  year.addEventListener('change',()=>{
    const next=Number(year.value);
    if(Number.isInteger(next)&&next>=1&&next<=9999)state.volumeYear=next;
    year.value=state.volumeYear;
    draw();
  });
  const yearField=field('그래프 연도',year);
  let sequence=0;
  function draw() {
    const generation=++sequence;
    yearField.hidden=state.volumeScope!=='monthly';
    metric.hidden=state.volumeScope==='growth';
    if(state.volumeScope==='growth') {area.replaceChildren(lineChart(growthVolumes(index,today)));return;}
    const monthly=state.volumeScope==='monthly';
    const source=monthly?index.byYear.get(String(state.volumeYear).padStart(4,'0'))||[]:index.entries;
    if(needsLengthPreparation(source)) {
      area.replaceChildren(el('p',{class:'muted',role:'status'},'본문 글자 수를 계산하는 중이에요.'));
      setTimeout(async()=>{
        await prepareLengths(source,()=>generation===sequence&&area.isConnected);
        if(generation===sequence&&area.isConnected)draw();
      },0);
      return;
    }
    const rows=monthly?monthlyVolumes(index,state.volumeYear,today,mode):yearlyVolumes(index,today,mode);
    const legends={count:'일기 개수',words:'누적 글자 수',rate:'기록률'};
    const metricValue=state.volumeMetric;
    const chart=barChart(rows,{
      legend:legends[metricValue],value:row=>row.count||row.days?row[metricValue]:null,
      format:metricValue==='rate'?percent:n,
      read:row=>row.label+' · 일기 '+n(row.count)+'개 · 본문 '+n(row.words)+'자 · 기록 '+row.recorded+'/'+row.days+
        '일 ('+percent(row.rate)+')'+(monthly?' · 달력 '+Number(row.end.slice(-2))+'일':'')
    });
    area.replaceChildren(el('p',{class:'muted'},(monthly?state.volumeYear+'년':'전체 연도')+' · '+legends[metricValue]+' · 기록률은 오늘까지'),
      chart);
  }
  const metric=choices('표시 지표','volume-metric',[['count','일기 개수'],['words','누적 글자 수'],['rate','기록률']],
    state.volumeMetric,value=>{state.volumeMetric=value;draw();});
  const scope=choices('기록량 그래프','volume-scope',[['monthly','월별 비교'],['yearly','연도별 비교'],['growth','누적 성장']],
    state.volumeScope,value=>{state.volumeScope=value;draw();});
  draw();
  return el('div',{class:'stack'},el('div',{class:'grid'},scope,yearField,metric),area);
}

function pendingLengths(entries,factory) {
  if(!needsLengthPreparation(entries))return factory();
  const pending=el('div',{class:'stack'},el('p',{class:'muted',role:'status'},'본문 글자 수를 계산하는 중이에요.'));
  setTimeout(async()=>{
    await prepareLengths(entries,()=>pending.isConnected);
    if(pending.isConnected)pending.replaceChildren(factory());
  },0);
  return pending;
}

function streakView(app,run) {
  return el('div',{class:'stack'},el('p',{class:'muted'},'전체 기간 · 일기 대상 날짜 기준'),
    el('dl',{class:'observatory-stats'},readout('현재 연속',run.current+'일','✦'),readout('최장 연속',(run.longest?.days||0)+'일','☾')),
    run.longest?el('p',{},'최장 기간 · '+dateRange(run.longest)):null,
    run.history.length?el('div',{class:'stack'},el('h3',{},'연속 기록 이력'),
      run.history.map(period=>button(period.days+'일 · '+dateRange(period),()=>app.openAnalyticsResults({range:period,label:'연속 기록'}),{class:'observation-link'}))):empty());
}
function comparison(stats,previous,range) {
  if(!previous)return el('p',{class:'muted'},'전체 기간이나 유효한 직전 기간이 없는 경우에는 비교를 표시하지 않아요.');
  const delta=(value,old,unit)=>{const difference=value-old;return (difference>0?'+':'')+n(difference)+unit;};
  return el('div',{class:'stack'},el('h3',{},'직전 기간 비교'),el('p',{class:'muted'},'비교 기준 · '+dateRange(range)),
    el('dl',{class:'observatory-stats',id:'period-comparison'},
      readout('일기 개수 차이',delta(stats.count,previous.count,'개')),
      readout('글자 수 차이',delta(stats.words,previous.words,'자')),
      readout('평균 길이 차이',delta(stats.average,previous.average,'자')),
      readout('기록률 차이',delta(stats.rate,previous.rate,'%p'))));
}
function habitsView(state,entries,comparisonNode) {
  const habit=habits(entries);
  const dayChart=el('div');
  const toggle=choices('요일 집계 기준','habit-weekday',[['diary','일기 대상 날짜'],['actual','최초 작성 시각']],state.weekdays,
    value=>{state.weekdays=value;showDays();});
  function showDays() {
    const actual=state.weekdays==='actual';
    const values=actual?habit.actualDays:habit.diaryDays;
    dayChart.replaceChildren(barChart(WEEKDAYS.map((label,i)=>({label:label+'요일',value:values[i]})),{
      legend:actual?'최초 작성 시각의 요일':'일기 대상 날짜의 요일'}));
  }
  showDays();
  return el('div',{class:'stack'},el('div',{class:'stack'},el('h3',{},'요일별 기록'),toggle,dayChart),
    el('div',{class:'stack'},el('h3',{},'최초 작성 시간대 · 현지 시각'),
      el('p',{class:'muted'},'최초 작성 시각이 없는 일기 '+habit.excluded+'개는 실제 작성 요일과 시간대에서 제외했어요.'),
      el('p',{},habit.peak===null?'표시할 최초 작성 시각이 없어요.':'가장 자주 기록한 시간 · '+pad(habit.peak)+':00~'+pad(habit.peak)+':59'),
      el('dl',{class:'observatory-stats'},['새벽','오전','오후','밤'].map((label,i)=>readout(label,percent(habit.bands[i])))),
      barChart(habit.hours.map((value,i)=>({label:pad(i)+'시',value})),{legend:'최초 작성 시간대'})),
    comparisonNode);
}

function groupsView(app,state,entries,range,mode) {
  const groups=usageGroups(entries,app.data.categories,mode);
  const categoryRows=el('div',{class:'stack'});
  for(const row of groups.categories) {
    const fill=el('span',{'aria-hidden':'true',class:'category-bar'});
    fill.style.setProperty('--bar-pct',row.rate+'%');
    categoryRows.append(button([el('strong',{},row.label),el('small',{},n(row.count)+'개 · '+percent(row.rate)+' · '+n(row.words)+'자'),
      el('span',{class:'category-track','aria-hidden':'true'},fill)],
    ()=>app.openAnalyticsResults({range,category:row.id,label:row.label}),{class:'observation-link'}));
  }
  const tags=el('div',{class:'stack'});
  function drawTags() {
    tags.replaceChildren(...groups.tags.slice(0,state.allTags?undefined:10).map(row=>
      button('#'+row.label+' · '+n(row.count)+'개 · '+percent(row.rate),
        ()=>app.openAnalyticsResults({range,tag:row.id,label:'#'+row.label}),{class:'observation-link'})));
    if(groups.tags.length>10)tags.append(button(state.allTags?'상위 10개만 보기':'전체 태그 보기',()=>{state.allTags=!state.allTags;drawTags();}));
    if(!groups.tags.length)tags.append(empty());
  }
  drawTags();
  return el('div',{class:'stack'},el('h3',{},'카테고리별 기록'),groups.categories.length?categoryRows:empty(),
    el('h3',{},'자주 사용한 태그'),el('small',{},'태그 비율은 전체 일기 대비 값이에요. 한 일기에 여러 태그를 달 수 있어요.'),tags);
}
function specialView(app,stats,entries,run,mode) {
  const months=new Map();
  for(const entry of entries) {
    const key=entry.date.slice(0,7);
    const month=months.get(key)||{key,count:0,words:0};
    month.count++;
    month.words+=entryLengths(entry)[mode];
    months.set(key,month);
  }
  const best=metric=>[...months.values()].sort((a,b)=>b[metric]-a[metric]||b.key.localeCompare(a.key))[0];
  const entryCard=(title,entry)=>entry?button([el('strong',{},title),el('span',{},entry.date+' · '+entryTitle(entry))],
    ()=>app.openEditor(entry.date),{class:'observation-link'}):null;
  const monthCard=(title,month,metric,unit)=>month&&month[metric]>0?button(
    [el('strong',{},title),el('span',{},month.key+' · '+n(month[metric])+unit)],
    ()=>app.openAnalyticsResults({range:monthRange(...month.key.split('-').map(Number)),label:title}),{class:'observation-link'}):null;
  const list=[entryCard('최초의 별',stats.first),entryCard('최근의 별',stats.last),entryCard('가장 긴 이야기',stats.longestCount?stats.longest:null),
    entryCard('짧은 한마디',stats.shortest),monthCard('가장 많은 별이 빛난 달',best('count'),'count','개'),
    monthCard('가장 많은 이야기를 남긴 달',best('words'),'words','자'),
    run.longest?button([el('strong',{},'가장 오래 이어진 기록'),el('span',{},run.longest.days+'일 · '+dateRange(run.longest))],
      ()=>app.openAnalyticsResults({range:run.longest,label:'최장 연속 기록'}),{class:'observation-link'}):null].filter(Boolean);
  return el('div',{class:'stack'},el('p',{class:'muted'},'전체 기간 기준 · 같은 값일 때 가장 최근 기록을 표시해요.'),list.length?list:empty());
}
function orbitView(app,today) {
  const stats=orbitSummary(app.data.countdowns,app.data.wishes,today);
  return el('div',{class:'stack'},el('p',{class:'muted'},'전체 기간 · 일기 작성 통계와 별도로 집계해요.'),
    button([el('strong',{},'시간의 궤도'),el('span',{},'전체 '+stats.total+'개 · 진행 중 '+stats.active+'개 · 완료 '+stats.completed+'개'),
      el('small',{},'가장 가까운 예정 목표 · '+dateText(stats.next))],()=>app.openOrbit('countdowns'),{class:'observation-link'}),
    button([el('strong',{},'별똥별 소원'),el('span',{},'전체 '+stats.wishes+'개 · 이루고 싶은 소원 '+stats.desired+'개'),
      el('small',{},'이루어진 소원 '+stats.achieved+'개 · 보관된 소원 '+stats.archived+'개')],
    ()=>app.openOrbit('wishes'),{class:'observation-link'}));
}

export function renderObservatory(app) {
  const today=localDate(),year=Number(today.slice(0,4));
  const state=app.observatory??={period:'recent',custom:{start:today,end:today},mode:'compact',open:{},
    heatYear:year,heatDate:today,heatMode:'written',heatLayout:'annual',volumeYear:year,volumeScope:'monthly',
    volumeMetric:'count',weekdays:'diary',allTags:false};
  const index=analyticsIndex(app.data.entries);
  const contents=el('div',{class:'stack observatory-results'});
  const from=dateInput('시작일','observation-start',state.custom.start);
  const to=dateInput('종료일','observation-end',state.custom.end);
  const custom=el('div',{class:'grid'},from,to);
  const error=el('p',{class:'error',role:'alert',hidden:true},'시작일과 종료일을 입력하고 시작일이 더 늦지 않은지 확인해 주세요.');
  const run=streaks(index,today);
  let sequence=0;
  function draw() {
    const generation=++sequence;
    custom.hidden=state.period!=='custom';
    const range=selectRange(state.period,today,index,state.custom);
    error.hidden=!!range;
    const entries=index.entries.filter(entry=>inRange(entry.date,range));
    const base=previousRange(state.period,range,today);
    const priorEntries=base?index.entries.filter(entry=>inRange(entry.date,base)):[];
    const toCount=[...entries,...priorEntries];
    if(needsLengthPreparation(toCount)) {
      contents.replaceChildren(el('p',{class:'panel muted',role:'status'},'본문 글자 수를 계산하는 중이에요.'));
      setTimeout(async()=>{
        await prepareLengths(toCount,()=>generation===sequence&&contents.isConnected);
        if(generation===sequence&&contents.isConnected)draw();
      },0);
      return;
    }
    const stats=summarize(entries,range,today,state.mode);
    const previous=base?summarize(priorEntries,base,today,state.mode):null;
    const comparisonRange=range&&range.start<=today?{start:range.start,end:range.end<today?range.end:today}:null;
    const comparable=base&&comparisonRange?summarize(entries.filter(entry=>entry.date<=today),comparisonRange,today,state.mode):stats;
    const allRange=selectRange('all',today,index);
    const views={
      summary:()=>summaryView(stats,run,range),heat:()=>heatView(app,state,index,today,state.mode),
      volume:()=>volumeView(state,index,today,state.mode),streak:()=>streakView(app,run),
      habits:()=>habitsView(state,entries,comparison(comparable,previous,base)),
      groups:()=>groupsView(app,state,entries,range,state.mode),
      special:()=>pendingLengths(index.entries,()=>specialView(app,summarize(index.entries,allRange,today,state.mode),index.entries,run,state.mode)),
      orbit:()=>orbitView(app,today)
    };
    contents.replaceChildren(...SECTIONS.map(([id,title])=>detail(app,state,id,title,views[id])).filter(Boolean));
  }
  for(const [name,wrapper] of [['start',from],['end',to]]) {
    const input=wrapper.querySelector('input');
    input.addEventListener('change',()=>{state.custom[name]=input.value;draw();});
  }
  const period=choices('통계 기간','observation-period',PERIODS,state.period,value=>{state.period=value;draw();});
  const length=choices('본문 글자 수 기준','observation-length',[['compact','공백 제외'],['total','공백 포함']],
    state.mode,value=>{state.mode=value;draw();});
  draw();
  return el('div',{class:'stack observatory'},el('section',{class:'panel observatory-intro stack'},
    el('h1',{},'별빛 관측소'),el('p',{class:'muted'},'날짜와 글자 수로 돌아보는 나의 기록'),
    el('div',{class:'grid'},period,length),custom,error),
    index.entries.length?null:el('p',{class:'panel muted'},'아직 관측할 별이 없어요. 첫 번째 기록부터 시작해 보세요.'),contents);
}
