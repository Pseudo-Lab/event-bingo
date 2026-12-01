# 홈·Google 공통 계정 첫 출시 후보

## Task Metadata
- Goal: 채택 홈과 공통 Google 로그인, 신규 주최자의 자기 행사 관리만 최신 main에 분리 통합한다.
- Scope: B 선택에 필요한 FE/BE/초안·계정 migration. 탈퇴·동급 공동 주최자·새 공동 주최자 관리·Astryx 시안 제외.
- Done checks: 권한·기존 소유권·초안 동시성·#81 회귀, 전체 FE/BE 검사, 격리 DB upgrade/신규 설치/복원 검증. 실제 OAuth와 운영 반영은 별도 단계.

## Workspace
- Worktree: `/home/ubuntu/.openclaw/workspace-bingo-home-login-20261124`
- Branch: `release/home-login-20261124`; base `549e21b` (PR252 포함).
- 기존 `feat/bingo-renewal`, 모션 비교안, 원본 root의 변경은 보존했다. 후보는 2026-12-02 기능별 로컬 커밋으로 정리했으며 GitHub에 게시하지 않았다.

## Inputs Used
- `docs/reference/service-user-flow.md` / `.ko.md`, `docs/reference/design-guide.md`, 보존된 채택 홈 `cc305cb`.
- 사용자 B 선택: 공개 Google 자가 가입·자기 행사 초안·개설에 필요한 관리 UI 포함. 플랫폼 관리자 권한 확대 금지.

## Changes Made
- 홈: 채택 GSAP/HTML 모션, 키워드 선택 칩과 빙고판 분리, 교환 두 번, 모바일 크게 표시. 외부 나레이션 없음.
- 로그인: 참가자·주최자 공통 서버 계정. 신규 주최자는 `EVENT_MANAGER`만 생성. 기존 관리자 역할과 행사 owner ID 유지.
- 기존 참가자 연결: 검증된 Google subject 또는 기존 비밀번호 증명. 이메일만으로 참가자 병합하지 않으며 타 Google subject는 거절.
- 초안: owner 전용, 버전 충돌409, 비공개 JSON64KB 상한, 행 잠금과 중복 publish의 단일 행사 보장.
- 수정/삭제: 소유자 및 기존 플랫폼 관리자만. 기존 공동 주최자의 읽기 접근은 유지하되 편집·초대 권한을 확대하지 않는다. 공개 행사 규칙은 첫 보드 생성 후 변경 제한을 유지한다.
- 기존 PR252 DB 연결·bcrypt rollback/thread·수신 보드 잠금·전체 이력 polling과 #81 흐름 보존.
- 인증된 참가자의 통합 상태 조회에도 계정 소유권 검사를 적용했다. 비인증401/타계정403 및 실제 격리 DB의 소유자200 경로를 검사한다.
- 방침/약관: 공통 계정·초안·자가 개설·브라우저 저장 방식과 실제 구현의 정합성만 갱신. 법적 적합성 또는 미확정 외부 처리 관계가 확정됐다는 뜻이 아니다.
- 방침 2항 계정 항목의 식별정보는 사용자 선택에 따라 기존 공개 표현 `로그인 식별정보`를 유지한다(11/26, `Google/Supabase 로그인 식별자`로 바꿨던 한 줄만 되돌림). 신규 저장 항목인 `공통 계정 식별자`는 남겼다. main에 이미 있던 약관 5항·행사별 안내 2항의 `Google/Supabase 식별자`, 백엔드 기본 템플릿, 기술·DB 스키마명은 변경하지 않았다.
- 신규 화면은 기존 채택 Tailwind/shadcn 기반 UI와 공유 CSS를 재사용했다. CSS 변수는 `.renewal-shell` 안으로 제한하여 기존 게임·관리자에 전역 색상을 주입하지 않는다. 기존 운영 콘솔은 유지한다.

## Source Comparison: state 권한 누락
독립 검토에서 발견한 누락은 공통 계정 통합 후보에 신규 `account_id` 보호를 붙이는 과정에서 main의 `/api/bingo/boards/state/{user_id}` 경로가 빠진 것이다. 기준 main `549e21b`의 해당 경로와 개별 보드 경로는 기존 legacy 방식으로 인증 검사가 없으며 `ServiceAccount/account_id` 모델도 없다. 따라서 이번 linked-account 보호 우회가 운영에서 재현된다고 주장하지 않는다. 운영 endpoint·DB를 호출하거나 수정하지 않았고 실제 배포 revision도 이 작업에서는 확인하지 않았다.

