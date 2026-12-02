// The own stage's maths and the solvers, as docs/SPEC.md states them. The CPU
// twin here is what the GPU spec holds the shader to.

import { describe, expect, it } from "vitest";
import {
  DEFAULT_EXPOSURE,
  DEFAULT_TONE,
  MIDDLE_GREY,
  TONE_RANGES,
  bisect,
  clampTo,
  exposePixel,
  luminance,
  midtoneGamma,
  newtonStops,
  snapTo,
  tonePixel,
  type Exposure,
  type Rgb,
} from "../src/model";

describe("tonePixel", () => {
  it("changes nothing at rest", () => {
    for (const c of [[0, 0, 0], [0.18, 0.18, 0.18], [2, 0.5, -0.1], [0.9, 0.3, 0.05]] as Rgb[]) {
      expect(tonePixel(c, DEFAULT_TONE)).toEqual(c);
    }
  });

  it("maps the black level to black and keeps white", () => {
    const b = 0.03;
    expect(tonePixel([b, b, b], { black: 3, midtones: 0 })).toEqual([0, 0, 0]);
    for (const v of tonePixel([1, 1, 1], { black: 3, midtones: 0 })) expect(v).toBeCloseTo(1, 12);
    for (const v of tonePixel([0, 0, 0], { black: -1, midtones: 0 })) expect(v).toBeCloseTo(0.01 / 1.01, 12);
  });

  it("moves middle grey by exactly the midtones in stops, keeping black and white", () => {
    for (const m of [-2, -0.5, 0.75, 2]) {
      const [g] = tonePixel([MIDDLE_GREY, MIDDLE_GREY, MIDDLE_GREY], { black: 0, midtones: m });
      expect(Math.log2(g / MIDDLE_GREY)).toBeCloseTo(m, 10);
      for (const v of tonePixel([1, 1, 1], { black: 0, midtones: m })) expect(v).toBeCloseTo(1, 12);
      expect(tonePixel([0, 0, 0], { black: 0, midtones: m })).toEqual([0, 0, 0]);
    }
  });

  it("scales the colour by its luminance's change, keeping channel ratios", () => {
    const c: Rgb = [0.4, 0.2, 0.1];
    const out = tonePixel(c, { black: 0, midtones: 1 });
    expect(out[1] / out[0]).toBeCloseTo(0.5, 12);
    expect(out[2] / out[0]).toBeCloseTo(0.25, 12);
    expect(luminance(out)).toBeCloseTo(luminance(c) ** midtoneGamma(1), 12);
  });

  it("leaves a colour without positive luminance after the black level as it is then", () => {
    expect(tonePixel([-0.2, 0.01, 0], { black: 0, midtones: 1 })).toEqual([-0.2, 0.01, 0]);
  });

  it("clamps out-of-range values as the shader does", () => {
    const c: Rgb = [0.3, 0.3, 0.3];
    expect(tonePixel(c, { black: 50, midtones: 9 })).toEqual(tonePixel(c, { black: TONE_RANGES.black.max, midtones: TONE_RANGES.midtones.max }));
  });

  it("has the gamma that puts grey where the stops say", () => {
    expect(midtoneGamma(0)).toBe(1);
    expect(MIDDLE_GREY ** midtoneGamma(1)).toBeCloseTo(0.36, 12);
  });
});

