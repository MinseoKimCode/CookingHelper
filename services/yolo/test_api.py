import io
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image

import app as yolo
from detector import MAX_BYTES


class FakeDetector:
    def __init__(self, *_args):
        self.calls = 0

    def detect(self, image):
        self.calls += 1
        return {"image": {"width": image.width, "height": image.height}, "detections": []}


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.model = patch("app.Detector", FakeDetector)
        self.model.start()
        self.client = TestClient(yolo.app)
        self.client.__enter__()
        buffer = io.BytesIO()
        Image.new("RGB", (20, 10)).save(buffer, "JPEG")
        self.photo = buffer.getvalue()

    def tearDown(self):
        self.client.__exit__(None, None, None)
        self.model.stop()

    def post(self, data=None, **headers):
        return self.client.post("/detect", content=self.photo if data is None else data,
                                headers={"Content-Type": "image/jpeg", **headers})

    def test_photo_is_decoded_and_shared_model_is_reused(self):
        self.assertTrue(self.client.get("/health").json()["ready"])
        for _ in range(2):
            response = self.post()
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["image"], {"width": 20, "height": 10})
        self.assertEqual(yolo.app.state.detector.calls, 2)

    def test_invalid_requests_never_reach_the_model(self):
        self.assertEqual(self.post(b"not an image").status_code, 422)
        self.assertEqual(self.post(**{"Content-Type": "text/plain"}).status_code, 415)
        self.assertEqual(self.post(b"x" * (MAX_BYTES + 1)).status_code, 413)
        with patch("app.KEY", "private-key"):
            self.assertEqual(self.post().status_code, 401)
            self.assertEqual(self.post(Authorization="Bearer wrong").status_code, 401)
            self.assertEqual(yolo.app.state.detector.calls, 0)
            self.assertEqual(self.post(Authorization="Bearer private-key").status_code, 200)

    def test_busy_model_returns_retryable_error_and_releases_after_failure(self):
        with yolo.LOCK:
            self.assertEqual(self.post().status_code, 503)
        with patch.object(yolo.app.state.detector, "detect", side_effect=RuntimeError("fixture")):
            with self.assertLogs("hankki.yolo", level="ERROR"):
                self.assertEqual(self.post().status_code, 503)
        self.assertEqual(self.post().status_code, 200)


if __name__ == "__main__":
    unittest.main()
