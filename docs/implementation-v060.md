# 별의 기록 v0.6.0 · 우주의 재설계

## 변경 전 진단과 디자인 방향

v0.5.0의 배포 커밋 `5df4177`을 별도 디렉터리에서 실행해 같은 가상 일기·D-day·소원으로 주요 화면을 촬영했다. 홈은 비슷한 테두리의 카드가 겹쳐 가장 중요한 은하가 작게 보였고, 오늘 일기 작성은 달력 아래에 있었다. 탐색 화면의 날짜 미리보기는 시야 밖에 놓일 수 있었고 작성 화면은 본문과 부가 항목의 우선순위가 비슷했다.

v0.6.0은 심우주에서 보조 배경, 패널, 입력 영역으로 이어지는 표면 계층을 사용한다. 색상, 모서리, 여백, 글자 크기, 그림자, 전환 시간은 CSS 변수에 모았다. 달빛 색상은 기록 수치와 주요 행동에 주로 쓰고, 정적 별자리 SVG와 배경 그라데이션은 글 영역과 분리했다. 하단 탭은 아이콘, 텍스트와 선택 점을 함께 표시하고 44px 이상의 버튼 높이와 안전 영역을 확보한다. 하단 바 반투명 효과에는 단색 대체 스타일이 있다.

## 은하와 날짜별 별

네 은하 유형은 연·월 시드로 정해진다. 일반 나선은 서로 다른 밀도와 폭의 로그 나선팔을, 막대나선은 비대칭 중심 막대를, 경사진 은하는 납작한 원반과 길게 이어진 먼지 띠를, 고리형은 조밀한 바깥 고리와 안쪽의 따뜻한 핵을 사용한다.

| 렌더링 순서 | 구현 |
| --- | --- |
| 심우주 배경과 먼 배경 별 | 테마 배경에 광원을 두고 작은 별과 희미한 십자광을 배치 |
| 넓은 성운과 외곽 별무리 | 세 크기의 결정론적 노이즈와 외곽 감쇠를 합성해 덩어리와 밀도 차이 표현 |
| 나선팔 또는 원반·고리 | 로그 나선 위상, 위치별 너비, 밝기 차이를 계산하고 개별 입자 층 합성 |
| 먼지 띠 | 구조 방향 및 중심면을 따라 빛의 일부를 감쇠 |
| 중심부 | 밝은 핵, 비대칭 황금빛 팽대부, 조밀한 따뜻한 입자 합성 |
| 날짜별 별과 상호작용 | 원래 좌표와 기분 색상을 재사용하고 기록된 별에 밝은 윤곽, 선택과 오늘에 고리 표시 |

정적 레이어는 Canvas에 한 번 합성한다. 성운 작업 표면에 OffscreenCanvas를 사용할 수 있다. 최근 쓴 질감부터 재사용하고 추정 RGBA 크기를 12MiB로 제한한다. 낮음·보통·높음은 각각 은하 입자 시도 수 820·2,180·5,750개와 108·165·244개의 배경 별을 사용한다. 밀도 샘플링 결과에 따라 실제 그리는 장식 입자 수는 줄어들 수 있다. 연간 축소판은 390개 입자 프로필을 사용한다. 확대·이동은 캐시된 정적 레이어와 날짜별 별만 다시 합성한다. DPR 상한은 보통 이하 1.5, 높음 2다. 화면 밖이나 페이지가 숨겨졌을 때 예약된 프레임을 취소한다. 실제 기록 별의 좌표, 기분 색상과 달력 날짜 연결은 품질과 무관하다.

## 화면별 UX

