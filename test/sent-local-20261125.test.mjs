/**
 * 干什么：守住「发本地视频文件也要记账」这条线（哥哥 2026-11-25 选甲）。
 * 什么时候用：改 `qq_send_video` 的 path 分支、改视频下载目录结构、改 `bvidFromPath` 之后跑。
 * 什么时候别用：只想验线上账本内容时 —— 那直接读 `$DSH_HOME/bubble/videos.json`。
 * 常见坑：`bvidFromPath` 会读同目录的 `source.json`，测试必须用临时目录，别指向真实 `video-work`。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { bvidFromPath } from '../lib/companion/video-log.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(root, rel), 'utf8')

test('路径里带 BV：直接从路径认出来', async () => {
  const got = await bvidFromPath('C:\\Users\\x\\.dsh\\bubble\\video-work\\bili-BV1SHyhzeE6k\\v.mp4')
  assert.equal(got, 'BV1SHyhzeE6k')
})

test('路径没 BV，但同目录 source.json 记着 bvid', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bvpath-'))
  try {
    writeFileSync(join(dir, 'source.json'), JSON.stringify({ kind: 'bili', bvid: 'BV1WnWm6qEdi', url: '' }))
    const got = await bvidFromPath(join(dir, 'v.mp4'))
    assert.equal(got, 'BV1WnWm6qEdi')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('短链下载的 url- 目录：靠 sidecar 里的链接现场解（这里用替身，不联网）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bvpath-'))
  try {
    writeFileSync(join(dir, 'source.json'), JSON.stringify({ kind: 'url', bvid: '', url: 'https://b23.tv/abcdefg' }))
    const seen = []
    const got = await bvidFromPath(join(dir, 'v.mp4'), {
      resolve: async (url) => { seen.push(url); return 'BV13hWj68ELy' },
    })
    assert.equal(got, 'BV13hWj68ELy')
    assert.deepEqual(seen, ['https://b23.tv/abcdefg'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('认不出来就返回空串，绝不抛错', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bvpath-'))
  try {
    assert.equal(await bvidFromPath(join(dir, 'x.mp4')), '')
    writeFileSync(join(dir, 'source.json'), '{坏 json')
    assert.equal(await bvidFromPath(join(dir, 'x.mp4')), '')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('下载时写 source.json sidecar（短链目录只能靠它认回来）', () => {
  const src = read('lib/video-look.js')
  assert.match(src, /writeFileSync\(join\(dir, 'source\.json'\)/, 'download() 里要写 source.json')
})

test('qq_send_video 的 path 分支发完要记账', () => {
  const src = read('lib/tools.js')
  assert.match(src, /const localBv = await bvidFromPath\(a\.path\)/, 'path 分支要调 bvidFromPath')
  assert.match(src, /await recordBvid\(bridge, chatId, localBv/, '认出来就记进账本')
})
