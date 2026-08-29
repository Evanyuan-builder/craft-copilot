import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

// 参数增删改(挂在设备类型下)
// POST /api/admin/equipment-types/[id]/params - 新增参数
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { name, defaultValue, unit, valueType, minValue, maxValue, remark } = await req.json()
  if (!name) return NextResponse.json({ error: '参数名必填' }, { status: 400 })
  const pd = await db.paramDefinition.create({
    data: { equipmentTypeId: id, name, defaultValue: defaultValue || '', unit, valueType: valueType || 'number', minValue, maxValue, remark },
  })
  return NextResponse.json({ id: pd.id, success: true })
}

// PATCH - 更新参数
export async function PATCH(req: NextRequest) {
  const { paramId, name, defaultValue, unit, valueType, minValue, maxValue, remark } = await req.json()
  if (!paramId) return NextResponse.json({ error: 'paramId必填' }, { status: 400 })
  await db.paramDefinition.update({
    where: { id: paramId },
    data: { name, defaultValue, unit, valueType, minValue, maxValue, remark },
  })
  return NextResponse.json({ success: true })
}

// DELETE - 删除参数
export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const paramId = searchParams.get('paramId')
  if (!paramId) return NextResponse.json({ error: 'paramId必填' }, { status: 400 })
  await db.paramDefinition.delete({ where: { id: paramId } })
  return NextResponse.json({ success: true })
}
