// 초기 카탈로그 데이터 (단일 원본).
// - supabase/seed.sql 은 `npm run gen:seed` 로 이 파일에서 생성된다.
// - 학습 시간·단원 구성은 공식 정보가 아닌 "서비스 추정치"다 (hours_is_estimate = true).
// - 응시 자격·시험 일정·응시료는 검증된 값만 넣는다. 확인하지 못한 값은 null → 화면에 '확인 필요'로 표시.
// - verified_at 은 관리자가 공식 홈페이지에서 확인한 날짜를 입력할 때까지 null 로 둔다.
import type {
  Catalog,
  Company,
  CompanyJobRole,
  Certification,
  CertificationJobRole,
  CertificationRelation,
  CertificationTopic,
  JobPosting,
  JobRole,
} from '../domain/types'

export const JOB_ROLES: JobRole[] = [
  { id: 'software_dev', name: '소프트웨어 개발자', description: '웹·앱·서버 등 소프트웨어를 설계하고 구현합니다.', required_skills: ['프로그래밍 언어', '자료구조·알고리즘', '데이터베이스', '버전 관리(Git)', '소프트웨어 설계'], sort_order: 1 },
  { id: 'data_analyst', name: '데이터 분석가', description: '데이터를 수집·가공·분석해 의사결정을 지원합니다.', required_skills: ['SQL', '통계 기초', 'Python/R', '데이터 시각화', '비즈니스 이해'], sort_order: 2 },
  { id: 'data_engineer', name: '데이터 엔지니어', description: '데이터 파이프라인과 저장소를 구축·운영합니다.', required_skills: ['SQL·데이터 모델링', 'ETL/파이프라인', '분산 처리', 'Linux', '클라우드 데이터 서비스'], sort_order: 3 },
  { id: 'security', name: '정보보안 전문가', description: '시스템·네트워크·애플리케이션의 보안을 설계하고 점검합니다.', required_skills: ['네트워크 보안', '시스템 보안', '보안 관제', '취약점 분석', '보안 관련 법규'], sort_order: 4 },
  { id: 'system_engineer', name: '시스템 엔지니어', description: '서버·운영체제·미들웨어를 구축하고 운영합니다.', required_skills: ['Linux/Unix', '서버 운영', '스크립트', '가상화', '모니터링'], sort_order: 5 },
  { id: 'network_engineer', name: '네트워크 엔지니어', description: '네트워크 장비와 인프라를 설계·구축·운영합니다.', required_skills: ['TCP/IP', '라우팅·스위칭', '네트워크 장비', '네트워크 보안', '장애 대응'], sort_order: 6 },
  { id: 'cloud_engineer', name: '클라우드 엔지니어', description: '클라우드 인프라를 설계하고 자동화합니다.', required_skills: ['클라우드 서비스', 'Linux', '컨테이너', 'IaC', '네트워크 기초'], sort_order: 7 },
  { id: 'it_planner', name: 'IT 기획자', description: 'IT 서비스와 프로젝트를 기획하고 관리합니다.', required_skills: ['서비스 기획', '요구사항 분석', '데이터 기반 의사결정', '문서화', '프로젝트 관리'], sort_order: 8 },
  { id: 'is_manager', name: '정보시스템 관리자', description: '조직의 정보시스템과 데이터베이스를 관리합니다.', required_skills: ['정보시스템 운영', '데이터베이스 관리', '보안 기초', 'IT 자산 관리', '사용자 지원'], sort_order: 9 },
  { id: 'public_it', name: 'IT 분야 공기업 취업 준비', description: '공기업·공공기관 전산직 채용을 준비합니다.', required_skills: ['전공 지식(전산)', '국가기술자격', 'NCS 직업기초능력', '사무 자동화', '데이터베이스'], sort_order: 10 },
]

type CertSeed = Omit<Certification, 'is_active' | 'verified_at' | 'hours_is_estimate' | 'source_name' | 'collection_method' | 'verification_status'> & {
  topics: Array<[title: string, hours: number, description?: string]>
  roles: Record<string, number>
}

