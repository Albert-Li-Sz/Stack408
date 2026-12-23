# /// script
# requires-python = ">=3.11"
# dependencies = ["pymupdf>=1.25", "numpy>=2", "pillow>=11"]
# ///
"""Extract the local 2027 Wangdao revision books. Only exercise/answer clips are emitted."""
from pathlib import Path
import argparse
from functools import lru_cache
import json
import re

import numpy as np
import pymupdf as fitz
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
BOOKS = ['数据结构', '计算机组成原理', '操作系统', '计算机网络']
SCALE = 3
OUT = ROOT / 'public/wangdao'
PAST = re.compile(r'统考|真题|【20[012]|20[012]\d年')
ESSAY = re.compile(r'^.{0,3}综合应用题')
# Graphs beside the answer column contribute extra letters to the OCR layer.
GRAPH = {('5.3', 27), ('5.4', 6), ('5.5', 7), ('7.3', 7)}


def read_lines(doc):
    lines = []
    for page, sheet in enumerate(doc, 1):
        rows = []
        for x, y, _, b, word, *_ in sorted(sheet.get_text('words'), key=lambda w: w[1] + w[3]):
            if y < 65:  # exclude the running page header
                continue
            center = (y+b)/2
            if not rows or abs(center - rows[-1][0]) >= 5:
                rows.append((center, []))
            rows[-1][1].append((x, y, word))
        for _, row in rows:
            row.sort()
            x, y, _ = row[0]
            lines.append((page, y, x, ''.join(w for _, _, w in row).strip()))
    return lines


def sections(toc, lines):
    def find(page, pattern):
        return next((k for k, (p, _, _, s) in enumerate(lines)
                     if page == p and re.search(pattern, s)), None)
    for index, (level, text, page) in enumerate(toc):
        if level > 3 or '题精选' not in text:
            continue
        code = re.search(r'\d+\.\d+', text)[0]
        chapter = next(t for depth, t, _ in reversed(toc[:index]) if depth == 1 and '章' in t)
        section = next(t for depth, t, _ in reversed(toc[:index]) if depth == 2)
        (_, title, answer_page), (_, tail, end_page) = [row for row in toc[index+1:] if row[0] <= 3][:2]
        assert '答案' in title, (code, title)
        clean_tail = re.sub(r'[\s*]', '', tail)
        start = find(page, '题精选')
        mid = find(answer_page, '答案与解析')
        end = find(end_page, re.escape(clean_tail[:5]))
        if end is None:
            end = find(end_page, re.escape(clean_tail[3:]))
        assert None not in (start, mid, end) and start < mid < end, (text, start, mid, end)
        yield code, chapter.strip(), re.sub(r'^\*?\s*\d+\.\d+\s*', '', section.strip()), start, mid, end


def locate(lines, start, end):
    groups = [[], []]
    divider = end
    for k in range(start+1, end):
        p, y, x, s = lines[k]
        if ESSAY.match(s):
            divider = k
            continue
        match = re.match(r'^(\d\d)[.．、。]', s)
        if not match or not 70 <= x <= 91:
            continue
        bucket = groups[int(k > divider)]
        n = int(match[1])
        # IP addresses, decimals and graph labels can start in the number column.
        if n == len(bucket) + 1 or (p == 197 and n == 9 and s.startswith('09.【2025统考真题】')):
            bucket.append(k)
    return [list(zip(group, group[1:] + [boundary])) for group, boundary in zip(groups, [divider, end])]


def renderer(doc):
    @lru_cache(8)
    def page_image(page):
        pix = doc[page-1].get_pixmap(matrix=fitz.Matrix(SCALE, SCALE), colorspace=fitz.csGRAY)
        ink = np.frombuffer(pix.samples, np.uint8).reshape(pix.height, pix.width)
        return ink, (ink[:, 49*SCALE:496*SCALE] < 170).sum(axis=1)

    def split(density, y):
        target = round((y-1.6)*SCALE)
        rows = np.arange(target-11, target+12)
        return int(rows[(density[rows]+.8*np.abs(rows-target)).argmin()])

    def extract(start, stop, path):
        p, y, *_ = start
        last, bottom, *_ = stop
        parts = []
        for number in range(p, last+1):
            arr, density = page_image(number)
            a = split(density, y) if number == p else 68*SCALE
            b = split(density, bottom) if number == last else 705*SCALE
            rows = np.flatnonzero(density[a:b] > 5)
            if len(rows) < 3:
                continue
            left = (58 if number % 2 else 49)*SCALE
            parts.append(arr[max(a, a+rows[0]-7):min(b, a+rows[-1]+8), left:left+436*SCALE])
        assert parts, (path, start, stop)
        im = Image.new('L', (436*SCALE, sum(len(part)+12 for part in parts)), 255)
        offset = 6
        for part in parts:
            im.paste(Image.fromarray(part), (0, offset))
            offset += len(part) + 12
        im.save(path, quality=86, method=3)
    return extract


