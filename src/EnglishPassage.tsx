import { Fragment, useLayoutEffect, useRef } from 'react'
import { ZoomIn } from 'lucide-react'
import { type EnglishQuestion } from './bank.ts'
import { type ReadingSection } from './englishReader.ts'
import type { EnglishAttempt } from './practice.ts'
import type { Viewer } from './ui.tsx'

type PassageProps = {
  group: ReadingSection
  q: EnglishQuestion
  paper: EnglishAttempt
  go: (n: number) => void
  view: (image: Viewer) => void
  position?: { paragraph: number, question: number }
  active: boolean
  expanded: string
}

export function EnglishPassage({ group, paper, q, go, view, position, active, expanded }: PassageProps) {
  const pane = useRef<HTMLDivElement>(null)
  const { kind, passage, items, choices, figure, start, underline } = group
  const individual = kind === 'matching' && !passage.length
  const highlight = position?.question === q.number ? position.paragraph : undefined

  // Scroll only the paper pane. Preserve the student's place when questions
  // share an article, and never move focus out of an editor or a choice.
  useLayoutEffect(() => {
    const panel = pane.current
    if (!panel || !active) return
    const target = (highlight && panel.querySelector<HTMLElement>('[data-located] u')) ||
      panel.querySelector<HTMLElement>(highlight ? '[data-located]' : '[aria-current="step"]')
    if (!target) return
    const here = panel.getBoundingClientRect()
    const at = target.getBoundingClientRect()
    if (highlight || at.top < here.top + 8 || at.bottom > here.bottom - 8) {
      panel.scrollTop += at.top - here.top - Math.min(here.height * .33, Math.max(16, (here.height - at.height) / 2))
    }
  }, [q.number, position, expanded, active, highlight])

  function slot(n: number) {
    const index = n - start
    const letter = paper.answers[n]
    const value = letter && (items[index].choices || choices)?.[letter.charCodeAt(0) - 65]
    const current = n === q.number ? 'step' : undefined
    if (kind === 'sentence') return <button className="translation-sentence" aria-current={current}
      aria-label={'定位第 ' + n + ' 题划线句'} onClick={() => go(n)}>
      <sup>{n}</sup>{items[index].stem}
    </button>
    return <button className={'word-slot' + (letter ? ' answered' : '')} aria-current={current}
      aria-label={'第 ' + n + ' 空' + (letter ? '，已选 ' + letter : '')} onClick={() => go(n)}>
      <b>{n}</b>{(kind === 'cloze' || kind === 'heading_matching' || kind === 'gap_fill') && value ? value : letter || '   '}
    </button>
  }

  return <div ref={pane} className={'passage-text ' + kind} lang="en" hidden={!active} tabIndex={0} aria-label="英文材料">
    {kind === 'ordering' && <div className="order-links" aria-label="定位段落">
      {choices?.map((_, i) => <button key={i} aria-label={'定位段落 ' + String.fromCharCode(65 + i)} onClick={() => {
        const panel = pane.current!
        const target = panel.querySelectorAll<HTMLElement>('.numbered-text')[i]
        panel.scrollTop += target.getBoundingClientRect().top - panel.getBoundingClientRect().top - 54
      }}>{String.fromCharCode(65 + i)}</button>)}
    </div>}
    {kind === 'ordering' && choices?.map((text, i) => {
      const letter = String.fromCharCode(i + 65)
      const used = items.findIndex((_, j) => paper.answers[start + j] === letter)
      return <p className="numbered-text" key={letter}>
        <span className="para-index">{letter}</span>
        {group.order?.includes(letter) ? <span className="given-note">已给出</span> :
          used !== -1 && <button className="given-note" onClick={() => go(start + used)}>第 {start + used} 空</button>}
        {text}
      </p>
    })}
    {individual && items.map((item, i) => <p className="numbered-text" key={i}>
      <button className="para-index" aria-label={'定位第 ' + (start + i) + ' 题材料'} aria-current={start + i === q.number ? 'step' : undefined}
        onClick={() => go(start + i)}>{start + i}</button>
      {item.stem}
    </p>)}
    {figure && <button className="figure-link" onClick={() => {
      const panel = pane.current!
      panel.scrollTop = panel.scrollHeight
    }}>查看配图 ↓</button>}
    {passage.map((text, i) => {
      const numbered = kind === 'reading' || kind === 'translation_full'
      const parts = underline && text.split(underline)
      return <p key={i} className={numbered ? 'numbered-text' : undefined} data-located={highlight === i + 1 || undefined}>
        {numbered && <span aria-hidden="true" className="para-index">{i + 1}</span>}
        {parts && parts.length === 2
          ? <>{parts[0]}<u>{underline}</u>{parts[1]}</>
          : text.split(/\{\{(\d+)}}/).map((part, j) =>
            <Fragment key={j}>{j % 2 ? slot(+part) : part}</Fragment>)}
      </p>
    })}
    {figure && <button className="writing-figure" style={{ aspectRatio: String(figure[1]) }}
      aria-label="放大查看写作原卷" onClick={() => view({ src: q.image, title: q.section + ' · 原卷第 ' + q.page + ' 页' })}>
      <img alt="原卷写作材料" src={q.image} style={{ transform: 'translateY(-' + figure[0] + '%)' }}/>
      <span><ZoomIn size={16}/></span>
    </button>}
  </div>
}
