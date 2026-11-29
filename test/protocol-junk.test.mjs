/**
 * 干什么：守住「模型漏出来的工具协议标签不许发到 QQ」这条线（哥哥 2026-11-29：QQ 那边只收到一串 </invoke>）。
 * 什么时候用：改 `lib/split.js` 的 `stripProtocolJunk`、或换模型（不同模型漏出来的标签形状不一样）之后跑。
 * 什么时候别用：只想看真实发送记录时 —— 读 `$DSH_HOME/bubble/qq/qq-actions.log`。
 * 常见坑：这里必须用**真实字节**写标签（`<` + `/` + 全角竖线 U+FF5C + `DSML` …），
 *         别用 `\\uFF5C` 这种转义 —— 上一版就是因为多写了一层反斜杠，一条都没剪掉。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { stripProtocolJunk } from '../lib/split.js'

const PIPE = '\uFF5C' // 全角竖线

test('整条只有协议标签 → 剪成空串（调用方据此不发送）', () => {
  const junk = '\n</' + PIPE + 'DSML' + PIPE + ' parameter>\n</' + PIPE + 'DSML' + PIPE + ' invoke>\n</' + PIPE + 'DSML' + PIPE + ' calls>'
  assert.equal(stripProtocolJunk(junk), '')
})

test('夹在正文里的标签行 → 只删那一行，前后都留', () => {
  const text = '今天有点累\n</' + PIPE + 'DSML' + PIPE + ' invoke>\n早点睡吧'
  assert.equal(stripProtocolJunk(text), '今天有点累\n早点睡吧')
})

test('裸标签（没有 DSML 那层）也认：</invoke>、</｜DSML｜ invoke>', () => {
  assert.equal(stripProtocolJunk('</invoke>'), '')
  assert.equal(stripProtocolJunk('\n</｜DSML｜ invoke>\n</calls>'), '')
})

test('行内夹杂：只剪标签本身，句子留完整', () => {
  assert.equal(stripProtocolJunk('他说 </invoke> 好'), '他说 好')
})

test('正常文本与普通 HTML 标签不许动', () => {
  const text = '这是 <b>加粗</b> 和 <div class="x">方块</div>，还有 a < b 这种比较。'
  assert.equal(stripProtocolJunk(text), text)
})

test('空输入与纯空白 → 空串', () => {
  assert.equal(stripProtocolJunk(''), '')
  assert.equal(stripProtocolJunk('   \n\n  '), '')
})
