(function () {
  'use strict';

  const byId = (id) => document.getElementById(id);
  const menu = byId('menu');
  const race = byId('race');
  const pauseButton = byId('pause');
  const controlsDialog = byId('controls-dialog');
  const pauseDialog = byId('pause-dialog');
  const resultsDialog = byId('results-dialog');
  const countdown = byId('countdown');
  const progress = byId('race-progress');
  const timeDisplay = byId('race-time');
  const speedDisplay = byId('race-speed');
  const gearDisplay = byId('race-gear');
  const laneWarning = byId('lane-warning');
  const paceNote = byId('pace-note');
  const paceArrow = byId('pace-arrow');
  const paceText = byId('pace-text');
  const obstacleNote = byId('obstacle-note');
  const obstacleText = byId('obstacle-text');
  const obstacleDistance = byId('obstacle-distance');
  const soundButtons = document.querySelectorAll('[data-sound]');
  const driveButtons = document.querySelectorAll('[data-drive]');

  const keyControls = new Map([
    ['ArrowUp', 'accelerate'], ['KeyW', 'accelerate'], ['ArrowDown', 'brake'], ['KeyS', 'brake'],
    ['ArrowLeft', 'left'], ['KeyA', 'left'], ['ArrowRight', 'right'], ['KeyD', 'right'], ['Space', 'handbrake'],
  ]);

  const stages = window.RallyStages;
  const renderer = new window.RallyRenderer(byId('track'));
  const game = new window.RallyGame({ onUpdate: update, onFinish: finish, onFail: fail });

  const obstacleNames = { boulder: 'una roca', barrier: 'una barrera', log: 'un tronco', ice: 'un bloque de hielo' };

  const records = Object.fromEntries(Object.keys(stages).map((id) => {
    const saved = Number(readSetting(`best-obstacles-${id}`));
    return [id, Number.isFinite(saved) && saved > 0 ? saved : null];
  }));

  const pressedInputs = new Map();
  let muted = readSetting('muted') === 'true';
  let activeStage = null;
  let lastFrame = null;
  let startButton = null;
  let menuScroll = 0;

  function readSetting(key) {
    try { return window.localStorage.getItem(`rift-rally-${key}`); }
    catch { return null; }
  }

  function saveSetting(key, value) {
    try { window.localStorage.setItem(`rift-rally-${key}`, String(value)); }
    catch { /* The current session still retains the setting. */ }
  }

  function formatTime(seconds) {
    const total = Math.floor(seconds * 100);
    const minutes = String(Math.floor(total / 6000)).padStart(2, '0');
    const remainder = String(Math.floor(total / 100) % 60).padStart(2, '0');
    return `${minutes}:${remainder}.${String(total % 100).padStart(2, '0')}`;
  }

  function setText(element, value) {
    const text = String(value);
    if (element.textContent !== text) element.textContent = text;
  }

  function updateRecords() {
    document.querySelectorAll('[data-record]').forEach((record) => {
      const best = records[record.dataset.record];
      record.hidden = best === null;
      if (best !== null) record.textContent = `Récord ${formatTime(best)}`;
    });
  }

  function updateRealStageCard() {
    const stage = stages.pitumarca;
    if (!stage) return;

    const kilometers = new Intl.NumberFormat('es', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    byId('pitumarca-length').textContent = `${kilometers.format(stage.length / 1000)} km`;

    if (stage.route.elevationSourceUrl) {
      const source = byId('pitumarca-elevation-source');
      source.href = stage.route.elevationSourceUrl;
      source.textContent = stage.route.elevationAttribution ?? 'Datos de elevación';
      byId('pitumarca-elevation-credit').hidden = false;
    }

    document.querySelector('[data-stage="pitumarca"]').hidden = false;
    byId('pitumarca-credits').hidden = false;
  }

  function updateSound() {
    game.setMuted(muted);
    const action = muted ? 'Activar sonido' : 'Silenciar sonido';
    soundButtons.forEach((button) => {
      button.setAttribute('aria-pressed', String(muted));
      button.title = action;
    });
  }

  function update(state) {
    lastFrame = state;
    renderer.render(state);
    setText(timeDisplay, formatTime(state.time));
    setText(speedDisplay, Math.round(state.speed * 3.6));
    setText(gearDisplay, state.gear);
    setText(countdown, state.countdown > 0 ? Math.ceil(state.countdown) : state.time < 0.85 ? '¡YA!' : '');
    laneWarning.hidden = Math.abs(state.lateral) < 0.82 || Boolean(state.failure);

    const percent = Math.floor(100 * state.distance / state.stage.length);
    if (progress.getAttribute('aria-valuenow') !== String(percent)) {
      progress.setAttribute('aria-valuenow', String(percent));
      progress.firstElementChild.style.transform = `scaleX(${percent / 100})`;
    }

    const turn = state.stage.nextTurn(state.distance, 34 + state.speed * 1.15);
    paceNote.hidden = !turn;
    if (turn) {
      setText(paceArrow, turn.right ? '↱' : '↰');
      setText(paceText, `${turn.right ? 'Derecha' : 'Izquierda'}${turn.tight ? ' cerrada' : ''}`);
    }

    const obstacle = state.stage.obstacles?.find((item) => item.distance + item.halfLength + 2 >= state.distance);
    const meters = obstacle ? Math.max(0, obstacle.distance - state.distance) : Infinity;
    obstacleNote.hidden = meters > 34 + state.speed * 1.45 || Boolean(state.failure);
    if (!obstacleNote.hidden) {
      obstacleNote.toggleAttribute('data-near', meters <= 25);
      const side = obstacle.safeSide === 'left' ? 'izquierda' : 'derecha';
      setText(obstacleText, obstacle.safeSide ? `Pasa por la ${side}` : 'Obstáculo');
      setText(obstacleDistance, `${Math.ceil(meters / 5) * 5} m`);
    }
  }

  function start(stage) {
    pauseDialog.close();
    resultsDialog.close();
    clearInputs();
    activeStage = stage;
    menu.hidden = true;
    race.hidden = false;
    byId('race-stage-name').textContent = stage.name;
    byId('race-surface').textContent = stage.surface;
    game.start(stage);
    race.focus({ preventScroll: true });
  }

  function finish(state) {
    const previous = records[state.stage.id];
    const improved = previous === null || Math.floor(state.time * 100) < Math.floor(previous * 100);
    if (improved) {
      records[state.stage.id] = state.time;
      saveSetting(`best-obstacles-${state.stage.id}`, state.time);
      updateRecords();
    }
    showResults(state, {
      title: 'Tramo completado',
      label: 'Tu tiempo',
      value: formatTime(state.time),
      message: improved ? '¡Nuevo récord personal!' : `Récord personal ${formatTime(previous)}`,
      restart: 'Volver a correr',
    });
  }

  function fail(state) {
    const message = state.failure === 'offroad'
      ? 'Te saliste del carril.'
      : `Chocaste con ${obstacleNames[state.obstacle?.type] ?? 'un obstáculo'}.`;
    showResults(state, {
      title: 'Carrera perdida',
      label: 'Distancia recorrida',
      value: `${Math.floor(state.distance)} m`,
      message,
      restart: 'Reintentar',
    });
  }

  function showResults(state, { title, label, value, message, restart }) {
    clearInputs();
    resultsDialog.toggleAttribute('data-lost', Boolean(state.failure));
    byId('result-stage').textContent = state.stage.name;
    byId('results-title').textContent = title;
    byId('result-label').textContent = label;
    byId('result-value').textContent = value;
    byId('result-message').textContent = message;
    byId('result-restart').textContent = restart;
    resultsDialog.showModal();
  }

  function pause() {
    if (!activeStage || pauseDialog.open || resultsDialog.open) return;
    clearInputs();
    game.setPaused(true);
    byId('pause-stage').textContent = activeStage.name;
    pauseDialog.showModal();
  }

  function resume() {
    pauseDialog.close();
    game.setPaused(false);
    race.focus({ preventScroll: true });
  }

  function returnToMenu() {
    clearInputs();
    game.stop();
    activeStage = null;
    lastFrame = null;
    pauseDialog.close();
    resultsDialog.close();
    race.hidden = true;
    menu.hidden = false;
    window.scrollTo({ top: menuScroll, behavior: 'instant' });
    startButton?.focus({ preventScroll: true });
  }

  function pressInput(source, control) {
    pressedInputs.set(source, control);
    game.setControl(control, true);
  }

  function releaseInput(source) {
    const control = pressedInputs.get(source);
    pressedInputs.delete(source);
    if (control && ![...pressedInputs.values()].includes(control)) game.setControl(control, false);
  }

  function clearInputs() {
    for (const control of pressedInputs.values()) game.setControl(control, false);
    pressedInputs.clear();
    driveButtons.forEach((button) => button.classList.remove('is-pressed'));
  }

  document.querySelectorAll('[data-stage]').forEach((button) => {
    button.addEventListener('click', () => {
      const stage = stages[button.dataset.stage];
      if (!stage) return;
      startButton = button;
      menuScroll = window.scrollY;
      start(stage);
    });
  });

  document.querySelectorAll('[data-open-controls]').forEach((button) => button.addEventListener('click', () => controlsDialog.showModal()));
  document.querySelectorAll('[data-restart]').forEach((button) => button.addEventListener('click', () => start(activeStage)));
  document.querySelectorAll('[data-menu]').forEach((button) => button.addEventListener('click', returnToMenu));
  soundButtons.forEach((button) => button.addEventListener('click', () => {
    muted = !muted;
    saveSetting('muted', muted);
    updateSound();
  }));

  function canDrive() {
    return activeStage && !pauseDialog.open && !resultsDialog.open;
  }

  window.addEventListener('keydown', (event) => {
    if (!canDrive() || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'Escape') {
      event.preventDefault();
      if (!event.repeat) pause();
      return;
    }
    const control = keyControls.get(event.code);
    if (!control || (event.code === 'Space' && event.target instanceof HTMLButtonElement)) return;
    event.preventDefault();
    if (!event.repeat) pressInput(event.code, control);
  });
  window.addEventListener('keyup', (event) => releaseInput(event.code));
  window.addEventListener('blur', pause);
  window.addEventListener('resize', () => {
    if (lastFrame) renderer.render(lastFrame);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });

  for (const button of driveButtons) {
    const pointers = new Set();
    button.addEventListener('pointerdown', (event) => {
      if (!canDrive() || event.button !== 0) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      pointers.add(event.pointerId);
      button.classList.add('is-pressed');
      pressInput(event.pointerId, button.dataset.drive);
    });
    for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(eventName, (event) => {
        pointers.delete(event.pointerId);
        releaseInput(event.pointerId);
        if (!pointers.size) button.classList.remove('is-pressed');
      });
    }
  }

  pauseButton.addEventListener('click', pause);
  byId('resume').addEventListener('click', resume);
  pauseDialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    resume();
  });
  resultsDialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    returnToMenu();
  });

  updateRealStageCard();
  updateRecords();
  updateSound();
})();
