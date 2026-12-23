# /// script
# requires-python = ">=3.11"
# dependencies = ["pymupdf>=1.25", "pillow>=11"]
# ///
"""Build the reflowable version. Only paper text and geometry are published."""
from pathlib import Path
import json
import re
from string import ascii_uppercase

from PIL import Image
import pymupdf as fitz

ROOT = Path(__file__).resolve().parents[1]
EXAMS = ROOT / '.source/kaoyanzhenti'
REFERENCE = ROOT / '.source/english-reference/data'
PUBLIC = ROOT / 'public/english'
KEYS = json.loads((ROOT / 'src/englishKeys.json').read_text())

# Each row lists the structured edition's letters in the order on the site PDF.
PERMUTATIONS = {
    '1-2020': (
        'ADBC ABCD ADCB ADCB CBAD ADCB ADCB CBAD DBAC CBAD CBAD CBAD ADCB ADCB CBAD ADCB CBAD CABD ACDB ADCB '
        + 'ABCD ' * 15 + 'ACBD DCBA BACD ACBD BADC'
    ).split(),
    '1-2021': (
        'ACBD ABDC DBCA BACD DBCA DBCA ACBD BACD DBCA ACBD ABDC BACD ACBD ABDC ABDC BACD ABDC DBCA DBCA ACBD '
        'BCDA ABCD ABCD CDBA BCDA DCAB BCDA ABDC ABDC BADC BCDA ACDB BCDA BCDA CABD BCAD ADCB CDBA DACB CBDA'
    ).split()
}

# Window into the last original page, in percent, including the chart caption.
FIGURES = {
    1: [(20, 47), (17, 49), (23, 54), (24, 48), (22, 53), (16, 49), (18, 45),
        (54, 91), (49, 81), (58, 91), (52, 89), (58, 95), (57, 95), (56, 92),
        (58, 94), (57, 90), (48, 91), (58, 87), (61, 88), (59, 88), (61, 93),
        (52, 100), (52, 86), (66, 100), (52, 100), (70, 94), (61, 91),
        (70, 92), (65, 93)],
    2: [(51, 85), (54, 93), (55, 85), (55, 92), (52, 92), (55, 84),
        (55, 94), (52, 95), (52, 87), (53, 92), (55, 88), (59, 99),
        (51, 100), (18, 51), (16, 50), (56, 84), (55, 84)]
}


def tidy(text):
    text = re.sub(r'\s+', ' ', text).strip()
    text = re.sub(r'\s+([,.!?;:])', r'\1', text)
    text = re.sub(r'([,;])(?=[A-Za-z])', r'\1 ', text)
    text = re.sub(r'((?:[a-z]{3}|}})\.)(?=[A-Z])', r'\1 ', text)
    text = re.sub(r'</?(?:i|em|b|strong|sup)>', '', text, flags=re.I)
    return text.replace('Until recently l most', 'Until recently most')


def paragraphs(page, skip, indent, stop=None):
    # Preserve PDF paragraph indents before folding line breaks.
    lines = [s for s in page.get_text(sort=True).splitlines() if s.strip()][skip:-1]
    out = []
    for line in lines:
        if stop and line.strip().startswith(stop):
            break
        if not out or len(line) - len(line.lstrip()) == indent:
            out.append('')
        out[-1] += ('' if out[-1].endswith('-') else ' ') + line.strip()
    return [tidy(t) for t in out]


