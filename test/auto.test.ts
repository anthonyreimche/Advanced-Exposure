// Auto, per-slider auto, Measure and Match on the open photo: what they render,
// what they set, and the one undo step each makes. The fake renders a neutral
// scene whose light doubles with each stop of the exposure stage's Exposure
// (read from the render's param bag), through a shoulder, and an output that
// its Whites brighten and its Blacks darken.

import { describe, expect, it } from "vitest";
import { autoBlackLevel, autoBlacks, autoExposure, autoWhites, matchSpot, measureSpot, undoCameraEc } from "../src/auto";
import { peakQuantile, shareAtOrAbove, shareAtOrBelow, spotLuminance } from "../src/metering";
import { MIDDLE_GREY, exposePixel, tonePixel, type Rgb } from "../src/model";
import { exposureKey, readExposure, readTone, toneKey, toneReset } from "../src/params";
import { initRuntime } from "../src/rt";
import { readPrefs, type Prefs } from "../src/settings";
import type { FloatFrame } from "../src/safelight";
import { fakeApi, floatFrame, type RenderCall, type RigOptions } from "./support/fake-api";

const W = 40;
const H = 20;
/** Scene light at 0 EV: 0.002 to 2, rising across, the same down every column. */
const base = (x: number) => 0.002 * 1000 ** (x / (W - 1));
const shoulder = (v: number) => (v < 0.8 ? v : 0.8 + (0.2 * (v - 0.8)) / (v - 0.8 + 0.4));

type Bag = Readonly<Record<string, unknown>>;

function sceneAt(bag: Bag, light = base): FloatFrame {
  const { ev } = readExposure(bag);
  return floatFrame(W, H, (x) => {
    const v = shoulder(light(x) * 2 ** ev);
    return [v, v, v];
  });
}

function outputAt(bag: Bag): FloatFrame {
  const { ev, whites, blacks } = readExposure(bag);
  return floatFrame(W, H, (x) => {
    const d = Math.max(base(x) * 2 ** ev, 0) ** (1 / 2.2) * (1 + 0.003 * whites) + 0.001 * blacks;
    return [d, d, d];
  });
}

const bagOf = (call: RenderCall): Bag => call.options?.paramBag ?? {};

function renderer(call: RenderCall): FloatFrame {
  return call.options?.point === "scene" ? sceneAt(bagOf(call)) : outputAt(bagOf(call));
}

function rig(options: RigOptions = {}) {
  const r = fakeApi(options);
  initRuntime(r.api);
  r.setRender(renderer);
  return r;
}

const prefs = (over: Partial<Prefs> = {}): Prefs => ({ ...readPrefs(), ...over });
const exposure = (r: ReturnType<typeof rig>) => readExposure(r.bag()).ev;
const withEv = (ev: number): Bag => ({ [exposureKey("ev")]: ev });

