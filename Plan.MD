# Workflow Portal 구현 계획

## 1. 이해한 목표

사용자가 포털에서 Workflow의 단계를 자유롭게 구성하고, 전체 실행 흐름을 직접 만들고 한 번에 실행할 수 있는 시스템을 만든다.

핵심 개념은 다음과 같다.

- Workflow는 여러 단계를 순서대로 실행하는 전체 흐름이다.
- 단계는 고정된 기획/설계/검증/시뮬레이션 이름에 묶이지 않고 사용자가 직접 이름과 순서를 정의할 수 있다.
- 각 단계의 핵심 실행 주체는 Agent다.
- 외부 Agent는 REST 인터페이스를 가진 별도 서비스이며, 포털의 Agent 목록에서 등록/조회/수정/삭제한다.
- Agent의 원시 출력은 다음 Agent에 바로 전달하지 않도록 한다.
- Agent와 Agent 사이의 단계 전환을 Skill이 담당한다.
- Skill은 두 역할을 한다.
  - 한 Agent 출력의 형식을 다음 Agent 입력 형식으로 변환한다.
  - 변환 외에 REST API 호출, 조회, 검증, 파일 생성, 알림 등 필요한 부가 작업을 실행한다.
- 사용자는 Workflow를 구성한 뒤 전체 흐름을 실행하고, 각 단계와 노드의 입력·출력·실행 이력을 확인한다.

## 2. 현재 구현에서 이미 갖춘 기반

기존 구현을 보면 제안된 구조의 일부가 이미 만들어져 있다.

- [README.md](/Users/kkh/workspace/lge/workflow/README.md)는 포탈, API, 독립 REST Agent의 역할을 설명한다.
- [shared types](/Users/kkh/workspace/lge/workflow/packages/shared/src/index.ts)는 Workflow 단계와 Agent·Work·Skill 노드 타입을 정의한다.
- [Agent catalog](/Users/kkh/workspace/lge/workflow/apps/api/src/database/database.schema.ts)는 외부 REST Agent의 단계 유형, 이름, 서비스 주소, 실행 경로를 저장한다.
- [Agent registration DTO](/Users/kkh/workspace/lge/workflow/apps/api/src/portal/dto/create-agent.dto.ts)는 Agent의 단계 유형과 REST URL을 등록한다.
- [workflow definition DTO](/Users/kkh/workspace/lge/workflow/apps/api/src/portal/dto/workflow-definition.dto.ts)는 단계별 노드와 데이터 매핑을 검증한다.
- [workflow execution](/Users/kkh/workspace/lge/workflow/apps/api/src/portal/portal.service.ts)는 단계 순서대로 노드를 실행하고 실행 이력을 저장한다.
- [workflow builder](/Users/kkh/workspace/lge/workflow/apps/web/src/App.tsx)는 화면에서 Agent와 Work 노드를 추가, 삭제, 정렬하고 매핑을 편집한다.

다만 현재 구현은 다음 제약을 갖는다.

- 기존 구현의 UI와 예제에는 로봇 개발 템플릿이 남아 있을 수 있으나, 실제 Workflow는 자유롭게 구성된다.
- 노드는 Agent와 단순 Work로만 구성된다.
- Work는 값 선택과 JSON 필드 매핑만 수행하며 REST 호출이나 변환 로직을 등록형으로 실행하지 않는다.
- Agent는 이름, 설명, 기본 URL, 실행 경로만 관리하며 입력 스키마나 출력 스키마를 등록하지 않는다.
- Agent와 단계 간의 의존성은 하드코딩된 기본 입력 구성에 가깝다.
- 입력 매핑은 문자열 JSON 경로에 의존한다.
- 지식 Agent는 별도 컨텍스트 개념으로 추가되어 있으나 일반 재사용형 Skill과는 다르다.

## 3. 목표 구조

### 3.1 Workflow

Workflow는 최소한 다음 정보를 갖는 최상위 리소스로 정의한다.

- ID와 이름
- 설명
- 상태: draft, active, archived
- 버전
- 시작 입력 스키마
- 사용자 정의 단계 목록
- 생성/수정 시각

초기화할 때 기본 단계가 자동으로 강제되면 안 된다. 사용자가 단계와 노드를 하나도 없는 빈 Workflow를 만들고, 필요한 순서로 단계와 노드를 추가할 수 있어야 한다.

### 3.2 Stage

Stage는 Workflow 내의 논리적 단계다.

- ID
- 사용자 정의 이름
- 설명
- 순서
- 내부 노드 목록
- 입력 계약과 출력 계약
- 선택적 재시도 또는 실패 정책

예:

```text
기획 -> 요구사항 정리 -> 설계 -> 검증 -> 시뮬레이션 -> 구현
```

