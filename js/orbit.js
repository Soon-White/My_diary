import {changeOrbit} from './database.js';
import {orbitArt,shootingStar,celebrationSky} from './orbit-art.js';
import {featureCountdown,MODES,nowAfter,orbitError,orbitStatus,PLANETS,WISH_STATES,wishError} from './orbit-model.js';
import {button,el,field,fold,formatDate,localDate,select,validDate} from './utils.js';

const countTitle=(data,id)=>data.countdowns.find(item=>item.id===id)?.title;
const safeDate=key=>key&&validDate(key)?formatDate(key):'미설정';
const info=(label,value)=>el('div',{},el('dt',{},label),el('dd',{},String(value??'—')));
const dateField=(label,id,value)=>field(label,el('input',{id,type:'date',value:value||'',min:'0001-01-01',max:'9999-12-31'}));
const textField=(label,id,value,area=false)=>field(label,el(area?'textarea':'input',
  {id,value:area?null:value||'',maxlength:area?20000:120},area?value||'':null));
const value=node=>node.querySelector('input, textarea, select').value;
const check=(label,id,checked=false)=>el('label',{class:'orbit-check'},
  el('input',{id,type:'checkbox',checked}),el('span',{},label));
const checked=node=>node.querySelector('input').checked;
const formatProgress=progress=>progress===null?'기간 미설정':Math.round(progress)+'%';
const rank=items=>items.reduce((highest,item)=>Math.max(highest,item.order),0)+1;

function countdownRecord(data,fields) {
  const time=nowAfter();
  return {id:crypto.randomUUID(),createdAt:time,updatedAt:time,completedAt:null,completedDate:null,
    featured:false,order:rank(data.countdowns),...fields};
}
function assertCurrent(items,expected) {
  const live=items.find(item=>item.id===expected.id);
  if(!live||live.updatedAt!==expected.updatedAt) throw new Error('다른 화면에서 항목이 변경됐어요. 목록을 다시 열고 시도해 주세요.');
  return live;
}

async function save(app,transform) {
  const changed=await changeOrbit(app.db,transform);
  for(const item of changed.countdowns)
    if(item.completedDate&&!app.data.countdowns.find(previous=>previous.id===item.id)?.completedDate)
      app.celestialEffects.set('planet:'+item.id,true);
    else if(!item.completedDate)app.celestialEffects.delete('planet:'+item.id);
  for(const item of changed.wishes)
    if(item.status==='achieved'&&app.data.wishes.find(previous=>previous.id===item.id)?.status!=='achieved')
      app.celestialEffects.set('wish:'+item.id,true);
    else if(item.status!=='achieved')app.celestialEffects.delete('wish:'+item.id);
  Object.assign(app.data,changed);
}
async function act(app,transform,after=()=>app.render()) {
  try {await save(app,transform);after();}
  catch(error) {app.notify(error.message || '저장하지 못했어요. 다시 시도해 주세요.');}
}
async function editDialog(app,title,fields,action,commit) {
  const error=el('p',{class:'error',role:'alert'});
  return app.prompt(title,[...fields,error],action,async()=>{
    try {await commit();return true;}
    catch(failure) {error.textContent=failure.message || '저장하지 못했어요. 다시 시도해 주세요.';return false;}
  });
}

function orbitMetric(item,compact=false) {
  const status=orbitStatus(item);
  return el('div',{class:'orbit-metric'+(compact?' mini':''),'data-orbit-progress':status.progress??'none'},
    orbitArt(item.planet,status.progress,compact),
    el('div',{class:'orbit-reading'},el('strong',{class:'orbit-value'},status.label),
      el('small',{},formatProgress(status.progress))));
}

