# CertiPlan (서티플랜)

> **현재 상태와 요구사항 추적표**: [PROJECT_STATUS.md](PROJECT_STATUS.md) · [docs/REQUIREMENTS_TRACE.md](docs/REQUIREMENTS_TRACE.md) (요구사항 ID: `REQ-USR/JOB/REC/PLN/PRG/NTF/DAT/EXT/QLT-번호`, 코드 주석에도 표기)

**ICT 직무 맞춤형 자격증 추천 및 개인별 학습 일정 자동 관리 PWA**

- 배포 주소: **https://certiplan.vercel.app** (Google 로그인 — OAuth 앱 '테스트 중' 상태라 등록된 테스트 사용자만 로그인 가능 · 데모 체험은 누구나)

> 나에게 필요한 자격증부터, 합격까지의 공부 계획까지.

관심 직무·전공·보유 자격·역량을 입력하면 규칙 기반 점수로 자격증을 추천하고, 목표 시험일과 하루 공부 시간에 맞춰 날짜별 학습 계획을 자동으로 만듭니다. 매일 학습을 체크하면 진도율이 계산되고, **못 한 공부는 남은 일정의 여유 시간에 자동으로 다시 배분**합니다.

- 기술 스택: React 19 · TypeScript · Vite · Tailwind CSS 4 · React Router 7 · Lucide · Recharts · Supabase(PostgreSQL, Auth, RLS, Edge Functions) · PWA
- **외부 설정 없이 바로 실행 가능**: 데모 모드에서 모든 핵심 학습 기능이 동작합니다 (데이터는 브라우저 localStorage에 저장).

---

## 1. 빠른 시작 (로컬 실행)

```bash
npm install
```

```bash
npm run dev
```

브라우저에서 http://localhost:5173 → **데모 체험하기**. SQLD·ADsP 학습 계획(완료/미완료/재조정 대상 포함)이 준비된 계정으로 바로 시작합니다.

| 명령 | 설명 |
|---|---|
| `npm run dev` | 개발 서버 |
| `npm run build` | 타입 검사 + 프로덕션 빌드 (`dist/`) |
| `npm run preview` | 빌드 결과 실행 (서비스 워커·PWA 동작 확인) |
| `npm test` | 핵심 로직 단위 테스트 (Vitest) |
| `npm run test:db` | 로컬 PostgreSQL 16에 마이그레이션·시드 적용 후 RLS 테스트 |
| `npm run test:e2e` | 프로덕션 빌드 대상 브라우저 E2E (Playwright, 먼저 `npm run build`) |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |
| `npm run gen:seed` | `src/data/catalog.ts` → `supabase/seed.sql` 재생성 |
| `npm run gen:icons` | 앱 아이콘 PNG 재생성 |
| `npm run check:supabase` | 실제 Supabase 연결 진단 (anon 키만 사용) |
| `npm run test:supabase` | 실제 Supabase 대상 사용자별 저장·재로그인 유지·RLS 통합 테스트 |
| `npm run build:preview` | 데모 전용 미리보기(Artifact) 빌드 |
| `npm run perf:supabase` | 실제 Supabase 주요 조회 응답 시간 측정 (REQ-QLT-001) |
| `npm run test:e2e:supabase` | 실제 Supabase + 실제 앱 화면 E2E (테스트 계정 필요) |
| `python3 scripts/gen_trace.py` | 요구사항 추적표(md·xlsx) 생성 |

---

## 2. 사용자 흐름

앱 실행 → (Google 로그인 또는 데모) → **온보딩**(이름·전공·관심 직무·보유 자격·역량·하루 공부 시간/요일) → **자격증 추천**(점수·이유) → **로드맵 생성**(선수 관계 고려 순서) → **시험일 설정·학습 계획 자동 생성** → **일일 학습 체크**(실제 시간 입력) → **미완료 일정 자동 재조정**(변경 전후 비교) → **대시보드·캘린더·통계 확인**

