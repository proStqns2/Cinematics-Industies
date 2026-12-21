import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Link2,
  Trash2,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  AlertTriangle,
  ShieldCheck,
  Sparkles,
  X,
  Lock,
  Layers,
  Check,
} from 'lucide-react';
import type {
  SDCapMode,
  SDEdge,
  SDFlowKind,
  SDFlowScenario,
  SDNode,
  SDNodeKind,
  SDProtocol,
} from '../../types/systemDesign';
import { NODE_STYLE_MAP, SD_NODE_PALETTE } from '../../data/systemDesignPresets';

const CANVAS_W = 1090;
const CANVAS_H = 468;

const FLOW_COLORS: Record<SDFlowKind, string> = {
  read: '#00F5D4',
  write: '#F59E0B',
  async: '#A78BFA',
  media: '#38BDF8',
  realtime: '#10B981',
};

const FLOW_LABELS: Record<SDFlowKind, string> = {
  read: 'Read',
  write: 'Write',
  async: 'Async / Queue',
  media: 'Média / Signed',
  realtime: 'Temps réel WS',
};

const CAP_STYLES: Record<SDCapMode, { bg: string; text: string; border: string }> = {
  CP: { bg: '#1e3a5f', text: '#60A5FA', border: '#3B82F6' },
  AP: { bg: '#3b1f47', text: '#C084FC', border: '#A855F7' },
  Stateless: { bg: '#0b3b36', text: '#00F5D4', border: '#14B8A6' },
  Edge: { bg: '#0c3048', text: '#38BDF8', border: '#0EA5E9' },
};

interface SystemDesignCanvasProps {
  svgRef: React.RefObject<SVGSVGElement | null>;
  nodes: SDNode[];
  edges: SDEdge[];
  flows: SDFlowScenario[];
  spofNodeIds: string[];
  onChangeNodes: (nodes: SDNode[]) => void;
  onChangeEdges: (edges: SDEdge[]) => void;
  onAutoFixSpofs: () => void;
  selectedNodeId: string | null;
  onSelectNodeId: (id: string | null) => void;
}

function computeAnchorPath(a: SDNode, b: SDNode): { d: string; mx: number; my: number } {
  const ax = a.x + a.width / 2;
  const ay = a.y + a.height / 2;
  const bx = b.x + b.width / 2;
  const by = b.y + b.height / 2;
  const dx = bx - ax;
  const dy = by - ay;

  let sx = ax;
  let sy = ay;
  let tx = bx;
  let ty = by;

  if (Math.abs(dx) >= Math.abs(dy)) {
    sx = dx >= 0 ? a.x + a.width : a.x;
    sy = ay;
    tx = dx >= 0 ? b.x : b.x + b.width;
    ty = by;
    const curve = Math.max(36, Math.abs(tx - sx) * 0.42) * (dx >= 0 ? 1 : -1);
    const d = `M ${sx} ${sy} C ${sx + curve} ${sy}, ${tx - curve} ${ty}, ${tx} ${ty}`;
    return { d, mx: (sx + tx) / 2, my: (sy + ty) / 2 - 7 };
  } else {
    sx = ax;
    sy = dy >= 0 ? a.y + a.height : a.y;
    tx = bx;
    ty = dy >= 0 ? b.y : b.y + b.height;
    const curve = Math.max(30, Math.abs(ty - sy) * 0.42) * (dy >= 0 ? 1 : -1);
    const d = `M ${sx} ${sy} C ${sx} ${sy + curve}, ${tx} ${ty - curve}, ${tx} ${ty}`;
    return { d, mx: (sx + tx) / 2 + 8, my: (sy + ty) / 2 };
  }
}

