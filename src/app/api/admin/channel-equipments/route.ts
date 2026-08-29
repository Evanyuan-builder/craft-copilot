import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { inferShortCode, fallbackShortCode, buildEquipmentCode } from '@/lib/equipment-code'

// GET /api/admin/channel-equipments?channelId=  产线挂了哪些设备
export async function GET(req: NextRequest) {
  const channelId = new URL(req.url).searchParams.get('channelId')
  if (!channelId) return NextResponse.json({ error: 'channelId必填' }, { status: 400 })

  const list = await db.channelEquipment.findMany({
    where: { channelId },
    orderBy: [{ processOrder: 'asc' }, { equipmentCode: 'asc' }],
    include: { equipmentType: true },
  })

  // 每台设备被多少条记录引用 —— 前端据此决定删除按钮给不给点
  const [cycleCounts, debugCounts] = await Promise.all([
    db.cycleRecord.groupBy({ by: ['equipmentId'], _count: true,
      where: { equipmentId: { in: list.map(e => e.id) } } }),
    db.debugLog.groupBy({ by: ['equipmentId'], _count: true,
      where: { equipmentId: { in: list.map(e => e.id) } } }),
  ])
  const cyc = new Map(cycleCounts.map(c => [c.equipmentId, c._count]))
  const dbg = new Map(debugCounts.map(c => [c.equipmentId, c._count]))

  return NextResponse.json(list.map(e => ({
    id: e.id,
    equipmentCode: e.equipmentCode,
    processOrder: e.processOrder,
    segment: e.segment,
    parallelGroup: e.parallelGroup,
    cycleTime6802: e.cycleTime6802,
    equipmentTypeId: e.equipmentTypeId,
    equipmentTypeName: e.equipmentType.name,
    cycleRecordCount: cyc.get(e.id) ?? 0,
    debugLogCount: dbg.get(e.id) ?? 0,
  })))
}

// POST  给产线挂一台设备。不传 equipmentCode 就按现场规则自动生成
export async function POST(req: NextRequest) {
  const b = await req.json()
  const { channelId, equipmentTypeId } = b
  if (!channelId || !equipmentTypeId) {
    return NextResponse.json({ error: 'channelId 与 equipmentTypeId 必填' }, { status: 400 })
  }

  const [channel, type] = await Promise.all([
    db.channel.findUnique({ where: { id: channelId } }),
    db.equipmentType.findUnique({ where: { id: equipmentTypeId } }),
  ])
  if (!channel || !type) return NextResponse.json({ error: '产线或设备类型不存在' }, { status: 404 })

  let code: string = b.equipmentCode?.trim()
  if (!code) {
    // 缩写从这个类型在别的产线上已有的编号反推
    const siblings = await db.channelEquipment.findMany({
      where: { equipmentTypeId }, select: { equipmentCode: true },
    })
    const short = inferShortCode(siblings.map(s => s.equipmentCode))
      ?? fallbackShortCode(type.processOrder)
    // 同产线同类型已有几台，序号接着往下
    const sameHere = await db.channelEquipment.count({ where: { channelId, equipmentTypeId } })
    code = buildEquipmentCode(channel.code, short, sameHere + 1)
  }

  const dup = await db.channelEquipment.findFirst({ where: { channelId, equipmentCode: code } })
  if (dup) return NextResponse.json({ error: `编号 ${code} 在本产线已存在` }, { status: 409 })

  const created = await db.channelEquipment.create({
    data: {
      channelId,
      equipmentTypeId,
      equipmentCode: code,
      processOrder: b.processOrder ?? type.processOrder,
      segment: b.segment ?? type.segment,
      parallelGroup: b.parallelGroup ?? null,
      cycleTime6802: b.cycleTime6802 ?? null,
      currentParams: b.currentParams ? JSON.stringify(b.currentParams) : null,
    },
  })
  return NextResponse.json({ id: created.id, equipmentCode: code, success: true })
}

// PATCH  改一台设备
export async function PATCH(req: NextRequest) {
  const b = await req.json()
  if (!b.id) return NextResponse.json({ error: 'id必填' }, { status: 400 })
  await db.channelEquipment.update({
    where: { id: b.id },
    data: {
      equipmentCode: b.equipmentCode,
      processOrder: b.processOrder,
      segment: b.segment,
      parallelGroup: b.parallelGroup,
      cycleTime6802: b.cycleTime6802,
    },
  })
  return NextResponse.json({ success: true })
}

// DELETE /api/admin/channel-equipments?id=[&force=1]
// 🔴 有节拍记录或调试记录的设备默认不让删 —— 删了那些记录就悬空，
//    而调试记录是这套系统的真相源（当前节拍/参数都从它算）。
//    确实要删就带 force=1，连同记录一起清掉，前端必须先把条数摆给用户看。
export async function DELETE(req: NextRequest) {
  const sp = new URL(req.url).searchParams
  const id = sp.get('id')
  const force = sp.get('force') === '1'
  if (!id) return NextResponse.json({ error: 'id必填' }, { status: 400 })

  const [cycleCount, debugCount] = await Promise.all([
    db.cycleRecord.count({ where: { equipmentId: id } }),
    db.debugLog.count({ where: { equipmentId: id } }),
  ])

  if ((cycleCount || debugCount) && !force) {
    return NextResponse.json({
      error: '该设备已有历史记录，删除会让记录悬空',
      cycleRecordCount: cycleCount,
      debugLogCount: debugCount,
      needForce: true,
    }, { status: 409 })
  }

  if (force) {
    // CycleParamValue 挂在 CycleRecord 上，schema 里是级联删，这里只需删父记录
    await db.debugLog.deleteMany({ where: { equipmentId: id } })
    await db.cycleRecord.deleteMany({ where: { equipmentId: id } })
  }
  await db.channelEquipment.delete({ where: { id } })
  return NextResponse.json({ success: true, deletedRecords: force ? cycleCount + debugCount : 0 })
}
