# /// script
# requires-python = ">=3.12"
# dependencies = ["pymupdf>=1.26,<1.28", "pillow>=11,<13"]
# ///
"""Build the 301/302/303 question and solution pairs from CHNragdoll's releases."""
import argparse
import hashlib
import json
import re
import sqlite3
import tempfile
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from zipfile import ZipFile

import pymupdf as fitz
from PIL import Image, ImageChops, ImageDraw

SOURCE = Path(".source/math")
OUT = Path("public/math")
VERSION = "20261108"
RECALL = SOURCE / "2027-math-politics-english.zip"
RECALL_SHA = "da969ab09e6b2dfc15a27a3071f04a88e49d41199c5a2b2bdb5941fb8260495c"
TYPES = {"判断题": "T", "单选题": "C", "填空题": "F", "解答题": "S"}
NUMBER = r"(?:第(?:II?-)?[一二三四五六七八九十\d]+(?:\(\d+\))?题|[一二三四五六七八九十\d]+(?:\(\d+\))?)"
# Both are flagged in the detailed solutions. The 1993 summary table still prints D.
DISPUTED = {("3-1993-IV", "4"), ("3-2002", "2")}
SCALE = 3


@dataclass
class Item:
    kind: str
    label: str
    text: str = ""
    regions: list = field(default_factory=list)


def verify():
    sums = {}
    for path in SOURCE.glob(f"SHA256SUMS*{VERSION}.txt"):
        for line in path.read_text().splitlines():
            digest, name = line.split()
            sums[name] = digest
    sums[RECALL.name] = RECALL_SHA
    for name, digest in sums.items():
        if "-solutions-" in name:
            continue
        with (SOURCE / name).open("rb") as f:
            assert hashlib.file_digest(f, "sha256").hexdigest() == digest, name
    assert len(sums) >= 13


def anki_keys(level):
    # Only read note labels and choice flags. Never execute or serve Anki templates.
    notes = defaultdict(Counter)
    with tempfile.TemporaryDirectory() as tmp:
        with ZipFile(SOURCE / f"Math{level}-Past-Exams-{VERSION}.apkg") as archive:
            db = archive.extract("collection.anki2", tmp)
        conn = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
        for (fields,) in conn.execute("SELECT flds FROM notes WHERE tags LIKE '%year::%'"):
            title, question, _ = fields.split("\x1f")
            if "考试大纲" in title:
                continue
            year, *variant, kind, label = title.split(" · ")
            number = label.replace(" ", "")[1:-1]
            choices = re.findall(r'data-choice="(\d)" data-correct="1"', question)
            assert len(choices) <= 1
            # In these decks the order of the two boolean options is ×, √.
            key = ("NY" if kind == "判断题" else "ABCD")[int(choices[0])] if choices else ""
            part = variant[0].removeprefix("试卷") if variant else ""
            notes[int(year), part][TYPES[kind], number, key] += 1
        conn.close()
    return notes


def pdf(level, kind, recall):
    if not recall:
        return fitz.open(SOURCE / f"all-math{level}-{kind}-{VERSION}.pdf")
    course = f"数学（{'一二三'[level - 1]}）"
    suffix = {"questions": "真题试卷", "answers": "答案速查", "answer-details": "答案详解"}[kind]
    with ZipFile(RECALL) as z:
        return fitz.open(stream=z.read(f"{course}/2027年{course}{suffix}.pdf"), filetype="pdf")


def pages(doc, recall):
    start = 0 if recall else next(p - 1 for depth, t, p in doc.get_toc()
                                  if depth == 1 and t.startswith("1987 "))
    for n in range(start, len(doc)):
        page = doc[n]
        raw = page.get_text()
        if "考生注意事项" in raw:
            year = int(re.search(r"(\d{4}) 年全国", raw)[1])
            first = True
            continue
        yield year, first, page, raw
        first = False


def quick_keys(level, recall):
    tables = defaultdict(str)
    with pdf(level, "answers", recall) as doc:
        for year, _, page, raw in pages(doc, recall):
            for row in re.findall(r"\n答案\n((?:(?:[A-D]|无正确选项)\n)+)", raw):
                tables[year] += row.replace("无正确选项", "?").replace("\n", "")
    return tables


