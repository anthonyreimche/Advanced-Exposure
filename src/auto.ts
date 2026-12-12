// Auto, per-slider auto, Measure and Match on the open photo. The exposure
// stage runs ahead of the tone mapping (and of Basic's tone block, when Basic
// is installed), so a reading can't be placed in closed form: scene modes take
// Newton steps in stops (newtonStops), output modes, Whites, Blacks and Black
// level bisect (bisect), each step a fresh float render with the trial value
// in the render's param bag. Scene readings are taken with Black level and
// Midtones at rest, so they meter the light the exposure stage hands on;
// output readings with the whole edit, as it would clip. Whites, Blacks and
// Black level count clipped pixels at full size (clipFrames). Each result is
// one undo step; a photo that changed while a measurement was in flight gets
// nothing.

import {
  meteredValue,
  peakQuantile,
  shareAtOrAbove,
  shareAtOrBelow,
  spotLuminance,
  type Frame,
  type Uv,
  type UvRect,
} from "./metering";
import { EXPOSURE_RANGES, MIDDLE_GREY, TONE_RANGES, bisect, clampTo, newtonStops, type Exposure, type Tone } from "./model";
import { exposurePatch, readExposure, readTone, tonePatch, toneReset, type Bag } from "./params";
import { api } from "./rt";
import type { CatalogPhoto, DevelopParams, DevelopState, FrameUv, StageSpace } from "./safelight";
import { KEYS, MODE_LABEL, type Prefs } from "./settings";

export type AutoResult = { kind: "done"; status: string } | { kind: "failed"; reason: string };

const SCENE: StageSpace = { encoding: "linear", primaries: "rec709" };
const OUTPUT: StageSpace = { encoding: "perceptual", primaries: "rec709" };
const EV_RANGE = EXPOSURE_RANGES.ev;
const NEWTON = { tolerance: 0.01, maxSteps: 4, range: EV_RANGE };
/** Bisection steps between the two ends: ten renders in all. */
const BISECT_STEPS = 8;
/** Black level bisects in hundredths, its slider's step: ten steps cover its
 *  700, so it lands on the exact edge in twelve renders. */
const BLACK_LEVEL_STEPS = 10;
/** Highlight priority's share: the brightest half percent. */
const PRIORITY_QUANTILE = 0.995;

/** Where Whites, Blacks and Black level counted clipped pixels: the full
 *  size, or the small frame standing in for it. */
type FrameNote = "full" | "zoomed" | "small";

const ZOOMED = ", counted on a small frame while the view is zoomed in";
const NO_FULL_FRAME = ", counted on a small frame: the graphics card couldn't hold the full size";

/** A notice in its three wordings, by where its count was made. Each is a
 *  whole message, so a translation places the note within its sentence. */
const noted = (head: string, end = ""): Readonly<Record<FrameNote, string>> => ({
  full: head + end,
  zoomed: head + ZOOMED + end,
  small: head + NO_FULL_FRAME + end,
});

/** Every notice Auto, Measure and Match post, keyed by the English text and
 *  translated as it is posted. */
export const MESSAGES = {
  noPhoto: "No photo is open.",
  noFrame: "Couldn't measure the photo: this graphics card has no float render targets.",
  movedOn: "The photo changed before the measurement finished.",
  broke: "The measurement failed; see the console.",
  noHighlights: "No highlights reach the warning level.",
  noSpot: "Drag a rectangle on the image, or click a spot, to meter.",
  noImage: "The view has no image to measure yet.",
  offImage: "The press was off the image.",
  blackSpot: "The spot is black: there is nothing to match.",
  measureFirst: "Measure a spot on a reference photo first.",
  noCameraEc: "The camera recorded no exposure compensation.",
  exposure: "Exposure {ev}",
  measured: "Measured {ev} from middle grey",
  whites: noted("Whites {value}"),
  whitesAtMin: noted("Whites can't hold the highlights to {share} at the warning level: at {value}, {reading} of the photo reaches it", "."),
  whitesAtMax: noted("Whites can't bring {share} of the photo up to the highlight warning level: at {value}, {reading} reaches it", "."),
  blacks: noted("Blacks {value}"),
  blacksAtMin: noted("Blacks can't take {share} of the photo down to the shadow warning level: at {value}, {reading} reaches it", "."),
  blacksAtMax: noted("Blacks can't lift the shadows clear of the warning level: at {value}, {reading} of the photo reaches it", "."),
  blackLevel: noted("Black level {value}"),
  blackLevelAtMin: noted("Black level can't lift the shadows clear of the warning level: at {value}, {reading} of the photo reaches it", "."),
  blackLevelAtMax: noted("Black level can't take {share} of the photo down to the shadow warning level: at {value}, {reading} reaches it", "."),
} as const;

