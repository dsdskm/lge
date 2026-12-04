# Robotics Workflow Portal

Workflow와 Agent·Skill·Tool을 관리하는 로컬 AX 포털 모노레포입니다. 포털 API는 NestJS와 PostgreSQL을 사용하며, Prompt Agent는 포털의 LLM 런타임에서, REST Agent는 독립된 JSON REST 앱에서 실행됩니다. Robotics Workflow는 기본 예제로 제공합니다.

## 구성

- `apps/web`: Next.js App Router + Tailwind 포털, Workflow 구성·실행 결과 관리
- `apps/api`: NestJS API, PostgreSQL 저장소, 설정된 노드 순서 실행
- `apps/planning-agent`: 요구사항 정리와 설계 입력/검증 기준 생성
- `apps/design-agent`: 차동구동 로봇의 primitive URDF 생성 및 선택적 Claude CLI 콘셉트 생성
- `apps/simulation-agent`: 2D 차동구동 운동학 미리보기
- `apps/implementation-agent`: URDF에서 ROS 2 구동 패키지 초안과 설정 파일 생성
- `apps/validation-agent`: URDF XML, 링크/조인트 참조 및 운동학 트리 검증
- `packages/agent-runtime`: 독립 에이전트 REST 서버 공통 런타임
- `packages/robot-model`: 공유 URDF 파서·검증 및 차동구동 형상 추출
- `packages/shared`: 프론트엔드와 API에서 공유하는 도메인 타입

Workflow는 사용자 정의 Stage를 순서대로 구성할 수 있습니다. 기존 `기획 → 설계 → 모델/시뮬 → 구현 → 검증` 흐름은 필수 고정 구조가 아닙니다. Agents에서 Prompt·REST Agent를 등록하고, Skills에서 재사용할 문서 지침이나 API 연동을 등록합니다. Workflow에는 Agent와 REST·매핑 Skill을 순서대로 배치합니다. 문서 Skill은 독립 실행 노드가 아니라 Prompt Agent에 연결하는 지침입니다. 모든 노드의 입력·상태·출력은 실행 이력에 저장됩니다.

지식 Agent(HW·기구·BSP·제어·기획)는 실행 단계와 별개의 재사용 가능한 지침 프로필입니다. 각 단계에서 다섯 프로필을 모두 연결할 수 있으며, 실행 시 해당 단계의 Agent에 `knowledgeContext`로 전달됩니다. 설계 Agent는 Claude CLI 모드에서 지침을 프롬프트에 포함하고, 구현 Agent는 생성된 README에 지침을 기록합니다. 기획·시뮬레이션·검증은 지침을 검토 항목으로 결과에 남기며 `verified: false`로 표시합니다. 이 프로토타입은 외부 문서나 지식베이스를 검색하지 않고, 해당 검토 항목이 자동으로 검증됐다고 간주하지 않습니다.

Agent에 저장한 지침과 Workflow Builder의 **이 단계의 커스텀 지침**, 해당 단계의 지식 Agent 지침을 실행 시 함께 전달합니다. 실행 이력의 Agent 단계 출력에는 적용된 지침과 입력 필드를 포함한 `evidence` 근거가 저장됩니다.

새 Workflow를 만든 뒤 단계에 Agent와 실행 가능한 Skill을 배치합니다. 노드가 없는 초안도 저장할 수 있지만 실행하려면 노드가 하나 이상 필요합니다. 구성·이름·공개 범위를 변경한 뒤 실행하면 먼저 저장하며, 저장 실패 시 실행하지 않습니다.

**실행 입력 (JSON)**에는 임의의 JSON 객체를 입력합니다. 이 입력은 현재 화면에서 사용하는 실행 값이며 Workflow 기본값으로 저장되지는 않습니다. **로봇 예제 불러오기**로 기존 예제 입력을 사용할 수 있습니다. API는 `POST /api/workflows/:id/runs`의 `{ "input": { "message": "요약해 주세요" } }` 형식을 받으며, 기존 `{ "requirements": {...}, "scenario": {...} }`도 호환됩니다. 두 형식을 섞을 수 없습니다.

