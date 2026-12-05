import {analyticsIndex,entryLengths,habits,inRange,monthRange,monthlyVolumes,previousRange,shiftDate,streaks,
  summarize,usageGroups,yearCells,yearRange} from './analytics.js';
import {dayDifference} from './orbit-model.js';
import {localDate,monthLength,pad} from './utils.js';

export const MEMORY_EMPTY='시간이 흐르면 오늘의 기록도 추억의 별이 될 거예요.';
const HISTORY_KEY='star-diary-memory-history';
const summaries=new WeakMap();

export function shiftedMonth(date,offset) {
  const [year,month,day]=date.split('-').map(Number);
  const total=year*12+month-1+offset;
  const y=Math.floor(total/12),m=total%12+1;
  if(y<1||y>9999)return null;
  return String(y).padStart(4,'0')+'-'+pad(m)+'-'+pad(Math.min(day,monthLength(y,m)));
}

export function eligibleMemories(data,today=localDate()) {
  const excluded=new Set((data.memoryExclusions??[]).map(item=>item.id));
  return analyticsIndex(data.entries).entries.filter(entry=>entry.date<today&&!excluded.has(entry.id));
}

function hash(text) {
  let v=2166136261;
  for(const ch of text) v=Math.imul(v^ch.codePointAt(0),16777619);
  return v>>>0;
}
export function recommendMemory(entries,today,recent=[]) {
  const byDate=new Map(entries.map(entry=>[entry.date,entry]));
  const choose=date=>date?byDate.get(date):null;
  const yearAgo=shiftedMonth(today,-12);
  const matches=entries.filter(entry=>entry.date.slice(5)===today.slice(5)&&
    Number(today.slice(0,4))-Number(entry.date.slice(0,4))>=2);
  const offsets=[6,3,1].map(months=>[months,shiftedMonth(today,-months)]);
  const lastYear=choose(yearAgo);
  if(lastYear)return {entry:lastYear,label:'1년 전, 오늘의 당신'};
  if(matches.length)return {entry:matches.at(-1),label:'같은 날에 남긴 별'};
  for(const [months,date] of offsets) {
    const entry=choose(date);
    if(entry)return {entry,label:months+'개월 전의 이야기'};
  }
  const currentYear=Number(today.slice(0,4));
  const older=[...new Set(entries.map(entry=>Number(entry.date.slice(0,4))))].filter(year=>year<=currentYear-2)
    .sort((a,b)=>b-a).map(year=>shiftedMonth(today,(year-currentYear)*12));
  const anchors=[yearAgo,...older,...offsets.map(([,date])=>date)].filter(Boolean);
  for(let distance=1;distance<=3;distance++) for(const anchor of anchors) {
    for(const direction of [-1,1]) {
      const entry=choose(shiftDate(anchor,distance*direction));
      if(entry)return {entry,label:'그날에 가까운 이야기'};
    }
  }
  for(const days of [30,7]) {
    const old=entries.filter(entry=>dayDifference(today,entry.date)>=days);
    const fresh=old.filter(entry=>!recent.includes(entry.id));
    const pool=fresh.length?fresh:old;
    if(pool.length)return {entry:pool[hash(today)%pool.length],label:'잊고 있었던 어느 날'};
  }
  return null;
}

export function createMemorySampler(random=Math.random) {
  let seen=new Set(),last=null;
  return (entries,avoid)=>{
    if(!entries.length)return null;
    let pool=entries.filter(entry=>!seen.has(entry.id)&&entry.id!==avoid);
    // The currently displayed item has already been seen in this cycle.
    if(avoid)seen.add(avoid);
    if(!pool.length) {
      seen=new Set();
      pool=entries.filter(entry=>entry.id!==(avoid||last));
      if(!pool.length)pool=entries;
    }
    const entry=pool[Math.floor(random()*pool.length)];
    seen.add(entry.id);last=entry.id;
    return entry;
  };
}

