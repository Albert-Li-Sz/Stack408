/** Convert only the pinned public question data and three illustrations. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const source = '.source/kaoyan-politics'
const revision = '1644df06a47c7ae033d821013d04050294753217'
assert.equal(execFileSync('git', ['-C', source, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), revision)
const { questions } = JSON.parse(readFileSync(source + '/dist/questions.json', 'utf8'))
const output = 'public/politics'
mkdirSync(output, { recursive: true })
const topics = []
const papers = {}
const details = {}
const figures = new Set()
assert.equal(questions.length, 760)
for (let year = 2007; year <= 2026; year++) {
  const paper = questions.filter(q => q.year === year).sort((a, b) => a.number - b.number)
  assert.equal(paper.length, 38)
  const items = paper.map((q, i) => {
    const n = i + 1
    const id = 'pol-' + year + '-' + n
    assert.equal(q.number, n)
    assert.equal(q.type, n <= 16 ? 'single' : n <= 33 ? 'multiple' : 'analysis')
    const points = q.score ?? (n <= 16 ? 1 : n <= 33 ? 2 : 10)
    const answer = q.answer?.slice().sort().join('')
    const choices = q.options && Array.from('ABCD', c => q.options[c])
    if (n <= 33) {
      assert.equal(points, n <= 16 ? 1 : 2)
      assert.match(answer, n <= 16 ? /^[A-D]$/ : /^[A-D]{2,4}$/)
      assert.equal(new Set(answer).size, answer.length)
      assert.ok(choices.every(s => s?.trim()) && q.explanation)
    } else {
      assert.ok(!answer && !choices && q.referenceAnswer?.trim())
    }
    assert.ok(q.stem.trim() && q.topic && q.subject && q.knowledgePoint)
    const links = [{ title: q.sourceTitle, url: q.sourceUrl }, ...q.sourceLinks ?? []]
      .filter((item, j, all) => all.findIndex(v => v.url === item.url) === j)
    for (const link of links) assert.match(link.url, /^https?:\/\/[^ \n]+$/)
    let image
    if (q.imageUrls?.length) {
      assert.equal(q.imageUrls.length, 1)
      const filename = year + '-q' + n + '-original.png'
      assert.equal(q.imageUrls[0], './assets/' + filename)
      copyFileSync(source + '/dist/assets/' + filename, output + '/' + filename)
      image = './politics/' + filename
      figures.add(filename)
    }
    // Two stray OCR labels in 2007 repeat the headings of the optional questions.
    const stem = id === 'pol-2007-38' ? q.stem.replace('\n选做题l\n', '\n').replace(/\n选做题Ⅱ\s*$/, '') : q.stem
    const figureNote = id === 'pol-2007-38' ? '选做题 I 提到的地图未收录，已保留两道选做题的文字材料。' : q.figureNote
    details[id] = {
      stem, choices: choices || undefined, image,
      detail: {
        knowledge: q.knowledgePoint, tags: q.tags, links, figureNote,
        verified: q.verified, sourceNote: q.sourceNote?.replaceAll('本站', '知政').replaceAll('本网站', '知政'),
        explanation: q.explanation && q.explanation !== q.referenceAnswer ? q.explanation : undefined,
        reference: q.referenceAnswer || undefined, referenceNote: q.referenceAnswerNote
      }
    }
    const existing = topics.findIndex(t => t.discipline === q.subject && t.topic === q.topic)
    const topic = existing >= 0 ? existing : topics.push({ discipline: q.subject, topic: q.topic }) - 1
    return { topic, points, answer }
  })
  assert.equal(items.reduce((sum, q) => sum + q.points, 0), 100)
  papers[year] = {
    topics: items.map(q => q.topic),
    answers: items.slice(0, 33).map(q => q.answer),
    scores: items.slice(33).map(q => q.points)
  }
}
assert.equal(figures.size, 3)
assert.equal(topics.length, 53)
writeFileSync('src/politicsIndex.json', JSON.stringify({ revision, topics, papers }) + '\n')
writeFileSync(output + '/questions.json', JSON.stringify({ revision, details }) + '\n')
console.log(Object.keys(papers).length, 'papers,', Object.keys(details).length, 'questions,', figures.size, 'figures')
