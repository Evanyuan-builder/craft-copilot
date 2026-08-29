'use client'

import { useState, useEffect, useCallback } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { toast } from 'sonner'
import { Plus, Wrench, TrendingDown, AlertTriangle, CheckCircle2, XCircle, Clock, User } from 'lucide-react'
import type { MetaData, DebugLogInfo } from '@/lib/types'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: typeof CheckCircle2 }> = {
  success: { label: '成功', color: 'text-emerald-600 bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  partial: { label: '部分成功', color: 'text-amber-600 bg-amber-50 border-amber-200', icon: AlertTriangle },
  fail: { label: '失败', color: 'text-red-600 bg-red-50 border-red-200', icon: XCircle },
}

export function DebugView({ meta: metaProp }: { meta?: MetaData | null }) {
  const [meta, setMeta] = useState<MetaData | null>(metaProp || null)

  // 接收全局 meta
  useEffect(() => {
    if (metaProp) setMeta(metaProp)
  }, [metaProp])
  const [logs, setLogs] = useState<DebugLogInfo[]>([])
  const [filterChannel, setFilterChannel] = useState('__all__')
  const [filterEquipment, setFilterEquipment] = useState('__all__')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [loading, setLoading] = useState(false)

  const [form, setForm] = useState({
    channelId: '', equipmentId: '', modelId: '',
    qualityResult: '', problemText: '', solution: '', status: '成功',
    debugger: '王师傅', note: '',
  })
  // 参数编辑:当前值(从DB加载)+ 新值(调试员填)
  const [currentParams, setCurrentParams] = useState<Record<string, string>>({})
  const [paramEdits, setParamEdits] = useState<Record<string, string>>({})
  // 节拍:当前值(自动填充)+ 调后值(数值输入)
  const [beforeCycleTime, setBeforeCycleTime] = useState<string>('')
  const [afterCycleTime, setAfterCycleTime] = useState<string>('')

  // meta 加载后初始化 form 默认值
  useEffect(() => {
    if (meta && meta.channels[0] && !form.channelId) {
      const ch = meta.channels[0]
      setForm(f => ({
        ...f,
        channelId: ch.id,
        equipmentId: ch.equipments[0]?.id || '',
        modelId: ch.models[0]?.id || '',
      }))
    }
  }, [meta])

  useEffect(() => {
    if (!meta) return
    const ch = meta.channels.find(c => c.id === form.channelId)
    if (ch && ch.equipments[0] && !ch.equipments.find(e => e.id === form.equipmentId)) {
      setForm(f => ({ ...f, equipmentId: ch.equipments[0].id, modelId: ch.models[0]?.id || '' }))
    }
  }, [form.channelId, meta])

  // 兜底:form 为空时用 meta 第一个,确保参数列表始终能渲染
  const effectiveChannelId = form.channelId || meta?.channels[0]?.id || ''
  const effectiveEquipmentId = form.equipmentId || meta?.channels.find(c => c.id === effectiveChannelId)?.equipments[0]?.id || ''
  const effectiveModelId = form.modelId || meta?.channels.find(c => c.id === effectiveChannelId)?.models[0]?.id || ''
  const selectedEquipmentForParams = meta?.channels.find(c => c.id === effectiveChannelId)?.equipments.find(e => e.id === effectiveEquipmentId)
  const effectiveParamDefs = selectedEquipmentForParams?.equipmentType.paramDefinitions || []

  // 选产线/设备/型号后,加载当前参数值和当前节拍
  const loadCurrent = useCallback(async () => {
    if (!effectiveChannelId || !effectiveEquipmentId || !effectiveModelId) {
      setCurrentParams({}); setParamEdits({}); setBeforeCycleTime(''); setAfterCycleTime('')
      return
    }
    try {
      const r = await fetch(api(`/api/cycle-records?channelId=${effectiveChannelId}&modelId=${effectiveModelId}&equipmentId=${effectiveEquipmentId}`)).then(r => r.json())
      const latest = (r.records || []).slice(-1)[0]
      if (latest) {
        const paramsMap: Record<string, string> = {}
        latest.params.forEach(p => { paramsMap[p.name] = p.value })
        setCurrentParams(paramsMap)
        setBeforeCycleTime(String(latest.cycleTime))
      } else {
        setCurrentParams({}); setBeforeCycleTime('')
      }
      setParamEdits({}) // 重置编辑
      setAfterCycleTime('')
    } catch {
      // ignore
    }
  }, [effectiveChannelId, effectiveEquipmentId, effectiveModelId])

  useEffect(() => { loadCurrent() }, [loadCurrent])

  const loadLogs = useCallback(async () => {
    const params = new URLSearchParams()
    if (filterChannel && filterChannel !== '__all__') params.set('channelId', filterChannel)
    if (filterEquipment && filterEquipment !== '__all__') params.set('equipmentId', filterEquipment)
    const r = await fetch(api(`/api/debug-logs?${params}`)).then(r => r.json())
    setLogs(r.logs || [])
  }, [filterChannel, filterEquipment])

  useEffect(() => { loadLogs() }, [loadLogs])

  const handleSubmit = async () => {
    if (!effectiveChannelId || !effectiveEquipmentId || !effectiveModelId) {
      toast.error('请选择产线、设备和型号')
      return
    }
    if (!form.solution) {
      toast.error('请填写解决方法')
      return
    }
    setLoading(true)
    try {
      // 构造结构化 afterParams(只含有改动的参数)
      const afterParams: Record<string, string> = {}
      const beforeParams: Record<string, string> = {}
      const changes: string[] = []
      const paramDefs = effectiveParamDefs
      for (const pd of paramDefs) {
        const oldVal = currentParams[pd.name] || pd.defaultValue
        const newVal = paramEdits[pd.name]
        if (newVal && newVal !== oldVal) {
          beforeParams[pd.name] = oldVal
          afterParams[pd.name] = newVal
          changes.push(`${pd.name} ${oldVal}→${newVal}${pd.unit || ''}`)
        }
      }
      const paramChange = changes.length > 0 ? changes.join('; ') : '未改参数'
      const beforeNum = beforeCycleTime ? parseFloat(beforeCycleTime) : null
      const afterNum = afterCycleTime ? parseFloat(afterCycleTime) : null
      const cycleTimeChange = (beforeNum && afterNum) ? `${beforeNum}→${afterNum} s/台` : (afterNum ? `→${afterNum} s/台` : '')

      const r = await fetch(api('/api/debug-logs'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          channelId: effectiveChannelId,
          equipmentId: effectiveEquipmentId,
          modelId: effectiveModelId,
          paramChange,
          cycleTimeChange,
          beforeParams,
          afterParams,
          beforeCycleTime: beforeNum,
          afterCycleTime: afterNum,
        }),
      })
      if (r.ok) {
        toast.success('调试记录已入库,看板数据已同步更新')
        setDialogOpen(false)
        setForm(f => ({ ...f, qualityResult: '', problemText: '', solution: '', note: '' }))
        setParamEdits({}); setAfterCycleTime('')
        loadLogs()
      } else {
        toast.error('保存失败')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-7xl mx-auto">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Wrench className="h-5 w-5 text-emerald-600" />
          <h2 className="text-lg font-semibold">调试记录(经验库)</h2>
          <Badge variant="secondary" className="bg-emerald-50 text-emerald-700">{logs.length} 条</Badge>
        </div>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700">
              <Plus className="h-4 w-4 mr-1" />录入调试记录
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>录入调试记录</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label className="text-xs">产线</Label>
                  <Select value={effectiveChannelId} onValueChange={v => setForm(f => ({ ...f, channelId: v }))}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {meta?.channels.map(c => <SelectItem key={c.id} value={c.id}>{c.code}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">设备</Label>
                  <Select value={effectiveEquipmentId} onValueChange={v => setForm(f => ({ ...f, equipmentId: v }))}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {meta?.channels.find(c => c.id === effectiveChannelId)?.equipments.map(e => (
                        <SelectItem key={e.id} value={e.id}>{e.equipmentType.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">型号</Label>
                  <Select value={effectiveModelId} onValueChange={v => setForm(f => ({ ...f, modelId: v }))}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {meta?.channels.find(c => c.id === effectiveChannelId)?.models.map(m => (
                        <SelectItem key={m.id} value={m.id}>{m.code}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* 参数改动:从DB加载参数列表,只填新数值 */}
              <div className="border rounded-lg p-3 bg-zinc-50">
                <div className="text-xs font-medium text-zinc-600 mb-2 flex items-center justify-between">
                  <span>参数调整(选产线/设备/型号后自动加载)</span>
                  <span className="text-zinc-400 text-[10px]">只填需修改的参数,旧值自动取当前</span>
                </div>
                {(() => {
                  if (effectiveParamDefs.length === 0) {
                    return <div className="text-xs text-zinc-400 py-2 text-center">加载中...</div>
                  }
                  return (
                    <div className="space-y-1.5">
                      {effectiveParamDefs.map(pd => {
                        const oldVal = currentParams[pd.name] || pd.defaultValue
                        const newVal = paramEdits[pd.name] || ''
                        const changed = newVal && newVal !== oldVal
                        const outOfRange = pd.minValue !== null && pd.maxValue !== null && newVal && (parseFloat(newVal) < pd.minValue || parseFloat(newVal) > pd.maxValue)
                        return (
                          <div key={pd.id} className="grid grid-cols-12 items-center gap-2 text-xs">
                            <div className="col-span-4 font-medium text-zinc-700 flex items-center gap-1">
                              {pd.name}
                              {pd.unit && <span className="text-zinc-400 text-[10px]">({pd.unit})</span>}
                            </div>
                            <Input
                              className="col-span-3 h-7 bg-white text-zinc-500"
                              value={oldVal}
                              disabled
                            />
                            <span className="col-span-1 text-center text-zinc-400">→</span>
                            <Input
                              className={`col-span-3 h-7 ${changed ? (outOfRange ? 'border-red-500 text-red-600' : 'border-emerald-500 text-emerald-700') : ''}`}
                              value={newVal}
                              onChange={e => setParamEdits(prev => ({ ...prev, [pd.name]: e.target.value }))}
                              type="number"
                              step="any"
                              placeholder="新值"
                            />
                            <div className="col-span-1 text-[9px] text-zinc-400">
                              {pd.minValue !== null && pd.maxValue !== null ? `${pd.minValue}~${pd.maxValue}` : ''}
                            </div>
                            {changed && (
                              <div className="col-span-12 -mt-1 ml-4">
                                {outOfRange
                                  ? <span className="text-[10px] text-red-500">⚠ 超出工艺卡范围({pd.minValue}~{pd.maxValue})</span>
                                  : <span className="text-[10px] text-emerald-600">✓ 将更新</span>
                                }
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )
                })()}
              </div>

              {/* 调后节拍:数值输入 */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs">调前节拍(自动填充)</Label>
                  <div className="mt-1 flex items-center gap-1">
                    <Input value={beforeCycleTime} onChange={e => setBeforeCycleTime(e.target.value)} type="number" step="0.1" placeholder="自动" className="bg-zinc-50" />
                    <span className="text-xs text-zinc-400 flex-shrink-0">s/台</span>
                  </div>
                </div>
                <div>
                  <Label className="text-xs">调后节拍 *</Label>
                  <div className="mt-1 flex items-center gap-1">
                    <Input value={afterCycleTime} onChange={e => setAfterCycleTime(e.target.value)} type="number" step="0.1" placeholder="如:10.4" className="border-emerald-300" />
                    <span className="text-xs text-zinc-400 flex-shrink-0">s/台</span>
                  </div>
                </div>
              </div>

              <div>
                <Label className="text-xs">质量结果</Label>
                <Input className="mt-1" value={form.qualityResult} onChange={e => setForm(f => ({ ...f, qualityResult: e.target.value }))} placeholder="如:椭圆度1.2μm合格,无烧伤" />
              </div>

              <div>
                <Label className="text-xs">遇到的问题</Label>
                <Textarea className="mt-1" rows={2} value={form.problemText} onChange={e => setForm(f => ({ ...f, problemText: e.target.value }))} placeholder="调参过程中遇到的问题,无则填'无'" />
              </div>

              <div>
                <Label className="text-xs">怎么解决的 *</Label>
                <Textarea className="mt-1" rows={3} value={form.solution} onChange={e => setForm(f => ({ ...f, solution: e.target.value }))} placeholder="描述解决方法,后续可被AI检索" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs">状态</Label>
                  <Select value={form.status} onValueChange={v => setForm(f => ({ ...f, status: v }))}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="成功">成功</SelectItem>
                      <SelectItem value="成功(带警示)">成功(带警示)</SelectItem>
                      <SelectItem value="失败">失败</SelectItem>
                      <SelectItem value="成功(结论:维持现状)">成功(结论:维持现状)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">调试人</Label>
                  <Input className="mt-1" value={form.debugger} onChange={e => setForm(f => ({ ...f, debugger: e.target.value }))} />
                </div>
              </div>

              <div>
                <Label className="text-xs">备注</Label>
                <Input className="mt-1" value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} placeholder="可选,关键经验提示" />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button variant="outline" onClick={() => setDialogOpen(false)}>取消</Button>
                <Button onClick={handleSubmit} disabled={loading} className="bg-emerald-600 hover:bg-emerald-700">
                  {loading ? '保存中...' : '入库'}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* 筛选 */}
      <Card>
        <CardContent className="p-3 flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[160px]">
            <Label className="text-xs">筛选产线</Label>
            <Select value={filterChannel} onValueChange={setFilterChannel}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="全部产线" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">全部产线</SelectItem>
                {meta?.channels.map(c => <SelectItem key={c.id} value={c.id}>{c.code} · {c.positioning}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="flex-1 min-w-[160px]">
            <Label className="text-xs">筛选设备</Label>
            <Select value={filterEquipment} onValueChange={setFilterEquipment}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="全部设备" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">全部设备</SelectItem>
                {meta?.channels.find(c => c.id === filterChannel)?.equipments.map(e => (
                  <SelectItem key={e.id} value={e.id}>{e.equipmentType.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* 列表 */}
      <ScrollArea className="h-[600px]">
        <div className="space-y-3 pr-2">
          {logs.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center text-sm text-zinc-400">
                暂无调试记录,点击右上角"录入调试记录"添加
              </CardContent>
            </Card>
          ) : logs.map(log => {
            const sc = STATUS_CONFIG[log.result] || STATUS_CONFIG.success
            const Icon = sc.icon
            return (
              <Card key={log.id} className="overflow-hidden">
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="outline" className="font-mono text-emerald-700">{log.recordNo}</Badge>
                      <Badge variant="outline" className="font-mono">{log.channelCode}</Badge>
                      <span className="text-sm font-medium">{log.equipmentTypeName}</span>
                      {log.modelCode && <Badge variant="secondary">{log.modelCode}</Badge>}
                      <Badge className={sc.color} variant="outline"><Icon className="h-3 w-3 mr-1" />{log.status}</Badge>
                    </div>
                    <div className="text-xs text-zinc-400 flex-shrink-0 flex items-center gap-2">
                      <span className="flex items-center gap-0.5"><Clock className="h-3 w-3" />{new Date(log.debuggedAt).toLocaleDateString('zh-CN')}</span>
                      <span className="flex items-center gap-0.5"><User className="h-3 w-3" />{log.debugger}</span>
                    </div>
                  </div>

                  {/* 参数改动 + 节拍变化 */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mb-3">
                    <div className="bg-zinc-50 rounded p-2 text-xs">
                      <span className="text-zinc-500">参数改动: </span>
                      <span className="text-zinc-700 font-medium">{log.paramChange}</span>
                    </div>
                    <div className="bg-zinc-50 rounded p-2 text-xs flex items-center gap-1">
                      <span className="text-zinc-500">节拍变化: </span>
                      <span className="text-zinc-700 font-medium">{log.cycleTimeChange}</span>
                      {log.beforeCycleTime && log.afterCycleTime && log.beforeCycleTime > log.afterCycleTime && (
                        <Badge variant="secondary" className="bg-emerald-50 text-emerald-700 ml-1">
                          ↓ {((1 - log.afterCycleTime / log.beforeCycleTime) * 100).toFixed(1)}%
                        </Badge>
                      )}
                      {log.beforeCycleTime && log.afterCycleTime && log.beforeCycleTime < log.afterCycleTime && (
                        <Badge variant="secondary" className="bg-amber-50 text-amber-700 ml-1">
                          ↑ 保质量降速
                        </Badge>
                      )}
                    </div>
                  </div>

                  {/* 质量结果 */}
                  {log.qualityResult && (
                    <div className="text-xs mb-2 flex items-start gap-2">
                      <span className="text-zinc-500 flex-shrink-0">质量结果:</span>
                      <span className="text-zinc-700">{log.qualityResult}</span>
                    </div>
                  )}

                  {/* 问题 */}
                  {log.problemText && log.problemText !== '无' && log.problemText !== '—' && (
                    <div className="text-xs mb-2 flex items-start gap-2 bg-amber-50/50 rounded p-2">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-500 flex-shrink-0 mt-0.5" />
                      <div>
                        <span className="text-amber-700 font-medium">遇到问题: </span>
                        <span className="text-zinc-700">{log.problemText}</span>
                      </div>
                    </div>
                  )}

                  {/* 解决 */}
                  <div className="text-sm text-zinc-700 bg-emerald-50/50 rounded p-2 border-l-2 border-emerald-200">
                    {log.solution}
                  </div>
                  {log.note && <div className="text-xs text-zinc-400 mt-2">备注: {log.note}</div>}
                </CardContent>
              </Card>
            )
          })}
        </div>
      </ScrollArea>
    </div>
  )
}