v2(2026-11-27)에서 추가된 화면: `/tasks`(미완료 학습·학습 이력), `/support`(문의·오류 제보), `/info?tab=companies`(직무별 기업 정보), 계획 상세의 일시 중지·재개·목표 완료·목표 재개, 통계의 주간 리포트, 관리자의 직무·기업·접수 일정·문의 관리, 온보딩의 약관 동의·학년·대표 희망 직무·요일별 학습 시간.

| 화면 | 경로 | 주요 기능 |
|---|---|---|
| 시작 | `/` | Google로 시작하기, 데모 체험 |
| 온보딩 | `/onboarding` | 6단계 입력, 직무 복수 선택, 전공 검색/직접 입력 |
| 대시보드 | `/home` | 오늘 목표·완료량, 전체 진도율, D-day, 주간 달성률, 연속 학습일, 체크리스트, 시험 일정, 미완료 경고 |
| 추천 | `/recommend` | 규칙 기반 점수·세부 점수 막대·추천 이유, 로드맵 추가, 상위 N개로 로드맵 자동 생성 |
| 로드맵 | `/roadmap` | 타임라인, 우선순위 변경, 준비/학습중/취득 상태, 시험일, 진행률, 취득 현황 |
| 자격증 상세 | `/certs/:id` | 기관·응시자격·과목·일정·공식 URL·정보 확인일, 학습 단원, 관련 직무·채용 |
| 계획 생성 | `/plan/new` | 시험일·하루 시간·요일·수준·시작일 입력 → 실시간 미리보기, 부족 시 경고와 대안 |
| 계획 상세 | `/plan/:id` | 날짜별 학습, 시험일 변경 → 남은 계획 재계산 |
| 일일 학습 | `/study` | 완료/취소, 실제 시간 입력, 건너뛰기, 날짜 이동, 오늘 학습 마감 |
| 재조정 | `/reschedule` | 재배분 미리보기(변경 전/후, 날짜별 학습량 표), 배정 불가 경고·대안, 변경 이력 |
| 캘린더 | `/calendar` | 월간/주간, 완료·미완료·예정·시험일·휴식일, 휴식일 지정(해당 날 학습 자동 이동) |
| 통계 | `/stats` | 일별/주간/월간 계획 대비 실제 학습 시간(표 보기 지원), 자격증별 진도율, 달성률, 연속 학습일 |
| 정보 | `/info` | 자격증 정보, 채용 정보·직무별 요구 역량 (샘플 데이터 명확히 표시) |
| 알림 | `/notifications` | 알림 센터 (읽음/삭제) |
| 설정 | `/settings` | 프로필·직무·공부 시간/요일·자동 재조정·알림·푸시·로그아웃·데이터 삭제·계정 삭제 |
| 관리자 | `/admin` | 자격증(단원·직무 연관도 포함)·채용 정보 CRUD, 외부 수집 함수 실행 |

모바일은 하단 탭(홈·로드맵·학습·캘린더·마이), 데스크톱(≥1024px)은 사이드바 내비게이션을 사용합니다.

---

## 3. 핵심 알고리즘 (`src/domain/`)

모든 계산은 UI와 분리된 순수 함수이며 단위 테스트가 있습니다. 날짜는 모두 **KST(Asia/Seoul) 기준 `YYYY-MM-DD`** 문자열로 처리합니다 (`src/lib/date.ts`).

### 3-1. 자격증 추천 — `recommend.ts`
총점(0~100) = **직무 연관성**(0~50, 선택 직무 중 최고 연관도×0.45 + 복수 직무 보너스) + **전공 적합도**(0~15, 자격증별 전공 키워드) + **역량-난이도 적합도**(0~20, 역량별 이상 난이도와의 차이) + **보유 자격 연계**(선수 자격 보유 +15 / 상위 자격 보유 −30) + **선수 지식 보정**(선수 미보유 시 입문 −10, 중급 −5).
선택 직무와 무관한 자격, 이미 보유한 자격, 상위 등급을 보유한 하위 자격은 제외합니다. 각 기준마다 사용자에게 보여 줄 추천 이유 문장을 생성합니다.
로드맵 순서(`orderRoadmap`)는 선수 관계를 지키는 위상 정렬(쉬운 자격 → 점수 높은 자격 순).

