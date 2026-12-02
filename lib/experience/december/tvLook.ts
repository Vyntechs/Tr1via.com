// December · Light the Block: the look of the TV screens.
//
// One quiet plum panel over the night street (like November's harvest
// panel), warm cream ink. Pure values only, so they can be unit tested.

export const DEC = {
  paper: "#160F22",
  ink: "#F7EDDF",
  warm: "#FFB862",
  gold: "#FFD98A",
  red: "#E0484F",
  correct: "#C8E25E",
  /** The quiet panel: plum at 98%, a faint cream edge. Near-solid (not
   *  November's 86%) because bright sky objects sit behind panel content:
   *  the moon behind the timer ring and the lobby QR, and from Dec 26 the
   *  New Year sign's lit text. At 86% the moon read as a grey disc; at 94% it
   *  still lifted the panel by ~11 levels (measured on the TV preview); at
   *  98% it is ~4, below what reads across a bar, and the sky is a tint.
   *  No backdrop blur: blurring the moving sky every frame can drop frames
   *  on a weak venue laptop (the same GPU budget as November). */
  panel: "rgba(22,15,34,0.98)",
  panelEdge: "rgba(247,237,223,0.10)",
  tile: "rgba(247,237,223,0.07)",
  tileEdge: "rgba(247,237,223,0.16)",
  cream: (a: number) => `rgba(247,237,223,${a})`,
} as const;

/** Panel inset inside the TV's top 1600×680 part (stage px): the panel ends
 *  at y 656, above the block's roofs and the tree's star. */
export const DEC_PANEL_INSET = { top: 36, side: 56, bottom: 24 } as const;

/** The panel look as a style object (no backdrop-filter, see DEC.panel). */
export const DEC_PANEL_STYLE = {
  borderRadius: 32,
  background: DEC.panel,
  border: `1px solid ${DEC.panelEdge}`,
  boxShadow: "0 18px 60px rgba(8,5,14,.5)",
  boxSizing: "border-box",
} as const;

/** Question sizes on the panel: November's (52 px when it fits, down to 32). */
export const DEC_QUESTION_SIZES = [32, 36, 40, 44, 48, 52] as const;

/** The timer ring: warm bulb amber, red at five seconds and under. */
export function decTimerColor(seconds: number): string {
  return seconds <= 5 ? DEC.red : DEC.warm;
}

// ── Layouts (1600×680 stage px) ─────────────────────────────────────────
//
// Lobby, board and between games are drawn at fixed pixels on the TV's top
// part (FitStage scales them). Nothing may reach the block: every box ends
// at or above DEC_FLOOR_Y, where the shared panel ends. The panels run to
// that line too, so the New Year sign on the far skyline (y 540-640) is
// either fully behind a panel or not there at all; it never gets sliced.

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The lowest stage y any December screen draws to (the shared panel's end). */
export const DEC_FLOOR_Y = 656;

/** Lobby. Text rows stack down the left on their panel; the QR plate stands
 *  on its own on the right, so the sky between them (and the moon) shows. */
export const DEC_LOBBY_LAYOUT = {
  panel: { x: 56, y: 36, w: 844, h: 620 },
  header: { x: 112, y: 80, w: 756, h: 24 },
  title: { x: 112, y: 116, w: 756, h: 92 },
  /** The sub line wraps to two lines at most. */
  sub: { x: 112, y: 220, w: 756, h: 68 },
  /** The New Year marquee (Dec 26-31); the row stays empty otherwise. */
  badge: { x: 112, y: 304, w: 380, h: 56 },
  /** Players joined · just joined · room code. */
  stats: { x: 112, y: 384, w: 756, h: 76 },
  /** Label plus the topics, two lines at most. */
  topics: { x: 112, y: 488, w: 756, h: 96 },
  /** Ends above the New Year sign's reach (y ~544), so the sign shows whole. */
  qr: { x: 1040, y: 56, w: 472, h: 472 },
} as const satisfies Record<string, Box>;

/** Board. The grid on the left, standings on the right. */
export const DEC_BOARD_LAYOUT = {
  panel: { x: 56, y: 36, w: 1488, h: 620 },
  header: { x: 112, y: 80, w: 988, h: 24 },
  grid: { x: 112, y: 124, w: 988, h: 440 },
  standings: { x: 1150, y: 124, w: 338, h: 330 },
  upNext: { x: 1150, y: 476, w: 338, h: 96 },
  leader: { x: 1150, y: 520, w: 338, h: 52 },
  footer: { x: 112, y: 596, w: 1376, h: 20 },
} as const satisfies Record<string, Box>;

/** Between games. Standings on the left panel, Game 2 and the QR on the right. */
export const DEC_BETWEEN_LAYOUT = {
  left: { x: 64, y: 36, w: 672, h: 620 },
  right: { x: 1064, y: 36, w: 472, h: 620 },
  /** The New Year marquee, top right of the standings panel. */
  badge: { x: 470, y: 54, w: 236, h: 44 },
  rows: { x: 104, y: 180, w: 592, h: 310 },
  stats: { x: 104, y: 512, w: 592, h: 56 },
  footer: { x: 104, y: 604, w: 592, h: 20 },
  qr: { x: 1134, y: 312, w: 332, h: 332 },
} as const satisfies Record<string, Box>;

/** The winner screen (the everyday TVFinaleWinner on the sky): its header
 *  row, the name column's name zone (November's, which December shares) and
 *  the side cards (padding 56, columns 1.6fr / 1fr with a 56 gap, so the
 *  cards start at x 993). The moon must stay clear of all of them. */
export const DEC_WINNER_LAYOUT = {
  headerLeft: { x: 56, y: 32, w: 800, h: 40 },
  headerRight: { x: 1300, y: 32, w: 244, h: 40 },
  name: { x: 40, y: 140, w: 960, h: 300 },
  cards: { x: 993, y: 100, w: 551, h: 520 },
} as const satisfies Record<string, Box>;

/** The winner's gold rays: centred behind the winner's name (November's name
 *  zone, which December's winner screen shares), above the block. */
export const DEC_WINNER_RAYS_BOX: Box = { x: 170, y: 0, w: 700, h: 600 };
