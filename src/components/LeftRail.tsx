import React, { useMemo, useState } from 'react';
import {
  Activity,
  Bookmark,
  Check,
  Copy,
  Cpu,
  FolderKanban,
  Library,
  Pencil,
  Plus,
  Radar,
  RotateCcw,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  NODE_LIBRARY_CATALOG,
  NODE_LIBRARY_GROUPS,
  NodeLibraryGroup,
  RF_PRESETS,
} from '../data/defaultGraph';
import { NODE_GROUP_THEME, renderDspNodeIcon } from './nodeVisuals';
import {
  DspNode,
  DspProject,
  FrequencyBookmark,
  HardwareDiagnostics,
  PresetConfig,
  ProjectTemplateId,
  ScannerHit,
} from '../types/dsp';

export type RailTab =
  | 'workspace'
  | 'library'
  | 'hardware'
  | 'presets'
  | 'scanner'
  | null;

interface LeftRailProps {
  activeTab: RailTab;
  hardwareDiagnostics: HardwareDiagnostics;
  projects: DspProject[];
  activeProjectId: string | null;
  projectSyncState: 'synced' | 'saving' | 'error';
  centerFreqHz: number;
  bandwidthHz: number;
  bookmarks: FrequencyBookmark[];
  scannerActive: boolean;
  scannerProgressPct: number;
  scannerCurrentHz: number;
  scannerStartMhz: number;
  scannerStopMhz: number;
  scannerStepKhz: number;
  scannerSquelchDbm: number;
  scannerHits: ScannerHit[];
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
  onAddBookmark: (label: string, notes?: string) => void;
  onSelectBookmark: (bookmark: FrequencyBookmark) => void;
  onDeleteBookmark: (bookmarkId: string) => void;
  onUpdateScannerConfig: (patch: {
    startMhz?: number;
    stopMhz?: number;
    stepKhz?: number;
    squelchDbm?: number;
  }) => void;
  onStartScanner: () => void;
  onStopScanner: () => void;
  onTuneFreqHz: (hz: number) => void;
}

const RAIL_ITEMS: Array<{ id: Exclude<RailTab, null>; label: string; icon: React.ReactNode }> = [
  { id: 'workspace', label: 'Workspace', icon: <FolderKanban size={18} strokeWidth={1.75} /> },
  { id: 'library', label: 'Node Library', icon: <Library size={18} strokeWidth={1.75} /> },
  { id: 'scanner', label: 'Scanner', icon: <Radar size={18} strokeWidth={1.75} /> },
  { id: 'hardware', label: 'Hardware', icon: <Cpu size={18} strokeWidth={1.75} /> },
  { id: 'presets', label: 'Presets', icon: <Activity size={18} strokeWidth={1.75} /> },
];

const PROJECT_TEMPLATES: Array<{ id: ProjectTemplateId; label: string; sub: string }> = [
  { id: 'wbfm_rds', label: 'WBFM + RDS', sub: '104.3 MHz • Stereo + RDS' },
  { id: 'nfm_squelch', label: 'NFM + Squelch', sub: '162.4 MHz • Narrowband FM' },
  { id: 'airband_am', label: 'Airband AM', sub: '118.5 MHz • AM + Voice BPF' },
  { id: 'fft_monitor', label: 'Spectrum Tap', sub: '433.9 MHz • Wideband FFT' },
  { id: 'noaa_apt', label: 'NOAA APT + Map', sub: '137.1 MHz • APT + Orbit Map' },
  { id: 'ais_map', label: 'AIS Ship Radar', sub: '161.975 MHz • GMSK + Map' },
  { id: 'adsb_map', label: 'ADS-B 1090 Map', sub: '1090 MHz • Radar + Map' },
];

