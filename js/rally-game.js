(function () {
  'use strict';

  const CONTROLS = ['accelerate', 'brake', 'left', 'right', 'handbrake'];
  const GEAR_THRESHOLDS = [0, 8, 15, 23, 32, 41, 49];
  const COUNTDOWN_SECONDS = 3;
  const MAX_FRAME_SECONDS = 0.1;
  const PHYSICS_STEP_SECONDS = 1 / 120;
  const LANE_LIMIT = 1.04;
  const CAR_HALF_WIDTH = 0.25;
  const CAR_HALF_LENGTH = 1.85;

  function clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, value));
  }

  function approach(current, target, response, seconds) {
    return target + (current - target) * Math.exp(-response * seconds);
  }

  function overlapInterval(start, end, center, halfSize) {
    if (start === end) return Math.abs(start - center) <= halfSize ? [0, 1] : null;
    const change = end - start;
    const first = (center - halfSize - start) / change;
    const second = (center + halfSize - start) / change;
    return [Math.min(first, second), Math.max(first, second)];
  }

  function findCollision(state, distance, lateral, limit) {
    let collision = null;
    for (const obstacle of state.stage.obstacles ?? []) {
      const reach = obstacle.halfLength + CAR_HALF_LENGTH;
      if (obstacle.distance + reach < state.distance || obstacle.distance - reach > distance) continue;

      const longitudinal = overlapInterval(state.distance, distance, obstacle.distance, reach);
      const horizontal = overlapInterval(state.lateral, lateral, obstacle.lateral, obstacle.halfWidth + CAR_HALF_WIDTH);
      if (!longitudinal || !horizontal) continue;

      const entry = Math.max(0, longitudinal[0], horizontal[0]);
      const exit = Math.min(limit, longitudinal[1], horizontal[1]);
      if (entry <= exit && (!collision || entry < collision.fraction)) {
        collision = { obstacle, fraction: entry };
      }
    }
    return collision;
  }

  class RallySound {
    constructor() {
      this.context = null;
      this.muted = false;
      this.unavailable = false;
    }

    resume() {
      if (this.muted || this.unavailable) return;

      try {
        if (!this.context) this.create();
        if (this.context?.state === 'suspended') {
          this.context.resume().catch(() => {});
        }
      } catch {
        this.unavailable = true;
      }
    }

    create() {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) {
        this.unavailable = true;
        return;
      }

      const context = new AudioContext();
      this.output = context.createGain();
      this.output.gain.value = 0;
      this.output.connect(context.destination);

      this.engineFilter = context.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.Q.value = 0.65;
      this.engineFilter.connect(this.output);

      this.engine = context.createOscillator();
      this.engine.type = 'triangle';
      this.engine.frequency.value = 48;
      this.engine.connect(this.engineFilter);

      this.engineHarmonic = context.createOscillator();
      this.engineHarmonic.type = 'sawtooth';
      this.engineHarmonic.frequency.value = 95;
      const harmonicGain = context.createGain();
      harmonicGain.gain.value = 0.18;
      this.engineHarmonic.connect(harmonicGain);
      harmonicGain.connect(this.engineFilter);

      this.roadFilter = context.createBiquadFilter();
      this.roadFilter.type = 'bandpass';
      this.roadFilter.Q.value = 0.85;
      this.roadGain = context.createGain();
      this.roadGain.gain.value = 0;
      this.roadFilter.connect(this.roadGain);
      this.roadGain.connect(this.output);

      const noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const samples = noise.getChannelData(0);
      for (let index = 0; index < samples.length; index += 1) {
        samples[index] = Math.random() * 2 - 1;
      }
      const roadNoise = context.createBufferSource();
      roadNoise.buffer = noise;
      roadNoise.loop = true;
      roadNoise.connect(this.roadFilter);

      this.engine.start();
      this.engineHarmonic.start();
      roadNoise.start();
      this.context = context;
    }

    silence() {
      if (this.context) this.output.gain.setTargetAtTime(0, this.context.currentTime, 0.04);
    }

    update(state, controls, lateralVelocity) {
      if (!this.context || this.muted) return;

      const now = this.context.currentTime;
      const gearStart = GEAR_THRESHOLDS[state.gear - 1];
      const gearEnd = GEAR_THRESHOLDS[state.gear];
      const rpm = clamp((state.speed - gearStart) / (gearEnd - gearStart), 0, 1);
      const throttle = Number(controls.has('accelerate'));
      const frequency = 45 + rpm * 56 + throttle * 9;
      const speedRatio = clamp(state.speed / GEAR_THRESHOLDS.at(-1), 0, 1);
      const terrainFrequency = state.stage.id === 'nieve' ? 450 : 720;
      const tireScrub = Math.min(1, Math.abs(lateralVelocity));
      const roadVolume = speedRatio * 0.13 + tireScrub * 0.12;

      this.output.gain.setTargetAtTime(0.03 + throttle * 0.025 + speedRatio * 0.028, now, 0.09);
      this.engine.frequency.setTargetAtTime(frequency, now, 0.06);
      this.engineHarmonic.frequency.setTargetAtTime(frequency * 1.99, now, 0.06);
      this.engineFilter.frequency.setTargetAtTime(180 + rpm * 340 + throttle * 140, now, 0.08);
      this.roadFilter.frequency.setTargetAtTime(terrainFrequency + speedRatio * 550, now, 0.1);
      this.roadGain.gain.setTargetAtTime(roadVolume, now, 0.08);
    }
  }

  class RallyGame {
    constructor({ onUpdate = () => {}, onFinish = () => {}, onFail = () => {} } = {}) {
      this.onUpdate = onUpdate;
      this.onFinish = onFinish;
      this.onFail = onFail;
      this.controls = new Set();
      this.sound = new RallySound();
      this.state = null;
      this.frame = null;
      this.lastFrame = null;
      this.active = false;
      this.tick = this.tick.bind(this);
    }

    start(stage) {
      this.stop();
      this.state = {
        stage,
        distance: 0,
        lateral: 0,
        speed: 0,
        steer: 0,
        countdown: COUNTDOWN_SECONDS,
        time: 0,
        paused: false,
        offroad: false,
        failure: null,
        gear: 1,
      };
      this.lateralVelocity = 0;
      this.active = true;
      this.sound.resume();
      this.sound.update(this.state, this.controls, 0);
      this.onUpdate({ ...this.state });
      this.schedule();
    }

    setControl(name, pressed) {
      if (!CONTROLS.includes(name)) return;
      if (!pressed) {
        this.controls.delete(name);
      } else if (this.active && !this.state.paused) {
        this.controls.add(name);
      }
    }

    setMuted(muted) {
      this.sound.muted = Boolean(muted);
      if (this.sound.muted) {
        this.sound.silence();
      } else if (this.active && !this.state.paused) {
        this.sound.resume();
      }
    }

    setPaused(paused) {
      if (!this.active || this.state.paused === Boolean(paused)) return;

      this.state.paused = Boolean(paused);
      if (this.state.paused) {
        this.controls.clear();
        this.cancelFrame();
        this.sound.silence();
      } else {
        this.sound.resume();
        this.schedule();
      }
      this.onUpdate({ ...this.state });
    }

    stop() {
      this.active = false;
      this.controls.clear();
      this.cancelFrame();
      this.sound.silence();
      this.state = null;
    }

    schedule() {
      if (!this.active || this.state.paused || this.frame !== null) return;
      this.frame = requestAnimationFrame(this.tick);
    }

    cancelFrame() {
      if (this.frame !== null) cancelAnimationFrame(this.frame);
      this.frame = null;
      this.lastFrame = null;
    }

    tick(timestamp) {
      this.frame = null;
      const state = this.state;
      if (!this.active || state.paused) return;

      let elapsed = this.lastFrame === null ? 0 : (timestamp - this.lastFrame) / 1000;
      elapsed = clamp(elapsed, 0, MAX_FRAME_SECONDS);
      this.lastFrame = timestamp;

      const countdownElapsed = Math.min(state.countdown, elapsed);
      state.countdown = Math.max(0, state.countdown - countdownElapsed);
      elapsed -= countdownElapsed;

      const steps = Math.ceil(elapsed / PHYSICS_STEP_SECONDS);
      for (let step = 0; step < steps && !state.failure && state.distance < state.stage.length; step += 1) {
        this.advance(elapsed / steps);
      }

      const ended = state.failure || state.distance >= state.stage.length;
      if (ended) {
        this.active = false;
        this.controls.clear();
        this.cancelFrame();
        this.sound.silence();
      } else {
        this.sound.update(state, this.controls, this.lateralVelocity);
      }

      const snapshot = { ...state };
      this.onUpdate(snapshot);
      if (!ended) {
        this.schedule();
      } else if (this.state === state) {
        if (state.failure) this.onFail(snapshot);
        else this.onFinish(snapshot);
      }
    }

    advance(seconds) {
      const state = this.state;
      const { curve = 0, hill = 0 } = state.stage.sample(state.distance);
      const grip = clamp(state.stage.grip ?? 0.85, 0.45, 1);
      const speedLimit = 45 + grip * 6;
      const speedRatio = state.speed / speedLimit;
      const steerTarget = Number(this.controls.has('right')) - Number(this.controls.has('left'));
      const braking = this.controls.has('brake');
      const handbrake = this.controls.has('handbrake');

      state.steer = approach(state.steer, steerTarget, 10, seconds);

      let acceleration = -0.45 - state.speed ** 2 * 0.00185;
      acceleration -= hill * 3.2 * Math.min(1, state.speed / 11);
      if (this.controls.has('accelerate') && !braking) {
        acceleration += (10.4 - speedRatio * 6.2) * (0.72 + grip * 0.28);
      }
      if (braking) acceleration -= 7 + grip * 6;
      if (handbrake) acceleration -= 6 + grip * 3;
      const previousSpeed = state.speed;
      state.speed = clamp(state.speed + acceleration * seconds, 0, speedLimit);
      const distance = (previousSpeed + state.speed) * 0.5 * seconds;

      const movement = 1 - Math.exp(-state.speed / 7);
      const steerRate = (0.35 + speedRatio * 2.35) * (0.65 + grip * 0.35);
      const steerForce = state.steer * steerRate * movement * (handbrake ? 1.38 : 1);
      const curveForce = curve * speedRatio ** 1.45 * (1.65 - grip * 0.23);
      const lateralTarget = steerForce - curveForce;
      const lateralResponse = (2.2 + grip * 3.6) * (handbrake ? 0.54 : 1);
      this.lateralVelocity = approach(this.lateralVelocity, lateralTarget, lateralResponse, seconds);

      this.applyTravel(state, distance, seconds);

      if (state.gear < 6 && state.speed >= GEAR_THRESHOLDS[state.gear]) {
        state.gear += 1;
      } else if (state.gear > 1 && state.speed < GEAR_THRESHOLDS[state.gear - 1] - 1.3) {
        state.gear -= 1;
      }
    }

    applyTravel(state, travel, seconds) {
      const remaining = state.stage.length - state.distance;
      const distance = Math.min(state.stage.length, state.distance + travel);
      const stepSeconds = travel > remaining ? seconds * remaining / travel : seconds;
      const lateralTravel = this.lateralVelocity * stepSeconds;
      const lateral = state.lateral + lateralTravel;
      const leavesLane = Math.abs(lateral) > LANE_LIMIT;
      const laneExit = leavesLane ? (Math.sign(lateral) * LANE_LIMIT - state.lateral) / lateralTravel : 1;
      const collision = findCollision(state, distance, lateral, laneExit);

      if (!collision && !leavesLane) {
        state.distance = distance;
        state.lateral = lateral;
        state.time += stepSeconds;
        return;
      }

      const fraction = collision?.fraction ?? laneExit;
      state.distance += (distance - state.distance) * fraction;
      state.lateral += lateralTravel * fraction;
      state.time += stepSeconds * fraction;
      state.failure = collision ? 'collision' : 'offroad';
      state.offroad = !collision;
      if (collision) state.obstacle = collision.obstacle;
    }
  }

  window.RallyGame = RallyGame;
})();
