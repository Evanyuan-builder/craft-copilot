import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { chat as llmChat } from '@/lib/llm'

export const maxDuration = 60

interface ChatMessage { role: 'user' | 'assistant'; content: string }

// 预置降级答案(03_演示数据剧本.json 的预置问答)
const FALLBACK_ANSWERS: { keys: string[]; a: string }[] = [
  { keys: ['瓶颈', 'ch01'], a: 'CH01 当前瓶颈是内圈沟道磨削机×2并联组,等效6.0s=整线节拍(来源:CH01产线数据)。参照CH02同型号6802的内沟磨做到10.4s/台(等效5.2s),关键差异是砂轮线速度38m/s(CH01是35)、工件转速720rpm(来源:CH02设备当前参数+R0612调试记录)。风险提示:进给速度勿超0.028mm/s——CH03在6/18提到0.028出现磨削烧伤、报废12件(记录R0618)。建议:先把砂轮线速度35→38试切,盯2次抽检。' },
  { keys: ['内沟磨', '提速'], a: '参照CH02:砂轮线速度38m/s、工件转速720rpm、进给0.024mm/s,做到10.4s/台(记录R0612)。风险:进给勿超0.028(CH03烧伤记录R0618)。建议每次提一小档并盯2次抽检(规则E5)。' },
  { keys: ['0.028'], a: '不建议。CH03于6/18提到0.028出现磨削烧伤、报废12件,已回退0.020(记录R0618)。建议每次提一小档并盯2次抽检(规则E5)。' },
  { keys: ['椭圆度', '超差'], a: '规则E1:优先怀疑砂轮钝化/不平衡,先修整砂轮;仍超差再查工装支撑、降进给。实例:6/20 CH01外沟磨椭圆度1.7μm触警戒,修整砂轮后回归1.1μm(记录R0620)。' },
  { keys: ['下球', '失败'], a: '查变形量:200μm不足会导致钢球进不了沟道;500μm能合套但外圈圆度超差;本厂甜区350μm(记录R0625)。6203等大球径型号甜区380μm(记录R0805)。' },
  { keys: ['哪条', '最好'], a: 'CH02整线5.4s最优(瓶颈外沟磨);CH01 6.0s(瓶颈内沟磨);CH03 6.5s(瓶颈内沟磨,6/18烧伤后参数保守)。差距主要在内沟磨:CH02砂轮线速度38/CH01 35/CH03 33。' },
  { keys: ['6203', '节拍'], a: '按型号系数约为6802×1.2:CH01约14.4s/台、CH02约12.5s/台、CH03约15.6s/台。' },
  { keys: ['ch02', 'ch03', '搬'], a: '不能照搬。CH03冷却系统老化,8/15外沟磨线速度36就烧伤(记录R0815);建议先报修冷却,再分小档向CH02参数靠拢。' },
  { keys: ['烧伤'], a: '烧伤迹象按规则E2:进给/切深过大或冷却不佳,降进给+查冷却,精磨段慎提进给。案例:CH03于6/18提到进给0.028出现磨削烧伤、报废12件,已回退0.020(记录R0618)。' },
]

// 检索相关调试记录
/**
 * 把前端拼在消息开头的「[当前查看: 产线CH01/内圈沟道磨削机/6802]」剥掉，
 * 只留用户真正问的那句。
 *
 * 🔴 这是个真 bug：检索时拿整条消息去匹配产线/型号关键词，那段前缀里
 * 必然含 CH01 和 6802 —— 于是 channelMatch/modelMatch 永远命中，
 * 「全局问题查所有产线」那个分支永远进不去。用户只要在看板上选中过任何产线，
 * AI 就被锁死在那条线上，问「所有产线的节拍」也只答那一条。
 *
 * 上下文前缀该留给模型当参考，但**不该参与「查哪些数据」的判断**。
 */
function stripContextPrefix(text: string): string {
  return text.replace(/^\s*\[当前查看[^\]]*\]\s*/, '').trim()
}

/**
 * 各产线的**瓶颈节拍** —— 「几条产线的节拍分别是多少」问的就是这个。
 *
 * 🔑 产线级 ≠ 设备级。原来上下文里只有每台设备的节拍，模型拿到一堆设备数据，
 * 最多拼出「某道工序在各产线分别多少」，答不了「这条线整体多快」。
 *
 * 产线瓶颈节拍 = 该产线所有工序里**最大的等效节拍**（最慢那道决定整线）。
 * 并联组的等效节拍 = 1 ÷ Σ(1/各台节拍)：几台同时出活产能相加。
 * ⚠️ 不是「单台 ÷ 台数」—— 只有各台完全相同时两者才相等，
 *    而实际数据里内沟磨是 12.0 和 12.3 两台，除以 2 会算错且瓶颈会指到单台上。
 */