Agent·REST Skill 노드의 **입력 매핑**에서 원본은 `input.message`, 이전 노드 결과는 `steps.<노드 ID>.<필드명>`으로 지정합니다. Prompt Agent 결과 본문은 `steps.<노드 ID>.content`입니다. 이후 노드는 참조할 수 없습니다. 대상은 Agent에 전달할 JSON 경로이며, REST Skill은 `path.<이름>`, `query.<이름>`, `body.<필드>` 또는 `body`를 사용합니다. 매핑 Skill은 Skill에 저장된 변환 규칙을 사용합니다. REST Skill 실행은 설정된 헤더·기본 쿼리·본문 형식/템플릿·타임아웃을 따릅니다.

공개 Workflow에는 공개 Agent·Skill만 연결할 수 있고, 공개 Prompt Agent의 Skill도 공개여야 합니다. 사용 중인 Agent·Skill은 연결을 해제하기 전까지 삭제할 수 없습니다. 공개 항목이 사용하는 리소스를 비공개로 바꾸거나, 참조 중인 Skill의 실행 방식을 바꾸는 것도 차단합니다.

Workflow는 독립적으로 관리되며 프로젝트 개념은 사용하지 않습니다. 기본 예제의 구현 Agent가 생성하는 ROS 2 패키지 초안은 하드웨어 드라이버가 포함된 완제품이 아니며 실제 장비의 `ros2_control` 연동과 검증이 필요합니다.

기존 데이터베이스의 프로젝트 관련 테이블과 링크는 삭제하지 않고 보존합니다. 새 포털에서는 이를 조회하거나 사용하지 않습니다.

## 내 Workspace

사이드바의 **내 Workspace**(`/workspace`)에서 로그인한 사용자가 직접 만든
Workflow·Agent·Skill·Tool의 목록과 개수를 한 번에 확인합니다.
`createdById`가 현재 계정과 같은 항목만 포함하며 공개·비공개 여부와 관계없이 표시합니다.
다른 사람이 공개한 항목, 작성자가 없는 기본 데이터, 삭제된 항목은 포함하지 않습니다.
항목을 클릭하면 Workflow 편집 화면 또는 해당 종류의 목록으로 이동합니다.
**새로고침**으로 최신 목록을 불러올 수 있으며 별도의 Workspace 생성이나 데이터 복사는 필요하지 않습니다.

## 클로와 커뮤니티

활동 보상 이름은 **클로**입니다. 로그인 성공마다 1클로, Workflow·Agent·Skill·Tool
최초 등록마다 5클로, Data 등록마다 5클로, 자유 게시글 작성마다 5클로, 댓글·대댓글 작성마다 1클로를 적립합니다.
일일 한도는 없고 수정·조회에는 적립하지 않습니다. 삭제해도 이미 받은 클로는 유지됩니다.
도입 이전 자료와 작성자가 없는 기본 자료에는 소급 적립하지 않습니다.
상단의 클로 잔액을 누르면 본인의 적립 내역을 페이지별로 확인합니다.

적립 원장은 PostgreSQL에 저장합니다. 리소스·게시글·댓글의 INSERT 트리거가
생성과 적립을 하나의 트랜잭션으로 처리하고, 이벤트 고유키로 중복 적립을 방지합니다.
로그인도 계정 갱신과 적립을 한 SQL 문장으로 처리합니다. `POST /api/auth/login`은
선택적인 UUID `Idempotency-Key` 헤더로 동일 요청 재전송을 구분하며 서로 다른 로그인은 매번 적립합니다.
Workflow·Agent·Skill·Tool·Data 생성도 같은 헤더를 지원하며, 동일 계정·종류·키의 재시도는
기존 자료를 반환하고 다시 적립하지 않습니다. 프론트엔드는 재시도 시 같은 키를 사용합니다.

