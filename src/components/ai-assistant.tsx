'use client'

import { useState, useRef, useEffect } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Sparkles, Send, Bot, User, FileText, TrendingDown, BookMarked } from 'lucide-react'
import { cn } from '@/lib/utils'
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
  { icon: '🏆', q: '哪条产线的内圈沟道磨削机节拍最快?当时的参数是什么?' },
  { icon: '⚠️', q: '调砂轮线速度会遇到什么问题?怎么解决?' },
  { icon: '🔧', q: 'CH01内沟磨怎么提速?给我具体建议' },
  { icon: '📦', q: '6203型号的内沟磨节拍多少?' },
  { icon: '⚙️', q: '进给速度能提到0.028吗?' },
  { icon: '📉', q: '椭圆度超差一般怎么办?' },
  { icon: '🔵', q: '合套下球失败怎么处理?' },
  { icon: '🚫', q: 'CH02的参数能直接搬到CH03吗?' },
]

export function AIAssistant({ context }: Props) {
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: `你好,我是调机参谋 AI。我可以基于三个数据源帮你:\n\n• 规则层(老师傅通用手感,如E1椭圆度超差先修砂轮)\n• 系统数据(各产线/型号/设备的节拍与参数)\n• 经验库(15条调试记录,含成功和失败案例)\n\n${context?.channelCode ? `当前上下文: ${context.channelCode}${context.equipmentName ? ' / ' + context.equipmentName : ''}${context.modelCode ? ' / ' + context.modelCode : ''}` : '试试下面的快捷提问,或直接问我。'}`,
    },
  ])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [turns])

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
      setTurns(prev => prev.map(t => t.id === loadingTurn.id ? {
        ...t, loading: false, content: data.reply, sources: data.sources,
      } : t))
    } catch {
      setTurns(prev => prev.map(t => t.id === loadingTurn.id ? {
        ...t, loading: false, content: '抱歉,服务暂时不可用,请稍后重试。',
      } : t))
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="flex flex-col h-[calc(100vh-7rem)] md:h-[calc(100vh-4rem)] max-w-3xl mx-auto w-full">
      {(context?.channelCode || context?.modelCode) && (
        <div className="flex items-center gap-2 px-4 py-2 border-b bg-white text-xs">
          <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200">当前上下文</Badge>
          {context?.channelCode && <Badge variant="secondary">{context.channelCode}</Badge>}
          {context?.equipmentName && <Badge variant="secondary">{context.equipmentName}</Badge>}
          {context?.modelCode && <Badge variant="secondary">{context.modelCode}</Badge>}
        </div>
      )}

      <ScrollArea className="flex-1 px-4 py-4">
        <div className="space-y-4">
          {turns.map(turn => (
            <div key={turn.id} className={cn('flex gap-3', turn.role === 'user' && 'flex-row-reverse')}>
              <div className={cn(
                'flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full',
                turn.role === 'assistant' ? 'bg-emerald-600 text-white' : 'bg-zinc-200 text-zinc-700'
              )}>
                {turn.role === 'assistant' ? <Bot className="h-4 w-4" /> : <User className="h-4 w-4" />}
              </div>
              <div className={cn('flex-1 min-w-0', turn.role === 'user' && 'flex flex-col items-end')}>
                <Card className={cn(
                  'inline-block max-w-[85%]',
                  turn.role === 'user' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white'
                )}>
                  <CardContent className="p-3">
                    {turn.loading ? (
                      <div className="flex items-center gap-2 text-sm text-zinc-500">
                        <div className="flex gap-1">
                          <span className="h-2 w-2 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                          <span className="h-2 w-2 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                          <span className="h-2 w-2 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                        </div>
                        {turn.content}
                      </div>
                    ) : (
                      <div className="text-sm whitespace-pre-wrap leading-relaxed">{turn.content}</div>
                    )}
                  </CardContent>
                </Card>

                {/* 引用来源 */}
                {turn.sources && (turn.sources.debugLogs.length > 0 || turn.sources.cycleData.length > 0 || (turn.sources.rules?.length || 0) > 0) && (
                  <div className="mt-2 max-w-[85%] space-y-2">
                    {turn.sources.rules && turn.sources.rules.length > 0 && (
                      <div>
                        <div className="text-xs font-medium text-zinc-500 mb-1 flex items-center gap-1">
                          <BookMarked className="h-3 w-3" />引用规则层(老师傅通用手感)
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {turn.sources.rules.map((r, i) => (
                            <Badge key={i} variant="outline" className="text-[10px] bg-blue-50 text-blue-700 border-blue-200">
                              {r.code} {r.phenomenon} → {r.action.slice(0, 20)}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}
                    {turn.sources.debugLogs.length > 0 && (
                      <div>
                        <div className="text-xs font-medium text-zinc-500 mb-1 flex items-center gap-1">
                          <FileText className="h-3 w-3" />引用经验库(调试记录)
                        </div>
                        <div className="space-y-1">
                          {turn.sources.debugLogs.map((s, i) => (
                            <div key={i} className="text-xs bg-amber-50 border border-amber-200 rounded p-2">
                              <div className="flex items-center gap-2 flex-wrap">
                                <Badge variant="outline" className="text-[10px] font-mono text-emerald-700">{s.recordNo}</Badge>
                                <Badge variant="outline" className="text-[10px] font-mono">{s.channelCode}</Badge>
                                <span className="text-zinc-700">{s.equipmentTypeName}</span>
                                {s.modelCode && <span className="text-zinc-500">{s.modelCode}</span>}
                                <Badge variant="outline" className={cn(
                                  'text-[10px]',
                                  s.status.includes('失败') && 'text-red-600 border-red-300',
                                  s.status.includes('警示') && 'text-amber-600 border-amber-300',
                                  !s.status.includes('失败') && !s.status.includes('警示') && 'text-emerald-600 border-emerald-300',
                                )}>{s.status}</Badge>
                              </div>
                              <div className="text-zinc-600 mt-1 line-clamp-2">{s.solution}</div>
                              <div className="text-zinc-400 mt-0.5">{s.debugger} · {new Date(s.debuggedAt).toLocaleDateString('zh-CN')}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {turn.sources.cycleData.length > 0 && (
                      <div>
                        <div className="text-xs font-medium text-zinc-500 mb-1 flex items-center gap-1">
                          <TrendingDown className="h-3 w-3" />引用系统数据(节拍统计)
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {turn.sources.cycleData.map((c, i) => (
                            <Badge key={i} variant="outline" className="text-[10px] bg-emerald-50 text-emerald-700">
                              {c.modelCode} · {c.equipmentType} · 最优{c.minCycle}s/均{c.avgCycle}s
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
      </ScrollArea>

      {turns.length <= 1 && (
        <div className="px-4 pb-2 flex flex-wrap gap-2">
          {QUICK_QUESTIONS.map(({ icon, q }) => (
            <button
              key={q}
              onClick={() => send(q)}
              className="text-xs text-zinc-600 bg-white border border-zinc-200 rounded-full px-3 py-1.5 hover:bg-emerald-50 hover:border-emerald-300 hover:text-emerald-700 transition-colors flex items-center gap-1"
            >
              <span>{icon}</span>
              <span>{q}</span>
            </button>
          ))}
        </div>
      )}

      <div className="border-t bg-white p-3">
        <div className="flex gap-2 items-end">
          <Textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="问我任何关于节拍、参数、调试经验的问题..."
            className="flex-1 min-h-[44px] max-h-32 resize-none"
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() }
            }}
            rows={1}
          />
          <Button onClick={() => send()} disabled={sending || !input.trim()} className="bg-emerald-600 hover:bg-emerald-700 h-11 w-11 p-0">
            <Send className="h-4 w-4" />
          </Button>
        </div>
        <div className="text-[10px] text-zinc-400 mt-1 flex items-center gap-1">
          <Sparkles className="h-3 w-3" />
          AI 基于规则层 + 系统数据 + 经验库检索回答,每次回答附带引用来源
        </div>
      </div>
    </div>
  )
}
