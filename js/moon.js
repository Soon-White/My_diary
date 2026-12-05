import {button,dateFromKey,el,formatDate,localDate} from './utils.js';

const DAY = 86400000;
const radians = Math.PI/180;
const normalize = angle => ((angle%360)+360)%360;
const sin = angle => Math.sin(angle*radians);

// Dominant periodic terms from Meeus, Astronomical Algorithms, 2nd ed., ch. 25 and 47.
const longitudeTerms = [
  [0,0,1,0,6288774],[2,0,-1,0,1274027],[2,0,0,0,658314],[0,0,2,0,213618],
  [0,1,0,0,-185116],[0,0,0,2,-114332],[2,0,-2,0,58793],[2,-1,-1,0,57066],
  [2,0,1,0,53322],[2,-1,0,0,45758],[0,1,-1,0,-40923],[1,0,0,0,-34720],
  [0,1,1,0,-30383],[2,0,0,-2,15327],[0,0,1,2,-12528],[0,0,1,-2,10980],
  [4,0,-1,0,10675],[0,0,3,0,10034],[4,0,-2,0,8548],[2,1,-1,0,-7888],
  [2,1,0,0,-6766],[1,0,-1,0,-5163],[1,1,0,0,4987],[2,-1,1,0,4036]
];

export function elongation(date) {
  // Convert UTC approximately to TT. The 69 s offset is appropriate near the current era.
  const t = (date.getTime()/DAY+2440587.5+69/86400-2451545)/36525;
  const t2 = t*t, t3 = t2*t, t4 = t3*t;
  const d = normalize(297.8501921+445267.1114034*t-0.0018819*t2+t3/545868-t4/113065000);
  const m = normalize(357.5291092+35999.0502909*t-0.0001536*t2+t3/24490000);
  const mp = normalize(134.9633964+477198.8675055*t+0.0087414*t2+t3/69699-t4/14712000);
  const f = normalize(93.272095+483202.0175233*t-0.0036539*t2-t3/3526000+t4/863310000);
  const e = 1-0.002516*t-0.0000074*t2;
  const meanMoon = 218.3164477+481267.88123421*t-0.0015786*t2+t3/538841-t4/65194000;
  const meanSun = 280.46646+36000.76983*t+0.0003032*t2;
  const lunar = longitudeTerms.reduce((sum,[a,b,c,g,coefficient]) =>
    sum+coefficient*e**Math.abs(b)*sin(a*d+b*m+c*mp+g*f),0);
  const solar = (1.914602-0.004817*t-0.000014*t2)*sin(m)+(0.019993-0.000101*t)*sin(2*m)+0.000289*sin(3*m);
  return normalize(meanMoon+lunar/1e6-meanSun-solar);
}

function crossing(date,target,direction) {
  const time = date.getTime();
  let before = time, after = time;
  let previous = normalize(elongation(date)-target);
  for (let step=1;step<=34;step++) {
    const next = time+direction*step*DAY;
    const angle = normalize(elongation(new Date(next))-target);
    if (direction===1 ? angle<previous : angle>previous) {
      [before,after] = direction===1 ? [next-DAY,next] : [next,next+DAY];
      break;
    }
    previous = angle;
  }
  for (let i=0;i<24;i++) {
    const mid = (before+after)/2;
    if (normalize(elongation(new Date(mid))-target)>180) before=mid;
    else after=mid;
  }
  return new Date(after);
}

const names = ['삭','초승달','상현달','차오르는 달','보름달','기우는 달','하현달','그믐달'];
export function moonPhase(date) {
  const angle = elongation(date);
  const illumination = (1-Math.cos(angle*radians))/2;
  return {angle,illumination,waxing:angle<180,name:names[Math.round(angle/45)%8]};
}
export function moonDetails(date) {
  return {...moonPhase(date),age:(date-crossing(date,0,-1))/DAY,
    nextNew:crossing(date,0,1),nextFull:crossing(date,180,1)};
}
export const phaseForKey = key => moonPhase(dateFromKey(key));

function moonIcon({waxing,illumination}) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 40 40');
  svg.setAttribute('aria-hidden','true');
  const shape = (tag,attrs) => {
    const node = document.createElementNS(svg.namespaceURI,tag);
    for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
    svg.append(node);
  };
  shape('circle',{cx:20,cy:20,r:17,fill:'#263352',stroke:'#7783a0','stroke-width':0.7});
  const sweep = waxing?1:0;
  const terminator = illumination>=0.5 ? sweep : 1-sweep;
  shape('path',{fill:'#fff3d5',d:'M20 3 A17 17 0 0 '+sweep+' 20 37 A'+
    Math.abs(2*illumination-1)*17+' 17 0 0 '+terminator+' 20 3 Z'});
  return svg;
}

export function moonButton(app,key,label='달 위상',instant=dateFromKey(key)) {
  const phase = moonPhase(instant);
  return button([moonIcon(phase),el('span',{},label+' · '+phase.name)],() => {
    const details = moonDetails(instant);
    app.prompt(label,[
      el('p',{},formatDate(key)+' · '+details.name),
      el('p',{},'조명 '+Math.round(details.illumination*100)+'% · 월령 '+details.age.toFixed(1)+'일'),
      el('p',{},'다음 삭 '+formatDate(localDate(details.nextNew))),
      el('p',{},'다음 보름달 '+formatDate(localDate(details.nextFull))),
      el('small',{},'예상 날짜는 실제 관측 시각과 다를 수 있어요.')
    ],'닫기');
  },{class:'moon-phase'});
}

export function diaryMetadata(entry,date,ids=false) {
  const timestamp = value => value && Number.isFinite(Date.parse(value))
    ? new Intl.DateTimeFormat('ko-KR',{dateStyle:'long',timeStyle:'short'}).format(new Date(value)) : '기록 없음';
  return el('dl',{class:'diary-metadata'},
    el('dt',{},'기록 날짜'),el('dd',{},formatDate(date)),
    el('dt',{},'최초 작성'),el('dd',{id:ids?'created-time':null},timestamp(entry?.createdAt)),
    el('dt',{},'마지막 수정'),el('dd',{id:ids?'updated-time':null},timestamp(entry?.updatedAt)));
}
