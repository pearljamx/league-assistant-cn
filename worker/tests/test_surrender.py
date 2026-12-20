"""Synthetic HUD pixels. No actual desktop or gameplay input."""
import pathlib
import sys
import unittest
from unittest.mock import Mock, patch

import numpy as np

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import recognizer
from surrender import observe_surrender


def panel(colors='yyyy-', width=1920, height=1080):
    frame = np.full((height, width, 3), 147, dtype=np.uint8)
    w = round(height * .037)
    h = round(w * .33)
    x, y = int(width * .82), int(height * .60)
    frame[y - round(1.24*w):y+round(1.85*w), x-round(.32*w):x+round(5.78*w)] = 30
    for i, color in enumerate(colors):
        left = x + round(i * w * 1.08)
        frame[y:y+h, left:left+w] = {'y': (22, 202, 35), 'n': (22, 44, 210), '-': (43, 60, 67)}[color]
    return frame


def labels(title='发起投降', choice='你选择投降', confidence=.99):
    def read(image):
        return [([(0, image.shape[0]*k)]*4, text, confidence) for k, text in [(.17, title), (.83, choice)]]
    return read


class SurrenderTests(unittest.TestCase):
    def test_reference_shape_and_text_at_different_sizes(self):
        for w, h in [(1280, 720), (1920, 1080), (2560, 1600), (3840, 2160)]:
            with self.subTest(width=w):
                vote = observe_surrender(panel(width=w, height=h), labels())
                self.assertEqual((vote['yes'], vote['no'], vote['own']), (4, 0, 'yes'))
                self.assertLess(vote['left'], .82)
                self.assertTrue(.6 < vote['bottom'] < .8)

    def test_anonymous_header_does_not_identify_initiator(self):
        self.assertEqual(observe_surrender(panel('y----'), labels(choice='是 否'))['own'], 'unknown')
        self.assertEqual(observe_surrender(panel('y----'), labels(choice='你发起了投降'))['own'], 'started')

    def test_mixed_ballots_and_negative_choice(self):
        vote = observe_surrender(panel('yyn--'), labels(choice='你选择不投降'))
        self.assertEqual((vote['yes'], vote['no'], vote['own']), (2, 1, 'no'))
        self.assertEqual(observe_surrender(panel(), labels(choice='你选择不投降'))['own'], 'unknown')

    def test_rejects_other_prompts_and_low_confidence(self):
        self.assertIsNone(observe_surrender(panel(), labels('重开游戏')))
        self.assertIsNone(observe_surrender(panel(), labels(confidence=.67)))

    def test_regular_frame_never_invokes_text_ocr(self):
        ocr = Mock()
        self.assertIsNone(observe_surrender(panel('-----'), ocr))
        ocr.assert_not_called()

    def test_vote_only_does_not_scan_cards_and_quits_on_dismiss(self):
        sct = Mock(monitors=[{}])
        sct.grab.return_value = panel()
        bounds = {'left': 400, 'top': 120, 'width': 1920, 'height': 1080}
        with patch.object(recognizer, 'foreground_game', return_value=bounds), \
             patch.object(recognizer, 'detect_cards') as detect, \
             patch.object(recognizer, 'ocr_rows', side_effect=labels()) as ocr:
            cmd = {'context': 'vote', 'detectCards': False, 'surrender': True}
            result = recognizer.scan(cmd, sct)
            self.assertEqual(result['surrender']['yes'], 4)
            self.assertEqual(result['gameWindow']['x'], 400)
            detect.assert_not_called()
            sct.grab.return_value = panel('-----')
            self.assertNotIn('surrender', recognizer.scan(cmd, sct))
            sct.grab.return_value = panel()
            self.assertNotIn('surrender', recognizer.scan({**cmd, 'surrender': False}, sct))
            ocr.assert_called_once()
