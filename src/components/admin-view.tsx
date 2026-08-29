'use client'

import * as React from 'react'

import { useState, useEffect, useCallback } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { toast } from 'sonner'
import { Plus, Trash2, Edit2, Cpu, Package, Factory, Save, X, ChevronDown } from 'lucide-react'
import type { MetaData } from '@/lib/types'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'
import { ChannelEquipments } from '@/components/channel-equipments'

export function AdminView() {
  const [meta, setMeta] = useState<MetaData | null>(null)
  const [tab, setTab] = useState('equipment')

  const load = useCallback(() => {
    fetch(api('/api/meta')).then(r => r.json()).then(setMeta)
  }, [])

  useEffect(() => { load() }, [load])

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-4">
      <div className="flex items-center gap-2">
        <h2 className="text-lg font-bold text-zinc-900">系统管理</h2>
        <Badge variant="secondary" className="bg-zinc-100 text-zinc-600">基础数据维护</Badge>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="grid w-full grid-cols-3 max-w-md">
          <TabsTrigger value="equipment" className="gap-1.5"><Cpu className="h-3.5 w-3.5" />设备类型</TabsTrigger>
          <TabsTrigger value="model" className="gap-1.5"><Package className="h-3.5 w-3.5" />型号</TabsTrigger>
          <TabsTrigger value="channel" className="gap-1.5"><Factory className="h-3.5 w-3.5" />产线</TabsTrigger>
        </TabsList>
        <TabsContent value="equipment"><EquipmentTab meta={meta} reload={load} /></TabsContent>
        <TabsContent value="model"><ModelTab meta={meta} reload={load} /></TabsContent>
        <TabsContent value="channel"><ChannelTab meta={meta} reload={load} /></TabsContent>
      </Tabs>
    </div>
  )
}

