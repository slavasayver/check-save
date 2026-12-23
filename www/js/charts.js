// Check Save — Canvas Weight & 7-Day Nutrition Charts
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CheckSaveCharts = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function computeTimeAxisX(series, padL, plotW) {
    if (!Array.isArray(series) || series.length === 0) return [];
    if (series.length === 1) return [padL + plotW / 2];
    const minTs = series[0].ts;
    const maxTs = series[series.length - 1].ts;
    const tsSpan = Math.max(86400000, maxTs - minTs);
    return series.map(pt => padL + ((pt.ts - minTs) / tsSpan) * plotW);
  }

  function traceSmoothCurve(ctx, pts) {
    if (!pts.length) return;
    if (pts.length === 1) {
      ctx.moveTo(pts[0][0], pts[0][1]);
      return;
    }
    if (pts.length === 2) {
      ctx.moveTo(pts[0][0], pts[0][1]);
      ctx.lineTo(pts[1][0], pts[1][1]);
      return;
    }
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = (pts[i][0] + pts[i + 1][0]) / 2;
      const midY = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], midX, midY);
    }
    ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
  }

  function drawWeightChart(opts) {
    const { canvas, tooltipEl, series, targetWeight, theme, t, esc, dpr = 1 } = opts;
    if (!canvas) return;
    const wrap = canvas.parentElement;
    const rawW = wrap && wrap.clientWidth ? wrap.clientWidth : 320;
    const safeDpr = Math.min(2, dpr || 1);
    const cssW = Math.max(240, rawW);
    const cssH = 210;
    canvas.width = cssW * safeDpr;
    canvas.height = cssH * safeDpr;
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(safeDpr, safeDpr);
    ctx.clearRect(0, 0, cssW, cssH);

    const cs = getComputedStyle(document.documentElement);
    const colMuted = cs.getPropertyValue('--muted').trim();
    const colProt = cs.getPropertyValue('--protein').trim();
    const colGreen = cs.getPropertyValue('--green').trim();
    const colCard = cs.getPropertyValue('--card').trim();

    if (!series || series.length < 2) {
      if (canvas._tipTimer) { clearTimeout(canvas._tipTimer); canvas._tipTimer = null; }
      if (tooltipEl) tooltipEl.classList.add('hidden');
      canvas.onpointerdown = null;
      canvas.onpointermove = null;
      canvas.onpointerup = null;
      canvas.onpointerleave = null;
      canvas.onpointercancel = null;
      ctx.fillStyle = colMuted;
      ctx.font = '500 13px "Golos Text", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(t.need2Weights, cssW / 2, cssH / 2);
      return;
    }

    const targetW = Number(targetWeight) || series[series.length - 1].w;
    let minV = targetW, maxV = targetW;
    for (let i = 0; i < series.length; i++) {
      const pt = series[i];
      if (pt.w < minV) minV = pt.w;
      if (pt.avg7 < minV) minV = pt.avg7;
      if (pt.w > maxV) maxV = pt.w;
      if (pt.avg7 > maxV) maxV = pt.avg7;
    }
    const span = Math.max(2, maxV - minV);
    minV = Math.floor(minV - span * 0.14);
    maxV = Math.ceil(maxV + span * 0.14);

    ctx.font = '500 10.5px "Golos Text", sans-serif';
    const maxTickW = ctx.measureText(String(Math.ceil(maxV) + '.5')).width;
    const padL = Math.max(40, Math.ceil(maxTickW) + 10), padR = 18, padT = 18, padB = 26;
    const plotW = cssW - padL - padR;
    const plotH = cssH - padT - padB;
    const xs = computeTimeAxisX(series, padL, plotW);
    const xAt = i => xs[i];
    const yAt = v => padT + (1 - (v - minV) / (maxV - minV)) * plotH;
    const isDark = theme === 'dark';
    const fmtTick = val => (Math.abs(val - Math.round(val)) < 0.05 ? String(Math.round(val)) : val.toFixed(1));

    // Horizontal guide rules
    ctx.font = '500 10.5px "Golos Text", sans-serif';
    ctx.fillStyle = colMuted;
    ctx.textAlign = 'right';
    for (let g = 0; g <= 4; g++) {
      const v = minV + ((maxV - minV) * g) / 4;
      const y = Math.round(yAt(v)) + 0.5;
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(cssW - padR, y);
      ctx.stroke();
      ctx.fillText(fmtTick(v), padL - 6, y + 3.5);
    }

    // Target dashed line
    const yT = Math.round(yAt(targetW)) + 0.5;
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = colGreen;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(padL, yT);
    ctx.lineTo(cssW - padR, yT);
    ctx.stroke();
    ctx.restore();
    const goalLbl = `${t.targetLine} ${targetW}`;
    ctx.font = '600 10.5px "Golos Text", sans-serif';
    const tw = ctx.measureText(goalLbl).width;
    const gx = padL + 4;
    const gy = Math.max(12, yT - 6);
    ctx.fillStyle = colCard;
    ctx.fillRect(gx - 3, gy - 10, tw + 6, 13);
    ctx.fillStyle = colGreen;
    ctx.textAlign = 'left';
    ctx.fillText(goalLbl, gx, gy);

    // Daily raw weight polyline
    ctx.strokeStyle = isDark ? 'rgba(140, 147, 164, 0.36)' : 'rgba(124, 130, 146, 0.38)';
    ctx.lineWidth = 1.3;
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    series.forEach((pt, i) => {
      const x = xAt(i), y = yAt(pt.w);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    if (series.length <= 21) {
      ctx.fillStyle = isDark ? 'rgba(140,147,164,0.62)' : 'rgba(94,100,114,0.52)';
      for (let i = 0; i < series.length; i++) {
        ctx.beginPath();
        ctx.arc(xAt(i), yAt(series[i].w), 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 7-day trend area + crisp stroke
    const trendPts = series.map((p, i) => [xAt(i), yAt(p.avg7)]);
    const areaGrad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
    areaGrad.addColorStop(0, isDark ? 'rgba(59, 130, 246, 0.22)' : 'rgba(37, 99, 235, 0.14)');
    areaGrad.addColorStop(1, 'rgba(37, 99, 235, 0.0)');
    ctx.beginPath();
    traceSmoothCurve(ctx, trendPts);
    ctx.lineTo(xAt(series.length - 1), padT + plotH);
    ctx.lineTo(xAt(0), padT + plotH);
    ctx.closePath();
    ctx.fillStyle = areaGrad;
    ctx.fill();

    ctx.strokeStyle = colProt;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    traceSmoothCurve(ctx, trendPts);
    ctx.stroke();

    // Single endpoint dot
    const lastIdx = series.length - 1;
    const lx = xAt(lastIdx), ly = yAt(series[lastIdx].avg7);
    ctx.fillStyle = isDark ? 'rgba(96, 165, 250, 0.22)' : 'rgba(29, 78, 216, 0.16)';
    ctx.beginPath();
    ctx.arc(lx, ly, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = colCard;
    ctx.strokeStyle = colProt;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(lx, ly, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // X-axis date ticks (skip middle tick when too close in pixels to avoid overlap)
    ctx.fillStyle = colMuted;
    ctx.font = '500 10.5px "Golos Text", sans-serif';
    const xStart = xAt(0), xEnd = xAt(lastIdx);
    const midIdx = Math.floor(lastIdx / 2);
    const xTicks = [0];
    if (midIdx > 0 && midIdx < lastIdx && (xAt(midIdx) - xStart >= 46) && (xEnd - xAt(midIdx) >= 46)) {
      xTicks.push(midIdx);
    }
    if (lastIdx > 0 && (xEnd - xStart >= 40)) xTicks.push(lastIdx);
    xTicks.forEach((idx, pos) => {
      ctx.textAlign = pos === 0 ? 'left' : (pos === xTicks.length - 1 ? 'right' : 'center');
      ctx.fillText(series[idx].date.slice(5), xAt(idx), cssH - 6);
    });

    if (tooltipEl) {
      const handlePointer = clientX => {
        const relX = clientX - canvas.getBoundingClientRect().left;
        let bestI = 0, bestD = Infinity;
        series.forEach((_, i) => {
          const d = Math.abs(xAt(i) - relX);
          if (d < bestD) { bestD = d; bestI = i; }
        });
        const pt = series[bestI];
        tooltipEl.classList.remove('hidden');
        tooltipEl.innerHTML = `<div class="semibold chart-tip-main">${esc(pt.date)}: ${esc(pt.w)} ${esc(t.kg)}</div><div class="small chart-tip-prot">${esc(t.avg7Line)}: ${esc(pt.avg7)} ${esc(t.kg)}</div>`;
      };
      if (canvas._tipTimer) clearTimeout(canvas._tipTimer);
      const hideTip = () => { clearTimeout(canvas._tipTimer); canvas._tipTimer = null; tooltipEl.classList.add('hidden'); };
      canvas.onpointerdown = e => { clearTimeout(canvas._tipTimer); handlePointer(e.clientX); };
      canvas.onpointermove = e => { if (e.buttons || e.pointerType === 'mouse') handlePointer(e.clientX); };
      canvas.onpointerup = e => { if (e.pointerType !== 'mouse') { clearTimeout(canvas._tipTimer); canvas._tipTimer = setTimeout(hideTip, 2200); } };
      canvas.onpointerleave = hideTip;
      canvas.onpointercancel = hideTip;
    }
  }

  function drawNutritionChart(opts) {
    const { canvas, tooltipEl, targets, getDayStatus, pad2, t, esc, dpr = 1 } = opts;
    if (!canvas) return;
    const wrap = canvas.parentElement;
    const rawW = wrap && wrap.clientWidth ? wrap.clientWidth : 320;
    const safeDpr = Math.min(2, dpr || 1);
    const cssW = Math.max(240, rawW);
    const cssH = 160;
    canvas.width = cssW * safeDpr;
    canvas.height = cssH * safeDpr;
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(safeDpr, safeDpr);
    ctx.clearRect(0, 0, cssW, cssH);

    const cs = getComputedStyle(document.documentElement);
    const colMuted = cs.getPropertyValue('--muted').trim();
    const colLine = cs.getPropertyValue('--surface-hi').trim();
    const colGreen = cs.getPropertyValue('--green').trim();
    const colBlue = cs.getPropertyValue('--blue').trim();
    const colRed = cs.getPropertyValue('--red').trim();
    const colGold = cs.getPropertyValue('--gold').trim();

    const days7 = [];
    const now = new Date();
    now.setHours(12, 0, 0, 0);
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime());
      d.setDate(d.getDate() - i);
      const iso = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
      days7.push({ iso, label: `${pad2(d.getDate())}`, info: getDayStatus(iso, targets) });
    }
    const safeTargetKcal = (targets && Number.isFinite(targets.targetKcal) && targets.targetKcal > 0) ? targets.targetKcal : 2000;
    const maxK = Math.max(safeTargetKcal * 1.15, ...days7.map(x => x.info.sum.kcal), 1500);
    const padL = 10, padR = 38, padT = 26, padB = 22;
    const plotW = cssW - padL - padR;
    const plotH = cssH - padT - padB;
    const slotW = plotW / 7;
    const barW = Math.min(24, slotW * 0.56);

    const yTarget = padT + (1 - safeTargetKcal / maxK) * plotH;
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = colLine;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padL, yTarget);
    ctx.lineTo(cssW - padR, yTarget);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = colMuted;
    ctx.font = '600 10px "Golos Text", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(safeTargetKcal)}`, cssW - 2, Math.max(11, yTarget + 3));

    days7.forEach((d, i) => {
      const cx = padL + i * slotW + slotW / 2;
      const val = d.info.sum.kcal;
      const h = val > 0 ? Math.max(4, (val / maxK) * plotH) : 3;
      const topY = padT + plotH - h;
      const color = d.info.status === 'green' ? colGreen : (d.info.status === 'blue' ? colBlue : (d.info.status === 'red' ? colRed : colLine));
      ctx.fillStyle = color;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(cx - barW / 2, topY, barW, h, [5, 5, 2, 2]);
      else ctx.rect(cx - barW / 2, topY, barW, h);
      ctx.fill();
      if (val > 0) {
        const kLbl = val >= 1000 ? `${(val / 1000).toFixed(1)}k` : `${val}`;
        ctx.fillStyle = colMuted;
        ctx.font = '600 9.5px "Golos Text", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(kLbl, cx, topY - (d.info.star ? 13 : 4));
      }
      if (d.info.star) {
        ctx.fillStyle = colGold;
        ctx.font = '700 11px "Golos Text", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('★', cx, topY - 3);
      }
      ctx.fillStyle = colMuted;
      ctx.font = '600 11px "Golos Text", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(d.label, cx, cssH - 5);
    });

    if (tooltipEl) {
      const handlePointer = clientX => {
        const relX = clientX - canvas.getBoundingClientRect().left;
        const idx = Math.max(0, Math.min(6, Math.floor((relX - padL) / slotW)));
        const d = days7[idx];
        tooltipEl.classList.remove('hidden');
        tooltipEl.innerHTML = `<span class="semibold chart-tip-main">${esc(d.iso.slice(5))}: ${esc(d.info.sum.kcal)} ${esc(t.kcal)}</span> · <span class="semibold chart-tip-prot">${esc(t.pShort)} ${esc(d.info.sum.p)}${esc(t.g)}</span>`;
      };
      if (canvas._tipTimer) clearTimeout(canvas._tipTimer);
      const hideTip = () => { clearTimeout(canvas._tipTimer); canvas._tipTimer = null; tooltipEl.classList.add('hidden'); };
      canvas.onpointerdown = e => { clearTimeout(canvas._tipTimer); handlePointer(e.clientX); };
      canvas.onpointermove = e => { if (e.buttons || e.pointerType === 'mouse') handlePointer(e.clientX); };
      canvas.onpointerup = e => { if (e.pointerType !== 'mouse') { clearTimeout(canvas._tipTimer); canvas._tipTimer = setTimeout(hideTip, 2200); } };
      canvas.onpointerleave = hideTip;
      canvas.onpointercancel = hideTip;
    }
  }

  return { computeTimeAxisX, drawWeightChart, drawNutritionChart };
});