## DB 이력과 배포 전제
- 기존 revision 재부모화 없이 `f3a4b5c6d7e8 → a4b5c6d7e8f9 → c5d6e7f8a9b0`. 추가 두 migration은 보존된 리뉴얼 파일과 바이트 단위 동일하다.
- `d2`의 컬럼 존재 검사는 과거 initial migration이 현재 모델로 테이블을 생성하는 기존 특성에 대응하는 멱등성 보완이다. 기존 값·행은 수정하지 않는다.
- 격리 synthetic 자료로 upgrade 후 원본7테이블 행·ID·기존 컬럼·소유권·권한·교환 이력이 유지되는지 검사했다. 임의 이메일 병합/owner cohost 삽입이 없다.
- 기존 개발계가 이후 revision(`d6`~`a9`)에 있다면 이 후보로 downgrade/stamp하지 않는다. 실제 DB의 현재 revision·스키마·백업을 승인된 별도 단계에서 확인해야 하며, 이후 revision을 모르는 후보가 해당 DB에 연결되도록 임의 전환하지 않는다.
- 실제 운영 반영 전: revision이 예상 출발점인지 확인 → 실제 백업과 복원 가능성 확인 → 승인된 migration 순서 → 앱 배포. 앱만 rollback해도 새 공통 계정·초안 데이터는 되돌아가지 않는다. 생성 이후 DB downgrade는 계정 연결·초안 데이터 손실을 수반하므로 기본 복구 전략으로 사용하지 않는다. 쓰기를 멈추고 영향과 백업 시점 이후 데이터 보존을 판단한 뒤 별도 승인한다.

## Validation and Evidence
- 상세 결과와 실패 원인은 `/home/ubuntu/.local/state/bingo/home-login-release-20261124/`의 `b-*.log`, `b-migration-hashes.json`, `b-code-review.md`, `b-delta-review.md`에 보존한다.
- Playwright API/Google 세션 mock 검사는 실제 Google 제공자 인증 검증을 대체하지 않는다. 격리 PostgreSQL은 tmpfs·호스트 포트 없음·internal Docker network이며 실제 개발/운영 DB에 연결하지 않았다.

## Risks / Next Owner
- 실제 Google OAuth: 신규 주최자의 초안·개설, 기존 관리자 보존, 참가자의 보드 진입, 계정 전환·타 탭·로그아웃을 후보용 인증 환경에서 확인해야 한다. 운영 계정으로 임의 조작하지 않았다.
- 개인정보: 외부 서비스 처리위탁/국외이전의 실제 계약·저장 위치, 공통 계정·초안 보유/삭제 운영 절차는 운영자 확정이 필요하다. 기존 방침의 계정 종료 후1년 이내 처리 문구는 자동 파기 구현을 입증하지 않는다. 기능과 고지 정합화만으로 출시 승인하지 않는다.
- 총괄이 사용자에게 위 확인과 운영 반영 여부를 검토받는다. GitHub push/PR/main 병합·실제 DB 변경·운영 배포 승인은 포함되지 않는다.
- 로컬 후보는 후속 검토·배포 준비가 의존하므로 보존한다. 이 작업으로 새 원격 브랜치는 만들지 않았다.

