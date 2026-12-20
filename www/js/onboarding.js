// Check Save — UI Module: onboarding
(function (root) {
  'use strict';
  root.CheckSaveModules = root.CheckSaveModules || {};
  root.CheckSaveModules.onboarding = function (A) {
    const { T, ICONS, Core, esc, parseNum, clamp, round2, todayISO, fmtInt, calcTargets, sanitizePhotos, MIN_AGE, ADULT_AGE } = A;

  function openRecoveryModal(backupObj) {
    const t = T();
    const goFresh = () => { A.closeModal(); showOnboarding(); };
    A.openModal(`
      <div class="modal-head"><div class="bold" style="font-size:16px;color:var(--green);">${esc(t.autoRecoverTitle)}</div><button type="button" class="btn btn-icon" id="rec-x" aria-label="${esc(t.cancel)}">×</button></div>
      <div class="modal-body" style="text-align:center;">
        <div style="width:54px;height:54px;border-radius:16px;background:var(--green-soft);color:var(--green);margin:4px auto 14px;display:flex;align-items:center;justify-content:center;">${ICONS.shield(26)}</div>
        <p style="margin:0 0 18px;color:var(--muted);">${esc(t.autoRecoverText)}</p>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <button class="btn btn-ink" id="rec-restore">${esc(t.restoreBtn)}</button>
          <button class="btn" id="rec-fresh">${esc(t.startFreshBtn)}</button>
        </div>
      </div>`, true, goFresh);
    document.getElementById('rec-x').onclick = () => { A.closeModal(); };
    document.getElementById('rec-fresh').onclick = () => { A.closeModal(); };
    document.getElementById('rec-restore').onclick = async () => {
      try {
        A.state = A.mergeState(backupObj.state);
        A.photos = sanitizePhotos(backupObj.photos);
        await A.storage.idbClear('photos');
        const recPhotos = Object.values(A.photos);
        for (const p of recPhotos) { await A.storage.idbPut('photos', p); }
        await A.storage.writeNativePhotosNow(A.photos);
        A.applyTheme(); A.saveState(true, true); A.closeModal(true); A.renderAll(); A.showToast(t.importOk);
      } catch (err) {
        if (A.logWarn) A.logWarn('recRestore', err);
        A.showToast(t.importErr);
      }
    };
  }

  function showOnboarding() {
    const overlay = document.getElementById('onboarding-overlay'), sheet = document.getElementById('onboarding-sheet');
    overlay.classList.remove('hidden');
    let step = 1; const draft = { ...A.state.profile }; let pTargetTouched = false; let obUnder18 = draft.age < ADULT_AGE;

    const readStep1Age = () => {
      const raw = parseNum(document.getElementById('ob-age').value);
      // Fail-closed: empty, 0, negative or <18 stays locked to MIN_AGE=16
      const floored = (Number.isFinite(raw) && raw > 0) ? Math.floor(raw) : MIN_AGE;
      const rawH = parseNum(document.getElementById('ob-height').value);
      draft.height = Math.round(clamp(Number.isFinite(rawH) && rawH > 0 ? rawH : 175, 120, 240));
      draft.age = clamp(floored, MIN_AGE, 120);
      obUnder18 = draft.age < ADULT_AGE;
      if (obUnder18) draft.deficitPct = 0;
    };

    const renderStep = () => {
      const t = T(), calc = calcTargets(draft);
      let content = '';
      if (step === 1) {
        content = `
          <div class="form-row"><label>${esc(t.langLabel)}</label><div class="grid-2"><button class="chip ${A.state.lang==='ru'?'active':''}" id="ob-ru" style="justify-content:center;">Русский</button><button class="chip ${A.state.lang==='en'?'active':''}" id="ob-en" style="justify-content:center;">English</button></div></div>
          <div class="form-row"><label>${esc(t.sex)}</label><div class="grid-2"><button class="chip ${draft.sex==='M'?'active':''}" id="ob-sex-m" style="justify-content:center;">${esc(t.male)}</button><button class="chip ${draft.sex==='F'?'active':''}" id="ob-sex-f" style="justify-content:center;">${esc(t.female)}</button></div></div>
          <div class="grid-2"><div class="form-row"><label>${esc(t.age)}</label><input type="number" inputmode="numeric" min="${MIN_AGE}" max="120" class="input" id="ob-age" value="${draft.age}" /></div><div class="form-row"><label>${esc(t.height)}</label><input type="number" class="input" id="ob-height" value="${draft.height}" /></div></div>`;
      } else if (step === 2) {
        content = `
          <div class="grid-2"><div class="form-row"><label>${esc(t.curWeightLabel)}</label><input type="number" step="0.1" class="input" id="ob-cw" value="${draft.currentWeight}" /></div><div class="form-row"><label>${esc(t.targetWeightLabel)}</label><input type="number" step="0.1" class="input" id="ob-tw" value="${draft.targetWeight}" /></div></div>
          <div class="form-row"><label>${esc(t.activityLabel)}</label><select class="select" id="ob-pal">${t.palOptions.map(o => `<option value="${o.v}" ${Number(draft.pal)===o.v?'selected':''}>${esc(o.t)}</option>`).join('')}</select><div class="small muted" style="margin-top:5px;">${esc(t.activityHint)}</div></div>`;
      } else if (step === 3) {
        const defSelected = obUnder18 ? 0 : (draft.deficitPct != null ? Number(draft.deficitPct) : 20);
        content = `
          <div class="form-row"><label>${esc(t.deficitLabel)}</label><select class="select" id="ob-def" ${obUnder18 ? 'disabled' : ''}>${t.deficitOptions.map(o => `<option value="${o.v}" ${defSelected===o.v?'selected':''}>${esc(o.t)}</option>`).join('')}</select>${obUnder18 ? `<div class="small" style="margin-top:4px;color:var(--carb);">${esc(t.minorLockHint)}</div>` : ''}</div>
          <div class="form-row">
            <div class="row-between" style="margin-bottom:4px;">
              <span class="small muted semibold">${esc(t.proteinRateLabel)}</span>
              <span class="pill" style="background:var(--protein-soft);color:var(--protein);font-weight:700;" id="ob-prate-lbl">${draft.proteinPerKg} ${t.g}/${t.kg}</span>
            </div>
            <input type="range" class="px-range" min="1.6" max="2.2" step="0.1" value="${draft.proteinPerKg}" id="ob-prate" aria-label="${esc(t.proteinRateLabel)}" />
          </div>
          <label class="toggle-row" style="margin-bottom:0;"><span class="small semibold" style="line-height:1.3;">${esc(t.useTargetWeightProt)} <span class="muted">(${esc(t.bmiLabel)}: ${calc.bmi})</span></span><span class="toggle-switch"><input type="checkbox" id="ob-ptarget" ${draft.useTargetForProtein?'checked':''} /><span class="toggle-track"><span class="toggle-knob"></span></span></span></label>`;
      } else {
        content = `
          <div class="sub-card" style="margin-bottom:10px;">
            <div class="bold" style="margin-bottom:10px;color:var(--green);font-size:15px;">${esc(t.obPreviewTitle)}</div>
            <div class="row-between"><span>BMR (Mifflin–St Jeor):</span><b>${fmtInt(calc.bmr)} ${t.kcal}</b></div>
            <div class="row-between" style="margin-top:4px;"><span>TDEE:</span><b>${fmtInt(calc.tdee)} ${t.kcal}</b></div>
            <div class="row-between" style="margin-top:10px;font-size:18px;"><span>${esc(t.goal)}:</span><b style="color:var(--green);">${fmtInt(calc.targetKcal)} ${t.kcal}</b></div>
            <div class="row-between" style="margin-top:8px;padding:9px 12px;border-radius:12px;background:var(--protein-soft);">
              <span class="semibold" style="color:var(--protein);">${esc(t.proteinPriority)}</span><b style="font-size:16px;color:var(--protein);">${calc.proteinG} ${t.g}</b>
            </div>
            <div class="row-between small muted" style="margin-top:10px;"><span>${esc(t.fats)}: <b style="color:var(--text);">${calc.fatG} ${t.g}</b></span><span>${esc(t.carbs)}: <b style="color:var(--text);">${calc.carbG} ${t.g}</b></span></div>
            ${calc.floorClamped ? `<div class="small" style="color:var(--carb);margin-top:8px;">${esc(t.floorNote)}</div>` : ''}
            ${calc.belowBmrWarning ? `<div class="small" style="color:var(--red);margin-top:8px;">${esc(t.bmrWarn)}</div>` : ''}
          </div>`;
      }

      if (sheet.setAttribute) {
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-modal', 'true');
        sheet.setAttribute('aria-labelledby', 'ob-title');
      }
      sheet.innerHTML = `
        <div class="modal-head"><div class="bold" id="ob-title" style="font-size:17px;">${esc(t.obWelcome)}</div><span class="pill">${esc(t.obStep)} ${step}/4</span></div>
        <div class="modal-body">${content}<div style="display:flex;gap:10px;margin-top:18px;">${step > 1 ? `<button class="btn" id="ob-back">${esc(t.obBack)}</button>` : ''}<button class="btn btn-ink" id="ob-next" style="flex:1;">${esc(step < 4 ? t.obNext : t.obFinish)}</button></div></div>`;

      if (step === 1) {
        const keep1 = () => { readStep1Age(); };
        document.getElementById('ob-ru').onclick = () => { keep1(); A.state.lang = 'ru'; renderStep(); };
        document.getElementById('ob-en').onclick = () => { keep1(); A.state.lang = 'en'; renderStep(); };
        document.getElementById('ob-sex-m').onclick = () => { keep1(); draft.sex = 'M'; renderStep(); };
        document.getElementById('ob-sex-f').onclick = () => { keep1(); draft.sex = 'F'; renderStep(); };
      }
      if (step === 3) document.getElementById('ob-prate').oninput = e => { draft.proteinPerKg = Number(e.target.value); document.getElementById('ob-prate-lbl').textContent = `${e.target.value} ${t.g}/${t.kg}`; };
      if (step === 3) {
        const ptEl = document.getElementById('ob-ptarget');
        if (ptEl) ptEl.onchange = () => { pTargetTouched = true; };
      }
      const saveStepInputs = () => {
        if (step === 1) { readStep1Age(); }
        else if (step === 2) {
          const cw = parseNum(document.getElementById('ob-cw').value);
          const tw = parseNum(document.getElementById('ob-tw').value);
          const pal = parseNum(document.getElementById('ob-pal').value);
          draft.currentWeight = round2(clamp(Number.isFinite(cw) && cw > 0 ? cw : 80, 25, 350));
          draft.startWeight = draft.currentWeight;
          draft.targetWeight = round2(clamp(Number.isFinite(tw) && tw > 0 ? tw : 70, 25, 350));
          draft.pal = clamp(Number.isFinite(pal) && pal > 0 ? pal : 1.55, 1.1, 2.5);
          if (!pTargetTouched) draft.useTargetForProtein = (draft.currentWeight / Math.pow(draft.height / 100, 2)) >= 30;
        } else if (step === 3) {
          const defVal = parseNum(document.getElementById('ob-def').value);
          draft.deficitPct = obUnder18 ? 0 : (isNaN(defVal) ? 20 : defVal);
          draft.proteinPerKg = parseNum(document.getElementById('ob-prate').value) || 1.8;
          draft.useTargetForProtein = document.getElementById('ob-ptarget').checked;
        }
      };
      const backBtn = document.getElementById('ob-back');
      if (backBtn) backBtn.onclick = () => { saveStepInputs(); step--; renderStep(); };
      document.getElementById('ob-next').onclick = () => {
        saveStepInputs();
        if (step === 1 && obUnder18) A.showToast(t.ageMinErr, null, 3800);
        if (step < 4) { step++; renderStep(); }
        else {
          const cleanProf = Core.sanitizeProfile({ ...draft, startDate: todayISO() }, A.state.profile);
          A.state.profile = cleanProf;
          A.state.weights[todayISO()] = cleanProf.currentWeight;
          A.state.onboarded = true; overlay.classList.add('hidden');
          A.saveState(); A.renderAll();
          if (!A.photos.start && !A.state.prompts.startDismissed) A.openMilestoneModal('start', draft.startWeight);
        }
      };
    };
    renderStep();
  }

    return { openRecoveryModal, showOnboarding };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