def blocks(page, first, detail, recall):
    """Use drawing order for the top of a matrix, fraction or figure above its baseline."""
    marks = []
    lines = []
    for block in page.get_text("dict")["blocks"]:
        for line in block.get("lines", []):
            start = line["spans"][0]
            x, y = start["origin"]
            if not 56 < y < 795:
                continue
            text = "".join(s["text"] for s in line["spans"]).replace(" ", "")
            marker = None
            if abs(x - 79.37) < .15:
                bold = start["font"] == "FandolSong-Bold"
                title = re.match(r"(?:[一二三]、)?((?:选择|判断|填空|解答)题)", text)
                if bold and title:
                    marker = ("title", TYPES[title[1].replace("选择", "单选")])
                elif detail and bold and (match := re.fullmatch(rf"第({NUMBER})题", text)):
                    marker = ("number", match[1])
                elif not detail and (match := re.match(rf"^({NUMBER})\." + ("" if recall else r"(?=（本题满分|$)"), text)):
                    marker = ("number", match[1])
            if marker:
                marks.append((y, len(lines), marker))
            lines.append(text)
    # Estimate cuts between consecutive TeX blocks from actual glyph and drawing bounds.
    traces = [(s["chars"][0][2], s["seqno"]) for s in page.get_texttrace() if s["chars"]]
    ink = page.get_bboxlog()
    indices = [0]
    for y, _, marker in marks:
        seq = [i for (tx, ty), i in traces if abs(tx - 79.37) < .15 and abs(ty - y) < .15]
        assert seq, (page.number, marker, y)
        indices.append(seq[0])
    indices.append(len(ink))
    bounds = []
    for start, stop in zip(indices, indices[1:]):
        boxes = [b for _, b in ink[start:stop] if 0 < b[1] < 792 and 57 < b[3] < 842 and b[2] > b[0]]
        bounds.append((min((b[1] for b in boxes), default=795), max((b[3] for b in boxes), default=57)))
    cuts = [57]
    for i, (y, _, marker) in enumerate(marks):
        bottom, top = bounds[i][1], bounds[i + 1][0]
        cut = (bottom + top) / 2
        assert bottom <= top + 1 and cuts[-1] <= cut < y, (page.number + 1, marker, y, bottom, top)
        cuts.append(cut)
    cuts.append(792)
    offsets = [0] + [m[1] for m in marks] + [len(lines)]
    events = [("title" if first else "continue", None)] + [m[2] for m in marks]
    for i, (event, value) in enumerate(events):
        text = "".join(lines[offsets[i]:offsets[i+1]])
        yield event, value, text, (page.number, cuts[i], cuts[i+1])


def collect(doc, detail, recall):
    papers = defaultdict(list)
    kind = current = None
    for year, first, page, raw in pages(doc, recall):
        if first:
            kind = current = None
            rom = re.search(r"·([IV]+) 卷", raw.splitlines()[1])
            variant = rom[1] if rom else ""
        for event, value, text, region in blocks(page, first, detail, recall):
            if event == "title":
                kind = value
                current = None
                continue
            if event == "number":
                assert kind
                current = Item(kind, value)
                papers[year, variant].append(current)
            if current:
                current.text += text
                current.regions.append(region)
            else:
                assert not text, (year, text[:80])
    return papers