Workflow 상세 화면과 각 Agent·Skill·Tool·Data의 **댓글 보기**에서 댓글과 대댓글을 작성합니다.
원래 자료의 공개/비공개 접근 권한을 그대로 적용하며 마스터도 타인의 비공개 자료를 볼 수 없습니다.
작성자만 자신의 글·댓글을 수정할 수 있고, 작성자와 마스터가 삭제할 수 있습니다.
댓글 삭제 시 본문은 지우고 답글 연결을 유지합니다.

**자유 게시판(`/board`)**은 글·이미지·영상을 공유하는 게시판입니다.
제목·내용·태그 검색, 태그 필터, 목록·상세 조회, 작성·수정·삭제, 댓글·대댓글을 지원합니다.
태그는 최대 10개, 각 30자이며 소문자로 정규화합니다.
공개 글은 로그인한 모든 사용자가, 비공개 글은 작성자만 읽습니다. 마스터도 타인의
비공개 글·댓글·첨부파일을 열람하거나 삭제할 수 없습니다. 목록과 검색 결과도 같은 권한을 적용합니다.
관리자의 메뉴 show/hide 대상에도 포함됩니다. HTML은 실행하지 않고 일반 텍스트로 표시합니다.
게시글·댓글 생성 API의 `requestId`는 UUID이며, 같은 요청의 재전송에는 같은 값을 사용합니다.
다른 내용에 같은 키를 재사용하면 409 오류를 반환합니다.

이미지는 JPG·PNG·GIF·WebP(파일당 10MB), 영상은 MP4·WebM(파일당 100MB)을 지원하며
글당 최대 10개까지 첨부합니다. 파일만 첨부한 글도 작성할 수 있습니다.
`POST /api/board/uploads`로 파일을 먼저 올리고 반환된 ID를 게시글의 `attachmentIds`에 전달합니다.
서버는 실제 파일 헤더로 형식을 확인하며, 영상 탐색을 위한 HTTP Range를 지원합니다.
업로드만으로는 클로를 주지 않습니다. 파일 URL을 직접 요청해도 로그인과 글의 열람 권한을 검사합니다.
파일은 API 프로세스 작업 디렉터리의 `.data/board-uploads`에 저장하며,
운영 환경에서는 `BOARD_STORAGE_DIR`을 영속 볼륨의 절대 경로로 지정하세요.
DB 백업과 함께 이 디렉터리도 백업해야 합니다. 미게시·제거·삭제된 글의 파일은
24시간 후 다음 업로드 시 최대 20개씩 정리합니다. 다중 API 인스턴스는 같은 파일 저장소를 사용해야 합니다.

실제 PostgreSQL 통합 검증은 DB를 시작한 뒤 `pnpm --filter @workflow/api test:community`로 실행합니다.
별도 임시 스키마에서 적립·동시 재시도·권한·댓글·게시판을 검사하고 종료 시 해당 스키마만 삭제합니다.

## Data 자료실

**Data(`/data`)**에서 CSV·JSON·Excel 등 파일이나 데이터 링크를 등록·수정·삭제합니다.
파일은 모든 형식을 지원하며 최대 100MB이고, 실행하거나 HTML로 표시하지 않고 첨부파일로 다운로드합니다.
이름·설명·태그 검색과 태그별 필터를 제공하며, 태그는 최대 10개·각 30자입니다.
공개 자료는 로그인한 사용자에게, 비공개 자료와 다운로드·댓글은 작성자에게만 노출됩니다.
작성자만 자료를 수정·삭제하며, 마스터도 타인의 비공개 자료에는 접근할 수 없습니다.
최초 등록 시 5클로, 댓글·대댓글 작성 시 1클로를 적립합니다. 관리자에서 메뉴 show/hide를 제어합니다.

Tool의 검증·파일 저장·권한 검사·화면을 공유하되 DB의 `resource_kind`로 데이터를 구분합니다.
Data가 Tool 목록·다운로드·댓글 경로에 섞이지 않으며, 기존 Tool 자료의 동작은 유지됩니다.
파일은 Tool과 같은 `TOOLS_STORAGE_DIR`(기본 API 작업 디렉터리의 `.data/tools`)에 저장하므로
운영 시 영속 저장소를 사용하고 DB와 파일 디렉터리를 함께 백업하세요.

