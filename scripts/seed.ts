// seed v2.0 - 从 upload/ 读取3个JSON文件导入
import { db } from '../src/lib/db'
import { readFileSync } from 'fs'

const UPLOAD = process.env.SEED_DIR || './upload'
const equipmentData = JSON.parse(readFileSync(`${UPLOAD}/01_设备清单与参数库.json`, 'utf-8'))
const experienceData = JSON.parse(readFileSync(`${UPLOAD}/02_调试经验库.json`, 'utf-8'))

// 设备类型顺序映射
const SEGMENT_MAP: Record<string, string> = {
  '端面磨削机': '共用前段',
  '内径磨削机': '内圈线',
  '内圈沟道磨削机': '内圈线',
  '外径磨削机': '外圈线',
  '外圈沟道磨削机': '外圈线',
  '合套机': '装配',
}
const PROCESS_ORDER: Record<string, number> = {
  '端面磨削机': 1,
  '内径磨削机': 2,
  '内圈沟道磨削机': 3,
  '外径磨削机': 4,
  '外圈沟道磨削机': 5,
  '合套机': 6,
}

function parseCycleChange(text: string): { before: number; after: number } | null {
  // "11.2→10.4 s/台" or "5.0 s（不变）"
  const m = text.match(/([\d.]+)\s*[→\-到]\s*([\d.]+)/)
  if (m) return { before: parseFloat(m[1]), after: parseFloat(m[2]) }
  const single = text.match(/([\d.]+)/)
  if (single) return { before: parseFloat(single[1]), after: parseFloat(single[1]) }
  return null
}

function parseParamChange(text: string): { name: string; before: string; after: string } | null {
  // "砂轮线速度 35→38 m/s"
  const m = text.match(/([^\d→\-]+?)\s*([\d.]+)\s*[→\-]\s*([\d.]+)/)
  if (m) return { name: m[1].trim(), before: m[2], after: m[3] }
  return null
}

// 状态映射
function mapResult(status: string): 'success' | 'partial' | 'fail' {
  if (status.includes('失败')) return 'fail'
  if (status.includes('警示') || status.includes('结论') || status.includes('维持')) return 'partial'
  return 'success'
}

