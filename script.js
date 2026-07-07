/* ===================================================================
   GPA/CGPA Calculator — Application Logic
   Anna University 10-point grading scale
   =================================================================== */

(() => {
  'use strict';

  // ───── Constants ─────
  const GRADE_SCALE = {
    'O':  10,
    'A+': 9,
    'A':  8,
    'B+': 7,
    'B':  6,
    'C':  5,
    'U':  0,
  };
  const GRADE_OPTIONS = Object.keys(GRADE_SCALE);
  const STORAGE_KEY = 'cgpa-calculator-data';

  // ───── Application State ─────
  let state = {
    semesters: [],   // Array of { id, label, subjects: [{ id, name, credits, grade }], collapsed }
    nextSemId: 1,
    nextSubId: 1,
  };

  let whatIfState = {
    semesters: [],
    nextSemId: 1,
    nextSubId: 1,
  };

  let currentMode = 'real'; // 'real' | 'whatif'
  let modalCallback = null;

  // ───── DOM References ─────
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  const dom = {
    cgpaValue:       $('#cgpa-value'),
    cgpaStatus:      $('#cgpa-status'),
    totalCredits:    $('#total-credits'),
    totalSemesters:  $('#total-semesters'),

    realSection:     $('#real-section'),
    whatifSection:   $('#whatif-section'),
    semestersContainer:  $('#semesters-container'),
    whatifContainer:     $('#whatif-semesters-container'),
    emptyState:      $('#empty-state'),
    addSemBtn:       $('#add-semester-btn'),
    emptyAddBtn:     $('#empty-add-btn'),
    addWhatifBtn:    $('#add-whatif-semester-btn'),
    resetWhatifBtn:  $('#reset-whatif-btn'),

    projectedCgpa:   $('#projected-cgpa'),
    projRealCgpa:    $('#proj-real-cgpa'),
    projSimCount:    $('#proj-sim-count'),

    targetCgpaInput:      $('#target-cgpa-input'),
    remainingCreditsInput: $('#remaining-credits-input'),
    calculateTargetBtn:   $('#calculate-target-btn'),
    targetResult:         $('#target-result'),

    clearAllBtn:     $('#clear-all-btn'),

    modalOverlay:    $('#modal-overlay'),
    modalTitle:      $('#modal-title'),
    modalMessage:    $('#modal-message'),
    modalCancel:     $('#modal-cancel'),
    modalConfirm:    $('#modal-confirm'),

    tabReal:         $('#tab-real'),
    tabWhatif:       $('#tab-whatif'),
  };

  // ───── Persistence ─────
  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Could not save to localStorage', e);
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        state.semesters = parsed.semesters || [];
        state.nextSemId = parsed.nextSemId || 1;
        state.nextSubId = parsed.nextSubId || 1;
      }
    } catch (e) {
      console.warn('Could not load from localStorage', e);
    }
  }

  // ───── Calculation Engine ─────
  function calcSemesterGPA(semester) {
    const valid = semester.subjects.filter(s => s.grade && s.credits > 0);
    if (valid.length === 0) return 0;
    const totalCredits = valid.reduce((sum, s) => sum + s.credits, 0);
    if (totalCredits === 0) return 0;
    const totalPoints = valid.reduce((sum, s) => sum + s.credits * GRADE_SCALE[s.grade], 0);
    return totalPoints / totalCredits;
  }

  function calcCGPA(semesters) {
    const allValid = semesters.flatMap(sem =>
      sem.subjects.filter(s => s.grade && s.credits > 0)
    );
    if (allValid.length === 0) return 0;
    const totalCredits = allValid.reduce((sum, s) => sum + s.credits, 0);
    if (totalCredits === 0) return 0;
    const totalPoints = allValid.reduce((sum, s) => sum + s.credits * GRADE_SCALE[s.grade], 0);
    return totalPoints / totalCredits;
  }

  function getTotalCredits(semesters) {
    return semesters.flatMap(sem =>
      sem.subjects.filter(s => s.grade && s.credits > 0)
    ).reduce((sum, s) => sum + s.credits, 0);
  }

  function getTotalWeightedPoints(semesters) {
    return semesters.flatMap(sem =>
      sem.subjects.filter(s => s.grade && s.credits > 0)
    ).reduce((sum, s) => sum + s.credits * GRADE_SCALE[s.grade], 0);
  }

  function getGPAStatus(gpa) {
    if (gpa === 0)   return { cls: 'status-none', label: '' };
    if (gpa >= 8.5)  return { cls: 'status-green', label: 'Excellent' };
    if (gpa >= 6.5)  return { cls: 'status-amber', label: 'Good' };
    return               { cls: 'status-red',   label: 'Needs Improvement' };
  }

  function getGPAColorClass(gpa) {
    if (gpa === 0)  return 'gpa-muted';
    if (gpa >= 8.5) return 'gpa-green';
    if (gpa >= 6.5) return 'gpa-amber';
    return 'gpa-red';
  }

  // ───── Animated Number Updates ─────
  const animationFrames = new Map();

  function animateValue(element, newVal, decimals = 2, duration = 400) {
    // Cancel any running animation on this element
    if (animationFrames.has(element)) {
      cancelAnimationFrame(animationFrames.get(element));
    }

    const startVal = parseFloat(element.textContent) || 0;
    const diff = newVal - startVal;

    if (Math.abs(diff) < 0.005) {
      element.textContent = newVal.toFixed(decimals);
      return;
    }

    const startTime = performance.now();

    function step(currentTime) {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // Ease-out quad
      const eased = 1 - (1 - progress) * (1 - progress);
      const current = startVal + diff * eased;
      element.textContent = current.toFixed(decimals);

      if (progress < 1) {
        animationFrames.set(element, requestAnimationFrame(step));
      } else {
        animationFrames.delete(element);
        // Pop effect
        element.classList.add('number-pop');
        setTimeout(() => element.classList.remove('number-pop'), 150);
      }
    }

    animationFrames.set(element, requestAnimationFrame(step));
  }

  // ───── UI Updates ─────
  function updateHeaderDisplay() {
    const cgpa = calcCGPA(state.semesters);
    const credits = getTotalCredits(state.semesters);
    const semCount = state.semesters.length;

    animateValue(dom.cgpaValue, cgpa);
    animateValue(dom.totalCredits, credits, 0, 300);
    animateValue(dom.totalSemesters, semCount, 0, 200);

    // CGPA color
    dom.cgpaValue.className = 'cgpa-number number-animate ' + getGPAColorClass(cgpa);

    // Status badge
    const status = getGPAStatus(cgpa);
    dom.cgpaStatus.className = 'cgpa-status ' + status.cls;
    dom.cgpaStatus.textContent = status.label;

    // Toggle empty state vs add button
    if (state.semesters.length === 0) {
      dom.emptyState.classList.remove('hidden');
      dom.addSemBtn.classList.add('hidden');
    } else {
      dom.emptyState.classList.add('hidden');
      dom.addSemBtn.classList.remove('hidden');
    }
  }

  function updateProjectedDisplay() {
    const realCGPA = calcCGPA(state.semesters);
    const combined = [...state.semesters, ...whatIfState.semesters];
    const projected = calcCGPA(combined);

    animateValue(dom.projectedCgpa, projected, 2, 350);
    dom.projRealCgpa.textContent = realCGPA.toFixed(2);
    dom.projSimCount.textContent = whatIfState.semesters.length;

    // Color the projected value
    dom.projectedCgpa.className = 'projected-value number-animate ' + getGPAColorClass(projected);
  }

  // ───── Semester Card Rendering ─────
  function buildGradeOptions(selected) {
    let html = '<option value="">Grade</option>';
    for (const g of GRADE_OPTIONS) {
      const sel = g === selected ? ' selected' : '';
      const label = g === 'U' ? 'U (Fail)' : g;
      html += `<option value="${g}"${sel}>${label} — ${GRADE_SCALE[g]}</option>`;
    }
    return html;
  }

  function renderSubjectRow(sub, semId, isWhatIf) {
    const dataPrefix = isWhatIf ? 'wi' : 'real';
    return `
      <tr class="subject-row" data-sub-id="${sub.id}" data-sem-id="${semId}" data-type="${dataPrefix}">
        <td>
          <input type="text" class="input-field subject-name"
                 value="${escapeHtml(sub.name)}"
                 placeholder="Subject name"
                 data-field="name">
        </td>
        <td>
          <input type="number" class="input-field credit-input"
                 value="${sub.credits || ''}"
                 placeholder="Cr"
                 min="1" max="30" step="1"
                 data-field="credits">
        </td>
        <td>
          <select class="input-field grade-select" data-field="grade">
            ${buildGradeOptions(sub.grade)}
          </select>
        </td>
        <td>
          <button class="btn-icon delete delete-subject-btn" title="Remove subject">×</button>
        </td>
      </tr>`;
  }

  function renderSemesterCard(semester, isWhatIf) {
    const gpa = calcSemesterGPA(semester);
    const credits = semester.subjects
      .filter(s => s.grade && s.credits > 0)
      .reduce((sum, s) => sum + s.credits, 0);
    const gpaColor = getGPAColorClass(gpa);
    const cardClass = isWhatIf ? 'semester-card whatif-card' : 'semester-card';
    const collapseClass = semester.collapsed ? 'collapsed' : '';
    const dataType = isWhatIf ? 'wi' : 'real';

    let subjectsHtml = semester.subjects
      .map(sub => renderSubjectRow(sub, semester.id, isWhatIf))
      .join('');

    return `
      <div class="${cardClass}" data-sem-id="${semester.id}" data-type="${dataType}">
        <div class="semester-header">
          <input type="text" class="semester-label-input"
                 value="${escapeHtml(semester.label)}"
                 data-field="label">
          <div class="semester-header-actions">
            <button class="btn-icon collapse-btn ${collapseClass}" title="Collapse/Expand">▾</button>
            <button class="btn-icon delete delete-semester-btn" title="Delete semester">×</button>
          </div>
        </div>
        <div class="semester-body ${collapseClass}">
          <div class="subjects-table-wrap">
            <table class="subjects-table">
              <thead>
                <tr>
                  <th>Subject</th>
                  <th>Credits</th>
                  <th>Grade</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                ${subjectsHtml}
                <tr class="add-subject-row">
                  <td colspan="4">
                    <button class="add-subject-btn">+ Add Subject</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="semester-footer">
            <div class="semester-gpa">
              <span class="semester-gpa-label">GPA</span>
              <span class="semester-gpa-value ${gpaColor}">${gpa.toFixed(2)}</span>
            </div>
            <span class="semester-credits">${credits} credits</span>
          </div>
        </div>
      </div>`;
  }

  function renderAllSemesters() {
    dom.semestersContainer.innerHTML = state.semesters
      .map(sem => renderSemesterCard(sem, false))
      .join('');
    updateHeaderDisplay();
  }

  function renderAllWhatIfSemesters() {
    dom.whatifContainer.innerHTML = whatIfState.semesters
      .map(sem => renderSemesterCard(sem, true))
      .join('');
    updateProjectedDisplay();
  }

  // Update a single semester card's GPA display in-place (no full re-render)
  function updateSemesterGPADisplay(semId, isWhatIf) {
    const src = isWhatIf ? whatIfState : state;
    const sem = src.semesters.find(s => s.id === semId);
    if (!sem) return;

    const dataType = isWhatIf ? 'wi' : 'real';
    const card = document.querySelector(`.semester-card[data-sem-id="${semId}"][data-type="${dataType}"]`);
    if (!card) return;

    const gpa = calcSemesterGPA(sem);
    const credits = sem.subjects
      .filter(s => s.grade && s.credits > 0)
      .reduce((sum, s) => sum + s.credits, 0);

    const gpaEl = card.querySelector('.semester-gpa-value');
    const creditsEl = card.querySelector('.semester-credits');

    if (gpaEl) {
      gpaEl.className = 'semester-gpa-value ' + getGPAColorClass(gpa);
      animateValue(gpaEl, gpa, 2, 300);
    }
    if (creditsEl) {
      creditsEl.textContent = credits + ' credits';
    }
  }

  // ───── Semester CRUD ─────
  function addSemester(isWhatIf) {
    const src = isWhatIf ? whatIfState : state;
    const sem = {
      id: src.nextSemId++,
      label: `Semester ${src.semesters.length + 1}`,
      subjects: [createSubject(src)],
      collapsed: false,
    };
    src.semesters.push(sem);

    if (isWhatIf) {
      renderAllWhatIfSemesters();
    } else {
      saveState();
      renderAllSemesters();
    }

    // Scroll to the new card
    const dataType = isWhatIf ? 'wi' : 'real';
    setTimeout(() => {
      const card = document.querySelector(`.semester-card[data-sem-id="${sem.id}"][data-type="${dataType}"]`);
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 50);
  }

  function deleteSemester(semId, isWhatIf) {
    const src = isWhatIf ? whatIfState : state;
    const dataType = isWhatIf ? 'wi' : 'real';

    // Animate out
    const card = document.querySelector(`.semester-card[data-sem-id="${semId}"][data-type="${dataType}"]`);
    if (card) {
      card.classList.add('removing');
      setTimeout(() => {
        src.semesters = src.semesters.filter(s => s.id !== semId);
        if (isWhatIf) {
          renderAllWhatIfSemesters();
        } else {
          saveState();
          renderAllSemesters();
        }
      }, 300);
    } else {
      src.semesters = src.semesters.filter(s => s.id !== semId);
      if (isWhatIf) {
        renderAllWhatIfSemesters();
      } else {
        saveState();
        renderAllSemesters();
      }
    }
  }

  // ───── Subject CRUD ─────
  function createSubject(src) {
    return {
      id: src.nextSubId++,
      name: '',
      credits: '',
      grade: '',
    };
  }

  function addSubject(semId, isWhatIf) {
    const src = isWhatIf ? whatIfState : state;
    const sem = src.semesters.find(s => s.id === semId);
    if (!sem) return;

    const sub = createSubject(src);
    sem.subjects.push(sub);

    if (isWhatIf) {
      renderAllWhatIfSemesters();
    } else {
      saveState();
      renderAllSemesters();
    }
  }

  function deleteSubject(semId, subId, isWhatIf) {
    const src = isWhatIf ? whatIfState : state;
    const sem = src.semesters.find(s => s.id === semId);
    if (!sem) return;

    const dataType = isWhatIf ? 'wi' : 'real';
    const row = document.querySelector(`.subject-row[data-sub-id="${subId}"][data-sem-id="${semId}"][data-type="${dataType}"]`);

    if (row) {
      row.classList.add('removing');
      setTimeout(() => {
        sem.subjects = sem.subjects.filter(s => s.id !== subId);
        if (isWhatIf) {
          renderAllWhatIfSemesters();
        } else {
          saveState();
          renderAllSemesters();
        }
      }, 250);
    } else {
      sem.subjects = sem.subjects.filter(s => s.id !== subId);
      if (isWhatIf) {
        renderAllWhatIfSemesters();
      } else {
        saveState();
        renderAllSemesters();
      }
    }
  }

  // ───── Input Handling (Event Delegation) ─────
  function handleSubjectInput(e) {
    const row = e.target.closest('.subject-row');
    if (!row) return;

    const semId = parseInt(row.dataset.semId);
    const subId = parseInt(row.dataset.subId);
    const field = e.target.dataset.field;
    const isWhatIf = row.dataset.type === 'wi';
    const src = isWhatIf ? whatIfState : state;

    const sem = src.semesters.find(s => s.id === semId);
    if (!sem) return;
    const sub = sem.subjects.find(s => s.id === subId);
    if (!sub) return;

    if (field === 'name') {
      sub.name = e.target.value;
    } else if (field === 'credits') {
      const val = parseInt(e.target.value);
      if (e.target.value === '') {
        sub.credits = '';
      } else if (isNaN(val) || val < 1) {
        e.target.classList.add('invalid');
        return;
      } else {
        sub.credits = val;
        e.target.classList.remove('invalid');
      }
    } else if (field === 'grade') {
      sub.grade = e.target.value;
    }

    // Recalculate
    updateSemesterGPADisplay(semId, isWhatIf);
    if (isWhatIf) {
      updateProjectedDisplay();
    } else {
      saveState();
      updateHeaderDisplay();
    }
  }

  function handleSemesterLabelInput(e) {
    const card = e.target.closest('.semester-card');
    if (!card) return;

    const semId = parseInt(card.dataset.semId);
    const isWhatIf = card.dataset.type === 'wi';
    const src = isWhatIf ? whatIfState : state;
    const sem = src.semesters.find(s => s.id === semId);
    if (!sem) return;

    sem.label = e.target.value;
    if (!isWhatIf) saveState();
  }

  // ───── Click Delegation ─────
  function handleContainerClick(e, isWhatIf) {
    // Add subject
    if (e.target.closest('.add-subject-btn')) {
      const card = e.target.closest('.semester-card');
      if (card) addSubject(parseInt(card.dataset.semId), isWhatIf);
      return;
    }

    // Delete subject
    if (e.target.closest('.delete-subject-btn')) {
      const row = e.target.closest('.subject-row');
      if (row) {
        deleteSubject(
          parseInt(row.dataset.semId),
          parseInt(row.dataset.subId),
          isWhatIf
        );
      }
      return;
    }

    // Delete semester
    if (e.target.closest('.delete-semester-btn')) {
      const card = e.target.closest('.semester-card');
      if (!card) return;
      const semId = parseInt(card.dataset.semId);

      showModal(
        'Delete Semester',
        'Are you sure you want to delete this semester and all its subjects? This cannot be undone.',
        () => deleteSemester(semId, isWhatIf)
      );
      return;
    }

    // Collapse toggle
    if (e.target.closest('.collapse-btn')) {
      const card = e.target.closest('.semester-card');
      if (!card) return;
      const semId = parseInt(card.dataset.semId);
      const src = isWhatIf ? whatIfState : state;
      const sem = src.semesters.find(s => s.id === semId);
      if (!sem) return;

      sem.collapsed = !sem.collapsed;

      const body = card.querySelector('.semester-body');
      const btn = card.querySelector('.collapse-btn');
      if (body) body.classList.toggle('collapsed', sem.collapsed);
      if (btn) btn.classList.toggle('collapsed', sem.collapsed);

      if (!isWhatIf) saveState();
    }
  }

  // ───── Mode Switching ─────
  function switchMode(mode) {
    currentMode = mode;

    dom.tabReal.classList.toggle('active', mode === 'real');
    dom.tabWhatif.classList.toggle('active', mode === 'whatif');

    if (mode === 'real') {
      dom.realSection.classList.remove('hidden');
      dom.whatifSection.classList.add('hidden');
    } else {
      dom.realSection.classList.add('hidden');
      dom.whatifSection.classList.remove('hidden');
      updateProjectedDisplay();
    }
  }

  // ───── Target CGPA Calculator ─────
  function calculateTargetCGPA() {
    const targetCGPA = parseFloat(dom.targetCgpaInput.value);
    const remainingCredits = parseInt(dom.remainingCreditsInput.value);

    // Validate
    if (isNaN(targetCGPA) || targetCGPA < 0 || targetCGPA > 10) {
      dom.targetCgpaInput.classList.add('invalid');
      return;
    }
    dom.targetCgpaInput.classList.remove('invalid');

    if (isNaN(remainingCredits) || remainingCredits < 1) {
      dom.remainingCreditsInput.classList.add('invalid');
      return;
    }
    dom.remainingCreditsInput.classList.remove('invalid');

    const currentCredits = getTotalCredits(state.semesters);
    const currentPoints = getTotalWeightedPoints(state.semesters);
    const totalCredits = currentCredits + remainingCredits;

    // Required total points = targetCGPA * totalCredits
    const requiredTotal = targetCGPA * totalCredits;
    const remainingPointsNeeded = requiredTotal - currentPoints;
    const avgGradeNeeded = remainingPointsNeeded / remainingCredits;

    const resultEl = dom.targetResult;
    resultEl.classList.remove('hidden', 'achievable', 'difficult', 'impossible');

    if (avgGradeNeeded <= 0) {
      // Already there
      resultEl.classList.add('achievable');
      resultEl.innerHTML = `
        <div class="result-title">🎉 You've already achieved it!</div>
        <div class="result-detail">
          Your current CGPA of <strong>${(currentCredits > 0 ? currentPoints / currentCredits : 0).toFixed(2)}</strong>
          across <strong>${currentCredits}</strong> credits already meets or exceeds your target of <strong>${targetCGPA.toFixed(2)}</strong>.
        </div>`;
    } else if (avgGradeNeeded <= 7) {
      // Achievable
      resultEl.classList.add('achievable');
      resultEl.innerHTML = `
        <div class="result-title">✅ Achievable!</div>
        <div class="result-grade">${avgGradeNeeded.toFixed(2)} avg. grade points needed</div>
        <div class="result-detail">
          You need an average of <strong>${avgGradeNeeded.toFixed(2)}</strong> grade points per credit
          across your remaining <strong>${remainingCredits}</strong> credits to reach a CGPA of <strong>${targetCGPA.toFixed(2)}</strong>.<br>
          That's roughly a <strong>${getApproxGrade(avgGradeNeeded)}</strong> average — very doable!
        </div>`;
    } else if (avgGradeNeeded <= 10) {
      // Difficult but possible
      resultEl.classList.add('difficult');
      resultEl.innerHTML = `
        <div class="result-title">⚠️ Challenging but possible</div>
        <div class="result-grade">${avgGradeNeeded.toFixed(2)} avg. grade points needed</div>
        <div class="result-detail">
          You need an average of <strong>${avgGradeNeeded.toFixed(2)}</strong> grade points per credit
          across your remaining <strong>${remainingCredits}</strong> credits.<br>
          That requires roughly a <strong>${getApproxGrade(avgGradeNeeded)}</strong> average — you'll need to aim high!
        </div>`;
    } else {
      // Impossible
      resultEl.classList.add('impossible');
      const maxPossible = (currentPoints + remainingCredits * 10) / totalCredits;
      resultEl.innerHTML = `
        <div class="result-title">❌ Not achievable</div>
        <div class="result-grade">${avgGradeNeeded.toFixed(2)} avg. needed (max is 10)</div>
        <div class="result-detail">
          Even scoring O (10) in all remaining <strong>${remainingCredits}</strong> credits,
          the maximum CGPA you can reach is <strong>${maxPossible.toFixed(2)}</strong>.<br>
          Consider adjusting your target or increasing remaining credit hours.
        </div>`;
    }
  }

  function getApproxGrade(points) {
    if (points >= 9.5) return 'O';
    if (points >= 8.5) return 'A+';
    if (points >= 7.5) return 'A';
    if (points >= 6.5) return 'B+';
    if (points >= 5.5) return 'B';
    if (points >= 2.5) return 'C';
    return 'U';
  }

  // ───── Modal ─────
  function showModal(title, message, onConfirm) {
    dom.modalTitle.textContent = title;
    dom.modalMessage.textContent = message;
    modalCallback = onConfirm;
    dom.modalOverlay.classList.remove('hidden');
  }

  function hideModal() {
    dom.modalOverlay.classList.add('hidden');
    modalCallback = null;
  }

  // ───── Utilities ─────
  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ───── Initialization ─────
  function init() {
    // Load persisted state
    loadState();

    // Initial render
    renderAllSemesters();
    renderAllWhatIfSemesters();
    updateHeaderDisplay();

    // ── Event Listeners ──

    // Add semester (real)
    dom.addSemBtn.addEventListener('click', () => addSemester(false));
    dom.emptyAddBtn.addEventListener('click', () => addSemester(false));

    // Add semester (what-if)
    dom.addWhatifBtn.addEventListener('click', () => addSemester(true));

    // Reset what-if
    dom.resetWhatifBtn.addEventListener('click', () => {
      showModal(
        'Reset Simulation',
        'This will clear all simulated semesters. Your real data will not be affected.',
        () => {
          whatIfState = { semesters: [], nextSemId: 1, nextSubId: 1 };
          renderAllWhatIfSemesters();
          dom.targetResult.classList.add('hidden');
        }
      );
    });

    // Clear all data
    dom.clearAllBtn.addEventListener('click', () => {
      showModal(
        'Clear All Data',
        'This will permanently delete all your semester data. This action cannot be undone.',
        () => {
          state = { semesters: [], nextSemId: 1, nextSubId: 1 };
          whatIfState = { semesters: [], nextSemId: 1, nextSubId: 1 };
          saveState();
          renderAllSemesters();
          renderAllWhatIfSemesters();
          dom.targetResult.classList.add('hidden');
        }
      );
    });

    // Mode toggle
    dom.tabReal.addEventListener('click', () => switchMode('real'));
    dom.tabWhatif.addEventListener('click', () => switchMode('whatif'));

    // Target calculator
    dom.calculateTargetBtn.addEventListener('click', calculateTargetCGPA);

    // Modal
    dom.modalCancel.addEventListener('click', hideModal);
    dom.modalConfirm.addEventListener('click', () => {
      if (modalCallback) modalCallback();
      hideModal();
    });
    dom.modalOverlay.addEventListener('click', (e) => {
      if (e.target === dom.modalOverlay) hideModal();
    });

    // ── Event Delegation on Containers ──

    // Real semesters
    dom.semestersContainer.addEventListener('input', (e) => {
      if (e.target.classList.contains('semester-label-input')) {
        handleSemesterLabelInput(e);
      } else {
        handleSubjectInput(e);
      }
    });
    dom.semestersContainer.addEventListener('change', (e) => {
      handleSubjectInput(e); // For <select> grade changes
    });
    dom.semestersContainer.addEventListener('click', (e) => {
      handleContainerClick(e, false);
    });

    // What-If semesters
    dom.whatifContainer.addEventListener('input', (e) => {
      if (e.target.classList.contains('semester-label-input')) {
        handleSemesterLabelInput(e);
      } else {
        handleSubjectInput(e);
      }
    });
    dom.whatifContainer.addEventListener('change', (e) => {
      handleSubjectInput(e);
    });
    dom.whatifContainer.addEventListener('click', (e) => {
      handleContainerClick(e, true);
    });

    // Keyboard: Escape to close modal
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !dom.modalOverlay.classList.contains('hidden')) {
        hideModal();
      }
    });
  }

  // Go
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