def pdf2026(path, level):
    with fitz.open(path) as doc:
        pages = [[tidy(s) for s in page.get_text(sort=True).splitlines() if s.strip()][:-1] for page in doc]
        cloze = paragraphs(doc[0], 5, 20)
        cloze = [re.sub(r'\b([1-9]|1\d|20)\b', r'{{\1}}', p) for p in cloze]
        for i in range(5):
            passage = cloze if i == 0 else paragraphs(doc[2*i], 1, 20)
            prompts = pages[2*i + 1]
            if not i:
                prompts = prompts[:prompts.index('Section II Reading Comprehension')]
            questions = []
            for n, text in re.findall(r'(?ms)^(\d+)\. (.*?)(?=^\d+\. |\Z)', '\n'.join(prompts)):
                parts = re.split(r'(?:^|\s)[A-D]\. *', text.strip())
                assert len(parts) == 5, (n, parts)
                questions.append(dict(number=int(n), stem=tidy(parts[0]),
                                      options=dict(zip('ABCD', map(tidy, parts[1:])))))
            yield dict(type='reading' if i else 'cloze', passage=passage, questions=questions)
        new = [dict(number=n) for n in range(41, 46)]
        if level == 1:
            options = '\n'.join(pages[10][6:] + pages[11]).split('\nF →')[0]
            opts = re.split(r'(?m)^[A-H]\. ', options)[1:]
            assert len(opts) == 8
            order = [dict(given=x) if isinstance(x, str) else dict(number=x)
                     for x in ['F', 41, 42, 'H', 43, 'C', 44, 45]]
            yield dict(type='ordering', order=order, options=dict(zip('ABCDEFGH', opts)), questions=new)
            trans = paragraphs(doc[12], 0, 13)
            for j, line in enumerate(trans):
                trans[j] = re.sub(r'\((4[6-9]|50)\) (.*?\.)', r'<u>\2</u>', line)
            yield dict(type='translation_sentences', passage=trans, questions=[dict(number=n) for n in range(46, 51)])
        else:
            passage = paragraphs(doc[10], 5, 13) + paragraphs(doc[11], 0, 13, 'A. People')
            table = ' '.join(pages[11])
            table = table[table.index('A. People'):]
            for q in new:
                m = re.search(str(q['number']) + r'\. (.*?) (?=[B-F]\. )', table)
                q['stem'] = m[1]
                table = table.replace(m[0], '')
            opts = re.split(r'(?:^|\s)[A-G]\. ', table)[1:]
            assert len(opts) == 7
            yield dict(type='matching', passage=passage, options=dict(zip('ABCDEFG', opts)), questions=new)
            yield dict(type='translation_full', passage=paragraphs(doc[12], 4, 13), questions=[dict(number=46)])
        for j, body in enumerate('\n'.join(pages[13]).split('Directions:')[1:]):
            stem = re.split(r'\(\d+ points\)', body)[0].strip()
            yield dict(type='writing', questions=[dict(number=(51 if level == 1 else 47)+j, stem=stem)])


def writing(stem):
    stem = re.sub(r'^(?:\d+\.\s*)?Directions\s*[:：]\s*', '', stem.strip(), flags=re.I)
    stem = re.split(r'\n\s*(?:年份|某公司员工工作满意度调查|某社区老年人主要日常休闲活动调查)', stem)[0]
    # Join soft linebreaks within directions but keep numbered tasks, salutations and signoffs.
    return [tidy(p) for p in re.split(r'\n(?=\s*(?:\d[)）]|[A-C][.、]|\[[A-C]\]|Dear |Hi |Yours|You should|Write |Do not|[^\x00-\x7f]))', stem) if p.strip()]


def reconcile(name, sections, path):
    """Restore wording omitted in the reference edition from the site's PDFs."""
    if name not in ('1-2020', '1-2022', '1-2023', '2-2020', '2-2023'):
        return
    with fitz.open(path) as doc:
        page = lambda i: tidy(doc[i - 1].get_text())
        if name == '1-2022':
            text = page(12).split('John Fraser:')[1].split('[A')[0].strip('_ ')
            sections[5]['questions'][4]['stem'] = 'John Fraser:\n' + text.replace(' fbr ', ' for ')
        elif name == '1-2023':
            passage = sections[6]['passage']
            extra = page(13).split('chat sites. ')[1].split('The main disadvantage')[0]
            passage[0] = passage[0].replace('same time Al', 'same time AI') + ' ' + extra.strip()
            passage.append(page(14).split('Section III')[0].removeprefix('14 ').strip())
        elif name == '2-2023':
            text = page(5).split('The real problem')[1].split('The national parks provide')[0]
            sections[2]['passage'][4] = 'The real problem' + text
            sections[2]['passage'][0] = sections[2]['passage'][0].replace('think ifs', 'think it’s')
        elif name == '2-2020':
            extra = page(13).split('kind of failure. ')[1].split('But, the wonderful')[0]
            passage = sections[6]['passage']
            passage[0] = passage[0].replace('failure. But', 'failure. ' + extra + 'But')
        elif name == '1-2020':
            extra = page(5).split('$5,000, ')[1].split('A report last year')[0]
            section = sections[2]
            section['passage'] = [p.replace('$5,000.', '$5,000, ' + extra.strip()) for p in section['passage']]