export function createMemoryState() {
  let history={days:[]};
  try {
    const saved=JSON.parse(localStorage.getItem(HISTORY_KEY));
    if(Array.isArray(saved?.days))history={days:saved.days.filter(row=>typeof row?.id==='string'&&typeof row.date==='string'&&typeof row.label==='string').slice(0,10)};
  } catch { /* The deterministic recommendation also works in private storage modes. */ }
  const nextBrowse=createMemorySampler();
  const nextDaily=createMemorySampler();
  function persist() {
    try {localStorage.setItem(HISTORY_KEY,JSON.stringify(history));}catch {}
  }
  function remember(today,entry,label) {
    history.days=[{date:today,id:entry.id,label},...history.days.filter(row=>row.date!==today)].slice(0,10);
    persist();
    return {entry,label};
  }
  function todayMemory(data,today=localDate(),different=false) {
    const entries=eligibleMemories(data,today);
    const liveIds=new Set(data.entries.map(entry=>entry.id));
    const exclusions=new Set((data.memoryExclusions??[]).map(item=>item.id));
    const validRows=history.days.filter(row=>liveIds.has(row.id)&&!exclusions.has(row.id));
    if(validRows.length!==history.days.length) {history.days=validRows;persist();}
    const stored=history.days.find(row=>row.date===today);
    const current=stored&&entries.find(entry=>entry.id===stored.id);
    if(different) {
      const pool=entries.filter(entry=>dayDifference(today,entry.date)>=7);
      const entry=nextDaily(pool,current?.id);
      if(entry)return remember(today,entry,'다시 만난 추억');
    }
    if(current)return {entry:current,label:stored.label};
    const result=recommendMemory(entries,today,history.days.map(row=>row.id));
    return result?remember(today,result.entry,result.label):null;
  }
  return {
    today:todayMemory,browse:nextBrowse,
    snapshot:()=>history.days.map(row=>({...row})),
    restore(days=[]) {history={days:days.slice(0,10)};persist();}
  };
}

export function representativeEntries(entries,excluded) {
  const eligible=entries.filter(entry=>!excluded.has(entry.id));
  let longest=null;
  for(const entry of eligible) {
    if(!longest||entryLengths(entry).compact>=entryLengths(longest).compact)longest=entry;
  }
  const records=new Map();
  for(const [label,entry] of [['첫 번째 일기',eligible[0]],['가장 긴 일기',longest],['마지막 일기',eligible.at(-1)]]) {
    if(!entry)continue;
    const current=records.get(entry.id)||{entry,reasons:[]};
    current.reasons.push(label);
    records.set(entry.id,current);
  }
  return [...records.values()];
}

export function recapSummary(data,year,month,today=localDate()) {
  const key=[year,month,today].join('/');
  let cache=summaries.get(data.entries);
  if(!cache) {cache=new Map();summaries.set(data.entries,cache);}
  const cached=cache.get(key);
  if(cached&&cached.categories===data.categories&&cached.exclusions===data.memoryExclusions&&
    cached.countdowns===data.countdowns&&cached.wishes===data.wishes)return cached.result;
  const range=month?monthRange(year,month):yearRange(year);
  if(range.start>today)return null;
  const index=analyticsIndex(data.entries);
  const entries=(month?index.byMonth.get(range.start.slice(0,7)):index.byYear.get(range.start.slice(0,4)))||[];
  const current=entries.filter(entry=>entry.date<=today);
  const stats=summarize(current,range,today);
  const subset=analyticsIndex(current);
  const excluded=new Set((data.memoryExclusions??[]).map(item=>item.id));
  const previous=month?null:previousRange('year',range,today);
  const past=previous?index.entries.filter(entry=>inRange(entry.date,previous)):[];
  const achieved=data.wishes.filter(wish=>wish.achievedDate&&wish.achievedDate<=today&&inRange(wish.achievedDate,range));
  const completed=data.countdowns.filter(item=>item.completedDate&&item.completedDate<=today&&inRange(item.completedDate,range));
  const result={year,month,today,range,partial:today<range.end,entries:current,stats,subset,
    streak:streaks(subset,today),groups:usageGroups(current,data.categories,'compact'),habits:habits(current),
    representatives:representativeEntries(current,excluded),
    memory:recommendMemory(current.filter(entry=>entry.date<today&&!excluded.has(entry.id)),today),
    heat:yearCells(year,subset,today),volumes:month?null:monthlyVolumes(subset,year,today,'compact'),
    achieved,completed,prior:past.length?summarize(past,previous,today):null,previous};
  cache.set(key,{categories:data.categories,exclusions:data.memoryExclusions,countdowns:data.countdowns,wishes:data.wishes,result});
  if(cache.size>16)cache.delete(cache.keys().next().value);
  return result;
}
