import {
  DagAnalysisResult,
  DagIssue,
  DemodulatorNodeKind,
  DspGraphConfig,
  DspNode,
  DspWire,
  NodePort,
  PortSignalType,
} from '../types/dsp';

export interface WireValidationResult {
  valid: boolean;
  reason?: string;
  badgeText?: string;
  badgeTone?: DspWire['badgeTone'];
}

export const AUDIO_DEMOD_KINDS: DemodulatorNodeKind[] = [
  'wbfm_demod',
  'nfm_demod',
  'am_demod',
  'sam_demod',
  'ssb_weaver_demod',
  'quadrature_demod',
  'envelope_detector',
];

export const CHANNELIZER_KINDS: DspNode['kind'][] = [
  'freq_xlating_fir',
  'ddc_mixer',
  'cic_filter',
  'pfb_channelizer',
  'decimation',
];

const POLYMORPHIC_PASSTHROUGH_KINDS = new Set<DspNode['kind']>([
  'notch_filter',
  'resampler_farrow',
]);

export function getPortAcceptedTypes(port: NodePort): PortSignalType[] {
  return port.acceptsTypes && port.acceptsTypes.length > 0
    ? port.acceptsTypes
    : [port.signalType];
}

export function getEffectiveOutputSignalType(
  nodes: DspNode[],
  wires: DspWire[],
  node: DspNode,
  outPort: NodePort,
  visited = new Set<string>()
): PortSignalType {
  if (!POLYMORPHIC_PASSTHROUGH_KINDS.has(node.kind) || visited.has(node.id)) {
    return outPort.signalType;
  }
  visited.add(node.id);
  const incoming = wires.find((w) => w.targetNodeId === node.id);
  if (!incoming) return outPort.signalType;
  const srcNode = nodes.find((n) => n.id === incoming.sourceNodeId);
  if (!srcNode) return outPort.signalType;
  const srcPort = srcNode.outputs.find((p) => p.id === incoming.sourcePortId);
  if (!srcPort) return outPort.signalType;
  return getEffectiveOutputSignalType(nodes, wires, srcNode, srcPort, visited);
}

function canReachNode(wires: DspWire[], fromId: string, targetId: string): boolean {
  if (fromId === targetId) return true;
  const visited = new Set<string>([fromId]);
  const queue = [fromId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const w of wires) {
      if (w.sourceNodeId === cur && !visited.has(w.targetNodeId)) {
        if (w.targetNodeId === targetId) return true;
        visited.add(w.targetNodeId);
        queue.push(w.targetNodeId);
      }
    }
  }
  return false;
}

export function isPathPassingThroughKind(
  nodes: DspNode[],
  wires: DspWire[],
  sourceId: string,
  targetId: string,
  requiredKind: DspNode['kind'],
  invalidWireIds?: Set<string>
): boolean {
  return isPathPassingThroughAnyKind(nodes, wires, sourceId, targetId, [requiredKind], invalidWireIds);
}

export function isPathPassingThroughAnyKind(
  nodes: DspNode[],
  wires: DspWire[],
  sourceId: string,
  targetId: string,
  requiredKinds: DspNode['kind'][],
  invalidWireIds?: Set<string>
): boolean {
  const allowed = new Set(requiredKinds);
  const kindById = new Map(nodes.map((n) => [n.id, n.kind]));
  const visited = new Set<string>();
  const queue: Array<{ id: string; seen: boolean }> = [
    { id: sourceId, seen: allowed.has(kindById.get(sourceId)!) },
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.id === targetId && cur.seen) return true;
    const key = `${cur.id}:${cur.seen ? 1 : 0}`;
    if (visited.has(key)) continue;
    visited.add(key);

    for (const w of wires) {
      if (invalidWireIds?.has(w.id)) continue;
      if (w.sourceNodeId === cur.id) {
        const nextKind = kindById.get(w.targetNodeId);
        const nextSeen = cur.seen || (nextKind ? allowed.has(nextKind) : false);
        queue.push({ id: w.targetNodeId, seen: nextSeen });
      }
    }
  }
  return false;
}