초기 버전에서는 각 Stage가 Agent 하나와 선택적 Skill 하나 이상을 순서대로 사용하는 직렬 구조로 제한하는 것이 안전하다.

### 3.3 Agent

Agent는 외부 REST 서비스의 실행 엔드포인트다.

등록 정보:

- ID
- 이름
- 설명
- 기본 URL
- 실행 경로
- HTTP method
- 입력 스키마
- 출력 스키마
- 요청 헤더 또는 인증 설정
- 타임아웃
- 활성 여부
- 선택적 문서 URL

외부 Agent는 포털이 특정 단계 이름을 강제하지 않는다. 대신 에이전트는 범용 실행 단위로 등록하고, Workflow의 각 Stage에 배치한다.

단계 유형 제약이 필요하다면 자유 형식 ID의 tags나 capability 목록으로 표현하고, 특정 다섯 단계 이름으로 제한하지 않는다.

현재의 built-in Agent는 외부 등록 Agent와 동일한 REST 실행 모델로 감싸는 것이 바람직하다.

### 3.4 Skill

Skill은 Agent 사이의 입력·출력 경계에 추가되는 재사용 가능한 실행 노드다.

등록 정보:

- ID
- 이름
- 설명
- 종류
- 입력 스키마
- 출력 스키마
- 구현 방식
- 환경 또는 설정값
- 활성 여부

Skill의 최소 구현 방식은 다음 범위로 나누는 것이 적절하다.

1. Mapping Skill
   - JSON 경로 추출
   - 필드 변환
   - 배열/객체 재구성
   - 기본값 적용
   - 템플릿 생성

2. Action Skill
   - REST API 호출
   - 인증 및 헤더 관리
   - 외부 조회
   - 검증
   - 알림
   - 파일 또는 산출물 생성

초기 버전에서는 Skill 구현을 임의 코드 배포가 아닌 포털이 관리하는 선언형 설정과 제한된 REST 호출로 제공한다. 이후 별도 확장형 런타임이 필요한 경우에만 서비스형 Skill을 도입한다.

### 3.5 Graph 노드 구성

사용자가 포털에서 구성하는 흐름은 다음 노드로 표현한다.

- Agent 노드
- Skill 노드
- 선택적 조건 분기 노드
- 선택적 병렬 노드

권장되는 직렬 기본 패턴은 다음과 같다.

```text
Workflow 입력
  -> Agent A
  -> Skill A-to-B
  -> Agent B
  -> Skill B-postprocess
  -> Workflow 출력
```

현재의 `Work` 노드는 삭제 또는 호환성을 위해 유지하되, 장기적으로는 `Skill` 노드로 통합한다. 값 매핑만 하는 Work는 Mapping Skill의 한 종류로 본다.

## 4. 데이터 경계와 실행 모델

### 4.1 공통 실행 컨텍스트

각 노드 실행 시 포털은 다음 컨텍스트를 보관한다.

- Workflow 실행 ID
- Workflow 및 Workflow 버전
- 현재 실행 노드 ID
- 원본 Workflow 입력
- 이전 노드들의 구조화된 출력
- 현재 사용자 또는 실행자 정보
- 지식 컨텍스트

각 노드의 입출력은 실제 JSON 데이터를 그대로 저장하되 민감한 값 마스킹과 크기 제한을 적용한다.

### 4.2 데이터 참조

문자열 경로만 사용하는 방식은 유지하되, 안정성 향상을 위해 다음 참조를 지원한다.

- `input.<path>`: Workflow 원본 입력
- `steps.<nodeId>.output.<path>`: 이전 노드 출력
- `steps.<nodeId>.artifacts.<path>`: 이전 노드 산출물
- `context.<path>`: 실행 메타데이터

초기 호환성을 위해 현재 경로인 `steps.<nodeId>.<field>`도 읽을 수 있게 한다.

### 4.3 Agent 실행

Agent를 실행하기 전에 포털은 다음 작업을 수행한다.

1. Agent의 URL과 실행 경로 검증
2. Agent 노드로 들어오는 입력 스키마 검증
3. 등록된 헤더와 인증 설정 적용
4. HTTP POST 또는 설정된 method로 호출
5. 타임아웃과 네트워크 오류 처리
6. 응답의 JSON 형식 검증
7. 출력 스키마 검증
8. 실행 이력과 산출물 저장

외부 Agent의 REST 인터페이스는 포털이 가정을 최소화하도록, 입력 스키마와 출력 스키마를 Agent 등록 시 편집 가능하게 한다.

### 4.4 Skill 실행

Agent 실행 후 다음 Agent 실행 전 Skill을 한 번 이상 실행할 수 있다.

