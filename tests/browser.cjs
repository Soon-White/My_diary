/* Run with Playwright available to Node. CHROMIUM_PATH may point to a system browser. */
const {test,before,after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const {chromium} = require('playwright');

const root = path.resolve(__dirname,'..');
const prefix = '/My_diary/';
const types = {'.js':'text/javascript','.html':'text/html','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
let browser,server,base;
let workerVersion;
before(async () => {
  server = http.createServer(async (request,response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url,'http://localhost').pathname);
      if (!pathname.startsWith(prefix)) throw new Error('outside project');
      const relative = pathname.slice(prefix.length) || 'index.html';
      const file = path.resolve(root,relative);
      if (!file.startsWith(root+path.sep)) throw new Error('invalid path');
      let body = await fs.readFile(file);
      if (relative === 'sw.js' && workerVersion) body = body.toString().replace(/VERSION = '[^']+'/, "VERSION = '"+workerVersion+"'");
      response.writeHead(200,{'Content-Type':types[path.extname(file)] || 'text/plain','Cache-Control':'no-store'});
      response.end(body);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  base = 'http://127.0.0.1:'+server.address().port+prefix;
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
});
after(async () => {
  await browser?.close();
  if (server?.listening) await new Promise(resolve => server.close(resolve));
});
async function scenario(run,options = {}) {
  const context = await browser.newContext({viewport:{width:384,height:800},locale:'ko-KR',timezoneId:'Asia/Seoul',...options});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror',error => errors.push(error.message));
  try {
    await page.goto(base);
    await page.locator('.calendar').waitFor();
    await run(page,context);
    assert.deepEqual(errors,[]);
  } finally { await context.close(); }
}
async function tab(p,name) {
  if(name==='settings') {
    const access=p.locator('#open-settings');
    if(await access.isVisible())await access.click();
  } else if(name==='search') {
    await p.locator('[data-tab=records]').click();
    await p.getByRole('button',{name:'검색',exact:true}).click();
  } else await p.locator('[data-tab='+name+']').click();
}
const btn = (p,name) => p.getByRole('button',{name,exact:true});
const status = (p,regex) => p.locator('#save-status').getByText(regex).waitFor();
const selectDay = (p,day) => p.locator('.days button').filter({hasText:new RegExp('^'+day+'(?:✦)?$')}).click();
async function note(p,body) {
  await btn(p,'일기 쓰기').click();
  await p.locator('#entry-content').fill(body);
  await status(p,/저장 완료/);
}
async function ready(p) {
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
}
async function downloadFile(p,label) {
  const [download] = await Promise.all([p.waitForEvent('download'),btn(p,label).click()]);
  return {name:download.suggestedFilename(),content:await fs.readFile(await download.path(),'utf8')};
}
function restore(p,value) {
  return p.locator('#restore-file').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(value)});
}
async function dialogAction(p,label) {
  await p.locator('dialog').getByRole('button',{name:label,exact:true}).click();
}
async function editing(p,body) {
  await btn(p,'일기 편집').click();
  assert.equal(await p.locator('#entry-content').inputValue(),body);
}

test('신규 일기 수동 저장, 글자 수, 저장 시간',() => scenario(async p => {
  await btn(p,'일기 쓰기').click();
  await p.locator('#entry-content').fill('별빛\n달빛');
  await p.locator('#character-count').getByText('5자').waitFor();
  await btn(p,'저장').click();
  await p.getByText('별이 기록되었습니다.').waitFor();
  await editing(p,'별빛\n달빛');
  assert.match(await p.locator('#save-time').textContent(),/마지막 저장/);
}));
test('기존 일기 수정과 화면 이동 저장',() => scenario(async p => {
  await note(p,'초안');
  await tab(p,'calendar');
  await editing(p,'초안');
  await p.locator('#entry-title').fill('수정한 제목');
  await p.locator('#entry-content').fill('수정한 본문');
  await tab(p,'records');
  await p.getByText('수정한 제목',{exact:true}).waitFor();
  assert.match(await p.locator('.card').innerText(),/수정한 본문/);
}));
test('삭제 확인, 취소, 대기 중인 자동 저장 취소',() => scenario(async p => {
  await note(p,'삭제할 일기');
  await btn(p,'일기 삭제').click();
  await dialogAction(p,'취소');
  await p.locator('#entry-content').fill('삭제 직전 변경');
  await btn(p,'일기 삭제').click();
  await dialogAction(p,'삭제');
  await p.getByText('아직 이 날의 별은 기록되지 않았어요.').waitFor();
  await p.waitForTimeout(850);
  await p.reload();
  await p.getByText('아직 이 날의 별은 기록되지 않았어요.').waitFor();
}));
test('700ms 자동 저장, 빈 신규 일기 무시, 재실행 후 복원',() => scenario(async p => {
  await btn(p,'일기 쓰기').click();
  await btn(p,'돌아가기').click();
  assert.equal(await p.locator('.star').count(),0);
  await note(p,'자동 저장된 별',false);
  await p.reload();
  await editing(p,'자동 저장된 별');
}));
test('날짜별 고유 인덱스와 저장 실패 시 초안 유지',() => scenario(async p => {
  const today = await p.locator('.today').innerText();
  await note(p,'첫 일기');
  const first = await p.locator('#entry-date').inputValue();
  await btn(p,'돌아가기').click();
  await selectDay(p,today.trim() === '1' ? 2 : 1);
  await btn(p,'일기 쓰기').click();
  await p.locator('#entry-date').fill(first);
  await p.locator('#entry-content').fill('충돌하는 초안');
  await btn(p,'저장').click();
  await status(p,/저장 실패.*이미 일기/);
  await tab(p,'settings');
  assert.equal(await p.locator('#entry-content').inputValue(),'충돌하는 초안');
  const inspection = await p.evaluate(async () => {
    const {openDiary,readAll} = await import('./js/database.js');
    const db = await openDiary();
    const result = await readAll(db);
    const unique = db.transaction('entries').objectStore('entries').index('date').unique;
    db.close();
    return [result.entries.length,unique];
  });
  assert.deepEqual(inspection,[1,true]);
}));
test('월 이동과 오늘 복귀',() => scenario(async p => {
  const month = await p.locator('.month h2').innerText();
  await btn(p,'이전 달').click();
  assert.notEqual(await p.locator('.month h2').innerText(),month);
  await btn(p,'다음 달').click();
  assert.equal(await p.locator('.month h2').innerText(),month);
  await btn(p,'다음 달').click();
  await btn(p,'오늘').click();
  assert.equal(await p.locator('.month h2').innerText(),month);
}));
test('윤년과 월말, 미래 날짜 저장',() => scenario(async p => {
  const lengths = await p.evaluate(async () => {
    const {monthLength,validDate} = await import('./js/utils.js');
    return [monthLength(2024,2),monthLength(2100,2),monthLength(2000,2),monthLength(2026,4),monthLength(2026,12),validDate('2026-02-29')];
  });
  assert.deepEqual(lengths,[29,28,29,30,31,false]);
  await btn(p,'일기 쓰기').click();
  await p.locator('#entry-date').fill('2032-02-29');
  await p.locator('#entry-content').fill('미래의 윤일');
  await btn(p,'저장').click();
  await p.locator('.calendar').waitFor();
  assert.equal(await p.locator('.days button').count(),29);
  await p.locator('.card strong').getByText('미래의 윤일',{exact:true}).waitFor();
}));
test('현지 날짜 경계와 UTC 날짜 차이',() => scenario(async p => {
  const value = await p.evaluate(async () => {
    const {localDate,dateFromKey} = await import('./js/utils.js');
    return [localDate(new Date('2026-12-04T15:15:00Z')),localDate(dateFromKey('2026-12-05'))];
  });
  assert.deepEqual(value,['2026-12-05','2026-12-05']);
}));
test('달력 별과 월별 일기 개수',() => scenario(async p => {
  await note(p,'오늘의 별');
  await btn(p,'돌아가기').click();
  await p.locator('.today .star').waitFor();
  await p.getByText('이 달에 1개의 별을 기록했어요.').waitFor();
}));
test('기분 선택, 카드 표시, 선택 해제',() => scenario(async p => {
  await note(p,'기분 있는 일기');
  await btn(p,'보름달 · 매우 좋음').click();
  await tab(p,'records');
  await p.locator('.card [title="매우 좋음"]').waitFor();
  await p.locator('.card').click();
  await btn(p,'보름달 · 매우 좋음').click();
  await btn(p,'돌아가기').click();
  assert.equal(await p.locator('.card [title="매우 좋음"]').count(),0);
}));
test('태그 자동 추천과 대소문자 중복 방지',() => scenario(async p => {
  await note(p,'태그 있는 일기');
  await p.locator('#entry-tag').fill('별, STAR, star, 별');
  await btn(p,'태그 추가').click();
  assert.equal(await p.locator('.chip').count(),2);
  const day = (await p.locator('#entry-date').inputValue()).slice(-2).replace(/^0/,'');
  await btn(p,'돌아가기').click();
  await selectDay(p,day === '1' ? 2 : 1);
  await btn(p,'일기 쓰기').click();
  assert.equal(await p.locator('#tag-suggestions option').count(),2);
}));
test('카테고리 추가, 수정, 삭제와 미분류 전환',() => scenario(async p => {
  await tab(p,'settings');
  await btn(p,'카테고리 추가').click();
  await p.getByLabel('카테고리 이름').fill('관측');
  await dialogAction(p,'저장');
  await btn(p,'관측 수정').click();
  await p.getByLabel('카테고리 이름').fill('밤 산책');
  await dialogAction(p,'저장');
  await btn(p,'밤 산책 삭제').waitFor();
  await tab(p,'calendar');
  await note(p,'산책 기록');
  await p.locator('#entry-category').selectOption({label:'밤 산책'});
  await tab(p,'settings');
  await btn(p,'밤 산책 삭제').click();
  await dialogAction(p,'삭제');
  await btn(p,'밤 산책 삭제').waitFor({state:'detached'});
  await tab(p,'records');
  await p.locator('.card').getByText('미분류',{exact:true}).waitFor();
}));
test('실시간 검색, 공백과 특수문자, 본문·태그·카테고리 강조',() => scenario(async p => {
  await note(p,'검색할 내용 '+'.'.repeat(190)+' Moon [+]');
  await p.locator('#entry-title').fill('달빛 산책');
  await p.locator('#entry-tag').fill('별자리');
  await p.locator('#entry-category').selectOption({label:'일상'});
  await tab(p,'search');
  const search = p.locator('#search-query');
  for (const term of [' moon [+] ','달빛','별자리','일상']) {
    await search.fill(term);
    await p.locator('mark').filter({hasText:new RegExp('^'+term.trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$','i')}).first().waitFor();
    assert.ok((await p.locator('mark').allTextContents()).some(text => text.toLowerCase() === term.trim()));
  }
  await p.getByText('검색 결과 1개').waitFor();
  await p.locator('.card').click();
  assert.equal(await p.locator('#entry-title').inputValue(),'달빛 산책');
}));
test('기록 정렬과 연도·월·기분·카테고리·태그 필터',() => scenario(async p => {
  await note(p,'최신 기록');
  await p.locator('#entry-date').fill('2026-02-03');
  await p.locator('#entry-tag').fill('관측');
  await p.locator('#entry-category').selectOption({label:'추억'});
  await btn(p,'반달 · 평범함').click();
  await btn(p,'돌아가기').click();
  await selectDay(p,2);
  await note(p,'이전 기록');
  await p.locator('#entry-date').fill('2025-01-01');
  await tab(p,'records');
  assert.match(await p.locator('.card').first().innerText(),/최신 기록/);
  await p.locator('#filter-order').selectOption('asc');
  assert.match(await p.locator('.card').first().innerText(),/이전 기록/);
  const filters = [['year','2026'],['month','02'],['mood','half'],['category','default-2'],['tag','관측']];
  for (const [key,value] of filters) {
    const filter = p.locator('#filter-'+key);
    await filter.selectOption(value);
    assert.equal(await p.locator('.card').count(),1);
    assert.match(await p.locator('.card').innerText(),/최신 기록/);
    await filter.selectOption('');
  }
}));
test('다크·라이트·시스템 테마',() => scenario(async p => {
  assert.equal(await p.locator('html').getAttribute('data-theme'),'dark');
  await tab(p,'settings');
  await p.locator('#theme').selectOption('light');
  assert.equal(await p.locator('html').getAttribute('data-theme'),'light');
  await p.reload();
  assert.equal(await p.locator('html').getAttribute('data-theme'),'light');
  await tab(p,'settings');
  await p.locator('#theme').selectOption('system');
  await p.emulateMedia({colorScheme:'dark'});
  await p.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
}));
test('글자 크기 미리보기, 재실행, 읽기와 편집 적용',() => scenario(async p => {
  await tab(p,'settings');
  await p.locator('#font-size').selectOption('22');
  assert.equal(await p.locator('#font-preview').evaluate(e => getComputedStyle(e).fontSize),'22px');
  await p.reload();
  await note(p,'큰 글자');
  assert.equal(await p.locator('#entry-content').evaluate(e => getComputedStyle(e).fontSize),'22px');
  await btn(p,'본문 읽기').click();
  assert.equal(await p.locator('dialog .diary-text').evaluate(e => getComputedStyle(e).fontSize),'22px');
  await dialogAction(p,'닫기');
  await btn(p,'돌아가기').click();
  assert.equal(await p.locator('.card .diary-text').evaluate(e => getComputedStyle(e).fontSize),'22px');
}));
test('JSON 다운로드와 교체 복원, 환경설정 복구',() => scenario(async p => {
  await note(p,'백업할 기록');
  await tab(p,'settings');
  await p.locator('#font-size').selectOption('18');
  const backup = await downloadFile(p,'전체 JSON 백업');
  assert.match(backup.name,/^star-diary-backup-\d{4}-\d{2}-\d{2}\.json$/);
  assert.equal(JSON.parse(backup.content).formatVersion,4);
  await p.locator('#font-size').selectOption('14');
  await restore(p,backup.content);
  await p.getByLabel('복원 방식').selectOption('replace');
  await p.getByText(/교체하기 전에/).waitFor();
  await dialogAction(p,'복원');
  await p.getByText('백업을 복원했어요.').waitFor();
  assert.equal(await p.locator('#font-size').inputValue(),'18');
  await tab(p,'calendar');
  await p.locator('.card').getByText('백업할 기록',{exact:true}).first().waitFor();
}));
test('백업 충돌 표시, 기존 유지와 백업 적용',() => scenario(async p => {
  await note(p,'기존 본문');
  await tab(p,'settings');
  const backup = JSON.parse((await downloadFile(p,'전체 JSON 백업')).content);
  backup.entries[0].content = '백업 본문';
  backup.formatVersion=3;
  await restore(p,JSON.stringify(backup));
  await p.getByText('백업 일기 1개 · 같은 날짜 1개').waitFor();
  await dialogAction(p,'복원');
  await p.locator('dialog').waitFor({state:'hidden'});
  await p.waitForFunction(() => document.querySelector('#notice').textContent.includes('백업을 복원했어요.'));
  await tab(p,'calendar');
  await p.locator('.card').getByText('기존 본문',{exact:true}).first().waitFor();
  await tab(p,'settings');
  await restore(p,JSON.stringify(backup));
  await p.getByLabel('같은 날짜의 일기').selectOption('backup');
  await p.evaluate(() => { document.querySelector('#notice').textContent = ''; });
  await dialogAction(p,'복원');
  await p.getByText('백업을 복원했어요.').waitFor();
  await tab(p,'calendar');
  await p.locator('.card').getByText('백업 본문',{exact:true}).first().waitFor();
}));
test('손상되거나 지원하지 않는 백업 거부',() => scenario(async p => {
  await note(p,'보존할 기록');
  await tab(p,'settings');
  await restore(p,'{oops');
  await p.getByRole('alert').getByText(/올바른 JSON/).waitFor();
  await restore(p,'{"formatVersion":99}');
  await p.getByRole('alert').getByText(/지원하지 않는/).waitFor();
  await restore(p,'{"formatVersion":1}');
  await p.getByRole('alert').getByText(/올바르지 않습니다/).waitFor();
  await tab(p,'records');
  assert.equal(await p.locator('.card').count(),1);
}));
test('개별 및 전체 TXT 다운로드와 UTF-8 본문',() => scenario(async p => {
  await note(p,'한글 일기\n두 번째 줄');
  const individual = await downloadFile(p,'TXT 내보내기');
  assert.match(individual.name,/\.txt$/);
  assert.ok(individual.content.startsWith('\uFEFF날짜: '));
  assert.match(individual.content,/한글 일기\n두 번째 줄/);
  await tab(p,'settings');
  const all = await downloadFile(p,'전체 TXT 내보내기');
  assert.equal(all.content,individual.content);
}));
test('오프라인 콜드 실행과 캐시된 전체 화면',() => scenario(async (p,context) => {
  await ready(p);
  await note(p,'오프라인에서 볼 별');
  await btn(p,'돌아가기').click();
  await context.setOffline(true);
  const offline = await context.newPage();
  await offline.goto(base);
  await offline.locator('.calendar').waitFor();
  await skyCount(offline,1);
  for (const name of ['records','search','settings','calendar']) await tab(offline,name);
  await offline.close();
}));
test('오프라인 작성, 수정, 검색, 백업, 복원, 삭제',() => scenario(async (p,context) => {
  await ready(p);
  await context.setOffline(true);
  await note(p,'오프라인 작성');
  await p.locator('#entry-content').fill('오프라인 수정');
  await tab(p,'search');
  await p.locator('#search-query').fill('오프라인 수정');
  await p.locator('mark').first().waitFor();
  await tab(p,'settings');
  const backup = await downloadFile(p,'전체 JSON 백업');
  await btn(p,'전체 데이터 삭제').click();
  await dialogAction(p,'계속');
  await dialogAction(p,'모두 삭제');
  await p.getByText('저장된 일기 0개').waitFor();
  await restore(p,backup.content);
  await dialogAction(p,'복원');
  await p.getByText('저장된 일기 1개').waitFor();
  await p.reload();
  await editing(p,'오프라인 수정');
}));
test('Manifest 아이콘 규격과 프로젝트 하위 경로',() => scenario(async p => {
  const results = await p.evaluate(async () => {
    const manifest = await (await fetch('./manifest.webmanifest')).json();
    const icons = await Promise.all(manifest.icons.map(async icon => {
      const bitmap = await createImageBitmap(await (await fetch(icon.src)).blob());
      return [bitmap.width+'x'+bitmap.height,icon.sizes,icon.purpose];
    }));
    return {scope:new URL(manifest.scope,location.href).pathname,start:new URL(manifest.start_url,location.href).pathname,display:manifest.display,icons};
  });
  assert.equal(results.scope,prefix);
  assert.equal(results.start,prefix);
  assert.equal(results.display,'standalone');
  assert.deepEqual(results.icons,[['192x192','192x192','any'],['512x512','512x512','any'],['512x512','512x512','maskable']]);
}));
test('320~480px, 태블릿, 가로 화면의 레이아웃',() => scenario(async p => {
  for (const [width,height] of [[320,700],[360,760],[384,800],[412,850],[480,900],[768,1024],[850,412]]) {
    await p.setViewportSize({width,height});
    for (const name of ['calendar','records','search','settings']) {
      await tab(p,name);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),name+' '+width);
    }
    await tab(p,'calendar');
    const touch = await p.locator('.days button').first().boundingBox();
    assert.ok(touch.width >= 44 && touch.height >= 44,'calendar touch '+width);
    await btn(p,'일기 쓰기').click();
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),'editor '+width);
    await btn(p,'돌아가기').click();
  }
}));
test('서비스 워커 업데이트 전 편집 저장과 IndexedDB 유지',() => scenario(async p => {
  await ready(p);
  await note(p,'업데이트 전에 저장한 일기');
  try {
    workerVersion = '0.2.1-test';
    await p.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await btn(p,'저장 후 업데이트').waitFor();
    await p.locator('#entry-content').fill('업데이트 직전 변경 내용');
    await Promise.all([p.waitForEvent('load'),btn(p,'저장 후 업데이트').click()]);
    await skyCount(p,1);
    await editing(p,'업데이트 직전 변경 내용');
  } finally { workerVersion = undefined; }
}));
test('사용자 HTML과 스크립트의 안전한 표시',() => scenario(async p => {
  const payload = '<img src=x onerror="window.injected=1"><script>window.injected=1</script>';
  await note(p,payload);
  await p.locator('#entry-title').fill(payload);
  await tab(p,'search');
  await p.locator('#search-query').fill('<script>');
  await p.locator('mark').first().waitFor();
  assert.equal(await p.locator('.card img,.card script').count(),0);
  assert.equal(await p.evaluate(() => window.injected),undefined);
}));
test('저장 트랜잭션 실패 후 입력 유지 및 재시도',() => scenario(async p => {
  await btn(p,'일기 쓰기').click();
  await p.evaluate(() => {
    window.originalTransaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function(...args) {
      if (args[1] === 'readwrite') throw new DOMException('synthetic failure','QuotaExceededError');
      return window.originalTransaction.apply(this,args);
    };
  });
  await p.locator('#entry-content').fill('유지할 초안');
  await btn(p,'저장').click();
  await status(p,/저장 실패/);
  assert.equal(await p.locator('#entry-content').inputValue(),'유지할 초안');
  await p.evaluate(() => { IDBDatabase.prototype.transaction = window.originalTransaction; });
  await btn(p,'저장').click();
  await p.getByText('별이 기록되었습니다.').waitFor();
  await editing(p,'유지할 초안');
}));
test('전체 삭제의 두 번째 확인 취소 시 데이터 유지',() => scenario(async p => {
  await note(p,'보호할 기록');
  await tab(p,'settings');
  await btn(p,'전체 데이터 삭제').click();
  await dialogAction(p,'계속');
  await dialogAction(p,'취소');
  await p.getByText('저장된 일기 1개').waitFor();
}));

