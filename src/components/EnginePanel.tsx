import React, { useEffect, useState } from 'react';
import { AnimePencilStyle, DrawStyle, EngineMode, InBetweenRenderMode, OnlineProvider } from '../types/studio';
import {
  Check,
  Cloud,
  Cpu,
  Download,
  HardDrive,
  Mic,
  Palette,
  PenTool,
  Settings2,
  ShieldCheck,
  Sparkles,
  Wand2,
} from 'lucide-react';

interface EnginePanelProps {
  engineMode: EngineMode;
  onlineProvider: OnlineProvider;
  offlinePacks: Record<string, boolean>;
  autoPrinciples: boolean;
  drawStyle: DrawStyle;
  pencilStyle: AnimePencilStyle;
  inbetweenRenderMode: InBetweenRenderMode;
  defaultBridgeCount: number;
  onChangeEngineMode: (m: EngineMode) => void;
  onChangeOnlineProvider: (p: OnlineProvider) => void;
  onToggleOfflinePack: (id: string) => void;
  onChangeAutoPrinciples: (v: boolean) => void;
  onChangeDrawStyle: (s: DrawStyle) => void;
  onChangePencilStyle: (s: AnimePencilStyle) => void;
  onChangeInbetweenRenderMode: (m: InBetweenRenderMode) => void;
  onChangeDefaultBridgeCount: (n: number) => void;
}

const OFFLINE_MODEL_PACKS = [
  {
    id: 'gemma-4bit',
    title: 'Gemma (4-bit Local Logic)',
    subtitle: 'বাংলা ও ইংরেজি ডিরেকশন + অটো প্রিন্সিপাল ও ফ্রেম-বাই-ফ্রেম ব্লকিং',
    sizeLabel: 'Built-in Local Engine (~on-device)',
    icon: Sparkles,
  },
  {
    id: 'rife-interp',
    title: 'RIFE Local Interpolation',
    subtitle: 'যেকোনো ২টি ফ্রেম সিলেক্ট করে অফলাইনে মাঝের ফ্রেম তৈরি ও শেপ প্রিজার্ভিং ওয়ার্প',
    sizeLabel: 'GPU / WebGL Ready',
    icon: HardDrive,
  },
  {
    id: 'whisper-base',
    title: 'Voice Speech Input',
    subtitle: 'মাইক দিয়ে সরাসরি বাংলা / ইংরেজি ভয়েস কমান্ড',
    sizeLabel: 'Browser Speech Engine',
    icon: Mic,
  },
];

const DRAW_STYLES: Array<{ id: DrawStyle; label: string; desc: string }> = [
  { id: 'cel-shaded', label: 'Cel-Shaded', desc: 'গ্রেডিয়েন্ট, শ্যাডো ও গ্লসি হাইলাইট' },
  { id: 'clean-ink', label: 'Clean Ink', desc: 'পরিষ্কার ফ্ল্যাট কালার ও ইংক আউটলাইন' },
  { id: 'sketch', label: 'Rough Sketch', desc: 'হালকা লাইন-আর্ট রাফ অ্যানিমেশন' },
];

const PENCIL_STYLES: Array<{ id: AnimePencilStyle; label: string; desc: string }> = [
  { id: 'genga', label: 'Genga (Key Pencil)', desc: 'হালকা নীল গাইড + ২B গ্রাফাইট পেন্সিল' },
  { id: 'douga', label: 'Douga (Clean Ink)', desc: 'পরিষ্কার অ্যানিমে ক্লিন-আপ ইংক লাইন' },
  { id: 'rough-pencil', label: 'Rough Sketch', desc: 'হ্যান্ড-ড্রন এক্সপ্রেসিভ রাফ পেন্সিল' },
];

