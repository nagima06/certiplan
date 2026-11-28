# CertiPlan 프로젝트 현황

마지막 갱신: 2026-11-27 (요구사항 정의서 v2 반영)

## 요약
- 요구사항 53개 (정의서 52개 + 회의 요청서의 '학습 목표 재개' 1개): **구현 완료 43 · 일부 구현 9 · 미구현 1**
- 상세 추적표: [docs/REQUIREMENTS_TRACE.md](docs/REQUIREMENTS_TRACE.md) / 제출용 엑셀: `docs/requirements_trace.xlsx`
- 앱은 데모 모드에서 전체 기능이 동작하고, 실제 Supabase 에도 v2 마이그레이션이 적용되어 실서비스 모드 데이터 구조가 준비되었습니다.

## 이번 반영(v2) 신규·변경 기능
| ID | 기능 | 상태 |
|---|---|---|
| REQ-USR-003 | 필수 약관 동의 가입 절차, Google 계정당 프로필 1개 보장(`ensure_my_profile`), 기존 가입자 재동의 | 구현 완료 |
| REQ-USR-004 | 학년(1~4·졸업) | 구현 완료 |
| REQ-JOB-002 | 대표 희망 직무 1개 + 관심 직무(선택) | 구현 완료 |
| REQ-JOB-004 | 직무별 기업 정보 조회, 관리자 기업·관련 직무 관리 (현재 샘플 데이터만) | 구현 완료 |
| REQ-PLN-002 | 요일별 학습 가능 시간(0~12시간, 30분 단위) | 구현 완료 |
| REQ-PLN-006 | 시험일 변경 재계산 + 날짜별 변경 전후 비교 | 구현 완료 |
| REQ-PLN-008 | 재조정 승인 전 기존 계획 유지(자동 적용 → 제안 알림으로 변경) | 구현 완료 |
| REQ-PLN-009 | 계획 상세의 달성 가능성 분석 | 구현 완료 |
| REQ-PLN-010 | 학습 계획 일시 중지·재개(재계산, 시험일 경과 예외, 이력) | 구현 완료 |
| REQ-PRG-002 | 진도율을 항목 수 기준으로 변경 | 구현 완료 |
| REQ-PRG-003 / 006 | 미완료 학습 목록(우선순위·중요도), 학습 이력 | 구현 완료 |
| REQ-PRG-004 / 008 | 목표 완료 자동 처리·안내, 완료 목표 재개(남은 학습 / 새 복습) | 구현 완료 |
| REQ-PRG-005 | 주간 학습 리포트(요일별·시간대별·주간 달성률) | 구현 완료 |
| REQ-PRG-007 | 실제 학습 시간 여러 번 기록·합산 | 구현 완료 |
| REQ-NTF-005 / 006 | 원서 접수 D-3·D-1·당일(검증된 일정만), 시험 D-7·D-3·D-1 | 일부 구현 (앱 내 알림만 검증) |
| REQ-DAT-005 / 006 | 출처·수집 방식·검증 상태, 직무 편집, 기초 데이터 변경 이력 | 구현 완료 |
| REQ-QLT-007 | 푸시 발송 결과 기록·중복 방지 | 일부 구현 (발송 미검증) |
| REQ-QLT-008 | 문의·오류 제보, 관리자 처리 | 구현 완료 |

## 신규 데이터베이스 객체 (`supabase/migrations/20261127000000_requirements_v2.sql`)
- 테이블: `companies`, `company_job_roles`, `certification_exam_schedules`, `plan_status_events`, `study_time_logs`, `inquiries`, `push_delivery_log`, `catalog_change_log`
- 컬럼: `profiles(grade, primary_job_role_id, weekday_minutes, terms_agreed_at, terms_version)`, `study_plans(completed_at, completion_percent, paused_at)` + 상태 `paused`, `certifications(source_name, collection_method, verification_status)`, `job_roles(source_name, verified_at, updated_at)`, `job_postings(company_id, updated_at)`
- 함수·RPC: `ensure_my_profile`, `apply_plan_transition`, `save_profile`(교체), `valid_weekday_minutes`, `log_catalog_change`
- 트리거: 약관 없는 가입 완료 차단, 미완료 학습이 있으면 목표 완료 차단, 학습 시간 합산·범위 검사, 문의 내용·상태 보호, 기초 데이터 변경 이력
- 알림 종류 추가: `exam_d3`, `registration`, `goal_complete`, `inquiry`
- 기존 행 보존: 새 컬럼은 NULL 허용, 기존 행에 영향 줄 수 있는 제약은 `NOT VALID`