type Values = Readonly<Record<string, string | number>>;

const failed = (reason: string, values?: Values): AutoResult => ({ kind: "failed", reason: api.i18n.t(reason, values) });
const done = (status: string, values?: Values): AutoResult => ({ kind: "done", status: api.i18n.t(status, values) });

/** Ends a measurement whose answer would no longer be wanted or possible. */
class Stop extends Error {}

const develop = (): DevelopState => api.stores.useDevelopStore.getState();

export const signedEv = (ev: number): string => `${ev >= 0 ? "+" : "−"}${Math.abs(ev).toFixed(2)} EV`;

/** A slider value with its sign, as the Exposure notice writes it. */
const signed = (v: number): string => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)}`;

/** A Black level with its sign, in percent of white. */
const level = (v: number): string => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)} %`;

/** A share of the photo, 0–1, as a percentage. */
const percent = (share: number): string => `${Number((share * 100).toFixed(2))} %`;

interface Session {
  photoId: string;
  params: DevelopParams;
  bag: Bag;
  exposure: Exposure;
}

function begin(): Session {
  const s = develop();
  if (!s.photoId) throw new Stop(MESSAGES.noPhoto);
  return { photoId: s.photoId, params: s.previewParams ?? s.params, bag: s.paramBag, exposure: readExposure(s.paramBag) };
}

function checked(session: Session, frame: Frame | null): Frame {
  if (develop().photoId !== session.photoId) throw new Stop(MESSAGES.movedOn);
  if (!frame) throw new Stop(MESSAGES.noFrame);
  return frame;
}

type Trial = Partial<Exposure> & Partial<Tone>;

const trialBag = (session: Session, trial: Trial, at: "scene" | "output"): Bag => ({
  ...session.bag,
  ...exposurePatch(trial),
  ...tonePatch(trial),
  ...(at === "scene" ? toneReset() : {}),
});

/** The whole photo, small, with `trial` over its values: its scene with
 *  Black level and Midtones at rest, or its output. */
async function photoFrame(session: Session, trial: Trial, at: "scene" | "output"): Promise<Frame> {
  const frame = await api.develop.renderPhotoFloatFrame(session.photoId, session.params, {
    point: at === "scene" ? "scene" : "pre-output",
    space: at === "scene" ? SCENE : OUTPUT,
    paramBag: trialBag(session, trial, at),
  });
  return checked(session, frame);
}

/** The view's output at full size with `trial` over the whole edit; null when
 *  the graphics card can't hold it. */
async function fullFrame(session: Session, trial: Trial): Promise<Frame | null> {
  const frame = await api.develop.captureFloatFrame(session.params, {
    point: "pre-output",
    space: OUTPUT,
    maxEdge: Infinity,
    paramBag: trialBag(session, trial, "output"),
  });
  if (develop().photoId !== session.photoId) throw new Stop(MESSAGES.movedOn);
  return frame;
}

/** Whether `view` has `photo`'s shape, to the rounding of the small frame's
 *  sides. Zoomed in on part of the photo, the view's frame is the part on
 *  screen. */
function sameShape(view: Frame, photo: Frame): boolean {
  const tolerance = 1 / photo.width + 1 / photo.height;
  return Math.abs(view.width / view.height / (photo.width / photo.height) - 1) <= tolerance;
}

interface ClipFrames {
  output(trial: Trial): Promise<Frame>;
  /** Where the count was made, for the notice to say. */
  note(): FrameNote;
}

/** The output Whites, Blacks and Black level count clipped pixels on. They
 *  are a hard clip, so noise in the darkest and brightest pixels counts, and
 *  a small frame averages it away: an export then clips several times the
 *  share. So the count is the view's frame at full size, the pixels an export
 *  at Develop's render resolution carries, unless the preference asks for the
 *  small frame. The first trial reads both to see whether the view holds the
 *  whole photo, and the small frame stands in when it doesn't. */
function clipFrames(session: Session, prefs: Prefs): ClipFrames {
  let source: "full" | "small" | null = prefs.clipFrame === "small" ? "small" : null;
  let note: FrameNote = "full";
  return {
    async output(trial) {
      if (source === "small") return photoFrame(session, trial, "output");
      const full = await fullFrame(session, trial);
      if (source === "full") return checked(session, full);
      const small = await photoFrame(session, trial, "output");
      if (full && sameShape(full, small)) {
        source = "full";
        return full;
      }
      source = "small";
      note = full ? "zoomed" : "small";
      return small;
    },
    note: () => note,
  };
}

/** The view's scene with `trial` over its exposure values, Black level and
 *  Midtones at rest. */