def convert(paper):
    level, year = paper['level'], paper['year']
    name = f'{level}-{year}'
    if year == 2026:
        sections = list(pdf2026(EXAMS / paper['path'], level))
    else:
        k = str(year) if year < 2010 else f'{year}-{level}'
        source = json.loads((REFERENCE / k / f'{k}.json').read_text())
        sections = [g for s in source['sections'] for g in s['groups']]
    reconcile(name, sections, EXAMS / paper['path'])
    out = []
    for g in sections:
        qs = g['questions']
        start = qs[0]['number']
        kind = g.get('type', 'reading')
        if kind in ['translation', 'translation_sentences']:
            kind = 'sentence'
        if kind == 'matching' and name in ['1-2020', '1-2021']:
            kind = 'heading_matching' if year == 2020 else 'gap_fill'
        passage = []
        sentences = []

        def underline(m):
            sentences.append(tidy(m[1]))
            return '{{' + str(start + len(sentences) - 1) + '}}'

        for para in g.get('passage', []):
            text = tidy(para)
            if kind == 'sentence':
                text = re.sub(r'(?:[（(]?\d\d[）)]\s*)?<u>(.*?)</u>', underline, text)
            text = re.sub(r'\(?\s*(\{\{\d+}})\s*\)?_*', r' \1 ', text)
            text = re.sub(r'\}\}\s*_+', '}}', text)
            text = text.replace('“ ”', '').replace('“ ', '“').replace(' ”', '”')
            if text.strip():
                passage.append(tidy(text))
        items = []
        block = dict(start=start, kind=kind, passage=passage, items=items)
        # These reading prompts explicitly refer to underlining in the PDF.
        underline_text = {
            ('1-2010', 31): 'these people',
            ('1-2017', 36): 'But it did so while holding its nose at the ethics of his conduct',
        }.get((name, start))
        if underline_text:
            assert sum(p.count(underline_text) for p in passage) == 1
            block['underline'] = underline_text
        if kind == 'sentence':
            assert len(sentences) == len(qs) == 5, (name, sentences)
        if kind == 'writing':
            block['passage'] = writing(qs[0]['stem'])
            if g is sections[-1]:
                top, bottom = FIGURES[level][year - (1998 if level == 1 else 2010)]
                with Image.open(PUBLIC / name / f"{paper['pages']}.webp") as img:
                    block['figure'] = [top, round(img.width / img.height * 100 / (bottom - top), 5)]
        if 'order' in g:
            block['order'] = [t.get('given') or t['number'] for t in g['order']]
        if 'options' in g:
            perm = 'ADBFGCE' if name == '1-2021' else ascii_uppercase[:len(g['options'])]
            block['choices'] = [tidy(g['options'][k]) for k in perm]
        for i, q in enumerate(qs):
            n = q['number']
            assert n == start + i
            item = {}
            if kind == 'sentence':
                item['stem'] = sentences[i]
            elif kind != 'writing' and q.get('stem'):
                item['stem'] = tidy(q['stem'])
                if name == '1-2005' and n == 22:
                    item['stem'] = item['stem'].replace('Paragraph l)', 'Paragraph 1)')
                if kind == 'matching' and not passage:
                    item['person'] = q['stem'].splitlines()[0].rstrip(':')
            if 'options' in q:
                perm = PERMUTATIONS[name][n-1] if name in PERMUTATIONS else 'ABCD'
                item['choices'] = [tidy(q['options'][k]) for k in perm]
            if name == '2-2010' and kind == 'matching':
                item['choices'] = ['True', 'False']
            if n <= len(KEYS[name]) and year < 2026:
                letter = KEYS[name][n-1]
                mapped = perm[ord(letter)-65] if 'options' in q or 'options' in g else letter
                assert mapped == q['answer'], (name, n, mapped, letter, q['answer'])
            items.append(item)
        if kind in ('cloze', 'heading_matching', 'gap_fill', 'sentence'):
            marks = re.findall(r'\{\{(\d+)}}', ' '.join(passage))
            assert list(map(int, marks)) == [q['number'] for q in qs], (name, kind, marks)
        out.append(block)
    return out


if __name__ == '__main__':
    papers = json.loads((PUBLIC / 'index.json').read_text())['papers']
    data = {f"en-{p['level']}-{p['year']}": convert(p) for p in papers}
    (PUBLIC / 'reader.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
