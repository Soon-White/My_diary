import {closeDialog} from './protection.js';
import {orbitStatus,PLANETS} from './orbit-model.js';
import {monthKey} from './galaxy.js';
import {celebrationSky} from './orbit-art.js';
import {button,el,field,formatDate,localDate,monthLength} from './utils.js';

export const CELESTIAL_OPTIONS=[
  ['stars','날짜별 기록 별'],['planets','D-day 행성'],['orbits','행성 궤도선'],['wishes','별똥별 소원'],
  ['completed','완료된 목표'],['achieved','달성된 소원'],['archived','보관된 소원'],['names','천체 이름'],
  ['numbers','D-day 숫자'],['links','행성과 소원의 연결선']
];
const anchor=date=>date?.slice(0,7);
const safeDate=date=>date?formatDate(date):'지정 없음';
export function monthObjects(data,prefs,year,month,today=localDate()) {
  const hidden=new Set(prefs.celestialHidden);
  const key=monthKey(year,month),first=key+'-01',last=key+'-'+monthLength(year,month);
  const current=key===anchor(today),past=key<anchor(today);
  const date=current?today:last;
  const planets=hidden.has('planets')?[]:(data.countdowns??[]).flatMap(item=>{
    if(item.completedAt&&!item.completedDate)return [];
    const done=!!item.completedDate&&item.completedDate<=date;
    if(done&&hidden.has('completed'))return [];
    const effective=orbitStatus({...item,completedDate:done?item.completedDate:null},date);
    const elapsedMode=item.mode!=='countdown';
    const starts=elapsedMode?item.startDate:effective.start||effective.target;
    const ends=done?item.completedDate:effective.target;
    const overlaps=starts&&starts<=last&&(!ends||ends>=first);
    const inMonth=anchor(item.completedDate)===key||anchor(effective.target)===key;
    if(!(inMonth||overlaps||current&&!done&&(!item.completedDate||item.completedDate>today)))return [];
    return [{id:item.id,item,type:'planet',done,forecast:!current&&!past,label:effective.label,status:effective}];
  }).sort((a,b)=>Number(b.item.featured)-Number(a.item.featured)||
    (a.status.target??'9999').localeCompare(b.status.target??'9999')||a.id.localeCompare(b.id));
  const wishes=hidden.has('wishes')?[]:(data.wishes??[]).flatMap(item=>{
    if(!item.date||item.status==='achieved'&&!item.achievedDate)return [];
    const achieved=item.achievedDate&&item.achievedDate<=date;
    if(achieved&&hidden.has('achieved')||item.status==='archived'&&hidden.has('archived'))return [];
    const relevant=current?!achieved||anchor(item.achievedDate)===key:
      past?anchor(item.date)===key||anchor(item.achievedDate)===key:anchor(item.targetDate)===key&&!achieved;
    return relevant?[{id:item.id,item,type:'wish',done:!!achieved,forecast:!current&&!past}]:[];
  }).sort((a,b)=>Number(!a.item.targetDate)-Number(!b.item.targetDate)||
    (a.item.targetDate??'').localeCompare(b.item.targetDate??'')||b.item.date.localeCompare(a.item.date)||a.id.localeCompare(b.id));
  return {planets,wishes};
}
export function progressPoint(progress){
  const angle=(progress??0)*Math.PI/50;
  return [50+30*Math.sin(angle),50-30*Math.cos(angle)];
}
const slotPositions=[[13,17],[49,12],[84,17],[16,83],[49,88],[84,74]];
function slotIndex(object,slots) {
  let hash=0;
  for(const char of object.id)hash=(Math.imul(hash,31)+char.charCodeAt(0))>>>0;
  return hash%slots.length;
}
export function celestialLayout(objects){
  const slots=[...slotPositions];
  const points=[];
  function place(object){
    const related=object.type==='wish'?points.find(row=>row.type==='planet'&&row.id===object.item.countdownId):null;
    const index=related?slots.reduce((choice,slot,i)=>Math.hypot(slot[0]-related.x,slot[1]-related.y)<
      Math.hypot(slots[choice][0]-related.x,slots[choice][1]-related.y)?i:choice,0):slotIndex(object,slots);
    const [x,y]=slots.splice(index,1)[0];
    points.push({...object,x,y,related});
  }
  objects.planets.slice(0,3).forEach(place);
  objects.wishes.slice(0,3).forEach(place);
  return points;
}
const ns='http://www.w3.org/2000/svg';
function svg(tag,attrs,...children){
  const node=document.createElementNS(ns,tag);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
  node.append(...children);return node;
}
let gradientId=0;
function planetArt(object,orbit){
  const [,,light,dark]=PLANETS.find(row=>row[0]===object.item.planet)||PLANETS[0];
  const [x,y]=progressPoint(object.status.progress);
  const id='celestial-sphere-'+(++gradientId);
  const tone=object.done?'#ffd580':light;
  const fraction=(object.status.progress??0)*1.885;
  return svg('svg',{viewBox:'0 0 100 100',class:'celestial-planet','aria-hidden':'true'},
    svg('defs',{},svg('radialGradient',{id,cx:'30%',cy:'28%'},
      svg('stop',{offset:'0%','stop-color':'#fff8e5'}),svg('stop',{offset:'38%','stop-color':tone}),svg('stop',{offset:'100%','stop-color':object.done?'#ad7742':dark}))),
    ...(orbit?[svg('circle',{cx:50,cy:50,r:30,fill:'none',stroke:tone,'stroke-width':object.item.featured?2:1.3,opacity:.38}),
      svg('circle',{cx:50,cy:50,r:30,fill:'none',stroke:tone,'stroke-width':2.2,'stroke-dasharray':fraction+' 189',transform:'rotate(-90 50 50)'})]:[]),
    svg('circle',{cx:x,cy:y,r:19,fill:tone,opacity:'.15'}),svg('circle',{cx:x,cy:y,r:13,fill:'url(#'+id+')',stroke:tone,'stroke-width':1}),
    ...(['gold','amethyst'].includes(object.item.planet)?[svg('ellipse',{cx:x,cy:y,rx:21,ry:5,fill:'none',stroke:tone,'stroke-width':1.5,transform:'rotate(-24 '+x+' '+y+')'})]:[]));
}
function meteorArt(){
  return svg('svg',{viewBox:'0 0 70 48',class:'celestial-meteor','aria-hidden':'true'},
    svg('path',{d:'M3 39 Q26 40 54 13 Q35 39 3 39Z',fill:'currentColor',opacity:.52}),
    svg('path',{d:'M9 33 Q33 30 54 13',fill:'none',stroke:'currentColor',opacity:.50}),
    svg('path',{d:'M54 4 57 10 65 13 57 16 54 23 51 16 44 13 51 10Z',fill:'currentColor'}),
    svg('circle',{cx:42,cy:17,r:1,fill:'currentColor'}),svg('circle',{cx:18,cy:39,r:1.2,fill:'currentColor'}));
}
export function objectPreview(app,object) {
  const {item,type,status,forecast,done}=object;
  const lines=type==='planet'?[
    el('strong',{},object.label+' · '+(status.progress===null?'진행률 없음':Math.round(status.progress)+'%')),
    el('p',{},'시작일 '+safeDate(item.startDate)+' · 목표일 '+safeDate(status.target)),
    el('p',{},done?'완료 '+safeDate(item.completedDate):forecast?'예상 · 진행률은 해당 월 말일 기준':'진행 중'),
    ...app.data.wishes.filter(row=>row.countdownId===item.id).map(row=>el('p',{},'연결된 소원 · '+row.title))
  ]:[el('p',{class:'diary-text'},item.content),
    el('p',{},'작성 '+safeDate(item.date)+' · 목표 '+safeDate(item.targetDate)),
    el('p',{},done?'달성 '+safeDate(item.achievedDate):item.status==='archived'?'보관됨':'진행 중'),
    ...app.data.countdowns.filter(row=>row.id===item.countdownId).map(row=>el('p',{},'연결된 D-day · '+row.title))];
  const dialog=document.querySelector('dialog');
  dialog.classList.add('celestial-sheet');
  return app.prompt(item.title,[...lines,button('상세 보기',async()=>{
    await closeDialog();app.openOrbit(type==='planet'?'countdowns':'wishes',item.id);
  },{class:'primary'})],'닫기',()=>true,{cancel:false}).finally(()=>dialog.classList.remove('celestial-sheet'));
}
export function celestialList(app,objects) {
  return app.prompt('이 달의 천체',[
    ...[...objects.planets,...objects.wishes].map(object=>button((object.type==='planet'?'◉ ':'☄ ')+object.item.title,async()=>{
      await closeDialog();void objectPreview(app,object);
    }))],'닫기',()=>true,{cancel:false});
}
export function celestialLayer(app,objects,{preview=false,datesAt,onDate}={}){
  const hidden=new Set(app.prefs.celestialHidden);
  const points=celestialLayout(objects);
  const overlay=el('div',{class:'celestial-layer','aria-hidden':preview?'true':null});
  overlay.append(svg('svg',{class:'celestial-links',viewBox:'0 0 100 100',preserveAspectRatio:'none','aria-hidden':'true'},
    ...points.filter(row=>row.related&&!hidden.has('links')).map(({id,x,y,related})=>{
      const path='M'+x+' '+y+' Q50 '+((y+related.y)/2)+' '+related.x+' '+related.y;
      return svg('path',{d:path,'data-path':path,'data-linked-wish':id,'data-linked-planet':related.id,'data-x':x,'data-y':y,
        fill:'none',stroke:'#a7b8e8','stroke-width':'.25',opacity:'.34','stroke-dasharray':'1 1'});
    })));
  for(const object of points) {
    const {id,type,item,x,y,done}=object;
    const icon=type==='planet'?planetArt(object,!hidden.has('orbits')):meteorArt();
    const name=!hidden.has('names')?el('span',{class:'celestial-name'},item.title):null;
    const label=type==='planet'&&!hidden.has('numbers')?el('span',{class:'celestial-number'},object.label):
      type==='wish'&&done?el('span',{class:'celestial-number'},item.achievedDate.slice(5)):null;
    const selectObject=event=>{
      const nearby=event.detail>0?datesAt?.(event.clientX,event.clientY)??[]:[];
      const show=async()=>{
        node.classList.add('is-selected');
        try{await objectPreview(app,object);}
        finally{node.classList.remove('is-selected');}
      };
      if(!nearby.length){void show();return;}
      void app.prompt('겹친 천체 선택',[
        button(item.title,async()=>{await closeDialog();void show();}),
        ...nearby.map(date=>button(formatDate(date),async()=>{await closeDialog();onDate(date);}))
      ],'취소',()=>true,{cancel:false});
    };
    const node=preview?el('span',{},icon,label,name):button([icon,label,name],selectObject,
      {'aria-label':(type==='planet'?'행성 ':'별똥별 ')+item.title});
    node.className='celestial-object '+type+(done?' is-completed':'')+(item.featured?' is-featured':'');
    if(!preview){
      node.addEventListener('pointerdown',event=>{
        if(event.button!==0)return;
        const stage=overlay.parentElement;
        if(!stage)return;
        stage.dataset.gesturing='true';
        node.setPointerCapture(event.pointerId);
      });
      for(const name of ['pointerup','pointercancel','lostpointercapture'])node.addEventListener(name,()=>{
        if(overlay.parentElement)delete overlay.parentElement.dataset.gesturing;
      });
    }
    node.dataset.objectId=id;
    node.style.left=x+'%';node.style.top=y+'%';
    const effect=app.celestialEffects?.get(type+':'+id);
    if(!preview&&effect){
      app.celestialEffects.delete(type+':'+id);
      if(app.prefs.galaxyMotion&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
        node.classList.add('celestial-spark');
        if(type==='wish')overlay.append(celebrationSky());
      }
    }
    overlay.append(node);
  }
  return overlay;
}
export function celestialSettings(app,update){
  const sample={
    countdowns:[{id:'sample-planet',title:'대표 목표',startDate:'2026-12-01',targetDate:'2026-12-15',mode:'countdown',repeat:'none',planet:'gold',featured:true}],
    wishes:[{id:'sample-wish',title:'연결된 소원',date:'2026-12-01',targetDate:'2026-12-15',countdownId:'sample-planet',status:'active'}]
  };
  const preview=el('div',{class:'celestial-preview','aria-label':'천체 표시 예시'},el('span',{class:'sample-stars','aria-hidden':'true'},'·  ✦  ·'));
  const draw=()=>{
    preview.querySelector('.celestial-layer')?.remove();
    preview.querySelector('.sample-stars').hidden=app.prefs.celestialHidden.includes('stars');
    preview.append(celestialLayer(app,monthObjects(sample,app.prefs,2026,12,'2026-12-07'),{preview:true}));
  };
  const fields=CELESTIAL_OPTIONS.map(([key,label])=>{
    const input=el('input',{type:'checkbox',checked:!app.prefs.celestialHidden.includes(key)});
    input.addEventListener('change',()=>{
      const hidden=new Set(app.prefs.celestialHidden);
      if(input.checked)hidden.delete(key);else hidden.add(key);
      update([...hidden]);draw();
    });
    return field(label,input);
  });
  draw();
  return el('details',{class:'celestial-filters'},el('summary',{},'천체 표시 설정'),el('div',{class:'grid'},fields),preview);
}