## 최종 로컬 검증 결과
- FE 단위127개/27파일, lint/build 통과. 기존500KB bundle 경고는 남으며 신규 dependency 변경은 없다.
- 전체 Playwright45개 통과, 재시도0·제외0. 모바일375/데스크톱1280 초안 오류·재개·중복 publish·재접속, 세션/타 탭·로그아웃·교환·목표 달성·#81 경로 포함.
- BE240개 통과. 기본 실행에서 제외한 opt-in migration1개는 별도 throwaway DB로 실행해1개 및2subtests 통과했다. 실제 Auth만 mock, DB·라우팅·권한·동시 publish는 격리DB 사용.
- synthetic baseline upgrade / 신규 설치 / 반복upgrade / 백업 복원 통과. 실제 운영 데이터 백업 검증은 수행하지 않았다.
- Codex 구현과 Argon High 독립 검토·변경분 재검토를 수행했다. `/state` 권한 누락과 테스트 fixture/응답 경로 오류를 수정했고 전체 suite로 확인했다. 검토 보고서는 수정 전 시점의 지적을 보존하며 해소 근거는 로컬 checkpoint에 기록했다.
- 최초 최종 E2E 실행에서 존재하지 않는 행사 heading 대기1건이 실패했다. assertion·timeout을 바꾸지 않고 해당1건 재현 실행과 전체45건을 다시 실행하여 통과했다. 최초 timeout의 원인은 확정하지 않았으며 로그를 보존했다. 11/26 추가 조사에서 원본 검사30회와 빌드 병렬 전체E2E45개가 통과했다. 최초 실패 당시 trace는 재시도에서만 수집되도록 설정됐고 로컬재시도0회여서 남지 않았다. 원인 미확정은 유지하며, 첫 실패 trace·screenshot 보존을 설정하고 의도적 실패로 저장 동작을 검증했다. 상세: `/home/ubuntu/.local/state/bingo/e2e-timeout-20261126/report.md`.
- 홈·로그인375/1280 스크린샷을 남겼고 모바일의 그래픽과 CTA, 간결한 로그인 구성을 확인했다. Auth/API mock을 사용한 화면 증적이다.
- 검증용 Vite·검토자·throwaway PostgreSQL2개와 전용 Docker network는 종료/삭제했다. 원격 작업 브랜치 생성 없음; 로컬 후보는 후속 검토·게시 승인에 필요하여 보존한다.
- 11/26 `로그인 식별정보` 문구 정리 후 재검증: FE 단위127개/27파일, lint/build, 전체 Playwright45개 통과(재시도0·제외0). 공개 방침 검사에 해당 표현 노출 확인 2줄을 추가했다. 백엔드 파일은 변경하지 않아 BE는 다시 실행하지 않았다. 로그와 변경 patch: `/home/ubuntu/.local/state/bingo/claude-handoff-20261126/`의 `final-*.log`, `session-changes.patch`.

## 실제 OAuth 확인 환경 (2026-11-26)
- 상태: 프리뷰 준비 완료. 11/26 오후 사용자가 실제 로그인을 시작했고 확인 결과는 아직 기록되지 않았다. 아래 자동 확인은 실제 로그인 결과가 아니다.
- 링크: `https://agent-server.tail03ec4e.ts.net:9452/` (Tailscale 전용). 기존에 허용된 출처와 `/admin` 콜백을 그대로 쓴다. Google/Supabase 콘솔은 변경하지 않았다.
- 인증은 기존 개발 Supabase 프로젝트 `dspkneganwdrgdrvvtpn`. 값은 기존 개발계 `.env`의 `DEV_*`를 실행 시 읽고 복사하지 않았다.
- 기존 개발 DB(로컬 컨테이너 `bingo-isolated-dev-database-1`)는 읽기 전용 확인 결과 `a9b0c1d2e3f4`로 후보 head보다 4단계 앞서 있어 연결·변경하지 않았다. 구조는 상위 집합이지만, 후보는 기동 시 레거시 시드를 삭제하고, 생성자 주최자 행을 만들지 않으며, 종료·탈퇴 상태를 읽지 않는다.
- 프리뷰는 후보 전용 새 격리 PostgreSQL을 쓴다(빈 DB에서 `c5d6e7f8a9b0`까지 적용, 계정·행사 0건). 따라서 기존 관리자 보존과 기존 참가자 연결은 이 환경에서 그대로는 확인되지 않는다.
- TS `:9452`만 `4192 → 4196`으로 바꿨다(4192의 리뉴얼 프리뷰는 내려가 있었음). `:9458`과 기존 개발계 컨테이너는 그대로다.
- 자동 확인: TS 주소 `/`·`/admin` 200, health 200, 인증 없는 API 401, 번들의 Supabase/Google 값이 개발 값과 일치, 로그인 버튼의 `redirect_to`가 `…:9452/admin`, Google 버튼 출처 오류 없음.
- 구성·되돌리기·증적: `/home/ubuntu/.local/state/bingo/oauth-preview-20261126/checkpoint.md`. 프리뷰 이미지는 빌드 시점 소스 스냅샷이므로 후보가 바뀌면 다시 빌드한다.

