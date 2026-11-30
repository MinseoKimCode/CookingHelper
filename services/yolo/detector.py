"""COCO ingredient detection (torchvision, BSD-3-Clause). Model loading is explicit so tests need no weights."""

import io
import math
import warnings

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
    """Faster R-CNN MobileNetV3-Large FPN from torchvision, trained on COCO.

    torchvision and its weights are BSD-3-Clause licensed, so the service can run commercially
    without publishing its source (Ultralytics YOLO is AGPL-3.0). The weights (~75MB) download to
    TORCH_HOME the first time; the Docker image fetches them at build time.
    """

    def __init__(self, confidence: float = 0.35):
        import torch
        from torchvision.models import detection

        if not 0 < confidence <= 1:
            raise ValueError("DETECT_CONFIDENCE must be greater than 0 and at most 1")
        torch.set_num_threads(1)
        weights = detection.FasterRCNN_MobileNet_V3_Large_FPN_Weights.DEFAULT
        self.model = detection.fasterrcnn_mobilenet_v3_large_fpn(
            weights=weights, box_score_thresh=confidence,
            # Bound feature-map memory on 512MB hosts. The default 800px short edge
            # starts successfully but can exceed the limit on a real photo.
            min_size=576, max_size=640, rpn_post_nms_top_n_test=150,
        ).eval()
        self.transform = weights.transforms()
        self.names = dict(enumerate(weights.meta["categories"]))
        if not any(name in INGREDIENTS for name in self.names.values()):
            raise ValueError("This model has no supported COCO ingredient classes")
        self.confidence = confidence
        self.torch = torch
        # Initialize at startup, rather than during the first phone request.
        self.detect(Image.new("RGB", (640, 640)))

    def detect(self, photo: Image.Image):
        original_size = {"width": photo.width, "height": photo.height}
        # Resize before converting to float tensors: a 25MP upload alone would
        # otherwise allocate ~300MB, even when the model later resizes it again.
        if max(photo.size) > 640:
            photo = ImageOps.contain(photo, (640, 640))
        # CPU mixed precision bounds activation memory as well as image size.
        with self.torch.inference_mode(), self.torch.autocast("cpu", dtype=self.torch.bfloat16):
            out = self.model([self.transform(photo)])[0]
        rows = [
            [*box, score, label]
            for box, score, label in zip(
                out["boxes"].tolist(), out["scores"].tolist(), out["labels"].tolist()
            )
        ]
        result = format_detections(self.names, rows, photo.width, photo.height, self.confidence)
        result["image"] = original_size
        return result