먼저 `Agent A의 출력 -> Skill 입력 변환 -> Agent B의 입력` 순서를 기본으로 한다.

Skill 실행은 다음 순서를 따른다.

1. 노드별 입력 참조 계산
2. 입력 스키마 검증
3. Skill 구현 실행
4. 외부 REST 호출이 있으면 결과 수집
5. 출력 스키마 검증
6. 다음 Agent 또는 Skill로 전달

Skill 실패 시 기본 정책은 Workflow 전체 실패다. 필요하면 재시도와 건너뛰기 정책은 나중에 추가한다.

## 5. 포털 화면 구성

### 5.1 Workflows

- Workflow 목록
- Workflow 생성
- Workflow 이름 및 설명 수정
- 시작 입력 스키마 편집
- 드래그 또는 노드 추가 방식의 그래프 편집
- 전체 흐름 검증
- Workflow 저장과 버전 관리
- 전체 Workflow 실행
- 실행 상태와 최종 결과 확인

초기 화면은 현재의 단계 카드 편집 방식을 유지할 수 있다. 다만 고정 다섯 칸을 제거하고 사용자 추가 Stage를 지원하는 구조로 전환한다.

### 5.2 Agents

- Agent 목록
- 외부 REST Agent 등록
- 이름, 설명, 단계, URL, 실행 경로 수정
- HTTP method와 타임아웃 설정
- 입력 스키마와 출력 스키마 편집
- 상태 확인
- 사용 중인 Workflow 및 노드 확인
- 삭제 전 참조 검사

### 5.3 Skills

새로 필요한 Skills 탭 또는 메뉴:

- Skill 목록
- Mapping Skill 생성/수정/복제/삭제
- Action Skill 생성/수정/복제/삭제
- REST API 대상과 HTTP method 설정
- 요청 템플릿과 응답 매핑 설정
- 입력·출력 스키마 설정
- 샘플 입출력으로 테스트 실행
- Workflow에서 사용하는 위치 확인

### 5.4 실행 화면

- 전체 실행 상태
- Stage별 진행 상태
- Agent/Skill 노드별 상태
- 노드 입력과 원시 출력
- 변환 전후 데이터
- 외부 REST 호출 결과
- 시작/종료 시각과 소요 시간
- 실패 위치와 오류 요약
- 재실행 또는 특정 Workflow 버전 재실행

## 6. API 및 저장 모델

기존 PostgreSQL과 NestJS 구조를 유지하면서 다음 리소스를 추가한다.

### 6.1 신규 테이블

- `workflow_stages`
- `skill_catalog`
- `workflow_skill_nodes`
- `skill_runs`
- `agent_contracts`

기존 JSON 기반 Workflow 정의를 당장 완전히 정규화할 필요는 없다.

초기 버전의 현실적인 방식은 다음과 같다.

- 기존 `workflows.definition` JSONB에 새 Workflow graph를 보관
- `agent_catalog`에 계약 스키마 필드를 추가
- `skill_catalog` 신규 테이블 추가
- 기존 `workflow_run_steps`를 Agent와 Skill 모두 기록 가능하도록 일반화

### 6.2 실행 이력

기존 `workflow_run_steps.agent` 필드는 이름을 직접 저장하는 구조이므로 노드 유형과 실행 대상 ID를 별도로 저장하도록 확장한다.

권장 필드:

- `node_id`
- `node_kind`: agent 또는 skill
- `target_id`: Agent 또는 Skill ID
- `sequence`
- `status`
- `input`
- `output`
- `error_summary`
- `started_at`
- `finished_at`

기존 데이터와의 호환성을 위해 기존 컬럼은 당분간 유지한다.

### 6.3 주요 API

Agent:

- `GET /api/agents`
- `POST /api/agents`
- `PATCH /api/agents/:id`
- `DELETE /api/agents/:id`

Skill:

- `GET /api/skills`
- `POST /api/skills`
- `PATCH /api/skills/:id`
- `DELETE /api/skills/:id`
- `POST /api/skills/:id/test`

Workflow:

- `GET /api/workflows`
- `POST /api/workflows`
- `PATCH /api/workflows/:id/definition`
- `POST /api/workflows/:id/runs`
- `GET /api/workflows/:id/runs`
- `GET /api/workflows/:id/runs/:runId`

## 7. 구현 단계

구현은 아래 순서로 진행한다.

### Phase 1. 데이터 모델 유연화

- 고정 다섯 stage 배열을 별도 기본값으로만 사용
- 사용자 정의 stage를 저장할 수 있도록 DTO와 정규화 함수 수정
- Workflow node의 공통 구조 설계
- Agent 계약 스키마 추가
- 기존 로봇 전용 입력을 범용 Workflow input으로 분리