- **홈** · 앱 부제, 설정과 연간 우주 바로가기, 테두리 없는 월별 은하를 배치했다. 세로 화면에서 은하 높이는 260~360 CSS px이며 가로 화면에서는 245px로 줄인다. 월별·누적 기록을 바로 아래에 두고, 오늘 일기를 바로 열 수 있게 했다.
- **은하 탐색과 연간 우주** · 확대 배율을 표시하고 카메라 이동 범위를 제한했다. 날짜를 터치하거나 목록에서 고르면 아래 시트를 열고, 확대된 상태에서는 선택한 별을 화면 가운데 쪽으로 옮긴다. 드래그·두 손가락 핀치·기본 시점·오늘 이동과 브라우저 뒤로 가기를 유지했다. 연간 화면은 월별 카드에서 은하 색과 형태, 기록 유무를 구분한다.
- **일기와 기록** · 날짜, 제목, 본문, 자동 저장 상태를 각각 구분했다. 카테고리·태그와 작성 정보는 접을 수 있다. 집중 작성 모드에서는 제목, 본문, 저장 상태가 남고 하단 탭과 장식이 숨겨진다. 읽기 화면은 기분별 별, 달의 위상, 작성·수정 시각을 보여준다. 기록은 간결한 목록과 미리보기 카드 보기로 전환할 수 있다.
- **궤도와 소원** · 행성 표면과 궤도선을 다시 그렸고, 달성한 소원은 금빛으로 구분한다. 진행률 계산과 저장 성공 뒤의 달성 연출 조건을 유지했다.
- **관측·추억·회고** · 통계의 수치, 색상, 범례를 정돈했다. 추억의 날짜와 경과 시간에 위계를 부여하고 회고의 페이지별 색과 장식을 구분했다. PNG 내보내기는 새 은하 그림을 사용하며 개인정보 선택을 그대로 적용한다.

## 테마와 홈 사용자 설정

심우주, 보랏빛 성운, 푸른 은하, 황금빛 우주, 달빛 정원 프리셋을 미리보기에서 고를 수 있다. 라이트와 시스템 모드도 지원한다. 보조 위젯 표시 설정을 유지하고 오늘의 달 표시 여부를 추가했다. 달력과 선택 날짜 미리보기를 포함한 홈 영역 순서는 드래그, 위·아래 버튼, 방향키로 바꿀 수 있다. 홈 위젯 순서만 복원하거나 확인을 거쳐 화면 설정 전체를 복원할 수 있다. 발광 강도, 배경 별, 성운, 렌더링 품질, 화면 전환, 본문 크기와 줄 간격, 기록 목록 모드, 작성 버튼의 화면 내·플로팅·숨김을 설정할 수 있다. 모션 끄기 및 시스템의 움직임 감소를 존중한다.

## 호환성과 파일

IndexedDB 이름과 저장소, DB 버전 3, 백업 형식 3을 유지했다. 신규 환경설정은 기존 형식에 선택 항목으로 추가했으며 누락된 키에 기본값을 적용한다. 기존 일기와 작성·수정 시각, 카테고리, 태그, D-day, 소원, 추억 추천 제외 정보를 이전하거나 재작성할 필요가 없다. 기존 JSON 복원, TXT·PNG 내보내기, 오프라인 기능을 유지했다.

- `js/galaxy.js`, `js/universe.js` — 은하 레이어, 캐시, 카메라·시트
- `js/cosmic-controls.js`, `js/settings.js`, `js/utils.js` — 프리셋과 위젯 설정 및 검증
- `js/app.js`, `js/calendar.js`, `js/editor.js`, `js/records.js`, `js/orbit-art.js` — 화면 및 내비게이션 개선
- `css/cosmic.css`, `assets/deep-field.svg`, `index.html` — 공통 디자인과 로컬 배경
- `sw.js`, `README.md`, `tests/browser.cjs`, `docs/screenshots-v060/` — 업데이트와 검증 자료

## 변경 전후 화면

동일한 가상 데이터와 화면 크기로 비교했다. 세로 412px 기준에서 홈 제목을 한 줄로 표시하고, 네 은하 유형 및 선택 시트의 별을 배경과 구분해 확인했다. 가로·태블릿 레이아웃과 밝은 테마도 확인했다.