async function computeLineBottlenecks() {
  const latest = await db.cycleRecord.findMany({
    where: { yearMonth: '2026-08' },
    include: { channel: true, model: true, equipment: { include: { equipmentType: true } } },
  })
  if (!latest.length) return []

  // 产线 × 型号 × 工序 → 该工序底下各台的节拍
  const steps = new Map<string, { channel: string; positioning: string | null; model: string; step: string; cycles: number[]; parallel: string | null }>()
  for (const r of latest) {
    const eq = r.equipment
    const stepKey = eq.parallelGroup || eq.equipmentType.name
    const key = `${r.channel.code}|${r.model.code}|${stepKey}`
    const hit = steps.get(key)
    if (hit) hit.cycles.push(r.cycleTime)
    else steps.set(key, {
      channel: r.channel.code, positioning: r.channel.positioning,
      model: r.model.code, step: eq.equipmentType.name,
      cycles: [r.cycleTime], parallel: eq.parallelGroup,
    })
  }

  // 每条产线每个型号取最慢的那道工序
  const byLine = new Map<string, { channel: string; positioning: string | null; model: string; bottleneckStep: string; bottleneckCycle: number; parallel: string | null; units: number[]; steps: { name: string; equiv: number }[] }>()
  for (const v of steps.values()) {
    const equiv = v.cycles.length > 1
      ? 1 / v.cycles.reduce((s, c) => s + 1 / c, 0)   // 并联：产能相加
      : v.cycles[0]
    const lineKey = `${v.channel}|${v.model}`
    const cur = byLine.get(lineKey)
    const stepEntry = { name: v.step + (v.parallel ? `(${v.parallel})` : ''), equiv: Math.round(equiv * 100) / 100 }
    if (!cur) {
      byLine.set(lineKey, {
        channel: v.channel, positioning: v.positioning, model: v.model,
        bottleneckStep: v.step, bottleneckCycle: equiv, parallel: v.parallel,
        units: v.cycles, steps: [stepEntry],
      })
    } else {
      cur.steps.push(stepEntry)
      if (equiv > cur.bottleneckCycle) {
        cur.bottleneckCycle = equiv; cur.bottleneckStep = v.step
        cur.parallel = v.parallel; cur.units = v.cycles
      }
    }
  }

  return [...byLine.values()]
    .map(v => ({
      ...v,
      bottleneckCycle: Math.round(v.bottleneckCycle * 100) / 100,
      outputPerHour: Math.floor(3600 / v.bottleneckCycle),
      steps: v.steps.sort((a, b) => b.equiv - a.equiv),
    }))
    .sort((a, b) => a.bottleneckCycle - b.bottleneckCycle)
}

async function searchDebugLogs(query: string, limit = 6) {
  const allLogs = await db.debugLog.findMany({
    include: { channel: true, equipment: { include: { equipmentType: true } }, model: true },
    orderBy: { debuggedAt: 'desc' },
    take: 100,
  })
  const q = query.toLowerCase()
  const scored = allLogs.map(log => {
    const text = `${log.recordNo} ${log.channel.code} ${log.channel.name || ''} ${log.equipment.equipmentType.name} ${log.equipment.equipmentCode} ${log.model?.code || ''} ${log.paramChange} ${log.qualityResult} ${log.problemText} ${log.solution} ${log.note || ''} ${log.status}`.toLowerCase()
    let score = 0
    for (const kw of q.split(/\s+/)) {
      if (kw.length > 1 && text.includes(kw)) score += 1
    }
    return { log, score }
  }).filter(s => s.score > 0).sort((a, b) => b.score - a.score).slice(0, limit)

  return scored.map(s => ({
    recordNo: s.log.recordNo,
    channelCode: s.log.channel.code,
    equipmentTypeName: s.log.equipment.equipmentType.name,
    equipmentCode: s.log.equipment.equipmentCode,
    modelCode: s.log.model?.code,
    paramChange: s.log.paramChange,
    cycleTimeChange: s.log.cycleTimeChange,
    qualityResult: s.log.qualityResult,
    problemText: s.log.problemText,
    solution: s.log.solution,
    status: s.log.status,
    debugger: s.log.debugger,
    debuggedAt: s.log.debuggedAt,
    note: s.log.note,
  }))
}