describe("autoExposure, scene modes", () => {
  it("measures the whole photo's scene with this extension's own values at rest and the rest of the bag kept", async () => {
    const r = rig({ bag: { [toneKey("midtones")]: 1, "other.stage.amount": 0.5 } });
    await autoExposure(prefs({ mode: "average" }));
    const call = r.renders[0];
    expect(call.kind).toBe("photo");
    expect(call.options).toEqual({
      point: "scene",
      space: { encoding: "linear", primaries: "rec709" },
      paramBag: { "other.stage.amount": 0.5, [exposureKey("ev")]: 0, ...toneReset() },
    });
  });

  it("places the log average on the target through the shoulder, in at most four renders", async () => {
    const r = rig();
    const result = await autoExposure(prefs({ mode: "average", target: 0 }));
    expect(result.kind).toBe("done");
    expect(r.renders.length).toBeLessThanOrEqual(4);
    const frame = sceneAt(withEv(exposure(r)));
    let stops = 0;
    for (let x = 0; x < W; x++) stops += Math.log2(frame.data[4 * x]);
    expect(Math.abs(stops / W - Math.log2(0.18))).toBeLessThan(0.02);
    expect(r.commits).toEqual(["Advanced Exposure auto (Average)"]);
  });

  it("scales the change by the intensity", async () => {
    const full = rig({ bag: withEv(0.5) });
    await autoExposure(prefs({ mode: "average", intensity: 100 }));
    const whole = exposure(full) - 0.5;
    const half = rig({ bag: withEv(0.5) });
    await autoExposure(prefs({ mode: "average", intensity: 50 }));
    expect(exposure(half) - 0.5).toBeCloseTo(whole / 2, 1);
  });

  it("weights the centre for Centre-weighted, which brightens a photo dark in the middle less than Average", async () => {
    const dim = (x: number) => (Math.abs(x - W / 2) < 6 ? 0.01 : 0.2);
    const average = rig();
    average.setRender((call) => sceneAt(bagOf(call), dim));
    await autoExposure(prefs({ mode: "average" }));
    const centre = rig();
    centre.setRender((call) => sceneAt(bagOf(call), dim));
    await autoExposure(prefs({ mode: "centre" }));
    expect(exposure(centre)).toBeGreaterThan(exposure(average));
    expect(centre.commits).toEqual(["Advanced Exposure auto (Centre-weighted)"]);
  });

  it("meters a rectangle of the view for Spot weighted", async () => {
    const r = rig();
    const result = await autoExposure(prefs({ mode: "spot" }), { x0: 0.5, y0: 0, x1: 0.6, y1: 1 });
    expect(result.kind).toBe("done");
    expect(r.renders.every((c) => c.kind === "view" && c.options?.point === "scene")).toBe(true);
    const x = Math.floor(0.55 * W);
    expect(Math.log2(shoulder(base(x) * 2 ** exposure(r)) / 0.18)).toBeLessThan(0.4);
    expect(r.commits).toEqual(["Advanced Exposure auto (Spot weighted)"]);
  });
});

describe("autoExposure, output modes", () => {
  it("darkens until the brightest half percent is under the warning level, for Highlight priority", async () => {
    const r = rig({ bag: withEv(1) });
    const p = prefs({ mode: "highlights" });
    await autoExposure(p);
    const at = (ev: number) => peakQuantile(outputAt(withEv(ev)), 0.995) ?? 0;
    expect(exposure(r)).toBeLessThan(1);
    expect(at(exposure(r))).toBeLessThanOrEqual(p.high);
    expect(at(exposure(r) + 0.05)).toBeGreaterThan(p.high);
    expect(r.renders.length).toBeLessThanOrEqual(10);
    expect(r.renders.every((c) => c.options?.point === "pre-output")).toBe(true);
  });

  it("never brightens for Highlight priority", async () => {
    const r = rig({ bag: withEv(-3) });
    expect(await autoExposure(prefs({ mode: "highlights" }))).toEqual({ kind: "failed", reason: "No highlights reach the warning level." });
    expect(r.commits).toEqual([]);
  });

  it("brightens the percentile up to the warning level for Expose to the right", async () => {
    const r = rig({ bag: withEv(-3) });
    const p = prefs({ mode: "ettr", ettr: 0.99 });
    await autoExposure(p);
    const at = (ev: number) => peakQuantile(outputAt(withEv(ev)), 0.99) ?? 0;
    expect(exposure(r)).toBeGreaterThan(-3);
    expect(at(exposure(r))).toBeLessThanOrEqual(p.high);
    expect(at(exposure(r) + 0.05)).toBeGreaterThan(p.high);
    expect(r.commits).toEqual(["Advanced Exposure auto (Expose to the right)"]);
  });
});

