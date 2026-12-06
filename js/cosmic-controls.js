import {button,DEFAULT_PREFS,el,field,select} from './utils.js';

export const PRESETS=[
  ['deep','심우주'],['nebula','보랏빛 성운'],['blue','푸른 은하'],['gold','황금빛 우주'],['garden','달빛 정원']
];
export const HOME_WIDGETS=[
  ['moon','오늘의 달'],['countdown','대표 D-day'],['memory','추억의 별'],['calendar','달력'],['preview','선택 날짜의 일기'],['wish','소원 요약']
];

export function themePreview(app,update) {
  const preview=el('div',{class:'cosmic-swatches',role:'group','aria-label':'다크 테마 미리보기'});
  function choose(id) {
    update({cosmicPreset:id});
    for(const tile of preview.children)tile.setAttribute('aria-pressed',String(tile.dataset.preset===id));
    picker.value=id;
  }
  const picker=select(PRESETS,app.prefs.cosmicPreset,choose,{id:'cosmic-preset'});
  for(const [id,label] of PRESETS)preview.append(button([el('span',{class:'cosmic-swatch-art','aria-hidden':'true'}),el('span',{},label)],
    ()=>choose(id),{'data-preset':id,'aria-pressed':String(app.prefs.cosmicPreset===id)}));
  return el('div',{class:'stack'},field('다크 테마 프리셋',picker),preview);
}

export function homeLayout(app,update) {
  const list=el('ol',{class:'home-layout-list'});
  const announcement=el('p',{class:'muted',role:'status'});
  const names=new Map(HOME_WIDGETS);
  let dragged=null;
  function move(key,target,focus=false) {
    const order=[...app.prefs.homeOrder],index=order.indexOf(key);
    if(index<0||target<0||target>=order.length||index===target)return;
    order.splice(index,1);
    order.splice(target,0,key);
    update({homeOrder:order});
    draw();
    announcement.textContent=names.get(key)+' · '+(target+1)+'번째';
    if(focus)list.querySelector('[data-home-key="'+key+'"] .widget-handle')?.focus();
  }
  function draw() {
    list.replaceChildren(...app.prefs.homeOrder.map((key,index,order)=>{
      const label=names.get(key);
      const handle=button('⠿',()=>{}, {class:'widget-handle','aria-label':label+' 순서 이동'});
      const item=el('li',{'data-home-key':key},
        handle,el('span',{},label),button('↑',()=>move(key,index-1,true),{'aria-label':label+' 위로',disabled:index===0}),
        button('↓',()=>move(key,index+1,true),{'aria-label':label+' 아래로',disabled:index===order.length-1}));
      handle.addEventListener('pointerdown',event=>{
        if(event.button!==0)return;
        dragged={key,id:event.pointerId,target:index,start:event.clientY,moved:false};
        handle.setPointerCapture(event.pointerId);
      });
      handle.addEventListener('pointermove',event=>{
        if(dragged?.id!==event.pointerId)return;
        if(Math.abs(event.clientY-dragged.start)>5)dragged.moved=true;
        if(!dragged.moved)return;
        const over=document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-home-key]');
        list.querySelector('.widget-drop')?.classList.remove('widget-drop');
        if(over&&list.contains(over)){
          dragged.target=order.indexOf(over.dataset.homeKey);
          over.classList.add('widget-drop');
        }
      });
      handle.addEventListener('pointerup',event=>{
        if(dragged?.id!==event.pointerId)return;
        const gesture=dragged;
        dragged=null;
        list.querySelector('.widget-drop')?.classList.remove('widget-drop');
        if(gesture.moved)move(key,gesture.target);
      });
      handle.addEventListener('pointercancel',()=>{
        dragged=null;list.querySelector('.widget-drop')?.classList.remove('widget-drop');
      });
      handle.addEventListener('keydown',event=>{
        if(!['ArrowUp','ArrowDown'].includes(event.key))return;
        event.preventDefault();
        move(key,index+(event.key==='ArrowUp'?-1:1),true);
      });
      return item;
    }));
  }
  draw();
  return el('div',{class:'stack',id:'home-layout'},el('h3',{},'홈 위젯 순서'),list,announcement,
    button('기본 위젯 순서 복원',()=>{update({homeOrder:[...DEFAULT_PREFS.homeOrder]});draw();}));
}
