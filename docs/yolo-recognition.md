# 사진 재료 인식 (탐지 서버)

한끼의 사진 인식은 OpenAI 대신 Python YOLO 서버를 사용합니다. 촬영 → Spring Boot
`POST /api/recognize` → YOLO `POST /detect` → 결과 확인 → 재료 추가 순서입니다.
메뉴 추천·레시피 생성은 기존 OpenAI 기능을 사용합니다.

## 인식 범위

CPU에서 torchvision의 사전학습 탐지 모델(Faster R-CNN MobileNetV3-Large FPN)을 실행합니다.
**라이선스: torchvision과 가중치는 BSD-3-Clause**라 상용 서비스에 그대로 쓸 수 있습니다. 예전에 쓰던
Ultralytics YOLO11(AGPL-3.0)은 2026-12에 뺐습니다(서버·폴더 이름 `yolo`와 `provider: "yolo"`는 호환을 위해 유지).
기본 모델의 COCO
클래스 중 **사과·바나나·당근·브로콜리·오렌지**만 반환합니다. 달걀·양파·토마토 등은
기본 모델의 탐지 대상이 아니며 직접 추가해야 합니다. 인식 범위를 넓히려면 식재료 모델의
추가 학습과 클래스 매핑 변경이 필요합니다.

### OpenAI 보조 인식

YOLO가 지원 재료를 **하나도 찾지 못했을 때만** 같은 사진을 OpenAI 비전에 한 번 보냅니다.
결과는 `provider: "openai"`로 표시되며 박스와 신뢰도 없이 이름만 돌려줍니다.

- 서버에 `OPENAI_API_KEY`가 없으면 보조 인식을 건너뛰고 빈 YOLO 결과를 그대로 돌려줍니다.
- 보조 인식 1회는 AI 요청 한도(`AI_REQUESTS_PER_HOUR`, `AI_TOTAL_REQUESTS_PER_DAY`)를 1회 사용합니다.
  YOLO가 재료를 찾은 경우에는 한도를 쓰지 않습니다.
- 한도 초과나 OpenAI 오류 시에는 오류 대신 빈 결과와 `message`를 돌려주고, 앱은 직접 입력을 안내합니다.
- 이 경우 사진이 OpenAI로 전송됩니다(`store: false`).

처음 실행할 때 공식 모델 가중치를 다운로드하고 메모리에 한 번 불러옵니다.
모델 준비가 끝나면 `Application startup complete`가 표시됩니다. 이후 사진마다 CPU로
추론합니다. 사진은 서버 파일로 저장하지 않습니다.

## 최초 설치 (Windows PowerShell)

Python 3.12가 설치되어 있어야 합니다. 프로젝트 루트에서 실행합니다.
개발 환경에 이미 `services/yolo/.venv`가 준비되어 있다면 이 단계는 건너뜁니다.

```powershell
py -3.12 -m venv services/yolo/.venv
services/yolo/.venv/Scripts/python.exe -m pip install --upgrade pip
services/yolo/.venv/Scripts/python.exe -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
services/yolo/.venv/Scripts/python.exe -m pip install -r services/yolo/requirements.txt
```

macOS/Linux는 `python3.12 -m venv services/yolo/.venv`와 가상환경의 `bin/python`을
사용합니다. 모델 파일과 가상환경은 Git에 포함되지 않으므로 다른 PC에서는 설치가 필요합니다.

## 실행

각각 별도의 터미널에서 실행합니다.

```powershell
# 1. YOLO 서버: http://127.0.0.1:8001
npm.cmd run yolo
```

```powershell
# 2. 기존 Spring Boot API: http://127.0.0.1:3000
npm.cmd run api
```

```powershell
# 3. Expo 앱
npm.cmd start
```