describe("per-slider auto", () => {
  it("sets Whites as high as keeps the clip share at the warning level", async () => {
    const r = rig({ bag: withEv(-1) });
    const p = prefs({ clip: 0.05 });
    await autoWhites(p);
    const w = readExposure(r.bag()).whites;
    const share = (whites: number) => shareAtOrAbove(outputAt({ ...withEv(-1), [exposureKey("whites")]: whites }), p.high) ?? 1;
    expect(Number.isInteger(w)).toBe(true);
    expect(share(w)).toBeLessThanOrEqual(0.05);
    expect(share(w + 2)).toBeGreaterThan(0.05);
    expect(r.commits).toEqual(["Advanced Exposure auto whites"]);
  });

  it("sets Blacks as low as keeps the clip share at the shadow level", async () => {
    const r = rig();
    const p = prefs({ clip: 0.05, low: 0.05 });
    await autoBlacks(p);
    const b = readExposure(r.bag()).blacks;
    const share = (blacks: number) => shareAtOrBelow(outputAt({ [exposureKey("blacks")]: blacks }), p.low) ?? 1;
    expect(share(b)).toBeLessThanOrEqual(0.05);
    expect(share(b - 2)).toBeGreaterThan(0.05);
    expect(r.commits).toEqual(["Advanced Exposure auto blacks"]);
  });

  it("reports Whites and Blacks signed, as the Exposure notice and the sliders show them", async () => {
    rig({ bag: withEv(-1) });
    const whites = await autoWhites(prefs({ clip: 0.05 }));
    expect(whites).toEqual({ kind: "done", status: expect.stringMatching(/^Whites \+\d+$/) });
    const r = rig();
    const blacks = await autoBlacks(prefs({ clip: 0.05, low: 0.05 }));
    const b = readExposure(r.bag()).blacks;
    expect(b).toBeLessThan(0);
    expect(blacks).toEqual({ kind: "done", status: `Blacks −${Math.abs(b)}` });
  });

  it("changes nothing and says so when Whites can't bring the highlights under the warning level", async () => {
    const r = rig({ bag: withEv(3) });
    expect(await autoWhites(prefs())).toEqual({
      kind: "failed",
      reason: expect.stringMatching(/^Whites can't hold the highlights to 0\.1 % at the warning level: at −100, \d+(\.\d+)? % of the photo reaches it\.$/),
    });
    expect(readExposure(r.bag()).whites).toBe(0);
    expect(r.commits).toEqual([]);
  });

  it("changes nothing and says so when Whites can't bring any of the photo up to the warning level", async () => {
    const r = rig({ bag: withEv(-5) });
    expect(await autoWhites(prefs())).toEqual({
      kind: "failed",
      reason: "Whites can't bring 0.1 % of the photo up to the highlight warning level: at +100, 0 % reaches it.",
    });
    expect(r.commits).toEqual([]);
  });

  it("changes nothing and says so when Blacks can't take the clip share down to the shadow warning level", async () => {
    const r = rig({ bag: withEv(3) });
    expect(await autoBlacks(prefs())).toEqual({
      kind: "failed",
      reason: "Blacks can't take 0.1 % of the photo down to the shadow warning level: at −100, 0 % reaches it.",
    });
    expect(r.commits).toEqual([]);
  });

  it("counts crushed pixels for Blacks by the shadow warning's rule, as the clipping view shows them", async () => {
    const r = rig();
    r.setRender((call) => {
      const out = outputAt(bagOf(call));
      for (let i = 0; i < out.data.length; i += 4) out.data[i] = 0;
      return out;
    });
    expect((await autoBlacks(prefs({ shadowRule: "all" }))).kind).toBe("done");
    expect(await autoBlacks(prefs({ shadowRule: "any" }))).toEqual({
      kind: "failed",
      reason: "Blacks can't lift the shadows clear of the warning level: at +100, 100 % of the photo reaches it.",
    });
  });

  it("changes nothing and says so when Blacks can't lift the shadows clear of the warning level", async () => {
    const r = rig();
    r.setRender(() => floatFrame(W, H, () => [-1, -1, -1]));
    expect(await autoBlacks(prefs())).toEqual({
      kind: "failed",
      reason: "Blacks can't lift the shadows clear of the warning level: at +100, 100 % of the photo reaches it.",
    });
    expect(r.commits).toEqual([]);
  });

  it("measures Black level on the view's full-size output with the whole edit and the trial value in the bag", async () => {
    const r = rig({ bag: { [toneKey("midtones")]: 0.5, "other.stage.amount": 0.5 } });
    await autoBlackLevel(prefs());
    const trials = r.renders.filter((call) => call.kind === "view");
    expect(trials.length).toBeGreaterThan(0);
    for (const call of trials) {
      expect(call.options).toMatchObject({ point: "pre-output", space: { encoding: "perceptual", primaries: "rec709" }, maxEdge: Infinity });
      expect(bagOf(call)).toMatchObject({ [toneKey("midtones")]: 0.5, "other.stage.amount": 0.5 });
      expect(typeof bagOf(call)[toneKey("black")]).toBe("number");
    }
    expect(r.renders.filter((call) => call.kind === "photo")).toHaveLength(1);
  });
});

describe("per-slider auto on a photo at its as-shot exposure, through the stage's own maths", () => {
  const N = 2000;
  const encode = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.min(v, 1) ** (1 / 2.4) - 0.055);
  /** A photo's spread of light, darkest first: an even run of stops from
   *  `darkest` to `brightest`, and its last `blown` share far past white. */
  const photo = (darkest: number, brightest: number, blown = 0) => (i: number) =>
    i >= N * (1 - blown) ? MIDDLE_GREY * 2 ** 4 : MIDDLE_GREY * 2 ** (darkest + ((brightest - darkest) * i) / (N - 1));
  const shown = (light: (i: number) => number) => (bag: Bag) =>
    floatFrame(N, 1, (i) => {
      const [v] = exposePixel([light(i), light(i), light(i)], readExposure(bag));
      return [encode(v), encode(v), encode(v)];
    });

  function rigFor(light: (i: number) => number) {
    const r = rig();
    const output = shown(light);
    r.setRender((call) => output(bagOf(call)));
    return { r, output };
  }

  it("finds Whites that hold blown highlights to the clip share", async () => {
    const { r, output } = rigFor(photo(-5.5, 2.2, 0.006));
    const p = prefs();
    expect((await autoWhites(p)).kind).toBe("done");
    const w = readExposure(r.bag()).whites;
    expect(w).toBeLessThan(0);
    expect(shareAtOrAbove(output({ [exposureKey("whites")]: w }), p.high)).toBeLessThanOrEqual(p.clip);
  });

  it("finds Whites that bring the clip share up to the warning level on a photo with none there", async () => {
    const { r, output } = rigFor(photo(-5.5, 2));
    const p = prefs();
    expect((await autoWhites(p)).kind).toBe("done");
    const w = readExposure(r.bag()).whites;
    expect(w).toBeGreaterThan(0);
    expect(shareAtOrAbove(output({ [exposureKey("whites")]: w + 1 }), p.high)).toBeGreaterThan(p.clip);
  });

  it("finds Blacks that take the clip share down to the shadow warning level", async () => {
    const { r, output } = rigFor(photo(-5.5, 2.2));
    const p = prefs();
    expect((await autoBlacks(p)).kind).toBe("done");
    const b = readExposure(r.bag()).blacks;
    expect(b).toBeLessThan(0);
    expect(shareAtOrBelow(output({ [exposureKey("blacks")]: b }), p.low)).toBeLessThanOrEqual(p.clip);
    expect(shareAtOrBelow(output({ [exposureKey("blacks")]: b - 1 }), p.low)).toBeGreaterThan(p.clip);
  });

  it("finds Blacks on a photo whose darkest pixels sit near level 30, as real photos' do", async () => {
    const { r, output } = rigFor(photo(-3.8, 2.2));
    const p = prefs();
    expect((await autoBlacks(p)).kind).toBe("done");
    const b = readExposure(r.bag()).blacks;
    expect(shareAtOrBelow(output({ [exposureKey("blacks")]: b }), p.low)).toBeLessThanOrEqual(p.clip);
  });
});

