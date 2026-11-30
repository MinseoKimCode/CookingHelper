# Photo ingredient detection service, deployed separately from the Spring Boot container.
# Build from this folder:  docker build -t hankki-yolo services/yolo
# Spring Boot reaches it through YOLO_URL; set the same YOLO_API_KEY on both services.
# The detector is torchvision's Faster R-CNN MobileNetV3 (BSD-3-Clause), not Ultralytics YOLO (AGPL-3.0).
FROM python:3.12-slim

WORKDIR /app
# CPU-only torch keeps the image ~1GB smaller than the default CUDA build.
RUN pip install --no-cache-dir torch==2.15.0 torchvision==0.29.2 \
  --index-url https://download.pytorch.org/whl/cpu
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

ENV TORCH_HOME=/app/models \
    OMP_NUM_THREADS=1 \
    PYTHONUNBUFFERED=1
# Download the official weights at build time, so a cold start does not fetch them.
RUN python -c "from torchvision.models import detection as d; d.fasterrcnn_mobilenet_v3_large_fpn(weights=d.FasterRCNN_MobileNet_V3_Large_FPN_Weights.DEFAULT)"
COPY app.py detector.py ./

EXPOSE 8001
# Hosting platforms (Render, Koyeb, Hugging Face) pass the port in PORT.
CMD ["sh", "-c", "exec uvicorn app:app --host 0.0.0.0 --port ${PORT:-8001}"]
