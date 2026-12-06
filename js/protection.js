import {button,el,entryTitle,field,formatDate} from './utils.js';
import {cleanTrash,readAll,readRevisions,restoreTrash,trimRevisions} from './database.js';
import {clearGalaxyCache} from './galaxy.js';

export function closeDialog() {
  const dialog=document.querySelector('dialog[open]');
  if(!dialog)return Promise.resolve();
  return new Promise(resolve=>{dialog.addEventListener('close',resolve,{once:true});dialog.close('cancel');});
}
const asTime=value=>value?new Date(value).toLocaleString('ko-KR'):'기록 없음';
export async function revisionDialog(app,entry,restore) {
  const versions=(await readRevisions(app.db,entry.id)).reverse();
  const length=value=>Array.from(value).length+'자';
  const list=versions.map(version=>el('details',{class:'panel'},
    el('summary',{},asTime(version.savedAt)+' · '+(version.title||'제목 없음')+' · '+length(version.content)),
    el('div',{class:'protection-compare'},
      el('div',{},el('h3',{},'이전 본문'),el('p',{class:'diary-text'},version.content)),
      el('div',{},el('h3',{},'현재 본문'),el('p',{class:'diary-text'},entry.content))),
    button('이 버전 복원',async()=>{
      await closeDialog();
      if(await app.confirm('이전 버전 복원','현재 내용을 수정 이력에 남기고 선택한 내용을 복원해요.','복원'))await restore(version);
    })));
  await app.prompt('일기 수정 이력',list.length?list:[el('p',{},'보관된 수정 이력이 없어요.')],'닫기',()=>true,{cancel:false});
}

export async function trashDialog(app,guarded) {
  await cleanTrash(app.db);
  const data=await readAll(app.db);
  const selected=new Set();
  const status=el('p',{role:'status'});
  const rows=el('div',{class:'stack'});
  const reload=async()=>{await app.refresh();app.render();};
  async function restore(rowsToRestore) {
    for(const item of rowsToRestore) {
      const current=(await readAll(app.db,false)).entries.find(e=>e.date===item.entry.date);
      if(!current) {await restoreTrash(app.db,item.id);continue;}
      const body=el('textarea',{rows:6,'aria-label':'수동 병합 본문'},current.content+'\n\n'+item.entry.content);
      const mode=el('select',{'aria-label':'충돌 처리'},
        ...[['keep','현재 일기 유지'],['replace','휴지통 일기로 교체'],['merge','본문 수동 병합']].map(([value,label])=>el('option',{value},label)));
      if(await app.prompt('복원 날짜 충돌',[el('p',{},formatDate(item.entry.date)+'에 새 일기가 있어요. 교체되는 일기는 휴지통으로 이동해요.'),
        mode,el('div',{class:'protection-compare'},el('div',{},el('h3',{},'현재'),el('p',{class:'diary-text'},current.content)),
        el('div',{},el('h3',{},'휴지통'),el('p',{class:'diary-text'},item.entry.content))),field('병합할 본문',body)],'복원')&&mode.value!=='keep')
        await restoreTrash(app.db,item.id,mode.value,current,body.value);
    }
    await reload();
  }
  const delayed=action=>guarded(async()=>{await closeDialog();await action();});
  for(const item of data.trash.sort((a,b)=>b.deletedAt-a.deletedAt)){
    const check=el('input',{type:'checkbox'});
    check.addEventListener('change',()=>{if(check.checked)selected.add(item.id);else selected.delete(item.id);status.textContent=selected.size+'개 선택';});
    rows.append(el('section',{class:'panel stack'},field(entryTitle(item.entry),check),
      el('small',{},formatDate(item.entry.date)+' · 삭제 '+asTime(item.deletedAt)+' · '+Math.ceil((item.expiresAt-Date.now())/86400000)+'일 남음'),
      el('details',{},el('summary',{},'미리보기'),el('p',{class:'diary-text'},item.entry.content)),
      el('div',{class:'actions'},button('복원',delayed(()=>restore([item]))),
        button('영구 삭제',delayed(async()=>{
          if(await app.confirm('일기 영구 삭제','이 일기와 수정 이력을 영구 삭제해요.','영구 삭제')){await cleanTrash(app.db,[item.id]);await reload();}
        }),{class:'danger'}))));
  }
  await app.prompt('30일 휴지통',[el('p',{},data.trash.length+'개의 일기'),status,rows,
    ...(data.trash.length?[el('div',{class:'actions'},
      button('선택 복원',guarded(async()=>{if(selected.size){await closeDialog();await restore(data.trash.filter(row=>selected.has(row.id)));}})),
      button('휴지통 비우기',delayed(async()=>{
        if(await app.confirm('휴지통 비우기','휴지통의 일기와 수정 이력을 영구 삭제해요.','비우기')){await cleanTrash(app.db,data.trash.map(item=>item.id));await reload();}
      }),{class:'danger'}))]:[])],'닫기',()=>true,{cancel:false});
}
export const revisionCount=data=>data.diaryRevisions.reduce((n,row)=>n+row.versions.length,0);
export async function storageDialog(app,guarded) {
  const data=await readAll(app.db);
  const format=bytes=>Number.isFinite(bytes)?(bytes/1024).toLocaleString('ko-KR',{maximumFractionDigits:1})+' KiB':'확인할 수 없음';
  const size=value=>format(new Blob([JSON.stringify(value)]).size);
  const estimate=await navigator.storage?.estimate?.().catch(()=>null);
  const persisted=await navigator.storage?.persisted?.().catch(()=>null);
  const report=el('p',{role:'status'},'영구 저장 · '+(persisted===true?'허용됨':persisted===false?'허용되지 않음':'지원 여부를 확인할 수 없음'));
  await app.prompt('저장소 관리',[el('p',{},'브라우저 사용량 '+format(estimate?.usage)+' / 할당량 '+format(estimate?.quota)),
    el('p',{},'JSON 기준 추정 크기 · 일기 '+size(data.entries)+' · 휴지통 '+size(data.trash)+' · 이력 '+size(data.diaryRevisions)+' · D-day 및 소원 '+size([data.countdowns,data.wishes])),
    report,el('p',{},'영구 저장을 허용해도 직접 사이트 데이터를 삭제하거나 기기를 초기화하면 데이터가 사라질 수 있어요.'),
    el('div',{class:'actions'},
      button('영구 저장 요청',guarded(async()=>{report.textContent=await navigator.storage?.persist?.()?'영구 저장이 허용되었어요.':'브라우저에서 영구 저장을 허용하지 않았어요.';})),
      button('만료 항목·그래픽 정리',guarded(async()=>{await cleanTrash(app.db);clearGalaxyCache();report.textContent='만료 휴지통과 재생성 가능한 은하 캐시를 정리했어요.';})),
      button('오래된 수정 이력 정리',guarded(async()=>{
        await closeDialog();
        const limit=app.prefs.revisionLimit;
        if(await app.confirm('수정 이력 정리','설정의 보관 개수보다 오래된 버전은 영구 삭제돼요.','정리')){await trimRevisions(app.db,limit);app.notify('수정 이력을 정리했어요.');}
      })))],'닫기',()=>true,{cancel:false});
}
