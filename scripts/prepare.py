# /// script
# requires-python = ">=3.11"
# dependencies = ["pdfplumber==0.11.9", "pypdfium2==5.13.0", "Pillow==13.0.0", "numpy>=2.2,<3"]
# ///
"""Rebuild the static question bank from the pinned 408-exam-paper checkout."""
import json
import re
import shutil
from pathlib import Path

import numpy as np
import pdfplumber
import pypdfium2 as pdfium
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT / ".source/408-exam-paper"
OUT = ROOT / "public/bank"
SOURCE = "4695305f5a85870d802db6c633fe65e69c27117c"
# Subjects in paper order: data structures, computer organization, OS, networks.
ESSAYS = {2014: "0031122", 2016: "3001122", 2019: "0022113"}
RELATED = {
    (2014, 43): [42], (2014, 45): [44], (2015, 44): [43],
    (2017, 44): [43], (2017, 45): [43, 44], (2018, 45): [44],
    (2019, 46): [45], **{(y, 44): [43] for y in range(2023, 2027)},
}
# A few floating diagrams extend into the whitespace of adjoining questions.
FLOATS = {(2009, 1): (3, 467), (2010, 1): (4, 406), (2010, 2): (8, 397),
          (2017, 1): (5, 496), (2020, 1): (5, 447), (2023, 1): (5, 464)}


def subject(year, num):
    if num <= 40:
        return sum(num > end for end in (10 if year == 2009 else 11, 22, 32))
    return int(ESSAYS.get(year, "0011223")[num - 41])


def join_parts(parts, path):
    assert parts, path
    w = max(p.width for p in parts)
    im = Image.new("L", (w, sum(p.height + 8 for p in parts)), 255)
    y = 4
    for p in parts:
        im.paste(p, (0, y))
        y += p.height + 8
    im.save(path, quality=88, method=4)


def trim(image, cutoff=200):
    rows = np.flatnonzero((np.asarray(image) < cutoff).sum(axis=1) > 5)
    if len(rows) < 4:
        return None
    return image.crop((0, max(0, rows[0] - 4), image.width, min(rows[-1] + 5, image.height)))


def gap(density, target, radius):
    """Split at the nearest quiet row, allowing for baseline and scan drift."""
    center = round(target)
    start = max(0, center - radius)
    end = min(len(density), center + radius + 1)
    cost = density[start:end] + np.abs(np.arange(start, end) - target) * 0.65
    return start + int(cost.argmin())


def typeset(lines):
    # Reflow only straightforward prose. Complex math, graphics, tables and
    # code blocks stay in their original layout. Every item retains a facsimile.
    raw = ' '.join(lines)
    raw = re.sub(r'^\d+\.\s*', '', raw).replace("．．", "").replace("．", ".")
    raw = re.sub(r' +([，。、；：）])', r'\1', raw)
    raw = re.sub(r'(?<=[\u4e00-\u9fff]) +(?=[\u4e00-\u9fff])', '', raw)
    raw = re.sub(r'（ +', '（', raw)
    preview = raw.split(' A.')[0].strip()[:100]
    fields = re.split(r'\s+([A-D])\.\s*', raw)
    if len(fields) != 9 or fields[1::2] != list('ABCD') or not all(fields[::2]):
        return {"preview": preview}
    if re.search(r'\(cid:|\ufffd|[\ue000-\uf8ff]|\{[^}]*;|[\x00-\x1f]', raw):
        return {"preview": preview}
    stem = re.sub(r'\s+(?=(?:I{1,3}|IV|V|VI|[Ⅰ-Ⅵ])\.)', '\n', fields[0])
    stem = re.sub(r'([。；]) *(?=[IⅠ]\. )', r'\1\n', stem)
    if '。' in stem:
        stem = re.sub(r'。(?=\n|$)', '____。', stem, count=1)
    return {"stem": stem, "choices": fields[2::2]}


