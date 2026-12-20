// Check Save — UI Module: views
(function (root) {
  'use strict';
  root.CheckSaveModules = root.CheckSaveModules || {};
  root.CheckSaveModules.views = function (A) {
    const { T, ICONS, Core, esc, safeImageUrl, round1, round2, fmtW, fmtInt, pad2, todayISO, dateISOToUTC, parseNum, clamp, isValidTime, isValidWeight, sanitizePhotos, calcTargets, MAX_BACKUP_BYTES, MIN_AGE, ADULT_AGE, nowTimeStr, uid } = A;

  function getWeightSeries(scale) { return Core.computeWeightSeries(A.state.weights, scale); }

  const isValidW = isValidWeight;
  function getLatestWeight() { const keys = Object.keys(A.state.weights).filter(k => isValidW(A.state.weights[k])).sort(); return keys.length ? A.state.weights[keys[keys.length - 1]] : null; }
  function getYesterdayWeight(dateStr) { const keys = Object.keys(A.state.weights).filter(k => k < dateStr && isValidW(A.state.weights[k])).sort(); return keys.length ? A.state.weights[keys[keys.length - 1]] : null; }

  function prevDayISO(dateStr) {
    const d = new Date(dateISOToUTC(dateStr) - 86400000);
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  }

  function renderMealBlock(dateStr, mealKey, dayData) {
    const t = T();
    const isSnacks = mealKey === 'snacks';
    const items = dayData.items.filter(x => x.meal === mealKey);
    if (isSnacks && items.length > 1) {
      items.sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')));
    }
    const subKcal = items.reduce((s, it) => s + A.calcEntryMacros(it).kcal, 0);
    const mTime = (dayData.mealTimes && dayData.mealTimes[mealKey]) || nowTimeStr();
    const yItems = items.length === 0 ? A.getDayData(prevDayISO(dateStr)).items.filter(x => x.meal === mealKey) : [];
    const snacksCountLbl = A.state.lang === 'ru'
      ? `${items.length} ${items.length === 1 ? 'перекус' : (items.length < 5 ? 'перекуса' : 'перекусов')}`
      : `${items.length} ${items.length === 1 ? 'snack' : 'snacks'}`;
    const metaRight = subKcal > 0
      ? `<span class="small muted" style="white-space:nowrap;">${isSnacks ? `${esc(snacksCountLbl)} · ` : ''}${fmtInt(subKcal)} ${t.kcal}</span>`
      : (yItems.length > 0
          ? `<button type="button" class="meal-copy-btn" data-copy-prev="${mealKey}">↺ ${esc(t.copyYesterday)} (${yItems.length})</button>`
          : `<span class="small muted" style="white-space:nowrap;">${esc(t.emptyMeal)}</span>`);
    return `
      <div class="card meal-card">
        <div class="meal-head">
          <div style="display:flex;align-items:center;gap:11px;min-width:0;flex:1;">
            <div class="meal-icon-pill">${ICONS.meal[mealKey](17)}</div>
            <div style="min-width:0;flex:1;">
              <div class="bold" style="font-size:15.5px;line-height:1.2;">${esc(t.meals[mealKey])}</div>
              <div class="meal-meta-row">
                ${isSnacks ? '' : `<input type="time" class="meal-time-pill" data-meal-time="${mealKey}" value="${esc(mTime)}" />`}
                ${metaRight}
              </div>
            </div>
          </div>
          <button type="button" class="meal-add-btn" data-add-meal="${mealKey}" title="${esc(t.add)}" aria-label="${esc(t.add)} ${esc(t.meals[mealKey])}">+</button>
        </div>
        ${items.length ? `<div class="food-list">${items.map(it => {
          const m = A.calcEntryMacros(it);
          const timeBadge = (isSnacks && it.time) ? `<span class="snack-time-badge">${esc(it.time)}</span> · ` : '';
          return `
            <div class="food-row" role="button" tabindex="0" data-edit-uid="${esc(it.uid)}">
              <div style="min-width:0;flex:1;">
                <div class="semibold" style="font-size:14px;line-height:1.3;word-break:break-word;">${esc(A.foodName(it))}</div>
                <div class="small muted" style="margin-top:2px;">${timeBadge}${it.grams} ${t.g}${A.entryPortionText(it) ? ` · ${esc(A.entryPortionText(it))}` : ''}</div>
              </div>
              <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                <span class="pill" style="background:var(--protein-soft);color:var(--protein);">${t.pShort} ${m.p}${t.g}</span>
                <span class="bold" style="font-size:14px;min-width:38px;text-align:right;">${fmtInt(m.kcal)}</span>
                <button type="button" class="food-del-btn" data-del-uid="${esc(it.uid)}" title="${esc(t.delete)}" aria-label="${esc(t.delete)}">×</button>
              </div>
            </div>`;
        }).join('')}</div>` : ''}
      </div>`;
  }

  function bindMealHandlers(container, dateStr, onChanged) {
    container.querySelectorAll('[data-meal-time]').forEach(inp => { inp.onchange = () => { if (isValidTime(inp.value)) { A.ensureDay(dateStr).mealTimes[inp.getAttribute('data-meal-time')] = inp.value; A.saveState(); } }; });
    container.querySelectorAll('[data-add-meal]').forEach(btn => { btn.onclick = () => A.openFoodPicker(dateStr, btn.getAttribute('data-add-meal'), onChanged); });
    container.querySelectorAll('[data-copy-prev]').forEach(btn => {
      btn.onclick = () => {
        const mk = btn.getAttribute('data-copy-prev');
        const yItems = A.getDayData(prevDayISO(dateStr)).items.filter(x => x.meal === mk);
        if (!yItems.length) return;
        const day = A.ensureDay(dateStr);
        A.stampDayTargets(day);
        const addedUids = [];
        yItems.forEach(it => {
          const nu = uid();
          addedUids.push(nu);
          day.items.push({ ...it, uid: nu });
        });
        A.saveState(true);
        if (onChanged) onChanged();
        A.showToast(`${T().copiedMealToast} (${addedUids.length})`, () => {
          const d = A.ensureDay(dateStr);
          d.items = d.items.filter(x => !addedUids.includes(x.uid));
          A.saveState(true);
          if (onChanged) onChanged();
        });
      };
    });
    container.querySelectorAll('[data-del-uid]').forEach(btn => {
      btn.onclick = e => { e.stopPropagation(); A.deleteFoodWithUndo(dateStr, btn.getAttribute('data-del-uid'), onChanged); };
    });
    container.querySelectorAll('[data-edit-uid]').forEach(row => {
      const edit = () => {
        const entry = A.getDayData(dateStr).items.find(x => x.uid === row.getAttribute('data-edit-uid')); if (!entry) return;
        const dbFood = A.getAllFoods().find(f => f.id === entry.foodId);
        const food = dbFood || { id: entry.foodId, mode: 'exact', ru: entry.ru, en: entry.en, kcal: entry.kcal100, p: entry.p100, f: entry.f100, c: entry.c100 };
        A.openAddFoodDetail(dateStr, entry.meal, food, onDoneSafe(onChanged), entry);
      };
      row.onclick = edit;
      row.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); edit(); } };
    });
  }
  const onDoneSafe = fn => () => { if (typeof fn === 'function') fn(); };

  function animateRings() {
    requestAnimationFrame(() => {
      document.querySelectorAll('.ring-fg[data-offset]').forEach(el => { el.style.strokeDashoffset = el.getAttribute('data-offset'); });
    });
  }

  function miniRingHtml(val, max, color, skipAnim) {
    const r = 14.5, c = 2 * Math.PI * r, pct = Math.min(1, val / Math.max(1, max)), off = c * (1 - pct);
    return `
      <div class="mini-ring-wrap">
        <svg class="ring-svg" viewBox="0 0 38 38">
          <circle class="ring-bg" cx="19" cy="19" r="${r}" stroke-width="4" />
          <circle class="ring-fg" cx="19" cy="19" r="${r}" stroke-width="4" stroke="${color}"
            stroke-dasharray="${c.toFixed(1)}"
            stroke-dashoffset="${skipAnim ? off.toFixed(1) : c.toFixed(1)}"
            data-offset="${off.toFixed(1)}" />
        </svg>
        <div class="ring-center" style="font-size:9.5px;font-weight:700;color:var(--muted);">${Math.min(999, Math.round((val/Math.max(1,max))*100))}%</div>
      </div>`;
  }

  function renderToday(skipAnim = false) {
    const t = T(), today = todayISO(), targets = calcTargets(), sum = A.sumDayMacros(today), dayData = A.getDayData(today);
    const todayW = A.state.weights[today], latestW = getLatestWeight();
    const inputW = todayW != null ? todayW : (latestW != null ? latestW : A.state.profile.currentWeight);
    const prevW = getYesterdayWeight(today), startW = A.state.profile.startWeight;
    const diffYest = (todayW != null && prevW != null) ? round1(todayW - prevW) : null;
    const diffStart = (todayW != null && startW != null) ? round1(todayW - startW) : null;
    const deltaText = [
      diffYest !== null ? `${diffYest > 0 ? '+' : ''}${diffYest} ${t.yesterdayDiff}` : '',
      diffStart !== null ? `${diffStart > 0 ? '+' : ''}${diffStart} ${t.startDiff}` : ''
    ].filter(Boolean).join(' · ') || today;

    const kcalPct = Math.min(1, sum.kcal / Math.max(1, targets.targetKcal));
    const kcalOver = sum.kcal > targets.targetKcal, kcalDiff = Math.abs(targets.targetKcal - sum.kcal);
    const pDone = Math.round(sum.p) >= Math.round(targets.proteinG);

    const rBig = 38, cBig = 2 * Math.PI * rBig, offBig = cBig * (1 - kcalPct);
    const container = document.getElementById('tab-today');
    container.className = skipAnim ? '' : 'view-fade';
    container.innerHTML = `
      <div class="card">
        <div class="hero-top">
          <div style="min-width:0;flex:1;">
            <div style="display:flex;align-items:center;gap:6px;">
              <span class="small muted semibold">${esc(kcalOver ? t.overToday : t.remainingToday)}</span>
              <button type="button" class="info-btn" data-info="kcal" title="${esc(t.infoKcalTitle)}" aria-label="${esc(t.infoKcalTitle)}">i</button>
            </div>
            <div class="hero-num-row">
              <span class="hero-num" style="color:${kcalOver ? 'var(--red)' : 'var(--text)'};">${fmtInt(kcalDiff)}</span>
              <span class="small muted semibold" style="margin-left:5px;">&nbsp;${t.kcal}</span>
            </div>
            <div class="small muted">${esc(t.eaten)} <b style="color:var(--text);">${fmtInt(sum.kcal)}</b> · ${esc(t.goal)} <b>${fmtInt(targets.targetKcal)}</b></div>
          </div>
          <div class="ring-wrap">
            <svg class="ring-svg" viewBox="0 0 96 96">
              <circle class="ring-bg" cx="48" cy="48" r="${rBig}" stroke-width="8.5" />
              <circle class="ring-fg" cx="48" cy="48" r="${rBig}" stroke-width="8.5"
                stroke="${kcalOver ? 'var(--red)' : 'var(--green)'}"
                stroke-dasharray="${cBig.toFixed(1)}"
                stroke-dashoffset="${skipAnim ? offBig.toFixed(1) : cBig.toFixed(1)}"
                data-offset="${offBig.toFixed(1)}" />
            </svg>
            <div class="ring-center">
              <span class="bold" style="font-size:16px;">${Math.round((sum.kcal/Math.max(1,targets.targetKcal))*100)}%</span>
            </div>
          </div>
        </div>
      </div>

      <div class="macro-grid-3">
        <div class="macro-bento prot-card">
          <div class="row-between" style="gap:4px;">
            <span class="small bold" style="color:var(--protein);">${esc(t.proteinPriority)}</span>
            <button type="button" class="info-btn" data-info="protein" title="${esc(t.infoProtTitle)}" aria-label="${esc(t.infoProtTitle)}">i</button>
          </div>
          <div class="mini-ring-row">
            <div>
              <div class="macro-bento-val">${sum.p}${t.g}</div>
              <div class="macro-bento-sub">${pDone ? `<span style="color:var(--protein);font-weight:700;">${esc(t.proteinGoalMet)}</span>` : `/ ${targets.proteinG}${t.g}`}</div>
            </div>
            ${miniRingHtml(sum.p, targets.proteinG, 'var(--protein)', skipAnim)}
          </div>
        </div>

        <div class="macro-bento">
          <div class="small muted semibold">${esc(t.fats)}</div>
          <div class="mini-ring-row">
            <div>
              <div class="macro-bento-val">${sum.f}${t.g}</div>
              <div class="macro-bento-sub">/ ${targets.fatG}${t.g}</div>
            </div>
            ${miniRingHtml(sum.f, targets.fatG, 'var(--fat)', skipAnim)}
          </div>
        </div>

        <div class="macro-bento">
          <div class="small muted semibold">${esc(t.carbs)}</div>
          <div class="mini-ring-row">
            <div>
              <div class="macro-bento-val">${round1(sum.c)}${t.g}</div>
              <div class="macro-bento-sub">/ ${targets.carbG}${t.g}</div>
            </div>
            ${miniRingHtml(sum.c, targets.carbG, 'var(--carb)', skipAnim)}
          </div>
        </div>
      </div>

      <div class="card weigh-card">
        <div class="weigh-left">
          <div style="display:flex;align-items:center;gap:6px;">
            <span class="muted" style="display:inline-flex;margin-right:2px;">${ICONS.scale(16)}</span>
            <span class="semibold" style="font-size:14.5px;">${esc(t.morningWeight)}</span>
          </div>
          <div class="weigh-deltas">${esc(deltaText)}</div>
        </div>
        <div class="weigh-controls">
          <div class="weigh-stepper">
            <button type="button" class="weigh-step-btn" id="w-minus" aria-label="−0.1 ${esc(t.kg)}">−</button>
            <input type="number" step="0.01" inputmode="decimal" class="weigh-inp" id="w-input" value="${fmtW(inputW)}" aria-label="${esc(t.morningWeight)}" />
            <button type="button" class="weigh-step-btn" id="w-plus" aria-label="+0.1 ${esc(t.kg)}">+</button>
          </div>
          <button class="btn btn-sm btn-ink" id="w-save" style="min-height:36px;padding:0 13px;">${esc(t.save)}</button>
        </div>
      </div>

      ${['breakfast', 'lunch', 'snacks', 'dinner'].map(m => renderMealBlock(today, m, dayData)).join('')}
    `;

    container.querySelectorAll('[data-info]').forEach(b => { b.onclick = () => A.openInfoModal(b.getAttribute('data-info')); });
    const wInp = document.getElementById('w-input');
    document.getElementById('w-minus').onclick = () => { const cur = parseNum(wInp.value); wInp.value = fmtW(clamp(round2((Number.isFinite(cur) ? cur : inputW) - 0.1), 25, 350)); };
    document.getElementById('w-plus').onclick = () => { const cur = parseNum(wInp.value); wInp.value = fmtW(clamp(round2((Number.isFinite(cur) ? cur : inputW) + 0.1), 25, 350)); };
    document.getElementById('w-save').onclick = () => {
      const val = round2(parseNum(wInp.value));
      if (!val || isNaN(val) || val < 25 || val > 350) { A.showToast(t.weightRangeErr); return; }
      A.state.weights[today] = val; A.state.profile.currentWeight = val;
      A.saveState(); renderToday(true); A.checkWeightMilestones(val);
    };
    bindMealHandlers(container, today, () => renderToday(true));
    if (!skipAnim) animateRings();
  }

  function calcStreak(targets) {
    let streak = 0; const d = new Date();
    for (let i = 0; i < 365; i++) {
      const iso = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
      if (A.getDayStatus(iso, targets).status !== 'empty') streak++; else if (i > 0) break;
      d.setDate(d.getDate() - 1);
    }
    return streak;
  }

  function openDayCardModal(dateStr) {
    const t = T(), targets = calcTargets(), st = A.getDayStatus(dateStr, targets), dayData = A.getDayData(dateStr);
    const wVal = A.state.weights[dateStr] != null ? A.state.weights[dateStr] : '';
    A.openModal(`
      <div class="modal-head"><div class="bold" style="font-size:16px;">${esc(t.dayCardTitle)} ${dateStr}</div><button type="button" class="btn btn-icon" id="dc-close" aria-label="${esc(t.cancel)}">×</button></div>
      <div class="modal-body">
        <div class="sub-card" style="margin-bottom:14px;">
          <div class="row-between" style="margin-bottom:8px;">
            <span class="semibold">${esc(t.morningWeight)}</span>
            ${st.star ? `<span class="pill" style="background:var(--protein-soft);color:var(--protein);">${esc(t.proteinGoalMet)}</span>` : ''}
          </div>
          <div style="display:flex;gap:8px;">
            <input type="number" step="0.01" inputmode="decimal" class="input" id="dc-w-inp" value="${wVal}" placeholder="${esc(t.noWeightYet)}" />
            <button class="btn btn-ink" id="dc-w-save">${esc(t.saveFull)}</button>
          </div>
          <div class="row-between small muted" style="margin-top:10px;">
            <span>${esc(t.calories)}: <b style="color:var(--text);">${fmtInt(st.sum.kcal)}</b> / ${fmtInt(st.targets.targetKcal)}</span>
            <span>${t.pShort}: <b style="color:var(--protein);">${st.sum.p}</b>/${st.targets.proteinG} · ${t.fShort}:${st.sum.f} ${t.cShort}:${st.sum.c}</span>
          </div>
        </div>
        <div id="dc-meals">${['breakfast', 'lunch', 'snacks', 'dinner'].map(m => renderMealBlock(dateStr, m, dayData)).join('')}</div>
      </div>`, false, () => renderCalendar());

    document.getElementById('dc-close').onclick = () => { A.closeModal(); };
    document.getElementById('dc-w-save').onclick = () => {
      const val = round2(parseNum(document.getElementById('dc-w-inp').value));
      if (isNaN(val) || val < 25 || val > 350) { A.showToast(t.weightRangeErr); return; }
      A.state.weights[dateStr] = val; const latest = getLatestWeight(); if (latest) A.state.profile.currentWeight = latest;
      A.saveState(); renderCalendar(); openDayCardModal(dateStr);
    };
    bindMealHandlers(document.getElementById('dc-meals'), dateStr, () => { renderCalendar(); openDayCardModal(dateStr); });
  }

  function renderCalendar() {
    const t = T(), targets = calcTargets();
    const [yStr, mStr] = (A.state.calMonth || todayISO().slice(0, 7)).split('-');
    const year = Number(yStr), month = Number(mStr) - 1;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstDow = (new Date(year, month, 1).getDay() + 6) % 7;
    let greenCnt = 0, blueCnt = 0, redCnt = 0, starCnt = 0;
    const cells = [];
    for (let i = 0; i < firstDow; i++) cells.push('<div class="cal-cell empty"></div>');
    const today = todayISO();
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${pad2(month + 1)}-${pad2(d)}`, info = A.getDayStatus(iso, targets);
      if (info.status === 'green') greenCnt++; if (info.status === 'blue') blueCnt++; if (info.status === 'red') redCnt++; if (info.star) starCnt++;
      cells.push(`
        <div class="cal-cell ${info.status !== 'empty' ? `status-${info.status}` : ''} ${iso === today ? 'today' : ''}" role="button" tabindex="0" data-cal-day="${iso}" aria-label="${esc(iso)}">
          <span class="semibold" style="font-size:13.5px;">${d}</span>
          ${info.star ? `<span class="cal-star">★</span>` : ''}
          ${A.state.weights[iso] != null ? `<span class="cal-wt-dot"></span>` : ''}
        </div>`);
    }
    const streak = calcStreak(targets);
    const el = document.getElementById('tab-calendar');
    el.className = 'view-fade';
    el.innerHTML = `
      <div class="card">
        <div class="row-between" style="margin-bottom:14px;">
          <button type="button" class="btn btn-icon" id="cal-prev" aria-label="${esc(t.obBack)}">←</button>
          <div style="display:flex;align-items:center;gap:6px;">
            <span class="bold" style="font-size:17px;">${esc(t.months[month])} ${year}</span>
            <button type="button" class="info-btn" data-info="calendar" title="${esc(t.infoCalTitle)}" aria-label="${esc(t.infoCalTitle)}">i</button>
          </div>
          <button type="button" class="btn btn-icon" id="cal-next" aria-label="${esc(t.obNext)}">→</button>
        </div>
        <div class="grid-3" style="margin-bottom:12px;text-align:center;align-items:stretch;">
          <div class="sub-card" style="padding:10px 6px;"><div class="bold" style="color:var(--green);font-size:20px;">${greenCnt}</div><div class="small muted">${esc(t.calGood.split(' (')[0])}</div></div>
          <div class="sub-card" style="padding:10px 6px;"><div class="bold" style="color:var(--blue);font-size:20px;">${blueCnt}</div><div class="small muted">${esc(t.calUnder.split(' (')[0])}</div></div>
          <div class="sub-card" style="padding:10px 6px;"><div class="bold" style="color:var(--red);font-size:20px;">${redCnt}</div><div class="small muted">${esc(t.calOver.split(' (')[0])}</div></div>
        </div>
        <div class="row-between small muted" style="margin-bottom:12px;">
          <span>${esc(t.streak)}: <b style="color:var(--text);">${streak} ${esc(t.daysShort)}</b></span>
          ${(A.state.calMonth && A.state.calMonth !== today.slice(0, 7)) ? `<button class="pill" id="cal-jump-today" style="border:none;cursor:pointer;color:var(--protein);background:var(--protein-soft);">${esc(t.todayShort)}</button>` : ''}
          <span><b style="color:var(--gold);">★</b> ${starCnt}</span>
        </div>
        <div class="cal-weekdays">${t.weekdays.map(w => `<div>${esc(w)}</div>`).join('')}</div>
        <div class="cal-grid">${cells.join('')}</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:14px;" class="small muted">
          <span class="pill"><b style="color:var(--blue);">●</b>&nbsp;${esc(t.calUnder)}</span>
          <span class="pill"><b style="color:var(--green);">●</b>&nbsp;${esc(t.calGood)}</span>
          <span class="pill"><b style="color:var(--red);">●</b>&nbsp;${esc(t.calOver)}</span>
          <span class="pill"><b style="color:var(--gold);">★</b>&nbsp;${esc(t.calStarNote)}</span>
        </div>
      </div>`;
    el.querySelectorAll('[data-info]').forEach(b => { b.onclick = () => A.openInfoModal(b.getAttribute('data-info')); });
    document.getElementById('cal-prev').onclick = () => { const dt = new Date(year, month - 1, 1); A.state.calMonth = `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}`; A.saveState(true); renderCalendar(); };
    document.getElementById('cal-next').onclick = () => { const dt = new Date(year, month + 1, 1); A.state.calMonth = `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}`; A.saveState(true); renderCalendar(); };
    const jumpToday = document.getElementById('cal-jump-today');
    if (jumpToday) jumpToday.onclick = () => { A.state.calMonth = today.slice(0, 7); A.saveState(true); renderCalendar(); };
    el.querySelectorAll('[data-cal-day]').forEach(c => {
      const open = () => openDayCardModal(c.getAttribute('data-cal-day'));
      c.onclick = open;
      c.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
    });
  }

  function calc7DayFoodStats() { return Core.compute7DayFoodStats(A.state.days); }

  function renderProgress() {
    const t = T(), prof = A.state.profile, targets = calcTargets();
    const startW = round2(prof.startWeight), curW = round2(getLatestWeight() || prof.currentWeight), targetW = round2(prof.targetWeight);
    const isGainGoal = targetW > startW + 0.1;
    const lost = round2(startW - curW);
    const remain = isGainGoal ? round2(Math.max(0, targetW - curW)) : round2(Math.max(0, curW - targetW));
    const fStats = calc7DayFoodStats();
    const series = getWeightSeries(A.state.chartScale);
    const periodDelta = series.length >= 2 ? round2(series[series.length - 1].w - series[0].w) : null;
    const pace = Core.computeWeightPace(A.state.weights, targetW);
    const daysSinceBackup = Math.floor((Date.now() - (A.state.lastManualBackupAt || Date.now())) / 86400000);
    const loggedCount = Object.keys(A.state.days).filter(k => (A.state.days[k].items || []).length > 0).length;
    const showBackupReminder = daysSinceBackup >= 14 && loggedCount >= 3;

    const slotBox = (key, label) => {
      const ph = A.photos[key];
      return `
        <div class="photo-slot" role="button" tabindex="0" data-slot="${key}">
          <div class="small semibold">${esc(label)}</div>
          <div class="photo-thumb-box">${(ph && safeImageUrl(ph.dataUrl)) ? `<img src="${esc(safeImageUrl(ph.dataUrl))}" alt="${esc(label)}">` : `<span class="muted">${ICONS.camera(20)}</span>`}</div>
          <div class="small muted">${ph ? `${ph.weight} ${t.kg}` : esc(t.noPhoto)}</div>
        </div>`;
    };

    const el = document.getElementById('tab-progress');
    el.className = 'view-fade';
    el.innerHTML = `
      <div class="card">
        <div class="row-between" style="margin-bottom:10px;">
          <div style="display:flex;align-items:center;gap:6px;">
            <span class="bold" style="font-size:16px;">${esc(t.weightChart)}</span>
            <button type="button" class="info-btn" data-info="chart" title="${esc(t.infoChartTitle)}" aria-label="${esc(t.infoChartTitle)}">i</button>
          </div>
          <span id="prog-period-delta">${periodDelta !== null ? `<span class="pill" style="background:${(isGainGoal ? periodDelta>=0 : periodDelta<=0)?'var(--green-soft)':'var(--red-soft)'};color:${(isGainGoal ? periodDelta>=0 : periodDelta<=0)?'var(--green)':'var(--red)'};">${periodDelta>0?'+':''}${periodDelta} ${t.kg}</span>` : ''}</span>
        </div>
        <div class="seg-4">
          ${[['7',t.scale7],['30',t.scale30],['90',t.scale90],['all',t.scaleAll]].map(([sc, lbl]) =>
            `<button type="button" class="seg-4-btn ${A.state.chartScale===sc?'active':''}" data-scale="${sc}">${esc(lbl)}</button>`
          ).join('')}
        </div>
        <div class="chart-wrap"><div class="chart-tooltip hidden" id="chart-tooltip"></div><canvas id="weight-chart-canvas"></canvas></div>
        <div class="row-between small muted" style="margin-top:8px;">
          <span class="legend-item"><span class="legend-swatch raw"></span>${esc(t.rawWeightLine)}</span>
          <span class="legend-item"><span class="legend-swatch trend"></span>${esc(t.avg7Line)}</span>
          <span class="legend-item"><span class="legend-swatch goal"></span>${esc(t.targetLine)}</span>
        </div>
        <div class="stats-grid">
          <div class="stat-box"><div class="small muted">${esc(t.statStart)}</div><div class="stat-num">${startW}<span class="stat-unit">${t.kg}</span></div></div>
          <div class="stat-box"><div class="small muted">${esc(t.statCurrent)}</div><div class="stat-num" style="color:var(--protein);">${curW}<span class="stat-unit">${t.kg}</span></div></div>
          <div class="stat-box"><div class="small muted">${esc(t.statLost)}</div><div class="stat-num" style="color:${(isGainGoal ? lost <= 0 : lost >= 0)?'var(--green)':'var(--red)'};">${lost>=0?'-':'+'}${Math.abs(lost)}<span class="stat-unit">${t.kg}</span></div></div>
          <div class="stat-box"><div class="small muted">${esc(t.statRemain)}</div><div class="stat-num">${remain}<span class="stat-unit">${t.kg}</span></div></div>
          <div class="stat-box"><div class="small muted">${esc(t.statAvgKcal)}</div><div class="stat-num">${fmtInt(fStats.avgKcal)}</div></div>
          <div class="stat-box"><div class="small muted">${esc(t.statAvgProt)}</div><div class="stat-num" style="color:var(--protein);">${fStats.avgProt}<span class="stat-unit">${t.g}</span></div></div>
        </div>
        ${(pace && !targets.isMinor) ? `
          <div class="pace-bar">
            <span class="muted">${esc(t.paceLabel)}: <b style="color:${(isGainGoal ? pace.ratePerWeek >= 0 : pace.ratePerWeek <= 0) ? 'var(--green)' : 'var(--red)'};">${pace.ratePerWeek > 0 ? '+' : ''}${pace.ratePerWeek} ${esc(t.wkUnit)}</b></span>
            ${pace.etaWeeks != null ? `<span class="semibold" style="color:var(--text);">${esc(t.etaPrefix)} ${pace.etaWeeks} ${esc(t.etaWeeks === 1 && A.state.lang === 'en' ? 'wk' : t.etaWeeks)}</span>` : ''}
          </div>` : ''}
      </div>

      <div class="card">
        <div class="row-between" style="margin-bottom:10px;">
          <div class="bold" style="font-size:16px;">${esc(t.nutritionChart)}</div>
          <span class="small muted">★ = ${esc(t.proteinPriority)}</span>
        </div>
        <div class="chart-wrap"><div class="chart-tooltip hidden" id="nutr-tooltip"></div><canvas id="nutrition-chart-canvas"></canvas></div>
      </div>

      <div class="card">
        <div class="bold" style="font-size:16px;margin-bottom:12px;">${esc(t.photoJourneyTitle)}</div>
        <div class="photo-slots-3" style="margin-bottom:12px;">${slotBox('start', t.stageStart)}${slotBox('mid', t.stageMid)}${slotBox('final', t.stageFinal)}</div>
        <button class="btn btn-ink" id="open-journey-btn" style="width:100%;">${esc(t.viewComparison)}</button>
      </div>

      <div class="card">
        <div class="bold" style="font-size:16px;margin-bottom:14px;">${esc(t.profileSettings)}</div>
        <div class="grid-2">
          <div class="form-row">
            <label>${esc(t.langLabel)}</label>
            <div class="seg-ctrl" id="set-lang-seg">
              <button type="button" class="seg-ctrl-btn ${A.state.lang==='ru'?'active':''}" data-setlang="ru">RU</button>
              <button type="button" class="seg-ctrl-btn ${A.state.lang==='en'?'active':''}" data-setlang="en">EN</button>
            </div>
          </div>
          <div class="form-row">
            <label>${esc(t.themeLabel)}</label>
            <div class="seg-ctrl" id="set-theme-seg">
              <button type="button" class="seg-ctrl-btn ${A.state.theme==='light'?'active':''}" data-settheme="light">${esc(t.themeLight)}</button>
              <button type="button" class="seg-ctrl-btn ${A.state.theme==='dark'?'active':''}" data-settheme="dark">${esc(t.themeDark)}</button>
            </div>
          </div>
        </div>
        <div class="grid-3">
          <div class="form-row">
            <label>${esc(t.sex)}</label>
            <div class="seg-ctrl" id="set-sex-seg">
              <button type="button" class="seg-ctrl-btn ${prof.sex==='M'?'active':''}" data-setsex="M">${A.state.lang==='ru'?'М':'M'}</button>
              <button type="button" class="seg-ctrl-btn ${prof.sex==='F'?'active':''}" data-setsex="F">${A.state.lang==='ru'?'Ж':'F'}</button>
            </div>
          </div>
          <div class="form-row"><label>${esc(t.age)}</label><input type="number" inputmode="numeric" min="${MIN_AGE}" max="120" class="input" id="set-age" value="${prof.age}" /></div>
          <div class="form-row"><label>${esc(t.height)}</label><input type="number" inputmode="numeric" class="input" id="set-height" value="${prof.height}" /></div>
        </div>
        <div class="grid-3">
          <div class="form-row"><label>${esc(t.startWeightLabel)}</label><input type="number" step="0.1" class="input" id="set-sw" value="${prof.startWeight}" /></div>
          <div class="form-row"><label>${esc(t.curWeightLabel)}</label><input type="number" step="0.1" class="input" id="set-cw" value="${prof.currentWeight}" /></div>
          <div class="form-row"><label>${esc(t.targetWeightLabel)}</label><input type="number" step="0.1" class="input" id="set-tw" value="${prof.targetWeight}" /></div>
        </div>
        <div class="form-row">
          <label>${esc(t.activityLabel)}</label>
          <select class="select" id="set-pal">${t.palOptions.map(o => `<option value="${o.v}" ${Number(prof.pal)===o.v?'selected':''}>${esc(o.t)}</option>`).join('')}</select>
          <div class="small muted" style="margin-top:4px;">${esc(t.activityHint)}</div>
        </div>
        <div class="form-row"><label>${esc(t.deficitLabel)}</label><select class="select" id="set-def" ${prof.age < ADULT_AGE ? 'disabled' : ''}>${t.deficitOptions.map(o => `<option value="${o.v}" ${(prof.age < ADULT_AGE ? 0 : (prof.deficitPct!=null?Number(prof.deficitPct):20))===o.v?'selected':''}>${esc(o.t)}</option>`).join('')}</select><div class="small ${prof.age < ADULT_AGE ? '' : 'hidden'}" id="set-minor-hint" style="margin-top:4px;color:var(--carb);">${esc(t.minorLockHint)}</div></div>

        <div class="form-row">
          <div class="row-between" style="margin-bottom:4px;">
            <span style="display:inline-flex;align-items:center;gap:6px;">
              <span class="small muted semibold">${esc(t.proteinRateLabel)}</span>
              <button type="button" class="info-btn" data-info="protein" title="${esc(t.infoProtTitle)}" aria-label="${esc(t.infoProtTitle)}">i</button>
            </span>
            <span class="pill" style="background:var(--protein-soft);color:var(--protein);font-weight:700;" id="set-prate-val">${prof.proteinPerKg} ${t.g}/${t.kg}</span>
          </div>
          <input type="range" class="px-range" min="1.6" max="2.2" step="0.1" value="${prof.proteinPerKg}" id="set-prate" aria-label="${esc(t.proteinRateLabel)}" />
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;" id="set-p-presets">
            ${[1.6, 1.8, 2.0, 2.2].map(v => `<button type="button" class="chip ${Number(prof.proteinPerKg)===v?'active':''}" data-pr="${v}" style="justify-content:center;padding:5px 4px;min-height:30px;font-size:12px;">${v.toFixed(1)}</button>`).join('')}
          </div>
        </div>

        <label class="toggle-row">
          <span class="small semibold" style="line-height:1.3;">${esc(t.useTargetWeightProt)} <span class="muted">(${esc(t.bmiLabel)}: ${targets.bmi})</span></span>
          <span class="toggle-switch">
            <input type="checkbox" id="set-ptarget" ${prof.useTargetForProtein?'checked':''} />
            <span class="toggle-track"><span class="toggle-knob"></span></span>
          </span>
        </label>
        <div class="sub-card small" style="margin-bottom:12px;">
          <div>BMR: <b>${fmtInt(targets.bmr)}</b> · TDEE: <b>${fmtInt(targets.tdee)}</b> · ${esc(t.goal)}: <b style="color:var(--green);">${fmtInt(targets.targetKcal)} ${t.kcal}</b></div>
          <div style="margin-top:4px;">${t.pShort}: <b style="color:var(--protein);">${targets.proteinG}${t.g}</b> · ${t.fShort}: <b>${targets.fatG}${t.g}</b> · ${t.cShort}: <b>${targets.carbG}${t.g}</b></div>
          ${targets.floorClamped ? `<div style="color:var(--carb);margin-top:5px;">${esc(t.floorNote)}</div>` : ''}
          ${targets.belowBmrWarning ? `<div style="color:var(--red);margin-top:5px;">${esc(t.bmrWarn)}</div>` : ''}
        </div>
        <button class="btn btn-ink" id="set-save-btn" style="width:100%;">${esc(t.recalcApply)}</button>
      </div>

      <div class="card">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
          <span style="color:var(--green);display:inline-flex;margin-right:2px;">${ICONS.shield(17)}</span>
          <div class="bold" style="font-size:16px;">${esc(t.backupTitle)}</div>
        </div>
        <div class="small muted" style="margin-bottom:12px;">${esc(t.backupProtected)}</div>
        ${showBackupReminder ? `<div class="sub-card small" style="margin-bottom:10px;background:var(--gold-soft);color:var(--gold);font-weight:600;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;"><span>${esc(t.backupRemindText)}</span><button type="button" class="btn btn-sm btn-ink" id="btn-backup-quick" style="flex-shrink:0;">${esc(t.backupQuickBtn)}</button></div>` : ''}
        <div style="display:flex;flex-direction:column;gap:8px;">
          <button class="btn btn-ink" id="btn-export">${esc(t.exportBtn)}</button>
          <button class="btn" id="btn-import">${esc(t.importBtn)}</button>
          <button class="btn btn-danger" id="btn-reset">${esc(t.resetBtn)}</button>
        </div>
      </div>

      <div class="card" style="text-align:center;">
        <div class="bold" style="font-size:14.5px;">${esc(t.aboutDev)}</div>
        <div class="small muted" style="margin-top:5px;">${esc(t.aboutDesc)}</div>
        <div class="author-links">
          <a href="https://youtube.com/@slavasayver" target="_blank" rel="noopener noreferrer" class="author-link-btn">
            ${ICONS.youtube(15)} <span>YouTube</span>
          </a>
          <a href="https://t.me/slavasayver" target="_blank" rel="noopener noreferrer" class="author-link-btn">
            ${ICONS.telegram(15)} <span>Telegram</span>
          </a>
        </div>
        <div class="small muted" style="margin-top:10px;font-size:11.5px;">${esc(t.aboutDisclaimer)}</div>
      </div>`;

    el.querySelectorAll('[data-info]').forEach(b => { b.onclick = () => A.openInfoModal(b.getAttribute('data-info')); });
    el.querySelectorAll('[data-scale]').forEach(btn => {
      btn.onclick = () => {
        A.state.chartScale = btn.getAttribute('data-scale');
        el.querySelectorAll('[data-scale]').forEach(b => {
          b.classList.toggle('active', b.getAttribute('data-scale') === A.state.chartScale);
        });
        const s2 = getWeightSeries(A.state.chartScale);
        const pd = s2.length >= 2 ? round2(s2[s2.length - 1].w - s2[0].w) : null;
        const pdEl = document.getElementById('prog-period-delta');
        if (pdEl) pdEl.innerHTML = pd !== null ? `<span class="pill" style="background:${(isGainGoal ? pd>=0 : pd<=0)?'var(--green-soft)':'var(--red-soft)'};color:${(isGainGoal ? pd>=0 : pd<=0)?'var(--green)':'var(--red)'};">${pd>0?'+':''}${pd} ${t.kg}</span>` : '';
        A.drawWeightChart();
        A.saveState(true);
      };
    });
    el.querySelectorAll('[data-slot]').forEach(box => {
      const upload = () => A.triggerPhotoUpload(box.getAttribute('data-slot'));
      box.onclick = upload;
      box.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); upload(); } };
    });
    document.getElementById('open-journey-btn').onclick = A.openComparisonModal;
    el.querySelectorAll('[data-setlang]').forEach(b => { b.onclick = () => { A.state.lang = b.getAttribute('data-setlang'); A.saveState(); A.renderAll(); }; });
    el.querySelectorAll('[data-settheme]').forEach(b => { b.onclick = () => { A.state.theme = b.getAttribute('data-settheme'); A.applyTheme(); A.saveState(); renderProgress(); }; });
    el.querySelectorAll('[data-setsex]').forEach(b => { b.onclick = () => { el.querySelectorAll('[data-setsex]').forEach(x => x.classList.toggle('active', x === b)); }; });

    const prRange = document.getElementById('set-prate');
    const syncPrate = val => {
      prRange.value = val;
      document.getElementById('set-prate-val').textContent = `${val} ${t.g}/${t.kg}`;
      el.querySelectorAll('[data-pr]').forEach(b => b.classList.toggle('active', Number(b.getAttribute('data-pr')) === Number(val)));
    };
    prRange.oninput = e => syncPrate(e.target.value);
    el.querySelectorAll('[data-pr]').forEach(b => { b.onclick = () => syncPrate(b.getAttribute('data-pr')); });

    const setAgeEl = document.getElementById('set-age');
    const setDefEl = document.getElementById('set-def');
    const setMinorHint = document.getElementById('set-minor-hint');
    if (setAgeEl && setDefEl) {
      setAgeEl.oninput = () => {
        const a = parseNum(setAgeEl.value);
        // Fail-closed: empty, invalid, or < 18 keeps deficit locked
        const minorOrInvalid = !Number.isFinite(a) || a <= 0 || Math.floor(a) < ADULT_AGE;
        if (minorOrInvalid) setDefEl.value = '0';
        setDefEl.disabled = minorOrInvalid;
        if (setMinorHint) setMinorHint.classList.toggle('hidden', !minorOrInvalid);
      };
    }

    document.getElementById('set-save-btn').onclick = () => {
      const actSex = el.querySelector('[data-setsex].active'); if (actSex) prof.sex = actSex.getAttribute('data-setsex');
      const rawEnteredAge = parseNum(document.getElementById('set-age').value);
      if (!Number.isFinite(rawEnteredAge) || rawEnteredAge <= 0) {
        A.showToast(T().ageMinErr, null, 3800);
        return;
      }
      const flooredAge = Math.floor(rawEnteredAge);
      const rawH = parseNum(document.getElementById('set-height').value);
      const rawSw = parseNum(document.getElementById('set-sw').value);
      const rawCw = parseNum(document.getElementById('set-cw').value);
      const rawTw = parseNum(document.getElementById('set-tw').value);
      if (!Number.isFinite(rawH) || rawH < 120 || rawH > 240) { A.showToast(A.state.lang === 'ru' ? 'Рост: 120–240 см' : 'Height: 120–240 cm'); return; }
      if (!Number.isFinite(rawSw) || rawSw < 25 || rawSw > 350 || !Number.isFinite(rawCw) || rawCw < 25 || rawCw > 350 || !Number.isFinite(rawTw) || rawTw < 25 || rawTw > 350) {
        A.showToast(t.weightRangeErr); return;
      }
      const under18 = flooredAge < ADULT_AGE;
      prof.age = clamp(flooredAge, MIN_AGE, 120);
      prof.height = Math.round(rawH);
      prof.startWeight = round2(rawSw);
      const newCw = round2(rawCw);
      const prevDisplayCw = round2(getLatestWeight() || prof.currentWeight);
      prof.currentWeight = newCw;
      if (newCw !== prevDisplayCw) A.state.weights[todayISO()] = newCw;
      prof.targetWeight = round2(rawTw);
      prof.pal = clamp(parseNum(document.getElementById('set-pal').value) || 1.55, 1.1, 2.5);
      const defVal = parseNum(document.getElementById('set-def').value);
      prof.deficitPct = under18 ? 0 : (isNaN(defVal) ? 20 : clamp(defVal, 0, 35));
      prof.proteinPerKg = parseNum(prRange.value) || 1.8;
      prof.useTargetForProtein = document.getElementById('set-ptarget').checked;
      const todayKey = todayISO();
      if (A.state.days[todayKey] && Array.isArray(A.state.days[todayKey].items) && A.state.days[todayKey].items.length > 0) {
        A.stampDayTargets(A.state.days[todayKey], true);
      }
      A.saveState(false, true); A.renderAll();
      if (under18) A.showToast(T().ageMinErr, null, 3800);
    };
    document.getElementById('btn-export').onclick = exportBackup;
    const quickExp = document.getElementById('btn-backup-quick'); if (quickExp) quickExp.onclick = exportBackup;
    document.getElementById('btn-import').onclick = () => { const inp = document.getElementById('backup-file-input'); inp.value = ''; inp.click(); };
    document.getElementById('btn-reset').onclick = () => {
      A.confirmModal(t.resetConfirm, async () => {
        try {
          await A.storage.resetAll();
          A.resetInMemoryState();
          A.applyTheme();
          A.renderAll();
          A.showOnboarding();
        } catch (err) {
          if (A.logWarn) A.logWarn('resetAll', err);
          A.showToast(T().exportErr);
        }
      }, t.confirmDeleteAction);
    };
    requestAnimationFrame(() => { A.drawWeightChart(); A.drawNutritionChart(); });
  }

  async function exportBackup() {
    const exportedAt = new Date().toISOString();
    const jsonStr = JSON.stringify({ app: 'CheckSave', exportedAt, state: A.state, photos: A.photos });
    const filename = `check-save-backup-${todayISO()}.json`;
    const cap = window.Capacitor;
    if (cap && cap.isNativePlatform && cap.isNativePlatform() && cap.Plugins && cap.Plugins.Filesystem && cap.Plugins.Share) {
      let wroteTemp = false;
      try {
        const res = await cap.Plugins.Filesystem.writeFile({ path: filename, data: jsonStr, directory: 'CACHE', encoding: 'utf8' });
        wroteTemp = true;
        let uri = res && res.uri;
        if (typeof cap.Plugins.Filesystem.getUri === 'function') {
          const uriRes = await cap.Plugins.Filesystem.getUri({ path: filename, directory: 'CACHE' });
          if (uriRes && uriRes.uri) uri = uriRes.uri;
        }
        if (!uri) throw new Error('no-uri');
        await cap.Plugins.Share.share({ title: filename, dialogTitle: filename, files: [uri] });
        // Do NOT delete the shared CACHE file immediately: Android receiving apps
        // read the content:// URI asynchronously after Share.share() resolves.
        // Stale check-save-backup-*.json files are purged on boot (cleanupCacheBackups) and resetAll().
        A.state.lastManualBackupAt = Date.now();
        A.saveState(true, true);
        A.showToast(T().exportOk);
        return;
      } catch (err) {
        if (wroteTemp && typeof cap.Plugins.Filesystem.deleteFile === 'function') {
          Promise.resolve(cap.Plugins.Filesystem.deleteFile({ path: filename, directory: 'CACHE' }))
            .catch(delErr => A.logWarn('nativeExportCleanup', delErr));
        }
        const msg = String((err && err.message) || err || '').toLowerCase();
        if (!msg.includes('cancel')) {
          A.logWarn('nativeExport', err);
          A.showToast(T().exportErr);
        }
        return;
      }
    }
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = filename; a.style.display = 'none';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    A.state.lastManualBackupAt = Date.now();
    A.saveState(true, true);
    A.showToast(T().exportOk);
  }

  document.getElementById('backup-file-input').addEventListener('change', e => {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) { A.showToast(T().importErr); return; }
    const reader = new FileReader();
    reader.onerror = () => A.showToast(T().importErr);
    reader.onload = () => {
      try {
        const rawText = String(reader.result || '');
        if (!Core.checkJsonDepth(rawText, 32)) throw new Error('json-too-deep');
        const data = JSON.parse(rawText);
        if (!data || typeof data !== 'object' || !data.state || typeof data.state !== 'object' || !data.state.profile) throw new Error('bad');
        const nextState = A.mergeState(data.state);
        const nextPhotos = sanitizePhotos(data.photos);
        const hasCurrentPhotos = Object.keys(A.photos || {}).length > 0;
        const hasNextPhotos = Object.keys(nextPhotos).length > 0;
        const confirmMsg = (hasCurrentPhotos && !hasNextPhotos)
          ? (A.state.lang === 'ru' ? `${T().importConfirm} Текущие фото прогресса также будут удалены.` : `${T().importConfirm} Existing progress photos will also be cleared.`)
          : T().importConfirm;
        A.confirmModal(confirmMsg, async () => {
          try {
            A.state = nextState;
            A.photos = nextPhotos;
            await A.storage.idbClear('photos');
            const photoVals = Object.values(A.photos);
            for (const p of photoVals) { await A.storage.idbPut('photos', p); }
            await A.storage.writeNativePhotosNow(A.photos);
            A.applyTheme(); A.saveState(true, true); A.renderAll(); A.showToast(T().importOk);
          } catch (impErr) {
            if (A.logWarn) A.logWarn('backupImportApply', impErr);
            A.showToast(T().importErr);
          }
        });
      } catch (err) { A.logWarn('backupImport', err); A.showToast(T().importErr); }
    };
    reader.readAsText(file);
  });

    return { getLatestWeight, getYesterdayWeight, prevDayISO, getWeightSeries, renderMealBlock, bindMealHandlers, renderToday, calcStreak, openDayCardModal, renderCalendar, renderProgress, exportBackup };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