// 检索节拍数据
async function searchCycleData(query: string) {
  const q = query.toLowerCase()
  const models = ['6802', '6203', '6204']
  const channels = ['ch01', 'ch02', 'ch03']
  const modelMatch = models.find(m => q.includes(m))
  const channelMatch = channels.find(c => q.includes(c))

  // 全局性问题查所有产线所有设备最新月。
  // ⚠️ 词表要宽：用户说「几条产线节拍分别多少」「各产线」「整体」都是全局问法。
  // 判据改成「没点名具体产线就当全局」——点名了才收窄，而不是命中关键词才放开。
  const isGlobal = /哪条|哪台|最慢|最快|瓶颈|排行|哪产线|哪些|所有|全部|各条|各产线|每条|整体|全厂|对比|比较|排序|分别/.test(query)
    || !channelMatch
  if (isGlobal && !channelMatch) {
    // 取所有产线所有设备最新月(2026-08)的节拍
    const allRecords = await db.cycleRecord.findMany({
      where: { yearMonth: '2026-08' },
      include: { channel: true, model: true, equipment: { include: { equipmentType: true } } },
    })
    // 聚合:按 产线+型号+设备类型 取最新节拍
    const result: { modelCode: string; equipmentType: string; channelCode: string; minCycle: number; maxCycle: number; avgCycle: number }[] = []
    const byGroup: Record<string, { cycles: number[]; channelCode: string }> = {}
    for (const r of allRecords) {
      const key = `${r.channel.code}|${r.model.code}|${r.equipment.equipmentType.name}`
      if (!byGroup[key]) byGroup[key] = { cycles: [], channelCode: r.channel.code }
      byGroup[key].cycles.push(r.cycleTime)
    }
    for (const [key, v] of Object.entries(byGroup)) {
      const [channelCode, modelCode, equipmentType] = key.split('|')
      result.push({
        modelCode, equipmentType, channelCode,
        minCycle: parseFloat(Math.min(...v.cycles).toFixed(2)),
        maxCycle: parseFloat(Math.max(...v.cycles).toFixed(2)),
        avgCycle: parseFloat((v.cycles.reduce((a, b) => a + b, 0) / v.cycles.length).toFixed(2)),
      })
    }
    return result
  }

  // 非全局或带具体产线/型号:按原逻辑
  const where: Record<string, unknown> = {}
  if (modelMatch) where.model = { code: { contains: modelMatch } }
  if (channelMatch) where.channel = { code: { contains: channelMatch.toUpperCase() } }

  const records = await db.cycleRecord.findMany({
    where,
    orderBy: { yearMonth: 'desc' },
    include: { channel: true, model: true, equipment: { include: { equipmentType: true } } },
    take: 50,
  })

  const byGroup: Record<string, { cycleTimes: number[]; channelCode: string; equipmentType: string }> = {}
  for (const r of records) {
    const key = `${r.model.code}|${r.equipment.equipmentType.name}|${r.channel.code}`
    if (!byGroup[key]) byGroup[key] = { cycleTimes: [], channelCode: r.channel.code, equipmentType: r.equipment.equipmentType.name }
    byGroup[key].cycleTimes.push(r.cycleTime)
  }

  return Object.entries(byGroup).map(([key, v]) => {
    const [modelCode, equipmentType, channelCode] = key.split('|')
    const min = Math.min(...v.cycleTimes)
    const max = Math.max(...v.cycleTimes)
    const avg = v.cycleTimes.reduce((a, b) => a + b, 0) / v.cycleTimes.length
    return { modelCode, equipmentType, channelCode, minCycle: parseFloat(min.toFixed(2)), maxCycle: parseFloat(max.toFixed(2)), avgCycle: parseFloat(avg.toFixed(2)) }
  }).slice(0, 8)
}

// 检索规则层
async function searchRules(query: string) {
  const allRules = await db.rule.findMany()
  const q = query.toLowerCase()
  return allRules.filter(r => {
    const text = `${r.code} ${r.phenomenon} ${r.judgment} ${r.action}`.toLowerCase()
    return q.split(/\s+/).some(kw => kw.length > 1 && text.includes(kw))
  }).map(r => ({ code: r.code, phenomenon: r.phenomenon, judgment: r.judgment, action: r.action }))
}