async function viewFrame(session: Session, trial: Partial<Exposure>): Promise<Frame> {
  const frame = await api.develop.captureFloatFrame(session.params, {
    point: "scene",
    space: SCENE,
    paramBag: { ...exposurePatch(trial), ...toneReset() },
  });
  return checked(session, frame);
}

const read = (value: number | null): number => {
  if (value === null) throw new Stop(MESSAGES.noFrame);
  return value;
};

async function run(work: () => Promise<AutoResult> | AutoResult): Promise<AutoResult> {
  try {
    return await work();
  } catch (err) {
    if (err instanceof Stop) return failed(err.message);
    console.warn("[advanced-exposure] measurement failed:", err);
    return failed(MESSAGES.broke);
  }
}

/** Writing a rest value over an unset key changes no pixel, but core's history
 *  counts the new key as a step, so a result the photo already shows is left
 *  unwritten. */
function commit(session: Session, values: Record<string, number>, label: string): void {
  if (develop().photoId !== session.photoId) throw new Stop(MESSAGES.movedOn);
  const bag = develop().paramBag;
  const shown: Record<string, number> = { ...exposurePatch(readExposure(bag)), ...tonePatch(readTone(bag)) };
  if (Object.entries(values).every(([key, v]) => shown[key] === v)) return;
  develop().setDynParams(values);
  void develop().commitEdit(`Advanced Exposure ${label}`);
}

const hundredths = (v: number) => Number((Math.round(v * 100) / 100).toFixed(2));

function placeExposure(session: Session, solved: number, prefs: Prefs, label: string): AutoResult {
  const start = session.exposure.ev;
  const ev = clampTo(hundredths(start + (prefs.intensity / 100) * (solved - start)), EV_RANGE);
  commit(session, exposurePatch({ ev }), label);
  return done(MESSAGES.exposure, { ev: signedEv(ev) });
}

/** Auto Exposure by `prefs.mode`; Spot weighted meters `spot` (a rectangle
 *  or a click on the view, 0–1 across the frame). */
export function autoExposure(prefs: Prefs, spot?: UvRect | Uv): Promise<AutoResult> {
  return run(async () => {
    const session = begin();
    const start = session.exposure.ev;
    const label = `auto (${MODE_LABEL[prefs.mode]})`;
    if (prefs.mode === "highlights" || prefs.mode === "ettr") {
      const q = prefs.mode === "highlights" ? PRIORITY_QUANTILE : prefs.ettr;
      const peak = async (ev: number) => read(peakQuantile(await photoFrame(session, { ev }, "output"), q));
      if (prefs.mode === "highlights" && (await peak(start)) <= prefs.high) return failed(MESSAGES.noHighlights);
      const lo = Math.max(EV_RANGE.min, start - 5);
      const hi = prefs.mode === "highlights" ? start : Math.min(EV_RANGE.max, start + 5);
      // Highlight priority has measured its upper end already.
      const steps = prefs.mode === "highlights" ? BISECT_STEPS - 1 : BISECT_STEPS;
      return placeExposure(session, (await bisect(peak, { lo, hi, limit: prefs.high, steps })).value, prefs, label);
    }
    const mode = prefs.mode;
    const target = MIDDLE_GREY * 2 ** prefs.target;
    const metered = async (ev: number): Promise<number> => {
      if (mode !== "spot") return read(meteredValue(await photoFrame(session, { ev }, "scene"), mode));
      if (!spot) throw new Stop(MESSAGES.noSpot);
      const frame = await viewFrame(session, { ev });
      return read("x0" in spot ? meteredValue(frame, spot) : spotLuminance(frame, spot));
    };
    const { ev } = await newtonStops(metered, start, target, NEWTON);
    return placeExposure(session, ev, prefs, label);
  });
}

export function autoWhites(prefs: Prefs): Promise<AutoResult> {
  return run(async () => {
    const session = begin();
    const frames = clipFrames(session, prefs);
    const share = async (whites: number) => read(shareAtOrAbove(await frames.output({ whites }), prefs.high));
    const { min, max } = EXPOSURE_RANGES.whites;
    const found = await bisect(share, { lo: min, hi: max, limit: prefs.clip, steps: BISECT_STEPS, whole: true });
    if (!found.inRange && found.value === min) {
      return failed(MESSAGES.whitesAtMin[frames.note()], { share: percent(prefs.clip), value: signed(min), reading: percent(found.reading) });
    }
    if (!found.inRange) {
      return failed(MESSAGES.whitesAtMax[frames.note()], { share: percent(prefs.clip), value: signed(max), reading: percent(found.reading) });
    }
    const whites = found.value;
    commit(session, exposurePatch({ whites }), "auto whites");
    return done(MESSAGES.whites[frames.note()], { value: signed(whites) });
  });
}

