import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

// GET /api/admin/equipment-types - 设备类型列表(含参数)
export async function GET() {
  const types = await db.equipmentType.findMany({
    orderBy: { processOrder: 'asc' },
    include: { paramDefinitions: { orderBy: { name: 'asc' } } },
  })
  return NextResponse.json({ equipmentTypes: types })
}

// POST - 创建设备类型
export async function POST(req: NextRequest) {
  const { name, processOrder, segment } = await req.json()
  if (!name) return NextResponse.json({ error: '设备名必填' }, { status: 400 })
  const et = await db.equipmentType.create({ data: { name, processOrder: processOrder || 1, segment } })
  return NextResponse.json({ id: et.id, success: true })
}

// PATCH
export async function PATCH(req: NextRequest) {
  const { id, name, processOrder, segment } = await req.json()
  if (!id) return NextResponse.json({ error: 'id必填' }, { status: 400 })
  await db.equipmentType.update({ where: { id }, data: { name, processOrder, segment } })
  return NextResponse.json({ success: true })
}

// DELETE
export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id必填' }, { status: 400 })
  // 关联检查:该设备类型是否被产线设备使用
  const usedCount = await db.channelEquipment.count({ where: { equipmentTypeId: id } })
  if (usedCount > 0) {
    return NextResponse.json({ error: `该设备类型已被 ${usedCount} 台产线设备使用,无法删除,请先移除产线上的该设备` }, { status: 400 })
  }
  await db.equipmentType.delete({ where: { id } })
  return NextResponse.json({ success: true })
}