const sky = p => p.locator('.galaxy-canvas');
const skyCount = (p,total) => p.locator('#universe-total-count').getByText(total.toLocaleString('ko-KR')+'개의 별',{exact:true}).waitFor();

async function drawing(page, count, fullyVisible = false) {
  await sky(page).scrollIntoViewIfNeeded();
  await page.waitForFunction(({count,fullyVisible}) => window.skyPaint?.length === count &&
    (!fullyVisible || window.skyPaint.every(([,blur,alpha]) => blur <= 6 && alpha === 1)), {count,fullyVisible});
  return page.evaluate(() => window.skyPaint);
}
async function instrumentSky(context) {
  await context.addInitScript(() => {
    const prototype = CanvasRenderingContext2D.prototype;
    const {clearRect,fill,moveTo,arc} = prototype;
    let x, y;
    const isSky = context => context.canvas.matches('.galaxy-canvas');
    prototype.clearRect = function(...args) {
      if (isSky(this)) window.skyPaint = [];
      return clearRect.apply(this,args);
    };
    prototype.moveTo = function(left,top) {
      if (isSky(this)) [x,y] = [left,top];
      return moveTo.apply(this,arguments);
    };
    prototype.arc = function(left,top) {
      if (isSky(this)) [x,y] = [left,top];
      return arc.apply(this,arguments);
    };
    prototype.fill = function(...args) {
      if (isSky(this)) window.skyPaint.push([[x,y],this.shadowBlur,this.globalAlpha,this.fillStyle]);
      return fill.apply(this,args);
    };
  });
}
async function generatedBackup(p,count) {
  return p.evaluate(async count => {
    const {DEFAULT_CATEGORIES} = await import('./js/database.js');
    const {createBackup} = await import('./js/backup.js');
    const {dateObject,localDate} = await import('./js/utils.js');
    const entries = Array.from({length:count},(_,i) => ({
      id:'fixture-'+i,date:localDate(dateObject(2021,1,1+i)),title:'별자리 기록 '+i,
      content:'밤하늘 기능 확인용 일기',mood:null,categoryId:null,tags:[],
      createdAt:'2021-01-01T00:00:00.000Z',updatedAt:'2021-01-01T00:00:00.000Z'
    }));
    return JSON.stringify(createBackup({entries,categories:DEFAULT_CATEGORIES,tags:[]},{theme:'dark',size:16}));
  },count);
}
async function restoreSky(p,count,mode) {
  await tab(p,'settings');
  await restore(p,await generatedBackup(p,count));
  await p.getByLabel('복원 방식').selectOption(mode);
  // The status may already contain a message from the preceding restore.
  await p.locator('#notice').evaluate(element => element.replaceChildren());
  await dialogAction(p,'복원');
  await p.getByText('백업을 복원했어요.').waitFor();
  await tab(p,'calendar');
  await skyCount(p,count);
}

test('은하 빈 상태 및 신규·수정·삭제 애니메이션',() => scenario(async (p,context) => {
  await instrumentSky(context);
  await p.reload();
  await skyCount(p,0);
  await p.locator('#galaxy-month-count').getByText(/^0 \/ /).waitFor();
  await drawing(p,0);
  await btn(p,'일기 쓰기').click();
  await btn(p,'돌아가기').click();
  await drawing(p,0);
  await note(p,'첫 별');
  await btn(p,'돌아가기').click();
  await skyCount(p,1);
  await sky(p).scrollIntoViewIfNeeded();
  await p.waitForFunction(() => window.skyPaint?.some(([,blur]) => blur > 6));
  const original = await drawing(p,1,true);
  await editing(p,'첫 별');
  await p.locator('#entry-content').fill('별 수정');
  await btn(p,'돌아가기').click();
  await skyCount(p,1);
  assert.deepEqual(await drawing(p,1),original);
  await editing(p,'별 수정');
  await btn(p,'일기 삭제').click();
  await dialogAction(p,'삭제');
  await skyCount(p,0);
  await sky(p).scrollIntoViewIfNeeded();
  await p.waitForFunction(() => window.skyPaint?.some(([,blur,alpha]) => blur <= 6 && alpha > 0 && alpha < 0.5));
  await drawing(p,0);
}));
test('10·100·365·550·1,000개 복원 및 병합 시 월별·누적 집계 일치',() => scenario(async (p,context) => {
  await instrumentSky(context);
  await p.reload();
  for (const [i,count] of [10,100,365,550,1000].entries()) {
    await restoreSky(p,count,i%2 ? 'merge' : 'replace');
    await p.locator('#galaxy-month-count').getByText(/^0 \/ /).waitFor();
    await drawing(p,0);
  }
  await btn(p,'이전 달').click();
  await skyCount(p,1000);
  await p.reload();
  await skyCount(p,1000);
  await btn(p,'연간 우주').click();
  for(let year=new Date().getFullYear();year>2021;year--) await btn(p,'이전 연도').click();
  await p.locator('.universe-month').first().click();
  await skyCount(p,1000);
  await p.getByText('31 / 31',{exact:true}).waitFor();
  await drawing(p,31,true);
}));
test('은하 패널은 화면 크기·라이트 및 시스템 테마·동작 줄이기에 대응',() => scenario(async (p,context) => {
  await instrumentSky(context);
  await p.reload();
  await p.emulateMedia({colorScheme:'light',reducedMotion:'reduce'});
  await note(p,'정지 별');
  await btn(p,'돌아가기').click();
  const original = await drawing(p,1,true);
  const color = await p.locator('.galaxy-surface').evaluate(node => getComputedStyle(node).backgroundImage);
  for (const theme of ['light','system','dark']) {
    await tab(p,'settings');
    await p.locator('#theme').selectOption(theme);
    await tab(p,'calendar');
    assert.deepEqual(await drawing(p,1,true),original);
    assert.equal(await p.locator('.galaxy-surface').evaluate(node => getComputedStyle(node).backgroundImage),color);
  }
  for (const width of [320,360,384,412,480,768]) {
    await p.setViewportSize({width,height:830});
    const panel = await p.locator('.galaxy-surface').boundingBox();
    assert.ok(panel.height>=260 && panel.height<=360 && panel.width<=width);
    assert.ok((await sky(p).boundingBox()).height>80);
    await p.waitForFunction(() => {
      const canvas = document.querySelector('.galaxy-canvas');
      return canvas.width === Math.round(canvas.clientWidth*Math.min(devicePixelRatio,1.5));
    });
    await drawing(p,1,true);
  }
}));