| 화면 | v0.5.0 | v0.6.0 |
| --- | --- | --- |
| 홈 | [이전](screenshots-v060/before/home.png) | [재설계](screenshots-v060/after/home.png) |
| 일반·막대나선 | [일반](screenshots-v060/before/spiral.png) · [막대](screenshots-v060/before/barred.png) | [일반](screenshots-v060/after/spiral.png) · [막대](screenshots-v060/after/barred.png) |
| 경사진 원반·고리 | [원반](screenshots-v060/before/tilted.png) · [고리](screenshots-v060/before/ring.png) | [원반](screenshots-v060/after/tilted.png) · [고리](screenshots-v060/after/ring.png) |
| 은하 탐색·별 선택·연간 우주 | [탐색](screenshots-v060/before/galaxy.png) · [별](screenshots-v060/before/selected-star.png) · [연간](screenshots-v060/before/annual.png) | [탐색](screenshots-v060/after/galaxy.png) · [하단 시트](screenshots-v060/after/selected-star.png) · [연간](screenshots-v060/after/annual.png) |
| 일기·목록 | [작성](screenshots-v060/before/editor.png) · [읽기](screenshots-v060/before/reader.png) · [기록](screenshots-v060/before/records.png) · [검색](screenshots-v060/before/search.png) | [작성](screenshots-v060/after/editor.png) · [집중](screenshots-v060/after/focus.png) · [읽기](screenshots-v060/after/reader.png) · [기록](screenshots-v060/after/records.png) · [검색](screenshots-v060/after/search.png) |
| 궤도·소원·관측 | [궤도](screenshots-v060/before/orbit.png) · [소원](screenshots-v060/before/wishes.png) · [관측](screenshots-v060/before/observatory.png) | [궤도](screenshots-v060/after/orbit.png) · [소원](screenshots-v060/after/wishes.png) · [관측](screenshots-v060/after/observatory.png) |
| 추억·회고 | [추억](screenshots-v060/before/memory.png) · [월간](screenshots-v060/before/recap-month.png) · [연간](screenshots-v060/before/recap-year.png) · [PNG](screenshots-v060/before/poster.png) | [추억](screenshots-v060/after/memory.png) · [월간](screenshots-v060/after/recap-month.png) · [연간](screenshots-v060/after/recap-year.png) · [PNG](screenshots-v060/after/poster.png) |
| 설정·화면 크기 | [설정](screenshots-v060/before/settings.png) · [라이트](screenshots-v060/before/light.png) · [가로](screenshots-v060/before/landscape.png) · [태블릿](screenshots-v060/before/tablet.png) | [설정](screenshots-v060/after/settings.png) · [테마](screenshots-v060/after/theme.png) · [홈 구성](screenshots-v060/after/home-custom.png) · [라이트](screenshots-v060/after/light.png) · [가로](screenshots-v060/after/landscape.png) · [태블릿](screenshots-v060/after/tablet.png) |

## 검증과 성능

테스트는 Playwright와 헤드리스 Chromium에서 실행했다. v0.5.0 릴리스 파일로 시작한 별도 PWA 테스트에서 서비스 워커를 v0.6.0으로 교체하고, 업데이트 직전 본문이 저장된 뒤 오프라인으로 다시 실행되는 것과 DB 버전 3 유지를 확인했다.


기존 75개와 이번 버전에 추가한 4개에서 **79개 시나리오의 통과를 확인**했다. 전체 실행에서는 78개가 통과했다. 오프라인 PNG 검증 한 건은 초기 서비스 워커가 페이지 제어권을 가져오기 전에 픽스처가 페이지를 다시 불러오면서 시간 초과가 나서, 제어권을 먼저 확인하도록 테스트를 수정한 뒤 해당 시나리오를 재실행해 통과했다. 신규 검증은 네 유형의 결정론적 재렌더링과 캐시 상한, 테마·위젯 순서 저장, 집중 작성과 자동 저장, 별 미리보기 시트·확대·뒤로 가기를 포함한다. 가상 일기 5,000개에서 관측소 최초 집계는 1135ms, 캐시 재사용은 119ms, 현재 연도 회고 진입과 통계 표시는 630ms였다.

| 측정 항목 | Chromium 로컬 실행 |
| --- | --- |
| 홈 첫 탐색부터 은하 Canvas 합성 감지 | 897.3ms, 1회 |
| 월 이동부터 새 Canvas 합성 감지 | 중앙값 67.7ms, 8회 |
| 낮음 생성 / 캐시 반환 | 중앙값 20.0 / 0.0ms, 12회 |
| 보통 생성 / 캐시 반환 | 중앙값 36.0 / 0.0ms, 12회 |
| 높음 생성 / 캐시 반환 | 중앙값 60.4 / 0.0ms, 12회 |
| 확대 프레임 간격 중앙값 / 최대 | 16.7 / 16.8ms, 16개 |
| 이동 프레임 간격 중앙값 / 최대 | 16.7 / 16.7ms, 15개 |
| 세 품질로 36개 장면 생성 후 정적 캐시 | 6개, 12,441,600바이트 |