### 3-2. 학습 계획 생성 — `planner.ts`, `capacity.ts`
1. 단원별 학습량 × 수준 계수(처음 1.2 / 기초 1.0 / 복습 0.8) + 3단원마다 복습 + 모의고사(1~2회) + 최종 복습
2. 학습 가능일 = 시작일~시험 전날 중 공부 요일이며 휴식일이 아닌 날
3. 하루 용량 = min(이 자격증 하루 시간 − 기존 배정, **사용자 하루 총 시간 − 모든 계획의 기존 배정**) → 여러 자격증을 동시에 준비해도 하루 총량 초과 없음
4. 마지막 ~15%(1~7일)를 모의고사·최종 복습 구간으로 확보
5. **이분 탐색으로 "모든 학습이 들어가는 최소 하루 목표량"**을 찾아 고르게 분산 (앞쪽 몰아넣기 방지, 재조정 여유 확보)
6. 들어가지 않으면 부족 시간과 함께 **시험일 제안**·**하루 시간 제안**을 반환 (가능한 만큼만 저장 선택 가능)

### 3-3. 미완료 학습 자동 재배분 — `reschedule.ts` (핵심 차별화)
1. 미완료 학습 확인(어제까지, 또는 "오늘 학습 마감" 시 오늘 포함) → 2. 학습량 계산 → 3. 시험 전까지 학습 가능일 → 4. 날짜별 잔여 용량(계획별·전체) → 5. 가장 이른 날부터 분배(최소 10분 단위) → 6. 변경 저장 → 7. 변경 전/후 안내

보장: 완료 학습 불변 · 원래 작업은 삭제하지 않고 `rescheduled` 상태로 보존(새 작업은 `origin_task_id`로 연결) · 휴식일/비공부 요일 제외 · 시험일 이후 배정 없음 · **같은 날 같은 단원이면 기존 작업에 합침**(DB 부분 유니크 인덱스로도 강제) · 용량 초과 없음 · 한 작업이 전부 들어가지 않으면 **롤백 후 배정 불가로 경고**(하루 시간 늘리기 / 시험일 변경·재계산 / 건너뛰기 대안 제시).
예: 월요일 SQLD 120분 미완료 + 화~금 30분씩 여유 → 화~금에 30분씩 배정 (테스트로 검증).

### 3-4. 재계산 — `replan.ts`
시험일·하루 시간·요일 변경 시: 완료 기록 유지, 지난 미완료는 `rescheduled`로 보존, 오늘 이후 대기 작업은 삭제 후 **단원별 남은 학습량**을 새 기간에 다시 배정.

### 3-5. 통계 — `stats.ts`
진도율(완료 예상시간/전체, 재배분 원본·건너뜀 제외), 기간 달성률(이월 중복 제외), 연속 학습일(KST 완료일 기준), 일/주/월 계획 대비 실제 시간. **하드코딩된 수치 없음.**

---

## 4. 데이터베이스 (`supabase/migrations/20261123000000_init.sql`)

| 테이블 | 설명 |
|---|---|
| `profiles` | 사용자 프로필(이름·전공·역량·하루 시간·공부 요일·휴식일·역할·알림 설정). `auth.users` 가입 시 트리거로 자동 생성 |
| `job_roles`, `user_job_roles` | ICT 직무, 사용자 관심 직무 |
| `certifications`, `certification_job_roles`, `certification_relations`, `certification_topics` | 자격증, 직무 연관도(1~100), 선수/상위 관계, 학습 단원 |
| `user_certifications` | 로드맵(상태·우선순위·목표 시험일·취득일) |
| `study_plans`, `study_tasks` | 학습 계획, 날짜별 학습 작업 |
| `study_schedule_changes` | 재배분/재계산 변경 전후 기록(jsonb) |
| `notifications`, `push_subscriptions` | 알림 센터(dedupe_key 유니크), Web Push 구독 |
| `job_postings` | 채용 정보 (`source`: manual/sample/api, `(source, external_id)` 유니크) |
| `external_data_sources`, `data_sync_runs` | 외부 데이터 자동 수집 확장 구조 |

