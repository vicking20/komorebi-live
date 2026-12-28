// The hand-made part of the world: every number in this file was placed on the map by design, nothing is random.
// x points east, z points south (map up is -z), y is up. Heights are metres above the creek mouth.

export const WORLD = 2048;
export const HALF = 1024;

// Heights inside the hero junction follow one tilted plane, so its three lanes merge into a single sandy apron.
const apron = (x, z) => 14 + 0.022 * x - 0.03 * z;
const apronNode = (x, z, dx, dz) => ({ x, z, dx, dz, y: apron(x, z), grade: 0.022 * dx - 0.03 * dz, width: 6.8, shared: 22 });

// Nodes work like railway switches: all lanes that meet share position, height, grade, tangent (dx, dz) and width.
// `shared` is how far from the node (in m) they keep the same grade, it lasts until their surfaces no longer overlap.
export const NODES = {
  forkSouth: apronNode(1, 31, 0, -1),
  forkWest: apronNode(-42.4, -4.7, -0.9854, 0.1702),
  forkEast: apronNode(41.7, -22.3, 0.9707, -0.2403),
  south: { x: 4, z: 306, dx: 0, dz: 1, y: 9.6, grade: -0.02, width: 6.2, shared: 30 },
  west: { x: -262, z: -44, dx: -1, dz: 0, y: 11, grade: -0.012, width: 6.2, shared: 36 },
  east: { x: 262, z: -82, dx: 1, dz: 0, y: 29, grade: 0.04, width: 6.2, shared: 42 },
  hamlet: { x: 108, z: 408, dx: 1, dz: 0, y: 12.4, grade: -0.01, width: 6.4, shared: 30 },
  quarry: { x: -140, z: -168, dx: -1, dz: 0, y: 18.2, grade: -0.01, width: 6.4, shared: 28 },
  outerN: { x: -40, z: -860, dx: 1, dz: 0, y: 62, grade: 0.006, width: 6.2, shared: 40 },
  outerE: { x: 860, z: -40, dx: 0, dz: 1, y: 34, grade: -0.009, width: 6.2, shared: 40 },
  outerS: { x: 40, z: 860, dx: -1, dz: 0, y: 16, grade: -0.005, width: 6.2, shared: 40 },
  outerW: { x: -860, z: 40, dx: 0, dz: -1, y: 28, grade: 0.008, width: 6.2, shared: 40 },
};

