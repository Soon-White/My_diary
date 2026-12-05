import {el} from './utils.js';

const COLORS = ['#E6D5A8','#A7B8E8','#E8ECF5'];
const COLUMNS = 64;
const BASE_ROWS = 32;
const DURATION = 600;

function hash(value) {
  let result = 2166136261;
  for (let i = 0; i < value.length; i++) result = Math.imul(result ^ value.charCodeAt(i),16777619);
  result ^= result >>> 16;
  result = Math.imul(result,0x7feb352d);
  result ^= result >>> 15;
  return result >>> 0;
}

export function placeStars(entries) {
  const rows = BASE_ROWS * Math.max(1,2 ** Math.ceil(Math.log2(entries.length / (COLUMNS * BASE_ROWS))));
  const capacity = COLUMNS * rows;
  const occupied = new Uint8Array(capacity);
  const ordered = [...entries].sort((a,b) => Date.parse(a.createdAt)-Date.parse(b.createdAt) ||
    (a.id < b.id ? -1 : Number(a.id !== b.id)));
  return ordered.map(({id}) => {
    const start = hash(id) % capacity;
    const stride = (hash(id+' position') % capacity) | 1;
    let slot = start;
    let fallback = -1;
    // An odd stride visits each cell in a power-of-two grid. Prefer a free cell
    // with horizontal breathing room, then use any free cell as density rises.
    for (let attempt=0; attempt<capacity; attempt++,slot=(slot+stride)%capacity) {
      if (occupied[slot]) continue;
      if (fallback < 0) fallback = slot;
      const column = slot % COLUMNS;
      if ((!column || !occupied[slot-1]) && (column===COLUMNS-1 || !occupied[slot+1])) {
        fallback = slot;
        break;
      }
      if (attempt >= 23) break;
    }
    slot = fallback;
    occupied[slot] = 1;
    const appearance = hash(id+' appearance');
    return {
      id, x:(slot%COLUMNS+0.5)/COLUMNS, y:(Math.floor(slot/COLUMNS)+0.5)/rows,
      size:0.45+(appearance%101)/100, opacity:0.58+((appearance>>>8)%40)/100,
      color:COLORS[(appearance>>>16)%COLORS.length], sparkle:((appearance>>>20)%100)/100
    };
  });
}

export function createNightSky() {
  const canvas = el('canvas',{'aria-hidden':'true'});
  const count = el('p',{class:'sky-count'});
  const caption = el('p',{class:'sky-caption'});
  const panel = el('section',{class:'night-sky','aria-labelledby':'night-sky-title'},
    el('h1',{id:'night-sky-title'},'나의 밤하늘'),
    el('span',{class:'sky-moon','aria-hidden':'true'}),
    canvas,el('div',{},count,caption));
  const context = canvas.getContext('2d');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const entering = new Set();
  const leaving = new Map();
  let source, stars = [], fading = [], started, frame = 0;

  function draw(now) {
    frame = 0;
    if (!panel.isConnected || !context) return;
    const {width,height} = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const dpr = Math.min(devicePixelRatio || 1,3);
    const pixelWidth = Math.round(width*dpr);
    const pixelHeight = Math.round(height*dpr);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    context.setTransform(pixelWidth/width,0,0,pixelHeight/height,0,0);
    context.clearRect(0,0,width,height);
    if (started === undefined) started = now;
    const progress = reducedMotion.matches ? 1 : Math.min(1,(now-started)/DURATION);
    const eased = 1-(1-progress)**2;
    const density = Math.min(1,Math.sqrt(stars.length/1000));
    const inset = 4;
    function paint(star, alpha, scale, glow = 0) {
      const x = inset+star.x*(width-2*inset);
      const y = inset+star.y*(height-2*inset);
      const size = star.size*(1.52-0.77*density)*scale;
      context.fillStyle = star.color;
      context.globalAlpha = star.opacity*alpha;
      context.shadowColor = star.color;
      context.shadowBlur = glow*(1-density*0.8);
      context.beginPath();
      if (star.sparkle < 0.34-density*0.28) {
        context.moveTo(x,y-size*1.45);
        context.quadraticCurveTo(x+size*0.22,y-size*0.22,x+size,y);
        context.quadraticCurveTo(x+size*0.22,y+size*0.22,x,y+size*1.45);
        context.quadraticCurveTo(x-size*0.22,y+size*0.22,x-size,y);
        context.quadraticCurveTo(x-size*0.22,y-size*0.22,x,y-size*1.45);
      } else context.arc(x,y,size*0.63,0,Math.PI*2);
      context.fill();
    }
    for (const star of stars) {
      if (progress < 1 && entering.has(star.id)) paint(star,eased,0.5+eased*0.5,7*Math.sin(Math.PI*progress));
      else paint(star,1,1);
    }
    if (progress < 1) {
      for (const star of fading) paint(star,1-eased,1-eased*0.25);
      if (entering.size || fading.length) schedule();
    } else {
      entering.clear();
      fading = [];
      started = undefined;
    }
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  new ResizeObserver(schedule).observe(canvas);
  reducedMotion.addEventListener('change',schedule);
  return {
    panel,
    added(id) { entering.add(id); },
    removed(entry) {
      if (!entering.delete(entry.id)) leaving.set(entry.id,entry);
    },
    update(entries) {
      if (source !== entries) {
        source = entries;
        stars = placeStars(entries);
        const ids = new Set(stars.map(star => star.id));
        for (const id of entering) if (!ids.has(id)) entering.delete(id);
        if (leaving.size) {
          const beforeRemoval = placeStars([...entries,...[...leaving.values()].filter(entry => !ids.has(entry.id))]);
          fading = beforeRemoval.filter(star => leaving.has(star.id) && !ids.has(star.id));
          leaving.clear();
        } else fading = [];
        started = undefined;
        count.textContent = entries.length.toLocaleString('ko-KR')+'개의 별';
        caption.textContent = entries.length
          ? '당신이 기록한 '+entries.length.toLocaleString('ko-KR')+'일의 이야기'
          : '당신의 첫 번째 별을 기다리고 있어요.';
      }
      schedule();
      return panel;
    }
  };
}