**적용 상태: 실제 Supabase 프로젝트에 적용 완료 (2026-11-27)** — init → v2 → seed 순서, `npm run check:supabase` 전 항목 통과, `companies` 6건(샘플). 로컬 PostgreSQL 16 에서도 동일 순서 재현·검증.

## 테스트 결과 (2026-11-27 직접 실행)
| 항목 | 결과 |
|---|---|
| 타입 검사(`tsc -b`) · ESLint | 오류 0 |
| 프로덕션 빌드 | 성공 |
| 단위 테스트 (Vitest) | 63개 통과 (기존 35 + 신규 28) |
| DB·RLS 테스트 (로컬 PostgreSQL 16, 마이그레이션 2개 + 시드) | 23개 통과 (기존 13 + 신규 10) |
| E2E (Playwright, iPhone 13 + 1440px, 데모 모드) | 23개 통과 (기존 15 + 신규 8, 신규 화면 포함 375px 가로 넘침 없음) |
| 실제 Supabase 연결 진단 | 전 항목 통과 (v2 적용 후) |
| 성능: 계획 생성 180일 | ADP 180일 계획 5초 이내 (단위 테스트) |
| 성능: 주요 조회 | 실제 Supabase: 단일 조회 p95 0.7~0.9초, 앱 카탈로그 전체 로딩 p95 ≈ 1.1초, 100% 3초 이내 (로그인 사용자 조회는 미측정) |
| 실제 Supabase 서버 통합 테스트 (`test:supabase`) | ✅ 13/13 — 프로필 1개 보장, 온보딩·계획·완료 저장, 재로그인 후 유지, 학습 시간 합산, 일시 중지·재개, 문의, 타 사용자 조회·수정 차단, 관리자 권한 상승 차단 (2026-11-28) |
| 실제 Supabase + 실제 앱 화면 E2E (`test:e2e:supabase`) | ✅ 8/8 — 약관·온보딩 저장, 추천→로드맵→계획 저장, 체크 DB 반영, 새로고침·새 브라우저 재로그인 후 유지, 타 사용자 분리, 데모 분리 (2026-11-28) |
| 실제 Google 로그인 | ✅ https://certiplan.vercel.app 에서 로그인 성공 — 본인 계정 + 팀원 계정 (2026-11-28, 사용자 확인) |
| 배포 번들 점검 | Supabase 설정 포함, 비밀 키 노출 0건, `/auth/callback`·PWA 파일 200 |
| Web Push 실제 발송 | **미검증** — VAPID·함수 배포 필요 |
| 모바일 실기기 | ✅ 사용자 휴대폰(실제 Google 계정)에서 로그인·사용 확인 (2026-11-28, 기종·OS 버전 미기재) — Android·iOS 양쪽과 지원 최소 버전은 팀 확정 후 추가 점검 필요 |

## 남은 외부 설정 작업 (사용자가 직접)
1. ~~v2 마이그레이션·seed 적용~~ — 완료 (2026-11-27)
2. ~~테스트 계정으로 실서버 테스트~~ — 완료 (13/13, 8/8)
3. ~~Vercel 배포·URL 등록·Google 로그인 확인~~ — 완료: https://certiplan.vercel.app (2026-11-28)
4. 시험·접수 일정: 공식 홈페이지 확인 후 관리자 화면에서 '확인됨'으로 등록 (확인 전에는 알림 없음)
5. 실제 기업 정보: 출처 확인 후 관리자 화면에서 등록 (현재 샘플만)
6. Web Push: VAPID 키 생성, `send-push` 함수 배포·Secrets 설정, 발송 확인
7. 지원 모바일 OS·최소 버전을 팀에서 확정하고 나머지 OS 실기기 점검 (사용자 휴대폰 1대는 확인 완료)
8. Google OAuth 앱 게시(현재 '테스트 중' — 테스트 사용자만 로그인 가능). 게시 시 브랜딩에 홈페이지·/privacy·/terms 링크 입력, 로고는 비워 두기(심사 불필요)
9. 회원 탈퇴 보관 기간(비활성화 기간)을 팀에서 확정 — 현재는 즉시 삭제
10. 외부 자격증 정보 자동 수집: 수집이 허용된 공식 API 확보 후 어댑터 구현