export function renderOrbitWidgets(app,kind) {
  const leader=app.data.countdowns.find(item=>item.featured&&!item.completedAt);
  const active=app.data.wishes.filter(item=>item.status==='active').length;
  const achieved=app.data.wishes.filter(item=>item.status==='achieved').length;
  if(kind==='countdown'&&!app.prefs.homeCountdown||kind==='wish'&&!app.prefs.homeWishes)return null;
  const showsCountdown=kind==='countdown';
  return el('details',{class:'panel home-orbit-fold',open:app['homeFold'+kind]??true,
    ontoggle:event=>{app['homeFold'+kind]=event.currentTarget.open;}},
    el('summary',{},showsCountdown?'시간의 궤도':'소원 요약'),
    el('div',{class:'orbit-widgets','aria-label':'홈 궤도 위젯'},
    showsCountdown?button([
      leader?orbitArt(leader.planet,orbitStatus(leader).progress,true):orbitArt('moon',null,true),
      el('span',{class:'orbit-widget-copy'},
        el('small',{},'대표 D-day'),el('strong',{},leader?leader.title:'D-day 등록'),
        leader?el('span',{},orbitStatus(leader).label+' · '+formatProgress(orbitStatus(leader).progress)):null,
        leader?el('small',{},safeDate(orbitStatus(leader).target)):null)
    ],()=>app.openOrbit('countdowns',leader?.id??null),{class:'orbit-widget',id:'home-countdown'}):null,
    !showsCountdown?button([shootingStar(),el('span',{class:'orbit-widget-copy'},
      el('strong',{},'별똥별 소원'),el('small',{},'기다리는 소원 '+active+'개 · 이루어진 소원 '+achieved+'개'))],
    ()=>app.openOrbit('wishes'),{class:'orbit-widget',id:'home-wishes'}):null));
}

async function countdownForm(app,item) {
  const title=textField('제목','countdown-title',item?.title);
  const memo=textField('상세 메모','countdown-memo',item?.memo,true);
  const start=dateField('시작일','countdown-start',item?item.startDate:localDate());
  const target=dateField('목표일','countdown-target',item?.targetDate);
  const mode=field('계산 방식',select(MODES,item?.mode||'countdown',null,{id:'countdown-mode'}));
  const repeat=field('반복',select([['none','반복 없음'],['yearly','매년 반복']],item?.repeat||'none',null,{id:'countdown-repeat'}));
  const preview=el('div',{class:'planet-sample'});
  const planet=field('행성 디자인',select(PLANETS.map(([id,name])=>[id,name]),item?.planet||'gold',id=>
    preview.replaceChildren(orbitArt(id,45,true)),{id:'countdown-planet'}));
  preview.append(orbitArt(value(planet),45,true));
  const featured=check('홈 대표 D-day로 지정','countdown-featured',item?.featured);
  const explain=el('small',{},'카운트다운은 목표일, 경과일·기념일은 시작일이 필요해요. 매년 반복하는 2월 29일은 평년에 2월 28일로 계산해요.');
  let id;
  const saved=await editDialog(app,item?'D-day 수정':'D-day 등록',[
    title,memo,el('div',{class:'grid'},mode,repeat,start,target),explain,el('div',{class:'row between'},planet,preview),
    item?.completedAt?null:featured
  ],'저장',async()=>{
    const fields={title:value(title).trim(),memo:value(memo),startDate:value(start)||null,targetDate:value(target)||null,
      mode:value(mode),repeat:value(repeat),planet:value(planet)};
    const error=orbitError(fields);
    if(error) throw new Error(error);
    await save(app,data=>{
      const next=item?{...assertCurrent(data.countdowns,item),...fields,updatedAt:nowAfter(item.updatedAt)}
        :countdownRecord(data,fields);
      id=next.id;
      next.featured=!next.completedAt&&checked(featured);
      let items=item?data.countdowns.map(candidate=>candidate.id===id?next:candidate):[...data.countdowns,next];
      if(next.featured) items=featureCountdown(items,id);
      return {...data,countdowns:items};
    });
  });
  if(saved) {
    if(item) app.render();
    else app.openOrbit('countdowns',id);
  }
}

