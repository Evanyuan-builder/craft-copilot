/**
 * 设备编号的生成与推断。
 *
 * 现场编号规则：`{产线码}-{类型缩写}{两位序号}`，例如 CH01-NG02。
 *
 * 🔴 缩写（DM/NJ/NG/WJ/WG/HT）没有存在数据库里 —— 它只硬编码在 seed.ts 里。
 * 所以这里从"同一设备类型在别的产线上已有的编号"反推：
 *   内圈沟道磨削机 → CH01-NG01 / CH02-NG01 / ... → 缩写 NG
 * 主场景是「照着现有产线复制一条新线」，源头一定存在，够用。
 *
 * 为什么不给 EquipmentType 加 shortCode 字段：那要改 schema + 迁移数据库，
 * 而 db/custom.db 是直接进库的演示数据，改了阿讯那边也得同步。
 * 反推零迁移成本，只有"凭空建一个从没出现过的设备类型"才推不出来，
 * 那种情况让用户自己填编号。
 */

/** 从一批已有编号里提取类型缩写。CH01-NG02 → NG */
export function inferShortCode(existingCodes: string[]): string | null {
  for (const code of existingCodes) {
    // 取最后一个横杠之后的部分，剥掉尾部数字
    const tail = code.split('-').pop() ?? ''
    const m = tail.match(/^([A-Za-z]+)\d*$/)
    if (m?.[1]) return m[1].toUpperCase()
  }
  return null
}

/** 没有参照时的兜底：按设备类型名生成一个缩写（拼音首字母做不到，用序号占位） */
export function fallbackShortCode(processOrder: number): string {
  return `EQ${processOrder}`
}

/**
 * 生成新编号。seq 从 1 开始，两位补零 —— 跟现有 CH01-NG01 对齐。
 */
export function buildEquipmentCode(channelCode: string, shortCode: string, seq: number): string {
  return `${channelCode}-${shortCode}${String(seq).padStart(2, '0')}`
}

/**
 * 把源产线的一台设备"翻译"到新产线上：换产线前缀，序号保持不变。
 * CH01-NG02 + CH04 → CH04-NG02
 * 认不出格式时退回到「新产线码 + 原编号去掉旧前缀」，不让它整条挂掉。
 */
export function retargetCode(sourceCode: string, newChannelCode: string): string {
  const idx = sourceCode.indexOf('-')
  if (idx < 0) return `${newChannelCode}-${sourceCode}`
  return `${newChannelCode}${sourceCode.slice(idx)}`
}