describe("Black level's Shift+double-click counts what the clipping view marks", () => {
  const N = 2000;
  const encode = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.min(v, 1) ** (1 / 2.4) - 0.055);
  /** A warm photo: each pixel's red sits two stops over its green and blue,
   *  so the darkest by luminance still has a channel well above black. */
  const warm = (darkest: number, brightest: number) => (i: number): Rgb => {
    const v = MIDDLE_GREY * 2 ** (darkest + ((brightest - darkest) * i) / (N - 1));
    return [4 * v, v, v];
  };
  const shown = (light: (i: number) => Rgb) => (bag: Bag) =>
    floatFrame(N, 1, (i) => {
      const [r, g, b] = tonePixel(exposePixel(light(i), readExposure(bag)), readTone(bag));
      return [encode(r), encode(g), encode(b)];
    });

  function rigFor(light: (i: number) => Rgb) {
    const r = rig();
    const output = shown(light);
    r.setRender((call) => output(bagOf(call)));
    return { r, output };
  }

  const black = (r: ReturnType<typeof rig>) => readTone(r.bag()).black;
  const at = (v: number) => ({ [toneKey("black")]: Number(v.toFixed(2)) });

  for (const shadowRule of ["all", "any"] as const) {
    it(`lands on the exact hundredth where the clip share is crushed, rule "${shadowRule}"`, async () => {
      const { r, output } = rigFor(warm(-6, 2));
      const p = prefs({ shadowRule });
      const result = await autoBlackLevel(p);
      expect(result.kind).toBe("done");
      const b = black(r);
      expect(String(b)).toMatch(/^-?\d+(\.\d{1,2})?$/);
      expect(shareAtOrBelow(output(at(b)), p.low, shadowRule)).toBeLessThanOrEqual(p.clip);
      expect(shareAtOrBelow(output(at(b + 0.01)), p.low, shadowRule)).toBeGreaterThan(p.clip);
      expect(b).toBeGreaterThan(0);
      expect(result).toEqual({ kind: "done", status: `Black level +${b.toFixed(2)} %` });
      expect(r.commits).toEqual(["Advanced Exposure auto black level"]);
    });
  }

  it("changes nothing and says so when Black level can't reach the darkest pixels", async () => {
    const { r } = rigFor(warm(-1, 2));
    expect(await autoBlackLevel(prefs())).toEqual({
      kind: "failed",
      reason: "Black level can't take 0.1 % of the photo down to the shadow warning level: at +5.00 %, 0 % reaches it.",
    });
    expect(r.commits).toEqual([]);
  });

  it("changes nothing and says so when Black level can't lift the shadows clear of the warning level", async () => {
    const r = rig();
    r.setRender(() => floatFrame(W, H, () => [-1, -1, -1]));
    expect(await autoBlackLevel(prefs())).toEqual({
      kind: "failed",
      reason: "Black level can't lift the shadows clear of the warning level: at −2.00 %, 100 % of the photo reaches it.",
    });
    expect(r.commits).toEqual([]);
  });
});