const CERT_SEEDS: CertSeed[] = [
  {
    id: 'info_engineer', name: '정보처리기사', short_name: '정처기', provider: '한국산업인력공단 (Q-Net)', category: 'national',
    description: '소프트웨어 설계·개발, 데이터베이스, 정보시스템 구축 관리 전반을 평가하는 대표적인 IT 국가기술자격입니다.',
    difficulty: 4, estimated_study_hours: 160, eligibility: null,
    exam_subjects: ['소프트웨어 설계', '소프트웨어 개발', '데이터베이스 구축', '프로그래밍 언어 활용', '정보시스템 구축 관리'],
    exam_schedule_note: null, exam_fee_note: null, official_url: 'https://www.q-net.or.kr',
    major_keywords: ['컴퓨터', '소프트웨어', '정보', '전산', 'IT', '전자', '인공지능'],
    recommend_reason: 'IT 직군 전반에서 기본 역량을 증명하는 대표 국가기술자격으로, 공기업 전산직 가산점 대상으로 자주 활용됩니다.',
    roles: { software_dev: 95, public_it: 95, is_manager: 85, system_engineer: 70, it_planner: 70, data_engineer: 70, cloud_engineer: 65, security: 60, data_analyst: 55, network_engineer: 50 },
    topics: [
      ['요구사항 확인과 UML', 14], ['화면·인터페이스 설계', 10], ['애플리케이션 설계와 디자인 패턴', 14],
      ['자료구조와 알고리즘', 16], ['테스트와 배포·형상 관리', 12], ['데이터베이스 설계와 정규화', 18],
      ['SQL 활용', 16], ['프로그래밍 언어(C·Java·Python)', 22], ['운영체제와 네트워크 기초', 16],
      ['소프트웨어 개발 방법론과 보안', 12], ['필기 기출 문제 풀이', 10],
    ],
  },
  {
    id: 'info_industrial', name: '정보처리산업기사', short_name: '정처산기', provider: '한국산업인력공단 (Q-Net)', category: 'national',
    description: '정보시스템 기반 기술, 프로그래밍, 데이터베이스 활용 능력을 평가하는 국가기술자격입니다.',
    difficulty: 3, estimated_study_hours: 110, eligibility: null,
    exam_subjects: [], exam_schedule_note: null, exam_fee_note: null, official_url: 'https://www.q-net.or.kr',
    major_keywords: ['컴퓨터', '소프트웨어', '정보', '전산', 'IT', '전자'],
    recommend_reason: '정보처리기사보다 범위가 좁아 IT 기초 역량을 먼저 정리하고 싶은 경우에 적합합니다.',
    roles: { software_dev: 70, public_it: 70, is_manager: 65, system_engineer: 55, it_planner: 50 },
    topics: [
      ['정보시스템 기반 기술', 18], ['운영체제와 네트워크', 16], ['프로그래밍 언어 활용', 24],
      ['데이터베이스 기초', 16], ['SQL 활용', 16], ['필기 기출 문제 풀이', 20],
    ],
  },
  {
    id: 'sqld', name: 'SQL 개발자 (SQLD)', short_name: 'SQLD', provider: '한국데이터산업진흥원', category: 'national_private',
    description: '데이터 모델링의 기본 지식과 SQL 작성 능력을 평가하는 국가공인 자격입니다.',
    difficulty: 2, estimated_study_hours: 50, eligibility: '제한 없음',
    exam_subjects: ['데이터 모델링의 이해', 'SQL 기본 및 활용'],
    exam_schedule_note: null, exam_fee_note: null, official_url: 'https://www.dataq.or.kr',
    major_keywords: ['컴퓨터', '소프트웨어', '정보', '통계', '데이터', '산업공학', '경영정보'],
    recommend_reason: '데이터를 다루는 거의 모든 직무에서 요구하는 SQL 역량을 짧은 기간에 증명할 수 있습니다.',
    roles: { data_analyst: 90, data_engineer: 90, software_dev: 75, is_manager: 65, public_it: 60, it_planner: 50, cloud_engineer: 40 },
    topics: [
      ['데이터 모델링의 이해 (엔터티·속성·관계)', 6], ['데이터 모델과 성능 (정규화·반정규화)', 6],
      ['SQL 기본 (SELECT·WHERE·함수)', 8], ['조인과 집합 연산자', 7], ['서브쿼리·그룹 함수·윈도우 함수', 8],
      ['DML·TCL·DDL·DCL', 5], ['계층형 질의와 PIVOT', 4], ['기출 문제 풀이', 6],
    ],
  },
  {
    id: 'sqlp', name: 'SQL 전문가 (SQLP)', short_name: 'SQLP', provider: '한국데이터산업진흥원', category: 'national_private',
    description: '데이터 모델링, SQL 고급 활용 및 튜닝 능력을 평가하는 국가공인 자격입니다.',
    difficulty: 4, estimated_study_hours: 120, eligibility: null,
    exam_subjects: ['데이터 모델링의 이해', 'SQL 기본 및 활용', 'SQL 고급 활용 및 튜닝'],
    exam_schedule_note: null, exam_fee_note: null, official_url: 'https://www.dataq.or.kr',
    major_keywords: ['컴퓨터', '소프트웨어', '정보', '데이터'],
    recommend_reason: 'SQLD 이후 단계로, 대용량 데이터 처리와 쿼리 튜닝 역량을 증명할 수 있습니다.',
    roles: { data_engineer: 85, is_manager: 60, software_dev: 55, data_analyst: 55 },
    topics: [
      ['데이터 모델링 심화', 14], ['고급 SQL 활용', 18], ['아키텍처 기반 튜닝 원리', 16],
      ['인덱스 튜닝', 18], ['조인 튜닝', 16], ['고급 SQL 튜닝', 14], ['Lock과 트랜잭션 동시성 제어', 10], ['실기(서술형) 문제 풀이', 14],
    ],
  },
  {
    id: 'adsp', name: '데이터분석 준전문가 (ADsP)', short_name: 'ADsP', provider: '한국데이터산업진흥원', category: 'national_private',
    description: '데이터 이해, 분석 기획, 통계·데이터 마이닝 기초를 평가하는 국가공인 자격입니다.',
    difficulty: 2, estimated_study_hours: 60, eligibility: '제한 없음',
    exam_subjects: ['데이터 이해', '데이터 분석 기획', '데이터 분석'],
    exam_schedule_note: null, exam_fee_note: null, official_url: 'https://www.dataq.or.kr',
    major_keywords: ['통계', '데이터', '경영', '경제', '산업공학', '수학', '정보'],
    recommend_reason: '데이터 분석 직무 입문용 자격으로, 분석 기획과 통계 기초를 체계적으로 정리할 수 있습니다.',
    roles: { data_analyst: 95, data_engineer: 70, it_planner: 60, public_it: 55 },
    topics: [
      ['데이터의 이해', 8], ['데이터의 가치와 미래', 4], ['데이터 사이언스와 전략 인사이트', 4],
      ['분석 기획 방향성과 방법론', 8], ['분석 과제 발굴과 마스터 플랜', 6], ['R 기초와 데이터 마트', 8],
      ['통계 분석', 10], ['정형 데이터 마이닝', 12],
    ],
  },
  {
    id: 'adp', name: '데이터분석 전문가 (ADP)', short_name: 'ADP', provider: '한국데이터산업진흥원', category: 'national_private',
    description: '데이터 처리, 분석 기획, 고급 분석과 시각화 역량을 평가하는 국가공인 자격입니다.',
    difficulty: 5, estimated_study_hours: 250, eligibility: null,
    exam_subjects: ['데이터 이해', '데이터 처리 기술 이해', '데이터 분석 기획', '데이터 분석', '데이터 시각화'],
    exam_schedule_note: null, exam_fee_note: null, official_url: 'https://www.dataq.or.kr',
    major_keywords: ['통계', '데이터', '수학', '산업공학', '컴퓨터'],
    recommend_reason: '데이터 분석 분야 최상위 자격으로, 실무형 분석 프로젝트 수행 능력을 증명할 수 있습니다.',
    roles: { data_analyst: 90, data_engineer: 70 },
    topics: [
      ['데이터 이해와 분석 기획', 24], ['데이터 처리 기술 (ETL·분산 처리)', 30], ['통계 분석 심화', 40],
      ['머신러닝·정형 데이터 마이닝', 50], ['비정형 데이터 마이닝', 30], ['데이터 시각화', 20], ['실기(분석 프로젝트) 연습', 56],
    ],
  },
  {
    id: 'computer1', name: '컴퓨터활용능력 1급', short_name: '컴활 1급', provider: '대한상공회의소', category: 'national',
    description: '스프레드시트와 데이터베이스(사무 자동화) 활용 능력을 평가하는 국가기술자격입니다.',
    difficulty: 3, estimated_study_hours: 80, eligibility: '제한 없음',
    exam_subjects: ['컴퓨터 일반', '스프레드시트 일반', '데이터베이스 일반'],
    exam_schedule_note: null, exam_fee_note: null, official_url: 'https://license.korcham.net',
    major_keywords: ['경영', '행정', '회계', '정보', '산업공학'],
    recommend_reason: '공공기관·기업 사무 직무에서 폭넓게 인정되며, 엑셀·액세스 실무 능력을 증명합니다.',
    roles: { public_it: 85, it_planner: 70, is_manager: 55, data_analyst: 50 },
    topics: [
      ['컴퓨터 일반', 12], ['스프레드시트 함수', 14], ['스프레드시트 분석·매크로', 12],
      ['데이터베이스(액세스) 기초', 12], ['액세스 폼·보고서·쿼리', 14], ['실기 기출 연습', 16],
    ],
  },
  {
    id: 'computer2', name: '컴퓨터활용능력 2급', short_name: '컴활 2급', provider: '대한상공회의소', category: 'national',
    description: '스프레드시트 활용 능력을 평가하는 국가기술자격입니다.',
    difficulty: 2, estimated_study_hours: 40, eligibility: '제한 없음',
    exam_subjects: ['컴퓨터 일반', '스프레드시트 일반'],
    exam_schedule_note: null, exam_fee_note: null, official_url: 'https://license.korcham.net',
    major_keywords: ['경영', '행정', '회계', '정보'],
    recommend_reason: '엑셀 활용 능력을 빠르게 증명할 수 있는 입문용 자격입니다.',
    roles: { public_it: 55, it_planner: 50, is_manager: 35 },
    topics: [['컴퓨터 일반', 10], ['스프레드시트 기본·함수', 12], ['차트·데이터 관리', 8], ['실기 기출 연습', 10]],
  },
  {
    id: 'info_security', name: '정보보안기사', short_name: '정보보안기사', provider: '한국방송통신전파진흥원 (KCA)', category: 'national',
    description: '시스템·네트워크·애플리케이션 보안과 정보보안 관리·법규를 평가하는 국가기술자격입니다.',
    difficulty: 5, estimated_study_hours: 200, eligibility: null,
    exam_subjects: ['시스템 보안', '네트워크 보안', '애플리케이션 보안', '정보보안 일반', '정보보안 관리 및 법규'],
    exam_schedule_note: null, exam_fee_note: null, official_url: null,
    major_keywords: ['보안', '컴퓨터', '정보', '네트워크', '소프트웨어'],
    recommend_reason: '정보보안 직무의 핵심 자격으로, 보안 전반에 대한 이론과 실무 지식을 증명합니다.',
    roles: { security: 98, network_engineer: 65, system_engineer: 60, public_it: 60, is_manager: 60, cloud_engineer: 55 },
    topics: [
      ['시스템 보안', 34], ['네트워크 보안', 34], ['애플리케이션 보안', 30], ['정보보안 일반 (암호·인증)', 30],
      ['정보보안 관리 및 법규', 32], ['실기 서술형 대비', 40],
    ],
  },
  {
    id: 'linux2', name: '리눅스마스터 2급', short_name: '리눅스마스터', provider: '한국정보통신진흥협회 (KAIT)', category: 'national_private',
    description: '리눅스 시스템 운영과 관리 능력을 평가하는 국가공인 자격입니다.',
    difficulty: 2, estimated_study_hours: 60, eligibility: '제한 없음',
    exam_subjects: ['리눅스 일반', '리눅스 운영 및 관리', '리눅스 활용'],
    exam_schedule_note: null, exam_fee_note: null, official_url: 'https://www.ihd.or.kr',
    major_keywords: ['컴퓨터', '정보', '소프트웨어', '전자', '네트워크'],
    recommend_reason: '서버·클라우드 직무의 기본인 리눅스 운영 역량을 증명할 수 있습니다.',
    roles: { system_engineer: 90, cloud_engineer: 80, security: 60, network_engineer: 55, data_engineer: 50, software_dev: 45 },
    topics: [
      ['리눅스 개요와 설치', 6], ['파일 시스템과 명령어', 12], ['사용자·권한 관리', 8],
      ['프로세스와 패키지 관리', 10], ['셸 스크립트와 X 윈도', 8], ['네트워크 서비스 운영', 10], ['기출 문제 풀이', 6],
    ],
  },
  {
    id: 'network2', name: '네트워크관리사 2급', short_name: '네트워크관리사', provider: '한국정보통신자격협회 (ICQA)', category: 'national_private',
    description: '네트워크 이론과 장비 운용, 서버 운영체제 활용 능력을 평가하는 국가공인 자격입니다.',
    difficulty: 2, estimated_study_hours: 60, eligibility: '제한 없음',
    exam_subjects: ['TCP/IP', '네트워크 일반', 'NOS', '네트워크 운용기기'],
    exam_schedule_note: null, exam_fee_note: null, official_url: 'https://www.icqa.or.kr',
    major_keywords: ['정보통신', '네트워크', '전자', '컴퓨터', '정보'],
    recommend_reason: '네트워크 직무 입문 자격으로 TCP/IP와 장비 운용의 기초를 다질 수 있습니다.',
    roles: { network_engineer: 90, system_engineer: 65, security: 55, cloud_engineer: 50, is_manager: 45 },
    topics: [['TCP/IP', 14], ['네트워크 일반', 12], ['NOS (Windows Server·Linux)', 14], ['네트워크 운용기기', 10], ['실기 대비', 10]],
  },
  {
    id: 'bigdata', name: '빅데이터분석기사', short_name: '빅분기', provider: '한국데이터산업진흥원', category: 'national',
    description: '빅데이터 분석 기획, 탐색, 모델링, 결과 해석 역량을 평가하는 국가기술자격입니다.',
    difficulty: 4, estimated_study_hours: 150, eligibility: null,
    exam_subjects: ['빅데이터 분석 기획', '빅데이터 탐색', '빅데이터 모델링', '빅데이터 결과 해석'],
    exam_schedule_note: null, exam_fee_note: null, official_url: 'https://www.dataq.or.kr',
    major_keywords: ['통계', '데이터', '컴퓨터', '수학', '산업공학'],
    recommend_reason: '데이터 분야 국가기술자격으로, 분석 기획부터 모델링·해석까지 전 과정을 다룹니다.',
    roles: { data_analyst: 85, data_engineer: 80, public_it: 65 },
    topics: [
      ['빅데이터 분석 기획', 20], ['데이터 전처리와 탐색', 24], ['통계 기법', 22], ['분석 모형 설계와 머신러닝', 30],
      ['분석 결과 해석과 시각화', 18], ['실기 (Python/R) 작업형 연습', 36],
    ],
  },
]

