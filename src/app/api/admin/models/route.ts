import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

// POST /api/admin/models - 创建型号
export async function POST(req: NextRequest) {
  const { code, name, size, cycleFactor } = await req.json()
  if (!code) return NextResponse.json({ error: '型号必填' }, { status: 400 })
  const m = await db.productModel.create({ data: { code, name, size, cycleFactor: cycleFactor || 1.0 } })
  return NextResponse.json({ id: m.id, success: true })
}

// DELETE /api/admin/models?id=
export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id必填' }, { status: 400 })
  await db.productModel.delete({ where: { id } })
  return NextResponse.json({ success: true })
}

// PATCH
export async function PATCH(req: NextRequest) {
  const { id, code, name, size, cycleFactor } = await req.json()
  if (!id) return NextResponse.json({ error: 'id必填' }, { status: 400 })
  await db.productModel.update({ where: { id }, data: { code, name, size, cycleFactor } })
  return NextResponse.json({ success: true })
}
