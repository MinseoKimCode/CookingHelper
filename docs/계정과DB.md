# 회원가입과 사용자 DB (Firebase)

2026-11-30 추가. 이메일 회원가입·로그인(Firebase Authentication)과 사용자별 주방 데이터 저장(Cloud Firestore).
로그인하면 냉장고 재료·기본 양념·재고·장보기·식단 설정·저장한 레시피·요리 기록이 계정에 저장되어
다른 기기·웹에서도 이어서 쓸 수 있습니다. 로그인하지 않으면 지금처럼 기기에만 저장합니다.

**Firebase 설정값이 있으면 로그인이 필수입니다.** 앱을 처음 켜거나 로그인 정보가 없으면(로그아웃·탈퇴 후 포함)
전체 화면 로그인 창이 뜨고, 로그인·가입해야 앱으로 들어갑니다. 로그인 상태는 기기에 남아 다음 실행 때 바로 들어갑니다.
Firebase 설정값이 없으면 로그인 창 없이 이전과 똑같이 동작합니다.
서버 데이터(커뮤니티·레시피 카탈로그·리뷰·조회수·신고·사진)도 서비스 계정 키를 설정하면 Firestore에 저장됩니다(아래 "서버 데이터").

## 데이터 구조

| 경로                            | 내용                                                                                          |
| ------------------------------- | --------------------------------------------------------------------------------------------- |
| `users/{uid}`                   | `settings`(냉장고 재료, 기본 양념, 재고, 장보기, 제외 재료, 식단 등), `nickname`, `updatedAt` |
| `users/{uid}/savedRecipes/{id}` | 저장한 레시피 1개 (`json` 문자열, 목록 순서용 `savedAt`)                                      |
| `users/{uid}/cookLogs/{id}`     | 요리 기록 1개                                                                                 |

보안 규칙([firestore.rules](../firestore.rules)): 로그인한 본인의 문서만 읽고 쓸 수 있고, 그 밖은 모두 거부합니다.

## 동작 방식

- 화면은 지금처럼 기기 저장소를 읽고 씁니다. 로그인 중에는 바뀐 부분만 1.5초 뒤 Firestore에 저장합니다.
- **로그인할 때**: 계정의 냉장고·설정을 가져오고, 저장한 레시피와 요리 기록은 기기의 것과 합칩니다(같은 ID는 계정 우선).
  처음 가입한 계정에는 기기 데이터를 그대로 올립니다.
- **로그아웃**: 남은 변경을 저장한 뒤 이 기기의 주방 데이터를 비웁니다(공용 기기에서 다음 사람이 보지 않도록).
- **회원 탈퇴**: 비밀번호를 다시 확인한 뒤 계정의 모든 문서와 계정을 삭제합니다(스토어 심사 필수 기능).
- **게스트로 시작하기**: Firebase 익명 계정으로 바로 들어갑니다. 데이터는 일반 계정처럼 Firestore에 저장되지만 다시 로그인할
  방법이 없어 이 기기에서만 이어집니다. 마이페이지 **계정 만들기**로 이메일 계정이 되면(같은 uid) 모든 기록과 커뮤니티 글이
  그대로 남습니다. **게스트 끝내기**는 회원 탈퇴와 같이 커뮤니티 글·Firestore 문서·익명 계정을 지웁니다(비밀번호 확인 없음).
- 같은 계정으로 앱을 다시 켜면, 마지막 동기화 이후 **바뀐 쪽**을 반영합니다(이 기기에서만 바꿨으면 이 기기, 다른 기기에서만
  바꿨으면 계정, 양쪽 다 바꿨으면 이 기기). 저장 전에 앱을 닫아도 변경이 사라지지 않습니다. 실시간 반영은 하지 않습니다.

## Firebase 프로젝트 만들기 (최초 1회)

1. https://console.firebase.google.com → **프로젝트 추가** (Google 애널리틱스는 꺼도 됩니다)
2. **Build → Authentication → 시작하기 → 로그인 방법 → 이메일/비밀번호** 사용 설정, 같은 화면에서
   **익명**도 사용 설정(게스트로 시작하기용 — 꺼져 있으면 "게스트로 시작하기가 아직 켜져 있지 않아요"가 떠요)
3. **Build → Firestore Database → 데이터베이스 만들기**
   - 위치: `asia-northeast3 (서울)`, **프로덕션 모드**로 시작
   - **규칙** 탭에 [firestore.rules](../firestore.rules) 내용을 붙여넣고 **게시**
4. **프로젝트 설정(톱니바퀴) → 내 앱 → 웹(`</>`)** 앱 추가 → 표시되는 `firebaseConfig`에서 4개 값을 복사
5. **Authentication → 설정 → 승인된 도메인**에 배포 주소 추가 (예: `cookinghelper.onrender.com`)

## 설정값 넣기

| 이름                               | firebaseConfig 값 |
| ---------------------------------- | ----------------- |
| `EXPO_PUBLIC_FIREBASE_API_KEY`     | `apiKey`          |
| `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN` | `authDomain`      |
| `EXPO_PUBLIC_FIREBASE_PROJECT_ID`  | `projectId`       |
| `EXPO_PUBLIC_FIREBASE_APP_ID`      | `appId`           |