def mobile_parts(sheet, groups, ref):
    """Clip only at verified whitespace. A whole image remains the fallback and zoom target."""
    ink = ImageChops.invert(sheet)
    full = ink.getbbox()
    width, height = sheet.size
    # TeX groups adjoining labels or a graph into a single drawing on these pages.
    # Split at measured whitespace and still verify full coverage below.
    rows = {"1-2027-10": [0, 135, 194, 254, 340, height],
            "3-2027-10": [0, 223, 283, 342, 428, height]}
    if ref in rows:
        edges = rows[ref]
        groups = {key: [(0, edges[i], width, edges[i+1])]
                  for i, key in enumerate(["", "A", "B", "C", "D"])}
    if ref == "2-2016-4":
        groups = {"": [(0, 0, width, 546)], "A": [(0, 546, 700, 610)], "B": [(700, 546, width, 610)],
                  "C": [(0, 610, 700, height)], "D": [(700, 610, width, height)]}
    if list(groups) == ["", "A", "B", "C", "D"]:
        regions = []
        for boxes in groups.values():
            rect = (max(0, int(min(b[0] for b in boxes))), max(0, int(min(b[1] for b in boxes))),
                    min(width, int(max(b[2] for b in boxes))+1), min(height, int(max(b[3] for b in boxes))+1))
            if rect[0] >= rect[2] or rect[1] >= rect[3]:
                break
            crop = ink.crop(rect).getbbox()
            if not crop:
                break
            x, y, r, b = crop
            regions.append([x+rect[0], y+rect[1], r-x, b-y])
        if len(regions) == 5:
            # Verify that every printed pixel appears exactly once, including drawings.
            rest = ink.copy()
            draw = ImageDraw.Draw(rest)
            for x, y, w, h in regions:
                rect = (x, y, x+w, y+h)
                if ImageChops.difference(ink.crop(rect), rest.crop(rect)).getbbox():
                    break
                draw.rectangle((x, y, x+w-1, y+h-1), fill=0)
            else:
                if not rest.getbbox():
                    return [width, *regions]
    if full[2] - full[0] < width * .91:
        x, y, r, b = full
        return [width, [x, y, r-x, b-y]]


def write_images(level, recall, detail, tasks, layout_only):
    """Render one page at a time, joining continuations without headers or footers."""
    with pdf(level, "answer-details" if detail else "questions", recall) as doc:
        layout = {}
        last = -1
        for paper, n, regions in tasks:
            parts = []
            for page, top, bottom in regions:
                if last != page:
                    pix = doc[page].get_pixmap(matrix=fitz.Matrix(SCALE, SCALE), colorspace=fitz.csGRAY)
                    frame = Image.frombytes("L", (pix.width, pix.height), pix.samples)
                    graphics = []
                    if not detail:
                        labels = {span["seqno"]: chr(span["chars"][0][0]) for span in doc[page].get_texttrace()
                                  if span["font"] == ("LMRoman10-Regular" if recall else "LMRoman10-Bold")
                                  and "".join(chr(c[0]) for c in span["chars"]) in ("A.", "B.", "C.", "D.")}
                        graphics = [(labels.get(i), b) for i, (_, b) in enumerate(doc[page].get_bboxlog())
                                    if b[0] < b[2] and b[1] < b[3] and b[1] > 0 and b[3] < 842]
                    last = page
                strip = frame.crop((0, round(top*SCALE), frame.width, round(bottom*SCALE)))
                box = ImageChops.invert(strip).getbbox()
                if not box:
                    continue
                assert box[1] > 0 and box[3] < strip.height, (paper, n, page + 1, box, strip.height)
                sections = [(label, b) for label, b in graphics if top < (b[1] + b[3])/2 < bottom]
                parts.append((strip, box, round(top*SCALE), sections))
            assert parts, (paper, n)
            left = min(70*SCALE, min(box[0] for _, box, _, _ in parts) - 4)
            right = max(525*SCALE, max(box[2] for _, box, _, _ in parts) + 4)
            height = sum(box[3] - box[1] + 8*SCALE for _, box, _, _ in parts)
            sheet = Image.new("L", (right - left, height), 255)
            y = 4*SCALE
            groups = defaultdict(list)
            group = ""
            for strip, box, offset, sections in parts:
                for label, (x0, y0, x1, y1) in sections:
                    group = label or group
                    dy = y - offset - box[1]
                    groups[group].append((x0*SCALE-left, y0*SCALE+dy, x1*SCALE-left, y1*SCALE+dy))
                sheet.paste(strip.crop((left, box[1], right, box[3])), (0, y))
                y += box[3] - box[1] + 8*SCALE
            path = OUT / paper / (str(n) + ("-answer" if detail else "") + ".webp")
            if not detail and (clips := mobile_parts(sheet, groups, f"{paper}-{n}")):
                layout[f"{paper}-{n}"] = clips
            if layout_only:
                with Image.open(path) as existing:
                    assert existing.size == sheet.size, path
            else:
                path.parent.mkdir(exist_ok=True, parents=True)
                sheet.save(path, quality=83, method=4)
        return layout