describe("per-slider auto that lands on an unset slider's rest value", () => {
  /** An output whose share past the warning level jumps from none to all as
   *  soon as `value` leaves 0 in `past`'s direction. */
  const edge = (value: (bag: Bag) => number, past: (v: number) => boolean, clipped: number, clear: number) => (call: RenderCall) => {
    const d = past(value(bagOf(call))) ? clipped : clear;
    return floatFrame(W, H, () => [d, d, d]);
  };

  it("adds no undo step for Black level at 0.00 % over no Black level", async () => {
    const r = rig();
    r.setRender(edge((bag) => readTone(bag).black, (v) => v > 0, 0, 0.5));
    expect(await autoBlackLevel(prefs())).toEqual({ kind: "done", status: "Black level 0.00 %" });
    expect(toneKey("black") in r.bag()).toBe(false);
    expect(r.commits).toEqual([]);
  });

  it("adds no undo step for Whites at 0 over no Whites", async () => {
    const r = rig();
    r.setRender(edge((bag) => readExposure(bag).whites, (v) => v > 0, 1, 0.5));
    expect(await autoWhites(prefs())).toEqual({ kind: "done", status: "Whites 0" });
    expect(exposureKey("whites") in r.bag()).toBe(false);
    expect(r.commits).toEqual([]);
  });

  it("adds no undo step for Blacks at 0 over no Blacks", async () => {
    const r = rig();
    r.setRender(edge((bag) => readExposure(bag).blacks, (v) => v < 0, 0, 0.5));
    expect(await autoBlacks(prefs())).toEqual({ kind: "done", status: "Blacks 0" });
    expect(exposureKey("blacks") in r.bag()).toBe(false);
    expect(r.commits).toEqual([]);
  });

  it("still commits a result that moves the slider off its rest value", async () => {
    const r = rig();
    r.setRender(edge((bag) => readTone(bag).black, (v) => v > 0.5, 0, 0.5));
    expect(await autoBlackLevel(prefs())).toEqual({ kind: "done", status: "Black level +0.50 %" });
    expect(r.commits).toEqual(["Advanced Exposure auto black level"]);
  });
});

