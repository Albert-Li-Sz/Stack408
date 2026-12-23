import { appendFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = 'public/wangdao'
const units = JSON.parse(readFileSync(join(root, 'index.json'), 'utf8'))
const paths = units.flatMap((unit) =>
  unit.questions.flatMap((q) => {
    if (!/^[0-3]-\d+\.\d+$/.test(unit.id) || !/^[qe]\d+$/.test(q.ref)) throw Error('题库路径格式不正确')
    const path = join(root, unit.id, q.ref)
    return [path + '.webp', path + '-answer.webp']
  })
)
// Length-prefixed JSON, then the two original WebPs for each question in order.
// File.slice() lets phones read individual pictures without unpacking the whole book into memory.
const header = Buffer.from(
  JSON.stringify({ format: 'Stack408-WD27-v1', units, sizes: paths.map((p) => statSync(p).size) })
)
const size = Buffer.alloc(4)
size.writeUInt32LE(header.length)
mkdirSync('output', { recursive: true })
const filename = 'output/Stack408-Wangdao-2027.stack408'
writeFileSync(filename, Buffer.concat([size, header]))
for (const path of paths) appendFileSync(filename, readFileSync(path))
console.log(filename, units.length + ' 节', paths.length / 2 + ' 题，仅供个人使用')