def parse(level, render, layout_only, layout):
    notes = anki_keys(level)
    result = {}
    with ProcessPoolExecutor(max_workers=2) as workers:
        jobs = []
        for recall in [False, True]:
            prompts, solutions = [], []
            table = quick_keys(level, recall)
            with pdf(level, "questions", recall) as doc:
                questions = collect(doc, False, recall)
            with pdf(level, "answer-details", recall) as doc:
                answers = collect(doc, True, recall)
            assert questions.keys() == answers.keys()
            for (year, variant), items in questions.items():
                details = answers[year, variant]
                assert [(q.kind, q.label) for q in items] == [(a.kind, a.label) for a in details], (level, year, variant)
                # Math III prints both variants sequentially under a single cover.
                if level == 3 and year <= 1996:
                    split = notes[year, "IV"].total()
                    groups = [("IV", 0, split), ("V", split, len(items))]
                else:
                    groups = [(variant, 0, len(items))]
                for part, start, end in groups:
                    paper = f"{level}-{year}" + ("-" + part if part else "")
                    assert paper not in result
                    key, labels, points = "", [], []
                    for n, (q, a) in enumerate(zip(items[start:end], details[start:end]), 1):
                        answer = ""
                        if q.kind in ("C", "T"):
                            match = re.search(r"【答案】([ABCD×√]|无正确答案)", a.text)
                            assert match, (paper, n, a.text[:90])
                            answer = {"×": "N", "√": "Y", "无正确答案": "?"}.get(match[1], match[1])
                            if q.kind == "C":
                                assert table[year].startswith(answer), (paper, n, table[year], answer)
                                table[year] = table[year][1:]
                            if q.kind == "C" and (paper, q.label) in DISPUTED:
                                assert "考题有误" in a.text
                                answer = ""
                            else:
                                assert answer in "ABCDYN"
                        if not recall:
                            notes[year, part if level == 3 else ""][q.kind, q.label, answer] -= 1
                        key += answer or ("?" if q.kind == "C" else q.kind)
                        labels.append(q.label.removeprefix("第").removesuffix("题"))
                        score = re.search(r"本题满分(\d+)分", q.text)
                        points.append(int(score[1]) if score else 0)
                        prompts.append((paper, n, q.regions))
                        solutions.append((paper, n, a.regions))
                    entry = {"key": key}
                    if labels != list(map(str, range(1, len(labels)+1))):
                        entry["numbers"] = ",".join(labels)
                    if any(points):
                        entry["points"] = points
                    result[paper] = entry
            assert not any(table.values()), table
            if render:
                for detail, tasks in enumerate((prompts, solutions)):
                    if not (layout_only and detail):
                        jobs.append(workers.submit(write_images, level, recall, detail, tasks, layout_only))
        for year, remaining in notes.items():
            assert not any(remaining.values()), (level, year, {k:v for k,v in remaining.items() if v})
        for job in jobs:
            layout.update(job.result())
    print(f"数学{level}  {len(result)} papers  {sum(len(v['key']) for v in result.values())} questions", flush=True)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="verify without rendering")
    parser.add_argument("--layout", action="store_true", help="rebuild the crop coordinates from matching PDFs")
    args = parser.parse_args()
    verify()
    index = {}
    layout = {}
    for level in (1, 2, 3):
        index.update(parse(level, not args.check, args.layout, layout))
    assert len(index) == 143 and sum(len(v["key"]) for v in index.values()) == 3130
    if not args.check:
        print("Mobile option sets:", sum(len(row) == 6 for row in layout.values()))
        Path("src/mathLayout.json").write_text("{\n" + ",\n".join(
            f'  "{k}": ' + json.dumps(v, separators=(",", ":")) for k, v in layout.items()
        ) + "\n}\n")
        Path("src/mathIndex.json").write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n")