const openGalaxy = p => btn(p,'은하 탐색').click();
const datePicker = p => p.locator('#galaxy-date');
const selectStar = (p,date) => datePicker(p).selectOption(date);
const zoomValue = p => p.locator('.interactive').getAttribute('data-zoom');
async function databaseEntries(p) {
  return p.evaluate(async()=>{
    const {openDiary,readAll}=await import('./js/database.js');
    const db=await openDiary();
    try{return (await readAll(db)).entries;} finally{db.close();}
  });
}
test('월별 날짜 수, 네 은하 종류, 날짜 배치 결정론과 충돌 완화',()=>scenario(async p=>{
  const get = ()=>p.evaluate(async()=>{
    const {galaxyDates,galaxyModel}=await import('./js/galaxy.js');
    return [[2026,1],[2026,4],[2026,2],[2028,2]].map(([year,month])=>({
      model:galaxyModel(year,month),stars:galaxyDates(year,month)
    }));
  });
  const original=await get();
  assert.deepEqual(original.map(x=>x.stars.length),[31,30,28,29]);
  for(const {stars} of original) {
    assert.equal(new Set(stars.map(s=>s.date)).size,stars.length);
    assert.ok(stars.every(s=>Math.hypot(s.x-.5,s.y-.5)>.06));
    assert.ok(stars.every((s,i)=>stars.slice(i+1).every(other=>Math.hypot(s.x-other.x,s.y-other.y)>.035)));
  }
  assert.equal(await p.evaluate(async()=>{
    const {galaxyModel}=await import('./js/galaxy.js');
    return new Set(Array.from({length:12},(_,i)=>galaxyModel(2026,i+1).kind)).size;
  }),4);
  await p.reload();
  assert.deepEqual(await get(),original);
}));
test('연간 12개월, 연도 이동, 12월에서 다음 해 1월, 브라우저 뒤로 가기',()=>scenario(async p=>{
  await btn(p,'연간 우주').click();
  assert.equal(await p.locator('.universe-month').count(),12);
  await btn(p,'이전 연도').click();
  const year=Number((await p.locator('.annual-universe h1').textContent()).slice(0,4));
  await p.locator('.universe-month').last().click();
  await p.locator('.galaxy-detail h1').getByText(year+'년 12월의 은하').waitFor();
  await btn(p,'다음 은하').click();
  await p.locator('.galaxy-detail h1').getByText((year+1)+'년 1월의 은하').waitFor();
  await p.goBack();
  await p.locator('.annual-universe h1').getByText(year+'년의 우주').waitFor();
  assert.equal(await p.locator('.universe-month').count(),12);
  await p.goBack();
  await p.locator('.calendar').waitFor();
}));
test('은하 날짜 선택, 신규 저장, 기분 변경, 삭제 및 미래 날짜',()=>scenario(async (p,context)=>{
  await instrumentSky(context);
  await p.reload();
  await p.emulateMedia({reducedMotion:'reduce'});
  await openGalaxy(p);
  const date=await datePicker(p).inputValue();
  await btn(p,'일기 작성').click();
  assert.equal(await p.locator('#entry-date').inputValue(),date);
  await p.locator('#entry-content').fill('은하에서 작성한 테스트 일기');
  await btn(p,'보름달 · 매우 좋음').click();
  await btn(p,'저장').click();
  await skyCount(p,1);
  assert.equal((await drawing(p,1,true))[0][3],'#ffd580');
  await btn(p,'일기 열기').click();
  assert.equal(await p.locator('#entry-content').inputValue(),'은하에서 작성한 테스트 일기');
  await btn(p,'삭 · 매우 좋지 않음').click();
  await btn(p,'돌아가기').click();
  await btn(p,'일기 열기').waitFor();
  await sky(p).scrollIntoViewIfNeeded();
  await p.waitForFunction(()=>window.skyPaint?.some(data=>data[3]==='#ba91e8'));
  await skyCount(p,1);
  await btn(p,'일기 열기').click();
  await btn(p,'일기 삭제').click();
  await dialogAction(p,'삭제');
  await skyCount(p,0);
  await drawing(p,0);
  await btn(p,'다음 은하').click();
  assert.match(await datePicker(p).locator('option').first().textContent(),/미래/);
  const future=await datePicker(p).locator('option').first().getAttribute('value');
  await selectStar(p,future);
  await btn(p,'일기 작성').click();
  assert.equal(await p.locator('#entry-date').inputValue(),future);
}));
test('저장 실패 뒤 브라우저 뒤로 가기에도 편집과 별 상태 보존',()=>scenario(async p=>{
  await openGalaxy(p);
  await btn(p,'일기 작성').click();
  await p.evaluate(()=>{
    const transaction=IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction=function(...args){
      if(args[1]==='readwrite')throw new DOMException('quota','QuotaExceededError');
      return transaction.apply(this,args);
    };
  });
  await p.locator('#entry-content').fill('실패를 재현하는 가상 초안');
  await status(p,/저장 실패/);
  await p.goBack();
  await status(p,/저장 실패/);
  assert.equal(await p.locator('#entry-content').inputValue(),'실패를 재현하는 가상 초안');
  assert.equal((await databaseEntries(p)).length,0);
}));
test('실제 달 위상, 상현·하현 방향, 조명 비율, 현지 정오 및 다음 위상 오프라인',()=>scenario(async (p,context)=>{
  await ready(p);
  await context.setOffline(true);
  const phases=await p.evaluate(async()=>{
    const {moonPhase,moonDetails}=await import('./js/moon.js');
    const {dateFromKey}=await import('./js/utils.js');
    const dates=['2025-01-29T12:36:00Z','2025-02-05T08:02:00Z','2025-02-12T13:53:00Z','2025-02-20T17:32:00Z'];
    const items=dates.map(date=>moonPhase(new Date(date)));
    const details=moonDetails(new Date('2025-02-01T12:00:00Z'));
    return {items,noon:dateFromKey('2025-02-01').toISOString(),nextNew:details.nextNew.toISOString(),
      nextFull:details.nextFull.toISOString(),age:details.age};
  });
  assert.deepEqual(phases.items.map(x=>x.name),['삭','상현달','보름달','하현달']);
  assert.ok(phases.items[0].illumination<0.01 && phases.items[2].illumination>0.99);
  assert.equal(phases.items[1].waxing,true);
  assert.equal(phases.items[3].waxing,false);
  assert.ok(phases.items.every(x=>x.illumination>=0&&x.illumination<=1));
  assert.equal(phases.noon,'2025-02-01T03:00:00.000Z');
  assert.ok(Math.abs(Date.parse(phases.nextFull)-Date.parse('2025-02-12T13:53Z'))<60*60*1000);
  assert.ok(Math.abs(Date.parse(phases.nextNew)-Date.parse('2025-02-28T00:45Z'))<60*60*1000);
  assert.ok(phases.age>2&&phases.age<4);
  await p.getByRole('button',{name:/오늘의 달/}).click();
  await p.locator('dialog').getByText(/다음 보름달/).waitFor();
}));
test('첫 저장 시각과 마지막 수정 시각, 단순 열람, 시각이 없는 v0.1 백업',()=>scenario(async p=>{
  await btn(p,'일기 쓰기').click();
  const before=Date.now();
  await p.locator('#entry-content').fill('시각 검증');
  await status(p,/저장 완료/);
  const [created]=await databaseEntries(p);
  assert.ok(Date.parse(created.createdAt)>=before);
  assert.equal(created.createdAt,created.updatedAt);
  await btn(p,'본문 읽기').click();
  await dialogAction(p,'닫기');
  await btn(p,'돌아가기').click();
  await editing(p,'시각 검증');
  const [read]=await databaseEntries(p);
  assert.equal(read.updatedAt,created.updatedAt);
  await p.locator('#entry-content').fill('수정 시각 검증');
  await btn(p,'저장').click();
  await p.getByText('기록이 저장되었습니다.').waitFor();
  await p.locator('.calendar').waitFor();
  const [changed]=await databaseEntries(p);
  assert.equal(changed.createdAt,created.createdAt);
  assert.ok(changed.updatedAt>created.updatedAt);
  await tab(p,'settings');
  const old=JSON.parse((await downloadFile(p,'전체 JSON 백업')).content);
  old.appVersion='0.1.1';
  old.formatVersion=1;
  delete old.countdowns;
  delete old.wishes;
  old.settings={theme:'dark',size:16};
  delete old.entries[0].createdAt;
  delete old.entries[0].updatedAt;
  await restore(p,JSON.stringify(old));
  await p.getByLabel('복원 방식').selectOption('replace');
  await dialogAction(p,'복원');
  await p.getByText('백업을 복원했어요.').waitFor();
  await tab(p,'calendar');
  await skyCount(p,1);
  await editing(p,'수정 시각 검증');
  assert.equal(await p.locator('#created-time').textContent(),'기록 없음');
  assert.equal(await p.locator('#updated-time').textContent(),'기록 없음');
}));
test('캔버스 별 터치, 드래그 분리, 확대 버튼과 두 손가락 핀치',()=>scenario(async (p,context)=>{
  await p.emulateMedia({reducedMotion:'reduce'});
  await openGalaxy(p);
  const canvas=p.locator('.interactive');
  await canvas.scrollIntoViewIfNeeded();
  const original=await datePicker(p).inputValue();
  const destination=await p.evaluate(async original=>{
    const {galaxyDates}=await import('./js/galaxy.js');
    const [year,month]=original.split('-').map(Number);
    const stars=galaxyDates(year,month);
    return stars.find(s=>s.date!==original);
  },original);
  const box=await canvas.boundingBox();
  const size=Math.min(box.width,box.height);
  const x=box.x+box.width/2+(destination.x-.5)*size;
  const y=box.y+box.height/2+(destination.y-.5)*size;
  await p.mouse.click(x,y);
  assert.equal(await datePicker(p).inputValue(),destination.date);
  await p.mouse.move(x,y);
  await p.mouse.down();
  await p.mouse.move(x+34,y+20,{steps:6});
  await p.mouse.up();
  assert.equal(await datePicker(p).inputValue(),destination.date);
  await btn(p,'확대').click();
  assert.ok(Number(await zoomValue(p))>1);
  await btn(p,'축소').click();
  assert.equal(await zoomValue(p),'1.00');
  await canvas.scrollIntoViewIfNeeded();
  const pinch=await canvas.boundingBox();
  const cdp=await context.newCDPSession(p);
  const midX=pinch.x+pinch.width/2,midY=pinch.y+pinch.height/2;
  const points=gap=>[{x:midX-gap,y:midY,id:1},{x:midX+gap,y:midY,id:2}];
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points(22)});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(65)});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.ok(Number(await zoomValue(p))>1.5);
  assert.equal(await datePicker(p).inputValue(),destination.date);
  await btn(p,'기본 시점').click();
  assert.equal(await zoomValue(p),'1.00');
},{hasTouch:true}));
test('우주 옵션 유지, 애니메이션 비활성화 및 모바일·태블릿·가로 화면',()=>scenario(async p=>{
  await tab(p,'settings');
  await p.locator('#galaxyMotion').selectOption('off');
  await p.locator('#galaxyGlow').selectOption('off');
  await p.locator('#galaxyLegend').selectOption('off');
  await p.locator('#galaxyQuality').selectOption('low');
  await p.reload();
  for(const [width,height] of [[320,700],[360,760],[412,840],[480,900],[768,1024],[850,412]]) {
    await p.setViewportSize({width,height});
    await openGalaxy(p);
    assert.equal(await p.locator('main').getAttribute('data-motion'),'off');
    assert.equal(await p.locator('.galaxy-legend').count(),0);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await btn(p,'돌아가기').click();
    await p.locator('.calendar').waitFor();
  }
  await tab(p,'settings');
  assert.equal(await p.locator('#galaxyQuality').inputValue(),'low');
  assert.equal(await p.locator('#galaxyGlow').inputValue(),'off');
}));
test('연간 스크롤 복원과 전환 중 홈 이동, 빠른 월 이동',()=>scenario(async p=>{
  await p.setViewportSize({width:320,height:560});
  await btn(p,'연간 우주').click();
  const last=p.locator('.universe-month').last();
  await last.scrollIntoViewIfNeeded();
  const scroll=await p.evaluate(()=>window.scrollY);
  assert.ok(scroll>100);
  await last.click();
  await p.locator('.galaxy-detail').waitFor();
  await btn(p,'돌아가기').click();
  await p.locator('.annual-universe').waitFor();
  assert.ok(Math.abs(await p.evaluate(()=>window.scrollY)-scroll)<50);
  await last.click();
  for(let i=0;i<3;i++) await btn(p,'다음 은하').click();
  assert.match(await p.locator('.galaxy-detail h1').textContent(),/3월의 은하$/);
  await btn(p,'돌아가기').click();
  await tab(p,'calendar');
  await p.locator('.calendar').waitFor();
  await openGalaxy(p);
  await p.locator('.galaxy-detail').waitFor();
}));

const openOrbit = p => tab(p,'orbit');
async function orbitMenu(p,menu) {
  await p.locator('.orbit-tabs').getByRole('button',{name:menu,exact:true}).click();
}
const dialogField = (p,id) => p.locator('dialog #'+id);
const details = p => p.locator('.orbit-detail');
const orbitCard = (p,title) => p.locator('.orbit-card').filter({has:p.getByText(title,{exact:true})});
async function countForm(p,title,target='2026-12-15',settings={}) {
  await btn(p,'D-day 등록').click();
  await dialogField(p,'countdown-title').fill(title);
  const start=settings.start===undefined?'2026-12-05':settings.start;
  await dialogField(p,'countdown-start').fill(start);
  await dialogField(p,'countdown-target').fill(target);
  if(settings.mode) await dialogField(p,'countdown-mode').selectOption(settings.mode);
  if(settings.featured) await dialogField(p,'countdown-featured').check();
  if(settings.repeat) await dialogField(p,'countdown-repeat').selectOption(settings.repeat);
  if(settings.planet) await dialogField(p,'countdown-planet').selectOption(settings.planet);
  await dialogAction(p,'저장');
}
async function newCountdown(p,title,target='2026-12-15',settings={}) {
  await countForm(p,title,target,settings);
  await details(p).getByRole('heading',{name:title,exact:true}).waitFor();
}
async function newWish(p,title,{target,link,create,content}={}) {
  await btn(p,'소원 작성').click();
  await dialogField(p,'wish-title').fill(title);
  if(content) await dialogField(p,'wish-content').fill(content);
  if(target) await dialogField(p,'wish-target').fill(target);
  if(link) await dialogField(p,'wish-link').selectOption({label:link});
  if(create) await dialogField(p,'wish-create-countdown').check();
  await dialogAction(p,'저장');
  await details(p).getByRole('heading',{name:title,exact:true}).waitFor();
}
async function orbitData(p) {
  return p.evaluate(async()=>{
    const {openDiary,readAll}=await import('./js/database.js');
    const db=await openDiary();
    try{return await readAll(db);}finally{db.close();}
  });
}
async function orbitBack(p,locator='.orbit-tabs') {
  await btn(p,'돌아가기').click();
  await p.locator(locator).waitFor();
}