describe("solvers", () => {
  it("newtonStops converges on a value that grows with exposure through a shoulder", async () => {
    const shoulder = (x: number) => (x < 0.8 ? x : 0.8 + (0.2 * (x - 0.8)) / (x - 0.8 + 0.3));
    const measure = async (ev: number) => shoulder(0.05 * 2 ** ev);
    const result = await newtonStops(measure, 0, 0.5, { tolerance: 0.01, maxSteps: 4, range: { min: -5, max: 5 } });
    expect(Math.abs(Math.log2((await measure(result.ev)) / 0.5))).toBeLessThan(0.01);
    expect(result.steps).toBeLessThanOrEqual(4);
  });

  it("newtonStops stops at the range's end", async () => {
    const result = await newtonStops(async (ev) => 0.001 * 2 ** ev, 0, 0.5, { tolerance: 0.01, maxSteps: 4, range: { min: -5, max: 5 } });
    expect(result.ev).toBe(5);
  });

  it("bisect finds the last value whose measure stays within the limit", async () => {
    const result = await bisect(async (v) => v * v, { lo: 0, hi: 10, limit: 20, steps: 20 });
    expect(result.value).toBeCloseTo(Math.sqrt(20), 3);
    expect(result.inRange).toBe(true);
    expect(result.reading).toBeCloseTo(result.value ** 2, 6);
  });

  it("bisect says when the limit lies past either end, with that end's reading", async () => {
    expect(await bisect(async () => 100, { lo: 0, hi: 10, limit: 20, steps: 10 })).toEqual({ value: 0, inRange: false, reading: 100 });
    expect(await bisect(async () => 3, { lo: 0, hi: 10, limit: 20, steps: 10 })).toEqual({ value: 10, inRange: false, reading: 3 });
  });

  it("bisect searches downwards when the measure falls as the value grows", async () => {
    const result = await bisect(async (v) => 10 - v, { lo: 0, hi: 10, limit: 4, steps: 20, falling: true });
    expect(result.value).toBeCloseTo(6, 3);
    expect(result.inRange).toBe(true);
  });

  it("bisect on whole values lands on the exact edge of a slider's range in eight steps", async () => {
    let calls = 0;
    const falling = async (v: number) => (calls++, v < -23 ? 1 : 0);
    expect(await bisect(falling, { lo: -100, hi: 100, limit: 0.5, steps: 8, falling: true, whole: true })).toEqual({ value: -23, inRange: true, reading: 0 });
    expect(calls).toBeLessThanOrEqual(10);
    const rising = async (v: number) => (v > 57 ? 1 : 0);
    expect((await bisect(rising, { lo: -100, hi: 100, limit: 0.5, steps: 8, whole: true })).value).toBe(57);
  });

  it("clampTo holds a value in its range", () => {
    expect(clampTo(7, { min: -5, max: 5 })).toBe(5);
    expect(clampTo(-7, { min: -5, max: 5 })).toBe(-5);
  });

  it("snapTo puts a value on its range's step, inside the range", () => {
    expect(snapTo(0.0938, { min: -5, max: 5, step: 0.01 })).toBe(0.09);
    expect(snapTo(0.3172846, { min: -2, max: 5, step: 0.01 })).toBe(0.32);
    expect(snapTo(10.6, { min: -100, max: 100, step: 1 })).toBe(11);
    expect(snapTo(72.4, { min: 50, max: 95, step: 1 })).toBe(72);
    expect(snapTo(9, { min: -2, max: 5, step: 0.01 })).toBe(5);
    expect(snapTo(-0.006, { min: -2, max: 2, step: 0.01 })).toBe(-0.01);
  });
});

