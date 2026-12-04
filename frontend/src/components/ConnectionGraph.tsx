import React, { useMemo } from 'react';
import {
  Background,
  Controls,
  Edge,
  Handle,
  MarkerType,
  MiniMap,
  Node,
  NodeProps,
  Position,
  ReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { AlertTriangle, Cpu, Landmark, ShieldAlert, Store, Wallet } from 'lucide-react';
import { Badge } from './ui/badge';
import type { ConnectionAnalyzer, GraphNodeData } from '../types';

interface ConnectionGraphProps {
  graph: ConnectionAnalyzer;
}

type CustomNodeData = GraphNodeData & Record<string, unknown>;

const VyuhamNodeCard: React.FC<NodeProps<Node<CustomNodeData>>> = ({ data }) => {
  const isDevice = data.node_type === 'Device/IP';
  const isDrain = data.downstream_drain;
  const isFlagged = data.is_flagged;

  const Icon =
    data.node_type === 'Wallet'
      ? Wallet
      : data.node_type === 'Merchant'
      ? Store
      : isDevice
      ? Cpu
      : Landmark;

  return (
    <div
      className={`min-w-[172px] max-w-[200px] rounded-xl border px-3 py-2.5 shadow-sm transition ${
        isDrain
          ? 'border-rose-500 bg-rose-50/95 ring-2 ring-rose-200'
          : isDevice
          ? 'border-dashed border-[#1D3754]/50 bg-[#F4F6FA]'
          : isFlagged
          ? 'border-amber-400 bg-amber-50/75'
          : 'border-[#DDD8CC] bg-white'
      }`}
    >
      <Handle type="target" position={Position.Left} className="!h-2 !w-2 !bg-[#1D3754]" />
      <div className="flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
            isDrain
              ? 'bg-rose-600 text-white'
              : isDevice
              ? 'bg-[#1D3754] text-white'
              : isFlagged
              ? 'bg-amber-600 text-white'
              : 'bg-emerald-700 text-white'
          }`}
        >
          <Icon className="h-2.5 w-2.5" />
          {data.node_type}
        </span>
        {isDrain && (
          <span className="text-[10px] font-semibold text-rose-700">DRAIN</span>
        )}
      </div>
      <div className="mt-1.5 truncate text-xs font-semibold text-[#1A2433]" title={data.label}>
        {data.label}
      </div>
      <div className="truncate text-[10px] text-slate-500">{data.bank}</div>
      {!isDevice && (
        <div className="mt-1.5 flex items-center justify-between border-t border-black/5 pt-1 text-[10px]">
          <span className="text-slate-500">Bal: ₹{Number(data.balance || 0).toLocaleString('en-IN')}</span>
          {data.tainted_inflow > 0 && (
            <span className={isDrain ? 'font-semibold text-rose-700' : 'font-medium text-amber-800'}>
              In: ₹{Number(data.tainted_inflow).toLocaleString('en-IN')}
            </span>
          )}
        </div>
      )}
      <Handle type="source" position={Position.Right} className="!h-2 !w-2 !bg-[#1D3754]" />
    </div>
  );
};

const nodeTypes = { vyuhamNode: VyuhamNodeCard };

export const ConnectionGraph: React.FC<ConnectionGraphProps> = ({ graph }) => {
  const { nodes, edges } = useMemo(() => {
    const devNodes = graph.nodes.filter((n) => n.node_type === 'Device/IP');
    const flowNodes = graph.nodes.filter((n) => n.node_type !== 'Device/IP');

    const positionedNodes: Node<CustomNodeData>[] = [
      ...flowNodes.map((n, idx) => ({
        id: n.id,
        type: 'vyuhamNode',
        position: { x: 24 + idx * 230, y: idx % 2 === 0 ? 44 : 115 },
        data: { ...n },
      })),
      ...devNodes.map((n, idx) => ({
        id: n.id,
        type: 'vyuhamNode',
        position: { x: 240 + idx * 220, y: 235 },
        data: { ...n },
      })),
    ];

    const flowEdges: Edge[] = graph.edges.map((e) => {
      const isDrainEdge = e.is_downstream_drain;
      const isHmacLink = e.channel === 'HMAC-LINK';
      const stroke = isDrainEdge
        ? '#DC2626'
        : isHmacLink
        ? '#1D3754'
        : e.is_tainted
        ? '#D97706'
        : '#059669';

      return {
        id: e.id,
        source: e.source,
        target: e.target,
        animated: e.is_tainted || isDrainEdge,
        label: isHmacLink ? `HMAC: ${e.shared_device_hmac.slice(0, 14)}…` : e.label,
        labelStyle: {
          fontSize: 10,
          fontWeight: isDrainEdge ? 700 : 500,
          fill: isDrainEdge ? '#991B1B' : '#334155',
        },
        labelBgStyle: {
          fill: isDrainEdge ? '#FEE2E2' : '#FAF9F6',
          fillOpacity: 0.92,
        },
        style: {
          stroke,
          strokeWidth: isDrainEdge ? 2.6 : 1.8,
          strokeDasharray: isHmacLink ? '5 4' : undefined,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: stroke,
        },
      };
    });

    return { nodes: positionedNodes, edges: flowEdges };
  }, [graph]);

  return (
    <div className="rounded-2xl border border-[#E7E3DA] bg-white overflow-hidden">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE4] bg-[#FAF9F6] px-4 py-3">
        <div>
          <h3 className="font-serif text-base font-semibold text-[#1A2433]">
            Connection Analyzer (NetworkX + Cross-Bank HMAC)
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500 flex items-center gap-1.5">
            <span>Blind Device/IP hash:</span>
            <Badge variant="hmac">{graph.shared_device_hmac}</Badge>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <Badge variant="outline" className="bg-white">
            Total Bal: <strong className="ml-1">₹{graph.total_balance.toLocaleString('en-IN')}</strong>
          </Badge>
          <Badge variant="outline" className="bg-white">
            Tainted Inflow: <strong className="ml-1">₹{graph.tainted_inflow.toLocaleString('en-IN')}</strong>
          </Badge>
          {graph.downstream_drain_detected ? (
            <Badge variant="critical">
              <AlertTriangle className="h-3 w-3" />
              Downstream Drain Shortfall: ₹{graph.downstream_drain_amount.toLocaleString('en-IN')}
            </Badge>
          ) : (
            <Badge variant="low">No Downstream Drain Shortfall</Badge>
          )}
        </div>
      </div>

      {/* Drain Warning Strip when total_balance < tainted_inflow */}
      {graph.downstream_drain_detected && (
        <div className="flex items-center gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-800">
          <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
          <span>
            <strong>Downstream Drain Highlighted:</strong> Current account balance (₹
            {graph.total_balance.toLocaleString('en-IN')}) is below tainted inflow (₹
            {graph.tainted_inflow.toLocaleString('en-IN')}). Red animated paths trace funds already
            swept downstream.
          </span>
        </div>
      )}

      {/* React Flow Canvas */}
      <div className="h-[340px] w-full bg-[#FCFBF8]">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.22 }}
          proOptions={{ hideAttribution: true }}
        >
          <Background color="#E5E0D5" gap={20} size={1} />
          <Controls showInteractive={false} />
          <MiniMap
            pannable
            zoomable
            nodeColor={(n) =>
              (n.data as CustomNodeData)?.downstream_drain
                ? '#BE123C'
                : (n.data as CustomNodeData)?.is_flagged
                ? '#D97706'
                : '#1D3754'
            }
            maskColor="rgba(250, 249, 246, 0.72)"
            style={{ backgroundColor: '#FAF9F6', border: '1px solid #E7E3DA' }}
          />
        </ReactFlow>
      </div>
    </div>
  );
};