test('현지 달력 D-day, 경과일, 기념일과 DST·윤년·연도 경계',()=>scenario(async p=>{
  const result=await p.evaluate(async()=>{
    const {dayDifference,orbitStatus}=await import('./js/orbit-model.js');
    const entry={mode:'countdown',repeat:'none',startDate:'2026-12-01',targetDate:'2026-12-11'};
    const sample=dates=>dates.map(date=>orbitStatus(entry,date));
    return {
      crossing:sample(['2026-12-10','2026-12-11','2026-12-12']).map(x=>x.label),
      progress:sample(['2026-11-30','2026-12-01','2026-12-06','2026-12-11','2026-12-15']).map(x=>x.progress),
      noStart:orbitStatus({...entry,startDate:null},'2026-12-06').progress,
      same:['2026-12-10','2026-12-11'].map(date=>orbitStatus({...entry,startDate:entry.targetDate},date).progress),
      elapsed:['elapsed','anniversary'].map(mode=>orbitStatus({...entry,mode,targetDate:null},entry.startDate)),
      limits:[dayDifference('2028-03-01','2028-02-28'),dayDifference('2027-01-01','2026-12-31'),
        dayDifference('2026-03-09','2026-03-08'),dayDifference('2026-11-02','2026-11-01')]
    };
  });
  assert.deepEqual(result.crossing,['D-1','D-DAY','D+1']);
  assert.deepEqual(result.progress,[0,0,50,100,100]);
  assert.equal(result.noStart,null);
  assert.deepEqual(result.same,[0,100]);
  assert.deepEqual(result.elapsed.map(x=>[x.label,x.progress]),[['0일',null],['1일',null]]);
  assert.deepEqual(result.limits,[2,1,1,1]);
},{timezoneId:'America/New_York'}));
test('매년 반복과 윤일 보정, 진행률 및 자동 완료 방지',()=>scenario(async p=>{
  const output=await p.evaluate(async()=>{
    const {orbitStatus,annualCycle}=await import('./js/orbit-model.js');
    const item={targetDate:'2024-02-29',startDate:null,mode:'countdown',repeat:'yearly'};
    const days=['2025-02-27','2025-02-28','2025-03-01','2028-02-28','2028-02-29'];
    return days.map(date=>[annualCycle(item.targetDate,date),orbitStatus(item,date)]);
  });
  assert.deepEqual(output.map(([cycle])=>cycle.next),['2025-02-28','2025-02-28','2026-02-28','2028-02-29','2028-02-29']);
  assert.equal(output[0][1].label,'D-1');
  assert.equal(output[1][1].progress,100);
  assert.ok(output[2][1].progress<1);
  assert.equal(output[4][1].label,'D-DAY');
  await p.clock.setFixedTime(new Date('2026-12-12T04:00:00Z'));
  await openOrbit(p);
  await newCountdown(p,'지난 반복일','2026-12-11',{repeat:'yearly'});
  assert.equal((await orbitData(p)).countdowns[0].completedAt,null);
}));
test('D-day 등록 검증·수정·삭제 및 사용자 순서',()=>scenario(async p=>{
  await openOrbit(p);
  await countForm(p,'잘못된 기간','2026-12-04');
  await p.locator('dialog').getByText('시작일은 목표일보다 늦을 수 없어요.').waitFor();
  assert.equal((await orbitData(p)).countdowns.length,0);
  await dialogField(p,'countdown-target').fill('2026-12-20');
  await dialogAction(p,'저장');
  await details(p).getByText('잘못된 기간',{exact:true}).waitFor();
  await btn(p,'수정').click();
  await dialogField(p,'countdown-title').fill('수정한 궤도');
  await dialogField(p,'countdown-planet').selectOption('amethyst');
  await dialogAction(p,'저장');
  await details(p).getByText('수정한 궤도',{exact:true}).waitFor();
  await orbitBack(p);
  await newCountdown(p,'두 번째 궤도','2026-12-27');
  await orbitBack(p);
  await p.locator('#orbit-order').selectOption('custom');
  await btn(p,'두 번째 궤도 위로').click();
  await p.locator('.orbit-card').first().getByText('두 번째 궤도',{exact:true}).waitFor();
  await p.locator('#orbit-order').selectOption('date');
  await p.locator('.orbit-card').first().getByText('수정한 궤도',{exact:true}).waitFor();
  await p.locator('#orbit-order').selectOption('created');
  await orbitCard(p,'수정한 궤도').click();
  await btn(p,'삭제').click();
  await dialogAction(p,'삭제');
  await p.locator('.orbit-tabs').waitFor();
  assert.equal((await orbitData(p)).countdowns[0].title,'두 번째 궤도');
}));
test('대표 D-day 하나, 홈 위젯 탐색, 완료와 완료 취소',()=>scenario(async p=>{
  await openOrbit(p);
  await newCountdown(p,'첫 대표','2026-12-15',{featured:true});
  await orbitBack(p);
  await newCountdown(p,'새 대표','2026-12-25',{featured:true});
  assert.deepEqual((await orbitData(p)).countdowns.filter(item=>item.featured).map(item=>item.title),['새 대표']);
  await tab(p,'calendar');
  await p.locator('#home-countdown').getByText('새 대표',{exact:true}).click();
  await details(p).getByText('새 대표',{exact:true}).waitFor();
  await btn(p,'완료').click();
  await dialogAction(p,'완료');
  await btn(p,'완료 취소').waitFor();
  assert.equal((await orbitData(p)).countdowns.find(item=>item.title==='새 대표').featured,false);
  await btn(p,'완료 취소').click();
  await dialogAction(p,'완료 취소');
  await btn(p,'완료').waitFor();
  assert.equal((await orbitData(p)).countdowns.find(item=>item.title==='새 대표').completedDate,null);
}));
test('자정 통과와 앱 복귀 시 날짜 라벨 자동 갱신',()=>scenario(async p=>{
  await p.clock.install({time:new Date('2026-12-05T14:59:40Z')});
  await p.reload();
  await openOrbit(p);
  await newCountdown(p,'자정 일정','2026-12-06');
  await details(p).getByText('D-1',{exact:true}).waitFor();
  await p.clock.fastForward(25_000);
  await details(p).getByText('D-DAY',{exact:true}).waitFor();
  await p.clock.setFixedTime(new Date('2026-12-06T16:00:00Z'));
  await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await details(p).getByText('D+1',{exact:true}).waitFor();
}));
test('목표일 없는 소원 생성·수정·검색·보관·복원·삭제',()=>scenario(async p=>{
  await openOrbit(p);
  await orbitMenu(p,'별똥별 소원');
  await newWish(p,'겨울의 소원',{content:'눈 내리는 날 산책하기'});
  assert.equal((await orbitData(p)).wishes[0].targetDate,null);
  await btn(p,'수정').click();
  await dialogField(p,'wish-title').fill('겨울 산책');
  await dialogAction(p,'저장');
  await details(p).getByText('겨울 산책',{exact:true}).waitFor();
  await btn(p,'보관').click();
  await btn(p,'복원').waitFor();
  await btn(p,'복원').click();
  await btn(p,'소원 이루기').waitFor();
  await orbitBack(p);
  await p.locator('#wish-search').fill('눈 내리는');
  await orbitCard(p,'겨울 산책').click();
  await btn(p,'삭제').click();
  await dialogAction(p,'삭제');
  await p.getByText('밤하늘에 당신의 첫 번째 소원을 남겨 보세요.').waitFor();
  assert.equal((await orbitData(p)).entries.length,0);
}));
test('달성 날짜와 소감, 별똥별 건너뛰기, 재열람 중복 없음 및 달성 취소',()=>scenario(async p=>{
  await openOrbit(p);
  await orbitMenu(p,'별똥별 소원');
  await newWish(p,'완료할 소원');
  await btn(p,'소원 이루기').click();
  await dialogField(p,'wish-achieved-date').fill('2026-12-06');
  await dialogField(p,'wish-reflection').fill('차근차근 이루었다.');
  await dialogAction(p,'달성 완료');
  await p.locator('.wish-celebration').waitFor();
  await dialogAction(p,'건너뛰기');
  assert.equal((await orbitData(p)).wishes[0].achievedDate,'2026-12-06');
  await orbitCard(p,'완료할 소원').click();
  await details(p).getByText('차근차근 이루었다.').waitFor();
  assert.equal(await p.locator('.wish-celebration').count(),0);
  await btn(p,'달성 취소').click();
  await dialogAction(p,'달성 취소');
  await btn(p,'소원 이루기').waitFor();
  assert.deepEqual((await orbitData(p)).wishes.map(w=>[w.achievedDate,w.reflection]),[[null,'']]);
}));
test('소원 달성 저장 실패에서는 연출 없이 입력 유지',()=>scenario(async p=>{
  await openOrbit(p);
  await orbitMenu(p,'별똥별 소원');
  await newWish(p,'보존할 소원');
  await btn(p,'소원 이루기').click();
  await dialogField(p,'wish-reflection').fill('실패해도 보존할 소감');
  await p.evaluate(()=>{
    const old=IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction=function(names,mode){
      if(mode==='readwrite'&&names.includes('wishes'))throw new Error('의도적으로 재현한 쓰기 실패');
      return old.apply(this,arguments);
    };
  });
  await dialogAction(p,'달성 완료');
  await p.locator('dialog').getByText('의도적으로 재현한 쓰기 실패').waitFor();
  assert.equal(await dialogField(p,'wish-reflection').inputValue(),'실패해도 보존할 소감');
  assert.equal(await p.locator('.wish-celebration').count(),0);
  assert.equal((await orbitData(p)).wishes[0].status,'active');
}));
test('D-day와 다수 소원 연결, 선택한 항목만 완료, 삭제 시 연결만 해제',()=>scenario(async p=>{
  await p.emulateMedia({reducedMotion:'reduce'});
  await openOrbit(p);
  await newCountdown(p,'공동 궤도');
  await orbitBack(p);
  await orbitMenu(p,'별똥별 소원');
  await newWish(p,'첫 연결',{link:'공동 궤도'});
  await orbitBack(p);
  await newWish(p,'두 번째 연결',{link:'공동 궤도'});
  await btn(p,'관련 D-day · 공동 궤도').click();
  await btn(p,'완료').click();
  await p.locator('dialog').getByLabel('첫 연결',{exact:true}).check();
  await dialogAction(p,'완료');
  await btn(p,'완료 취소').waitFor();
  let data=await orbitData(p);
  assert.equal(data.wishes.find(w=>w.title==='첫 연결').status,'achieved');
  assert.equal(data.wishes.find(w=>w.title==='두 번째 연결').status,'active');
  await btn(p,'두 번째 연결').click();
  await btn(p,'삭제').click();
  await dialogAction(p,'삭제');
  await p.locator('.orbit-tabs').waitFor();
  assert.equal((await orbitData(p)).countdowns.length,1);
  await orbitCard(p,'첫 연결').click();
  await btn(p,'관련 D-day · 공동 궤도').click();
  await btn(p,'삭제').click();
  await dialogAction(p,'삭제');
  await p.locator('.orbit-tabs').waitFor();
  data=await orbitData(p);
  assert.equal(data.countdowns.length,0);
  assert.deepEqual(data.wishes.map(w=>[w.title,w.countdownId]),[['첫 연결',null]]);
}));
test('소원 목표일로 D-day 생성과 독립 달성, 양방향 선택 완료',()=>scenario(async p=>{
  await p.emulateMedia({reducedMotion:'reduce'});
  await openOrbit(p);
  await orbitMenu(p,'별똥별 소원');
  await newWish(p,'새 궤도와 소원',{target:'2027-02-21',create:true});
  await btn(p,'소원 이루기').click();
  await dialogAction(p,'달성 완료');
  await orbitCard(p,'새 궤도와 소원').waitFor();
  assert.equal((await orbitData(p)).countdowns[0].completedAt,null);
  await orbitCard(p,'새 궤도와 소원').click();
  await btn(p,'달성 취소').click();
  await dialogAction(p,'달성 취소');
  await btn(p,'소원 이루기').click();
  await dialogField(p,'wish-finish-linked').check();
  await dialogAction(p,'달성 완료');
  await orbitCard(p,'새 궤도와 소원').waitFor();
  assert.ok((await orbitData(p)).countdowns[0].completedAt);
  assert.equal(await p.locator('.wish-celebration').count(),0);
}));

test('새 데이터 JSON 백업·교체·병합의 충돌 재매핑과 구형 백업',()=>scenario(async p=>{
  await openOrbit(p);
  await newCountdown(p,'원본 궤도','2027-04-01',{featured:true});
  await orbitBack(p);
  await orbitMenu(p,'별똥별 소원');
  await newWish(p,'원본 소원',{link:'원본 궤도'});
  await tab(p,'settings');
  const file=JSON.parse((await downloadFile(p,'전체 JSON 백업')).content);
  assert.equal(file.formatVersion,4);
  assert.ok(file.countdowns[0].featured);
  assert.equal(file.wishes[0].countdownId,file.countdowns[0].id);
  const conflict=structuredClone(file);
  conflict.formatVersion=3;
  conflict.countdowns[0].title='다른 내용의 궤도';
  conflict.wishes[0].title='다른 내용의 소원';
  async function importFile(backup,mode) {
    await restore(p,JSON.stringify(backup));
    await p.getByLabel('복원 방식').selectOption(mode);
    await p.locator('#notice').evaluate(node=>node.replaceChildren());
    await dialogAction(p,'복원');
    await p.getByText('백업을 복원했어요.').waitFor();
  }
  await importFile(conflict,'merge');
  await importFile(conflict,'merge');
  let data=await orbitData(p);
  assert.equal(data.countdowns.length,2);
  assert.equal(data.wishes.length,2);
  const imported=data.countdowns.find(item=>item.title==='다른 내용의 궤도');
  assert.notEqual(imported.id,file.countdowns[0].id);
  assert.equal(data.wishes.find(item=>item.title==='다른 내용의 소원').countdownId,imported.id);
  assert.equal(data.countdowns.filter(item=>item.featured).length,1);
  const broken=structuredClone(conflict);
  broken.countdowns[0].startDate='2027-12-01';
  await restore(p,JSON.stringify(broken));
  await p.getByRole('alert').getByText('백업의 D-day 또는 소원 정보가 올바르지 않습니다.').waitFor();
  assert.equal((await orbitData(p)).countdowns.length,2);
  const orphan=structuredClone(file);
  orphan.formatVersion=3;
  orphan.countdowns=[];
  await importFile(orphan,'replace');
  data=await orbitData(p);
  assert.equal(data.countdowns.length,0);
  assert.equal(data.wishes[0].countdownId,null);
  const legacy={...file,appVersion:'0.2.0',formatVersion:1};
  delete legacy.countdowns; delete legacy.wishes;
  await importFile(legacy,'merge');
  assert.equal((await orbitData(p)).wishes.length,1);
  await importFile(file,'replace');
  data=await orbitData(p);
  assert.equal(data.countdowns[0].id,data.wishes[0].countdownId);
}));
test('홈 위젯 켜기·끄기, 데이터 재실행, 라이트·시스템 테마와 5개 탭',()=>scenario(async p=>{
  await openOrbit(p);
  await newCountdown(p,'홈 목표','2027-02-21',{featured:true});
  await tab(p,'settings');
  await p.locator('#homeCountdown').selectOption('off');
  await p.locator('#homeWishes').selectOption('off');
  await p.locator('#theme').selectOption('light');
  await p.reload();
  assert.equal(await p.locator('#home-countdown,#home-wishes').count(),0);
  assert.equal(await p.locator('html').getAttribute('data-theme'),'light');
  await tab(p,'settings');
  await p.locator('#homeCountdown').selectOption('on');
  await p.locator('#homeWishes').selectOption('on');
  await p.locator('#theme').selectOption('system');
  await p.emulateMedia({colorScheme:'dark'});
  await tab(p,'calendar');
  await p.locator('#home-countdown').getByText('홈 목표',{exact:true}).waitFor();
  assert.equal(await p.locator('html').getAttribute('data-theme'),'dark');
  for(const [width,height] of [[320,700],[360,760],[412,850],[480,900],[768,1024],[850,412]]) {
    await p.setViewportSize({width,height});
    await openOrbit(p);
    assert.equal(await p.locator('.tabs button').count(),5);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    for(const item of await p.locator('.tabs button').all()){
      const box=await item.boundingBox();
      assert.ok(box.width>=44&&box.height>=44);
    }
    await tab(p,'calendar');
  }
  await p.locator('#home-wishes').click();
  await p.getByRole('heading',{name:'별똥별 소원',exact:true}).waitFor();
}));
test('오프라인 작성·재실행, 뒤로 가기, 설치 앱 업데이트와 궤도 데이터 보존',()=>scenario(async (p,context)=>{
  await ready(p);
  await note(p,'업데이트 후에도 남을 일기');
  await btn(p,'돌아가기').click();
  await context.setOffline(true);
  await openOrbit(p);
  await newCountdown(p,'오프라인 D-day','2027-01-01');
  await p.goBack();
  await orbitMenu(p,'별똥별 소원');
  await newWish(p,'오프라인 소원',{link:'오프라인 D-day'});
  await p.reload();
  await skyCount(p,1);
  await p.locator('#home-wishes').click();
  await orbitCard(p,'오프라인 소원').click();
  await p.goBack();
  await orbitCard(p,'오프라인 소원').waitFor();
  await context.setOffline(false);
  try {
    workerVersion='0.5.1-test';
    await p.evaluate(async()=>(await navigator.serviceWorker.ready).update());
    await btn(p,'저장 후 업데이트').waitFor();
    await Promise.all([p.waitForEvent('load'),btn(p,'저장 후 업데이트').click()]);
    await skyCount(p,1);
    const data=await orbitData(p);
    assert.equal(data.wishes[0].countdownId,data.countdowns[0].id);
    assert.equal(data.entries[0].content,'업데이트 후에도 남을 일기');
  } finally {workerVersion=undefined;}
}));
test('일기 1,000개를 보존한 채 궤도 저장과 앱 애니메이션 끄기',()=>scenario(async p=>{
  await restoreSky(p,1000,'replace');
  await tab(p,'settings');
  await p.locator('#galaxyMotion').selectOption('off');
  await openOrbit(p);
  await newCountdown(p,'대량 데이터와 함께 저장한 D-day','2027-02-01');
  await orbitBack(p);
  await orbitMenu(p,'별똥별 소원');
  await newWish(p,'대량 데이터와 함께 저장한 소원',{link:'대량 데이터와 함께 저장한 D-day'});
  await btn(p,'소원 이루기').click();
  await dialogAction(p,'달성 완료');
  await orbitCard(p,'대량 데이터와 함께 저장한 소원').waitFor();
  assert.equal(await p.locator('.wish-celebration').count(),0);
  const data=await orbitData(p);
  assert.equal(data.entries.length,1000);
  assert.equal(data.wishes[0].status,'achieved');
  assert.equal(data.wishes[0].countdownId,data.countdowns[0].id);
  await tab(p,'calendar');
  await skyCount(p,1000);
}));

const observe=p=>tab(p,'observatory');
const core=(p,label)=>p.locator('#core-stats .observatory-stat').filter({has:p.getByText(label,{exact:true})}).locator('dd');
const section=(p,id)=>p.locator('#observation-'+id);
async function reveal(p,id) {
  const section=p.locator('#observation-'+id);
  if(await section.getAttribute('open')===null)await section.locator('summary').click();
}
const heatCell=(p,date)=>p.locator('.heat-cell[data-date="'+date+'"]');

async function observationFixture(p,entries,extra={}) {
  await p.clock.setFixedTime(new Date('2026-12-05T04:00:00Z'));
  await p.evaluate(async ({entries,extra})=>{
    const {openDiary,readAll,replaceData}=await import('./js/database.js');
    const db=await openDiary();
    try {
      const original=await readAll(db);
      const sample=entries.map(([date,content,attrs={}])=>({id:date,date,title:'',content,mood:null,categoryId:null,tags:[],
        createdAt:null,updatedAt:null,...attrs}));
      await replaceData(db,{...original,entries:sample,...extra});
    } finally {db.close();}
  },{entries,extra});
  await p.reload();
  await p.locator('.calendar').waitFor();
}
const sampleEntries=[
  ['2026-11-30','예전 기록'],
  ['2026-12-01','한 글\n👩‍👩‍👧‍👦',{title:'첫째 날',categoryId:'default-0',tags:['별','별','STAR','star'],mood:'full',createdAt:'2026-12-02T23:15:00Z'}],
  ['2026-12-02','',{title:'본문 없음',mood:'new',updatedAt:'2026-12-05T16:00:00Z'}],
  ['2026-12-03','🌙',{title:'짧은 밤',categoryId:'default-0',tags:['별'],mood:'crescent',createdAt:'2026-12-03T15:45:00Z'}],
  ['2026-12-05','빛'.repeat(610),{title:'긴 밤',mood:'waxing',tags:['길이']}],
  ['2026-12-10','미래',{title:'미래의 별'}]
];