function EquipmentTab({ meta, reload }: { meta: MetaData | null; reload: () => void }) {
  const [selectedTypeId, setSelectedTypeId] = useState('')
  const [paramDialog, setParamDialog] = useState(false)
  const [editParam, setEditParam] = useState<{ id?: string; name: string; defaultValue: string; unit: string; minValue: string; maxValue: string; remark: string } | null>(null)
  // 新增设备类型
  const [typeDialog, setTypeDialog] = useState(false)
  const [editType, setEditType] = useState<{ name: string; processOrder: string; segment: string } | null>(null)

  // 默认选中第一个设备类型(meta加载后)
  const effectiveTypeId = selectedTypeId || meta?.equipmentTypes[0]?.id || ''
  const selectedType = meta?.equipmentTypes.find(et => et.id === effectiveTypeId)

  const saveType = async () => {
    if (!editType || !editType.name) { toast.error('设备类型名必填'); return }
    const body = {
      name: editType.name,
      processOrder: parseInt(editType.processOrder) || 1,
      segment: editType.segment || '内圈线',
    }
    const r = await fetch(api('/api/admin/equipment-types'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (r.ok) {
      toast.success('设备类型已新增,可在右侧添加参数')
      setTypeDialog(false); setEditType(null); reload()
    } else {
      const e = await r.json().catch(() => ({}))
      toast.error(e.error || '保存失败')
    }
  }

  const deleteType = async (id: string, name: string) => {
    if (!confirm(`确认删除设备类型"${name}"?\n如果该类型已被产线设备使用,将无法删除。`)) return
    const r = await fetch(api(`/api/admin/equipment-types?id=${id}`), { method: 'DELETE' })
    if (r.ok) {
      toast.success('设备类型已删除')
      setSelectedTypeId(''); reload()
    } else {
      const e = await r.json().catch(() => ({}))
      toast.error(e.error || '删除失败,可能该类型已被产线设备使用')
    }
  }

  const saveParam = async () => {
    if (!editParam || !editParam.name) { toast.error('参数名必填'); return }
    const body = {
      name: editParam.name,
      defaultValue: editParam.defaultValue,
      unit: editParam.unit || null,
      valueType: 'number',
      minValue: editParam.minValue ? parseFloat(editParam.minValue) : null,
      maxValue: editParam.maxValue ? parseFloat(editParam.maxValue) : null,
      remark: editParam.remark || null,
    }
    if (editParam.id) {
      await fetch(api('/api/admin/equipment-types/') + effectiveTypeId + '/params', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paramId: editParam.id, ...body }) })
    } else {
      await fetch(api('/api/admin/equipment-types/') + effectiveTypeId + '/params', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    }
    toast.success(editParam.id ? '参数已更新' : '参数已新增')
    setParamDialog(false); setEditParam(null); reload()
  }

  const deleteParam = async (paramId: string) => {
    if (!confirm('确认删除该参数?关联的节拍记录参数值也会受影响')) return
    await fetch(api(`/api/admin/equipment-types/${effectiveTypeId}/params?paramId=${paramId}`), { method: 'DELETE' })
    toast.success('参数已删除'); reload()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2"><Cpu className="h-4 w-4 text-emerald-600" />设备类型与参数</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-xs font-medium text-zinc-500">设备类型({meta?.equipmentTypes.length || 0})</div>
              <Dialog open={typeDialog} onOpenChange={(o) => { setTypeDialog(o); if (!o) setEditType(null) }}>
                <DialogTrigger asChild>
                  <Button size="sm" variant="outline" className="h-6 text-[11px]" onClick={() => setEditType({ name: '', processOrder: '7', segment: '内圈线' })}>
                    <Plus className="h-3 w-3 mr-0.5" />新增
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-md">
                  <DialogHeader><DialogTitle>新增设备类型</DialogTitle></DialogHeader>
                  {editType && (
                    <div className="space-y-3">
                      <div><Label className="text-xs">设备类型名 *</Label><Input className="mt-1" value={editType.name} onChange={e => setEditType({ ...editType, name: e.target.value })} placeholder="如:超精机" /></div>
                      <div className="grid grid-cols-2 gap-2">
                        <div><Label className="text-xs">工序号</Label><Input className="mt-1" value={editType.processOrder} onChange={e => setEditType({ ...editType, processOrder: e.target.value })} type="number" placeholder="如:7" /></div>
                        <div>
                          <Label className="text-xs">段</Label>
                          <Select value={editType.segment} onValueChange={v => setEditType({ ...editType, segment: v })}>
                            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="共用前段">共用前段</SelectItem>
                              <SelectItem value="内圈线">内圈线</SelectItem>
                              <SelectItem value="外圈线">外圈线</SelectItem>
                              <SelectItem value="装配">装配</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div className="text-xs text-zinc-400">创建后可在右侧添加参数</div>
                      <div className="flex justify-end gap-2 pt-2 border-t">
                        <Button variant="outline" size="sm" onClick={() => { setTypeDialog(false); setEditType(null) }}><X className="h-3.5 w-3.5 mr-1" />取消</Button>
                        <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" onClick={saveType}><Save className="h-3.5 w-3.5 mr-1" />创建</Button>
                      </div>
                    </div>
                  )}
                </DialogContent>
              </Dialog>
            </div>
            <ScrollArea className="h-[400px] pr-2">
              <div className="space-y-1">
                {meta?.equipmentTypes.map(et => (
                  <div
                    key={et.id}
                    className={`group relative w-full text-left px-3 py-2 rounded-lg border transition-colors ${effectiveTypeId === et.id ? 'border-emerald-500 bg-emerald-50' : 'border-zinc-200 hover:border-zinc-300'}`}
                  >
                    <button onClick={() => setSelectedTypeId(et.id)} className="w-full text-left">
                      <div className="text-sm font-medium text-zinc-800">{et.processOrder}. {et.name}</div>
                      <div className="text-[10px] text-zinc-400 flex items-center gap-1 mt-0.5">
                        <span>{et.segment}</span><span>·</span><span>{et.paramDefinitions.length}个参数</span>
                      </div>
                    </button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="opacity-0 group-hover:opacity-100 h-5 w-5 p-0 absolute top-1 right-1 text-red-500 hover:text-red-700"
                      onClick={(e) => { e.stopPropagation(); deleteType(et.id, et.name) }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </div>

          <div className="md:col-span-2">
            <div className="flex items-center justify-between mb-2">
              <div className="text-sm font-medium text-zinc-700">{selectedType?.name} 的参数</div>
              <Dialog open={paramDialog} onOpenChange={(o) => { setParamDialog(o); if (!o) setEditParam(null) }}>
                <DialogTrigger asChild>
                  <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 h-8" onClick={() => setEditParam({ name: '', defaultValue: '', unit: '', minValue: '', maxValue: '', remark: '' })}>
                    <Plus className="h-3.5 w-3.5 mr-1" />新增参数
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-md">
                  <DialogHeader><DialogTitle>{editParam?.id ? '编辑参数' : '新增参数'}</DialogTitle></DialogHeader>
                  {editParam && (
                    <div className="space-y-3">
                      <div><Label className="text-xs">参数名 *</Label><Input className="mt-1" value={editParam.name} onChange={e => setEditParam({ ...editParam, name: e.target.value })} placeholder="如:砂轮线速度" /></div>
                      <div className="grid grid-cols-2 gap-2">
                        <div><Label className="text-xs">默认值</Label><Input className="mt-1" value={editParam.defaultValue} onChange={e => setEditParam({ ...editParam, defaultValue: e.target.value })} /></div>
                        <div><Label className="text-xs">单位</Label><Input className="mt-1" value={editParam.unit} onChange={e => setEditParam({ ...editParam, unit: e.target.value })} placeholder="如:m/s" /></div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div><Label className="text-xs">下限</Label><Input className="mt-1" value={editParam.minValue} onChange={e => setEditParam({ ...editParam, minValue: e.target.value })} type="number" /></div>
                        <div><Label className="text-xs">上限</Label><Input className="mt-1" value={editParam.maxValue} onChange={e => setEditParam({ ...editParam, maxValue: e.target.value })} type="number" /></div>
                      </div>
                      <div><Label className="text-xs">备注</Label><Input className="mt-1" value={editParam.remark} onChange={e => setEditParam({ ...editParam, remark: e.target.value })} placeholder="工艺卡说明" /></div>
                      <div className="flex justify-end gap-2 pt-2 border-t">
                        <Button variant="outline" size="sm" onClick={() => { setParamDialog(false); setEditParam(null) }}><X className="h-3.5 w-3.5 mr-1" />取消</Button>
                        <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" onClick={saveParam}><Save className="h-3.5 w-3.5 mr-1" />保存</Button>
                      </div>
                    </div>
                  )}
                </DialogContent>
              </Dialog>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">参数名</TableHead>
                  <TableHead className="text-xs">默认值</TableHead>
                  <TableHead className="text-xs">单位</TableHead>
                  <TableHead className="text-xs">范围</TableHead>
                  <TableHead className="text-xs w-20">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {selectedType?.paramDefinitions.map(pd => (
                  <TableRow key={pd.id}>
                    <TableCell className="font-medium text-sm">{pd.name}</TableCell>
                    <TableCell className="text-sm">{pd.defaultValue}</TableCell>
                    <TableCell className="text-sm text-zinc-500">{pd.unit}</TableCell>
                    <TableCell className="text-xs text-zinc-500">
                      {pd.minValue !== null && pd.maxValue !== null ? `${pd.minValue} ~ ${pd.maxValue}` : '-'}
                      {pd.remark && <div className="text-[10px] text-zinc-400 mt-0.5">{pd.remark}</div>}
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => { setEditParam({ id: pd.id, name: pd.name, defaultValue: pd.defaultValue, unit: pd.unit || '', minValue: pd.minValue?.toString() || '', maxValue: pd.maxValue?.toString() || '', remark: pd.remark || '' }); setParamDialog(true) }}>
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-red-500 hover:text-red-700" onClick={() => deleteParam(pd.id)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function ModelTab({ meta, reload }: { meta: MetaData | null; reload: () => void }) {
  const [dialog, setDialog] = useState(false)
  const [edit, setEdit] = useState<{ id?: string; code: string; name: string; size: string; cycleFactor: string } | null>(null)

  const save = async () => {
    if (!edit || !edit.code) { toast.error('型号必填'); return }
    const body = { code: edit.code, name: edit.name, size: edit.size, cycleFactor: parseFloat(edit.cycleFactor) || 1.0 }
    if (edit.id) {
      await fetch(api('/api/admin/models'), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: edit.id, ...body }) })
    } else {
      await fetch(api('/api/admin/models'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    }
    toast.success(edit.id ? '已更新' : '已新增'); setDialog(false); setEdit(null); reload()
  }

  const del = async (id: string) => {
    if (!confirm('确认删除该型号?')) return
    await fetch(api(`/api/admin/models?id=${id}`), { method: 'DELETE' }); toast.success('已删除'); reload()
  }

  return (
    <Card>
      <CardHeader><CardTitle className="text-base flex items-center gap-2"><Package className="h-4 w-4 text-emerald-600" />产品型号</CardTitle></CardHeader>
      <CardContent>
        <div className="flex justify-end mb-3">
          <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 h-8" onClick={() => { setEdit({ code: '', name: '', size: '', cycleFactor: '1.0' }); setDialog(true) }}><Plus className="h-3.5 w-3.5 mr-1" />新增型号</Button>
        </div>
        <Table>
          <TableHeader><TableRow><TableHead className="text-xs">型号</TableHead><TableHead className="text-xs">名称</TableHead><TableHead className="text-xs">尺寸</TableHead><TableHead className="text-xs">节拍系数(备注)</TableHead><TableHead className="text-xs w-20">操作</TableHead></TableRow></TableHeader>
          <TableBody>
            {meta?.models.map(m => (
              <TableRow key={m.id}>
                <TableCell className="font-mono font-medium text-sm">{m.code}</TableCell>
                <TableCell className="text-sm">{m.name || '-'}</TableCell>
                <TableCell className="text-xs text-zinc-500">{m.size || '-'}</TableCell>
                <TableCell className="text-sm">{m.cycleFactor}x</TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => { setEdit({ id: m.id, code: m.code, name: m.name || '', size: m.size || '', cycleFactor: m.cycleFactor.toString() }); setDialog(true) }}><Edit2 className="h-3.5 w-3.5" /></Button>
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-red-500" onClick={() => del(m.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Dialog open={dialog} onOpenChange={(o) => { setDialog(o); if (!o) setEdit(null) }}>
          <DialogContent className="max-w-md">
            <DialogHeader><DialogTitle>{edit?.id ? '编辑型号' : '新增型号'}</DialogTitle></DialogHeader>
            {edit && (
              <div className="space-y-3">
                <div><Label className="text-xs">型号 *</Label><Input className="mt-1" value={edit.code} onChange={e => setEdit({ ...edit, code: e.target.value })} placeholder="如:6802" /></div>
                <div><Label className="text-xs">名称</Label><Input className="mt-1" value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} /></div>
                <div><Label className="text-xs">尺寸</Label><Input className="mt-1" value={edit.size} onChange={e => setEdit({ ...edit, size: e.target.value })} placeholder="如:内径15×外径24×宽5mm" /></div>
                <div><Label className="text-xs">节拍系数(仅备注,不参与计算)</Label><Input className="mt-1" value={edit.cycleFactor} onChange={e => setEdit({ ...edit, cycleFactor: e.target.value })} type="number" step="0.1" /></div>
                <div className="flex justify-end gap-2 pt-2 border-t"><Button variant="outline" size="sm" onClick={() => { setDialog(false); setEdit(null) }}>取消</Button><Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" onClick={save}>保存</Button></div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  )
}

function ChannelTab({ meta, reload }: { meta: MetaData | null; reload: () => void }) {
  const [dialog, setDialog] = useState(false)
  const [edit, setEdit] = useState<{ id?: string; code: string; name: string; positioning: string; modelIds: string[] } | null>(null)
  // 建新线时照哪条线的结构复制（同一个厂产线结构基本一样，比一台台填快得多）
  const [templateId, setTemplateId] = useState('')
  // 哪几行展开着设备清单
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const toggleRow = (id: string) =>
    setExpanded(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n })

  const save = async () => {
    if (!edit || !edit.code) { toast.error('产线编号必填'); return }
    const body = { code: edit.code, name: edit.name, positioning: edit.positioning, modelIds: edit.modelIds }
    if (edit.id) {
      await fetch(api('/api/admin/channels'), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: edit.id, code: edit.code, name: edit.name, positioning: edit.positioning }) })
      toast.success('已更新')
    } else {
      const r = await fetch(api('/api/admin/channels'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, templateChannelId: templateId || undefined }),
      }).then(r => r.json())
      if (r.error) { toast.error(r.error); return }
      toast.success(r.equipmentCount
        ? `已新增，并照模板挂了 ${r.equipmentCount} 台设备`
        : '已新增（还没有设备，展开这一行去挂）')
    }
    setDialog(false); setEdit(null); setTemplateId(''); reload()
  }

  const del = async (id: string, code: string) => {
    // 先不带 force 探一次，让后端把影响面报出来再决定
    const probe = await fetch(api(`/api/admin/channels?id=${id}`), { method: 'DELETE' }).then(r => r.json())
    if (probe.success) { toast.success('已删除'); reload(); return }
    if (!probe.needForce) { toast.error(probe.error || '删除失败'); return }
    const ok = confirm(
      `${code} 下有 ${probe.equipmentCount} 台设备、${probe.cycleRecordCount} 条节拍记录、` +
      `${probe.debugLogCount} 条调试记录。\n\n全部会被一起删掉且不可恢复。确定吗？`
    )
    if (!ok) return
    const r = await fetch(api(`/api/admin/channels?id=${id}&force=1`), { method: 'DELETE' }).then(r => r.json())
    if (r.error) { toast.error(r.error); return }
    toast.success('已删除'); reload()
  }

  const toggleModel = (mid: string) => {
    if (!edit) return
    setEdit({ ...edit, modelIds: edit.modelIds.includes(mid) ? edit.modelIds.filter(x => x !== mid) : [...edit.modelIds, mid] })
  }

  return (
    <Card>
      <CardHeader><CardTitle className="text-base flex items-center gap-2"><Factory className="h-4 w-4 text-emerald-600" />产线</CardTitle></CardHeader>
      <CardContent>
        <div className="flex justify-end mb-3">
          <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 h-8" onClick={() => { setEdit({ code: '', name: '', positioning: '', modelIds: [] }); setDialog(true) }}><Plus className="h-3.5 w-3.5 mr-1" />新增产线</Button>
        </div>
        <Table>
          <TableHeader><TableRow><TableHead className="text-xs">编号</TableHead><TableHead className="text-xs">定位</TableHead><TableHead className="text-xs">设备数</TableHead><TableHead className="text-xs">可生产型号</TableHead><TableHead className="text-xs w-20">操作</TableHead></TableRow></TableHeader>
          <TableBody>
            {meta?.channels.map(c => (
              <React.Fragment key={c.id}>
              <TableRow>
                <TableCell className="font-mono font-medium text-sm">{c.code}</TableCell>
                <TableCell className="text-sm">{c.positioning || c.name || '-'}</TableCell>
                <TableCell className="text-sm">
                  {/* 点设备数展开管理这条线的设备。0 台标红 —— 那种线看板上什么都算不出来 */}
                  <button
                    onClick={() => toggleRow(c.id)}
                    className={cn('inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-zinc-100',
                      c.equipments.length === 0 && 'text-red-600')}
                  >
                    {c.equipments.length}台
                    <ChevronDown className={cn('h-3 w-3 transition-transform', expanded.has(c.id) && 'rotate-180')} />
                  </button>
                </TableCell>
                <TableCell className="text-xs"><div className="flex flex-wrap gap-1">{c.models.map(m => <Badge key={m.id} variant="secondary" className="text-[10px]">{m.code}</Badge>)}</div></TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => { setEdit({ id: c.id, code: c.code, name: c.name || '', positioning: c.positioning || '', modelIds: c.models.map(m => m.id) }); setDialog(true) }}><Edit2 className="h-3.5 w-3.5" /></Button>
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-red-500" onClick={() => del(c.id, c.code)}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                </TableCell>
              </TableRow>
              {expanded.has(c.id) && (
                <TableRow>
                  <TableCell colSpan={5} className="p-2 bg-white">
                    <ChannelEquipments
                      channelId={c.id}
                      channelCode={c.code}
                      meta={meta}
                      onChanged={reload}
                    />
                  </TableCell>
                </TableRow>
              )}
              </React.Fragment>
            ))}
          </TableBody>
        </Table>
        <Dialog open={dialog} onOpenChange={(o) => { setDialog(o); if (!o) setEdit(null) }}>
          <DialogContent className="max-w-md">
            <DialogHeader><DialogTitle>{edit?.id ? '编辑产线' : '新增产线'}</DialogTitle></DialogHeader>
            {edit && (
              <div className="space-y-3">
                <div><Label className="text-xs">产线编号 *</Label><Input className="mt-1" value={edit.code} onChange={e => setEdit({ ...edit, code: e.target.value })} placeholder="如:CH01" disabled={!!edit.id} /></div>
                <div><Label className="text-xs">定位/名称</Label><Input className="mt-1" value={edit.positioning} onChange={e => setEdit({ ...edit, positioning: e.target.value })} placeholder="如:基准线(演示主线)" /></div>
                {!edit.id && (
                  <div>
                    <Label className="text-xs">可生产型号</Label>
                    <div className="flex flex-wrap gap-2 mt-2">
                      {meta?.models.map(m => (
                        <label key={m.id} className="flex items-center gap-1.5 text-sm cursor-pointer border rounded px-2 py-1 hover:bg-zinc-50">
                          <input type="checkbox" checked={edit.modelIds.includes(m.id)} onChange={() => toggleModel(m.id)} className="rounded" />
                          <span>{m.code}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-2 border-t"><Button variant="outline" size="sm" onClick={() => { setDialog(false); setEdit(null) }}>取消</Button><Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" onClick={save}>保存</Button></div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  )
}