## Agent 만들기

Agents·Skills·Tools는 기본 화면에서 목록만 표시합니다. 상단의 **만들기** 버튼으로
별도 작성 화면에 들어가며, 저장 성공 또는 **취소**·**목록으로**를 누르면 목록으로 돌아옵니다.

Agents의 **Agent 만들기**는 **직접**(프롬프트·모델·Skill·첨부 파일 구성),
**rest api 연동**(서비스 주소·실행 경로 등록), **copilot studio로 만들기**로 구분합니다.
**copilot studio로 만들기**는 Microsoft Copilot Studio 소개 페이지를 새 창으로 여는
링크이며, 포털에 Agent를 등록하거나 공유 링크를 입력하지 않습니다.
Agent는 **Name**으로 이름을 입력하며 ID는 서버에서 자동 생성합니다. Stage ID 입력은 필요하지 않습니다.
**직접** 만들기에서는 **Skills에서 불러오기**로 등록된 Skill을 선택하고
**Skill / 참조 파일 추가**로 파일을 함께 첨부할 수 있습니다.
새 Skill을 등록한 뒤에는 **Skill 목록 새로고침**으로 목록을 갱신합니다.
Prompt Agent는 단독 테스트와 Workflow에서 같은 LLM 런타임을 사용합니다. 문서 Skill의 지침·첨부 파일과 Agent 첨부 파일은 프롬프트에 포함하고, REST Skill은 호출 가능한 도구로 제공합니다. 매핑 Skill은 Workflow 전용이므로 Agent에 첨부할 수 없습니다.

## Skill 만들기

Skills에서는 종류를 선택하지 않고 이름·설명·지침(`SKILL.md`)·첨부 파일로 등록합니다.
API 호출이 필요하면 **API 연동 (선택)**을 켜고 서비스 주소·실행 경로·HTTP 메서드를 입력합니다.
새 REST Skill은 GET이면 본문 없이, 그 외 메서드는 JSON 본문으로 등록됩니다.
실행 방식은 내부적으로 구분하며, 기존 문서·REST·매핑 Skill은 그대로 유지됩니다.

## 요구사항

- Node.js 22.5 이상
- Docker와 Docker Compose
- pnpm

## 실행

```sh
pnpm install
./run.sh
```

`run.sh`는 포트를 정리한 뒤 API·웹·에이전트 서비스를 실행하며 DB 설정이나 시작은 수행하지 않습니다. 최초 실행 전 `.env`의 `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`를 설정하고 DB를 별도로 준비하세요. 기존 DB를 시작하려면 `./scripts/db-setup.sh --keep-data`를 사용합니다. PostgreSQL 데이터는 `ax-portal-postgres-data` Docker 볼륨에 유지됩니다.

루트 `.env`의 설정을 API와 에이전트 앱이 읽습니다. 다른 환경에서는 `.env.example`을 복사해 사용하세요.

```sh
cp .env.example .env
```

## AD 로그인

포털 화면과 API는 LG전자 AD 로그인이 끝난 세션에서만 사용할 수 있습니다. 로그인은
`samples/ldap` 참고 구현과 동일하게 `LGE\사용자ID` bind, `mail + objectClass=user`
사용자 검색, 사내 AD의 사용자 속성을 사용합니다. 사내망 또는 VPN 연결이 필요합니다.

`.env`에서 LDAP 서버 설정을 조정할 수 있습니다. `AUTH_SESSION_SECRET`은 운영 환경에서
반드시 긴 임의값으로 설정하세요. 여러 API 인스턴스를 운영할 때도 같은 값을 사용해야
합니다. 비밀번호는 저장하지 않으며, 로그인 성공 후 사용자 프로필이 들어 있는 서명
세션을 `httpOnly` 쿠키로 발급합니다.

```sh
openssl rand -hex 32
```