내 냉장고 → 사진 찍기/앨범에서 선택으로 사용합니다. 결과 사진의 박스나 체크 표시로
재료를 선택하고 이름을 수정할 수 있습니다. 같은 재료가 여러 개 검출되어도 목록에는
한 번만 추가합니다. 인식되지 않은 재료는 직접 입력할 수 있습니다. 사진은 전체 비율을
유지해 표시하므로 세로/가로 사진 모두 박스 위치가 이미지와 일치합니다.

## 설정

루트 `.env`는 기존 값을 유지합니다. 아래 기본값은 설정을 추가하지 않아도 사용됩니다.
`npm run yolo`는 `.env`를 읽고 Spring Boot도 같은 파일을 읽습니다.

```dotenv
YOLO_URL=http://127.0.0.1:8001
YOLO_API_KEY=
# 필요할 때만 지정합니다. 상대 모델 경로의 기준은 services/yolo입니다.
# DETECT_CONFIDENCE=0.35
# YOLO_HOST=127.0.0.1
# YOLO_PORT=8001
```

Python 서버의 `/health`로 모델 준비 상태와 지원 재료를 확인할 수 있습니다.
신뢰도는 모델의 탐지 점수이며 정확도를 보장하는 확률이 아닙니다. 겹침·썰린 재료·포장·
어두운 조명에서는 인식이 잘못될 수 있으므로 사용자가 결과를 확인한 뒤 추가합니다.

추론 전 사진의 긴 변을 최대 640px로 줄이고, 모델 입력은 짧은 변 576px·긴 변 최대 640px로
제한하고 CPU bfloat16 혼합 정밀도로 중간 계산의 메모리도 줄입니다.
기본 800px 입력은 Render 512MB 인스턴스에서 실제 사진 처리 중 메모리 초과로
재시작했습니다. 결과의 사진 크기와 정규화한 박스는 원본 사진에 맞춰 반환합니다.
작거나 멀리 있는 재료는 축소 과정에서 놓칠 수 있으므로 가까이 촬영해주세요.

## 스마트폰과 배포

Expo Go로 시연하면 기존 README의 LAN 연결 방식을 사용합니다. 휴대폰은 Spring Boot에만
접속하며 Python 서버는 PC의 `127.0.0.1:8001`에 둡니다. Python 포트를 외부에 열 필요가 없습니다.
웹 카메라를 스마트폰 브라우저에서 사용하려면 HTTPS 주소가 필요합니다.

서로 다른 서버/컨테이너에 배포할 때는 Spring Boot의 `YOLO_URL`을 Python 서비스의 내부
주소로 변경하고 두 서비스에 동일한 `YOLO_API_KEY`를 설정합니다. Python의 바인딩 주소는
내부 네트워크 접근을 위해 `YOLO_HOST=0.0.0.0`으로 설정할 수 있습니다. 키는 `EXPO_PUBLIC_*`에
넣지 않습니다. Python 환경·가중치·CPU 메모리를 지원하는 실행 환경이 필요합니다.
이 기능 추가 자체는 공개 배포를 수행하지 않습니다.

## 검증

```powershell
npm.cmd run test:yolo
npm.cmd test
```

Python 테스트 실행 시 `httpx`가 없으면 `services/yolo/requirements-test.txt`도 설치합니다.
CI는 이 가벼운 테스트 의존성만 설치하며 모델 가중치를 다운로드하지 않습니다.
Python 테스트는 파일 형식/크기/EXIF 회전, 좌표 정규화, 비재료 필터, 중복 재료,
Python API 인증·실패·동시 실행 제한을 검증합니다.
Node 통합 테스트는 실제 Java 서버와 가짜 추론 서버로 연결·인증·오류·응답 검증을 수행하며
실제 모델을 실행하지 않습니다. 실제 탐지 품질은 YOLO 서버와 촬영 사진으로 별도 확인합니다.

참고: [torchvision 탐지 모델](https://pytorch.org/vision/stable/models.html#object-detection), [COCO 클래스](https://cocodataset.org/#explore).
