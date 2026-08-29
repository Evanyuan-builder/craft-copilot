'use client'

/**
 * 聊天气泡里的 Markdown 渲染。
 *
 * 为什么手写而不是上 react-markdown：
 * 表格要 remark-gfm 才能解析，而装它意味着交接时对方也得跟着装一个依赖。
 * 模型实际吐出来的 markdown 就四种（粗体 / 表格 / 列表 / 段落），
 * 手写一个反而能完全控制窄屏下表格的行为 —— 那才是这里真正的难点。
 *
 * 🔴 表格是这一屏最容易垮的东西：AI 答"三条产线节拍对比"必出表格，
 * 而气泡在手机上只有约 300px 宽。所以表格单独套一层横向滚动，
 * 数字列用等宽数字对齐，且允许它挣脱气泡的 max-width。
 */

import * as React from 'react'
import { cn } from '@/lib/utils'

interface Block {
  type: 'p' | 'ul' | 'ol' | 'table' | 'hr'
  lines?: string[]
  rows?: string[][]
  head?: string[]
}

const isTableRow = (l: string) => /^\s*\|.*\|\s*$/.test(l)
const isTableSep = (l: string) => /^\s*\|[\s:|-]+\|\s*$/.test(l)
const isUl = (l: string) => /^\s*[-*•]\s+/.test(l)
const isOl = (l: string) => /^\s*\d+[.)]\s+/.test(l)

function splitRow(l: string): string[] {
  return l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim())
}

function parse(md: string): Block[] {
  const lines = md.split('\n')
  const out: Block[] = []
  let i = 0

  while (i < lines.length) {
    const l = lines[i]

    // 表格：一行表头 + 一行分隔 + 若干数据行
    if (isTableRow(l) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const head = splitRow(l)
      const rows: string[][] = []
      i += 2
      while (i < lines.length && isTableRow(lines[i])) {
        rows.push(splitRow(lines[i]))
        i++
      }
      out.push({ type: 'table', head, rows })
      continue
    }

    if (isUl(l) || isOl(l)) {
      const ordered = isOl(l)
      const items: string[] = []
      while (i < lines.length && (ordered ? isOl(lines[i]) : isUl(lines[i]))) {
        items.push(lines[i].replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ''))
        i++
      }
      out.push({ type: ordered ? 'ol' : 'ul', lines: items })
      continue
    }

    if (/^\s*(-{3,}|_{3,})\s*$/.test(l)) {
      out.push({ type: 'hr' })
      i++
      continue
    }

    // 段落：攒到空行或下一个块级元素为止
    const para: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !isUl(lines[i]) && !isOl(lines[i]) && !isTableRow(lines[i])
    ) {
      para.push(lines[i])
      i++
    }
    if (para.length) out.push({ type: 'p', lines: para })
    else i++ // 空行
  }
  return out
}

/** 行内：**粗体**、`代码`。其余原样输出，不做多余转换。 */
function inline(text: string, keyBase: string) {
  const parts: React.ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g
  let last = 0
  let m: RegExpExecArray | null
  let n = 0
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    const tok = m[0]
    if (tok.startsWith('**')) {
      parts.push(<strong key={`${keyBase}-b${n}`} className="font-semibold">{tok.slice(2, -2)}</strong>)
    } else {
      parts.push(
        <code key={`${keyBase}-c${n}`} className="rounded bg-black/5 px-1 py-0.5 font-mono text-[0.92em]">
          {tok.slice(1, -1)}
        </code>
      )
    }
    last = m.index + tok.length
    n++
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

export function ChatMarkdown({ content, tone = 'assistant' }: { content: string; tone?: 'assistant' | 'user' }) {
  const blocks = parse(content)
  const muted = tone === 'user' ? 'text-white/70' : 'text-zinc-400'
  const line = tone === 'user' ? 'border-white/25' : 'border-zinc-200'

  return (
    <div className="text-[14px] sm:text-xs leading-relaxed space-y-2 break-words">
      {blocks.map((b, bi) => {
        if (b.type === 'hr') return <hr key={bi} className={cn('my-1', line)} />

        if (b.type === 'table') {
          const head = b.head!
          const rows = b.rows!
          // 🔑 4 列以上在聊天浮窗里必然放不下（手机全屏约 390，桌面浮窗才 384），
          // 横滚用户根本不知道能滑，最右边那列就等于消失了。
          // 所以宽表转成一行一张卡片：首列当标题，其余字段竖着列。
          if (head.length >= 4) {
            return (
              <div key={bi} className="space-y-1.5">
                {rows.map((r, ri) => {
                  const title = r[0]?.trim()
                  const rest = head.map((h, i) => ({ h, v: r[i] })).slice(1).filter(x => x.v?.trim())
                  return (
                    <div key={ri} className={cn('rounded-md px-2 py-1.5',
                      tone === 'user' ? 'bg-white/10' : 'bg-white border border-zinc-200')}>
                      {/* 首列常是"排名/序号"这类短标签，有值才占一行 */}
                      {title && (
                        <div className={cn('mb-1 text-[12px] font-semibold',
                          tone === 'user' ? 'text-white' : 'text-zinc-900')}>
                          {inline(title, `t${bi}-${ri}`)}
                        </div>
                      )}
                      <div className="grid grid-cols-[auto_1fr] gap-x-2.5 gap-y-0.5">
                        {rest.map((x, ci) => (
                          <React.Fragment key={ci}>
                            <span className={cn('text-[11px] whitespace-nowrap', muted)}>{x.h}</span>
                            <span className="text-[12px] tabular-nums break-words">
                              {inline(x.v, `v${bi}-${ri}-${ci}`)}
                            </span>
                          </React.Fragment>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            )
          }
          // 3 列以内正常表格放得下
          return (
            <div key={bi} className="-mx-1 overflow-x-auto [-webkit-overflow-scrolling:touch]">
              <table className="w-full min-w-max border-collapse text-[13px] sm:text-[11px]">
                <thead>
                  <tr>
                    {head.map((h, i) => (
                      <th key={i} className={cn(
                        'border-b px-2 py-1 text-left font-medium whitespace-nowrap', line, muted
                      )}>
                        {inline(h, `h${bi}-${i}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, ri) => (
                    <tr key={ri}>
                      {r.map((c, ci) => (
                        <td key={ci} className={cn(
                          'border-b px-2 py-1 whitespace-nowrap tabular-nums', line,
                          ri === rows.length - 1 && 'border-b-0'
                        )}>
                          {inline(c, `c${bi}-${ri}-${ci}`)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }

        if (b.type === 'ul' || b.type === 'ol') {
          const Tag = b.type === 'ol' ? 'ol' : 'ul'
          return (
            <Tag key={bi} className={cn('space-y-1 pl-4', b.type === 'ol' ? 'list-decimal' : 'list-disc')}>
              {b.lines!.map((it, i) => (
                <li key={i} className="pl-0.5">{inline(it, `l${bi}-${i}`)}</li>
              ))}
            </Tag>
          )
        }

        return (
          <p key={bi} className="whitespace-pre-wrap">
            {b.lines!.map((l, i) => (
              <span key={i}>
                {inline(l, `p${bi}-${i}`)}
                {i < b.lines!.length - 1 && <br />}
              </span>
            ))}
          </p>
        )
      })}
    </div>
  )
}

/** 内容里有没有表格 —— 有的话气泡要放宽，不然表格挤成一条 */
export function hasTable(md: string) {
  const lines = md.split('\n')
  return lines.some((l, i) => isTableRow(l) && i + 1 < lines.length && isTableSep(lines[i + 1]))
}
