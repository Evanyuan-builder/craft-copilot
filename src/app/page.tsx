'use client'

import { useState, useEffect } from 'react'
import { DashboardView } from '@/components/dashboard-view'
import { DebugView } from '@/components/debug-view'
import { AdminView } from '@/components/admin-view'
import { AIAssistantWidget } from '@/components/ai-assistant-widget'
import { Gauge, Wrench, Settings, Cog } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { MetaData } from '@/lib/types'
import { api } from '@/lib/api'

type View = 'dashboard' | 'debug' | 'admin'

export default function Home() {
  const [view, setView] = useState<View>('dashboard')
  const [globalMeta, setGlobalMeta] = useState<MetaData | null>(null)
  const [context, setContext] = useState<{
    channelId?: string
    channelCode?: string
    equipmentId?: string
    equipmentName?: string
    modelId?: string
    modelCode?: string
  }>({})

  // 全局加载 meta,所有 view 共享
  useEffect(() => {
    fetch(api('/api/meta')).then(r => r.json()).then(setGlobalMeta)
  }, [])

  const navItems: { key: View; label: string; icon: typeof Gauge }[] = [
    { key: 'dashboard', label: '产线看板', icon: Gauge },
    { key: 'debug', label: '调试记录', icon: Wrench },
    { key: 'admin', label: '系统管理', icon: Settings },
  ]

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-br from-zinc-50 via-white to-emerald-50/30">
      <header className="sticky top-0 z-40 border-b border-zinc-200/60 bg-white/80 backdrop-blur-xl shadow-sm">
        <div className="max-w-7xl mx-auto flex h-16 items-center px-4 md:px-6 gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/20">
              <Cog className="h-5 w-5" />
            </div>
            <div className="flex flex-col leading-tight">
              <span className="text-base font-bold text-zinc-900 tracking-tight">工艺智能助理</span>
              <span className="text-[10px] text-zinc-500 font-medium">轴承产线 · 调机经验库</span>
            </div>
          </div>
          <nav className="ml-auto hidden md:flex items-center gap-1">
            {navItems.map(item => (
              <button
                key={item.key}
                onClick={() => setView(item.key)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition-all',
                  view === item.key
                    ? 'bg-emerald-600 text-white shadow-md shadow-emerald-500/20'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
                )}
              >
                <item.icon className="h-4 w-4" />
                {item.label}
              </button>
            ))}
          </nav>
          {(view === 'dashboard' && (context.channelCode || context.modelCode)) && (
            <div className="ml-auto md:ml-2 hidden lg:flex items-center gap-1.5 text-xs">
              {context.channelCode && <span className="rounded-md bg-emerald-50 text-emerald-700 px-2 py-1 font-mono">{context.channelCode}</span>}
              {context.equipmentName && <span className="rounded-md bg-zinc-100 text-zinc-600 px-2 py-1">{context.equipmentName}</span>}
              {context.modelCode && <span className="rounded-md bg-zinc-100 text-zinc-600 px-2 py-1 font-mono">{context.modelCode}</span>}
            </div>
          )}
        </div>
        <nav className="md:hidden flex items-center border-t border-zinc-200/60 bg-white">
          {navItems.map(item => (
            <button
              key={item.key}
              onClick={() => setView(item.key)}
              className={cn(
                'flex-1 inline-flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium transition-colors',
                view === item.key ? 'text-emerald-600' : 'text-zinc-500'
              )}
            >
              <item.icon className="h-4 w-4" />
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="flex-1 w-full">
        {view === 'dashboard' && <DashboardView onContextChange={setContext} />}
        {view === 'debug' && <DebugView meta={globalMeta} />}
        {view === 'admin' && <AdminView />}
      </main>

      <footer className="mt-auto border-t border-zinc-200/60 bg-white/60 py-3 text-center text-xs text-zinc-400">
        工艺智能助理 · 轴承产线调机经验库 · 黑客松赛道二·装备制造
      </footer>

      {/* 全局 AI 助手浮窗 */}
      <AIAssistantWidget context={context} />
    </div>
  )
}
