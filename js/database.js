import {fold} from './utils.js';

export const DB_NAME = 'star-diary';
export const DB_VERSION = 3;
export const DEFAULT_CATEGORIES = ['일상','생각','추억','목표','기타'].map((name,index) => ({id:'default-'+index,name}));
const ORBIT_STORES = ['countdowns','wishes'];
const STORES = ['entries','categories','tags',...ORBIT_STORES,'memoryExclusions'];

function upgrade(db, transaction, previousVersion) {
  if (previousVersion < 1) {
    const entries = db.createObjectStore('entries', {keyPath:'id'});
    entries.createIndex('date','date',{unique:true});
    const categories = db.createObjectStore('categories',{keyPath:'id'});
    for (const category of DEFAULT_CATEGORIES) categories.add(category);
    db.createObjectStore('tags',{keyPath:'key'});
  }
  if(previousVersion<2) for(const name of ORBIT_STORES) db.createObjectStore(name,{keyPath:'id'});
  if(previousVersion<3) db.createObjectStore('memoryExclusions',{keyPath:'id'});
}
export function openDiary(factory = indexedDB) {
  return new Promise((resolve,reject) => {
    const request = factory.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = event => upgrade(request.result,request.transaction,event.oldVersion);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('다른 탭에서 별의 기록을 닫고 다시 열어 주세요.'));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}
function run(db, names, mode, handler) {
  return new Promise((resolve,reject) => {
    const transaction = db.transaction(names,mode);
    const stores = Object.fromEntries(names.map(name => [name, transaction.objectStore(name)]));
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error || new Error('저장이 취소되었습니다.'));
    try { handler(stores); }
    catch (error) { transaction.abort(); reject(error); }
  });
}
export async function readAll(db) {
  const requests = {};
  await run(db, STORES, 'readonly', stores => {
    for (const name of STORES) requests[name] = stores[name].getAll();
  });
  return Object.fromEntries(STORES.map(name => [name,requests[name].result]));
}
export function saveEntry(db, entry, expected, tags) {
  return run(db, ['entries','categories','tags'], 'readwrite', stores => {
    const current = stores.entries.get(entry.id);
    current.onsuccess = () => {
      if ((current.result?.updatedAt ?? null) !== expected) {
        current.transaction.abort();
        return;
      }
      if (entry.categoryId) {
        const category = stores.categories.get(entry.categoryId);
        category.onsuccess = () => {
          if (!category.result) category.transaction.abort();
          else stores.entries.put(entry);
        };
      } else stores.entries.put(entry);
      for (const tag of tags) stores.tags.put(tag);
    };
  });
}
export function deleteEntry(db, entry) {
  return run(db, ['entries','memoryExclusions'], 'readwrite', ({entries,memoryExclusions}) => {
    const request = entries.get(entry.id);
    request.onsuccess = () => {
      if (request.result && (request.result.updatedAt ?? null) === (entry.updatedAt ?? null)) {
        entries.delete(entry.id);
        memoryExclusions.delete(entry.id);
      }
      else request.transaction.abort();
    };
  });
}
export function saveCategory(db, category) {
  return run(db,['categories'],'readwrite',({categories}) => {
    const request = categories.getAll();
    request.onsuccess = () => {
      const conflict = request.result.some(item => item.id !== category.id && fold(item.name) === fold(category.name));
      if (conflict) request.transaction.abort();
      else categories.put(category);
    };
  });
}
export function deleteCategory(db,id) {
  return run(db,['entries','categories'],'readwrite',({entries,categories}) => {
    categories.delete(id);
    const request = entries.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      if (cursor.value.categoryId === id) cursor.update({...cursor.value, categoryId:null, updatedAt:new Date(Math.max(Date.now(), (Date.parse(cursor.value.updatedAt)||0)+1)).toISOString()});
      cursor.continue();
    };
  });
}
export function replaceData(db, data, expected) {
  return run(db, STORES, 'readwrite', stores => {
    const write = () => {
      for (const name of STORES) {
        stores[name].clear();
        for (const value of data[name]??[]) stores[name].add(value);
      }
    };
    if (!expected) {
      write();
      return;
    }
    let remaining = STORES.length;
    for (const name of STORES) {
      const request = stores[name].getAll();
      request.onsuccess = () => {
        if (JSON.stringify(request.result) !== JSON.stringify(expected[name])) request.transaction.abort();
        else if (--remaining === 0) write();
      };
    }
  });
}

export async function changeOrbit(db, transform) {
  let result;
  let failure;
  try {
    await run(db,ORBIT_STORES,'readwrite',stores=>{
      const requests=ORBIT_STORES.map(name=>stores[name].getAll());
      let remaining=requests.length;
      for(const request of requests) request.onsuccess=()=>{
        if(--remaining) return;
        try {
          const current=Object.fromEntries(ORBIT_STORES.map((name,index)=>[name,requests[index].result]));
          result=transform(current);
          for(const name of ORBIT_STORES) {
            const after=new Map(result[name].map(item=>[item.id,item]));
            for(const item of current[name]) if(!after.has(item.id)) stores[name].delete(item.id);
            for(const item of after.values()) stores[name].put(item);
          }
        } catch(error) {
          failure=error;
          request.transaction.abort();
        }
      };
    });
  } catch(error) { throw failure||error; }
  return result;
}

export function setMemoryExclusion(db,id,excluded) {
  return run(db,['entries','memoryExclusions'],'readwrite',({entries,memoryExclusions})=>{
    if(!excluded) {memoryExclusions.delete(id);return;}
    const request=entries.getKey(id);
    request.onsuccess=()=>{
      if(request.result===undefined)request.transaction.abort();
      else memoryExclusions.put({id});
    };
  });
}
export const clearMemoryExclusions=db=>run(db,['memoryExclusions'],'readwrite',({memoryExclusions})=>memoryExclusions.clear());