export const CERT_RELATIONS: CertificationRelation[] = [
  { certification_id: 'sqlp', related_id: 'sqld', relation: 'prerequisite' },
  { certification_id: 'adp', related_id: 'adsp', relation: 'prerequisite' },
  { certification_id: 'bigdata', related_id: 'adsp', relation: 'prerequisite' },
  { certification_id: 'sqlp', related_id: 'sqld', relation: 'supersedes' },
  { certification_id: 'adp', related_id: 'adsp', relation: 'supersedes' },
  { certification_id: 'computer1', related_id: 'computer2', relation: 'supersedes' },
  { certification_id: 'info_engineer', related_id: 'info_industrial', relation: 'supersedes' },
]

export const CERTIFICATIONS: Certification[] = CERT_SEEDS.map(({ topics: _t, roles: _r, ...c }) => ({
  ...c,
  hours_is_estimate: true,
  verified_at: null,
  is_active: true,
  // REQ-DAT-005: 팀 조사 데이터. 공식 홈페이지 확인 전까지 '미확인'
  source_name: '팀 내부 조사 (공식 홈페이지 확인 필요)',
  collection_method: 'seed' as const,
  verification_status: 'unverified' as const,
}))

export const CERT_JOB_ROLES: CertificationJobRole[] = CERT_SEEDS.flatMap((c) =>
  Object.entries(c.roles).map(([job_role_id, relevance_score]) => ({ certification_id: c.id, job_role_id, relevance_score })),
)

