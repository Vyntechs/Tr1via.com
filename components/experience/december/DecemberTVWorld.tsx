// December · Light the Block, the TV world.
//
// Mounted once per TV surface, above the TV's screen switcher (exactly where
// October's and November's worlds go), so the sky and the block carry
// straight through screen changes.
//
//   field (sky, stars, far skyline, New Year sign)  ← behind
//   the TV screens (top part of the stage)          ← unchanged
//   the block row (one canvas, bottom strip)        ← in front
//
// The night deepens dusk (lobby) → night (game 1) → deep (between games,
// game 2, the winner) by 2 s crossfades only. The skyline drifts a little
// (zoomed 3% so an edge never shows) and a few stars twinkle. A slow TV
// (lite) and the still tier (reduced motion, the host's phone preview) get
// the same pictures with nothing moving.
//
// The town tree fills with the night's finished questions and never goes
// backwards within a night (an undo clears finishedAt), so the world holds
// the highest value it has seen until the night changes.
//
// It reads the snapshot the TV already has. It writes nothing.

"use client";

import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ThemeLayerBoundary } from "@/components/system/ThemeLayerBoundary";
import { StageWorldContext, TVMomentPublisherContext } from "@/components/experience/StageWorld";
import { PlayerRowCanvas, type PlayerRowInputs } from "@/components/experience/shared/PlayerRowCanvas";
import { useStageScale, useTVWorldFeed } from "@/components/experience/shared/useTVWorldFeed";
import type { TVWorldSpec } from "@/lib/experience/packs";
import { NO_MOMENT, type TVMoment } from "@/lib/experience/tvMoment";
import { momentSecondsLeft } from "@/lib/experience/october/patch";
import { gameStarted as gameStartedFor } from "@/lib/experience/shared/scene";
import { blockScene, sameBlockScene, treeProgress, type BlockScene, type BlockSky } from "@/lib/experience/december/lights";
import { DEC } from "@/lib/experience/december/tvLook";
import type { TVSnapshot } from "@/lib/hooks/useTVRoom";
import { usePrefersReducedMotion } from "@/lib/hooks/usePrefersReducedMotion";
import { questionDurationFor } from "@/lib/theme/lockInCeremony";
import { playerColorHex } from "@/lib/player/playerColor";
import { artUrl, MOON, NEW_YEAR_SIGN_ART, NEW_YEAR_SIGN_TEXT, SKY_ART, SKYLINE_ART, type BlockArt } from "./art";
import { BLOCK_ROW_ART } from "./blockRowArt";
import { DecemberClockContext } from "./clockContext";

export interface DecemberTVWorldProps {
  spec: TVWorldSpec;
  snapshot: TVSnapshot;
  tier: "full" | "still";
  off?: boolean;
  onFail: (error: unknown) => void;
  /** The wall clock, sampled on the scene tick (only the New Year week reads
   *  it). Tests pass a fixed one; else a dev preview's pinned clock
   *  (DecemberClockContext); else the wall clock. */
  now?: () => Date;
  children: ReactNode;
}

const STAGE_W = 1600;
const STAGE_H = 900;
const QUESTION_CLOCK_S = questionDurationFor("december");
/** A module constant, so the default keeps one identity across renders. */
const WALL_CLOCK = () => new Date();
/** Outside a timed moment the clock is still sampled now and then, so the
 *  New Year sign appears at midnight on Dec 26 without a screen change. */
const CALM_TICK_MS = 60_000;