생성한 값을 `AUTH_SESSION_SECRET`에 기록하세요. HTTPS 운영 환경에서는
`AUTH_COOKIE_SECURE=true`를 설정합니다. 실제 AD 연결이 없는 로컬 UI 확인용으로는
참고 구현의 고정 개발 계정 `test` / `test`를 사용할 수 있습니다.
API는 DB 초기화 시 이 테스트 계정을 미리 등록하며, 재시작 시 기존 프로필은 덮어쓰지 않습니다.
`/login?debug=true`에서는 아이디·비밀번호 입력 없이 **AD 로그인** 버튼을 누르면
이 계정으로 로그인합니다. `debug` 값은 대소문자를 구분하지 않아 `True`, `TRUE`도 지원합니다.
일반 `/login`의 AD 로그인 동작은 그대로 유지됩니다.
테스트 계정은 모든 이용자가 공유하므로 실제 운영 데이터나 민감한 데이터를 저장하지 마세요.

### 계정 권한과 관리자

AD 인증에 성공하면 `portal_users`에 계정을 자동 등록하고 프로필과 마지막 로그인 시각을 갱신합니다.
권한은 **마스터(`master`) / 일반(`user`)** 두 가지이며, 새 계정의 기본값은 일반입니다.
기존 계정에 관리자가 지정한 권한은 재로그인해도 유지됩니다.
`test`와 메일이 `kkh.kim@lge.com`인 계정은 항상 마스터이며 강등·비활성화·삭제할 수 없습니다.
현재 로그인한 계정도 자기 자신의 강등·비활성화·삭제는 할 수 없습니다.

마스터에게만 **관리자(`/admin`)** 메뉴가 표시되며 관리자 API도 서버에서 마스터 권한을 검사합니다.
관리자 화면에서는 이름·아이디·이메일·부서로 계정을 검색하고 권한, 활성 상태, 마지막 로그인을 확인할 수 있습니다.
권한 변경은 기존 세션의 다음 API 요청부터 반영됩니다. 비활성화하면 로그인과 기존 세션을 차단하고,
재활성화해도 이전 세션은 복구되지 않아 다시 로그인해야 합니다.
계정 삭제 시 작성 자료와 감사 기록은 유지됩니다. 다음 AD 인증 성공 시 일반 계정으로 다시 등록되므로,
지속적으로 접속을 차단하려면 삭제 대신 비활성화를 사용하세요.

탭 메뉴 show/hide는 `portal_menu_settings`에 저장되어 모든 계정의 메뉴 표시에 동일하게 적용됩니다.
메뉴 숨김은 접근 권한 변경이 아니며 직접 URL/API 접속은 계속 허용됩니다.
관리자 메뉴 자체는 숨길 수 없고 마스터에게 항상 표시됩니다.
별도 실행 이력 메뉴는 사용하지 않습니다. Workflows 화면에서 최근 실행 이력과 단계별 결과를 확인하며,
각 Workflow 상세 화면에서는 해당 Workflow의 전체 실행 기록을 확인합니다.
기존 `/runs` 주소는 `/workflows`로 이동합니다.
계정·메뉴 변경은 감사 로그에 기록됩니다.
변경 적용에는 API 재시작이 필요하며 스키마는 자동 확장됩니다. DB 초기화는 필요하지 않습니다.
세션 형식 변경 전의 로그인 세션은 다시 로그인해야 합니다.
공유 개발용 `test` 계정도 마스터이므로 외부에 공개하는 운영 환경에서는 이 계정의 노출에 주의하세요.