완료 기준:

- 기획/설계가 아닌 임의 이름의 Stage를 만들 수 있다.
- 기존 프로토타입 Workflow는 자동 마이그레이션으로 계속 실행된다.
- 고정 Stage 검증을 새 Agent 스키마로 교체한다.

### Phase 2. Skill 카탈로그

- Skill DTO와 타입 추가
- Skill 목록 조회/등록/수정/삭제 API 추가
- PostgreSQL Skill 테이블 추가
- Skills 화면 추가
- REST 호출 기반 Skill과 Mapping Skill의 최소 구현 추가

완료 기준:

- 사용자가 Skill을 등록하고 목록에서 관리할 수 있다.
- Skill 단독 테스트 실행이 가능하다.
- REST 호출 결과를 다음 노드 입력으로 매핑할 수 있다.

### Phase 3. Workflow 그래프 확장

- 고정 단계 UI 제거 또는 선택 템플릿으로 축소
- 사용자 Stage 추가/삭제/순서 변경
- Agent 노드와 Skill 노드 추가
- Agent와 Skill 간 매핑 편집
- 매핑과 참조 경로 검증

완료 기준:

- 사용자가 Stage와 노드를 자유롭게 구성할 수 있다.
- `Agent -> Skill -> Agent` 흐름을 저장하고 실행할 수 있다.
- 잘못된 참조나 스키마 불일치를 저장 전에 표시할 수 있다.

### Phase 4. 실행 엔진 일반화

- 하드코딩된 Stage별 실행 분기 제거
- 각 노드가 공통 컨텍스트와 매핑으로 실행되도록 변경
- Agent와 Skill의 스키마 검증 추가
- 기존 빌트인 Agent를 공통 REST Agent 어댑터로 실행
- 실패와 재시도 정책 반영

완료 기준:

- 전체 Workflow가 저장된 노드 순서대로 실행된다.
- 특정 단계 이름에 의존하지 않고 임의의 Agent 조합이 실행된다.
- 각 노드의 변환 전후 입력과 출력이 이력에 남는다.

### Phase 5. 실행 결과와 운영 UX

- 전체 실행 상태와 단계별 진행률 표시
- Agent/Skill 원시 입출력 표시
- Workflow 버전별 재실행
- 실행 이력 필터링
- 민감값 마스킹과 로그 크기 제한
- 타임아웃 및 취소 처리

## 8. 호환성 원칙

- 기존 로컬 에이전트와 현재 API를 당장 제거하지 않는다.
- 기존 다섯 단계와 로봇 실행 UI는 deprecated prototype으로 유지하거나 별도 템플릿으로 제공한다.
- 기존 Workflow 정의는 새 모델로 마이그레이션한다.
- 기존 `work` 노드는 매핑 전용 Skill의 호환 노드로 읽는다.
- 기존 `input.requirements.*`와 `steps.*` 경로는 첫 버전에서 계속 지원한다.
- PostgreSQL 기존 테이블을 삭제하거나 프로젝트 관련 테이블을 재활용하지 않는다.

## 9. 우선순위와 권장 범위

첫 구현 범위는 다음과 같다.

1. 자유로운 Stage 이름과 순서
2. 외부 Agent 등록과 입력/출력 계약
3. Skill 목록과 기본 REST 호출 Skill
4. Mapping Skill을 통한 JSON 변환
5. `Agent -> Skill -> Agent` 직렬 실행
6. 전체 실행 이력과 노드별 입출력 조회

다음 기능은 후순위로 둔다.

- 그래프 기반 조건 분기
- 병렬 실행
- 장기 비동기 실행과 큐
- Skill 코드 직접 업로드
- 복수 환경에 Skill 배포
- 다중 사용자 권한
- 원격 서비스 검색 또는 지식베이스 자동 검색

## 10. 현재 판단으로 정리한 설계 원칙

- 포털은 실행 엔진과 흐름 구성 도구에 집중한다.
- Agent는 특정 로봇이나 단계가 아니라 외부 REST 실행 계약을 가진 재사용 단위다.
- Skill은 입출력 변환과 부가 동작을 담당하는 재사용 실행 단위다.
- Work는 하위 호환성 노드로 남기고 점진적으로 Skill로 대체한다.
- 단계를 다섯 개로 제한하지 않고 사용자 정의 Stage를 지원한다.
- 전체 Workflow 실행은 동기식 REST 호출을 기본으로 시작하되, 노드별 상태와 이력을 명확히 저장한다.
- 지식 Agent는 현재의 지침 컨텍스트 기능으로 유지하면서 Skill 카탈로그와는 분리한다.