export const CERT_TOPICS: CertificationTopic[] = CERT_SEEDS.flatMap((c) =>
  c.topics.map(([title, hours, description], i) => ({
    id: `${c.id}-${String(i + 1).padStart(2, '0')}`,
    certification_id: c.id,
    title,
    description: description ?? '',
    estimated_minutes: Math.round(hours * 60),
    sequence_order: i + 1,
  })),
)

// 채용 정보 — 실시간 수집 API 미연동 상태이므로 모든 항목은 '샘플(가상 기업)' 데이터다.
export const SAMPLE_JOB_POSTINGS: JobPosting[] = [
  { id: '00000000-0000-4000-8000-000000000101', company_id: '00000000-0000-4000-8000-000000000201', company: '(샘플) 가나핀테크', title: '데이터 분석가 (신입)', job_role_id: 'data_analyst', requirements: ['SQL 활용 능력', 'Python 또는 R', '통계 기초', '대시보드 작성 경험'], related_certification_ids: ['sqld', 'adsp'], url: null, deadline: null, source: 'sample', verified_at: null },
  { id: '00000000-0000-4000-8000-000000000102', company_id: '00000000-0000-4000-8000-000000000202', company: '(샘플) 다라클라우드', title: '클라우드 인프라 엔지니어', job_role_id: 'cloud_engineer', requirements: ['Linux 서버 운영', '컨테이너 기초', '네트워크 이해', '스크립트 작성'], related_certification_ids: ['linux2', 'network2'], url: null, deadline: null, source: 'sample', verified_at: null },
  { id: '00000000-0000-4000-8000-000000000103', company_id: '00000000-0000-4000-8000-000000000203', company: '(샘플) 마바소프트', title: '백엔드 개발자 (주니어)', job_role_id: 'software_dev', requirements: ['Java 또는 Python', 'RDBMS·SQL', 'REST API 설계', 'Git 협업'], related_certification_ids: ['info_engineer', 'sqld'], url: null, deadline: null, source: 'sample', verified_at: null },
  { id: '00000000-0000-4000-8000-000000000104', company_id: '00000000-0000-4000-8000-000000000204', company: '(샘플) 사아시큐리티', title: '보안 관제 요원', job_role_id: 'security', requirements: ['네트워크·시스템 보안 지식', '로그 분석', '보안 장비 이해', '교대 근무 가능'], related_certification_ids: ['info_security', 'network2', 'linux2'], url: null, deadline: null, source: 'sample', verified_at: null },
  { id: '00000000-0000-4000-8000-000000000105', company_id: '00000000-0000-4000-8000-000000000205', company: '(샘플) 자차공사', title: '전산직 신입사원', job_role_id: 'public_it', requirements: ['전산 전공 지식', 'NCS 직업기초능력', '정보처리기사 등 관련 자격'], related_certification_ids: ['info_engineer', 'computer1'], url: null, deadline: null, source: 'sample', verified_at: null },
  { id: '00000000-0000-4000-8000-000000000106', company_id: '00000000-0000-4000-8000-000000000206', company: '(샘플) 카타데이터랩', title: '데이터 엔지니어', job_role_id: 'data_engineer', requirements: ['SQL·데이터 모델링', 'ETL 파이프라인', 'Linux', '분산 처리 기초'], related_certification_ids: ['sqld', 'sqlp', 'bigdata', 'linux2'], url: null, deadline: null, source: 'sample', verified_at: null },
]