로그인 배경은 YouTube Data API v3에서 AI 기술·로봇 기술·휴머노이드의
시연·데모·기술 발표·강연·전문가 인터뷰를 주제별로 검색합니다. 최근 1년 영상 중 관련도 순으로
각 50개 후보를 가져와 제목·설명의 기술 주제와 발표 형식을 확인하고,
드라마·사연·뮤직비디오 등 오락성 제목과 취업·채용 면접 대비 영상은 제외합니다.
상세 API에서 재생시간·태그·전체 설명·공개/임베드 상태를 확인합니다.
숏츠 분류 필드가 없으므로 **3분 이하 영상은 일반 영상도 포함해 모두 제외**하며,
숏츠 표시가 있거나 제목·설명·태그에 드라마/사연 등의 표시가 있는 영상도 제외합니다.
영상 내용 기준으로 AI·로봇·휴머노이드 주제를 분류해 배지로 표시하고,
주제별 결과를 교차 배치하며 중복을 제거해 전체 최대 20개를 표시합니다.
후보가 충분하면 주제별 7·7·6개가 되며, 부족한 주제는 다른 주제로 보충합니다.
로그인 화면 상단에는 HS Robotics Labs를 표시합니다.
흰색 휴머노이드 로봇을 중심에 두고, 검은색 헤드에 Welcome 문구,
복부에 AD 로그인 폼을 배치합니다. 영상은 로봇 양옆에 중복 없이 나누어 표시하며,
가용 너비에 따라 열 수를 줄입니다. 영상은 16:9 영역에, 제목·주제 배지·재생시간은 별도 영역에 표시합니다.
각 영상 카드의 공유 버튼은 기기의 공유 창을 열며, 미지원 브라우저에서는 영상 링크를 복사합니다.
복사 성공 여부와 공유 오류는 카드에 표시하며, 사용자가 공유 창을 취소한 경우에는 오류를 표시하지 않습니다.
각 영상 컬럼은 독립적으로 스크롤할 수 있으며, 넓은 화면에서는 좌우 각각 2개 컬럼을 표시합니다.
충분한 높이의 데스크톱에서는 중앙 로봇을 고정합니다.
좁은 화면에서는 로봇과 로그인 폼을 먼저 표시하고 영상은 아래에 배치합니다.
이는 검색어와 텍스트 기반 선별이며 영상 본문을 분석하거나 기술 내용을 보증하지는 않습니다.
Google Cloud Console에서 YouTube Data API v3를 활성화하고
API 키를 만든 뒤 `.env`의 `YOUTUBE_API_KEY`에 설정하세요. 키는 서버에서만 사용하며
Daily Video의 검색 결과와 마지막 성공한 업데이트 시각은 PostgreSQL의 `daily_video_feeds` 테이블에 저장합니다.
로그인 화면은 공개 조회 API `GET /api/youtube/videos`를 호출하며, NestJS API 서버만 YouTube API를 호출합니다.
페이지 접속 시 마지막 업데이트로부터 1시간 미만이면 저장된 결과를 사용하고,
1시간 이상 지났거나 저장된 결과가 없을 때만 YouTube API를 호출합니다.
검색·선별 기준 버전이 바뀌면 기존 일반 AI 검색 결과는 1시간 이내여도 한 번 갱신합니다.
시간 경과만으로 자동 갱신하지 않으며, 갱신 실패 시 성공 시각을 변경하지 않습니다.
서버 재시작·웹 재빌드·앱 컨테이너 재생성 후에도 DB 데이터가 남아 있으면 재사용합니다.
동시 접속 및 여러 API 인스턴스의 중복 갱신은 DB 트랜잭션의 행 잠금으로 방지합니다.
테이블은 API 시작 시 자동 생성하며, 기존 파일 캐시는 더 이상 사용하지 않습니다.
API 키가 없거나 요청이 실패하면 로그인 화면에 원인을 표시합니다.
`apps/web/public/sample_background_contents.json`은 기존 UI 테스트용 샘플로 남아 있습니다.

데이터베이스 스키마가 초기화된 뒤 기본 Agent, Skill 및 예제 Workflow를 삽입할 때 다음 스크립트를 사용합니다.

```sh
./scripts/db-generate-all.sh      # DB 초기화 + 스키마 + 전체 데이터
./scripts/db-generate-agent.sh    # Agent 데이터만 (여러 번 실행 가능)
./scripts/db-generate-skill.sh    # Skill 데이터만 (여러 번 실행 가능)
./scripts/db-generate-workflow.sh # 기본 Workflow 데이터만 (여러 번 실행 가능)
```

