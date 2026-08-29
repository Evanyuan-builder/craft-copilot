'use client'

import { useState, useRef, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Sparkles, Send, Bot, User, FileText, TrendingDown, BookMarked, X, MessageCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ChatMarkdown, hasTable } from '@/components/chat-markdown'
import type { ChatMessage, AISource } from '@/lib/types'
import { api } from '@/lib/api'

interface Props {
  context?: {
    channelId?: string
    channelCode?: string
    equipmentId?: string
    equipmentName?: string
    modelId?: string
    modelCode?: string
  }
}

interface ChatTurn {
  id: string
  role: 'user' | 'assistant'
  content: string
  sources?: AISource
  loading?: boolean
}

const QUICK_QUESTIONS = [
  { icon: '🏆', q: '哪条产线内圈沟道磨削机节拍最快?参数是什么?' },
  { icon: '⚠️', q: '调砂轮线速度会遇到什么问题?' },
  { icon: '🔧', q: 'CH01内沟磨怎么提速?' },
  { icon: '📉', q: '椭圆度超差怎么办?' },
  { icon: '🔵', q: '合套下球失败怎么处理?' },
]

export function AIAssistantWidget({ context }: Props) {
  const [open, setOpen] = useState(false)
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: `你好,我是工艺智能助理 👋\n\n我可以基于三个数据源帮你:\n• 规则层(老师傅通用手感)\n• 系统数据(各产线/型号/设备节拍与参数)\n• 经验库(15条调试记录,含成功和失败案例)\n\n${context?.channelCode ? `当前上下文: ${context.channelCode}${context.equipmentName ? '/' + context.equipmentName : ''}${context.modelCode ? '/' + context.modelCode : ''}` : '试试下面的快捷提问,或直接问我。'}`,
    },
  ])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [turns, open])

  const send = async (text?: string) => {
    const content = (text ?? input).trim()
    if (!content || sending) return
    setSending(true)
    setInput('')

    const userTurn: ChatTurn = { id: `u-${Date.now()}`, role: 'user', content }
    const loadingTurn: ChatTurn = { id: `a-${Date.now()}`, role: 'assistant', content: '正在检索规则层 + 系统数据 + 经验库...', loading: true }
    setTurns(prev => [...prev, userTurn, loadingTurn])

    try {
      const messages: ChatMessage[] = [...turns.filter(t => !t.loading).map(t => ({ role: t.role, content: t.content })), { role: 'user', content }]
      const contextPrefix = context?.channelCode
        ? `[当前查看: 产线${context.channelCode}${context.equipmentName ? '/' + context.equipmentName : ''}${context.modelCode ? '/' + context.modelCode : ''}]\n\n`
        : ''
      const r = await fetch(api('/api/ai/chat'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: contextPrefix + content }] }),
      })
      const data = await r.json()
      setTurns(prev => prev.map(t => t.id === loadingTurn.id ? { ...t, loading: false, content: data.reply, sources: data.sources } : t))
    } catch {
      setTurns(prev => prev.map(t => t.id === loadingTurn.id ? { ...t, loading: false, content: '抱歉,服务暂时不可用,请稍后重试。' } : t))
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      {/* 悬浮按钮 */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed bottom-6 right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-xl shadow-emerald-500/30 hover:scale-105 transition-transform"
          aria-label="打开AI助理"
        >
          <MessageCircle className="h-6 w-6" />
          <span className="absolute -top-1 -right-1 flex h-3 w-3">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-500" />
          </span>
        </button>
      )}

      {/* 聊天浮窗 */}
      {open && (
        <div className="fixed bottom-6 right-6 z-50 flex flex-col w-[calc(100vw-3rem)] sm:w-96 h-[600px] max-h-[calc(100vh-3rem)] bg-white rounded-2xl shadow-2xl border border-zinc-200 overflow-hidden">
          {/* 浮窗头部 */}
          <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-emerald-600 to-teal-600 text-white">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20">
                <Bot className="h-4 w-4" />
              </div>
              <div className="flex flex-col leading-tight">
                <span className="text-sm font-semibold">工艺智能助理</span>
                <span className="text-[10px] text-emerald-100">规则层 · 系统数据 · 经验库</span>
              </div>
            </div>
            <button onClick={() => setOpen(false)} className="rounded-lg p-1 hover:bg-white/20 transition-colors">
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* 消息列表 - 原生滚动避免ScrollArea flex高度问题 */}
          <div className="flex-1 overflow-y-auto px-3 py-2.5 min-h-0">
            <div className="space-y-2.5">
              {turns.map(turn => (
                <div key={turn.id} className={cn('flex gap-2', turn.role === 'user' && 'flex-row-reverse')}>
                  <div className={cn(
                    'flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full',
                    turn.role === 'assistant' ? 'bg-emerald-600 text-white' : 'bg-zinc-200 text-zinc-600'
                  )}>
                    {turn.role === 'assistant' ? <Bot className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />}
                  </div>
                  <div className={cn('flex-1 min-w-0', turn.role === 'user' && 'flex flex-col items-end')}>
                    {/* 不用 shadcn 的 Card：它自带 py-6 gap-6，气泡上下白撑出 24px，
                        CardContent 里写多少 py-1 都盖不掉。气泡就是个圆角块，
                        用普通 div 把内边距一次说清楚。 */}
                    <div className={cn(
                      'inline-block rounded-lg px-2.5 py-1.5 shadow-sm',
                      // 表格要横向空间：带表格的回答吃满整行，不然 5 列挤成一条
                      !turn.loading && turn.content && hasTable(turn.content)
                        ? 'w-full max-w-full'
                        : 'w-fit max-w-[85%]',
                      turn.role === 'user' ? 'bg-emerald-600 text-white' : 'bg-zinc-50'
                    )}>
                      <div>
                        {turn.loading ? (
                          <div className="flex items-center gap-2 text-xs text-zinc-500">
                            <div className="flex gap-1">
                              <span className="h-1.5 w-1.5 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                              <span className="h-1.5 w-1.5 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                              <span className="h-1.5 w-1.5 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                            </div>
                            <span className="text-[11px]">{turn.content}</span>
                          </div>
                        ) : (
                          <ChatMarkdown content={turn.content} tone={turn.role} />
                        )}
                      </div>
                    </div>

                    {/* 引用来源 */}
                    {turn.sources && (turn.sources.debugLogs.length > 0 || turn.sources.cycleData.length > 0 || (turn.sources.rules?.length || 0) > 0) && (
                      <div className="mt-1.5 max-w-[85%] space-y-1.5">
                        {turn.sources.rules && turn.sources.rules.length > 0 && (
                          <div>
                            <div className="text-[10px] font-medium text-zinc-500 mb-0.5 flex items-center gap-1">
                              <BookMarked className="h-2.5 w-2.5" />规则层
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {turn.sources.rules.map((r, i) => (
                                <Badge key={i} variant="outline" className="text-[9px] bg-blue-50 text-blue-700 border-blue-200 py-0">
                                  {r.code} {r.phenomenon}
                                </Badge>
                              ))}
                            </div>
                          </div>
                        )}
                        {turn.sources.debugLogs.length > 0 && (
                          <div>
                            <div className="text-[10px] font-medium text-zinc-500 mb-0.5 flex items-center gap-1">
                              <FileText className="h-2.5 w-2.5" />经验库
                            </div>
                            <div className="space-y-1">
                              {turn.sources.debugLogs.map((s, i) => (
                                <div key={i} className="text-[10px] bg-amber-50 border border-amber-200 rounded p-1.5">
                                  <div className="flex items-center gap-1 flex-wrap">
                                    <Badge variant="outline" className="text-[9px] font-mono text-emerald-700 py-0">{s.recordNo}</Badge>
                                    <span className="text-zinc-600">{s.channelCode}</span>
                                    {s.modelCode && <span className="text-zinc-400">{s.modelCode}</span>}
                                    <Badge variant="outline" className={cn('text-[9px] py-0',
                                      s.status.includes('失败') && 'text-red-600 border-red-300',
                                      s.status.includes('警示') && 'text-amber-600 border-amber-300',
                                      !s.status.includes('失败') && !s.status.includes('警示') && 'text-emerald-600 border-emerald-300',
                                    )}>{s.status}</Badge>
                                  </div>
                                  <div className="text-zinc-600 mt-0.5 line-clamp-1">{s.solution}</div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        {turn.sources.cycleData.length > 0 && (
                          <div>
                            <div className="text-[10px] font-medium text-zinc-500 mb-0.5 flex items-center gap-1">
                              <TrendingDown className="h-2.5 w-2.5" />系统数据
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {turn.sources.cycleData.map((c, i) => (
                                <Badge key={i} variant="outline" className="text-[9px] bg-emerald-50 text-emerald-700 py-0">
                                  {c.modelCode}·{c.equipmentType}·最优{c.minCycle}s
                                </Badge>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div ref={scrollRef} />
          </div>

          {/* 快捷提问 */}
          {turns.length <= 1 && (
            <div className="px-3 pb-2 flex flex-wrap gap-1 border-t pt-2">
              {QUICK_QUESTIONS.map(({ icon, q }) => (
                <button
                  key={q}
                  onClick={() => send(q)}
                  className="text-[10px] text-zinc-600 bg-white border border-zinc-200 rounded-full px-2 py-1 hover:bg-emerald-50 hover:border-emerald-300 hover:text-emerald-700 transition-colors flex items-center gap-0.5"
                >
                  <span>{icon}</span>
                  <span>{q}</span>
                </button>
              ))}
            </div>
          )}

          {/* 输入框 */}
          <div className="border-t bg-white p-2.5">
            <div className="flex gap-1.5 items-end">
              <Textarea
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder="问节拍、参数、调试经验..."
                className="flex-1 min-h-[36px] max-h-24 resize-none text-xs"
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
                rows={1}
              />
              <Button onClick={() => send()} disabled={sending || !input.trim()} className="bg-emerald-600 hover:bg-emerald-700 h-9 w-9 p-0 flex-shrink-0">
                <Send className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
