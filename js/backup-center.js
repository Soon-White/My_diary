import {checkField,diarySelection} from './book.js';
import {protectedBackup} from './backup-v4.js';
import {button,download,el,localDate} from './utils.js';

const key='star-diary-backup-status';
export function backupStatus() {
  try{return JSON.parse(localStorage.getItem(key)||'{}')??{};}catch{return {};}
}
export function stampBackup(values) {
  try{localStorage.setItem(key,JSON.stringify({...backupStatus(),...values}));}catch{}
}
export function backupDue(prefs,now=Date.now()) {
  if(!prefs.backupInterval)return false;
  const {first,lastFull,dismissed}=backupStatus();
  if(!first){stampBackup({first:now});return false;}
  return now-Math.max(lastFull||first,dismissed||0)>=prefs.backupInterval*86400000;
}
export function backupNotice(app) {
  if(!backupDue(app.prefs))return null;
  const notice=el('aside',{class:'backup-reminder row between'});
  notice.append(el('span',{},'최근 전체 백업이 오래되었어요.'),
    button('백업 설정',()=>app.navigate('settings')),
    button('나중에',()=>{stampBackup({dismissed:Date.now()});notice.remove();}));
  return notice;
}
export async function exportBackup(app,data,partial=false){
  let selection=null;
  if(partial) {
    const choices=diarySelection(data);
    const labels={entries:'일기',countdowns:'D-day',wishes:'소원',diaryRevisions:'수정 이력',trash:'휴지통',settings:'환경설정'};
    const options=Object.entries(labels).map(([key,label])=>[key,checkField(label,key==='entries')]);
    const linked=checkField('연결된 D-day와 소원을 함께 포함');
    const counts=el('p',{role:'status'});
    const box=el('div',{class:'stack'},choices.node,options.map(([,item])=>item.node),linked.node,counts);
    const selected=()=>{
      const marked=options.filter(([,item])=>item.input.checked).map(([key])=>key);
      if(linked.input.checked&&(marked.includes('countdowns')||marked.includes('wishes')))
        return [...new Set([...marked,'countdowns','wishes'])];
      return marked;
    };
    function update(){
      const marked=new Set(selected());
      const active=marked.has('entries')?data.entries.filter(choices.matches):[];
      const trash=marked.has('trash')?data.trash.filter(row=>choices.matches(row.entry)):[];
      const ids=new Set([...active,...trash.map(row=>row.entry)].map(row=>row.id));
      const revisions=marked.has('diaryRevisions')?data.diaryRevisions.filter(row=>ids.has(row.id)).reduce((total,row)=>total+row.versions.length,0):0;
      counts.textContent='일기 '+active.length+'개 · D-day '+(marked.has('countdowns')?data.countdowns.length:0)+'개 · 소원 '+(marked.has('wishes')?data.wishes.length:0)+'개 · 휴지통 '+trash.length+'개 · 수정 이력 '+revisions+'개'+(marked.has('settings')?' · 환경설정 포함':'');
    }
    box.addEventListener('change',update);box.addEventListener('input',update);update();
    if(!await app.prompt('선택적 백업',[box],'선택한 데이터 백업',()=>selected().length>0))return;
    selection={coverage:selected(),matches:choices.matches};
  }
  const backup=await protectedBackup(data,app.prefs,app.memory.snapshot(),selection);
  download('star-diary-backup-'+localDate()+(selection?'-partial':'')+'.json','application/json;charset=utf-8',JSON.stringify(backup,null,2));
  stampBackup({lastFile:Date.now(),...(selection?{}:{lastFull:Date.now()})});
  app.notify('백업 파일을 만들었어요. 다운로드한 파일의 보관 위치를 확인해 주세요.');
  app.render();
}
