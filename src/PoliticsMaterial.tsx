import { Fragment, useRef } from 'react'
import { ArrowDown, ArrowUp, ExternalLink, ZoomIn } from 'lucide-react'
import type { PoliticsQuestion } from './bank.ts'
import type { Viewer } from './ui.tsx'

const prompt = /^(?:[（(]\s*\d\s*[）)]|[①②③④]|针对材料所反映|结合地图和所给材料分析)/
const material = /^(材料\s*[一二三四五\d]+|选做题[ⅠⅡI]+)\s*[：:]?/

export function PoliticsMaterial({ q, view }: { q: PoliticsQuestion, view: (v: Viewer) => void }) {
  const body = useRef<HTMLDivElement>(null)
  const paragraphs = q.stem!.split(/\n+/).map(line => line.trim()).filter(Boolean)
  const analysis = !q.answer
  const figureAt = analysis ? paragraphs.findIndex(t => t.includes('趋势图')) : paragraphs.length - 1
  const firstPrompt = analysis ? paragraphs.findIndex(t => prompt.test(t)) : -1
  return <div className={'stem pol-material' + (analysis ? ' long' : '')} ref={body}>
    {firstPrompt > 0 && <button className="pol-jump" onClick={() =>
      body.current?.querySelector('.pol-prompt')?.scrollIntoView({ block: 'start' })}>
      <ArrowDown size={14}/>查看设问
    </button>}
    {paragraphs.map((line, i) => {
      const heading = analysis && line.match(material)
      const ask = analysis && prompt.test(line)
      return <Fragment key={i}>
        <p className={ask ? 'pol-prompt' : line.startsWith('——') ? 'pol-credit' : undefined}>
          {heading ? <><b>{heading[1]}</b>{line.slice(heading[0].length)}</> : line}
        </p>
        {q.image && i === Math.max(0, figureAt) && <button className="pol-figure" aria-label="放大查看原卷配图"
          onClick={() => view({ src: q.image!, title: q.year + ' 年政治第 ' + q.number + ' 题配图' })}>
          <img src={q.image} alt={q.detail?.figureNote ?? '真题配图'}/><ZoomIn size={17}/>
        </button>}
      </Fragment>
    })}
    {!q.image && q.detail?.figureNote && <p className="hint">{q.detail.figureNote}</p>}
    {firstPrompt > 0 && <button className="pol-jump" onClick={() => body.current?.scrollIntoView({ block: 'start' })}>
      <ArrowUp size={14}/>回到材料
    </button>}
  </div>
}

export function PoliticsReference({ q }: { q: PoliticsQuestion }) {
  const info = q.detail!
  const disputed = q.year === 2007 && q.number === 22
  return <div className="pol-reference">
    {disputed && <p className="score-note">{info.sourceNote}</p>}
    {info.reference && <div className="pol-outline">{info.reference.split(/\n+/).map((s, i) => <p key={i}>{s}</p>)}
      <small>{info.referenceNote || '知政整理的参考要点，仅供自评，非官方评分细则。'}</small>
    </div>}
    {info.explanation && <section className="note">
      <h3>{q.answer ? '解题思路' : '答题提示'}<small>知政整理</small></h3>
      <p>{info.explanation}</p>
    </section>}
    <p className="pol-topic">{[...new Set([q.discipline, q.topic, info.knowledge])].join('  /  ')}</p>
    <details className="pol-links">
      <summary>题目来源与校对说明</summary>
      {!disputed && info.sourceNote && <p>{info.sourceNote}</p>}
      {!info.verified && <p>来源题库标记为尚未完成核验，请结合原卷复核。</p>}
      {info.links.map(link => <a key={link.url} href={link.url} target="_blank" rel="noreferrer">{link.title} <ExternalLink size={13}/></a>)}
    </details>
  </div>
}
