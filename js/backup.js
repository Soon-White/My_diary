import {DEFAULT_PREFS, VERSION, MOODS, fold, tagsFrom, validDate, prefsValid, sortDates, moodFor, download, localDate} from './utils.js';

import {orbitError,wishError} from './orbit-model.js';

const FORMAT = 3;
const nonempty = value => typeof value === 'string' && value.trim() !== '';
const validTime = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT/.test(value) && Number.isFinite(Date.parse(value));
const objects = values => Array.isArray(values) && values.every(value => value && typeof value === 'object' && !Array.isArray(value));
const unique = values => new Set(values).size === values.length;
const packTag = name => ({name,key:fold(name)});
export const tagObjects = values => tagsFrom(values).map(packTag);
export function createBackup(data, settings, memoryHistory=[]) {
  return {formatVersion:FORMAT, appVersion:VERSION, createdAt:new Date().toISOString(), ...data, countdowns:data.countdowns??[], wishes:data.wishes??[], memoryExclusions:data.memoryExclusions??[], memoryHistory, settings};
}
export function parseBackup(raw) {
  let input;
  try { input = JSON.parse(raw.replace(/^\uFEFF/,'')); }
  catch { throw new Error('올바른 JSON 백업 파일을 선택해 주세요.'); }
  if (![1,2,FORMAT].includes(input?.formatVersion)) throw new Error('지원하지 않는 백업 형식 버전입니다.');
  const {entries,categories,tags,settings} = input;
  if (!nonempty(input.appVersion) || !validTime(input.createdAt) || !prefsValid(settings) ||
      !objects(entries) || !objects(categories) || !objects(tags) ||
      !categories.every(c => nonempty(c.id) && nonempty(c.name)) ||
      !unique(categories.map(c => c.id)) || !unique(categories.map(c => fold(c.name.trim()))) ||
      !tags.every(t => nonempty(t.name) && t.key === fold(t.name.trim())) || !unique(tags.map(t => t.key))) {
    throw new Error('백업의 카테고리, 태그 또는 설정 정보가 올바르지 않습니다.');
  }
  const categoryIds = new Set(categories.map(c => c.id));
  if (!entries.every(e => nonempty(e.id) && validDate(e.date) && typeof e.title === 'string' &&
      typeof e.content === 'string' && (e.mood === null || MOODS.some(([id]) => id === e.mood)) &&
      (e.categoryId === null || categoryIds.has(e.categoryId)) && Array.isArray(e.tags) &&
      e.tags.every(nonempty) && (e.createdAt == null || validTime(e.createdAt)) &&
      (e.updatedAt == null || validTime(e.updatedAt)) &&
      (e.createdAt == null || e.updatedAt == null || Date.parse(e.createdAt) <= Date.parse(e.updatedAt))) ||
      !unique(entries.map(e => e.id)) || !unique(entries.map(e => e.date))) {
    throw new Error('백업의 일기 항목에 잘못된 값이나 중복 날짜가 있습니다.');
  }
  const orbit = input.formatVersion>=2 ? parseOrbit(input) : {countdowns:[],wishes:[]};
  const exclusions=input.formatVersion===FORMAT?input.memoryExclusions:[];
  if(!objects(exclusions)||!exclusions.every(item=>nonempty(item.id))||!unique(exclusions.map(item=>item.id)))
    throw new Error('백업의 추억 추천 제외 목록이 올바르지 않습니다.');
  const ids=new Set(entries.map(entry=>entry.id));
  const history=input.formatVersion===FORMAT?(input.memoryHistory??[]):[];
  if(!objects(history)||!history.every(row=>validDate(row.date)&&nonempty(row.id)&&typeof row.label==='string'&&row.label.length<=100)||
    !unique(history.map(row=>row.date)))throw new Error('백업의 추억 추천 이력이 올바르지 않습니다.');
  return {
    ...orbit, formatVersion:input.formatVersion,memoryExclusions:exclusions.filter(item=>ids.has(item.id)).map(({id})=>({id})),
    memoryHistory:history.filter(row=>ids.has(row.id)).slice(0,10).map(({id,date,label})=>({id,date,label})),
    entries:entries.map(({id,date,title,content,mood,categoryId,tags,createdAt,updatedAt}) =>
      ({id,date,title,content,mood,categoryId,tags:tagsFrom(tags),createdAt:createdAt??null,updatedAt:updatedAt??null})),
    categories:categories.map(({id,name}) => ({id,name:name.trim()})),
    tags:tagObjects([...tags.map(t => t.name), ...entries.flatMap(e => e.tags)]),
    settings:Object.fromEntries(Object.entries(DEFAULT_PREFS).map(([key,value])=>[key,settings[key]??value]))
  };
}
export function mergeBackup(current, backup, preferBackup, makeId = () => crypto.randomUUID()) {
  const categories = new Map(current.categories.map(c => [c.id,c]));
  const categoryNames = new Map(current.categories.map(c => [fold(c.name),c.id]));
  const categoryMap = new Map();
  for (const category of backup.categories) {
    const name = fold(category.name);
    let id = categoryNames.get(name);
    if (!id) {
      id = categories.has(category.id) ? makeId() : category.id;
      categories.set(id,{...category,id});
      categoryNames.set(name,id);
    }
    categoryMap.set(category.id,id);
  }
  const entries = new Map(current.entries.map(e => [e.date,e]));
  const entryIds = new Set(current.entries.map(e => e.id));
  const reserved=new Set(backup.entries.map(e=>e.id));
  const incomingExclusions=new Set((backup.memoryExclusions??[]).map(item=>item.id));
  const excluded=new Set((current.memoryExclusions??[]).map(item=>item.id));
  const entryIdMap=new Map();
  for (const entry of backup.entries) {
    const existing = entries.get(entry.date);
    if(existing&&!preferBackup) continue;
    let id=existing?.id??entry.id;
    if(!existing&&entryIds.has(id)) {
      do {id=makeId();}while(entryIds.has(id)||reserved.has(id));
    }
    if(incomingExclusions.has(entry.id))excluded.add(id);
    entryIdMap.set(entry.id,id);
    entries.set(entry.date,{...entry,id,categoryId:categoryMap.get(entry.categoryId) ?? null});
    entryIds.add(id);
  }
  const history=new Map((current.memoryHistory??[]).map(row=>[row.date,row]));
  for(const row of backup.memoryHistory??[]) {
    const id=entryIdMap.get(row.id);
    if(id&&!history.has(row.date))history.set(row.date,{...row,id});
  }
  const memoryHistory=[...history.values()].filter(row=>entryIds.has(row.id)&&!excluded.has(row.id))
    .sort((a,b)=>b.date.localeCompare(a.date)).slice(0,10);
  return {...mergeOrbit(current,backup,makeId),memoryHistory,memoryExclusions:[...excluded].filter(id=>entryIds.has(id)).map(id=>({id})),entries:[...entries.values()],categories:[...categories.values()],tags:tagObjects([...backup.tags,...current.tags].map(t => t.name))};
}
function parseOrbit({countdowns,wishes}) {
  const validBase = value=>nonempty(value.id)&&validTime(value.createdAt)&&validTime(value.updatedAt)&&
    Date.parse(value.createdAt)<=Date.parse(value.updatedAt);
  if (!objects(countdowns)||!objects(wishes)||
      !unique(countdowns.map(item=>item.id))||!unique(wishes.map(item=>item.id))||
      countdowns.filter(item=>item.featured).length>1||
      !countdowns.every(item=>validBase(item)&&!orbitError(item)&&typeof item.memo==='string'&&
        typeof item.featured==='boolean'&&Number.isSafeInteger(item.order)&&
        (item.completedAt===null ? item.completedDate===null :
          validTime(item.completedAt)&&validDate(item.completedDate)&&!item.featured))||
      !wishes.every(item=>validBase(item)&&!wishError(item)&&typeof item.content==='string'&&
        (item.countdownId===null||nonempty(item.countdownId))&&typeof item.reflection==='string'&&
        (item.status!=='active'&&validDate(item.achievedDate)||item.achievedDate===null&&item.reflection===''))) {
    throw new Error('백업의 D-day 또는 소원 정보가 올바르지 않습니다.');
  }
  const ids=new Set(countdowns.map(item=>item.id));
  return {
    countdowns:countdowns.map(({id,title,memo,startDate,targetDate,mode,repeat,planet,featured,order,createdAt,updatedAt,completedAt,completedDate})=>
      ({id,title,memo,startDate,targetDate,mode,repeat,planet,featured,order,createdAt,updatedAt,completedAt,completedDate})),
    wishes:wishes.map(({id,title,content,date,targetDate,countdownId,status,achievedDate,reflection,createdAt,updatedAt})=>
      ({id,title,content,date,targetDate,countdownId:ids.has(countdownId)?countdownId:null,status,achievedDate,reflection,createdAt,updatedAt}))
  };
}

