import {fold,localDate,monthLength,pad,validDate,dateFromKey} from './utils.js';
import {dayDifference,orbitStatus} from './orbit-model.js';

export const PERIODS=[
  ['week','최근 7일'],['recent','최근 30일'],['month','이번 달'],['year','올해'],['all','전체 기간'],['custom','사용자 지정']
];
export const SECTIONS=[
  ['summary','핵심 통계'],['heat','연간 기록 히트맵'],['volume','기록량 변화'],['streak','연속 기록'],
  ['habits','작성 습관과 기간 비교'],['groups','카테고리 및 태그'],['special','특별한 기록'],['orbit','시간의 궤도와 소원']
];
export const WEEKDAYS=['월','화','수','목','금','토','일'];
const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('ko',{granularity:'grapheme'}):null;
const lengthCache=new WeakMap();
const indexCache=new WeakMap();
const orderDate=(a,b)=>a.date.localeCompare(b.date);
const ratio=(part,total)=>total ? part/total*100 : 0;
const low=(a,b)=>a<b?a:b;

export function shiftDate(key,offset) {
  const [year,month,day]=key.split('-').map(Number);
  const date=new Date(0);
  date.setUTCFullYear(year,month-1,day+offset);
  if(date.getUTCFullYear()<1)return '0001-01-01';
  if(date.getUTCFullYear()>9999)return '9999-12-31';
  return String(date.getUTCFullYear()).padStart(4,'0')+'-'+pad(date.getUTCMonth()+1)+'-'+pad(date.getUTCDate());
}

export function monthRange(year,month) {
  const prefix=String(year).padStart(4,'0')+'-'+pad(month);
  return {start:prefix+'-01',end:prefix+'-'+pad(monthLength(year,month))};
}
export const yearRange=year=>({start:monthRange(year,1).start,end:monthRange(year,12).end});
export const validRange=range=>validDate(range?.start)&&validDate(range?.end)&&range.start<=range.end;
export const inRange=(date,range)=>!!range&&date>=range.start&&date<=range.end;

export function selectRange(mode,today,index,custom) {
  const [year,month]=today.split('-').map(Number);
  if(mode==='week'||mode==='recent')return {start:shiftDate(today,mode==='week'?-6:-29),end:today};
  if(mode==='month')return monthRange(year,month);
  if(mode==='year')return yearRange(year);
  if(mode==='custom')return validRange(custom)?custom:null;
  return {start:index.entries[0]?.date||today,end:index.entries.at(-1)?.date>today?index.entries.at(-1).date:today,empty:!index.entries.length};
}

export function previousRange(mode,range,today) {
  if(!range||mode==='all'||range.start>today||range.start==='0001-01-01')return null;
  const effectiveEnd=low(range.end,today);
  const elapsed=dayDifference(effectiveEnd,range.start);
  if(mode==='month'||mode==='year') {
    const [year,month]=range.start.split('-').map(Number);
    const earlier=mode==='year'?yearRange(year-1):month===1?monthRange(year-1,12):monthRange(year,month-1);
    return {...earlier,end:range.end<=today?earlier.end:low(earlier.end,shiftDate(earlier.start,elapsed))};
  }
  return {start:shiftDate(range.start,-elapsed-1),end:shiftDate(range.start,-1)};
}

export function bodyLengths(content) {
  if(/^[\x00-\x7f\uac00-\ud7a3]*$/u.test(content)) {
    return {compact:content.replace(/\s/g,'').length,total:content.length-(content.match(/\r\n/g)?.length||0)};
  }
  let compact=0,total=0;
  const characters=segmenter?segmenter.segment(content):content;
  for(const item of characters) {
    total++;
    if(!/^\s+$/u.test(typeof item==='string'?item:item.segment))compact++;
  }
  return {compact,total};
}
export function entryLengths(entry) {
  let lengths=lengthCache.get(entry);
  if(!lengths) {
    lengths=bodyLengths(entry.content||'');
    lengthCache.set(entry,lengths);
  }
  return lengths;
}
export function needsLengthPreparation(entries) {
  let pending=0;
  for(const entry of entries) if(!lengthCache.has(entry)) {
    pending+=(entry.content||'').length;
    if(pending>350_000)return true;
  }
  return false;
}

export async function prepareLengths(entries,shouldContinue=()=>true) {
  let deadline=performance.now()+10;
  for(const entry of entries) {
    if(!shouldContinue())return;
    entryLengths(entry);
    if(performance.now()>=deadline) {
      await new Promise(resolve=>setTimeout(resolve,0));
      deadline=performance.now()+10;
    }
  }
}

export function analyticsIndex(entries) {
  let index=indexCache.get(entries);
  if(index)return index;
  const ordered=[...entries].sort(orderDate), byDate=new Map(), byMonth=new Map(), byYear=new Map();
  for(const entry of ordered) {
    byDate.set(entry.date,entry);
    const month=entry.date.slice(0,7),year=entry.date.slice(0,4);
    if(!byMonth.has(month))byMonth.set(month,[]);
    if(!byYear.has(year))byYear.set(year,[]);
    byMonth.get(month).push(entry);
    byYear.get(year).push(entry);
  }
  index={entries:ordered,byDate,byMonth,byYear};
  indexCache.set(entries,index);
  return index;
}
export function summarize(entries,range,today,mode='compact') {
  const end=range?low(range.end,today):null;
  const days=range&&!range.empty&&end>=range.start?dayDifference(end,range.start)+1:0;
  let words=0, future=0, longest=null, shortest=null, longestCount=0, shortestCount=Infinity, minCount=Infinity;
  const dates=new Set(), months=new Set(), years=new Set();
  for(const entry of entries) {
    const lengths=entryLengths(entry), length=lengths[mode];
    words+=length;
    minCount=Math.min(minCount,length);
    if(entry.date>today) future++;
    else dates.add(entry.date);
    months.add(entry.date.slice(0,7));
    years.add(entry.date.slice(0,4));
    if(!longest||length>=longestCount) {longest=entry;longestCount=length;}
    if(lengths.compact>0&&length<=shortestCount) {shortest=entry;shortestCount=length;}
  }
  return {count:entries.length,words,average:entries.length?words/entries.length:0,longest,shortest,longestCount,
    shortestCount:shortest?shortestCount:0,minCount:entries.length?minCount:0,recorded:dates.size,missing:Math.max(0,days-dates.size),days,rate:ratio(dates.size,days),
    future,first:entries[0]||null,last:entries.at(-1)||null,months:months.size,years:years.size};
}

