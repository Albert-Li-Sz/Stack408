import { ArrowRight, BookOpenText, ChevronLeft, Cpu, Landmark, Sigma } from 'lucide-react'
import { pages, type Page } from './Library.tsx'
import { englishPapers } from './english.ts'
import { mathPapers } from './math.ts'
import { politicsYears } from './politics.ts'
import { courseOf, type Course, type Store } from './practice.ts'

const courses = [
  { id: 'english', label: '英语', icon: BookOpenText },
  { id: 'politics', label: '政治', icon: Landmark },
  { id: 'math', label: '数学', icon: Sigma },
  { id: 'cs', label: '计算机专业综合', icon: Cpu }
] as const

export function Courses({ page, store, choose, yearCount }: {
  page: Page, store: Store, choose: (c: Course) => void, yearCount: number
}) {
  function details(id: Course) {
    const english = id === 'english'
    if (id === 'math' && page === 'practice') return '数学一、二、三 · ' + mathPapers.length + ' 套'
    if (id === 'math' && page === 'history') return '数学一、二、三的练习与考试'
    if (id === 'politics' && page === 'practice') return '思想政治理论 · ' + politicsYears.length + ' 套'
    if (id === 'politics' && page === 'history') return '政治真题的练习与考试'
    if (page === 'practice') return english ? '英语一、英语二 · ' + englishPapers.length + ' 套' : '408 统考真题 · ' + yearCount + ' 套'
    if (page === 'books') return '王道复习指导 · 王道模拟卷'
    if (page === 'history') return english ? '英语一、英语二的练习与考试' : '408 真题、复习指导与模拟卷'
    const count = store[page].filter(key => courseOf(key) === id).length
    return (page === 'favorites' ? '已收藏 ' : '待复习 ') + count + ' 题'
  }
  return <main className="container course-picker">
    <div className="course-heading"><span>{pages[page].label}</span><h1>选择学科</h1></div>
    <div className="course-grid">
      {courses.map(({ id, label, icon: Icon }) => {
        const available = id === 'cs' || page !== 'books'
        return <button type="button" key={id} className={'panel course-card ' + id}
          disabled={!available} aria-label={label} aria-describedby={'about-' + id}
          onClick={() => available && choose(id)}>
          <span className="course-icon"><Icon size={30}/></span>
          <span><strong>{label}</strong>
            <small id={'about-' + id}>{available ? details(id) : '待收录'}</small></span>
          {available && <ArrowRight size={21}/>}
        </button>
      })}
    </div>
  </main>
}

export function CourseBar({ page, course, back }: { page: Page, course: Course, back: () => void }) {
  return <div className="container course-bar">
    <button onClick={back}><ChevronLeft size={16}/>切换学科</button>
    <span>{pages[page].label} / {courses.find(c => c.id === course)?.label}</span>
  </div>
}