function completeCountdown(item,date,timestamp=nowAfter(item.updatedAt)) {
  return {...item,featured:false,completedAt:timestamp,completedDate:date,updatedAt:timestamp};
}
function achieveWish(item,date,reflection='') {
  return {...item,status:'achieved',achievedDate:date,reflection,updatedAt:nowAfter(item.updatedAt)};
}
async function finishCountdown(app,item) {
  const options=app.data.wishes.filter(wish=>wish.countdownId===item.id&&wish.status==='active')
    .map(wish=>[wish.id,check(wish.title,'linked-'+wish.id)]);
  const saved=await editDialog(app,'D-day 완료',[
    el('p',{},'이 D-day를 완료 보관함으로 옮길까요?'),
    options.length?el('fieldset',{class:'stack'},el('legend',{},'함께 달성 처리할 소원'),options.map(([,input])=>input)):null
  ],'완료',()=>save(app,data=>{
    const current=assertCurrent(data.countdowns,item);
    const date=localDate();
    const selected=new Set(options.filter(([,input])=>checked(input)).map(([id])=>id));
    return {...data,countdowns:data.countdowns.map(candidate=>candidate.id===item.id?completeCountdown(current,date):candidate),
      wishes:data.wishes.map(wish=>selected.has(wish.id)&&wish.countdownId===item.id&&wish.status==='active'
        ?achieveWish(wish,date):wish)};
  }));
  if(saved) {
    app.render();
    if(app.prefs.celestialHidden.includes('completed')){
      app.celestialEffects.delete('planet:'+item.id);
      if(app.prefs.galaxyMotion&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
        app.main.querySelector('.orbit-observation .orbit-art')?.classList.add('celestial-spark');
    }
  }
}
async function deleteCountdown(app,item) {
  if(!await app.confirm('D-day 삭제','이 D-day를 삭제할까요? 연결된 소원은 그대로 보관되고 연결만 해제돼요.','삭제')) return;
  await act(app,data=>{
    assertCurrent(data.countdowns,item);
    return {countdowns:data.countdowns.filter(candidate=>candidate.id!==item.id),
      wishes:data.wishes.map(wish=>wish.countdownId===item.id?{...wish,countdownId:null,updatedAt:nowAfter(wish.updatedAt)}:wish)};
  },()=>app.closeOrbitDetail('countdowns'));
}

function countdownDetail(app,item) {
  const status=orbitStatus(item);
  const linked=app.data.wishes.filter(wish=>wish.countdownId===item.id);
  const manage=()=>act(app,data=>{
    assertCurrent(data.countdowns,item);
    return {...data,countdowns:featureCountdown(data.countdowns,item.featured?null:item.id)};
  });
  return el('div',{class:'stack orbit-detail'},
    el('div',{class:'row between'},button('돌아가기',()=>app.back()),el('small',{},item.completedAt?'완료 보관함':'시간의 궤도')),
    el('section',{class:'panel stack orbit-observation'},
      el('div',{class:'row between'},el('h1',{},item.title),item.featured?el('span',{class:'chip'},'홈 대표'):null),
      orbitMetric(item),
      el('dl',{class:'orbit-facts'},info('시작일',safeDate(status.start)),info('목표일',safeDate(status.target)),
        info('경과일',status.elapsed===null?null:status.elapsed+'일'),info('남은 일수',status.remaining===null?null:status.remaining+'일')),
      el('p',{class:'muted'},MODES.find(([key])=>key===item.mode)?.[1]+' · '+(item.repeat==='yearly'?'매년 반복':'반복 없음')),
      item.completedDate?el('p',{class:'muted'},'완료일 · '+safeDate(item.completedDate)):null,
      item.memo?el('p',{class:'diary-text'},item.memo):null),
    el('section',{class:'panel stack'},el('h2',{},'연결된 소원'),
      linked.length?linked.map(wish=>button(wish.title,()=>app.openOrbit('wishes',wish.id))):el('p',{class:'muted'},'연결된 소원이 없어요.')),
    el('div',{class:'actions'},
      button('수정',()=>countdownForm(app,item)),
      item.completedAt?button('완료 취소',async()=>{
        if(!await app.confirm('완료 취소','이 D-day를 진행 중으로 되돌릴까요?','완료 취소'))return;
        await act(app,data=>({...data,countdowns:data.countdowns.map(candidate=>candidate.id===item.id?
          {...assertCurrent(data.countdowns,item),completedAt:null,completedDate:null,updatedAt:nowAfter(item.updatedAt)}:candidate)}));
      }):button('완료',()=>finishCountdown(app,item),{class:'primary'}),
      item.completedAt?null:button(item.featured?'대표 해제':'대표 지정',manage),
      button('삭제',()=>deleteCountdown(app,item),{class:'danger'})));
}

const customOrder=(a,b)=>a.order-b.order||a.id.localeCompare(b.id);
function countdownList(app) {
  const items=[...app.data.countdowns].sort(customOrder);
  const active=items.filter(item=>!item.completedAt);
  const archived=items.filter(item=>item.completedAt);
  const order=app.orbitOrder;
  const sorted=order==='date'?active.sort((a,b)=>(orbitStatus(a).target||'9999').localeCompare(orbitStatus(b).target||'9999')||customOrder(a,b))
    :order==='created'?active.sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||customOrder(a,b)):active;
  function reorder(item,step) {
    return act(app,data=>{
      assertCurrent(data.countdowns,item);
      const running=data.countdowns.filter(candidate=>!candidate.completedAt).sort(customOrder);
      const index=running.findIndex(candidate=>candidate.id===item.id);
      const other=running[index+step];
      if(!other) return data;
      [running[index],running[index+step]]=[other,running[index]];
      const positions=new Map(running.map((candidate,position)=>[candidate.id,position+1]));
      return {...data,countdowns:data.countdowns.map(candidate=>positions.has(candidate.id)&&candidate.order!==positions.get(candidate.id)
        ?{...candidate,order:positions.get(candidate.id),updatedAt:nowAfter(candidate.updatedAt)}:candidate)};
    });
  }
  const card=(item,index,list)=>el('article',{class:'orbit-list-item'},
    button([orbitMetric(item,true),el('span',{class:'orbit-list-copy'},el('strong',{},item.title),
      el('small',{},safeDate(orbitStatus(item).target)),item.featured?el('span',{class:'chip'},'홈 대표'):null)],
    ()=>app.openOrbit('countdowns',item.id),{class:'orbit-card'}),
    order==='custom'&&!item.completedAt?el('div',{class:'orbit-reorder'},
      button('↑',()=>reorder(item,-1),{'aria-label':item.title+' 위로',disabled:index===0}),
      button('↓',()=>reorder(item,1),{'aria-label':item.title+' 아래로',disabled:index===list.length-1})):null);
  return el('div',{class:'stack'},
    el('div',{class:'row between'},el('h1',{},'시간의 궤도'),button('D-day 등록',()=>countdownForm(app),{class:'primary'})),
    field('정렬',select([['date','날짜순'],['created','등록순'],['custom','사용자 지정']],order,next=>{app.orbitOrder=next;app.render();},{id:'orbit-order'})),
    sorted.length?sorted.map(card):el('p',{class:'panel muted'},'기다리는 날을 궤도에 올려 보세요.'),
    el('section',{class:'panel stack'},el('h2',{},'완료 보관함'),archived.length?archived.map(card):el('p',{class:'muted'},'완료한 D-day가 없어요.')));
}

