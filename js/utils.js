export const VERSION = '1.1.0';
export const MOODS = [
  ['full', '🌕', '보름달', '매우 좋음'],
  ['waxing', '🌓', '상현달', '좋음'],
  ['half', '🌗', '반달', '평범함'],
  ['crescent', '🌙', '초승달', '좋지 않음'],
  ['new', '🌑', '삭', '매우 좋지 않음']
];
export const DEFAULT_PREFS = {theme:'dark', size:16, galaxyMotion:true, universeMotion:'living', galaxyGlow:true, galaxyQuality:'auto', galaxyLegend:true, homeCountdown:true, homeWishes:true, observatoryHidden:[], homeMemory:true, memoryTitle:true, memoryExcerpt:true, memoryMood:true, recapMotion:true, cosmicPreset:'deep', homeMoon:true, homeOrder:['moon','countdown','memory','calendar','preview','wish'], galaxyIntensity:'normal', backgroundStars:true, nebula:true, bodyLeading:'normal', recordView:'card', quickWrite:'inline', revisionLimit:20, backupInterval:30, celestialHidden:['completed','achieved','archived']};
export const byId = id => document.getElementById(id);
export const pad = n => String(n).padStart(2, '0');
export const localDate = (date = new Date()) =>
  [String(date.getFullYear()).padStart(4,'0'), pad(date.getMonth()+1), pad(date.getDate())].join('-');
export function dateObject(year, month, day) {
  const date = new Date(2000, 0, 1, 12);
  date.setFullYear(year, month - 1, day);
  return date;
}
export function dateFromKey(key) {
  return dateObject(...key.split('-').map(Number));
}
export const validDate = key => typeof key === 'string' && /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(key) && localDate(dateFromKey(key)) === key;
export const monthLength = (year, month) => dateObject(year, month + 1, 0).getDate();
export const formatDate = key => new Intl.DateTimeFormat('ko-KR', {dateStyle:'full'}).format(dateFromKey(key));
export const sortDates = (a,b) => a.date.localeCompare(b.date);
export const fold = value => value.normalize('NFC').toLocaleLowerCase('ko-KR');
export const tagsFrom = values => [...new Map(values.map(tag => tag.normalize('NFC').trim()).filter(Boolean).map(tag => [fold(tag), tag])).values()];
export const moodFor = value => MOODS.find(([id]) => id === value);
export const entryTitle = entry => entry.title.trim() || (entry.content.trim().match(/^[^\n.!?。！？]+[.!?。！？]?/)?.[0] || '').slice(0,80) || entry.date;
export const option = (value, label) => el('option', {value}, label);
export const button = (label, action, attrs = {}) => el('button', {type:'button', onclick:action, ...attrs}, label);
export const field = (label, control) => el('label', {}, label, control);
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key,value] of Object.entries(attrs)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value !== null && value !== false && value !== undefined) node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter(child => child !== null && child !== undefined));
  return node;
}
export function select(options, value, action, attrs = {}) {
  const node = el('select', attrs, options.map(([id,label]) => option(id,label)));
  node.value = String(value);
  if (action) node.addEventListener('change', () => action(node.value));
  return node;
}
export function download(filename, type, content) {
  const url = URL.createObjectURL(new Blob([content], {type}));
  const link = el('a', {href:url, download:filename});
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
export function prefsValid(prefs) {
  return prefs && ['dark','light','system'].includes(prefs.theme) && [14,16,18,20,22].includes(prefs.size) &&
    ['galaxyMotion','galaxyGlow','galaxyLegend','homeCountdown','homeWishes','homeMemory','memoryTitle','memoryExcerpt','memoryMood','recapMotion','homeMoon','backgroundStars','nebula'].every(key=>prefs[key]===undefined||typeof prefs[key]==='boolean') &&
    (prefs.observatoryHidden===undefined||Array.isArray(prefs.observatoryHidden)&&prefs.observatoryHidden.every(key=>typeof key==='string')) &&
    (prefs.universeMotion===undefined||['static','eco','living','vivid'].includes(prefs.universeMotion)) &&
    (prefs.galaxyQuality===undefined||['auto','low','medium','high'].includes(prefs.galaxyQuality)) &&
    (prefs.cosmicPreset===undefined||['deep','nebula','blue','gold','garden'].includes(prefs.cosmicPreset)) &&
    (prefs.galaxyIntensity===undefined||['soft','normal','strong'].includes(prefs.galaxyIntensity)) &&
    (prefs.bodyLeading===undefined||['tight','normal','wide'].includes(prefs.bodyLeading)) &&
    (prefs.recordView===undefined||['list','card'].includes(prefs.recordView)) &&
    (prefs.revisionLimit===undefined||[0,5,10,20,50].includes(prefs.revisionLimit)) &&
    (prefs.backupInterval===undefined||[0,7,14,30,90].includes(prefs.backupInterval)) &&
    (prefs.celestialHidden===undefined||Array.isArray(prefs.celestialHidden)&&prefs.celestialHidden.every(key=>['stars','planets','orbits','wishes','completed','achieved','archived','names','numbers','links'].includes(key))) &&
    (prefs.quickWrite===undefined||['inline','floating','off'].includes(prefs.quickWrite)) &&
    (prefs.homeOrder===undefined||Array.isArray(prefs.homeOrder)&&prefs.homeOrder.length===DEFAULT_PREFS.homeOrder.length&&
      new Set(prefs.homeOrder).size===DEFAULT_PREFS.homeOrder.length&&prefs.homeOrder.every(key=>DEFAULT_PREFS.homeOrder.includes(key)));
}
