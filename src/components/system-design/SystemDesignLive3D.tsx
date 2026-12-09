import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RotateCw, Pause, Play, Maximize2, Layers, AlertTriangle } from 'lucide-react';
import type { SDNode, SDNodeKind, SystemDesignBlueprint } from '../../types/systemDesign';

interface SystemDesignLive3DProps {
  blueprint: SystemDesignBlueprint;
  theme?: 'studio' | 'doom';
  heightClass?: string;
  minimal?: boolean;
}

const NODE_HEX: Record<SDNodeKind, number> = {
  client: 0x38bdf8,
  dns: 0x818cf8,
  cdn: 0x06b6d4,
  lb: 0x00f5d4,
  gateway: 0x10b981,
  ws_gateway: 0x14b8a6,
  service: 0x3b82f6,
  cache: 0xef4444,
  sql_db: 0xf59e0b,
  nosql_db: 0xfb923c,
  search: 0xec4899,
  blob: 0xfbbf24,
  queue: 0xf97316,
  worker: 0xa855f7,
  payment: 0xf43f5e,
  monitoring: 0x22c55e,
  iot: 0x2dd4bf,
};

function makeTextSprite(title: string, subtitle: string, hexColor: number): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 104;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cssCol = `#${hexColor.toString(16).padStart(6, '0')}`;
    ctx.fillStyle = 'rgba(6, 12, 22, 0.86)';
    ctx.strokeStyle = cssCol;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(6, 6, 372, 92, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title.slice(0, 24), 192, 46);

    ctx.fillStyle = cssCol;
    ctx.font = '18px monospace';
    ctx.fillText(subtitle.slice(0, 28), 192, 76);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.2, 0.86, 1);
  return sprite;
}

/**
 * Real-time interactive Three.js WebGL 3D projection directly driven by the user's
 * custom SystemDesignBlueprint nodes & edges — includes distinct architectural 3D
 * primitives, animated glowing data packets along Bezier links, SPOF alert rings,
 * drag-to-orbit camera & scroll zoom.
 */
