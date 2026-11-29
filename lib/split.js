/**
 * Outbound text shaping: Markdown stripping for
 * QQ, [[qq_forward]] block parsing, and the sensitive-intent audit.
 * Ported from the Hermes onebot_utils.py split/markdown half.
 * @module dsh-onebot/split
 */
/**
 * Strip Markdown into QQ-friendly plain text. QQ does not render Markdown;
 * headings, emphasis, links, code fences, and tables are flattened. The
 * internal [[qq_forward]] markers are preserved (handled before this runs).
 * @param text - model-produced Markdown text.
 * @returns plain text for QQ.
 */
export function stripMarkdown(text) {
    let out = text
        // Code fences: keep the inner text, drop the fence lines.
        .replace(/\x60\x60\x60[^\n]*\n([\s\S]*?)\x60\x60\x60/g, (_, body) => body + '\n')
        .replace(/\x60\x60\x60([\s\S]*?)\x60\x60\x60/g, '$1')
        // Inline code: keep content, drop backticks.
        .replace(/\x60([^\x60\n]+)\x60/g, '$1')
        // Headings.
        .replace(/^#{1,6}[ \t]+/gm, '')
        // Emphasis.
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/(^|[^_])_([^_]+)_([^_]|$)/g, '$1$2$3')
        .replace(/~~([^~]+)~~/g, '$1')
        // Links and images.
        .replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, '[图片]')
        .replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, '$1 ($2)')
        // Blockquote markers.
        .replace(/^[ \t]*>[ \t]?/gm, '')
        // Table rows: keep cell text separated by spaces; drop divider rows.
        .split('\n')
        .map(line => {
        if (/^\s*\|?[\s:|-]+\|?\s*$/.test(line) && line.includes('|') && !line.includes('\n')) {
            const cells = line.split('|').filter(c => c.trim() !== '');
            if (cells.every(c => /^:?-{2,}:?$/.test(c.trim())))
                return '';
        }
        if (line.trim().startsWith('|')) {
            return line.split('|').map(c => c.trim()).filter(c => c !== '').join(' ');
        }
        return line;
    })
        .filter(line => line !== '')
        .join('\n')
        // Horizontal rules.
        .replace(/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/gm, '')
        // Collapse 3+ blank lines.
        .replace(/\n{3,}/g, '\n\n');
    return out.trim();
}
/** The [[qq_forward]] marker regex (imported from cq.ts for single sourcing). */
import { FORWARD_BLOCK_RE } from './cq.js';
export { FORWARD_BLOCK_RE };
/**
 * Extract [[qq_forward]] blocks from reply text. The blocks are removed from
 * the returned body text; empty-name blocks default the sender name.
 * @param text - the reply text (before Markdown stripping).
 * @param defaultName - node name when the block omits one.
 * @returns body text without blocks, plus the parsed nodes.
 */
export function extractForwardBlocks(text, defaultName) {
    const nodes = [];
    const body = text.replace(FORWARD_BLOCK_RE, (_, block) => {
        const trimmed = block.trim();
        if (trimmed === '')
            return '';
        const lines = trimmed.split('\n');
        const first = lines[0].trim();
        let name = defaultName;
        let content = trimmed;
        if (first.length <= 24 && !first.includes('：') && !first.includes(':') && lines.length > 1) {
            name = first;
            content = lines.slice(1).join('\n').trim();
        }
        if (content !== '')
            nodes.push({ name, content });
        return '';
    });
    return { body, nodes };
}
/** Sensitive-intent audit: log a WARNING when outbound text matches. */
const DEFAULT_SENSITIVE_PATTERNS = [
    /(?:rm\s+-rf|format\s+[a-z]:|diskpart|mkfs\.)/i,
    /(?:shutdown|reboot|poweroff|init\s+0)/i,
    /(?:DROP\s+TABLE|TRUNCATE\s+TABLE|DELETE\s+FROM)/i,
    /(?:sk-|ghp_|api[_-]?key|password|passwd|secret|token)\s*[:=]\s*\S+/i,
];
/**
 * Check outbound text against sensitive patterns (soft audit, non-blocking).
 * @param text - outbound text.
 * @param patterns - configured patterns; empty list disables the audit.
 * @returns matched patterns (strings), or [] when clean or disabled.
 */