export function validateWireConnection(
  nodes: DspNode[],
  wires: DspWire[],
  sourceNodeId: string,
  sourcePortId: string,
  targetNodeId: string,
  targetPortId: string,
  sampleRateHz: number,
  bandwidthHz: number
): WireValidationResult {
  if (sourceNodeId === targetNodeId) {
    return { valid: false, reason: 'Blocked: Cannot connect a node back to itself.' };
  }

  const srcNode = nodes.find((n) => n.id === sourceNodeId);
  const dstNode = nodes.find((n) => n.id === targetNodeId);
  if (!srcNode || !dstNode) {
    return { valid: false, reason: 'Blocked: Source or target node no longer exists.' };
  }

  const srcPort = srcNode.outputs.find((p) => p.id === sourcePortId);
  const dstPort = dstNode.inputs.find((p) => p.id === targetPortId);
  if (!srcPort || !dstPort) {
    return {
      valid: false,
      reason: 'Blocked: Connections must go from an Output port to an Input port.',
    };
  }

  const duplicate = wires.some(
    (w) =>
      w.sourceNodeId === sourceNodeId &&
      w.sourcePortId === sourcePortId &&
      w.targetNodeId === targetNodeId &&
      w.targetPortId === targetPortId
  );
  if (duplicate) {
    return { valid: false, reason: 'Blocked: This connection already exists.' };
  }

  const occupied = wires.some(
    (w) => w.targetNodeId === targetNodeId && w.targetPortId === targetPortId
  );
  if (occupied) {
    return {
      valid: false,
      reason: `Blocked: "${dstNode.title}" input is already driven. Double-click its existing wire to disconnect first.`,
    };
  }

  const effectiveSrcType = getEffectiveOutputSignalType(nodes, wires, srcNode, srcPort);
  const accepted = getPortAcceptedTypes(dstPort);
  if (!accepted.includes(effectiveSrcType)) {
    if (effectiveSrcType === 'iq' && accepted.includes('audio')) {
      return {
        valid: false,
        reason: `Incompatible signal: "${srcNode.title}" outputs Complex IQ, but "${dstNode.title}" accepts Audio only (insert a Demodulator first).`,
      };
    }
    if (effectiveSrcType === 'audio' && accepted.includes('iq')) {
      return {
        valid: false,
        reason: `Incompatible signal: "${srcNode.title}" outputs 48 kHz Audio, but "${dstNode.title}" requires Complex IQ baseband.`,
      };
    }
    return {
      valid: false,
      reason: `Incompatible signal: ${effectiveSrcType.toUpperCase()} cannot connect to ${accepted
        .map((t) => t.toUpperCase())
        .join('/')} input.`,
    };
  }

  if (canReachNode(wires, targetNodeId, sourceNodeId)) {
    return {
      valid: false,
      reason:
        'Feedback cycle blocked: DSP flow must be a Directed Acyclic Graph (DAG) without loops.',
    };
  }

  const bwKhz = `${Math.round((srcNode.params.bandwidthHz ?? bandwidthHz) / 1000)} kHz`;
  let badgeText = bwKhz;
  let badgeTone: DspWire['badgeTone'] = 'indigo';

  if (srcNode.kind === 'rtl_source') {
    const sr = srcNode.params.sampleRateHz ?? sampleRateHz;
    badgeText = `${(sr / 1e6).toFixed(sr === 2400000 || sr === 1800000 ? 1 : 3)} MSPS IQ`;
    badgeTone = 'cyan';
  } else if (srcNode.kind === 'dc_agc' || srcNode.kind === 'squelch' || srcNode.kind === 'dc_blocker' || srcNode.kind === 'noise_blanker' || srcNode.kind === 'iq_balancer') {
    badgeText = srcNode.kind === 'squelch' ? 'Gated IQ' : 'IQ Stream';
    badgeTone = 'emerald';
  } else if (srcNode.kind === 'freq_xlating_fir' || srcNode.kind === 'ddc_mixer' || srcNode.kind === 'cic_filter') {
    badgeText = srcNode.kind === 'cic_filter' ? `÷${srcNode.params.decimationFactor ?? 8} IQ` : bwKhz;
    badgeTone = 'violet';
  } else if (effectiveSrcType === 'data') {
    badgeText = `${srcNode.params.symbolRateBaud ?? 9600} bps`;
    badgeTone = 'rose';
  } else if (effectiveSrcType === 'audio') {
    badgeText = dstNode.kind === 'fft_waterfall' ? 'Audio Tap' : '48 kHz Audio';
    badgeTone = 'indigo';
  } else {
    badgeText = 'IQ Stream';
    badgeTone = 'violet';
  }

  return { valid: true, badgeText, badgeTone };
}

