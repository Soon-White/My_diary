import {el} from './utils.js';
import {PLANETS} from './orbit-model.js';

const NS='http://www.w3.org/2000/svg';
let id=0;
function svgNode(name,attributes,...children) {
  const node=document.createElementNS(NS,name);
  for(const [key,value] of Object.entries(attributes)) node.setAttribute(key,value);
  node.append(...children);
  return node;
}
function gradient(name,colors,attrs={}) {
  return svgNode('radialGradient',{id:name,...attrs},...colors.map(([offset,color,opacity=1])=>
    svgNode('stop',{offset,'stop-color':color,'stop-opacity':opacity})));
}

export function orbitArt(planet,progress,compact=false) {
  const [,label,light,dark]=PLANETS.find(([key])=>key===planet)||PLANETS[0];
  const key='orbit'+(++id), star=key+'sun', sphere=key+'planet', aura=key+'aura',clip=key+'surface';
  const radius=68,center=90,fraction=(progress??0)/100;
  const angle=fraction*2*Math.PI;
  const x=center+radius*Math.sin(angle),y=center-radius*Math.cos(angle);
  const circumference=2*Math.PI*radius;
  const ringed=['gold','amethyst'].includes(planet);
  const svg=svgNode('svg',{viewBox:'0 0 180 180','aria-hidden':'true'},
    svgNode('defs',{},
      gradient(star,[[0,'#fff9e7'],['56%','#f6c982'],['100%','#a9654b']],{cx:'36%',cy:'29%'}),
      gradient(sphere,[[0,'#fff7e7'],['38%',light],['100%',dark]],{cx:'31%',cy:'26%'}),
      gradient(aura,[[0,'#ffd98c',0.28],['100%','#ffd98c',0]]),
      svgNode('clipPath',{id:clip},svgNode('circle',{cx:x,cy:y,r:8.4}))),
    svgNode('ellipse',{cx:center,cy:center,rx:86,ry:51,fill:'none',stroke:'#7285b9','stroke-width':.5,opacity:.27,transform:'rotate(-23 90 90)'}),
    svgNode('circle',{cx:center,cy:center,r:84,fill:'url(#'+aura+')',opacity:0.42}),
    svgNode('circle',{cx:center,cy:center,r:radius,fill:'none',stroke:'#33496c','stroke-width':2.5}),
    svgNode('circle',{cx:center,cy:center,r:radius+10,fill:'none',stroke:'#6880b1','stroke-width':0.5,opacity:0.45,'stroke-dasharray':'2 5'}),
    svgNode('circle',{cx:center,cy:center,r:radius,fill:'none',stroke:light,'stroke-width':2.7,
      transform:'rotate(-90 90 90)','stroke-dasharray':(circumference*fraction)+' '+circumference}),
    svgNode('circle',{cx:center,cy:center,r:compact?26:22,fill:'url(#'+star+')',opacity:compact?0.88:0.57}),
    svgNode('circle',{cx:x,cy:y,r:14,fill:light,opacity:0.14}),
    svgNode('circle',{cx:x,cy:y,r:8.5,fill:'url(#'+sphere+')',stroke:light,'stroke-width':0.6}),
    svgNode('g',{'clip-path':'url(#'+clip+')',transform:'rotate(-18 '+x+' '+y+')'},
      ...[-5,-2,2,5].map((row,index)=>svgNode('path',{d:'M'+(x-12)+' '+(y+row)+' Q'+x+' '+(y+row+4)+' '+(x+12)+' '+(y+row),
        fill:'none',stroke:index%2?dark:light,'stroke-width':index%2?1.8:1.05,opacity:.40}))),
    ...(ringed?[svgNode('ellipse',{cx:x,cy:y,rx:14,ry:4,transform:'rotate(-23 '+x+' '+y+')',
      fill:'none',stroke:light,'stroke-width':1.3,opacity:0.78})]:[]));
  return el('span',{class:'orbit-art '+(compact?'compact':''),title:label,'aria-hidden':'true'},svg);
}
export function shootingStar() {
  return svgNode('svg',{class:'shooting-star-icon',viewBox:'0 0 44 36','aria-hidden':'true'},
    svgNode('path',{d:'M3 30 Q15 27 34 9 M10 32 Q20 28 29 21 M7 24 Q17 20 25 14',
      fill:'none',stroke:'#94a8d8','stroke-width':1.4,'stroke-linecap':'round'}),
    svgNode('path',{d:'M34 3 36 9 42 11 36 13 34 19 32 13 26 11 32 9Z',fill:'#e6d5a8'}),
    svgNode('circle',{cx:11,cy:12,r:1.1,fill:'#e8ecf5'}));
}

export function celebrationSky() {
  const key='comet'+(++id);
  return svgNode('svg',{class:'wish-comet',viewBox:'0 0 340 130','aria-hidden':'true'},
    svgNode('defs',{},gradient(key,[[0,'#fff3d5',0.75],['100%','#fff3d5',0]])),
    ...Array.from({length:24},(_,i)=>svgNode('circle',{cx:8+i*14,cy:7+(i*73)%112,r:i%4===0?1.4:0.7,
      fill:i%2===0?'#a7b8e8':'#e6d5a8',opacity:0.34+(i%3)*0.2})),
    svgNode('g',{class:'comet-flare'},
      svgNode('ellipse',{cx:116,cy:77,rx:104,ry:34,fill:'url(#'+key+')',opacity:0.72}),
      svgNode('path',{d:'M7 110 Q71 90 122 62 Q158 42 173 31 Q148 63 110 79 Q68 97 7 110Z',fill:'#ffecb8',opacity:0.6}),
      svgNode('circle',{cx:172,cy:31,r:3.6,fill:'#fff9e7'}),
      ...[0,1,2,3,4,5].map(i=>svgNode('circle',{cx:101+i*9,cy:91-i*8,r:i%2?1.4:2,fill:'#ffe3a0',opacity:0.7}))));
}