export const SystemDesignLive3D: React.FC<SystemDesignLive3DProps> = ({
  blueprint,
  theme = 'studio',
  heightClass = 'h-[520px]',
  minimal = false,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [autoRotate, setAutoRotate] = useState(!minimal);
  const [paused, setPaused] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [selectedNode, setSelectedNode] = useState<SDNode | null>(null);
  const autoRotateRef = useRef(autoRotate);
  const pausedRef = useRef(paused);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const cameraCtrlRef = useRef({
    yaw: 0.65,
    pitch: 0.56,
    dist: 24,
    dragging: false,
    lastX: 0,
    lastY: 0,
    downX: 0,
    downY: 0,
  });

  const resetCam = () => {
    cameraCtrlRef.current.yaw = 0.65;
    cameraCtrlRef.current.pitch = 0.56;
    cameraCtrlRef.current.dist = 24;
  };

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const w = Math.max(320, container.clientWidth);
    const h = Math.max(260, container.clientHeight);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setWebglUnavailable(true);
      return;
    }
    setWebglUnavailable(false);
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const bgHex = theme === 'doom' ? 0x050b09 : 0x050914;
    scene.fog = new THREE.FogExp2(bgHex, 0.017);

    const camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 200);

    // Lighting
    scene.add(new THREE.AmbientLight(0xcbd5e1, 0.75));
    const keyLight = new THREE.DirectionalLight(theme === 'doom' ? 0x34d399 : 0x00f5d4, 1.8);
    keyLight.position.set(14, 22, 12);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0xf59e0b, 1.15);
    rimLight.position.set(-16, 12, -14);
    scene.add(rimLight);

    // Holographic floor grid
    const gridMain = theme === 'doom' ? 0x10b981 : 0x00f5d4;
    const gridSub = theme === 'doom' ? 0x0c241c : 0x13203b;
    const grid = new THREE.GridHelper(46, 36, gridMain, gridSub);
    grid.position.y = -0.02;
    scene.add(grid);

    // Subtle reflective base disc
    const baseDisc = new THREE.Mesh(
      new THREE.CircleGeometry(21, 64),
      new THREE.MeshBasicMaterial({
        color: theme === 'doom' ? 0x071a13 : 0x081326,
        transparent: true,
        opacity: 0.65,
      })
    );
    baseDisc.rotation.x = -Math.PI / 2;
    baseDisc.position.y = -0.04;
    scene.add(baseDisc);

    // Normalize 2D node positions into a centered 3D platform
    const nodes = blueprint.nodes;
    const xs = nodes.map((n) => n.x);
    const ys = nodes.map((n) => n.y);
    const minX = xs.length ? Math.min(...xs) : 0;
    const maxX = xs.length ? Math.max(...xs) : 100;
    const minY = ys.length ? Math.min(...ys) : 0;
    const maxY = ys.length ? Math.max(...ys) : 100;
    const spanX = Math.max(220, maxX - minX);
    const spanY = Math.max(160, maxY - minY);
    const scaleX = 20 / spanX;
    const scaleZ = 13 / spanY;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    const pos3D = new Map<string, THREE.Vector3>();
    const pickMeshes: THREE.Object3D[] = [];
    const spinRings: THREE.Mesh[] = [];
    const spofRings: THREE.Mesh[] = [];

    for (const n of nodes) {
      const px = (n.x - cx) * scaleX;
      const pz = (n.y - cy) * scaleZ;
      const col = NODE_HEX[n.kind] ?? 0x00f5d4;
      const isSpof = n.replicas <= 1 && n.kind !== 'client' && n.kind !== 'iot';
      const group = new THREE.Group();
      group.position.set(px, 0, pz);

      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 0.25,
        metalness: 0.55,
        roughness: 0.28,
      });

      const padMat = new THREE.MeshBasicMaterial({
        color: isSpof ? 0xf43f5e : col,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
      });
      const pad = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.28, 28), padMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.y = 0.02;
      group.add(pad);
      if (isSpof) spofRings.push(pad);

      let mesh: THREE.Mesh;
      let topY = 2.0;

      if (n.kind === 'sql_db' || n.kind === 'nosql_db' || n.kind === 'blob') {
        // Multi-disc stacked database cylinder
        mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 1.55, 24), mat);
        mesh.position.y = 0.85;
        group.add(mesh);
        for (const ry of [0.55, 1.1]) {
          const band = new THREE.Mesh(
            new THREE.TorusGeometry(0.79, 0.04, 10, 28),
            new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 })
          );
          band.rotation.x = Math.PI / 2;
          band.position.y = ry;
          group.add(band);
        }
        topY = 2.15;
      } else if (n.kind === 'cache' || n.kind === 'cdn') {
        // Floating glowing octahedron crystal
        mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.78, 0), mat);
        mesh.position.y = 1.05;
        group.add(mesh);
        spinRings.push(mesh);
        topY = 2.25;
      } else if (n.kind === 'queue' || n.kind === 'ws_gateway') {
        // Streaming torus pipeline ring
        mesh = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.22, 16, 32), mat);
        mesh.position.y = 1.05;
        group.add(mesh);
        spinRings.push(mesh);
        topY = 2.25;
      } else if (n.kind === 'lb' || n.kind === 'gateway' || n.kind === 'dns') {
        // Hexagonal prism gate
        mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 1.35, 6), mat);
        mesh.position.y = 0.72;
        group.add(mesh);
        topY = 2.0;
      } else {
        // Replicated server rack towers scaled by replica count (max 3 visible bars)
        const count = Math.min(3, Math.max(1, n.replicas));
        mesh = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.45, 0.9), mat);
        mesh.position.set(count === 1 ? 0 : -0.45, 0.75, 0);
        group.add(mesh);
        for (let r = 1; r < count; r++) {
          const sib = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.2 + (r % 2) * 0.25, 0.78), mat);
          sib.position.set(-0.45 + r * 0.52, 0.65, (r - 1) * 0.08);
          group.add(sib);
        }
        topY = 2.15;
      }

      mesh.userData = { sdNode: n };
      pickMeshes.push(mesh);

      const labelSprite = makeTextSprite(
        n.label,
        `${n.tech.split('/')[0].trim()} · ×${n.replicas}${isSpof ? ' ⚠SPOF' : ''}`,
        isSpof ? 0xf43f5e : col
      );
      labelSprite.position.set(0, topY + 0.55, 0);
      group.add(labelSprite);

      scene.add(group);
      pos3D.set(n.id, new THREE.Vector3(px, 0.9, pz));
    }

    // Build arched Bezier edges + animated glowing data packets
    const packets: Array<{
      curve: THREE.QuadraticBezierCurve3;
      mesh: THREE.Mesh;
      t: number;
      speed: number;
    }> = [];

    const edgeColorMap: Record<string, number> = {
      read: 0x38bdf8,
      write: 0x10b981,
      async: 0xf59e0b,
      media: 0xa78bfa,
      realtime: 0x00f5d4,
    };

    for (const e of blueprint.edges) {
      const a = pos3D.get(e.from);
      const b = pos3D.get(e.to);
      if (!a || !b) continue;
      const dist = a.distanceTo(b);
      const mid = new THREE.Vector3()
        .addVectors(a, b)
        .multiplyScalar(0.5)
        .add(new THREE.Vector3(0, Math.min(3.8, 0.8 + dist * 0.22), 0));
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      const hex = edgeColorMap[e.flowKind] ?? 0x00f5d4;

      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 24, 0.045, 8, false),
        new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.48 })
      );
      scene.add(tube);

      const pktCount = dist > 9 ? 2 : 1;
      for (let i = 0; i < pktCount; i++) {
        const pkt = new THREE.Mesh(
          new THREE.SphereGeometry(0.14, 12, 12),
          new THREE.MeshBasicMaterial({ color: 0xffffff })
        );
        const halo = new THREE.Mesh(
          new THREE.SphereGeometry(0.26, 10, 10),
          new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.55 })
        );
        pkt.add(halo);
        scene.add(pkt);
        packets.push({
          curve,
          mesh: pkt,
          t: (i / pktCount + Math.random() * 0.2) % 1,
          speed: 0.22 + (e.flowKind === 'realtime' ? 0.24 : e.flowKind === 'async' ? 0.1 : 0.16),
        });
      }
    }

    // Raycaster for node click inspection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const dom = renderer.domElement;

    const onDown = (ev: PointerEvent) => {
      cameraCtrlRef.current.dragging = true;
      cameraCtrlRef.current.lastX = ev.clientX;
      cameraCtrlRef.current.lastY = ev.clientY;
      cameraCtrlRef.current.downX = ev.clientX;
      cameraCtrlRef.current.downY = ev.clientY;
    };
    const onMove = (ev: PointerEvent) => {
      if (!cameraCtrlRef.current.dragging) return;
      const dx = ev.clientX - cameraCtrlRef.current.lastX;
      const dy = ev.clientY - cameraCtrlRef.current.lastY;
      cameraCtrlRef.current.lastX = ev.clientX;
      cameraCtrlRef.current.lastY = ev.clientY;
      cameraCtrlRef.current.yaw -= dx * 0.007;
      cameraCtrlRef.current.pitch = Math.max(0.16, Math.min(1.38, cameraCtrlRef.current.pitch + dy * 0.006));
    };
    const onUp = (ev: PointerEvent) => {
      cameraCtrlRef.current.dragging = false;
      if (Math.hypot(ev.clientX - cameraCtrlRef.current.downX, ev.clientY - cameraCtrlRef.current.downY) > 6) return;
      const rect = dom.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(pickMeshes, false);
      if (hits.length > 0) {
        const hitNode = hits[0].object.userData?.sdNode as SDNode | undefined;
        if (hitNode) setSelectedNode(hitNode);
      }
    };
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      cameraCtrlRef.current.dist = Math.max(9, Math.min(48, cameraCtrlRef.current.dist + ev.deltaY * 0.015));
    };

    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    dom.addEventListener('pointerup', onUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    const ro = new ResizeObserver(() => {
      const nw = Math.max(300, container.clientWidth);
      const nh = Math.max(240, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    ro.observe(container);

    let rafId = 0;
    let lastTs = performance.now();
    const animate = (ts: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;

      if (!pausedRef.current) {
        if (autoRotateRef.current && !cameraCtrlRef.current.dragging) {
          cameraCtrlRef.current.yaw += dt * 0.14;
        }
        for (const r of spinRings) {
          r.rotation.y += dt * 0.9;
        }
        const pulse = 1 + Math.sin(ts * 0.006) * 0.18;
        for (const sr of spofRings) {
          sr.scale.set(pulse, pulse, 1);
        }
        for (const p of packets) {
          p.t = (p.t + dt * p.speed) % 1;
          p.curve.getPointAt(p.t, p.mesh.position);
        }
      }

      const { yaw, pitch, dist } = cameraCtrlRef.current;
      camera.position.set(
        Math.cos(yaw) * Math.cos(pitch) * dist,
        Math.sin(pitch) * dist + 1.2,
        Math.sin(yaw) * Math.cos(pitch) * dist
      );
      camera.lookAt(0, 0.8, 0);
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      dom.removeEventListener('pointerup', onUp);
      dom.removeEventListener('wheel', onWheel);
      const materials = new Set<THREE.Material>();
      const textures = new Set<THREE.Texture>();
      scene.traverse((object) => {
        const renderable = object as THREE.Mesh;
        if (renderable.geometry) renderable.geometry.dispose();
        const attached = renderable.material;
        if (Array.isArray(attached)) attached.forEach((material) => materials.add(material));
        else if (attached) materials.add(attached);
      });
      materials.forEach((material) => {
        Object.values(material as unknown as Record<string, unknown>).forEach((value) => {
          if (value && typeof value === 'object' && 'isTexture' in value && (value as THREE.Texture).isTexture) textures.add(value as THREE.Texture);
        });
        material.dispose();
      });
      textures.forEach((texture) => texture.dispose());
      renderer.dispose();
      dom.remove();
    };
  }, [blueprint.nodes, blueprint.edges, theme]);

  const spofCount = blueprint.nodes.filter(
    (n) => n.replicas <= 1 && n.kind !== 'client' && n.kind !== 'iot'
  ).length;

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border ${
        theme === 'doom'
          ? 'border-emerald-400/35 bg-[#040a08]'
          : 'border-cyan-500/30 bg-[#040812]'
      } ${heightClass}`}
    >
      <div ref={hostRef} className="h-full w-full cursor-grab active:cursor-grabbing" />
      {webglUnavailable && <div role="alert" className="absolute inset-0 flex items-center justify-center bg-[#070b16]/90 p-6 text-center text-sm text-white/70">WebGL 3D n’est pas disponible dans ce navigateur. Revenez à la vue 2D pour continuer l’édition.</div>}

      {/* Compact 3D status: no demo counters or simulation HUD in workspace mode. */}
      {minimal ? (
        <div className="pointer-events-none absolute left-3 top-3 rounded-lg border border-white/10 bg-black/50 px-2.5 py-1.5 font-mono text-[10px] text-white/70 backdrop-blur">3D · {blueprint.nodes.length} blocs</div>
      ) : <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] font-bold backdrop-blur-md ${
            theme === 'doom'
              ? 'border-emerald-400/50 bg-[#05120d]/85 text-emerald-200'
              : 'border-cyan-400/45 bg-[#071124]/85 text-cyan-200'
          }`}
        >
          <Layers className="h-3 w-3" />
          THREE.JS WEBGL 3D LIVE · {blueprint.nodes.length} NŒUDS · {blueprint.edges.length} FLUX
        </span>
        {spofCount > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/50 bg-rose-950/80 px-2.5 py-1 font-mono text-[10px] font-bold text-rose-200">
            <AlertTriangle className="h-3 w-3" />
            {spofCount} SPOF (×1)
          </span>
        )}
      </div>}

      {/* Keep camera controls minimal in the actual workspace. */}
      <div className="absolute right-3 top-3 flex items-center gap-1.5">
        {!minimal && <>
          <button type="button" onClick={() => setAutoRotate((v) => !v)} className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-[10px] font-semibold backdrop-blur ${autoRotate ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100' : 'border-slate-700 bg-slate-900/80 text-slate-300'}`}>
            <RotateCw className="h-3 w-3" /> Orbite
          </button>
          <button type="button" onClick={() => setPaused((v) => !v)} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-1 font-mono text-[10px] text-slate-200 backdrop-blur hover:border-cyan-400">
            {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}{paused ? 'Lire' : 'Pause'}
          </button>
        </>}
        <button type="button" onClick={resetCam} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/80 px-2 py-1 font-mono text-[10px] text-slate-200 backdrop-blur hover:border-cyan-400" title="Recentrer la caméra 3D" aria-label="Recentrer la caméra 3D">
          <Maximize2 className="h-3 w-3" />
        </button>
      </div>

      {/* Selected Node Quick Card */}
      {selectedNode && (
        <div className="absolute bottom-3 left-3 max-w-xs rounded-xl border border-cyan-400/45 bg-[#071122]/92 p-3 text-xs shadow-2xl backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-white">{selectedNode.label}</span>
            <button
              type="button"
              onClick={() => setSelectedNode(null)}
              className="text-slate-400 hover:text-white"
            >
              ×
            </button>
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-cyan-300">
            {selectedNode.tech} · {selectedNode.capMode} · ×{selectedNode.replicas} réplicas
          </div>
          <p className="mt-1 text-[11px] text-slate-300">{selectedNode.role}</p>
        </div>
      )}

      {!minimal && <div className="pointer-events-none absolute bottom-3 right-3 rounded-lg bg-black/55 px-2.5 py-1 font-mono text-[9.5px] text-slate-400">Glisser : orbite · Molette : zoom · Clic nœud : inspecter</div>}
    </div>
  );
};