describe("per-slider auto counts clipped pixels at full size, as an export carries them", () => {
  const N = 1000;
  const encode = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.min(v, 1) ** (1 / 2.4) - 0.055);
  /** An even run of stops, darkest first, the same light in every channel. */
  const light = (i: number): Rgb => {
    const v = MIDDLE_GREY * 2 ** (-6 + (8.5 * i) / (N - 1));
    return [v, v, v];
  };
  const shownAt = (bag: Bag, i: number) => {
    const [r, g, b] = tonePixel(exposePixel(light(i), readExposure(bag)), readTone(bag));
    return [encode(r), encode(g), encode(b)] as const;
  };
  /** The full-size frame: each of the small frame's pixels as a 2×2 block
   *  whose noise, ±30 %, averages out, as it does when the frame is read small. */
  const full = (bag: Bag, height = 4): FloatFrame =>
    floatFrame(2 * N, height, (x, y) => {
      const k = (x + y) % 2 === 0 ? 1.3 : 0.7;
      const [r, g, b] = shownAt(bag, Math.floor(x / 2));
      return [r * k, g * k, b * k];
    });
  const small = (bag: Bag): FloatFrame => floatFrame(N, 2, (i) => shownAt(bag, i));

  function rigFor(view: (bag: Bag) => FloatFrame | null = full) {
    const r = rig();
    r.setRender((call) => (call.kind === "view" ? view(bagOf(call)) : small(bagOf(call))));
    return r;
  }

  const blacksAt = (v: number) => ({ [exposureKey("blacks")]: v });
  const whitesAt = (v: number) => ({ [exposureKey("whites")]: v });
  const levelAt = (v: number) => ({ [toneKey("black")]: Number(v.toFixed(2)) });

  it("sets Black level where the clip share is crushed in the full-size frame, not the small one", async () => {
    const r = rigFor();
    const p = prefs();
    expect((await autoBlackLevel(p)).kind).toBe("done");
    const b = readTone(r.bag()).black;
    expect(shareAtOrBelow(full(levelAt(b)), p.low, p.shadowRule)).toBeLessThanOrEqual(p.clip);
    expect(shareAtOrBelow(full(levelAt(b + 0.01)), p.low, p.shadowRule)).toBeGreaterThan(p.clip);
    expect(shareAtOrBelow(small(levelAt(b + 0.01)), p.low, p.shadowRule)).toBeLessThanOrEqual(p.clip);
  });

  it("sets Blacks where the clip share is crushed in the full-size frame", async () => {
    const r = rigFor();
    const p = prefs({ clip: 0.02 });
    expect((await autoBlacks(p)).kind).toBe("done");
    const b = readExposure(r.bag()).blacks;
    expect(shareAtOrBelow(full(blacksAt(b)), p.low, p.shadowRule)).toBeLessThanOrEqual(p.clip);
    expect(shareAtOrBelow(full(blacksAt(b - 1)), p.low, p.shadowRule)).toBeGreaterThan(p.clip);
  });

  it("sets Whites where the clip share reaches the warning level in the full-size frame", async () => {
    const r = rigFor();
    const p = prefs({ clip: 0.02 });
    expect((await autoWhites(p)).kind).toBe("done");
    const w = readExposure(r.bag()).whites;
    expect(shareAtOrAbove(full(whitesAt(w)), p.high)).toBeLessThanOrEqual(p.clip);
    expect(shareAtOrAbove(full(whitesAt(w + 1)), p.high)).toBeGreaterThan(p.clip);
  });

  it("counts on the small frame, and says so, while the view holds only part of the photo", async () => {
    const r = rigFor((bag) => full(bag, 40));
    const p = prefs();
    const result = await autoBlackLevel(p);
    const b = readTone(r.bag()).black;
    expect(shareAtOrBelow(small(levelAt(b)), p.low, p.shadowRule)).toBeLessThanOrEqual(p.clip);
    expect(shareAtOrBelow(small(levelAt(b + 0.01)), p.low, p.shadowRule)).toBeGreaterThan(p.clip);
    expect(result).toEqual({ kind: "done", status: `Black level +${b.toFixed(2)} %, counted on a small frame while the view is zoomed in` });
  });

  it("counts on the small frame when the view's full-size frame can't be read", async () => {
    const r = rigFor(() => null);
    const p = prefs();
    expect((await autoBlackLevel(p)).kind).toBe("done");
    const b = readTone(r.bag()).black;
    expect(shareAtOrBelow(small(levelAt(b + 0.01)), p.low, p.shadowRule)).toBeGreaterThan(p.clip);
  });

  it("counts on the small frame alone when the preference asks for it", async () => {
    const r = rigFor();
    const p = prefs({ clipFrame: "small" });
    expect(await autoBlackLevel(p)).toEqual({ kind: "done", status: expect.stringMatching(/^Black level \+\d+\.\d{2} %$/) });
    const b = readTone(r.bag()).black;
    expect(shareAtOrBelow(small(levelAt(b + 0.01)), p.low, p.shadowRule)).toBeGreaterThan(p.clip);
    expect(r.renders.every((call) => call.kind === "photo")).toBe(true);
  });
});

