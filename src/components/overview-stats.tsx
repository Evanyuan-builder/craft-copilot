'use client'

import { useState, useEffect } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Badge } from '@/components/ui/badge'
import { Factory, Cpu, Database, BookOpen, TrendingUp, CheckCircle2, BookMarked, Flame } from 'lucide-react'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'

interface StatsData {
  overview: {
    channels: number
    models: number
    equipments: number
    cycleRecords: number
    debugLogs: number
    rules: number
    successRate: number
    successCount: number
    partialCount: number
    failCount: number
    coveredChannels: number
  }
  channelRanking: { code: string; name: string | null; positioning: string | null; bottleneckCycle: number; bottleneckEquipment: string; bottleneckModel: string; count: number }[]
}

export function OverviewStats() {
  const [stats, setStats] = useState<StatsData | null>(null)

  useEffect(() => {
    fetch(api('/api/stats')).then(r => r.json()).then(setStats)
  }, [])

  if (!stats) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-7 gap-3">
        {[...Array(7)].map((_, i) => <div key={i} className="h-20 bg-white rounded-xl border border-zinc-200 animate-pulse" />)}
      </div>
    )
  }

  const o = stats.overview
  const items = [
    { icon: Factory, label: '产线', value: o.channels, color: 'text-blue-600 bg-blue-50' },
    { icon: Cpu, label: '设备实例', value: o.equipments, color: 'text-purple-600 bg-purple-50' },
    { icon: Database, label: '节拍记录', value: o.cycleRecords, color: 'text-emerald-600 bg-emerald-50' },
    { icon: BookOpen, label: '调试经验', value: o.debugLogs, color: 'text-amber-600 bg-amber-50' },
    { icon: BookMarked, label: '规则层', value: o.rules, color: 'text-indigo-600 bg-indigo-50' },
    { icon: CheckCircle2, label: '调试成功率', value: `${o.successRate}%`, color: 'text-emerald-600 bg-emerald-50' },
    { icon: TrendingUp, label: '经验覆盖产线', value: `${o.coveredChannels}/${o.channels}`, color: 'text-teal-600 bg-teal-50' },
  ]

  const minCycle = Math.min(...stats.channelRanking.map(c => c.bottleneckCycle))
  const maxCycle = Math.max(...stats.channelRanking.map(c => c.bottleneckCycle))

  return (
    <div className="space-y-3">
      {/* 7个指标卡 */}
      <div className="grid grid-cols-2 md:grid-cols-7 gap-3">
        {items.map((it, i) => (
          <Card key={i} className="border-zinc-200 shadow-sm hover:shadow-md transition-shadow">
            <CardContent className="p-3">
              <div className="flex items-center gap-2 mb-1.5">
                <div className={cn('flex h-6 w-6 items-center justify-center rounded-md', it.color)}>
                  <it.icon className="h-3.5 w-3.5" />
                </div>
                <span className="text-[11px] text-zinc-500 font-medium">{it.label}</span>
              </div>
              <div className="text-xl font-bold text-zinc-900">{it.value}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* 经验库构成 */}
        <Card className="border-zinc-200 shadow-sm">
          <CardContent className="p-4">
            <div className="text-sm font-semibold text-zinc-800 mb-3 flex items-center justify-between">
              <span>经验库构成</span>
              <Badge variant="secondary" className="text-xs font-medium">{o.debugLogs} 条</Badge>
            </div>
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <span className="text-zinc-600">成功</span>
                </span>
                <span className="font-semibold text-zinc-700">{o.successCount} 条</span>
              </div>
              <Progress value={(o.successCount / Math.max(o.debugLogs, 1)) * 100} className="h-1.5" />
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  <span className="text-zinc-600">部分成功/警示</span>
                </span>
                <span className="font-semibold text-zinc-700">{o.partialCount} 条</span>
              </div>
              <Progress value={(o.partialCount / Math.max(o.debugLogs, 1)) * 100} className="h-1.5 [&>div]:bg-amber-500" />
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-red-500" />
                  <span className="text-zinc-600">失败</span>
                </span>
                <span className="font-semibold text-zinc-700">{o.failCount} 条</span>
              </div>
              <Progress value={(o.failCount / Math.max(o.debugLogs, 1)) * 100} className="h-1.5 [&>div]:bg-red-500" />
            </div>
            <div className="mt-3 pt-3 border-t border-zinc-100 text-xs text-zinc-500 italic">
              失败案例同样入库 — 老师傅经验包含"踩过的坑"
            </div>
          </CardContent>
        </Card>

        {/* 产线瓶颈节拍排行 */}
        <Card className="border-zinc-200 shadow-sm">
          <CardContent className="p-4">
            <div className="text-sm font-semibold text-zinc-800 mb-3 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Flame className="h-4 w-4 text-red-500" />
                产线瓶颈节拍排行
              </span>
              <Badge variant="secondary" className="text-xs">本月</Badge>
            </div>
            <div className="space-y-2">
              {stats.channelRanking.map((ch, i) => {
                const pct = maxCycle > minCycle ? ((ch.bottleneckCycle - minCycle) / (maxCycle - minCycle)) * 100 : 50
                return (
                  <div key={ch.code} className="flex items-center gap-2 text-xs">
                    <span className={cn(
                      'w-5 h-5 flex items-center justify-center rounded text-[10px] font-bold flex-shrink-0',
                      i === 0 ? 'bg-emerald-100 text-emerald-700' : i === stats.channelRanking.length - 1 ? 'bg-red-100 text-red-700' : 'bg-zinc-100 text-zinc-500'
                    )}>
                      {i + 1}
                    </span>
                    <div className="flex flex-col w-16 flex-shrink-0">
                      <span className="font-mono text-zinc-700 leading-tight">{ch.code}</span>
                      {ch.positioning && <span className="text-[9px] text-zinc-400 leading-tight truncate">{ch.positioning}</span>}
                    </div>
                    <div className="flex-1 h-5 bg-zinc-100 rounded overflow-hidden relative">
                      <div
                        className={cn(
                          'h-full rounded transition-all',
                          i === 0 ? 'bg-emerald-500' : i === stats.channelRanking.length - 1 ? 'bg-red-400' : 'bg-zinc-400'
                        )}
                        style={{ width: `${Math.max(pct, 10)}%` }}
                      />
                      <span className="absolute inset-0 flex items-center justify-end pr-1.5 text-[9px] text-zinc-500 truncate">
                        {ch.bottleneckModel} · {ch.bottleneckEquipment}
                      </span>
                    </div>
                    <span className="font-bold text-zinc-800 w-12 text-right">{ch.bottleneckCycle}s</span>
                  </div>
                )
              })}
            </div>
            <div className="mt-2 pt-2 border-t border-zinc-100 text-[10px] text-zinc-400">
              瓶颈节拍 = 整线最大设备等效节拍(并联组÷台数)
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
