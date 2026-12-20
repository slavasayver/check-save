// Check Save — Adaptive Photo Compression & Journey Metrics
(function (root) {
  'use strict';

  async function compressImageFile(file, maxBytes, logWarn) {
    const drawToDataUrl = (src, origW, origH, maxDim, quality) => {
      let w = origW, h = origH;
      if (w > maxDim || h > maxDim) {
        if (w >= h) { h = Math.round(h * maxDim / w); w = maxDim; }
        else { w = Math.round(w * maxDim / h); h = maxDim; }
      }
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, w);
      cv.height = Math.max(1, h);
      const ctx = cv.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(src, 0, 0, cv.width, cv.height);
      return cv.toDataURL('image/jpeg', quality);
    };

    const encodeAdaptive = (src, origW, origH) => {
      const steps = [
        [1080, 0.82],
        [960, 0.72],
        [800, 0.64],
        [640, 0.56]
      ];
      let out = '';
      for (const [dim, q] of steps) {
        out = drawToDataUrl(src, origW, origH, dim, q);
        if (!maxBytes || out.length <= maxBytes) return out;
      }
      return out;
    };

    if (typeof createImageBitmap === 'function') {
      try {
        const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
        try {
          return encodeAdaptive(bmp, bmp.width, bmp.height);
        } finally {
          if (bmp && typeof bmp.close === 'function') bmp.close();
        }
      } catch (err) {
        if (logWarn) logWarn('createImageBitmap', err);
      }
    }

    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Read error'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Image error'));
        img.onload = () => resolve(encodeAdaptive(img, img.width, img.height));
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function calcJourneyStats({ photos, state, latestWeight, Core }) {
    const startW = (photos.start && photos.start.weight > 0) ? photos.start.weight : state.profile.startWeight;
    const curW = (photos.final && photos.final.weight > 0) ? photos.final.weight : (latestWeight || state.profile.currentWeight);
    const lost = Core.round2(startW - curW);
    const startISO = (photos.start && Core.isValidDateISO(photos.start.date))
      ? photos.start.date
      : (Core.isValidDateISO(state.profile.startDate) ? state.profile.startDate : Core.todayISO());
    const endISO = (photos.final && Core.isValidDateISO(photos.final.date)) ? photos.final.date : Core.todayISO();
    const d0 = Core.dateISOToUTC(startISO);
    const d1 = Core.dateISOToUTC(endISO);
    const days = Math.max(1, Math.round((d1 - d0) / 86400000) + 1);
    const loggedDates = Object.keys(state.days).filter(k => Array.isArray(state.days[k].items) && state.days[k].items.length > 0);
    let pTotal = 0;
    loggedDates.forEach(k => { pTotal += Core.sumDayMacros(state.days, k).p; });
    return { lost, days, avgP: loggedDates.length ? Math.round(pTotal / loggedDates.length) : 0 };
  }

  let confettiRaf = null;
  function launchConfetti() {
    if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cv = document.getElementById('confetti-canvas');
    if (!cv) return;
    if (confettiRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(confettiRaf);
    cv.classList.remove('hidden');
    cv.width = window.innerWidth;
    cv.height = window.innerHeight;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const colors = ['#16A34A', '#2563EB', '#D97706', '#E11D48', '#8B5CF6'];
    const pcs = Array.from({ length: 70 }, () => ({
      x: Math.random() * cv.width,
      y: -10 - Math.random() * 180,
      vx: (Math.random() - 0.5) * 3.5,
      vy: 2.5 + Math.random() * 4,
      r: 3 + Math.random() * 4,
      c: colors[Math.floor(Math.random() * colors.length)],
      rot: Math.random() * 6
    }));
    let f = 0;
    const tick = () => {
      ctx.clearRect(0, 0, cv.width, cv.height);
      pcs.forEach(p => {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += 0.1;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
        ctx.restore();
      });
      if (++f < 130) confettiRaf = requestAnimationFrame(tick);
      else { confettiRaf = null; cv.classList.add('hidden'); }
    };
    tick();
  }

  root.CheckSavePhotos = { compressImageFile, calcJourneyStats, launchConfetti };
})(typeof globalThis !== 'undefined' ? globalThis : this);
