// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.
// Emberline Grand Prix: a top-down 2D racer on the Lantern Loop circuit.

export const VIEW = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Laps that make a race. */
export const LAPS = 3;

/** How many cars race, player included. */
export const RACER_COUNT = 4;

/** The world the track lives in (top-down, y grows downward). */
export const WORLD = { width: 3600, height: 2400 };

export const TRACK = {
  /** Half the drivable road width, in world units. */
  halfWidth: 72,
  /** Checkpoints as fractions of a lap, in lap order after the start line. */
  gates: [0.25, 0.5, 0.75],
};

export const CAR = {
  length: 46,
  width: 22,
  /** Engine acceleration along the heading, units/s^2. */
  accel: 520,
  /** Braking deceleration, units/s^2. */
  brake: 900,
  /** Top speed on the road, units/s (about 295 km/h on the readout). */
  topSpeed: 420,
  /** Top speed on the grass, units/s. */
  offTrackTopSpeed: 230,
  /** Base drag, 1/s. */
  drag: 0.22,
  /** How fast the car turns at full lock, rad/s at speed. */
  steerRate: 2.7,
  /** Lateral grip on the road, 1/s (how fast sideways slide dies). */
  gripRoad: 7.5,
  /** Lateral grip on the grass. */
  gripGrass: 3.2,
  /** Lateral grip while the handbrake is held (lets the tail step out). */
  gripDrift: 1.4,
  /** Collision radius between two cars. */
  radius: 24,
};

/** The four racers. The player is index 0 and starts last on the grid. */
export const RACERS = [
  { name: 'Comet', number: 7, color: '#e8443a', dark: '#8f1f18', you: true },
  { name: 'Kestrel', number: 12, color: '#2fb7a3', dark: '#14685d', you: false },
  { name: 'Foxglove', number: 23, color: '#f2a93b', dark: '#9a6410', you: false },
  { name: 'Moss', number: 41, color: '#7bc043', dark: '#3f6b1d', you: false },
];

export const PALETTE = {
  grass: '#4d7a38',
  grassDark: '#436b30',
  grassLight: '#578741',
  asphalt: '#3b3f47',
  asphaltEdge: '#2c2f36',
  kerbRed: '#d8443a',
  kerbWhite: '#f2efe4',
  line: '#e8e4d2',
  tree: '#2e5d23',
  treeLight: '#3a7030',
  stand: '#7a4a2b',
  lantern: '#ffb347',
  panel: 'rgba(16, 20, 26, 0.82)',
  panelEdge: '#5a6b7d',
  text: '#f2f0e6',
  muted: '#aab4a0',
  gold: '#f2c94c',
  speed: '#7ee787',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best lap is kept between visits (this browser only). */
export const BEST_KEY = 'emberline-grand-prix.best-lap-ms';