// Way points: [x, z, corner radius, height or null, lane width or null]. The corners become arcs with eased entries.
// `from` and `to` name a node plus the direction in which the lane leaves (+1) or arrives (+1) along the node tangent.
// `plane` lanes lie flat on the apron of the hero junction, the heights of their way points do not count.
export const ROADS = [
  { id: 'zedernlane', name: 'Cedar Lane', from: ['forkSouth', -1], to: ['south', 1], width: 6.0,
    points: [[17, 100, 120, 12.1], [-15, 182, 105, 12.4], [12, 252, 130, 10.8]] },
  { id: 'gabelwest', name: 'Gabelung West', from: ['forkSouth', 1], to: ['forkWest', 1], width: 6.8, plane: apron,
    points: [[0.5, -12, 30]] },
  { id: 'gabelost', name: 'Gabelung Ost', from: ['forkSouth', 1], to: ['forkEast', 1], width: 6.8, plane: apron,
    points: [[0.5, -12, 36]] },
  { id: 'gabelnord', name: 'Gabelung Nord', from: ['forkWest', -1], to: ['forkEast', 1], width: 6.8, plane: apron,
    points: [[0, -12, 300]] },
  { id: 'ahornweg', name: 'Maple Lane', from: ['forkWest', 1], to: ['west', 1], width: 5.8,
    points: [[-104, 12, 90, 13.4], [-166, -46, 78, 12.2]] },
  { id: 'hangweg', name: 'Hill Lane', from: ['forkEast', 1], to: ['east', 1], width: 5.8,
    points: [[116, -30, 100, 19.2], [170, -86, 84, 23.6]] },
  { id: 'bachweg', name: 'Creek Lane', from: ['west', 1], to: ['south', -1], width: 5.6,
    points: [
      [-312, -44, 46, 10.6, 5.6], [-346, 44, 80, 9.2, 5.4], [-396, 118, 60, 14.2, 6.2], [-388, 208, 48, 19.4, 6.4],
      [-316, 264, 40, 19.8, 6.0], [-234, 204, 32, 14.2, 5.8], [-180, 264, 27, 10.2, 6.0], [-226, 336, 28, 7.6, 6.0],
      [-162, 374, 34, 3.6, 5.8], [-112, 363.4, 300, 1.3, 6.4], [-58, 352, 90, 4.4, 5.8], [4, 360, 34, 8.3, 6.2],
    ] },
  { id: 'schreinweg', name: 'Shrine Lane', from: ['east', 1], to: ['south', -1], width: 5.4,
    points: [
      [318, -80, 48, 31.6, 5.8], [368, 0, 70, 36.6, 5.6], [356, 92, 40, 40, 5.4], [252, 132, 34, 41.4, 5.2],
      [205, 198, 32, 36.4, 5.8], [238, 264, 30, 31.6, 5.8], [352, 262, 21, 25.8, 6.8], [352, 301, 21, 23.6, 6.8],
      [272, 304, 70, 20, 5.2], [205, 350, 45, 16.4, 5.4], [118, 338, 80, 12.6, 5.8], [4, 360, 34, 8.7, 6.2],
    ] },
  { id: 'kammweg', name: 'Ridge Road', from: ['east', 1], to: ['west', -1], width: 5.8,
    points: [
      [322, -84, 48, 31.8, 6.0], [374, -150, 44, 37.4, 6.0], [350, -228, 38, 44, 6.0], [250, -222, 22, 51, 7.0],
      [250, -263, 22, 53.6, 7.0], [304, -272, 120, 58, 6.0], [414, -306, 23, 63.4, 6.8], [402, -364, 23, 65.6, 6.8],
      [300, -372, 170, 67.6, 6.4], [196, -394, 190, 69, 6.6], [84, -372, 160, 68.4, 6.6], [-26, -398, 160, 69.4, 6.4],
      // The jump sits on a long straight. Behind it the lane is wide, bends only a little and leaves room to brake for the corner.
      [-104, -380, 260, 67.8, 6.6], [-174, -382, 900, 66.8, 6.8], [-250, -384, 420, 60.4, 7.0], [-330, -372, 44, 54.4, 6.2], [-364, -302, 34, 48.4, 6.2],
      [-312, -250, 34, 43, 6.0], [-222, -264, 22, 36.6, 7.0], [-222, -224, 22, 34, 7.0], [-284, -208, 60, 28.6, 5.8],
      [-342, -164, 34, 21.6, 6.0], [-312, -44, 44, 11.4, 5.8],
    ] },
  { id: 'wiesenweg', name: 'Meadow Lane', from: ['south', 1], to: ['hamlet', 1], width: 6.4,
    points: [[4, 362, 45, 8.7], [32, 400, 45, 10.2], [78, 420, 42, 12.6]] },
  { id: 'feldweg', name: 'Field Lane', from: ['hamlet', 1], to: ['south', 1], width: 6.2,
    points: [[160, 410, 42, 12.5], [175, 370, 42, 14.4], [170, 336, 40, 15.3], [140, 296, 45, 15.2], [90, 266, 45, 13.0], [16, 230, 42, 10.2]] },
  { id: 'steinweg', name: 'Stone Lane', from: ['forkWest', 1], to: ['quarry', 1], width: 6.2,
    points: [[-104, -36, 55, 13.2], [-108, -132, 50, 16.4]] },
  { id: 'kiesweg', name: 'Gravel Lane', from: ['quarry', 1], to: ['west', 1], width: 6.0,
    points: [[-196, -162, 45, 17.3], [-228, -110, 45, 14.2], [-228, -60, 45, 12.0]] },
  { id: 'nordost', name: 'North Pass', from: ['outerN', 1], to: ['outerE', 1], width: 6.2,
    points: [[300, -880, 120, 64], [740, -840, 110, 65], [880, -560, 100, 52], [860, -220, 100, 39]] },
  { id: 'ostsued', name: 'East Descent', from: ['outerE', 1], to: ['outerS', 1], width: 6.2,
    points: [[880, 300, 110, 28], [820, 720, 100, 24], [540, 880, 120, 20], [180, 860, 110, 16.6]] },
  { id: 'suedwest', name: 'South Valley', from: ['outerS', 1], to: ['outerW', 1], width: 6.2,
    points: [[-300, 880, 120, 15], [-760, 820, 100, 20], [-880, 520, 100, 24], [-860, 200, 100, 26.7]] },
  { id: 'westnord', name: 'West Climb', from: ['outerW', 1], to: ['outerN', 1], width: 6.2,
    points: [[-880, -300, 110, 36], [-800, -760, 100, 50], [-480, -880, 120, 57], [-180, -860, 110, 61.2]] },
  { id: 'ostanbindung', name: 'East Link', from: ['east', 1], to: ['outerE', 1], width: 6.0,
    points: [[420, -110, 80, 33], [640, -130, 90, 39], [840, -180, 100, 37]] },
  { id: 'suedanbindung', name: 'South Link', from: ['hamlet', 1], to: ['outerS', 1], width: 6.0,
    points: [[260, 440, 80, 12], [440, 560, 90, 14], [400, 780, 90, 17], [160, 860, 90, 16.6]] },
  { id: 'westanbindung', name: 'West Link', from: ['west', 1], to: ['outerW', 1], width: 6.0,
    points: [[-460, -70, 80, 10], [-720, -20, 90, 16], [-880, 180, 90, 26]] },
  { id: 'nordanbindung', name: 'North Link', from: ['quarry', 1], to: ['outerN', 1], width: 6.0,
    points: [[-360, -200, 80, 16], [-560, -380, 90, 24], [-520, -700, 100, 44], [-280, -860, 100, 56], [-180, -860, 100, 61.2]] },
];

