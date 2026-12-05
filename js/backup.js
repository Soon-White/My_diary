import {DEFAULT_PREFS, VERSION, MOODS, fold, tagsFrom, validDate, prefsValid, sortDates, moodFor, download, localDate} from './utils.js';

const FORMAT = 1;
const nonempty = value => typeof value === 'string' && value.trim() !== '';
const validTime = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT/.test(value) && Number.isFinite(Date.parse(value));
const objects = values => Array.isArray(values) && values.every(value => value && typeof value === 'object' && !Array.isArray(value));
const unique = values => new Set(values).size === values.length;
const packTag = name => ({name,key:fold(name)});
export const tagObjects = values => tagsFrom(values).map(packTag);
export function createBackup(data, settings) {
  return {formatVersion:FORMAT, appVersion:VERSION, createdAt:new Date().toISOString(), ...data, settings};
}
export function parseBackup(raw) {
  let input;
  try { input = JSON.parse(raw.replace(/^\uFEFF/,'')); }
  catch { throw new Error('올바른 JSON 백업 파일을 선택해 주세요.'); }
  if (input?.formatVersion !== FORMAT) throw new Error('지원하지 않는 백업 형식 버전입니다.');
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
  return {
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
  for (const entry of backup.entries) {
    const existing = entries.get(entry.date);
    if (existing && !preferBackup) continue;
    const id = existing?.id ?? (entryIds.has(entry.id) ? makeId() : entry.id);
    entries.set(entry.date,{...entry,id,categoryId:categoryMap.get(entry.categoryId) ?? null});
    entryIds.add(id);
  }
  return {entries:[...entries.values()],categories:[...categories.values()],tags:tagObjects([...backup.tags,...current.tags].map(t => t.name))};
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
