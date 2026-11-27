"""Private inference service: only Spring Boot should call /detect."""

import hmac
import logging
import os
import threading
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from starlette.concurrency import run_in_threadpool

from detector import Detector, INGREDIENTS, InvalidPhoto, MAX_BYTES, open_photo

LOG = logging.getLogger("hankki.yolo")
ROOT = Path(__file__).resolve().parent
os.environ.setdefault("YOLO_CONFIG_DIR", str(ROOT / ".config"))
KEY = os.environ.get("YOLO_API_KEY", "")
LOCK = threading.Lock()


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.detector = Detector(
        os.environ.get("YOLO_MODEL", str(ROOT / "models" / "yolo11n.pt")),
        float(os.environ.get("YOLO_CONFIDENCE", "0.35")),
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


@app.post("/detect")
async def detect(request: Request):
    if KEY and not hmac.compare_digest(
        request.headers.get("authorization", "").encode("utf-8"),
        ("Bearer " + KEY).encode("utf-8"),
    ):
        raise HTTPException(401, "인증이 필요해요.")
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
