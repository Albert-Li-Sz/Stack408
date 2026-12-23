import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { englishPapers } from '../src/english.ts'
import { groupFor, wordCount, wordGoal, clozeContext, paragraphLinks } from '../src/englishReader.ts'

const reader = JSON.parse(readFileSync('public/english/reader.json', 'utf8'))

test('all 2,252 questions have an aligned task, complete options and no solution data', () => {
  let count = 0, figures = 0
  assert.equal(Object.keys(reader).length, englishPapers.length)
  assert.doesNotMatch(JSON.stringify(reader), /"(?:answer|solution|explanation|correct)"\s*:|<u>|<\/u>|答案解析/)
  for (const paper of englishPapers) {
    const groups = reader[paper.id]
    const qs = paper.questions
    let start = 1
    for (const g of groups) {
      assert.equal(g.start, start, paper.id)
      const block = qs.slice(start - 1, start - 1 + g.items.length)
      assert.deepEqual(block, qs.filter(q => q.section === block[0].section))
      assert.equal(g.items.length, block.length)
      if (!g.passage.length) assert.ok(g.order || g.items.every(i => i.person && i.stem.length > 150))
      if (['cloze', 'gap_fill', 'heading_matching', 'sentence'].includes(g.kind)) {
        const slots = [...g.passage.join(' ').matchAll(/\{\{(\d+)}}/g)]
        assert.deepEqual(slots.map(m => +m[1]), block.map(q => q.number))
      }
      if (g.order) {
        assert.deepEqual(g.order.filter(v => typeof v === 'number'), block.map(q => q.number))
        assert.ok(block.every(q => !g.order.includes(q.answer)))
      }
      if (g.figure) {
        assert.equal(g.kind, 'writing')
        assert.ok(g.figure[0] > 0 && g.figure[0] < 100 && g.figure[1] > 0)
        figures++
      }
      if (g.kind === 'reading' && g.items.some(i => /\bunderlined\b/i.test(i.stem))) {
        assert.ok(g.underline, paper.id)
        assert.equal(g.passage.join(' ').split(g.underline).length, 2)
      }
      for (const q of block) {
        const item = g.items[q.number - start]
        const choices = item.choices ?? g.choices
        assert.equal(groupFor(groups, q.number), g)
        if (q.answer) {
          assert.equal(choices.length, q.options.length, q.id)
          assert.ok(choices.every(value => value.trim()), q.id)
        } else assert.equal(choices, undefined)
        if (['reading', 'sentence', 'matching'].includes(g.kind)) assert.ok(item.stem?.trim(), q.id)
        count++
      }
      start += g.items.length
    }
    assert.equal(start - 1, qs.length)
  }
  assert.equal(count, 2252)
  assert.equal(figures, 46)
})

test('reflowed questions follow the option order and the missing material in the printed papers', () => {
  const correct = id => {
    const [prefix, level, year, n] = id.split('-')
    const key = [prefix, level, year].join('-')
    const q = englishPapers.find(p => p.id === key).questions[+n - 1]
    const g = groupFor(reader[key], +n)
    return (g.items[+n - g.start].choices ?? g.choices)[q.options.indexOf(q.answer)]
  }
  assert.match(correct('en-1-2020-20'), /end up/i)
  assert.match(correct('en-1-2021-21'), /unreasonable measure/i)
  assert.match(correct('en-1-2021-41'), /resumes/i)
  assert.match(correct('en-2-2022-25'), /market prospects/i)
  assert.match(correct('en-2-2010-41'), /False/)
  assert.equal(groupFor(reader['en-1-2022'], 45).items[4].person, 'John Fraser')
  assert.match(groupFor(reader['en-2-2020'], 46).passage.join(' '), /People who do so/)
  assert.match(groupFor(reader['en-1-2023'], 50).passage.at(-1), /browsing history/)
  assert.match(groupFor(reader['en-2-2023'], 26).passage.join(' '), /comprehensive survey/)
})

test('context, paragraph shortcuts and word counters respect task boundaries', () => {
  const groups = reader['en-1-2026']
  assert.deepEqual(paragraphLinks('See Paragraphs 3 and 6.', 6), [3, 6])
  assert.deepEqual(paragraphLinks('See the last paragraph.', 4), [4])
  assert.deepEqual(paragraphLinks('What can we learn from the last two paragraphs?', 7), [6, 7])
  assert.deepEqual(paragraphLinks('From the first three paragraphs', 6), [1, 2, 3])
  assert.deepEqual(paragraphLinks('The 4th paragraph suggests', 5), [4])
  assert.deepEqual(paragraphLinks('In the opening paragraph', 6), [1])
  assert.deepEqual(paragraphLinks('See the second paragraph.', 3), [2])
  assert.deepEqual(paragraphLinks('Line 4 and Paragraph 8', 7), [])
  const context = clozeContext(groups[0], 1)
  assert.match(context[0], /our lives/)
  assert.match(context[1], /AI also/)
  assert.doesNotMatch(context.join(' '), /\{\{/)
  assert.equal(wordCount("A climate-friendly policy can’t be ignored."), 6)
  assert.equal(wordCount(' 译文 '), 0)
  assert.equal(wordGoal(groups.at(-1).passage), '160–200 词')
  assert.equal(wordGoal(groups.at(-2).passage), '约 100 词')
  assert.equal(wordGoal(reader['en-2-2012'].at(-1).passage), '至少 150 词')
  assert.equal(wordGoal(['Please write a reply.']), '')
})