function buildContext(debugLogs: Awaited<ReturnType<typeof searchDebugLogs>>, cycleData: Awaited<ReturnType<typeof searchCycleData>>, rules: Awaited<ReturnType<typeof searchRules>>, lineStats: Awaited<ReturnType<typeof computeLineBottlenecks>> = []) {
  let ctx = ''
  if (lineStats.length) {
    // 🔑 排在最前：问「各产线节拍」「哪条最快」时，答案直接在这张表里，
    // 不用模型自己从一堆设备数据里去归纳（归纳会归纳成"某道工序的跨线对比"）
    ctx += `【各产线瓶颈节拍 · 回答"产线整体多快/哪条快"必须用这张表】\n`
    ctx += `口径：产线瓶颈节拍 = 该产线最慢那道工序的等效节拍；并联组等效 = 1÷Σ(1/各台节拍)\n`
    for (const l of lineStats) {
      ctx += `${l.channel}`
      if (l.positioning) ctx += `(${l.positioning})`
      ctx += ` / ${l.model}: 瓶颈节拍 ${l.bottleneckCycle}s，卡在「${l.bottleneckStep}」`
      if (l.parallel) ctx += `（${l.parallel}，单台 ${l.units.join(' + ')}）`
      ctx += `，理论产出 ${l.outputPerHour} 件/时\n`
      ctx += `   该线各工序等效节拍：` + l.steps.map(x => `${x.name} ${x.equiv}s`).join('、') + `\n`
    }
    ctx += `\n`
  }

  ctx += `【规则层 · 老师傅通用手感】\n`
  if (rules.length > 0) {
    rules.forEach(r => { ctx += `${r.code} ${r.phenomenon} → 判断:${r.judgment} → 动作:${r.action}\n` })
  } else {
    ctx += `(无直接匹配规则)\n`
  }

  ctx += `\n【系统数据 · 节拍统计】\n`
  if (cycleData.length > 0) {
    for (const c of cycleData) {
      ctx += `${c.modelCode} / ${c.equipmentType} (${c.channelCode}): 节拍 ${c.minCycle}~${c.maxCycle}s, 均${c.avgCycle}s\n`
    }
  } else {
    ctx += `(无直接匹配数据)\n`
  }

  ctx += `\n【经验库 · 调试记录(老师傅经验)】\n`
  if (debugLogs.length > 0) {
    debugLogs.forEach(log => {
      ctx += `\n${log.recordNo} [${log.status}]:\n`
      ctx += `  通道: ${log.channelCode} / 设备: ${log.equipmentTypeName} (${log.equipmentCode})`
      if (log.modelCode) ctx += ` / 型号: ${log.modelCode}`
      ctx += `\n`
      ctx += `  参数改动: ${log.paramChange}\n`
      ctx += `  节拍变化: ${log.cycleTimeChange}\n`
      ctx += `  质量结果: ${log.qualityResult}\n`
      if (log.problemText && log.problemText !== '无' && log.problemText !== '—') ctx += `  遇到问题: ${log.problemText}\n`
      ctx += `  解决: ${log.solution}\n`
      if (log.note) ctx += `  备注: ${log.note}\n`
      ctx += `  调试人: ${log.debugger}\n`
    })
  } else {
    ctx += `(经验库暂无直接相关案例)\n`
  }
  return ctx
}

