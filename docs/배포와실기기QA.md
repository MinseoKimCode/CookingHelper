# 배포 빌드와 실기기 QA

2026-11-27 추가. APK/IPA 빌드 설정, 브라우저 UI 자동화 테스트, 실기기 확인 순서를 정리합니다.

## 1. APK / IPA 빌드 (EAS)

설정 파일: `eas.json`(빌드 종류), `app.config.js`(빌드별 앱 설정, `app.json` 위에 덧붙음).

| 프로필 | 결과물 | 앱 이름 / ID | 서버 주소 | HTTP 허용 |
| --- | --- | --- | --- | --- |
| `preview` | Android APK, iOS 기기용 IPA (내부 배포) | 한끼 (테스트) / `kr.hankki.app.dev` | PC LAN 주소 (`http://...:3000`) | 허용 |
| `preview-simulator` | iOS 시뮬레이터용 빌드 | 위와 같음 | 위와 같음 | 허용 |
| `production` | Android AAB, iOS 스토어용 | 한끼 / `kr.hankki.app` | `https://` 주소만 | 차단 |

테스트 앱과 정식 앱은 ID가 달라서 한 휴대폰에 같이 설치할 수 있습니다.

처음 한 번:

```powershell
npx eas-cli@latest login      # Expo 계정 (무료)
npx eas-cli@latest init       # app.json에 projectId 추가
```

`eas.json`의 `EXPO_PUBLIC_API_URL`을 실제 주소로 바꿉니다. `preview`의 `http://192.168.0.10:3000`과
`production`의 `https://api.example.com`은 예시입니다. 휴대폰은 앱 안에 들어간 주소로만 서버에 접속합니다.

```powershell
npm.cmd run build:android:apk   # 테스트용 APK (설치 링크/QR 제공)
npm.cmd run build:ios:device    # 테스트용 IPA: Apple Developer 계정(유료)과 기기 등록 필요
npm.cmd run build:release       # 스토어 제출용 (https 서버 필요)
```

빌드 안전장치:

- EAS 빌드에서 `preview`/`production`의 서버 주소가 비어 있으면 빌드를 중단합니다.
- `production` 주소가 `https://`가 아니면 빌드를 중단합니다.
- 서버 주소 없이 만든 릴리스 앱은 엉뚱한 주소로 접속하지 않고 다시 빌드하라는 오류를 표시합니다.
- 테스트 빌드는 PC의 Spring Boot 서버(HTTP)에 접속하도록 Android cleartext와 iOS ATS 예외를 켜고,
  정식 빌드에서는 끕니다.
- Android 권한: 사용하지 않는 `SYSTEM_ALERT_WINDOW`, `RECORD_AUDIO`, 백그라운드 재생용
  foreground service 권한을 제거했습니다. 이 권한들은 Play 심사 때 따로 설명을 요구할 수 있습니다.
  카메라, 알림, 정확한 알람 권한은 유지합니다.
- iOS: 암호화 수출 규정 질문을 건너뛰도록 `ITSAppUsesNonExemptEncryption=false`를 넣었습니다.

실기기에서 PC 서버에 접속하려면 서버 `.env`에 `HOST=0.0.0.0`을 두고, 휴대폰과 PC를 같은 Wi-Fi에 연결하고,
Windows 방화벽에서 3000 포트를 허용합니다.

## 2. 브라우저 UI 자동화 테스트 (Playwright)

```powershell
npx.cmd playwright install chromium   # 최초 1회 (또는 아래처럼 설치된 Edge 사용)
npm.cmd run test:e2e                  # 웹 export + 서버 jar 빌드 후 실행
$env:PW_CHANNEL="msedge"; npx.cmd playwright test   # 이미 빌드했다면 바로 실행
```

`e2e/serve.mjs`는 빌드한 Spring Boot jar를 3100 포트로 띄우고, OpenAI 대신 로컬 가짜 응답 서버를 연결합니다.
API 키와 요금은 필요 없습니다. 휴대폰 화면(Pixel 7)과 PC 화면(1280px)에서 각각 아래 6개 시나리오를 검사합니다.

