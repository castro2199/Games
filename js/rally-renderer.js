(() => {
  'use strict';

  const ROAD_HALF = 4.6;
  const STEP = 3;
  const VIEW_DISTANCE = 360;
  const CAMERA_BACK = 11;
  const CAMERA_HEIGHT = 4.7;

  const landscapes = {
    tierra: {
      sky: ['#52616d', '#a89086', '#f4be92'],
      sun: '#ffe1a6',
      mountains: ['#967d76', '#745d59', '#564244'],
      ground: ['#a36343', '#a76747'],
      verge: ['#754736', '#80513b'],
      shoulder: ['#c78257', '#ba724b'],
      road: ['#a36e4e', '#a77452'],
      tracks: ['#8f6047', '#bd8863'],
      stones: ['#d09c70', '#754a38', '#8e5e44'],
      plants: ['#68573b', '#81704b', '#9b8656'],
      haze: '#dbab8e',
      dust: '203, 151, 101',
    },
    gravilla: {
      sky: ['#466179', '#7c9aa8', '#d4d3ba'],
      sun: '#fbefc7',
      mountains: ['#839a99', '#657f78', '#3f5950'],
      ground: ['#56664a', '#5a694d'],
      verge: ['#485943', '#516049'],
      shoulder: ['#aaa188', '#8d8a73'],
      road: ['#8a8679', '#918d80'],
      tracks: ['#777466', '#a5a091'],
      stones: ['#b7ae97', '#6b675a', '#777666'],
      plants: ['#293f36', '#3f5b42', '#637456'],
      haze: '#bfc4b3',
      dust: '179, 170, 146',
    },
    nieve: {
      sky: ['#536c92', '#9cbad0', '#e7e4e5'],
      sun: '#fbf3e3',
      mountains: ['#a0b2c6', '#8098b0', '#607890'],
      ground: ['#c6d6de', '#ccdce3'],
      verge: ['#a4bbca', '#afc3d1'],
      shoulder: ['#e2eaee', '#d5e2e8'],
      road: ['#90aaba', '#97aebb'],
      tracks: ['#788fa3', '#bacdd6'],
      stones: ['#edf3f5', '#788d9e', '#a5bdcb'],
      plants: ['#344d5b', '#486976', '#d9e6ea'],
      haze: '#dce5e9',
      dust: '224, 237, 247',
    },
    pitumarca: {
      sky: ['#486f98', '#8faec0', '#e4d6b9'],
      sun: '#fff1ca',
      mountains: ['#82909b', '#9d8174', '#82764e'],
      ground: ['#79774b', '#7d7a4d'],
      verge: ['#69633f', '#706744'],
      shoulder: ['#ab9169', '#a38b64'],
      road: ['#8e7f68', '#93836b'],
      tracks: ['#766852', '#ac987a'],
      stones: ['#c2b28e', '#675c4d', '#8c8066'],
      plants: ['#6a683c', '#999052', '#b7a166'],
      haze: '#d2bf9f',
      dust: '196, 166, 119',
    },
  };

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const mix = (start, end, fraction) => start + (end - start) * fraction;

  function random(seed) {
    const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
    return value - Math.floor(value);
  }

  function polygon(ctx, color, ...points) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath();
    ctx.fill();
  }

  function ellipse(ctx, color, x, y, width, height) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, width, height, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function band(ctx, color, far, near, a, b) {
    polygon(ctx, color,
      far.x + far.scale * a, far.y,
      far.x + far.scale * b, far.y,
      near.x + near.scale * b, near.y + 0.6,
      near.x + near.scale * a, near.y + 0.6);
  }

  class RallyRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.width = 0;
      this.height = 0;
      this.ratio = 1;
      this.projection = [];
      this.firstDepth = STEP;
    }

    render(state) {
      const width = this.canvas.clientWidth;
      const height = this.canvas.clientHeight;
      if (!width || !height) return;

      const ratio = Math.min(window.devicePixelRatio || 1, 1.75);
      if (width !== this.width || height !== this.height || ratio !== this.ratio) {
        this.canvas.width = Math.round(width * ratio);
        this.canvas.height = Math.round(height * ratio);
        this.width = width;
        this.height = height;
        this.ratio = ratio;
      }

      const { ctx } = this;
      const palette = landscapes[state.stage.id] || landscapes.tierra;
      const current = state.stage.sample(state.distance);
      const horizon = height * (0.387 + current.hill * 0.019);
      const focal = height * 1.07;
      const cameraFollow = mix(0.91, 0.76, clamp((width / height - 0.66) / 0.75, 0, 1));
      const cameraLateral = state.lateral * ROAD_HALF * cameraFollow;
      const speed = Math.max(state.speed, 0);
      const movement = Math.sin(state.distance * 1.44) * Math.min(0.065, speed * 0.0015);

      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      this.drawSky(state, palette, horizon);
      this.projectRoad(state, focal, horizon, cameraLateral, movement);
      this.drawCourse(state, palette, horizon);

      const car = this.atDepth(CAMERA_BACK);
      const carX = car.x + state.lateral * ROAD_HALF * car.scale;
      const carY = clamp(car.y, height * 0.7, height * 0.89);
      const carScale = clamp(height / 668, 0.54, 1.45);
      this.drawDust(state, palette, carX, carY, carScale);
      this.drawCar(state, carX, carY, carScale);
      this.drawVignette();
    }

    drawSky(state, palette, horizon) {
      const { ctx, width, height } = this;
      const sky = ctx.createLinearGradient(0, 0, 0, horizon * 1.09);
      sky.addColorStop(0, palette.sky[0]);
      sky.addColorStop(0.59, palette.sky[1]);
      sky.addColorStop(1, palette.sky[2]);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height);

      const sunX = width * (state.stage.id === 'tierra' ? 0.72 : 0.25);
      const sunY = horizon * 0.44;
      const glow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, height * 0.26);
      glow.addColorStop(0, `${palette.sun}90`);
      glow.addColorStop(0.31, `${palette.sun}37`);
      glow.addColorStop(1, `${palette.sun}00`);
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, horizon);
      ellipse(ctx, `${palette.sun}a8`, sunX, sunY, height * 0.024, height * 0.024);

      for (let i = 0; i < 13; i++) {
        const x = width * random(i + 412);
        const y = horizon * mix(0.18, 0.78, random(i + 425));
        const radius = width * mix(0.04, 0.17, random(i + 438));
        const cloud = ctx.createLinearGradient(x - radius, y, x + radius, y);
        cloud.addColorStop(0, `${palette.sun}00`);
        cloud.addColorStop(0.56, `${palette.sun}33`);
        cloud.addColorStop(1, `${palette.sun}00`);
        ellipse(ctx, cloud, x, y, radius, height * mix(0.0025, 0.009, random(i + 461)));
      }

      if (state.stage.id === 'pitumarca') {
        this.drawAndeanRidges(state, palette, horizon);
        return;
      }

      const desert = state.stage.id === 'tierra';
      const winter = state.stage.id === 'nieve';
      for (let layer = 0; layer < 3; layer++) {
        const base = horizon + height * (0.026 + 0.018 * layer);
        const stretch = width / (desert ? 18 : 23);
        const parallax = state.distance * (0.017 + 0.028 * layer) + state.lateral * (2 + layer);
        const tile = Math.floor(parallax / stretch);
        const offset = parallax - tile * stretch;
        const seed = tile + 210 * layer;
        const ridge = [];
        for (let i = -2; i < width / stretch + 3; i++) {
          const x = i * stretch - offset;
          const edge = Math.abs(x / width - 0.51);
          const elevation = height * (random(i + seed) * (0.105 - layer * 0.017) + edge * 0.15);
          ridge.push([x, base - elevation]);
        }

        const vertices = [0, base + height * 0.13];
        for (let i = 0; i < ridge.length; i++) {
          const [x, y] = ridge[i];
          if (desert && i < ridge.length - 1 && (i + tile) % 3 !== 0) {
            vertices.push(x, y, x + stretch * 0.63, y + stretch * 0.07);
          } else {
            vertices.push(x, y);
          }
        }

        vertices.push(width, base + height * 0.13);
        polygon(ctx, palette.mountains[layer], ...vertices);

        for (let i = 1; i < ridge.length - 1; i++) {
          const [x, y] = ridge[i];
          const [nextX, nextY] = ridge[i + 1];
          const [lastX, lastY] = ridge[i - 1];
          if (desert) {
            if ((i + tile) % 3 === 0) continue;
            polygon(ctx, '#22181826', x + stretch * 0.57, y + stretch * 0.07,
              nextX, nextY, nextX + stretch * 0.35, base, x + stretch * 0.39, base);
          } else if (y < lastY && y < nextY) {
            polygon(ctx, '#243b522c', x, y, nextX, nextY, nextX + stretch * 0.54, base,
              x + stretch * 0.14, base - height * 0.019);
            if (winter && layer < 2) {
              polygon(ctx, layer === 0 ? '#e4edf094' : '#d1dce4ae', x, y,
                mix(x, nextX, 0.47), mix(y, nextY, 0.47), x + stretch * 0.05, y + height * 0.025,
                x - stretch * 0.12, y + height * 0.015, mix(x, lastX, 0.36), mix(y, lastY, 0.36));
            }
          }
        }
      }
    }

    drawAndeanRidges(state, palette, horizon) {
      const { ctx, width, height } = this;
      const progress = clamp(state.distance / state.stage.length, 0, 1);
      const drift = progress * width * 0.12 + state.lateral * 5;
      const ridge = (color, depth, points) => {
        const vertices = points.flatMap(([x, rise]) => [x * width - drift * depth, horizon - rise * height]);
        polygon(ctx, color, ...vertices);
      };

      ridge(palette.mountains[0], 0.35, [[-0.2, 0.05], [-0.07, 0.16], [0.06, 0.18], [0.17, 0.235],
        [0.24, 0.198], [0.30, 0.218], [0.40, 0.147], [0.49, 0.112], [0.61, 0.163],
        [0.76, 0.128], [0.84, 0.147], [1.18, 0.02], [1.2, -0.15], [-0.2, -0.15]]);
      ridge('#d8dfda', 0.35, [[0.082, 0.19], [0.17, 0.235], [0.24, 0.198], [0.30, 0.218],
        [0.35, 0.182], [0.304, 0.192], [0.278, 0.177], [0.254, 0.186], [0.22, 0.169],
        [0.185, 0.195], [0.15, 0.181], [0.137, 0.189]]);
      ridge('#59697566', 0.35, [[0.17, 0.235], [0.24, 0.198], [0.295, 0.141],
        [0.35, 0.07], [0.20, 0.079], [0.185, 0.195]]);

      // A mineral-colored ridge inspired by the slopes around Vinicunca.
      ridge(palette.mountains[1], 0.62, [[0.39, -0.09], [0.54, 0.019], [0.67, 0.143],
        [0.741, 0.194], [0.791, 0.180], [0.844, 0.191], [0.895, 0.159], [0.966, 0.098],
        [1.18, 0.037], [1.2, -0.15], [0.39, -0.15]]);
      ridge('#a46f61', 0.62, [[0.57, 0.049], [0.67, 0.129], [0.745, 0.170], [0.796, 0.155],
        [0.848, 0.165], [0.913, 0.129], [0.966, 0.098], [1.075, 0.067], [0.96, 0.075],
        [0.901, 0.102], [0.841, 0.139], [0.795, 0.13], [0.747, 0.146], [0.666, 0.102]]);
      ridge('#bc9d71', 0.62, [[0.57, 0.049], [0.666, 0.102], [0.747, 0.146], [0.795, 0.13],
        [0.841, 0.139], [0.901, 0.102], [0.96, 0.075], [0.907, 0.083], [0.842, 0.125],
        [0.803, 0.113], [0.75, 0.128], [0.665, 0.087]]);
      ridge('#7e856a', 0.62, [[0.60, 0.035], [0.665, 0.087], [0.75, 0.128], [0.803, 0.113],
        [0.842, 0.125], [0.907, 0.083], [0.985, 0.057], [0.876, 0.061], [0.834, 0.104],
        [0.80, 0.096], [0.745, 0.108], [0.674, 0.069]]);
      ridge('#5f52565e', 0.62, [[0.741, 0.194], [0.791, 0.180], [0.786, 0.128],
        [0.842, 0.027], [0.769, 0.003], [0.751, 0.11]]);

      ridge(palette.mountains[2], 1, [[-0.2, 0.074], [-0.04, 0.098], [0.083, 0.124],
        [0.214, 0.102], [0.298, 0.065], [0.367, 0.034], [0.442, 0.012], [0.54, -0.018],
        [0.637, 0.014], [0.746, 0.027], [0.867, 0.059], [1.01, 0.075], [1.2, 0.049],
        [1.2, -0.16], [-0.2, -0.16]]);
      ridge('#999365', 1, [[-0.2, 0.074], [-0.04, 0.098], [0.083, 0.124], [0.214, 0.102],
        [0.298, 0.065], [0.367, 0.034], [0.321, 0.038], [0.211, 0.065], [0.096, 0.088],
        [-0.052, 0.051], [-0.2, 0.04]]);
      ridge('#a08b57', 1, [[0.637, 0.014], [0.746, 0.027], [0.867, 0.059], [1.01, 0.075],
        [1.2, 0.049], [1.2, 0.023], [1.023, 0.045], [0.880, 0.034], [0.765, 0.013]]);
    }

    projectRoad(state, focal, horizon, cameraLateral, movement) {
      const cameraDistance = state.distance - CAMERA_BACK;
      const mid = this.width / 2;
      let heading = 0;
      let bend = 0;
      let climb = 0;
      let previousDepth = 0;
      const firstWorld = (Math.floor(cameraDistance / STEP) + 2) * STEP;
      this.firstDepth = firstWorld - cameraDistance;
      this.projection.length = 0;

      for (let world = firstWorld; world - cameraDistance <= VIEW_DISTANCE; world += STEP) {
        const z = world - cameraDistance;
        const step = z - previousDepth;
        const { curve, hill } = state.stage.sample(clamp(world - step * 0.5, 0, state.stage.length));
        const turn = curve * 0.0125;
        bend += heading * step + turn * step * step * 0.5;
        heading += turn * step;
        climb += hill * step * 0.064;
        previousDepth = z;
        const scale = focal / z;
        this.projection.push({
          x: mid + (bend - cameraLateral) * scale,
          y: horizon + (CAMERA_HEIGHT + movement - climb) * scale,
          scale,
          world,
        });
      }
    }

    atDepth(z) {
      const index = clamp((z - this.firstDepth) / STEP, 0, this.projection.length - 1);
      const near = this.projection[Math.floor(index)];
      const far = this.projection[Math.ceil(index)];
      const fraction = (index % 1) * (this.firstDepth + Math.ceil(index) * STEP) / z;
      return {
        x: mix(near.x, far.x, fraction),
        y: mix(near.y, far.y, fraction),
        scale: mix(near.scale, far.scale, fraction),
      };
    }

    drawCourse(state, palette, horizon) {
      const { ctx, width, height, projection } = this;
      const winter = state.stage.id === 'nieve';
      const cameraDistance = state.distance - CAMERA_BACK;
      const firstWorld = projection[0].world;
      const lastWorld = projection.at(-1).world;
      const obstacles = (state.stage.obstacles ?? [])
        .filter(({ distance, halfLength }) => distance - halfLength >= firstWorld && distance + halfLength <= lastWorld)
        .sort((a, b) => (b.distance - b.halfLength) - (a.distance - a.halfLength));
      let obstacleIndex = 0;
      ctx.fillStyle = palette.ground[0];
      ctx.fillRect(0, horizon + height * 0.028, width, height);

      for (let i = projection.length - 2; i >= 0; i--) {
        const near = projection[i];
        const far = projection[i + 1];
        const firstObstacle = obstacleIndex;
        while (obstacleIndex < obstacles.length
          && obstacles[obstacleIndex].distance - obstacles[obstacleIndex].halfLength >= near.world) {
          obstacleIndex++;
        }
        if (near.y <= far.y || far.y >= height + 65) continue;

        const strip = Math.floor(near.world / STEP);
        const pattern = Math.abs(strip) % 2;
        ctx.fillStyle = palette.ground[pattern];
        ctx.fillRect(0, far.y, width, near.y - far.y + 0.75);

        band(ctx, palette.verge[pattern], far, near, -ROAD_HALF - 1.42, ROAD_HALF + 1.42);
        band(ctx, palette.shoulder[pattern], far, near, -ROAD_HALF - 0.35, ROAD_HALF + 0.35);
        band(ctx, palette.road[pattern], far, near, -ROAD_HALF, ROAD_HALF);

        ctx.globalAlpha = winter ? 0.63 : 0.46;
        for (const center of [-2.45, 2.45]) {
          band(ctx, palette.tracks[0], far, near, center - 0.67, center + 0.67);
          band(ctx, palette.tracks[1], far, near, center - 0.09, center + 0.22);
        }
        ctx.globalAlpha = 1;

        if (i < 55) this.drawSurfaceTexture(near, far, strip, palette);

        const haze = clamp((i - 31) * 0.0027, 0, 0.22);
        if (haze) {
          ctx.globalAlpha = haze;
          ctx.fillStyle = palette.haze;
          ctx.fillRect(0, far.y, width, near.y - far.y + 0.75);
          ctx.globalAlpha = 1;
        }

        this.drawScenery(state, palette, near, far, strip);
        for (let index = firstObstacle; index < obstacleIndex; index++) {
          this.drawObstacle(obstacles[index], cameraDistance);
        }
      }
    }

    drawObstacle(obstacle, cameraDistance) {
      const { ctx, width } = this;
      const { distance, lateral, halfWidth, halfLength, type } = obstacle;
      const near = this.atDepth(distance - halfLength - cameraDistance);
      const far = this.atDepth(distance + halfLength - cameraDistance);
      const center = lateral * ROAD_HALF;
      const halfSpan = halfWidth * ROAD_HALF;
      const x = near.x + center * near.scale;
      const w = halfSpan * near.scale;
      if (x < -w || x > width + w) return;

      const backX = far.x + center * far.scale;
      const backW = halfSpan * far.scale;
      polygon(ctx, '#2122235e', x - w, near.y, x + w, near.y,
        backX + backW, far.y, backX - backW, far.y);

      ctx.save();
      ctx.translate(x, near.y);
      ctx.scale(w, near.scale);
      switch (type) {
        case 'barrier': this.drawBarrier(); break;
        case 'log': this.drawLog(); break;
        case 'ice': this.drawIce(); break;
        default: this.drawBoulder();
      }
      ctx.restore();
    }

    drawBarrier() {
      const { ctx } = this;
      for (const side of [-1, 1]) {
        ctx.fillStyle = '#292826';
        ctx.fillRect(side * 0.74 - 0.13, -1.14, 0.26, 1.13);
        ctx.fillStyle = '#717370';
        ctx.fillRect(side * 0.74 - 0.1, -1.13, 0.06, 1.05);
      }
      ctx.fillStyle = '#3c241c';
      ctx.fillRect(-1, -1.04, 2, 0.71);
      ctx.fillStyle = '#ff7533';
      ctx.fillRect(-0.96, -1.01, 1.92, 0.61);
      ctx.fillStyle = '#ffb473';
      ctx.fillRect(-0.96, -1.01, 1.92, 0.07);
      for (const offset of [-0.69, -0.12, 0.45]) {
        polygon(ctx, '#fff1d2', offset, -0.94, offset + 0.27, -0.94,
          offset + 0.06, -0.47, offset - 0.21, -0.47);
      }
    }

    drawBoulder() {
      const { ctx } = this;
      polygon(ctx, '#413936', -1, -0.1, -0.91, -0.75, -0.51, -1.25,
        0.27, -1.47, 0.71, -1.15, 0.97, -0.6, 1, -0.19, 0.65, -0.04, -0.53, 0);
      polygon(ctx, '#a0998a', -0.85, -0.77, -0.49, -1.2, 0.25, -1.42,
        0.67, -1.11, 0.31, -0.72, -0.23, -0.54);
      polygon(ctx, '#716957', -0.85, -0.77, -0.23, -0.54, -0.06, -0.12,
        -0.51, -0.07, -0.94, -0.16);
      polygon(ctx, '#625750', -0.23, -0.54, 0.31, -0.72, 0.67, -1.11,
        0.91, -0.58, 0.94, -0.24, 0.62, -0.1, -0.06, -0.12);
      polygon(ctx, '#c0ae8b', -0.48, -1.15, 0.25, -1.39, 0.52, -1.16,
        0.07, -1.07, -0.21, -0.86);
    }

    drawLog() {
      const { ctx } = this;
      polygon(ctx, '#38261e', -0.87, -0.09, -0.97, -0.51, -0.83, -0.92,
        0.66, -1.02, 0.93, -0.72, 0.96, -0.35, 0.8, -0.045);
      polygon(ctx, '#70452c', -0.79, -0.43, -0.77, -0.86, 0.66, -0.95,
        0.87, -0.69, 0.63, -0.63, -0.24, -0.56);
      polygon(ctx, '#a8683c', -0.77, -0.79, 0.61, -0.9, 0.81, -0.72,
        0.19, -0.67, -0.25, -0.71, -0.61, -0.62);
      polygon(ctx, '#8b5a39', -0.72, -0.32, 0.11, -0.48, 0.59, -0.45,
        0.22, -0.36, -0.22, -0.36, -0.74, -0.22);
      ellipse(ctx, '#33271e', -0.78, -0.48, 0.22, 0.45);
      ellipse(ctx, '#d1a46b', -0.78, -0.49, 0.167, 0.36);
      ellipse(ctx, '#9c6b48', -0.78, -0.49, 0.117, 0.26);
      ellipse(ctx, '#dfb67d', -0.78, -0.49, 0.089, 0.2);
      ellipse(ctx, '#916a4a', -0.77, -0.47, 0.041, 0.083);
    }

    drawIce() {
      const { ctx } = this;
      polygon(ctx, '#264c63', -1, -0.11, -0.92, -0.55, -0.6, -0.79, -0.19, -1.38,
        0.18, -1.17, 0.4, -1.24, 0.84, -0.75, 1, -0.18, 0.7, 0, -0.63, -0.02);
      polygon(ctx, '#d0f3fd', -0.87, -0.51, -0.57, -0.75, -0.18, -1.31,
        0.19, -1.1, 0.43, -1.17, 0.78, -0.71, 0.31, -0.57, -0.29, -0.64);
      polygon(ctx, '#5799b5', -0.87, -0.51, -0.29, -0.64, 0.06, -0.11,
        -0.62, -0.1, -0.94, -0.18);
      polygon(ctx, '#8dc9e1', -0.29, -0.64, 0.31, -0.57, 0.78, -0.71,
        0.92, -0.21, 0.69, -0.07, 0.06, -0.11);
      polygon(ctx, '#f0fdff', -0.18, -1.31, -0.02, -0.94, -0.3, -0.7, -0.65, -0.63);
      polygon(ctx, '#d5f4fd', 0.31, -0.57, 0.52, -0.31, 0.39, -0.39, 0.06, -0.11);
    }

    drawSurfaceTexture(near, far, seed, palette) {
      const { ctx, width } = this;
      for (let i = 0; i < 17; i++) {
        const variation = seed * 23 + i * 7;
        const lateral = i < 7 ? mix(-ROAD_HALF, ROAD_HALF, random(variation))
          : (random(variation + 1) < 0.5 ? -1 : 1) * mix(5, 30, random(variation + 2));
        const progress = random(variation + 3);
        const scale = mix(near.scale, far.scale, progress);
        const x = mix(near.x, far.x, progress) + lateral * scale;
        if (x < -20 || x > width + 20) continue;
        const y = mix(near.y, far.y, progress);
        const size = scale * mix(0.017, i < 7 ? 0.09 : 0.19, random(variation + 4));
        ctx.globalAlpha = i < 7 ? 0.48 : 0.58;
        ellipse(ctx, palette.stones[i % palette.stones.length], x, y, size * 2, size * 0.53);
      }
      ctx.globalAlpha = 1;
    }

    drawScenery(state, palette, near, far, seed) {
      const { ctx, width } = this;
      const district = state.stage.id;

      if (near.world <= state.stage.length && far.world > state.stage.length) {
        const fraction = (state.stage.length - near.world) / STEP;
        this.drawFinish({
          x: mix(near.x, far.x, fraction),
          y: mix(near.y, far.y, fraction),
          scale: mix(near.scale, far.scale, fraction),
        });
      }

      for (const side of [-1, 1]) {
        if ((seed + (side === 1 ? 3 : 0)) % 5 === 0) {
          const x = near.x + side * near.scale * (ROAD_HALF + 0.61);
          this.drawPost(x, near.y, near.scale, district);
        }

        const variation = seed * 17 + side * 19;
        if (random(variation + 4) > (district === 'tierra' ? 0.52 : 0.68)) continue;
        const depth = random(variation + 12);
        const scale = mix(near.scale, far.scale, depth);
        const lateral = side * mix(ROAD_HALF + 1.85, district === 'tierra' ? 27 : 23, random(variation + 7));
        const x = mix(near.x, far.x, depth) + scale * lateral;
        const y = mix(near.y, far.y, depth);
        const size = mix(0.45, 1.44, random(variation + 13)) * scale;
        if (x < -size * 4 || x > width + size * 4) continue;

        if (district === 'tierra' || district === 'pitumarca') {
          this.drawScrub(x, y, size, palette, variation);
        } else if (random(variation + 18) > 0.25) {
          this.drawPine(x, y, size, palette, district === 'nieve', variation);
        } else {
          this.drawScrub(x, y, size, palette, variation);
        }
      }

      if (seed % 43 === 14) {
        const { curve } = state.stage.sample(clamp(near.world + 29, 0, state.stage.length));
        if (Math.abs(curve) > 0.3) {
          const side = curve > 0 ? -1 : 1;
          this.drawChevron(near.x + side * near.scale * (ROAD_HALF + 1.21), near.y, near.scale, -side);
        }
      }

      ctx.globalAlpha = 1;
    }

    drawPost(x, y, s, district) {
      const { ctx, width } = this;
      if (x < -10 || x > width + 10 || s < 1.5) return;
      const length = s * (district === 'nieve' ? 1.14 : 0.61);
      const cap = s * 0.12;
      polygon(ctx, '#2b2b2663', x, y, x + s * 0.55, y + s * 0.055, x + s * 0.25, y + s * 0.12);
      ctx.fillStyle = district === 'nieve' ? '#eb8d39' : '#ece1bd';
      ctx.fillRect(x - cap * 0.5, y - length, cap, length);
      ctx.fillStyle = '#a3432e';
      ctx.fillRect(x - cap * 0.52, y - length, cap * 1.04, length * 0.23);
    }

    drawScrub(x, y, s, palette, seed) {
      const { ctx } = this;
      ellipse(ctx, '#2c251e39', x + s * 0.42, y + s * 0.025, s * 1.24, s * 0.16);
      if (random(seed + 84) < 0.45) {
        polygon(ctx, palette.stones[1], x - s * 0.85, y, x - s * 0.56, y - s * 0.43,
          x + s * 0.05, y - s * 0.63, x + s * 0.67, y - s * 0.43, x + s, y);
        polygon(ctx, palette.stones[2], x - s * 0.56, y - s * 0.43, x + s * 0.05, y - s * 0.63,
          x + s * 0.67, y - s * 0.43, x + s * 0.15, y - s * 0.28);
        return;
      }

      for (let i = 0; i < 7; i++) {
        const spread = s * mix(-0.95, 0.95, random(seed + i * 3));
        const length = s * mix(0.22, 0.72, random(seed + i * 3 + 1));
        polygon(ctx, palette.plants[i % 3], x - s * 0.29, y, x + spread - 0.22 * s, y - length * 0.8,
          x + spread, y - length, x + spread + 0.24 * s, y - length * 0.74, x + s * 0.38, y);
      }
    }

    drawPine(x, y, s, palette, winter, seed) {
      const { ctx } = this;
      const height = s * mix(3, 5.5, random(seed + 32));
      const lean = s * mix(-0.35, 0.35, random(seed + 50));
      ellipse(ctx, '#202c3444', x + s * 0.45, y + s * 0.01, s * 1.32, s * 0.22);
      polygon(ctx, '#584a3a', x - s * 0.15, y, x + lean - s * 0.07, y - height * 0.81,
        x + lean + s * 0.07, y - height * 0.81, x + s * 0.16, y);

      for (let branch = 0; branch < 4; branch++) {
        const top = y - height * (0.98 - branch * 0.18);
        const middle = x + lean * (1 - branch * 0.2);
        const span = s * (0.62 + branch * 0.29);
        const bottom = top + height * 0.37;
        polygon(ctx, palette.plants[0], middle, top, middle + span, bottom - s * 0.11,
          middle + span * 0.38, bottom - s * 0.13, middle + span * 0.17, bottom,
          middle - span * 0.82, bottom - s * 0.07, middle - span * 1.08, bottom - s * 0.15);
        polygon(ctx, palette.plants[1], middle, top, middle - span * 1.08, bottom - s * 0.15,
          middle - span * 0.19, bottom - s * 0.27);
        if (winter) {
          polygon(ctx, palette.plants[2], middle, top + height * 0.037, middle - span * 0.79, bottom - height * 0.054,
            middle - span * 0.23, bottom - height * 0.07, middle - span * 0.06, bottom - height * 0.026,
            middle + span * 0.65, bottom - height * 0.077, middle + span * 0.24, bottom - height * 0.09);
        }
      }
    }

    drawChevron(x, y, s, direction) {
      const { ctx, width } = this;
      if (s < 2 || x < -s || x > width + s) return;
      ctx.fillStyle = '#382f29';
      ctx.fillRect(x - s * 0.057, y - s * 1.66, s * 0.11, s * 1.66);
      ctx.fillStyle = '#242522';
      ctx.fillRect(x - s * 0.61, y - s * 2.08, s * 1.22, s * 0.69);
      ctx.fillStyle = '#edbc61';
      ctx.fillRect(x - s * 0.555, y - s * 2.025, s * 1.11, s * 0.58);
      const center = y - s * 1.735;
      polygon(ctx, '#282825', x - direction * s * 0.26, center - s * 0.21,
        x - direction * s * 0.035, center - s * 0.21, x + direction * s * 0.31, center,
        x - direction * s * 0.035, center + s * 0.21, x - direction * s * 0.26, center + s * 0.21,
        x + direction * s * 0.07, center);
    }

    drawFinish(point) {
      const { ctx } = this;
      const span = point.scale * (ROAD_HALF + 0.9);
      const top = point.y - point.scale * 3.35;
      const border = point.scale * 0.22;
      ctx.fillStyle = '#202425';
      ctx.fillRect(point.x - span - border, top, border * 2, point.y - top);
      ctx.fillRect(point.x + span - border, top, border * 2, point.y - top);
      ctx.fillStyle = '#f2eadd';
      ctx.fillRect(point.x - span - border, top, (span + border) * 2, border * 3);
      ctx.fillStyle = '#242727';
      const cell = (span + border) / 9;
      for (let i = 0; i < 18; i++) {
        ctx.fillRect(point.x - span - border + cell * i, top + (i % 2) * border * 1.5,
          cell + 0.2, border * 1.5);
      }
      ctx.fillStyle = '#ff693b';
      ctx.fillRect(point.x - span - border, top + border * 3, (span + border) * 2, border * 0.58);
    }

    drawDust(state, palette, x, y, scale) {
      const { ctx } = this;
      const intensity = clamp(state.speed / (state.offroad ? 28 : 40), 0, 1);
      if (intensity < 0.05) return;

      for (let i = 0; i < 36; i++) {
        const phase = (state.distance * (0.026 + (i % 6) * 0.0045) + random(i + 610)) % 1;
        const side = i % 2 === 0 ? -1 : 1;
        const spread = (random(i + 917) - 0.5) * 95 * phase;
        const dustX = x + (side * (55 + phase * 44) + spread - state.steer * phase * 23) * scale;
        const dustY = y + (phase * 110 - 4 + random(i + 651) * 11) * scale;
        const radius = (4 + phase * 31 + random(i + 759) * 11) * scale;
        const alpha = (1 - phase) * intensity * (state.stage.id === 'nieve' ? 0.25 : 0.18);
        const cloud = ctx.createRadialGradient(dustX, dustY, 0, dustX, dustY, radius);
        cloud.addColorStop(0, `rgba(${palette.dust}, ${alpha})`);
        cloud.addColorStop(1, `rgba(${palette.dust}, 0)`);
        ellipse(ctx, cloud, dustX, dustY, radius, radius * 0.63);
      }
    }

    drawCar(state, x, y, scale) {
      const { ctx } = this;
      const bounce = Math.sin(state.distance * 1.2) * clamp(state.speed * 0.035, 0, 1.8)
        * (state.offroad ? 1.8 : 1);
      const lean = state.steer * clamp(state.speed * 0.00085, 0, 0.043);
      ctx.save();
      ctx.translate(x, y + bounce);
      ctx.scale(scale, scale);
      ellipse(ctx, '#21191048', 0, -4, 109, 18);
      ellipse(ctx, '#19170e83', 0, -4, 80, 11);
      ctx.rotate(lean);

      const body = ctx.createLinearGradient(0, -79, 0, -8);
      body.addColorStop(0, '#ff9141');
      body.addColorStop(0.38, '#ed552c');
      body.addColorStop(0.76, '#b32f25');
      body.addColorStop(1, '#79241e');

      const glass = ctx.createLinearGradient(0, -68, 0, -37);
      glass.addColorStop(0, '#5d6870');
      glass.addColorStop(0.32, '#3e4b53');
      glass.addColorStop(1, '#192128');

      for (const side of [-1, 1]) {
        const wheel = side * 70;
        polygon(ctx, '#111315', wheel - 12, -40, wheel + 13, -40, wheel + 15, -9,
          wheel + 12, 1, wheel - 12, 1, wheel - 15, -10);
        polygon(ctx, '#242426', side * 62, -27, side * 80, -28, side * 81, -6, side * 64, -5);
        for (let i = 0; i < 4; i++) {
          ctx.fillStyle = '#393733';
          ctx.fillRect(wheel - 9 + i * 5, -10, 1.8, 8);
        }
      }

      polygon(ctx, '#451f20', -86, -43, -73, -62, -56, -66, -40, -82, 39, -82,
        56, -66, 73, -62, 86, -42, 85, -15, 75, -8, -75, -8, -85, -15);
      polygon(ctx, body, -83, -43, -70, -61, -53, -65, -36, -80, 36, -80,
        53, -65, 70, -61, 83, -43, 82, -18, 70, -10, -70, -10, -82, -18);

      polygon(ctx, '#f67433', -68, -56, -51, -68, -34, -82, 32, -83, 53, -67, 68, -53,
        45, -42, -45, -42);
      polygon(ctx, '#f99a57', -44, -73, -31, -80, 29, -81, 45, -72, 33, -71, -36, -70);
      polygon(ctx, '#242725', -8, -83, -5, -87, 10, -87, 15, -83);
      polygon(ctx, '#22282d', -53, -69, 54, -69, 66, -49, 52, -43, -52, -43, -66, -49);
      polygon(ctx, glass, -50, -67, 51, -67, 61, -50, 51, -46, -51, -46, -62, -50);
      polygon(ctx, '#b3c4c53b', -45, -65, 48, -65, 54, -58, -53, -58);
      polygon(ctx, '#bbc2bf46', -24, -64, -18, -64, 15, -48, 7, -48);
      polygon(ctx, '#121b20af', -26, -51, -15, -53, -12, -52, -23, -49, 6, -51, 6, -50, -27, -47);

      polygon(ctx, '#f0e5d1', -77, -55, -65, -61, -50, -43, -59, -33, -69, -35);
      polygon(ctx, '#f0e5d1', 65, -61, 77, -55, 72, -38, 60, -35, 52, -44);
      polygon(ctx, '#d2c6b2', -69, -52, -61, -53, -49, -42, -54, -39);
      polygon(ctx, '#d2c6b2', 69, -52, 61, -53, 49, -42, 54, -39);

      polygon(ctx, '#24292b', -76, -48, -70, -54, 71, -54, 77, -48, 73, -43, -73, -43);
      polygon(ctx, '#45484a', -71, -52, 70, -52, 75, -48, -75, -48);
      ctx.fillStyle = '#141718';
      ctx.fillRect(-53, -45, 4, 6);
      ctx.fillRect(49, -45, 4, 6);
      polygon(ctx, '#c54229', -80, -38, -59, -40, 60, -40, 82, -37, 79, -21, -79, -21);
      polygon(ctx, '#25272a', -78, -24, -62, -26, 62, -26, 78, -24, 78, -15, 69, -10, -69, -10, -78, -15);
      polygon(ctx, '#3c3a38', -67, -22, 67, -22, 57, -13, -57, -13);
      polygon(ctx, '#1c1c1e', -31, -20, 32, -20, 25, -13, -25, -13);
      ctx.fillStyle = '#a7442d';
      ctx.fillRect(-64, -13, 128, 2);

      for (const side of [-1, 1]) {
        const tailX = side * 70;
        polygon(ctx, '#372124', side * 80, -38, side * 56, -39, side * 53, -30, side * 79, -28);
        ellipse(ctx, '#ff3d2925', tailX, -34, 18, 7);
        polygon(ctx, '#ff5245', side * 78, -36, side * 57, -36, side * 55, -32, side * 77, -32);
        polygon(ctx, '#ffb685', side * 77, -36, side * 58, -36, side * 57, -34, side * 76, -34);
        polygon(ctx, '#d8c5a9', side * 73, -31, side * 58, -31, side * 56, -30, side * 73, -30);
        polygon(ctx, '#e15532', side * 76, -19, side * 66, -19, side * 64, -16, side * 74, -16);
      }

      ctx.fillStyle = '#ded0af';
      ctx.fillRect(-15, -34, 30, 9);
      ctx.textAlign = 'center';
      ctx.font = 'bold 5.4px monospace';
      ctx.fillStyle = '#352e27';
      ctx.fillText('RS 27', 0, -28);
      ellipse(ctx, '#111317', 47, -9, 8, 3.6);
      ellipse(ctx, '#787674', 47, -9.6, 5.5, 2);
      ellipse(ctx, '#212122', 47, -9.4, 3.9, 1.35);
      polygon(ctx, '#ff814d', -48, -10, -42, -10, -39, -4, -45, -4);
      ctx.restore();
    }

    drawVignette() {
      const { ctx, width, height } = this;
      const radius = Math.hypot(width, height) / 2;
      const vignette = ctx.createRadialGradient(width * 0.5, height * 0.47, radius * 0.37,
        width * 0.5, height * 0.47, radius * 1.1);
      vignette.addColorStop(0, '#100f1000');
      vignette.addColorStop(1, '#100f106c');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, width, height);
    }
  }

  window.RallyRenderer = RallyRenderer;
})();
