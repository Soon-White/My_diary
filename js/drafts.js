const PREFIX='star-diary-pending:';

export function writeDraft(id, record) {
  try {
    if (record) localStorage.setItem(PREFIX+id,JSON.stringify(record));
    else localStorage.removeItem(PREFIX+id);
    return true;
  } catch { return false; }
}

export function pendingDrafts() {
  const drafts=[];
  try {
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);
      if(!key?.startsWith(PREFIX))continue;
      try {
        const value=JSON.parse(localStorage.getItem(key));
        if(value?.draft?.id&&Array.isArray(value.draft.tags))drafts.push({...value,key:key.slice(PREFIX.length)});
      } catch { /* A damaged browser record does not hide other pending edits. */ }
    }
  } catch { /* The browser can disable localStorage. */ }
  return drafts.sort((a,b)=>b.time-a.time);
}
