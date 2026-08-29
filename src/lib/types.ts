// 共享类型定义 v2.0

export interface ParamDefinition {
  id: string
  name: string
  defaultValue: string
  unit: string | null
  valueType: string
  minValue: number | null
  maxValue: number | null
  remark: string | null
}

export interface EquipmentTypeInfo {
  id: string
  name: string
  processOrder: number
  segment: string | null
  paramDefinitions: ParamDefinition[]
}

export interface ChannelEquipmentInfo {
  id: string
  equipmentCode: string
  processOrder: number
  segment: string | null
  parallelGroup: string | null
  cycleTime6802: number | null
  currentParams: Record<string, number>
  equipmentType: EquipmentTypeInfo
}

export interface ChannelInfo {
  id: string
  code: string
  name: string | null
  positioning: string | null
  models: ProductModelInfo[]
  equipments: ChannelEquipmentInfo[]
}

export interface ProductModelInfo {
  id: string
  code: string
  name: string | null
  size: string | null
  cycleFactor: number
}

export interface RuleInfo {
  id: string
  code: string
  phenomenon: string
  judgment: string
  action: string
}

export interface MetaData {
  channels: ChannelInfo[]
  models: ProductModelInfo[]
  equipmentTypes: EquipmentTypeInfo[]
  rules: RuleInfo[]
}

export interface CycleRecordInfo {
  id: string
  yearMonth: string
  cycleTime: number
  problemNote: string | null
  recorder: string
  params: { name: string; value: string; unit: string | null; valueType: string; minValue: number | null; maxValue: number | null }[]
}

export interface DebugLogInfo {
  id: string
  recordNo: string
  channelId: string
  channelCode: string
  channelName: string | null
  equipmentId: string
  equipmentCode: string
  equipmentTypeName: string
  processOrder: number
  modelCode: string | null
  paramChange: string
  cycleTimeChange: string
  qualityResult: string
  problemText: string
  solution: string
  status: string
  beforeParams: Record<string, string>
  afterParams: Record<string, string>
  beforeCycleTime: number | null
  afterCycleTime: number | null
  result: 'success' | 'partial' | 'fail'
  debugger: string
  debuggedAt: string
  note: string | null
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface AISource {
  debugLogs: {
    recordNo: string
    channelCode: string
    equipmentTypeName: string
    modelCode: string | null
    status: string
    solution: string
    debugger: string
    debuggedAt: string
  }[]
  cycleData: {
    modelCode: string
    equipmentType: string
    minCycle: number
    avgCycle: number
  }[]
  rules: { code: string; phenomenon: string; action: string }[]
}
