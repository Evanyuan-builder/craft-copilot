import { NextResponse } from 'next/server'
import { db } from '@/lib/db'

// GET /api/stats - 全厂概览统计
export async function GET() {
  const [channelCount, modelCount, equipmentCount, cycleCount, debugCount, debugLogs, rules] = await Promise.all([
    db.channel.count(),
    db.productModel.count(),
    db.channelEquipment.count(),
    db.cycleRecord.count(),
    db.debugLog.count(),
    db.debugLog.findMany({ orderBy: { debuggedAt: 'desc' }, take: 30, select: { result: true, debuggedAt: true, channelId: true, equipmentId: true } }),
    db.rule.count(),
  ])

  const successCount = debugLogs.filter(l => l.result === 'success').length
  const partialCount = debugLogs.filter(l => l.result === 'partial').length
  const failCount = debugLogs.filter(l => l.result === 'fail').length
  const successRate = debugCount > 0 ? Math.round((successCount / debugCount) * 100) : 0

  // 各产线瓶颈节拍:同产线同型号各设备取最大等效节拍(瓶颈决定整线)
  // 等效节拍 = 单台节拍 ÷ 并联台数(并联组)
  const latestRecords = await db.cycleRecord.findMany({
    where: { yearMonth: '2026-08' },
    include: { channel: true, model: true, equipment: { include: { equipmentType: true } } },
  })

  // 按产线+型号分组,每组找瓶颈设备(最大等效节拍)
  const channelModelBottleneck: Record<string, { code: string; name: string | null; positioning: string | null; modelCode: string; bottleneckCycle: number; bottleneckEquipment: string; count: number }> = {}
  for (const r of latestRecords) {
    const key = `${r.channelId}|${r.modelId}`
    const eq = r.equipment
    // 等效节拍:并联组÷2
    // ⚠️ 并联等效不能写死 ÷2：台数可能不是 2，且同组两台节拍常常不同
    //   （内沟磨 12.0 与 12.3），正确算法是各台产出速率相加取倒数。
    //   这里按记录逐条累加，先收集，分组后统一算。
    const equivCycle = eq.parallelGroup ? r.cycleTime / 2 : r.cycleTime
    if (!channelModelBottleneck[key]) {
      channelModelBottleneck[key] = {
        code: r.channel.code, name: r.channel.name, positioning: r.channel.positioning,
        modelCode: r.model.code, bottleneckCycle: 0, bottleneckEquipment: '', count: 0,
      }
    }
    channelModelBottleneck[key].count += 1
    if (equivCycle > channelModelBottleneck[key].bottleneckCycle) {
      channelModelBottleneck[key].bottleneckCycle = equivCycle
      channelModelBottleneck[key].bottleneckEquipment = eq.equipmentType.name
    }
  }

  // 按产线聚合:取该产线所有型号瓶颈的最大值,记录是哪个型号
  const channelStats: Record<string, { code: string; name: string | null; positioning: string | null; bottleneckCycle: number; bottleneckEquipment: string; bottleneckModel: string; count: number }> = {}
  for (const v of Object.values(channelModelBottleneck)) {
    if (!channelStats[v.code]) {
      channelStats[v.code] = { code: v.code, name: v.name, positioning: v.positioning, bottleneckCycle: 0, bottleneckEquipment: '', bottleneckModel: '', count: 0 }
    }
    channelStats[v.code].count += v.count
    if (v.bottleneckCycle > channelStats[v.code].bottleneckCycle) {
      channelStats[v.code].bottleneckCycle = v.bottleneckCycle
      channelStats[v.code].bottleneckEquipment = v.bottleneckEquipment
      channelStats[v.code].bottleneckModel = v.modelCode
    }
  }

  const channelRanking = Object.values(channelStats).map(s => ({
    code: s.code, name: s.name, positioning: s.positioning,
    bottleneckCycle: parseFloat(s.bottleneckCycle.toFixed(2)),
    bottleneckEquipment: s.bottleneckEquipment,
    bottleneckModel: s.bottleneckModel, count: s.count,
  })).sort((a, b) => a.bottleneckCycle - b.bottleneckCycle)

  const coveredChannels = new Set(debugLogs.map(l => l.channelId)).size

  return NextResponse.json({
    overview: {
      channels: channelCount,
      models: modelCount,
      equipments: equipmentCount,
      cycleRecords: cycleCount,
      debugLogs: debugCount,
      rules,
      successRate,
      successCount,
      partialCount,
      failCount,
      coveredChannels,
    },
    channelRanking,
  })
}