// 预置降级匹配
function findFallback(query: string): string | null {
  const q = query.toLowerCase()
  for (const f of FALLBACK_ANSWERS) {
    const matchCount = f.keys.filter(k => q.includes(k.toLowerCase())).length
    if (matchCount >= Math.ceil(f.keys.length * 0.5)) return f.a
  }
  return null
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { messages } = body as { messages: ChatMessage[] }

    const lastUserMsg = [...messages].reverse().find(m => m.role === 'user')
    if (!lastUserMsg) return NextResponse.json({ error: '无用户消息' }, { status: 400 })

    // 检索只认用户真正问的那句，不受看板上选中了什么的影响
    const question = stripContextPrefix(lastUserMsg.content)

    const [debugLogs, cycleData, rules, lineStats] = await Promise.all([
      searchDebugLogs(question),
      searchCycleData(question),
      searchRules(question),
      computeLineBottlenecks(),
    ])

    const context = buildContext(debugLogs, cycleData, rules, lineStats)

    const systemPrompt = `你是一个轴承制造工厂的"调机参谋"AI助手,服务对象是工艺工程师和设备调试人员。

你的能力:
1. 基于规则层(老师傅通用手感,如E1椭圆度超差先修砂轮)回答通用调机判断
2. 基于系统数据(各产线/型号/设备的节拍与工艺参数)回答节拍对比、最优参数查找
3. 基于经验库(调试记录,含成功和失败案例)回答"调某参数会遇到什么问题、怎么解决"
4. 给出有依据的建议,并引用具体案例来源(记录号如R0612)

回答要求:
- 用中文,简洁专业,直接给出可操作建议
- 引用具体数据时标注来源(如"根据R0612调试记录"或"规则E1")
- 如果经验库有失败案例,主动提示风险
- 如果数据不足,诚实说明,不要编造
- 涉及具体参数时给出数值和单位
- 🔑 分清两个口径,别混:
  · **产线节拍/整线节拍** = 该产线最慢那道工序的等效节拍(瓶颈决定整线)。
    用户问"几条产线的节拍分别是多少""哪条产线快""产线对比"时,答的是这个,
    直接引用【各产线瓶颈节拍】那张表,一条产线一行,别去列每台设备。
  · **设备节拍** = 单台设备加工一件的时间。只有用户明确问某台设备时才用。
- 并联组(内径磨×2/内沟磨×2)等效节拍 = 1÷Σ(1/各台节拍),几台同时出活产能相加。
  ⚠️ 不是"单台÷台数"——只有各台完全相同时才相等,实际数据里同组两台常常不同
- 用户消息里可能带"[当前查看:产线XX]"的上下文提示,那只是他此刻在看哪一屏,
  **不限制查询范围**。问全局就答全局,不要只答那一条产线
- 全程用"产线",不要用"通道"

重要:数据范围
- 当用户问"哪条产线""哪台设备""最慢/最快""瓶颈""排行"等全局性问题时,系统会检索所有产线所有设备的最新数据,你要基于全部数据回答,不要只回答当前选中的产线
- 当用户问具体某产线某设备时,系统会检索该产线该设备的数据
- 系统数据里的"节拍"是该产线该设备该型号最新月(2026-08)的实际节拍,来自调试员录入的调试记录,不是预设值
- 用户消息开头的"[当前查看:产线XX]"只是上下文提示,不是限制你只查该产线。除非用户明确问"当前/这条/本产线",否则都按全局回答

${context ? `\n以下是系统为你检索到的相关数据,请基于这些数据回答:\n\n${context}\n` : ''}`

    // 降级链：任意 OpenAI 兼容通道 → 预置问答
    //   → Z.ai 内置 SDK（只有还在 Z.ai 工作区里跑才有）
    //   → 预置问答。见 lib/llm.ts
    const llm = await llmChat([
      { role: 'system', content: systemPrompt },
      ...messages.map(m => ({ role: m.role as 'user' | 'assistant', content: m.content })),
    ])

    const reply = llm.reply || findFallback(lastUserMsg.content) || '抱歉,我暂时无法回答这个问题。'

    return NextResponse.json({
      reply,
      // 这句是模型生成的还是预置的 —— 演示被问"这是真 AI 吗"要答得出
      generatedBy: llm.provider ?? 'preset',
      sources: {
        debugLogs: debugLogs.slice(0, 4).map(l => ({
          recordNo: l.recordNo,
          channelCode: l.channelCode,
          equipmentTypeName: l.equipmentTypeName,
          modelCode: l.modelCode,
          status: l.status,
          solution: l.solution.slice(0, 80),
          debugger: l.debugger,
          debuggedAt: l.debuggedAt,
        })),
        cycleData: cycleData.slice(0, 4).map(c => ({
          modelCode: c.modelCode,
          equipmentType: c.equipmentType,
          minCycle: c.minCycle,
          avgCycle: c.avgCycle,
        })),
        rules: rules.slice(0, 3).map(r => ({
          code: r.code,
          phenomenon: r.phenomenon,
          action: r.action,
        })),
      },
    })
  } catch (e) {
    console.error('AI chat error:', e)
    const body = await req.json().catch(() => ({ messages: [] as ChatMessage[] }))
    const um = body.messages?.reverse().find((m: ChatMessage) => m.role === 'user')
    const fallback = findFallback(um?.content || '') || `基于检索数据:我找到了一些相关记录,但AI推理服务暂时不可用。您的问题是:"${um?.content || ''}"`
    return NextResponse.json({
      reply: fallback,
      sources: { debugLogs: [], cycleData: [], rules: [] },
    })
  }
}