// REQ-JOB-004: 기업 정보 — 실제 기업 정보가 아닌 가상 '샘플' 기업 (verification_status = 'sample')
export const SAMPLE_COMPANIES: Company[] = [
  { id: '00000000-0000-4000-8000-000000000201', name: '(샘플) 가나핀테크', industry: '핀테크', description: '결제·자산관리 서비스를 운영하는 가상 핀테크 기업', homepage_url: null, source_name: '팀 작성 샘플 (실제 기업 아님)', source_url: null, verification_status: 'sample', verified_at: null },
  { id: '00000000-0000-4000-8000-000000000202', name: '(샘플) 다라클라우드', industry: '클라우드 서비스', description: '기업용 클라우드 인프라를 제공하는 가상 기업', homepage_url: null, source_name: '팀 작성 샘플 (실제 기업 아님)', source_url: null, verification_status: 'sample', verified_at: null },
  { id: '00000000-0000-4000-8000-000000000203', name: '(샘플) 마바소프트', industry: '소프트웨어', description: 'B2B 소프트웨어를 개발하는 가상 기업', homepage_url: null, source_name: '팀 작성 샘플 (실제 기업 아님)', source_url: null, verification_status: 'sample', verified_at: null },
  { id: '00000000-0000-4000-8000-000000000204', name: '(샘플) 사아시큐리티', industry: '정보보안', description: '보안 관제·컨설팅을 제공하는 가상 기업', homepage_url: null, source_name: '팀 작성 샘플 (실제 기업 아님)', source_url: null, verification_status: 'sample', verified_at: null },
  { id: '00000000-0000-4000-8000-000000000205', name: '(샘플) 자차공사', industry: '공공기관', description: '전산직을 채용하는 가상 공공기관', homepage_url: null, source_name: '팀 작성 샘플 (실제 기업 아님)', source_url: null, verification_status: 'sample', verified_at: null },
  { id: '00000000-0000-4000-8000-000000000206', name: '(샘플) 카타데이터랩', industry: '데이터 플랫폼', description: '데이터 플랫폼을 구축하는 가상 기업', homepage_url: null, source_name: '팀 작성 샘플 (실제 기업 아님)', source_url: null, verification_status: 'sample', verified_at: null },
]