export function EnginePanel({
  engineMode,
  onlineProvider,
  offlinePacks,
  autoPrinciples,
  drawStyle,
  pencilStyle,
  inbetweenRenderMode,
  defaultBridgeCount,
  onChangeEngineMode,
  onChangeOnlineProvider,
  onToggleOfflinePack,
  onChangeAutoPrinciples,
  onChangeDrawStyle,
  onChangePencilStyle,
  onChangeInbetweenRenderMode,
  onChangeDefaultBridgeCount,
}: EnginePanelProps) {
  const [health, setHealth] = useState<{
    geminiConfigured: boolean;
    openaiConfigured: boolean;
  } | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) =>
        setHealth({
          geminiConfigured: Boolean(d.geminiConfigured),
          openaiConfigured: Boolean(d.openaiConfigured),
        })
      )
      .catch(() => setHealth({ geminiConfigured: false, openaiConfigured: false }));
  }, []);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto studio-scroll bg-[#141519] text-white p-4 sm:p-6">
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Studio Admin & AI Intelligence Settings */}
        <div className="rounded-2xl bg-[#1C1E24] border border-white/10 p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Settings2 className="w-4 h-4 text-[#60A5FA]" />
              <span>Settings &amp; Studio Admin</span>
            </div>
            <span className="text-[11px] font-mono text-emerald-300 bg-emerald-500/15 border border-emerald-400/30 px-2 py-0.5 rounded-full">
              Auto-Analysis Ready
            </span>
          </div>

          {/* Auto-Principle Analysis Switch */}
          <div className="p-3 rounded-xl bg-black/25 border border-white/10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-violet-500/20 flex items-center justify-center shrink-0">
                <Wand2 className="w-4 h-4 text-violet-300" />
              </div>
              <div>
                <div className="text-xs font-semibold">Auto-Analyze Disney Principles</div>
                <div className="text-[11px] text-white/60">
                  ডিরেকশন বা ২টি ফ্রেম দেখে AI নিজেই সেরা ৩–৪টি প্রিন্সিপাল বেছে ড্রয়িং ও ব্লকিং করবে
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onChangeAutoPrinciples(!autoPrinciples)}
              className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                autoPrinciples
                  ? 'bg-[#2B7FF7] text-white'
                  : 'bg-white/10 text-white/70 hover:bg-white/20'
              }`}
            >
              {autoPrinciples ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* AI Drawing Quality / Style */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white/85">
              <Palette className="w-3.5 h-3.5 text-amber-300" />
              <span>AI Drawing Style &amp; Quality</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {DRAW_STYLES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => onChangeDrawStyle(st.id)}
                  className={`p-2.5 rounded-xl border text-left transition-all ${
                    drawStyle === st.id
                      ? 'bg-[#2B7FF7]/20 border-[#2B7FF7]'
                      : 'bg-black/25 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="text-xs font-bold">{st.label}</div>
                  <div className="text-[10px] text-white/60 mt-0.5">{st.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Anime Pencil Frame-by-Frame Mode */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white/85">
              <PenTool className="w-3.5 h-3.5 text-emerald-300" />
              <span>In-Between Frame Style (Anime Pencil vs Morph)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChangeInbetweenRenderMode('anime-pencil')}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  inbetweenRenderMode === 'anime-pencil'
                    ? 'bg-emerald-500/20 border-emerald-400'
                    : 'bg-black/25 border-white/10 hover:border-white/25'
                }`}
              >
                <div className="text-xs font-bold">Anime Pencil (Articulated)</div>
                <div className="text-[10px] text-white/60 mt-0.5">
                  হাত-কব্জি-আঙুল বাঁকা ও মাথা ঘোরানোসহ আসল পেন্সিল ফ্রেম ড্রয়িং
                </div>
              </button>
              <button
                type="button"
                onClick={() => onChangeInbetweenRenderMode('sdf-morph')}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  inbetweenRenderMode === 'sdf-morph'
                    ? 'bg-[#2B7FF7]/20 border-[#2B7FF7]'
                    : 'bg-black/25 border-white/10 hover:border-white/25'
                }`}
              >
                <div className="text-xs font-bold">SDF Single-Line Morph</div>
                <div className="text-[10px] text-white/60 mt-0.5">
                  কাস্টম আঁকা স্কেচের জন্য দ্রুত অফলাইন শেপ-মর্ফ
                </div>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              {PENCIL_STYLES.map((ps) => (
                <button
                  key={ps.id}
                  type="button"
                  onClick={() => onChangePencilStyle(ps.id)}
                  className={`p-2 rounded-xl border text-left transition-all ${
                    pencilStyle === ps.id
                      ? 'bg-sky-500/20 border-sky-400'
                      : 'bg-black/25 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="text-[11px] font-bold">{ps.label}</div>
                  <div className="text-[10px] text-white/55 mt-0.5">{ps.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Default Bridge Frame Count */}
          <div className="p-3 rounded-xl bg-black/25 border border-white/10 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold">Default Pair-Bridge Frames (A↔B)</div>
              <div className="text-[11px] text-white/60">
                যেকোনো ২টি ফ্রেম সিলেক্ট করে মাঝখানে কয়টি নতুন ফ্রেম জেনারেট হবে
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onChangeDefaultBridgeCount(Math.max(1, defaultBridgeCount - 1))}
                className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-sm font-bold"
              >
                -
              </button>
              <span className="w-7 text-center font-mono text-sm font-bold">{defaultBridgeCount}</span>
              <button
                type="button"
                onClick={() => onChangeDefaultBridgeCount(Math.min(12, defaultBridgeCount + 1))}
                className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-sm font-bold"
              >
                +
              </button>
            </div>
          </div>
        </div>

        {/* Offline vs Online Mode Toggle */}
        <div className="rounded-2xl bg-[#1C1E24] border border-white/10 p-4 space-y-3">
          <div className="text-sm font-bold">Engine Mode</div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onChangeEngineMode('offline')}
              className={`p-3.5 rounded-xl border text-left transition-all flex items-start gap-3 ${
                engineMode === 'offline'
                  ? 'bg-emerald-500/18 border-emerald-400 ring-1 ring-emerald-400/60'
                  : 'bg-black/25 border-white/10 hover:border-white/25'
              }`}
            >
              <Cpu className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-bold">Offline (On-Device)</div>
                <div className="text-[11px] text-white/65 mt-0.5">
                  ইন্টারনেট ছাড়াই ফোনের প্রসেসর ও GPU দিয়ে ড্রয়িং, ব্লকিং ও কমান্ড চালান
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onChangeEngineMode('online')}
              className={`p-3.5 rounded-xl border text-left transition-all flex items-start gap-3 ${
                engineMode === 'online'
                  ? 'bg-[#2B7FF7]/20 border-[#2B7FF7] ring-1 ring-[#2B7FF7]/60'
                  : 'bg-black/25 border-white/10 hover:border-white/25'
              }`}
            >
              <Cloud className="w-5 h-5 text-[#60A5FA] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-bold">Online (Cloud AI)</div>
                <div className="text-[11px] text-white/65 mt-0.5">
                  Gemini অথবা ChatGPT (OpenAI) দিয়ে ভেক্টর ড্রয়িং ও ইন-বিটুইন প্ল্যানিং
                </div>
              </div>
            </button>
          </div>
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-400/25 space-y-1.5">
            <div className="text-[11px] font-bold text-emerald-300">
              Offline ↔ Online Full Feature Parity
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[10px] text-white/75">
              <span>• Anime Pencil (Genga / Douga / Rough)</span>
              <span>• Auto 3–4 Disney Principles Analysis</span>
              <span>• Frame A↔B Motion &amp; Direction Tracking</span>
              <span>• Bending Wrists, Fingers &amp; Head Turns</span>
              <span>• Continuous Pair-Bridge Timeline</span>
              <span>• Bengali / English AI Director &amp; Voice</span>
            </div>
          </div>
        </div>

        {/* Offline Model Packs */}
        <div className="rounded-2xl bg-[#1C1E24] border border-white/10 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold">Offline Model Packs</span>
            <span className="text-[11px] text-white/55">ফোনের স্টোরেজ ও GPU</span>
          </div>
          <div className="space-y-2.5">
            {OFFLINE_MODEL_PACKS.map((pack) => {
              const Icon = pack.icon;
              const enabled = Boolean(offlinePacks[pack.id]);
              return (
                <div
                  key={pack.id}
                  className="p-3 rounded-xl bg-black/25 border border-white/10 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4 text-emerald-300" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{pack.title}</div>
                      <div className="text-[11px] text-white/60 leading-snug">{pack.subtitle}</div>
                      <div className="text-[10px] font-mono text-white/45 mt-0.5">{pack.sizeLabel}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleOfflinePack(pack.id)}
                    className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      enabled
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                        : 'bg-white/10 hover:bg-white/20 text-white'
                    }`}
                  >
                    {enabled ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Ready
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        Enable
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Online Cloud Providers (Server-side secrets only) */}
        <div className="rounded-2xl bg-[#1C1E24] border border-white/10 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold">Online AI Provider Status</span>
            <ShieldCheck className="w-4 h-4 text-[#60A5FA]" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                onChangeOnlineProvider('gemini');
                onChangeEngineMode('online');
              }}
              className={`p-3.5 rounded-xl border text-left transition-all ${
                onlineProvider === 'gemini'
                  ? 'bg-[#2B7FF7]/20 border-[#2B7FF7]'
                  : 'bg-black/25 border-white/10 hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">Gemini (gemini-helium)</span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                    health?.geminiConfigured
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {health?.geminiConfigured ? 'Connected' : 'Not set'}
                </span>
              </div>
              <div className="text-[11px] text-white/60 mt-1">
                বাংলা ও ছবি দেখে অটো-প্রিন্সিপাল ড্রয়িং ও ইন-বিটুইন প্ল্যানিং
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                onChangeOnlineProvider('openai');
                onChangeEngineMode('online');
              }}
              className={`p-3.5 rounded-xl border text-left transition-all ${
                onlineProvider === 'openai'
                  ? 'bg-[#2B7FF7]/20 border-[#2B7FF7]'
                  : 'bg-black/25 border-white/10 hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">ChatGPT (gpt-4o-mini)</span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                    health?.openaiConfigured
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {health?.openaiConfigured ? 'Connected' : 'Not set'}
                </span>
              </div>
              <div className="text-[11px] text-white/60 mt-1">
                ডিরেকশন অ্যানালাইসিস ও ভেক্টর JSON ব্লকিং অ্যাকশন
              </div>
            </button>
          </div>

          <p className="text-[11px] text-white/55 bg-black/25 rounded-xl px-3 py-2 border border-white/10">
            নিরাপত্তার কারণে API Key অ্যাপের ভেতরে বা কোনো পাসওয়ার্ড বক্সে নেওয়া হয় না। প্ল্যাটফর্মের **Settings &gt; Secrets** এ `GEMINI_API_KEY` বা `OPENAI_API_KEY` যুক্ত করলেই সার্ভার থেকে স্বয়ংক্রিয়ভাবে কানেক্ট হবে।
          </p>
        </div>
      </div>
    </div>
  );
}