412×915 CSS px와 DPR 2로 측정했다. 페이지 탐색과 자동화 호출 비용은 홈·월 이동 수치에 포함된다. 캐시 반환 수치는 GPU 합성이나 픽셀 복사를 포함하지 않으며, 0.0ms는 타이머 해상도에서 차이를 읽을 수 없었음을 뜻한다. 캐시 바이트는 Canvas 너비×높이×4 합계다. 전체 프로세스 메모리 또는 GPU 메모리 증가를 측정한 값은 아니다. Galaxy S25 Ultra 실기기 프레임률, Android 키보드 동작, 배터리 사용량은 별도 측정하지 않았다.


기존 75개와 이번 버전에 추가한 4개에서 **79개 시나리오의 통과를 확인**했다. 전체 실행에서는 78개가 통과했다. 오프라인 PNG 검증 한 건은 초기 서비스 워커가 페이지 제어권을 가져오기 전에 픽스처가 페이지를 다시 불러오면서 시간 초과가 나서, 제어권을 먼저 확인하도록 테스트를 수정한 뒤 해당 시나리오를 재실행해 통과했다. 신규 검증은 네 유형의 결정론적 재렌더링과 캐시 상한, 테마·위젯 순서 저장, 집중 작성과 자동 저장, 별 미리보기 시트·확대·뒤로 가기를 포함한다. 가상 일기 5,000개에서 관측소 최초 집계는 1135ms, 캐시 재사용은 119ms, 현재 연도 회고 진입과 통계 표시는 630ms였다.

| 측정 항목 | Chromium 로컬 실행 |
| --- | --- |
| 홈 첫 탐색부터 은하 Canvas 합성 감지 | 897.3ms, 1회 |
| 월 이동부터 새 Canvas 합성 감지 | 중앙값 67.7ms, 8회 |
| 낮음 생성 / 캐시 반환 | 중앙값 20.0 / 0.0ms, 12회 |
| 보통 생성 / 캐시 반환 | 중앙값 36.0 / 0.0ms, 12회 |
| 높음 생성 / 캐시 반환 | 중앙값 60.4 / 0.0ms, 12회 |
| 확대 프레임 간격 중앙값 / 최대 | 16.7 / 16.8ms, 16개 |
| 이동 프레임 간격 중앙값 / 최대 | 16.7 / 16.7ms, 15개 |
| 세 품질로 36개 장면 생성 후 정적 캐시 | 6개, 12,441,600바이트 |

412×915 CSS px와 DPR 2로 측정했다. 페이지 탐색과 자동화 호출 비용은 홈·월 이동 수치에 포함된다. 캐시 반환 수치는 GPU 합성이나 픽셀 복사를 포함하지 않으며, 0.0ms는 타이머 해상도에서 차이를 읽을 수 없었음을 뜻한다. 캐시 바이트는 Canvas 너비×높이×4 합계다. 전체 프로세스 메모리 또는 GPU 메모리 증가를 측정한 값은 아니다. Galaxy S25 Ultra 실기기 프레임률, Android 키보드 동작, 배터리 사용량은 별도 측정하지 않았다.

## 배포와 설치 앱 업데이트

이 문서를 포함한 [릴리스 커밋 이력](https://github.com/Soon-White/My_diary/commits/main/docs/implementation-v060.md)과 [Pages 배포 이력](https://github.com/Soon-White/My_diary/actions)을 확인할 수 있다. 설치한 앱은 온라인 상태에서 먼저 열고, 업데이트가 준비되면 화면의 **저장 후 업데이트**를 누른다. 적용 후 설정의 앱 정보에서 v0.6.0을 확인한다. 앱에 처음 접속하는 경우 Android Chrome 메뉴의 **홈 화면에 추가** 또는 **앱 설치**를 사용한다. [별의 기록](https://soon-white.github.io/My_diary/)