// Short vertical features on top of the smooth profile: gaussian humps, height in m, sigma in m. `fall` is a longer sigma for the far side,
// so a car that takes off lands on a slope that drops away. The lane is even for `calm` m around them.
export const CRESTS = [
  { road: 'kammweg', x: -172, z: -381.6, h: 0.6, sigma: 10, fall: 24, calm: 80, name: 'Sprungkuppe' },
  { road: 'bachweg', x: -372, z: 84, h: 0.75, sigma: 9.5 },
  { road: 'zedernlane', x: 0, z: 226, h: 0.6, sigma: 10 },
  { road: 'schreinweg', x: 160, z: 344, h: 0.7, sigma: 9.5 },
];

export const ASPHALT = { road: 'kammweg', from: [286, -374], to: [98, -374] };

// Three closed races. Every leg is a road id, a leading minus means driven against its direction.
export const ROUTES = [
  { id: 'waldrunde', name: 'Forest Loop', legs: ['-zedernlane', 'gabelwest', 'ahornweg', 'bachweg'], startAt: [6, 86] },
  { id: 'schreinpfad', name: 'Shrine Trail', legs: ['-zedernlane', 'gabelost', 'hangweg', 'schreinweg'], startAt: [6, 86] },
  { id: 'bergkamm', name: 'High Ridge', legs: ['gabelnord', 'hangweg', 'kammweg', '-ahornweg'], startAt: [-92, 3] },
  { id: 'dorfschleife', name: 'Village Loop', legs: ['wiesenweg', 'feldweg'], startAt: [18, 372] },
  { id: 'steinbach', name: 'Quarry & Creek', legs: ['-zedernlane', 'gabelwest', 'steinweg', 'kiesweg', 'bachweg'], startAt: [6, 86] },
  { id: 'wiesenwald', name: 'Meadow Forest', legs: ['-zedernlane', 'gabelwest', 'ahornweg', 'bachweg', 'wiesenweg', 'feldweg'], startAt: [6, 86] },
  { id: 'steinrunde', name: 'Quarry Run', legs: ['gabelwest', 'steinweg', 'kiesweg', '-ahornweg', '-gabelwest'], startAt: [-70, -20] },
  { id: 'grosseRunde', name: 'Grand Ring', legs: ['gabelwest', 'steinweg', 'nordanbindung', '-westnord', '-suedwest', '-ostsued', '-ostanbindung', '-hangweg', '-gabelost'], startAt: [0, 27] },
  { id: 'nordrunde', name: 'Northern Pass', legs: ['gabelost', 'hangweg', 'ostanbindung', '-nordost', '-nordanbindung', '-steinweg', '-gabelwest'], startAt: [0, 27] },
  { id: 'ostrunde', name: 'Eastern Valley', legs: ['gabelost', 'hangweg', 'ostanbindung', 'ostsued', '-suedanbindung', '-wiesenweg', '-zedernlane'], startAt: [0, 27] },
  { id: 'weiteRunde', name: 'Wide Forest', legs: ['gabelwest', 'ahornweg', 'westanbindung', '-suedwest', '-suedanbindung', '-wiesenweg', '-zedernlane'], startAt: [0, 27] },
];

