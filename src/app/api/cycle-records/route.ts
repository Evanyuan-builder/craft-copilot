import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

// GET /api/cycle-records?channelId=&modelId=&equipmentId=
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const channelId = searchParams.get('channelId')
  const modelId = searchParams.get('modelId')
  const equipmentId = searchParams.get('equipmentId')

  if (!channelId || !modelId || !equipmentId) {
    return NextResponse.json({ error: '缺少参数' }, { status: 400 })
  }

  const records = await db.cycleRecord.findMany({
    where: { channelId, modelId, equipmentId },
    orderBy: { yearMonth: 'asc' },
    include: { paramValues: { include: { paramDef: true } } },
  })

  return NextResponse.json({
    records: records.map(r => ({
      id: r.id,
      yearMonth: r.yearMonth,
      cycleTime: r.cycleTime,
      problemNote: r.problemNote,
      recorder: r.recorder,
      params: r.paramValues.map(pv => ({
        name: pv.paramDef.name,
        value: pv.value,
        unit: pv.paramDef.unit,
        valueType: pv.paramDef.valueType,
        minValue: pv.paramDef.minValue,
        maxValue: pv.paramDef.maxValue,
      })),
    })),
  })
}