- **제약**: PK/FK, UNIQUE(사용자별 자격 중복, 알림 dedupe, 단원 순서), CHECK(난이도 1~5, 하루 시간 15~960, 시험일>시작일, `done ⇔ completed_at`, 상태 값 등), 계획별 활성 계획 1개(부분 유니크), **같은 날 같은 단원 대기 작업 중복 금지**(부분 유니크), 작업 소유자=계획 소유자 트리거
- **인덱스**: 사용자·날짜, 계획·날짜, 알림 시간순 등
- **RLS**: 사용자 데이터는 `user_id = auth.uid()`만 읽기/쓰기, 계획·작업 삽입 시 상위 소유권까지 검사. 카탈로그는 누구나 읽기·**관리자만 쓰기**(`is_admin()` security definer). 일반 사용자의 `role` 변경(권한 상승) 트리거로 차단
- **RPC**: `apply_task_changes`(재배분 결과 원자적 적용, SECURITY INVOKER라 RLS 그대로 적용, 완료 기록 덮어쓰기 금지), `save_profile`, `delete_my_data`, `delete_my_account`(auth.users 삭제 → 전체 cascade)
- **시드**: `supabase/seed.sql` — 직무 10개, 자격증 12개, 단원 82개, 샘플 채용 6건

### 데이터 정확성 원칙
- 학습 시간·단원 구성은 **서비스 추정치**로 표시합니다.
- 응시 자격·시험 일정·응시료는 확인하지 못한 경우 `null` → 화면에 **‘확인 필요’**. 시험 일정·응시료는 전부 ‘확인 필요’ 상태이며, 응시 자격은 제한이 없는 것으로 널리 알려진 일부 종목만 기재했습니다. **모든 자격증의 `verified_at`은 비어 있으며(‘미확인’)**, 관리자가 공식 홈페이지 확인 후 입력해야 합니다.
- 채용 정보는 전부 **가상 기업 샘플**(`source='sample'`)이며 화면에 ‘샘플’로 표시됩니다.

---

## 5. Supabase 연결 방법 (직접 해야 하는 작업)

> **단계별 상세 가이드: [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md)** — 연결 진단 `npm run check:supabase`, 실서버 통합 테스트 `npm run test:supabase` 포함

1. https://supabase.com 에서 새 프로젝트 생성 (Region: Northeast Asia (Seoul) 권장)
2. **SQL Editor**에서 순서대로 실행
   1. `supabase/migrations/20261123000000_init.sql`
   2. `supabase/migrations/20261127000000_requirements_v2.sql` (요구사항 v2 — 이미 init 을 실행한 프로젝트는 이것부터)
   3. `supabase/seed.sql` (여러 번 실행해도 안전, v2 이후 다시 실행)
3. **Project Settings → API**에서 `Project URL`, `anon public` 키 복사 → 프로젝트 루트에 `.env.local` 생성

   ```bash
   cp .env.example .env.local
   ```
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` 값을 채웁니다. **`service_role` 키는 절대 `.env.local`/VITE_ 변수에 넣지 마세요.**
4. (관리자 지정) 로그인 1회 후 SQL Editor에서:
   ```sql
   update public.profiles set role = 'admin' where id = (select id from auth.users where email = '관리자이메일');
   ```

## 6. Google 로그인 설정 방법

1. [Google Cloud Console](https://console.cloud.google.com) → API 및 서비스 → **OAuth 동의 화면** 구성 (외부, 앱 이름·지원 이메일, 테스트 사용자 추가)
2. **사용자 인증 정보 → OAuth 클라이언트 ID 만들기** → 유형: 웹 애플리케이션
   - 승인된 JavaScript 원본: `http://localhost:5173`, `https://<배포도메인>`
   - 승인된 리디렉션 URI: `https://<PROJECT-REF>.supabase.co/auth/v1/callback`
