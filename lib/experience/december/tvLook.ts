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
  /** The quiet panel: plum at 86%, a faint cream edge. No backdrop blur:
   *  blurring the moving sky every frame can drop frames on a weak venue
   *  laptop (the same GPU budget as November). */
  panel: "rgba(22,15,34,0.86)",
  panelEdge: "rgba(247,237,223,0.10)",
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