describe("exposePixel", () => {
  const p = (over: Partial<Exposure>): Exposure => ({ ...DEFAULT_EXPOSURE, ...over });
  const grey = (v: number): Rgb => [v, v, v];
  const stopsFromGrey = (rgb: Rgb) => Math.log2(luminance(rgb) / MIDDLE_GREY);

  it("changes nothing at rest, whatever the threshold", () => {
    for (const c of [[0, 0, 0], [0.18, 0.18, 0.18], [2, 0.5, -0.1], [0.9, 0.3, 0.05]] as Rgb[]) {
      expect(exposePixel(c, p({ threshold: 60 }))).toEqual(c);
    }
  });

  it("is a gain of exactly 2^ev on its own, before any tone mapping", () => {
    for (const ev of [-5, -1.3, 0.01, 2.5, 5]) {
      const out = exposePixel([0.4, 0.18, 0.02], p({ ev }));
      expect(out[0]).toBeCloseTo(0.4 * 2 ** ev, 10);
      expect(out[2]).toBeCloseTo(0.02 * 2 ** ev, 10);
    }
  });

  it("scales stops about middle grey for Contrast, leaving grey put", () => {
    expect(stopsFromGrey(exposePixel(grey(0.18), p({ contrast: 80 })))).toBeCloseTo(0, 10);
    expect(stopsFromGrey(exposePixel(grey(0.72), p({ contrast: 100 })))).toBeCloseTo(3, 10);
    expect(stopsFromGrey(exposePixel(grey(0.045), p({ contrast: -100 })))).toBeCloseTo(-1, 10);
  });

  it("moves each band by up to its stops, fading out away from it", () => {
    const at = (stops: number, over: Partial<Exposure>) => stopsFromGrey(exposePixel(grey(MIDDLE_GREY * 2 ** stops), p(over))) - stops;
    expect(at(-6, { shadows: 100 })).toBeCloseTo(1.5, 10);
    expect(at(1, { shadows: 100 })).toBeCloseTo(0, 10);
    expect(at(3, { highlights: -100 })).toBeCloseTo(-1.5, 10);
    expect(at(-2, { highlights: -100 })).toBeCloseTo(0, 10);
    expect(at(4, { whites: 100 })).toBeCloseTo(2, 10);
    expect(at(0.5, { whites: 100 })).toBeCloseTo(0, 10);
    expect(at(-6, { blacks: -100 })).toBeCloseTo(-6, 10);
    expect(at(-6, { blacks: 100 })).toBeCloseTo(2, 10);
    expect(at(-1.5, { blacks: -100 })).toBeCloseTo(0, 10);
  });

  describe("on the levels a photo has, through a plain sRGB output", () => {
    const encode = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
    const decode = (level: number) => {
      const s = level / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    const moved = (level: number, over: Partial<Exposure>) => encode(exposePixel(grey(decode(level)), p(over))[0]) - level;

    it("lets Blacks move the dark levels about as far as Basic's Blacks does, and leaves the midtones", () => {
      for (const level of [12, 20, 30, 40]) {
        expect(moved(level, { blacks: -100 })).toBeLessThan(-6);
        expect(moved(level, { blacks: 100 })).toBeGreaterThan(6);
      }
      expect(moved(20, { blacks: -100 })).toBeLessThan(-10);
      expect(Math.abs(moved(90, { blacks: -100 }))).toBeLessThan(0.5);
      expect(Math.abs(moved(118, { blacks: 100 }))).toBeLessThan(0.5);
    });

    // Real photos' darkest 0.1 % sit at levels 26 to 35 (ARW 30, NEF 35, CR3
    // 26), which Basic's Blacks −100 takes to about level 5.
    it("lets Blacks −100 take the darkest levels real photos hold down to the shadow warning level", () => {
      for (const level of [16, 26, 30]) expect(encode(exposePixel(grey(decode(level)), p({ blacks: -100 }))[0])).toBeLessThanOrEqual(5);
      expect(moved(40, { blacks: -100 })).toBeLessThan(-20);
    });

    it("lets Whites +100 clip the bright tones and Whites −100 bring back light well past white", () => {
      expect(encode(Math.min(exposePixel(grey(decode(210)), p({ whites: 100 }))[0], 1))).toBeGreaterThanOrEqual(250);
      expect(encode(exposePixel(grey(MIDDLE_GREY * 2 ** 4), p({ whites: -100 }))[0])).toBeLessThan(250);
      expect(Math.abs(moved(118, { whites: 100 }))).toBeLessThan(0.5);
      expect(Math.abs(moved(118, { whites: -100 }))).toBeLessThan(0.5);
    });
  });

  it("keeps brightness in order at every extreme together", () => {
    for (const over of [
      { contrast: -100, shadows: 100, highlights: -100, whites: -100, blacks: 100 },
      { contrast: 100, shadows: -100, highlights: 100, whites: 100, blacks: -100 },
    ]) {
      let last = -Infinity;
      for (let stops = -12; stops <= 6; stops += 0.05) {
        const [v] = exposePixel(grey(MIDDLE_GREY * 2 ** stops), p(over));
        expect(v).toBeGreaterThan(last);
        last = v;
      }
    }
  });

  it("keeps hue: every channel scaled by one ratio", () => {
    const out = exposePixel([0.4, 0.2, 0.1], p({ ev: 0.7, contrast: 30, shadows: 40 }));
    expect(out[1] / out[0]).toBeCloseTo(0.5, 12);
    expect(out[2] / out[0]).toBeCloseTo(0.25, 12);
  });

  it("rolls the brightest channel off from the threshold towards white with Highlight compression", () => {
    const full = exposePixel(grey(3), p({ compression: 100, threshold: 80 }));
    expect(full[0]).toBeLessThan(1);
    expect(full[0]).toBeGreaterThan(0.8);
    expect(exposePixel(grey(0.7), p({ compression: 100, threshold: 80 }))).toEqual(grey(0.7));
    const half = exposePixel(grey(3), p({ compression: 50, threshold: 80 }));
    expect(half[0]).toBeCloseTo((3 + full[0]) / 2, 12);
    const c: Rgb = [2, 1, 0.5];
    const out = exposePixel(c, p({ compression: 100 }));
    expect(out[1] / out[0]).toBeCloseTo(0.5, 12);
  });

  it("only applies the gain to colour without positive luminance", () => {
    expect(exposePixel([-0.2, 0.01, 0], p({ ev: 1, contrast: 50 }))).toEqual([-0.4, 0.02, 0]);
  });
});