export function scanSensitive(text, patterns) {
    const list = patterns.length > 0 ? patterns : DEFAULT_SENSITIVE_PATTERNS;
    const hits = [];
    for (const p of list) {
        let re;
        try {
            re = p instanceof RegExp ? p : new RegExp(p, 'i');
        }
        catch (error) {
            // 用户填的正则写错了就跳过这一条，不能连累整条消息发不出去。
            console.warn('[dsh-onebot] 敏感词正则无效，已跳过: ' + String(p) + ' (' + String(error) + ')');
            continue;
        }
        if (re.test(text))
            hits.push(String(p));
    }
    return hits;
}

/**
 * 模型偶尔漏出来的工具协议标签，真实形状是全角竖线包着 DSML：
 * `<｜｜DSML｜｜ invoke>`、`</｜｜DSML｜｜ parameter name="text" string="true">`，
 * 也有不带 DSML 的裸写法 `<invoke>` / `</tool_calls>`。
 */
export const PROTOCOL_TAG_SOURCE = String.raw`<\/?[｜|]*(?:DSML|｜DSML｜)?[｜|]*[ \t]*(?:function_calls|invoke|parameter|calls|tool_calls|tool_use|tool_result)\b[^>\n]*>`;

/** 只要「有没有」时用这个（无 g，免得 lastIndex 记仇）。 */
export const HAS_PROTOCOL_TAG = new RegExp(PROTOCOL_TAG_SOURCE, 'iu');

/**
 * 剪掉模型漏出来的工具协议标签（例如全角竖线版的 `</｜｜DSML｜｜ invoke>`）。
 * 壳没把它识别成工具调用时，这些标签会落进正文，QQ 那边只看到一串乱码。
 * 只删标签行，正常内容一律不动；剪完是空的就返回空串（调用方据此跳过发送）。
 * @param text - outbound text.
 * @returns text without protocol-junk lines.
 */
export function stripProtocolJunk(text) {
    const src = typeof text === 'string' ? text : '';
    // 2026-11-29（哥哥：QQ 那边只收到一串 </invoke>）：这函数以前一条都剪不掉 ——
    // 正则里的反斜杠被写成了两个（字面反斜杠），字符类里的 uFF5C 于是变成「反斜杠/u/F/5/C/|」，
    // 永远匹配不上真实的 <｜｜DSML｜｜ invoke>。现在按真实形状写，并且同时认不带 DSML 的裸标签。
    const one = HAS_PROTOCOL_TAG;
    const all = new RegExp(PROTOCOL_TAG_SOURCE, 'giu');
    const kept = [];
    for (const line of src.split('\n')) {
        if (!one.test(line)) {
            kept.push(line);
            continue;
        }
        // 整行都是协议垃圾（只有标签和空白）→ 整行丢掉；夹在正文里 → 只剪标签，前后文都留。
        const rest = line.replace(all, '').replace(/[ \t]{2,}/g, ' ').trim();
        if (rest === '')
            continue;
        kept.push(rest);
    }
    const out = kept.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\s*\n/, '');
    return out.trim() === '' ? '' : out.replace(/\s+$/, '');
}

/**
 * 这一条回复是不是「除了协议标签什么都没有」。
 * 用来自动重说一次：模型在超长上下文里偶尔只吐收尾符，剪完就是空的，直接丢掉这一轮
 * 哥哥那边只会看到「她没说话」，所以由插件补一句「重说一遍」让她再跑一步。
 * 只认「确实带协议标签」的文本 —— 纯空白（她这轮就是没说话）不算，
 * `[HOLD]` 那种「故意的安静」也不算（调用方还要再挡一次，见 companion 的重说闸）。
 * @param text - 模型原始输出（未经 stripProtocolJunk 处理）。
 * @returns true = 带协议标签、且剪完是空的。
 */
export function isProtocolJunkOnly(text) {
    const src = typeof text === 'string' ? text : '';
    if (src.trim() === '')
        return false;
    if (!HAS_PROTOCOL_TAG.test(src))
        return false;
    return stripProtocolJunk(src) === '';
}