describe("Measure and Match", () => {
  it("stores a spot's scene luminance, then puts another photo's spot on it", async () => {
    const r = rig();
    const spot = { x: 20.5 / W, y: 0.5 };
    const measured = await measureSpot(spot);
    expect(measured.kind).toBe("done");
    const stored = r.settings.get("matchTarget");
    expect(stored).toBeCloseTo(spotLuminance(sceneAt({}), { x: 20.5 / W, y: 0.5 }) ?? 0, 6);
    r.develop.setState({ photoId: "photo-2" });
    r.setRender((call) => sceneAt(bagOf(call), (x) => base(x) / 4));
    const matched = await matchSpot(spot, readPrefs());
    expect(matched.kind).toBe("done");
    expect(exposure(r)).toBeCloseTo(2, 1);
    expect(r.commits).toEqual(["Advanced Exposure match"]);
  });

  it("can't match without a measured target", async () => {
    rig();
    expect(await matchSpot({ x: 0.1, y: 0.1 }, readPrefs())).toEqual({ kind: "failed", reason: "Measure a spot on a reference photo first." });
  });

  it("measures nothing from a press off the frame, or while the view holds none", async () => {
    const r = rig();
    expect(await measureSpot({ x: 1.2, y: 0.5 })).toEqual({ kind: "failed", reason: "The press was off the image." });
    expect(await measureSpot(null)).toEqual({ kind: "failed", reason: "The view has no image to measure yet." });
    expect(r.renders).toEqual([]);
    expect(r.settings.has("matchTarget")).toBe(false);
  });
});

describe("Undo camera exposure compensation", () => {
  it("sets Exposure to cancel the camera's compensation, as one step", () => {
    const r = rig({ cameraEc: 0.7 });
    expect(undoCameraEc()).toEqual({ kind: "done", status: "Exposure −0.70 EV" });
    expect(r.bag()).toEqual({ [exposureKey("ev")]: -0.7 });
    expect(exposure(r)).toBe(-0.7);
    expect(r.commits).toEqual(["Advanced Exposure undo camera compensation"]);
  });
});

describe("failures", () => {
  it("changes nothing without a photo or without float frames", async () => {
    const none = rig({ photoId: null });
    expect(await autoExposure(prefs())).toEqual({ kind: "failed", reason: "No photo is open." });
    expect(none.renders).toEqual([]);
    const blank = rig();
    blank.setRender(() => null);
    expect(await autoExposure(prefs())).toEqual({ kind: "failed", reason: "Couldn't measure the photo: this graphics card has no float render targets." });
    expect(blank.commits).toEqual([]);
  });

  it("drops the result when the photo changed during the measurement", async () => {
    const r = rig();
    const pending = autoExposure(prefs());
    r.develop.setState({ photoId: "photo-2" });
    expect(await pending).toEqual({ kind: "failed", reason: "The photo changed before the measurement finished." });
    expect(r.commits).toEqual([]);
  });
});
