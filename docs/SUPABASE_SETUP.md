# CertiPlan 실서비스 전환 가이드 (Supabase + Google 로그인)

데모 모드는 그대로 유지됩니다. 아래 설정을 마치면 시작 화면의 **Google로 시작하기**가 활성화되고, 로그인한 사용자의 데이터는 Supabase에 저장됩니다.

| 단계 | 내용 | 하는 사람 | 소요 |
|---|---|---|---|
| 1 | Supabase 프로젝트 만들기 | 사용자 | 5분 |
| 2 | 데이터베이스 마이그레이션·시드 실행 | 사용자 | 3분 |
| 3 | 환경변수(.env.local) 설정 + 연결 진단 | 사용자 → Claude 진단 | 3분 |
| 4 | Google Cloud OAuth 클라이언트 만들기 | 사용자 | 10분 |
| 5 | Supabase에 Google 로그인 연결 + 리디렉션 URL | 사용자 | 3분 |
| 6 | 앱에서 Google 로그인 확인 | 사용자 | 2분 |
| 7 | 사용자별 저장·새로고침 유지 자동 테스트 | 사용자(계정 생성) → Claude 실행 | 5분 |
| 8 | 관리자 지정, Vercel 배포 | 사용자 | 10분 |

---

## 1단계. Supabase 프로젝트 만들기

1. https://supabase.com 접속 → **Start your project** → GitHub 등으로 가입/로그인
2. **New project**
   - Organization: 개인 또는 팀 조직
   - Project name: `certiplan`
   - Database Password: **Generate a password** 후 안전한 곳에 보관 (앱에는 필요 없음, 잃어버려도 재설정 가능)
   - Region: **Northeast Asia (Seoul)** (`ap-northeast-2`)
   - Plan: Free
3. **Create new project** → 프로비저닝 1~2분 대기

> 무료 플랜 프로젝트는 일정 기간 사용이 없으면 일시 중지(paused)될 수 있습니다. 발표 전에 대시보드에서 상태를 확인하세요.

---

## 2단계. 데이터베이스 마이그레이션·시드 실행

1. 왼쪽 메뉴 **SQL Editor** → **New query**
2. 프로젝트의 `supabase/migrations/20261123000000_init.sql` 내용을 **전체 복사·붙여넣기** → **Run**
   - "Success. No rows returned" 가 나오면 성공
   - 실행 중 "destructive operation" 경고 창이 뜨면 내용 확인 후 실행 (새 프로젝트이므로 지울 데이터 없음)
3. 다시 **New query** → `supabase/migrations/20261127000000_requirements_v2.sql` 전체 붙여넣기 → **Run** (요구사항 v2: 약관·학년·요일별 시간·일시 중지·목표 완료·학습 시간·기업·접수 일정·문의)
4. 다시 **New query** → `supabase/seed.sql` 전체 붙여넣기 → **Run**
5. 확인: **Table Editor** 에서 `certifications` 12행, `companies` 6행(샘플), `certification_topics` 82행, `job_roles` 10행

> 마이그레이션 두 파일은 반드시 이 순서로, 각각 **한 번만** 실행하세요. **이미 init.sql 을 실행한 프로젝트는 v2 파일과 seed.sql 만 실행**하면 됩니다. 마이그레이션을 다시 실행하면 "already exists" 오류가 납니다(그 경우 새 프로젝트에서 다시 하는 것이 가장 간단합니다). 시드는 여러 번 실행해도 안전합니다.

이 마이그레이션이 만드는 것: 테이블 16개, PK/FK/UNIQUE/CHECK 제약, 인덱스, **모든 테이블 RLS**, 명시적 GRANT, 가입 시 프로필 자동 생성 트리거, 권한 상승 차단 트리거, RPC 4개(`apply_task_changes`, `save_profile`, `delete_my_data`, `delete_my_account`).

---

## 3단계. 환경변수 설정

1. Supabase 대시보드 → **Project Settings → API Keys** (또는 상단 **Connect** 버튼)
   - **Project URL**: `https://xxxx.supabase.co`
   - **Publishable key** (`sb_publishable_…`) — 없으면 **Legacy API keys** 탭의 `anon` `public` 키
2. 프로젝트 루트에서 템플릿 복사:
   ```bash
   cp .env.example .env.local
   ```
