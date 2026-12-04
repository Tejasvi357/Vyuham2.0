import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Move3d, Pause, Play, RotateCcw, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { ConnectionAnalyzer } from '../types';

interface OrbitLedger3DProps {
  highRisk: boolean;
  riskScore?: number;
  accountId?: string;
  txId?: string;
  graph?: ConnectionAnalyzer;
}

interface VecNode {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  flagged: boolean;
  kind: string;
}

interface VecLink {
  from: number;
  to: number;
  tainted: boolean;
}

export const OrbitLedger3D: React.FC<OrbitLedger3DProps> = ({
  highRisk,
  riskScore = 91.4,
  accountId = 'ACC-1126',
  txId = 'TXN-19001',
  graph,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rotRef = useRef({
    rotX: 0.36,
    rotY: 0.55,
    dragging: false,
    lastX: 0,
    lastY: 0,
    paused: false,
  });
  const [isDragging, setIsDragging] = useState(false);
  const [paused, setPaused] = useState(false);

  const { nodes3D, links3D } = useMemo(() => {
    const rawNodes = graph?.nodes || [];
    const baseNodes: VecNode[] =
      rawNodes.length >= 3
        ? rawNodes.map((n, idx) => {
            const angle = (idx / rawNodes.length) * Math.PI * 2;
            const radius = n.node_type === 'Device/IP' ? 68 : 112;
            return {
              id: n.id,
              label: n.id,
              x: Math.cos(angle) * radius,
              y: Math.sin(angle * 1.6) * 50,
              z: Math.sin(angle) * radius,
              flagged: Boolean(n.is_flagged || n.downstream_drain || (highRisk && idx === 1)),
              kind: n.node_type,
            };
          })
        : [
            { id: 'ORIGIN', label: 'Origin Acct', x: -105, y: -24, z: 40, flagged: false, kind: 'Account' },
            { id: accountId, label: accountId, x: 0, y: 14, z: 88, flagged: highRisk, kind: 'Account' },
            { id: 'HOP-2', label: 'Layer-2 Mule', x: 96, y: -32, z: -24, flagged: highRisk, kind: 'Account' },
            { id: 'EXIT', label: 'Exit Wallet', x: 58, y: 52, z: -92, flagged: highRisk, kind: 'Wallet' },
            { id: 'HMAC', label: 'HMAC Dev/IP', x: -48, y: 54, z: -64, flagged: highRisk, kind: 'Device/IP' },
          ];

    const idToIdx = new Map(baseNodes.map((n, i) => [n.id, i]));
    const rawEdges = graph?.edges || [];
    const baseLinks: VecLink[] =
      rawEdges.length > 0
        ? rawEdges
            .map((e) => ({
              from: idToIdx.get(e.source) ?? -1,
              to: idToIdx.get(e.target) ?? -1,
              tainted: Boolean(e.is_tainted || e.is_downstream_drain),
            }))
            .filter((l) => l.from >= 0 && l.to >= 0)
        : [
            { from: 0, to: 1, tainted: highRisk },
            { from: 1, to: 2, tainted: highRisk },
            { from: 2, to: 3, tainted: highRisk },
            { from: 4, to: 1, tainted: highRisk },
            { from: 4, to: 2, tainted: highRisk },
          ];

    return { nodes3D: baseNodes, links3D: baseLinks };
  }, [graph, highRisk, accountId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let tick = 0;

    const projectPoint = (
      x: number,
      y: number,
      z: number,
      cosX: number,
      sinX: number,
      cosY: number,
      sinY: number,
      cx: number,
      cy: number,
      fov: number
    ) => {
      const x1 = x * cosY - z * sinY;
      const z1 = x * sinY + z * cosY;
      const y2 = y * cosX - z1 * sinX;
      const z2 = y * sinX + z1 * cosX;
      const scale = fov / Math.max(85, fov + z2 + 125);
      return { sx: cx + x1 * scale, sy: cy + y2 * scale, z: z2, scale };
    };

    const render = () => {
      tick += 1;
      const dpr = window.devicePixelRatio || 1;
      const width = canvas.clientWidth || 520;
      const height = canvas.clientHeight || 256;
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      if (!rotRef.current.dragging && !rotRef.current.paused) {
        rotRef.current.rotY += 0.0075;
      }

      const { rotX, rotY } = rotRef.current;
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const fov = 300;
      const cx = width / 2;
      const cy = height / 2;

      // Ambient 3D backdrop glow
      const bgGlow = ctx.createRadialGradient(cx, cy, 12, cx, cy, Math.max(width, height) * 0.55);
      bgGlow.addColorStop(0, highRisk ? 'rgba(244, 63, 94, 0.18)' : 'rgba(16, 185, 129, 0.16)');
      bgGlow.addColorStop(0.6, 'rgba(214, 178, 107, 0.06)');
      bgGlow.addColorStop(1, 'rgba(15, 27, 45, 0)');
      ctx.fillStyle = bgGlow;
      ctx.fillRect(0, 0, width, height);

      // Draw 3 glowing 3D orbital rings projected in space
      const ringSpecs = [
        { r: 118, tilt: 0, color: highRisk ? 'rgba(251, 113, 133, 0.34)' : 'rgba(52, 211, 153, 0.32)' },
        { r: 102, tilt: 0.62, color: 'rgba(214, 178, 107, 0.34)' },
        { r: 90, tilt: -0.58, color: 'rgba(147, 197, 253, 0.25)' },
      ];
      for (const ring of ringSpecs) {
        ctx.save();
        ctx.beginPath();
        const steps = 48;
        for (let s = 0; s <= steps; s += 1) {
          const a = (s / steps) * Math.PI * 2;
          const rx = Math.cos(a) * ring.r;
          const ry = Math.sin(a) * ring.r * Math.sin(ring.tilt);
          const rz = Math.sin(a) * ring.r * Math.cos(ring.tilt);
          const p = projectPoint(rx, ry, rz, cosX, sinX, cosY, sinY, cx, cy, fov);
          if (s === 0) ctx.moveTo(p.sx, p.sy);
          else ctx.lineTo(p.sx, p.sy);
        }
        ctx.shadowBlur = 10;
        ctx.shadowColor = ring.color;
        ctx.strokeStyle = ring.color;
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.restore();
      }

      // Project nodes in 3D space
      const projected = nodes3D.map((n, index) => ({
        index,
        node: n,
        ...projectPoint(n.x, n.y, n.z, cosX, sinX, cosY, sinY, cx, cy, fov),
      }));

      // Draw connecting links + animated pulsing transaction particles
      links3D.forEach((l, linkIdx) => {
        const a = projected[l.from];
        const b = projected[l.to];
        if (!a || !b) return;
        const isHot = highRisk && l.tainted;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.strokeStyle = isHot
          ? 'rgba(251, 113, 133, 0.78)'
          : l.tainted
          ? 'rgba(251, 191, 36, 0.65)'
          : 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = isHot ? 2.2 : 1.4;
        if (isHot) {
          ctx.shadowBlur = 8;
          ctx.shadowColor = 'rgba(244, 63, 94, 0.65)';
        }
        ctx.stroke();

        // Pulsing transaction particle traveling along the 3D link
        const progress = ((tick * (isHot ? 0.022 : 0.013) + linkIdx * 0.27) % 1);
        const px = a.sx + (b.sx - a.sx) * progress;
        const py = a.sy + (b.sy - a.sy) * progress;
        const pScale = a.scale + (b.scale - a.scale) * progress;
        const pRadius = Math.max(2.6, 4.4 * pScale);

        ctx.beginPath();
        ctx.arc(px, py, pRadius + 3.5, 0, Math.PI * 2);
        ctx.fillStyle = isHot ? 'rgba(251, 113, 133, 0.32)' : 'rgba(214, 178, 107, 0.32)';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(px, py, pRadius, 0, Math.PI * 2);
        ctx.fillStyle = isHot ? '#FDA4AF' : '#FCD34D';
        ctx.shadowBlur = 12;
        ctx.shadowColor = isHot ? '#F43F5E' : '#FBBF24';
        ctx.fill();
        ctx.restore();
      });

      // Depth-sort back-to-front so nearer nodes render crisply on top
      const sorted = [...projected].sort((a, b) => b.z - a.z);
      const pulse = 0.5 + 0.5 * Math.sin(tick * 0.09);

      for (const p of sorted) {
        const r = Math.max(6.5, 10.5 * p.scale);
        const flagged = highRisk && p.node.flagged;

        if (flagged) {
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, r + 5 + pulse * 5, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(244, 63, 94, ${0.15 + pulse * 0.16})`;
          ctx.fill();
        }

        ctx.save();
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
        ctx.fillStyle = flagged
          ? '#F43F5E'
          : p.node.kind === 'Device/IP'
          ? '#D6B26B'
          : '#10B981';
        ctx.shadowBlur = flagged ? 14 : 8;
        ctx.shadowColor = flagged ? 'rgba(244, 63, 94, 0.75)' : 'rgba(16, 185, 129, 0.45)';
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();
        ctx.restore();

        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.fillStyle = '#F8FAFC';
        ctx.textAlign = 'center';
        ctx.fillText(p.node.label, p.sx, p.sy - r - 6);
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [nodes3D, links3D, highRisk]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    rotRef.current.dragging = true;
    rotRef.current.lastX = e.clientX;
    rotRef.current.lastY = e.clientY;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!rotRef.current.dragging) return;
    const dx = e.clientX - rotRef.current.lastX;
    const dy = e.clientY - rotRef.current.lastY;
    rotRef.current.rotY += dx * 0.012;
    rotRef.current.rotX = Math.max(-1.25, Math.min(1.25, rotRef.current.rotX + dy * 0.012));
    rotRef.current.lastX = e.clientX;
    rotRef.current.lastY = e.clientY;
  };

  const handlePointerUp = () => {
    rotRef.current.dragging = false;
    setIsDragging(false);
  };

  const togglePause = () => {
    const next = !paused;
    rotRef.current.paused = next;
    setPaused(next);
  };

  const resetOrbit = () => {
    rotRef.current.rotX = 0.36;
    rotRef.current.rotY = 0.55;
  };

  const handleCanvasKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      rotRef.current.rotY -= 0.14;
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      rotRef.current.rotY += 0.14;
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      rotRef.current.rotX = Math.max(-1.25, rotRef.current.rotX - 0.12);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      rotRef.current.rotX = Math.min(1.25, rotRef.current.rotX + 0.12);
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      togglePause();
    }
  };

  return (
    <div className="rounded-2xl border border-[#1D3754]/25 bg-gradient-to-br from-[#0F1B2D] via-[#15253E] to-[#1D3754] p-4 text-white shadow-md">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
        <div className="flex items-center gap-2">
          <Move3d className="h-4 w-4 text-[#D6B26B]" aria-hidden="true" />
          <span className="text-xs font-semibold tracking-wide text-white">
            OrbitLedger 3D · Live Risk &amp; Flow Projection
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-pressed={paused}
            onClick={togglePause}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2 py-1 text-[10px] font-medium text-slate-200 hover:bg-white/20"
          >
            {paused ? <Play className="h-3 w-3" aria-hidden="true" /> : <Pause className="h-3 w-3" aria-hidden="true" />}
            {paused ? 'Spin' : 'Pause'}
          </button>
          <button
            type="button"
            onClick={resetOrbit}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2 py-1 text-[10px] font-medium text-slate-200 hover:bg-white/20"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Reset
          </button>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
              highRisk ? 'bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/50' : 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/50'
            }`}
          >
            {highRisk ? <ShieldAlert className="h-3 w-3" aria-hidden="true" /> : <ShieldCheck className="h-3 w-3" aria-hidden="true" />}
            {highRisk ? `HIGH RISK (${riskScore.toFixed(1)})` : `CLEAN (${riskScore.toFixed(1)})`}
          </span>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        role="img"
        tabIndex={0}
        aria-label={`Interactive 3D risk and hop projection for ${txId} on ${accountId}. Use arrow keys to rotate or Space to pause.`}
        onKeyDown={handleCanvasKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`h-64 w-full touch-none rounded-xl border border-white/15 bg-[#0B1422]/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6B26B] ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      />

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-300">
        <span>Drag to orbit 3D rings · Pulsing particles trace active hops ({txId} · {accountId})</span>
        <span className="font-mono text-[#D6B26B]">
          {nodes3D.length} nodes · {links3D.length} links
        </span>
      </div>
    </div>
  );
};
