"""Private service for Spring Boot only: photo ingredient detection (/detect) and voice (/tts).

The folder and service keep the name "yolo" from the first model; detection now uses torchvision
(BSD-3-Clause), see detector.py.
"""

import asyncio
import hmac
import logging
import os
import re
import threading
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, Response
from starlette.concurrency import run_in_threadpool

from detector import Detector, INGREDIENTS, InvalidPhoto, MAX_BYTES, open_photo

LOG = logging.getLogger("hankki.yolo")
ROOT = Path(__file__).resolve().parent
# Detection weights are cached here (the Docker image sets TORCH_HOME and fetches them at build).
os.environ.setdefault("TORCH_HOME", str(ROOT / "models"))
KEY = os.environ.get("YOLO_API_KEY", "")
LOCK = threading.Lock()


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.detector = Detector(
        float(os.environ.get("DETECT_CONFIDENCE", os.environ.get("YOLO_CONFIDENCE", "0.35"))),
    )
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None)


@app.get("/health")
def health():
    return {"ready": True, "provider": "yolo", "ingredients": list(INGREDIENTS.values())}


def infer(data: bytes):
    if not LOCK.acquire(blocking=False):
        raise HTTPException(503, "다른 사진을 인식 중이에요. 잠시 후 다시 시도해주세요.")
    try:
        try:
            photo = open_photo(data)
        except InvalidPhoto as error:
            raise HTTPException(422, str(error)) from error
        with photo:
            return app.state.detector.detect(photo)
    except HTTPException:
        raise
    except Exception as error:
        LOG.exception("YOLO inference failed")
        raise HTTPException(503, "사진 인식에 실패했어요.") from error
    finally:
        LOCK.release()


def authorize(request: Request):
    if KEY and not hmac.compare_digest(
        request.headers.get("authorization", "").encode("utf-8"),
        ("Bearer " + KEY).encode("utf-8"),
    ):
        raise HTTPException(401, "인증이 필요해요.")


VOICE = re.compile(r"[a-z]{2}-[A-Z]{2}-[A-Za-z]+Neural")
RATE = re.compile(r"[+-]\d{1,2}%")
MAX_TTS_TEXT = 600


@app.post("/tts")
async def tts(request: Request):
    """Natural Korean voice through edge-tts (Edge's read-aloud voices, no key).

    Unofficial: if Microsoft changes the service this fails, and Spring Boot then lets
    the app fall back to the device voice. Spring Boot caches every clip on disk.
    """
    authorize(request)
    try:
        body = await request.json()
    except ValueError as error:
        raise HTTPException(400, "JSON 본문이 필요해요.") from error
    text = " ".join(str(body.get("text", "")).split())
    voice = str(body.get("voice", "ko-KR-SunHiNeural"))
    rate = str(body.get("rate", "+0%"))
    if not text or len(text) > MAX_TTS_TEXT or not VOICE.fullmatch(voice) or not RATE.fullmatch(rate):
        raise HTTPException(400, "음성으로 바꿀 문장을 확인해주세요.")
    try:
        import edge_tts

        async def collect():
            audio = bytearray()
            async for chunk in edge_tts.Communicate(text, voice, rate=rate).stream():
                if chunk.get("type") == "audio":
                    audio.extend(chunk["data"])
            return bytes(audio)

        audio = await asyncio.wait_for(collect(), timeout=20)
    except Exception as error:
        LOG.warning("edge-tts failed: %s", error)
        raise HTTPException(503, "음성을 만들지 못했어요.") from error
    if len(audio) < 100:
        raise HTTPException(503, "음성을 만들지 못했어요.")
    return Response(audio, media_type="audio/mpeg")


@app.post("/detect")
async def detect(request: Request):
    authorize(request)
    if request.headers.get("content-type", "").split(";")[0].strip() not in {
        "image/jpeg", "image/png", "image/webp",
    }:
        raise HTTPException(415, "이미지 파일을 전송해주세요.")
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > MAX_BYTES:
            raise HTTPException(413, "사진은 5MB 이하여야 해요.")
    return await run_in_threadpool(infer, bytes(data))