def reflow(rows):
    # Allow plain four-option prose only. Keep code, math or diagrams as scans.
    text = ''.join(row[3] for row in rows)[3:]
    if not re.fullmatch(r'[\u4e00-\u9fffA-Za-z.、:：，。“”‘’（）()？?,;；/！\-]+', text):
        return {}
    if re.search(r'图|如表|下表|表中|如下所示|矩阵|公式|查表|[A-Za-z]{10}', text):
        return {}
    parts = re.split(r'([A-D])\.', text)
    if len(parts) != 9 or parts[1::2] != list('ABCD') or not all(parts[::2]):
        return {}
    stem = parts[0].replace('()', '（　　）').replace('?', '？')
    if '（　　）' not in stem or len(stem) < 7:
        return {}
    return {'stem': stem, 'choices': parts[2::2]}


def parse_book(i, file, dry, index_only):
    doc = fitz.open(file)
    assert len(doc) == [403, 339, 371, 315][i], f'Unexpected edition of {file.name}'
    extract = renderer(doc)
    lines = read_lines(doc)
    units = []
    skipped = 0
    for code, chapter, name, start, mid, end in sections(doc.get_toc(), lines):
        unit_id = f'{i}-{code}'
        dest = OUT / unit_id
        questions = []
        if not dry:
            dest.mkdir(parents=True, exist_ok=True)
        for kind, (qs, answers) in enumerate(zip(locate(lines, start, mid), locate(lines, mid, end))):
            assert len(qs) == len(answers), (unit_id, kind, len(qs), len(answers))
            for n, ((q, q_end), (a, a_end)) in enumerate(zip(qs, answers), 1):
                page, _, _, text = lines[q]
                if PAST.search(text[:24]):
                    skipped += 1
                    continue
                assert text.startswith(f'{n:02}') and lines[a][3].startswith(f'{n:02}')
                key = lines[a][3][3:]
                if not kind and i == 0 and (code, n) in GRAPH:
                    key = key[0]
                single = not kind and re.fullmatch(r'[ABCD]', key)
                base = ('e' if kind else 'q') + str(n)
                item = dict(ref=base, number=n, page=page-11, kind='essay' if kind else
                            'single' if single else 'group', preview=text[3:58])
                if single:
                    item['answer'] = key
                    item.update(reflow(lines[q:q_end]))
                if index_only:
                    assert all((dest / (base+ext)).is_file() for ext in ('.webp', '-answer.webp'))
                if not dry and not index_only:
                    extract(lines[q], lines[q_end], dest/(base+'.webp'))
                    extract(lines[a], lines[a_end], dest/(base+'-answer.webp'))
                questions.append(item)
        assert questions, unit_id
        units.append(dict(id=unit_id, subject=i, book=BOOKS[i], code=code,
                          chapter=chapter, name=name, questions=questions))
        if not dry:
            print(unit_id, name, len(questions), flush=True)
    doc.close()
    items = [q for u in units for q in u['questions']]
    print(BOOKS[i], len(units), len(items), 'skipped', skipped,
          {k:sum(q['kind']==k for q in items) for k in ('single','group','essay')}, flush=True)
    return units


def write_directory(data):
    # The public site only needs titles, chapter numbers and exercise counts.
    rows = []
    for unit in data:
        entry = {key: unit[key] for key in ('id', 'subject', 'book', 'code', 'chapter', 'name')}
        entry['count'] = len(unit['questions'])
        rows.append(json.dumps(entry, ensure_ascii=False))
    (ROOT/'src/bookDirectory.json').write_text('[\n  ' + ',\n  '.join(rows) + '\n]\n', encoding='utf-8')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('folder', nargs='?', type=Path, default=Path.home()/'Downloads')
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--index-only', action='store_true')
    args = parser.parse_args()
    fitz.TOOLS.mupdf_display_errors(False)
    data = []
    for i, name in enumerate(BOOKS):
        files = list(args.folder.glob('2027王道《'+name+'》考研复习指导*.pdf'))
        if len(files) != 1:
            raise SystemExit(f'Expected one 2027 {name} PDF in {args.folder}')
        data.extend(parse_book(i, files[0], args.check, args.index_only))
    if not args.check:
        (OUT/'index.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':'))+'\n')
        write_directory(data)


if __name__ == '__main__':
    main()