1. 앱 실행과 탭 5개 이동
2. 재료 입력 → AI 추천 → 상세 → 저장 → 새로고침 후에도 저장 유지
3. 인분 변경에 따른 재료 양 변경
4. 조리 모드 단계 이동, 타이머 시작과 완료 안내 (가상 시계 사용)
5. 장보기 리스트 추가와 체크
6. 커뮤니티 글쓰기, 좋아요, 댓글

CI(`.github/workflows/ci.yml`)에서도 실행하고, 실패하면 스크린샷과 trace를 artifact로 올립니다.

테스트를 만들면서 찾아 고친 버그:

- 웹에서 탭, 체크박스, 펼침 상태가 화면 낭독기에 전달되지 않음 (`accessibilityState` → `aria-*` 속성)
- 앱을 켤 때마다 정상 데이터를 `.corrupt` 키에 백업함 (장보기 목록 마이그레이션을 손상으로 오인)
- 저장 직후 200ms 안에 앱이나 탭을 닫으면 변경 내용이 사라질 수 있음
  (앱이 백그라운드로 갈 때와 `pagehide` 때 즉시 저장)

## 3. 실기기 QA 체크리스트

자동 테스트로 확인할 수 없는 항목입니다. `preview` APK/IPA를 설치해서 확인합니다.
웹 브라우저나 Expo Go로는 대신할 수 없습니다.

### 카메라 / 사진

- [ ] 처음 `사진 찍기`를 누르면 권한 안내 문구와 함께 카메라 권한을 요청한다
- [ ] 권한을 거부하면 안내가 표시되고, 다시 거부한 뒤에는 `설정 열기` 버튼으로 설정 앱이 열린다
- [ ] 촬영 → 인식 결과 표시 → 수정 → 재료 추가까지 이어진다 (YOLO 서버 실행 중)
- [ ] 앨범 선택(Android 13+는 시스템 사진 선택기, iOS는 일부 사진만 허용한 상태 포함)
- [ ] 큰 사진(4000px 이상)과 iPhone HEIC 사진이 압축되어 업로드된다
- [ ] 메모리가 적은 Android에서 카메라를 연 사이 앱이 종료되면 촬영 결과가 사라짐 (알려진 제한)

### 타이머 알림

- [ ] 조리 모드에서 타이머를 처음 시작하면 알림 권한을 요청한다 (Android 13+, iOS)
- [ ] 타이머 시작 후 홈 화면으로 나가면 정해진 시간에 소리와 진동 알림이 온다
- [ ] 일시정지, 다음 단계, 조리 종료, 화면 닫기를 하면 예약한 알림이 오지 않는다
- [ ] 알림 권한을 거부해도 화면 타이머는 계속 동작하고 안내 문구가 보인다
- [ ] Android 14+: 정확한 알람이 기본으로 꺼져 있어 알림이 몇 분 늦을 수 있다
      (설정 → 앱 → 알람 및 리마인더에서 허용하면 정확해짐)
- [ ] 배터리 최적화가 강한 기기(삼성 절전 등)에서 지연이 있는지 확인

### 잠금 화면 / 화면 유지

- [ ] 조리 모드에서는 화면이 자동으로 꺼지지 않는다
- [ ] 조리 모드를 닫으면 다시 원래대로 화면이 자동으로 꺼진다
- [ ] 전원 버튼으로 잠근 뒤 타이머가 끝나면 잠금 화면에 알림 내용이 보인다 (Android: 공개 표시로 설정)
- [ ] 잠금 해제 후 앱으로 돌아오면 남은 시간이 실제 시간에 맞게 다시 계산된다
- [ ] 음성 안내가 무음 모드(iOS)에서도 재생된다

### 공통

- [ ] PC 서버 접속 (같은 Wi-Fi, HTTP), 서버를 껐을 때 연결 오류 문구
- [ ] 앱을 완전히 종료했다가 다시 켜도 저장 레시피, 재료, 장보기 목록이 유지된다
- [ ] 키보드가 입력창을 가리지 않는다 (iOS), 뒤로 가기 버튼으로 모달이 닫힌다 (Android)
