// Check Save — UI Module: food
(function (root) {
  'use strict';
  root.CheckSaveModules = root.CheckSaveModules || {};
  root.CheckSaveModules.food = function (A) {
    const { T, Core, esc, round1, clamp, finiteOr, parseNum, formatCountNum, formatUnitLabel, formatApproxUnits, compileFoodQuery, scoreFoodMatch, computeRecipeMacros, sanitizeCustomFoods, MAX_FOOD_GRAMS, MAX_MACRO_PER_100G, MAX_KCAL_PER_100G, nowTimeStr, uid, isValidTime, calcTargets } = A;

  function getAllFoods() { return [...(A.state.customFoods || []), ...(Array.isArray(window.FOOD_DB) ? window.FOOD_DB : [])]; }
  function getDayData(dateStr) {
    if (!A.state.days[dateStr]) return { mealTimes: { breakfast: '08:30', lunch: '13:30', snacks: '16:30', dinner: '19:30' }, items: [] };
    const d = A.state.days[dateStr];
    if (!d.mealTimes) d.mealTimes = { breakfast: '08:30', lunch: '13:30', snacks: '16:30', dinner: '19:30' };
    if (!Array.isArray(d.items)) d.items = [];
    return d;
  }
  function ensureDay(dateStr) {
    if (!A.state.days[dateStr]) A.state.days[dateStr] = { mealTimes: { breakfast: '08:30', lunch: '13:30', snacks: '16:30', dinner: '19:30' }, items: [] };
    const d = A.state.days[dateStr];
    if (!d.mealTimes) d.mealTimes = { breakfast: '08:30', lunch: '13:30', snacks: '16:30', dinner: '19:30' };
    if (!Array.isArray(d.items)) d.items = [];
    return d;
  }
  function stampDayTargets(day, force = false) {
    if (!day) return;
    if (!day.targets || force) {
      const tg = calcTargets();
      day.targets = { targetKcal: tg.targetKcal, proteinG: tg.proteinG, deficitPct: tg.defPct, minSafe: tg.minSafe, isMinor: tg.isMinor };
    }
  }
  function calcEntryMacros(item) { return Core.calcEntryMacros(item); }
  function sumDayMacros(dateStr) { return Core.sumDayMacros(A.state.days, dateStr); }
  function getDayStatus(dateStr, targets = calcTargets()) { return Core.getDayStatus(A.state.days, dateStr, targets); }
  function foodName(f) { return A.state.lang === 'ru' ? (f.ru || f.en) : (f.en || f.ru); }
  function pushRecent(id) { A.state.recent = [id, ...A.state.recent.filter(x => x !== id)].slice(0, 25); }
  function toggleFav(id) { A.state.favorites = A.state.favorites.includes(id) ? A.state.favorites.filter(x => x !== id) : [id, ...A.state.favorites]; A.saveState(true); }

  function deleteFoodWithUndo(dateStr, entryUid, onAfter) {
    const day = ensureDay(dateStr);
    const idx = day.items.findIndex(x => x.uid === entryUid);
    if (idx === -1) return;
    const removed = { ...day.items[idx] };
    day.items.splice(idx, 1);
    A.saveState(true);
    if (onAfter) onAfter();
    const shortName = foodName(removed).length > 24 ? foodName(removed).slice(0, 23).trim() + '…' : foodName(removed);
    A.showToast(`${T().deletedToast}: ${shortName}`, () => {
      const targetDay = ensureDay(dateStr);
      targetDay.items.splice(Math.min(idx, targetDay.items.length), 0, removed);
      A.saveState(true);
      if (onAfter) onAfter();
    });
  }

  function openFoodPicker(dateStr, mealKey, onDone, savedState = null) {
    const t = T();
    let mode = (savedState && savedState.mode) || 'all';
    let cat = (savedState && savedState.cat) || 'all';
    let query = (savedState && savedState.query) || '';
    let showLimit = (savedState && savedState.showLimit) || 70;
    let lastModeRendered = null;

    const syncCategoriesBar = () => {
      const catMap = mode === 'dish' ? t.catsDish : (mode === 'exact' ? t.catsExact : null);
      const catsEl = document.getElementById('pk-cats');
      if (!catMap) {
        catsEl.classList.add('hidden');
        catsEl.innerHTML = '';
        lastModeRendered = mode;
        return;
      }
      catsEl.classList.remove('hidden');
      if (lastModeRendered !== mode) {
        catsEl.innerHTML = Object.entries(catMap).map(([k, lbl]) => `<button class="chip ${cat===k?'active':''}" data-cat="${esc(k)}">${esc(lbl)}</button>`).join('');
        catsEl.classList.remove('view-fade'); void catsEl.offsetWidth; catsEl.classList.add('view-fade');
        catsEl.querySelectorAll('[data-cat]').forEach(b => {
          b.onclick = () => {
            cat = b.getAttribute('data-cat'); showLimit = 70;
            catsEl.querySelectorAll('[data-cat]').forEach(x => x.classList.toggle('active', x === b));
            if (b.scrollIntoView) b.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
            renderPickerList();
          };
        });
        const act = catsEl.querySelector('[data-cat].active');
        if (act && act.scrollIntoView) act.scrollIntoView({ behavior: 'auto', inline: 'center', block: 'nearest' });
        lastModeRendered = mode;
      } else {
        catsEl.querySelectorAll('[data-cat]').forEach(x => x.classList.toggle('active', x.getAttribute('data-cat') === cat));
      }
    };

    const renderPickerList = (animateList = true) => {
      syncCategoriesBar();
      const all = getAllFoods(), q = query.trim();
      const favSet = new Set(A.state.favorites);
      const recentRank = new Map();
      for (let i = 0; i < A.state.recent.length; i++) recentRank.set(A.state.recent[i], i);
      const customIdSet = new Set((A.state.customFoods || []).map(cf => cf.id));
      const scoped = all.filter(item => {
        if (mode === 'exact' && item.mode !== 'exact') return false;
        if (mode === 'dish' && item.mode !== 'dish') return false;
        if (mode === 'fav' && !favSet.has(item.id)) return false;
        if (mode === 'recent' && !recentRank.has(item.id)) return false;
        if (cat !== 'all' && item.cat !== cat) return false;
        return true;
      });
      let list = q ? (Core.filterFoodsTwoPass ? Core.filterFoodsTwoPass(scoped, q) : (compileFoodQuery(q) ? scoped.filter(compileFoodQuery(q)) : [])) : scoped;
      if (mode === 'recent' && !q) {
        list.sort((a, b) => (recentRank.get(a.id) ?? 999) - (recentRank.get(b.id) ?? 999));
      } else if (mode === 'all' && !q && (favSet.size > 0 || recentRank.size > 0)) {
        list.sort((a, b) => {
          const af = favSet.has(a.id) ? 0 : 1, bf = favSet.has(b.id) ? 0 : 1;
          if (af !== bf) return af - bf;
          const ar = recentRank.has(a.id) ? recentRank.get(a.id) : 999;
          const br = recentRank.has(b.id) ? recentRank.get(b.id) : 999;
          return ar - br;
        });
      } else if (q) {
        list = list
          .map(item => ({ item, s: scoreFoodMatch(item, q, A.state.lang, favSet.has(item.id), recentRank.has(item.id) ? recentRank.get(item.id) : -1) }))
          .sort((a, b) => b.s - a.s)
          .map(x => x.item);
      }

      document.getElementById('pk-count').textContent = `${t.foundCount}: ${list.length}`;
      const listEl = document.getElementById('pk-list');
      const bodyEl = document.getElementById('pk-body');
      if (!list.length) { listEl.innerHTML = `<div class="sub-card muted u-s1">${esc(t.noMatches)}</div>`; return; }

      listEl.innerHTML = list.slice(0, showLimit).map(item => {
        const isFav = favSet.has(item.id);
        const isCustom = customIdSet.has(item.id);
        const firstUnit = (item.mode === 'exact' && Array.isArray(item.units) && item.units.length) ? item.units[0] : null;
        let metaHtml = '';
        if (firstUnit) {
          const uShort = A.state.lang === 'ru' ? (firstUnit.shortRu || 'шт') : (firstUnit.shortEn || 'pc');
          const uKcal = Math.round(item.kcal * firstUnit.g / 100);
          const uProt = round1(item.p * firstUnit.g / 100);
          const gStr = formatCountNum(firstUnit.g);
          metaHtml = `
            <span>1 ${esc(uShort)} ≈ ${gStr} ${t.g} · ${uKcal} ${t.kcal}</span>
            <span class="pill u-s2">${t.pShort} ${uProt}${t.g}</span>
            <span class="picker-unit-sub">(100${t.g}: ${item.kcal})</span>`;
        } else {
          const tag = item.mode === 'dish' ? (A.state.lang==='ru'?'Блюдо':'Dish') : `100 ${t.g}`;
          metaHtml = `
            <span>${tag} · ${item.kcal} ${t.kcal}</span>
            <span class="pill u-s2">${t.pShort} ${item.p}${t.g}</span>`;
        }
        return `
          <div class="picker-item">
            <button type="button" class="picker-main-btn" data-pick="${esc(item.id)}">
              <div class="semibold u-s3">${esc(foodName(item))}</div>
              <div class="small muted u-s4">
                ${metaHtml}
              </div>
            </button>
            <div class="picker-actions">
              ${isCustom ? `<button type="button" class="food-del-btn" data-edit-custom="${esc(item.id)}" title="${esc(t.editCustomBtn)}" aria-label="${esc(t.editCustomBtn)}">✎</button><button type="button" class="food-del-btn" data-del-custom="${esc(item.id)}" title="${esc(t.delCustomBtn)}" aria-label="${esc(t.delCustomBtn)}">×</button>` : ''}
              <button type="button" class="fav-btn ${isFav ? 'is-fav' : ''}" data-fav="${esc(item.id)}" aria-label="${esc(t.modeFav)}" aria-pressed="${isFav ? 'true' : 'false'}">★</button>
            </div>
          </div>`;
      }).join('') + (list.length > showLimit ? `<button class="btn u-s5" id="pk-more">${esc(t.showMore)} (${list.length - showLimit})</button>` : '');

      if (animateList) { listEl.classList.remove('view-fade'); void listEl.offsetWidth; listEl.classList.add('view-fade'); }

      listEl.querySelectorAll('[data-fav]').forEach(b => { b.onclick = e => { e.stopPropagation(); toggleFav(b.getAttribute('data-fav')); renderPickerList(false); }; });
      listEl.querySelectorAll('[data-edit-custom]').forEach(b => {
        b.onclick = e => {
          e.stopPropagation();
          const cid = b.getAttribute('data-edit-custom');
          const existing = (A.state.customFoods || []).find(cf => cf.id === cid);
          if (!existing) return;
          const curState = { mode, cat, query, showLimit, scrollTop: bodyEl ? bodyEl.scrollTop : 0 };
          openCustomFoodModal(() => openFoodPicker(dateStr, mealKey, onDone, curState), existing, () => openFoodPicker(dateStr, mealKey, onDone, curState));
        };
      });
      listEl.querySelectorAll('[data-del-custom]').forEach(b => {
        b.onclick = e => {
          e.stopPropagation();
          const cid = b.getAttribute('data-del-custom');
          const idx = (A.state.customFoods || []).findIndex(cf => cf.id === cid);
          if (idx === -1) return;
          const removed = A.state.customFoods[idx];
          const favIdx = A.state.favorites.indexOf(cid);
          const recIdx = A.state.recent.indexOf(cid);
          const usedInRecipes = (A.state.customFoods || []).some(cf => cf.id !== cid && Array.isArray(cf.ingredients) && cf.ingredients.some(ing => ing.id === cid));
          A.state.customFoods.splice(idx, 1);
          A.state.favorites = A.state.favorites.filter(id => id !== cid);
          A.state.recent = A.state.recent.filter(id => id !== cid);
          A.saveState(true);
          renderPickerList(false);
          const nm = foodName(removed);
          const delMsg = `${t.deletedToast}: ${nm.length > 22 ? nm.slice(0, 21).trim() + '…' : nm}` + (usedInRecipes ? (A.state.lang === 'ru' ? ' (используется в рецепте)' : ' (used in a recipe)') : '');
          A.showToast(delMsg, () => {
            A.state.customFoods.splice(Math.min(idx, A.state.customFoods.length), 0, removed);
            if (favIdx >= 0 && !A.state.favorites.includes(cid)) A.state.favorites.splice(Math.min(favIdx, A.state.favorites.length), 0, cid);
            if (recIdx >= 0 && !A.state.recent.includes(cid)) A.state.recent.splice(Math.min(recIdx, A.state.recent.length), 0, cid);
            A.saveState(true);
            renderPickerList(false);
          });
        };
      });
      listEl.querySelectorAll('[data-pick]').forEach(el => {
        const pick = () => {
          const food = all.find(x => x.id === el.getAttribute('data-pick'));
          const curState = { mode, cat, query, showLimit, scrollTop: bodyEl ? bodyEl.scrollTop : 0 };
          if (food) openAddFoodDetail(dateStr, mealKey, food, onDone, null, () => openFoodPicker(dateStr, mealKey, onDone, curState));
        };
        el.onclick = pick;
        el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
      });
      const more = document.getElementById('pk-more');
      if (more) more.onclick = () => { showLimit += 100; renderPickerList(false); };
    };

    A.openModal(`
      <div class="modal-head">
        <div class="bold u-s6">${esc(t.meals[mealKey])}</div>
        <div class="u-s7">
          <button class="btn btn-sm btn-ink" id="pk-custom-btn">${esc(t.addCustom)}</button>
          <button type="button" class="btn btn-icon u-s8" id="pk-close" aria-label="${esc(t.cancel)}">×</button>
        </div>
      </div>
      <div class="u-s9">
        <input type="search" class="input" id="pk-search" value="${esc(query)}" placeholder="${esc(t.searchFood)}" />
        <div class="h-scroll" id="pk-modes">
          <button class="chip ${mode==='all'?'active':''}" data-mode="all">${esc(t.modeAll)}</button>
          <button class="chip ${mode==='recent'?'active':''}" data-mode="recent">${esc(t.modeRecent)}</button>
          <button class="chip ${mode==='fav'?'active':''}" data-mode="fav">★ ${esc(t.modeFav)}</button>
          <button class="chip ${mode==='exact'?'active':''}" data-mode="exact">${esc(t.modeExact)}</button>
          <button class="chip ${mode==='dish'?'active':''}" data-mode="dish">${esc(t.modeDish)}</button>
        </div>
        <div class="h-scroll hidden" id="pk-cats"></div>
        <div class="small muted" id="pk-count"></div>
      </div>
      <div class="modal-body u-s10" id="pk-body">
        <div id="pk-list"></div>
      </div>`, false);

    document.getElementById('pk-close').onclick = A.closeModal;
    document.getElementById('pk-custom-btn').onclick = () => {
      const backState = { mode, cat, query, showLimit, scrollTop: document.getElementById('pk-body') ? document.getElementById('pk-body').scrollTop : 0 };
      openCustomFoodModal(
        created => openFoodPicker(dateStr, mealKey, onDone, { mode: (created && created.mode) || 'all', cat: 'all', query: '', showLimit: 70, scrollTop: 0 }),
        null,
        () => openFoodPicker(dateStr, mealKey, onDone, backState)
      );
    };
    const searchEl = document.getElementById('pk-search');
    let searchTimer = null;
    searchEl.oninput = () => {
      query = searchEl.value; showLimit = 70;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { if (document.getElementById('pk-list')) renderPickerList(false); }, 60);
    };
    document.getElementById('pk-modes').querySelectorAll('[data-mode]').forEach(btn => {
      btn.onclick = () => {
        mode = btn.getAttribute('data-mode'); cat = 'all'; showLimit = 70;
        document.getElementById('pk-modes').querySelectorAll('[data-mode]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        if (btn.scrollIntoView) btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        renderPickerList(true);
      };
    });
    renderPickerList(false);
    if (savedState && savedState.scrollTop) {
      const bodyEl = document.getElementById('pk-body');
      if (bodyEl) bodyEl.scrollTop = savedState.scrollTop;
    }
    const isCoarsePtr = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    if (!savedState && !isCoarsePtr) setTimeout(() => { if (document.getElementById('pk-search') === searchEl) searchEl.focus(); }, 80);
  }

  function entryPortionText(it) {
    if (A.state.lang === 'ru' && it.portionRu) return it.portionRu;
    if (A.state.lang === 'en' && it.portionEn) return it.portionEn;
    if (it.portionLabel && it.foodId) {
      const dbFood = getAllFoods().find(f => f.id === it.foodId);
      if (dbFood && Array.isArray(dbFood.portions)) {
        const found = dbFood.portions.find(q => q.ru === it.portionLabel || q.en === it.portionLabel);
        if (found) return A.state.lang === 'ru' ? found.ru : found.en;
      }
    }
    return it.portionLabel || '';
  }

  function openAddFoodDetail(dateStr, mealKey, food, onDone, existingEntry = null, onBack = null) {
    const t = T(), isRu = A.state.lang === 'ru';
    const isDish = food.mode === 'dish' && Array.isArray(food.portions) && food.portions.length > 0;
    const units = (!isDish && Array.isArray(food.units) && food.units.length > 0) ? food.units : [];
    const hasUnits = units.length > 0;
    const defIdx = isDish ? Math.min(1, food.portions.length - 1) : 0;

    let activeUnitIdx = hasUnits ? 0 : -1; // -1 means grams mode
    let unitCount = 1;
    let grams = existingEntry ? existingEntry.grams : (isDish ? food.portions[defIdx].g : (hasUnits ? Math.max(1, Math.round(units[0].g)) : 100));
    let selPortionRu = existingEntry ? (existingEntry.portionRu || (isDish && existingEntry.portionLabel ? (food.portions.find(q => q.ru===existingEntry.portionLabel || q.en===existingEntry.portionLabel)?.ru || existingEntry.portionLabel) : '')) : (isDish ? food.portions[defIdx].ru : '');
    let selPortionEn = existingEntry ? (existingEntry.portionEn || (isDish && existingEntry.portionLabel ? (food.portions.find(q => q.ru===existingEntry.portionLabel || q.en===existingEntry.portionLabel)?.en || existingEntry.portionLabel) : '')) : (isDish ? food.portions[defIdx].en : '');
    let timeVal = existingEntry ? existingEntry.time : (mealKey === 'snacks' ? nowTimeStr() : (getDayData(dateStr).mealTimes[mealKey] || nowTimeStr()));

    // Restore exact unit & count when editing an existing entry
    if (existingEntry && hasUnits) {
      const pTxt = (existingEntry.portionRu || existingEntry.portionEn || existingEntry.portionLabel || '');
      let matched = -1;
      const mCnt = pTxt.match(/^([0-9]+(?:[.,][0-9]+)?)\s+(.+?)\s*(?:\(|$)/);
      if (mCnt) {
        const parsedCnt = Number(mCnt[1].replace(',', '.'));
        const unitToken = mCnt[2].trim().toLowerCase();
        for (let i = 0; i < units.length; i++) {
          const u = units[i];
          const sr = String(u.shortRu || '').trim().toLowerCase();
          const se = String(u.shortEn || '').trim().toLowerCase();
          if ((sr && unitToken === sr) || (se && unitToken === se)) {
            const estG = Math.round(parsedCnt * u.g);
            if (Math.abs(estG - existingEntry.grams) <= Math.max(2, u.g * 0.08)) {
              matched = i;
              unitCount = parsedCnt;
              break;
            }
          }
        }
      }
      if (matched === -1) activeUnitIdx = -1; // edited as custom grams
      else activeUnitIdx = matched;
    } else if (!existingEntry && hasUnits) {
      const u0 = units[0];
      unitCount = (Array.isArray(u0.quick) && u0.quick.includes(1)) ? 1 : (u0.quick && u0.quick[0] ? u0.quick[0] : 1);
      grams = Math.max(1, Math.round(unitCount * u0.g));
      selPortionRu = formatUnitLabel(unitCount, u0, 'ru');
      selPortionEn = formatUnitLabel(unitCount, u0, 'en');
    }

    const renderUnitControlsHtml = () => {
      if (!hasUnits) return '';
      const modeChips = units.map((u, i) => {
        const lbl = isRu ? u.ru : u.en;
        return `<button type="button" class="chip ${activeUnitIdx === i ? 'active' : ''}" data-uidx="${i}">${esc(lbl)} · ${formatCountNum(u.g)} ${t.g}</button>`;
      }).join('') + `<button type="button" class="chip ${activeUnitIdx === -1 ? 'active' : ''}" data-uidx="-1">${esc(t.gramsModeChip)}</button>`;

      if (activeUnitIdx >= 0) {
        const u = units[activeUnitIdx];
        const uShort = isRu ? (u.shortRu || 'шт') : (u.shortEn || 'pc');
        const quickList = Array.isArray(u.quick) && u.quick.length ? u.quick : [1, 2, 3, 4, 5];
        return `
          <div class="small muted semibold u-s11">${esc(t.measureLabel)}</div>
          <div class="u-s12">${modeChips}</div>
          <div class="unit-stepper-row">
            <div class="unit-stepper">
              <button type="button" class="unit-step-btn" id="fd-u-minus" aria-label="−${formatCountNum(u.step || 1)} ${esc(uShort)}">−</button>
              <input type="text" inputmode="decimal" class="unit-step-inp" id="fd-u-count" value="${formatCountNum(unitCount)}" aria-label="${esc(uShort)}" />
              <span class="unit-step-unit">${esc(uShort)}</span>
              <button type="button" class="unit-step-btn" id="fd-u-plus" aria-label="+${formatCountNum(u.step || 1)} ${esc(uShort)}">+</button>
            </div>
            <div class="unit-hint u-s13" id="fd-u-formula"></div>
          </div>
          <div class="u-s14">
            ${quickList.map(q => `<button type="button" class="chip ${Number(unitCount) === Number(q) ? 'active' : ''}" data-ucnt="${q}">${q === 0.5 ? '½' : formatCountNum(q)} ${esc(uShort)}</button>`).join('')}
          </div>`;
      }
      return `
        <div class="small muted semibold u-s11">${esc(t.measureLabel)}</div>
        <div class="u-s12">${modeChips}</div>
        <div class="u-s14">
          <button type="button" class="chip" data-addg="50">+50 ${t.g}</button>
          <button type="button" class="chip" data-addg="100">+100 ${t.g}</button>
          <button type="button" class="chip" data-addg="150">+150 ${t.g}</button>
          <button type="button" class="chip" data-addg="200">+200 ${t.g}</button>
          <button type="button" class="chip" id="fd-reset0">${esc(t.reset0)}</button>
        </div>`;
    };

    A.openModal(`
      <div class="modal-head">
        <div class="u-s15">
          ${onBack ? `<button type="button" class="btn btn-icon" id="fd-back" aria-label="${esc(t.obBack)}">←</button>` : ``}
          <div class="bold u-s16">${esc(foodName(food))}</div>
        </div>
        <button type="button" class="btn btn-icon" id="fd-close" aria-label="${esc(t.cancel)}">×</button>
      </div>
      <div class="modal-body">
        <div id="fd-controls-wrap">
          ${isDish ? `
            <div class="small muted semibold u-s17">${esc(t.portionsLabel)}</div>
            <div class="u-s14" id="fd-portions">
              ${food.portions.map((q, idx) => {
                const lbl = isRu ? q.ru : q.en;
                const active = existingEntry ? (selPortionRu === q.ru || selPortionEn === q.en || existingEntry.portionLabel === q.ru || existingEntry.portionLabel === q.en) : (idx === defIdx);
                return `<button type="button" class="chip ${active ? 'active' : ''}" data-pg="${q.g}" data-pru="${esc(q.ru)}" data-pen="${esc(q.en)}">${esc(lbl)}</button>`;
              }).join('')}
            </div>
          ` : (hasUnits ? renderUnitControlsHtml() : `
            <div class="u-s14">
              <button type="button" class="chip" data-addg="50">+50 ${t.g}</button>
              <button type="button" class="chip" data-addg="100">+100 ${t.g}</button>
              <button type="button" class="chip" data-addg="150">+150 ${t.g}</button>
              <button type="button" class="chip" data-addg="200">+200 ${t.g}</button>
              <button type="button" class="chip" id="fd-reset0">${esc(t.reset0)}</button>
            </div>
          `)}
        </div>
        <div class="grid-2 u-s18">
          <div class="form-row u-s13">
            <label for="fd-grams">${esc(t.grams)}</label>
            <input type="text" inputmode="decimal" class="input" id="fd-grams" value="${grams}" />
            <div class="unit-hint" id="fd-grams-hint"></div>
          </div>
          <div class="form-row u-s13"><label for="fd-time">${esc(t.timeLabel)}</label><input type="time" class="input" id="fd-time" value="${esc(timeVal)}" /></div>
        </div>
        ${existingEntry ? `
          <div class="form-row u-s18">
            <label for="fd-meal">${esc(t.mealSlotLabel)}</label>
            <select class="select" id="fd-meal">
              ${['breakfast', 'lunch', 'snacks', 'dinner'].map(mk => `<option value="${mk}" ${existingEntry.meal === mk ? 'selected' : ''}>${esc(t.meals[mk])}</option>`).join('')}
            </select>
          </div>` : ''}
        <div class="sub-card u-s19" id="fd-preview"></div>
        <div class="u-s20">
          ${existingEntry ? `<button class="btn btn-danger" id="fd-del">${esc(t.delete)}</button>` : ''}
          <button class="btn btn-ink u-s21" id="fd-save">${esc(t.saveFull)}</button>
        </div>
      </div>`, false);

    const gramsEl = document.getElementById('fd-grams');
    const timeEl = document.getElementById('fd-time');
    const prevEl = document.getElementById('fd-preview');
    const hintEl = document.getElementById('fd-grams-hint');
    const controlsWrap = document.getElementById('fd-controls-wrap');

    const updatePrev = () => {
      const gVal = Math.max(0, finiteOr(gramsEl.value, 0));
      const k = gVal / 100;
      prevEl.innerHTML = `
        <div class="row-between">
          <div class="u-s22"><span class="u-s23">${Math.round(food.kcal * k)}</span> <span class="small muted">${t.kcal}</span></div>
          <div class="pill u-s24">
            ${esc(t.proteinPriority)}: <b>${round1(food.p * k)} ${t.g}</b>
          </div>
        </div>
        <div class="row-between small muted u-s25">
          <span>${esc(t.fats)}: <b class="u-s26">${round1(food.f * k)} ${t.g}</b></span>
          <span>${esc(t.carbs)}: <b class="u-s26">${round1(food.c * k)} ${t.g}</b></span>
        </div>`;
      if (hasUnits) {
        const refU = activeUnitIdx >= 0 ? units[activeUnitIdx] : units[0];
        const refShort = isRu ? (refU.shortRu || 'шт') : (refU.shortEn || 'pc');
        const formulaEl = document.getElementById('fd-u-formula');
        if (formulaEl && activeUnitIdx >= 0) {
          formulaEl.innerHTML = `<b>${formatCountNum(unitCount)}</b> × ${formatCountNum(refU.g)} ${t.g} = <b>${Math.round(gVal)} ${t.g}</b>`;
        }
        if (hintEl) {
          if (activeUnitIdx === -1 && gVal > 0) {
            hintEl.textContent = `≈ ${formatApproxUnits(gVal, refU, A.state.lang)} (1 ${refShort} ≈ ${formatCountNum(refU.g)} ${t.g})`;
          } else {
            hintEl.textContent = '';
          }
        }
      }
    };

    const getMaxUnitCnt = u => Math.max(1, Math.min(100, Math.floor(MAX_FOOD_GRAMS / Math.max(1, (u && u.g) || 1))));
    const syncUnitToGrams = () => {
      if (activeUnitIdx < 0) return;
      const u = units[activeUnitIdx];
      const safeCnt = clamp(finiteOr(unitCount, 0), 0, getMaxUnitCnt(u));
      unitCount = safeCnt;
      grams = safeCnt > 0 ? Math.max(1, Math.round(safeCnt * u.g)) : 0;
      gramsEl.value = grams;
      selPortionRu = safeCnt > 0 ? formatUnitLabel(safeCnt, u, 'ru') : '';
      selPortionEn = safeCnt > 0 ? formatUnitLabel(safeCnt, u, 'en') : '';
      controlsWrap.querySelectorAll('[data-ucnt]').forEach(b => {
        b.classList.toggle('active', Number(b.getAttribute('data-ucnt')) === Number(unitCount));
      });
      updatePrev();
    };

    const bindControls = () => {
      controlsWrap.querySelectorAll('[data-uidx]').forEach(b => {
        b.onclick = () => {
          const nextIdx = Number(b.getAttribute('data-uidx'));
          activeUnitIdx = nextIdx;
          if (nextIdx >= 0) {
            const u = units[nextIdx];
            const curG = finiteOr(gramsEl.value, 0);
            const approx = curG > 0 ? Math.max(u.step || 1, Math.round((curG / u.g) / (u.step || 1)) * (u.step || 1)) : 1;
            unitCount = clamp(Math.round(approx * 100) / 100, 0.25, getMaxUnitCnt(u));
            controlsWrap.innerHTML = renderUnitControlsHtml();
            bindControls();
            syncUnitToGrams();
          } else {
            selPortionRu = ''; selPortionEn = '';
            controlsWrap.innerHTML = renderUnitControlsHtml();
            bindControls();
            updatePrev();
          }
        };
      });
      const uInp = document.getElementById('fd-u-count');
      const uMin = document.getElementById('fd-u-minus');
      const uPlus = document.getElementById('fd-u-plus');
      if (uInp && activeUnitIdx >= 0) {
        const step = units[activeUnitIdx].step || 1;
        uInp.oninput = () => {
          const v = parseNum(uInp.value);
          const maxCnt = getMaxUnitCnt(units[activeUnitIdx]);
          unitCount = Number.isFinite(v) && v >= 0 ? Math.min(maxCnt, v) : 0;
          if (Number.isFinite(v) && v > maxCnt) uInp.value = String(maxCnt);
          syncUnitToGrams();
        };
        if (uMin) uMin.onclick = () => {
          const cur = finiteOr(uInp.value, unitCount);
          unitCount = Math.max(0.25, Math.round((cur - step) * 100) / 100);
          uInp.value = formatCountNum(unitCount);
          syncUnitToGrams();
        };
        if (uPlus) uPlus.onclick = () => {
          const cur = finiteOr(uInp.value, unitCount);
          unitCount = Math.min(getMaxUnitCnt(units[activeUnitIdx]), Math.round((cur + step) * 100) / 100);
          uInp.value = formatCountNum(unitCount);
          syncUnitToGrams();
        };
      }
      controlsWrap.querySelectorAll('[data-ucnt]').forEach(b => {
        b.onclick = () => {
          unitCount = Math.min(getMaxUnitCnt(units[activeUnitIdx]), Number(b.getAttribute('data-ucnt')));
          const inp = document.getElementById('fd-u-count');
          if (inp) inp.value = formatCountNum(unitCount);
          syncUnitToGrams();
        };
      });
      controlsWrap.querySelectorAll('[data-addg]').forEach(b => {
        b.onclick = () => {
          gramsEl.value = Math.max(0, finiteOr(gramsEl.value, 0)) + Number(b.getAttribute('data-addg'));
          selPortionRu = ''; selPortionEn = '';
          controlsWrap.querySelectorAll('[data-pg]').forEach(x => x.classList.remove('active'));
          updatePrev();
        };
      });
      const r0 = document.getElementById('fd-reset0');
      if (r0) r0.onclick = () => {
        gramsEl.value = 0; selPortionRu = ''; selPortionEn = '';
        controlsWrap.querySelectorAll('[data-pg]').forEach(x => x.classList.remove('active'));
        updatePrev();
      };
      controlsWrap.querySelectorAll('[data-pg]').forEach(b => {
        b.onclick = () => {
          controlsWrap.querySelectorAll('[data-pg]').forEach(x => x.classList.remove('active'));
          b.classList.add('active');
          gramsEl.value = b.getAttribute('data-pg');
          selPortionRu = b.getAttribute('data-pru');
          selPortionEn = b.getAttribute('data-pen');
          updatePrev();
        };
      });
    };

    bindControls();
    document.getElementById('fd-close').onclick = A.closeModal;
    const fdBack = document.getElementById('fd-back'); if (fdBack && onBack) fdBack.onclick = onBack;
    gramsEl.oninput = () => {
      if (hasUnits && activeUnitIdx >= 0) {
        activeUnitIdx = -1;
        controlsWrap.innerHTML = renderUnitControlsHtml();
        bindControls();
      }
      selPortionRu = ''; selPortionEn = '';
      controlsWrap.querySelectorAll('[data-pg]').forEach(x => x.classList.remove('active'));
      updatePrev();
    };
    const delBtn = document.getElementById('fd-del');
    if (delBtn && existingEntry) delBtn.onclick = () => { A.closeModal(); deleteFoodWithUndo(dateStr, existingEntry.uid, onDone); };
    let fdSaving = false;
    document.getElementById('fd-save').onclick = () => {
      if (fdSaving) return;
      const rawG = parseNum(gramsEl.value);
      if (!Number.isFinite(rawG) || rawG <= 0 || rawG > MAX_FOOD_GRAMS) { A.showToast(t.gramsErr); gramsEl.focus(); return; }
      const g = Math.max(1, Math.round(rawG)), tm = isValidTime(timeEl.value) ? timeEl.value : nowTimeStr(), day = ensureDay(dateStr);
      const selPortionLabel = isRu ? selPortionRu : selPortionEn;
      if (existingEntry) {
        const mealSel = document.getElementById('fd-meal');
        const nextMeal = (mealSel && ['breakfast', 'lunch', 'snacks', 'dinner'].includes(mealSel.value)) ? mealSel.value : existingEntry.meal;
        existingEntry.meal = nextMeal;
        existingEntry.grams = g; existingEntry.time = tm;
        existingEntry.portionLabel = selPortionLabel;
        existingEntry.portionRu = selPortionRu; existingEntry.portionEn = selPortionEn;
      } else {
        if (day.items.length >= (A.Core.MAX_ITEMS_PER_DAY || 200)) { A.showToast(t.dayMaxItemsErr || t.gramsErr); return; }
        stampDayTargets(day);
        if (!day.items.some(x => x.meal === mealKey)) day.mealTimes[mealKey] = tm;
        day.items.push({ uid: uid(), foodId: food.id, meal: mealKey, grams: g, time: tm, portionLabel: selPortionLabel, portionRu: selPortionRu, portionEn: selPortionEn, ru: food.ru, en: food.en, kcal100: food.kcal, p100: food.p, f100: food.f, c100: food.c });
        pushRecent(food.id);
      }
      fdSaving = true;
      A.saveState(); A.closeModal(); if (onDone) onDone();
    };
    updatePrev();
  }

  function openCustomFoodModal(onCreated, existingFood = null, onBack = null) {
    const t = T(), isRu = A.state.lang === 'ru';
    const isEdit = Boolean(existingFood && existingFood.id);
    const allFoodsCache = getAllFoods();
    const isRecipeEdit = isEdit && Array.isArray(existingFood.ingredients) && existingFood.ingredients.length >= 1;
    let cMode = isRecipeEdit ? 'recipe' : (isEdit ? (existingFood.mode === 'dish' ? 'dish' : 'exact') : 'exact');
    const firstPortion = isEdit && Array.isArray(existingFood.portions) && existingFood.portions[0];
    const secondPortion = isEdit && Array.isArray(existingFood.portions) && existingFood.portions[1];
    const firstUnit = isEdit && Array.isArray(existingFood.units) && existingFood.units[0];
    const stripPortionSuffix = s => String(s || '').replace(/\s*\(~\d+(?:[.,]\d+)?\s*(?:г|g)\)\s*$/i, '').trim();
    const restoredRcpItems = isRecipeEdit ? existingFood.ingredients.map(ing => {
      const ref = allFoodsCache.find(x => x.id === ing.id);
      const hasSnap = ing.kcal100 != null || ing.p100 != null || ing.f100 != null || ing.c100 != null;
      return {
        id: ing.id,
        ru: (ref && ref.ru) || ing.ru,
        en: (ref && ref.en) || ing.en,
        grams: ing.grams,
        kcal100: ref ? ref.kcal : (hasSnap ? finiteOr(ing.kcal100, 0) : 0),
        p100: ref ? ref.p : (hasSnap ? finiteOr(ing.p100, 0) : 0),
        f100: ref ? ref.f : (hasSnap ? finiteOr(ing.f100, 0) : 0),
        c100: ref ? ref.c : (hasSnap ? finiteOr(ing.c100, 0) : 0),
        missingRef: !ref && !hasSnap
      };
    }) : [];
    const restoredCookedG = isRecipeEdit ? String((secondPortion && secondPortion.g) || (firstPortion && firstPortion.g) || '') : '';
    const restoredServings = (isRecipeEdit && secondPortion && firstPortion && firstPortion.g > 0)
      ? String(Math.max(1, Math.min(20, Math.round(secondPortion.g / firstPortion.g))))
      : '1';
    const rawFirstPname = firstPortion ? stripPortionSuffix(isRu ? firstPortion.ru : firstPortion.en) : '';
    const draft = isEdit ? {
      ru: existingFood.ru || '', en: existingFood.en || '',
      pname: rawFirstPname || (isRu ? '1 порция' : '1 serving'),
      pgrams: firstPortion ? String(firstPortion.g) : '100',
      unitG: firstUnit ? String(firstUnit.g) : '',
      kcal: (cMode === 'dish' && firstPortion) ? String(round1(existingFood.kcal * firstPortion.g / 100)) : String(existingFood.kcal),
      p: (cMode === 'dish' && firstPortion) ? String(round1(existingFood.p * firstPortion.g / 100)) : String(existingFood.p),
      f: (cMode === 'dish' && firstPortion) ? String(round1(existingFood.f * firstPortion.g / 100)) : String(existingFood.f),
      c: (cMode === 'dish' && firstPortion) ? String(round1(existingFood.c * firstPortion.g / 100)) : String(existingFood.c),
      rcpQuery: '', rcpCookedG: restoredCookedG, rcpServings: restoredServings, rcpItems: restoredRcpItems
    } : {
      ru: '', en: '', pname: isRu ? '1 порция' : '1 serving', pgrams: '250', unitG: '',
      kcal: '', p: '', f: '', c: '',
      rcpQuery: '', rcpCookedG: '', rcpServings: '1', rcpItems: []
    };
    const origDishSnap = (isEdit && cMode === 'dish' && firstPortion) ? {
      pg: firstPortion.g, kcal: draft.kcal, p: draft.p, f: draft.f, c: draft.c,
      kcal100: existingFood.kcal, p100: existingFood.p, f100: existingFood.f, c100: existingFood.c
    } : null;
    const saveDraft = () => {
      const getVal = id => { const el = document.getElementById(id); return el ? el.value : null; };
      const ru = getVal('cf-ru'); if (ru !== null) draft.ru = ru;
      const en = getVal('cf-en'); if (en !== null) draft.en = en;
      const pn = getVal('cf-pname'); if (pn !== null) draft.pname = pn;
      const pg = getVal('cf-pgrams'); if (pg !== null) draft.pgrams = pg;
      const ug = getVal('cf-unit-g'); if (ug !== null) draft.unitG = ug;
      const kc = getVal('cf-kcal'); if (kc !== null) draft.kcal = kc;
      const pv = getVal('cf-p'); if (pv !== null) draft.p = pv;
      const fv = getVal('cf-f'); if (fv !== null) draft.f = fv;
      const cv = getVal('cf-c'); if (cv !== null) draft.c = cv;
      const rc = getVal('rcp-cooked'); if (rc !== null) draft.rcpCookedG = rc;
      const rs = getVal('rcp-servings'); if (rs !== null) draft.rcpServings = rs;
    };
    const renderCustom = () => {
      const fieldRu = `<div class="form-row"><label for="cf-ru">${esc(t.nameRu)}</label><input class="input" id="cf-ru" value="${esc(draft.ru)}" placeholder="${isRu ? 'Напр. Омлет с сыром' : 'Optional (Cyrillic)'}" /></div>`;
      const fieldEn = `<div class="form-row"><label for="cf-en">${esc(t.nameEn)}</label><input class="input" id="cf-en" value="${esc(draft.en)}" placeholder="${isRu ? 'Напр. Cheese omelet (опц.)' : 'e.g. Cheese omelet'}" /></div>`;
      let bodyFields = '';
      if (cMode === 'recipe') {
        const rm = computeRecipeMacros(draft.rcpItems, draft.rcpCookedG);
        const srv = Math.max(1, Math.round(clamp(finiteOr(draft.rcpServings, 1), 1, 20)));
        const oneSrvG = rm.finalGrams > 0 ? Math.max(1, Math.round(rm.finalGrams / srv)) : 0;
        bodyFields = `
          <div class="form-row u-s17">
            <label for="rcp-search">${esc(t.rcpAddIng)}</label>
            <input type="search" class="input" id="rcp-search" value="${esc(draft.rcpQuery)}" placeholder="${esc(t.rcpSearchPh)}" />
            <div class="rcp-search-box" id="rcp-results"></div>
          </div>
          <div class="rcp-list" id="rcp-list">
            ${draft.rcpItems.map((it, idx) => `
              <div class="rcp-row">
                <div class="u-s27">
                  <div class="semibold small u-s3">${esc(isRu ? it.ru : it.en)}${it.missingRef ? ` <span class="rcp-warn-pill">${isRu ? 'удалён' : 'deleted'}</span>` : ''}</div>
                  <div class="small muted">${Math.round(it.kcal100 * it.grams / 100)} ${t.kcal} · ${t.pShort} ${round1(it.p100 * it.grams / 100)}${t.g}</div>
                </div>
                <input type="text" inputmode="decimal" class="input u-s28" data-rcp-g="${idx}" value="${it.grams}" aria-label="${esc(isRu ? it.ru : it.en)} (${t.g})" />
                <span class="small muted">${t.g}</span>
                <button type="button" class="food-del-btn" data-rcp-del="${idx}" aria-label="${esc(t.delete)}">×</button>
              </div>`).join('')}
          </div>
          <div class="grid-2 u-s29">
            <div class="form-row u-s13"><label for="rcp-cooked">${esc(t.rcpCookedWeight)}</label><input type="text" inputmode="decimal" class="input" id="rcp-cooked" value="${esc(draft.rcpCookedG)}" placeholder="${rm.rawGrams || 250}" /></div>
            <div class="form-row u-s13"><label for="rcp-servings">${esc(t.rcpServings)}</label><input type="number" inputmode="numeric" min="1" max="20" step="1" class="input" id="rcp-servings" value="${esc(draft.rcpServings)}" /></div>
          </div>
          <div class="sub-card small u-s30" id="rcp-summary">
            <div class="row-between"><span>${esc(t.rcpTotalLabel)} (${rm.finalGrams} ${t.g}):</span><b>${rm.total.kcal} ${t.kcal} · ${t.pShort} ${rm.total.p}${t.g}</b></div>
            <div class="row-between muted u-s31"><span>100 ${t.g}:</span><span>${rm.per100.kcal} ${t.kcal} · ${t.pShort}:${rm.per100.p} ${t.fShort}:${rm.per100.f} ${t.cShort}:${rm.per100.c}</span></div>
            ${oneSrvG > 0 ? `<div class="muted u-s31">1 ${isRu ? 'порция' : 'serving'} ≈ ${oneSrvG} ${t.g} (${Math.round(rm.total.kcal / srv)} ${t.kcal})</div>` : ''}
          </div>`;
      } else {
        bodyFields = `
          ${cMode === 'dish'
            ? `<div class="grid-2"><div class="form-row"><label for="cf-pname">${esc(t.portionName)}</label><input class="input" id="cf-pname" value="${esc(draft.pname)}" /></div><div class="form-row"><label for="cf-pgrams">${esc(t.portionGrams)}</label><input type="text" inputmode="decimal" class="input" id="cf-pgrams" value="${esc(draft.pgrams)}" /></div></div>`
            : `<div class="form-row"><label for="cf-unit-g">${esc(t.customUnitLabel)}</label><input type="text" inputmode="decimal" class="input" id="cf-unit-g" value="${esc(draft.unitG)}" placeholder="${esc(t.customUnitPh)}" /></div>`}
          <div class="small muted semibold u-s17">${esc(cMode==='dish'?t.macrosPerPortion:t.macrosPer100)}</div>
          <div class="grid-2">
            <div class="form-row"><label for="cf-kcal">${esc(t.kcal)}</label><input type="text" inputmode="decimal" class="input" id="cf-kcal" value="${esc(draft.kcal)}" placeholder="180" /></div>
            <div class="form-row"><label for="cf-p">${esc(t.proteinPriority)} (${t.g})</label><input type="text" inputmode="decimal" class="input" id="cf-p" value="${esc(draft.p)}" placeholder="0" /></div>
            <div class="form-row"><label for="cf-f">${esc(t.fats)} (${t.g})</label><input type="text" inputmode="decimal" class="input" id="cf-f" value="${esc(draft.f)}" placeholder="0" /></div>
            <div class="form-row"><label for="cf-c">${esc(t.carbs)} (${t.g})</label><input type="text" inputmode="decimal" class="input" id="cf-c" value="${esc(draft.c)}" placeholder="0" /></div>
          </div>`;
      }
      A.openModal(`
        <div class="modal-head"><div class="u-s15">${onBack ? `<button type="button" class="btn btn-icon" id="cf-back" aria-label="${esc(t.obBack)}">←</button>` : ''}<div class="bold u-s32">${esc(t.customTitle)}</div></div><button type="button" class="btn btn-icon" id="cf-x" aria-label="${esc(t.cancel)}">×</button></div>
        <div class="modal-body">
          <div class="${(isEdit && !isRecipeEdit) ? 'grid-2' : 'grid-3'} u-s30">
            <button type="button" class="chip ${cMode==='exact'?'active':''} u-s33" id="cf-m-exact">${esc(t.customModeExact)}</button>
            <button type="button" class="chip ${cMode==='dish'?'active':''} u-s33" id="cf-m-dish">${esc(t.customModeDish)}</button>
            ${(isEdit && !isRecipeEdit) ? '' : `<button type="button" class="chip ${cMode==='recipe'?'active':''} u-s33" id="cf-m-recipe">${esc(t.customModeRecipe)}</button>`}
          </div>
          ${isRu ? fieldRu : fieldEn}
          <details class="en-details"${(isRu ? draft.en : draft.ru) ? ' open' : ''}>
            <summary class="small muted semibold">${esc(t.enNameToggle)}</summary>
            ${isRu ? fieldEn : fieldRu}
          </details>
          ${bodyFields}
          <button class="btn btn-ink u-s5" id="cf-save">${esc(t.saveFull)}</button>
        </div>`, false);

      document.getElementById('cf-x').onclick = A.closeModal;
      const cfBack = document.getElementById('cf-back');
      if (cfBack && onBack) cfBack.onclick = onBack;
      const switchMode = nextMode => {
        if (nextMode === cMode) return;
        saveDraft();
        if (cMode === 'dish' && nextMode === 'exact') {
          const pg = clamp(finiteOr(draft.pgrams, 100), 10, MAX_FOOD_GRAMS);
          const mult = 100 / pg;
          const conv = (v, max) => String(v || '').trim() === '' ? '' : String(round1(clamp(finiteOr(v, 0) * mult, 0, max)));
          draft.kcal = conv(draft.kcal, MAX_KCAL_PER_100G);
          draft.p = conv(draft.p, MAX_MACRO_PER_100G);
          draft.f = conv(draft.f, MAX_MACRO_PER_100G);
          draft.c = conv(draft.c, MAX_MACRO_PER_100G);
        } else if (cMode === 'exact' && nextMode === 'dish') {
          const pg = clamp(finiteOr(draft.pgrams, 100), 10, MAX_FOOD_GRAMS);
          const mult = pg / 100;
          const conv = v => String(v || '').trim() === '' ? '' : String(round1(finiteOr(v, 0) * mult));
          draft.kcal = conv(draft.kcal);
          draft.p = conv(draft.p);
          draft.f = conv(draft.f);
          draft.c = conv(draft.c);
        } else if (cMode === 'recipe' && (nextMode === 'exact' || nextMode === 'dish')) {
          if (!draft.rcpItems.length) {
            draft.kcal = ''; draft.p = ''; draft.f = ''; draft.c = '';
          } else {
            const rm = computeRecipeMacros(draft.rcpItems, draft.rcpCookedG);
            const pg = clamp(finiteOr(draft.pgrams, rm.finalGrams || 100), 10, MAX_FOOD_GRAMS);
            const mult = nextMode === 'dish' ? (pg / 100) : 1;
            draft.kcal = String(round1(rm.per100.kcal * mult));
            draft.p = String(round1(rm.per100.p * mult));
            draft.f = String(round1(rm.per100.f * mult));
            draft.c = String(round1(rm.per100.c * mult));
          }
        }
        cMode = nextMode;
        renderCustom();
      };
      document.getElementById('cf-m-exact').onclick = () => switchMode('exact');
      document.getElementById('cf-m-dish').onclick = () => switchMode('dish');
      const rcpTabBtn = document.getElementById('cf-m-recipe'); if (rcpTabBtn) rcpTabBtn.onclick = () => switchMode('recipe');

      if (cMode === 'recipe') {
        const srch = document.getElementById('rcp-search');
        const resBox = document.getElementById('rcp-results');
        const drawResults = () => {
          const q = draft.rcpQuery.trim();
          if (!q) { resBox.innerHTML = ''; return; }
          const hitsRaw = Core.filterFoodsTwoPass ? Core.filterFoodsTwoPass(allFoodsCache, q) : (compileFoodQuery(q) ? allFoodsCache.filter(compileFoodQuery(q)) : []);
          const hits = hitsRaw
            .map(f => ({ f, s: scoreFoodMatch(f, q, A.state.lang, false, -1) }))
            .sort((a, b) => b.s - a.s)
            .slice(0, 12)
            .map(x => x.f);
          resBox.innerHTML = hits.map(f => {
            const defU = (f.mode === 'exact' && Array.isArray(f.units) && f.units.length) ? f.units[0] : null;
            const defG = defU ? Math.max(1, Math.round(defU.g)) : 100;
            const hint = defU ? `1 ${isRu ? defU.shortRu : defU.shortEn} ≈ ${defG}${t.g}` : `100${t.g}`;
            return `<button type="button" class="rcp-pick-btn" data-add-ing="${esc(f.id)}" data-add-g="${defG}"><span>${esc(foodName(f))}</span><span class="small muted">+ ${esc(hint)}</span></button>`;
          }).join('');
          resBox.querySelectorAll('[data-add-ing]').forEach(btn => {
            btn.onclick = () => {
              saveDraft();
              const f = getAllFoods().find(x => x.id === btn.getAttribute('data-add-ing'));
              if (!f) return;
              draft.rcpItems.push({
                id: f.id, ru: f.ru, en: f.en,
                grams: Number(btn.getAttribute('data-add-g')) || 100,
                kcal100: f.kcal, p100: f.p, f100: f.f, c100: f.c
              });
              draft.rcpQuery = '';
              renderCustom();
            };
          });
        };
        srch.oninput = () => { draft.rcpQuery = srch.value; drawResults(); };
        drawResults();
        document.querySelectorAll('[data-rcp-del]').forEach(btn => {
          btn.onclick = () => { saveDraft(); draft.rcpItems.splice(Number(btn.getAttribute('data-rcp-del')), 1); renderCustom(); };
        });
        const refreshRcpSummaryLive = () => {
          const sumEl = document.getElementById('rcp-summary');
          if (!sumEl) return;
          const ckInput = document.getElementById('rcp-cooked');
          const svInput = document.getElementById('rcp-servings');
          const rm = computeRecipeMacros(draft.rcpItems, ckInput ? ckInput.value : draft.rcpCookedG);
          const srv = Math.max(1, Math.round(clamp(finiteOr(svInput ? svInput.value : draft.rcpServings, 1), 1, 20)));
          const oneSrvG = rm.finalGrams > 0 ? Math.max(1, Math.round(rm.finalGrams / srv)) : 0;
          sumEl.innerHTML = `
            <div class="row-between"><span>${esc(t.rcpTotalLabel)} (${rm.finalGrams} ${t.g}):</span><b>${rm.total.kcal} ${t.kcal} · ${t.pShort} ${rm.total.p}${t.g}</b></div>
            <div class="row-between muted u-s31"><span>100 ${t.g}:</span><span>${rm.per100.kcal} ${t.kcal} · ${t.pShort}:${rm.per100.p} ${t.fShort}:${rm.per100.f} ${t.cShort}:${rm.per100.c}</span></div>
            ${oneSrvG > 0 ? `<div class="muted u-s31">1 ${isRu ? 'порция' : 'serving'} ≈ ${oneSrvG} ${t.g} (${Math.round(rm.total.kcal / srv)} ${t.kcal})</div>` : ''}`;
        };
        document.querySelectorAll('[data-rcp-g]').forEach(inp => {
          const syncRcpRow = (clampDisplay) => {
            const idx = Number(inp.getAttribute('data-rcp-g'));
            const parsed = parseNum(inp.value);
            if (!draft.rcpItems[idx]) return;
            const it = draft.rcpItems[idx];
            if (Number.isFinite(parsed) && parsed > 0) {
              const g = Math.min(MAX_FOOD_GRAMS, Math.max(1, Math.round(parsed)));
              it.grams = g;
              if (clampDisplay && parsed > MAX_FOOD_GRAMS) inp.value = String(g);
              const row = inp.closest ? inp.closest('.rcp-row') : null;
              const sub = row && row.querySelector('.small.muted');
              if (sub) sub.textContent = `${Math.round(it.kcal100 * g / 100)} ${t.kcal} · ${t.pShort} ${round1(it.p100 * g / 100)}${t.g}`;
            } else {
              it.grams = 0;
              const row = inp.closest ? inp.closest('.rcp-row') : null;
              const sub = row && row.querySelector('.small.muted');
              if (sub) sub.textContent = `0 ${t.kcal} · ${t.pShort} 0${t.g}`;
            }
            refreshRcpSummaryLive();
          };
          inp.oninput = () => syncRcpRow(false);
          inp.onchange = () => syncRcpRow(true);
        });
        const ckEl = document.getElementById('rcp-cooked'), svEl = document.getElementById('rcp-servings');
        if (ckEl) { ckEl.oninput = refreshRcpSummaryLive; ckEl.onchange = () => { draft.rcpCookedG = ckEl.value; refreshRcpSummaryLive(); }; }
        if (svEl) { svEl.oninput = refreshRcpSummaryLive; svEl.onchange = () => { draft.rcpServings = svEl.value; refreshRcpSummaryLive(); }; }
      }

      let cfSaving = false;
      const doCommitCustom = (bypassWarn = false) => {
        if (cfSaving) return;
        saveDraft();
        const ru = draft.ru.trim(), en = draft.en.trim();
        let entry = null;
        if (cMode === 'recipe') {
          if (draft.rcpItems.length < 2) { A.showToast(t.rcpNeedTwo); return; }
          const rcpListEl = document.getElementById('rcp-list');
          const liveRcpInputs = (rcpListEl && rcpListEl.querySelectorAll) ? [...rcpListEl.querySelectorAll('[data-rcp-g]')] : [];
          for (const inp of liveRcpInputs) {
            const idx = Number(inp.getAttribute('data-rcp-g'));
            const parsed = parseNum(inp.value);
            if (!Number.isFinite(parsed) || parsed <= 0 || parsed > MAX_FOOD_GRAMS) {
              A.showToast(t.gramsErr); inp.focus(); return;
            }
            if (draft.rcpItems[idx]) draft.rcpItems[idx].grams = Math.max(1, Math.round(parsed));
          }
          if (String(draft.rcpCookedG || '').trim() !== '') {
            const cg = parseNum(draft.rcpCookedG);
            if (!Number.isFinite(cg) || cg < 10 || cg > MAX_FOOD_GRAMS) {
              A.showToast(isRu ? `Вес готового блюда: 10–${MAX_FOOD_GRAMS} г` : `Cooked weight: 10–${MAX_FOOD_GRAMS} g`);
              const elCk = document.getElementById('rcp-cooked'); if (elCk) elCk.focus();
              return;
            }
          }
          const rm = computeRecipeMacros(draft.rcpItems, draft.rcpCookedG);
          if (!(rm.finalGrams >= 10)) { A.showToast(isRu ? 'Вес готового блюда: от 10 г' : 'Cooked weight: at least 10 g'); return; }
          const srv = Math.max(1, Math.round(clamp(finiteOr(draft.rcpServings, 1), 1, 20)));
          const oneSrvG = Math.max(1, Math.round(rm.finalGrams / srv));
          const portions = [{ ru: `1 порция (~${oneSrvG}г)`, en: `1 serving (~${oneSrvG}g)`, g: oneSrvG }];
          if (srv > 1) portions.push({ ru: `Весь рецепт (~${rm.finalGrams}г)`, en: `Whole recipe (~${rm.finalGrams}g)`, g: rm.finalGrams });
          const dishCats = t.catsDish || {};
          const prevDishCat = (isEdit && existingFood.cat)
            ? ((existingFood.mode === 'dish' || (Object.prototype.hasOwnProperty.call(dishCats, existingFood.cat) && existingFood.cat !== 'all')) ? existingFood.cat : 'main')
            : 'main';
          entry = {
            id: isEdit ? existingFood.id : ('custom_' + uid()),
            cat: prevDishCat,
            mode: 'dish',
            ru: ru || en || (isRu ? 'Мой рецепт' : 'My recipe'),
            en: en || ru || 'My recipe',
            kcal: rm.per100.kcal, p: rm.per100.p, f: rm.per100.f, c: rm.per100.c,
            portions,
            ingredients: draft.rcpItems.map(x => {
              const ingObj = { id: x.id, ru: x.ru, en: x.en, grams: x.grams };
              if (!x.missingRef) {
                ingObj.kcal100 = x.kcal100; ingObj.p100 = x.p100; ingObj.f100 = x.f100; ingObj.c100 = x.c100;
              }
              return ingObj;
            })
          };
        } else {
          const kcal = clamp(finiteOr(draft.kcal, 0), 0, 10000);
          const p = clamp(finiteOr(draft.p, 0), 0, 2000);
          const f = clamp(finiteOr(draft.f, 0), 0, 2000);
          const c = clamp(finiteOr(draft.c, 0), 0, 2000);
          const targetCats = cMode === 'dish' ? (t.catsDish || {}) : (t.catsExact || {});
          const fallbackCat = cMode === 'dish' ? 'main' : 'extras';
          const resolvedCat = (isEdit && existingFood.cat)
            ? ((existingFood.mode === cMode || (Object.prototype.hasOwnProperty.call(targetCats, existingFood.cat) && existingFood.cat !== 'all')) ? existingFood.cat : fallbackCat)
            : fallbackCat;
          const hasAnyInput = String(draft.kcal).trim() !== '' || String(draft.p).trim() !== '' || String(draft.f).trim() !== '' || String(draft.c).trim() !== '';
          if (!hasAnyInput && !isEdit) {
            A.showToast(isRu ? 'Заполните КБЖУ с этикетки' : 'Enter nutrition values from label');
            const kEl = document.getElementById('cf-kcal'); if (kEl) kEl.focus();
            return;
          }
          let validatedPg = 0;
          if (cMode === 'dish') {
            const rawPg = parseNum(draft.pgrams);
            if (!Number.isFinite(rawPg) || rawPg < 10 || rawPg > MAX_FOOD_GRAMS) {
              if (bypassWarn) renderCustom();
              A.showToast(isRu ? `Вес порции: 10–${MAX_FOOD_GRAMS} г` : `Serving weight: 10–${MAX_FOOD_GRAMS} g`);
              const pgEl = document.getElementById('cf-pgrams'); if (pgEl) pgEl.focus();
              return;
            }
            validatedPg = Math.round(rawPg);
          }
          if (!bypassWarn && kcal > 0) {
            const atw = p * 4 + f * 9 + c * 4;
            if (p + f + c === 0 && kcal > 20) {
              A.confirmModal(t.kcalWarnZero, () => { doCommitCustom(true); }, t.saveFull, () => renderCustom());
              return;
            }
            if (atw > 0 && Math.abs(atw - kcal) > Math.max(60, kcal * 0.4)) {
              A.confirmModal(t.macroMismatchWarn, () => { doCommitCustom(true); }, t.saveFull, () => renderCustom());
              return;
            }
          }
          entry = {
            id: isEdit ? existingFood.id : ('custom_' + uid()),
            cat: resolvedCat,
            mode: cMode,
            ru: ru || en || (isRu ? 'Свой продукт' : 'Custom food'), en: en || ru || 'Custom food',
            kcal: round1(clamp(kcal, 0, MAX_KCAL_PER_100G)),
            p: round1(clamp(p, 0, MAX_MACRO_PER_100G)),
            f: round1(clamp(f, 0, MAX_MACRO_PER_100G)),
            c: round1(clamp(c, 0, MAX_MACRO_PER_100G))
          };
          if (cMode === 'dish') {
            const pg = validatedPg;
            const pLbl = stripPortionSuffix(draft.pname) || `${pg}${t.g}`;
            const unchangedDish = origDishSnap && pg === origDishSnap.pg && draft.kcal === origDishSnap.kcal && draft.p === origDishSnap.p && draft.f === origDishSnap.f && draft.c === origDishSnap.c;
            if (unchangedDish) {
              entry.kcal = origDishSnap.kcal100;
              entry.p = origDishSnap.p100;
              entry.f = origDishSnap.f100;
              entry.c = origDishSnap.c100;
            } else {
              const mult = 100 / pg;
              entry.kcal = round1(clamp(kcal * mult, 0, MAX_KCAL_PER_100G));
              entry.p = round1(clamp(p * mult, 0, MAX_MACRO_PER_100G));
              entry.f = round1(clamp(f * mult, 0, MAX_MACRO_PER_100G));
              entry.c = round1(clamp(c * mult, 0, MAX_MACRO_PER_100G));
            }
            entry.portions = [{ ru: `${pLbl} (~${pg}г)`, en: `${pLbl} (~${pg}g)`, g: pg }];
          } else {
            const ug = parseNum(draft.unitG);
            if (Number.isFinite(ug) && ug >= 1 && ug <= MAX_FOOD_GRAMS) {
              const prevU = isEdit && Array.isArray(existingFood.units) && existingFood.units[0];
              entry.units = [prevU
                ? { ...prevU, g: round1(ug) }
                : { ru: '1 шт', en: '1 pc', shortRu: 'шт', shortEn: 'pc', g: round1(ug), step: 1, quick: [1, 2, 3, 4, 5] }];
            }
          }
        }
        const reserved = (typeof A.getReservedFoodIds === 'function') ? A.getReservedFoodIds() : null;
        const sanitized = sanitizeCustomFoods([entry], reserved)[0];
        if (!sanitized) { if (bypassWarn) renderCustom(); A.showToast(t.gramsErr); return; }
        entry = sanitized;
        if (isEdit) {
          const eIdx = A.state.customFoods.findIndex(cf => cf.id === existingFood.id);
          if (eIdx >= 0) A.state.customFoods[eIdx] = entry;
          else A.state.customFoods.unshift(entry);
        } else {
          if (A.state.customFoods.length >= (A.Core.MAX_CUSTOM_FOODS || 1000)) { if (bypassWarn) renderCustom(); A.showToast(isRu ? 'Достигнут лимит своих продуктов (1000)' : 'Custom foods limit reached (1000)'); return; }
          A.state.customFoods.unshift(entry);
        }
        cfSaving = true;
        A.saveState(); A.closeModal(); if (onCreated) onCreated(entry);
      };
      document.getElementById('cf-save').onclick = () => doCommitCustom(false);
    };
    renderCustom();
  }

    return { getAllFoods, getDayData, ensureDay, stampDayTargets, calcEntryMacros, sumDayMacros, getDayStatus, foodName, pushRecent, toggleFav, deleteFoodWithUndo, openFoodPicker, entryPortionText, openAddFoodDetail, openCustomFoodModal };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