## 홈 로그아웃 (2026-11-26)
- 배경: 사용자가 프리뷰 홈 상단 메뉴에 로그아웃이 없다고 지적했다. 홈은 로그인 상태에서 `로그인`만 숨기고 있었다.
- 변경: 홈 상단에 로그인 상태일 때만 `로그아웃` 버튼을 보인다(`로그인`이 있던 자리). 성공하면 이 탭의 참가자·주최자 캐시를 지우고 홈에 머문 채 `로그인`으로 돌아간다. 실패하면 세션과 캐시를 그대로 두고 상단에 오류를 보이며 다시 누를 수 있다. 계정 설정·탈퇴·GA는 추가하지 않았다.
- 경로: `frontend/src/modules/Organizer/OrganizerShell.tsx`(`onLogout`·`logoutPending` prop), `frontend/src/modules/Landing/LandingHomePage.tsx`, `frontend/src/modules/Landing/components/HeroMotionStage.css`(모바일 배치 1줄), `frontend/e2e/home-logout.spec.ts`(신규 6건). 행사 관리의 기존 로그아웃 코드는 바꾸지 않았다.
- 모바일: 1023px 이하에서는 메뉴 한 줄에 4개가 들어가지 않아(375px에서 필요 353px, 가용 343px) 로고 줄 오른쪽에 둔다. 상단 높이(110px)는 그대로다.
- 다른 탭: 새 코드 없이 기존 공유 세션 구독으로 반영된다. 홈 탭은 `로그인`으로, 행사 관리 탭은 로그인 화면으로 바뀌고 참가자 캐시도 지워진다.
- 검증: FE 단위 127개/27파일, lint, build, 전체 Playwright 51개(기존 45 + 신규 6, 재시도0·제외0) 통과. 신규 검사는 375/1280에서 성공과 실패 후 재시도, 다른 탭 반영, 다음 계정이 앞 계정의 캐시를 물려받지 않는지를 본다. 성공 시 캐시 정리를 빼면 5건, 실패 시 캐시를 지우게 하면 2건이 실패하는 것을 확인한 뒤 원복했다. 백엔드는 변경하지 않아 다시 실행하지 않았다.
- 프리뷰: 프런트만 다시 빌드했다. 백엔드·DB 컨테이너와 DB revision·건수는 그대로다. TS `:9452`에서 모의 세션으로 같은 흐름(375/1280)을 확인했다. 실제 Google 계정 로그아웃은 실행하지 않았으므로 사용자 확인이 남아 있다.
- 남은 점(기존 동작, 이번에 바꾸지 않음): 운영 관리자 화면(`/admin/*`)은 세션 구독이 없어 다른 탭의 로그아웃을 새로 고치기 전까지 반영하지 않는다(코드 확인, 재현 안 함). 그 화면은 탭에 남은 주최자 캐시가 있으면 새 로그인에도 재사용한다. 로그아웃한 탭에서는 캐시를 지워 이를 막았고 검사로 확인했지만, 다른 탭에 남은 캐시는 다루지 않았다.
- 증적: `/home/ubuntu/.local/state/bingo/oauth-preview-20261126/home-logout/`의 `home-logout.patch`, `unit.log`, `lint.log`, `build.log`, `e2e-full.log`, `preview-before.txt`, `preview-after.txt`, `ts-home-logout.log`, `evidence/*.png`.