이 스크립트는 고정 코드 상수가 아니라 PostgreSQL 삽입 SQL을 실행하여 테스트 데이터를 생성합니다.

`pnpm dev`는 아래 서비스를 함께 시작합니다.

| 서비스 | 주소 | 용도 |
| --- | --- | --- |
| 웹 포털 | `http://127.0.0.1:3000` | Workflow 관리와 결과 조회 |
| 포털 API | `http://127.0.0.1:4310` | 데이터베이스, Workflow 구성·실행 |
| 기획 에이전트 | `http://127.0.0.1:4324` | `POST /plan` |
| 설계 에이전트 | `http://127.0.0.1:4321` | `POST /design` |
| 시뮬레이션 에이전트 | `http://127.0.0.1:4323` | `POST /simulate` |
| 구현 에이전트 | `http://127.0.0.1:4325` | `POST /implement` |
| 검증 에이전트 | `http://127.0.0.1:4322` | `POST /validate` |

API는 `.env`의 PostgreSQL 접속 설정을 사용하고, 시작 시 필요한 테이블을 생성합니다. 로컬 개발에서는 로컬 PostgreSQL 접속 정보를 설정하고, Docker 배포에서는 아래 전용 DB 컨테이너를 사용합니다.

## Docker 컨테이너 실행

Docker와 Docker Compose가 설치된 서버에서 먼저 `.env.example`을 `.env`로 복사한 뒤 다음을 실행합니다.

```sh
./scripts/db-setup.sh
./run-container.sh
```

**주의: `scripts/db-setup.sh`를 직접 실행하면 전용 PostgreSQL 컨테이너 `ax-portal-postgres`와 `ax-portal-postgres-data` 볼륨의 모든 DB 데이터가 삭제됩니다.** 먼저 필요한 데이터를 백업하세요. `.env`의 `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_PORT`를 기준으로 빈 DB를 다시 만들고 정상 상태가 될 때까지 기다립니다. 비밀번호를 자동 생성하거나 `.env`를 덮어쓰지 않습니다. 기존 `hcrsp-postgres`와 `utils-postgres` 컨테이너는 변경하지 않습니다. 데이터를 유지하려면 `./scripts/db-setup.sh --keep-data`를 사용하세요. 기존 DB의 인증 정보는 이 옵션으로 변경되지 않습니다. 테이블은 API 시작 시 생성되며, 기본 데이터는 필요하면 `./scripts/db-generate-all.sh`로 넣습니다.

웹, API, 각 Agent, PostgreSQL은 각각 별도 컨테이너로 실행됩니다. 웹 컨테이너는 API의 `/api/health`가 정상 응답한 뒤 시작하고, API는 PostgreSQL 컨테이너의 healthcheck가 통과한 뒤 시작합니다. 호스트 포트는 웹 `45100`, API `45101`, 기획 Agent `45110`, 설계 Agent `45111`, 시뮬레이션 Agent `45112`, 구현 Agent `45113`, 검증 Agent `45114`입니다. `run.sh`로 호스트에서 실행하는 API를 위해 PostgreSQL 포트(`POSTGRES_PORT`, 기본 `5432`)도 호스트에 공개되며, 전체 Compose 실행에서는 서비스 이름 `ax-portal-postgres`를 사용합니다. 컨테이너 간 Agent 통신은 Compose 서비스 이름을 사용합니다. 컨테이너의 설계 Agent는 별도 Claude CLI 설치 없이 동작하도록 기본적으로 `template` 엔진을 사용합니다.

Compose에 포함되지 않은 사용자 정의 Agent는 별도 서비스/컨테이너로 실행하고, 포털에는 API 컨테이너에서 접근 가능한 서비스 주소나 IP를 등록해야 합니다. `localhost`는 API 컨테이너 자신을 가리킵니다.

