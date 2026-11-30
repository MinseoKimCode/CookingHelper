import io
import unittest
from contextlib import nullcontext
from types import SimpleNamespace

from PIL import Image

from detector import Detector, InvalidPhoto, MAX_BYTES, format_detections, open_photo


class DetectionTests(unittest.TestCase):
    def test_large_photo_is_bounded_before_tensor_conversion_and_boxes_still_align(self):
        detector = object.__new__(Detector)
        detector.torch = SimpleNamespace(
            inference_mode=nullcontext, bfloat16="bfloat16",
            autocast=lambda *args, **kwargs: nullcontext(),
        )
        detector.names = {1: "apple"}
        detector.confidence = 0.35
        sizes = []
        detector.transform = lambda photo: sizes.append(photo.size) or photo
        def tensor(value):
            return SimpleNamespace(tolist=lambda: value)
        detector.model = lambda inputs: [{
            "boxes": tensor([[64, 32, 320, 160]]),
            "scores": tensor([0.9]), "labels": tensor([1]),
        }]
        with Image.new("RGB", (2560, 1280)) as photo:
            result = detector.detect(photo)
            self.assertEqual(photo.size, (2560, 1280))
        self.assertEqual(sizes, [(640, 320)])
        self.assertEqual(result["image"], {"width": 2560, "height": 1280})
        self.assertEqual(result["detections"][0]["box"], [0.1, 0.1, 0.5, 0.5])

    def test_filters_people_and_preserves_multiple_boxes_for_one_ingredient(self):
        result = format_detections(
            {0: "person", 1: "carrot", 2: "broccoli"},
            [[0, 0, 10, 10, 0.99, 0], [10, 20, 50, 80, 0.9, 1],
             [20, 10, 60, 70, 0.8, 1], [0, 0, 10, 10, 0.2, 2]],
            100, 100, 0.35,
        )
        self.assertEqual(result["ingredients"], ["당근"])
        self.assertEqual(len(result["detections"]), 2)
        self.assertEqual(result["detections"][0]["box"], [0.1, 0.2, 0.5, 0.8])

    def test_clips_boxes_and_drops_empty_or_invalid_results(self):
        result = format_detections(
            {1: "apple"}, [[-5, -10, 200, 80, 0.9, 1], [9, 9, 5, 5, 0.8, 1],
                           [0, 0, 2, 2, float("nan"), 1]], 100, 100, 0.35,
        )
        self.assertEqual(len(result["detections"]), 1)
        self.assertEqual(result["detections"][0]["box"], [0, 0, 1, 0.8])
        self.assertEqual(format_detections({}, [], 100, 100, 0.35)["ingredients"], [])

    def test_rejects_invalid_and_oversized_files(self):
        for data in (b"", b"not an image", b"x" * (MAX_BYTES + 1)):
            with self.assertRaises(InvalidPhoto):
                open_photo(data)
        buffer = io.BytesIO()
        Image.new("RGB", (10001, 1)).save(buffer, "PNG")
        with self.assertRaises(InvalidPhoto):
            open_photo(buffer.getvalue())

    def test_exif_orientation_matches_normalized_box_space(self):
        buffer = io.BytesIO()
        photo = Image.new("RGB", (20, 10))
        exif = photo.getexif()
        exif[274] = 6
        photo.save(buffer, "JPEG", exif=exif)
        with open_photo(buffer.getvalue()) as decoded:
            self.assertEqual(decoded.size, (10, 20))
            self.assertEqual(decoded.mode, "RGB")


if __name__ == "__main__":
    unittest.main()
