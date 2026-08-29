import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { retargetCode } from '@/lib/equipment-code'

// POST /api/admin/channels - 创建产线
// templateChannelId: 照这条产线的设备结构复制一套。不传就是空产线（一台设备都没有）。
export async function POST(req: NextRequest) {
  const { code, name, positioning, modelIds, templateChannelId } = await req.json()
  if (!code) return NextResponse.json({ error: '产线编号必填' }, { status: 400 })

  const exists = await db.channel.findUnique({ where: { code } })
  if (exists) return NextResponse.json({ error: `产线编号 ${code} 已存在` }, { status: 409 })

  const ch = await db.channel.create({ data: { code, name, positioning } })
  if (modelIds?.length) {
    await db.channelModel.createMany({ data: modelIds.map((id: string) => ({ channelId: ch.id, modelId: id })) })
  }

  let equipmentCount = 0
  if (templateChannelId) {
    // 同一个厂的产线结构基本一样，照着建比一台台填快得多。
    // 复制的是「结构」：设备类型、工序号、段、并联组、编号规则。
    // 节拍(cycleTime6802)一并带过来当初始值 —— 它本来就叫初始值，
    // 一旦这条线录了调试记录就会被覆盖（当前值一律以调试记录为准）。
    // ⚠️ 参数不抄源线的实际值：那是各线自己调出来的，抄过来会误导。
    //    改用该设备类型参数定义里的 defaultValue。
    const src = await db.channelEquipment.findMany({
      where: { channelId: templateChannelId },
      orderBy: { processOrder: 'asc' },
      include: { equipmentType: { include: { paramDefinitions: true } } },
    })

    for (const e of src) {
      const defaults: Record<string, string> = {}
      for (const pd of e.equipmentType.paramDefinitions) defaults[pd.name] = pd.defaultValue
      await db.channelEquipment.create({
        data: {
          channelId: ch.id,
          equipmentTypeId: e.equipmentTypeId,
          equipmentCode: retargetCode(e.equipmentCode, code),
          processOrder: e.processOrder,
          segment: e.segment,
          parallelGroup: e.parallelGroup,
          cycleTime6802: e.cycleTime6802,
          currentParams: Object.keys(defaults).length ? JSON.stringify(defaults) : null,
        },
      })
      equipmentCount++
    }
  }

  return NextResponse.json({ id: ch.id, equipmentCount, success: true })
}

// DELETE /api/admin/channels?id=[&force=1]
// 产线底下挂着设备、设备底下挂着记录，直接 delete 会被外键拦住或留下悬空数据。
// 默认先把影响面报出来，确认了才带 force 整条清。
export async function DELETE(req: NextRequest) {
  const sp = new URL(req.url).searchParams
  const id = sp.get('id')
  const force = sp.get('force') === '1'
  if (!id) return NextResponse.json({ error: 'id必填' }, { status: 400 })

  const equipments = await db.channelEquipment.findMany({ where: { channelId: id }, select: { id: true } })
  const eqIds = equipments.map(e => e.id)
  const [cycleCount, debugCount] = await Promise.all([
    db.cycleRecord.count({ where: { channelId: id } }),
    db.debugLog.count({ where: { channelId: id } }),
  ])

  if ((equipments.length || cycleCount || debugCount) && !force) {
    return NextResponse.json({
      error: '该产线下还有设备或历史记录',
      equipmentCount: equipments.length,
      cycleRecordCount: cycleCount,
      debugLogCount: debugCount,
      needForce: true,
    }, { status: 409 })
  }

  if (force) {
    await db.debugLog.deleteMany({ where: { channelId: id } })
    await db.cycleRecord.deleteMany({ where: { channelId: id } })
    if (eqIds.length) await db.channelEquipment.deleteMany({ where: { id: { in: eqIds } } })
    await db.channelModel.deleteMany({ where: { channelId: id } })
  }
  await db.channel.delete({ where: { id } })
  return NextResponse.json({ success: true })
}

// PATCH /api/admin/channels - 更新
export async function PATCH(req: NextRequest) {
  const { id, code, name, positioning } = await req.json()
  if (!id) return NextResponse.json({ error: 'id必填' }, { status: 400 })
  await db.channel.update({ where: { id }, data: { code, name, positioning } })
  return NextResponse.json({ success: true })
}