export function DecemberTVWorld({
  spec,
  snapshot,
  tier: requestedTier,
  off = false,
  onFail,
  now: nowProp,
  children,
}: DecemberTVWorldProps) {
  const pinnedClock = useContext(DecemberClockContext);
  const now = nowProp ?? pinnedClock ?? WALL_CLOCK;
  const reducedMotion = usePrefersReducedMotion();
  const tier = reducedMotion ? "still" : requestedTier;
  const feed = useTVWorldFeed({ snapshot, off, onFail, name: "december:world", durationS: QUESTION_CLOCK_S });
  const { moment, questionClock, players, answers, serverNow, secondsLeftNow, report } = feed;

  const gameNo = useMemo(
    () => snapshot.games.find((g) => g.id === snapshot.currentGameId)?.gameNo ?? null,
    [snapshot.games, snapshot.currentGameId],
  );
  const started = useMemo(
    () => gameStartedFor({ currentGameId: snapshot.currentGameId, reveals: snapshot.reveals, scores: snapshot.scores }),
    [snapshot.reveals, snapshot.currentGameId, snapshot.scores],
  );
  const scores = snapshot.scores;

  // The town tree: the night's highest progress so far (an undo can lower
  // the raw value; a new night starts over).
  const rawTree = useMemo(
    () => treeProgress({ games: snapshot.games, questions: snapshot.questions }),
    [snapshot.games, snapshot.questions],
  );
  const [held, setHeld] = useState<{ nightId: string; value: number }>({ nightId: snapshot.night.id, value: rawTree });
  const nightChanged = held.nightId !== snapshot.night.id;
  if (nightChanged || rawTree > held.value) setHeld({ nightId: snapshot.night.id, value: rawTree });
  const tree = nightChanged ? rawTree : Math.max(held.value, rawTree);

  // The scene is rebuilt right in render whenever a new moment arrives, so
  // a TV that mounts or reloads mid-game paints the live moment's sky from
  // its first frame with the moment (no wrong sky, no crossfade from one).
  // The clock-driven details (final seconds, time's up) follow on the tick
  // below. A build that throws falls back to a calm scene and is reported
  // from an effect (the world then switches off; the screens carry on).
  const build = (forMoment: TVMoment): SceneState => {
    try {
      const next = blockScene({ moment: forMoment, secondsLeft: null, players, answers, gameNo, gameStarted: started, scores, tree, now: now() });
      return { scene: next, moment: forMoment, error: null };
    } catch (error) {
      return { scene: calmScene(tree), moment: forMoment, error };
    }
  };
  const [state, setState] = useState<SceneState>(() => build(moment));
  if (!off && state.moment !== moment) setState(build(moment));
  const scene = state.scene;
  /** True once the scene comes from a moment a screen announced. */
  const live = state.moment !== NO_MOMENT;
  const buildError = state.error;
  useEffect(() => {
    if (buildError !== null && !off) report(buildError);
  }, [buildError, off, report]);

  const timed = moment.kind === "question" || moment.kind === "reveal";
  useEffect(() => {
    if (off || buildError !== null) return;
    const update = () => {
      try {
        const secondsLeft = momentSecondsLeft({
          moment,
          questionClock,
          players: [],
          answers: [],
          serverNowMs: serverNow(),
          durationS: QUESTION_CLOCK_S,
        });
        // The moods come from exactly the players the canvas draws.
        const next = blockScene({ moment, secondsLeft, players, answers, gameNo, gameStarted: started, scores, tree, now: now() });
        setState((prev) =>
          prev.moment !== moment || sameBlockScene(prev.scene, next) ? prev : { ...prev, scene: next },
        );
      } catch (error) {
        report(error);
      }
    };
    const first = window.setTimeout(update, 0);
    const id = window.setInterval(update, timed ? 200 : CALM_TICK_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [moment, questionClock, players, answers, gameNo, started, scores, tree, now, timed, off, buildError, serverNow, report]);

  const inputs = useMemo<PlayerRowInputs<BlockScene>>(
    () => ({ players, scene, secondsLeftNow, colorFor: playerColorHex }),
    [players, scene, secondsLeftNow],
  );

  const rootRef = useRef<HTMLDivElement | null>(null);
  const stageScale = useStageScale(rootRef);
  // The row canvas times the frames; if the TV is slow it drops to lite and
  // tells us, and the field calms too (no drift, twinkle or crossfades).
  const [slowTV, setSlowTV] = useState(false);
  const onLite = useCallback(() => setSlowTV(true), []);
  const fieldMode: FieldMode = tier === "still" ? "still" : slowTV ? "lite" : "full";

  return (
    <div
      ref={rootRef}
      data-testid="december-world"
      data-world-pack="december"
      data-world-moment={moment.kind}
      data-world-phase={scene.phase}
      data-world-sky={off ? undefined : scene.sky}
      data-world-strands={off ? undefined : players.length}
      data-world-tree={off ? undefined : Math.round(tree * 100)}
      data-world-newyear={off ? undefined : scene.newYear ? "true" : "false"}
      data-world-off={off ? "true" : undefined}
      data-world-field={off ? undefined : fieldMode}
      style={{
        position: "relative",
        flex: 1,
        alignSelf: "stretch",
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        overflow: "hidden",
        background: off ? "transparent" : DEC.paper,
        isolation: "isolate",
      }}
    >
      <div
        data-testid="december-stage"
        data-stage-scale={off ? undefined : stageScale.toFixed(3)}
        style={
          off
            ? { position: "absolute", inset: 0 }
            : {
                position: "absolute",
                left: "50%",
                top: "50%",
                width: STAGE_W,
                height: STAGE_H,
                transform: `translate(-50%, -50%) scale(${stageScale})`,
                transformOrigin: "center center",
                overflow: "hidden",
              }
        }
      >
        {off ? null : (
          <ThemeLayerBoundary name="december:field" onFail={onFail}>
            <BlockField sky={scene.sky} live={live} newYear={scene.newYear && moment.kind !== "winner"} newYearText={scene.newYearText} mode={fieldMode} />
          </ThemeLayerBoundary>
        )}

        <StageWorldContext.Provider value={off ? null : spec}>
          <TVMomentPublisherContext.Provider value={off ? null : feed.publish}>
            <div style={{ position: "absolute", inset: 0, zIndex: 1, display: "flex", flexDirection: "column" }}>
              {children}
            </div>
          </TVMomentPublisherContext.Provider>
        </StageWorldContext.Provider>

        {off ? null : (
          <ThemeLayerBoundary name="december:row" onFail={onFail}>
            <PlayerRowCanvas
              art={BLOCK_ROW_ART}
              inputs={inputs}
              tier={tier === "still" ? "still" : "full"}
              stageScale={stageScale}
              onFail={onFail}
              onLite={onLite}
            />
          </ThemeLayerBoundary>
        )}
      </div>
    </div>
  );
}

interface SceneState {
  scene: BlockScene;
  /** The moment the scene was built for. */
  moment: TVMoment;
  error: unknown;
}

/** A quiet, safe scene for when building the real one throws. */
function calmScene(tree: number): BlockScene {
  return { phase: "calm", moods: {}, showNames: true, sky: "dusk", leader: null, winner: null, tree, newYear: false, newYearText: "" };
}

// ── The field ─────────────────────────────────────────────────────────────

type FieldMode = "full" | "lite" | "still";

const FADE_MS = 2000;

/** The skyline's place on the stage: its bottom edge meets y 680. */
const SKYLINE_TOP = 680 - SKYLINE_ART.height;
/** The New Year sign stands on the far skyline on the right: its posts meet
 *  the rooftops (stage y 640), right of the water tower. Drawn at 78% so it
 *  sits in the far town's scale and, through the 3% zoom and the drift, its
 *  right edge stays under the between-games panel's edge (x 1536) and its top
 *  below the lobby's QR plate: it is always whole, never a sliver. */
const SIGN_SCALE = 0.78;
const SIGN_POS = {
  x: 1224,
  y: 640 - NEW_YEAR_SIGN_ART.height * SIGN_SCALE,
} as const;

/** The stage area the New Year sign can cover (stage px) through the far
 *  skyline's drift: 3% zoom about (800, 680) and ±8 px. The December screens
 *  keep it whole: fully under a panel or fully in open sky. */
export const NEW_YEAR_SIGN_REACH = (() => {
  const zoom = 1.03;
  const shift = 8;
  const ox = 800;
  const oy = SKYLINE_TOP + SKYLINE_ART.height;
  const left = SIGN_POS.x;
  const right = SIGN_POS.x + NEW_YEAR_SIGN_ART.width * SIGN_SCALE;
  const top = SIGN_POS.y;
  const bottom = SIGN_POS.y + NEW_YEAR_SIGN_ART.height * SIGN_SCALE;
  const x0 = ox + (left - ox) * zoom - shift;
  const x1 = ox + (right - ox) * zoom + shift;
  const y0 = oy + (top - oy) * zoom;
  const y1 = oy + (bottom - oy) * zoom;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
})();

// The art's data: URLs, built once on first use (the SVGs are large).
const urls = new Map<BlockArt, string>();
function urlFor(art: BlockArt): string {
  let u = urls.get(art);
  if (u === undefined) {
    u = artUrl(art);
    urls.set(art, u);
  }
  return u;
}

/** 24 twinkling stars over the baked ones: a fixed spread across the upper
 *  sky, clear of the moon's halo. */
const TWINKLES: ReadonlyArray<{ x: number; y: number; r: number; dur: number; delay: number }> = (() => {
  const out: { x: number; y: number; r: number; dur: number; delay: number }[] = [];
  for (let i = 0; out.length < 24 && i < 200; i++) {
    const x = 30 + ((i * 397 + 113) % 1540);
    const y = 12 + ((i * 211 + 37) % 330);
    if (Math.hypot(x - MOON.x, y - MOON.y) < MOON.r * 4) continue;
    out.push({ x, y, r: 1 + ((i * 7) % 4) * 0.25, dur: 3.2 + ((i * 13) % 9) * 0.45, delay: -((i * 1.7) % 6) });
  }
  return out;
})();

const FIELD_CSS = `
@keyframes dec-drift { from { transform: translate3d(-8px, 0, 0) scale(1.03); } to { transform: translate3d(8px, 0, 0) scale(1.03); } }
@keyframes dec-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes dec-twinkle { from { opacity: .2; } to { opacity: 1; } }
`;

// Takes only the plain values it draws from (not the whole scene, which
// changes on every mood change), so memo skips the re-render on game updates.
const BlockField = memo(function BlockField({
  sky: sceneSky,
  live,
  newYear,
  newYearText,
  mode,
}: {
  sky: BlockSky;
  /** False until a screen has announced its moment: a sky shown before
   *  then is a placeholder and is swapped, never crossfaded from. */
  live: boolean;
  newYear: boolean;
  newYearText: string;
  mode: FieldMode;
}) {
  const calm = mode !== "full";
  // The sky on screen now, and the one fading out under it (full only).
  const [sky, setSky] = useState<{ cur: BlockSky; prev: BlockSky | null; live: boolean }>({ cur: sceneSky, prev: null, live });
  if (sky.cur !== sceneSky || sky.live !== live) {
    const fade = sky.cur !== sceneSky && !calm && sky.live;
    setSky({ cur: sceneSky, prev: fade ? sky.cur : sky.cur !== sceneSky ? null : sky.prev, live });
  }
  useEffect(() => {
    if (!sky.prev) return;
    const id = window.setTimeout(() => setSky((s) => ({ ...s, prev: null })), FADE_MS + 200);
    return () => window.clearTimeout(id);
  }, [sky.prev, sky.cur]);

  return (
    <div aria-hidden data-testid="december-field" style={{ position: "absolute", inset: 0, zIndex: 0, pointerEvents: "none" }}>
      {calm ? null : <style>{FIELD_CSS}</style>}

      {sky.prev ? <ArtImg key={sky.prev} art={SKY_ART[sky.prev]} layer={`sky-${sky.prev}`} /> : null}
      <ArtImg
        key={sky.cur}
        art={SKY_ART[sky.cur]}
        layer={`sky-${sky.cur}`}
        style={sky.prev ? { animation: `dec-fade ${FADE_MS}ms ease both` } : undefined}
      />

      {calm
        ? null
        : TWINKLES.map((s, i) => (
            <span
              key={i}
              data-twinkle=""
              style={{
                position: "absolute",
                left: s.x - s.r,
                top: s.y - s.r,
                width: s.r * 2,
                height: s.r * 2,
                borderRadius: "50%",
                background: "#FFF4DE",
                boxShadow: `0 0 ${s.r * 4}px rgba(255,244,222,.55)`,
                animation: `dec-twinkle ${s.dur}s ease-in-out ${s.delay}s infinite alternate`,
              }}
            />
          ))}

      {/* The far town, and the New Year sign hung over it (they drift together). */}
      <div
        data-testid="december-skyline"
        style={{
          position: "absolute",
          inset: 0,
          transformOrigin: `50% ${SKYLINE_TOP + SKYLINE_ART.height}px`,
          animation: calm ? undefined : "dec-drift 64s linear infinite alternate",
          willChange: calm ? undefined : "transform",
        }}
      >
        <ArtImg
          art={SKYLINE_ART}
          layer="skyline"
          style={{ inset: "auto", left: 0, top: SKYLINE_TOP, width: SKYLINE_ART.width, height: SKYLINE_ART.height }}
        />
        {newYear ? <NewYearSign text={newYearText} /> : null}
      </div>
    </div>
  );
});

function NewYearSign({ text }: { text: string }) {
  const t = NEW_YEAR_SIGN_TEXT;
  return (
    <div
      data-testid="december-newyear"
      style={{
        position: "absolute",
        left: SIGN_POS.x,
        top: SIGN_POS.y,
        width: NEW_YEAR_SIGN_ART.width,
        height: NEW_YEAR_SIGN_ART.height,
        transform: `scale(${SIGN_SCALE})`,
        transformOrigin: "0 0",
      }}
    >
      <ArtImg art={NEW_YEAR_SIGN_ART} layer="newyear" />
      <div
        style={{
          position: "absolute",
          left: t.x,
          top: t.y,
          width: t.w,
          height: t.h,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "var(--font-display), var(--font-sans), sans-serif",
          fontWeight: 700,
          fontSize: 25,
          letterSpacing: "0.01em",
          lineHeight: 1,
          whiteSpace: "nowrap",
          color: "#FFE9B8",
          textShadow: "0 0 10px rgba(255,184,98,.75), 0 0 2px rgba(255,217,138,.9)",
        }}
      >
        {text}
      </div>
    </div>
  );
}

function ArtImg({ art, layer, style }: { art: BlockArt; layer: string; style?: CSSProperties }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={urlFor(art)}
      alt=""
      decoding="async"
      data-layer={layer}
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", ...style }}
    />
  );
}
