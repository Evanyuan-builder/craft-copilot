'use client'

/**
 * 产线的设备绑定管理。
 *
 * 原来建完产线一台设备都没有，界面上也没有任何入口能补 —— 新线永远显示「0台」。
 * 这一块补两件事：给产线挂设备、把已经挂着的删掉。
 *
 * 🔴 删除做了关联检查：设备底下挂着节拍记录和调试记录，
 * 而调试记录是这套系统的真相源（当前节拍/参数都从它算）。
 * 有记录的设备默认删不掉，要删得先看见会连带删掉多少条，再确认一次。
 */

import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { toast } from 'sonner'
import { Plus, Trash2, AlertTriangle } from 'lucide-react'
import { api } from '@/lib/api'
import type { MetaData } from '@/lib/types'

interface Bound {
  id: string
  equipmentCode: string
  processOrder: number
  segment: string | null
  parallelGroup: string | null
  cycleTime6802: number | null
  equipmentTypeId: string
  equipmentTypeName: string
  cycleRecordCount: number
  debugLogCount: number
}

export function ChannelEquipments({
  channelId, channelCode, meta, onChanged,
}: {
  channelId: string
  channelCode: string
  meta: MetaData | null
  onChanged: () => void
}) {
  const [list, setList] = useState<Bound[] | null>(null)
  const [dialog, setDialog] = useState(false)
  const [form, setForm] = useState({ equipmentTypeId: '', equipmentCode: '', parallelGroup: '', cycleTime: '' })

  const load = useCallback(async () => {
    const r = await fetch(api(`/api/admin/channel-equipments?channelId=${channelId}`)).then(r => r.json())
    setList(Array.isArray(r) ? r : [])
  }, [channelId])

  useEffect(() => { load() }, [load])

  const add = async () => {
    if (!form.equipmentTypeId) { toast.error('请选设备类型'); return }
    const r = await fetch(api('/api/admin/channel-equipments'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channelId,
        equipmentTypeId: form.equipmentTypeId,
        // 留空就按现场规则自动生成：{产线码}-{类型缩写}{序号}
        equipmentCode: form.equipmentCode.trim() || undefined,
        parallelGroup: form.parallelGroup.trim() || null,
        cycleTime6802: form.cycleTime ? Number(form.cycleTime) : null,
      }),
    }).then(r => r.json())
    if (r.error) { toast.error(r.error); return }
    toast.success(`已挂上 ${r.equipmentCode}`)
    setDialog(false)
    setForm({ equipmentTypeId: '', equipmentCode: '', parallelGroup: '', cycleTime: '' })
    load(); onChanged()
  }

  const del = async (e: Bound) => {
    const records = e.cycleRecordCount + e.debugLogCount
    if (records > 0) {
      const ok = confirm(
        `${e.equipmentCode} 底下有 ${e.cycleRecordCount} 条节拍记录、${e.debugLogCount} 条调试记录。\n\n` +
        `删除会把这些记录一起清掉，且不可恢复 —— 调试记录是当前节拍和参数的来源。\n\n确定要删吗？`
      )
      if (!ok) return
    } else if (!confirm(`确认把 ${e.equipmentCode} 从这条产线上摘掉？`)) {
      return
    }
    const r = await fetch(
      api(`/api/admin/channel-equipments?id=${e.id}${records > 0 ? '&force=1' : ''}`),
      { method: 'DELETE' }
    ).then(r => r.json())
    if (r.error) { toast.error(r.error); return }
    toast.success(records > 0 ? `已删除，连带清掉 ${records} 条记录` : '已摘掉')
    load(); onChanged()
  }

  return (
    <div className="rounded-lg border bg-zinc-50/60 p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-zinc-600">
          {channelCode} 挂载的设备
          <span className="ml-1.5 text-zinc-400">{list ? `${list.length} 台` : '加载中…'}</span>
        </span>
        <Dialog open={dialog} onOpenChange={setDialog}>
          <DialogTrigger asChild>
            <Button size="sm" variant="outline" className="h-7 text-xs">
              <Plus className="h-3 w-3 mr-1" />挂设备
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md">
            <DialogHeader><DialogTitle>给 {channelCode} 挂一台设备</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div>
                <Label className="text-xs">设备类型 *</Label>
                <Select value={form.equipmentTypeId} onValueChange={v => setForm(f => ({ ...f, equipmentTypeId: v }))}>
                  <SelectTrigger className="mt-1"><SelectValue placeholder="选设备类型" /></SelectTrigger>
                  <SelectContent>
                    {meta?.equipmentTypes.map(t => (
                      <SelectItem key={t.id} value={t.id}>{t.processOrder}. {t.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">设备编号</Label>
                <Input className="mt-1" value={form.equipmentCode}
                  onChange={e => setForm(f => ({ ...f, equipmentCode: e.target.value }))}
                  placeholder={`留空自动生成，如 ${channelCode}-NG01`} />
                <p className="text-[11px] text-zinc-400 mt-1">
                  缩写按同类型设备在别的产线上的编号推出来，序号接着本产线已有的往下排
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs">并联组</Label>
                  <Input className="mt-1" value={form.parallelGroup}
                    onChange={e => setForm(f => ({ ...f, parallelGroup: e.target.value }))}
                    placeholder="如 内沟磨×2，单台留空" />
                </div>
                <div>
                  <Label className="text-xs">初始节拍 s/台</Label>
                  <Input className="mt-1" type="number" step="0.1" value={form.cycleTime}
                    onChange={e => setForm(f => ({ ...f, cycleTime: e.target.value }))}
                    placeholder="可留空" />
                </div>
              </div>
              <p className="text-[11px] text-zinc-400">
                初始节拍只是个起点，这条线一旦录了调试记录，当前节拍就以记录为准。
              </p>
              <Button onClick={add} className="w-full bg-emerald-600 hover:bg-emerald-700">挂上去</Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {list && list.length === 0 && (
        <div className="flex items-center gap-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          这条产线还没有设备，看板上算不出节拍和瓶颈。点右上角挂设备，或建线时选一条参照产线整套复制。
        </div>
      )}

      {list && list.length > 0 && (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-xs">编号</TableHead>
                <TableHead className="text-xs">设备类型</TableHead>
                <TableHead className="text-xs">段 / 并联</TableHead>
                <TableHead className="text-xs">初始节拍</TableHead>
                <TableHead className="text-xs">历史记录</TableHead>
                <TableHead className="text-xs w-12"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map(e => {
                const records = e.cycleRecordCount + e.debugLogCount
                return (
                  <TableRow key={e.id}>
                    <TableCell className="font-mono text-xs">{e.equipmentCode}</TableCell>
                    <TableCell className="text-xs">{e.processOrder}. {e.equipmentTypeName}</TableCell>
                    <TableCell className="text-xs text-zinc-500">
                      {e.segment || '-'}
                      {e.parallelGroup && (
                        <Badge variant="outline" className="ml-1 text-[10px] py-0 text-emerald-700 border-emerald-200 bg-emerald-50">
                          {e.parallelGroup}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">{e.cycleTime6802 ?? '—'}</TableCell>
                    <TableCell className="text-xs tabular-nums text-zinc-500">
                      {records > 0
                        ? <span title={`节拍 ${e.cycleRecordCount} / 调试 ${e.debugLogCount}`}>{records} 条</span>
                        : <span className="text-zinc-300">无</span>}
                    </TableCell>
                    <TableCell>
                      <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-red-500"
                        onClick={() => del(e)} title={records > 0 ? '有历史记录，删除需二次确认' : '摘掉'}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}
