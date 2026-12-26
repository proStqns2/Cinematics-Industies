import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Layers,
  Download,
  Image as ImageIcon,
  Box,
  Compass,
  ZoomIn,
  ZoomOut,
  ExternalLink,
  Sigma,
  PenTool,
  Activity,
  Sliders,
  Sparkles,
  Search,
  Keyboard,
  Sun,
  Moon,
} from 'lucide-react';
import {
  KinematicQuickPaletteModal,
  KinematicShortcutsModal,
  SHORTCUT_KEY_TO_JOINT,
} from '../kinematics/KinematicQuickPaletteModal';
import type { JointType, MechanicalAnalysis, MechaProject } from '../../types/mecha';
import {
  buildGearToothPoints,
  getJointSymbolProjection,
  projectPoint,
  solveKinematics,
  type Camera3D,
  type ProjectionView,
  type KinematicTelemetryItem,
} from '../../engine/kinematicEngine';
import { computeComputationalMechanics } from '../../engine/computationalMechanics';
import { Iso3952Symbol } from '../../engine/iso3952Symbols';
import { buildKinematicTorsorLatex, JOINT_CATALOG } from '../../utils/mechanicalCalc';
import { MathFormula } from '../../utils/mathLatex';
import { exportPng4KFromSvg, exportSvgFromElement, slugify } from '../../engine/exportEngine';
import { IsoBuilderDock, type BuilderToolState } from '../kinematics/IsoBuilderDock';
import { ParametricModelerPanel } from '../kinematics/ParametricModelerPanel';
import { evaluateMotionLaw, type MotionLawKind } from '../../engine/customMechanismSolver';
import {
  auditJointAttachments,
  autoRepairJointAttachments,
  connectTwoJointsWithBar,
  moveJointWithAttachedSegments,
  placeJointSmart,
  resolveMagneticSnap,
  type SnapResult,
} from '../kinematics/attachmentEngine';
import { MecaScanStudio } from '../kinematics/MecaScanStudio';

interface KinematicWorkshopProps {
  project: MechaProject;
  analysis: MechanicalAnalysis;
  selectedSolidId: string | null;
  selectedJointId: string | null;
  builderOpen?: boolean;
  initialBuilderJoint?: JointType;
  canUndo?: boolean;
  canRedo?: boolean;
  onToggleBuilder?: (open: boolean) => void;
  onUpdateProject?: (updater: (p: MechaProject) => MechaProject) => void;
  onSelectDemo?: (demo: MechaProject) => void;
  onLoadCustomProject?: (proj: MechaProject) => void;
  onOpenPySpark?: () => void;
  onNewBlank?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onSelectSolid: (id: string | null) => void;
  onSelectJoint: (id: string | null) => void;
  onOpenJointWorkshop: (jointId: string) => void;
  onNotify: (msg: string) => void;
}

const VIEW_WIDTH = 1040;
const VIEW_HEIGHT = 580;

