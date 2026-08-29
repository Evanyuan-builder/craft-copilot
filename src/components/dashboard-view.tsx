'use client'

import { useState, useEffect, useCallback } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar, Cell } from 'recharts'
import { Sparkles, TrendingDown, Gauge, Trophy, AlertCircle, Layers } from 'lucide-react'
import type { MetaData, CycleRecordInfo } from '@/lib/types'
import { OverviewStats } from '@/components/overview-stats'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'

interface Props {
  onContextChange: (ctx: Props['context']) => void
  context?: {
    channelId?: string
    channelCode?: string
    equipmentId?: string
    equipmentName?: string
    modelId?: string
    modelCode?: string
  }
}

export function DashboardView({ onContextChange }: Props) {
  const [meta, setMeta] = useState<MetaData | null>(null)
  const [channelId, setChannelId] = useState('')
  const [modelId, setModelId] = useState('')
  const [equipmentId, setEquipmentId] = useState('')
  const [records, setRecords] = useState<CycleRecordInfo[]>([])
  const [crossChannel, setCrossChannel] = useState<{ channelCode: string; cycleTime: number }[]>([])
  // 产线各设备当前节拍(用于平衡分析)
  const [equipmentCycles, setEquipmentCycles] = useState<{ equipmentId: string; equipmentCode: string; equipmentName: string; cycleTime: number; equivCycle: number; parallelGroup: string | null; isBottleneck: boolean }[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    fetch(api('/api/meta')).then(r => r.json()).then(d => {
      setMeta(d)
      if (d.channels[0]) {
        setChannelId(d.channels[0].id)
        setModelId(d.channels[0].models[0]?.id || '')
        setEquipmentId(d.channels[0].equipments[0]?.id || '')
      }
    })
  }, [])

  useEffect(() => {
    if (!meta || !channelId) return
    const ch = meta.channels.find(c => c.id === channelId)
    if (ch) {
      if (ch.models[0] && !ch.models.find(m => m.id === modelId)) setModelId(ch.models[0].id)
      if (ch.equipments[0] && !ch.equipments.find(e => e.id === equipmentId)) setEquipmentId(ch.equipments[0].id)
    }
  }, [channelId, meta])

  useEffect(() => {
    if (!meta) return
    const ch = meta.channels.find(c => c.id === channelId)
    const m = meta.models.find(m => m.id === modelId)
    const eq = ch?.equipments.find(e => e.id === equipmentId)
    onContextChange({
      channelId, channelCode: ch?.code,
      modelId, modelCode: m?.code,
      equipmentId, equipmentName: eq?.equipmentType.name,
    })
  }, [channelId, modelId, equipmentId, meta])

  const loadData = useCallback(async () => {
    if (!channelId || !modelId || !equipmentId || !meta) return
    setLoading(true)
    try {
      const recRes = await fetch(api(`/api/cycle-records?channelId=${channelId}&modelId=${modelId}&equipmentId=${equipmentId}`)).then(r => r.json())
      setRecords(recRes.records || [])

      // 加载该产线所有设备最新月节拍(用于平衡分析)
      const ch = meta.channels.find(c => c.id === channelId)
      if (ch) {
        const eqCycles: { equipmentId: string; equipmentCode: string; equipmentName: string; cycleTime: number; equivCycle: number; parallelGroup: string | null; isBottleneck: boolean }[] = []
        for (const eq of ch.equipments) {
          const r = await fetch(api(`/api/cycle-records?channelId=${channelId}&modelId=${modelId}&equipmentId=${eq.id}`)).then(r => r.json())
          const latest = (r.records || []).slice(-1)[0]
          const cycle = latest?.cycleTime || eq.cycleTime6802 || 0
          const equiv = eq.parallelGroup ? cycle / 2 : cycle
          eqCycles.push({
            equipmentId: eq.id, equipmentCode: eq.equipmentCode, equipmentName: eq.equipmentType.name,
            cycleTime: cycle, equivCycle: parseFloat(equiv.toFixed(2)),
            parallelGroup: eq.parallelGroup, isBottleneck: false,
          })
        }
        // 标记瓶颈(最大等效节拍)
        const maxEquiv = Math.max(...eqCycles.map(e => e.equivCycle), 0)
        eqCycles.forEach(e => { e.isBottleneck = e.equivCycle === maxEquiv && maxEquiv > 0 })
        setEquipmentCycles(eqCycles)
      }

      // 跨产线对比
      const currentEq = ch?.equipments.find(e => e.id === equipmentId)
      const eqTypeName = currentEq?.equipmentType.name
      if (eqTypeName) {
        const comparisons: { channelCode: string; cycleTime: number }[] = []
        for (const chh of meta.channels) {
          const sameTypeEq = chh.equipments.find(e => e.equipmentType.name === eqTypeName)
          if (sameTypeEq) {
            const r = await fetch(api(`/api/cycle-records?channelId=${chh.id}&modelId=${modelId}&equipmentId=${sameTypeEq.id}`)).then(r => r.json())
            const latest = (r.records || []).slice(-1)[0]
            if (latest) comparisons.push({ channelCode: chh.code, cycleTime: latest.cycleTime })
          }
        }
        setCrossChannel(comparisons.sort((a, b) => a.cycleTime - b.cycleTime))
      }
    } finally {
      setLoading(false)
    }
  }, [channelId, modelId, equipmentId, meta])

  useEffect(() => { loadData() }, [loadData])

  const currentChannel = meta?.channels.find(c => c.id === channelId)
  const currentEquipment = currentChannel?.equipments.find(e => e.id === equipmentId)
  const currentModel = meta?.models.find(m => m.id === modelId)
  const latestRecord = records[records.length - 1]
  const bestChannel = crossChannel[0]

  // 产线设备分组(按段)
  const segmentGroups = (currentChannel?.equipments || []).reduce((acc, eq) => {
    const seg = eq.segment || '其他'
    if (!acc[seg]) acc[seg] = []
    acc[seg].push(eq)
    return acc
  }, {} as Record<string, typeof currentChannel.equipments>)

  // 瓶颈设备(从实时equipmentCycles取,等效节拍最大)
  const bottleneckEq = equipmentCycles.length > 0
    ? [...equipmentCycles].sort((a, b) => b.equivCycle - a.equivCycle)[0]
    : null

  const trendData = records.map(r => ({ month: r.yearMonth, 节拍: r.cycleTime }))

  // 产线平衡率 = Σ各设备等效节拍 / (设备数 × 瓶颈节拍)
  const validEqCycles = equipmentCycles.filter(e => e.equivCycle > 0)
  const bottleneckCycle = validEqCycles.length ? Math.max(...validEqCycles.map(e => e.equivCycle)) : 0
  const sumCycles = validEqCycles.reduce((s, e) => s + e.equivCycle, 0)
  const balanceRate = validEqCycles.length && bottleneckCycle ? Math.round((sumCycles / (validEqCycles.length * bottleneckCycle)) * 100) : 0
  // 待料风险设备(节拍远低于瓶颈,>30%差距)
  const idleEquipments = validEqCycles.filter(e => bottleneckCycle - e.equivCycle > bottleneckCycle * 0.3 && !e.isBottleneck)

  return (
    <div className="p-4 md:p-6 space-y-4 md:space-y-6 max-w-7xl mx-auto">
      <OverviewStats />

      {/* 选择器 */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Gauge className="h-4 w-4 text-emerald-600" />
            产线节拍看板
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-medium text-zinc-500 mb-1 block">产线</label>
              <Select value={channelId} onValueChange={setChannelId}>
                <SelectTrigger><SelectValue placeholder="选择产线" /></SelectTrigger>
                <SelectContent>
                  {meta?.channels.map(c => (
                    <SelectItem key={c.id} value={c.id}>{c.code} · {c.positioning}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-500 mb-1 block">型号</label>
              <Select value={modelId} onValueChange={setModelId}>
                <SelectTrigger><SelectValue placeholder="选择型号" /></SelectTrigger>
                <SelectContent>
                  {currentChannel?.models.map(m => (
                    <SelectItem key={m.id} value={m.id}>{m.code}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-500 mb-1 block">设备(工序)</label>
              <Select value={equipmentId} onValueChange={setEquipmentId}>
                <SelectTrigger><SelectValue placeholder="选择设备" /></SelectTrigger>
                <SelectContent>
                  {currentChannel?.equipments.map(e => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.equipmentType.processOrder}. {e.equipmentType.name} ({e.equipmentCode})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 产线全景:按段排开8台设备 */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Layers className="h-4 w-4 text-emerald-600" />
            {currentChannel?.code} 产线全景 · {currentModel?.code}
            {bottleneckEq && (
              <Badge variant="outline" className="text-red-600 border-red-300 ml-2">
                瓶颈: {bottleneckEq.equipmentName} {bottleneckEq.parallelGroup ? `(等效${bottleneckEq.equivCycle.toFixed(1)}s)` : `(${bottleneckEq.equivCycle.toFixed(1)}s)`}
              </Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2 overflow-x-auto pb-2">
            {Object.entries(segmentGroups).map(([seg, eqs]) => (
              <div key={seg} className="flex items-center gap-2 flex-shrink-0">
                <div className="flex flex-col gap-1.5">
                  <div className="text-[10px] text-zinc-400 text-center">{seg}</div>
                  <div className="flex gap-1.5">
                    {eqs.map(eq => {
                      // 优先用从CycleRecord加载的实时节拍,没有则用设备初始值
                      const liveCycle = equipmentCycles.find(e => e.equipmentId === eq.id)
                      const cycle = liveCycle ? liveCycle.cycleTime : (eq.cycleTime6802 || 0)
                      const equivCycle = eq.parallelGroup ? cycle / 2 : cycle
                      const isBottleneck = bottleneckEq?.equipmentId === eq.id
                      return (
                        <div
                          key={eq.id}
                          className={cn(
                            'flex flex-col items-center justify-center rounded-lg border-2 px-2 py-2 min-w-[100px] cursor-pointer transition-all',
                            equipmentId === eq.id ? 'border-emerald-500 bg-emerald-50' : isBottleneck ? 'border-red-400 bg-red-50' : 'border-zinc-200 bg-white hover:border-zinc-300'
                          )}
                          onClick={() => setEquipmentId(eq.id)}
                        >
                          <div className="text-[10px] text-zinc-500 truncate w-full text-center">{eq.equipmentType.name}</div>
                          <div className="text-[10px] text-zinc-400 font-mono">{eq.equipmentCode}</div>
                          <div className={cn('text-sm font-bold', isBottleneck ? 'text-red-600' : 'text-zinc-700')}>
                            {equivCycle.toFixed(1)}s
                          </div>
                          {eq.parallelGroup && (
                            <Badge variant="secondary" className="text-[9px] mt-0.5">{eq.parallelGroup}</Badge>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
                <div className="text-zinc-300 text-lg">→</div>
              </div>
            ))}
          </div>
          <div className="text-xs text-zinc-500 mt-2 flex items-center gap-3">
            <span>整线节拍 ≈ <span className="font-bold text-zinc-700">{bottleneckEq?.equivCycle.toFixed(1)}s</span>(瓶颈决定)</span>
            <span className="text-zinc-300">|</span>
            <span className="flex items-center gap-1"><span className="inline-block w-2 h-2 rounded-full bg-red-400" />瓶颈</span>
            <span className="flex items-center gap-1"><span className="inline-block w-2 h-2 rounded-full bg-emerald-500" />当前选中</span>
          </div>
        </CardContent>
      </Card>

      {/* 产线平衡分析 */}
      {validEqCycles.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2 flex-wrap">
              <Layers className="h-4 w-4 text-emerald-600" />
              产线平衡分析 · {currentChannel?.code} / {currentModel?.code}
              <Badge variant="outline" className={balanceRate >= 85 ? 'text-emerald-600 border-emerald-300' : balanceRate >= 70 ? 'text-amber-600 border-amber-300' : 'text-red-600 border-red-300'}>
                平衡率 {balanceRate}%
              </Badge>
              {idleEquipments.length > 0 && (
                <Badge variant="outline" className="text-amber-600 border-amber-300">
                  待料风险 {idleEquipments.length} 台
                </Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {/* 设备节拍柱状图 */}
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={validEqCycles} margin={{ left: -10, right: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                <XAxis dataKey="equipmentName" tick={{ fontSize: 10 }} angle={-15} textAnchor="end" height={50} interval={0} />
                <YAxis tick={{ fontSize: 11 }} unit="s" />
                <Tooltip formatter={(v: number) => [`${v}s`, '等效节拍']} labelFormatter={(l: string) => l} />
                <Bar dataKey="equivCycle" name="等效节拍(s)" radius={[4, 4, 0, 0]}>
                  {validEqCycles.map((entry, idx) => (
                    <Cell key={idx} fill={entry.isBottleneck ? '#ef4444' : (bottleneckCycle - entry.equivCycle > bottleneckCycle * 0.3 ? '#f59e0b' : '#10b981')} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <div className="flex items-center gap-3 mt-2 text-xs text-zinc-500">
              <span className="flex items-center gap-1"><span className="inline-block w-2 h-2 rounded-full bg-red-500" />瓶颈(待料堆积)</span>
              <span className="flex items-center gap-1"><span className="inline-block w-2 h-2 rounded-full bg-amber-500" />待料风险</span>
              <span className="flex items-center gap-1"><span className="inline-block w-2 h-2 rounded-full bg-emerald-500" />匹配</span>
            </div>

            {/* 平衡建议 */}
            <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
              {validEqCycles.filter(e => e.isBottleneck).map(e => (
                <div key={e.equipmentId} className="bg-red-50 border border-red-200 rounded p-2">
                  <div className="text-red-700 font-medium">瓶颈:{e.equipmentName} ({e.equivCycle}s)</div>
                  <div className="text-zinc-600 mt-0.5">需提升节拍 → 问AI参谋如何调参</div>
                </div>
              ))}
              {idleEquipments.map(e => (
                <div key={e.equipmentId} className="bg-amber-50 border border-amber-200 rounded p-2">
                  <div className="text-amber-700 font-medium">待料风险:{e.equipmentName} ({e.equivCycle}s)</div>
                  <div className="text-zinc-600 mt-0.5">节拍远低于瓶颈,上游会堆积 → 可适当放慢或转产</div>
                </div>
              ))}
              {validEqCycles.length > 0 && idleEquipments.length === 0 && !validEqCycles.some(e => e.isBottleneck) && (
                <div className="bg-emerald-50 border border-emerald-200 rounded p-2 text-emerald-700">
                  产线平衡良好,各设备节拍匹配
                </div>
              )}
            </div>
            <div className="mt-2 text-[10px] text-zinc-400">
              平衡率 = Σ各设备等效节拍 / (设备数 × 瓶颈节拍)。100%为完全平衡(各设备节拍一致)。等效节拍=单台节拍÷并联台数
            </div>
          </CardContent>
        </Card>
      )}

      {/* 关键指标 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-zinc-500 mb-1">当前节拍</div>
            <div className="text-2xl font-bold text-zinc-900">{latestRecord ? `${latestRecord.cycleTime}s` : '-'}</div>
            {records.length >= 2 && (
              <div className="text-xs mt-1 flex items-center gap-1">
                {records[records.length - 1].cycleTime < records[records.length - 2].cycleTime ? (
                  <span className="text-emerald-600 flex items-center gap-0.5"><TrendingDown className="h-3 w-3" />环比下降</span>
                ) : (
                  <span className="text-amber-600">环比上升</span>
                )}
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-zinc-500 mb-1">最优产线</div>
            <div className="text-2xl font-bold text-emerald-600">{bestChannel?.channelCode || '-'}</div>
            <div className="text-xs text-zinc-500 mt-1">{bestChannel ? `${bestChannel.cycleTime}s` : ''}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-zinc-500 mb-1">差距</div>
            <div className="text-2xl font-bold text-amber-600">
              {bestChannel && latestRecord ? `+${(latestRecord.cycleTime - bestChannel.cycleTime).toFixed(1)}s` : '-'}
            </div>
            <div className="text-xs text-zinc-500 mt-1">距最优</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-zinc-500 mb-1">提升空间</div>
            <div className="text-2xl font-bold text-zinc-900">
              {bestChannel && latestRecord ? `${((1 - bestChannel.cycleTime / latestRecord.cycleTime) * 100).toFixed(1)}%` : '-'}
            </div>
            <div className="text-xs text-zinc-500 mt-1">理论可提升</div>
          </CardContent>
        </Card>
      </div>

      {/* 趋势 + 跨产线对比 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">节拍趋势(近6个月)</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={trendData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} domain={['dataMin - 0.5', 'dataMax + 0.5']} />
                <Tooltip />
                <Line type="monotone" dataKey="节拍" stroke="#059669" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Trophy className="h-4 w-4 text-amber-500" />
              跨产线对比(同型号同设备)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={crossChannel} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                <XAxis type="number" tick={{ fontSize: 11 }} unit="s" />
                <YAxis type="category" dataKey="channelCode" tick={{ fontSize: 11 }} width={50} />
                <Tooltip />
                <Bar dataKey="cycleTime" name="节拍(s)" radius={[0, 4, 4, 0]}>
                  {crossChannel.map((entry, idx) => (
                    <Cell key={idx} fill={entry.channelCode === currentChannel?.code ? '#f59e0b' : idx === 0 ? '#059669' : '#a1a1aa'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <p className="text-xs text-zinc-500 mt-2">
              <span className="inline-block w-2 h-2 bg-emerald-600 rounded-full mr-1" />最优
              <span className="inline-block w-2 h-2 bg-amber-500 rounded-full mx-1 ml-3" />当前产线
            </p>
          </CardContent>
        </Card>
      </div>

      {/* 工艺参数表 */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">
            工艺参数(最新: {latestRecord?.yearMonth || '-'})
            {latestRecord?.problemNote && (
              <Badge variant="outline" className="ml-2 text-amber-600 border-amber-300">
                <AlertCircle className="h-3 w-3 mr-1" />{latestRecord.problemNote}
              </Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {latestRecord ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>参数名</TableHead>
                  <TableHead>当前值</TableHead>
                  <TableHead>单位</TableHead>
                  <TableHead>工艺卡范围</TableHead>
                  <TableHead>历史范围</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {latestRecord.params.map(p => {
                  const allValues = records.map(r => r.params.find(pp => pp.name === p.name)?.value).filter(Boolean)
                  const nums = allValues.map(Number).filter(n => !isNaN(n))
                  const min = nums.length ? Math.min(...nums) : null
                  const max = nums.length ? Math.max(...nums) : null
                  const valNum = Number(p.value)
                  const inRange = p.minValue !== null && p.maxValue !== null && !isNaN(valNum) && valNum >= p.minValue && valNum <= p.maxValue
                  return (
                    <TableRow key={p.name}>
                      <TableCell className="font-medium">{p.name}</TableCell>
                      <TableCell className={cn('font-semibold', inRange ? 'text-emerald-700' : 'text-red-600')}>
                        {p.value}
                        {!inRange && <AlertCircle className="inline h-3 w-3 ml-1" />}
                      </TableCell>
                      <TableCell className="text-zinc-500">{p.unit}</TableCell>
                      <TableCell className="text-zinc-500 text-xs">
                        {p.minValue !== null && p.maxValue !== null ? `${p.minValue} ~ ${p.maxValue}` : '-'}
                      </TableCell>
                      <TableCell className="text-zinc-500 text-xs">
                        {min !== null && max !== null ? `${min} ~ ${max}` : '-'}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          ) : (
            <p className="text-sm text-zinc-400 py-4 text-center">{loading ? '加载中...' : '暂无数据'}</p>
          )}
        </CardContent>
      </Card>

      {latestRecord && (
        <Card className="bg-emerald-50 border-emerald-200">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-emerald-600" />
              <div>
                <div className="text-sm font-medium text-zinc-900">
                  {bestChannel && latestRecord && bestChannel.channelCode !== currentChannel?.code
                    ? `当前产线比最优慢 ${(latestRecord.cycleTime - (bestChannel.cycleTime || 0)).toFixed(1)}s`
                    : '当前产线已是最优'}
                </div>
                <div className="text-xs text-zinc-600">让 AI 参谋基于历史调试经验给出优化建议</div>
              </div>
            </div>
            <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700">
              <Sparkles className="h-3 w-3 mr-1" />问AI参谋
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