## 행사 표시 이름 기본값 (2026-11-26)
- 정책(사용자 승인): 처음에는 Google 프로필 이름을 기본값으로 채우고, 행사에서 고친 이름은 그 행사의 표시 이름에만 적용한다. 회원 전체 이름 변경은 후속이며 DB는 늘리지 않는다. 계정 고유 ID·계정 연결·행사 소유는 그대로다.
- 변경 1(기본값): Google로 로그인한 참가자에게 이름 입력이 뜰 때 기본값은 그 시점의 Google 프로필 이름이다. 프로필에 이름이 없으면 빈 입력이며, 이메일 앞부분을 이름으로 쓰지 않는다. 이름 입력은 그 행사에 저장된 이름이 없을 때만 뜬다(새 보드, 이름 없이 저장된 기존 보드). 이미 저장된 행사 이름은 그대로 보이고 덮어쓰지 않는다. 테스트 로그인과 Google을 쓰지 않는 로그인은 기존 기본값(저장된 이름)을 유지한다.
- 변경 2(전역 갱신 제거): 행사에서 정한 이름을 Supabase 계정 프로필(`user_metadata.event_bingo_user_name`)에 쓰던 호출을 없앴다. 그 일만 하던 `syncBingoBridgeUserName`은 다른 호출자가 없어 삭제했다. 계정 프로필에 이미 저장된 값과 기존 연결 증명 값(`event_bingo_login_id`, `event_bingo_bridge_key`)은 지우거나 바꾸지 않는다. 이름은 계정 식별에 쓰지 않는다.
- 달라지는 점: 예전 회원 이름이 있는 연결 계정도 이름 입력이 뜨면 Google 이름이 기본값이다(전에는 예전 회원 이름). 입력은 사용자가 고칠 수 있고 저장은 그 행사에만 된다.
- 백엔드·DB: 변경 없음. 행사 이름은 원래 보드별(`bingo_boards.display_name`)로만 저장되며 동명이인 접미사 처리도 그대로다.
- 경로: `frontend/src/utils/bingoGoogleBridge.ts`, `frontend/src/modules/Bingo/BingoGame.tsx`, `frontend/src/utils/bingoGoogleBridge.test.ts`, `frontend/e2e/event-name-default.spec.ts`(신규 9건). 기준 문서(`docs/reference/*`)에는 해당 서술이 없어 바꾸지 않았다.
- 검증: FE 단위 132개/27파일, lint, build, 전체 Playwright 60개(기존 51 + 신규 9, 재시도0·제외0) 통과. 신규 검사는 Google 이름 미리 채움, 이름 없음, 수정한 이름이 그 행사에만 저장되고 다른 행사 이름이 유지되는지, 이름 없는 기존 보드, 계정 전환, 테스트 로그인 기본값 유지, 계정 프로필 쓰기 요청 0건을 본다. 변경을 되돌리면 7건, 이메일 대체값을 남기면 3건, 전역 갱신을 되살리면 1건이 실패하는 것을 확인한 뒤 원복했다. 백엔드는 변경하지 않아 다시 실행하지 않았다.
- 프리뷰: 프런트만 다시 빌드했다. 백엔드·DB 컨테이너와 DB revision·건수는 그대로다. TS `:9452`에서 모의 세션으로 미리 채움·수정 후 저장·빈 입력(375/1280)을 확인했고, 그 확인 중 Supabase와 프리뷰 백엔드로 나간 요청은 없다. 실제 Google 계정으로의 확인은 사용자 몫으로 남아 있다.
- 남은 점: 계정 프로필 쓰기 0건 단언은 여러 검사에 있지만, 되살린 쓰기를 실제로 잡는 것은 '수정한 이름' 검사 1건이다(나머지는 저장 직후에 단언해 요청보다 먼저 끝난다). 탭 안의 참가자 캐시(`myUserName`)에는 지금도 마지막 행사 이름이 들어가며, Google 참가자의 기본값에는 쓰이지 않는다.
- 증적: `/home/ubuntu/.local/state/bingo/event-name-default-20261126/`의 `event-name-default.patch`, `unit.log`, `lint.log`, `build.log`, `e2e-full.log`, `mutation.log`, `preview-before.txt`, `preview-after.txt`, `rebuild.log`, `ts-name-check.log`, `screenshots/*.png`.

## 현장 안내 화면 (2026-12-01)
- 행사 관리의 공유 영역에서 `현장 스캔용 QR` 바로 아래 `현장 안내 화면 열기`를 새 탭/창으로 연다. 공개 경로는 `/event/:eventSlug/projector`이며 기존 공개 행사 조회만 사용한다. 관리자 인증·개인정보·새 API·DB 변경은 없다.
- 행사명은 공개 프로필의 `subTitle`을 사용한다. QR은 안내 화면이 아닌 같은 origin의 `/event/:slug`를 가리킨다. 안내 화면의 URL 링크·텍스트는 숨기고 관리 화면의 링크 복사는 유지한다. SVG QR에 4모듈 여백을 두며, 관리자 화면의 기존 QR·다운로드·참가 링크는 보존한다. 로딩/404/조회 오류에는 참가 QR을 표시하지 않으며 통신 오류는 재시도할 수 있다.
- Slido·Mentimeter·Vevox의 공식 참가 안내 화면을 참고해 행사명을 전체 폭 헤더에 배치하고, 홈 모션과 진한 초록 QR 패널을 구분했다. 중복 하단 문구는 제거했다. 기존 디자인 가이드의 초록·민트·서체와 CSS Grid를 사용한다. 1920×1080과 1280×720은 화면 안에 행사명·모션·참가 안내·큰 QR이 들어가며, 1100px 이하는 한 열로 흐른다. 긴 행사명은 자르지 않고 필요한 스크롤을 허용한다.
- 모션은 `/motion/bingo-home-motion.html`을 iframe으로 재사용해 홈 원본을 변경하지 않았다. 높이 최소 360px·한 열 배치 500px로 보드·완성 문구의 잘림을 방지하며, 기존 일시정지·reduced-motion 동작을 유지한다. 전체 화면은 사용자 클릭으로만 전환하고 거부 시 안내한다. 새 창은 `noopener noreferrer`로 분리한다.
- 검증: 프런트 단위 132개·전체 Playwright 71개(재시도 없음)·lint·build 통과. QR 데이터가 실제 참가 URL과 일치하고 안내 화면 URL과는 다름을 검사했다. QR 아래 열기 버튼 위치, 새 창, 404·503 재시도, 전체 화면 허용/거부, 360/375/768/1280/1920 크기, URL 미노출, 장면 전환 중 QR src·좌표 불변, iframe 내 보드·완성 문구 경계, reduced-motion 상속을 포함한다.
- 최신 증적: `/home/ubuntu/.local/state/bingo/projector-design-20261201/`. 이전 QR·모션 구현 증적은 `qr-projector-20261201/`와 `projector-motion-20261201/`에 보존한다. 실제 프로젝터 환경의 밝기·거리와 휴대폰 카메라 스캔은 현장 확인 범위로 남는다. 운영 반영은 하지 않았다.