export const KinematicWorkshop: React.FC<KinematicWorkshopProps> = ({
  project,
  analysis,
  selectedSolidId,
  selectedJointId,
  builderOpen = false,
  initialBuilderJoint,
  canUndo = false,
  canRedo = false,
  onToggleBuilder,
  onUpdateProject,
  onSelectDemo,
  onLoadCustomProject,
  onOpenPySpark,
  onNewBlank,
  onUndo,
  onRedo,
  onSelectSolid,
  onSelectJoint,
  onOpenJointWorkshop,
  onNotify,
}) => {
  const inputDef = project.kinematics.inputParam;
  const additionalInputDefs = project.kinematics.additionalInputParams ?? [];
  const [inputVal, setInputVal] = useState(inputDef.defaultValue);
  const [additionalInputVals, setAdditionalInputVals] = useState<Record<string, number>>(() =>
    Object.fromEntries(additionalInputDefs.map((def) => [def.id, def.defaultValue]))
  );
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [view, setView] = useState<ProjectionView>('xy');
  const [localBuilderOpen, setLocalBuilderOpen] = useState(builderOpen);
  const [showParametricModeler, setShowParametricModeler] = useState(false);
  const [quickPaletteOpen, setQuickPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [paperSheetMode, setPaperSheetMode] = useState(false);
  const [mecaScanOpen, setMecaScanOpen] = useState(false);
  const [hideOnboarding, setHideOnboarding] = useState(false);
  const [snapGridMm, setSnapGridMm] = useState(10);
  const [motionLaw, setMotionLaw] = useState<MotionLawKind>('linear');
  const phaseRef = useRef(0);
  const isBuilderVisible = onToggleBuilder ? builderOpen : localBuilderOpen;
  const setBuilderVisible = (next: boolean) => {
    if (onToggleBuilder) onToggleBuilder(next);
    else setLocalBuilderOpen(next);
  };
  const [showLiveScope, setShowLiveScope] = useState(false);
  const [builderTool, setBuilderTool] = useState<BuilderToolState>({
    mode: initialBuilderJoint ? 'place_joint' : 'select',
    jointType: initialBuilderJoint ?? 'pivot',
    solid1: project.solids[0]?.id ?? 'S0',
    solid2: project.solids[1]?.id ?? project.solids[0]?.id ?? 'S1',
    axis: 'z',
    autoChain: true,
    magneticSnap: true,
    connectFromJointId: null,
  });
  const [hoverSnap, setHoverSnap] = useState<SnapResult | null>(null);
  const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number; z: number } | null>(null);
  const dragJointRef = useRef<{ jointId: string } | null>(null);
  const attachmentAudit = useMemo(() => auditJointAttachments(project), [project]);
  const floatingJointSet = useMemo(
    () => new Set(attachmentAudit.floatingJointIds),
    [attachmentAudit.floatingJointIds]
  );

  // schema-cinematique.com inspired global keyboard shortcuts (Ctrl+K, 1-9/0, E, G, K, A, M, V, B, P, ?)
  const activateJointPlacement = (jointType: JointType) => {
    setBuilderVisible(true);
    setBuilderTool((prev) => ({
      ...prev,
      mode: 'place_joint',
      jointType,
      connectFromJointId: null,
    }));
    const meta = JOINT_CATALOG[jointType];
    onNotify(`Outil actif : ${meta?.label ?? jointType} — cliquez sur le plan pour poser la liaison.`);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickPaletteOpen((v) => !v);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setMecaScanOpen(true);
        return;
      }

      if (inInput || e.ctrlKey || e.metaKey || e.altKey) return;

      const lower = e.key.toLowerCase();
      if (lower in SHORTCUT_KEY_TO_JOINT) {
        e.preventDefault();
        activateJointPlacement(SHORTCUT_KEY_TO_JOINT[lower]);
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      } else if (lower === 'm' || e.key === ' ') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (lower === 'v') {
        e.preventDefault();
        setView((cur) => (cur === 'xy' ? 'iso' : 'xy'));
      } else if (lower === 'b') {
        e.preventDefault();
        setBuilderVisible(!isBuilderVisible);
      } else if (lower === 'p') {
        e.preventDefault();
        setPaperSheetMode((cur) => !cur);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Keyboard shortcuts for fluid CAD editing (Esc, Delete, Ctrl+Z, Ctrl+Y)
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (ev.key === 'Escape') {
        setBuilderTool((t) => ({ ...t, mode: 'select', connectFromJointId: null }));
        setHoverSnap(null);
      } else if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'z') {
        if (ev.shiftKey) {
          ev.preventDefault();
          onRedo?.();
        } else {
          ev.preventDefault();
          onUndo?.();
        }
      } else if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'y') {
        ev.preventDefault();
        onRedo?.();
      } else if ((ev.key === 'Delete' || ev.key === 'Backspace') && selectedJointId && onUpdateProject) {
        ev.preventDefault();
        const victim = project.joints.find((j) => j.id === selectedJointId);
        if (victim) {
          onUpdateProject((p) => ({
            ...p,
            kinematics: { ...p.kinematics, preset: 'generic' },
            joints: p.joints.filter((j) => j.id !== selectedJointId),
            updatedAt: new Date().toISOString().slice(0, 10),
          }));
          onSelectJoint(null);
          onNotify(`Liaison ${victim.id} (${victim.centerLabel}) supprimée.`);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onUndo, onRedo, selectedJointId, onUpdateProject, project.joints, onSelectJoint, onNotify]);

  useEffect(() => {
    if (initialBuilderJoint) {
      setBuilderTool((t) => ({ ...t, mode: 'place_joint', jointType: initialBuilderJoint }));
    }
  }, [initialBuilderJoint]);

  useEffect(() => {
    setBuilderTool((t) => ({
      ...t,
      solid1: project.solids.some((s) => s.id === t.solid1) ? t.solid1 : (project.solids[0]?.id ?? 'S0'),
      solid2: project.solids.some((s) => s.id === t.solid2)
        ? t.solid2
        : (project.solids[1]?.id ?? project.solids[0]?.id ?? 'S0'),
    }));
  }, [project.id, project.solids]);
  const [camera, setCamera] = useState<Camera3D>({
    yawDeg: -28,
    pitchDeg: 22,
    scale: 2.2,
    panX: 0,
    panY: 0,
  });

  const [layers, setLayers] = useState({
    solids: true,
    symbols: true,
    frames: true,
    trajectories: true,
    velocities: true,
    forces: true,
    titleBlock: true,
  });
  const [showClosureLab, setShowClosureLab] = useState(false);

  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{
    active: boolean;
    x: number;
    y: number;
    yaw: number;
    pitch: number;
    panX: number;
    panY: number;
  } | null>(null);
  const dirRef = useRef<1 | -1>(1);

  // Reset input & auto-fit scale when project changes
  useEffect(() => {
    setInputVal(project.kinematics.inputParam.defaultValue);
    setAdditionalInputVals(Object.fromEntries((project.kinematics.additionalInputParams ?? []).map((def) => [def.id, def.defaultValue])));
    dirRef.current = 1;
    const snap = solveKinematics(project, project.kinematics.inputParam.defaultValue);
    const fitScale = Math.max(
      1.1,
      Math.min(2.7, (Math.min(VIEW_WIDTH, VIEW_HEIGHT) * 0.42) / Math.max(80, snap.worldBounds.radius))
    );
    setCamera((c) => ({ ...c, scale: Number(fitScale.toFixed(2)), panX: 0, panY: 0 }));
  }, [project.id]);

  // Keyboard shortcut: Space toggles kinematic simulation (inspired by MechSim)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Smooth 60fps animation loop
  useEffect(() => {
    if (!playing) return;
    let rafId = 0;
    let last = performance.now();
    const span = Math.max(1, inputDef.max - inputDef.min);
    const isContinuous =
      project.kinematics.preset === 'slider-crank' ||
      project.kinematics.preset === 'planetary-gear' ||
      project.kinematics.preset === 'four-bar' ||
      (span >= 300 && inputDef.unit.includes('°'));

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (motionLaw !== 'linear') {
        const freq = (isContinuous ? 0.16 : 0.34) * speed;
        phaseRef.current += (isContinuous ? 1 : dirRef.current) * freq * dt;
        if (isContinuous) {
          phaseRef.current = ((phaseRef.current % 1) + 1) % 1;
        } else if (phaseRef.current >= 1) {
          phaseRef.current = 1;
          dirRef.current = -1;
        } else if (phaseRef.current <= 0) {
          phaseRef.current = 0;
          dirRef.current = 1;
        }
        const shaped = evaluateMotionLaw(phaseRef.current, motionLaw);
        setInputVal(inputDef.min + shaped * span);
        rafId = requestAnimationFrame(tick);
        return;
      }
      setInputVal((prev) => {
        const rate = isContinuous ? span * 0.16 * speed : span * 0.34 * speed;
        if (isContinuous) {
          let next = prev + rate * dt;
          if (next > inputDef.max) next = inputDef.min + (next - inputDef.max);
          return next;
        }
        let next = prev + dirRef.current * rate * dt;
        if (next >= inputDef.max) {
          next = inputDef.max;
          dirRef.current = -1;
        } else if (next <= inputDef.min) {
          next = inputDef.min;
          dirRef.current = 1;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, speed, inputDef.min, inputDef.max, inputDef.unit, project.kinematics.preset, motionLaw]);

  const solidMap = useMemo(
    () => new Map(project.solids.map((s) => [s.id, s])),
    [project.solids]
  );

  const snapshot = useMemo(() => solveKinematics(project, inputVal, additionalInputVals), [project, inputVal, additionalInputVals]);
  const validationTelemetry: KinematicTelemetryItem[] = snapshot.validation && snapshot.validation.status !== 'exact'
    ? [{
        label: 'Validation',
        value: snapshot.validation.status === 'approximate'
          ? 'APPROXIMATIF'
          : snapshot.validation.status === 'invalid'
            ? 'INVALIDE'
            : 'NON SUPPORTÉ',
        unit: snapshot.validation.status === 'approximate'
          ? 'validation géométrique requise'
          : 'aucune géométrie exacte affirmée',
        accent: snapshot.validation.status === 'approximate' ? '#F59E0B' : '#F43F5E',
      }]
    : [];
  const compClosure = useMemo(
    () => (showClosureLab ? computeComputationalMechanics(project, inputVal) : null),
    [showClosureLab, project, inputVal]
  );

  const proj = (p: { x: number; y: number; z: number }) =>
    projectPoint(p, view, camera, snapshot.worldBounds, { w: VIEW_WIDTH, h: VIEW_HEIGHT });

  const solidColor = (id: string) => solidMap.get(id)?.color ?? '#94A3B8';
  const solidDimmed = (id: string) => Boolean(selectedSolidId && selectedSolidId !== id);

  const clientToWorld2D = (clientX: number, clientY: number): { x: number; y: number; z: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0, z: 0 };
    const rect = svg.getBoundingClientRect();
    const sx = ((clientX - rect.left) / Math.max(1, rect.width)) * VIEW_WIDTH;
    const sy = ((clientY - rect.top) / Math.max(1, rect.height)) * VIEW_HEIGHT;
    const cx = VIEW_WIDTH / 2 + camera.panX;
    const cy = VIEW_HEIGHT / 2 + camera.panY;
    const u = (sx - cx) / Math.max(0.2, camera.scale);
    const v = -(sy - cy) / Math.max(0.2, camera.scale);
    const snap5 = (n: number) => Math.round(n / 5) * 5;
    const wb = snapshot.worldBounds;
    if (view === 'xz') return { x: snap5(wb.cx + u), y: snap5(wb.cy), z: snap5(wb.cz + v) };
    if (view === 'yz') return { x: snap5(wb.cx), y: snap5(wb.cy + u), z: snap5(wb.cz + v) };
    return { x: snap5(wb.cx + u), y: snap5(wb.cy + v), z: 0 };
  };

  // Precompute live telemetry sweep curve when scope is open
  const liveScopeData = useMemo(() => {
    if (!showLiveScope) return null;
    const N = 48;
    const pts: Array<{ t: number; y: number }> = [];
    const label = snapshot.telemetry[1]?.label ?? snapshot.telemetry[0]?.label ?? 'Sortie';
    const unit = snapshot.telemetry[1]?.unit ?? snapshot.telemetry[0]?.unit ?? '';
    for (let i = 0; i <= N; i++) {
      const t = inputDef.min + ((inputDef.max - inputDef.min) * i) / N;
      const s = solveKinematics(project, t, additionalInputVals);
      const raw = String(s.telemetry[1]?.value ?? s.telemetry[0]?.value ?? '0').replace(/[^0-9eE.+-]/g, '');
      const y = Number.isFinite(Number(raw)) ? Number(raw) : 0;
      pts.push({ t, y });
    }
    const ys = pts.map((p) => p.y);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    return { pts, minY, maxY: maxY === minY ? minY + 1 : maxY, label, unit };
  }, [showLiveScope, project, inputDef.min, inputDef.max, additionalInputVals, snapshot.telemetry]);

  const snapCoord = (pt: { x: number; y: number; z: number }) =>
    snapGridMm > 0
      ? {
          x: Math.round(pt.x / snapGridMm) * snapGridMm,
          y: Math.round(pt.y / snapGridMm) * snapGridMm,
          z: Math.round(pt.z / snapGridMm) * snapGridMm,
        }
      : pt;

  const placeJointAtClientPoint = (clientX: number, clientY: number, overrideType?: JointType) => {
    if (!onUpdateProject) return;
    const raw = clientToWorld2D(clientX, clientY);
    const snap =
      (builderTool.magneticSnap ?? true)
        ? resolveMagneticSnap(raw, project.joints, { gridMm: Math.max(2, snapGridMm), magnetRadiusMm: 18 })
        : {
            ...snapCoord(raw),
            snappedToJointId: null,
            snappedToJointLabel: null,
            suggestedSolidId: null,
            guideX: null,
            guideY: null,
            distanceMm: 999,
          };

    const res = placeJointSmart(project, {
      type: overrideType ?? builderTool.jointType,
      position: { x: snap.x, y: snap.y, z: snap.z },
      axis: builderTool.axis,
      solid1: snap.suggestedSolidId || builderTool.solid1 || project.solids[0]?.id || 'S0',
      solid2: builderTool.solid2 || project.solids[1]?.id || 'S1',
      autoChain: builderTool.autoChain ?? true,
      snappedFromJointId: snap.snappedToJointId,
    });

    onUpdateProject(() => ({
      ...res.nextProject,
      kinematics: {
        ...res.nextProject.kinematics,
        inputParam: {
          ...res.nextProject.kinematics.inputParam,
          drivenJointId:
            project.joints.length === 0
              ? res.createdJoint.id
              : res.nextProject.kinematics.inputParam.drivenJointId,
        },
      },
    }));
    setBuilderTool((t) => ({
      ...t,
      solid1: (t.autoChain ?? true) ? res.nextSolid1 : t.solid1,
      solid2: res.nextSolid2,
    }));
    onSelectJoint(res.createdJoint.id);
    onNotify(
      `${JOINT_CATALOG[res.createdJoint.type].shortLabel} ${res.createdJoint.id} (${res.createdJoint.centerLabel}) attachée : ${res.createdJoint.solid1} ↔ ${res.createdJoint.solid2}${
        snap.snappedToJointLabel ? ` (aimanté sur ${snap.snappedToJointLabel})` : ''
      }`
    );
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    // ISO 3952 Symbol Placement Mode: click anywhere on grid to drop & auto-attach joint!
    if (isBuilderVisible && builderTool.mode === 'place_joint' && onUpdateProject) {
      placeJointAtClientPoint(e.clientX, e.clientY);
      return;
    }

    if ((e.target as HTMLElement).dataset?.interactive === 'true') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      x: e.clientX,
      y: e.clientY,
      yaw: camera.yawDeg,
      pitch: camera.pitchDeg,
      panX: camera.panX,
      panY: camera.panY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rawWorld = clientToWorld2D(e.clientX, e.clientY);
    if (dragJointRef.current && onUpdateProject) {
      const targetId = dragJointRef.current.jointId;
      const snap =
        (builderTool.magneticSnap ?? true)
          ? resolveMagneticSnap(rawWorld, project.joints, {
              gridMm: Math.max(2, snapGridMm),
              magnetRadiusMm: 16,
              ignoreJointId: targetId,
            })
          : {
              ...snapCoord(rawWorld),
              snappedToJointId: null,
              snappedToJointLabel: null,
              suggestedSolidId: null,
              guideX: null,
              guideY: null,
              distanceMm: 999,
            };
      setHoverSnap(snap);
      onUpdateProject((p) =>
        moveJointWithAttachedSegments(p, targetId, { x: snap.x, y: snap.y, z: snap.z })
      );
      return;
    }

    if (isBuilderVisible && (builderTool.mode === 'place_joint' || builderTool.mode === 'connect_bar')) {
      setCursorWorld(rawWorld);
      if (builderTool.magneticSnap ?? true) {
        setHoverSnap(
          resolveMagneticSnap(rawWorld, project.joints, {
            gridMm: Math.max(2, snapGridMm),
            magnetRadiusMm: 18,
          })
        );
      } else {
        setHoverSnap(null);
      }
    } else if (hoverSnap) {
      setHoverSnap(null);
    }

    const d = dragRef.current;
    if (!d?.active) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (view === 'iso' && !e.shiftKey) {
      setCamera((c) => ({
        ...c,
        yawDeg: d.yaw + dx * 0.45,
        pitchDeg: Math.max(-80, Math.min(80, d.pitch + dy * 0.45)),
      }));
    } else {
      setCamera((c) => ({
        ...c,
        panX: d.panX + dx,
        panY: d.panY + dy,
      }));
    }
  };

  const handlePointerUp = () => {
    dragRef.current = null;
    dragJointRef.current = null;
  };

  const handleCanvasDragOver = (e: React.DragEvent<SVGSVGElement>) => {
    if (e.dataTransfer.types.includes('application/x-si-joint')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      const rawWorld = clientToWorld2D(e.clientX, e.clientY);
      setHoverSnap(
        resolveMagneticSnap(rawWorld, project.joints, {
          gridMm: Math.max(2, snapGridMm),
          magnetRadiusMm: 18,
        })
      );
    }
  };

  const handleCanvasDrop = (e: React.DragEvent<SVGSVGElement>) => {
    const jType = e.dataTransfer.getData('application/x-si-joint') as JointType | '';
    if (!jType || !(jType in JOINT_CATALOG)) return;
    e.preventDefault();
    placeJointAtClientPoint(e.clientX, e.clientY, jType as JointType);
    setHoverSnap(null);
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.09 : 0.92;
    setCamera((c) => ({
      ...c,
      scale: Math.max(0.6, Math.min(5.5, c.scale * factor)),
    }));
  };

  const resetCamera = () => {
    const fitScale = Math.max(
      1.1,
      Math.min(2.7, (Math.min(VIEW_WIDTH, VIEW_HEIGHT) * 0.42) / Math.max(80, snapshot.worldBounds.radius))
    );
    setCamera({ yawDeg: -28, pitchDeg: 22, scale: Number(fitScale.toFixed(2)), panX: 0, panY: 0 });
  };

  const activeJoint = selectedJointId
    ? project.joints.find((j) => j.id === selectedJointId) ?? null
    : null;
  const activeSolid = selectedSolidId ? solidMap.get(selectedSolidId) ?? null : null;

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    exportSvgFromElement(svgRef.current, `${slugify(project.name)}_cinematique_${view}.svg`);
    onNotify('Schéma cinématique SVG HD exporté.');
  };

  const handleExportPng = async () => {
    if (!svgRef.current) return;
    await exportPng4KFromSvg(svgRef.current, `${slugify(project.name)}_cinematique_${view}_4K.png`);
    onNotify('Schéma cinématique PNG 4K (3840px) exporté.');
  };

  return (
    <div className="h-full flex flex-col overflow-hidden bg-[var(--si-v5-bg-main)]">
      <MecaScanStudio open={mecaScanOpen} onClose={() => setMecaScanOpen(false)} onNotify={onNotify} />
      {/* Top Toolbar: Builder + Demo Picker + Projection + Layers + Export */}
      <div className="px-3 py-2 glass-panel border-x-0 border-t-0 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          {onUpdateProject && (
            <button
              type="button"
              onClick={() => setBuilderVisible(!isBuilderVisible)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                isBuilderVisible
                  ? 'bg-[#00F5D4] text-[#070B14] border-[#00F5D4] shadow-[0_0_16px_-3px_rgba(0,245,212,0.55)]'
                  : 'bg-cyan-500/12 text-[#00F5D4] border-cyan-500/40 hover:bg-cyan-500/20'
              }`}
              title="Ouvrir la palette interactive des 12 symboles de liaisons ISO 3952"
            >
              <PenTool className="w-3.5 h-3.5" />
              Construire ISO
            </button>
          )}

          {onNewBlank && (
            <button
              type="button"
              onClick={() => {
                onNewBlank();
                setBuilderVisible(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/12 px-2.5 py-1.5 font-mono text-[10px] font-semibold text-cyan-200 transition hover:border-cyan-300 hover:bg-cyan-500/20 cursor-pointer"
              title="Ouvrir une nouvelle feuille cinématique ISO 3952 vierge"
            >
              <span>+ Nouveau vierge</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMecaScanOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 font-mono text-[10px] font-semibold text-amber-200 transition hover:border-amber-300 hover:bg-amber-500/20 cursor-pointer"
            title="Scanner un système cinématique [Ctrl+I]"
          >
            <Search className="h-3.5 w-3.5" />
            Scanner système [Ctrl+I]
          </button>

          {/* Projection selector */}
          <div className="flex items-center gap-1 bg-[var(--si-v5-bg-main)] p-0.5 rounded-lg border border-slate-800">
            {(
              [
                { id: 'xy', label: 'Face (x,y)' },
                { id: 'xz', label: 'Dessus (x,z)' },
                { id: 'yz', label: 'Droite (y,z)' },
                { id: 'iso', label: 'Iso 3D', icon: true },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                onClick={() => setView(p.id)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-mono transition-all cursor-pointer ${
                  view === p.id
                    ? 'bg-[#00F5D4] text-[#070B14] font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {'icon' in p && p.icon && <Box className="w-3 h-3" />}
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Layer toggles */}
        <div className="flex flex-wrap items-center gap-1">
          <Layers className="w-3.5 h-3.5 text-slate-500 mr-0.5 hidden sm:block" />
          {(
            [
              ['solids', 'Solides'],
              ['symbols', 'ISO 3952'],
              ['frames', 'Repères'],
              ['trajectories', 'Traj.'],
              ['velocities', 'Vitesses'],
              ['forces', 'Efforts'],
              ['titleBlock', 'Cartouche'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
              className={`px-2 py-1 rounded-md text-[10px] font-mono border transition-colors cursor-pointer ${
                layers[key]
                  ? 'bg-[#00F5D4]/12 border-[#00F5D4]/40 text-[#00F5D4]'
                  : 'bg-slate-900/60 border-slate-800 text-slate-500 hover:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Zoom + Quick Exports */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => setCamera((c) => ({ ...c, scale: Math.max(0.6, c.scale * 0.86) }))}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
            title="Dézoomer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setCamera((c) => ({ ...c, scale: Math.min(5.5, c.scale * 1.15) }))}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
            title="Zoomer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={resetCamera}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-[#00F5D4] cursor-pointer"
            title="Recentrer la vue"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setShowLiveScope((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-mono cursor-pointer transition-colors ${
              showLiveScope
                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
            }`}
            title="Afficher la courbe cinématique live (oscilloscope)"
          >
            <Activity className="w-3 h-3 text-emerald-300" />
            Courbe
          </button>
          <button
            onClick={() => setShowClosureLab((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-mono cursor-pointer transition-colors ${
              showClosureLab
                ? 'bg-violet-500/20 border-violet-400/60 text-violet-200'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
            }`}
            title="Afficher les équations de fermeture géométrique & rang jacobien (Labo)"
          >
            <Sigma className="w-3 h-3 text-violet-300" />
            Labo
          </button>
          <button
            onClick={() => setShowParametricModeler((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-mono cursor-pointer transition-colors ${
              showParametricModeler
                ? 'bg-[#00F5D4]/20 border-[#00F5D4]/70 text-[#00F5D4]'
                : 'bg-slate-900 hover:bg-slate-800 border-cyan-500/40 text-cyan-200'
            }`}
            title="Modeleur Paramétrique & CAO Libre (Solides, Liaisons, Barres, Assistant Créer, Lois moteur)"
          >
            <Sliders className="w-3 h-3 text-[#00F5D4]" />
            Modeleur CAO
          </button>
          {onOpenPySpark && (
            <button
              onClick={onOpenPySpark}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-sky-500/45 bg-sky-500/10 hover:bg-sky-500/20 text-[10px] font-mono text-sky-200 cursor-pointer transition-colors"
              title="Analyser la télémétrie de ce mécanisme dans Apache PySpark Studio"
            >
              <Sparkles className="w-3 h-3 text-sky-300" />
              PySpark
            </button>
          )}
          <button
            type="button"
            onClick={() => setQuickPaletteOpen(true)}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-amber-400/45 bg-amber-500/10 hover:bg-amber-500/20 text-[10px] font-mono text-amber-200 cursor-pointer transition-colors"
            title="Palette rapide d'insertion des 20 liaisons ISO 3952 (Ctrl+K)"
          >
            <Search className="w-3 h-3 text-amber-300" />
            <span>Liaisons</span>
            <kbd className="hidden rounded bg-black/40 px-1 text-[8.5px] text-amber-300 sm:inline">Ctrl+K</kbd>
          </button>
          <button
            type="button"
            onClick={() => setPaperSheetMode((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-mono cursor-pointer transition-colors ${
              paperSheetMode
                ? 'bg-slate-100 border-slate-300 text-slate-900 font-bold'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
            }`}
            title="Basculer feuille Papier ISO (clair) / Blueprint (sombre) — touche P"
          >
            {paperSheetMode ? <Sun className="w-3 h-3 text-amber-600" /> : <Moon className="w-3 h-3 text-cyan-300" />}
            <span className="hidden xl:inline">{paperSheetMode ? 'Papier' : 'Blueprint'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            className="inline-flex items-center justify-center p-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-300 cursor-pointer"
            title="Raccourcis clavier mode libre (?)"
            aria-label="Raccourcis clavier"
          >
            <Keyboard className="w-3.5 h-3.5 text-[#00F5D4]" />
          </button>
          <div className="w-px h-4 bg-slate-800 mx-0.5" />
          <button
            onClick={handleExportSvg}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-200 cursor-pointer"
            title="Exporter SVG HD"
          >
            <Download className="w-3 h-3 text-[#00F5D4]" />
            SVG
          </button>
          <button
            onClick={handleExportPng}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-200 cursor-pointer"
            title="Exporter PNG 4K"
          >
            <ImageIcon className="w-3 h-3 text-amber-400" />
            4K
          </button>
        </div>
      </div>

      {/* Optional CAD Parametric Modeler Drawer (Create & Edit from scratch!) */}
      {showParametricModeler && onUpdateProject && (
        <div className="border-b border-slate-800 bg-[var(--si-v5-bg-main)] px-3 py-2.5">
          <ParametricModelerPanel
            project={project}
            selectedSolidId={selectedSolidId}
            selectedJointId={selectedJointId}
            snapGridMm={snapGridMm}
            motionLaw={motionLaw}
            onChangeSnapGrid={setSnapGridMm}
            onChangeMotionLaw={setMotionLaw}
            onUpdateProject={onUpdateProject}
            onLoadProject={(proj) => {
              if (onLoadCustomProject) onLoadCustomProject(proj);
              else onUpdateProject(() => proj);
            }}
            onSelectSolid={onSelectSolid}
            onSelectJoint={onSelectJoint}
            onClose={() => setShowParametricModeler(false)}
            onNotify={onNotify}
          />
        </div>
      )}

      {/* Main Split: Optional ISO 3952 Symbol Builder Dock + Interactive SVG Stage */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {isBuilderVisible && onUpdateProject && (
          <IsoBuilderDock
            project={project}
            tool={builderTool}
            selectedJointId={selectedJointId}
            selectedSolidId={selectedSolidId}
            canUndo={canUndo}
            canRedo={canRedo}
            onChangeTool={(patch) => setBuilderTool((t) => ({ ...t, ...patch }))}
            onUndo={() => onUndo?.()}
            onRedo={() => onRedo?.()}
            onNewBlank={() => onNewBlank?.()}
            onUpdateProject={onUpdateProject}
            onSelectJoint={onSelectJoint}
            onSelectSolid={onSelectSolid}
            onClose={() => setBuilderVisible(false)}
            onNotify={onNotify}
          />
        )}

      {/* Interactive SVG Stage */}
      <div className="relative flex-1 min-h-0 overflow-hidden hud-canvas-grid">
        {/* Live Telemetry Floating HUD Ribbon (Top-Left) */}
        <div className="absolute top-3 left-3 z-10 flex flex-wrap gap-1.5 pointer-events-none max-w-[78%]">
          {[...snapshot.telemetry, ...validationTelemetry].map((t) => (
            <div
              key={t.label}
              className="px-2.5 py-1 rounded-lg bg-[var(--si-v5-bg-secondary)]/82 backdrop-blur-md border border-slate-800/90 leading-tight"
            >
              <div className="text-[9px] font-mono uppercase tracking-wider text-slate-400">
                {t.label}
              </div>
              <div className="font-mono text-xs font-bold" style={{ color: t.accent || '#E2E8F0' }}>
                {t.value}{' '}
                <span className="text-[10px] font-normal text-slate-400">{t.unit}</span>
              </div>
            </div>
          ))}
        </div>

        {/* ISO 3D Rotation Hint */}
        {view === 'iso' && (
          <div className="absolute top-3 right-3 z-10 px-2.5 py-1 rounded-lg bg-[#00F5D4]/12 border border-[#00F5D4]/35 text-[10px] font-mono text-[#00F5D4] flex items-center gap-1.5 pointer-events-none">
            <Compass className="w-3.5 h-3.5" />
            Glisser = Rotation 3D · Yaw {Math.round(camera.yawDeg)}° / Pitch {Math.round(camera.pitchDeg)}°
          </div>
        )}

        {/* Progressive-Disclosure Labo Loop-Closure Popover */}
        {showClosureLab && compClosure && (
          <div className="absolute top-14 right-3 z-20 w-[340px] max-w-[calc(100%-1.5rem)] rounded-xl glass-panel-cyan p-3 shadow-2xl space-y-2">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1.5">
              <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-violet-300 font-bold">
                <Sigma className="w-3.5 h-3.5" />
                Labo · Fermeture & Rang
              </div>
              <button
                onClick={() => setShowClosureLab(false)}
                className="text-slate-400 hover:text-white text-xs cursor-pointer"
              >
                ×
              </button>
            </div>
            <div className="text-[11px] font-semibold text-white">{compClosure.closure.label}</div>
            {compClosure.closure.grashofClass && (
              <div className="text-[10px] font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded px-2 py-0.5">
                {compClosure.closure.grashofClass}
              </div>
            )}
            <div className="space-y-1.5 bg-[var(--si-v5-bg-main)] border border-slate-800 rounded-lg p-2 overflow-x-auto text-[11px]">
              {compClosure.closure.equationsLatex.map((eq, i) => (
                <div key={i}>
                  <MathFormula latex={eq} />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-1.5 font-mono text-[9.5px] text-center">
              <div className="p-1.5 rounded bg-slate-950 border border-slate-800">
                <div className="text-slate-500">Rang r_c</div>
                <div className="text-[#00F5D4] font-bold">
                  {compClosure.jacobian.rankSpatial}/{compClosure.jacobian.equationsSpatial}
                </div>
              </div>
              <div className="p-1.5 rounded bg-slate-950 border border-slate-800">
                <div className="text-slate-500">Résidu</div>
                <div className="text-emerald-300 font-bold">
                  {compClosure.closure.residualMm < 1e-6 ? '0.00' : compClosure.closure.residualMm} mm
                </div>
              </div>
              <div className="p-1.5 rounded bg-slate-950 border border-slate-800">
                <div className="text-slate-500">Boucles γ</div>
                <div className="text-amber-300 font-bold">{compClosure.closedLoops.length}</div>
              </div>
            </div>
          </div>
        )}

        {/* schema-cinematique.com inspired 3-step onboarding card when starting from a blank canvas */}
        {project.joints.length === 0 && !hideOnboarding && (
          <div className="pointer-events-auto absolute left-1/2 top-5 z-20 w-[min(92%,640px)] -translate-x-1/2 rounded-xl border border-cyan-400/40 bg-[var(--si-v5-bg-secondary)]/94 p-4 shadow-[0_24px_60px_-16px_rgba(0,0,0,0.9)] backdrop-blur-xl">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
              <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#00F5D4]">
                MODE LIBRE NF EN ISO 3952 — 3 ÉTAPES
              </div>
              <button
                type="button"
                onClick={() => setHideOnboarding(true)}
                className="font-mono text-[10px] text-slate-400 hover:text-white cursor-pointer"
              >
                Masquer ✕
              </button>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3 text-[11px]">
              <button
                type="button"
                onClick={() => setQuickPaletteOpen(true)}
                className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 text-left transition hover:border-cyan-400/55 cursor-pointer"
              >
                <div className="font-mono text-[10px] font-bold text-[#00F5D4]">1 · POSEZ DES LIAISONS</div>
                <div className="mt-0.5 text-slate-300">Appuyez sur <kbd className="rounded bg-black/50 px-1 text-amber-300">Ctrl+K</kbd> ou <kbd className="rounded bg-black/50 px-1 text-amber-300">1–9</kbd>, puis cliquez sur le plan.</div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setBuilderVisible(true);
                  setBuilderTool((t) => ({ ...t, mode: 'connect_bar', connectFromJointId: null }));
                }}
                className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 text-left transition hover:border-cyan-400/55 cursor-pointer"
              >
                <div className="font-mono text-[10px] font-bold text-amber-300">2 · RELIEZ-LES</div>
                <div className="mt-0.5 text-slate-300">Activez l’outil barre ou le chaînage magnétique pour former vos solides.</div>
              </button>
              <button
                type="button"
                onClick={() => setPlaying(true)}
                className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 text-left transition hover:border-emerald-400/55 cursor-pointer"
              >
                <div className="font-mono text-[10px] font-bold text-emerald-300">3 · ANIMEZ &amp; CALCULEZ</div>
                <div className="mt-0.5 text-slate-300">Touche <kbd className="rounded bg-black/50 px-1 text-emerald-300">M</kbd> pour simuler · <kbd className="rounded bg-black/50 px-1 text-cyan-300">V</kbd> pour 3D ISO.</div>
              </button>
            </div>
          </div>
        )}

        <svg
          ref={svgRef}
          viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
          style={
            paperSheetMode
              ? { filter: 'invert(0.93) hue-rotate(180deg) contrast(1.08)', background: '#0b0e14' }
              : undefined
          }
          className={`w-full h-full select-none transition-[filter] duration-300 ${
            isBuilderVisible && (builderTool.mode === 'place_joint' || builderTool.mode === 'connect_bar')
              ? 'cursor-crosshair'
              : view === 'iso'
                ? 'cursor-grab active:cursor-grabbing'
                : 'cursor-move'
          }`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            setHoverSnap(null);
            setCursorWorld(null);
          }}
          onDragOver={handleCanvasDragOver}
          onDrop={handleCanvasDrop}
          onWheel={handleWheel}
        >
          <defs>
            <filter id="mecha-glow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="3.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <marker
              id="arrow-vel"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#10B981" />
            </marker>
            <marker
              id="arrow-force"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#F43F5E" />
            </marker>
            <pattern id="ground-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="8" stroke="#64748B" strokeWidth="1.4" strokeOpacity="0.6" />
            </pattern>
          </defs>

          {/* Subtle center blueprint crosshairs inside SVG for exported image sharpness */}
          <g stroke="rgba(0, 245, 212, 0.06)" strokeWidth="1">
            {Array.from({ length: 11 }).map((_, i) => (
              <line key={`vg-${i}`} x1={i * 104} y1={0} x2={i * 104} y2={VIEW_HEIGHT} />
            ))}
            {Array.from({ length: 7 }).map((_, i) => (
              <line key={`hg-${i}`} x1={0} y1={i * 96} x2={VIEW_WIDTH} y2={i * 96} />
            ))}
          </g>

          {/* 1. Trajectories Layer */}
          {layers.trajectories &&
            snapshot.trajectories.map((traj) => {
              const pts = traj.points.map((pt) => {
                const s = proj(pt);
                return `${s.x.toFixed(1)},${s.y.toFixed(1)}`;
              });
              const dimmed = solidDimmed(traj.solidId);
              return (
                <g key={traj.id} opacity={dimmed ? 0.12 : 0.65}>
                  {traj.closed ? (
                    <polygon
                      points={pts.join(' ')}
                      fill="none"
                      stroke={traj.color}
                      strokeWidth={1.3}
                      strokeDasharray="5 4"
                    />
                  ) : (
                    <polyline
                      points={pts.join(' ')}
                      fill="none"
                      stroke={traj.color}
                      strokeWidth={1.3}
                      strokeDasharray="5 4"
                    />
                  )}
                </g>
              );
            })}

          {/* 2. Gears Layer (for planetary gearbox) */}
          {layers.solids &&
            snapshot.gears.map((gear) => {
              const toothPts = buildGearToothPoints(
                gear.center,
                gear.radius,
                gear.teeth,
                gear.angleRad,
                gear.internal
              )
                .map((p) => {
                  const s = proj(p);
                  return `${s.x.toFixed(1)},${s.y.toFixed(1)}`;
                })
                .join(' ');
              const pitchPts = Array.from({ length: 48 }, (_, i) => {
                const a = (i / 48) * 2 * Math.PI;
                const s = proj({
                  x: gear.center.x + gear.radius * Math.cos(a),
                  y: gear.center.y + gear.radius * Math.sin(a),
                  z: gear.center.z,
                });
                return `${s.x.toFixed(1)},${s.y.toFixed(1)}`;
              }).join(' ');
              const col = solidColor(gear.solidId);
              const dimmed = solidDimmed(gear.solidId);
              const isSelected = selectedSolidId === gear.solidId;
              const outerRingPts = gear.internal
                ? Array.from({ length: 48 }, (_, i) => {
                    const a = (i / 48) * 2 * Math.PI;
                    const s = proj({
                      x: gear.center.x + (gear.radius + 12) * Math.cos(a),
                      y: gear.center.y + (gear.radius + 12) * Math.sin(a),
                      z: gear.center.z,
                    });
                    return `${s.x.toFixed(1)},${s.y.toFixed(1)}`;
                  }).join(' ')
                : null;

              return (
                <g
                  key={gear.id}
                  opacity={dimmed ? 0.2 : 1}
                  className="cursor-pointer"
                  data-interactive="true"
                  onClick={() => onSelectSolid(isSelected ? null : gear.solidId)}
                  filter={isSelected ? 'url(#mecha-glow)' : undefined}
                >
                  {outerRingPts && (
                    <polygon
                      points={outerRingPts}
                      fill="url(#ground-hatch)"
                      fillOpacity={0.25}
                      stroke={col}
                      strokeWidth={2.4}
                    />
                  )}
                  <polygon
                    points={toothPts}
                    fill={gear.internal ? '#060A12' : col}
                    fillOpacity={gear.internal ? 0.92 : 0.14}
                    stroke={col}
                    strokeWidth={isSelected ? 2.4 : 1.7}
                  />
                  {/* ISO pitch circle (cercle primitif trait mixte) */}
                  <polygon
                    points={pitchPts}
                    fill="none"
                    stroke={col}
                    strokeOpacity={0.55}
                    strokeWidth={1}
                    strokeDasharray="8 3 2 3"
                  />
                </g>
              );
            })}

          {/* 3. Solid Polygons (piston, nut, chamber) */}
          {layers.solids &&
            snapshot.polygons.map((poly) => {
              const pts = poly.points
                .map((p) => {
                  const s = proj(p);
                  return `${s.x.toFixed(1)},${s.y.toFixed(1)}`;
                })
                .join(' ');
              const col = poly.id === 'gas-chamber' ? '#F59E0B' : solidColor(poly.solidId);
              const dimmed = poly.id === 'gas-chamber' ? false : solidDimmed(poly.solidId);
              const isSel = selectedSolidId === poly.solidId;
              return (
                <polygon
                  key={poly.id}
                  points={pts}
                  fill={col}
                  fillOpacity={poly.fillOpacity ?? 0.16}
                  stroke={poly.strokeWidth === 0 ? 'none' : col}
                  strokeWidth={isSel ? (poly.strokeWidth ?? 2) + 1 : poly.strokeWidth ?? 2}
                  strokeDasharray={poly.dashed ? '4 3' : undefined}
                  opacity={dimmed ? 0.2 : 1}
                  className="cursor-pointer"
                  data-interactive="true"
                  onClick={() => onSelectSolid(isSel ? null : poly.solidId)}
                />
              );
            })}

          {/* 4. Ground hatch symbols (ISO bâti) */}
          {layers.solids &&
            snapshot.groundSupports.map((gs, idx) => {
              const p = proj(gs.pos);
              return (
                <g
                  key={`gs-${idx}`}
                  transform={`translate(${p.x}, ${p.y}) rotate(${gs.angleDeg})`}
                  opacity={solidDimmed('S0') ? 0.2 : 0.85}
                >
                  <line x1={-16} y1={0} x2={16} y2={0} stroke="#64748B" strokeWidth={2} />
                  {[-12, -6, 0, 6, 12].map((hx) => (
                    <line
                      key={hx}
                      x1={hx}
                      y1={0}
                      x2={hx - 5}
                      y2={7}
                      stroke="#64748B"
                      strokeWidth={1.3}
                    />
                  ))}
                </g>
              );
            })}

          {/* 5. Solid Kinematic Segments (sorted back-to-front in 3D!) */}
          {layers.solids &&
            [...snapshot.segments]
              .map((seg) => {
                const s1 = proj(seg.p1);
                const s2 = proj(seg.p2);
                return { seg, s1, s2, depth: (s1.depth + s2.depth) / 2 };
              })
              .sort((a, b) => a.depth - b.depth)
              .map(({ seg, s1, s2 }) => {
                const col = solidColor(seg.solidId);
                const dimmed = solidDimmed(seg.solidId);
                const isSel = selectedSolidId === seg.solidId;
                const baseW = seg.width ?? (seg.kind === 'thick' ? 5 : 2.6);
                return (
                  <g
                    key={seg.id}
                    opacity={dimmed ? 0.18 : 1}
                    className={seg.kind === 'dashed' ? '' : 'cursor-pointer'}
                    data-interactive={seg.kind === 'dashed' ? undefined : 'true'}
                    onClick={() => {
                      if (seg.kind !== 'dashed') {
                        onSelectSolid(isSel ? null : seg.solidId);
                      }
                    }}
                    filter={isSel ? 'url(#mecha-glow)' : undefined}
                  >
                    <line
                      x1={s1.x}
                      y1={s1.y}
                      x2={s2.x}
                      y2={s2.y}
                      stroke={col}
                      strokeWidth={
                        seg.kind === 'dashed'
                          ? 1
                          : isSel
                          ? baseW + 2.2
                          : baseW
                      }
                      strokeDasharray={
                        seg.kind === 'dashed' ? '10 4 2 4' : undefined
                      }
                      strokeOpacity={seg.kind === 'dashed' ? 0.35 : 0.96}
                      strokeLinecap="round"
                    />
                    {seg.kind === 'thick' && baseW >= 4 && (
                      <line
                        x1={s1.x}
                        y1={s1.y}
                        x2={s2.x}
                        y2={s2.y}
                        stroke="#ffffff"
                        strokeWidth={Math.max(0.8, baseW * 0.22)}
                        strokeOpacity={0.26}
                        strokeLinecap="round"
                        className="pointer-events-none"
                      />
                    )}
                    {seg.label && !dimmed && (
                      <text
                        x={(s1.x + s2.x) / 2}
                        y={(s1.y + s2.y) / 2 - 12}
                        textAnchor="middle"
                        fill={col}
                        fontSize={10.5}
                        fontWeight={600}
                        className="pointer-events-none svg-label-halo"
                      >
                        {seg.label}
                      </text>
                    )}
                  </g>
                );
              })}

          {/* 6. Local Coordinate Frames R_i */}
          {layers.frames &&
            snapshot.frames.map((fr) => {
              const len = 24;
              const o = proj(fr.origin);
              const px = proj({
                x: fr.origin.x + len * Math.cos(fr.angleRad),
                y: fr.origin.y + len * Math.sin(fr.angleRad),
                z: fr.origin.z,
              });
              const py = proj({
                x: fr.origin.x - len * Math.sin(fr.angleRad),
                y: fr.origin.y + len * Math.cos(fr.angleRad),
                z: fr.origin.z,
              });
              const col = solidColor(fr.solidId);
              return (
                <g key={fr.id} opacity={solidDimmed(fr.solidId) ? 0.18 : 0.72} className="pointer-events-none">
                  <line x1={o.x} y1={o.y} x2={px.x} y2={px.y} stroke={col} strokeWidth={1.1} strokeDasharray="3 2" />
                  <line x1={o.x} y1={o.y} x2={py.x} y2={py.y} stroke={col} strokeWidth={1.1} strokeDasharray="3 2" />
                  <circle cx={px.x} cy={px.y} r={1.8} fill={col} />
                  <circle cx={py.x} cy={py.y} r={1.8} fill={col} />
                  <text x={px.x + 5} y={px.y + 3} fontSize={9.5} fill={col} fontWeight={600}>
                    {fr.label}
                  </text>
                </g>
              );
            })}

          {/* 7. Normalized ISO 3952 Joint Symbols */}
          {layers.symbols &&
            snapshot.joints.map((j) => {
              const p = proj(j.pos);
              const { orientation, angleDeg } = getJointSymbolProjection(j.axisVec, view, camera);
              const isJointSel = selectedJointId === j.id;
              const relatedToSolid =
                !selectedSolidId || j.solid1 === selectedSolidId || j.solid2 === selectedSolidId;
              const ldx = j.labelOffset?.dx ?? 0;
              const ldy = j.labelOffset?.dy ?? -17;
              return (
                <g
                  key={j.id}
                  transform={`translate(${p.x}, ${p.y})`}
                  opacity={relatedToSolid ? 1 : 0.25}
                  className={isBuilderVisible && builderTool.mode === 'select' ? 'cursor-grab' : 'cursor-pointer'}
                  data-interactive="true"
                  onPointerDown={(e) => {
                    if (isBuilderVisible && builderTool.mode === 'connect_bar' && onUpdateProject) {
                      e.stopPropagation();
                      const fromId = builderTool.connectFromJointId;
                      if (!fromId) {
                        setBuilderTool((t) => ({ ...t, connectFromJointId: j.id }));
                        onSelectJoint(j.id);
                        onNotify(`Barre depuis ${j.id} → cliquez la liaison cible.`);
                      } else if (fromId === j.id) {
                        setBuilderTool((t) => ({ ...t, connectFromJointId: null }));
                      } else {
                        const res = connectTwoJointsWithBar(project, fromId, j.id);
                        if (res) {
                          onUpdateProject(() => res.nextProject);
                          onNotify(
                            `Barre rigide (${res.solidUsed}) attachée : ${fromId} ↔ ${j.id}${
                              res.rebound ? ' (topologie ré-attachée)' : ''
                            }`
                          );
                        }
                        setBuilderTool((t) => ({ ...t, connectFromJointId: null }));
                      }
                      return;
                    }
                    if (isBuilderVisible && builderTool.mode === 'select' && onUpdateProject) {
                      e.stopPropagation();
                      svgRef.current?.setPointerCapture(e.pointerId);
                      dragJointRef.current = { jointId: j.id };
                      onSelectJoint(j.id);
                    }
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (builderTool.mode === 'connect_bar') return;
                    onSelectJoint(isJointSel ? null : j.id);
                  }}
                >
                  {/* Invisible generous hit area */}
                  <circle r={20} fill="transparent" data-interactive="true" />
                  {floatingJointSet.has(j.id) && (
                    <circle
                      r={22}
                      fill="rgba(245, 158, 11, 0.14)"
                      stroke="#F59E0B"
                      strokeWidth={1.6}
                      strokeDasharray="3 3"
                    />
                  )}
                  {builderTool.connectFromJointId === j.id && (
                    <circle
                      r={23}
                      fill="rgba(56, 189, 248, 0.18)"
                      stroke="#38BDF8"
                      strokeWidth={2}
                    />
                  )}
                  {isJointSel && (
                    <circle
                      r={18}
                      fill="rgba(0, 245, 212, 0.12)"
                      stroke="#00F5D4"
                      strokeWidth={1.5}
                      strokeDasharray="4 2"
                    />
                  )}
                  <Iso3952Symbol
                    type={j.type}
                    color1={solidColor(j.solid1)}
                    color2={solidColor(j.solid2)}
                    angleDeg={angleDeg}
                    orientation={orientation}
                    scale={1.08}
                    highlighted={isJointSel}
                  />
                  {j.isAssumed && (
                    <circle cx={12} cy={-12} r={3.5} fill="#F59E0B" stroke="#070B14" strokeWidth={1} />
                  )}
                  <text
                    x={ldx}
                    y={ldy}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={isJointSel ? 700 : 600}
                    fill={isJointSel ? '#00F5D4' : '#E2E8F0'}
                    className="pointer-events-none svg-label-halo"
                  >
                    {j.label}
                  </text>
                </g>
              );
            })}

          {/* 8. Velocity & Force Vectors */}
          {snapshot.vectors.map((vec) => {
            if (vec.kind === 'velocity' && !layers.velocities) return null;
            if (vec.kind === 'force' && !layers.forces) return null;
            const p0 = proj(vec.origin);
            const p1 = proj({
              x: vec.origin.x + vec.dir.x,
              y: vec.origin.y + vec.dir.y,
              z: vec.origin.z + vec.dir.z,
            });
            if (Math.hypot(p1.x - p0.x, p1.y - p0.y) < 4) return null;
            const col = vec.kind === 'velocity' ? '#10B981' : '#F43F5E';
            const vdx = vec.labelOffset?.dx ?? (p1.x >= p0.x ? 7 : -7);
            const vdy = vec.labelOffset?.dy ?? -5;
            const vAnchor = vec.labelOffset ? 'middle' : p1.x >= p0.x ? 'start' : 'end';
            return (
              <g
                key={vec.id}
                opacity={solidDimmed(vec.solidId) ? 0.15 : 0.95}
                className="pointer-events-none"
              >
                <line
                  x1={p0.x}
                  y1={p0.y}
                  x2={p1.x}
                  y2={p1.y}
                  stroke={col}
                  strokeWidth={2.2}
                  markerEnd={vec.kind === 'velocity' ? 'url(#arrow-vel)' : 'url(#arrow-force)'}
                />
                <text
                  x={p1.x + vdx}
                  y={p1.y + vdy}
                  textAnchor={vAnchor}
                  fontSize={9.5}
                  fontWeight={600}
                  fill={col}
                  className="svg-label-halo"
                >
                  {vec.label}
                </text>
              </g>
            );
          })}

          {/* 8b. Smart Magnetic Snap Guides, Ghost Ring & Elastic Connect-Bar Wire */}
          {isBuilderVisible && hoverSnap && (
            <g className="pointer-events-none">
              {hoverSnap.guideX !== null && (() => {
                const gx = proj({ x: hoverSnap.guideX, y: 0, z: 0 }).x;
                return (
                  <line
                    x1={gx}
                    y1={0}
                    x2={gx}
                    y2={VIEW_HEIGHT}
                    stroke="#00F5D4"
                    strokeWidth={0.9}
                    strokeDasharray="4 4"
                    strokeOpacity={0.5}
                  />
                );
              })()}
              {hoverSnap.guideY !== null && (() => {
                const gy = proj({ x: 0, y: hoverSnap.guideY, z: 0 }).y;
                return (
                  <line
                    x1={0}
                    y1={gy}
                    x2={VIEW_WIDTH}
                    y2={gy}
                    stroke="#00F5D4"
                    strokeWidth={0.9}
                    strokeDasharray="4 4"
                    strokeOpacity={0.5}
                  />
                );
              })()}
              {(() => {
                const sp = proj({ x: hoverSnap.x, y: hoverSnap.y, z: hoverSnap.z });
                const isMagnet = Boolean(hoverSnap.snappedToJointId);
                return (
                  <g transform={`translate(${sp.x}, ${sp.y})`}>
                    <circle
                      r={isMagnet ? 18 : 11}
                      fill={isMagnet ? 'rgba(0,245,212,0.18)' : 'rgba(56,189,248,0.1)'}
                      stroke={isMagnet ? '#00F5D4' : '#38BDF8'}
                      strokeWidth={isMagnet ? 2 : 1.2}
                      strokeDasharray={isMagnet ? undefined : '3 2'}
                    />
                    <text
                      x={14}
                      y={-12}
                      fill={isMagnet ? '#00F5D4' : '#94A3B8'}
                      fontSize={9}
                      fontFamily="monospace"
                      className="svg-label-halo"
                    >
                      {isMagnet
                        ? `⊕ Aimant ${hoverSnap.snappedToJointLabel} (${hoverSnap.x},${hoverSnap.y})`
                        : `(${hoverSnap.x}, ${hoverSnap.y}) mm`}
                    </text>
                  </g>
                );
              })()}
            </g>
          )}
          {isBuilderVisible &&
            builderTool.mode === 'connect_bar' &&
            builderTool.connectFromJointId &&
            cursorWorld &&
            (() => {
              const fromJ = snapshot.joints.find((jj) => jj.id === builderTool.connectFromJointId);
              if (!fromJ) return null;
              const p0 = proj(fromJ.pos);
              const p1 = proj(
                hoverSnap
                  ? { x: hoverSnap.x, y: hoverSnap.y, z: hoverSnap.z }
                  : cursorWorld
              );
              return (
                <line
                  x1={p0.x}
                  y1={p0.y}
                  x2={p1.x}
                  y2={p1.y}
                  stroke="#38BDF8"
                  strokeWidth={2.4}
                  strokeDasharray="6 4"
                  className="pointer-events-none"
                />
              );
            })()}
          {attachmentAudit.issueCount > 0 && onUpdateProject && (
            <g
              transform={`translate(${VIEW_WIDTH - 220}, 20)`}
              className="cursor-pointer"
              data-interactive="true"
              onClick={(e) => {
                e.stopPropagation();
                const res = autoRepairJointAttachments(project);
                onUpdateProject(() => res.nextProject);
                onNotify(`${res.repairedCount} liaison(s) ré-attachée(s) automatiquement !`);
              }}
            >
              <rect
                x={0}
                y={0}
                width={202}
                height={28}
                rx={10}
                fill="rgba(120, 53, 15, 0.88)"
                stroke="#F59E0B"
                strokeWidth={1.2}
              />
              <text
                x={101}
                y={18}
                textAnchor="middle"
                fill="#FEF3C7"
                fontSize={10}
                fontWeight={700}
                fontFamily="monospace"
              >
                ⚠ Réparer {attachmentAudit.issueCount} attachement(s)
              </text>
            </g>
          )}

          {/* 9. Global Reference Triad (Bottom-Left) */}
          <g transform="translate(52, 528)" className="pointer-events-none">
            <circle cx={0} cy={0} r={28} fill="rgba(7,11,20,0.75)" stroke="rgba(148,163,184,0.22)" />
            {(
              [
                { ax: { x: 1, y: 0, z: 0 }, label: 'x', col: '#F43F5E' },
                { ax: { x: 0, y: 1, z: 0 }, label: 'y', col: '#10B981' },
                { ax: { x: 0, y: 0, z: 1 }, label: 'z', col: '#38BDF8' },
              ] as const
            ).map((item) => {
              const p0 = projectPoint(
                { x: 0, y: 0, z: 0 },
                view,
                { ...camera, scale: 20, panX: 0, panY: 0 },
                { cx: 0, cy: 0, cz: 0 },
                { w: 0, h: 0 }
              );
              const p1 = projectPoint(
                item.ax,
                view,
                { ...camera, scale: 20, panX: 0, panY: 0 },
                { cx: 0, cy: 0, cz: 0 },
                { w: 0, h: 0 }
              );
              const dx = p1.x - p0.x;
              const dy = p1.y - p0.y;
              if (Math.hypot(dx, dy) < 2) {
                return (
                  <g key={item.label}>
                    <circle cx={0} cy={0} r={3.5} fill="none" stroke={item.col} strokeWidth={1.3} />
                    <circle cx={0} cy={0} r={1.2} fill={item.col} />
                    <text x={5} y={13} fontSize={8.5} fill={item.col} fontWeight={700}>
                      {item.label}⊙
                    </text>
                  </g>
                );
              }
              return (
                <g key={item.label}>
                  <line x1={0} y1={0} x2={dx} y2={dy} stroke={item.col} strokeWidth={1.7} />
                  <text x={dx * 1.28} y={dy * 1.28 + 3} fontSize={9} fill={item.col} fontWeight={700} textAnchor="middle">
                    {item.label}
                  </text>
                </g>
              );
            })}
          </g>

          {/* 10. Normalized Technical Title Block (Cartouche ISO) */}
          {layers.titleBlock && (
            <g transform={`translate(${VIEW_WIDTH - 306}, ${VIEW_HEIGHT - 104})`} className="pointer-events-none">
              <rect
                x={0}
                y={0}
                width={292}
                height={90}
                rx={4}
                fill="rgba(7, 11, 20, 0.88)"
                stroke="rgba(0, 245, 212, 0.35)"
                strokeWidth={1}
              />
              <line x1={0} y1={24} x2={292} y2={24} stroke="rgba(148,163,184,0.22)" />
              <line x1={0} y1={48} x2={292} y2={48} stroke="rgba(148,163,184,0.22)" />
              <line x1={0} y1={70} x2={292} y2={70} stroke="rgba(148,163,184,0.22)" />
              <line x1={192} y1={24} x2={192} y2={90} stroke="rgba(148,163,184,0.22)" />
              <text x={10} y={16} fontSize={10.5} fontWeight={700} fill="#00F5D4">
                {project.name.toUpperCase().slice(0, 34)}
              </text>
              <text x={10} y={39} fontSize={8.5} fill="#CBD5E1">
                γ = L − P + 1 = {analysis.gamma}
              </text>
              <text x={198} y={39} fontSize={7.8} fill="#10B981" fontWeight={700}>
                Ns={analysis.Ns} · Es={analysis.Es}
              </text>
              <text x={10} y={63} fontSize={8.2} fill="#CBD5E1">
                m={analysis.m} (mu={analysis.mu}, mi={analysis.mi})
              </text>
              <text x={198} y={63} fontSize={7.8} fill="#10B981" fontWeight={700}>
                h=m+Ns−Es={analysis.h}
              </text>
              <text x={10} y={83} fontSize={8.5} fill="#94A3B8">
                ISO 3952 · P={analysis.N} / L={analysis.L} · {view.toUpperCase()}
              </text>
              <text x={200} y={83} fontSize={8.5} fill="#94A3B8">
                CINEMATICS IND. v2
              </text>
            </g>
          )}
        </svg>

        {/* Live Oscilloscope Curve Popover */}
        {liveScopeData && (
          <div className="absolute right-3 top-12 z-10 w-64 rounded-2xl border border-emerald-500/35 bg-[var(--si-v5-bg-secondary)]/92 p-2.5 shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between font-mono text-[9.5px]">
              <span className="font-bold text-emerald-300">
                {liveScopeData.label} ({liveScopeData.unit || 'u'})
              </span>
              <button
                type="button"
                onClick={() => setShowLiveScope(false)}
                className="text-slate-500 hover:text-white"
              >
                ×
              </button>
            </div>
            <svg viewBox="0 0 220 76" className="mt-1 h-20 w-full">
              <rect width="220" height="76" rx="6" fill="#04070e" stroke="#1e293b" strokeWidth="0.8" />
              <polyline
                fill="none"
                stroke="#00F5D4"
                strokeWidth="1.8"
                points={liveScopeData.pts
                  .map((p, i) => {
                    const x = 10 + (i / (liveScopeData.pts.length - 1)) * 200;
                    const y =
                      66 - ((p.y - liveScopeData.minY) / (liveScopeData.maxY - liveScopeData.minY)) * 54;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ')}
              />
              {(() => {
                const frac =
                  (inputVal - inputDef.min) / Math.max(1e-6, inputDef.max - inputDef.min);
                const cx = 10 + Math.max(0, Math.min(1, frac)) * 200;
                const raw = String(
                  snapshot.telemetry[1]?.value ?? snapshot.telemetry[0]?.value ?? '0'
                ).replace(/[^0-9eE.+-]/g, '');
                const cyVal = Number.isFinite(Number(raw)) ? Number(raw) : liveScopeData.minY;
                const cy =
                  66 -
                  ((cyVal - liveScopeData.minY) / (liveScopeData.maxY - liveScopeData.minY)) * 54;
                return (
                  <g>
                    <line x1={cx} y1={6} x2={cx} y2={70} stroke="#F59E0B" strokeWidth="0.9" strokeDasharray="3 2" />
                    <circle cx={cx} cy={cy} r="3.5" fill="#F59E0B" stroke="#070B14" strokeWidth="1" />
                  </g>
                );
              })()}
            </svg>
            <div className="flex justify-between font-mono text-[8.5px] text-slate-500">
              <span>min {liveScopeData.minY.toFixed(1)}</span>
              <span>max {liveScopeData.maxY.toFixed(1)}</span>
            </div>
          </div>
        )}

        {/* Floating Selection Inspector Card (Bottom-Left above triad) */}
        {(activeJoint || activeSolid) && (
          <div className="absolute bottom-3 left-24 z-10 w-80 max-w-[calc(100%-7rem)] rounded-xl glass-panel-cyan p-3 shadow-2xl">
            {activeJoint ? (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono font-bold text-[#00F5D4]">
                    {activeJoint.id} · {JOINT_CATALOG[activeJoint.type].label}
                  </span>
                  <button
                    onClick={() => onSelectJoint(null)}
                    className="text-slate-400 hover:text-white text-xs cursor-pointer"
                  >
                    ×
                  </button>
                </div>
                <div className="text-[11px] text-slate-300 mt-0.5">
                  Solides <strong className="font-mono">{activeJoint.solid1}</strong> /{' '}
                  <strong className="font-mono">{activeJoint.solid2}</strong> ·{' '}
                  <strong className="font-mono text-emerald-300">{activeJoint.ddl} DDL</strong>
                </div>
                <div className="mt-2 p-2 rounded-lg bg-[var(--si-v5-bg-main)] border border-slate-800 overflow-x-auto text-[11px]">
                  <MathFormula latex={buildKinematicTorsorLatex(activeJoint)} />
                </div>
                <button
                  onClick={() => onOpenJointWorkshop(activeJoint.id)}
                  className="mt-2 inline-flex items-center gap-1 text-[10px] font-mono text-[#00F5D4] hover:underline cursor-pointer"
                >
                  <ExternalLink className="w-3 h-3" />
                  Éditer dans Atelier 02 (Graphe & Torseurs)
                </button>
              </div>
            ) : activeSolid ? (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: activeSolid.color }}
                    />
                    <span className="text-xs font-bold text-white truncate">
                      {activeSolid.id} — {activeSolid.name}
                    </span>
                  </div>
                  <button
                    onClick={() => onSelectSolid(null)}
                    className="text-slate-400 hover:text-white text-xs cursor-pointer"
                  >
                    ×
                  </button>
                </div>
                <p className="text-[11px] text-slate-300 mt-1 leading-snug">{activeSolid.role}</p>
                <div className="mt-1.5 text-[10px] font-mono text-slate-400">
                  Pièces : {activeSolid.parts.join(' · ')}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>
      </div>

      {/* Bottom Simulation Drive Deck */}
      <div className="px-4 py-2.5 glass-panel border-x-0 border-b-0 flex flex-wrap items-center gap-3 shrink-0">
        <button
          onClick={() => setPlaying((p) => !p)}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-display font-bold tracking-wide transition-all cursor-pointer shrink-0 ${
            playing
              ? 'bg-emerald-500/20 border border-emerald-400/60 text-emerald-200 hover:bg-emerald-500/30'
              : 'bg-[#00F5D4] text-[#070B14] glow-cyan hover:bg-[#24ffe2]'
          }`}
        >
          {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          {playing ? 'PAUSE SIMU' : 'SIMULER LE MOUVEMENT'}
        </button>

        <div className="flex-1 min-w-[200px] flex items-center gap-3">
          <span className="text-xs font-mono text-slate-300 shrink-0 hidden sm:inline">
            {inputDef.label}
          </span>
          <input
            type="range"
            min={inputDef.min}
            max={inputDef.max}
            step={inputDef.step || 1}
            value={inputVal}
            onChange={(e) => {
              setPlaying(false);
              setInputVal(Number(e.target.value));
            }}
            className="hud-slider flex-1"
          />
          <span className="font-mono text-xs font-bold text-[#00F5D4] w-20 text-right shrink-0">
            {inputVal.toFixed(inputDef.step < 1 ? 1 : 0)} {inputDef.unit}
          </span>
        </div>

        {additionalInputDefs.map((def) => (
          <div key={def.id} className="flex min-w-[180px] flex-1 items-center gap-2">
            <span className="hidden text-[10px] font-mono text-slate-300 sm:inline">{def.label}</span>
            <input
              aria-label={def.label}
              type="range"
              min={def.min}
              max={def.max}
              step={def.step || 1}
              value={additionalInputVals[def.id] ?? def.defaultValue}
              onChange={(event) => {
                setPlaying(false);
                setAdditionalInputVals((current) => ({ ...current, [def.id]: Number(event.target.value) }));
              }}
              className="hud-slider flex-1"
            />
            <span className="w-16 text-right font-mono text-[10px] font-bold text-[#F59E0B]">
              {(additionalInputVals[def.id] ?? def.defaultValue).toFixed(0)} {def.unit}
            </span>
          </div>
        ))}

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[10px] font-mono text-slate-400">Vitesse</span>
          {[0.25, 0.5, 1, 2].map((s) => (
            <button
              key={s}
              onClick={() => setSpeed(s)}
              className={`px-2 py-1 rounded text-[10px] font-mono border cursor-pointer ${
                speed === s
                  ? 'bg-[#00F5D4]/18 border-[#00F5D4]/55 text-[#00F5D4]'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              {s}x
            </button>
          ))}
        </div>
      </div>

      {/* Quick-Insert Palette (Ctrl+K) & Keyboard Shortcuts Cheat-Sheet (?) */}
      <KinematicQuickPaletteModal
        open={quickPaletteOpen}
        onClose={() => setQuickPaletteOpen(false)}
        onSelectJoint={activateJointPlacement}
      />
      <KinematicShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
};
