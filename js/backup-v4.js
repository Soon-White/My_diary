import {createBackup,mergeBackup,parseBackup,tagObjects} from './backup.js';
import {DEFAULT_PREFS,fold,MOODS} from './utils.js';

const SECTIONS=['entries','countdowns','wishes','trash','diaryRevisions','settings'];
const canonical=value=>Array.isArray(value)?'['+value.map(canonical).join(',')+']':
  value&&typeof value==='object'?'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}':JSON.stringify(value);
async function checksum(payload) {
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(payload)));
  return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
}
export async function protectedBackup(data,prefs,history,selection=null) {
  const coverage=selection?.coverage??SECTIONS;
  const has=key=>coverage.includes(key);
  const entries=has('entries')?data.entries.filter(selection?.matches??(()=>true)):[];
  const trash=has('trash')?data.trash.filter(row=>!selection||selection.matches(row.entry)):[];
  const ids=new Set([...entries.map(row=>row.id),...trash.map(row=>row.id)]);
  const countdowns=has('countdowns')?data.countdowns:[];
  const countdownIds=new Set(countdowns.map(row=>row.id));
  const wishes=has('wishes')?data.wishes.map(row=>({...row,countdownId:countdownIds.has(row.countdownId)?row.countdownId:null})):[];
  const revisions=has('diaryRevisions')?data.diaryRevisions.filter(row=>ids.has(row.id)):[];
  const categoryIds=new Set([...entries,...trash.map(row=>row.entry),...revisions.flatMap(row=>row.versions)].map(row=>row.categoryId));
  const categories=selection?data.categories.filter(row=>categoryIds.has(row.id)):data.categories;
  const tags=selection?tagObjects(entries.flatMap(row=>row.tags)):data.tags;
  const payload={...createBackup({entries,categories,tags,countdowns,wishes,memoryExclusions:data.memoryExclusions.filter(row=>ids.has(row.id))},
    has('settings')?prefs:null,history.filter(row=>ids.has(row.id))),
    formatVersion:4,scope:selection?'partial':'full',coverage,trash,diaryRevisions:revisions};
  return {...payload,integrity:{algorithm:'SHA-256',digest:await checksum(payload)}};
}

export async function readBackup(raw) {
  let input;
  try {input=JSON.parse(raw.replace(/^\uFEFF/,''));}
  catch {throw new Error('올바른 JSON 백업 파일을 선택해 주세요.');}
  if(input?.formatVersion!==4)return {...parseBackup(raw),createdAt:input.createdAt,appVersion:input.appVersion,scope:'full',
    hasPrefs:true,trash:[],diaryRevisions:[],integrityLabel:'구버전 · 구조 검사 통과'};
  const {integrity,...payload}=input;
  if(integrity?.algorithm!=='SHA-256'||!/^\w{64}$/.test(integrity.digest)||await checksum(payload)!==integrity.digest)
    throw new Error('체크섬이 일치하지 않아요. 백업 파일이 손상되었을 수 있어요.');
  const {coverage,scope,trash,diaryRevisions}=input;
  if(!['full','partial'].includes(scope)||!Array.isArray(coverage)||new Set(coverage).size!==coverage.length||
    coverage.some(key=>!SECTIONS.includes(key))||(scope==='full'&&coverage.length!==SECTIONS.length))
    throw new Error('백업의 선택 범위가 올바르지 않아요.');
  for(const key of SECTIONS.filter(key=>key!=='settings')) {
    if(!Array.isArray(input[key])||(!coverage.includes(key)&&input[key].length))throw new Error(key+' 목록이 올바르지 않아요.');
  }
  const hasPrefs=coverage.includes('settings');
  if(!hasPrefs&&input.settings!==null)throw new Error('환경설정 포함 여부가 올바르지 않아요.');
  const base=parseBackup(JSON.stringify({...input,formatVersion:3,settings:hasPrefs?input.settings:DEFAULT_PREFS}));
  const ids=new Set(base.entries.map(row=>row.id));
  const countdownIds=new Set(base.countdowns.map(row=>row.id));
  if(input.wishes.some(row=>row.countdownId!==null&&!countdownIds.has(row.countdownId)))
    throw new Error('백업의 소원이 존재하지 않는 D-day를 참조해요.');
  const categoryIds=new Set(base.categories.map(row=>row.id));
  const safeCategory=entry=>({...entry,categoryId:categoryIds.has(entry.categoryId)?entry.categoryId:null});
  const archive=[];
  const envelope={formatVersion:3,appVersion:input.appVersion,createdAt:input.createdAt,categories:[],tags:[],
    settings:DEFAULT_PREFS,memoryExclusions:[],memoryHistory:[],countdowns:[],wishes:[]};
  for(const [index,row] of trash.entries()){
    if(!row?.entry||row.entry.id!==row.id||ids.has(row.id)||!Number.isSafeInteger(row.deletedAt)||
      !Number.isSafeInteger(row.expiresAt)||row.expiresAt-row.deletedAt!==30*86400000||typeof row.excluded!=='boolean')
      throw new Error('휴지통 '+(index+1)+'번째 항목이 올바르지 않아요.');
    const parsed=parseBackup(JSON.stringify({...envelope,entries:[{...row.entry,categoryId:null}]}));
    ids.add(row.id);
    archive.push({id:row.id,entry:{...parsed.entries[0],categoryId:safeCategory(row.entry).categoryId},excluded:row.excluded,deletedAt:row.deletedAt,expiresAt:row.expiresAt});
  }
  const revisionIds=new Set();
  for(const [index,row] of diaryRevisions.entries()){
    if(!row||!ids.has(row.id)||revisionIds.has(row.id)||!Array.isArray(row.versions)||row.versions.length>50||
      row.versions.some(v=>!v||typeof v.title!=='string'||typeof v.content!=='string'||
        ![null,...MOODS.map(([id])=>id)].includes(v.mood)||!(v.categoryId===null||typeof v.categoryId==='string')||
        !Array.isArray(v.tags)||v.tags.some(tag=>typeof tag!=='string')||!(v.savedAt===null||typeof v.savedAt==='string'&&Number.isFinite(Date.parse(v.savedAt)))))
      throw new Error('수정 이력 '+(index+1)+'번째 항목이 올바르지 않아요.');
    revisionIds.add(row.id);
  }
  return {...base,formatVersion:4,createdAt:input.createdAt,appVersion:input.appVersion,scope,hasPrefs,
    trash:archive,diaryRevisions:diaryRevisions.map(row=>({id:row.id,versions:row.versions.map(safeCategory)})),integrityLabel:'SHA-256 일치'};
}

