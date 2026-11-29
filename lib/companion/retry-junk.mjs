/**
 * 干什么：模型整条回复只剩工具协议标签（剪完是空）时，让插件自动「重说一遍」。
 *         注册端在 companion 的 app.mjs（它手上有 deliver），调用端在 outbound 的空正文分支，
 *         中间用这个模块做单向登记 —— 免得 bridge / index / companion 三边互相 import 打结。
 * 什么时候用：只在这一种情况用 —— 正文被 stripProtocolJunk 剪空、且确实带着协议标签。
 * 什么时候别用：`[HOLD]`（故意的安静）、纯空白（这轮就是不想说话）、正常发送，一律不许走这里。
 * 常见坑：
 *   - 必须先判 `hasHold`：`[HOLD]` 的轮子是「她选择不说」，重说会把这条机制弄坏。
 *   - 冷却/上限是防死循环的：模型要是一直吐标签，不能无限重跑，否则烧 token 还刷屏。
 *   - 这里只登记「怎么说」，不自己发消息；deliver 在 app.mjs，干跑模式照样走它。
 */

/** 同一个会话两次重说之间至少隔这么久（毫秒）。 */
export const RETRY_COOLDOWN_MS = 60_000;
/** 同一个会话一天最多重说几次。 */
export const RETRY_MAX_PER_DAY = 5;
/** 递给她的话：明说上一轮被吞了，别让她以为自己说过。 */
export const RETRY_TEXT = '（上一轮你的正文只剩工具协议碎片，被插件吞掉了，哥哥什么也没收到。用正常人话说一遍你本来想说的，只输出纯文字，不要输出任何尖括号、标签或代码块标记。）';

const state = {
    /** @type {null | ((chatId: string) => Promise<unknown>)} */
    handler: null,
    /** @type {Map<string, { day: string, count: number, at: number }>} */
    book: new Map(),
};

/**
 * 登记「怎么重说」。app.mjs 挂载时调一次；没登记就什么都不做（例如只跑单元测试）。
 * @param fn - 收到 chatId 就递一句话过去。
 */
export function setJunkRetryHandler(fn) {
    state.handler = typeof fn === 'function' ? fn : null;
}

function dayKey(now) {
    const d = new Date(now);
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
}

/**
 * 请求一次「重说」。
 * @param chatId - 哪个会话。
 * @param opts - { now, hasHold } —— hasHold 由调用方用 markers 判好传进来。
 * @returns { ok, skipped? } skipped: 'no-handler' | 'hold' | 'cooldown' | 'cap'
 */
export async function retryJunk(chatId, opts = {}) {
    if (!chatId)
        return { ok: false, skipped: 'no-chat' };
    if (!state.handler)
        return { ok: false, skipped: 'no-handler' };
    if (opts.hasHold === true)
        return { ok: false, skipped: 'hold' };
    const now = Number(opts.now) || Date.now();
    const day = dayKey(now);
    const rec = state.book.get(chatId);
    if (rec && rec.day === day) {
        if (now - rec.at < RETRY_COOLDOWN_MS)
            return { ok: false, skipped: 'cooldown' };
        if (rec.count >= RETRY_MAX_PER_DAY)
            return { ok: false, skipped: 'cap' };
    }
    const next = { day, count: rec && rec.day === day ? rec.count + 1 : 1, at: now };
    state.book.set(chatId, next);
    try {
        await state.handler(chatId);
        return { ok: true, count: next.count };
    }
    catch (error) {
        return { ok: false, skipped: 'error', error: error instanceof Error ? error.message : String(error) };
    }
}

/** 只给测试用：把登记和账本清干净。 */
export function _resetJunkRetryForTest() {
    state.handler = null;
    state.book.clear();
}