async function main() {
  console.log('🧹 清空旧数据...')
  await db.debugLog.deleteMany()
  await db.cycleParamValue.deleteMany()
  await db.cycleRecord.deleteMany()
  await db.channelEquipment.deleteMany()
  await db.channelModel.deleteMany()
  await db.channel.deleteMany()
  await db.productModel.deleteMany()
  await db.paramDefinition.deleteMany()
  await db.equipmentType.deleteMany()
  await db.rule.deleteMany()
  await db.user.deleteMany()

  console.log('👤 创建用户...')
  await db.user.createMany({
    data: [
      { username: 'admin', password: '123456', role: 'admin', displayName: '管理员' },
      { username: 'wang', password: '123456', role: 'engineer', displayName: '王师傅' },
      { username: 'zhang', password: '123456', role: 'engineer', displayName: '张工' },
      { username: 'li', password: '123456', role: 'engineer', displayName: '小李' },
    ],
  })

  console.log('⚙️ 创建设备类型与参数定义...')
  for (const [typeName, params] of Object.entries(equipmentData['参数模板'] as Record<string, Array<{ 参数: string; 单位: string; 下限: number; 上限: number; 备注?: string }>>)) {
    await db.equipmentType.create({
      data: {
        name: typeName,
        processOrder: PROCESS_ORDER[typeName],
        segment: SEGMENT_MAP[typeName],
        paramDefinitions: {
          create: params.map(p => ({
            name: p.参数,
            defaultValue: String((p.下限 + p.上限) / 2),
            unit: p.单位,
            valueType: 'number',
            minValue: p.下限,
            maxValue: p.上限,
            remark: p.备注 || null,
          })),
        },
      },
    })
    console.log(`  ✓ ${typeName} (${params.length}个参数)`)
  }

  console.log('📦 创建产品型号...')
  for (const m of equipmentData['产品型号'] as Array<{ 型号: string; 尺寸: string; 类型: string }>) {
    const factor = m.型号 === '6802' ? 1.0 : m.型号 === '6203' ? 1.2 : m.型号 === '6204' ? 1.4 : 1.0
    await db.productModel.create({
      data: { code: m.型号, name: m.类型, size: m.尺寸, cycleFactor: factor },
    })
  }

  console.log('🏭 创建产线 + 设备实例...')
  const channels = equipmentData['产线'] as Array<{
    编号: string; 定位: string; 可生产型号: string[];
    设备: Array<{ 编号: string; 类型: string; 段: string; 并联组: string | null; 单台节拍_6802: number; 参数当前值: Record<string, number> }>
  }>

  for (const ch of channels) {
    const channel = await db.channel.create({
      data: { code: ch.编号, name: ch.定位, positioning: ch.定位 },
    })

    // 绑定型号
    for (const modelCode of ch.可生产型号) {
      const m = await db.productModel.findFirst({ where: { code: modelCode } })
      if (m) await db.channelModel.create({ data: { channelId: channel.id, modelId: m.id } })
    }

    // 挂载设备
    for (const eq of ch.设备) {
      const et = await db.equipmentType.findFirst({ where: { name: eq.类型 } })
      if (!et) { console.log(`  ⚠️ 设备类型未找到: ${eq.类型}`); continue }
      await db.channelEquipment.create({
        data: {
          channelId: channel.id,
          equipmentTypeId: et.id,
          processOrder: PROCESS_ORDER[eq.类型],
          equipmentCode: eq.编号,
          segment: eq.段,
          parallelGroup: eq.并联组,
          cycleTime6802: eq.单台节拍_6802,
          currentParams: JSON.stringify(eq.参数当前值),
        },
      })
    }
    console.log(`  ✓ ${ch.编号} ${ch.定位} (${ch.设备.length}台设备)`)
  }

  console.log('⏱️ 生成节拍记录(3产线×各型号×各设备×6月)...')
  const months = ['2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08']
  const allChannels = await db.channel.findMany()
  const allEquipments = await db.channelEquipment.findMany({
    include: { equipmentType: { include: { paramDefinitions: true } } },
  })
  const allModels = await db.productModel.findMany()

  let cycleCount = 0
  for (const ch of allChannels) {
    const chData = channels.find(c => c.编号 === ch.code)!
    const chEquipments = allEquipments.filter(e => e.channelId === ch.id)
    for (const m of allModels) {
      // 该通道是否可生产该型号
      if (!chData.可生产型号.includes(m.code)) continue
      for (const eq of chEquipments) {
        if (!eq.cycleTime6802) continue
        const baseCycle = eq.cycleTime6802 * m.cycleFactor
        for (const ym of months) {
          // 月份波动 ±8%
          const monthFactor = 1 + (Math.random() - 0.5) * 0.16
          const cycleTime = parseFloat((baseCycle * monthFactor).toFixed(1))
          // 问题备注:5%概率
          const problemNote = Math.random() < 0.05
            ? ['椭圆度略偏高', '修整后恢复', '首件确认', '抽检合格'][Math.floor(Math.random() * 4)]
            : null
          const record = await db.cycleRecord.create({
            data: {
              channelId: ch.id, modelId: m.id, equipmentId: eq.id, yearMonth: ym,
              cycleTime, problemNote,
              recorder: ['王师傅', '张工', '小李'][Math.floor(Math.random() * 3)],
            },
          })
          // 参数取值(基于当前值微波动)
          const currentParams = eq.currentParams ? JSON.parse(eq.currentParams) : {}
          for (const pd of eq.equipmentType.paramDefinitions) {
            const baseVal = currentParams[pd.name]
            let val = pd.defaultValue
            if (baseVal !== undefined) {
              val = String((baseVal * (1 + (Math.random() - 0.5) * 0.05)).toFixed(3))
            }
            await db.cycleParamValue.create({
              data: { cycleRecordId: record.id, paramDefId: pd.id, value: val },
            })
          }
          cycleCount++
        }
      }
    }
  }
  console.log(`  ✓ 生成 ${cycleCount} 条节拍记录`)

  console.log('📋 创建规则层 E1~E7...')
  for (const r of experienceData['规则层'] as Array<{ 编号: string; 现象: string; 判断: string; 动作: string }>) {
    await db.rule.create({
      data: { code: r.编号, phenomenon: r.现象, judgment: r.判断, action: r.动作 },
    })
  }
  console.log(`  ✓ 创建 7 条规则`)

  console.log('📝 创建调试记录(经验库)...')
  const debugRecords = experienceData['调试记录'] as Array<{
    记录号: string; 时间: string; 产线: string; 设备: string; 型号: string; 调试人: string;
    参数改动: string; 调后节拍: string; 质量结果: string; 遇到的问题: string; 怎么解决的: string; 状态: string; 备注?: string
  }>

  let debugCount = 0
  for (const r of debugRecords) {
    const ch = await db.channel.findFirst({ where: { code: r.产线 } })
    if (!ch) { console.log(`  ⚠️ 产线未找到: ${r.产线}`); continue }
    // 设备编号提取: "CH02-NG01（内圈沟道磨削机）" → "CH02-NG01"
    const eqCode = r.设备.split('（')[0].split('(')[0]
    const eq = await db.channelEquipment.findFirst({ where: { channelId: ch.id, equipmentCode: eqCode } })
    if (!eq) { console.log(`  ⚠️ 设备未找到: ${eqCode}`); continue }
    const m = await db.productModel.findFirst({ where: { code: r.型号 } })

    // 解析参数改动和节拍变化
    const paramParsed = parseParamChange(r.参数改动)
    const cycleParsed = parseCycleChange(r.调后节拍)

    await db.debugLog.create({
      data: {
        recordNo: r.记录号,
        channelId: ch.id,
        equipmentId: eq.id,
        modelId: m?.id || null,
        paramChange: r.参数改动,
        cycleTimeChange: r.调后节拍,
        qualityResult: r.质量结果,
        problemText: r.遇到的问题,
        solution: r.怎么解决的,
        status: r.状态,
        beforeParams: paramParsed ? JSON.stringify({ [paramParsed.name]: paramParsed.before }) : '{}',
        afterParams: paramParsed ? JSON.stringify({ [paramParsed.name]: paramParsed.after }) : '{}',
        beforeCycleTime: cycleParsed?.before || null,
        afterCycleTime: cycleParsed?.after || null,
        result: mapResult(r.状态),
        debugger: r.调试人,
        debuggedAt: new Date(r.时间.replace(' ', 'T')),
        note: r.备注 || null,
      },
    })
    debugCount++
  }
  console.log(`  ✓ 创建 ${debugCount} 条调试记录`)

  // === 数据一致性:用 DebugLog 的调后节拍/参数 覆盖对应月份的 CycleRecord ===
  console.log('🔄 同步调试记录到节拍记录(数据一致性)...')
  const allDebugLogs = await db.debugLog.findMany({
    include: { channel: true, equipment: { include: { equipmentType: { include: { paramDefinitions: true } } } }, model: true },
  })
  let syncCount = 0
  for (const dl of allDebugLogs) {
    if (!dl.afterCycleTime || !dl.modelId) continue
    // 调试月份
    const ym = `${dl.debuggedAt.getFullYear()}-${String(dl.debuggedAt.getMonth() + 1).padStart(2, '0')}`
    const existing = await db.cycleRecord.findFirst({
      where: { channelId: dl.channelId, equipmentId: dl.equipmentId, modelId: dl.modelId, yearMonth: ym },
    })
    let crId: string
    if (existing) {
      await db.cycleRecord.update({ where: { id: existing.id }, data: { cycleTime: dl.afterCycleTime, recorder: dl.debugger } })
      crId = existing.id
      await db.cycleParamValue.deleteMany({ where: { cycleRecordId: crId } })
    } else {
      const cr = await db.cycleRecord.create({
        data: { channelId: dl.channelId, equipmentId: dl.equipmentId, modelId: dl.modelId, yearMonth: ym, cycleTime: dl.afterCycleTime, recorder: dl.debugger },
      })
      crId = cr.id
    }
    // 写入调后参数
    const afterParams = JSON.parse(dl.afterParams)
    for (const [name, value] of Object.entries(afterParams)) {
      const pd = dl.equipment.equipmentType.paramDefinitions.find(p => p.name === name)
      if (pd) {
        await db.cycleParamValue.create({ data: { cycleRecordId: crId, paramDefId: pd.id, value: String(value) } })
      }
    }
    syncCount++
  }
  console.log(`  ✓ 同步 ${syncCount} 条调试记录到节拍记录`)

  console.log('\n✅ 数据生成完成!')
  const stats = await Promise.all([
    db.user.count(), db.equipmentType.count(), db.paramDefinition.count(),
    db.productModel.count(), db.channel.count(), db.channelEquipment.count(),
    db.cycleRecord.count(), db.cycleParamValue.count(), db.debugLog.count(), db.rule.count(),
  ])
  console.log(`统计: 用户${stats[0]} 设备类型${stats[1]} 参数定义${stats[2]} 型号${stats[3]} 产线${stats[4]} 设备实例${stats[5]} 节拍记录${stats[6]} 参数取值${stats[7]} 调试记录${stats[8]} 规则${stats[9]}`)
}

main().catch((e) => { console.error('❌ 失败:', e); process.exit(1) }).finally(async () => { await db.$disconnect() })