3. `.env.local` 수정:
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=sb_publishable_xxxxxxxx
   ```

**절대 넣으면 안 되는 키**: `secret` 키(`sb_secret_…`), `service_role` 키. `VITE_` 로 시작하는 값은 브라우저에 그대로 공개됩니다. Publishable/anon 키는 공개되어도 RLS가 데이터를 보호하므로 안전합니다. `.env.local` 은 `.gitignore` 에 포함되어 Git에 올라가지 않습니다.

4. 연결 진단:
   ```bash
   npm run check:supabase
   ```
   테이블·시드·비로그인 차단·RPC·Google 제공자 상태를 점검합니다. 이 시점에는 "Google 로그인 제공자가 꺼져 있습니다" 하나만 실패하는 것이 정상입니다 (5단계에서 해결).

---

## 4단계. Google Cloud OAuth 클라이언트 만들기

1. https://console.cloud.google.com → 상단 프로젝트 선택 → **새 프로젝트** (`certiplan`)
2. **API 및 서비스 → OAuth 동의 화면** (신규 콘솔에서는 **Google 인증 플랫폼 → 브랜딩/대상**)
   - 앱 이름: CertiPlan, 사용자 지원 이메일, 개발자 연락처 입력
   - 대상(User type): **외부**
   - 게시 상태가 **테스트** 인 동안에는 **테스트 사용자**에 등록한 Google 계정만 로그인할 수 있습니다 → 팀원 계정을 테스트 사용자로 추가하세요 (최대 100명). 발표·공개 전 **앱 게시(프로덕션)** 로 바꾸면 누구나 로그인 가능 (기본 범위 email/profile 만 쓰므로 별도 심사 불필요)
   - 범위(scopes): 기본값(`openid`, `email`, `profile`)이면 충분
3. **사용자 인증 정보(클라이언트) → 사용자 인증 정보 만들기 → OAuth 클라이언트 ID**
   - 애플리케이션 유형: **웹 애플리케이션**
   - 승인된 JavaScript 원본:
     - `http://localhost:5173`
     - (배포 후) `https://<내-앱>.vercel.app`
   - 승인된 리디렉션 URI (**하나만**, Supabase 주소):
     - `https://<PROJECT-REF>.supabase.co/auth/v1/callback`
     - 정확한 값은 5단계의 Supabase Google 설정 화면에 "Callback URL (for OAuth)" 로 표시됩니다
4. 만들기 → **클라이언트 ID**, **클라이언트 보안 비밀번호** 복사

> 클라이언트 보안 비밀번호는 앱 코드나 `.env.local` 에 넣지 않습니다. Supabase 대시보드에만 입력합니다.

---

## 5단계. Supabase에 Google 로그인 연결

1. Supabase → **Authentication → Sign In / Providers → Google**
   - **Enable Sign in with Google** 켜기
   - Client IDs: 4단계의 클라이언트 ID
   - Client Secret: 4단계의 보안 비밀번호
   - 화면의 **Callback URL** 이 4단계 리디렉션 URI 와 같은지 확인 → **Save**
2. **Authentication → URL Configuration**
   - Site URL: 지금은 `http://localhost:5173` (배포 후 `https://<내-앱>.vercel.app` 로 변경)
   - Redirect URLs 에 추가:
     - `http://localhost:5173/auth/callback`
     - (배포 후) `https://<내-앱>.vercel.app/auth/callback`
3. 다시 진단:
   ```bash
   npm run check:supabase
   ```
   → "모든 진단 통과 ✅"

---

## 6단계. 앱에서 Google 로그인 확인

```bash
npm run dev
```
1. http://localhost:5173 → **Google로 시작하기** (이제 활성화됨)
2. Google 계정 선택 → 앱으로 돌아와 **온보딩** 화면 → 입력 완료 → 추천·로드맵·계획 생성
3. 새로고침(F5) → 같은 데이터 유지 확인
4. Supabase **Table Editor → study_tasks** 에서 내 데이터가 저장된 것 확인

자주 나는 오류:
| 증상 | 원인 / 해결 |
|---|---|
| `redirect_uri_mismatch` (Google 화면) | 4단계 리디렉션 URI 가 Supabase Callback URL 과 다름 |
| Google 화면 "액세스 차단됨: 앱이 테스트 중" | 4단계 테스트 사용자에 해당 계정 추가 |
| 로그인 후 `localhost:3000` 등 엉뚱한 주소로 이동 | 5단계 Redirect URLs 에 `/auth/callback` 주소 누락 |
| "프로필이 아직 생성되지 않았습니다" | 마이그레이션의 트리거가 생성되기 전에 가입한 계정 → Authentication → Users 에서 해당 사용자 삭제 후 다시 로그인 |
| 데이터 저장 시 "권한이 없습니다" | 마이그레이션을 일부만 실행함 → 새 프로젝트에서 2단계 다시 |

