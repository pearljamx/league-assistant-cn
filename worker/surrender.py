"""Read the visible five-slot surrender dialog. Never attribute a slot to a player's position."""
import re

import cv2
import numpy as np


def _masks(image):
    b, g, r = cv2.split(image)
    # 区分翠绿票格、红色票格和下方偏青的倒计时。固定投票框样式之外宁可不显示。
    yes = (g >= 125) & (b < 110) & (r < 120) & (g > cv2.add(r, 52)) & (g > cv2.add(b, 60))
    no = (r >= 140) & (g < 125) & (b < 130) & (r > cv2.add(g, 60)) & (r > cv2.add(b, 50))
    return yes, no


def _read_text(panel, ocr):
    # 只接受游戏投票框的明确文案。发起投降是标题，不能据此把本人标成发起人。
    if panel.shape[1] < 280:
        panel = cv2.resize(panel, (320, round(320 * panel.shape[0] / panel.shape[1])))
    header, choice = [], []
    for box, text, confidence in ocr(panel):
        if confidence < .84:
            continue
        ratio = sum(p[1] for p in box) / len(box) / panel.shape[0]
        text = re.sub(r'[^\u4e00-\u9fff]', '', str(text))
        if ratio < .40:
            header.append(text)
        if ratio > .60:
            choice.append(text)
    if ''.join(header) not in {'发起投降', '发起投降投票', '投降', '投降投票', '是否投降', '提前投降'}:
        return None
    message = ''.join(choice)
    if message in {'你发起投降', '你发起了投降', '你已发起投降', '你发起了投降投票'}:
        return 'started'
    if message in {'你选择投降', '你选择了投降', '你已选择投降', '你同意投降', '你已同意投降'}:
        return 'yes'
    if message in {'你选择拒绝', '你拒绝投降', '你拒绝了投降', '你选择不投降', '你选择了不投降',
                   '你选择拒绝投降', '你选择继续战斗', '你已拒绝投降', '你不同意投降'}:
        return 'no'
    return 'unknown'


def observe_surrender(image, ocr):
    """Find a vote grid in the right HUD. No OCR on ordinary frames."""
    height, width = image.shape[:2]
    if width < 600 or height < 400:
        return None
    left, top = int(width * .54), int(height * .33)
    # 先在小图找首个绿色矩形，再用原始像素复核五格、底色和标题。
    step = max(1, width // 1500)
    roi = image[top:int(height * .945):step, left::step]
    green, _ = _masks(roi)
    stats = cv2.connectedComponentsWithStats(green.astype(np.uint8), connectivity=4)[2][1:]
    attempts = 0
    for x, y, w, h, area in sorted(stats.tolist(), key=lambda row: row[0]):
        if not (2.0 <= w / h <= 5.6 and area >= .73 * w * h and
                .010 <= w * step / width <= .058 and h >= 3):
            continue
        x, y, w, h = left + x * step, top + y * step, w * step, h * step
        x0, y0 = x - round(.33 * w), y - round(1.26 * w)
        x1, y1 = min(width, x + round(5.77 * w)), min(height, y + round(1.85 * w))
        if x0 < 0 or y0 < 0 or x1 - x < w * 5.15 or y1 - y < w * 1.53:
            continue
        panel = image[y0:y1, x0:x1]
        if np.mean(cv2.cvtColor(panel, cv2.COLOR_BGR2GRAY) < 95) < .64:
            continue
        positives = negatives = 0
        for i in range(5):
            mid = round(x + (.49 + i * 1.085) * w)
            dx = max(2, int(.215 * w))
            cell = image[y + int(h * .24):y + max(2, int(h * .69)), mid - dx:mid + dx]
            if not cell.size:
                break
            yes, no = _masks(cell)
            if np.mean(yes) > .70:
                positives += 1
            elif np.mean(no) > .70:
                negatives += 1
            elif np.mean(np.max(cell, axis=2) < 115) < .85:
                break
        else:
            # 截图已包含的其他程序面板不能充当游戏票源。
            if not positives:
                continue
            choice = _read_text(panel, ocr)
            attempts += 1
            if choice is not None:
                if choice == 'no' and not negatives:
                    choice = 'unknown'
                return {'yes': positives, 'no': negatives, 'own': choice,
                        'left': round(x0 / width, 4), 'bottom': round(y1 / height, 4)}
            if attempts >= 2:
                break
    return None