// Creek centreline: [x, z, water level, water width, fall]. It enters in the west, passes below the bridge and over the ford.
// fall: height in m of the waterfall that ends in the pool at this point. It faces the bridge, so drivers see it from the planks.
export const CREEK = [
  [-1040, -260, 17.2, 2.4], [-800, -200, 15.2, 2.5], [-530, -92, 13.6, 2.6], [-474, -64, 10.9, 2.8], [-424, -46, 9.5, 3.0], [-384, -12, 8.95, 3.2], [-358.5, -0.5, 4.3, 7.4, 4.5], [-345, 1.5, 4.24, 4.8], [-330, 3, 4.15, 4.0],
  [-284, 10, 3.9, 3.6], [-258, 48, 3.6, 3.4], [-212, 82, 3.2, 3.8], [-196, 134, 2.8, 4.2], [-158, 170, 2.45, 4.0],
  [-146, 224, 2.1, 4.2], [-114, 268, 1.8, 4.0], [-122, 322, 1.55, 4.6], [-112, 363, 1.42, 6.4], [-88, 404, 0.9, 4.4],
  [-102, 452, 0.4, 4.4], [-78, 530, -0.2, 4.8], [-110, 740, -1.0, 5.0], [-90, 1040, -2.0, 5.2],
];
export const BRIDGE = { road: 'bachweg', x: -330, z: 3, length: 21 };
export const FORD = { road: 'bachweg', x: -112, z: 363.4, length: 13, y: 1.26 }; // y: lane height, about 16 cm below the water level

// The way out of the world: a steep, broken slope all around. It starts about `from` m from the centre (closer in the south and
// west, farther out in the north and east where lanes come near), climbs about `rise` m with a mean slope of `slope` and wanders.
// The car stalls on anything steeper than 0.6.
export const RIM = { from: 4100, east: 10, south: -20, rise: 26, slope: 1.25, wander: 20 };

// Room for mistakes: no trunk, stump or big stone closer than `room` m to the lane edge [road, x, z at the start, x, z at the end, room].
export const RUNOFF = [['kammweg', -160, -382, -276, -382, 5]];

// Mountains and hills before erosion. Ridge points: [x, z, height, reach south, reach north].
export const RIDGE = [
  [-560, -350, 46, 170, 120], [-400, -400, 52, 180, 110], [-240, -408, 58, 230, 110], [-120, -404, 64, 260, 100],
  [30, -408, 68, 290, 100], [190, -412, 69, 280, 100], [330, -404, 66, 240, 100], [450, -350, 64, 200, 130], [560, -240, 57, 190, 160],
];
export const HILLS = [
  { x: 296, z: 62, h: 42, rx: 112, rz: 104 },  // shrine hill
  { x: 420, z: 190, h: 22, rx: 110, rz: 170 },
  { x: 90, z: 150, h: 9, rx: 74, rz: 120 },   // cedar slope east of the start lane
  { x: 250, z: 440, h: 12, rx: 170, rz: 80 },
  { x: -455, z: 250, h: 22, rx: 90, rz: 190 },
  { x: -300, z: 415, h: 17, rx: 110, rz: 70 },
  { x: 66, z: 26, h: 10, rx: 46, rz: 44 },     // conifer slope at the hero junction
  { x: 4, z: -74, h: 11, rx: 96, rz: 40 },     // rising ground behind the dark bush wall
  { x: -120, z: 80, h: -4, rx: 80, rz: 90 },
  { x: -52, z: 238, h: 5, rx: 40, rz: 60 },
  { x: 0, z: -850, h: 42, rx: 520, rz: 140 },
  { x: -700, z: -650, h: 34, rx: 220, rz: 220 },
  { x: 700, z: -650, h: 32, rx: 220, rz: 220 },
  { x: 700, z: 650, h: 20, rx: 240, rz: 220 },
  { x: -700, z: 650, h: 22, rx: 240, rz: 220 },
  { x: 0, z: 720, h: 10, rx: 420, rz: 130 },
  { x: -920, z: -100, h: 26, rx: 160, rz: 260 },
  { x: 920, z: 100, h: 22, rx: 160, rz: 260 },
];