---

## 7단계. 사용자별 저장·새로고침 유지 자동 테스트

Google 로그인은 브라우저가 필요하므로, 자동 테스트는 **테스트 전용 이메일 계정 2개**로 같은 저장 코드를 실행합니다.

1. Supabase → **Authentication → Sign In / Providers → Email** 이 켜져 있는지 확인 (기본값 켜짐)
2. **Authentication → Users → Add user → Create new user**
   - `test-a@certiplan.test` / 임의 비밀번호, **Auto Confirm User 체크**
   - `test-b@certiplan.test` / 임의 비밀번호, **Auto Confirm User 체크**
3. `.env.local` 에 추가:
   ```
   TEST_USER_A_EMAIL=test-a@certiplan.test
   TEST_USER_A_PASSWORD=...
   TEST_USER_B_EMAIL=test-b@certiplan.test
   TEST_USER_B_PASSWORD=...
   ```
4. 실행:
   ```bash
   npm run test:supabase
   ```
   검증 항목: 가입 트리거로 프로필 생성 → 온보딩 저장 → 로드맵·SQLD 계획 생성 → 완료 체크·실제 시간 저장 → **새 세션으로 다시 로그인해도 유지** → B는 A 데이터 조회·수정 불가 → 권한 상승 차단 → 테스트 데이터 정리

> 테스트 계정은 실서비스 사용자와 섞이지 않도록 테스트 후 Authentication → Users 에서 삭제해도 됩니다. 이메일 로그인 화면은 앱에 노출되지 않으므로(앱은 Google 로그인만 제공) 일반 사용자에게는 영향이 없습니다.

---

## 8단계. 관리자 지정, Vercel 배포

**관리자 지정** (본인 Google 계정으로 1회 로그인한 뒤 SQL Editor):
```sql
update public.profiles set role = 'admin'
where id = (select id from auth.users where email = '내구글이메일@gmail.com');
```
앱을 새로고침하면 사이드바/마이페이지에 **관리자** 메뉴가 나타납니다. 일반 사용자는 앱에서 스스로 관리자가 될 수 없습니다(DB 트리거로 차단).

**Vercel 배포**: README 7절 → 배포 후 도메인을 4단계(JavaScript 원본)와 5단계(Site URL, Redirect URLs)에 추가.

---

## 데모 모드와 실제 계정 데이터 분리

| 항목 | 데모 모드 | 실제 계정 (Google) |
|---|---|---|
| 저장 위치 | 브라우저 localStorage (`certiplan.demo.*`) | Supabase PostgreSQL |
| 사용자 ID | 고정 문자열 `demo-user` (UUID 아님) | Supabase `auth.users` UUID |
| 데이터 접근 코드 | `LocalRepository` | `SupabaseRepository` |
| 자격증 카탈로그 | 브라우저 내 사본 (관리자 화면 수정도 브라우저에만) | DB `certifications` 등 |

섞이지 않도록 하는 장치:
- 데모 데이터는 **브라우저에서만 생성**되며 서버로 전송하는 코드가 없습니다. `seed.sql` 에는 카탈로그만 있고 사용자 데이터(데모 계획 등)는 없습니다.
- 데모 사용자 ID는 UUID가 아니고, DB의 모든 사용자 테이블은 `user_id = auth.uid()`(RLS) + UUID 외래키를 요구하므로, 만약 실수로 전송되더라도 DB가 거부합니다.
- 데모 체험 중에는 브라우저에 남아 있는 Google 로그인 세션이 있어도 실제 계정으로 자동 전환하지 않습니다.
- 데모 ↔ 실제 계정, 계정 ↔ 계정 전환 시 이전 세션의 늦게 끝난 데이터 불러오기 결과는 버려집니다.
- 로그아웃 시 화면의 사용자 데이터를 즉시 비웁니다.
- 데모 체험은 언제든 시작 화면의 **데모 체험하기**로 다시 이용할 수 있고, 설정 → 데모 데이터 초기화로 처음 상태로 되돌릴 수 있습니다.