export function analyzeDspDag(graph: DspGraphConfig): DagAnalysisResult {
  const { nodes, wires } = graph;
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const issues: DagIssue[] = [];
  const nodeIssues: Record<string, DagIssue[]> = {};
  const invalidWireIds = new Set<string>();
  const cyclicNodeIds = new Set<string>();

  const pushIssue = (issue: DagIssue) => {
    issues.push(issue);
    if (issue.nodeId) {
      if (!nodeIssues[issue.nodeId]) nodeIssues[issue.nodeId] = [];
      nodeIssues[issue.nodeId].push(issue);
    }
  };

  // 1. Validate individual wires
  const seenInputPort = new Map<string, string>();
  for (const w of wires) {
    const src = nodeMap.get(w.sourceNodeId);
    const dst = nodeMap.get(w.targetNodeId);
    if (!src || !dst) {
      invalidWireIds.add(w.id);
      continue;
    }

    if (w.sourceNodeId === w.targetNodeId) {
      invalidWireIds.add(w.id);
      cyclicNodeIds.add(src.id);
      pushIssue({
        id: `issue-self-${w.id}`,
        severity: 'error',
        code: 'CYCLE',
        message: `Self-loop on "${src.title}" is invalid in a DSP DAG.`,
        nodeId: src.id,
        wireId: w.id,
      });
      continue;
    }

    const srcPort = src.outputs.find((p) => p.id === w.sourcePortId);
    const dstPort = dst.inputs.find((p) => p.id === w.targetPortId);
    if (!srcPort || !dstPort) {
      invalidWireIds.add(w.id);
      pushIssue({
        id: `issue-port-${w.id}`,
        severity: 'error',
        code: 'TYPE_MISMATCH',
        message: `Wire between "${src.title}" and "${dst.title}" targets a missing port.`,
        nodeId: dst.id,
        wireId: w.id,
      });
      continue;
    }

    const effectiveSrcType = getEffectiveOutputSignalType(nodes, wires, src, srcPort);
    const accepted = getPortAcceptedTypes(dstPort);
    if (!accepted.includes(effectiveSrcType)) {
      invalidWireIds.add(w.id);
      pushIssue({
        id: `issue-type-${w.id}`,
        severity: 'error',
        code: 'TYPE_MISMATCH',
        message: `Type mismatch: "${src.title}" (${effectiveSrcType.toUpperCase()}) cannot feed "${dst.title}" (${accepted
          .map((t) => t.toUpperCase())
          .join('/')}).`,
        nodeId: dst.id,
        wireId: w.id,
      });
      continue;
    }

    const portKey = `${dst.id}:${dstPort.id}`;
    if (seenInputPort.has(portKey)) {
      invalidWireIds.add(w.id);
      pushIssue({
        id: `issue-fanin-${w.id}`,
        severity: 'error',
        code: 'FAN_IN_CONFLICT',
        message: `Fan-in conflict: "${dst.title}" input "${dstPort.label}" has multiple incoming wires.`,
        nodeId: dst.id,
        wireId: w.id,
      });
    } else {
      seenInputPort.set(portKey, w.id);
    }
  }

  // 2. Kahn's Topological Sort & 3-color DFS Cycle Detection
  const validWires = wires.filter((w) => !invalidWireIds.has(w.id));
  const inDegree = new Map<string, number>();
  const adj = new Map<string, DspWire[]>();
  for (const n of nodes) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
  }
  for (const w of validWires) {
    adj.get(w.sourceNodeId)?.push(w);
    inDegree.set(w.targetNodeId, (inDegree.get(w.targetNodeId) ?? 0) + 1);
  }

  const kahnQueue: string[] = [];
  for (const n of nodes) {
    if ((inDegree.get(n.id) ?? 0) === 0) kahnQueue.push(n.id);
  }
  const topologicalOrder: string[] = [];
  while (kahnQueue.length > 0) {
    const cur = kahnQueue.shift()!;
    topologicalOrder.push(cur);
    for (const w of adj.get(cur) || []) {
      const nextDeg = (inDegree.get(w.targetNodeId) ?? 0) - 1;
      inDegree.set(w.targetNodeId, nextDeg);
      if (nextDeg === 0) kahnQueue.push(w.targetNodeId);
    }
  }

  const hasCycle = topologicalOrder.length < nodes.length;
  if (hasCycle) {
    const color = new Map<string, 0 | 1 | 2>();
    const stack: string[] = [];
    const dfs = (u: string) => {
      color.set(u, 1);
      stack.push(u);
      for (const w of adj.get(u) || []) {
        const c = color.get(w.targetNodeId) ?? 0;
        if (c === 1) {
          invalidWireIds.add(w.id);
          const idx = stack.indexOf(w.targetNodeId);
          for (let i = Math.max(0, idx); i < stack.length; i++) {
            cyclicNodeIds.add(stack[i]);
          }
        } else if (c === 0) {
          dfs(w.targetNodeId);
        }
      }
      stack.pop();
      color.set(u, 2);
    };
    for (const n of nodes) {
      if ((color.get(n.id) ?? 0) === 0) dfs(n.id);
    }
    for (const cid of cyclicNodeIds) {
      const node = nodeMap.get(cid);
      pushIssue({
        id: `issue-cycle-${cid}`,
        severity: 'error',
        code: 'CYCLE',
        message: `Feedback cycle detected involving "${node?.title ?? cid}". Break the loop to execute DAG.`,
        nodeId: cid,
      });
    }
  }

  // 3. Source reachability
  const sources = nodes.filter((n) => n.kind === 'rtl_source');
  const reachableFromSource = new Set<string>();
  if (sources.length === 0) {
    pushIssue({
      id: 'issue-no-source',
      severity: 'error',
      code: 'MISSING_SOURCE',
      message: 'No RTL-SDR Source node exists in graph.',
    });
  } else {
    const bfsQueue = sources.map((s) => s.id);
    for (const id of bfsQueue) reachableFromSource.add(id);
    while (bfsQueue.length > 0) {
      const cur = bfsQueue.shift()!;
      for (const w of adj.get(cur) || []) {
        if (invalidWireIds.has(w.id)) continue;
        if (!reachableFromSource.has(w.targetNodeId)) {
          reachableFromSource.add(w.targetNodeId);
          bfsQueue.push(w.targetNodeId);
        }
      }
    }
  }

  // 4. Unreachable, Dead-end, Missing Channelizer & Missing Demodulator checks
  const validNonCyclicWires = validWires.filter((w) => !invalidWireIds.has(w.id));
  const audioDemodSet = new Set<string>(AUDIO_DEMOD_KINDS);

  for (const n of nodes) {
    if (n.kind === 'rtl_source') continue;
    if (!reachableFromSource.has(n.id)) {
      pushIssue({
        id: `issue-unreach-${n.id}`,
        severity: 'warning',
        code: 'UNREACHABLE',
        message: `"${n.title}" has no active path from RTL-SDR Source.`,
        nodeId: n.id,
      });
      continue;
    }

    const hasOutgoing = validNonCyclicWires.some((w) => w.sourceNodeId === n.id);
    if (n.outputs.length > 0 && n.category !== 'decoder' && !hasOutgoing) {
      pushIssue({
        id: `issue-deadend-${n.id}`,
        severity: 'warning',
        code: 'DEAD_END',
        message: `"${n.title}" output is unwired — downstream blocks receive nothing.`,
        nodeId: n.id,
      });
    }

    if (audioDemodSet.has(n.kind) || n.kind === 'rds_decoder') {
      const hasChannelizer = sources.some((src) =>
        isPathPassingThroughAnyKind(nodes, validNonCyclicWires, src.id, n.id, CHANNELIZER_KINDS)
      );
      if (!hasChannelizer) {
        pushIssue({
          id: `issue-nofir-${n.id}`,
          severity: 'warning',
          code: 'MISSING_CHANNELIZER',
          message: `"${n.title}" is fed unfiltered wideband IQ — insert Freq Xlating FIR Filter or DDC before it.`,
          nodeId: n.id,
        });
      }
    }

    if (n.kind === 'audio_sink') {
      const hasDemod = sources.some((src) =>
        isPathPassingThroughAnyKind(nodes, validNonCyclicWires, src.id, n.id, [
          ...AUDIO_DEMOD_KINDS,
          'stereo_decoder',
        ])
      );
      if (!hasDemod) {
        pushIssue({
          id: `issue-nodemod-${n.id}`,
          severity: 'error',
          code: 'MISSING_DEMOD_FOR_AUDIO',
          message: `"${n.title}" cannot receive raw IQ directly — insert a Demodulator upstream.`,
          nodeId: n.id,
        });
      }
    }
  }

  // 5. Select active demodulator from topological execution order
  const orderIndex = new Map(topologicalOrder.map((id, idx) => [id, idx]));
  const reachableDemods = nodes
    .filter((n) => reachableFromSource.has(n.id) && audioDemodSet.has(n.kind))
    .sort((a, b) => (orderIndex.get(a.id) ?? 999) - (orderIndex.get(b.id) ?? 999));

  const activeAudioSinks = nodes.filter(
    (n) => n.kind === 'audio_sink' && reachableFromSource.has(n.id)
  );
  const activeDemod =
    reachableDemods.find((d) =>
      activeAudioSinks.some((sink) => canReachNode(validNonCyclicWires, d.id, sink.id))
    ) ?? reachableDemods[0];

  const hasError = hasCycle || issues.some((i) => i.severity === 'error');
  const hasWarning = issues.some((i) => i.severity === 'warning');

  return {
    status: hasError ? 'error' : hasWarning ? 'warning' : 'ok',
    canRun: !hasError,
    hasCycle,
    topologicalOrder,
    reachableFromSource,
    invalidWireIds,
    cyclicNodeIds,
    nodeIssues,
    issues,
    activeDemodKind: activeDemod ? (activeDemod.kind as DemodulatorNodeKind) : null,
  };
}