async function wishForm(app,item) {
  const title=textField('제목','wish-title',item?.title);
  const content=textField('상세 내용','wish-content',item?.content,true);
  const date=dateField('작성일','wish-date',item?.date||localDate());
  const target=dateField('목표일','wish-target',item?.targetDate);
  const countdown=field('관련 D-day',select([['','연결 안 함'],...app.data.countdowns.map(item=>[item.id,item.title])],
    item?.countdownId||'',null,{id:'wish-link'}));
  const create=check('목표일로 새 D-day를 만들고 연결','wish-create-countdown');
  let id;
  const saved=await editDialog(app,item?'소원 수정':'소원 작성',[
    shootingStar(),title,content,el('div',{class:'grid'},date,target),countdown,create
  ],'저장',async()=>{
    const fields={title:value(title).trim(),content:value(content),date:value(date),targetDate:value(target)||null,countdownId:value(countdown)||null};
    const error=wishError({...fields,status:item?.status||'active',achievedDate:item?.achievedDate??null});
    if(error) throw new Error(error);
    if(checked(create)&&(!fields.targetDate||fields.countdownId)) throw new Error('새 D-day를 만들려면 목표일을 입력하고 기존 연결을 해제해 주세요.');
    await save(app,data=>{
      const next={...(item?assertCurrent(data.wishes,item):{
        id:crypto.randomUUID(),createdAt:nowAfter(),status:'active',achievedDate:null,reflection:''
      }),...fields,updatedAt:nowAfter(item?.updatedAt)};
      id=next.id;
      if(next.countdownId&&!data.countdowns.some(entry=>entry.id===next.countdownId)) throw new Error('선택한 D-day가 삭제됐어요.');
      if(checked(create)) {
        const today=localDate();
        const linked=countdownRecord(data,{title:next.title,memo:'',startDate:next.targetDate>=today?today:null,targetDate:next.targetDate,
          mode:'countdown',repeat:'none',planet:'gold'});
        data.countdowns=[...data.countdowns,linked];
        next.countdownId=linked.id;
      }
      return {...data,wishes:item?data.wishes.map(wish=>wish.id===id?next:wish):[...data.wishes,next]};
    });
  });
  if(saved) {
    if(!item) {
      app.notify('당신의 소원이 별빛을 따라 여행을 시작했어요.','wish-saved');
      app.openOrbit('wishes',id);
    } else app.render();
  }
}

