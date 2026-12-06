import {homeLayout,themePreview} from './cosmic-controls.js';
import {exclusionSettings} from './memories.js';
import {SECTIONS} from './analytics.js';
import {createBackup,downloadText,mergeBackup,parseBackup} from './backup.js';
import {DEFAULT_CATEGORIES,deleteCategory,readAll,replaceData,saveCategory} from './database.js';
import {button,DEFAULT_PREFS,download,el,field,fold,localDate,select,VERSION} from './utils.js';

const themeOptions = [['dark','밤하늘'],['light','새벽하늘'],['system','시스템 설정 따르기']];
const sizeOptions = [[14,'작게'],[16,'보통'],[18,'크게'],[20,'매우 크게'],[22,'최대']]
  .map(([size,label]) => [size,label+' · '+size+'px']);

export function renderSettings(app) {
  const error = el('p',{class:'error',role:'alert'});
  let busy = false;
  const guarded = task => async (...args) => {
    if (busy) return;
    busy = true;
    error.textContent = '';
    try { await task(...args); }
    catch (failure) {
      const message = failure.message || '작업을 완료하지 못했어요.';
      if (error.isConnected) error.textContent = message;
      else app.notify(message);
    }
    finally { busy = false; }
  };
  const update = patch => {
    if (!app.setPrefs({...app.prefs,...patch})) error.textContent = '이 브라우저에서 환경설정을 저장하지 못했어요.';
  };
  const toggle = (key,label) => field(label,select([['on','켜기'],['off','끄기']],app.prefs[key]?'on':'off',
    value=>update({[key]:value==='on'}),{id:key}));
  const observations=SECTIONS.map(([id,label])=>{
    const control=el('input',{type:'checkbox',checked:!app.prefs.observatoryHidden.includes(id),'data-observation-setting':id});
    control.addEventListener('change',()=>{
      const current=new Set(app.prefs.observatoryHidden);
      if(control.checked)current.delete(id);
      else current.add(id);
      update({observatoryHidden:[...current]});
    });
    return el('label',{class:'orbit-check'},control,el('span',{},label));
  });
  const categories = el('div',{class:'stack'});
  const restoreInput = el('input',{id:'restore-file',type:'file',accept:'.json,application/json',hidden:true});

  async function editCategory(category) {
    const name = el('input',{value:category?.name || '',maxlength:60});
    const hint = el('p',{class:'error',role:'alert'});
    const result = await app.prompt(category ? '카테고리 수정' : '카테고리 추가',[
      field('카테고리 이름',name),hint
    ],'저장',() => {
      const value = name.value.normalize('NFC').trim();
      if (!value || app.data.categories.some(c => c.id !== category?.id && fold(c.name) === fold(value))) {
        hint.textContent = value ? '같은 이름의 카테고리가 있어요.' : '카테고리 이름을 입력해 주세요.';
        return false;
      }
      return true;
    });
    if (!result) return;
    await saveCategory(app.db,{id:category?.id || crypto.randomUUID(),name:name.value.normalize('NFC').trim()});
    await app.refresh();
    drawCategories();
    categories.querySelector('#add-category')?.focus();
  }
  function drawCategories() {
    categories.replaceChildren(...app.data.categories.map(category =>
      el('div',{class:'row between'},
        el('span',{},category.name),
        el('div',{class:'row'},
          button('수정',guarded(() => editCategory(category)),{'aria-label':category.name+' 수정'}),
          button('삭제',guarded(async () => {
            if (!await app.confirm('카테고리 삭제','이 카테고리의 일기는 미분류로 이동해요.','삭제')) return;
            await deleteCategory(app.db,category.id);
            await app.refresh();
            drawCategories();
            categories.querySelector('#add-category')?.focus();
          }),{class:'danger','aria-label':category.name+' 삭제'})))),
      button('카테고리 추가',guarded(() => editCategory()),{id:'add-category'}));
  }
  drawCategories();

  restoreInput.addEventListener('change',guarded(async () => {
    const file = restoreInput.files[0];
    restoreInput.value = '';
    if (!file) return;
    const backup = parseBackup(await file.text());
    const current = await readAll(app.db);
    const dates = new Set(current.entries.map(entry => entry.date));
    const conflicts = backup.entries.filter(entry => dates.has(entry.date)).length;
    const mode = select([['merge','기존 데이터와 병합'],['replace','기존 데이터를 백업 내용으로 교체']],'merge');
    const conflict = select([['keep','기존 기록 유지'],['backup','백업 기록 적용']],'keep');
    const conflictField = field('같은 날짜의 일기',conflict);
    const warning = el('p',{class:'gold',hidden:true},'교체하기 전에 기존 데이터를 JSON으로 백업하는 것을 권장해요. 일기, 카테고리, 태그, D-day, 소원, 추억 추천 제외 목록과 설정이 백업 내용으로 교체됩니다. 구버전 백업의 경우 D-day와 소원이 비워집니다.');
    conflictField.hidden = !conflicts;
    mode.addEventListener('change',() => {
      warning.hidden = mode.value !== 'replace';
      conflictField.hidden = !conflicts || mode.value === 'replace';
    });
    const confirmed = await app.prompt('백업 복원',[
      el('p',{},'백업 일기 '+backup.entries.length+'개 · 같은 날짜 '+conflicts+'개'),
      el('p',{class:'muted'},'D-day '+backup.countdowns.length+'개 · 소원 '+backup.wishes.length+'개'),
      field('복원 방식',mode), conflictField, warning
    ],'복원');
    if (!confirmed) return;
    const data = mode.value === 'merge' ? mergeBackup({...current,memoryHistory:app.memory.snapshot()},backup,conflict.value === 'backup') : backup;
    await replaceData(app.db,data,current);
    app.starEffects.clear();
    app.memory.restore(data.memoryHistory);
    const prefs = mode.value==='merge'&&backup.formatVersion===1
      ? {...backup.settings,homeCountdown:app.prefs.homeCountdown,homeWishes:app.prefs.homeWishes} : backup.settings;
    const prefsSaved = app.setPrefs(mode.value==='merge'&&backup.formatVersion<3
      ? {...prefs,homeMemory:app.prefs.homeMemory,memoryTitle:app.prefs.memoryTitle,memoryExcerpt:app.prefs.memoryExcerpt,
        memoryMood:app.prefs.memoryMood,recapMotion:app.prefs.recapMotion} : prefs);
    await app.refresh();
    app.notify(prefsSaved ? '백업을 복원했어요.' : '일기는 복원했지만 환경설정을 저장하지 못했어요.');
    app.render();
  }));

  const deleteAll = guarded(async () => {
    if (!await app.confirm('전체 데이터 삭제','모든 일기, D-day, 소원, 태그, 사용자 카테고리와 환경설정을 삭제할까요?','계속')) return;
    if (!await app.confirm('전체 데이터 삭제 확인','이 작업은 되돌릴 수 없어요. 기본 카테고리와 기본 설정으로 초기화합니다.','모두 삭제')) return;
    await replaceData(app.db,{entries:[],tags:[],categories:DEFAULT_CATEGORIES});
    app.starEffects.clear();
    app.memory.restore();
    const prefsSaved = app.setPrefs(DEFAULT_PREFS);
    await app.refresh();
    app.notify(prefsSaved ? '전체 데이터를 삭제했어요.' : '일기는 삭제했지만 환경설정을 초기화하지 못했어요.');
    app.render();
  });
  const backup = guarded(async () => {
    const data = await readAll(app.db);
    download('star-diary-backup-'+localDate()+'.json','application/json;charset=utf-8',JSON.stringify(createBackup(data,app.prefs,app.memory.snapshot().filter(row=>data.entries.some(entry=>entry.id===row.id))),null,2));
  });
  const text = guarded(async () => {
    const data = await readAll(app.db);
    downloadText(data.entries,data.categories);
  });
  return el('section',{class:'stack'},el('h1',{},'설정'),error,
    el('section',{class:'panel stack'},el('h2',{},'화면 및 테마'),
      field('테마',select(themeOptions,app.prefs.theme,theme => update({theme}),{id:'theme'})),themePreview(app,update)),
    el('section',{class:'panel stack'},el('h2',{},'일기 작성'),
      field('본문 글자 크기',select(sizeOptions,app.prefs.size,size => update({size:Number(size)}),{id:'font-size'})),
      field('본문 줄 간격',select([['tight','좁게'],['normal','보통'],['wide','넓게']],app.prefs.bodyLeading,bodyLeading=>update({bodyLeading}),{id:'body-leading'})),
      field('기록 목록 보기',select([['list','간결한 목록'],['card','본문 미리보기 카드']],app.prefs.recordView,recordView=>update({recordView}),{id:'record-view-setting'})),
      el('p',{class:'diary-text',id:'font-preview'},'오늘의 이야기를 별 하나로 남겨요.')),
    el('section',{class:'panel stack'},el('h2',{},'우주 및 은하'),
      toggle('galaxyMotion','은하 애니메이션'),toggle('galaxyGlow','별 발광 효과'),
      field('은하 렌더링 품질',select([['auto','자동'],['low','낮음'],['medium','보통'],['high','높음']],app.prefs.galaxyQuality,
        galaxyQuality=>update({galaxyQuality}),{id:'galaxyQuality'})),
      toggle('galaxyLegend','별 색상 범례 표시'),
      field('발광 강도',select([['soft','은은하게'],['normal','보통'],['strong','선명하게']],app.prefs.galaxyIntensity,
        galaxyIntensity=>update({galaxyIntensity}),{id:'galaxy-intensity'})),
      toggle('backgroundStars','배경 별 표시'),toggle('nebula','성운 효과 표시')),
    el('section',{class:'panel stack'},el('h2',{},'홈 위젯'),
      toggle('homeCountdown','대표 D-day 위젯'),toggle('homeWishes','별똥별 소원 위젯'),toggle('homeMemory','홈 화면 추억의 별'),toggle('homeMoon','오늘의 달 표시'),
      field('오늘의 작성 버튼',select([['inline','은하 아래'],['floating','화면 아래에 고정'],['off','표시 안 함']],
        app.prefs.quickWrite,quickWrite=>update({quickWrite}),{id:'quick-write-setting'})),
      homeLayout(app,update)),
    el('section',{class:'panel stack'},el('h2',{},'별빛 관측소'),el('p',{class:'muted'},'관측 탭에 표시할 영역'),
      el('div',{class:'grid observation-settings'},observations)),
    el('section',{class:'panel stack'},el('h2',{},'추억 및 회고'),
      toggle('memoryTitle','추억 제목 표시'),toggle('memoryExcerpt','추억 본문 미리보기'),
      toggle('memoryMood','추억 기분별 색상'),toggle('recapMotion','회고 애니메이션'),exclusionSettings(app,guarded)),
    el('section',{class:'panel stack'},el('h2',{},'카테고리'),categories),
    el('section',{class:'panel stack'},el('h2',{},'데이터 및 백업'),
      el('p',{class:'muted'},'저장된 일기 '+app.data.entries.length+'개'),
      el('div',{class:'actions'},button('전체 JSON 백업',backup),button('백업 파일 복원',() => restoreInput.click()),
        button('전체 TXT 내보내기',text),button('전체 데이터 삭제',deleteAll,{class:'danger'})),restoreInput,
      button('화면 설정 기본값으로 복원',guarded(async()=>{
        if(await app.confirm('화면 설정 복원','테마, 홈 구성, 표시 및 작성 환경설정을 기본값으로 되돌려요. 일기와 추천 제외 목록은 계속 보관돼요.','기본값 복원')){
          app.setPrefs(DEFAULT_PREFS);app.render();
        }
      }))),
    el('section',{class:'panel stack'},el('h2',{},'별의 기록 · v'+VERSION),
      el('p',{},'일기는 이 브라우저의 IndexedDB에 저장됩니다. 서버로 일기를 전송하지 않습니다.'),
      el('p',{class:'muted'},'비밀번호 잠금과 데이터 암호화는 제공되지 않습니다. 브라우저 데이터를 지우거나 기기를 바꾸기 전에 JSON으로 백업하세요.'),
      el('p',{class:'muted'},'처음 온라인으로 열어 앱 파일을 저장하면 오프라인에서도 사용할 수 있습니다.'),
      el('p',{class:'muted'},'Android Chrome의 ⋮ 메뉴에서 앱 설치 또는 홈 화면에 추가를 선택하세요.'),
      button('앱 설치',() => app.install(),{hidden:!app.installEvent})));
}