3. Supabase → **Authentication → Providers → Google** 활성화, 클라이언트 ID/보안 비밀 입력
4. Supabase → **Authentication → URL Configuration**
   - Site URL: `https://<배포도메인>`
   - Redirect URLs: `http://localhost:5173/auth/callback`, `https://<배포도메인>/auth/callback`

환경변수가 없으면 Google 버튼은 비활성화되고 데모 모드만 동작합니다.

## 7. Vercel 배포 방법

1. GitHub에 저장소 푸시 → Vercel에서 **Import Project** (Framework: Vite, 설정은 `vercel.json`에 포함 — SPA 리라이트, 서비스 워커 캐시 헤더, 보안 헤더)
2. **Settings → Environment Variables**: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, (선택) `VITE_VAPID_PUBLIC_KEY`
3. Deploy → 배포 도메인을 Google OAuth 원본과 Supabase Redirect URLs에 추가
4. 모바일에서 접속 → Android Chrome “앱 설치”, iOS Safari 공유 → “홈 화면에 추가”

## 8. 알림 / Web Push

| 구분 | 상태 |
|---|---|
| 앱 내 알림 센터 (학습 시작·미완료·D-7·D-1·일정 변경) | ✅ 동작 (데모·Supabase 모두). dedupe_key로 중복 방지 |
| 브라우저 알림 (Notification API, 앱이 열려 있을 때) | ✅ 동작 (권한 허용 시, 테스트 알림 버튼 제공) |
| Web Push 구독 저장 (서비스 워커 + `push_subscriptions`) | ✅ 코드 구현, VAPID·Supabase 설정 시 활성화 |
| 서버 발송 (`supabase/functions/send-push`) | ⚠ 구현했으나 **실제 발송은 미검증** (배포 환경 필요) |

설정 절차:
```bash
npx web-push generate-vapid-keys
```
- 공개키 → Vercel `VITE_VAPID_PUBLIC_KEY`
- Supabase → Edge Functions → Secrets: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`(mailto:...), `CRON_SECRET`(임의 긴 문자열)
- 함수 배포 (Supabase CLI):
  ```bash
  npx supabase functions deploy send-push --project-ref <PROJECT-REF>
  ```
  ```bash
  npx supabase functions deploy sync-external-data --project-ref <PROJECT-REF>
  ```
- 매일 발송: `supabase/cron.sql` (pg_cron + pg_net)
- 제약: HTTPS 필수, iOS는 16.4+ 홈 화면 설치 앱에서만, 브라우저 권한 필요. 설정이 없으면 앱은 “미설정”으로 표시하며 발송했다고 표시하지 않습니다.

## 9. 외부 데이터 자동 수집 확장 구조
- 프론트는 `src/repo/types.ts`의 `Repository` 인터페이스만 사용 (구현: `LocalRepository`=데모, `SupabaseRepository`=실서비스)
- 서버 함수 `sync-external-data`의 `ADAPTERS`에 소스별 어댑터를 추가하고 `external_data_sources`에 등록·활성화하면 `job_postings(source='api')`로 upsert, 실행 기록은 `data_sync_runs`
- 현재 실제 외부 API 어댑터는 없음 → 실행 시 ‘건너뜀’ 반환

---

## 10. 프로젝트 구조
```
src/
  domain/        # 순수 비즈니스 로직: types, recommend, planner, capacity, reschedule, replan, stats, notifications
  data/          # 카탈로그 시드(단일 원본), 데모 데이터 생성, 옵션
  repo/          # 데이터 접근 계층: Repository 인터페이스, local(데모), supabase
  store/         # AppStore: 세션·데이터·낙관적 업데이트(실패 시 롤백)·알림 규칙·자동 재조정
  components/    # 공통 UI(Button, Card, Modal, Toast, Empty/Error 상태 등), 레이아웃, TaskItem
  pages/         # 화면 16개
  lib/           # KST 날짜, env, supabase 클라이언트, push/서비스워커, uuid