async function celebrate(app) {
  const message='당신의 소원 하나가 이루어졌어요.';
  app.notify(message);
  if(!app.prefs.galaxyMotion||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const sky=el('div',{class:'wish-celebration'},celebrationSky());
  const displayed=app.prompt(message,[sky],'건너뛰기',()=>true,{cancel:false});
  const dialog=sky.closest('dialog');
  const timer=setTimeout(()=>{if(dialog?.open&&sky.isConnected)dialog.close('accept');},1500);
  await displayed;
  clearTimeout(timer);
}

async function finishWish(app,item) {
  const date=dateField('달성 날짜','wish-achieved-date',localDate());
  const reflection=textField('달성 후 소감','wish-reflection','',true);
  const linked=app.data.countdowns.find(candidate=>candidate.id===item.countdownId&&!candidate.completedAt);
  const together=linked?check('연결된 D-day도 완료 · '+linked.title,'wish-finish-linked'):null;
  const finished=await editDialog(app,'소원 이루기',[el('p',{},'이 소원을 달성한 것으로 기록할까요?'),date,reflection,together],
    '달성 완료',async()=>{
      if(!validDate(value(date))) throw new Error('달성 날짜를 입력해 주세요.');
      await save(app,data=>{
        const wish=assertCurrent(data.wishes,item);
        let countdowns=data.countdowns;
        if(together&&checked(together)) {
          assertCurrent(countdowns,linked);
          countdowns=countdowns.map(candidate=>candidate.id===linked.id?completeCountdown(candidate,value(date)):candidate);
        }
        return {countdowns,wishes:data.wishes.map(candidate=>candidate.id===item.id?
          achieveWish(wish,value(date),value(reflection)):candidate)};
      });
    });
  if(!finished)return;
  app.closeOrbitDetail('wishes','achieved');
  app.celestialEffects.delete('wish:'+item.id);
  await celebrate(app);
}

async function setWishStatus(app,item,status,clear=false) {
  await act(app,data=>{
    const current=assertCurrent(data.wishes,item);
    const next={...current,status,updatedAt:nowAfter(current.updatedAt)};
    if(clear) {next.achievedDate=null;next.reflection='';}
    return {...data,wishes:data.wishes.map(candidate=>candidate.id===item.id?next:candidate)};
  });
}

function wishDetail(app,item) {
  const linked=countTitle(app.data,item.countdownId);
  const status=WISH_STATES.find(([key])=>key===item.status)?.[1];
  return el('div',{class:'stack orbit-detail'},
    el('div',{class:'row between'},button('돌아가기',()=>app.back()),el('small',{},status)),
    el('section',{class:'panel stack wish-sheet'},shootingStar(),el('h1',{},item.title),
      el('dl',{class:'orbit-facts'},info('작성일',safeDate(item.date)),info('목표일',safeDate(item.targetDate)),
        item.achievedDate?info('달성 날짜',safeDate(item.achievedDate)):null),
      item.content?el('p',{class:'diary-text'},item.content):null,
      linked?button('관련 D-day · '+linked,()=>app.openOrbit('countdowns',item.countdownId)):
        el('p',{class:'muted'},'연결된 D-day가 없어요.'),
      item.reflection?el('div',{class:'stack'},el('h2',{},'달성 후 소감'),el('p',{class:'diary-text'},item.reflection)):null),
    el('div',{class:'actions'},button('수정',()=>wishForm(app,item)),
      item.status==='active'?button('소원 이루기',()=>finishWish(app,item),{class:'primary'}):null,
      item.status==='achieved'?button('달성 취소',async()=>{
        if(await app.confirm('달성 취소','달성 날짜와 소감을 지우고 소원을 진행 중으로 되돌릴까요?','달성 취소'))
          await setWishStatus(app,item,'active',true);
      }):null,
      item.status==='archived'?button('복원',()=>setWishStatus(app,item,item.achievedDate?'achieved':'active')):
        button('보관',()=>setWishStatus(app,item,'archived')),
      button('삭제',async()=>{
        if(!await app.confirm('소원 삭제','이 소원을 삭제할까요? 연결된 D-day는 유지돼요.','삭제'))return;
        await act(app,data=>{
          assertCurrent(data.wishes,item);
          return {...data,wishes:data.wishes.filter(candidate=>candidate.id!==item.id)};
        },()=>app.closeOrbitDetail('wishes'));
      },{class:'danger'})));
}

function wishList(app) {
  const items=[...app.data.wishes].sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt.localeCompare(a.createdAt));
  const sections=el('div',{class:'stack'});
  const query=el('input',{type:'search',value:app.wishQuery,id:'wish-search',placeholder:'제목, 내용, 관련 D-day'});
  function draw() {
    const term=fold(query.value.trim());
    app.wishQuery=query.value;
    const filtered=items.filter(item=>[item.title,item.content,countTitle(app.data,item.countdownId)||''].some(text=>fold(text).includes(term)));
    sections.replaceChildren(...WISH_STATES.map(([status,name])=>{
      const listed=filtered.filter(item=>item.status===status);
      return el('section',{class:'panel stack wish-group',id:'wish-group-'+status},
        el('h2',{},name+' '+listed.length+'개'),
        listed.length?listed.map(item=>button([shootingStar(),el('span',{class:'orbit-list-copy'},
          el('strong',{},item.title),el('small',{},'작성 '+safeDate(item.date)),
          item.targetDate?el('small',{},'목표 '+safeDate(item.targetDate)):null,
          item.countdownId?el('small',{},countTitle(app.data,item.countdownId)||'연결 없음'):null,el('span',{class:'chip'},name))],
        ()=>app.openOrbit('wishes',item.id),{class:'orbit-card'})):
          el('p',{class:'muted'},'표시할 소원이 없어요.'));
    }));
  }
  query.addEventListener('input',draw);
  draw();
  return el('div',{class:'stack'},el('div',{class:'row between'},el('h1',{},'별똥별 소원'),
    button('소원 작성',()=>wishForm(app),{class:'primary'})),
    el('p',{class:'muted'},'전체 '+items.length+'개 · 이루어진 소원 '+items.filter(item=>item.status==='achieved').length+'개'),
    items.length?field('소원 검색',query):el('p',{class:'panel muted'},'밤하늘에 당신의 첫 번째 소원을 남겨 보세요.'),sections);
}

export function renderOrbit(app) {
  const {menu,id}=app.orbitRoute;
  const item=id&&app.data[menu].find(candidate=>candidate.id===id);
  if(item) return menu==='countdowns'?countdownDetail(app,item):wishDetail(app,item);
  return el('div',{class:'stack orbit-page'},
    el('nav',{class:'panel orbit-tabs','aria-label':'궤도 메뉴'},
      button('시간의 궤도',()=>app.openOrbit('countdowns'),{'aria-current':menu==='countdowns'?'page':null}),
      button('별똥별 소원',()=>app.openOrbit('wishes'),{'aria-current':menu==='wishes'?'page':null})),
    menu==='countdowns'?countdownList(app):wishList(app));
}
