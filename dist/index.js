//#region src/model.ts
var e = {
	black: {
		min: -2,
		max: 5,
		step: .01
	},
	midtones: {
		min: -2,
		max: 2,
		step: .01
	}
}, t = {
	black: 0,
	midtones: 0
}, n = .18, r = (e, t) => Math.min(Math.max(e, t.min), t.max), i = (e, t) => {
	let n = (String(t.step).split(".")[1] ?? "").length;
	return Number((Math.round((r(e, t) - t.min) / t.step) * t.step + t.min).toFixed(n));
}, a = (e) => .2126 * e[0] + .7152 * e[1] + .0722 * e[2], o = {
	ev: {
		min: -5,
		max: 5,
		step: .01
	},
	contrast: {
		min: -100,
		max: 100,
		step: 1
	},
	highlights: {
		min: -100,
		max: 100,
		step: 1
	},
	shadows: {
		min: -100,
		max: 100,
		step: 1
	},
	whites: {
		min: -100,
		max: 100,
		step: 1
	},
	blacks: {
		min: -100,
		max: 100,
		step: 1
	},
	compression: {
		min: 0,
		max: 100,
		step: 1
	},
	threshold: {
		min: 50,
		max: 95,
		step: 1
	}
}, s = {
	ev: 0,
	contrast: 0,
	highlights: 0,
	shadows: 0,
	whites: 0,
	blacks: 0,
	compression: 0,
	threshold: 80
};
async function c(e, t, n, { tolerance: i, maxSteps: a, range: o }) {
	let s = r(t, o);
	for (let t = 1; t <= a; t++) {
		let a = await e(s);
		if (!(a > 0)) return {
			ev: s,
			steps: t
		};
		let c = Math.log2(n / a), l = r(s + c, o);
		if (Math.abs(c) < i || l === s) return {
			ev: s,
			steps: t
		};
		s = l;
	}
	return {
		ev: s,
		steps: a
	};
}
async function l(e, { lo: t, hi: n, limit: r, steps: i, falling: a = !1, whole: o = !1 }) {
	let [s, c] = a ? [n, t] : [t, n], l = await e(c);
	if (l <= r) return {
		value: c,
		inRange: !1,
		reading: l
	};
	let u = await e(s);
	if (u > r) return {
		value: s,
		inRange: !1,
		reading: u
	};
	let d = {
		value: s,
		inRange: !0,
		reading: u
	}, f = c;
	for (let t = 0; t < i && !(o && Math.abs(f - d.value) <= 1); t++) {
		let t = o ? Math.trunc((d.value + f) / 2) : (d.value + f) / 2, n = await e(t);
		n <= r ? d = {
			value: t,
			inRange: !0,
			reading: n
		} : f = t;
	}
	return d;
}
//#endregion
//#region src/params.ts
var u = "advanced-exposure", d = `${u}.exposure`, f = `${u}.tone`, p = `${u}.threshold`, m = [
	"ev",
	"contrast",
	"highlights",
	"shadows",
	"whites",
	"blacks",
	"compression",
	"threshold"
], h = (e) => `${d}.${e}`, g = ["black", "midtones"], _ = (e) => `${f}.${e}`, ee = (e) => typeof e == "number" && Number.isFinite(e);
function te(e, t, n) {
	let r = {};
	for (let i of t) {
		let t = e[i];
		t !== void 0 && (r[n(i)] = t);
	}
	return r;
}
function v(e) {
	let t = { ...s };
	for (let n of m) {
		let i = e[h(n)];
		ee(i) && (t[n] = r(i, o[n]));
	}
	return t;
}
var y = (e) => te(e, m, h);
function b(n) {
	let i = { ...t };
	for (let t of g) {
		let a = n[_(t)];
		ee(a) && (i[t] = r(a, e[t]));
	}
	return i;
}
var x = (e) => te(e, g, _), ne = () => x(t);
function re(e) {
	let n = v(e), r = b(e);
	return {
		...y(Object.fromEntries(m.filter((e) => n[e] !== s[e]).map((e) => [e, s[e]]))),
		...x(Object.fromEntries(g.filter((e) => r[e] !== t[e]).map((e) => [e, t[e]])))
	};
}
var ie = {
	off: 0,
	highlights: 1,
	shadows: 2
}, ae = 3;
function oe(e, t) {
	return {
		[`${p}.mode`]: e === "shadows" && t.shadowRule === "any" ? ae : ie[e],
		[`${p}.high`]: t.high,
		[`${p}.low`]: t.low
	};
}
//#endregion
//#region src/metering.ts
var se = 2 ** -14, ce = .35, S = (e) => e.width < 2 && e.height < 2, le = (e, t) => a([
	e.data[4 * t],
	e.data[4 * t + 1],
	e.data[4 * t + 2]
]), C = (e, t) => ({
	x: Math.min(e.width - 1, Math.max(0, Math.floor(t.x * e.width))),
	y: Math.min(e.height - 1, Math.max(0, Math.floor(t.y * e.height)))
});
function w(e, t) {
	if (S(e) || t.x < 0 || t.x > 1 || t.y < 0 || t.y > 1) return null;
	let n = C(e, t), r = Math.max(2, .01 * Math.max(e.width, e.height)), i = Math.floor(r), a = 0, o = 0;
	for (let t = Math.max(0, n.y - i); t <= Math.min(e.height - 1, n.y + i); t++) for (let s = Math.max(0, n.x - i); s <= Math.min(e.width - 1, n.x + i); s++) (s - n.x) ** 2 + (t - n.y) ** 2 > r * r || (a += le(e, t * e.width + s), o++);
	return o > 0 ? a / o : null;
}
function ue(e, t) {
	if (S(e)) return null;
	let n = 0, r = 0, i = e.width - 1, a = e.height - 1;
	if (typeof t == "object") {
		let o = C(e, {
			x: Math.min(t.x0, t.x1),
			y: Math.min(t.y0, t.y1)
		}), s = C(e, {
			x: Math.max(t.x0, t.x1),
			y: Math.max(t.y0, t.y1)
		});
		[n, r, i, a] = [
			o.x,
			o.y,
			s.x,
			s.y
		];
	}
	let o = 0, s = 0;
	for (let c = r; c <= a; c++) {
		let r = ((c + .5) / e.height - .5) / .5;
		for (let a = n; a <= i; a++) {
			let n = 1;
			if (t === "centre") {
				let t = ((a + .5) / e.width - .5) / .5;
				n = Math.exp(-(t * t + r * r) / (2 * ce * ce));
			}
			o += n, s += n * Math.log2(Math.max(le(e, c * e.width + a), se));
		}
	}
	return o > 0 ? 2 ** (s / o) : null;
}
function de(e, t) {
	return e.sort(), e[Math.min(e.length - 1, Math.max(0, Math.round(t * (e.length - 1))))];
}
function fe(e, t) {
	if (S(e)) return null;
	let n = e.width * e.height, r = new Float32Array(n);
	for (let t = 0; t < n; t++) r[t] = Math.max(e.data[4 * t], e.data[4 * t + 1], e.data[4 * t + 2]);
	return de(r, t);
}
function pe(e, t) {
	if (S(e)) return null;
	let n = e.width * e.height, r = 0;
	for (let i = 0; i < n; i++) (e.data[4 * i] >= t || e.data[4 * i + 1] >= t || e.data[4 * i + 2] >= t) && r++;
	return r / n;
}
function me(e, t, n = "all") {
	if (S(e)) return null;
	let r = e.width * e.height, i = 0;
	for (let a = 0; a < r; a++) {
		let [r, o, s] = [
			e.data[4 * a] <= t,
			e.data[4 * a + 1] <= t,
			e.data[4 * a + 2] <= t
		];
		(n === "all" ? r && o && s : r || o || s) && i++;
	}
	return i / r;
}
//#endregion
//#region src/rt.ts
var T, E;
function he(e) {
	E = e, T = e.react;
}
//#endregion
//#region src/settings.ts
var ge = [
	"average",
	"centre",
	"spot",
	"highlights",
	"ettr"
], D = {
	average: "Average",
	centre: "Centre-weighted",
	spot: "Spot weighted",
	highlights: "Highlight priority",
	ettr: "Expose to the right"
}, _e = [
	25,
	50,
	75,
	100
], ve = {
	25: "Slight",
	50: "Medium",
	75: "Strong",
	100: "Full"
}, O = {
	min: -4,
	max: 2,
	step: .1
}, k = {
	mode: "meterMode",
	intensity: "intensity",
	target: "meterTarget",
	match: "matchTarget",
	highLevel: "highlightLevel",
	lowLevel: "shadowLevel",
	shadowRule: "shadowRule",
	clipShare: "clipShare",
	clipFrame: "clipFrame",
	ettrPercentile: "ettrPercentile"
}, A = (e, t, n) => {
	let i = E.settings.get(e, t);
	return typeof i == "number" && Number.isFinite(i) ? r(i, n) : t;
};
function j() {
	let e = E.settings.get(k.mode, "average"), t = E.settings.get(k.intensity, 100), n = E.settings.get(k.match, 0), r = E.settings.get(k.shadowRule, "all"), a = E.settings.get(k.clipFrame, "full");
	return {
		mode: ge.find((t) => t === e) ?? "average",
		intensity: _e.find((e) => e === t) ?? 100,
		target: i(A(k.target, 0, O), O),
		match: typeof n == "number" && n > 0 ? n : null,
		high: A(k.highLevel, 250, {
			min: 128,
			max: 255
		}) / 255,
		low: A(k.lowLevel, 5, {
			min: 0,
			max: 127
		}) / 255,
		shadowRule: r === "any" ? "any" : "all",
		clip: A(k.clipShare, .1, {
			min: 0,
			max: 5
		}) / 100,
		clipFrame: a === "small" ? "small" : "full",
		ettr: A(k.ettrPercentile, 99.5, {
			min: 90,
			max: 100
		}) / 100
	};
}
function ye() {
	let [e, t] = T.useState(j);
	return T.useEffect(() => E.settings.onChange(() => t(j())), []), e;
}
var be = {
	title: "Advanced Exposure",
	keywords: [
		"clipping",
		"warning",
		"auto exposure",
		"expose to the right",
		"whites",
		"blacks"
	],
	fields: [
		{
			key: k.highLevel,
			label: "Highlight warning level",
			hint: "On the 0–255 scale: the clipping view and Auto treat a channel at or above this as clipped. 255 is pure white.",
			type: "number",
			default: 250,
			min: 128,
			max: 255,
			step: 1
		},
		{
			key: k.lowLevel,
			label: "Shadow warning level",
			hint: "On the 0–255 scale: the clipping view and Auto treat channels at or below this as crushed. 0 is pure black.",
			type: "number",
			default: 5,
			min: 0,
			max: 127,
			step: 1
		},
		{
			key: k.shadowRule,
			label: "Shadow warning counts",
			hint: "Which crushed pixels the clipping view shows and Shift+double-click on Blacks or Black level counts: those dark in every channel, or in any one.",
			type: "select",
			default: "all",
			options: [{
				value: "all",
				label: "Every channel at the level"
			}, {
				value: "any",
				label: "Any channel at the level"
			}]
		},
		{
			key: k.clipShare,
			label: "Auto clip share (%)",
			hint: "Shift+double-click on Whites, Blacks or Black level lets this share of the photo reach the warning level, counted on the frame Auto clip measurement names.",
			type: "number",
			default: .1,
			min: 0,
			max: 5,
			step: .05
		},
		{
			key: k.clipFrame,
			label: "Auto clip measurement",
			hint: "How Shift+double-click on Whites, Blacks or Black level counts clipped pixels. Full size counts every pixel Develop renders, as an export at that size carries them. A small frame is quicker, but averages away the noise in the darkest and brightest pixels, so an export clips more than the share. While the view is zoomed in on part of the photo, Auto counts on the small frame.",
			type: "select",
			default: "full",
			options: [{
				value: "full",
				label: "Full size"
			}, {
				value: "small",
				label: "Small frame"
			}]
		},
		{
			key: k.ettrPercentile,
			label: "Expose to the right percentile (%)",
			hint: "Expose to the right places this percentile of the photo's brightest channel on the highlight warning level.",
			type: "number",
			default: 99.5,
			min: 90,
			max: 100,
			step: .1
		}
	]
}, xe = {
	encoding: "linear",
	primaries: "rec709"
}, Se = {
	encoding: "perceptual",
	primaries: "rec709"
}, M = o.ev, Ce = {
	tolerance: .01,
	maxSteps: 4,
	range: M
}, N = 8, we = 10, Te = .995, Ee = ", counted on a small frame while the view is zoomed in", De = ", counted on a small frame: the graphics card couldn't hold the full size", P = (e, t = "") => ({
	full: e + t,
	zoomed: e + Ee + t,
	small: e + De + t
}), F = {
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
	whites: P("Whites {value}"),
	whitesAtMin: P("Whites can't hold the highlights to {share} at the warning level: at {value}, {reading} of the photo reaches it", "."),
	whitesAtMax: P("Whites can't bring {share} of the photo up to the highlight warning level: at {value}, {reading} reaches it", "."),
	blacks: P("Blacks {value}"),
	blacksAtMin: P("Blacks can't take {share} of the photo down to the shadow warning level: at {value}, {reading} reaches it", "."),
	blacksAtMax: P("Blacks can't lift the shadows clear of the warning level: at {value}, {reading} of the photo reaches it", "."),
	blackLevel: P("Black level {value}"),
	blackLevelAtMin: P("Black level can't lift the shadows clear of the warning level: at {value}, {reading} of the photo reaches it", "."),
	blackLevelAtMax: P("Black level can't take {share} of the photo down to the shadow warning level: at {value}, {reading} reaches it", ".")
}, I = (e, t) => ({
	kind: "failed",
	reason: E.i18n.t(e, t)
}), L = (e, t) => ({
	kind: "done",
	status: E.i18n.t(e, t)
}), R = class extends Error {}, z = () => E.stores.useDevelopStore.getState(), B = (e) => `${e >= 0 ? "+" : "−"}${Math.abs(e).toFixed(2)} EV`, V = (e) => `${e > 0 ? "+" : e < 0 ? "−" : ""}${Math.abs(e)}`, H = (e) => `${e > 0 ? "+" : e < 0 ? "−" : ""}${Math.abs(e).toFixed(2)} %`, U = (e) => `${Number((e * 100).toFixed(2))} %`;
function W() {
	let e = z();
	if (!e.photoId) throw new R(F.noPhoto);
	return {
		photoId: e.photoId,
		params: e.previewParams ?? e.params,
		bag: e.paramBag,
		exposure: v(e.paramBag)
	};
}
function G(e, t) {
	if (z().photoId !== e.photoId) throw new R(F.movedOn);
	if (!t) throw new R(F.noFrame);
	return t;
}
var Oe = (e, t, n) => ({
	...e.bag,
	...y(t),
	...x(t),
	...n === "scene" ? ne() : {}
});
async function K(e, t, n) {
	return G(e, await E.develop.renderPhotoFloatFrame(e.photoId, e.params, {
		point: n === "scene" ? "scene" : "pre-output",
		space: n === "scene" ? xe : Se,
		paramBag: Oe(e, t, n)
	}));
}
async function ke(e, t) {
	let n = await E.develop.captureFloatFrame(e.params, {
		point: "pre-output",
		space: Se,
		maxEdge: Infinity,
		paramBag: Oe(e, t, "output")
	});
	if (z().photoId !== e.photoId) throw new R(F.movedOn);
	return n;
}
function Ae(e, t) {
	let n = 1 / t.width + 1 / t.height;
	return Math.abs(e.width / e.height / (t.width / t.height) - 1) <= n;
}
function q(e, t) {
	let n = t.clipFrame === "small" ? "small" : null, r = "full";
	return {
		async output(t) {
			if (n === "small") return K(e, t, "output");
			let i = await ke(e, t);
			if (n === "full") return G(e, i);
			let a = await K(e, t, "output");
			return i && Ae(i, a) ? (n = "full", i) : (n = "small", r = i ? "zoomed" : "small", a);
		},
		note: () => r
	};
}
async function je(e, t) {
	return G(e, await E.develop.captureFloatFrame(e.params, {
		point: "scene",
		space: xe,
		paramBag: {
			...y(t),
			...ne()
		}
	}));
}
var J = (e) => {
	if (e === null) throw new R(F.noFrame);
	return e;
};
async function Y(e) {
	try {
		return await e();
	} catch (e) {
		return e instanceof R ? I(e.message) : (console.warn("[advanced-exposure] measurement failed:", e), I(F.broke));
	}
}
function X(e, t, n) {
	if (z().photoId !== e.photoId) throw new R(F.movedOn);
	let r = z().paramBag, i = {
		...y(v(r)),
		...x(b(r))
	};
	Object.entries(t).every(([e, t]) => i[e] === t) || (z().setDynParams(t), z().commitEdit(`Advanced Exposure ${n}`));
}
var Z = (e) => Number((Math.round(e * 100) / 100).toFixed(2));
function Me(e, t, n, i) {
	let a = e.exposure.ev, o = r(Z(a + n.intensity / 100 * (t - a)), M);
	return X(e, y({ ev: o }), i), L(F.exposure, { ev: B(o) });
}
function Ne(e, t) {
	return Y(async () => {
		let r = W(), i = r.exposure.ev, a = `auto (${D[e.mode]})`;
		if (e.mode === "highlights" || e.mode === "ettr") {
			let t = e.mode === "highlights" ? Te : e.ettr, n = async (e) => J(fe(await K(r, { ev: e }, "output"), t));
			if (e.mode === "highlights" && await n(i) <= e.high) return I(F.noHighlights);
			let o = Math.max(M.min, i - 5), s = e.mode === "highlights" ? i : Math.min(M.max, i + 5), c = e.mode === "highlights" ? 7 : N;
			return Me(r, (await l(n, {
				lo: o,
				hi: s,
				limit: e.high,
				steps: c
			})).value, e, a);
		}
		let o = e.mode, { ev: s } = await c(async (e) => {
			if (o !== "spot") return J(ue(await K(r, { ev: e }, "scene"), o));
			if (!t) throw new R(F.noSpot);
			let n = await je(r, { ev: e });
			return J("x0" in t ? ue(n, t) : w(n, t));
		}, i, n * 2 ** e.target, Ce);
		return Me(r, s, e, a);
	});
}
function Pe(e) {
	return Y(async () => {
		let t = W(), n = q(t, e), r = async (t) => J(pe(await n.output({ whites: t }), e.high)), { min: i, max: a } = o.whites, s = await l(r, {
			lo: i,
			hi: a,
			limit: e.clip,
			steps: N,
			whole: !0
		});
		if (!s.inRange && s.value === i) return I(F.whitesAtMin[n.note()], {
			share: U(e.clip),
			value: V(i),
			reading: U(s.reading)
		});
		if (!s.inRange) return I(F.whitesAtMax[n.note()], {
			share: U(e.clip),
			value: V(a),
			reading: U(s.reading)
		});
		let c = s.value;
		return X(t, y({ whites: c }), "auto whites"), L(F.whites[n.note()], { value: V(c) });
	});
}
function Fe(e) {
	return Y(async () => {
		let t = W(), n = q(t, e), r = async (t) => J(me(await n.output({ blacks: t }), e.low, e.shadowRule)), { min: i, max: a } = o.blacks, s = await l(r, {
			lo: i,
			hi: a,
			limit: e.clip,
			steps: N,
			falling: !0,
			whole: !0
		});
		if (!s.inRange && s.value === i) return I(F.blacksAtMin[n.note()], {
			share: U(e.clip),
			value: V(i),
			reading: U(s.reading)
		});
		if (!s.inRange) return I(F.blacksAtMax[n.note()], {
			value: V(a),
			reading: U(s.reading)
		});
		let c = s.value;
		return X(t, y({ blacks: c }), "auto blacks"), L(F.blacks[n.note()], { value: V(c) });
	});
}
function Ie(t) {
	return Y(async () => {
		let n = W(), r = q(n, t), i = async (e) => J(me(await r.output({ black: e / 100 }), t.low, t.shadowRule)), { min: a, max: o } = e.black, s = await l(i, {
			lo: a * 100,
			hi: o * 100,
			limit: t.clip,
			steps: we,
			whole: !0
		});
		if (!s.inRange && s.value === a * 100) return I(F.blackLevelAtMin[r.note()], {
			value: H(a),
			reading: U(s.reading)
		});
		if (!s.inRange) return I(F.blackLevelAtMax[r.note()], {
			share: U(t.clip),
			value: H(o),
			reading: U(s.reading)
		});
		let c = Z(s.value / 100);
		return X(n, x({ black: c }), "auto black level"), L(F.blackLevel[r.note()], { value: H(c) });
	});
}
function Le(e) {
	if (!e) throw new R(F.noImage);
	if (e.x < 0 || e.x > 1 || e.y < 0 || e.y > 1) throw new R(F.offImage);
	return e;
}
function Re(e) {
	return Y(async () => {
		let t = W(), r = Le(e), i = J(w(await je(t, {}), r));
		if (!(i > 0)) throw new R(F.blackSpot);
		return E.settings.set(k.match, i), L(F.measured, { ev: B(Math.log2(i / n)) });
	});
}
function ze(e, t) {
	return Y(async () => {
		if (t.match === null) throw new R(F.measureFirst);
		let n = W(), r = Le(e), { ev: i } = await c(async (e) => J(w(await je(n, { ev: e }), r)), n.exposure.ev, t.match, Ce), a = Z(i);
		return X(n, y({ ev: a }), "match"), L(F.exposure, { ev: B(a) });
	});
}
function Be(e, t = E.stores.useCatalogStore.getState().photos) {
	if (!e) return null;
	let n = t.find((t) => t.id === e)?.exif.exposureCompensation;
	return typeof n == "number" && Number.isFinite(n) && n !== 0 ? n : null;
}
function Ve() {
	let e = z();
	if (!e.photoId) return I(F.noPhoto);
	let t = Be(e.photoId);
	if (t === null) return I(F.noCameraEc);
	let n = r(Z(-t), M);
	return e.setDynParams(y({ ev: n })), e.commitEdit("Advanced Exposure undo camera compensation"), L(F.exposure, { ev: B(n) });
}
//#endregion
//#region src/Panel.tsx
var He = [
	{
		key: "ev",
		label: "Exposure"
	},
	{
		key: "contrast",
		label: "Contrast"
	},
	{
		key: "highlights",
		label: "Highlights"
	},
	{
		key: "shadows",
		label: "Shadows"
	},
	{
		key: "whites",
		label: "Whites"
	},
	{
		key: "blacks",
		label: "Blacks"
	}
], Ue = [{
	key: "compression",
	label: "Amount",
	commit: "highlight compression"
}, {
	key: "threshold",
	label: "Threshold",
	commit: "compression threshold"
}], We = [{
	key: "black",
	label: "Black level"
}, {
	key: "midtones",
	label: "Midtones"
}], Ge = {
	ev: "highlights",
	highlights: "highlights",
	whites: "highlights",
	compression: "highlights",
	threshold: "highlights",
	shadows: "shadows",
	blacks: "shadows",
	black: "shadows"
}, Ke = (e) => e.kind === "done" ? {
	message: e.status,
	tone: "success"
} : {
	message: e.reason,
	tone: "warning"
}, qe = (e) => void E.ui.notify(Ke(e));
function Q(e) {
	let t = E.ui.notify({
		message: E.i18n.t("Measuring…"),
		progress: 0
	});
	e().then((e) => t.update({
		...Ke(e),
		progress: null
	}));
}
function Je(e) {
	let t = T.useRef(!1);
	return T.useEffect(() => () => {
		t.current && E.develop.setViewValues(null);
	}, []), (n) => n && ((r) => {
		t.current = r, E.develop.setViewValues(r ? oe(n, e) : null);
	});
}
function Ye(e) {
	let t = T.useRef(/* @__PURE__ */ new Map());
	return {
		change(n, r, i) {
			let a = t.current.get(n) ?? e.getParams()[n] === void 0;
			t.current.set(n, a), e.setParams({ [n]: a && r === i ? void 0 : r });
		},
		commit(n, r) {
			t.current.delete(n), e.commit(r);
		}
	};
}
function Xe() {
	let { Stack: e } = E.ui, t = E.develop.useParamScope();
	return /* @__PURE__ */ T.createElement(e, {
		gap: 0,
		style: t.maskId === null ? { padding: 12 } : void 0
	}, t.maskId === null ? /* @__PURE__ */ T.createElement(Qe, { scope: t }) : /* @__PURE__ */ T.createElement(Ze, { scope: t }));
}
function Ze({ scope: n, preview: r, onAutoBlack: a }) {
	let { Slider: o } = E.components, { Stack: s } = E.ui, c = b(n.getParams()), l = Ye(n), u = E.i18n.useT();
	return /* @__PURE__ */ T.createElement(s, { gap: 2 }, We.map(({ key: n, label: s }) => /* @__PURE__ */ T.createElement(o, {
		key: n,
		label: u(s),
		value: i(c[n], e[n]),
		min: e[n].min,
		max: e[n].max,
		step: e[n].step,
		defaultValue: t[n],
		onChange: (e) => l.change(_(n), e, t[n]),
		onCommit: () => l.commit(_(n), `Advanced Exposure ${s.toLowerCase()}`),
		onModifierPreview: r?.(Ge[n]),
		onAuto: n === "black" ? a : void 0
	})));
}
function Qe({ scope: e }) {
	let { AutoButton: t, Slider: n } = E.components, { Section: r, Stack: a } = E.ui, c = ye(), l = E.stores.useDevelopStore((e) => e.photoId !== null), u = v(e.getParams()), d = Je(c), f = Ye(e), p = E.i18n.useT(), m = () => {
		let e = j();
		if (e.mode === "spot") {
			let e = E.ui.notify(p("Drag a rectangle on the image, or click a spot. Esc cancels."));
			E.develop.setAreaPick({
				onPick: (t) => {
					e.close(), Q(() => Ne(j(), t));
				},
				onCancel: () => e.close()
			});
		} else Q(() => Ne(e));
	}, g = {
		ev: m,
		whites: () => Q(() => Pe(j())),
		blacks: () => Q(() => Fe(j()))
	}, _ = (e, t, r = t.toLowerCase(), a) => /* @__PURE__ */ T.createElement(n, {
		key: e,
		icon: a,
		label: p(t),
		value: i(u[e], o[e]),
		min: o[e].min,
		max: o[e].max,
		step: o[e].step,
		defaultValue: s[e],
		onChange: (t) => f.change(h(e), t, s[e]),
		onCommit: () => f.commit(h(e), `Advanced Exposure ${r}`),
		onModifierPreview: d(Ge[e]),
		onAuto: g[e]
	});
	return /* @__PURE__ */ T.createElement(T.Fragment, null, /* @__PURE__ */ T.createElement(t, {
		title: p("Auto exposure ({mode})", { mode: p(D[c.mode]) }),
		disabled: !l,
		onClick: m
	}), /* @__PURE__ */ T.createElement(a, { gap: 4 }, /* @__PURE__ */ T.createElement(a, { gap: 2 }, He.map(({ key: e, label: t }) => _(e, t, t.toLowerCase(), `core.${e === "ev" ? "exposure" : e}`))), /* @__PURE__ */ T.createElement(r, { title: p("Highlight compression") }, /* @__PURE__ */ T.createElement(a, { gap: 2 }, Ue.map(({ key: e, label: t, commit: n }) => _(e, t, n)))), /* @__PURE__ */ T.createElement(r, { title: p("Black level and midtones") }, /* @__PURE__ */ T.createElement(Ze, {
		scope: e,
		preview: d,
		onAutoBlack: () => Q(() => Ie(j()))
	})), /* @__PURE__ */ T.createElement($e, { prefs: c }), /* @__PURE__ */ T.createElement(et, {
		report: qe,
		measuring: Q
	})));
}
function $e({ prefs: e }) {
	let { Slider: t } = E.components, { Section: n, Select: r, SegmentedControl: a, Stack: o } = E.ui, [s, c] = T.useState(null), l = T.useRef(null), u = E.i18n.useT();
	return /* @__PURE__ */ T.createElement(n, { title: u("Metering") }, /* @__PURE__ */ T.createElement(o, { gap: 6 }, /* @__PURE__ */ T.createElement(r, {
		ariaLabel: u("Meter mode"),
		value: e.mode,
		options: ge.map((e) => ({
			value: e,
			label: u(D[e])
		})),
		onChange: (e) => E.settings.set(k.mode, e)
	}), /* @__PURE__ */ T.createElement(a, {
		size: "sm",
		value: String(e.intensity),
		options: _e.map((e) => ({
			value: String(e),
			label: u(ve[e]),
			title: u("{percent} % of the metered change", { percent: e })
		})),
		onChange: (e) => E.settings.set(k.intensity, Number(e))
	}), /* @__PURE__ */ T.createElement(t, {
		label: u("Target"),
		value: i(s ?? e.target, O),
		min: O.min,
		max: O.max,
		step: O.step,
		defaultValue: 0,
		onChange: (e) => {
			l.current = i(e, O), c(l.current);
		},
		onCommit: () => {
			l.current !== null && E.settings.set(k.target, l.current), l.current = null, c(null);
		}
	})));
}
function et({ report: e, measuring: t }) {
	let { Button: n, Row: r, Section: i } = E.ui, a = E.stores.useDevelopStore((e) => e.photoId), o = Be(a, E.stores.useCatalogStore((e) => e.photos)), s = E.develop.usePickDragHeld(), [c, l] = T.useState(null), u = E.i18n.useT();
	T.useEffect(() => {
		s || l(null);
	}, [s]), T.useEffect(() => c ? (E.develop.setPickDrag({ onPress: (e, n = null) => {
		l(null), t(() => c === "measure" ? Re(n) : ze(n, j()));
	} }), () => E.develop.setPickDrag(null)) : void 0, [c, t]);
	let d = (e, t, r) => /* @__PURE__ */ T.createElement(n, {
		size: "sm",
		active: c === e,
		"aria-pressed": c === e,
		title: u(r),
		disabled: !a,
		onClick: () => l(c === e ? null : e)
	}, u(t));
	return /* @__PURE__ */ T.createElement(i, { title: u("Series") }, /* @__PURE__ */ T.createElement(r, {
		gap: 6,
		wrap: !0
	}, /* @__PURE__ */ T.createElement(n, {
		size: "sm",
		disabled: o === null,
		onClick: () => e(Ve()),
		title: u("Set Exposure to cancel the compensation the camera was set to")
	}, o === null ? u("Undo camera EC") : u("Undo camera EC ({ev})", { ev: B(o) })), /* @__PURE__ */ T.createElement(r, { gap: 6 }, d("measure", "Measure", "Click a spot on the reference photo to keep its brightness (Esc cancels)"), d("match", "Match", "Click the same subject on this photo to give it the measured brightness (Esc cancels)"))));
}
//#endregion
//#region src/stage.ts
var tt = "\nfloat aeToneStops(float e0, float kc, float ks, float kh, float kw, float kb) {\n  float e = e0 * (1.0 + 0.5 * kc);\n  e += 1.5 * ks * (1.0 - smoothstep(-4.5, 0.0, e));\n  e += 1.5 * kh * smoothstep(-1.0, 2.5, e);\n  e += 2.0 * kw * smoothstep(0.5, 4.0, e);\n  e += (kb < 0.0 ? 6.0 : 2.0) * kb * (1.0 - smoothstep(-5.5, -1.5, e));\n  return e;\n}\n", nt = "\nif (ev != 0.0 || contrast != 0.0 || highlights != 0.0 || shadows != 0.0 || whites != 0.0 || blacks != 0.0 || compression != 0.0) {\n  float aeGain = exp2(clamp(ev, -5.0, 5.0));\n  float aeL = dot(lin, vec3(0.2126, 0.7152, 0.0722));\n  bool aeShaped = contrast != 0.0 || highlights != 0.0 || shadows != 0.0 || whites != 0.0 || blacks != 0.0;\n  if (aeShaped && aeL > 0.0) {\n    float aeStops = log2(aeL * aeGain / 0.18);\n    aeGain = 0.18 * exp2(aeToneStops(aeStops,\n      clamp(contrast, -100.0, 100.0) / 100.0, clamp(shadows, -100.0, 100.0) / 100.0,\n      clamp(highlights, -100.0, 100.0) / 100.0, clamp(whites, -100.0, 100.0) / 100.0,\n      clamp(blacks, -100.0, 100.0) / 100.0)) / aeL;\n  }\n  lin *= aeGain;\n  float aeAmount = clamp(compression, 0.0, 100.0) / 100.0;\n  float aeKnee = clamp(threshold, 50.0, 95.0) / 100.0;\n  float aePeak = max(max(lin.r, lin.g), lin.b);\n  if (aeAmount > 0.0 && aePeak > aeKnee) {\n    float aeRoom = 1.0 - aeKnee;\n    float aeOver = aePeak - aeKnee;\n    lin *= mix(1.0, (aeKnee + aeRoom * aeOver / (aeOver + aeRoom)) / aePeak, aeAmount);\n  }\n}", rt = {
	ev: "Exposure",
	contrast: "Contrast",
	highlights: "Highlights",
	shadows: "Shadows",
	whites: "Whites",
	blacks: "Blacks",
	compression: "Highlight compression",
	threshold: "Compression threshold"
};
function it() {
	return {
		id: d,
		name: "Advanced Exposure",
		phase: "scene-linear",
		priority: 10,
		anchor: "tone",
		glsl: nt.trimStart(),
		helpers: tt,
		uniforms: m.map((e) => ({
			key: e,
			glslType: "float",
			default: s[e],
			range: o[e],
			label: rt[e]
		})),
		dormantWhen: {
			ev: 0,
			contrast: 0,
			highlights: 0,
			shadows: 0,
			whites: 0,
			blacks: 0,
			compression: 0
		},
		presetScope: "global"
	};
}
var $ = {
	black: "Black level",
	midtones: "Midtones"
}, at = "\nif (black != 0.0 || midtones != 0.0) {\n  float aeFloor = clamp(black, -2.0, 5.0) / 100.0;\n  lin = (lin - vec3(aeFloor)) * (1.0 / (1.0 - aeFloor));\n  float aeStops = clamp(midtones, -2.0, 2.0);\n  float aeY = dot(lin, vec3(0.2126, 0.7152, 0.0722));\n  if (aeStops != 0.0 && aeY > 0.0) {\n    float aeGamma = log(0.18 * exp2(aeStops)) / log(0.18);\n    lin *= pow(aeY, aeGamma) / aeY;\n  }\n}";
function ot() {
	return {
		id: f,
		name: "Advanced Exposure black level and midtones",
		phase: "scene-linear",
		priority: 10,
		glsl: at.trimStart(),
		uniforms: [{
			key: "black",
			glslType: "float",
			default: 0,
			range: e.black,
			label: $.black
		}, {
			key: "midtones",
			glslType: "float",
			default: 0,
			range: e.midtones,
			label: $.midtones
		}],
		dormantWhen: {
			black: 0,
			midtones: 0
		},
		mask: { maskable: !0 },
		presetScope: "global"
	};
}
var st = "\nif (mode == 1) c = step(vec3(high), c);\nelse if (mode == 2) c = vec3(1.0 - step(max(max(c.r, c.g), c.b), low));\nelse if (mode == 3) c = vec3(1.0) - step(c, vec3(low));";
function ct() {
	return {
		id: p,
		name: "Advanced Exposure clipping view",
		phase: "output-encode",
		priority: 1e5,
		space: {
			encoding: "perceptual",
			primaries: "rec709"
		},
		glsl: st.trimStart(),
		uniforms: [
			{
				key: "mode",
				glslType: "int",
				default: 0
			},
			{
				key: "high",
				glslType: "float",
				default: 250 / 255
			},
			{
				key: "low",
				glslType: "float",
				default: 5 / 255
			}
		],
		viewOnly: !0,
		presetScope: "per-image"
	};
}
//#endregion
//#region src/index.tsx
var lt = `${u}.panel`, ut = (e) => [...m.filter((t) => h(t) in e).map((e) => rt[e]), ...g.filter((t) => _(t) in e).map((e) => $[e])].join(" · ");
function dt(e) {
	he(e), e.registerProcessingStage(it()), e.registerProcessingStage(ot()), e.registerProcessingStage(ct()), e.registerPanel({
		id: lt,
		title: "Advanced Exposure",
		component: Xe,
		defaultDock: {
			module: "develop",
			direction: "right",
			width: 280
		},
		modules: ["develop"],
		onReset: () => {
			let t = e.stores.useDevelopStore.getState(), n = re(t.paramBag);
			Object.keys(n).length !== 0 && (t.setDynParams(n), t.commitEdit("Advanced Exposure reset", { detail: ut(n) }));
		},
		mask: {
			component: Xe,
			owns: g.map(_)
		}
	}), e.registerSettings(be);
}
//#endregion
export { lt as PANEL_ID, dt as activate };

//# sourceMappingURL=index.js.map