export const SystemDesignCanvas: React.FC<SystemDesignCanvasProps> = ({
  svgRef,
  nodes,
  edges,
  flows,
  spofNodeIds,
  onChangeNodes,
  onChangeEdges,
  onAutoFixSpofs,
  selectedNodeId,
  onSelectNodeId,
}) => {
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [connectMode, setConnectMode] = useState(false);
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [newEdgeProtocol, setNewEdgeProtocol] = useState<SDProtocol>('HTTPS');
  const [newEdgeKind, setNewEdgeKind] = useState<SDFlowKind>('read');
  const [showCapBadges, setShowCapBadges] = useState(true);
  const [highlightSpofs, setHighlightSpofs] = useState(true);
  const [filterFlowKind, setFilterFlowKind] = useState<SDFlowKind | 'all'>('all');

  // Flow walkthrough animation state
  const [activeFlowId, setActiveFlowId] = useState<string>(flows[0]?.id ?? '');
  const [flowStepIdx, setFlowStepIdx] = useState<number>(-1);
  const [isPlayingFlow, setIsPlayingFlow] = useState(false);

  // Sync active flow when preset changes
  useEffect(() => {
    setActiveFlowId(flows[0]?.id ?? '');
    setFlowStepIdx(-1);
    setIsPlayingFlow(false);
    setSelectedEdgeId(null);
    setConnectFromId(null);
  }, [flows]);

  const activeFlow = useMemo(
    () => flows.find((f) => f.id === activeFlowId) ?? flows[0] ?? null,
    [flows, activeFlowId]
  );

  useEffect(() => {
    if (!isPlayingFlow || !activeFlow || activeFlow.steps.length === 0) return;
    const timer = window.setInterval(() => {
      setFlowStepIdx((prev) => (prev + 1) % activeFlow.steps.length);
    }, 2300);
    return () => window.clearInterval(timer);
  }, [isPlayingFlow, activeFlow]);

  // Dragging refs
  const dragRef = useRef<{ id: string; offsetX: number; offsetY: number } | null>(null);

  const clientToSvg = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * CANVAS_W,
      y: ((clientY - rect.top) / rect.height) * CANVAS_H,
    };
  };

  const handleNodePointerDown = (e: React.PointerEvent, node: SDNode) => {
    e.stopPropagation();
    if (connectMode) {
      if (!connectFromId) {
        setConnectFromId(node.id);
      } else if (connectFromId !== node.id) {
        const edge: SDEdge = {
          id: `e-${Date.now().toString(36)}`,
          from: connectFromId,
          to: node.id,
          protocol: newEdgeProtocol,
          flowKind: newEdgeKind,
          label: `${newEdgeProtocol} flux`,
          encrypted: newEdgeProtocol === 'HTTPS' || newEdgeProtocol === 'WebSocket' || newEdgeProtocol === 'MQTT',
        };
        onChangeEdges([...edges, edge]);
        setConnectFromId(null);
        setSelectedEdgeId(edge.id);
        onSelectNodeId(null);
      } else {
        setConnectFromId(null);
      }
      return;
    }

    onSelectNodeId(node.id);
    setSelectedEdgeId(null);
    const pt = clientToSvg(e.clientX, e.clientY);
    dragRef.current = { id: node.id, offsetX: pt.x - node.x, offsetY: pt.y - node.y };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };

  const handleSvgPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const { id, offsetX, offsetY } = dragRef.current;
    const pt = clientToSvg(e.clientX, e.clientY);
    onChangeNodes(
      nodes.map((n) => {
        if (n.id !== id) return n;
        const nx = Math.round(Math.max(12, Math.min(CANVAS_W - n.width - 12, pt.x - offsetX)) / 10) * 10;
        const ny = Math.round(Math.max(12, Math.min(CANVAS_H - n.height - 12, pt.y - offsetY)) / 10) * 10;
        return { ...n, x: nx, y: ny };
      })
    );
  };

  const handleSvgPointerUp = () => {
    dragRef.current = null;
  };

  const addNode = (kind: SDNodeKind) => {
    const spec = NODE_STYLE_MAP[kind];
    const offset = (nodes.length % 5) * 26;
    const newNode: SDNode = {
      id: `n-${Date.now().toString(36)}`,
      kind,
      label: spec.label,
      tech: spec.defaultTech,
      role: 'Rôle à préciser',
      x: 340 + offset,
      y: 160 + (nodes.length % 3) * 32,
      width: 162,
      height: 74,
      capMode: spec.defaultCap,
      replicas: kind === 'client' || kind === 'iot' ? 1 : 2,
    };
    onChangeNodes([...nodes, newNode]);
    onSelectNodeId(newNode.id);
    setSelectedEdgeId(null);
    setPaletteOpen(false);
  };

  const deleteNode = (id: string) => {
    onChangeNodes(nodes.filter((n) => n.id !== id));
    onChangeEdges(edges.filter((e) => e.from !== id && e.to !== id));
    if (selectedNodeId === id) onSelectNodeId(null);
  };

  const deleteEdge = (id: string) => {
    onChangeEdges(edges.filter((e) => e.id !== id));
    if (selectedEdgeId === id) setSelectedEdgeId(null);
  };

  const updateNode = (id: string, patch: Partial<SDNode>) => {
    onChangeNodes(nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)));
  };

  const updateEdge = (id: string, patch: Partial<SDEdge>) => {
    onChangeEdges(edges.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  };

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const spofSet = useMemo(() => new Set(spofNodeIds), [spofNodeIds]);
  const selectedNode = selectedNodeId ? nodeMap.get(selectedNodeId) ?? null : null;
  const selectedEdge = selectedEdgeId ? edges.find((e) => e.id === selectedEdgeId) ?? null : null;

  const currentFlowStep =
    activeFlow && flowStepIdx >= 0 && flowStepIdx < activeFlow.steps.length
      ? activeFlow.steps[flowStepIdx]
      : null;

  const activeVisitedNodes = useMemo(() => {
    if (!activeFlow || flowStepIdx < 0) return new Set<string>();
    return new Set(activeFlow.steps.slice(0, flowStepIdx + 1).map((s) => s.nodeId));
  }, [activeFlow, flowStepIdx]);

  const activeVisitedEdges = useMemo(() => {
    if (!activeFlow || flowStepIdx < 0) return new Set<string>();
    return new Set(
      activeFlow.steps
        .slice(0, flowStepIdx + 1)
        .map((s) => s.edgeId)
        .filter((x): x is string => Boolean(x))
    );
  }, [activeFlow, flowStepIdx]);

  return (
    <div className="space-y-3">
      {/* Compact Canvas Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/75 px-3 py-2 backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setPaletteOpen((v) => !v);
              setConnectMode(false);
              setConnectFromId(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              paletteOpen
                ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200'
                : 'border-slate-700 bg-slate-800/80 text-slate-200 hover:border-cyan-400/40 hover:text-white'
            }`}
           data-guide-id="guide-sysml-add">
            <Plus className="h-3.5 w-3.5" />
            Ajouter un bloc
          </button>

          <button
            type="button"
            onClick={() => {
              setConnectMode((v) => !v);
              setConnectFromId(null);
              setPaletteOpen(false);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              connectMode
                ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                : 'border-slate-700 bg-slate-800/80 text-slate-200 hover:border-emerald-400/40'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            {connectMode
              ? connectFromId
                ? 'Cliquez la cible…'
                : 'Cliquez la source…'
              : 'Relier'}
          </button>

          {connectMode && (
            <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-2 py-1 text-[11px]">
              <select
                value={newEdgeProtocol}
                onChange={(e) => setNewEdgeProtocol(e.target.value as SDProtocol)}
                className="rounded bg-slate-900 px-1.5 py-0.5 text-emerald-200 outline-none"
              >
                {(['HTTPS', 'WebSocket', 'gRPC', 'SQL', 'RESP', 'Kafka', 'Signed/Range', 'MQTT', 'Push'] as SDProtocol[]).map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
              <select
                value={newEdgeKind}
                onChange={(e) => setNewEdgeKind(e.target.value as SDFlowKind)}
                className="rounded bg-slate-900 px-1.5 py-0.5 text-slate-200 outline-none"
              >
                {(['read', 'write', 'async', 'media', 'realtime'] as SDFlowKind[]).map((k) => (
                  <option key={k} value={k}>{FLOW_LABELS[k]}</option>
                ))}
              </select>
            </div>
          )}

          <div className="mx-1 hidden h-4 w-px bg-slate-700/80 sm:block" />

          <button
            type="button"
            onClick={() => setShowCapBadges((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
              showCapBadges
                ? 'border-violet-400/50 bg-violet-500/15 text-violet-200'
                : 'border-slate-800 bg-slate-900/50 text-slate-400 hover:text-slate-200'
            }`}
            title="Afficher les badges théorème CAP (CP / AP / Stateless / Edge)"
          >
            <Layers className="h-3 w-3" />
            CAP
          </button>

          <button
            type="button"
            onClick={() => setHighlightSpofs((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
              highlightSpofs && spofNodeIds.length > 0
                ? 'border-rose-400/60 bg-rose-500/15 text-rose-200'
                : highlightSpofs
                  ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-slate-800 bg-slate-900/50 text-slate-400'
            }`}
          >
            {spofNodeIds.length > 0 ? (
              <AlertTriangle className="h-3 w-3 text-rose-400" />
            ) : (
              <ShieldCheck className="h-3 w-3 text-emerald-400" />
            )}
            SPOF : {spofNodeIds.length}
          </button>

          {spofNodeIds.length > 0 && (
            <button
              type="button"
              onClick={onAutoFixSpofs}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-500/15 px-2 py-1.5 text-[11px] font-medium text-amber-200 transition hover:bg-amber-500/25"
            >
              <Sparkles className="h-3 w-3" />
              Auto-redonder (×2)
            </button>
          )}
        </div>

        {/* Flow Walkthrough Player */}
        {flows.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={activeFlow?.id ?? ''}
              onChange={(e) => {
                setActiveFlowId(e.target.value);
                setFlowStepIdx(0);
                setIsPlayingFlow(false);
              }}
              className="max-w-[235px] truncate rounded-lg border border-slate-700 bg-slate-950/90 px-2 py-1.5 text-[11px] text-slate-200 outline-none focus:border-cyan-400"
            >
              {flows.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            <div className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-950/90 p-0.5">
              <button
                type="button"
                onClick={() => {
                  if (!activeFlow) return;
                  setIsPlayingFlow(false);
                  setFlowStepIdx((p) => (p <= 0 ? activeFlow.steps.length - 1 : p - 1));
                }}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                title="Étape précédente"
              >
                <SkipBack className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!activeFlow) return;
                  if (flowStepIdx < 0) setFlowStepIdx(0);
                  setIsPlayingFlow((v) => !v);
                }}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition ${
                  isPlayingFlow
                    ? 'bg-cyan-500/25 text-cyan-200'
                    : 'text-cyan-300 hover:bg-slate-800'
                }`}
                title="Animer le flux bout-en-bout"
              >
                {isPlayingFlow ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                {isPlayingFlow ? 'Pause' : 'Simuler'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!activeFlow) return;
                  setIsPlayingFlow(false);
                  setFlowStepIdx((p) => (p + 1) % activeFlow.steps.length);
                }}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                title="Étape suivante"
              >
                <SkipForward className="h-3.5 w-3.5" />
              </button>
              {flowStepIdx >= 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setIsPlayingFlow(false);
                    setFlowStepIdx(-1);
                  }}
                  className="ml-0.5 rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-slate-200"
                  title="Réinitialiser l’animation"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Expandable Add-Node Palette */}
      {paletteOpen && (
        <div className="rounded-xl border border-cyan-500/30 bg-slate-900/95 p-3 shadow-xl">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-wider text-cyan-300">
              Palette de composants System Design (clic pour insérer)
            </span>
            <button
              type="button"
              onClick={() => setPaletteOpen(false)}
              className="text-slate-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">
            {SD_NODE_PALETTE.map((item) => (
              <button
                key={item.kind}
                type="button"
                onClick={() => addNode(item.kind)}
                className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 text-left text-xs text-slate-200 transition hover:border-cyan-400/50 hover:bg-slate-800/80"
              >
                <span
                  className="inline-flex h-5 w-8 shrink-0 items-center justify-center rounded font-mono text-[9px] font-bold"
                  style={{ backgroundColor: `${item.color}22`, color: item.color, border: `1px solid ${item.color}55` }}
                >
                  {item.badge}
                </span>
                <span className="truncate text-[11px]">{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Split: SVG Canvas + Contextual Right Inspector */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
        <div className={selectedNode || selectedEdge ? 'xl:col-span-9' : 'xl:col-span-12'}>
          <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-[#060a12] shadow-2xl">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
              className={`h-auto w-full select-none ${connectMode ? 'cursor-crosshair' : 'cursor-default'}`}
              onPointerMove={handleSvgPointerMove}
              onPointerUp={handleSvgPointerUp}
              onPointerLeave={handleSvgPointerUp}
              onClick={() => {
                if (!connectMode) {
                  onSelectNodeId(null);
                  setSelectedEdgeId(null);
                }
              }}
            >
              <defs>
                <pattern id="sd-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                  <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#1e293b" strokeWidth="0.6" strokeOpacity="0.45" />
                </pattern>
                <filter id="sd-glow" x="-25%" y="-25%" width="150%" height="150%">
                  <feGaussianBlur stdDeviation="3.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
                {(['read', 'write', 'async', 'media', 'realtime'] as SDFlowKind[]).map((k) => (
                  <marker
                    key={k}
                    id={`sd-arrow-${k}`}
                    viewBox="0 0 10 10"
                    refX="8.5"
                    refY="5"
                    markerWidth="6.5"
                    markerHeight="6.5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill={FLOW_COLORS[k]} />
                  </marker>
                ))}
              </defs>

              <rect width={CANVAS_W} height={CANVAS_H} fill="#060a12" />
              <rect width={CANVAS_W} height={CANVAS_H} fill="url(#sd-grid)" />

              {/* Subtle architectural lane hints */}
              <g opacity="0.28" fontFamily="monospace" fontSize="9" fill="#64748b">
                <text x="26" y="22">EDGE / CLIENTS</text>
                <text x="245" y="22">INGRESS / CDN / LB</text>
                <text x="470" y="22">COMPUTE / SERVICES</text>
                <text x="720" y="22">DATA / CACHE / QUEUES</text>
              </g>

              {/* Edges */}
              {edges.map((edge) => {
                const a = nodeMap.get(edge.from);
                const b = nodeMap.get(edge.to);
                if (!a || !b) return null;
                const { d, mx, my } = computeAnchorPath(a, b);
                const color = FLOW_COLORS[edge.flowKind];
                const isSelected = selectedEdgeId === edge.id;
                const isCurrentStepEdge = currentFlowStep?.edgeId === edge.id;
                const isVisited = activeVisitedEdges.has(edge.id);
                const dimmedByFilter = filterFlowKind !== 'all' && edge.flowKind !== filterFlowKind;
                const dimmedByFlow = flowStepIdx >= 0 && !isVisited && !isCurrentStepEdge;
                const opacity = dimmedByFilter ? 0.14 : dimmedByFlow ? 0.22 : isCurrentStepEdge || isSelected ? 1 : 0.78;

                return (
                  <g
                    key={edge.id}
                    opacity={opacity}
                    className="cursor-pointer transition-opacity duration-200"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedEdgeId(edge.id);
                      onSelectNodeId(null);
                    }}
                  >
                    {/* Invisible hit area */}
                    <path d={d} fill="none" stroke="transparent" strokeWidth="14" />
                    <path
                      d={d}
                      fill="none"
                      stroke={color}
                      strokeWidth={isCurrentStepEdge || isSelected ? 2.8 : 1.7}
                      strokeDasharray={edge.flowKind === 'async' ? '6 4' : undefined}
                      markerEnd={`url(#sd-arrow-${edge.flowKind})`}
                      filter={isCurrentStepEdge ? 'url(#sd-glow)' : undefined}
                    />
                    {/* Animated packet pulse when active in walkthrough or realtime */}
                    {(isCurrentStepEdge || (flowStepIdx < 0 && !dimmedByFilter)) && (
                      <circle r={isCurrentStepEdge ? 4.2 : 2.3} fill={color} filter="url(#sd-glow)">
                        <animateMotion
                          dur={isCurrentStepEdge ? '1.15s' : edge.flowKind === 'async' ? '4.2s' : '3.2s'}
                          repeatCount="indefinite"
                          path={d}
                        />
                      </circle>
                    )}
                    {/* Edge Label */}
                    <g transform={`translate(${mx}, ${my})`}>
                      <rect
                        x={-Math.min(72, Math.max(30, edge.label.length * 2.9 + 8))}
                        y={-9}
                        width={Math.min(144, Math.max(60, edge.label.length * 5.8 + 16))}
                        height={15}
                        rx={4}
                        fill="#0b1220"
                        stroke={isSelected || isCurrentStepEdge ? color : '#1e293b'}
                        strokeWidth={isSelected || isCurrentStepEdge ? 1 : 0.7}
                      />
                      <text
                        textAnchor="middle"
                        y={1.5}
                        fontSize="8.2"
                        fontFamily="monospace"
                        fill={isCurrentStepEdge ? '#ffffff' : '#cbd5e1'}
                      >
                        {edge.encrypted ? '🔒 ' : ''}
                        {edge.label.length > 22 ? `${edge.label.slice(0, 21)}…` : edge.label}
                      </text>
                    </g>
                  </g>
                );
              })}

              {/* Nodes */}
              {nodes.map((node) => {
                const spec = NODE_STYLE_MAP[node.kind] ?? NODE_STYLE_MAP.service;
                const isSelected = selectedNodeId === node.id;
                const isConnectSrc = connectFromId === node.id;
                const isSpof = highlightSpofs && spofSet.has(node.id);
                const isCurrentStepNode = currentFlowStep?.nodeId === node.id;
                const isVisited = activeVisitedNodes.has(node.id);
                const dimmedByFlow = flowStepIdx >= 0 && !isVisited && !isCurrentStepNode;
                const cap = CAP_STYLES[node.capMode];

                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    opacity={dimmedByFlow ? 0.3 : 1}
                    className={connectMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}
                    onPointerDown={(e) => handleNodePointerDown(e, node)}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {/* SPOF or Active step halo */}
                    {(isCurrentStepNode || isSpof || isConnectSrc) && (
                      <rect
                        x={-4}
                        y={-4}
                        width={node.width + 8}
                        height={node.height + 8}
                        rx={14}
                        fill="none"
                        stroke={isConnectSrc ? '#10B981' : isCurrentStepNode ? '#00F5D4' : '#F43F5E'}
                        strokeWidth={isCurrentStepNode ? 2.2 : 1.5}
                        strokeDasharray={isSpof && !isCurrentStepNode ? '5 3' : undefined}
                        filter="url(#sd-glow)"
                        opacity={0.85}
                      />
                    )}

                    {/* Node Card */}
                    <rect
                      width={node.width}
                      height={node.height}
                      rx={11}
                      fill="#0d1525"
                      stroke={isSelected ? '#00F5D4' : isSpof ? '#F43F5E' : `${spec.color}77`}
                      strokeWidth={isSelected ? 2 : 1.2}
                    />
                    {/* Top accent bar */}
                    <rect
                      x={1}
                      y={1}
                      width={node.width - 2}
                      height={4.5}
                      rx={3}
                      fill={spec.color}
                      opacity={0.85}
                    />

                    {/* Kind Badge */}
                    <rect
                      x={9}
                      y={12}
                      width={30}
                      height={14}
                      rx={3.5}
                      fill={`${spec.color}22`}
                      stroke={`${spec.color}66`}
                      strokeWidth={0.7}
                    />
                    <text
                      x={24}
                      y={21.5}
                      textAnchor="middle"
                      fontSize="7.8"
                      fontWeight="700"
                      fontFamily="monospace"
                      fill={spec.color}
                    >
                      {spec.badge}
                    </text>

                    {/* Replica count pill */}
                    {node.kind !== 'client' && node.kind !== 'iot' && (
                      <g transform={`translate(${node.width - (showCapBadges ? 76 : 36)}, 12)`}>
                        <rect
                          width={28}
                          height={14}
                          rx={3.5}
                          fill={isSpof ? '#4c0519' : '#111c32'}
                          stroke={isSpof ? '#F43F5E' : '#334155'}
                          strokeWidth={0.7}
                        />
                        <text
                          x={14}
                          y={9.5}
                          textAnchor="middle"
                          fontSize="7.6"
                          fontFamily="monospace"
                          fontWeight="700"
                          fill={isSpof ? '#FDA4AF' : '#cbd5e1'}
                        >
                          ×{node.replicas}
                        </text>
                      </g>
                    )}

                    {/* CAP Badge */}
                    {showCapBadges && (
                      <g transform={`translate(${node.width - 44}, 12)`}>
                        <rect
                          width={36}
                          height={14}
                          rx={3.5}
                          fill={cap.bg}
                          stroke={cap.border}
                          strokeWidth={0.6}
                        />
                        <text
                          x={18}
                          y={9.5}
                          textAnchor="middle"
                          fontSize="6.7"
                          fontFamily="monospace"
                          fontWeight="700"
                          fill={cap.text}
                        >
                          {node.capMode === 'Stateless' ? 'STLS' : node.capMode}
                        </text>
                      </g>
                    )}

                    {/* Label */}
                    <text
                      x={10}
                      y={42}
                      fontSize="11"
                      fontWeight="700"
                      fill="#f8fafc"
                      fontFamily="system-ui, -apple-system, sans-serif"
                    >
                      {node.label.length > 20 ? `${node.label.slice(0, 19)}…` : node.label}
                    </text>

                    {/* Tech stack */}
                    <text x={10} y={55} fontSize="8.4" fontFamily="monospace" fill={spec.color} opacity={0.92}>
                      {node.tech.length > 25 ? `${node.tech.slice(0, 24)}…` : node.tech}
                    </text>

                    {/* Role */}
                    <text x={10} y={66} fontSize="7.7" fill="#94a3b8">
                      {node.role.length > 28 ? `${node.role.slice(0, 27)}…` : node.role}
                    </text>

                    {/* SPOF tag bottom right */}
                    {isSpof && (
                      <g transform={`translate(${node.width - 39}, ${node.height - 15})`}>
                        <rect width={33} height={11} rx={2.5} fill="#F43F5E" />
                        <text x={16.5} y={8} textAnchor="middle" fontSize="6.5" fontWeight="800" fill="#fff">
                          SPOF!
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>

            {/* Active Flow Step Narration Banner */}
            {currentFlowStep && activeFlow && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-cyan-500/30 bg-cyan-950/40 px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-6 items-center rounded-full bg-cyan-500/20 px-2.5 font-mono text-[11px] font-bold text-cyan-300">
                    {flowStepIdx + 1} / {activeFlow.steps.length}
                  </span>
                  <div>
                    <span className="font-semibold text-white">{currentFlowStep.title}</span>
                    <span className="ml-2 text-slate-300">{currentFlowStep.detail}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {activeFlow.steps.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setIsPlayingFlow(false);
                        setFlowStepIdx(idx);
                      }}
                      className={`h-2 rounded-full transition-all ${
                        idx === flowStepIdx ? 'w-5 bg-cyan-400' : idx < flowStepIdx ? 'w-2 bg-cyan-500/50' : 'w-2 bg-slate-700'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Subtle Legend & Flow Filter Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 bg-slate-950/80 px-3 py-1.5 text-[10px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFilterFlowKind('all')}
                  className={`rounded px-1.5 py-0.5 font-mono transition ${
                    filterFlowKind === 'all' ? 'bg-slate-800 text-white' : 'text-slate-500 hover:text-slate-300'
                  }`}
                >
                  Tous ({edges.length})
                </button>
                {(['read', 'write', 'async', 'media', 'realtime'] as SDFlowKind[]).map((k) => {
                  const cnt = edges.filter((e) => e.flowKind === k).length;
                  if (cnt === 0) return null;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setFilterFlowKind((prev) => (prev === k ? 'all' : k))}
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono transition ${
                        filterFlowKind === k ? 'bg-slate-800 text-white ring-1 ring-slate-600' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <span className="h-1.5 w-3 rounded-full" style={{ backgroundColor: FLOW_COLORS[k] }} />
                      {FLOW_LABELS[k]} ({cnt})
                    </button>
                  );
                })}
              </div>
              <span className="text-slate-500">
                Glissez les blocs pour réorganiser · Cliquez un bloc ou un flux pour l’éditer
              </span>
            </div>
          </div>
        </div>

        {/* Contextual Node / Edge Inspector */}
        {selectedNode && (
          <div className="xl:col-span-3">
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/90 p-3.5 text-xs">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <div className="flex items-center gap-2">
                  <span
                    className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold"
                    style={{
                      backgroundColor: `${NODE_STYLE_MAP[selectedNode.kind].color}22`,
                      color: NODE_STYLE_MAP[selectedNode.kind].color,
                    }}
                  >
                    {NODE_STYLE_MAP[selectedNode.kind].badge}
                  </span>
                  <span className="font-semibold text-white">Inspecteur Bloc</span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => deleteNode(selectedNode.id)}
                    className="rounded p-1 text-rose-400 hover:bg-rose-500/15"
                    title="Supprimer ce composant"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectNodeId(null)}
                    className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <label className="block space-y-1">
                <span className="text-[10px] uppercase tracking-wider text-slate-400">Nom</span>
                <input
                  value={selectedNode.label}
                  onChange={(e) => updateNode(selectedNode.id, { label: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[10px] uppercase tracking-wider text-slate-400">Technologie</span>
                <input
                  value={selectedNode.tech}
                  onChange={(e) => updateNode(selectedNode.id, { tech: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-[11px] text-cyan-200 outline-none focus:border-cyan-400"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[10px] uppercase tracking-wider text-slate-400">Rôle</span>
                <input
                  value={selectedNode.role}
                  onChange={(e) => updateNode(selectedNode.id, { role: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-cyan-400"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400">CAP Mode</span>
                  <select
                    value={selectedNode.capMode}
                    onChange={(e) => updateNode(selectedNode.id, { capMode: e.target.value as SDCapMode })}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                  >
                    <option value="CP">CP (ACID)</option>
                    <option value="AP">AP (Dispo)</option>
                    <option value="Stateless">Stateless</option>
                    <option value="Edge">Edge</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400">
                    Réplicas {spofSet.has(selectedNode.id) && <span className="text-rose-400">(SPOF)</span>}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={selectedNode.replicas}
                    onChange={(e) =>
                      updateNode(selectedNode.id, { replicas: Math.max(1, Number(e.target.value) || 1) })
                    }
                    className={`w-full rounded-lg border bg-slate-950 px-2.5 py-1.5 font-mono text-xs outline-none ${
                      spofSet.has(selectedNode.id)
                        ? 'border-rose-500 text-rose-200'
                        : 'border-slate-700 text-white focus:border-cyan-400'
                    }`}
                  />
                </label>
              </div>

              {(selectedNode.kind === 'cache' || selectedNode.kind === 'cdn') && (
                <label className="block space-y-1">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400">TTL / Invalidation</span>
                  <input
                    value={selectedNode.ttl ?? ''}
                    placeholder="ex. 15 min LRU + purge upload"
                    onChange={(e) => updateNode(selectedNode.id, { ttl: e.target.value })}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-cyan-400"
                  />
                </label>
              )}

              {(selectedNode.kind === 'sql_db' || selectedNode.kind === 'nosql_db') && (
                <label className="block space-y-1">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400">Clé de Sharding</span>
                  <input
                    value={selectedNode.shardKey ?? ''}
                    placeholder="ex. hotel_id ou (chat_id, day)"
                    onChange={(e) => updateNode(selectedNode.id, { shardKey: e.target.value })}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-[11px] text-amber-200 outline-none focus:border-cyan-400"
                  />
                </label>
              )}

              <label className="block space-y-1">
                <span className="text-[10px] uppercase tracking-wider text-slate-400">Notes d’architecture</span>
                <textarea
                  rows={3}
                  value={selectedNode.notes ?? ''}
                  placeholder="Justification, goulot, fallback..."
                  onChange={(e) => updateNode(selectedNode.id, { notes: e.target.value })}
                  className="w-full resize-none rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-300 outline-none focus:border-cyan-400"
                />
              </label>
            </div>
          </div>
        )}

        {!selectedNode && selectedEdge && (
          <div className="xl:col-span-3">
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/90 p-3.5 text-xs">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="font-semibold text-white">Inspecteur Flux</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => deleteEdge(selectedEdge.id)}
                    className="rounded p-1 text-rose-400 hover:bg-rose-500/15"
                    title="Supprimer ce flux"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedEdgeId(null)}
                    className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <label className="block space-y-1">
                <span className="text-[10px] uppercase tracking-wider text-slate-400">Libellé</span>
                <input
                  value={selectedEdge.label}
                  onChange={(e) => updateEdge(selectedEdge.id, { label: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400">Protocole</span>
                  <select
                    value={selectedEdge.protocol}
                    onChange={(e) => updateEdge(selectedEdge.id, { protocol: e.target.value as SDProtocol })}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none"
                  >
                    {(['HTTPS', 'WebSocket', 'gRPC', 'SQL', 'RESP', 'Kafka', 'Signed/Range', 'MQTT', 'Push'] as SDProtocol[]).map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400">Type</span>
                  <select
                    value={selectedEdge.flowKind}
                    onChange={(e) => updateEdge(selectedEdge.id, { flowKind: e.target.value as SDFlowKind })}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none"
                  >
                    {(['read', 'write', 'async', 'media', 'realtime'] as SDFlowKind[]).map((k) => (
                      <option key={k} value={k}>{FLOW_LABELS[k]}</option>
                    ))}
                  </select>
                </label>
              </div>

              <button
                type="button"
                onClick={() => updateEdge(selectedEdge.id, { encrypted: !selectedEdge.encrypted })}
                className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-xs transition ${
                  selectedEdge.encrypted
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                    : 'border-slate-700 bg-slate-950 text-slate-400'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5" />
                  Chiffré (TLS / mTLS / E2EE)
                </span>
                {selectedEdge.encrypted && <Check className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
