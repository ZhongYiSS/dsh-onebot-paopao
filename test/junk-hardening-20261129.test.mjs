/**
 * 干什么：守住「不往上下文里灌全角竖线 + 标记说明不许输出尖括号」这两条，防止协议标签复发。
 * 什么时候用：CI / npm test 自动跑；改 `video-look.js`、`tools.js`、`link-expand.js`、`inbound.js` 的文案时要过。
 * 什么时候别用：没有——它是守卫，不是功能。
 * 常见坑：`lib/split.js` 里的全角竖线是**故意**留的（那是要剪掉的标签形状），所以这里不许扫全库。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (rel) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8')
const BAR = '\uFF5C'

test('视频证据的分隔符不是全角竖线', () => {
  const src = read('lib/video-look.js')
  assert.equal(src.includes("'" + BAR + "UP：'"), false, 'video-look.js 还在用全角竖线拼 UP')
})

test('工具输出的候选行不用全角竖线拼', () => {
  for (const rel of ['lib/tools.js', 'lib/link-expand.js']) {
    const src = read(rel)
    assert.equal(src.includes("'" + BAR + "'"), false, rel + ' 还在用全角竖线作分隔符')
  }
})

test('标记说明明确要求只写方括号标记', () => {
  const src = read('lib/inbound.js')
  assert.ok(src.includes('只写这一个方括号标记'), '关掉定时话头那句没写清楚')
  assert.ok(src.includes('只写这两个方括号标记'), '开着定时话头那句没写清楚')
})
