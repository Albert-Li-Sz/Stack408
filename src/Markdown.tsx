import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import math from 'remark-math'
import katex from 'rehype-katex'
import 'katex/dist/katex.min.css'

export default function Explanation({ text }: { text: string }) {
  return (
    <div className="tutor-markdown">
      <Markdown
        skipHtml
        disallowedElements={['img', 'a', 'input']}
        unwrapDisallowed
        remarkPlugins={[gfm, math]}
        rehypePlugins={[[katex, { trust: false, maxSize: 12, maxExpand: 500, strict: 'ignore' }]]}
      >
        {text}
      </Markdown>
    </div>
  )
}
