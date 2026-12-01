"""COCO ingredient detection. Model loading is explicit so tests need no weights."""

import io
import math
import warnings
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

INGREDIENTS = {
    "apple": "사과",
    "banana": "바나나",
    "carrot": "당근",
    "broccoli": "브로콜리",
    "orange": "오렌지",
}
MAX_BYTES = 5 * 1024 * 1024
MAX_PIXELS = 25_000_000


class InvalidPhoto(ValueError):
    pass


def open_photo(data: bytes) -> Image.Image:
    if not data or len(data) > MAX_BYTES:
        raise InvalidPhoto("사진은 5MB 이하여야 해요.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data)) as photo:
                if photo.format not in {"JPEG", "PNG", "WEBP"}:
                    raise InvalidPhoto("JPEG, PNG, WebP 사진을 선택해주세요.")
                if max(photo.size) > 10_000 or photo.width * photo.height > MAX_PIXELS:
                    raise InvalidPhoto("사진 해상도를 줄여주세요.")
                return ImageOps.exif_transpose(photo).convert("RGB")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError,
            Image.DecompressionBombWarning) as error:
        raise InvalidPhoto("사진을 읽을 수 없어요.") from error


def format_detections(names, rows, width: int, height: int, confidence: float):
    detections = []
    for x1, y1, x2, y2, score, class_id in rows:
        label = names.get(int(class_id), "")
        if label not in INGREDIENTS or not all(math.isfinite(v) for v in (x1, y1, x2, y2, score)):
            continue
        if score < confidence or score > 1:
            continue
        box = [
            max(0.0, min(1.0, x1 / width)),
            max(0.0, min(1.0, y1 / height)),
            max(0.0, min(1.0, x2 / width)),
            max(0.0, min(1.0, y2 / height)),
        ]
        if box[0] >= box[2] or box[1] >= box[3]:
            continue
        detections.append({
            "name": INGREDIENTS[label], "label": label,
            "confidence": round(float(score), 4), "box": box,
        })
    detections.sort(key=lambda item: item["confidence"], reverse=True)
    detections = detections[:40]
    return {
        "provider": "yolo",
        "image": {"width": width, "height": height},
        "ingredients": list(dict.fromkeys(item["name"] for item in detections)),
        "detections": detections,
    }


class Detector:
    def __init__(self, model_path: str, confidence: float = 0.35):
        from ultralytics import YOLO

        if not 0 < confidence <= 1:
            raise ValueError("YOLO_CONFIDENCE must be greater than 0 and at most 1")
        path = Path(model_path)
        path.parent.mkdir(parents=True, exist_ok=True)
        self.model = YOLO(str(path))
        self.confidence = confidence
        self.classes = [key for key, name in self.model.names.items() if name in INGREDIENTS]
        if not self.classes:
            raise ValueError("This model has no supported COCO ingredient classes")
        # Initialize the predictor at startup, rather than during the first phone request.
        self.detect(Image.new("RGB", (640, 640)))

    def detect(self, photo: Image.Image):
        result = self.model.predict(
            source=photo, conf=self.confidence, classes=self.classes,
            imgsz=640, max_det=40, device="cpu", verbose=False,
            save=False,
        )[0]
        rows = [] if result.boxes is None else result.boxes.data.cpu().tolist()
        return format_detections(self.model.names, rows, photo.width, photo.height, self.confidence)
