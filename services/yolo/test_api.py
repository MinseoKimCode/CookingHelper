import io
import sys
import types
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


class FakeCommunicate:
    """Stands in for edge_tts.Communicate so tests never reach Microsoft."""

    calls = []
    fail = False

    def __init__(self, text, voice, rate="+0%"):
        FakeCommunicate.calls.append((text, voice, rate))

    async def stream(self):
        if FakeCommunicate.fail:
            raise ConnectionError("blocked")
        yield {"type": "WordBoundary"}
        yield {"type": "audio", "data": b"\xff\xf3" + b"a" * 300}


class TtsTests(ApiTests):
    def setUp(self):
        super().setUp()
        FakeCommunicate.calls = []
        FakeCommunicate.fail = False
        self.edge = patch.dict(sys.modules, {"edge_tts": types.SimpleNamespace(Communicate=FakeCommunicate)})
        self.edge.start()

    def tearDown(self):
        self.edge.stop()
        super().tearDown()

    def speak(self, body, **headers):
        return self.client.post("/tts", json=body, headers=headers)

    def test_text_becomes_mp3_with_the_requested_voice(self):
        response = self.speak({"text": " 1단계,  양파를\n볶아요. ", "voice": "ko-KR-InJoonNeural", "rate": "-4%"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["content-type"], "audio/mpeg")
        self.assertTrue(response.content.startswith(b"\xff\xf3"))
        self.assertEqual(FakeCommunicate.calls, [("1단계, 양파를 볶아요.", "ko-KR-InJoonNeural", "-4%")])

    def test_bad_input_and_missing_key_never_reach_edge(self):
        for body in [{}, {"text": ""}, {"text": "가" * 601}, {"text": "안녕", "voice": "bad"},
                     {"text": "안녕", "rate": "fast"}]:
            self.assertEqual(self.speak(body).status_code, 400)
        with patch("app.KEY", "private-key"):
            self.assertEqual(self.speak({"text": "안녕"}).status_code, 401)
            self.assertEqual(
                self.speak({"text": "안녕"}, Authorization="Bearer private-key").status_code, 200
            )
        self.assertEqual(len(FakeCommunicate.calls), 1)

    def test_edge_failure_is_a_retryable_error(self):
        FakeCommunicate.fail = True
        with self.assertLogs("hankki.yolo", level="WARNING"):
            self.assertEqual(self.speak({"text": "안녕"}).status_code, 503)


if __name__ == "__main__":
    unittest.main()
