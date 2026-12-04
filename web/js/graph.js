export function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function fmtInr(num) {
  return Number(num || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

export function mountConnectionGraph(container, graph) {
  if (!container || !graph) return;

  const devNodes = (graph.nodes || []).filter((n) => n.node_type === 'Device/IP');
  const flowNodes = (graph.nodes || []).filter((n) => n.node_type !== 'Device/IP');

  const positions = {};
  const width = container.clientWidth || 720;
  const stepX = Math.max(195, Math.min(235, (width - 210) / Math.max(1, flowNodes.length - 1)));

  flowNodes.forEach((n, idx) => {
    positions[n.id] = { x: 20 + idx * stepX, y: idx % 2 === 0 ? 34 : 108 };
  });
  devNodes.forEach((n, idx) => {
    positions[n.id] = { x: 210 + idx * 210, y: 245 };
  });

  const drainDetected = Boolean(graph.downstream_drain_detected);

  container.innerHTML = `
    <div class="card-header">
      <div>
        <div class="font-serif" style="font-size:16px;font-weight:600;">
          Connection Analyzer (NetworkX + Cross-Bank HMAC)
        </div>
        <div style="font-size:11px;color:#64748B;margin-top:2px;">
          Salted HMAC-SHA256:
          <span class="font-mono" style="background:#EEF2F7;color:#1D3754;padding:2px 6px;border-radius:6px;font-size:10px;">
            ${escHtml(graph.shared_device_hmac)}
          </span>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:11px;">
        <span class="badge badge-medium" style="background:#fff;border-color:#E7E3DA;">
          Total Bal: <strong>₹${fmtInr(graph.total_balance)}</strong>
        </span>
        <span class="badge badge-medium" style="background:#fff;border-color:#E7E3DA;">
          Tainted Inflow: <strong>₹${fmtInr(graph.tainted_inflow)}</strong>
        </span>
        ${
          drainDetected
            ? `<span class="badge badge-critical">⚠ Downstream Drain Shortfall: ₹${fmtInr(graph.downstream_drain_amount)}</span>`
            : `<span class="badge badge-clean">No Downstream Drain Shortfall</span>`
        }
      </div>
    </div>
    ${
      drainDetected
        ? `<div style="padding:8px 16px;background:#FFF1F2;border-bottom:1px solid #FECDD3;color:#9F1239;font-size:12px;">
             <strong>Downstream Balance-Drain Highlighted:</strong>
             Total balance (₹${fmtInr(graph.total_balance)}) is less than tainted inflow (₹${fmtInr(graph.tainted_inflow)}).
             Red animated arrows trace funds already swept downstream.
           </div>`
        : ''
    }
    <div class="graph-canvas-wrap" data-canvas>
      <svg class="graph-svg" data-svg></svg>
    </div>
  `;

  const canvas = container.querySelector('[data-canvas]');
  const svg = container.querySelector('[data-svg]');
  const nodeEls = {};

  function drawEdges() {
    const edges = graph.edges || [];
    const defs = `
      <defs>
        <marker id="arr-drain" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#DC2626" />
        </marker>
        <marker id="arr-tainted" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#D97706" />
        </marker>
        <marker id="arr-hmac" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#1D3754" />
        </marker>
        <marker id="arr-clean" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#059669" />
        </marker>
      </defs>
    `;

    const paths = edges
      .map((e) => {
        const p1 = positions[e.source];
        const p2 = positions[e.target];
        if (!p1 || !p2) return '';
        const x1 = p1.x + 93;
        const y1 = p1.y + 42;
        const x2 = p2.x + 93;
        const y2 = p2.y + 42;
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2 - 18;

        const isDrain = Boolean(e.is_downstream_drain);
        const isHmac = e.channel === 'HMAC-LINK';
        const color = isDrain
          ? '#DC2626'
          : isHmac
          ? '#1D3754'
          : e.is_tainted
          ? '#D97706'
          : '#059669';
        const marker = isDrain
          ? 'url(#arr-drain)'
          : isHmac
          ? 'url(#arr-hmac)'
          : e.is_tainted
          ? 'url(#arr-tainted)'
          : 'url(#arr-clean)';
        const lbl = isHmac
          ? `HMAC: ${String(e.shared_device_hmac || '').slice(0, 14)}…`
          : e.label;

        return `
          <path d="M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}"
                fill="none"
                stroke="${color}"
                stroke-width="${isDrain ? 2.6 : 1.9}"
                class="${e.is_tainted || isDrain ? 'graph-edge-flow' : ''}"
                stroke-dasharray="${isHmac ? '4 4' : ''}"
                marker-end="${marker}" />
          <rect x="${mx - 62}" y="${my - 10}" width="124" height="17" rx="5"
                fill="${isDrain ? '#FEE2E2' : '#FAF9F6'}" stroke="${isDrain ? '#FECACA' : '#E7E3DA'}" />
          <text x="${mx}" y="${my + 2}" text-anchor="middle" font-size="9.5" font-weight="${isDrain ? 700 : 500}"
                fill="${isDrain ? '#991B1B' : '#334155'}">${escHtml(lbl)}</text>
        `;
      })
      .join('');

    svg.innerHTML = defs + paths;
  }

  (graph.nodes || []).forEach((n) => {
    const pos = positions[n.id] || { x: 20, y: 40 };
    const isDevice = n.node_type === 'Device/IP';
    const isDrain = Boolean(n.downstream_drain);
    const isFlagged = Boolean(n.is_flagged);

    const nodeDiv = document.createElement('div');
    nodeDiv.className = `graph-node ${isDrain ? 'drain' : isDevice ? 'device' : isFlagged ? 'flagged' : ''}`;
    nodeDiv.style.left = `${pos.x}px`;
    nodeDiv.style.top = `${pos.y}px`;

    const badgeBg = isDrain
      ? '#DC2626'
      : isDevice
      ? '#1D3754'
      : isFlagged
      ? '#D97706'
      : '#047857';

    nodeDiv.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
        <span style="background:${badgeBg};color:#fff;font-size:9.5px;font-weight:700;padding:2px 6px;border-radius:4px;text-transform:uppercase;">
          ${escHtml(n.node_type)}
        </span>
        ${isDrain ? '<span style="font-size:9.5px;font-weight:700;color:#BE123C;">DRAIN</span>' : ''}
      </div>
      <div style="margin-top:5px;font-size:11.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${escHtml(n.label)}">
        ${escHtml(n.label)}
      </div>
      <div style="font-size:10px;color:#64748B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
        ${escHtml(n.bank)}
      </div>
      ${
        !isDevice
          ? `<div style="margin-top:5px;padding-top:4px;border-top:1px solid rgba(0,0,0,0.06);display:flex;justify-content:space-between;font-size:10px;">
               <span style="color:#64748B;">Bal: ₹${fmtInr(n.balance)}</span>
               ${
                 n.tainted_inflow > 0
                   ? `<span style="font-weight:600;color:${isDrain ? '#BE123C' : '#92400E'};">In: ₹${fmtInr(n.tainted_inflow)}</span>`
                   : ''
               }
             </div>`
          : ''
      }
    `;

    // Drag handler
    nodeDiv.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      const startX = ev.clientX;
      const startY = ev.clientY;
      const origX = positions[n.id].x;
      const origY = positions[n.id].y;

      function onMove(moveEv) {
        const nx = Math.max(8, Math.min(canvas.clientWidth - 194, origX + (moveEv.clientX - startX)));
        const ny = Math.max(8, Math.min(canvas.clientHeight - 96, origY + (moveEv.clientY - startY)));
        positions[n.id] = { x: nx, y: ny };
        nodeDiv.style.left = `${nx}px`;
        nodeDiv.style.top = `${ny}px`;
        drawEdges();
      }
      function onUp() {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      }
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    canvas.appendChild(nodeDiv);
    nodeEls[n.id] = nodeDiv;
  });

  drawEdges();
}