Tools 탭에서는 HTTP(S) 링크 또는 파일을 등록하고 수정·삭제할 수 있습니다. 모든 파일 형식을 허용하며 파일당 업로드 상한은 100MB입니다. 업로드 파일은 `compose.yaml`과 같은 위치의 `files/` 폴더에 저장되며, Git에 포함되지 않습니다. `docker compose down`이나 `docker compose down -v`로 컨테이너를 내려도 이 폴더의 파일은 유지됩니다. 기존 `tools-data` Docker 볼륨을 사용하던 배포라면 기존 파일을 새 `files/` 폴더로 먼저 복사해야 합니다. 포털은 로그인 세션 인증을 사용하며, 운영 시에는 HTTPS와 신뢰할 수 있는 네트워크로 접근을 제한하세요.

LLM 탭의 `Claude Code CLI (SSO)` 모델은 Claude API 키 대신 API 컨테이너의 Claude Code CLI 로그인 세션을 사용합니다. 컨테이너를 빌드·실행한 뒤 다음 명령으로 서버에서 SSO 로그인하고, 출력된 URL을 브라우저에서 열어 인증을 완료하세요. 로그인 정보는 `claude-config` Docker 볼륨에 저장되며 일반적인 컨테이너 재배포 후에도 유지됩니다. `docker compose down -v`를 실행하면 로그인 정보도 삭제되어 다시 로그인해야 합니다.

```sh
docker compose exec api claude auth login --sso --no-browser
docker compose exec api claude auth status --text
```

Claude 메뉴에는 CLI 기본 모델과 `sonnet`, `opus`, `haiku` 별칭이 있습니다. 구독 기본 모델은 현재 Opus 5.5이며, 조직 기본값이나 CLI 버전에 따라 달라질 수 있습니다. 실행 결과에는 CLI가 실제로 사용한 모델 ID가 표시됩니다. 별칭은 로그인 계정과 설치된 CLI 버전에 따라 실제 모델로 해석됩니다. Claude CLI에는 선택한 REST Skill만 도구로 제공하며 Claude Code의 파일·셸 도구는 비활성화합니다. Claude CLI는 Azure sampling 옵션을 지원하지 않아 해당 옵션은 Claude 선택 시 적용되지 않습니다.

LLM 탭은 멀티턴 채팅으로 동작합니다. 이전 메시지는 브라우저 메모리에만 유지되고 새로고침하면 초기화되며, 각 요청의 대화 문맥으로 선택한 모델에 전달됩니다.

실행 상태와 로그는 다음 명령으로 확인할 수 있습니다.

```sh
docker compose ps
docker compose logs -f
docker compose down
```

`./scripts/kill-port.sh`는 인자가 없으면 Next.js 기본 포트(3000)와 `.env` 또는 환경 변수로 설정된 API, 에이전트, PostgreSQL 포트에서 수신 중인 프로세스를 종료합니다. 해당 포트를 사용하는 다른 프로그램이나 공유 PostgreSQL 서비스도 종료될 수 있습니다. 특정 포트만 종료하려면 `./scripts/kill-port.sh 4310 4321`처럼 지정하세요.

설계 에이전트는 기본적으로 `DESIGN_AGENT_ENGINE=claude-cli`를 사용하며, 로컬에서 Claude CLI가 인증된 상태여야 합니다. Claude CLI 없이 빠르게 테스트하려면 `.env`에서 `DESIGN_AGENT_ENGINE=template`으로 설정하세요. 두 모드 모두 URDF는 primitive 형상으로 생성하며, 제작용 CAD가 아닙니다.

시뮬레이션은 Mac에서 실행 가능한 2D 운동학 미리보기로, 중력·마찰·슬립·3D 충돌을 계산하지 않습니다. ROS 2 / Gazebo 기반의 물리 검증을 대체하지 않습니다.

## PostgreSQL 컨테이너 관리

기존 데이터를 유지하며 포털용 PostgreSQL 컨테이너를 시작하거나 중지합니다.

```sh
./scripts/db-setup.sh --keep-data
docker compose stop ax-portal-postgres
```

`--keep-data` 없이 `db-setup.sh`를 실행하면 기존 포털 DB 데이터를 모두 삭제하고 `.env` 설정으로 다시 만듭니다.

## 검증

```sh
pnpm test
pnpm build
```
