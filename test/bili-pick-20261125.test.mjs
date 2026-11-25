/**
 * 2026-11-25 哥哥给泡泡提的 B站 视频四条（0.5.49）：
 *   1. bili_pick_video 返回标题/UP/时长/播放，别只回「抽到 N 条」
 *   2. 发出去的视频当场记账（以前只认正文里的 BV，b23 短链就漏）
 *   4. 候选里带上「来自哪个关键词」
 *   另外：九宫格一格没看成时直接抛错，别把「0/14」当看过了。
 *
 * 这里全是静态守卫 —— 跑一遍真发视频要占 QQ，不适合放进单测。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(ROOT, p), 'utf8')

test('bili_pick_video 逐条列出标题/UP/时长/播放/关键词', () => {
    const src = read('lib/tools.js')
    // 老写法：只回一句「抽到 N 条候选」
    assert.equal(src.includes("'抽到 ' + (Array.isArray(v) ? v.length : 0) + ' 条候选'"), false,
        '又退回只回「抽到 N 条」了')
    assert.ok(src.includes("'UP：' + x.up"), 'render 里没列 UP')
    assert.ok(src.includes("'时长 ' + x.durationText"), 'render 里没列时长')
    assert.ok(src.includes("'播放 ' + playText(x.play)"), 'render 里没列播放')
    assert.ok(src.includes("'关键词「' + x.kw + '」'"), 'render 里没列关键词')
})

test('bili_pick_video 的返回值带结构化字段（不用她再请求一遍接口）', () => {
    const src = read('lib/tools.js')
    for (const key of ['up: x.up ||', 'duration: x.duration ||', 'durationText: x.durationText ||', 'play: x.play ||', 'kw: x.kw ||']) {
        assert.ok(src.includes(key), '返回值里缺字段：' + key)
    }
})

test('发视频/发卡片都当场记账，且用 bvidOfLink（认 b23 短链）', () => {
    const src = read('lib/tools.js')
    const hits = src.split('await recordSentVideo(').length - 1
    assert.ok(hits >= 2, 'qq_send_video 与 qq_send_card 都该记账，实际只有 ' + hits + ' 处')
    assert.ok(src.includes('const bvid = await bvidOfLink(url)'), '记账没走 bvidOfLink，b23 短链会漏')
    assert.ok(src.includes('noteSentVideo(bubbleHome, { bvid, title: name, url, chatId })'), '没写进 videos.json')
})

test('候选话头里写明「来自哪个关键词」', () => {
    const src = read('lib/companion/adapters/bili.mjs')
    assert.ok(src.includes('来自「${x.from}」'), '话头里没带关键词')
    assert.ok(src.includes('durationText: x.duration ? fmtDur(x.duration) : \'\''), '没给结构化时长')
})

test('九宫格一格都没看成时抛错，并指路到请求头设置', () => {
    const src = read('lib/video-look.js')
    assert.ok(src.includes("throw new Error('一格画面都没看出来'"), '没抛错，空结论会被当成「看过了」')
    assert.ok(src.includes('设置 → QQ 通道 → 看视频 → 请求头'), 'MissingSessionID 时没指路')
    // 抛错必须在写缓存之前判断，否则坏结论照样进缓存
    const guardAt = src.indexOf('一格画面都没看出来')
    const cacheAt = src.indexOf('if (sawSomething) writeCache(')
    assert.ok(guardAt > 0 && cacheAt > guardAt, '抛错位置不对')
})

test('正文里的 B站 短链也记账，且异步失败不许冒泡', () => {
    const app = read('lib/companion/app.mjs')
    // 短链识别（b23.tv 与 bili2233.cn 两种）
    assert.ok(app.includes('(?:b23\\.tv|bili2233\\.cn)'), '发送钩子里没认短链')
    assert.ok(app.includes('void recordShortLinks('), '没去解短链')
    assert.ok(app.includes('.catch((e) => log(\'短链记账失败'), '异步钩子没吞失败 —— 未处理的拒绝会让宿主退出')
    assert.ok(app.includes('async function recordShortLinks('), '缺 recordShortLinks')
    // 短链展开器本身也要认 bili2233.cn，否则解不出来
    const link = read('lib/link-expand.js')
    assert.ok(link.includes('(?:b23\\.tv|bili2233\\.cn)'), 'link-expand 只认 b23.tv')
})