export function streaks(index,today=localDate()) {
  const periods=[];
  let run;
  for(const {date} of index.entries) {
    if(date>today)break;
    if(run&&dayDifference(date,run.end)===1) {run.end=date;run.days++;}
    else {run={start:date,end:date,days:1};periods.push(run);}
  }
  const last=periods.at(-1);
  const current=last&&dayDifference(today,last.end)<=1?last.days:0;
  const history=[...periods].sort((a,b)=>b.days-a.days||b.end.localeCompare(a.end)).slice(0,10);
  return {current,longest:history[0]||null,history};
}

export function yearCells(year,index,today) {
  const yearStart=yearRange(year).start;
  const offset=(dateFromKey(yearStart).getDay()+6)%7;
  let ordinal=0;
  return Array.from({length:12},(_,i)=>{
    const month=i+1,{start}=monthRange(year,month);
    return Array.from({length:monthLength(year,month)},(_,j)=>{
      const date=shiftDate(start,j),indexInGrid=offset+ordinal++;
      return {date,day:j+1,weekday:indexInGrid%7,week:Math.floor(indexInGrid/7),month,
        entry:index.byDate.get(date)||null,future:date>today,today:date===today};
    });
  });
}

export function lengthBand(entry,mode) {
  if(!entry)return 'empty';
  const length=entryLengths(entry)[mode];
  return length===0?'zero':length<=100?'small':length<=300?'medium':length<=600?'large':'largest';
}

export function usageGroups(entries,categories,mode) {
  const names=new Map(categories.map(category=>[category.id,category.name]));
  const categoryRows=new Map(),tagRows=new Map();
  const increment=(rows,id,label,words)=>{
    const row=rows.get(id)||{id,label,count:0,words:0};
    row.count++;
    row.words+=words;
    rows.set(id,row);
  };
  for(const entry of entries) {
    const id=names.has(entry.categoryId)?entry.categoryId:null;
    const words=entryLengths(entry)[mode];
    increment(categoryRows,id,names.get(id)||'미분류',words);
    const tags=new Map(entry.tags.map(name=>[fold(name.trim()),name.trim()]).filter(([key])=>key));
    for(const [key,name] of tags)increment(tagRows,key,name,words);
  }
  const ordered=rows=>[...rows.values()].map(row=>({...row,rate:ratio(row.count,entries.length)}))
    .sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,'ko'));
  return {categories:ordered(categoryRows),tags:ordered(tagRows)};
}

export function habits(entries) {
  const diaryDays=new Array(7).fill(0),actualDays=new Array(7).fill(0),hours=new Array(24).fill(0);
  let excluded=0;
  for(const entry of entries) {
    diaryDays[(dateFromKey(entry.date).getDay()+6)%7]++;
    const actual=entry.createdAt?new Date(entry.createdAt):null;
    if(!actual||!Number.isFinite(actual.getTime())) {excluded++;continue;}
    actualDays[(actual.getDay()+6)%7]++;
    hours[actual.getHours()]++;
  }
  const maximum=Math.max(...hours);
  const peak=maximum?hours.indexOf(maximum):null;
  const bands=Array.from({length:4},(_,i)=>ratio(hours.slice(i*6,i*6+6).reduce((sum,n)=>sum+n,0),entries.length-excluded));
  return {diaryDays,actualDays,hours,excluded,peak,bands};
}

export function monthlyVolumes(index,year,today,mode) {
  return Array.from({length:12},(_,i)=>{
    const range=monthRange(year,i+1);
    return {...summarize(index.byMonth.get(range.start.slice(0,7))||[],range,today,mode),...range,label:(i+1)+'월'};
  });
}
export function yearlyVolumes(index,today,mode) {
  return [...index.byYear].map(([year,entries])=>{
    const range=yearRange(Number(year));
    return {...summarize(entries,range,today,mode),...range,label:year+'년'};
  });
}
export function growthVolumes(index,today) {
  const points=[];
  let count=0;
  for(const [month,entries] of index.byMonth) {
    if(month>today.slice(0,7))break;
    const through=entries.filter(entry=>entry.date<=today);
    if(!through.length)continue;
    if(!count&&through.length>1)points.push({label:through[0].date,date:through[0].date,count:1});
    count+=through.length;
    points.push({label:month,date:through.at(-1).date,count});
  }
  if(points.length&&points.at(-1).date<today)points.push({label:today,date:today,count});
  return points;
}

export function orbitSummary(countdowns,wishes,today) {
  const active=countdowns.filter(item=>!item.completedAt);
  const next=active.map(item=>orbitStatus(item,today).target).filter(date=>date&&date>=today).sort()[0]||null;
  return {total:countdowns.length,active:active.length,completed:countdowns.length-active.length,next,
    wishes:wishes.length,desired:wishes.filter(item=>item.status==='active').length,
    achieved:wishes.filter(item=>item.status==='achieved').length,archived:wishes.filter(item=>item.status==='archived').length};
}
