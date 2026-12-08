import React from 'react';
import {
  Activity,
  Cpu,
  Info,
  LayoutGrid,
  Library,
  Plus,
  Settings,
  X,
} from 'lucide-react';
import { NODE_LIBRARY_CATALOG, RF_PRESETS } from '../data/defaultGraph';
import { DspNode, HardwareDiagnostics, PresetConfig } from '../types/dsp';

export type RailTab =
  | 'library'
  | 'hardware'
  | 'workspace'
  | 'presets'
  | 'inspector'
  | 'settings'
  | null;

interface LeftRailProps {
  activeTab: RailTab;
  selectedNode: DspNode | null;
  hardwareDiagnostics: HardwareDiagnostics;
  fftSmoothing: number;
  waterfallPalette: 'viridis' | 'plasma';
  onToggleTab: (tab: RailTab) => void;
  onSpawnNode: (node: DspNode) => void;
  onOpenHardwareModal: () => void;
  onResetWorkspace: () => void;
  onSelectPreset: (preset: PresetConfig) => void;
  onChangeFftSmoothing: (val: number) => void;
  onChangeWaterfallPalette: (pal: 'viridis' | 'plasma') => void;
}

const RAIL_ITEMS: Array<{ id: Exclude<RailTab, null>; label: string; icon: React.ReactNode }> = [
  { id: 'library', label: 'Node Library', icon: <Library size={18} strokeWidth={1.75} /> },
  { id: 'hardware', label: 'Hardware', icon: <Cpu size={18} strokeWidth={1.75} /> },
  { id: 'workspace', label: 'Workspace', icon: <LayoutGrid size={18} strokeWidth={1.75} /> },
  { id: 'presets', label: 'Presets', icon: <Activity size={18} strokeWidth={1.75} /> },
  { id: 'inspector', label: 'Inspector', icon: <Info size={18} strokeWidth={1.75} /> },
  { id: 'settings', label: 'Settings', icon: <Settings size={18} strokeWidth={1.75} /> },
];

