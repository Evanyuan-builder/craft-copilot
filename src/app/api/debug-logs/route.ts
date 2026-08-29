import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

// GET /api/debug-logs?channelId=&equipmentId=&modelId=
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const channelId = searchParams.get('channelId')
  const equipmentId = searchParams.get('equipmentId')
  const modelId = searchParams.get('modelId')

  const where: Record<string, unknown> = {}
  if (channelId && channelId !== '__all__') where.channelId = channelId
  if (equipmentId && equipmentId !== '__all__') where.equipmentId = equipmentId
  if (modelId && modelId !== '__all__') where.modelId = modelId

  const logs = await db.debugLog.findMany({
    where,
    orderBy: { debuggedAt: 'desc' },
    include: {
      channel: true,
      equipment: { include: { equipmentType: true } },
      model: true,
    },
    take: 100,
  })

  return NextResponse.json({
    logs: logs.map(l => ({
      id: l.id,
      recordNo: l.recordNo,
      channelId: l.channelId,
      channelCode: l.channel.code,
      channelName: l.channel.name,
      equipmentId: l.equipmentId,
      equipmentCode: l.equipment.equipmentCode,
      equipmentTypeName: l.equipment.equipmentType.name,
      processOrder: l.equipment.processOrder,
      modelCode: l.model?.code,
      paramChange: l.paramChange,
      cycleTimeChange: l.cycleTimeChange,
      qualityResult: l.qualityResult,
      problemText: l.problemText,
      solution: l.solution,
      status: l.status,
      beforeParams: l.beforeParams ? JSON.parse(l.beforeParams) : {},
      afterParams: l.afterParams ? JSON.parse(l.afterParams) : {},
      beforeCycleTime: l.beforeCycleTime,
      afterCycleTime: l.afterCycleTime,
      result: l.result,
      debugger: l.debugger,
      debuggedAt: l.debuggedAt,
      note: l.note,
    })),
  })
}

// POST /api/debug-logs - 创建调试记录
export async function POST(req: NextRequest) {
  const body = await req.json()
  const {
    channelId, equipmentId, modelId, recordNo,
    paramChange, cycleTimeChange, qualityResult, problemText, solution, status,
    beforeParams, afterParams, beforeCycleTime, afterCycleTime,
    debugger: debuggerName, note,
  } = body

  if (!channelId || !equipmentId || !paramChange || !solution) {
    return NextResponse.json({ error: '缺少必填字段' }, { status: 400 })
  }

  const result = status?.includes('失败') ? 'fail'
    : (status?.includes('警示') || status?.includes('结论') || status?.includes('维持')) ? 'partial'
    : 'success'

  const log = await db.debugLog.create({
    data: {
      recordNo: recordNo || `R${Date.now().toString().slice(-6)}`,
      channelId, equipmentId, modelId: modelId || null,
      paramChange, cycleTimeChange: cycleTimeChange || '',
      qualityResult: qualityResult || '', problemText: problemText || '',
      solution, status: status || '成功',
      beforeParams: JSON.stringify(beforeParams || {}),
      afterParams: JSON.stringify(afterParams || {}),
      beforeCycleTime: beforeCycleTime || null,
      afterCycleTime: afterCycleTime || null,
      result,
      debugger: debuggerName || '工程师', note: note || null,
      debuggedAt: new Date(),
    },
  })

  // === 数据一致性:调试录入驱动看板数据 ===
  // 如果有调后节拍,同步更新当月 CycleRecord(让看板反映最新调试结果)
  if (afterCycleTime && modelId) {
    const now = new Date()
    const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

    // upsert 当月节拍记录
    const existing = await db.cycleRecord.findFirst({
      where: { channelId, equipmentId, modelId, yearMonth },
    })

    let cycleRecordId: string
    if (existing) {
      // 更新节拍
      await db.cycleRecord.update({
        where: { id: existing.id },
        data: { cycleTime: afterCycleTime, recorder: debuggerName || '工程师' },
      })
      cycleRecordId = existing.id
      // 删旧参数值,重建
      await db.cycleParamValue.deleteMany({ where: { cycleRecordId } })
    } else {
      // 新建当月节拍记录
      const cr = await db.cycleRecord.create({
        data: {
          channelId, equipmentId, modelId, yearMonth,
          cycleTime: afterCycleTime, recorder: debuggerName || '工程师',
        },
      })
      cycleRecordId = cr.id
    }

    // 写入调后参数值(如果 afterParams 有结构化数据)
    if (afterParams && typeof afterParams === 'object') {
      const equipment = await db.channelEquipment.findUnique({
        where: { id: equipmentId },
        include: { equipmentType: { include: { paramDefinitions: true } } },
      })
      if (equipment) {
        for (const [paramName, paramValue] of Object.entries(afterParams as Record<string, string>)) {
          const pd = equipment.equipmentType.paramDefinitions.find(p => p.name === paramName)
          if (pd) {
            await db.cycleParamValue.create({
              data: { cycleRecordId, paramDefId: pd.id, value: String(paramValue) },
            })
          }
        }
      }
    }
  }

  return NextResponse.json({ id: log.id, success: true })
}