test('관측소 빈 상태·일기 한 편·Unicode 글자 수와 본문 기준',()=>scenario(async p=>{
  await observe(p);
  await p.getByText('아직 관측할 별이 없어요. 첫 번째 기록부터 시작해 보세요.').waitFor();
  assert.equal(await core(p,'저장된 일기').textContent(),'0개');
  assert.equal(await core(p,'기록률').textContent(),'0%');
  await observationFixture(p,[sampleEntries[1]]);
  await observe(p);
  assert.equal(await core(p,'저장된 일기').textContent(),'1개');
  assert.equal(await core(p,'누적 본문').textContent(),'3자');
  assert.equal(await core(p,'평균 일기 길이').textContent(),'3자');
  await p.locator('#observation-length').selectOption('total');
  assert.equal(await core(p,'누적 본문').textContent(),'5자');
  const count=await p.evaluate(async()=>{
    const {bodyLengths}=await import('./js/analytics.js');
    return [bodyLengths('한🇰🇷👩🏽‍🚀'),bodyLengths('가\r\n나')];
  });
  assert.deepEqual(count,[{compact:3,total:3},{compact:2,total:3}]);
}));
test('관측 기간, 미래 제외 기록률, 평균, 사용자 지정 오류와 직전 기간 비교',()=>scenario(async p=>{
  await observationFixture(p,sampleEntries);
  await observe(p);
  await p.locator('#observation-period').selectOption('month');
  assert.equal(await core(p,'저장된 일기').textContent(),'5개');
  assert.equal(await core(p,'기록한 날짜').textContent(),'4일');
  assert.equal(await core(p,'기록하지 않은 날짜').textContent(),'1일');
  assert.equal(await core(p,'기록률').textContent(),'80%');
  assert.equal(await core(p,'누적 본문').textContent(),'616자');
  assert.equal(await core(p,'평균 일기 길이').textContent(),'123.2자');
  await reveal(p,'habits');
  await section(p,'habits').getByText('비교 기준 · 2026-11-01 ~ 2026-11-05').waitFor();
  await p.locator('#period-comparison').getByText('+4개',{exact:true}).waitFor();
  await p.locator('#observation-period').selectOption('custom');
  await p.locator('#observation-start').fill('2026-12-03');
  await p.locator('#observation-end').fill('2026-12-04');
  assert.equal(await core(p,'저장된 일기').textContent(),'1개');
  assert.equal(await core(p,'기록률').textContent(),'50%');
  await p.locator('#observation-end').fill('2026-12-01');
  await p.getByRole('alert').getByText(/종료일/).waitFor();
  assert.equal(await core(p,'기록률').textContent(),'0%');
  await p.locator('#observation-period').selectOption('all');
  assert.equal(await core(p,'저장된 일기').textContent(),'6개');
  assert.equal(await core(p,'기록률').textContent(),'83.3%');
}));
test('연간 평년·윤년, 월/요일 정렬, 날짜 색상 3종 및 대체 선택',()=>scenario(async p=>{
  await observationFixture(p,sampleEntries);
  await observe(p);
  assert.equal(await p.locator('.heat-cell').count(),365);
  assert.equal(await heatCell(p,'2026-01-01').evaluate(e=>e.style.gridRow),'4');
  assert.equal(await heatCell(p,'2026-12-01').getAttribute('data-color'),'written');
  assert.equal(await heatCell(p,'2026-12-05').getAttribute('aria-current'),'date');
  assert.equal(await heatCell(p,'2026-12-10').getAttribute('data-future'),'true');
  await p.locator('#heat-mode').selectOption('length');
  assert.equal(await heatCell(p,'2026-12-05').getAttribute('data-color'),'largest');
  assert.equal(await heatCell(p,'2026-12-02').getAttribute('data-color'),'zero');
  await p.locator('#heat-mode').selectOption('mood');
  assert.equal(await heatCell(p,'2026-12-01').getAttribute('data-color'),'full');
  await p.locator('#heat-year').fill('2024');
  await p.locator('#heat-year').press('Tab');
  assert.equal(await p.locator('.heat-cell').count(),366);
  await btn(p,'히트맵 다음 연도').click();
  assert.equal(await p.locator('.heat-cell').count(),365);
  await btn(p,'현재 연도').click();
  await p.locator('#heat-layout').selectOption('monthly');
  assert.equal(await p.locator('.heat-month').count(),12);
  await heatCell(p,'2026-12-01').click();
  await btn(p,'일기 열기').click();
  assert.equal(await p.locator('#entry-date').inputValue(),'2026-12-01');
  await p.goBack();
  await p.locator('#heat-date').fill('2026-12-04');
  await btn(p,'이 날짜에 일기 쓰기').click();
  assert.equal(await p.locator('#entry-date').inputValue(),'2026-12-04');
}));
test('월별·연도별·누적 그래프 수치, 미래 기간 처리',()=>scenario(async p=>{
  await observationFixture(p,[['2025-12-31','이전 해'],...sampleEntries]);
  await observe(p);
  const volume=section(p,'volume');
  await volume.getByRole('button',{name:/12월 · 일기 5개/}).click();
  await volume.locator('.chart-readout').getByText(/달력 31일/).waitFor();
  await p.locator('#volume-metric').selectOption('words');
  await volume.getByText('2026년 · 누적 글자 수 · 기록률은 오늘까지').waitFor();
  await p.locator('#volume-scope').selectOption('yearly');
  assert.equal(await volume.locator('.chart-point').count(),2);
  await p.locator('#volume-scope').selectOption('growth');
  await volume.locator('.growth-line').waitFor();
  await p.locator('#growth-date').selectOption('2025-12-31');
  await volume.locator('.chart-readout').getByText('2025-12-31 · 누적 1개').waitFor();
  await p.locator('#growth-date').selectOption('2026-12-05');
  await volume.locator('.chart-readout').getByText('2026-12-05 · 누적 6개').waitFor();
  await p.locator('#volume-scope').selectOption('monthly');
  await p.locator('#volume-year').fill('2027');
  await p.locator('#volume-year').press('Tab');
  assert.equal(await volume.locator('.chart-value').first().textContent(),'—');
}));
test('연속 기록의 오늘·어제·중단, 최근 동률과 연도 경계',()=>scenario(async p=>{
  const values=await p.evaluate(async()=>{
    const {analyticsIndex,streaks}=await import('./js/analytics.js');
    const dates=['2025-12-31','2026-01-01','2026-01-03','2026-01-04','2026-01-10'];
    const index=analyticsIndex(dates.map(date=>({date})));
    return ['2026-01-04','2026-01-05','2026-01-06'].map(date=>streaks(index,date));
  });
  assert.deepEqual(values.map(value=>value.current),[2,2,0]);
  assert.deepEqual(values[0].longest,{start:'2026-01-03',end:'2026-01-04',days:2});
  assert.deepEqual(values[0].history[1],{start:'2025-12-31',end:'2026-01-01',days:2});
  await observationFixture(p,sampleEntries);
  await observe(p);
  assert.equal(await core(p,'현재 연속 · 전체').textContent(),'1일');
  await p.locator('#heat-date').fill('2026-12-04');
  await btn(p,'이 날짜에 일기 쓰기').click();
  await p.locator('#entry-content').fill('연결된 기록');
  await btn(p,'돌아가기').click();
  await p.waitForFunction(()=>[...document.querySelectorAll('#core-stats dd')].some((node,i)=>i===8&&node.textContent==='6일'));
  await btn(p,'일기 열기').click();
  await btn(p,'일기 삭제').click();
  await dialogAction(p,'삭제');
  await p.locator('#core-stats').waitFor();
  assert.equal(await core(p,'현재 연속 · 전체').textContent(),'1일');
}));
test('요일·시간대는 현지 최초 시각과 대상 날짜를 구분하고 수정 시각을 제외',()=>scenario(async p=>{
  await observationFixture(p,sampleEntries);
  await observe(p);
  await p.locator('#observation-period').selectOption('all');
  await reveal(p,'habits');
  const habits=section(p,'habits');
  await habits.getByText(/최초 작성 시각이 없는 일기 4개/).waitFor();
  await habits.getByText('가장 자주 기록한 시간 · 00:00~00:59').waitFor();
  await p.locator('#habit-weekday').selectOption('actual');
  assert.equal(await habits.getByRole('button',{name:'목요일 · 1',exact:true}).count(),1);
  assert.equal(await habits.getByRole('button',{name:'금요일 · 1',exact:true}).count(),1);
  assert.equal(await habits.locator('.chart-point').count(),31);
}));
test('카테고리·중복 태그 집계, 검색으로 연결과 기존 검색 유지',()=>scenario(async p=>{
  await observationFixture(p,sampleEntries);
  await observe(p);
  await p.locator('#observation-period').selectOption('all');
  await reveal(p,'groups');
  const groups=section(p,'groups');
  await groups.getByText('2개 · 33.3% · 4자',{exact:true}).waitFor();
  await groups.getByText('#별 · 2개 · 33.3%',{exact:true}).waitFor();
  await groups.getByText(/#star · 1개/i).waitFor();
  await groups.getByRole('button',{name:/^일상/}).click();
  await p.getByText('검색 결과 2개').waitFor();
  await p.goBack();
  await groups.getByRole('button',{name:/^#별 /}).click();
  await p.getByText('검색 결과 2개').waitFor();
  await p.locator('#search-query').fill('짧은');
  await p.getByText('검색 결과 1개').waitFor();
  await tab(p,'records');
  await btn(p,'검색').click();
  await p.locator('#search-query').fill('미래');
  await p.getByText('검색 결과 1개').waitFor();
}));
test('특별한 기록·궤도 요약으로 이동하고 통계 열람은 원본 유지',()=>scenario(async p=>{
  const time='2026-12-01T00:00:00Z';
  await observationFixture(p,sampleEntries,{countdowns:[
    {id:'running',title:'가상 일정',mode:'countdown',repeat:'none',targetDate:'2026-12-14',startDate:null,completedAt:null},
    {id:'done',title:'완료 일정',mode:'countdown',repeat:'none',targetDate:'2026-12-01',startDate:null,completedAt:time}
  ],wishes:[{id:'wish-a',status:'active'},{id:'wish-b',status:'achieved'},{id:'wish-c',status:'archived'}]});
  const original=await orbitData(p);
  await observe(p);
  await reveal(p,'special');
  const special=section(p,'special');
  await special.getByRole('button',{name:/가장 긴 이야기.*긴 밤/}).click();
  assert.equal(await p.locator('#entry-date').inputValue(),'2026-12-05');
  await p.goBack();
  await special.getByRole('button',{name:/가장 많은 별이 빛난 달/}).click();
  await p.getByText('검색 결과 5개').waitFor();
  await p.goBack();
  await reveal(p,'orbit');
  const orbit=section(p,'orbit');
  await orbit.getByText('전체 2개 · 진행 중 1개 · 완료 1개').waitFor();
  await orbit.getByText('이루어진 소원 1개 · 보관된 소원 1개').waitFor();
  assert.deepEqual(await orbitData(p),original);
}));
test('복원 후 관측 갱신 및 설정으로 영역 숨기기, 오프라인과 좁은 레이아웃',()=>scenario(async (p,context)=>{
  await tab(p,'settings');
  const old=JSON.parse(await generatedBackup(p,1000));
  old.appVersion='0.3.0';
  delete old.settings.observatoryHidden;
  await restore(p,JSON.stringify(old));
  await dialogAction(p,'복원');
  await p.getByText('백업을 복원했어요.').waitFor();
  await p.locator('[data-observation-setting=habits]').uncheck();
  await p.locator('#galaxyMotion').selectOption('off');
  await p.locator('#theme').selectOption('light');
  await ready(p);
  await context.setOffline(true);
  await p.reload();
  await observe(p);
  await p.locator('#observation-period').selectOption('all');
  assert.equal(await core(p,'저장된 일기').textContent(),'1,000개');
  assert.equal(await section(p,'habits').count(),0);
  assert.equal(await p.locator('main').getAttribute('data-motion'),'off');
  assert.equal(await p.locator('html').getAttribute('data-theme'),'light');
  for(const [width,height] of [[320,700],[360,750],[412,850],[480,920],[768,1024],[850,412]]) {
    await p.setViewportSize({width,height});
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(width));
  }
  await tab(p,'calendar');
  await p.locator('.galaxy-panel').waitFor();
  await tab(p,'orbit');
  await p.locator('.orbit-tabs').waitFor();
}));
test('긴 Unicode 본문 5,000개에서 분할 집계와 재사용',()=>scenario(async (p,context)=>{
  await p.clock.setFixedTime(new Date('2026-12-05T04:00:00Z'));
  await p.evaluate(async()=>{
    const {openDiary,readAll,replaceData}=await import('./js/database.js');
    const {shiftDate}=await import('./js/analytics.js');
    const db=await openDiary();
    const data=await readAll(db);
    const content='한글 단어와 공백 '.repeat(54)+'👩🏽‍🚀';
    data.entries=Array.from({length:5000},(_,index)=>{
      const date=shiftDate('2012-01-01',index);
      return {id:date,date,title:'가상 성능 일기',content,mood:null,categoryId:null,tags:['관측'],
        createdAt:null,updatedAt:null};
    });
    await replaceData(db,data);
    db.close();
  });
  await p.reload();
  await observe(p);
  const start=performance.now();
  await p.locator('#observation-period').selectOption('all');
  await core(p,'저장된 일기').getByText('5,000개',{exact:true}).waitFor();
  assert.equal(await core(p,'누적 본문').textContent(),'1,895,000자');
  const cold=Math.round(performance.now()-start);
  const warmStart=performance.now();
  await p.locator('#observation-length').selectOption('total');
  await core(p,'누적 본문').getByText('2,705,000자',{exact:true}).waitFor();
  console.log('5,000개 Chromium 집계: 최초 '+cold+'ms, 캐시 재사용 '+Math.round(performance.now()-warmStart)+'ms');
  await reveal(p,'groups');
  await section(p,'groups').getByText('#관측 · 5,000개 · 100%',{exact:true}).waitFor();
}));

const memories=p=>tab(p,'recap');
const pageOfRecap=(p,slug)=>p.locator('.recap-frame.slide-'+slug);
const jumpRecap=(p,index)=>p.locator('#recap-jump').selectOption(String(index));
const monthRecap=(p,month)=>btn(p,month+'월 회고 보기').click();
const annualRecap=(p,year)=>p.getByRole('button',{name:new RegExp('^'+year+'년 연간 회고')}).click();
async function recapFixture(p,entries=recapEntries,extra={}) {
  const stamp='2026-12-05T03:00:00Z';
  const milestones={
    countdowns:[{id:'winter',title:'개인 일정 이름',memo:'상세 메모',startDate:'2026-11-01',targetDate:'2026-12-01',
      mode:'countdown',repeat:'none',planet:'moon',featured:false,order:1,createdAt:stamp,updatedAt:stamp,
      completedAt:stamp,completedDate:'2026-12-02'}],
    wishes:[{id:'wish',title:'개인 소원 이름',content:'개인 소원 내용',date:'2026-10-01',targetDate:null,countdownId:'winter',
      status:'achieved',achievedDate:'2026-12-03',reflection:'가상의 소감',createdAt:stamp,updatedAt:stamp}]
  };
  await observationFixture(p,entries,{...milestones,...extra});
}
const recapEntries=[
  ['2024-12-05','오래된 추억',{title:'2년 전 별'}],
  ['2025-12-05','한 해 전부터 남겨둔 기록',{title:'1년 전 별'}],
  ['2025-12-14','비교 기준보다 늦은 날',{title:'작년 후반'}],
  ['2026-06-05','지난 여름 기록',{title:'여섯 달의 별'}],
  ['2026-12-01','비공개 일기 본문 샘플',{title:'비공개 일기 제목',categoryId:'default-0',tags:['비공개태그']}],
  ['2026-12-02','별빛',{title:'두 번째 이야기',categoryId:'default-0'}],
  ['2026-12-05','한 글 👩‍👩‍👧‍👦',{title:'오늘의 별'}],
  ['2026-12-15','아직 오지 않은 기록',{title:'미래의 별'}]
];

test('추억의 추천 우선순위, 가까운 날짜, 윤년·월말과 후보 없음',()=>scenario(async p=>{
  const actual=await p.evaluate(async()=>{
    const {eligibleMemories,recommendMemory,shiftedMonth}=await import('./js/memory-model.js');
    const choose=dates=>{
      const today='2026-12-05';
      const source={entries:dates.map(date=>({date,id:date})),memoryExclusions:[]};
      return recommendMemory(eligibleMemories(source,today),today)?.entry.date??null;
    };
    return {
      dates:[
        choose(['2025-12-05','2024-12-05','2026-06-05']),choose(['2024-12-05','2026-06-05']),
        choose(['2026-06-05','2026-09-05','2026-11-05']),choose(['2026-09-05','2026-11-05']),
        choose(['2026-11-05']),choose(['2025-12-07','2025-12-08','2026-11-30']),
        choose(['2023-12-07','2023-01-02']),choose(['2026-11-22']),choose(['2026-12-04','2026-12-05','2026-12-06'])
      ],
      leap:shiftedMonth('2028-02-29',-12),month:shiftedMonth('2026-03-31',-1)
    };
  });
  assert.deepEqual(actual.dates,['2025-12-05','2024-12-05','2026-06-05','2026-09-05','2026-11-05',
    '2025-12-07','2023-12-07','2026-11-22',null]);
  assert.equal(actual.leap,'2027-02-28');
  assert.equal(actual.month,'2026-02-28');
  await p.locator('#home-memory').getByText('시간이 흐르면 오늘의 기록도 추억의 별이 될 거예요.').waitFor();
}));
test('같은 날 추억 유지, 직접 다른 추억, 무작위 순환, 제목·본문·기분 표시 설정',()=>scenario(async p=>{
  await recapFixture(p);
  await p.locator('#home-memory').getByText('1년 전 별',{exact:true}).waitFor();
  await p.reload();
  await p.locator('#home-memory').getByText('1년 전 별',{exact:true}).waitFor();
  await p.locator('#home-memory').getByRole('button',{name:'다른 추억 보기'}).click();
  const changed=await p.locator('#home-memory .memory-card strong').textContent();
  assert.notEqual(changed,'1년 전 별');
  await p.reload();
  await p.locator('#home-memory .memory-card').getByText(changed,{exact:true}).waitFor();
  await memories(p);
  await p.locator('#memory-mode').selectOption('random');
  const observed=new Set();
  for(let i=0;i<6;i++){
    observed.add(await p.locator('#memory-explorer .memory-card strong').textContent());
    if(i!==5)await btn(p,'다른 추억 만나기').click();
  }
  assert.equal(observed.size,6);
  await p.locator('#memory-mode').selectOption('same');
  await p.locator('#memory-explorer').getByText('1년 전 별',{exact:true}).waitFor();
  await p.locator('#memory-mode').selectOption('year');
  await p.locator('#memory-year').fill('2024');
  await p.locator('#memory-year').press('Tab');
  await p.locator('#memory-explorer').getByText('2년 전 별',{exact:true}).waitFor();
  await p.locator('#memory-mode').selectOption('month');
  await p.locator('#memory-month').selectOption('06');
  await p.locator('#memory-explorer').getByText('여섯 달의 별',{exact:true}).waitFor();
  await tab(p,'settings');
  for(const id of ['memoryTitle','memoryExcerpt','memoryMood'])await p.locator('#'+id).selectOption('off');
  await tab(p,'calendar');
  assert.equal(await p.locator('#home-memory .memory-card strong').count(),0);
  assert.equal(await p.locator('#home-memory .memory-excerpt').count(),0);
  assert.equal(await p.locator('#home-memory .memory-star path').getAttribute('fill'),'#e6d5a8');
}));
test('추천 제외·개별 복원·전체 해제와 실제 일기 삭제 즉시 반영',()=>scenario(async p=>{
  await recapFixture(p);
  const initial=(await orbitData(p)).entries.find(entry=>entry.date==='2025-12-05');
  await p.locator('#home-memory .memory-card').click();
  await p.getByRole('button',{name:/달 위상/}).waitFor();
  await btn(p,'추억 추천에서 제외').click();
  await btn(p,'추억 추천에 다시 포함').waitFor();
  assert.ok((await orbitData(p)).memoryExclusions.some(item=>item.id===initial.id));
  await btn(p,'일기 열기').click();
  assert.equal(await p.locator('#entry-date').inputValue(),initial.date);
  assert.equal((await orbitData(p)).entries.find(entry=>entry.id===initial.id).updatedAt,initial.updatedAt);
  await btn(p,'추억 추천에 다시 포함').click();
  await btn(p,'추억 추천에서 제외').click();
  await btn(p,'추억 추천에 다시 포함').waitFor();
  await tab(p,'settings');
  await p.locator('.memory-exclusions summary').click();
  await btn(p,'2025-12-05 다시 포함').click();
  await p.locator('.memory-exclusions').getByText('제외한 일기가 없어요.').waitFor();
  await tab(p,'calendar');
  await p.locator('#home-memory .memory-card').click();
  await btn(p,'일기 열기').click();
  const deleting=await p.locator('#entry-date').inputValue();
  await btn(p,'추억 추천에서 제외').click();
  await btn(p,'추억 추천에 다시 포함').waitFor();
  await btn(p,'일기 삭제').click();
  await dialogAction(p,'삭제');
  await tab(p,'calendar');
  assert.ok(!(await p.locator('#home-memory .memory-copy small').nth(1).textContent()).includes(deleting));
  const after=await orbitData(p);
  assert.ok(!after.entries.some(entry=>entry.date===deleting));
  assert.ok(!after.memoryExclusions.some(item=>item.id===deleting));
  await p.locator('#home-memory .memory-card').click();
  await btn(p,'추억 추천에서 제외').click();
  await btn(p,'추억 추천에 다시 포함').waitFor();
  await tab(p,'settings');
  await p.locator('.memory-exclusions summary').click();
  await btn(p,'전체 해제').click();
  await dialogAction(p,'전체 해제');
  await p.locator('.memory-exclusions').getByText('제외한 일기가 없어요.').waitFor();
}));
test('월간 회고의 미래 제외·관측 집계 일치, 대표 제외와 달성일 집계',()=>scenario(async p=>{
  await recapFixture(p,recapEntries,{memoryExclusions:[{id:'2026-12-01'}]});
  await observe(p);
  await p.locator('#observation-period').selectOption('month');
  const recorded=await core(p,'기록한 날짜').textContent();
  const rate=await core(p,'기록률').textContent();
  await memories(p);
  await monthRecap(p,12);
  await pageOfRecap(p,'cover').getByText('진행 중인 기간의 중간 회고').waitFor();
  await jumpRecap(p,1);
  assert.equal(recorded,'3일');
  await pageOfRecap(p,'stars').getByText('3',{exact:true}).waitFor();
  await pageOfRecap(p,'stars').getByText(rate,{exact:true}).waitFor();
  await jumpRecap(p,2);
  await pageOfRecap(p,'words').getByText('14자',{exact:true}).waitFor();
  await jumpRecap(p,5);
  assert.equal(await pageOfRecap(p,'representatives').locator('.recap-entry').count(),2);
  assert.equal(await pageOfRecap(p,'representatives').getByText('비공개 일기 제목',{exact:true}).count(),0);
  await jumpRecap(p,6);
  await pageOfRecap(p,'wishes').getByText('개인 소원 이름',{exact:true}).waitFor();
  await pageOfRecap(p,'wishes').getByText('2026-12-03',{exact:true}).waitFor();
  await btn(p,'회고 종료').click();
  await p.locator('.memory-universe').waitFor();
  await monthRecap(p,1);
  await pageOfRecap(p,'cover').getByText('이 기간에 남긴 일기가 없어요.').waitFor();
  assert.equal(await p.locator('#recap-jump option').count(),7);
}));
test('연간 12은하·이전 해 비교·월간 이동·뒤로 가기·은하 상세 연결',()=>scenario(async p=>{
  await recapFixture(p);
  const before=await orbitData(p);
  await memories(p);
  await annualRecap(p,2026);
  await pageOfRecap(p,'cover').locator('.recap-atlas').waitFor();
  assert.equal(await pageOfRecap(p,'cover').locator('.recap-mini-galaxy').count(),12);
  await jumpRecap(p,8);
  await pageOfRecap(p,'compare').getByText('비교 기간 · 2025-01-01 ~ 2025-12-05').waitFor();
  await pageOfRecap(p,'compare').getByText('+3개',{exact:true}).waitFor();
  await jumpRecap(p,3);
  await pageOfRecap(p,'volume').getByRole('button',{name:/12월/}).click();
  await pageOfRecap(p,'cover').waitFor();
  assert.match(await p.locator('#recap-show h1').textContent(),/12월/);
  await p.goBack();
  await pageOfRecap(p,'volume').waitFor();
  assert.equal(await p.locator('#recap-page').textContent(),'4 / 10 페이지');
  await pageOfRecap(p,'volume').getByRole('button',{name:/12월/}).click();
  await jumpRecap(p,7);
  await btn(p,'이달의 은하 탐색').click();
  await p.locator('.galaxy-detail').waitFor();
  await p.goBack();
  await pageOfRecap(p,'ending').waitFor();
  await btn(p,'처음부터 다시 보기').click();
  await pageOfRecap(p,'cover').waitFor();
  assert.deepEqual(await orbitData(p),before);
}));
test('대표 일기가 한 편이면 선정을 중복 제거하고 미래 월 생성을 막음',()=>scenario(async p=>{
  await recapFixture(p,[['2026-11-02','한 편',{title:'단 하나의 이야기'}]]);
  await memories(p);
  await monthRecap(p,11);
  await jumpRecap(p,5);
  const reps=pageOfRecap(p,'representatives');
  assert.equal(await reps.locator('.recap-entry').count(),1);
  await reps.getByText('첫 번째 일기 · 가장 긴 일기 · 마지막 일기').waitFor();
  await btn(p,'회고 종료').click();
  await p.locator('#recap-year').fill('2027');
  await p.locator('#recap-year').press('Tab');
  assert.equal(await p.locator('.recap-choice button:disabled').count(),12);
}));
test('슬라이드 스와이프·세로 이동 분리, 페이지 유지, 화면폭과 애니메이션 설정',()=>scenario(async p=>{
  await recapFixture(p);
  await tab(p,'settings');
  await p.locator('#recapMotion').selectOption('off');
  await p.locator('#theme').selectOption('light');
  await memories(p);
  await monthRecap(p,12);
  await p.locator('#recap-show').getAttribute('data-motion').then(value=>assert.equal(value,'off'));
  const stage=p.locator('#recap-slide');
  const point=await stage.boundingBox();
  const x=point.x+point.width*.8,y=point.y+80;
  await p.mouse.move(x,y);
  await p.mouse.down();
  await p.mouse.move(x-115,y+4,{steps:6});
  await p.mouse.up();
  await pageOfRecap(p,'stars').waitFor();
  await p.mouse.move(x,y);
  await p.mouse.down();
  await p.mouse.move(x-4,y+105,{steps:6});
  await p.mouse.up();
  assert.equal(await p.locator('#recap-page').textContent(),'2 / 8 페이지');
  await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await pageOfRecap(p,'stars').waitFor();
  for(const [width,height] of [[320,690],[360,750],[412,850],[480,880],[768,1024],[850,412]]) {
    await p.setViewportSize({width,height});
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(width));
  }
  await p.goBack();
  await p.locator('.memory-universe').waitFor();
}));
test('오프라인 PNG 기본 개인정보 제외·명시 선택·세로와 정사각형 이미지 저장',()=>scenario(async(p,context)=>{
  await context.addInitScript(()=>{
    const drawing=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(text,...args){
      if(this.canvas.matches('.recap-png-preview'))(window.pngDrawn??=[]).push(text);
      return drawing.call(this,text,...args);
    };
    Object.defineProperty(navigator,'share',{value:undefined,configurable:true});
  });
  await ready(p);
  await recapFixture(p);
  await ready(p);
  await context.setOffline(true);
  await memories(p);
  await monthRecap(p,12);
  await jumpRecap(p,5);
  await btn(p,'이미지 저장').click();
  await p.locator('.recap-png-preview').waitFor();
  const drawn=()=>p.evaluate(()=>window.pngDrawn.join(' '));
  const privateText=/비공개|개인 소원|개인 일정|2026-12-01/;
  const untitled=await p.evaluate(async()=>{
    const {exportText}=await import('./js/recap-export.js');
    const recap={year:2026,month:12,stats:{count:1,words:4,rate:20},representatives:[{entry:{title:'',content:'숨겨진 본문'}}]};
    return exportText(recap,{id:'representatives',title:'대표 일기'},new Set(['title']),{},'slide').notes;
  });
  assert.deepEqual(untitled,[]);
  assert.doesNotMatch(await drawn(),privateText);
  assert.equal(await p.locator('[data-export-private]:checked').count(),0);
  assert.equal(await btn(p,'PNG 공유').count(),0);
  const first=await Promise.all([p.waitForEvent('download'),dialogAction(p,'PNG 저장')]).then(([file])=>file);
  const portrait=await fs.readFile(await first.path());
  assert.equal(portrait.subarray(1,4).toString(),'PNG');
  assert.deepEqual([portrait.readUInt32BE(16),portrait.readUInt32BE(20)],[1080,1920]);
  await btn(p,'이미지 저장').click();
  await p.locator('#recap-export-format').selectOption('slide');
  await p.locator('#recap-image-shape').selectOption('square');
  await p.locator('.recap-privacy summary').click();
  await p.locator('[data-export-private=title]').check();
  assert.match(await drawn(),/비공개 일기 제목/);
  assert.doesNotMatch(await drawn(),/비공개 일기 본문 샘플|개인 일정 이름|비공개태그/);
  const second=await Promise.all([p.waitForEvent('download'),dialogAction(p,'PNG 저장')]).then(([file])=>file);
  const square=await fs.readFile(await second.path());
  assert.deepEqual([square.readUInt32BE(16),square.readUInt32BE(20)],[1080,1080]);
  assert.match(second.suggestedFilename(),/slide\.png$/);
}));
test('회고 PNG에서도 제외한 대표 기록 차단 및 연간 요약 생성',()=>scenario(async(p,context)=>{
  await context.addInitScript(()=>{
    const drawing=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(text,...args){
      if(this.canvas.matches('.recap-png-preview'))(window.pngDrawn??=[]).push(text);
      return drawing.call(this,text,...args);
    };
  });
  await recapFixture(p,recapEntries,{memoryExclusions:[{id:'2026-12-01'}]});
  await memories(p);
  await annualRecap(p,2026);
  await btn(p,'이미지 저장').click();
  await p.locator('.recap-privacy summary').click();
  for(const key of ['title','body','category','tags','wish','countdown','dates'])await p.locator('[data-export-private='+key+']').check();
  const drawn=await p.evaluate(()=>window.pngDrawn.join(' '));
  assert.doesNotMatch(drawn,/비공개 일기 제목|비공개 일기 본문 샘플|비공개태그/);
  assert.match(drawn,/개인 소원 이름/);
  const file=await Promise.all([p.waitForEvent('download'),dialogAction(p,'PNG 저장')]).then(([value])=>value);
  assert.equal(file.suggestedFilename(),'star-diary-2026-poster.png');
}));
test('형식 3 제외 목록의 병합 ID 재매핑과 형식 2 복원',()=>scenario(async p=>{
  await recapFixture(p,recapEntries,{memoryExclusions:[{id:'2026-12-01'}]});
  await tab(p,'settings');
  const backup=JSON.parse((await downloadFile(p,'전체 JSON 백업')).content);
  assert.equal(backup.formatVersion,4);
  assert.deepEqual(backup.memoryExclusions,[{id:'2026-12-01'}]);
  assert.equal(backup.memoryHistory[0]?.id,'2025-12-05');
  const incoming=structuredClone(backup);
  incoming.formatVersion=3;
  incoming.entries=[{...backup.entries.find(entry=>entry.id==='2026-12-01'),date:'2026-11-13',title:'ID 충돌 일기'}];
  await restore(p,JSON.stringify(incoming));
  await dialogAction(p,'복원');
  await p.getByText('백업을 복원했어요.').waitFor();
  let result=await orbitData(p);
  const remapped=result.entries.find(entry=>entry.date==='2026-11-13');
  assert.notEqual(remapped.id,'2026-12-01');
  assert.ok(result.memoryExclusions.some(item=>item.id===remapped.id));
  const legacy={...backup,formatVersion:2,appVersion:'0.4.0'};
  delete legacy.memoryExclusions;
  await restore(p,JSON.stringify(legacy));
  await p.getByLabel('복원 방식').selectOption('replace');
  await p.locator('#notice').evaluate(node=>node.replaceChildren());
  await dialogAction(p,'복원');
  await p.getByText('백업을 복원했어요.').waitFor();
  result=await orbitData(p);
  assert.equal(result.entries.length,recapEntries.length);
  assert.equal(result.memoryExclusions.length,0);
  assert.equal(result.wishes[0].countdownId,'winter');
}));
test('누적 일기 5,000개에서도 현재 회고와 로컬 이미지 미리보기',()=>scenario(async p=>{
  await p.clock.setFixedTime(new Date('2026-12-05T04:00:00Z'));
  await p.evaluate(async()=>{
    const {openDiary,readAll,replaceData}=await import('./js/database.js');
    const {shiftDate}=await import('./js/analytics.js');
    const db=await openDiary(), data=await readAll(db);
    data.entries=Array.from({length:5000},(_,i)=>{
      const date=shiftDate('2013-03-29',i);
      return {id:date,date,title:'가상 성능 일기',content:('별자리와 바람 '.repeat(80))+'👩🏽‍🚀',
        mood:null,categoryId:null,tags:[],createdAt:null,updatedAt:null};
    });
    await replaceData(db,data);db.close();
  });
  await p.reload();
  await memories(p);
  const start=performance.now();
  await annualRecap(p,2026);
  await jumpRecap(p,1);
  await pageOfRecap(p,'stars').getByText('339',{exact:true}).waitFor();
  const duration=Math.round(performance.now()-start);
  await btn(p,'이미지 저장').click();
  await p.locator('.recap-png-preview').waitFor();
  console.log('누적 5,000개 중 현재 연도 회고 진입·통계 표시 '+duration+'ms');
}));

test('새 은하 네 유형의 결정론적 텍스처, 품질별 입자 및 캐시 상한',()=>scenario(async p=>{
  const result=await p.evaluate(async()=>{
    const {galaxyArt,galaxyModel,galaxyDates,galaxyCacheUsage,GALAXY_QUALITY}=await import('./js/galaxy.js');
    const rendered=new Map();
    for(let month=1;month<=12;month++){
      const type=galaxyModel(2026,month).form;
      if(!rendered.has(type)){
        const art=galaxyArt(2026,month,'medium');
        rendered.set(type,art.toDataURL());
      }
    }
    const art=galaxyArt(2026,1,'low');
    const sameInstance=art===galaxyArt(2026,1,'low');
    const initial=art.toDataURL();
    const positions=JSON.stringify(galaxyDates(2026,1));
    for(let month=1;month<=36;month++)galaxyArt(2030+Math.floor(month/12),month%12+1,'high');
    return {
      forms:rendered.size,distinct:new Set(rendered.values()).size, sameInstance,
      retained:galaxyCacheUsage().bytes,
      stable:initial===galaxyArt(2026,1,'low').toDataURL()&&positions===JSON.stringify(galaxyDates(2026,1)),
      sizes:['low','medium','high'].map(key=>galaxyArt(2026,1,key).width),
      backgroundDiff:initial!==galaxyArt(2026,1,'low',{backgroundStars:false,nebula:false}).toDataURL(),
      qualities:Object.keys(GALAXY_QUALITY)
    };
  });
  assert.equal(result.forms,4);
  assert.equal(result.distinct,4);
  assert.ok(result.sameInstance&&result.stable&&result.backgroundDiff);
  assert.deepEqual(result.qualities,['mini','low','medium','high']);
  assert.ok(result.sizes[0]<result.sizes[1]&&result.sizes[1]<result.sizes[2]);
  assert.ok(result.retained<=12*1024*1024);
}));
test('테마 미리보기와 위젯 드래그·이동 버튼, 재실행 및 라이트 토큰',()=>scenario(async p=>{
  await tab(p,'settings');
  await p.locator('[data-preset=garden]').click();
  assert.equal(await p.locator('html').getAttribute('data-preset'),'garden');
  const moon=p.locator('.home-layout-list [data-home-key=moon] .widget-handle');
  const destination=p.locator('.home-layout-list [data-home-key=countdown]');
  await moon.scrollIntoViewIfNeeded();
  const a=await moon.boundingBox(),b=await destination.boundingBox();
  await p.mouse.move(a.x+a.width/2,a.y+a.height/2);
  await p.mouse.down();
  await p.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:6});
  await p.mouse.up();
  const rows=p.locator('.home-layout-list li');
  assert.equal(await rows.first().getAttribute('data-home-key'),'countdown');
  await btn(p,'추억의 별 위로').click();
  await tab(p,'calendar');
  await p.reload();
  assert.equal(await p.locator('html').getAttribute('data-preset'),'garden');
  await tab(p,'settings');
  assert.deepEqual(await rows.evaluateAll(nodes=>nodes.slice(0,3).map(node=>node.dataset.homeKey)),['countdown','memory','moon']);
  await p.locator('#theme').selectOption('light');
  assert.equal(await p.locator('html').getAttribute('data-theme'),'light');
  await btn(p,'기본 위젯 순서 복원').click();
  assert.equal(await rows.first().getAttribute('data-home-key'),'moon');
}));
test('빠른 작성, 집중 모드, 작은 화면과 자동 저장',()=>scenario(async p=>{
  await btn(p,'오늘의 별을 기록하기').click();
  await btn(p,'집중 작성').click();
  assert.equal(await p.locator('.tabs').isVisible(),false);
  await p.setViewportSize({width:320,height:430});
  await p.locator('#entry-content').fill('집중해서 남긴 가상 일기 🌙');
  await status(p,/저장 완료/);
  assert.equal(await btn(p,'집중 작성 종료').isVisible(),true);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await btn(p,'집중 작성 종료').click();
  assert.equal(await p.locator('.tabs').isVisible(),true);
  await p.goBack();
  await skyCount(p,1);
  await p.reload();
  await btn(p,'오늘의 별을 기록하기').click();
  assert.equal(await p.locator('#entry-content').inputValue(),'집중해서 남긴 가상 일기 🌙');
}));
test('별 미리보기 하단 시트와 브라우저 뒤로 가기, 확대 수준',()=>scenario(async p=>{
  await openGalaxy(p);
  await btn(p,'확대').click();
  await p.locator('output.galaxy-zoom').getByText('135%').waitFor();
  await datePicker(p).selectOption({index:1});
  const sheet=p.locator('.star-sheet');
  await sheet.waitFor();
  assert.equal(await sheet.evaluate(node=>getComputedStyle(node).position),'fixed');
  await p.goBack();
  await sheet.waitFor({state:'detached'});
  await p.locator('.interactive').waitFor();
  await p.goBack();
  await p.locator('.home-galaxy').waitFor();
}));