def question_data(year, keys, dest):
    path = REPO / f"papers-rebuild/{year}.pdf"
    doc = pdfium.PdfDocument(path)
    pages, starts = {}, {}
    scale = 3
    with pdfplumber.open(path) as paper:
        for i, page in enumerate(paper.pages, 1):
            # The footer starts below 806 pt. Use left margin number runs
            # rather than paragraph order, which breaks for diagrams and code.
            lines = [(l["top"], l["text"]) for l in page.extract_text_lines(return_chars=False)]
            for c in page.chars:
                if c["x0"] >= 40 or not c["text"].isdigit():
                    continue
                number = ''.join(x["text"] for x in page.chars
                                 if x["x0"] < 58 and abs(x["top"] - c["top"]) < 4)
                match = re.match(r"^(\d+)\.", number)
                if match:
                    starts[int(match[1])] = (i, c["top"])
            if i == 1 or i <= len(doc) - 7:
                small = [(x["top"] + x["bottom"]) / 2 for x in page.chars
                         if x["text"].strip() and x["size"] < 10.5 and x["text"] != "．"]
            else:
                small = []
            shapes = [s for s in [*page.rects, *page.curves, *page.lines]
                      if not (s["height"] < 1.6 and 35 <= s["width"] <= 53)]
            image = doc[i - 1].render(scale=scale, grayscale=True).to_pil().copy()
            floating = []
            for fig in page.images:
                owner = FLOATS.get((year, i))
                if owner and abs(fig['x0'] - owner[1]) < 2:
                    box = tuple(round(fig[k] * scale) for k in ("x0", "top", "x1", "bottom"))
                    floating.append((owner[0], box, image.crop(box)))
                    image.paste(255, box)
                else:
                    shapes.append(fig)
            density = (np.asarray(image)[:, 30*scale:573*scale] < 220).sum(axis=1)
            marks = small + [(s["top"] + s["bottom"]) / 2 for s in shapes]
            pages[i] = (lines, image, density, floating, marks)
    doc.close()
    assert sorted(starts) == list(range(1, 48)), year
    if year == 2016:
        pages[5][1].crop((95*scale, 85*scale, 520*scale, 345*scale)).save(dest/"shared.webp", quality=94)
    result = []
    for n in range(1, 48):
        first, top = starts[n]
        last, end = starts.get(n + 1, (len(pages), 806))
        if n == 40:
            end -= 16  # section heading
        if year == 2016 and n == 32:
            end -= 16
        if year == 2016 and n == 34:
            end = 85
        words, parts, complex_layout = [], [], False
        for i in range(first, last + 1):
            t, b = (top if i == first else 34), (end if i == last else 806)
            if b - t < 6:
                continue
            lines, image, density, floating, marks = pages[i]
            words.extend(line for y, line in lines if t - 4 < y < b - 4)
            complex_layout |= any(t - 2.6 <= y < b - 2.6 for y in marks)
            y0 = gap(density, (t - 1.8) * scale, 5)
            y1 = gap(density, (b - 1.8) * scale, 5) if b != 85 else b * scale
            layer = image.crop((0, y0, image.width, y1))
            for owner, (x, yt, _, yb), fig in floating:
                if owner == n:
                    complex_layout = True
                    start = min(yt, y0)
                    canvas = Image.new("L", (image.width, max(yb, y1) - start), 255)
                    canvas.paste(layer, (0, y0 - start))
                    canvas.paste(fig, (x, yt - start))
                    layer = canvas
            part = trim(layer.crop((30*scale, 0, 573*scale, layer.height)))
            if part:
                parts.append(part)
        join_parts(parts, dest/f"{n}.webp")
        item = {"number": n, "subject": subject(year, n), "page": first}
        if n <= 40:
            item["answer"] = keys[n - 1]
        if (year, n) in RELATED:
            item["related"] = RELATED[(year, n)]
        if not complex_layout and n <= 40:
            item.update(typeset(words))
        else:
            item["preview"] = re.sub(r"^\d+\.\s*", "", ''.join(words)).split('A.')[0][:100]
        result.append(item)
    return result


def solution_images(year, anchors, dest):
    # Each anchor is a 1-based page followed by thousandths of page height.
    # Scans in several years have no text layer. Their positions are transcribed.
    doc = pdfium.PdfDocument(REPO / f"answers/{year}-answer.pdf")
    end_page = 12 if year == 2020 else len(doc)  # 2020 ends with a different paper
    bounds = {
        2019: (65, 955), 2020: (55, 943), 2021: (65, 940),
        2022: (40, 946), 2023: (50, 952), 2024: (38, 727),
        2025: (124, 744), 2026: (94, 731),
    }
    top, bottom = bounds.get(year, (56, 960))
    margins = {2024: (98, 716), 2025: (193, 816), 2026: (147, 842)}
    left, right = margins.get(year, (46, 964))
    pages = {}
    positions = [tuple(map(int, a.split('.'))) for a in anchors]
    positions.append((end_page, 960 if year == 2024 else bottom))
    assert len(anchors) == (47 if year <= 2023 else 7)
    for n, ((first, t), (last, b)) in enumerate(zip(positions, positions[1:]), 48-len(anchors)):
        pieces = []
        for i in range(first, last + 1):
            if (year, i) == (2024, 4):  # duplicate scan of page 3
                continue
            if i not in pages:
                page = doc[i - 1]
                im = page.render(scale=(2600 if year >= 2024 else 1950) / page.get_height(),
                                 grayscale=True).to_pil().copy()
                im = im.crop((round(im.width*left/1000), 0, round(im.width*right/1000), im.height))
                density = (np.asarray(im) < 152).sum(axis=1)
                pages[i] = (im, density)
            im, density = pages[i]
            k = im.height / 1000
            y0 = gap(density, (t-4)*k, 10) if i == first else round(top*k)
            y1 = gap(density, (b-4)*k, 10) if i == last else round(bottom*k)
            if y1 - y0 > 8:
                part = trim(im.crop((0, y0, im.width, y1)), 148)
                if part:
                    pieces.append(part)
        join_parts(pieces, dest/f"s{n}.webp")
    doc.close()


def read_table(name):
    rows = Path(__file__).with_name(name).read_text().splitlines()
    return {int(line[:4]): line[5:].split() for line in rows if line.strip()}


def main():
    if not REPO.is_dir():
        raise SystemExit(f"Missing {REPO}, check out revision {SOURCE} first.")
    keys = read_table('keys.txt')
    solutions = read_table('solutions.txt')
    OUT.mkdir(exist_ok=True, parents=True)
    shutil.copyfile(REPO/"LICENSE", OUT/"LICENSE.txt")
    data = {}
    for year in range(2026, 2008, -1):
        dest = OUT / str(year)
        dest.mkdir(exist_ok=True)
        key = ''.join(keys[year])
        assert re.fullmatch(r"[A-D]{40}", key), year
        data[year] = question_data(year, key, dest)
        solution_images(year, solutions[year], dest)
        print(year, sum('stem' in q for q in data[year]), 'reflowable questions', flush=True)
    (OUT/'index.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')


if __name__ == "__main__":
    main()
