// Check Save — UI Module: views
(function (root) {
  'use strict';
  root.CheckSaveModules = root.CheckSaveModules || {};
  root.CheckSaveModules.views = function (A) {
    const { T, ICONS, Core, esc, safeImageUrl, round1, round2, fmtW, fmtInt, pad2, todayISO, dateISOToUTC, parseNum, clamp, isValidTime, isValidWeight, sanitizePhotos, calcTargets, MAX_BACKUP_BYTES, MIN_AGE, ADULT_AGE, nowTimeStr, uid } = A;

  function getWeightSeries(scale) { const td = todayISO(); const filtered = {}; for (const [k, v] of Object.entries(A.state.weights || {})) { if (k <= td) filtered[k] = v; } return Core.computeWeightSeries(filtered, scale); }

  const isValidW = isValidWeight;
  function getLatestWeight() { const td = todayISO(); const keys = Object.keys(A.state.weights).filter(k => k <= td && isValidW(A.state.weights[k])).sort(); return keys.length ? A.state.weights[keys[keys.length - 1]] : null; }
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
    const subKcal = Math.round(items.reduce((s, it) => s + (Math.max(0, Number(it.kcal100) || 0) * Math.max(0, Number(it.grams) || 0) / 100), 0));
    const mTime = (dayData.mealTimes && dayData.mealTimes[mealKey]) || nowTimeStr();
    let copySrcDate = null, copyItems = [];
    if (items.length === 0) {
      let cur = dateStr;
      for (let step = 0; step < 7; step++) {
        cur = prevDayISO(cur);
        const found = A.getDayData(cur).items.filter(x => x.meal === mealKey);
        if (found.length > 0) { copySrcDate = cur; copyItems = found; break; }
      }
    }
    const copyLabel = copySrcDate === prevDayISO(dateStr)
      ? t.copyYesterday
      : (copySrcDate ? `${t.copyLast} (${copySrcDate.slice(8)}.${copySrcDate.slice(5, 7)})` : t.copyYesterday);
    const nSn = items.length, m10 = nSn % 10, m100 = nSn % 100;
    const snacksCountLbl = A.state.lang === 'ru'
      ? `${nSn} ${(m10 === 1 && m100 !== 11) ? 'перекус' : (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? 'перекуса' : 'перекусов')}`
      : `${nSn} ${nSn === 1 ? 'snack' : 'snacks'}`;
    const metaRight = subKcal > 0
      ? `<span class="small muted u-s72">${isSnacks ? `${esc(snacksCountLbl)} · ` : ''}${fmtInt(subKcal)} ${t.kcal}</span>`
      : (copyItems.length > 0
          ? `<button type="button" class="meal-copy-btn" data-copy-prev="${mealKey}" data-copy-date="${esc(copySrcDate)}">↺ ${esc(copyLabel)} (${copyItems.length})</button>`
          : `<span class="small muted u-s72">${esc(t.emptyMeal)}</span>`);
    return `
      <div class="card meal-card">
        <div class="meal-head">
          <div class="u-s73">
            <div class="meal-icon-pill">${ICONS.meal[mealKey](17)}</div>
            <div class="u-s27">
              <div class="bold u-s74">${esc(t.meals[mealKey])}</div>
              <div class="meal-meta-row">
                ${isSnacks ? '' : `<input type="time" class="meal-time-pill" data-meal-time="${mealKey}" value="${esc(mTime)}" aria-label="${esc(t.timeLabel)}: ${esc(t.meals[mealKey])}" />`}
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
            <div class="food-row">
              <button type="button" class="food-main-btn" data-edit-uid="${esc(it.uid)}">
                <div class="semibold u-s75">${esc(A.foodName(it))}</div>
                <div class="small muted u-s76">${timeBadge}${it.grams} ${t.g}${A.entryPortionText(it) ? ` · ${esc(A.entryPortionText(it))}` : ''}</div>
              </button>
              <div class="u-s77">
                <span class="pill u-s2">${t.pShort} ${m.p}${t.g}</span>
                <span class="bold u-s78">${fmtInt(m.kcal)}</span>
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
      let copying = false;
      btn.onclick = () => {
        if (copying) return;
        const mk = btn.getAttribute('data-copy-prev');
        const srcDate = btn.getAttribute('data-copy-date') || prevDayISO(dateStr);
        const yItems = A.getDayData(srcDate).items.filter(x => x.meal === mk);
        if (!yItems.length) return;
        const day = A.ensureDay(dateStr);
        const maxDay = (A.Core && A.Core.MAX_ITEMS_PER_DAY) || 200;
        const room = Math.max(0, maxDay - day.items.length);
        if (room <= 0) { A.showToast(T().dayMaxItemsErr || T().gramsErr); return; }
        copying = true;
        A.stampDayTargets(day);
        const addedUids = [];
        yItems.slice(0, room).forEach(it => {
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
    const r = 15.8, c = 2 * Math.PI * r, pct = Math.min(1, val / Math.max(1, max)), off = c * (1 - pct);
    return `
      <div class="mini-ring-wrap">
        <svg class="ring-svg" viewBox="0 0 38 38">
          <circle class="ring-bg" cx="19" cy="19" r="${r}" stroke-width="3.2" />
          <circle class="ring-fg" cx="19" cy="19" r="${r}" stroke-width="3.2" stroke="${color}"
            stroke-dasharray="${c.toFixed(1)}"
            stroke-dashoffset="${skipAnim ? off.toFixed(1) : c.toFixed(1)}"
            data-offset="${off.toFixed(1)}" />
        </svg>
        <div class="ring-center u-s79">${Math.min(999, Math.round((val/Math.max(1,max))*100))}%</div>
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
          <div class="u-s27">
            <div class="u-s80">
              <span class="small muted semibold">${esc(kcalOver ? t.overToday : t.remainingToday)}</span>
              <button type="button" class="info-btn" data-info="kcal" title="${esc(t.infoKcalTitle)}" aria-label="${esc(t.infoKcalTitle)}">i</button>
            </div>
            <div class="hero-num-row">
              <span class="hero-num ${kcalOver ? 'txt-red' : 'txt-text'}">${fmtInt(kcalDiff)}</span>
              <span class="small muted semibold u-s81">&nbsp;${t.kcal}</span>
            </div>
            <div class="small muted">${esc(t.eaten)} <b class="u-s26">${fmtInt(sum.kcal)}</b> · ${esc(t.goal)} <b>${fmtInt(targets.targetKcal)}</b></div>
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
              <span class="bold u-s32">${Math.round((sum.kcal/Math.max(1,targets.targetKcal))*100)}%</span>
            </div>
          </div>
        </div>
      </div>

      <div class="macro-grid-3">
        <div class="macro-bento prot-card">
          <div class="row-between u-s82">
            <span class="small bold u-s39">${esc(t.proteinPriority)}</span>
            <button type="button" class="info-btn" data-info="protein" title="${esc(t.infoProtTitle)}" aria-label="${esc(t.infoProtTitle)}">i</button>
          </div>
          <div class="mini-ring-row">
            <div>
              <div class="macro-bento-val">${sum.p}${t.g}</div>
              <div class="macro-bento-sub">${pDone ? `<span class="u-s83">${esc(t.proteinGoalMet)}</span>` : `/ ${targets.proteinG}${t.g}`}</div>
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
          <div class="u-s80">
            <span class="muted u-s84">${ICONS.scale(16)}</span>
            <span class="semibold u-s85">${esc(t.morningWeight)}</span>
          </div>
          <div class="weigh-deltas">${esc(deltaText)}</div>
        </div>
        <div class="weigh-controls">
          <div class="weigh-stepper">
            <button type="button" class="weigh-step-btn" id="w-minus" aria-label="−0.1 ${esc(t.kg)}">−</button>
            <input type="text" inputmode="decimal" class="weigh-inp" id="w-input" value="${fmtW(inputW)}" aria-label="${esc(t.morningWeight)}" />
            <button type="button" class="weigh-step-btn" id="w-plus" aria-label="+0.1 ${esc(t.kg)}">+</button>
          </div>
          <button class="btn btn-sm btn-ink u-s86" id="w-save">${esc(t.save)}</button>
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
      A.state.weights[today] = val; const latest = getLatestWeight(); A.state.profile.currentWeight = latest != null ? latest : val;
      if (A.state.days[today] && Array.isArray(A.state.days[today].items) && A.state.days[today].items.length > 0) {
        A.stampDayTargets(A.state.days[today], true);
      }
      A.saveState(); renderToday(true); A.checkWeightMilestones(val);
    };
    bindMealHandlers(container, today, () => renderToday(true));
    if (!skipAnim) animateRings();
  }

  function calcStreak(targets) {
    let streak = 0; const d = new Date(); d.setHours(12, 0, 0, 0);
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
      <div class="modal-head"><div class="bold u-s32">${esc(t.dayCardTitle)} ${esc(dateStr)}</div><button type="button" class="btn btn-icon" id="dc-close" aria-label="${esc(t.cancel)}">×</button></div>
      <div class="modal-body">
        <div class="sub-card u-s18">
          <div class="row-between u-s17">
            <span class="semibold">${esc(t.morningWeight)}</span>
            ${st.star ? `<span class="pill u-s2">${esc(t.proteinGoalMet)}</span>` : ''}
          </div>
          <div class="u-s87">
            <input type="text" inputmode="decimal" class="input" id="dc-w-inp" value="${esc(wVal)}" placeholder="${esc(t.noWeightYet)}" aria-label="${esc(t.morningWeight)}" />
            <button class="btn btn-ink" id="dc-w-save">${esc(t.saveFull)}</button>
          </div>
          <div class="row-between small muted u-s68">
            <span>${esc(t.calories)}: <b class="u-s26">${fmtInt(st.sum.kcal)}</b> / ${fmtInt(st.targets.targetKcal)}</span>
            <span>${t.pShort}: <b class="u-s39">${st.sum.p}</b>/${st.targets.proteinG} · ${t.fShort}:${st.sum.f} ${t.cShort}:${st.sum.c}</span>
          </div>
        </div>
        <div id="dc-meals">${['breakfast', 'lunch', 'snacks', 'dinner'].map(m => renderMealBlock(dateStr, m, dayData)).join('')}</div>
      </div>`, false, () => renderCalendar());

    document.getElementById('dc-close').onclick = () => { A.closeModal(); };
    document.getElementById('dc-w-save').onclick = () => {
      const val = round2(parseNum(document.getElementById('dc-w-inp').value));
      if (isNaN(val) || val < 25 || val > 350) { A.showToast(t.weightRangeErr); return; }
      A.state.weights[dateStr] = val; const latest = getLatestWeight(); if (latest) A.state.profile.currentWeight = latest;
      if (dateStr === todayISO() && A.state.days[dateStr] && Array.isArray(A.state.days[dateStr].items) && A.state.days[dateStr].items.length > 0) {
        A.stampDayTargets(A.state.days[dateStr], true);
      }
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
          <span class="semibold u-s88">${d}</span>
          ${info.star ? `<span class="cal-star">★</span>` : ''}
          ${A.state.weights[iso] != null ? `<span class="cal-wt-dot"></span>` : ''}
        </div>`);
    }
    const streak = calcStreak(targets);
    const el = document.getElementById('tab-calendar');
    el.className = 'view-fade';
    el.innerHTML = `
      <div class="card">
        <div class="row-between u-s18">
          <button type="button" class="btn btn-icon" id="cal-prev" aria-label="${esc(t.obBack)}">←</button>
          <div class="u-s80">
            <span class="bold u-s6">${esc(t.months[month])} ${year}</span>
            <button type="button" class="info-btn" data-info="calendar" title="${esc(t.infoCalTitle)}" aria-label="${esc(t.infoCalTitle)}">i</button>
          </div>
          <button type="button" class="btn btn-icon" id="cal-next" aria-label="${esc(t.obNext)}">→</button>
        </div>
        <div class="grid-3 u-s89">
          <div class="sub-card u-s90"><div class="bold u-s91">${greenCnt}</div><div class="small muted">${esc(t.calGoodShort || t.calGood)}</div></div>
          <div class="sub-card u-s90"><div class="bold u-s92">${blueCnt}</div><div class="small muted">${esc(t.calUnderShort || t.calUnder)}</div></div>
          <div class="sub-card u-s90"><div class="bold u-s93">${redCnt}</div><div class="small muted">${esc(t.calOverShort || t.calOver)}</div></div>
        </div>
        <div class="row-between small muted u-s30">
          <span>${esc(t.streak)}: <b class="u-s26">${streak} ${esc(t.daysShort)}</b></span>
          ${(A.state.calMonth && A.state.calMonth !== today.slice(0, 7)) ? `<button class="pill u-s94" id="cal-jump-today">${esc(t.todayShort)}</button>` : ''}
          <span><b class="u-s44">★</b> ${starCnt}</span>
        </div>
        <div class="cal-weekdays">${t.weekdays.map(w => `<div>${esc(w)}</div>`).join('')}</div>
        <div class="cal-grid">${cells.join('')}</div>
        <div class="small muted u-s95">
          <span class="pill"><b class="u-s42">●</b>&nbsp;${esc(t.calUnder)}</span>
          <span class="pill"><b class="u-s37">●</b>&nbsp;${esc(t.calGood)}</span>
          <span class="pill"><b class="u-s43">●</b>&nbsp;${esc(t.calOver)}</span>
          <span class="pill"><b class="u-s44">★</b>&nbsp;${esc(t.calStarNote)}</span>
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
    const pace = Core.computeWeightPace(A.state.weights, targetW, new Date());
    const adaptive = Core.computeAdaptiveTDEE(A.state.weights, A.state.days, prof);
    const storDiag = (A.storage && typeof A.storage.getDiagnostics === 'function') ? A.storage.getDiagnostics() : {};
    const daysSinceBackup = Math.floor((Date.now() - (A.state.lastManualBackupAt || Date.now())) / 86400000);
    const loggedCount = Object.keys(A.state.days).filter(k => (A.state.days[k].items || []).length > 0).length;
    const showBackupReminder = daysSinceBackup >= 14 && loggedCount >= 7;
    const hasPalPreset = t.palOptions.some(o => Number(o.v) === Number(prof.pal));
    const curDefVal = prof.age < ADULT_AGE ? 0 : (prof.deficitPct != null ? Number(prof.deficitPct) : 20);
    const hasDefPreset = t.deficitOptions.some(o => Number(o.v) === curDefVal);
    const fmtDeltaLbl = (s) => (s && s.length >= 2) ? `${round2(s[s.length-1].w - s[0].w) > 0 ? '+' : ''}${round2(s[s.length-1].w - s[0].w)} ${t.kg} (${t.deltaByLog})` : '';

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
        <div class="row-between u-s29">
          <div class="u-s80">
            <span class="bold u-s32">${esc(t.weightChart)}</span>
            <button type="button" class="info-btn" data-info="chart" title="${esc(t.infoChartTitle)}" aria-label="${esc(t.infoChartTitle)}">i</button>
          </div>
          <span id="prog-period-delta">${periodDelta !== null ? `<span class="pill ${(isGainGoal ? periodDelta>=0 : periodDelta<=0)?'pill-pos':'pill-neg'}">${esc(fmtDeltaLbl(series))}</span>` : ''}</span>
        </div>
        <div class="seg-4">
          ${[['7',t.scale7],['30',t.scale30],['90',t.scale90],['all',t.scaleAll]].map(([sc, lbl]) =>
            `<button type="button" class="seg-4-btn ${A.state.chartScale===sc?'active':''}" data-scale="${sc}">${esc(lbl)}</button>`
          ).join('')}
        </div>
        <div class="chart-wrap"><div class="chart-tooltip hidden" id="chart-tooltip"></div><canvas id="weight-chart-canvas"></canvas></div>
        <div class="row-between small muted u-s25">
          <span class="legend-item"><span class="legend-swatch raw"></span>${esc(t.rawWeightLine)}</span>
          <span class="legend-item"><span class="legend-swatch trend"></span>${esc(t.avg7Line)}</span>
          <span class="legend-item"><span class="legend-swatch goal"></span>${esc(t.targetLine)}</span>
        </div>
        <div class="stats-grid">
          <div class="stat-box"><div class="small muted">${esc(t.statStart)}</div><div class="stat-num">${startW}<span class="stat-unit">${t.kg}</span></div></div>
          <div class="stat-box"><div class="small muted">${esc(t.statCurrent)}</div><div class="stat-num u-s39">${curW}<span class="stat-unit">${t.kg}</span></div></div>
          <div class="stat-box"><div class="small muted">${esc(isGainGoal ? (A.state.lang === 'ru' ? 'Набрано' : 'Gained') : t.statLost)} <span class="pill-info-sm">${esc(t.fromStart)}</span></div><div class="stat-num ${(isGainGoal ? lost <= 0 : lost >= 0)?'txt-green':'txt-red'}">${Math.abs(lost) === 0 ? '' : (lost > 0 ? '-' : '+')}${Math.abs(lost)}<span class="stat-unit">${t.kg}</span></div></div>
          <div class="stat-box"><div class="small muted">${esc(t.statRemain)}</div><div class="stat-num">${remain}<span class="stat-unit">${t.kg}</span></div></div>
          <div class="stat-box"><div class="small muted">${esc(t.statAvgKcal)} <span class="pill-info-sm">${esc(t.avgExclToday)}</span></div><div class="stat-num">${fmtInt(fStats.avgKcal)}</div></div>
          <div class="stat-box"><div class="small muted">${esc(t.statAvgProt)}</div><div class="stat-num u-s39">${fStats.avgProt}<span class="stat-unit">${t.g}</span></div></div>
        </div>
        ${(!targets.isMinor) ? (pace ? `
          <div class="pace-bar">
            <span class="muted">${esc(t.paceLabel)}: <b class="${(isGainGoal ? pace.ratePerWeek >= 0 : pace.ratePerWeek <= 0) ? 'txt-green' : 'txt-red'}">${pace.ratePerWeek > 0 ? '+' : ''}${pace.ratePerWeek} ${esc(t.wkUnit)}</b></span>
            ${pace.etaWeeks != null ? `<span class="semibold u-s26">${esc(t.etaPrefix)} ${pace.etaWeeks} ${esc(pace.etaWeeks === 1 && A.state.lang === 'en' ? 'wk' : t.etaWeeks)}</span>` : ''}
          </div>` : `<div class="pace-bar"><span class="small muted">${esc(t.paceNeed14)}</span></div>`) : ''}
      </div>

      <div class="card">
        <div class="row-between u-s29">
          <div class="bold u-s32">${esc(t.nutritionChart)}</div>
          <span class="small muted">★ = ${esc(t.proteinPriority)}</span>
        </div>
        <div class="chart-wrap"><div class="chart-tooltip hidden" id="nutr-tooltip"></div><canvas id="nutrition-chart-canvas"></canvas></div>
        <div class="nutr-legend small muted">
          <span class="legend-item"><b class="u-s42">●</b>${esc(t.calUnderShort || t.calUnder)}</span>
          <span class="legend-item"><b class="u-s37">●</b>${esc(t.calGoodShort || t.calGood)}</span>
          <span class="legend-item"><b class="u-s43">●</b>${esc(t.calOverShort || t.calOver)}</span>
        </div>
      </div>

      <div class="card">
        <div class="bold u-s96">${esc(t.photoJourneyTitle)}</div>
        <div class="photo-slots-3 u-s30">${slotBox('start', t.stageStart)}${slotBox('mid', t.stageMid)}${slotBox('final', t.stageFinal)}</div>
        <button class="btn btn-ink u-s97" id="open-journey-btn">${esc(t.viewComparison)}</button>
      </div>

      <div class="card">
        <div class="bold u-s98">${esc(t.profileSettings)}</div>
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
          <div class="form-row"><label for="set-age">${esc(t.age)}</label><input type="number" inputmode="numeric" min="${MIN_AGE}" max="120" class="input" id="set-age" value="${prof.age}" /></div>
          <div class="form-row"><label for="set-height">${esc(t.height)}</label><input type="number" inputmode="numeric" class="input" id="set-height" value="${prof.height}" /></div>
        </div>
        <div class="grid-3">
          <div class="form-row"><label for="set-sw">${esc(t.startWeightLabel)}</label><input type="text" inputmode="decimal" class="input" id="set-sw" value="${prof.startWeight}" /></div>
          <div class="form-row"><label for="set-cw">${esc(t.curWeightLabel)}</label><input type="text" inputmode="decimal" class="input" id="set-cw" value="${curW}" /></div>
          <div class="form-row"><label for="set-tw">${esc(t.targetWeightLabel)}</label><input type="text" inputmode="decimal" class="input" id="set-tw" value="${prof.targetWeight}" /></div>
        </div>
        <div class="form-row">
          <label for="set-pal">${esc(t.activityLabel)}</label>
          <select class="select" id="set-pal">${t.palOptions.map(o => `<option value="${o.v}" ${Number(prof.pal)===o.v?'selected':''}>${esc(o.t)}</option>`).join('')}${hasPalPreset ? '' : `<option value="${prof.pal}" selected>×${prof.pal} (${A.state.lang==='ru'?'по тренду / свой':'custom / trend'})</option>`}</select>
          <div class="small muted u-s31">${esc(t.activityHint)}</div>
        </div>
        <div class="form-row"><label for="set-def">${esc(t.deficitLabel)}</label><select class="select" id="set-def" ${prof.age < ADULT_AGE ? 'disabled' : ''}>${t.deficitOptions.map(o => `<option value="${o.v}" ${curDefVal===o.v?'selected':''}>${esc(o.t)}</option>`).join('')}${hasDefPreset ? '' : `<option value="${curDefVal}" selected>-${curDefVal}%</option>`}</select>
          <div class="small ${prof.age < ADULT_AGE ? '' : 'hidden'} u-s59" id="set-minor-hint">${esc(t.minorLockHint)}</div></div>

        <div class="form-row">
          <div class="row-between u-s60">
            <span class="u-s99">
              <span class="small muted semibold">${esc(t.proteinRateLabel)}</span>
              <button type="button" class="info-btn" data-info="protein" title="${esc(t.infoProtTitle)}" aria-label="${esc(t.infoProtTitle)}">i</button>
            </span>
            <span class="pill u-s61" id="set-prate-val">${prof.proteinPerKg} ${t.g}/${t.kg}</span>
          </div>
          <input type="range" class="px-range" min="0.8" max="2.2" step="0.1" value="${prof.proteinPerKg}" id="set-prate" aria-label="${esc(t.proteinRateLabel)}" />
          <div class="u-s100" id="set-p-presets">
            ${[1.0, 1.2, 1.6, 1.8, 2.0].map(v => `<button type="button" class="chip ${Number(prof.proteinPerKg)===v?'active':''} u-s101" data-pr="${v}">${v.toFixed(1)}</button>`).join('')}
          </div>
          <div class="small muted u-s31">${esc(t.proteinPresetsHint)}</div>
        </div>

        <label class="toggle-row">
          <span class="small semibold u-s63">${esc(t.useTargetWeightProt)} <span class="muted">(${esc(t.bmiLabel)}: ${targets.bmi})</span></span>
          <span class="toggle-switch">
            <input type="checkbox" id="set-ptarget" ${prof.useTargetForProtein?'checked':''} />
            <span class="toggle-track"><span class="toggle-knob"></span></span>
          </span>
        </label>
        <div class="sub-card small u-s30" id="set-targets-preview">
          <div>${A.state.lang === 'ru' ? 'Баз. обмен (BMR)' : 'BMR'}: <b>${fmtInt(targets.bmr)}</b> · ${A.state.lang === 'ru' ? 'Норма (TDEE)' : 'TDEE'}: <b>${fmtInt(targets.tdee)}</b> · ${esc(t.goal)}: <b class="u-s37">${fmtInt(targets.targetKcal)} ${t.kcal}</b></div>
          <div class="u-s31" id="set-macros-preview">${t.pShort}: <b class="u-s39">${targets.proteinG}${t.g}</b> · ${t.fShort}: <b>${targets.fatG}${t.g}</b> · ${t.cShort}: <b>${targets.carbG}${t.g}</b></div>
          ${targets.floorClamped ? `<div class="u-s102">${esc(t.floorNote)}</div>` : ''}
          ${targets.belowBmrWarning ? `<div class="u-s103">${esc(t.bmrWarn)}</div>` : ''}
        </div>
        ${(!targets.isMinor) ? `
        <div class="sub-card small adaptive-card">
          <div class="row-between">
            <b>${esc(t.adaptiveTitle)}</b>
            ${adaptive.ready ? `<span class="pill">${fmtInt(adaptive.estimatedTdee)} ${t.kcal}</span>` : ''}
          </div>
          ${adaptive.ready ? `
            <div class="u-s31 muted">${A.state.lang==='ru' ? `За ${adaptive.spanDays} дн. (${adaptive.loggedDays} полн. дн. еды, ср. ${fmtInt(adaptive.avgIntake)} ккал, темп ${adaptive.ratePerWeek>0?'+':''}${adaptive.ratePerWeek} кг/нед). По формуле: ${fmtInt(adaptive.formulaTdee)} ккал.` : `${adaptive.spanDays}d window (${adaptive.loggedDays} full days, avg ${fmtInt(adaptive.avgIntake)} kcal, pace ${adaptive.ratePerWeek>0?'+':''}${adaptive.ratePerWeek} kg/wk). Formula: ${fmtInt(adaptive.formulaTdee)} kcal.`}</div>
            <div class="u-s31 muted">${esc(t.adaptiveNote)}</div>
            ${Math.abs(adaptive.impliedPal - Number(prof.pal)) >= 0.05 ? `<button type="button" class="btn btn-sm u-s30" id="btn-apply-adaptive">${esc(t.adaptiveApplyBtn)} ×${adaptive.impliedPal}</button>` : ''}
          ` : `<div class="u-s31 muted">${esc(adaptive.reason === 'stale' ? (A.state.lang==='ru' ? 'Нет свежих взвешиваний (последнее старше 21 дн.)' : 'No recent weigh-ins (latest older than 21 days)') : ((adaptive.daysRemaining === 0 && adaptive.weighInsRemaining === 0 && adaptive.foodDaysRemaining === 0 && adaptive.balancedHalves === false) ? t.adaptiveUnbalancedHint : (A.state.lang==='ru' ? `${t.adaptiveNotReady} (${adaptive.spanDays||0}/14 дн. · ${adaptive.weighIns||0}/6 вес · ${adaptive.loggedDays||0}/${(adaptive.loggedDays||0)+(adaptive.foodDaysRemaining||0)} еда)` : `${t.adaptiveNotReady} (${adaptive.spanDays||0}/14 d · ${adaptive.weighIns||0}/6 wt · ${adaptive.loggedDays||0}/${(adaptive.loggedDays||0)+(adaptive.foodDaysRemaining||0)} food)`)))}</div>`}
        </div>` : ''}
        <button class="btn btn-ink u-s97" id="set-save-btn">${esc(t.recalcApply)}</button>
      </div>

      <div class="card">
        <div class="u-s104">
          <span class="u-s105">${ICONS.shield(17)}</span>
          <div class="bold u-s32">${esc(t.backupTitle)}</div>
        </div>
        <div class="small muted u-s30">${esc(t.backupProtected)}</div>
        ${storDiag.lastLsError ? `<div class="sub-card small stor-err">${esc(t.lsQuotaWarn)}</div>` : ''}
        ${(storDiag.lastNativeStateError || storDiag.lastNativePhotosError) ? `<div class="sub-card small stor-err">${esc(t.nativeBackupWarn)}</div>` : ''}
        ${storDiag.idbTimedOut ? `<div class="sub-card small stor-err">${esc(A.state.lang==='ru' ? 'IndexedDB временно недоступна (таймаут). Перезапустите приложение или сделайте экспорт JSON.' : 'IndexedDB timed out. Restart the app or export a JSON backup.')}</div>` : ''}
        ${storDiag.photosLoaded === false ? `<div class="sub-card small stor-err">${esc(t.photosNotLoadedWarn)}</div>` : ''}
        ${showBackupReminder ? `<div class="sub-card small u-s106"><span>${esc(t.backupRemindText)}</span><button type="button" class="btn btn-sm btn-ink u-s107" id="btn-backup-quick">${esc(t.backupQuickBtn)}</button></div>` : ''}
        <div class="u-s41">
          <button class="btn btn-ink" id="btn-export">${esc(t.exportBtn)}</button>
          <button class="btn" id="btn-import">${esc(t.importBtn)}</button>
          <button class="btn btn-danger" id="btn-reset">${esc(t.resetBtn)}</button>
        </div>
      </div>

      <div class="card u-s46">
        <div class="bold u-s85">${esc(t.aboutDev)}</div>
        <div class="small muted u-s58">${esc(t.aboutDesc)}</div>
        <div class="author-links">
          <a href="https://youtube.com/@slavasayver" target="_blank" rel="noopener noreferrer" class="author-link-btn">
            ${ICONS.youtube(15)} <span>YouTube</span>
          </a>
          <a href="https://t.me/slavasayver" target="_blank" rel="noopener noreferrer" class="author-link-btn">
            ${ICONS.telegram(15)} <span>Telegram</span>
          </a>
        </div>
        <div class="small muted u-s108">${esc(t.aboutDisclaimer)}</div>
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
        if (pdEl) pdEl.innerHTML = pd !== null ? `<span class="pill ${(isGainGoal ? pd>=0 : pd<=0)?'pill-pos':'pill-neg'}">${esc(fmtDeltaLbl(s2))}</span>` : '';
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
    const setMacrosPrev = document.getElementById('set-macros-preview');
    const syncPrate = val => {
      prRange.value = val;
      document.getElementById('set-prate-val').textContent = `${val} ${t.g}/${t.kg}`;
      el.querySelectorAll('[data-pr]').forEach(b => b.classList.toggle('active', Number(b.getAttribute('data-pr')) === Number(val)));
      if (setMacrosPrev) {
        const pTg = calcTargets({ ...prof, proteinPerKg: Number(val) || prof.proteinPerKg, useTargetForProtein: document.getElementById('set-ptarget').checked });
        setMacrosPrev.innerHTML = `${t.pShort}: <b class="u-s39">${pTg.proteinG}${t.g}</b> · ${t.fShort}: <b>${pTg.fatG}${t.g}</b> · ${t.cShort}: <b>${pTg.carbG}${t.g}</b>`;
      }
    };
    prRange.oninput = e => syncPrate(e.target.value);
    el.querySelectorAll('[data-pr]').forEach(b => { b.onclick = () => syncPrate(b.getAttribute('data-pr')); });
    const ptChk = document.getElementById('set-ptarget');
    if (ptChk) ptChk.onchange = () => syncPrate(prRange.value);

    const setAgeEl = document.getElementById('set-age');
    const setDefEl = document.getElementById('set-def');
    const setMinorHint = document.getElementById('set-minor-hint');
    let lastAdultDefVal = setDefEl && Number(setDefEl.value) > 0 ? setDefEl.value : String(curDefVal > 0 ? curDefVal : 20);
    if (setDefEl) {
      setDefEl.onchange = () => { if (!setDefEl.disabled && Number(setDefEl.value) >= 0) lastAdultDefVal = setDefEl.value; };
    }
    if (setAgeEl && setDefEl) {
      setAgeEl.oninput = () => {
        const a = parseNum(setAgeEl.value);
        const minorOrInvalid = !Number.isFinite(a) || a <= 0 || Math.floor(a) < ADULT_AGE;
        if (minorOrInvalid) {
          if (!setDefEl.disabled) lastAdultDefVal = setDefEl.value;
          setDefEl.value = '0';
        } else if (setDefEl.disabled) {
          setDefEl.value = lastAdultDefVal;
        }
        setDefEl.disabled = minorOrInvalid;
        if (setMinorHint) setMinorHint.classList.toggle('hidden', !minorOrInvalid);
      };
    }

    document.getElementById('set-save-btn').onclick = () => {
      const actSex = el.querySelector('[data-setsex].active');
      const nextSex = actSex ? actSex.getAttribute('data-setsex') : prof.sex;
      const rawEnteredAge = parseNum(document.getElementById('set-age').value);
      if (!Number.isFinite(rawEnteredAge) || rawEnteredAge <= 0 || rawEnteredAge > 120) {
        A.showToast(rawEnteredAge > 120 ? (A.state.lang === 'ru' ? 'Возраст: 16–120 лет' : 'Age: 16–120') : T().ageMinErr, null, 3800);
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
      prof.sex = nextSex === 'F' ? 'F' : 'M';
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
    const applyAdaptBtn = document.getElementById('btn-apply-adaptive');
    if (applyAdaptBtn && adaptive.ready) {
      applyAdaptBtn.onclick = () => {
        prof.pal = clamp(adaptive.impliedPal, 1.1, 2.5);
        const tk = todayISO();
        if (A.state.days[tk] && Array.isArray(A.state.days[tk].items) && A.state.days[tk].items.length > 0) A.stampDayTargets(A.state.days[tk], true);
        A.saveState(true, true); A.renderAll(); A.showToast(`${t.adaptiveApplied} (×${prof.pal})`);
      };
    }
    document.getElementById('btn-export').onclick = exportBackup;
    const quickExp = document.getElementById('btn-backup-quick'); if (quickExp) quickExp.onclick = exportBackup;
    document.getElementById('btn-import').onclick = () => { const inp = document.getElementById('backup-file-input'); inp.value = ''; inp.click(); };
    document.getElementById('btn-reset').onclick = () => {
      A.confirmModal(t.resetConfirm, async () => {
        try {
          const rr = await A.storage.resetAll();
          if (rr && rr.ok === false) {
            const errs = Array.isArray(rr.errors) ? rr.errors : [];
            const clearedState = !errs.includes('lsRemove') && !errs.includes('idbClear_appState');
            if (clearedState) { A.resetInMemoryState(); A.applyTheme(); A.renderAll(); A.showOnboarding(); }
            A.showToast(T().resetErr, null, 5200);
            return;
          }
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
        const stIn = data && typeof data === 'object' && !Array.isArray(data) ? data.state : null;
        const prIn = stIn && typeof stIn === 'object' && !Array.isArray(stIn) ? stIn.profile : null;
        const _ageN = prIn ? parseNum(prIn.age) : NaN;
        const _cwN = prIn ? parseNum(prIn.currentWeight) : NaN;
        const _hN = prIn ? parseNum(prIn.height) : NaN;
        const _swN = prIn ? parseNum(prIn.startWeight) : NaN;
        const hasValidPr = Boolean(prIn && typeof prIn === 'object' && !Array.isArray(prIn) && (prIn.sex === 'M' || prIn.sex === 'F' || (Number.isFinite(_ageN) && _ageN > 0 && _ageN <= 120) || (Number.isFinite(_cwN) && _cwN >= 25 && _cwN <= 350) || (Number.isFinite(_hN) && _hN >= 120 && _hN <= 240) || (Number.isFinite(_swN) && _swN >= 25 && _swN <= 350)));
        const validTypes = stIn && (stIn.days == null || (typeof stIn.days === 'object' && !Array.isArray(stIn.days))) && (stIn.weights == null || (typeof stIn.weights === 'object' && !Array.isArray(stIn.weights))) && (stIn.customFoods == null || Array.isArray(stIn.customFoods));
        if (!hasValidPr || !validTypes || typeof stIn.onboarded !== 'boolean') throw new Error('bad');
        const nextState = A.mergeState(stIn);
        const nextPhotos = sanitizePhotos(data.photos);
        const diagPre = (A.storage && typeof A.storage.getDiagnostics === 'function') ? A.storage.getDiagnostics() : {};
        const hadLoadedPhotos = diagPre.photosLoaded !== false;
        const hasCurrentPhotos = Object.keys(A.photos || {}).length > 0;
        const hasNextPhotos = Object.keys(nextPhotos).length > 0;
        const confirmMsg = !hadLoadedPhotos
          ? (A.state.lang === 'ru' ? `${T().importConfirm} Текущие фото не были прочитаны и будут перезаписаны.` : `${T().importConfirm} Existing photos could not be read and will be overwritten.`)
          : ((hasCurrentPhotos && !hasNextPhotos)
              ? (A.state.lang === 'ru' ? `${T().importConfirm} Текущие фото прогресса также будут удалены.` : `${T().importConfirm} Existing progress photos will also be cleared.`)
              : T().importConfirm);
        A.confirmModal(confirmMsg, async () => {
          const prevPhotos = A.photos;
          let nativePhotoWarn = false;
          try {
            if (typeof A.storage.replacePhotosAtomic === 'function') {
              try {
                await A.storage.replacePhotosAtomic(nextPhotos, prevPhotos);
              } catch (phErr) {
                if (phErr && phErr.code === 'RESET_IN_PROGRESS') return;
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
            const saveRes = A.storage.saveState(nextState, true);
            if (saveRes && saveRes.skippedReset) return;
            const idbOk = await saveRes.idbOkPromise;
            if (!saveRes.lsOk && !idbOk) {
              if (hadLoadedPhotos && typeof A.storage.replacePhotosAtomic === 'function') {
                try { await A.storage.replacePhotosAtomic(prevPhotos, nextPhotos); } catch (rbErr) { if (A.logWarn) A.logWarn('importPhotoRollback', rbErr); }
              }
              throw new Error('state persist failed');
            }
            A.state = nextState;
            A.photos = nextPhotos;
            A.applyTheme(); A.flashStatusSaved(false); A.renderAll();
            A.showToast((!saveRes.lsOk || !idbOk || nativePhotoWarn) ? T().importPartialWarn : T().importOk, null, (!saveRes.lsOk || !idbOk || nativePhotoWarn) ? 5000 : null);
          } catch (impErr) {
            if (impErr && impErr.code === 'RESET_IN_PROGRESS') return;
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