test('v0.7 월별 천체 기준·진행 각도·밀도·연결과 기존 별 좌표',()=>scenario(async p=>{
  const rows=await p.evaluate(async()=>{
    const {monthObjects,celestialLayout,progressPoint}=await import('./js/celestial.js');
    const {DEFAULT_PREFS}=await import('./js/utils.js');
    const {galaxyDates}=await import('./js/galaxy.js');
    const goal={id:'goal',featured:true,mode:'countdown',repeat:'none',startDate:'2026-11-20',targetDate:'2027-01-20'};
    const data={countdowns:[goal,...[1,2,3,4].map(i=>({...goal,id:'extra'+i,featured:false}))],
      wishes:[{id:'wish',status:'active',date:'2026-11-10',targetDate:'2027-01-05',countdownId:'goal'},
        {id:'finished',status:'achieved',date:'2026-12-01',achievedDate:'2026-12-10'}]};
    const prefs=DEFAULT_PREFS;
    const before=JSON.stringify(galaxyDates(2026,12));
    const current=monthObjects(data,prefs,2026,12,'2026-12-15');
    const past=monthObjects(data,prefs,2026,11,'2026-12-15');
    const future=monthObjects(data,prefs,2027,1,'2026-12-15');
    const completed=monthObjects(data,{...prefs,celestialHidden:[]},2026,12,'2026-12-15');
    const placed=celestialLayout(current);
    return {counts:[current.planets.length,current.wishes.length,past.wishes.length,future.wishes.length,completed.wishes.length],
      forecast:future.planets.every(row=>row.forecast),axes:[0,25,50,75,100].map(value=>progressPoint(value).map(Math.round)),
      related:placed.find(row=>row.id==='wish').related.id,visible:placed.length,stable:before===JSON.stringify(galaxyDates(2026,12))};
  });
  assert.deepEqual(rows.counts,[5,1,1,1,2]);
  assert.deepEqual(rows.axes,[[50,20],[80,50],[50,80],[20,50],[50,20]]);
  assert.equal(rows.related,'goal');
  assert.equal(rows.visible,4);
  assert.ok(rows.forecast&&rows.stable);
}));
test('v0.7 휴지통 충돌 교체·복원과 수정 이력 보존·만료',()=>scenario(async p=>{
  await note(p,'처음 본문');
  await btn(p,'돌아가기').click();
  await editing(p,'처음 본문');
  await p.locator('#entry-content').fill('수정 본문');
  await status(p,/저장 완료/);
  await btn(p,'수정 이력').click();
  await p.locator('dialog details summary').first().click();
  await p.locator('dialog').getByText('처음 본문',{exact:true}).waitFor();
  await dialogAction(p,'닫기');
  await btn(p,'일기 삭제').click();
  await dialogAction(p,'삭제');
  await note(p,'같은 날 새 일기');
  await btn(p,'돌아가기').click();
  await tab(p,'settings');
  await btn(p,'휴지통').click();
  await dialogAction(p,'복원');
  await p.getByLabel('충돌 처리').selectOption('replace');
  await dialogAction(p,'복원');
  await p.waitForFunction(async()=>{
    const {openDiary,readAll}=await import('./js/database.js');
    const db=await openDiary();const data=await readAll(db);db.close();
    return data.entries[0]?.content==='수정 본문'&&data.trash[0]?.entry.content==='같은 날 새 일기';
  });
  const result=await p.evaluate(async()=>{
    const {openDiary,readAll,deleteEntry,cleanTrash}=await import('./js/database.js');
    const db=await openDiary(),{entries,diaryRevisions}=await readAll(db);
    await deleteEntry(db,entries[0],Date.now()-31*86400000);
    await cleanTrash(db);
    const data=await readAll(db);db.close();
    return {prior:diaryRevisions[0]?.versions[0]?.content,after:data.diaryRevisions.length,trash:data.trash.length};
  });
  assert.deepEqual(result,{prior:'처음 본문',after:0,trash:1});
}));
test('v0.7 SHA-256 검증과 선택적 백업은 기존 데이터에 병합만 허용',()=>scenario(async p=>{
  await note(p,'보호되는 한글 본문');
  await btn(p,'돌아가기').click();
  await tab(p,'settings');
  const file=JSON.parse((await downloadFile(p,'전체 JSON 백업')).content);
  assert.equal(file.formatVersion,4);
  assert.match(file.integrity.digest,/^[a-f0-9]{64}$/);
  file.entries[0].content='손상';
  await restore(p,JSON.stringify(file));
  await p.getByRole('alert').getByText(/체크섬이 일치하지 않아요/).waitFor();
  await btn(p,'선택적 백업').click();
  const [partial]=await Promise.all([p.waitForEvent('download'),dialogAction(p,'선택한 데이터 백업')]);
  const raw=await fs.readFile(await partial.path(),'utf8');
  assert.equal(JSON.parse(raw).scope,'partial');
  await restore(p,raw);
  await p.locator('dialog').getByText(/SHA-256 일치/).waitFor();
  assert.deepEqual(await p.getByLabel('복원 방식').locator('option').allTextContents(),['기존 데이터와 병합']);
  await dialogAction(p,'복원');
  await p.getByText('백업을 복원했어요.').waitFor();
}));
test('v0.7 오프라인 한국어 일기책 미리보기·인쇄와 저장소 안내',()=>scenario(async(p,context)=>{
  await note(p,'한글 줄바꿈\n긴 일기 '.repeat(260));
  await btn(p,'돌아가기').click();
  await ready(p);
  await context.setOffline(true);
  await tab(p,'settings');
  await btn(p,'PDF 일기책 만들기').click();
  await dialogAction(p,'일기책 미리보기');
  await p.locator('.book-cover h1').getByText('별의 기록 일기책').waitFor();
  assert.match(await p.locator('.book-body').innerText(),/한글 줄바꿈/);
  await p.evaluate(()=>window.print=()=>{window.bookPrinted=true;});
  await btn(p,'시스템 인쇄 · PDF 저장').click();
  assert.ok(await p.evaluate(()=>window.bookPrinted));
  await p.emulateMedia({media:'print'});
  const pdf=await p.pdf({preferCSSPageSize:true,printBackground:true});
  if(process.env.DIARY_PDF_PATH)await fs.writeFile(process.env.DIARY_PDF_PATH,pdf);
  assert.match(pdf.toString('latin1'),/%PDF/);
  assert.ok((pdf.toString('latin1').match(/\/Type \/Page\b/g)||[]).length>=3);
  await p.emulateMedia({media:'screen'});
  await dialogAction(p,'닫기');
  await btn(p,'저장소 관리').click();
  await p.locator('dialog').getByText(/브라우저 사용량/).waitFor();
  await btn(p,'만료 항목·그래픽 정리').click();
  await p.getByText('만료 휴지통과 재생성 가능한 은하 캐시를 정리했어요.').waitFor();
}));

