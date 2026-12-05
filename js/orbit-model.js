import {localDate,monthLength,pad,validDate} from './utils.js';

export const PLANETS = [
  ['moon','달빛 행성','#e8ecf5','#7184aa'],
  ['gold','황금 행성','#ffd580','#bc7854'],
  ['blue','푸른 행성','#8da9ff','#384c98'],
  ['green','에메랄드 행성','#8fe3b0','#327862'],
  ['amethyst','자수정 행성','#ba91e8','#624599'],
  ['red','붉은 행성','#ff9b95','#963d59']
];
export const MODES = [['countdown','카운트다운'],['elapsed','경과일'],['anniversary','기념일']];
export const WISH_STATES = [['active','이루고 싶은 소원'],['achieved','이루어진 소원'],['archived','보관된 소원']];

const DAY = 86400000;
function dayNumber(key) {
  const [year,month,day] = key.split('-').map(Number);
  const civil = new Date(0);
  civil.setUTCFullYear(year,month-1,day);
  return civil.getTime()/DAY;
}
export const dayDifference = (later,earlier) => dayNumber(later)-dayNumber(earlier);

function occurrence(anchor,year) {
  const [,month,day]=anchor.split('-').map(Number);
  return String(year).padStart(4,'0')+'-'+pad(month)+'-'+pad(Math.min(day,monthLength(year,month)));
}
export function annualCycle(anchor,today) {
  const year=Number(today.slice(0,4));
  const current=occurrence(anchor,year);
  const exact=today===current && today>=anchor;
  return {
    previous:today<anchor ? null : occurrence(anchor,year-(today<=current?1:0)),
    next:today<anchor ? anchor : occurrence(anchor,year+(today>current?1:0)),
    exact
  };
}
export function orbitStatus(entry,today=localDate()) {
  // Completed records freeze at their local completion date.
  if(entry.completedDate) today=entry.completedDate;
  let start=entry.startDate, target=entry.targetDate;
  const anchor=entry.mode==='countdown'?target:start;
  let elapsedStart=start;
  if(entry.repeat==='yearly'&&anchor) {
    const cycle=annualCycle(anchor,today);
    start=cycle.previous??start;
    target=cycle.next;
    if(entry.mode!=='countdown') elapsedStart=cycle.exact?today:(cycle.previous||anchor);
  }
  const elapsed=elapsedStart?dayDifference(today,elapsedStart):null;
  const remaining=target?dayDifference(target,today):null;
  let progress=null;
  if(start&&target) {
    const span=dayDifference(target,start);
    progress=span===0?(today<target?0:100):Math.max(0,Math.min(100,dayDifference(today,start)/span*100));
  }
  let label;
  if(entry.mode==='countdown') label=remaining===0?'D-DAY':remaining>0?'D-'+remaining:'D+'+Math.abs(remaining);
  else if(elapsed<0) label='시작까지 '+Math.abs(elapsed)+'일';
  else label=(elapsed+(entry.mode==='anniversary'?1:0))+'일';
  return {start,target,elapsed,remaining,progress,label};
}

export function orbitError(item) {
  if(typeof item.title!=='string'||!item.title.trim()||item.title.length>120) return '제목을 1~120자로 입력해 주세요.';
  if(!MODES.some(([key])=>key===item.mode)||!PLANETS.some(([key])=>key===item.planet)||
    !['none','yearly'].includes(item.repeat)) return '계산 방식, 반복, 행성을 확인해 주세요.';
  if((item.startDate!==null&&!validDate(item.startDate))||(item.targetDate!==null&&!validDate(item.targetDate))) return '날짜를 확인해 주세요.';
  if(item.mode==='countdown'&&!item.targetDate) return '카운트다운에는 목표일이 필요해요.';
  if(item.mode!=='countdown'&&!item.startDate) return '경과일과 기념일에는 시작일이 필요해요.';
  if(item.startDate&&item.targetDate&&item.startDate>item.targetDate) return '시작일은 목표일보다 늦을 수 없어요.';
  return '';
}

export function wishError(item) {
  if(typeof item.title!=='string'||!item.title.trim()||item.title.length>120) return '제목을 1~120자로 입력해 주세요.';
  if(!validDate(item.date)||(item.targetDate!==null&&!validDate(item.targetDate))) return '날짜를 확인해 주세요.';
  if(!WISH_STATES.some(([status])=>item.status)) return '소원 상태를 확인해 주세요.';
  if(item.status==='achieved'&&!validDate(item.achievedDate)) return '달성 날짜를 입력해 주세요.';
  return '';
}
export function nowAfter(previous) {
  return new Date(Math.max(Date.now(),(Date.parse(previous)||0)+1)).toISOString();
}

export function featureCountdown(items,id) {
  return items.map(item=>{
    const featured=item.id===id&&!item.completedAt;
    return featured===item.featured?item:{...item,featured,updatedAt:nowAfter(item.updatedAt)};
  });
}