## 참가 진입 중 첫 화면 노출 (2026-12-01)
- 사용자 보고: 이름 입력 화면 진입·새로고침 중 최초 행사 화면이 잠깐 보인다. Home은 행사 조회·Google 세션 복원·참가 계정 연결이 끝나기 전에 비로그인 화면을 렌더했다. BingoGame은 탭별 참가 캐시가 없으면 공유 Google 세션 확인 전에 Home으로 이동했다.
- 수정: Home은 복원 완료까지 기존 BingoLoadingScreen을 사용하고, 이름 설정으로 이동하는 동안 준비 화면을 유지한다. 비로그인/실패는 확인 종료 후 기존 로그인 화면으로 돌아간다. BingoGame은 공유 Google 세션을 먼저 확인해 탭 캐시 없이도 실제 계정 연결·보드 조회를 거친다. 세션 검증과 계정 전환 취소·로그아웃 처리는 유지한다. BE·DB·API 변경 없음.
- 회귀: bridge 응답을 제어해 375/1280px에서 첫 화면이 노출되던 기존 코드 실패 2건을 재현했다. 행사 홈 진입과 탭 캐시 없는 빙고 직접 진입·새로고침 4건, 언어 전환 시 준비 화면 재진입·참가 계정 재연결 방지 1건을 추가했다. 증적: `/home/ubuntu/.local/state/bingo/entry-flash-20261201/`. 프런트 단위 132개·전체 Playwright 76개(재시도0)·lint·build 통과. TS에만 반영하며 실제 Google 인증 검증과는 구분한다.

## 로컬 커밋 정리 (2026-12-02)
- 제품 변경은 공통 계정·초안 백엔드, 공통 로그인·행사 관리 프런트, 홈·모션, 공개 방침·서비스 흐름, 현장 안내 화면, 참가 진입 깜빡임 수정의 6개 커밋으로 분리했다. 이 인계서와 검증 요약은 별도 문서 커밋이다. 사용자가 지정한 2026-12-01 19:00 이후 시각을 author/committer 양쪽에 적용했다. 실제 정리일과 커밋 지정일은 구분한다.
- 독립 검토에서 로그인 진입 smoke와 행사 조회 오류 검사를 행사 관리 커밋으로 옮겨 기능·검증 경계를 맞췄다. 섞여 있던 App 경로, QR 열기 버튼, Home·Bingo 초기화, 이름 기본값/진입 회귀는 index에서만 분리해 작업 중인 화면을 되돌리지 않았다.
- 정리 전 89개 파일 백업·해시와 최종 파일을 대조했다. 불필요한 EOF 빈줄 두 곳과 인계서 갱신을 제외하고 제품 내용이 일치한다. 공통 로그인·홈·현장 안내의 중간 커밋 소스 트리는 격리 임시 폴더에서 TypeScript 검사를 통과했다. 중간 커밋마다 전체 테스트를 새로 실행한 것은 아니다.
- 최종 제품 검증은 기존 단위 132개·전체 E2E 76개·lint/build·TS 모의 세션 증거를 재사용한다. 커밋 정리는 새 기능·실제 Google 인증·운영 DB 검증을 의미하지 않는다. 세부 증적: `/home/ubuntu/.local/state/bingo/commit-checkpoint-20261202/`.
- 통계 화면 개편은 아직 구현하지 않았다. 후속 pstack 절차 시범은 제품 변경과 분리한다. 푸시·PR·main 반영·운영 배포는 수행하지 않았다. 출시 준비가 남아 있어 로컬 브랜치·worktree와 TS 프리뷰를 유지한다.