// Zones: soft ellipses [x, z, rx, rz, angle, strength]. Cedar and mixed forest fill everything else.
export const ZONES = ['cedar', 'mixed', 'bamboo', 'clearing', 'creek', 'shrine', 'ridge', 'meadow', 'gravel'];
export const ZONE_SHAPES = {
  cedar: [[40, 58, 34, 74, 0, 3.2], [64, 130, 58, 170, 0, 1.6], [118, -8, 100, 44, -0.35, 1.3], [330, -170, 110, 90, 0, 1.4], [-300, -250, 120, 70, 0, 1.4], [-30, 420, 170, 60, 0, 1.2], [60, 22, 34, 34, 0, 1.6], [-700, -620, 180, 160, 0, 1.4], [650, -620, 180, 160, 0, 1.4], [-700, 620, 180, 160, 0, 1.4], [650, 620, 180, 160, 0, 1.4]],
  mixed: [[-70, 40, 66, 130, 0, 1.7], [-140, -60, 130, 70, 0, 1.7], [0, -66, 90, 46, 0, 2], [-230, 270, 80, 90, 0, 1.4], [150, 120, 60, 80, 0, 0.9], [110, 350, 60, 44, 0, 1.2], [0, -680, 260, 140, 0, 1.5], [0, 700, 260, 140, 0, 1.5], [-680, 0, 140, 260, 0, 1.5], [680, 0, 140, 260, 0, 1.5]],
  bamboo: [[262, 318, 76, 42, 0.1, 6], [680, 560, 90, 60, 0.2, 5]],
  clearing: [[-352, 166, 62, 74, 0.25, 6], [-318, 196, 40, 34, 0, 3], [-720, 160, 70, 80, 0, 4], [720, -160, 70, 80, 0, 4]],
  shrine: [[296, 84, 74, 62, 0.35, 3.6]],
  ridge: [[40, -384, 330, 44, 0, 4], [330, -352, 100, 44, 0.2, 3.4], [30, -330, 80, 48, 0, 3.2], [0, -860, 480, 70, 0, 3]],
  meadow: [[106, 380, 92, 62, 0.15, 8], [58, 338, 46, 40, 0, 5], [-236, 292, 60, 44, -0.2, 4], [-560, 660, 140, 90, 0.15, 6], [580, 660, 120, 80, -0.2, 5], [0, -740, 180, 70, 0, 5]],
  gravel: [[-132, -164, 68, 56, 0.2, 8], [-196, -110, 44, 38, 0, 4], [-220, -100, 54, 60, 0.2, 5], [270, -338, 58, 38, 0.1, 4], [-620, -420, 100, 80, 0, 4], [760, 420, 90, 70, 0, 4]],
};

// Walls of tall broadleaf bushes: [road, x, z on the wanted side at the start, x, z at the end, depth in m].
export const BUSH_WALLS = [
  ['gabelnord', -40, -20, 40, -40, 11], ['ahornweg', -96, -2, -44, -20, 8], ['hangweg', 44, -40, 84, -48, 7],
  ['bachweg', 0, 372, -40, 368, 9], ['schreinweg', 8, 372, 50, 364, 9], ['kammweg', -330, -70, -318, -40, 7],
  ['hangweg', 196, -96, 236, -98, 6], ['bachweg', -404, 100, -404, 150, 5],
];

// Open views: trees stay away or stay low inside these ellipses [x, z, rx, rz, angle].
export const VIEWS = [[92, -345, 84, 40, 0], [-346, 150, 52, 64, 0.2], [-30, -372, 46, 24, 0], [-156, 256, 20, 26, 0.3], [-760, -640, 90, 50, 0], [760, 640, 90, 50, 0]];

// Undergrowth accents of the reference scenes: fern slope right of the start lane, dry twigs and roots on its left [x, z, rx, rz, angle, strength].
export const FERN_SPOTS = [[24, 52, 20, 52, 0, 2.6], [62, -10, 34, 12, -0.25, 1.8], [-26, 196, 14, 40, 0, 1.4], [346, -176, 20, 40, 0, 1.6], [-318, -262, 40, 18, 0, 1.6]];
export const TWIG_SPOTS = [[-12, 52, 14, 46, 0, 4], [-62, 10, 40, 12, -0.17, 3], [-8, -22, 40, 8, -0.2, 2.5], [-206, 360, 30, 24, 0, 2.5], [130, 352, 50, 12, 0, 2]];

// Slope below the viewpoint: the forest stays dense there because it is seen from above [x, z, rx, rz, angle].
export const LOOKOUT = [70, -236, 190, 92, 0];

// Landmark of the hero junction: one old maple in full autumn colour on the grass island. The seed picks the variant (seed % 3 = maple0) and the strongest
// autumn colour the leaf shader has. assets/props/oldmaple.js wraps the stems of exactly this variant at this scale, so change them together.
export const OLD_MAPLE = { scale: 1.36, seed: 40971 };