export const LeftRail: React.FC<LeftRailProps> = ({
  activeTab,
  selectedNode,
  hardwareDiagnostics,
  fftSmoothing,
  waterfallPalette,
  onToggleTab,
  onSpawnNode,
  onOpenHardwareModal,
  onResetWorkspace,
  onSelectPreset,
  onChangeFftSmoothing,
  onChangeWaterfallPalette,
}) => {
  return (
    <div className="relative flex h-full shrink-0 z-30">
      <aside className="w-[64px] h-full bg-[#FFFFFF] border-r border-[#E2E8F0] py-3 flex flex-col items-center gap-3.5 shrink-0">
        {RAIL_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onToggleTab(isActive ? null : item.id)}
              className={`w-[54px] py-1.5 rounded-[10px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#EEF2FF] text-[#4F46E5]'
                  : 'text-[#475569] hover:bg-slate-50 hover:text-[#0F172A]'
              }`}
            >
              {item.icon}
              <span className="text-[9.5px] font-medium leading-tight text-center tracking-[-0.01em]">
                {item.label}
              </span>
            </button>
          );
        })}
      </aside>

      {activeTab && (
        <div className="absolute left-[72px] top-3 w-[276px] max-h-[calc(100%-24px)] overflow-y-auto dsp-scroll rounded-[14px] bg-white/95 backdrop-blur-md border border-[#E2E8F0] shadow-[0_12px_32px_rgba(15,23,42,0.12)] p-3.5 z-40">
          <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-slate-100">
            <h3 className="text-[13px] font-bold text-[#0F172A] capitalize">
              {RAIL_ITEMS.find((r) => r.id === activeTab)?.label}
            </h3>
            <button
              type="button"
              onClick={() => onToggleTab(null)}
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X size={14} />
            </button>
          </div>

          {activeTab === 'library' && (
            <div className="space-y-2">
              <p className="text-[11px] text-slate-500 pb-1">
                Click any DSP block to spawn it onto the node canvas.
              </p>
              {NODE_LIBRARY_CATALOG.map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  onClick={() => {
                    const offset = Math.floor(Math.random() * 60);
                    onSpawnNode(item.createNode(440 + offset, 120 + offset));
                  }}
                  className="w-full text-left p-2.5 rounded-[10px] border border-slate-200 hover:border-blue-300 hover:bg-blue-50/30 transition-colors group"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-[#0F172A]">{item.title}</span>
                    <Plus size={13} className="text-slate-400 group-hover:text-blue-600" />
                  </div>
                  <p className="text-[10.5px] text-slate-500 mt-0.5 leading-snug">
                    {item.description}
                  </p>
                </button>
              ))}
            </div>
          )}

          {activeTab === 'hardware' && (
            <div className="space-y-3 text-[12px]">
              <div className="p-2.5 rounded-[10px] bg-slate-50 border border-slate-200 space-y-1">
                <div className="text-[10.5px] font-semibold text-slate-500">WebUSB Hardware</div>
                <div className="font-semibold text-[#0F172A]">{hardwareDiagnostics.deviceName}</div>
                <div className="text-[11px] text-slate-600">{hardwareDiagnostics.tunerChip}</div>
              </div>
              <button
                type="button"
                onClick={onOpenHardwareModal}
                className="w-full py-2 px-3 rounded-[9px] bg-[#2563EB] hover:bg-blue-700 text-white font-semibold text-[12px] transition-colors"
              >
                Configure RTL-SDR WebUSB
              </button>
            </div>
          )}

          {activeTab === 'workspace' && (
            <div className="space-y-2.5 text-[12px]">
              <p className="text-[11px] text-slate-500">
                Manage canvas topology, reset positions, or wire custom signal chains.
              </p>
              <button
                type="button"
                onClick={onResetWorkspace}
                className="w-full py-2 px-3 rounded-[9px] bg-slate-900 hover:bg-slate-800 text-white font-semibold text-[12px] transition-colors"
              >
                Reset to Default 7-Node Graph
              </button>
            </div>
          )}

          {activeTab === 'presets' && (
            <div className="space-y-2">
              {RF_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectPreset(preset)}
                  className="w-full text-left p-2.5 rounded-[10px] border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 transition-colors"
                >
                  <div className="text-[12px] font-semibold text-[#0F172A]">{preset.name}</div>
                  <div className="text-[10.5px] text-slate-500 mt-0.5">{preset.description}</div>
                </button>
              ))}
            </div>
          )}

          {activeTab === 'inspector' && (
            <div className="space-y-2 text-[11.5px]">
              {selectedNode ? (
                <div className="space-y-2">
                  <div className="p-2.5 rounded-[9px] bg-slate-50 border border-slate-200">
                    <div className="font-semibold text-[#0F172A]">{selectedNode.title}</div>
                    <div className="text-[10.5px] text-slate-500 font-mono-tabular mt-0.5">
                      ID: {selectedNode.id}
                    </div>
                    <div className="text-[10.5px] text-slate-500 font-mono-tabular">
                      Position: ({selectedNode.x}, {selectedNode.y})
                    </div>
                  </div>
                  <div className="text-[11px] font-semibold text-slate-700 pt-1">Parameters</div>
                  <pre className="p-2 rounded-[8px] bg-[#0F172A] text-sky-300 font-mono-tabular text-[10.5px] overflow-x-auto">
                    {JSON.stringify(selectedNode.params, null, 2)}
                  </pre>
                </div>
              ) : (
                <p className="text-slate-500">
                  Click any node on the canvas to inspect its live parameters and port configuration.
                </p>
              )}
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="space-y-3 text-[12px]">
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-600">FFT EMA Smoothing</span>
                  <span className="font-mono-tabular font-semibold">
                    {Math.round(fftSmoothing * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={85}
                  value={Math.round(fftSmoothing * 100)}
                  onChange={(e) => onChangeFftSmoothing(Number(e.target.value) / 100)}
                  className="w-full dsp-slider-indigo"
                />
              </div>
              <div>
                <div className="text-[11px] text-slate-600 mb-1.5">Waterfall Colormap</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['viridis', 'plasma'] as const).map((pal) => (
                    <button
                      key={pal}
                      type="button"
                      onClick={() => onChangeWaterfallPalette(pal)}
                      className={`py-1.5 rounded-[7px] border text-[11.5px] font-medium capitalize ${
                        waterfallPalette === pal
                          ? 'bg-indigo-50 border-indigo-300 text-indigo-700 font-semibold'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      {pal}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