- **로컬 개발**: 프로젝트 루트 `.env`에 추가하고 `npm.cmd start`를 다시 실행합니다.
- **Render(웹)**: 한끼 서비스 **Environment**에 4개를 추가하고 재배포합니다. Dockerfile이 빌드할 때 웹 화면에 넣습니다.
- **EAS 앱 빌드**: `eas.json`의 각 프로필 `env`에 추가합니다.

이 값들은 앱에 포함되는 공개 설정이라 숨길 필요가 없습니다. 데이터는 보안 규칙으로 보호됩니다.
OpenAI 키 같은 비밀값은 절대 `EXPO_PUBLIC_`로 넣지 마세요.

## 서버 데이터 (커뮤니티·레시피·리뷰·사진)

Render 무료 서버는 재배포·재시작 때 디스크가 지워집니다. 서비스 계정 키를 설정하면 서버가 아래 컬렉션에 저장하고,
켜질 때 다시 불러옵니다. 검색·정렬·랭킹은 지금처럼 서버 메모리의 H2가 처리합니다(Firestore 원본에서 매번 다시 만듦).

| 컬렉션                                   | 내용                                                                    |
| ---------------------------------------- | ----------------------------------------------------------------------- |
| `server_community`                       | 커뮤니티 글·댓글·좋아요                                                 |
| `server_recipe-stats`                    | 레시피 카탈로그(공공·AI·영상), 조회 기록, 리뷰, 숨김                    |
| `server_moderation`                      | 신고                                                                    |
| `files_community`, `files_recipe-photos` | 글 사진, AI 레시피 사진과 설명 (문서 1개당 1MB 이하로 서버가 자동 축소) |
| `server_meta`                            | 예전 JSON 파일을 한 번만 가져왔다는 표시                                |

- 서버는 서비스 계정으로 접근하므로 보안 규칙과 무관하고, 앱(클라이언트)에서는 이 컬렉션을 읽을 수 없습니다.
- Firebase Storage는 유료라 쓰지 않고, 사진은 Firestore 문서에 바이너리로 넣습니다.
- 첫 배포 때 레시피 약 1,200개를 묶음 쓰기(500개씩)로 올립니다. 이후 재시작 때는 읽기만 합니다(약 1,200회).
  하루 읽기 한도(5만)를 생각해 UptimeRobot으로 서버를 깨워 두세요(잠들면 깨어날 때마다 다시 읽음).
- 키가 없으면 지금처럼 로컬 H2 파일에 저장합니다(로컬 개발·테스트).

### 서비스 계정 키 설정

1. Firebase 콘솔 → 프로젝트 설정 → **서비스 계정** → **새 비공개 키 생성** → JSON 파일 저장
2. ⚠️ 이 파일은 DB 전체 권한입니다. 채팅·GitHub·프로젝트 폴더에 두지 마세요(`.gitignore`에 `*firebase-adminsdk*.json` 추가됨).
3. **로컬**: 프로젝트 루트 `.env`에 `FIREBASE_SERVICE_ACCOUNT_FILE=C:/Users/milsx/Desktop/hankki-…json`
4. **Render**: 한끼 서비스 → **Environment** → **Secret Files** → **Add Secret File**
   - Filename: `firebase-admin.json`, Contents: 키 파일 내용 전체를 붙여넣기 → Save
   - 같은 화면 **Environment Variables**에 `FIREBASE_SERVICE_ACCOUNT_FILE` = `/etc/secrets/firebase-admin.json` 추가 → 재배포
5. 배포 로그에 `Server data is kept in Cloud Firestore (project hankki-95c6b)`가 보이면 연결된 것입니다.

## Firebase 없이 로컬에서 시험하기 (에뮬레이터)

Java 21이 필요합니다(이미 Spring Boot용으로 설치됨). 실제 Firebase 프로젝트·과금 없이 내 PC에서만 동작합니다.

```powershell
# 터미널 1: Auth·Firestore 에뮬레이터 (firestore.rules 적용)
npx firebase-tools emulators:start --only auth,firestore --project demo-hankki
```

```powershell
# 터미널 2: 에뮬레이터에 연결된 웹 앱 (http://localhost:8082)
node scripts/web-emulator.mjs
```

마이페이지 → 회원가입에서 아무 이메일(예: `tester@example.com`)로 가입해 볼 수 있습니다.

## 무료 한도 (Spark 플랜)

Firestore 저장 1GiB, 하루 읽기 5만·쓰기 2만·삭제 2만 회. 이메일 인증은 무료입니다.
사용자 한 명이 로그인할 때 읽기 = 1 + 저장한 레시피 수 + 요리 기록 수, 변경 1건마다 쓰기 1회입니다.

## 남은 일

- 카카오·구글 로그인 (카카오는 서버에서 Firebase 커스텀 토큰 발급이 필요)
- 개인정보처리방침·이용약관 화면 (회원정보 수집 시 필수)
- 커뮤니티 글·좋아요를 계정과 연결 (지금은 기기별 작성 권한)
- 이메일 인증(가입 확인 메일)