export function mergeProtected(current,backup,prefer) {
  const result=mergeBackup(current,backup,prefer);
  const currentByDate=new Map(current.entries.map(row=>[row.date,row]));
  const resultByDate=new Map(result.entries.map(row=>[row.date,row]));
  const used=new Set([...result.entries.map(row=>row.id),...current.trash.map(row=>row.id)]);
  const mapped=new Map();
  for(const row of backup.entries) {
    const previous=currentByDate.get(row.date);
    if(!previous||prefer||previous.id===row.id)mapped.set(row.id,resultByDate.get(row.date).id);
  }
  // A legacy active entry can share an ID with a local trashed copy.
  const archiveIds=new Set(current.trash.map(row=>row.id));
  const remappedLocal=new Map();
  for(const row of result.entries)if(archiveIds.has(row.id)){
    const id=crypto.randomUUID();
    remappedLocal.set(row.id,id);
    used.add(id);row.id=id;
  }
  for(const [from,to] of mapped)if(remappedLocal.has(to))mapped.set(from,remappedLocal.get(to));
  for(const rows of [result.memoryExclusions,result.memoryHistory])for(const row of rows)
    if(remappedLocal.has(row.id))row.id=remappedLocal.get(row.id);
  result.trash=[...current.trash];
  for(const row of backup.trash){
    const same=current.trash.find(candidate=>candidate.id===row.id&&candidate.deletedAt===row.deletedAt&&candidate.entry.content===row.entry.content);
    const id=same?row.id:used.has(row.id)?crypto.randomUUID():row.id;
    mapped.set(row.id,id);
    used.add(id);
    if(!same)result.trash.push({...row,id,entry:{...row.entry,id,categoryId:categoryFromBackup(row.entry.categoryId)}});
  }
  function categoryFromBackup(id){
    const category=backup.categories.find(row=>row.id===id);
    return category?result.categories.find(row=>fold(row.name)===fold(category.name))?.id??null:null;
  }
  const revisions=new Map(current.diaryRevisions.map(row=>[row.id,row.versions]));
  for(const row of backup.diaryRevisions){
    const id=mapped.get(row.id);
    if(!id)continue;
    const versions=[...(revisions.get(id)??[]),...row.versions.map(v=>({...v,categoryId:categoryFromBackup(v.categoryId)}))];
    revisions.set(id,[...new Map(versions.map(v=>[canonical(v),v])).values()].sort((a,b)=>(a.savedAt??'').localeCompare(b.savedAt??'')).slice(-50));
  }
  result.diaryRevisions=[...revisions].filter(([id])=>used.has(id)&&(!remappedLocal.has(id)||archiveIds.has(id))).map(([id,versions])=>({id,versions}));
  return result;
}