test('v0.7 천체 레이어 미리보기·연결·상세 이동과 표시 설정',()=>scenario(async p=>{
  await p.clock.setFixedTime(new Date('2026-12-05T04:00:00Z'));
  await p.evaluate(async()=>{
    const {openDiary,readAll,replaceData}=await import('./js/database.js');
    const db=await openDiary(),data=await readAll(db);
    data.countdowns=[{id:'linked',title:'연결된 가상 목표',mode:'countdown',repeat:'none',startDate:'2026-12-01',targetDate:'2026-12-15',featured:true,planet:'gold'}];
    data.wishes=[{id:'cross',title:'연결된 가상 소원',date:'2026-12-02',targetDate:'2026-12-10',status:'active',countdownId:'linked'}];
    await replaceData(db,data);db.close();
  });
  await p.reload();
  await skyCount(p,0);
  await p.locator('.celestial-links path').waitFor();
  await btn(p,'행성 연결된 가상 목표').click();
  await p.locator('dialog').getByText('연결된 소원 · 연결된 가상 소원').waitFor();
  await dialogAction(p,'상세 보기');
  await p.getByRole('heading',{name:'연결된 가상 목표',exact:true}).waitFor();
  await p.goBack();
  await btn(p,'별똥별 연결된 가상 소원').click();
  await p.locator('dialog').getByText('연결된 D-day · 연결된 가상 목표').waitFor();
  await dialogAction(p,'닫기');
  await btn(p,'연간 우주').click();
  await p.locator('.year-celestial').first().waitFor();
  await tab(p,'settings');
  await p.locator('.celestial-filters summary').click();
  await p.getByLabel('D-day 행성',{exact:true}).uncheck();
  await tab(p,'calendar');
  await p.reload();
  await btn(p,'별똥별 연결된 가상 소원').waitFor();
  assert.equal(await btn(p,'행성 연결된 가상 목표').count(),0);
}));

