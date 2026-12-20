// Check Save — UI Module: modals
(function (root) {
  'use strict';
  root.CheckSaveModules = root.CheckSaveModules || {};
  root.CheckSaveModules.modals = function (A) {
    const { T, ICONS, esc, safeImageUrl, round2, clamp, todayISO, calcTargets, fmtInt } = A;

  let toastTimer = null, statusTimer = null;
  function showToast(msg, undoCb = null, customMs = null) {
    const el = document.getElementById('toast');
    el.innerHTML = '';
    const span = document.createElement('span'); span.className = 'toast-msg'; span.textContent = msg; el.appendChild(span);
    if (typeof undoCb === 'function') {
      el.classList.add('has-action');
      const btn = document.createElement('button'); btn.className = 'toast-undo-btn'; btn.textContent = T().undo;
      btn.onclick = () => { el.classList.remove('show', 'has-action'); clearTimeout(toastTimer); undoCb(); };
      el.appendChild(btn);
    } else el.classList.remove('has-action');
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show', 'has-action'), customMs || (undoCb ? 4500 : (String(msg).length > 36 ? 3200 : 1300)));
  }

  function flashStatusSaved(showToastMsg = false) {
    const st = document.getElementById('hdr-status');
    if (st) {
      st.innerHTML = '<span class="status-dot"></span>' + esc(`${T().appTitle} · ${T().hdrSubSaved} ✓`);
      st.classList.add('saved-flash');
      clearTimeout(statusTimer);
      statusTimer = setTimeout(() => { st.innerHTML = '<span class="status-dot"></span>' + esc(T().hdrSubDefault); st.classList.remove('saved-flash'); }, 1500);
    }
    if (showToastMsg) showToast(T().savedToast);
  }


  let activeModalOnClose = null;
  let lastFocusedEl = null;
  function getFocusable(container) {
    if (!container || typeof container.querySelectorAll !== 'function') return [];
    return [...container.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter(el => !el.classList || !el.classList.contains('hidden'));
  }
  function openModal(html, center = false, onClose = null) {
    const root = document.getElementById('modal-root');
    const wasHidden = root.classList.contains('hidden');
    if (wasHidden && document.activeElement && typeof document.activeElement.focus === 'function') {
      lastFocusedEl = document.activeElement;
    }
    activeModalOnClose = typeof onClose === 'function' ? onClose : null;
    root.className = 'modal-backdrop' + (center ? ' center' : '');
    root.innerHTML = `<div class="modal-sheet" role="dialog" aria-modal="true">${html}</div>`;
    root.onclick = e => { if (e.target === root) closeModal(); };
    root.onkeydown = e => {
      if (e.key !== 'Tab') return;
      const sheet = root.querySelector ? root.querySelector('.modal-sheet') : null;
      const focusables = getFocusable(sheet);
      if (!focusables.length) return;
      const first = focusables[0], last = focusables[focusables.length - 1];
      const inSheet = sheet && sheet.contains && sheet.contains(document.activeElement);
      if (!inSheet) { e.preventDefault(); first.focus(); return; }
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
  }
  function closeModal(skipOnClose = false) {
    const cb = activeModalOnClose;
    activeModalOnClose = null;
    const prevFocus = lastFocusedEl;
    lastFocusedEl = null;
    const root = document.getElementById('modal-root');
    root.classList.add('hidden');
    root.innerHTML = '';
    root.onkeydown = null;
    if (!skipOnClose && cb) cb();
    if (prevFocus && typeof prevFocus.focus === 'function' && root.classList.contains('hidden')) {
      try { prevFocus.focus(); } catch (err) { if (A.logWarn) A.logWarn('focusRestore', err); }
    }
  }
  function confirmModal(message, onYes, yesLabel = null, onCancel = null) {
    const t = T();
    const cancelFn = typeof onCancel === 'function' ? onCancel : null;
    openModal(`
      <div class="modal-head"><div class="bold" style="font-size:16px;">${esc(t.appTitle)}</div><button type="button" class="btn btn-icon" id="cfm-x" aria-label="${esc(t.cancel)}">×</button></div>
      <div class="modal-body">
        <p style="margin:4px 0 18px;color:var(--muted);">${esc(message)}</p>
        <div class="grid-2"><button class="btn" id="cfm-no">${esc(t.cancel)}</button><button class="btn btn-danger" id="cfm-yes">${esc(yesLabel || t.confirmOk)}</button></div>
      </div>`, true, cancelFn);
    document.getElementById('cfm-x').onclick = () => closeModal();
    document.getElementById('cfm-no').onclick = () => closeModal();
    document.getElementById('cfm-yes').onclick = () => { closeModal(true); onYes(); };
  }

  function openInfoModal(topic) {
    const t = T(), prof = A.state.profile, tg = calcTargets(prof);
    const isRu = A.state.lang === 'ru';
    let title = '', body = '';

    if (topic === 'kcal') {
      title = t.infoKcalTitle;
      body = isRu ? `
        <div class="sub-card" style="margin-bottom:12px;">
          <div class="row-between"><span>1. Базовый обмен (BMR, Миффлин–Сан-Жеор):</span><b>${fmtInt(tg.bmr)} ккал</b></div>
          <div class="row-between" style="margin-top:6px;"><span>2. Общий расход (× PAL ${prof.pal}):</span><b>${fmtInt(tg.tdee)} ккал</b></div>
          <div class="row-between" style="margin-top:6px;"><span>3. ${tg.defPct === 0 ? esc(t.maintLabel) : `Твой дефицит (-${tg.defPct}%)`}:</span><b style="color:var(--green);">${tg.defPct === 0 ? '0' : '−' + fmtInt(tg.deficitKcal)} ккал</b></div>
          <div class="row-between" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--hairline);font-size:16px;">
            <span class="bold">Итоговая цель на день:</span><b style="color:var(--green);">${fmtInt(tg.targetKcal)} ккал</b>
          </div>
        </div>
        <p class="small muted" style="margin:0;">${tg.isMinor ? esc(t.minorLockHint) : `Дефицит 15–20% (или до 500–600 ккал) позволяет сжигать жир без срывов, потери энергии и замедления обмена. Безопасный минимум защищён на уровне ${prof.sex==='F'?'1 200':'1 500'} ккал.`}</p>
      ` : `
        <div class="sub-card" style="margin-bottom:12px;">
          <div class="row-between"><span>1. BMR (Mifflin–St Jeor):</span><b>${fmtInt(tg.bmr)} kcal</b></div>
          <div class="row-between" style="margin-top:6px;"><span>2. Maintenance TDEE (× ${prof.pal}):</span><b>${fmtInt(tg.tdee)} kcal</b></div>
          <div class="row-between" style="margin-top:6px;"><span>3. ${tg.defPct === 0 ? esc(t.maintLabel) : `Deficit (-${tg.defPct}%)`}:</span><b style="color:var(--green);">${tg.defPct === 0 ? '0' : '−' + fmtInt(tg.deficitKcal)} kcal</b></div>
          <div class="row-between" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--hairline);font-size:16px;">
            <span class="bold">Daily Calorie Target:</span><b style="color:var(--green);">${fmtInt(tg.targetKcal)} kcal</b>
          </div>
        </div>
        <p class="small muted" style="margin:0;">${tg.isMinor ? esc(t.minorLockHint) : `A 15–20% deficit drives steady fat loss while protecting energy and metabolism. Protected floor: ${prof.sex==='F'?'1,200':'1,500'} kcal.`}</p>
      `;
    } else if (topic === 'protein') {
      title = t.infoProtTitle;
      body = isRu ? `
        <div class="sub-card" style="margin-bottom:12px;">
          <div class="row-between"><span>Вес для расчёта:</span><b>${tg.pBase} кг ${prof.useTargetForProtein ? '(целевой)' : '(текущий)'}</b></div>
          <div class="row-between" style="margin-top:6px;"><span>Выбранная норма:</span><b>${prof.proteinPerKg} г/кг</b></div>
          <div class="row-between" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--hairline);font-size:16px;">
            <span class="bold">Цель по белку:</span><b style="color:var(--protein);">${tg.proteinG} г/день</b>
          </div>
        </div>
        <p class="small muted" style="margin:0;">${tg.isMinor
          ? 'В режиме поддержания (16–17 лет) белок помогает нормальному росту, восстановлению после активности и чувству сытости.'
          : 'По данным спортивной нутрициологии (ISSN), <b>1.6–2.2 г/кг</b> на дефиците решают сразу 3 задачи: защищают мышцы от сгорания вместе с жиром, дольше держат сытость и тратят до ~25% своих калорий на переваривание.'}</p>
      ` : `
        <div class="sub-card" style="margin-bottom:12px;">
          <div class="row-between"><span>Weight basis:</span><b>${tg.pBase} kg ${prof.useTargetForProtein ? '(target)' : '(current)'}</b></div>
          <div class="row-between" style="margin-top:6px;"><span>Selected rate:</span><b>${prof.proteinPerKg} g/kg</b></div>
          <div class="row-between" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--hairline);font-size:16px;">
            <span class="bold">Daily Protein Goal:</span><b style="color:var(--protein);">${tg.proteinG} g/day</b>
          </div>
        </div>
        <p class="small muted" style="margin:0;">${tg.isMinor
          ? 'In Maintenance mode (ages 16–17), adequate protein supports normal growth, recovery, and satiety.'
          : 'Per ISSN sports nutrition research, <b>1.6–2.2 g/kg</b> during a calorie deficit preserves lean muscle mass, maximizes fullness, and has the highest thermic effect of food.'}</p>
      `;
    } else if (topic === 'chart') {
      title = t.infoChartTitle;
      body = isRu ? `
        <p style="margin:0 0 10px;">Утренний вес на весах может скакать на ±0.5–1.5 кг за ночь из-за воды, соли, позднего ужина или тренировок — это <b>не жир</b>.</p>
        <div class="sub-card">
          <div style="margin-bottom:6px;"><b>Тонкая серая линия</b> — точные ежедневные взвешивания.</div>
          <div><b style="color:var(--protein);">Чёткая синяя линия (7д тренд)</b> — скользящее среднее за 7 дней. Если она идёт вниз, ты 100% худеешь, даже если сегодня на весах временный плюс от воды.</div>
        </div>
      ` : `
        <p style="margin:0 0 10px;">Daily scale weight naturally fluctuates ±0.5–1.5 kg overnight due to water, sodium, carbs, or training — that is <b>not fat</b>.</p>
        <div class="sub-card">
          <div style="margin-bottom:6px;"><b>Thin gray line</b> — raw daily morning weigh-ins.</div>
          <div><b style="color:var(--protein);">Bold blue line (7d trend)</b> — 7-day moving average. When it slopes down, fat loss is working even on high-water days.</div>
        </div>
      `;
    } else {
      title = t.infoCalTitle;
      body = isRu ? `
        <div class="sub-card" style="display:flex;flex-direction:column;gap:8px;">
          <div><b style="color:var(--green);">Зелёный (85%–105%)</b> — ${tg.isMinor ? 'ровное попадание в норму поддержания (TDEE).' : 'идеальное попадание в дефицит без голодания и переедания.'}</div>
          <div><b style="color:var(--blue);">Синий (&lt;85%)</b> — слишком мало калорий (риск срыва или недобора нутриентов).</div>
          <div><b style="color:var(--red);">Красный (&gt;105%)</b> — превышение дневного лимита.</div>
          <div><b style="color:var(--gold);">Золотая звезда ★</b> — дневная норма по белку выполнена на 100%!</div>
        </div>
      ` : `
        <div class="sub-card" style="display:flex;flex-direction:column;gap:8px;">
          <div><b style="color:var(--green);">Green (85%–105%)</b> — ${tg.isMinor ? 'right on target for daily maintenance (TDEE).' : 'right in the sweet spot for healthy fat loss.'}</div>
          <div><b style="color:var(--blue);">Blue (&lt;85%)</b> — under-eating (higher risk of fatigue or rebound).</div>
          <div><b style="color:var(--red);">Red (&gt;105%)</b> — above daily calorie budget.</div>
          <div><b style="color:var(--gold);">Gold Star ★</b> — 100% of your daily protein goal achieved!</div>
        </div>
      `;
    }

    openModal(`
      <div class="modal-head"><div class="bold" style="font-size:16px;">${esc(title)}</div><button type="button" class="btn btn-icon" id="inf-x" aria-label="${esc(t.cancel)}">×</button></div>
      <div class="modal-body">${body}<button class="btn btn-ink" id="inf-ok" style="width:100%;margin-top:16px;">${esc(t.infoGotIt)}</button></div>
    `, false);
    document.getElementById('inf-x').onclick = closeModal;
    document.getElementById('inf-ok').onclick = closeModal;
  }

  let pendingPhotoStage = null, pendingPhotoAfterCb = null;
  function triggerPhotoUpload(stage, weightOverride = null, afterCb = null) {
    pendingPhotoStage = { stage, weightOverride }; pendingPhotoAfterCb = afterCb;
    const inp = document.getElementById('photo-file-input'); inp.value = ''; inp.click();
  }

  document.getElementById('photo-file-input').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0]; if (!file || !pendingPhotoStage) return;
    const { stage, weightOverride } = pendingPhotoStage, cb = pendingPhotoAfterCb;
    pendingPhotoStage = null; pendingPhotoAfterCb = null;
    try {
      const rawDataUrl = await A.compressImageFile(file);
      const dataUrl = safeImageUrl(rawDataUrl);
      if (!dataUrl) throw new Error('Compressed photo invalid or exceeds 4MB limit');
      const weight = weightOverride != null ? weightOverride : (stage === 'start' ? A.state.profile.startWeight : (A.getLatestWeight() || A.state.profile.currentWeight));
      const row = { id: stage, dataUrl, weight: round2(weight), date: todayISO(), savedAt: Date.now() };
      A.photos[stage] = row;
      await A.storage.savePhoto(row, A.photos);
      flashStatusSaved(true); A.renderAll();
      if (typeof cb === 'function') cb(row);
    } catch (err) {
      if (A.logWarn) A.logWarn('photoUpload', err);
      showToast(T().photoErr);
    }
  });

  function checkWeightMilestones(newWeight) {
    const startW = Number(A.state.profile.startWeight), targetW = Number(A.state.profile.targetWeight);
    if (!(startW > targetW)) return;
    const pct = (startW - newWeight) / (startW - targetW);
    if (newWeight <= targetW) {
      A.launchConfetti();
      if (!A.photos.final && !A.state.prompts.finalDismissed) openMilestoneModal('final', newWeight);
      else if (A.photos.final && !A.state.prompts.finalDismissed) openAskCompareModal();
      return;
    }
    if (pct >= 0.5 && !A.photos.mid && !A.state.prompts.midDismissed) openMilestoneModal('mid', newWeight);
  }

  function openMilestoneModal(stage, weightVal) {
    const t = T(), isStart = stage === 'start', isMid = stage === 'mid';
    const title = isStart ? t.photoPromptStartTitle : (isMid ? t.photoPromptMidTitle : t.photoPromptFinalTitle);
    const text = isStart ? t.photoPromptStartText : (isMid ? t.photoPromptMidText : t.photoPromptFinalText);
    openModal(`
      <div class="modal-head"><div class="bold" style="font-size:16px;">${esc(title)}</div><button type="button" class="btn btn-icon" id="ms-close-x" aria-label="${esc(t.cancel)}">×</button></div>
      <div class="modal-body" style="text-align:center;">
        <div style="width:56px;height:56px;border-radius:16px;background:var(--surface);margin:6px auto 14px;display:flex;align-items:center;justify-content:center;">${ICONS.camera(26)}</div>
        <p style="margin:0 0 18px;color:var(--muted);">${esc(text)}</p>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <button class="btn btn-ink" id="ms-upload-btn">${ICONS.camera(17)} ${esc(t.takeChoosePhoto)}</button>
          <button class="btn" id="ms-later-btn">${esc(t.remindLater)}</button>
        </div>
      </div>`, true);
    const dismiss = () => {
      if (stage === 'start') A.state.prompts.startDismissed = true;
      if (stage === 'mid') A.state.prompts.midDismissed = true;
      if (stage === 'final') A.state.prompts.finalDismissed = true;
      A.saveState(true); closeModal();
    };
    document.getElementById('ms-close-x').onclick = dismiss;
    document.getElementById('ms-later-btn').onclick = dismiss;
    document.getElementById('ms-upload-btn').onclick = () => { closeModal(); triggerPhotoUpload(stage, weightVal, () => { if (stage === 'final') openAskCompareModal(); }); };
  }

  function openAskCompareModal() {
    const t = T();
    openModal(`
      <div class="modal-head"><div class="bold" style="font-size:16px;">★ ${esc(t.photoAskCompareTitle)}</div><button type="button" class="btn btn-icon" id="ask-x" aria-label="${esc(t.cancel)}">×</button></div>
      <div class="modal-body" style="text-align:center;">
        <p style="font-size:16px;font-weight:600;margin:8px 0 18px;">${esc(t.photoAskCompareText)}</p>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <button class="btn btn-ink" id="ask-yes">${esc(t.yesShow)}</button>
          <button class="btn" id="ask-later">${esc(t.later)}</button>
        </div>
      </div>`, true);
    document.getElementById('ask-x').onclick = closeModal;
    document.getElementById('ask-later').onclick = closeModal;
    document.getElementById('ask-yes').onclick = () => { closeModal(); openComparisonModal(); };
  }

  function openComparisonModal() {
    const t = T(), st = A.calcJourneyStats(), tg = calcTargets(), sign = st.lost >= 0 ? '-' : '+';
    const bannerTxt = tg.isMinor
      ? (A.state.lang === 'ru' ? `Δ ${Math.abs(st.lost)} кг · ${st.days} дн.` : `Δ ${Math.abs(st.lost)} kg · ${st.days} days`)
      : (A.state.lang === 'ru' ? `${sign}${Math.abs(st.lost)} кг за ${st.days} дн.` : `${sign}${Math.abs(st.lost)} kg in ${st.days} days`);
    let viewMode = 'collage', leftKey = 'start', rightKey = A.photos.final ? 'final' : (A.photos.mid ? 'mid' : 'start'), sliderPct = 50;
    const renderInside = () => {
      const stageCard = (key, label) => {
        const p = A.photos[key];
        return `
          <div class="photo-slot" role="button" tabindex="0" data-upload-stage="${key}">
            <div class="small semibold">${esc(label)}</div>
            <div class="photo-thumb-box">${(p && safeImageUrl(p.dataUrl)) ? `<img src="${esc(safeImageUrl(p.dataUrl))}" alt="${esc(label)}">` : `<div class="muted small">${ICONS.camera(20)}</div>`}</div>
            ${p ? `<div class="bold">${p.weight} ${esc(t.kg)}</div><div class="small muted">${esc(p.date)}</div>` : `<div class="small muted">${esc(t.addOrReplace)}</div>`}
          </div>`;
      };
      let bodyContent = '';
      if (viewMode === 'collage') {
        bodyContent = `
          <div class="photo-slots-3" style="margin-top:12px;">${stageCard('start', t.stageStart)}${stageCard('mid', t.stageMid)}${stageCard('final', t.stageFinal)}</div>
          <div class="grid-3" style="margin-top:12px;">
            <button type="button" class="btn btn-sm" data-upload-stage="start">${esc(t.stageStart)}</button>
            <button type="button" class="btn btn-sm" data-upload-stage="mid">${esc(t.stageMid)}</button>
            <button type="button" class="btn btn-sm" data-upload-stage="final">${esc(t.stageFinal)}</button>
          </div>
          ${(A.photos.start || A.photos.mid || A.photos.final) ? `
          <div class="grid-3" style="margin-top:6px;">
            ${['start', 'mid', 'final'].map(k => A.photos[k]
              ? `<button type="button" class="btn btn-sm btn-danger" data-del-photo="${k}">${esc(t.delete)}</button>`
              : `<span></span>`).join('')}
          </div>` : ''}`;
      } else {
        const pL = A.photos[leftKey], pR = A.photos[rightKey];
        bodyContent = `
          <div class="grid-2" style="margin:12px 0;">
            <div class="form-row" style="margin:0;"><label>${esc(t.leftPhoto)}</label><select class="select" id="cmp-left-sel">
              <option value="start" ${leftKey==='start'?'selected':''}>${esc(t.stageStart)}</option>
              <option value="mid" ${leftKey==='mid'?'selected':''}>${esc(t.stageMid)}</option>
              <option value="final" ${leftKey==='final'?'selected':''}>${esc(t.stageFinal)}</option>
            </select></div>
            <div class="form-row" style="margin:0;"><label>${esc(t.rightPhoto)}</label><select class="select" id="cmp-right-sel">
              <option value="start" ${rightKey==='start'?'selected':''}>${esc(t.stageStart)}</option>
              <option value="mid" ${rightKey==='mid'?'selected':''}>${esc(t.stageMid)}</option>
              <option value="final" ${rightKey==='final'?'selected':''}>${esc(t.stageFinal)}</option>
            </select></div>
          </div>
          ${(pL && pR && safeImageUrl(pL.dataUrl) && safeImageUrl(pR.dataUrl)) ? `
            <div class="compare-stage" id="cmp-stage">
              <img src="${esc(safeImageUrl(pR.dataUrl))}" alt="After" />
              <div class="compare-overlay" id="cmp-overlay" style="clip-path:inset(0 ${100 - sliderPct}% 0 0);"><img src="${esc(safeImageUrl(pL.dataUrl))}" alt="Before" /></div>
              <div class="compare-divider" id="cmp-divider" style="left:${sliderPct}%;"><div class="compare-knob">◀ ▶</div></div>
            </div>
            <div class="row-between small" style="max-width:380px;margin:8px auto 0;"><span>${pL.weight} ${esc(t.kg)} (${pL.date})</span><span>${pR.weight} ${esc(t.kg)} (${pR.date})</span></div>
          ` : `<div class="sub-card muted" style="text-align:center;padding:24px;">${esc(t.noPhoto)} — ${esc(t.addOrReplace)}</div>`}`;
      }
      openModal(`
        <div class="modal-head"><div class="bold" style="font-size:16px;">${esc(t.journeyBannerTitle)}</div><button type="button" class="btn btn-icon" id="cmp-close" aria-label="${esc(t.cancel)}">×</button></div>
        <div class="modal-body">
          <div class="sub-card" style="text-align:center;margin-bottom:12px;">
            <div style="font-size:20px;font-weight:800;color:var(--green);">${esc(bannerTxt)}</div>
            <div class="small muted" style="margin-top:3px;">${esc(t.avgPathProtein)}: <b style="color:var(--protein);">${st.avgP} ${esc(t.g)}/${A.state.lang==='ru'?'день':'day'}</b></div>
          </div>
          <div class="grid-2">
            <button class="chip ${viewMode==='collage'?'active':''}" id="cmp-tab-collage" style="justify-content:center;">${esc(t.modeCollage)}</button>
            <button class="chip ${viewMode==='slider'?'active':''}" id="cmp-tab-slider" style="justify-content:center;">${esc(t.modeSlider)}</button>
          </div>
          ${bodyContent}
        </div>`, false);
      document.getElementById('cmp-close').onclick = closeModal;
      document.getElementById('cmp-tab-collage').onclick = () => { viewMode = 'collage'; renderInside(); };
      document.getElementById('cmp-tab-slider').onclick = () => { viewMode = 'slider'; renderInside(); };
      document.querySelectorAll('[data-upload-stage]').forEach(el => {
        const trigger = () => triggerPhotoUpload(el.getAttribute('data-upload-stage'), null, () => renderInside());
        el.onclick = trigger;
        el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); trigger(); } };
      });
      document.querySelectorAll('[data-del-photo]').forEach(btn => {
        btn.onclick = () => {
          const slot = btn.getAttribute('data-del-photo');
          if (!slot || !A.photos[slot]) return;
          const msg = A.state.lang === 'ru' ? 'Удалить это фото прогресса?' : 'Delete this progress photo?';
          confirmModal(msg, () => {
            const prevPhoto = A.photos[slot];
            delete A.photos[slot];
            Promise.resolve(A.storage.deletePhoto ? A.storage.deletePhoto(slot, A.photos, true) : A.storage.writeNativePhotosNow(A.photos))
              .then(() => { A.renderAll(); openComparisonModal(); showToast(t.deletedToast); })
              .catch(err => {
                if (prevPhoto) A.photos[slot] = prevPhoto;
                if (A.logWarn) A.logWarn('photoDelete', err);
                showToast(t.photoErr);
              });
          }, t.delete, () => openComparisonModal());
        };
      });
      const lSel = document.getElementById('cmp-left-sel'), rSel = document.getElementById('cmp-right-sel');
      if (lSel) lSel.onchange = () => { leftKey = lSel.value; renderInside(); };
      if (rSel) rSel.onchange = () => { rightKey = rSel.value; renderInside(); };
      const stageEl = document.getElementById('cmp-stage');
      if (stageEl) {
        let dragging = false;
        const updatePos = cx => {
          const rect = stageEl.getBoundingClientRect();
          if (!rect.width) return;
          const pct = clamp(((cx - rect.left) / rect.width) * 100, 2, 98);
          sliderPct = pct;
          const ovEl = document.getElementById('cmp-overlay');
          const dvEl = document.getElementById('cmp-divider');
          if (ovEl) ovEl.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
          if (dvEl) dvEl.style.left = `${pct}%`;
        };
        stageEl.onpointerdown = e => { dragging = true; try { stageEl.setPointerCapture(e.pointerId); } catch (err) { A.logWarn("pointerCapture", err); } updatePos(e.clientX); };
        stageEl.onpointermove = e => { if (dragging) updatePos(e.clientX); };
        stageEl.onpointerup = () => { dragging = false; };
        stageEl.onpointercancel = () => { dragging = false; };
      }
    };
    renderInside();
  }

    return { showToast, flashStatusSaved, openModal, closeModal, confirmModal, openInfoModal, triggerPhotoUpload, checkWeightMilestones, openMilestoneModal, openAskCompareModal, openComparisonModal };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
