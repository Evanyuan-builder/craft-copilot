/**
 * LLM 调用 —— 三级降级，任何一级挂了都不影响演示。
 *
 *   ① 任意 OpenAI 兼容接口（官方 API / 中转站 / 本地推理服务）
 *   ② 预置问答（调用方自己兜底）
 *
 * 这套东西最初长在一个托管工作区里，AI 只能走那家的内置 SDK，
 * 换任何一台机器部署 AI 这块就直接废。改走标准 OpenAI 口之后，
 * 本机、工厂内网服务器、客户现场都能跑，换通道只改环境变量，代码不动。
 *
 * 断网或没配 key 时会落到 ②，界面照常可演 —— 车间网络不稳是常态，
 * 这条降级链是按"现场一定会断一次"设计的。
 */

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

const MODEL = process.env.LLM_MODEL || process.env.GUIKE_MODEL || 'claude-opus-4-8'
// 带完整检索上下文的问题实测要 20~40s，超时设 25s 会把它们全卡掉。
// 演示时宁可等，也别静默退化成预置问答（那会让人以为 AI 是假的）。
const TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS || 75000)

export interface LLMResult {
  reply: string | null
  /** 哪一级答的，前端可以据此标注"AI 生成"还是"预置答案" */
  provider: 'guike' | null
  error?: string
}

/** ① 标准 OpenAI 兼容口，任何机器都能跑 */
async function callGuike(messages: LLMMessage[]): Promise<LLMResult | null> {
  const base = process.env.LLM_BASE_URL || process.env.GUIKE_BASE_URL
  const key = process.env.LLM_API_KEY || process.env.GUIKE_API_KEY
  if (!base || !key) return null

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const r = await fetch(`${base.replace(/\/$/, '')}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: MODEL, max_tokens: 900, messages }),
      signal: ctrl.signal,
    })
    if (!r.ok) return { reply: null, provider: null, error: `guike ${r.status}` }
    const d = await r.json()
    const reply = d?.choices?.[0]?.message?.content
    return reply ? { reply, provider: 'guike' } : { reply: null, provider: null, error: 'guike empty' }
  } catch (e) {
    return { reply: null, provider: null, error: `guike ${(e as Error).name}` }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * 按顺序试，第一个给出内容的赢。全挂了返回 reply=null，
 * 调用方落到自己的预置问答。
 */
export async function chat(messages: LLMMessage[]): Promise<LLMResult> {
  const errors: string[] = []

  for (const fn of [callGuike]) {
    const r = await fn(messages)
    if (r?.reply) return r
    if (r?.error) errors.push(r.error)
  }
  return { reply: null, provider: null, error: errors.join('; ') || 'no provider' }
}

/** 给前端显示用：现在挂着哪条通道（不暴露 key） */
export function llmStatus() {
  const base = process.env.LLM_BASE_URL || process.env.GUIKE_BASE_URL
  const key = process.env.LLM_API_KEY || process.env.GUIKE_API_KEY
  if (base && key) {
    return { provider: 'guike' as const, model: MODEL, label: 'AI 在线' }
  }
  return { provider: null, model: null, label: '预置问答模式' }
}
