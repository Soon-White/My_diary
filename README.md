# 별의 기록 · Star Diary

별의 기록 v1.1.0은 오늘의 이야기를 밤하늘에 별 하나처럼 남기는 한국어 모바일 일기입니다. HTML, CSS, JavaScript 정적 파일로 실행되며 앱 사용에 계정이나 빌드 도구가 필요하지 않습니다.

[공식 앱](https://soon-white.github.io/My_diary/) · [사용자 안내서](docs/user-guide.md) · [개인정보 안내](docs/privacy.md) · [변경 이력](CHANGELOG.md)

## Android에서 열기

1. Android Chrome에서 [별의 기록](https://soon-white.github.io/My_diary/)을 온라인으로 엽니다.
2. Chrome의 **⋮ → 앱 설치** 또는 **홈 화면에 추가**를 선택합니다. 설치 버튼을 지원하는 환경에서는 앱의 **설정 → 앱 설치**도 사용할 수 있습니다.
3. 설치 후 홈 화면에서 앱을 엽니다. 첫 접속에서 오프라인 파일 저장이 완료되면 비행기 모드에서도 실행할 수 있습니다.

## 일기와 백업

- **홈**에서 월별 은하와 연간 우주를 탐색하세요. 행성의 공전, 소원의 별똥별 이동과 기록 별의 반짝임은 **설정 → 우주 애니메이션**에서 바꿀 수 있습니다.
- **달력**에서 날짜를 골라 일기를 씁니다. 자동 저장 중에는 작성 화면이 유지되며, **저장**이 성공하면 이전 화면으로 돌아갑니다.
- **기록**에서 지난 일기를 정렬하거나 걸러 볼 수 있습니다. 기록 탭의 **검색**은 제목, 본문, 태그, 카테고리를 검색합니다.
- **궤도**에서 D-day와 별똥별 소원을 기록하고 서로 연결할 수 있습니다.
- **관측**에서 기록률, 연속 기록, 히트맵과 작성 습관을 확인할 수 있습니다.
- **회고**에서 추억의 별, 월간·연간 슬라이드와 PNG 저장을 이용할 수 있습니다.
- 상단 톱니바퀴의 **설정**에서 화면과 카테고리를 바꾸거나, JSON 백업을 내려받고 파일에서 복원할 수 있습니다. 전체 또는 개별 일기를 UTF-8 TXT로 내보낼 수 있습니다.
- 일기는 현재 브라우저의 IndexedDB에 저장됩니다. 브라우저 데이터 삭제, 기기 변경, 주소 변경 전에는 JSON 백업을 보관하세요. 백업 파일에는 일기 원문이 들어 있습니다. 앱에는 암호화나 비밀번호 잠금 기능이 없습니다.

## 배포와 테스트

GitHub Pages에서 **Settings → Pages → Deploy from a branch → main → / (root)** 를 선택하고 저장합니다. 별도의 앱 빌드가 필요하지 않습니다. 개발 중에는 HTTP 서버에서 열면 서비스 워커를 포함해 점검할 수 있습니다.

자동화 테스트에는 Node.js 22 이상과 Playwright, Chromium이 필요합니다. 예를 들어 저장소 밖에서 Playwright를 설치한 뒤 저장소에서 아래처럼 실행할 수 있습니다.

```sh
NODE_PATH=/path/to/node_modules CHROMIUM_PATH=/usr/bin/chromium node --test tests/browser.cjs
```

Playwright가 관리하는 Chromium을 설치했다면 `CHROMIUM_PATH`를 생략할 수 있습니다. 테스트 서버는 임의의 로컬 포트에서 앱을 `/My_diary/`에 제공하며 임시 브라우저 컨텍스트와 가상의 일기를 사용합니다.

## 프로젝트 구성

- `index.html`, `css/`, `assets/`에 화면 구조, 스타일, 아이콘을 보관합니다.
- `js/`에는 바닐라 JavaScript로 작성한 일기·IndexedDB·백업·은하 모듈이 있습니다.
- `manifest.webmanifest`와 `sw.js`로 앱 설치와 오프라인 캐시를 관리합니다.
- `tests/`와 `docs/`에는 브라우저 테스트와 안내서·구현 보고서를 보관합니다.

## 화면과 제한 사항

[홈 은하](docs/screenshots-v100/home.png) · [연간 우주](docs/screenshots-v100/annual.png) · [관측소](docs/screenshots-v100/observatory.png) · [일기책](docs/screenshots-v100/book-cover.png)

앱은 브라우저 프로필별로 기록을 저장하며 기기 간 동기화와 자동 파일 백업을 지원하지 않습니다. PDF는 시스템 인쇄를 사용하므로 Android 브라우저와 기기에 따라 PDF 저장 메뉴가 달라질 수 있습니다. 설치형 앱은 **저장 후 업데이트**가 표시되면 거기서 갱신할 수 있습니다. [v1.1.0 구현 보고서](docs/implementation-v110.md)
