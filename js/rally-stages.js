(function () {
  'use strict';

  const obstacleSizes = {
    boulder: { halfWidth: 0.19, halfLength: 1.25 },
    barrier: { halfWidth: 0.25, halfLength: 0.65 },
    log: { halfWidth: 0.23, halfLength: 0.85 },
    ice: { halfWidth: 0.21, halfLength: 1.35 },
  };

  const ROUTE_SAMPLE_SPACING = 4;
  const METERS_PER_DEGREE = Math.PI * 6371008.8 / 180;
  const TURN_SAMPLE_RADIUS = 16;
  const GRADE_SAMPLE_RADIUS = 25;
  // Match the curve and hill scales used when the renderer projects the road.
  const RADIANS_PER_METER_AT_MAX_CURVE = 0.0125;
  const GRADE_AT_MAX_HILL = 0.064;

  function defineStage(id, name, surface, length, grip, grade, bends, obstacleLayout) {
    const obstacles = obstacleLayout.map(([distance, type, lateral, safeSide]) => ({
      distance, lateral, type, ...obstacleSizes[type], safeSide,
    }));

    return {
      id, name, surface, length, grip, obstacles,
      sample(distance) {
        const bend = bends.find(([start, , end]) => distance >= start && distance <= end);
        let curve = 0;
        if (bend) {
          const [start, apex, end, strength] = bend;
          const progress = distance < apex
            ? (distance - start) / (apex - start)
            : (end - distance) / (end - apex);
          curve = strength * (0.5 - 0.5 * Math.cos(progress * Math.PI));
        }
        const hill = grade * (0.71 * Math.sin(distance / 89) + 0.29 * Math.sin(distance / 37));
        return { curve, hill };
      },
      nextTurn(distance, lookahead) {
        const bend = bends.find(([start, apex]) => distance + lookahead >= start && distance <= apex + 8);
        if (!bend) return null;
        const strength = bend[3];
        return { right: strength > 0, tight: Math.abs(strength) >= 0.66 };
      },
    };
  }

  function projectRoute(coordinates) {
    if (!Array.isArray(coordinates) || coordinates.length < 2 || !Array.isArray(coordinates[0])) return [];

    const [latitude, longitude] = coordinates[0];
    const longitudeScale = METERS_PER_DEGREE * Math.cos(latitude * Math.PI / 180);
    const points = [];
    for (const [lat, lon, elevation] of coordinates) {
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
      const east = (lon - longitude) * longitudeScale;
      const north = (lat - latitude) * METERS_PER_DEGREE;
      const previous = points.at(-1);
      const segmentLength = previous ? Math.hypot(east - previous.east, north - previous.north) : 0;
      if (previous && segmentLength < 0.01) continue;
      points.push({ east, north, elevation, distance: (previous?.distance ?? 0) + segmentLength });
    }
    return points;
  }

  function routePointAt(points, distance) {
    let left = 0;
    let right = points.length - 1;
    if (distance <= points[left].distance) return points[left];
    if (distance >= points[right].distance) return points[right];

    while (right - left > 1) {
      const middle = (left + right) >> 1;
      if (points[middle].distance <= distance) left = middle;
      else right = middle;
    }

    const start = points[left];
    const end = points[right];
    const fraction = (distance - start.distance) / (end.distance - start.distance);
    return {
      east: start.east + (end.east - start.east) * fraction,
      north: start.north + (end.north - start.north) * fraction,
      elevation: start.elevation + (end.elevation - start.elevation) * fraction,
    };
  }

  function routeTurnNotes(samples) {
    const turns = [];
    for (const { distance, curve } of samples) {
      const strength = Math.abs(curve);
      if (strength < 0.24) continue;

      const right = curve > 0;
      const previous = turns.at(-1);
      if (!previous || previous.right !== right || distance - previous.end > 12) {
        turns.push({ start: distance, end: distance, apex: distance, right, strength });
      } else {
        previous.end = distance;
        if (strength > previous.strength) {
          previous.apex = distance;
          previous.strength = strength;
        }
      }
    }
    return turns;
  }

  function routeObstacles(length, sample) {
    const obstacles = [];
    let groups = 0;
    let target = 122;
    while (target < length - 100) {
      const difficulty = target / length;
      const lastCandidate = Math.min(target + 70, length - 100);
      for (let distance = target; distance <= lastCandidate; distance += 5) {
        const nearbyCurves = [distance - 12, distance, distance + 12].map((point) => Math.abs(sample(point).curve));
        if (Math.max(...nearbyCurves) > 0.37) continue;

        const direction = groups % 2 === 0 ? 1 : -1;
        if (difficulty > 0.55 && groups % 5 === 4) {
          obstacles.push({ distance, lateral: -0.67, type: 'barrier', ...obstacleSizes.barrier });
          obstacles.push({ distance, lateral: 0.67, type: 'boulder', ...obstacleSizes.boulder });
        } else {
          const type = groups % 3 === 2 ? 'barrier' : 'boulder';
          const lateral = direction * (0.23 + difficulty * 0.09);
          const safeSide = groups < 2 ? (direction === 1 ? 'left' : 'right') : undefined;
          obstacles.push({ distance, lateral, safeSide, type, ...obstacleSizes[type] });
        }
        target = distance;
        groups += 1;
        break;
      }
      target += 220 - 110 * difficulty;
    }
    return obstacles;
  }

  function defineRouteStage(route) {
    const points = projectRoute(route?.points);
    if (points.length < 2) return null;

    const length = points.at(-1).distance;
    const elevations = points.filter(({ elevation }) => Number.isFinite(elevation));
    const samples = [];
    const sampleCount = Math.ceil(length / ROUTE_SAMPLE_SPACING) + 1;
    for (let index = 0; index < sampleCount; index += 1) {
      const distance = Math.min(index * ROUTE_SAMPLE_SPACING, length);
      const before = Math.max(0, distance - TURN_SAMPLE_RADIUS);
      const after = Math.min(length, distance + TURN_SAMPLE_RADIUS);
      let curve = 0;
      if (before < distance && distance < after) {
        const a = routePointAt(points, before);
        const b = routePointAt(points, distance);
        const c = routePointAt(points, after);
        // Compass bearings increase clockwise, which matches the engine's right-turn sign.
        const firstHeading = Math.atan2(b.east - a.east, b.north - a.north);
        const secondHeading = Math.atan2(c.east - b.east, c.north - b.north);
        const change = secondHeading - firstHeading;
        const radians = Math.atan2(Math.sin(change), Math.cos(change));
        const curvature = 2 * radians / (after - before);
        curve = Math.max(-1, Math.min(1, curvature / RADIANS_PER_METER_AT_MAX_CURVE));
        curve *= Math.min(1, distance / TURN_SAMPLE_RADIUS, (length - distance) / TURN_SAMPLE_RADIUS);
      }

      let hill = 0;
      if (elevations.length >= 2) {
        const gradeStart = Math.max(0, distance - GRADE_SAMPLE_RADIUS);
        const gradeEnd = Math.min(length, distance + GRADE_SAMPLE_RADIUS);
        const rise = routePointAt(elevations, gradeEnd).elevation - routePointAt(elevations, gradeStart).elevation;
        hill = Math.max(-1, Math.min(1, (rise / (gradeEnd - gradeStart)) / GRADE_AT_MAX_HILL));
      }
      samples.push({ distance, curve, hill });
    }

    function sample(distance) {
      const bound = Math.max(0, Math.min(length, distance));
      const index = Math.floor(bound / ROUTE_SAMPLE_SPACING);
      const first = samples[index];
      const second = samples[index + 1];
      if (!second) return { curve: first.curve, hill: first.hill };
      const fraction = (bound - first.distance) / (second.distance - first.distance);
      return {
        curve: first.curve + (second.curve - first.curve) * fraction,
        hill: first.hill + (second.hill - first.hill) * fraction,
      };
    }

    const turns = routeTurnNotes(samples);
    return {
      id: 'pitumarca', name: 'Camino a Vinicunca', surface: 'Vía afirmada', length, grip: 0.83,
      route, sample, obstacles: routeObstacles(length, sample),
      nextTurn(distance, lookahead) {
        const turn = turns.find(({ start, apex }) => start <= distance + lookahead && distance <= apex + 8);
        return turn ? { right: turn.right, tight: turn.strength >= 0.66 } : null;
      },
    };
  }

  window.RallyStages = {
    tierra: defineStage('tierra', 'Cañón Rojo', 'Tierra', 1600, 0.99, 0.33, [
      [125, 180, 240, 0.37], [260, 326, 388, -0.53], [435, 505, 585, 0.51],
      [595, 675, 735, -0.48], [780, 880, 968, -0.42], [975, 1050, 1116, 0.59],
      [1146, 1200, 1268, -0.51], [1310, 1405, 1505, 0.56],
    ], [
      [76, 'boulder', 0.22, 'left'], [247, 'boulder', -0.38, 'right'],
      [414, 'barrier', 0.35], [551, 'boulder', -0.30], [647, 'log', 0.36],
      [758, 'barrier', -0.27], [849, 'boulder', 0.30], [951, 'boulder', -0.33],
      [1023, 'log', 0.30], [1118, 'barrier', -0.67], [1118, 'boulder', 0.65],
      [1218, 'barrier', -0.29], [1288, 'boulder', 0.26],
      [1358, 'boulder', -0.63], [1358, 'log', 0.67], [1439, 'boulder', -0.28],
      [1513, 'barrier', -0.68], [1513, 'barrier', 0.68],
    ]),
    gravilla: defineStage('gravilla', 'Bosque de Pinos', 'Gravilla', 1900, 0.78, 0.43, [
      [105, 172, 244, -0.5], [250, 312, 383, 0.64], [387, 440, 509, -0.71],
      [558, 622, 716, 0.52], [725, 817, 884, 0.66], [888, 946, 1018, -0.75],
      [1049, 1125, 1200, 0.57], [1238, 1301, 1370, -0.69], [1372, 1428, 1486, 0.63],
      [1520, 1597, 1680, 0.56], [1688, 1748, 1819, -0.55],
    ], [
      [70, 'log', -0.20, 'right'], [225, 'barrier', 0.28, 'left'],
      [378, 'boulder', -0.32], [524, 'log', 0.34], [663, 'barrier', -0.34],
      [770, 'log', 0.29], [874, 'boulder', -0.30], [984, 'barrier', 0.28],
      [1065, 'log', -0.27], [1167, 'barrier', -0.69], [1167, 'log', 0.67],
      [1244, 'boulder', 0.30], [1331, 'barrier', -0.27],
      [1394, 'log', -0.65], [1394, 'boulder', 0.59], [1476, 'log', 0.31],
      [1552, 'barrier', -0.30], [1629, 'boulder', 0.28],
      [1695, 'log', -0.65], [1695, 'barrier', 0.67], [1772, 'log', -0.28],
      [1840, 'barrier', -0.65], [1840, 'barrier', 0.65],
    ]),
    nieve: defineStage('nieve', 'Paso Blanco', 'Nieve', 2100, 0.57, 0.53, [
      [91, 157, 234, 0.54], [243, 297, 364, -0.74], [368, 423, 486, 0.78],
      [504, 578, 649, -0.66], [664, 720, 786, 0.58], [812, 880, 973, 0.77],
      [978, 1032, 1110, -0.81], [1115, 1181, 1247, 0.72], [1275, 1336, 1395, -0.62],
      [1406, 1478, 1551, -0.66], [1560, 1625, 1698, 0.84], [1703, 1762, 1819, -0.75],
      [1832, 1894, 1969, 0.68],
    ], [
      [63, 'ice', 0.20, 'left'], [208, 'ice', -0.30, 'right'],
      [350, 'ice', 0.34], [486, 'log', -0.28], [614, 'ice', 0.28],
      [706, 'ice', -0.29], [806, 'barrier', 0.29], [920, 'ice', -0.26],
      [997, 'log', 0.28], [1077, 'ice', -0.65], [1077, 'ice', 0.63],
      [1152, 'barrier', 0.25], [1233, 'ice', -0.63], [1233, 'log', 0.66],
      [1301, 'ice', -0.26], [1382, 'log', 0.29], [1443, 'ice', -0.65],
      [1443, 'barrier', 0.68], [1539, 'ice', -0.29], [1587, 'barrier', 0.32],
      [1675, 'log', -0.67], [1675, 'ice', 0.62], [1734, 'ice', -0.25],
      [1803, 'barrier', -0.65], [1803, 'ice', 0.63], [1864, 'ice', 0.26],
      [1940, 'ice', -0.62], [1940, 'log', 0.62], [2004, 'ice', -0.26],
      [2055, 'barrier', -0.64], [2055, 'barrier', 0.64],
    ]),
  };

  const pitumarca = defineRouteStage(window.RallyPitumarcaRoute);
  if (pitumarca) window.RallyStages.pitumarca = pitumarca;
})();
