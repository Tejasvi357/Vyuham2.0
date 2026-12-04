import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Move3d, ShieldAlert, ShieldCheck } from 'lucide-react';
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
  const rotRef = useRef({ rotX: 0.34, rotY: 0.55, dragging: false, lastX: 0, lastY: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const { nodes3D, links3D } = useMemo(() => {
    const rawNodes = graph?.nodes || [];
    const baseNodes: VecNode[] =
      rawNodes.length >= 3
        ? rawNodes.map((n, idx) => {
            const angle = (idx / rawNodes.length) * Math.PI * 2;
            const radius = n.node_type === 'Device/IP' ? 62 : 98;
            return {
              id: n.id,
              label: n.id,
              x: Math.cos(angle) * radius,
              y: Math.sin(angle * 1.5) * 44,
              z: Math.sin(angle) * radius,
              flagged: Boolean(n.is_flagged || n.downstream_drain || (highRisk && idx === 1)),
              kind: n.node_type,
            };
          })
        : [
            { id: 'ORIGIN', label: 'Origin Acct', x: -95, y: -22, z: 35, flagged: false, kind: 'Account' },
            { id: accountId, label: accountId, x: 0, y: 12, z: 75, flagged: highRisk, kind: 'Account' },
            { id: 'HOP-2', label: 'Layer-2 Mule', x: 88, y: -28, z: -20, flagged: highRisk, kind: 'Account' },
            { id: 'EXIT', label: 'Exit Wallet', x: 52, y: 48, z: -85, flagged: highRisk, kind: 'Wallet' },
            { id: 'HMAC', label: 'HMAC Dev/IP', x: -42, y: 52, z: -60, flagged: highRisk, kind: 'Device/IP' },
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
    const render = () => {
      const dpr = window.devicePixelRatio || 1;
      const width = canvas.clientWidth || 360;
      const height = canvas.clientHeight || 220;
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      if (!rotRef.current.dragging) {
        rotRef.current.rotY += 0.0065;
      }

      const { rotX, rotY } = rotRef.current;
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const fov = 290;
      const cx = width / 2;
      const cy = height / 2;

      // Subtle 3D orbital guide ring
      ctx.strokeStyle = highRisk ? 'rgba(190, 18, 60, 0.14)' : 'rgba(29, 55, 84, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 108, 42 * Math.max(0.35, Math.abs(cosX)), 0, 0, Math.PI * 2);
      ctx.stroke();

      // Project nodes in 3D space
      const projected = nodes3D.map((n, index) => {
        const x1 = n.x * cosY - n.z * sinY;
        const z1 = n.x * sinY + n.z * cosY;
        const y2 = n.y * cosX - z1 * sinX;
        const z2 = n.y * sinX + z1 * cosX;
        const scale = fov / Math.max(90, fov + z2 + 120);
        return {
          index,
          node: n,
          sx: cx + x1 * scale,
          sy: cy + y2 * scale,
          z: z2,
          scale,
        };
      });

      // Draw connecting links
      for (const l of links3D) {
        const a = projected[l.from];
        const b = projected[l.to];
        if (!a || !b) continue;
        const isHot = highRisk && l.tainted;
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.strokeStyle = isHot
          ? 'rgba(225, 29, 72, 0.72)'
          : l.tainted
          ? 'rgba(217, 119, 6, 0.55)'
          : 'rgba(29, 55, 84, 0.34)';
        ctx.lineWidth = isHot ? 2.1 : 1.3;
        ctx.stroke();
      }

      // Depth-sort back-to-front so nearer nodes render crisply on top
      const sorted = [...projected].sort((a, b) => b.z - a.z);
      for (const p of sorted) {
        const r = Math.max(5.5, 9.5 * p.scale);
        const flagged = highRisk && p.node.flagged;

        if (flagged) {
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, r + 5, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(225, 29, 72, 0.18)';
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
        ctx.fillStyle = flagged
          ? '#be123c'
          : p.node.kind === 'Device/IP'
          ? '#1d3754'
          : '#047857';
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.fillStyle = '#1a2433';
        ctx.textAlign = 'center';
        ctx.fillText(p.node.label, p.sx, p.sy - r - 5);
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
    rotRef.current.rotY += dx * 0.011;
    rotRef.current.rotX = Math.max(-1.2, Math.min(1.2, rotRef.current.rotX + dy * 0.011));
    rotRef.current.lastX = e.clientX;
    rotRef.current.lastY = e.clientY;
  };

  const handlePointerUp = () => {
    rotRef.current.dragging = false;
    setIsDragging(false);
  };

  return (
    <div className="rounded-xl border border-[#EFECE4] bg-gradient-to-br from-[#FAF9F6] via-white to-[#F2ECE0] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
        <div className="flex items-center gap-2">
          <Move3d className="h-4 w-4 text-[#1D3754]" />
          <span className="text-xs font-semibold text-[#1A2433]">
            OrbitLedger 3D · Interactive Network Projection
          </span>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
            highRisk ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'
          }`}
        >
          {highRisk ? <ShieldAlert className="h-3 w-3" /> : <ShieldCheck className="h-3 w-3" />}
          {highRisk ? `HIGH RISK (${riskScore.toFixed(1)})` : `CLEAN (${riskScore.toFixed(1)})`}
        </span>
      </div>

      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`h-[190px] w-full touch-none rounded-lg border border-[#E7E3DA] bg-white/75 ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      />

      <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500">
        <span>Drag anywhere on canvas to orbit 3D ledger ({txId} · {accountId})</span>
        <span className="font-mono">{nodes3D.length} nodes · {links3D.length} links</span>
      </div>
    </div>
  );
};