function mergeOrbit(current,backup,makeId) {
  const countdowns=new Map((current.countdowns??[]).map(item=>[item.id,item]));
  const wishes=new Map((current.wishes??[]).map(item=>[item.id,item]));
  const incoming=backup.countdowns??[];
  const linkMap=new Map();
  let featured=[...countdowns.values()].some(item=>item.featured);
  const same=(left,right)=>Object.keys(right).every(key=>key==='id'||key==='featured'||left[key]===right[key]);
  function importItem(collection,item,reserved) {
    const existing=collection.get(item.id);
    if(existing&&same(existing,item)) return item.id;
    let id=item.id;
    if(existing) {
      const alreadyImported=[...collection.values()].find(candidate=>!reserved.has(candidate.id)&&same(candidate,item));
      if(alreadyImported) return alreadyImported.id;
      do { id=makeId(); } while (collection.has(id)||reserved.has(id));
    }
    collection.set(id,{...item,id});
    return id;
  }
  const countdownIds=new Set(incoming.map(item=>item.id));
  for(const item of incoming) {
    const existing=countdowns.get(item.id);
    // Keep the local representative while preserving an imported item's identity when unchanged.
    const next={...item,featured:item.featured&&(!featured||existing?.featured===true)};
    const id=importItem(countdowns,next,countdownIds);
    if(next.featured&&featured&&id!==item.id) countdowns.get(id).featured=false;
    featured ||= next.featured;
    linkMap.set(item.id,id);
  }
  const incomingWishes=backup.wishes??[];
  const wishIds=new Set(incomingWishes.map(item=>item.id));
  for(const item of incomingWishes) importItem(wishes,{...item,countdownId:linkMap.get(item.countdownId)??null},wishIds);
  return {countdowns:[...countdowns.values()],wishes:[...wishes.values()]};
}

export function diaryText(entries, categories) {
  const names = new Map(categories.map(c => [c.id,c.name]));
  return [...entries].sort(sortDates).map(entry => [
    '날짜: '+entry.date, '제목: '+(entry.title || '제목 없음'),
    '기분: '+(moodFor(entry.mood)?.slice(2).join(' · ') || '선택 안 함'),
    '카테고리: '+(names.get(entry.categoryId) || '미분류'),
    '태그: '+entry.tags.join(', '), '', entry.content
  ].join('\n')).join('\n\n────────────────────\n\n');
}
export const downloadText = (entries,categories,date = localDate()) =>
  download('star-diary-'+date+'.txt','text/plain;charset=utf-8','\uFEFF'+diaryText(entries,categories));
