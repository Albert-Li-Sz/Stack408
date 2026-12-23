# /// script
# requires-python = ">=3.11"
# dependencies = ["pymupdf>=1.25", "pillow>=11"]
# ///
"""Render the annual Fantasia1999/kaoyanzhenti exam papers, excluding duplicate anthologies."""
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import argparse
import json

import pymupdf as fitz
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'public/english'
REVISION = '6da0983f832dcf32bba90a4472b11f0891f9c2fc'


def render(job):
    source, level, year = job
    folder = source / '公共课/英语真题' / ('英语一' if level == 1 else '英语二')
    pdf, = folder.glob(f'{year}年*.pdf')
    output = DEST / f'{level}-{year}'
    output.mkdir(parents=True, exist_ok=True)
    with fitz.open(pdf) as doc:
        count = len(doc)
        expected = 13 if year < 2001 else 12 if 2002 <= year <= 2004 else 14
        if count != expected:
            raise ValueError(f'{pdf.name}: expected {expected} pages, got {count}')
        for i, p in enumerate(doc, 1):
            scale = 1500 / p.rect.width
            pm = p.get_pixmap(matrix=fitz.Matrix(scale, scale), colorspace=fitz.csGRAY)
            image = Image.frombytes('L', (pm.width, pm.height), pm.samples)
            # Retain diagrams, marginal directions, underlined translations and question numbering.
            bounds = image.point(lambda v: 255 if v < 160 else 0).getbbox()
            if not bounds or bounds[2] - bounds[0] < 400:
                raise ValueError(f'Check {pdf.name}, page {i}')
            x, y, right, bottom = bounds
            image = image.crop((max(0, x-20), max(0, y-20), min(image.width, right+20), min(image.height, bottom+20)))
            image.save(output / f'{i}.webp', quality=85, method=4)
    print(f'{level}-{year}: {count}', flush=True)
    return dict(level=level, year=year, pages=count, path=pdf.relative_to(source).as_posix())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, nargs='?', default=ROOT / '.source/kaoyanzhenti')
    args = parser.parse_args()
    jobs = [(args.source, level, year) for level, first in ((1, 1998), (2, 2010))
            for year in range(2026, first-1, -1)]
    with ProcessPoolExecutor(max_workers=4) as pool:
        papers = list(pool.map(render, jobs))
    (DEST / 'index.json').write_text(json.dumps(dict(revision=REVISION, papers=papers),
                                                ensure_ascii=False, separators=(',', ':')) + '\n')


if __name__ == '__main__':
    main()
