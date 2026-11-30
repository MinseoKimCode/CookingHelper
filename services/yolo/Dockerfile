# YOLO photo recognition service, deployed separately from the Spring Boot container.
# Build from this folder:  docker build -t hankki-yolo services/yolo
# Spring Boot reaches it through YOLO_URL; set the same YOLO_API_KEY on both services.
FROM python:3.12-slim

# OpenCV (pulled in by ultralytics) needs these shared libraries even without a display.
RUN apt-get update \
  && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
# CPU-only torch keeps the image ~1GB smaller than the default CUDA build.
RUN pip install --no-cache-dir torch==2.15.0 torchvision==0.29.2 \
  --index-url https://download.pytorch.org/whl/cpu
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

ENV YOLO_CONFIG_DIR=/app/.config \
    YOLO_MODEL=/app/models/yolo11n.pt \
    OMP_NUM_THREADS=1 \
    PYTHONUNBUFFERED=1
COPY app.py detector.py ./
# Download the official weights at build time, so a cold start does not fetch them.
RUN python -c "from ultralytics import YOLO; YOLO('/app/models/yolo11n.pt')"

EXPOSE 8001
# Hosting platforms (Render, Koyeb, Hugging Face) pass the port in PORT.
CMD ["sh", "-c", "exec uvicorn app:app --host 0.0.0.0 --port ${PORT:-8001}"]