public/          # manifest, sw.js, icons
supabase/        # migrations, seed.sql, functions(send-push, sync-external-data), cron.sql, config.toml
tests/           # 단위 테스트 + db/rls.test.ts (실제 PostgreSQL)
scripts/         # 시드 생성, 아이콘 생성, DB 테스트, E2E
```

## 11. 테스트 (개발 환경에서 직접 실행한 결과)

| 항목 | 결과 |
|---|---|
| `tsc -b` 타입 검사 | ✅ 오류 0 |
| `eslint .` | ✅ 오류·경고 0 |
| `vite build` | ✅ 성공 |
| 단위 테스트 (Vitest) | ✅ 63개 통과 (v2 신규 28개 포함) — 날짜/KST 경계, 추천(A), 계획 생성(B·H·I), 진도율(C), 재배분(D·I), 재계산(F), 저장 유지(E), 데모 데이터 |
| DB/RLS 테스트 (로컬 PostgreSQL 16 + Supabase auth shim) | ✅ 23개 통과 (v2 신규 10개: 약관·중복 프로필·기업 권한·접수 일정 검증·계획 상태·학습 시간·문의·푸시 기록) — 타 사용자 읽기/수정/삭제/끼워넣기 차단(J), RPC 우회 차단, 권한 상승 차단, 관리자 쓰기, 제약 조건, 원자적 적용, 계정 삭제 cascade |
| E2E (Playwright, iPhone 13 + 1440px 데스크톱, 프로덕션 빌드·데모 모드) | ✅ 23개 통과 (v2 신규 8개) — 시나리오 A~I 흐름, 온보딩→추천→로드맵, 375px 폭 전 화면 가로 스크롤 없음 |

> DB 테스트는 Supabase 실제 서버가 아닌 로컬 PostgreSQL에 `tests/db/supabase-shim.sql`(auth.uid(), 역할)을 얹어 실행했습니다. 실제 Supabase 프로젝트에서의 Google 로그인·RLS는 연결 후 확인이 필요합니다.

## 12. 실제 서비스 연결 전 필요한 작업 (미완료 / 사용자 작업)

- [x] Supabase 프로젝트 생성, 마이그레이션·시드 실행, `.env.local` 작성 (5절) — 완료 2026-11-27
- [x] Google Cloud OAuth 클라이언트 생성 및 Supabase Google Provider 설정 (6절) — 완료
- [x] Vercel 프로젝트 생성·환경변수·도메인 등록 (7절) — 완료: https://certiplan.vercel.app
- [x] 실제 Supabase 환경에서 Google 로그인·데이터 저장 확인 — 완료 2026-11-28 (본인·팀원 계정, 휴대폰, 실서버 테스트 13/13·8/8)
- [ ] Google OAuth 앱 게시 (현재 테스트 사용자만 로그인 가능)
- [ ] VAPID 키 생성, Edge Function 배포·Secrets 설정, pg_cron 등록 후 **푸시 실제 발송 테스트** (미검증)
- [ ] 자격증 **시험 일정·응시료·응시 자격을 공식 홈페이지에서 확인 후 관리자 화면에서 입력하고 `정보 확인 날짜` 기록** (현재 전부 미확인)
- [ ] 정보보안기사 공식 홈페이지 URL 확인·입력 (현재 ‘확인 필요’)
- [ ] 실제 채용 공고 입력 또는 수집 API 어댑터 구현 (현재 샘플 데이터)
- [ ] (선택) 관리자 화면에서 단원 순서를 바꿀 때 `sequence_order` 유니크 충돌 가능성 — 단원 재정렬이 잦다면 저장 로직 보완 필요