export const LeftRail: React.FC<LeftRailProps> = ({
  activeTab,
  hardwareDiagnostics,
  projects,
  activeProjectId,
  projectSyncState,
  centerFreqHz,
  bandwidthHz,
  bookmarks,
  scannerActive,
  scannerProgressPct,
  scannerCurrentHz,
  scannerStartMhz,
  scannerStopMhz,
  scannerStepKhz,
  scannerSquelchDbm,
  scannerHits,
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
  onAddBookmark,
  onSelectBookmark,
  onDeleteBookmark,
  onUpdateScannerConfig,
  onStartScanner,
  onStopScanner,
  onTuneFreqHz,
}) => {
  const [newProjectName, setNewProjectName] = useState('');
  const [newTemplate, setNewTemplate] = useState<ProjectTemplateId>('wbfm_rds');
  const [creatingProject, setCreatingProject] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [libSearch, setLibSearch] = useState('');
  const [libGroup, setLibGroup] = useState<NodeLibraryGroup>('all');
  const [bookmarkLabel, setBookmarkLabel] = useState('');

  const filteredLibrary = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    return NODE_LIBRARY_CATALOG.filter((item) => {
      if (libGroup !== 'all' && item.group !== libGroup) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.kind.toLowerCase().includes(q)
      );
    });
  }, [libSearch, libGroup]);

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
        <div className="absolute left-[72px] top-3 w-[328px] max-h-[calc(100%-24px)] overflow-y-auto dsp-scroll rounded-[14px] bg-white/95 backdrop-blur-md border border-[#E2E8F0] shadow-[0_12px_32px_rgba(15,23,42,0.12)] p-3.5 z-50">
          <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-slate-100">
            <h3 className="text-[13px] font-bold text-[#0F172A] capitalize">
              {RAIL_ITEMS.find((r) => r.id === activeTab)?.label}
            </h3>
            <button
              type="button"
              onClick={() => onToggleTab(null)}
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>

          {activeTab === 'library' && (
            <div className="space-y-2.5">
              <div className="relative">
                <Search
                  size={13}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={libSearch}
                  onChange={(e) => setLibSearch(e.target.value)}
                  placeholder={`Search ${NODE_LIBRARY_CATALOG.length} DSP blocks...`}
                  className="w-full h-[30px] pl-7 pr-2.5 rounded-[8px] border border-slate-200 bg-slate-50 text-[11.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-300"
                />
              </div>

              <div className="flex flex-wrap gap-1 p-1 rounded-[8px] bg-slate-100">
                {NODE_LIBRARY_GROUPS.map((grp) => {
                  const active = libGroup === grp.id;
                  const gTheme = grp.id !== 'all' ? NODE_GROUP_THEME[grp.id] : null;
                  return (
                    <button
                      key={grp.id}
                      type="button"
                      onClick={() => setLibGroup(grp.id)}
                      className={`px-2 py-1 rounded-[6px] text-[10.5px] font-medium transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                        active
                          ? 'bg-white text-slate-900 font-semibold shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {gTheme && (
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: gTheme.dotColor }}
                        />
                      )}
                      <span>{grp.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="text-[10.5px] text-slate-400 px-0.5">
                Showing {filteredLibrary.length} of {NODE_LIBRARY_CATALOG.length} blocks · Click to spawn
              </div>

              <div className="space-y-1.5">
                {filteredLibrary.map((item) => {
                  const gTheme = NODE_GROUP_THEME[item.group];
                  return (
                    <button
                      key={item.kind}
                      type="button"
                      onClick={() => {
                        const offset = Math.floor(Math.random() * 60);
                        onSpawnNode(item.createNode(440 + offset, 120 + offset));
                      }}
                      style={{
                        borderColor: gTheme.borderTint,
                        borderLeftColor: gTheme.accentHex,
                        borderLeftWidth: 3,
                      }}
                      className="w-full text-left p-2.5 rounded-[10px] border bg-white hover:bg-slate-50/80 transition-all group cursor-pointer"
                    >
                      <div className="flex items-start gap-2.5">
                        <div
                          style={{
                            backgroundColor: gTheme.bgTint,
                            borderColor: gTheme.borderTint,
                          }}
                          className="w-7 h-7 rounded-[8px] border flex items-center justify-center shrink-0 mt-0.5"
                        >
                          {renderDspNodeIcon(item.kind, gTheme.accentHex, 14)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[12px] font-semibold text-[#0F172A] truncate">
                              {item.title}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <span
                                style={{
                                  backgroundColor: gTheme.badgeBg,
                                  color: gTheme.badgeText,
                                }}
                                className="px-1.5 py-[1px] rounded text-[9.5px] font-mono-tabular font-semibold"
                              >
                                {item.ioSignature}
                              </span>
                              <Plus size={13} className="text-slate-400 group-hover:text-slate-800" />
                            </div>
                          </div>
                          <p className="text-[10.5px] text-slate-500 mt-0.5 leading-snug">
                            {item.description}
                          </p>
                        </div>
                      </div>
                    </button>
                  );
                })}
                {filteredLibrary.length === 0 && (
                  <div className="py-6 text-center text-[11.5px] text-slate-400">
                    No DSP blocks match "{libSearch}".
                  </div>
                )}
              </div>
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
                className="w-full py-2 px-3 rounded-[9px] bg-[#2563EB] hover:bg-blue-700 text-white font-semibold text-[12px] transition-colors cursor-pointer"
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

          {activeTab === 'scanner' && (
            <div className="space-y-3.5 text-[12px]">
              {/* Auto RF Frequency Scanner */}
              <div className="p-2.5 rounded-[10px] bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] font-bold text-slate-800 flex items-center gap-1.5">
                    <Radar size={13} className="text-indigo-600" />
                    Auto RF Frequency Scanner
                  </span>
                  <span
                    className={`px-1.5 py-[1px] rounded text-[9.5px] font-semibold ${
                      scannerActive
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {scannerActive ? 'Scanning' : 'Idle'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <label className="space-y-0.5">
                    <span className="text-slate-500">Start (MHz)</span>
                    <input
                      type="number"
                      step={0.1}
                      value={scannerStartMhz}
                      disabled={scannerActive}
                      onChange={(e) =>
                        onUpdateScannerConfig({ startMhz: Number(e.target.value) || 88 })
                      }
                      className="w-full h-7 px-2 rounded border border-slate-200 bg-white font-mono-tabular text-slate-900 disabled:opacity-60"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-500">Stop (MHz)</span>
                    <input
                      type="number"
                      step={0.1}
                      value={scannerStopMhz}
                      disabled={scannerActive}
                      onChange={(e) =>
                        onUpdateScannerConfig({ stopMhz: Number(e.target.value) || 108 })
                      }
                      className="w-full h-7 px-2 rounded border border-slate-200 bg-white font-mono-tabular text-slate-900 disabled:opacity-60"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-500">Step (kHz)</span>
                    <input
                      type="number"
                      step={25}
                      min={12.5}
                      max={2000}
                      value={scannerStepKhz}
                      disabled={scannerActive}
                      onChange={(e) =>
                        onUpdateScannerConfig({ stepKhz: Number(e.target.value) || 200 })
                      }
                      className="w-full h-7 px-2 rounded border border-slate-200 bg-white font-mono-tabular text-slate-900 disabled:opacity-60"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-500">Gate (dBm)</span>
                    <input
                      type="number"
                      step={2}
                      min={-95}
                      max={-10}
                      value={scannerSquelchDbm}
                      onChange={(e) =>
                        onUpdateScannerConfig({ squelchDbm: Number(e.target.value) || -48 })
                      }
                      className="w-full h-7 px-2 rounded border border-slate-200 bg-white font-mono-tabular text-slate-900"
                    />
                  </label>
                </div>

                {scannerActive && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10.5px] font-mono-tabular text-slate-600">
                      <span>{(scannerCurrentHz / 1e6).toFixed(3)} MHz</span>
                      <span>{Math.round(scannerProgressPct)}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full bg-indigo-600 transition-all duration-150"
                        style={{ width: `${Math.min(100, Math.max(0, scannerProgressPct))}%` }}
                      />
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={scannerActive ? onStopScanner : onStartScanner}
                  className={`w-full py-1.5 px-3 rounded-[8px] font-semibold text-[11.5px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    scannerActive
                      ? 'bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100'
                      : 'bg-[#2563EB] hover:bg-blue-700 text-white'
                  }`}
                >
                  {scannerActive ? <Square size={12} /> : <Radar size={13} />}
                  <span>
                    {scannerActive
                      ? 'Stop Frequency Sweep'
                      : hardwareDiagnostics.connected
                      ? 'Start Live RF Sweep'
                      : 'Connect Hardware to Scan'}
                  </span>
                </button>

                {scannerHits.length > 0 && (
                  <div className="space-y-1 pt-1 max-h-[145px] overflow-y-auto dsp-scroll">
                    <div className="text-[10px] font-semibold text-slate-500">
                      Detected Peaks ({scannerHits.length}) · Click to tune
                    </div>
                    {scannerHits.map((hit) => (
                      <button
                        key={`${hit.freqHz}-${hit.timestamp}`}
                        type="button"
                        onClick={() => onTuneFreqHz(hit.freqHz)}
                        className="w-full flex items-center justify-between px-2 py-1 rounded-[6px] bg-white border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 font-mono-tabular text-[10.5px] cursor-pointer"
                      >
                        <span className="font-semibold text-slate-900">
                          {(hit.freqHz / 1e6).toFixed(3)} MHz
                        </span>
                        <span className="text-emerald-700">
                          {hit.peakDbm.toFixed(1)} dBm · SNR {hit.snrDb.toFixed(1)} dB
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Project Frequency Bookmarks */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] font-bold text-slate-800 flex items-center gap-1.5">
                    <Bookmark size={13} className="text-amber-500" />
                    Frequency Bookmarks ({bookmarks.length})
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono-tabular">
                    {(bandwidthHz / 1000).toFixed(0)}k BW
                  </span>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const lbl =
                      bookmarkLabel.trim() || `${(centerFreqHz / 1e6).toFixed(3)} MHz`;
                    onAddBookmark(lbl);
                    setBookmarkLabel('');
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={bookmarkLabel}
                    maxLength={48}
                    onChange={(e) => setBookmarkLabel(e.target.value)}
                    placeholder={`Bookmark ${(centerFreqHz / 1e6).toFixed(3)} MHz...`}
                    className="flex-1 min-w-0 h-[30px] px-2 rounded-[7px] border border-slate-200 bg-slate-50 text-[11px] text-slate-900 focus:bg-white focus:border-amber-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-[30px] px-2.5 rounded-[7px] bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Plus size={12} />
                    <span>Save</span>
                  </button>
                </form>

                {bookmarks.length > 0 ? (
                  <div className="space-y-1.5 max-h-[210px] overflow-y-auto dsp-scroll">
                    {bookmarks.map((bm) => (
                      <div
                        key={bm.id}
                        className="flex items-center justify-between gap-1.5 p-2 rounded-[8px] border border-slate-200 bg-white hover:border-amber-300 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectBookmark(bm)}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11.5px] font-semibold text-slate-900 truncate">
                              {bm.label}
                            </span>
                            <span className="px-1.5 py-[0.5px] rounded bg-amber-50 text-amber-700 border border-amber-200 text-[9px] font-bold shrink-0">
                              {bm.modulation}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono-tabular mt-0.5">
                            {(bm.freqHz / 1e6).toFixed(3)} MHz · {(bm.bandwidthHz / 1000).toFixed(0)} kHz BW
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteBookmark(bm.id)}
                          title="Delete bookmark"
                          className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-4 px-2 text-center text-[11px] text-slate-400 rounded-[8px] border border-dashed border-slate-200">
                    No bookmarks yet. Tune to a station and save it to this project.
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'presets' && (
            <div className="space-y-2">
              <div className="text-[10.5px] text-slate-400 px-0.5">
                {RF_PRESETS.length} Distinct DSP Topologies · Covers all 58 DSP nodes
              </div>
              {RF_PRESETS.map((preset) => {
                const modBadge =
                  preset.modulation === 'WBFM'
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : preset.modulation === 'NFM'
                    ? 'bg-violet-50 text-violet-700 border-violet-200'
                    : preset.modulation === 'SAM'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : preset.modulation === 'SSB'
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200';
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectPreset(preset)}
                    className="w-full text-left p-2.5 rounded-[10px] border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[12px] font-semibold text-[#0F172A] truncate">
                        {preset.name}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {preset.pipelineTemplate && (
                          <span className="px-1.5 py-[1px] rounded border bg-cyan-50 text-cyan-700 border-cyan-200 text-[9px] font-semibold">
                            MAP
                          </span>
                        )}
                        <span
                          className={`px-1.5 py-[1px] rounded border text-[9.5px] font-semibold ${modBadge}`}
                        >
                          {preset.modulation}
                        </span>
                      </div>
                    </div>
                    <div className="text-[10.5px] text-slate-500 mt-0.5 leading-snug">
                      {preset.description}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