export const SAMPLE_COMPANY_JOB_ROLES: CompanyJobRole[] = [
  { company_id: '00000000-0000-4000-8000-000000000201', job_role_id: 'data_analyst', required_skills: ['SQL 활용 능력', 'Python 또는 R', '통계 기초', '대시보드 작성 경험'] },
  { company_id: '00000000-0000-4000-8000-000000000201', job_role_id: 'data_engineer', required_skills: ['SQL·데이터 모델링', 'ETL 파이프라인'] },
  { company_id: '00000000-0000-4000-8000-000000000202', job_role_id: 'cloud_engineer', required_skills: ['Linux 서버 운영', '컨테이너 기초', '네트워크 이해', '스크립트 작성'] },
  { company_id: '00000000-0000-4000-8000-000000000202', job_role_id: 'system_engineer', required_skills: ['Linux 서버 운영', '모니터링'] },
  { company_id: '00000000-0000-4000-8000-000000000203', job_role_id: 'software_dev', required_skills: ['Java 또는 Python', 'RDBMS·SQL', 'REST API 설계', 'Git 협업'] },
  { company_id: '00000000-0000-4000-8000-000000000204', job_role_id: 'security', required_skills: ['네트워크·시스템 보안 지식', '로그 분석', '보안 장비 이해'] },
  { company_id: '00000000-0000-4000-8000-000000000204', job_role_id: 'network_engineer', required_skills: ['TCP/IP', '보안 장비 이해'] },
  { company_id: '00000000-0000-4000-8000-000000000205', job_role_id: 'public_it', required_skills: ['전산 전공 지식', 'NCS 직업기초능력', '정보처리기사 등 관련 자격'] },
  { company_id: '00000000-0000-4000-8000-000000000205', job_role_id: 'is_manager', required_skills: ['정보시스템 운영', '데이터베이스 관리'] },
  { company_id: '00000000-0000-4000-8000-000000000206', job_role_id: 'data_engineer', required_skills: ['SQL·데이터 모델링', 'ETL 파이프라인', 'Linux', '분산 처리 기초'] },
  { company_id: '00000000-0000-4000-8000-000000000206', job_role_id: 'data_analyst', required_skills: ['SQL', '데이터 시각화'] },
]

export const SEED_CATALOG: Catalog = {
  jobRoles: JOB_ROLES,
  certifications: CERTIFICATIONS,
  certJobRoles: CERT_JOB_ROLES,
  relations: CERT_RELATIONS,
  topics: CERT_TOPICS,
  jobPostings: SAMPLE_JOB_POSTINGS,
  companies: SAMPLE_COMPANIES,
  companyJobRoles: SAMPLE_COMPANY_JOB_ROLES,
  // REQ-NTF-005: 원서 접수 일정은 검증된 정보만 등록한다. 확인된 일정이 없으므로 비워 둔다 (관리자가 입력).
  examSchedules: [],
}
