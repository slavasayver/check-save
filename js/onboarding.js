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
      <div class="modal-head"><div class="bold u-s56">${esc(t.autoRecoverTitle)}</div><button type="button" class="btn btn-icon" id="rec-x" aria-label="${esc(t.cancel)}">×</button></div>
      <div class="modal-body u-s46">
        <div class="u-s57">${ICONS.shield(26)}</div>
        <p class="u-s48">${esc(t.autoRecoverText)}${(A.storage && typeof A.storage.getDiagnostics === 'function' && A.storage.getDiagnostics().photosLoaded === false) ? `<br/><span class="small txt-red">${esc(t.photosNotLoadedWarn)}</span>` : ''}</p>
        <div class="u-s41">
          <button class="btn btn-ink" id="rec-restore">${esc(t.restoreBtn)}</button>
          <button class="btn" id="rec-fresh">${esc(t.startFreshBtn)}</button>
        </div>
      </div>`, true, goFresh);
    document.getElementById('rec-x').onclick = () => { A.closeModal(); };
    document.getElementById('rec-fresh').onclick = () => { A.closeModal(); };
    const recBtn = document.getElementById('rec-restore');
    let restoring = false;
    recBtn.onclick = async () => {
      if (restoring) return;
      restoring = true;
      recBtn.disabled = true;
      const prevPhotos = A.photos;
      const diagPre = (A.storage && typeof A.storage.getDiagnostics === 'function') ? A.storage.getDiagnostics() : {};
      const hadLoadedPhotos = diagPre.photosLoaded !== false;
      try {
        const nextState = A.mergeState(backupObj.state);
        const nextPhotos = sanitizePhotos(backupObj.photos);
        let nativePhotoWarn = false;
        if (typeof A.storage.replacePhotosAtomic === 'function') {
          try {
            await A.storage.replacePhotosAtomic(nextPhotos, prevPhotos);
          } catch (phErr) {
            if (phErr && phErr.code === 'RESET_IN_PROGRESS') { A.closeModal(true); return; }
            if (phErr && phErr.code === 'NATIVE_PHOTOS_BACKUP_FAILED') nativePhotoWarn = true;
            else throw phErr;
          }
        } else {
          const cleared = await A.storage.idbClear('photos');
          if (cleared === false) throw new Error('idbClear photos failed');
          for (const p of Object.values(nextPhotos)) { const ok = await A.storage.idbPut('photos', p); if (ok === false) throw new Error('idbPut photos failed'); }
          if (typeof A.storage.writeNativePhotosNow === 'function') {
            const natRes = await A.storage.writeNativePhotosNow(nextPhotos);
            if (natRes && !natRes.ok && (!natRes.skipped || natRes.error === 'photos not loaded')) nativePhotoWarn = true;
          }
        }
        const sRes = A.storage.saveState(nextState, true);
        if (sRes && sRes.skippedReset) { A.closeModal(true); return; }
        const sIdb = await sRes.idbOkPromise;
        if (!sRes.lsOk && !sIdb) {
          if (hadLoadedPhotos && typeof A.storage.replacePhotosAtomic === 'function') {
            try { await A.storage.replacePhotosAtomic(prevPhotos, nextPhotos); } catch (rbErr) { if (A.logWarn) A.logWarn('recRollback', rbErr); }
          }
          throw new Error('recovery state save failed');
        }
        A.state = nextState;
        A.photos = nextPhotos;
        A.applyTheme(); A.flashStatusSaved(false); A.closeModal(true); A.renderAll();
        A.showToast((!sRes.lsOk || !sIdb || nativePhotoWarn) ? t.importPartialWarn : t.importOk, null, (!sRes.lsOk || !sIdb || nativePhotoWarn) ? 5000 : null);
      } catch (err) {
        if (err && err.code === 'RESET_IN_PROGRESS') { A.closeModal(true); return; }
        restoring = false;
        recBtn.disabled = false;
        if (A.logWarn) A.logWarn('recRestore', err);
        A.showToast(t.importErr);
      }
    };
  }

  function showOnboarding() {
    const overlay = document.getElementById('onboarding-overlay'), sheet = document.getElementById('onboarding-sheet');
    overlay.classList.remove('hidden');
    const shell = document.getElementById('app-shell');
    if (shell && shell.setAttribute) {
      shell.setAttribute('aria-hidden', 'true');
      if ('inert' in shell) shell.inert = true;
    }
    let step = 1, lastRenderedStep = 0; const draft = { ...A.state.profile }; let pTargetTouched = false; let defTouched = false; let pRateTouched = false; let obUnder18 = draft.age < ADULT_AGE;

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
          <div class="form-row"><label>${esc(t.langLabel)}</label><div class="grid-2"><button class="chip ${A.state.lang==='ru'?'active':''} u-s33" id="ob-ru">Русский</button><button class="chip ${A.state.lang==='en'?'active':''} u-s33" id="ob-en">English</button></div></div>
          <div class="form-row"><label>${esc(t.sex)}</label><div class="grid-2"><button class="chip ${draft.sex==='M'?'active':''} u-s33" id="ob-sex-m">${esc(t.male)}</button><button class="chip ${draft.sex==='F'?'active':''} u-s33" id="ob-sex-f">${esc(t.female)}</button></div></div>
          <div class="grid-2"><div class="form-row"><label for="ob-age">${esc(t.age)}</label><input type="number" inputmode="numeric" min="${MIN_AGE}" max="120" class="input" id="ob-age" value="${draft.age}" /></div><div class="form-row"><label for="ob-height">${esc(t.height)}</label><input type="number" class="input" inputmode="numeric" id="ob-height" value="${draft.height}" /></div></div>`;
      } else if (step === 2) {
        content = `
          <div class="grid-2"><div class="form-row"><label for="ob-cw">${esc(t.curWeightLabel)}</label><input type="text" inputmode="decimal" class="input" id="ob-cw" value="${draft.currentWeight}" /></div><div class="form-row"><label for="ob-tw">${esc(t.targetWeightLabel)}</label><input type="text" inputmode="decimal" class="input" id="ob-tw" value="${draft.targetWeight}" /></div></div>
          <div class="form-row"><label for="ob-pal">${esc(t.activityLabel)}</label><select class="select" id="ob-pal">${t.palOptions.map(o => `<option value="${o.v}" ${Number(draft.pal)===o.v?'selected':''}>${esc(o.t)}</option>`).join('')}${t.palOptions.some(o => Number(o.v) === Number(draft.pal)) ? '' : `<option value="${draft.pal}" selected>×${draft.pal}</option>`}</select><div class="small muted u-s58">${esc(t.activityHint)}</div></div>`;
      } else if (step === 3) {
        const defSelected = obUnder18 ? 0 : (draft.deficitPct != null ? Number(draft.deficitPct) : 20);
        content = `
          <div class="form-row"><label for="ob-def">${esc(t.deficitLabel)}</label><select class="select" id="ob-def" ${obUnder18 ? 'disabled' : ''}>${t.deficitOptions.map(o => `<option value="${o.v}" ${defSelected===o.v?'selected':''}>${esc(o.t)}</option>`).join('')}</select>${obUnder18 ? `<div class="small u-s59">${esc(t.minorLockHint)}</div>` : ''}</div>
          <div class="form-row">
            <div class="row-between u-s60">
              <span class="small muted semibold">${esc(t.proteinRateLabel)}</span>
              <span class="pill u-s61" id="ob-prate-lbl">${draft.proteinPerKg} ${t.g}/${t.kg}</span>
            </div>
            <input type="range" class="px-range" min="0.8" max="2.2" step="0.1" value="${draft.proteinPerKg}" id="ob-prate" aria-label="${esc(t.proteinRateLabel)}" />
            <div class="small muted u-s31">${esc(t.proteinPresetsHint)}</div>
          </div>
          <label class="toggle-row u-s62"><span class="small semibold u-s63">${esc(t.useTargetWeightProt)} <span class="muted">(${esc(t.bmiLabel)}: ${calc.bmi})</span></span><span class="toggle-switch"><input type="checkbox" id="ob-ptarget" ${draft.useTargetForProtein?'checked':''} /><span class="toggle-track"><span class="toggle-knob"></span></span></span></label>`;
      } else {
        content = `
          <div class="sub-card u-s29">
            <div class="bold u-s64">${esc(t.obPreviewTitle)}</div>
            <div class="row-between"><span>${A.state.lang === 'ru' ? 'Базовый обмен (BMR, Миффлин–Сан-Жеор):' : 'BMR (Mifflin–St Jeor):'}</span><b>${fmtInt(calc.bmr)} ${t.kcal}</b></div>
            <div class="row-between u-s31"><span>${A.state.lang === 'ru' ? 'Суточный расход (TDEE):' : 'TDEE:'}</span><b>${fmtInt(calc.tdee)} ${t.kcal}</b></div>
            <div class="row-between u-s65"><span>${esc(t.goal)}:</span><b class="u-s37">${fmtInt(calc.targetKcal)} ${t.kcal}</b></div>
            <div class="row-between u-s66">
              <span class="semibold u-s39">${esc(t.proteinPriority)}</span><b class="u-s67">${calc.proteinG} ${t.g}</b>
            </div>
            <div class="row-between small muted u-s68"><span>${esc(t.fats)}: <b class="u-s26">${calc.fatG} ${t.g}</b></span><span>${esc(t.carbs)}: <b class="u-s26">${calc.carbG} ${t.g}</b></span></div>
            ${calc.floorClamped ? `<div class="small u-s69">${esc(t.floorNote)}</div>` : ''}
            ${calc.belowBmrWarning ? `<div class="small u-s70">${esc(t.bmrWarn)}</div>` : ''}
          </div>`;
      }

      if (sheet.setAttribute) {
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-modal', 'true');
        sheet.setAttribute('aria-labelledby', 'ob-title');
      }
      sheet.innerHTML = `
        <div class="modal-head"><div class="bold u-s6" id="ob-title" tabindex="-1">${esc(t.obWelcome)}</div><span class="pill">${esc(t.obStep)} ${step}/4</span></div>
        <div class="modal-body">${content}<div class="u-s71">${step > 1 ? `<button class="btn" id="ob-back">${esc(t.obBack)}</button>` : ''}<button class="btn btn-ink u-s21" id="ob-next">${esc(step < 4 ? t.obNext : t.obFinish)}</button></div></div>`;

      if (step === 1) {
        const keep1 = () => {
          const aEl = document.getElementById('ob-age');
          const hEl = document.getElementById('ob-height');
          const rawA = aEl ? parseNum(aEl.value) : NaN;
          const rawH = hEl ? parseNum(hEl.value) : NaN;
          if (Number.isFinite(rawA) && rawA >= MIN_AGE && rawA <= 120) { draft.age = Math.floor(rawA); obUnder18 = draft.age < ADULT_AGE; if (obUnder18) draft.deficitPct = 0; }
          if (Number.isFinite(rawH) && rawH >= 120 && rawH <= 240) draft.height = Math.round(rawH);
        };
        document.getElementById('ob-ru').onclick = () => { keep1(); A.state.lang = 'ru'; renderStep(); };
        document.getElementById('ob-en').onclick = () => { keep1(); A.state.lang = 'en'; renderStep(); };
        document.getElementById('ob-sex-m').onclick = () => { keep1(); draft.sex = 'M'; renderStep(); };
        document.getElementById('ob-sex-f').onclick = () => { keep1(); draft.sex = 'F'; renderStep(); };
      }
      if (step === 3) document.getElementById('ob-prate').oninput = e => { pRateTouched = true; draft.proteinPerKg = Number(e.target.value); document.getElementById('ob-prate-lbl').textContent = `${e.target.value} ${t.g}/${t.kg}`; };
      if (step === 3) {
        const ptEl = document.getElementById('ob-ptarget');
        if (ptEl) ptEl.onchange = () => { pTargetTouched = true; };
        const defEl = document.getElementById('ob-def');
        if (defEl) defEl.onchange = () => { defTouched = true; };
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
          if (!pRateTouched) draft.proteinPerKg = draft.age >= 60 ? 1.2 : 1.8;
          if (!defTouched && !obUnder18) draft.deficitPct = (draft.targetWeight >= draft.currentWeight) ? 0 : 20;
        } else if (step === 3) {
          const defVal = parseNum(document.getElementById('ob-def').value);
          draft.deficitPct = obUnder18 ? 0 : (isNaN(defVal) ? 20 : defVal);
          draft.proteinPerKg = parseNum(document.getElementById('ob-prate').value) || 1.8;
          draft.useTargetForProtein = document.getElementById('ob-ptarget').checked;
        }
      };
      if (step !== lastRenderedStep) { lastRenderedStep = step; const obTitle = document.getElementById('ob-title'); if (obTitle && typeof obTitle.focus === 'function') { try { obTitle.focus({ preventScroll: true }); } catch { obTitle.focus(); } } }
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
          overlay.onkeydown = null;
          if (shell) {
            if (shell.removeAttribute) shell.removeAttribute('aria-hidden');
            if ('inert' in shell) shell.inert = false;
          }
          A.saveState(); A.renderAll();
          const ht = document.getElementById('hdr-title'); if (ht && typeof ht.focus === 'function') { ht.setAttribute('tabindex', '-1'); try { ht.focus({ preventScroll: true }); } catch { ht.focus(); } }
        }
      };
    };
    overlay.onkeydown = e => {
      if (e.key !== 'Tab' || overlay.classList.contains('hidden')) return;
      if (typeof sheet.querySelectorAll !== 'function') return;
      const focusables = [...sheet.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
        .filter(el => !el.classList || !el.classList.contains('hidden'));
      if (!focusables.length) return;
      const first = focusables[0], last = focusables[focusables.length - 1];
      const inSheet = sheet.contains && sheet.contains(document.activeElement);
      if (!inSheet) { e.preventDefault(); first.focus(); return; }
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    renderStep();
  }

    return { openRecoveryModal, showOnboarding };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
