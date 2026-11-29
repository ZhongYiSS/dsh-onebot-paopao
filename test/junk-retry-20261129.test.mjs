/**
 * 干什么：守住「正文只剩协议碎片 → 自动重说一遍」这条链（哥哥 2026-11-29 选甲）。
 * 什么时候用：改 lib/split.js 的标签正则、lib/outbound.js 的空正文分支、
 *             lib/index.js 的 onJunkReply、lib/companion/retry-junk.mjs 时跑。
 * 什么时候别用：不需要单独跑，`npm test` 会带上。
 * 常见坑：
 *   - 测试里的标签一律用 \uFF5C 转义写，不要写字面全角竖线再加尖括号，编辑/工具链容易被截断。
 *   - `[HOLD]` 是「她选择不说」，这一轮绝不许重说；这条断言最容易被后来的改动破坏。
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { isProtocolJunkOnly, stripProtocolJunk } from '../lib/split.js'
import { RETRY_COOLDOWN_MS, RETRY_MAX_PER_DAY, retryJunk, setJunkRetryHandler, _resetJunkRetryForTest } from '../lib/companion/retry-junk.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const P = '\uFF5C'
const CLOSE_INVOKE = '<' + '/' + P + P + 'DSML' + P + P + ' invoke>'
const CLOSE_CALLS = '<' + '/' + P + P + 'DSML' + P + P + ' calls>'
const CLOSE_PARAM = '<' + '/' + P + P + 'DSML' + P + P + ' parameter>'

test('整条只剩收尾符 → 认成「只有协议碎片」', () => {
    assert.equal(isProtocolJunkOnly(CLOSE_INVOKE + '\n' + CLOSE_CALLS), true)
    assert.equal(isProtocolJunkOnly(CLOSE_PARAM), true)
})

test('正常文字夹着标签 → 不算（正文还在，照常发）', () => {
    assert.equal(isProtocolJunkOnly('累死了\n' + CLOSE_INVOKE + '\n先躺一会儿'), false)
    assert.equal(isProtocolJunkOnly('好的我知道了'), false)
})

test('纯空白 / [HOLD] / [SCORE] 那几种「故意不说话」都不算碎片', () => {
    assert.equal(isProtocolJunkOnly(''), false)
    assert.equal(isProtocolJunkOnly('   \n  '), false)
    assert.equal(isProtocolJunkOnly('[HOLD]'), false)
    // 带 HOLD 又没有标签：这一轮就是不想说，绝不能当碎片去重说
    assert.equal(isProtocolJunkOnly('[HOLD] ' + CLOSE_INVOKE), false, '[HOLD] 本身留下的是正文，不算碎片')
})

test('普通 HTML / 代码块不是标签，别误剪', () => {
    assert.equal(stripProtocolJunk('<div>你好</div>'), '<div>你好</div>')
    assert.equal(isProtocolJunkOnly('<b>粗</b>'), false)
})

test('重说闸：没登记就不动、[HOLD] 挡住、冷却与每日上限生效', async () => {
    _resetJunkRetryForTest()
    assert.deepEqual(await retryJunk('private:1'), { ok: false, skipped: 'no-handler' })

    let calls = 0
    setJunkRetryHandler(async () => { calls++ })

    assert.deepEqual(await retryJunk('private:1', { hasHold: true }), { ok: false, skipped: 'hold' })
    assert.equal(calls, 0, '[HOLD] 一轮都不许重说')

    const now = new Date('2026-11-29T10:00:00+08:00').getTime()
    assert.equal((await retryJunk('private:1', { now })).ok, true)
    assert.equal(calls, 1)

    // 冷却期内再来一次 → 跳过
    assert.deepEqual(await retryJunk('private:1', { now: now + 1000 }), { ok: false, skipped: 'cooldown' })
    assert.equal(calls, 1)

    // 过了冷却继续，直到当天上限
    let t = now
    for (let i = 1; i < RETRY_MAX_PER_DAY; i++) {
        t += RETRY_COOLDOWN_MS + 1000
        assert.equal((await retryJunk('private:1', { now: t })).ok, true)
    }
    assert.equal(calls, RETRY_MAX_PER_DAY)
    assert.deepEqual(await retryJunk('private:1', { now: t + RETRY_COOLDOWN_MS + 1000 }), { ok: false, skipped: 'cap' })

    // 另一个会话独立计数
    assert.equal((await retryJunk('group:2', { now: t })).ok, true)
    _resetJunkRetryForTest()
})

test('接线：outbound 走钩子、index 只认 hasHold、app 登记了投递器', () => {
    const outbound = readFileSync(join(ROOT, 'lib/outbound.js'), 'utf8')
    assert.match(outbound, /onJunkReply\?\.\(chatId, rawBody\)/)
    assert.match(outbound, /isProtocolJunkOnly\(rawBody\)/)

    const index = readFileSync(join(ROOT, 'lib/index.js'), 'utf8')
    assert.match(index, /onJunkReply:/)
    assert.match(index, /hasHold\(raw\)/)

    const app = readFileSync(join(ROOT, 'lib/companion/app.mjs'), 'utf8')
    assert.match(app, /setJunkRetryHandler\(/)
    assert.match(app, /RETRY_TEXT/)
})