test('v0.7 백업 알림 연기와 휴지통·이력·추억 제외의 체크섬 왕복',()=>scenario(async p=>{
  const result=await p.evaluate(async()=>{
    const {backupDue,stampBackup}=await import('./js/backup-center.js');
    const {openDiary,readAll,saveEntry,deleteEntry,setMemoryExclusion,replaceData,restoreTrash}=await import('./js/database.js');
    const {protectedBackup,readBackup}=await import('./js/backup-v4.js');
    const {DEFAULT_PREFS}=await import('./js/utils.js');
    const db=await openDiary(),today=Date.now();
    const stamp=new Date(today-3600000).toISOString(),later=new Date(today).toISOString();
    const first={id:'backup-archive',date:'2026-12-01',title:'가상 제목',content:'첫 문장',mood:null,categoryId:null,tags:[],createdAt:stamp,updatedAt:stamp};
    const second={...first,content:'다음 문장',updatedAt:later};
    await saveEntry(db,first,null,[]);
    await saveEntry(db,second,stamp,[],5);
    await setMemoryExclusion(db,first.id,true);
    await deleteEntry(db,second,today);
    const data=await readAll(db);
    const checked=await readBackup(JSON.stringify(await protectedBackup(data,DEFAULT_PREFS,[])));
    await replaceData(db,checked);
    await restoreTrash(db,first.id);
    const active=await readAll(db);db.close();
    stampBackup({first:today-31*86400000,lastFull:null,dismissed:null});
    const due=backupDue(DEFAULT_PREFS,today);
    stampBackup({dismissed:today});
    return {version:checked.formatVersion,count:checked.trash.length,entry:active.entries[0].content,initial:active.entries[0].createdAt===stamp,
      excluded:active.memoryExclusions[0].id,prior:active.diaryRevisions[0].versions[0].content,due,deferred:!backupDue(DEFAULT_PREFS,today+86400000)};
  });
  assert.deepEqual(result,{version:4,count:1,entry:'다음 문장',initial:true,excluded:'backup-archive',prior:'첫 문장',due:true,deferred:true});
}));

test('v1.0 강제 종료 후 저장 전 초안을 다시 열고 정상 저장',()=>scenario(async(p,context)=>{
  await btn(p,'오늘의 별을 기록하기').click();
  // Keep the ordinary IndexedDB debounce pending until the renderer exits.
  await p.evaluate(()=>{
    const schedule=window.setTimeout;
    window.setTimeout=(fn,time,...args)=>schedule(fn,time===700?60000:time,...args);
  });
  await p.locator('#entry-content').fill('가상 강제 종료 복구 본문 🌙');
  await p.locator('#entry-tag').fill('복구 태그');
  const cdp=await context.newCDPSession(p);
  const crashed=p.waitForEvent('crash');
  void cdp.send('Page.crash').catch(()=>{});
  await crashed;
  const reopened=await context.newPage();
  await reopened.goto(base);
  await reopened.getByRole('button',{name:/초안 복구/}).click();
  assert.equal(await reopened.locator('#entry-content').inputValue(),'가상 강제 종료 복구 본문 🌙');
  assert.equal(await reopened.locator('#entry-tag').inputValue(),'복구 태그');
  await btn(reopened,'저장').click();
  await reopened.locator('.calendar').waitFor();
  await reopened.reload();
  await reopened.getByText('가상 강제 종료 복구 본문 🌙',{exact:true}).first().waitFor();
  assert.equal(await reopened.getByRole('button',{name:/초안 복구/}).count(),0);
}));
test('v1.0 두 창에서 변경한 버전과 삭제된 구형 일기를 오래된 초안이 덮어쓰지 않음',()=>scenario(async(p,context)=>{
  const id='legacy-without-stamp';
  await p.evaluate(async id=>{
    const {openDiary,saveEntry}=await import('./js/database.js');
    const {localDate}=await import('./js/utils.js');
    const db=await openDiary();
    await saveEntry(db,{id,date:localDate(),title:'가상 구형 일기',content:'원본',mood:null,categoryId:null,tags:[],createdAt:null,updatedAt:null},null,[]);
    db.close();
  },id);
  await p.reload();
  const other=await context.newPage();
  await other.goto(base);
  await editing(p,'원본');
  await editing(other,'원본');
  await btn(other,'일기 삭제').click();
  await dialogAction(other,'삭제');
  await other.locator('.calendar').waitFor();
  await p.locator('#entry-content').fill('뒤늦은 가상 본문');
  await btn(p,'저장').click();
  await status(p,/저장 실패/);
  assert.equal(await p.locator('#entry-content').inputValue(),'뒤늦은 가상 본문');
  const snapshot=await orbitData(other);
  assert.equal(snapshot.entries.length,0);
  assert.equal(snapshot.trash[0].entry.content,'원본');
}));
test('v1.0 여덟 출시 계열 백업 구조, 취소·복원 경쟁과 악성 문자열의 로컬 처리',()=>scenario(async(p,context)=>{
  const traffic=[];
  context.on('request',request=>traffic.push({url:request.url(),method:request.method(),data:request.postData()}));
  const result=await p.evaluate(async()=>{
    const {openDiary,readAll,saveEntry,replaceData}=await import('./js/database.js');
    const {createBackup}=await import('./js/backup.js');
    const {protectedBackup,readBackup}=await import('./js/backup-v4.js');
    const {DEFAULT_PREFS,localDate}=await import('./js/utils.js');
    const db=await openDiary();
    const timestamp=new Date().toISOString();
    const entry={id:'local-only',date:localDate(),title:'보안 테스트',content:'<img src=https://example.com/synthetic-marker onerror=alert(1)>',mood:null,categoryId:null,tags:[],createdAt:timestamp,updatedAt:timestamp};
    const before=await readAll(db);
    const data={...before,entries:[entry]};
    const old=[['0.1.0',1],['0.2.0',1],['0.3.0',2],['0.4.0',2],['0.5.0',3],['0.6.0',3]];
    const formats=[];
    for(const [appVersion,formatVersion] of old){
      const source={...createBackup(data,DEFAULT_PREFS),appVersion,formatVersion};
      delete source.trash;delete source.diaryRevisions;
      if(formatVersion<3){delete source.memoryExclusions;delete source.memoryHistory;}
      if(formatVersion<2){delete source.countdowns;delete source.wishes;}
      formats.push((await readBackup(JSON.stringify(source))).formatVersion);
    }
    const previous=await fetch('./js/utils.js').then(r=>r.text());
    const current=await protectedBackup(data,DEFAULT_PREFS,[]);
    formats.push((await readBackup(JSON.stringify(current))).formatVersion);
    await saveEntry(db,entry,null,[]);
    let rejected=false;
    try{await replaceData(db,before,before);}catch{rejected=true;}
    const after=await readAll(db);db.close();
    return {formats,rejected,retained:after.entries[0].id,appVersion:current.appVersion,raw:JSON.stringify(current),source:previous.includes('1.1.0')};
  });
  assert.deepEqual(result.formats,[1,1,2,2,3,3,4]);
  assert.ok(result.rejected&&result.source);
  assert.equal(result.appVersion,'1.1.0');
  assert.equal(result.retained,'local-only');
  await tab(p,'settings');
  await restore(p,result.raw);
  await p.locator('dialog').getByText(/SHA-256 일치/).waitFor();
  await dialogAction(p,'취소');
  await p.reload();
  await p.getByText(/synthetic-marker/).first().waitFor();
  assert.equal(await p.locator('img[src*="synthetic-marker"]').count(),0);
  assert.ok(traffic.every(row=>row.url.startsWith(base)&&row.method==='GET'&&!row.data&&!row.url.includes('synthetic-marker')));
}));

async function livingFixture(p){
  await p.clock.setFixedTime(new Date('2026-12-05T04:00:00Z'));
  await p.evaluate(async()=>{
    const {openDiary,readAll,replaceData}=await import('./js/database.js');
    const db=await openDiary(),data=await readAll(db);
    const time='2026-12-01T02:00:00Z';
    data.entries=[{id:'living-entry',date:'2026-12-05',title:'가상 별',content:'테스트 기록',mood:'full',categoryId:null,tags:[],createdAt:time,updatedAt:time}];
    data.countdowns=[{id:'living-goal',title:'가상 행성',mode:'countdown',repeat:'none',startDate:'2026-12-01',targetDate:'2026-12-21',
      featured:true,planet:'gold',memo:'',order:0,createdAt:time,updatedAt:time,completedAt:null,completedDate:null}];
    data.wishes=['가상 별똥별','두 번째 소원','완료된 가상 소원'].map((title,i)=>({id:'living-wish-'+i,title,date:'2026-12-01',
      status:i===2?'achieved':'active',achievedDate:i===2?'2026-12-04':null,targetDate:'2026-12-25',countdownId:'living-goal',content:'',reflection:'',createdAt:time,updatedAt:time}));
    await replaceData(db,data);db.close();
  });
  await p.reload();
  await p.locator('.galaxy-static').waitFor();
}
test('v1.1 행성 이동·터치·일시 정지, 고정 진행률, 정적 Canvas 및 반짝임',()=>scenario(async(p,context)=>{
  await context.addInitScript(()=>{
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(...args){
      if(this.canvas.classList.contains('galaxy-static'))window.staticPaints=(window.staticPaints||0)+1;
      return draw.apply(this,args);
    };
  });
  await livingFixture(p);
  const layer=p.locator('.celestial-layer');
  await p.waitForFunction(()=>document.querySelector('.celestial-layer')?.dataset.motionRunning==='true');
  assert.equal(await layer.getAttribute('data-motion-mode'),'living');
  const planet=btn(p,'행성 가상 행성');
  const start=await planet.evaluate(e=>e.style.translate);
  const initial=await p.evaluate(()=>window.staticPaints);
  await p.waitForFunction(()=>document.querySelector('.orbit-track'));
  await p.waitForFunction(start=>document.querySelector('.celestial-object.planet').style.translate!==start,start);
  await planet.click({force:true});
  await p.locator('dialog').getByText('D-16 · 20%',{exact:true}).waitFor();
  await p.waitForFunction(()=>document.querySelector('.celestial-layer').dataset.motionRunning==='false');
  const paused=await planet.evaluate(e=>e.style.translate);
  await p.waitForTimeout(120);
  assert.equal(await planet.evaluate(e=>e.style.translate),paused);
  assert.equal(await p.evaluate(()=>window.staticPaints),initial);
  assert.equal(await p.locator('.galaxy-sparkles i').count(),1);
  assert.equal(await p.locator('.galaxy-sparkles i').getAttribute('data-date'),'2026-12-05');
  await dialogAction(p,'닫기');
  await p.waitForFunction(paused=>document.querySelector('.celestial-object.planet').style.translate!==paused,paused);
  await p.evaluate(()=>scrollTo(0,document.body.scrollHeight));
  await p.waitForFunction(()=>document.querySelector('.celestial-layer').dataset.motionRunning==='false');
  await p.evaluate(()=>scrollTo(0,0));
  await p.waitForFunction(()=>document.querySelector('.celestial-layer').dataset.motionRunning==='true');
  await p.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.equal(await layer.getAttribute('data-motion-running'),'false');
  await p.evaluate(()=>{
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await p.waitForFunction(()=>document.querySelector('.celestial-layer').dataset.motionRunning==='true');
  await openGalaxy(p);
  const scene=p.locator('.celestial-stage > .celestial-layer');
  await btn(p,'확대').click();
  await p.waitForFunction(()=>document.querySelector('.celestial-stage > .celestial-layer')?.style.transform.includes('scale(1.35)'));
  assert.equal(await scene.count(),1);
  await tab(p,'records');
  assert.equal(await layer.count(),0);
  await tab(p,'calendar');
  assert.equal(await layer.count(),1);
}));
test('v1.1 가상 시간으로 별똥별 이동·중복 방지·터치와 생동 모드',()=>scenario(async p=>{
  await livingFixture(p);
  await tab(p,'settings');
  await p.locator('#universeMotion').selectOption('vivid');
  await tab(p,'calendar');
  await p.clock.install({time:new Date('2026-12-05T04:00:00Z')});
  await p.clock.runFor(15500);
  const layer=p.locator('.celestial-layer');
  assert.equal(await layer.getAttribute('data-motion-mode'),'vivid');
  assert.equal(await layer.locator('.wish').count(),2);
  // Run frames until exactly one or two of the existing buttons enter flight.
  for(let i=0;i<38&&!(await layer.locator('.in-flight').count());i++)await p.clock.runFor(350);
  assert.ok([1,2].includes(await layer.locator('.in-flight').count()));
  assert.equal(await layer.locator('.wish[data-object-id="living-wish-0"]').count(),1);
  const flying=layer.locator('.in-flight').first();
  await flying.evaluate(node=>node.click());
  await p.locator('dialog').getByText('연결된 D-day · 가상 행성').waitFor();
  assert.equal(await layer.getAttribute('data-motion-running'),'false');
  await p.locator('dialog').getByRole('button',{name:'닫기',exact:true}).evaluate(node=>node.click());
}));
test('v1.1 정적·절전·시스템 모션 감소, 모드 백업 및 오프라인 유지',()=>scenario(async(p,context)=>{
  await livingFixture(p);
  await tab(p,'settings');
  await p.locator('#universeMotion').selectOption('static');
  await tab(p,'calendar');
  assert.equal(await p.locator('.celestial-layer').getAttribute('data-motion-running'),'false');
  await tab(p,'settings');
  await p.locator('#universeMotion').selectOption('eco');
  const backup=await downloadFile(p,'전체 JSON 백업');
  assert.equal(JSON.parse(backup.content).settings.universeMotion,'eco');
  await p.locator('#universeMotion').selectOption('static');
  await restore(p,backup.content);
  await dialogAction(p,'복원');
  await p.getByText('백업을 복원했어요.').waitFor();
  await tab(p,'calendar');
  await p.waitForFunction(()=>document.querySelector('.galaxy-sparkles').dataset.twinkle==='off');
  assert.equal(await p.locator('.celestial-layer').getAttribute('data-motion-mode'),'eco');
  await p.emulateMedia({reducedMotion:'reduce'});
  await p.waitForFunction(()=>document.querySelector('.celestial-layer').dataset.motionRunning==='false');
  await p.emulateMedia({reducedMotion:'no-preference'});
  await ready(p);await context.setOffline(true);await p.reload();
  await p.waitForFunction(()=>document.querySelector('.celestial-layer').dataset.motionRunning==='true');
  await tab(p,'settings');
  await p.locator('#galaxyMotion').selectOption('off');
  await tab(p,'calendar');
  assert.equal(await p.locator('.celestial-layer').getAttribute('data-motion-mode'),'static');
}));
test('v1.1 오프라인 수동 저장 최신 입력·중복 방지와 기록 화면 및 뒤로 가기',()=>scenario(async(p,context)=>{
  await ready(p);await context.setOffline(true);
  await tab(p,'records');
  await btn(p,'일기 쓰기').click();
  const content=p.locator('#entry-content');
  await content.fill('첫 자동 저장');
  await status(p,/저장 완료/);
  assert.equal(await content.inputValue(),'첫 자동 저장');
  await content.fill('마지막 수동 저장');
  await p.locator('#entry-tag').fill('막 입력한 태그');
  await btn(p,'저장').evaluate(button=>{button.click();button.click();});
  await p.locator('.records-view .card').waitFor();
  assert.equal(await content.count(),0);
  const [entry]=await databaseEntries(p);
  assert.equal(entry.content,'마지막 수동 저장');
  assert.deepEqual(entry.tags,['막 입력한 태그']);
  await p.goBack();
  await p.locator('.calendar').waitFor();
  assert.equal(await content.count(),0);
}));