export function autoBlacks(prefs: Prefs): Promise<AutoResult> {
  return run(async () => {
    const session = begin();
    const frames = clipFrames(session, prefs);
    const share = async (blacks: number) => read(shareAtOrBelow(await frames.output({ blacks }), prefs.low, prefs.shadowRule));
    const { min, max } = EXPOSURE_RANGES.blacks;
    const found = await bisect(share, { lo: min, hi: max, limit: prefs.clip, steps: BISECT_STEPS, falling: true, whole: true });
    if (!found.inRange && found.value === min) {
      return failed(MESSAGES.blacksAtMin[frames.note()], { share: percent(prefs.clip), value: signed(min), reading: percent(found.reading) });
    }
    if (!found.inRange) {
      return failed(MESSAGES.blacksAtMax[frames.note()], { value: signed(max), reading: percent(found.reading) });
    }
    const blacks = found.value;
    commit(session, exposurePatch({ blacks }), "auto blacks");
    return done(MESSAGES.blacks[frames.note()], { value: signed(blacks) });
  });
}

/** Counts crushed pixels on the output as Blacks and the clipping view do,
 *  not by scene luminance: a dark pixel can keep one bright channel, and the
 *  tone mapping after the tone stage moves the levels. */
export function autoBlackLevel(prefs: Prefs): Promise<AutoResult> {
  return run(async () => {
    const session = begin();
    const frames = clipFrames(session, prefs);
    const share = async (centi: number) => read(shareAtOrBelow(await frames.output({ black: centi / 100 }), prefs.low, prefs.shadowRule));
    const { min, max } = TONE_RANGES.black;
    const found = await bisect(share, { lo: min * 100, hi: max * 100, limit: prefs.clip, steps: BLACK_LEVEL_STEPS, whole: true });
    if (!found.inRange && found.value === min * 100) {
      return failed(MESSAGES.blackLevelAtMin[frames.note()], { value: level(min), reading: percent(found.reading) });
    }
    if (!found.inRange) {
      return failed(MESSAGES.blackLevelAtMax[frames.note()], { share: percent(prefs.clip), value: level(max), reading: percent(found.reading) });
    }
    const black = hundredths(found.value / 100);
    commit(session, tonePatch({ black }), "auto black level");
    return done(MESSAGES.blackLevel[frames.note()], { value: level(black) });
  });
}

/** A press across the view's frame, as the pick tool hands it over: null
 *  while the view holds no frame. */
function onFrame(uv: FrameUv | null): Uv {
  if (!uv) throw new Stop(MESSAGES.noImage);
  if (uv.x < 0 || uv.x > 1 || uv.y < 0 || uv.y > 1) throw new Stop(MESSAGES.offImage);
  return uv;
}

export function measureSpot(press: FrameUv | null): Promise<AutoResult> {
  return run(async () => {
    const session = begin();
    const uv = onFrame(press);
    const L = read(spotLuminance(await viewFrame(session, {}), uv));
    if (!(L > 0)) throw new Stop(MESSAGES.blackSpot);
    api.settings.set(KEYS.match, L);
    return done(MESSAGES.measured, { ev: signedEv(Math.log2(L / MIDDLE_GREY)) });
  });
}

export function matchSpot(press: FrameUv | null, prefs: Prefs): Promise<AutoResult> {
  return run(async () => {
    if (prefs.match === null) throw new Stop(MESSAGES.measureFirst);
    const session = begin();
    const uv = onFrame(press);
    const metered = async (ev: number) => read(spotLuminance(await viewFrame(session, { ev }), uv));
    const { ev } = await newtonStops(metered, session.exposure.ev, prefs.match, NEWTON);
    const placed = hundredths(ev);
    commit(session, exposurePatch({ ev: placed }), "match");
    return done(MESSAGES.exposure, { ev: signedEv(placed) });
  });
}

/** A photo's in-camera exposure compensation, from its Exif; null for none. */
export function cameraEc(photoId: string | null, photos: readonly CatalogPhoto[] = api.stores.useCatalogStore.getState().photos): number | null {
  if (!photoId) return null;
  const ec = photos.find((p) => p.id === photoId)?.exif.exposureCompensation;
  return typeof ec === "number" && Number.isFinite(ec) && ec !== 0 ? ec : null;
}

export function undoCameraEc(): AutoResult {
  const s = develop();
  if (!s.photoId) return failed(MESSAGES.noPhoto);
  const ec = cameraEc(s.photoId);
  if (ec === null) return failed(MESSAGES.noCameraEc);
  const ev = clampTo(hundredths(-ec), EV_RANGE);
  s.setDynParams(exposurePatch({ ev }));
  void s.commitEdit("Advanced Exposure undo camera compensation");
  return done(MESSAGES.exposure, { ev: signedEv(ev) });
}
