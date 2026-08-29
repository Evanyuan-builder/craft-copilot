import { NextResponse } from 'next/server'
import { db } from '@/lib/db'

// GET /api/meta - 获取基础数据
export async function GET() {
  const [channels, models, equipmentTypes, rules] = await Promise.all([
    db.channel.findMany({
      orderBy: { code: 'asc' },
      include: {
        models: { include: { model: true } },
        equipments: {
          orderBy: { processOrder: 'asc' },
          include: { equipmentType: { include: { paramDefinitions: true } } },
        },
      },
    }),
    db.productModel.findMany({ orderBy: { code: 'asc' } }),
    db.equipmentType.findMany({
      orderBy: { processOrder: 'asc' },
      include: { paramDefinitions: true },
    }),
    db.rule.findMany({ orderBy: { code: 'asc' } }),
  ])

  return NextResponse.json({
    channels: channels.map(c => ({
      id: c.id,
      code: c.code,
      name: c.name,
      positioning: c.positioning,
      models: c.models.map(cm => cm.model),
      equipments: c.equipments.map(e => ({
        id: e.id,
        equipmentCode: e.equipmentCode,
        processOrder: e.processOrder,
        segment: e.segment,
        parallelGroup: e.parallelGroup,
        cycleTime6802: e.cycleTime6802,
        currentParams: e.currentParams ? JSON.parse(e.currentParams) : {},
        equipmentType: {
          id: e.equipmentType.id,
          name: e.equipmentType.name,
          processOrder: e.equipmentType.processOrder,
          segment: e.equipmentType.segment,
          paramDefinitions: e.equipmentType.paramDefinitions.map(pd => ({
            id: pd.id,
            name: pd.name,
            defaultValue: pd.defaultValue,
            unit: pd.unit,
            valueType: pd.valueType,
            minValue: pd.minValue,
            maxValue: pd.maxValue,
            remark: pd.remark,
          })),
        },
      })),
    })),
    models: models.map(m => ({
      id: m.id,
      code: m.code,
      name: m.name,
      size: m.size,
      cycleFactor: m.cycleFactor,
    })),
    equipmentTypes: equipmentTypes.map(et => ({
      id: et.id,
      name: et.name,
      processOrder: et.processOrder,
      segment: et.segment,
      paramDefinitions: et.paramDefinitions,
    })),
    rules: rules.map(r => ({
      id: r.id,
      code: r.code,
      phenomenon: r.phenomenon,
      judgment: r.judgment,
      action: r.action,
    })),
  })
}
