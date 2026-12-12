import React, { useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  FolderKanban,
  Info,
  Library,
  Pencil,
  Plus,
  RotateCcw,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { NODE_LIBRARY_CATALOG, RF_PRESETS } from '../data/defaultGraph';
import {
  DagAnalysisResult,
  DspNode,
  DspProject,
  HardwareDiagnostics,
  PresetConfig,
  ProjectTemplateId,
} from '../types/dsp';
import { getPortAcceptedTypes } from '../dsp/dagValidator';

export type RailTab =
  | 'workspace'
  | 'library'
  | 'hardware'
  | 'presets'
  | 'inspector'
  | 'settings'
  | null;

interface LeftRailProps {
  activeTab: RailTab;
  selectedNode: DspNode | null;
  dagAnalysis: DagAnalysisResult;
  hardwareDiagnostics: HardwareDiagnostics;
  fftSmoothing: number;
  waterfallPalette: 'viridis' | 'plasma';
  projects: DspProject[];
  activeProjectId: string | null;
  projectSyncState: 'synced' | 'saving' | 'error';
  onToggleTab: (tab: RailTab) => void;
  onSpawnNode: (node: DspNode) => void;
  onOpenHardwareModal: () => void;
  onResetWorkspace: () => void;
  onCreateProject: (name: string, template: ProjectTemplateId) => Promise<void>;
  onSelectProject: (projectId: string) => Promise<void>;
  onRenameProject: (projectId: string, name: string) => Promise<void>;
  onDuplicateProject: (projectId: string) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onSelectPreset: (preset: PresetConfig) => void;
  onChangeFftSmoothing: (val: number) => void;
  onChangeWaterfallPalette: (pal: 'viridis' | 'plasma') => void;
}

const RAIL_ITEMS: Array<{ id: Exclude<RailTab, null>; label: string; icon: React.ReactNode }> = [
  { id: 'workspace', label: 'Workspace', icon: <FolderKanban size={18} strokeWidth={1.75} /> },
  { id: 'library', label: 'Node Library', icon: <Library size={18} strokeWidth={1.75} /> },
  { id: 'hardware', label: 'Hardware', icon: <Cpu size={18} strokeWidth={1.75} /> },
  { id: 'presets', label: 'Presets', icon: <Activity size={18} strokeWidth={1.75} /> },
  { id: 'inspector', label: 'Inspector', icon: <Info size={18} strokeWidth={1.75} /> },
  { id: 'settings', label: 'Settings', icon: <Settings size={18} strokeWidth={1.75} /> },
];

const PROJECT_TEMPLATES: Array<{ id: ProjectTemplateId; label: string; sub: string }> = [
  { id: 'wbfm_rds', label: 'WBFM + RDS', sub: '104.3 MHz • Stereo + RDS' },
  { id: 'nfm_squelch', label: 'NFM + Squelch', sub: '162.4 MHz • Narrowband FM' },
  { id: 'airband_am', label: 'Airband AM', sub: '118.5 MHz • AM + Voice BPF' },
  { id: 'fft_monitor', label: 'Spectrum Tap', sub: '433.9 MHz • Wideband FFT' },
];

export const LeftRail: React.FC<LeftRailProps> = ({
  activeTab,
  selectedNode,
  dagAnalysis,
  hardwareDiagnostics,
  fftSmoothing,
  waterfallPalette,
  projects,
  activeProjectId,
  projectSyncState,
  onToggleTab,
  onSpawnNode,
  onOpenHardwareModal,
  onResetWorkspace,
  onCreateProject,
  onSelectProject,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
  onSelectPreset,
  onChangeFftSmoothing,
  onChangeWaterfallPalette,
}) => {
  const [newProjectName, setNewProjectName] = useState('');
  const [newTemplate, setNewTemplate] = useState<ProjectTemplateId>('wbfm_rds');
  const [creatingProject, setCreatingProject] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingProject) return;
    setCreatingProject(true);
    try {
      const name = newProjectName.trim() || `RTL-SDR Project ${projects.length + 1}`;
      await onCreateProject(name, newTemplate);
      setNewProjectName('');
    } finally {
      setCreatingProject(false);
    }
  };

  const handleCommitRename = async (id: string) => {
    const trimmed = editingName.trim();
    setEditingId(null);
    if (!trimmed) return;
    await onRenameProject(id, trimmed);
  };

  return (
    <div className="relative flex h-full shrink-0 z-40">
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
        <div className="absolute left-[72px] top-3 w-[288px] max-h-[calc(100%-24px)] overflow-y-auto dsp-scroll rounded-[14px] bg-white/95 backdrop-blur-md border border-[#E2E8F0] shadow-[0_12px_32px_rgba(15,23,42,0.12)] p-3.5 z-50">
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
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[12px] font-semibold text-[#0F172A]">{item.title}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="px-1.5 py-[1px] rounded bg-slate-100 text-[9.5px] font-semibold text-slate-600 font-mono-tabular">
                        {item.ioSignature}
                      </span>
                      <Plus size={13} className="text-slate-400 group-hover:text-blue-600" />
                    </div>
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
            <div className="space-y-3 text-[12px]">
              <div className="flex items-center justify-between text-[10.5px] px-0.5">
                <span className="text-slate-500">Isolated SQLite Workspaces ({projects.length})</span>
                <span
                  className={`px-1.5 py-[1px] rounded font-semibold ${
                    projectSyncState === 'saving'
                      ? 'bg-amber-50 text-amber-700'
                      : projectSyncState === 'error'
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {projectSyncState === 'saving'
                    ? 'Saving...'
                    : projectSyncState === 'error'
                    ? 'Local Only'
                    : 'SQLite Synced'}
                </span>
              </div>

              {/* Create New Isolated Project */}
              <form
                onSubmit={handleCreateSubmit}
                className="p-2.5 rounded-[10px] bg-slate-50 border border-slate-200 space-y-2"
              >
                <div className="text-[11px] font-semibold text-slate-700">
                  New Isolated DSP Project
                </div>
                <input
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  maxLength={80}
                  placeholder={`RTL-SDR Project ${projects.length + 1}`}
                  className="w-full h-[30px] px-2.5 rounded-[7px] bg-white border border-slate-200 text-[11.5px] text-slate-900 focus:outline-none focus:border-indigo-400"
                />
                <div className="grid grid-cols-2 gap-1">
                  {PROJECT_TEMPLATES.map((tpl) => {
                    const activeTpl = newTemplate === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => setNewTemplate(tpl.id)}
                        title={tpl.sub}
                        className={`px-2 py-1 rounded-[6px] border text-left transition-colors cursor-pointer ${
                          activeTpl
                            ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <div className="text-[10.5px] font-semibold truncate">{tpl.label}</div>
                        <div className="text-[9px] opacity-80 truncate">{tpl.sub}</div>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="submit"
                  disabled={creatingProject}
                  className="w-full py-1.5 px-3 rounded-[8px] bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-[11.5px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus size={13} />
                  <span>{creatingProject ? 'Creating...' : 'Create Project'}</span>
                </button>
              </form>

              {/* Existing Isolated Projects */}
              <div className="space-y-1.5">
                {projects.map((proj) => {
                  const isCurrent = proj.id === activeProjectId;
                  const isEditing = editingId === proj.id;
                  const freqMhz = (proj.graph.centerFreqHz / 1e6).toFixed(3);
                  return (
                    <div
                      key={proj.id}
                      onClick={() => {
                        if (!isEditing && !isCurrent) {
                          void onSelectProject(proj.id);
                        }
                      }}
                      className={`p-2.5 rounded-[10px] border transition-colors ${
                        isCurrent
                          ? 'bg-indigo-50/60 border-indigo-300 shadow-xs'
                          : 'bg-white border-slate-200 hover:border-indigo-200 hover:bg-slate-50 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        {isEditing ? (
                          <div
                            className="flex items-center gap-1 flex-1 min-w-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="text"
                              autoFocus
                              value={editingName}
                              maxLength={80}
                              onChange={(e) => setEditingName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void handleCommitRename(proj.id);
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              className="flex-1 min-w-0 h-[24px] px-1.5 rounded border border-indigo-300 bg-white text-[11.5px] font-semibold text-slate-900 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => void handleCommitRename(proj.id)}
                              className="p-1 rounded bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
                              title="Save name"
                            >
                              <Check size={11} />
                            </button>
                          </div>
                        ) : (
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[12px] font-semibold text-[#0F172A] truncate">
                                {proj.name}
                              </span>
                              {isCurrent && (
                                <span className="px-1.5 py-[1px] rounded bg-indigo-600 text-white text-[9px] font-bold shrink-0">
                                  Active
                                </span>
                              )}
                            </div>
                            <div className="text-[10.5px] text-slate-500 font-mono-tabular mt-0.5">
                              {freqMhz} MHz • {proj.graph.nodes.length} nodes •{' '}
                              {proj.graph.wires.length} wires
                            </div>
                          </div>
                        )}

                        {!isEditing && (
                          <div
                            className="flex items-center gap-0.5 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(proj.id);
                                setEditingName(proj.name);
                              }}
                              title="Rename Project"
                              className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              <Pencil size={11} />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDuplicateProject(proj.id)}
                              title="Duplicate as Isolated Project"
                              className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                            >
                              <Copy size={11} />
                            </button>
                            <button
                              type="button"
                              disabled={projects.length <= 1}
                              onClick={() => void onDeleteProject(proj.id)}
                              title={
                                projects.length <= 1
                                  ? 'At least one project is required'
                                  : 'Delete Project'
                              }
                              className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 cursor-pointer"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={onResetWorkspace}
                className="w-full py-1.5 px-3 rounded-[8px] border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-[11px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <RotateCcw size={12} />
                <span>Reset Active Pipeline to Default</span>
              </button>
            </div>
          )}

          {activeTab === 'presets' && (
            <div className="space-y-2">
              {RF_PRESETS.map((preset) => {
                const modBadge =
                  preset.modulation === 'WBFM'
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : preset.modulation === 'NFM'
                    ? 'bg-violet-50 text-violet-700 border-violet-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200';
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectPreset(preset)}
                    className="w-full text-left p-2.5 rounded-[10px] border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[12px] font-semibold text-[#0F172A] truncate">
                        {preset.name}
                      </span>
                      <span
                        className={`px-1.5 py-[1px] rounded border text-[9.5px] font-semibold shrink-0 ${modBadge}`}
                      >
                        {preset.modulation}
                      </span>
                    </div>
                    <div className="text-[10.5px] text-slate-500 mt-0.5 leading-snug">
                      {preset.description}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {activeTab === 'inspector' && (
            <div className="space-y-2.5 text-[11.5px]">
              {/* Live DAG Validation Summary */}
              <div
                className={`p-2.5 rounded-[9px] border space-y-1.5 ${
                  dagAnalysis.status === 'error'
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : dagAnalysis.status === 'warning'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                <div className="flex items-center justify-between font-semibold text-[11px]">
                  <span className="flex items-center gap-1.5">
                    {dagAnalysis.status === 'error' ? (
                      <AlertCircle size={13} className="text-rose-600" />
                    ) : dagAnalysis.status === 'warning' ? (
                      <AlertTriangle size={13} className="text-amber-600" />
                    ) : (
                      <CheckCircle2 size={13} className="text-emerald-600" />
                    )}
                    DAG Flow Validation
                  </span>
                  <span className="font-mono-tabular text-[10px]">
                    {dagAnalysis.topologicalOrder.length} nodes
                  </span>
                </div>
                {dagAnalysis.issues.length === 0 ? (
                  <p className="text-[10.5px] opacity-90">
                    All interconnections valid & acyclic. Active demod:{' '}
                    {dagAnalysis.activeDemodKind ?? 'none'}.
                  </p>
                ) : (
                  <ul className="space-y-1 text-[10.5px]">
                    {dagAnalysis.issues.map((issue) => (
                      <li key={issue.id} className="leading-snug">
                        • {issue.message}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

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

                  <div className="p-2.5 rounded-[9px] bg-slate-50 border border-slate-200 space-y-1">
                    <div className="text-[10.5px] font-semibold text-slate-700">
                      Port Signal Contract
                    </div>
                    <div className="text-[10.5px] text-slate-600">
                      In:{' '}
                      {selectedNode.inputs.length === 0
                        ? 'None (Source)'
                        : selectedNode.inputs
                            .map((p) =>
                              getPortAcceptedTypes(p)
                                .map((t) => t.toUpperCase())
                                .join(' | ')
                            )
                            .join(', ')}
                    </div>
                    <div className="text-[10.5px] text-slate-600">
                      Out:{' '}
                      {selectedNode.outputs.length === 0
                        ? 'None (Sink / Decoder)'
                        : selectedNode.outputs.map((p) => p.signalType.toUpperCase()).join(', ')}
                    </div>
                  </div>

                  <div className="text-[11px] font-semibold text-slate-700 pt-0.5">Parameters</div>
                  <pre className="p-2 rounded-[8px] bg-[#0F172A] text-sky-300 font-mono-tabular text-[10.5px] overflow-x-auto">
                    {JSON.stringify(selectedNode.params, null, 2)}
                  </pre>
                </div>
              ) : (
                <p className="text-slate-500 text-[11px]">
                  Click any node on the canvas to inspect its live parameters and port contract.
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
