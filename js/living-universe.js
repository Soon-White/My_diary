export const MOTION_MODES=[
  ['static','정적 우주 — 반복 움직임 없음'],
  ['eco','절전 모드 — 느린 움직임, 낮은 갱신 빈도'],
  ['living','살아있는 우주 — 자연스러운 공전과 별똥별'],
  ['vivid','생동하는 우주 — 더 잦은 별똥별과 반짝임']
];
const PROFILES={
  eco:{period:[180,300],interval:[45,90],duration:[2,3],limit:1,fps:20},
  living:{period:[60,120],interval:[15,30],duration:[2,4],limit:1,fps:30},
  vivid:{period:[40,90],interval:[8,15],duration:[2,4],limit:2,fps:40}
};
export function motionSeed(id) {
  let hash=2166136261;
  for(const char of id)hash=Math.imul(hash^char.codePointAt(0),16777619);
  return (hash>>>0)/4294967296;
}
const mix=(from,to,t)=>from+(to-from)*t;
const range=([from,to],seed)=>mix(from,to,seed);
export function orbitPosition(id,index,time,period) {
  const angle=motionSeed(id)*Math.PI*2+time/period*Math.PI*2;
  return {x:50+Math.cos(angle)*(25+index*5),y:48+Math.sin(angle)*(22+index*5)};
}
function move(node,x,y,opacity=1,angle=0) {
  node.style.translate=x.toFixed(2)+'px '+y.toFixed(2)+'px';
  node.style.opacity=opacity===1?'':opacity.toFixed(3);
  node.style.setProperty('--meteor-angle',angle.toFixed(1)+'deg');
}
export function startUniverseMotion(app,layer,stars) {
  const mode=app.prefs.universeMotion;
  const profile=app.prefs.galaxyMotion?PROFILES[mode]:null;
  const media=matchMedia('(prefers-reduced-motion: reduce)');
  layer.dataset.motionMode=profile?mode:'static';
  layer.dataset.motionRunning='false';
  if(!profile)return;
  const nodes=[...layer.querySelectorAll('.celestial-object')].map(node=>({
    node,id:node.dataset.objectId,x:parseFloat(node.style.left),y:parseFloat(node.style.top)
  }));
  const planets=nodes.filter(row=>row.node.classList.contains('planet')).map((row,index)=>({
    ...row,index,period:range(profile.period,motionSeed('period:'+row.id))
  }));
  const wishes=nodes.filter(row=>row.node.classList.contains('wish'));
  if(!planets.length&&!wishes.length&&!stars.childElementCount)return;

  let width=0,height=0,visible=false,frame=0,previous,lastPaint=-Infinity,seconds=0,turn=0;
  let next=range(profile.interval,motionSeed(wishes[0]?.id??''));
  let wake=0,followUp=false;
  const dialog=document.querySelector('dialog');
  const active=new Map();
  const stage=layer.parentElement;
  const links=[...layer.querySelectorAll('[data-linked-wish]')];
  const allowed=()=>visible&&!document.hidden&&!media.matches&&layer.isConnected;
  function reset(){
    for(const {node} of nodes){move(node,0,0);node.classList.remove('in-flight');}
    for(const track of layer.querySelectorAll('.orbit-track'))track.remove();
    for(const link of links)link.setAttribute('d',link.dataset.path);
  }
  function paint() {
    const positions=new Map();
    for(const planet of planets) {
      const point=orbitPosition(planet.id,planet.index,seconds,planet.period);
      positions.set(planet.id,point);
      move(planet.node,(point.x-planet.x)*width/100,(point.y-planet.y)*height/100);
    }
    if(wishes.length&&seconds>=next){
      const wish=wishes[turn%wishes.length];
      const seed=motionSeed(wish.id+':'+turn);
      if(active.size<profile.limit&&!active.has(wish.id))active.set(wish.id,{
        from:seconds,duration:range(profile.duration,seed),seed,reverse:turn%2===1
      });
      turn++;
      const paired=profile.limit>1&&wishes.length>1&&!followUp;
      next=seconds+(paired?.85:range(profile.interval,motionSeed('interval:'+turn)));
      followUp=paired;
    }
    for(const wish of wishes){
      const flight=active.get(wish.id);
      if(!flight)continue;
      const progress=(seconds-flight.from)/flight.duration;
      if(progress>=1){
        active.delete(wish.id);
        move(wish.node,0,0);
        wish.node.classList.remove('in-flight');
        wish.node.classList.add('returned');
        continue;
      }
      const t=flight.reverse?1-progress:progress;
      const slope=(flight.seed-.5)*35+25;
      const bend=22*(flight.seed>.5?1:-1);
      const x=mix(12,88,t),y=48+(t-.5)*slope+bend*t*(1-t);
      const tangent=Math.atan2((slope+bend*(1-2*t))*height,76*width)*180/Math.PI;
      // The resting icon has a tail at about -40 degrees.
      const angle=tangent+40+(flight.reverse?180:0);
      const alpha=Math.max(.12,Math.min(1,progress*7,(1-progress)*7));
      move(wish.node,(x-wish.x)*width/100,(y-wish.y)*height/100,alpha,angle);
      positions.set(wish.id,{x,y});
      wish.node.classList.remove('returned');
      wish.node.classList.add('in-flight');
    }
    for(const link of links){
      const target=positions.get(link.dataset.linkedPlanet);
      const source=positions.get(link.dataset.linkedWish)??{x:Number(link.dataset.x),y:Number(link.dataset.y)};
      if(target)link.setAttribute('d','M'+source.x+' '+source.y+' Q50 '+((source.y+target.y)/2)+' '+target.x+' '+target.y);
    }
  }
  const canMove=()=>allowed()&&!dialog.open&&stage.dataset.gesturing!=='true';
  function step(now){
    frame=0;
    if(!canMove()){sync();return;}
    seconds+=previous===undefined?0:Math.min(.15,(now-previous)/1000);
    previous=now;
    if(now-lastPaint>=1000/profile.fps-1){paint();lastPaint=now;}
    if(planets.length||active.size)frame=requestAnimationFrame(step);
    else if(wishes.length){
      // A sleeping scheduler replaces per-frame polling when there is no orbit.
      const delay=Math.max(0,next-seconds);
      wake=setTimeout(()=>{wake=0;seconds+=delay;sync();},delay*1000);
    }
  }
  function sync(){
    const running=canMove();
    layer.dataset.motionRunning=String(running);
    stars.dataset.twinkle=media.matches||mode==='eco'?'off':mode;
    stars.dataset.paused=String(!running);
    if(!running){
      if(frame)cancelAnimationFrame(frame);
      clearTimeout(wake);
      frame=wake=0;previous=undefined;
      if(media.matches){
        active.clear();seconds=0;next=range(profile.interval,motionSeed(wishes[0]?.id??''));reset();
      }
      return;
    }
    if(!layer.querySelector('.orbit-track')&&!app.prefs.celestialHidden.includes('orbits')){
      const svg=layer.querySelector('.celestial-links');
      for(const planet of planets){
        const orbit=document.createElementNS('http://www.w3.org/2000/svg','ellipse');
        for(const [key,value] of Object.entries({cx:50,cy:48,rx:25+planet.index*5,ry:22+planet.index*5,class:'orbit-track'}))orbit.setAttribute(key,value);
        svg?.prepend(orbit);
      }
    }
    if((planets.length||wishes.length)&&!frame&&!wake)frame=requestAnimationFrame(step);
  }
  const resize=new ResizeObserver(([entry])=>{width=entry.contentRect.width;height=entry.contentRect.height;});
  const intersection=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync();});
  const observer=new MutationObserver(sync);
  resize.observe(layer);
  intersection.observe(stage);
  observer.observe(stage,{attributes:true,attributeFilter:['data-gesturing']});
  observer.observe(dialog,{attributes:true,attributeFilter:['open']});
  document.addEventListener('visibilitychange',sync);
  media.addEventListener('change',sync);
  app.sceneCleanups.push(()=>{
    resize.disconnect();intersection.disconnect();observer.disconnect();
    cancelAnimationFrame(frame);clearTimeout(wake);
    document.removeEventListener('visibilitychange',sync);
    media.removeEventListener('change',sync);
  });
}
