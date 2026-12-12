(function () {
  'use strict';

  const obstacleSizes = {
    boulder: { halfWidth: 0.19, halfLength: 1.25 },
    barrier: { halfWidth: 0.25, halfLength: 0.65 },
    log: { halfWidth: 0.23, halfLength: 0.85 },
    ice: { halfWidth: 0.21, halfLength: 1.35 },
  };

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
})();
