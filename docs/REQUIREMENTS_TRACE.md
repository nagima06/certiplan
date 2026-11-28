# CertiPlan 요구사항 추적표 (초안)

> 자동 생성: `python3 scripts/gen_trace.py` · 원본 정의서: 팀 요구사항 정의서(2026-11 회의 확정본)

요약: 전체 53개 — 구현 완료 43 · 일부 구현 9 · 미구현 1

| ID | 요구정의명 | 출처 | 구현 상태 | 검증 | 구현 위치 | 테스트 | 비고 |
|---|---|---|---|---|---|---|---|
| REQ-USR-001 | 구글 계정 로그인 | 팀 내부 기획 | 구현 완료 | 검증됨 | AppStore.signInWithGoogle, AuthCallback, Supabase Auth | check:supabase(Google Provider·리디렉션 URI 확인), RLS 테스트, 배포 주소 수동 확인(2026-11-28) | https://certiplan.vercel.app 에서 실제 Google 계정 로그인 성공 |
| REQ-USR-002 | 로그아웃 | 팀 내부 기획 | 구현 완료 | 부분 검증 | AppStore.signOut, RequireUser | E2E(데모 종료), RLS(anon 차단) | 실서비스 로그아웃은 배포 후 확인 |
| REQ-USR-003 | 구글 계정 중복 확인 | 추가(팀 회의) | 구현 완료 | 검증됨(실서버) | profiles PK=auth.users.id, ensure_my_profile RPC, require_terms 트리거, Onboarding 약관 단계, TermsGate | rls-v2: ensure_my_profile 반복 호출 1개 유지·약관 미동의 가입 차단, E2E 약관 단계 | 실제 Supabase 에서 반복 호출해도 프로필 1개 확인 |
| REQ-USR-004 | 사용자 정보 등록 | 팀 내부 기획 | 구현 완료 | 검증됨 | profiles.grade(CHECK), Onboarding, Settings | rls-v2 grade CHECK, E2E 온보딩 |  |
| REQ-USR-005 | 회원 탈퇴 | 팀 내부 기획 | 일부 구현 | 검증됨(로컬 DB) | delete_my_account RPC, Settings | RLS 테스트(계정 삭제 cascade) | 현재 정책=즉시 영구 삭제. '비활성화 후 보관 기간' 단계는 미구현 — 보관 기간을 팀이 정하면 추가 |
| REQ-JOB-001 | ICT 직무 조회 | 팀 내부 기획 | 구현 완료 | 검증됨 | job_roles(10개), Onboarding, Info | 단위 테스트(직무 ≥3) |  |
| REQ-JOB-002 | 희망 직무 선택 | 팀 내부 기획 | 구현 완료 | 검증됨 | profiles.primary_job_role_id(대표 1개) + user_job_roles(관심, 선택) | 단위 테스트(대표 직무 우선순위), E2E 온보딩 | 대표 희망 직무 1개를 추천 기준으로 사용. 기존 복수 관심 직무는 보조 신호로 유지 |
| REQ-JOB-003 | 직무별 필요 역량 조회 | 팀 내부 기획 | 구현 완료 | 검증됨 | job_roles.required_skills, Info | 단위 테스트(역량 ≥3), 관리자 편집 시 3개 미만 저장 불가 |  |
| REQ-JOB-004 | 직무별 기업 정보 조회 | 추가(팀 회의) | 구현 완료 | 검증됨(로컬 DB·E2E) | companies, company_job_roles, job_postings.company_id, Info(기업 탭), AdminExtra | rls-v2(관리자만 수정·일반 조회), E2E(관리자 수정→조회) | 현재 데이터는 '샘플(가상 기업)'만 있음. 실제 기업은 관리자가 출처 확인 후 등록 |
| REQ-REC-001 | 직무별 자격증 추천 | 팀 내부 기획 | 구현 완료 | 검증됨 | domain/recommend.ts, Recommend | 단위 테스트(전 직무 ≥3개·이유) |  |
| REQ-REC-002 | 자격증 추천 우선순위 | 팀 내부 기획 | 구현 완료 | 검증됨 | 점수 5개 기준·세부 점수 막대 | 단위 테스트, E2E 시나리오 A |  |
| REQ-REC-003 | 보유 자격증 반영 | 팀 내부 기획 | 구현 완료 | 검증됨 | recommend(보유 제외·연계 점수), Recommend(취득 목록·미취득 배지) | 단위 테스트 |  |
| REQ-REC-004 | 자격증 상세 정보 조회 | 팀 내부 기획 | 구현 완료 | 부분 검증 | CertDetail(과목·응시자격·출처·확인일·접수 일정) | E2E 화면 렌더링 | 확인되지 않은 항목은 '확인 필요'로 표시. 공식 확인일은 모두 비어 있음 |
| REQ-PLN-001 | 학습 목표 설정 | 팀 내부 기획 | 구현 완료 | 검증됨 | PlanCreate 검증, study_plans CHECK(target>start) | 단위·RLS 테스트 |  |
| REQ-PLN-002 | 학습 가능 시간 설정 | 팀 내부 기획 | 구현 완료 | 검증됨 | profiles.weekday_minutes(CHECK), WeekdayMinutesEditor, capacity(DailyCap) | 단위(요일별 한도·0분 요일 제외), rls-v2(45분·750분 거부), E2E |  |
| REQ-PLN-003 | 현재 학습 수준 설정 | 팀 내부 기획 | 구현 완료 | 검증됨 | skill_level / plan.level CHECK | 단위 테스트 |  |
| REQ-PLN-004 | 자동 학습 계획 생성 | 팀 내부 기획 | 구현 완료 | 검증됨 | domain/planner.ts | 단위 테스트, E2E 시나리오 B·H |  |
| REQ-PLN-005 | 학습 계획 조회 | 팀 내부 기획 | 구현 완료 | 검증됨 | Calendar(월간·주간), PlanDetail | E2E |  |
| REQ-PLN-006 | 학습 계획 수정(시험일 변경 재조정) | 팀 내부 기획 + 추가 요청 | 구현 완료 | 검증됨 | domain/replan.ts, PlanDetail ReplanModal(날짜별 비교표) | 단위(완료 보존·비교 데이터), E2E 시나리오 F·REQ-PLN-006 |  |
| REQ-PLN-007 | 미완료 학습 자동 재조정 | 팀 내부 기획 | 구현 완료 | 검증됨 | domain/reschedule.ts, Reschedule | 단위 8개, E2E 시나리오 D·I |  |
| REQ-PLN-008 | 미완료 학습 재조정 승인 | 추가(팀 회의) | 구현 완료 | 검증됨 | Reschedule 미리보기·적용 버튼, 자동 적용 제거(제안 알림으로 변경) | E2E 시나리오 D | 이전 '자동 재조정' 설정은 승인 없이 적용되어 요구사항과 충돌 → 제안 알림으로 변경 |
| REQ-PLN-009 | 학습 목표 달성 가능성 안내 | 팀 내부 기획 | 구현 완료 | 검증됨 | PlanCreate 경고·대안, PlanDetail Feasibility | 단위(부족 시 제안), E2E 시나리오 I |  |
| REQ-PLN-010 | 학습 계획 일시 중지 및 재개 | 추가(팀 회의) | 구현 완료 | 검증됨(단위·로컬 DB·E2E) | domain/goal.ts(pause/resume), plan_status_events, apply_plan_transition RPC, PlanDetail | 단위 5개(재계산·부족 안내·시험일 경과 예외), rls-v2, E2E |  |
| REQ-PRG-001 | 학습 완료 기록 | 팀 내부 기획 | 구현 완료 | 검증됨 | study_tasks.status CHECK, TaskItem | E2E 시나리오 C·E |  |
| REQ-PRG-002 | 학습 진도율 조회 | 팀 내부 기획 | 구현 완료 | 검증됨 | domain/stats.progressOf | 단위 테스트 | 이전 '시간 기준' 계산을 정의서 기준(항목 수)으로 변경 |
| REQ-PRG-003 | 학습 이력 조회 | 팀 내부 기획 | 구현 완료 | 검증됨 | Tasks(학습 이력 탭) | E2E |  |
| REQ-PRG-004 | 학습 목표 완료 처리 | 추가(팀 회의) | 구현 완료 | 검증됨(단위·로컬 DB·E2E) | goal.completePlan, check_plan_completion 트리거, 완료 안내 알림 | 단위, rls-v2(미완료 있으면 완료 거부), E2E | 목표 완료와 자격증 취득은 별도 상태 |
| REQ-PRG-005 | 학습 리포트 제공 | 추가(정의서) | 구현 완료 | 검증됨 | stats.weeklyReport, Stats 주간 리포트 | 단위 테스트 |  |
| REQ-PRG-006 | 미완료 학습 목록 조회 | 추가(팀 회의) | 구현 완료 | 검증됨 | domain/unfinished.ts, Tasks | 단위(정렬·중요도), E2E | 우선순위: 지난 미완료(오래된 순) → 시험 임박 → 예정일 → 로드맵 순서 |
| REQ-PRG-007 | 실제 학습 시간 기록 | 추가(팀 회의) | 구현 완료 | 검증됨(단위·로컬 DB·E2E) | study_time_logs + 합산 트리거, TaskItem, Stats | 단위, rls-v2(합산·범위·소유자), E2E |  |
| REQ-PRG-008 | 학습 목표 재개 | 추가(팀 회의 요청서) | 구현 완료 | 검증됨(단위·E2E) | goal.computeReopen, ReopenModal | 단위 4개, E2E | 정의서에는 없고 회의 요청서에 있는 항목 |
| REQ-NTF-001 | 푸시 알림 수신 설정 | 팀 내부 기획 | 구현 완료 | 부분 검증 | Settings(시각 검증·권한 요청), profiles CHECK(NOT VALID) | 단위·rls-v2·E2E | 푸시 실제 수신은 미검증 |
| REQ-NTF-002 | 일일 학습 알림 | 팀 내부 기획 | 일부 구현 | 부분 검증 | 앱 내 알림(dedupe 일 1회), send-push 함수 | 단위 테스트 | 앱 내 알림 동작. 푸시 발송은 VAPID·함수 배포 후 미검증 |
| REQ-NTF-003 | 미완료 학습 알림 | 팀 내부 기획 | 일부 구현 | 부분 검증 | 앱 내 알림, send-push | 단위 테스트 | 푸시 미검증 |
| REQ-NTF-004 | 학습 일정 변경 알림 | 팀 내부 기획 | 일부 구현 | 부분 검증 | scheduleChangeNotification(dedupe=change id) | E2E 시나리오 D | 푸시 미검증 |
| REQ-NTF-005 | 자격증 접수 일정 알림 | 추가(팀 회의) | 일부 구현 | 검증됨(앱 내) | certification_exam_schedules(검증 상태), registrationReminders | 단위(검증 일정만·중복 키), rls-v2, E2E | 확인된 실제 접수 일정 데이터 없음(관리자 입력 필요). 푸시 미검증 |
| REQ-NTF-006 | 시험일 임박 알림 | 팀 내부 기획 | 일부 구현 | 검증됨(앱 내) | evaluateNotificationRules | 단위 테스트 | D-3 추가. 푸시 미검증 |
| REQ-DAT-001 | ICT 직무 기초 데이터 구축 | 팀 내부 기획 | 구현 완료 | 검증됨 | seed.sql(10개) | 단위 테스트 |  |
| REQ-DAT-002 | 자격증 기초 데이터 구축 | 팀 내부 기획 | 구현 완료 | 부분 검증 | seed.sql(12개), source_name | check:supabase | 응시자격·일정 일부 '확인 필요' |
| REQ-DAT-003 | 직무·자격증 연관 정보 관리 | 팀 내부 기획 | 구현 완료 | 검증됨 | certification_job_roles(59), recommend_reason | 단위 테스트 |  |
| REQ-DAT-004 | 자격증 학습 단원 데이터 관리 | 팀 내부 기획 | 구현 완료 | 검증됨 | certification_topics(82) | check:supabase | 학습 시간은 서비스 추정치로 표시 |
| REQ-DAT-005 | 정보 출처 및 갱신 이력 관리 | 팀 내부 기획 | 구현 완료 | 검증됨(로컬 DB) | certifications.source_name/collection_method/verification_status/verified_at, companies·schedules 검증 상태 | rls-v2 |  |
| REQ-DAT-006 | 기초 데이터 수정 | 팀 내부 기획 | 구현 완료 | 검증됨(로컬 DB) | is_admin RLS, updated_at 트리거, catalog_change_log, Admin 직무·자격증 편집 | RLS·rls-v2(변경 이력·일반 사용자 조회 불가) |  |
| REQ-EXT-001 | 외부 자격증 정보 자동 수집 | 팀 내부 기획 | 미구현 | 미검증 | sync-external-data 함수 틀, external_data_sources | - | 수집 구조만 있음. 허용된 공식 API 를 팀이 확보해야 함 |
| REQ-EXT-002 | 자격증 시험 일정 자동 갱신 | 팀 내부 기획 | 일부 구현 | 부분 검증 | schedules(pending_review→verified 승인), catalog_change_log | rls-v2 | 자동 수집·비교 로직은 미구현, 검증 후 반영·이력 보존 구조만 구현 |
| REQ-QLT-001 | 앱 응답 성능 | 팀 내부 기획 | 구현 완료 | 부분 검증 | perf:supabase | 카탈로그 조회 30회 p95 ≈ 0.7초, 100% 3초 이내 | 로그인 사용자 데이터 조회·실제 모바일망은 미측정 |
| REQ-QLT-002 | 학습 계획 생성 성능 | 팀 내부 기획 | 구현 완료 | 검증됨 | planner | 단위(ADP 180일 생성 < 5초) |  |
| REQ-QLT-003 | 개인정보 보호 | 팀 내부 기획 | 구현 완료 | 검증됨 | Supabase/Vercel HTTPS, OAuth(비밀번호 미저장), service_role 키 미노출 | check:supabase(키 종류), 배포 번들 검사(비밀 키 0건) | 배포 사이트 HTTPS 동작 확인 |
| REQ-QLT-004 | 접근 권한 관리 | 팀 내부 기획 | 구현 완료 | 검증됨(로컬 DB) | RLS 전 테이블 | rls 13 + rls-v2 10, 실서버 test:supabase 13/13·test:e2e:supabase 8/8 | 실제 Supabase 에서 타 사용자 조회·수정 차단 확인 |
| REQ-QLT-005 | 데이터 무결성 | 팀 내부 기획 | 구현 완료 | 검증됨 | CHECK·FK·트리거·원자적 RPC | RLS·rls-v2 |  |
| REQ-QLT-006 | 모바일 환경 지원 | 팀 내부 기획 | 일부 구현 | 부분 검증 | 반응형 PWA | E2E(iPhone 13 에뮬레이션, 375px 가로 넘침 없음), 사용자 휴대폰 실사용 확인(2026-11-28) | 휴대폰 1대 실사용 확인. 지원 OS·최소 버전 팀 확정 후 나머지 기기 점검 필요 |
| REQ-QLT-007 | 푸시 알림 안정성 | 팀 내부 기획 | 일부 구현 | 부분 검증 | push_delivery_log(성공 1회 유니크), send-push 실패 기록 | rls-v2(중복 성공 기록 거부) | send-push 실제 발송 미검증(배포·VAPID 필요) |
| REQ-QLT-008 | 사용자 문의 및 오류 제보 | 추가(팀 회의) | 구현 완료 | 검증됨(로컬 DB·E2E) | inquiries + RLS + guard 트리거, Support, AdminInquiries | rls-v2(본인만·상태 변경 관리자만), E2E |  |
