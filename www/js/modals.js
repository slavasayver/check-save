// Check Save — UI Module: modals
(function (root) {
  'use strict';
  root.CheckSaveModules = root.CheckSaveModules || {};
  root.CheckSaveModules.modals = function (A) {
    const { T, ICONS, esc, safeImageUrl, round2, clamp, todayISO, calcTargets, fmtInt } = A;

  let toastTimer = null, statusTimer = null;
  function showToast(msg, undoCb = null, customMs = null, actionLabel = null) {
    const el = document.getElementById('toast');
    el.innerHTML = '';
    const span = document.createElement('span'); span.className = 'toast-msg'; span.textContent = msg; el.appendChild(span);
    if (typeof undoCb === 'function') {
      el.classList.add('has-action');
      const btn = document.createElement('button'); btn.className = 'toast-undo-btn'; btn.textContent = actionLabel || T().undo;
      btn.onclick = () => { el.classList.remove('show', 'has-action'); clearTimeout(toastTimer); undoCb(); };
      el.appendChild(btn);
    } else el.classList.remove('has-action');
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show', 'has-action'), customMs || (undoCb ? 4500 : (String(msg).length > 36 ? 3200 : 1300)));
  }
  function hideToast() {
    clearTimeout(toastTimer);
    const el = document.getElementById('toast');
    if (el) { el.classList.remove('show', 'has-action'); el.innerHTML = ''; }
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
  function setShellHidden(hidden) {
    const shell = document.getElementById('app-shell');
    if (!shell || typeof shell.setAttribute !== 'function') return;
    if (hidden) {
      shell.setAttribute('aria-hidden', 'true');
      if ('inert' in shell) shell.inert = true;
    } else {
      const ob = document.getElementById('onboarding-overlay');
      const obOpen = ob && !ob.classList.contains('hidden');
      if (!obOpen) {
        if (typeof shell.removeAttribute === 'function') shell.removeAttribute('aria-hidden');
        if ('inert' in shell) shell.inert = false;
      }
    }
  }
  function getFocusable(container) {
    if (!container || typeof container.querySelectorAll !== 'function') return [];
    return [...container.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter(el => !el.classList || !el.classList.contains('hidden'));
  }
  function openModal(html, center = false, onClose = null, preserveFocus = false) {
    const modalRoot = document.getElementById('modal-root');
    const wasHidden = modalRoot.classList.contains('hidden');
    if (wasHidden && !preserveFocus && document.activeElement && typeof document.activeElement.focus === 'function') {
      lastFocusedEl = document.activeElement;
    }
    setShellHidden(true);
    activeModalOnClose = typeof onClose === 'function' ? onClose : null;
    modalRoot.className = 'modal-backdrop' + (center ? ' center' : '');
    modalRoot.innerHTML = `<div class="modal-sheet" role="dialog" aria-modal="true" tabindex="-1">${html}</div>`;
    const sheetEl = modalRoot.querySelector ? modalRoot.querySelector('.modal-sheet') : null;
    if (sheetEl) {
      const focusables = getFocusable(sheetEl);
      const target = (center && focusables.length > 1 ? focusables[1] : focusables[0]) || sheetEl;
      if (typeof target.focus === 'function') {
        try { target.focus({ preventScroll: true }); } catch { target.focus(); }
      }
    }
    modalRoot.onclick = e => { if (e.target === modalRoot) closeModal(); };
    modalRoot.onkeydown = e => {
      if (e.key !== 'Tab') return;
      const sheet = modalRoot.querySelector ? modalRoot.querySelector('.modal-sheet') : null;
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
    if (!skipOnClose) lastFocusedEl = null;
    const modalRoot = document.getElementById('modal-root');
    modalRoot.classList.add('hidden');
    modalRoot.innerHTML = '';
    modalRoot.onkeydown = null;
    if (!skipOnClose && cb) cb();
    if (modalRoot.classList.contains('hidden')) {
      setShellHidden(false);
      if (!skipOnClose) lastFocusedEl = null;
      if (!skipOnClose && prevFocus && typeof prevFocus.focus === 'function') {
        try { prevFocus.focus(); } catch (err) { if (A.logWarn) A.logWarn('focusRestore', err); }
      }
    }
  }
  function confirmModal(message, onYes, yesLabel = null, onCancel = null) {
    const t = T();
    const cancelFn = typeof onCancel === 'function' ? onCancel : null;
    openModal(`
      <div class="modal-head"><div class="bold u-s32">${esc(t.appTitle)}</div><button type="button" class="btn btn-icon" id="cfm-x" aria-label="${esc(t.cancel)}">×</button></div>
      <div class="modal-body">
        <p class="u-s35">${esc(message)}</p>
        <div class="grid-2"><button class="btn" id="cfm-no">${esc(t.cancel)}</button><button class="btn btn-danger" id="cfm-yes">${esc(yesLabel || t.confirmOk)}</button></div>
      </div>`, true, cancelFn, true);
    document.getElementById('cfm-x').onclick = () => closeModal();
    document.getElementById('cfm-no').onclick = () => closeModal();
    document.getElementById('cfm-yes').onclick = () => {
      closeModal(true);
      const clearIfClosed = () => { const mr = document.getElementById('modal-root'); if (mr && mr.classList.contains('hidden')) lastFocusedEl = null; };
      let res;
      try { res = onYes(); } finally { if (!(res && typeof res.then === 'function')) clearIfClosed(); }
      if (res && typeof res.then === 'function') res.then(clearIfClosed, clearIfClosed);
    };
  }

  function openInfoModal(topic) {
    const t = T(), prof = A.state.profile, tg = calcTargets(prof);
    const isRu = A.state.lang === 'ru';
    let title = '', body = '';

    if (topic === 'kcal') {
      title = t.infoKcalTitle;
      body = isRu ? `
        <div class="sub-card u-s30">
          <div class="row-between"><span>1. Базовый обмен (BMR, Миффлин–Сан-Жеор):</span><b>${fmtInt(tg.bmr)} ккал</b></div>
          <div class="row-between u-s36"><span>2. Общий расход (× PAL ${prof.pal}):</span><b>${fmtInt(tg.tdee)} ккал</b></div>
          <div class="row-between u-s36"><span>3. ${tg.defPct === 0 ? esc(t.maintLabel) : `Дефицит (−${tg.deficitCapped ? `${tg.effectiveDefPct}%, лимит 600` : `${tg.defPct}%`})`}:</span><b class="u-s37">${tg.defPct === 0 ? '0' : '−' + fmtInt(tg.deficitKcal)} ккал</b></div>
          <div class="row-between u-s38">
            <span class="bold">Итоговая цель на день:</span><b class="u-s37">${fmtInt(tg.targetKcal)} ккал</b>
          </div>
        </div>
        ${tg.floorClamped ? `<p class="small u-s102">${esc(t.floorNote)}</p>` : ''}
        <p class="small muted u-s13">${tg.isMinor ? esc(t.minorLockHint) : `Дефицит 15–20% (или до 500–600 ккал) позволяет сжигать жир без срывов и потери энергии. Безопасный минимум защищён на уровне ${prof.sex==='F'?'1 200':'1 500'} ккал.`}</p>
      ` : `
        <div class="sub-card u-s30">
          <div class="row-between"><span>1. BMR (Mifflin–St Jeor):</span><b>${fmtInt(tg.bmr)} kcal</b></div>
          <div class="row-between u-s36"><span>2. Maintenance TDEE (× ${prof.pal}):</span><b>${fmtInt(tg.tdee)} kcal</b></div>
          <div class="row-between u-s36"><span>3. ${tg.defPct === 0 ? esc(t.maintLabel) : `Deficit (−${tg.deficitCapped ? `${tg.effectiveDefPct}%, 600 cap` : `${tg.defPct}%`})`}:</span><b class="u-s37">${tg.defPct === 0 ? '0' : '−' + fmtInt(tg.deficitKcal)} kcal</b></div>
          <div class="row-between u-s38">
            <span class="bold">Daily Calorie Target:</span><b class="u-s37">${fmtInt(tg.targetKcal)} kcal</b>
          </div>
        </div>
        ${tg.floorClamped ? `<p class="small u-s102">${esc(t.floorNote)}</p>` : ''}
        <p class="small muted u-s13">${tg.isMinor ? esc(t.minorLockHint) : `A 15–20% deficit (capped at 600 kcal/day) drives steady fat loss while protecting energy. Protected floor: ${prof.sex==='F'?'1,200':'1,500'} kcal.`}</p>
      `;
    } else if (topic === 'protein') {
      title = t.infoProtTitle;
      body = isRu ? `
        <div class="sub-card u-s30">
          <div class="row-between"><span>Вес для расчёта:</span><b>${tg.pBase} кг ${prof.useTargetForProtein ? '(целевой)' : '(текущий)'}</b></div>
          <div class="row-between u-s36"><span>Выбранная норма:</span><b>${prof.proteinPerKg} г/кг</b></div>
          <div class="row-between u-s38">
            <span class="bold">Цель по белку:</span><b class="u-s39">${tg.proteinG} г/день</b>
          </div>
        </div>
        <p class="small muted u-s13">${tg.isMinor
          ? 'В режиме поддержания (16–17 лет) белок помогает нормальному росту, восстановлению после активности и чувству сытости.'
          : 'Ориентиры: база без тренировок — от <b>0.8 г/кг</b>; людям 60+ и при умеренной активности — <b>1.0–1.2 г/кг</b> (PROT-AGE); при силовых тренировках на дефиците — <b>1.6–2.2 г/кг</b> (ISSN) для сохранения мышц и сытости.'}</p>
      ` : `
        <div class="sub-card u-s30">
          <div class="row-between"><span>Weight basis:</span><b>${tg.pBase} kg ${prof.useTargetForProtein ? '(target)' : '(current)'}</b></div>
          <div class="row-between u-s36"><span>Selected rate:</span><b>${prof.proteinPerKg} g/kg</b></div>
          <div class="row-between u-s38">
            <span class="bold">Daily Protein Goal:</span><b class="u-s39">${tg.proteinG} g/day</b>
          </div>
        </div>
        <p class="small muted u-s13">${tg.isMinor
          ? 'In Maintenance mode (ages 16–17), adequate protein supports normal growth, recovery, and satiety.'
          : 'Evidence-based ranges: sedentary baseline <b>0.8 g/kg</b>; older adults (60+) & light activity <b>1.0–1.2 g/kg</b> (PROT-AGE); resistance training in a deficit <b>1.6–2.2 g/kg</b> (ISSN) for lean mass and satiety.'}</p>
      `;
    } else if (topic === 'chart') {
      title = t.infoChartTitle;
      body = isRu ? `
        <p class="u-s40">Утренний вес на весах может скакать на ±0.5–1.5 кг за ночь из-за воды, соли, позднего ужина или тренировок — это <b>не жир</b>.</p>
        <div class="sub-card">
          <div class="u-s11"><b>Тонкая серая линия</b> — точные ежедневные взвешивания.</div>
          <div><b class="u-s39">Чёткая синяя линия (7д тренд)</b> — скользящее среднее за 7 дней. Если она идёт вниз, вес уверенно снижается, даже если сегодня на весах временный плюс от воды.</div>
        </div>
      ` : `
        <p class="u-s40">Daily scale weight naturally fluctuates ±0.5–1.5 kg overnight due to water, sodium, carbs, or training — that is <b>not fat</b>.</p>
        <div class="sub-card">
          <div class="u-s11"><b>Thin gray line</b> — raw daily morning weigh-ins.</div>
          <div><b class="u-s39">Bold blue line (7d trend)</b> — 7-day moving average. When it slopes down, fat loss is working even on high-water days.</div>
        </div>
      `;
    } else {
      title = t.infoCalTitle;
      const bounds = A.Core.computeDayBounds({ targetKcal: tg.targetKcal, deficitPct: tg.defPct, minSafe: tg.minSafe, isMinor: tg.isMinor });
      body = isRu ? `
        <div class="sub-card u-s41">
          <div><b class="u-s37">Зелёный (${fmtInt(bounds.lowerKcal)}–${fmtInt(bounds.upperKcal)} ккал)</b> — ${bounds.isAdultDeficit ? (bounds.belowMinSafeNote ? `нижняя граница ушла ниже минимума ${fmtInt(tg.minSafe)} ккал (допуск 85% цели); регулярно есть ниже минимума не рекомендуется.` : 'рабочий коридор на дефиците (не ниже пола безопасности, 70% цели и не более 600 ккал ниже цели).') : 'ровное попадание в цель (85–105%).'}</div>
          <div><b class="u-s42">Синий (&lt;${fmtInt(bounds.lowerKcal)} ккал)</b> — заметный недобор или неполный дневник (минимум безопасности: ${fmtInt(tg.minSafe)} ккал).</div>
          <div><b class="u-s43">Красный (&gt;${fmtInt(bounds.upperKcal)} ккал)</b> — выше лимита (&gt;105% цели).</div>
          <div><b class="u-s44">Золотая звезда ★</b> — зависит <b>только</b> от белка: выполнена норма (${tg.proteinG} г).</div>
        </div>
      ` : `
        <div class="sub-card u-s41">
          <div><b class="u-s37">Green (${fmtInt(bounds.lowerKcal)}–${fmtInt(bounds.upperKcal)} kcal)</b> — ${bounds.isAdultDeficit ? (bounds.belowMinSafeNote ? `lower bound dips below the ${fmtInt(tg.minSafe)} kcal floor (85% calendar tolerance); eating below the floor regularly is not recommended.` : 'healthy adult deficit range (at or above safety floor, 70% of target, and at most 600 kcal below target).') : 'right on target (85–105%).'}</div>
          <div><b class="u-s42">Blue (&lt;${fmtInt(bounds.lowerKcal)} kcal)</b> — significant under-eating or incomplete log (safety floor: ${fmtInt(tg.minSafe)} kcal).</div>
          <div><b class="u-s43">Red (&gt;${fmtInt(bounds.upperKcal)} kcal)</b> — above daily budget (&gt;105%).</div>
          <div><b class="u-s44">Gold Star ★</b> — depends <b>only</b> on protein: daily target (${tg.proteinG} g) met.</div>
        </div>
      `;
    }

    openModal(`
      <div class="modal-head"><div class="bold u-s32">${esc(title)}</div><button type="button" class="btn btn-icon" id="inf-x" aria-label="${esc(t.cancel)}">×</button></div>
      <div class="modal-body">${body}<button class="btn btn-ink u-s45" id="inf-ok">${esc(t.infoGotIt)}</button></div>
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
      const prevRow = A.photos[stage];
      A.photos[stage] = row;
      const savedOk = await A.storage.savePhoto(row, A.photos);
      if (savedOk === false) {
        if (prevRow) A.photos[stage] = prevRow; else delete A.photos[stage];
        throw new Error('Failed to persist photo to IndexedDB');
      }
      flashStatusSaved(true); A.renderAll();
      if (typeof cb === 'function') cb(row);
    } catch (err) {
      if (A.logWarn) A.logWarn('photoUpload', err);
      showToast(T().photoErr);
    }
  });

  function checkWeightMilestones(newWeight) {
    const startW = Number(A.state.profile.startWeight), targetW = Number(A.state.profile.targetWeight);
    if (!Number.isFinite(startW) || !Number.isFinite(targetW) || Math.abs(startW - targetW) < 0.2) return;
    const isGain = targetW > startW;
    const pct = isGain ? (newWeight - startW) / (targetW - startW) : (startW - newWeight) / (startW - targetW);
    const reached = isGain ? (newWeight >= targetW) : (newWeight <= targetW);
    if (reached) {
      if (!A.state.prompts.finalDismissed) {
        A.launchConfetti();
        if (!A.photos.final) openMilestoneModal('final', newWeight);
        else openAskCompareModal();
      }
      return;
    }
    if (pct >= 0.5 && !A.photos.mid && !A.state.prompts.midDismissed) openMilestoneModal('mid', newWeight);
  }

  function openMilestoneModal(stage, weightVal) {
    const t = T(), isStart = stage === 'start', isMid = stage === 'mid';
    const title = isStart ? t.photoPromptStartTitle : (isMid ? t.photoPromptMidTitle : t.photoPromptFinalTitle);
    const text = isStart ? t.photoPromptStartText : (isMid ? t.photoPromptMidText : t.photoPromptFinalText);
    openModal(`
      <div class="modal-head"><div class="bold u-s32">${esc(title)}</div><button type="button" class="btn btn-icon" id="ms-close-x" aria-label="${esc(t.cancel)}">×</button></div>
      <div class="modal-body u-s46">
        <div class="u-s47">${ICONS.camera(26)}</div>
        <p class="u-s48">${esc(text)}</p>
        <div class="u-s41">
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
      <div class="modal-head"><div class="bold u-s32">★ ${esc(t.photoAskCompareTitle)}</div><button type="button" class="btn btn-icon" id="ask-x" aria-label="${esc(t.cancel)}">×</button></div>
      <div class="modal-body u-s46">
        <p class="u-s49">${esc(t.photoAskCompareText)}</p>
        <div class="u-s41">
          <button class="btn btn-ink" id="ask-yes">${esc(t.yesShow)}</button>
          <button class="btn" id="ask-later">${esc(t.later)}</button>
        </div>
      </div>`, true);
    const dismissFinal = () => { A.state.prompts.finalDismissed = true; A.saveState(true); closeModal(); };
    document.getElementById('ask-x').onclick = dismissFinal;
    document.getElementById('ask-later').onclick = dismissFinal;
    document.getElementById('ask-yes').onclick = () => { A.state.prompts.finalDismissed = true; A.saveState(true); closeModal(); openComparisonModal(); };
  }

  function openComparisonModal(savedView = null) {
    const t = T(), st = A.calcJourneyStats(), tg = calcTargets(), sign = st.lost >= 0 ? '-' : '+';
    const bannerTxt = tg.isMinor
      ? (A.state.lang === 'ru' ? `Δ ${Math.abs(st.lost)} кг · ${st.days} дн.` : `Δ ${Math.abs(st.lost)} kg · ${st.days} days`)
      : (A.state.lang === 'ru' ? `${sign}${Math.abs(st.lost)} кг за ${st.days} дн.` : `${sign}${Math.abs(st.lost)} kg in ${st.days} days`);
    let viewMode = (savedView && savedView.viewMode) || 'collage';
    let leftKey = (savedView && savedView.leftKey) || 'start';
    let rightKey = (savedView && savedView.rightKey) || (A.photos.final ? 'final' : (A.photos.mid ? 'mid' : 'start'));
    let sliderPct = (savedView && savedView.sliderPct) || 50;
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
          <div class="photo-slots-3 u-s50">${stageCard('start', t.stageStart)}${stageCard('mid', t.stageMid)}${stageCard('final', t.stageFinal)}</div>
          <div class="grid-3 u-s50">
            <button type="button" class="btn btn-sm" data-upload-stage="start">${esc(t.stageStart)}</button>
            <button type="button" class="btn btn-sm" data-upload-stage="mid">${esc(t.stageMid)}</button>
            <button type="button" class="btn btn-sm" data-upload-stage="final">${esc(t.stageFinal)}</button>
          </div>
          ${(A.photos.start || A.photos.mid || A.photos.final) ? `
          <div class="grid-3 u-s36">
            ${['start', 'mid', 'final'].map(k => A.photos[k]
              ? `<button type="button" class="btn btn-sm btn-danger" data-del-photo="${k}">${esc(t.delete)}</button>`
              : `<span></span>`).join('')}
          </div>` : ''}`;
      } else {
        const pL = A.photos[leftKey], pR = A.photos[rightKey];
        bodyContent = `
          <div class="grid-2 u-s51">
            <div class="form-row u-s13"><label for="cmp-left-sel">${esc(t.leftPhoto)}</label><select class="select" id="cmp-left-sel">
              <option value="start" ${leftKey==='start'?'selected':''}>${esc(t.stageStart)}</option>
              <option value="mid" ${leftKey==='mid'?'selected':''}>${esc(t.stageMid)}</option>
              <option value="final" ${leftKey==='final'?'selected':''}>${esc(t.stageFinal)}</option>
            </select></div>
            <div class="form-row u-s13"><label for="cmp-right-sel">${esc(t.rightPhoto)}</label><select class="select" id="cmp-right-sel">
              <option value="start" ${rightKey==='start'?'selected':''}>${esc(t.stageStart)}</option>
              <option value="mid" ${rightKey==='mid'?'selected':''}>${esc(t.stageMid)}</option>
              <option value="final" ${rightKey==='final'?'selected':''}>${esc(t.stageFinal)}</option>
            </select></div>
          </div>
          ${(pL && pR && safeImageUrl(pL.dataUrl) && safeImageUrl(pR.dataUrl)) ? `
            <div class="compare-stage" id="cmp-stage">
              <img src="${esc(safeImageUrl(pR.dataUrl))}" alt="${esc(t.rightPhoto)}" />
              <div class="compare-overlay" id="cmp-overlay"><img src="${esc(safeImageUrl(pL.dataUrl))}" alt="${esc(t.leftPhoto)}" /></div>
              <div class="compare-divider" id="cmp-divider"><div class="compare-knob">◀ ▶</div></div>
            </div>
            <div class="row-between small u-s52"><span>${esc(pL.weight)} ${esc(t.kg)} (${esc(pL.date)})</span><span>${esc(pR.weight)} ${esc(t.kg)} (${esc(pR.date)})</span></div>
          ` : `<div class="sub-card muted u-s1">${esc(t.noPhoto)} — ${esc(t.addOrReplace)}</div>`}`;
      }
      openModal(`
        <div class="modal-head"><div class="bold u-s32">${esc(t.journeyBannerTitle)}</div><button type="button" class="btn btn-icon" id="cmp-close" aria-label="${esc(t.cancel)}">×</button></div>
        <div class="modal-body">
          <div class="sub-card u-s53">
            <div class="u-s54">${esc(bannerTxt)}</div>
            <div class="small muted u-s55">${esc(t.avgPathProtein)}: <b class="u-s39">${st.avgP} ${esc(t.g)}/${A.state.lang==='ru'?'день':'day'}</b></div>
          </div>
          <div class="grid-2">
            <button class="chip ${viewMode==='collage'?'active':''} u-s33" id="cmp-tab-collage">${esc(t.modeCollage)}</button>
            <button class="chip ${viewMode==='slider'?'active':''} u-s33" id="cmp-tab-slider">${esc(t.modeSlider)}</button>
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
          const curView = { viewMode, leftKey, rightKey, sliderPct };
          confirmModal(msg, () => {
            const prevPhoto = A.photos[slot];
            delete A.photos[slot];
            Promise.resolve(A.storage.deletePhoto ? A.storage.deletePhoto(slot, A.photos, true) : A.storage.writeNativePhotosNow(A.photos))
              .then(ok => {
                if (ok === false) {
                  if (prevPhoto) A.photos[slot] = prevPhoto;
                  openComparisonModal(curView);
                  showToast(t.photoErr);
                  return;
                }
                A.renderAll(); openComparisonModal(curView); showToast(t.deletedToast);
              })
              .catch(err => {
                if (prevPhoto) A.photos[slot] = prevPhoto;
                if (A.logWarn) A.logWarn('photoDelete', err);
                openComparisonModal(curView);
                showToast(t.photoErr);
              });
          }, t.delete, () => openComparisonModal(curView));
        };
      });
      const lSel = document.getElementById('cmp-left-sel'), rSel = document.getElementById('cmp-right-sel');
      if (lSel) lSel.onchange = () => { leftKey = lSel.value; renderInside(); };
      if (rSel) rSel.onchange = () => { rightKey = rSel.value; renderInside(); };
      const stageEl = document.getElementById('cmp-stage');
      if (stageEl) {
        const initOv = document.getElementById('cmp-overlay');
        const initDv = document.getElementById('cmp-divider');
        if (initOv) initOv.style.clipPath = `inset(0 ${100 - sliderPct}% 0 0)`;
        if (initDv) initDv.style.left = `${sliderPct}%`;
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

    return { showToast, hideToast, flashStatusSaved, openModal, closeModal, confirmModal, openInfoModal, triggerPhotoUpload, checkWeightMilestones, openMilestoneModal, openAskCompareModal, openComparisonModal };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
