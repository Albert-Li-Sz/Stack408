# /// script
# requires-python = ">=3.11"
# dependencies = ["pymupdf>=1.25", "numpy>=2", "pillow>=11", "opencv-python-headless>=4.10"]
# ///
"""Build the 24 Wangdao mock papers from six local PDFs and reviewed page boundaries."""
import argparse
from concurrent.futures import ProcessPoolExecutor
import json
from pathlib import Path
import re

import cv2
import numpy as np
from PIL import Image
import pymupdf as fitz

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'public/mock'
LAYOUT = Path(__file__).with_name('mock-layout.json')
SOURCES = {
    2025: [('25王道八套.pdf', 66), ('25王道八套答案.pdf', 97)],
    2026: [('26王道计算机408《八套卷》试卷题目.pdf', 106), ('26王道计算机408《八套卷》答案解析.pdf', 98)],
    2027: [('27王道试题册.pdf', 65), ('27王道解析册.pdf', 96)],
}
# The 2027 paper IV grid disagrees with the worked explanations for 08 and 09.
# The site grades with the latter and shows the discrepancy after answering.
OVERRIDES = {(2027, 4): {8: 'A', 9: 'C'}}


def render(page, slope):
    scale = 1500 / page.rect.width
    pm = page.get_pixmap(matrix=fitz.Matrix(scale, scale), colorspace=fitz.csGRAY)
    im = np.frombuffer(pm.samples, dtype=np.uint8).reshape(pm.height, pm.width)
    if not slope:
        return im
    transform = np.array([[1., 0., 0.], [-slope / 1200, 1., slope * 180 / 1200]])
    return cv2.warpAffine(im, transform, (pm.width, pm.height), borderValue=255)


def boundary(edge):
    # An illustration in the right margin can run past the next question.
    # [left y, separating x, right y] keeps it with the correct stem.
    if isinstance(edge, list):
        left, x, right = edge
        return np.where(np.arange(1500) < x, left, right)
    return np.full(1500, abs(edge))


def fragment(page, start, end):
    top, bottom = boundary(start), boundary(end)
    assert (bottom > top).all()
    y = np.arange(top.min(), bottom.max())[:, None]
    part = np.where((y >= top) & (y < bottom), page[y[:, 0], :1500], 255)[:, 60:1450]
    ink = part < 170
    rows = np.flatnonzero(ink.sum(axis=1) >= 6)
    if rows.size < 4:
        return None
    columns = np.flatnonzero(ink.sum(axis=0) >= 3)
    if not columns.size:
        return None
    # Keep the text scale consistent, even for short prompts.
    x = max(0, columns[0] - 8)
    w = max(1060, columns[-1] + 9 - x)
    return Image.fromarray(part[max(0, rows[0]-4):rows[-1]+5, x:x+w])


def save(pieces, path):
    if not pieces:
        raise ValueError(f'Empty clip {path}')
    image = Image.new('L', (max(im.width for im in pieces) + 12,
                             sum(im.height + 12 for im in pieces)), 255)
    offset = 6
    for im in pieces:
        image.paste(im, (6, offset))
        offset += im.height + 12
    image.save(path, quality=83, method=4)


def extract(doc, layout, folder, suffix):
    starts, pieces = [], []
    # Each row contains PDF page (1 based), slope, bottom of body, and question starts.
    # A negative boundary ends item 40 before the essay heading.
    for number, slope, bottom, cuts in layout:
        page = render(doc[number - 1], slope)
        start = 72 if starts else None
        for edge in [*cuts, bottom]:
            if start is not None:
                part = fragment(page, start, edge)
                if part is not None:
                    pieces.append(part)
            if edge == bottom:
                break
            if isinstance(edge, int) and edge < 0:
                assert len(starts) == 40
                start = None
                continue
            if starts:
                save(pieces, folder / f'{len(starts)}{suffix}.webp')
            starts.append(number)
            pieces = []
            start = edge
    assert len(starts) == 47
    save(pieces, folder / f'47{suffix}.webp')
    return starts


def build(item, root):
    cv2.setNumThreads(1)
    edition, paper = item['edition'], item['paper']
    folder = OUTPUT / f'{edition}-{paper}'
    folder.mkdir(parents=True, exist_ok=True)
    entry = {k: item[k] for k in ('edition', 'paper', 'points')}
    assert re.fullmatch('[ABCD]{40}', item['key']) and len(item['points']) == 7
    answers = list(item['key'])
    for number, choice in OVERRIDES.get((edition, paper), {}).items():
        answers[number-1] = choice
    entry['key'] = ''.join(answers)
    for (name, size), field, suffix in zip(SOURCES[edition], ('questions', 'solutions'), ('', '-answer')):
        matches = list(root.rglob(name))
        if len(matches) != 1:
            raise ValueError(f'需要唯一的 {name}')
        with fitz.open(matches[0]) as doc:
            if len(doc) != size:
                raise ValueError(f'{name} 页数与排版记录不符')
            starts = extract(doc, item[field], folder, suffix)
            if not suffix:
                entry['pages'] = starts
    print(f'{edition} 第 {paper} 套已生成', flush=True)
    return entry


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path, nargs='?', default=Path.home() / 'Downloads/408模拟卷')
    args = parser.parse_args()
    items = json.loads(LAYOUT.read_text())
    assert [(m['edition'], m['paper']) for m in items] == [
        (year, n) for year in (2027, 2026, 2025) for n in range(1, 9)
    ]
    with ProcessPoolExecutor(max_workers=4) as pool:
        index = list(pool.map(build, items, [args.root] * len(items)))
    (OUTPUT / 'index.json').write_text(json.dumps(index, separators=(',', ':')) + '\n')


if __name__ == '__main__':
    main()