// Points of interest. Positions near lanes are snapped by props.js so that they follow every change of the lanes.
export const TORII = { road: 'schreinweg', from: [341, 99], to: [270, 126], spacing: 6.2 };
export const SHRINE = { x: 291, z: 79, r: 8.5, soft: 13, rise: 6.4 };
export const TEAHOUSE = { x: -354, z: 214, r: 7.5 };
// Cottages in the open meadow and a stone shed above the quarry: [x, z, w, d, h, rotation].
export const BUILDINGS = [
  [90, 355, 7.2, 5.4, 4.1, -0.5],
  [130, 375, 6.4, 4.8, 3.8, 0.9],
  [-170, -195, 6.8, 5.0, 3.9, 2.3],
  [-600, 670, 7.0, 5.2, 4.0, 0.4],
  [640, 680, 6.6, 4.8, 3.9, -0.6],
];
export const FENCES = [
  // [road, x, z on the wanted side at the start, x, z at the end, offset from the lane edge, type]
  ['bachweg', -222, 196, -174, 252, 1.0, 'fence'], ['bachweg', -336, -20, -331, -8.5, 0.5, 'fence'], ['bachweg', -318, -17, -322, -6, 0.5, 'fence'], ['bachweg', -341, 13, -345, 24, 0.5, 'fence'], ['bachweg', -330, 16, -335, 28, 0.5, 'fence'],
  ['bachweg', -376, 122, -376, 149, 1.1, 'fence'], ['bachweg', -376, 170, -374, 198, 1.1, 'fence'], ['schreinweg', 374, 262, 374, 302, 1.6, 'fence'], ['schreinweg', 378, 20, 368, 84, 1.0, 'fence'],
  ['kammweg', 222, -224, 222, -262, 1.6, 'fence'], ['kammweg', -200, -262, -200, -226, 1.6, 'fence'], ['kammweg', -376, -322, -374, -286, 1.2, 'fence'],
  ['kammweg', 278, -362, 100, -360, 0.9, 'guardrail'], ['kammweg', 428, -314, 420, -358, 1.3, 'guardrail'],
];

// Places for beauty shots and the title screen: [id, route, x, z]. The car stands on the lane and looks along the route.
export const SCENES = [
  ['start', 'waldrunde', 6, 86], ['fernslope', 'waldrunde', 4, 56], ['junction', 'waldrunde', 0, 27], ['sign', 'waldrunde', -9, 6], ['laubwand', 'bergkamm', -30, -8], ['ahorn', 'waldrunde', -130, -12],
  ['bruecke', 'waldrunde', -325, -12], ['lichtung', 'waldrunde', -393, 124], ['furt', 'waldrunde', -140, 368], ['zedern', 'waldrunde', -9, 186], ['tore', 'schreinpfad', 334, 100], ['bambus', 'schreinpfad', 300, 303],
  ['kehre', 'bergkamm', 262, -223], ['asphalt', 'bergkamm', 230, -388], ['aussicht', 'bergkamm', 104, -374], ['kuppe', 'bergkamm', -148, -382],
  ['wiese', 'dorfschleife', 78, 416], ['steinbruch', 'steinrunde', -140, -168],
];

// The twelve lanterns to find: [x, z, name, hint]. Each one can be reached by car.
export const LANTERNS = [
  [-49, -27, 'Leaf wall lantern', 'West of the old maple the dark wall of leaves opens up.'],
  [34, 142, 'Cedar lantern', 'Between the tall trunks east of Cedar Lane.'],
  [-309, -24, 'Bridge lantern', 'Just before the old bridge it stands above the creek.'],
  [-338, 158, 'Meadow lantern', 'In the middle of the clearing, where the grass is taller.'],
  [-341, 222, 'Tea house lantern', 'Beside the tea house a light is still on.'],
  [-130, 384, 'Ford lantern', 'Where the lane gets wet, something glows on the bank.'],
  [262, 140, 'Shrine lantern', 'At the end of the red gates.'],
  [286, 318, 'Bamboo lantern', 'In the grove, where the bamboo stands thickest.'],
  [382, -172, 'Hillside lantern', 'On the outside of the bend on the way up.'],
  [74, -358, 'Summit lantern', 'At the lookout under the open sky.'],
  [-368, -352, 'Western lantern', 'Behind the jump, where the ridge falls away.'],
  [-252, -190, 'Spring lantern', 'Below the last hairpin on the western slope.'],
];
