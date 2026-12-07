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
var x = (e) => te(e, g, _), S = () => x(t);
function ne(e) {
	let n = v(e), r = b(e);
	return {
		...y(Object.fromEntries(m.filter((e) => n[e] !== s[e]).map((e) => [e, s[e]]))),
		...x(Object.fromEntries(g.filter((e) => r[e] !== t[e]).map((e) => [e, t[e]])))
	};
}
var re = {
	off: 0,
	highlights: 1,
	shadows: 2
}, ie = 3;
function ae(e, t) {
	return {
		[`${p}.mode`]: e === "shadows" && t.shadowRule === "any" ? ie : re[e],
		[`${p}.high`]: t.high,
		[`${p}.low`]: t.low
	};
}
//#endregion
//#region src/metering.ts
var oe = 2 ** -14, se = .35, C = (e) => e.width < 2 && e.height < 2, ce = (e, t) => a([
	e.data[4 * t],
	e.data[4 * t + 1],
	e.data[4 * t + 2]
]), w = (e, t) => ({
	x: Math.min(e.width - 1, Math.max(0, Math.floor(t.x * e.width))),
	y: Math.min(e.height - 1, Math.max(0, Math.floor(t.y * e.height)))
});
function T(e, t) {
	if (C(e) || t.x < 0 || t.x > 1 || t.y < 0 || t.y > 1) return null;
	let n = w(e, t), r = Math.max(2, .01 * Math.max(e.width, e.height)), i = Math.floor(r), a = 0, o = 0;
	for (let t = Math.max(0, n.y - i); t <= Math.min(e.height - 1, n.y + i); t++) for (let s = Math.max(0, n.x - i); s <= Math.min(e.width - 1, n.x + i); s++) (s - n.x) ** 2 + (t - n.y) ** 2 > r * r || (a += ce(e, t * e.width + s), o++);
	return o > 0 ? a / o : null;
}
function le(e, t) {
	if (C(e)) return null;
	let n = 0, r = 0, i = e.width - 1, a = e.height - 1;
	if (typeof t == "object") {
		let o = w(e, {
			x: Math.min(t.x0, t.x1),
			y: Math.min(t.y0, t.y1)
		}), s = w(e, {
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
				n = Math.exp(-(t * t + r * r) / (2 * se * se));
			}
			o += n, s += n * Math.log2(Math.max(ce(e, c * e.width + a), oe));
		}
	}
	return o > 0 ? 2 ** (s / o) : null;
}
function ue(e, t) {
	return e.sort(), e[Math.min(e.length - 1, Math.max(0, Math.round(t * (e.length - 1))))];
}
function de(e, t) {
	if (C(e)) return null;
	let n = e.width * e.height, r = new Float32Array(n);
	for (let t = 0; t < n; t++) r[t] = Math.max(e.data[4 * t], e.data[4 * t + 1], e.data[4 * t + 2]);
	return ue(r, t);
}
function fe(e, t) {
	if (C(e)) return null;
	let n = e.width * e.height, r = 0;
	for (let i = 0; i < n; i++) (e.data[4 * i] >= t || e.data[4 * i + 1] >= t || e.data[4 * i + 2] >= t) && r++;
	return r / n;
}
function pe(e, t, n = "all") {
	if (C(e)) return null;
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
var E, D;
function me(e) {
	D = e, E = e.react;
}
//#endregion
//#region src/settings.ts
var he = [
	"average",
	"centre",
	"spot",
	"highlights",
	"ettr"
], O = {
	average: "Average",
	centre: "Centre-weighted",
	spot: "Spot weighted",
	highlights: "Highlight priority",
	ettr: "Expose to the right"
}, ge = [
	25,
	50,
	75,
	100
], _e = {
	25: "Slight",
	50: "Medium",
	75: "Strong",
	100: "Full"
}, k = {
	min: -4,
	max: 2,
	step: .1
}, A = {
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
}, j = (e, t, n) => {
	let i = D.settings.get(e, t);
	return typeof i == "number" && Number.isFinite(i) ? r(i, n) : t;
};
function M() {
	let e = D.settings.get(A.mode, "average"), t = D.settings.get(A.intensity, 100), n = D.settings.get(A.match, 0), r = D.settings.get(A.shadowRule, "all"), a = D.settings.get(A.clipFrame, "full");
	return {
		mode: he.find((t) => t === e) ?? "average",
		intensity: ge.find((e) => e === t) ?? 100,
		target: i(j(A.target, 0, k), k),
		match: typeof n == "number" && n > 0 ? n : null,
		high: j(A.highLevel, 250, {
			min: 128,
			max: 255
		}) / 255,
		low: j(A.lowLevel, 5, {
			min: 0,
			max: 127
		}) / 255,
		shadowRule: r === "any" ? "any" : "all",
		clip: j(A.clipShare, .1, {
			min: 0,
			max: 5
		}) / 100,
		clipFrame: a === "small" ? "small" : "full",
		ettr: j(A.ettrPercentile, 99.5, {
			min: 90,
			max: 100
		}) / 100
	};
}
function ve() {
	let [e, t] = E.useState(M);
	return E.useEffect(() => D.settings.onChange(() => t(M())), []), e;
}
var ye = {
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
			key: A.highLevel,
			label: "Highlight warning level",
			hint: "On the 0–255 scale: the clipping view and Auto treat a channel at or above this as clipped. 255 is pure white.",
			type: "number",
			default: 250,
			min: 128,
			max: 255,
			step: 1
		},
		{
			key: A.lowLevel,
			label: "Shadow warning level",
			hint: "On the 0–255 scale: the clipping view and Auto treat channels at or below this as crushed. 0 is pure black.",
			type: "number",
			default: 5,
			min: 0,
			max: 127,
			step: 1
		},
		{
			key: A.shadowRule,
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
			key: A.clipShare,
			label: "Auto clip share (%)",
			hint: "Shift+double-click on Whites, Blacks or Black level lets this share of the photo reach the warning level, counted on the frame Auto clip measurement names.",
			type: "number",
			default: .1,
			min: 0,
			max: 5,
			step: .05
		},
		{
			key: A.clipFrame,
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
			key: A.ettrPercentile,
			label: "Expose to the right percentile (%)",
			hint: "Expose to the right places this percentile of the photo's brightest channel on the highlight warning level.",
			type: "number",
			default: 99.5,
			min: 90,
			max: 100,
			step: .1
		}
	]
}, be = {
	encoding: "linear",
	primaries: "rec709"
}, xe = {
	encoding: "perceptual",
	primaries: "rec709"
}, N = o.ev, Se = {
	tolerance: .01,
	maxSteps: 4,
	range: N
}, P = 8, Ce = 10, we = .995, F = (e) => ({
	kind: "failed",
	reason: e
}), Te = "No photo is open.", Ee = "Couldn't measure the photo: this graphics card has no float render targets.", I = "The photo changed before the measurement finished.", De = ", counted on a small frame while the view is zoomed in", Oe = ", counted on a small frame: the graphics card couldn't hold the full size", L = class extends Error {}, R = () => D.stores.useDevelopStore.getState(), z = (e) => `${e >= 0 ? "+" : "−"}${Math.abs(e).toFixed(2)} EV`, B = (e) => `${e > 0 ? "+" : e < 0 ? "−" : ""}${Math.abs(e)}`, V = (e) => `${e > 0 ? "+" : e < 0 ? "−" : ""}${Math.abs(e).toFixed(2)} %`, H = (e) => `${Number((e * 100).toFixed(2))} %`;
function U() {
	let e = R();
	if (!e.photoId) throw new L(Te);
	return {
		photoId: e.photoId,
		params: e.previewParams ?? e.params,
		bag: e.paramBag,
		exposure: v(e.paramBag)
	};
}
function W(e, t) {
	if (R().photoId !== e.photoId) throw new L(I);
	if (!t) throw new L(Ee);
	return t;
}
var ke = (e, t, n) => ({
	...e.bag,
	...y(t),
	...x(t),
	...n === "scene" ? S() : {}
});
async function G(e, t, n) {
	return W(e, await D.develop.renderPhotoFloatFrame(e.photoId, e.params, {
		point: n === "scene" ? "scene" : "pre-output",
		space: n === "scene" ? be : xe,
		paramBag: ke(e, t, n)
	}));
}
async function Ae(e, t) {
	let n = await D.develop.captureFloatFrame(e.params, {
		point: "pre-output",
		space: xe,
		maxEdge: Infinity,
		paramBag: ke(e, t, "output")
	});
	if (R().photoId !== e.photoId) throw new L(I);
	return n;
}
function je(e, t) {
	let n = 1 / t.width + 1 / t.height;
	return Math.abs(e.width / e.height / (t.width / t.height) - 1) <= n;
}
function K(e, t) {
	let n = t.clipFrame === "small" ? "small" : null, r = "";
	return {
		async output(t) {
			if (n === "small") return G(e, t, "output");
			let i = await Ae(e, t);
			if (n === "full") return W(e, i);
			let a = await G(e, t, "output");
			return i && je(i, a) ? (n = "full", i) : (n = "small", r = i ? De : Oe, a);
		},
		note: () => r
	};
}
async function q(e, t) {
	return W(e, await D.develop.captureFloatFrame(e.params, {
		point: "scene",
		space: be,
		paramBag: {
			...y(t),
			...S()
		}
	}));
}
var J = (e) => {
	if (e === null) throw new L(Ee);
	return e;
};
async function Y(e) {
	try {
		return await e();
	} catch (e) {
		return e instanceof L ? F(e.message) : (console.warn("[advanced-exposure] measurement failed:", e), F("The measurement failed; see the console."));
	}
}
function X(e, t, n) {
	if (R().photoId !== e.photoId) throw new L(I);
	let r = R().paramBag, i = {
		...y(v(r)),
		...x(b(r))
	};
	Object.entries(t).every(([e, t]) => i[e] === t) || (R().setDynParams(t), R().commitEdit(`Advanced Exposure ${n}`));
}
var Z = (e) => Number((Math.round(e * 100) / 100).toFixed(2));
function Me(e, t, n, i) {
	let a = e.exposure.ev, o = r(Z(a + n.intensity / 100 * (t - a)), N);
	return X(e, y({ ev: o }), i), {
		kind: "done",
		status: `Exposure ${z(o)}`
	};
}
function Ne(e, t) {
	return Y(async () => {
		let r = U(), i = r.exposure.ev, a = `auto (${O[e.mode]})`;
		if (e.mode === "highlights" || e.mode === "ettr") {
			let t = e.mode === "highlights" ? we : e.ettr, n = async (e) => J(de(await G(r, { ev: e }, "output"), t));
			if (e.mode === "highlights" && await n(i) <= e.high) return F("No highlights reach the warning level.");
			let o = Math.max(N.min, i - 5), s = e.mode === "highlights" ? i : Math.min(N.max, i + 5), c = e.mode === "highlights" ? 7 : P;
			return Me(r, (await l(n, {
				lo: o,
				hi: s,
				limit: e.high,
				steps: c
			})).value, e, a);
		}
		let o = e.mode, { ev: s } = await c(async (e) => {
			if (o !== "spot") return J(le(await G(r, { ev: e }, "scene"), o));
			if (!t) throw new L("Drag a rectangle on the image, or click a spot, to meter.");
			let n = await q(r, { ev: e });
			return J("x0" in t ? le(n, t) : T(n, t));
		}, i, n * 2 ** e.target, Se);
		return Me(r, s, e, a);
	});
}
function Pe(e) {
	return Y(async () => {
		let t = U(), n = K(t, e), r = async (t) => J(fe(await n.output({ whites: t }), e.high)), { min: i, max: a } = o.whites, s = await l(r, {
			lo: i,
			hi: a,
			limit: e.clip,
			steps: P,
			whole: !0
		});
		if (!s.inRange && s.value === i) return F(`Whites can't hold the highlights to ${H(e.clip)} at the warning level: at ${B(i)}, ${H(s.reading)} of the photo reaches it${n.note()}.`);
		if (!s.inRange) return F(`Whites can't bring ${H(e.clip)} of the photo up to the highlight warning level: at ${B(a)}, ${H(s.reading)} reaches it${n.note()}.`);
		let c = s.value;
		return X(t, y({ whites: c }), "auto whites"), {
			kind: "done",
			status: `Whites ${B(c)}${n.note()}`
		};
	});
}
function Fe(e) {
	return Y(async () => {
		let t = U(), n = K(t, e), r = async (t) => J(pe(await n.output({ blacks: t }), e.low, e.shadowRule)), { min: i, max: a } = o.blacks, s = await l(r, {
			lo: i,
			hi: a,
			limit: e.clip,
			steps: P,
			falling: !0,
			whole: !0
		});
		if (!s.inRange && s.value === i) return F(`Blacks can't take ${H(e.clip)} of the photo down to the shadow warning level: at ${B(i)}, ${H(s.reading)} reaches it${n.note()}.`);
		if (!s.inRange) return F(`Blacks can't lift the shadows clear of the warning level: at ${B(a)}, ${H(s.reading)} of the photo reaches it${n.note()}.`);
		let c = s.value;
		return X(t, y({ blacks: c }), "auto blacks"), {
			kind: "done",
			status: `Blacks ${B(c)}${n.note()}`
		};
	});
}
function Ie(t) {
	return Y(async () => {
		let n = U(), r = K(n, t), i = async (e) => J(pe(await r.output({ black: e / 100 }), t.low, t.shadowRule)), { min: a, max: o } = e.black, s = await l(i, {
			lo: a * 100,
			hi: o * 100,
			limit: t.clip,
			steps: Ce,
			whole: !0
		});
		if (!s.inRange && s.value === a * 100) return F(`Black level can't lift the shadows clear of the warning level: at ${V(a)}, ${H(s.reading)} of the photo reaches it${r.note()}.`);
		if (!s.inRange) return F(`Black level can't take ${H(t.clip)} of the photo down to the shadow warning level: at ${V(o)}, ${H(s.reading)} reaches it${r.note()}.`);
		let c = Z(s.value / 100);
		return X(n, x({ black: c }), "auto black level"), {
			kind: "done",
			status: `Black level ${V(c)}${r.note()}`
		};
	});
}
function Le(e) {
	if (!e) throw new L("The view has no image to measure yet.");
	if (e.x < 0 || e.x > 1 || e.y < 0 || e.y > 1) throw new L("The press was off the image.");
	return e;
}
function Re(e) {
	return Y(async () => {
		let t = U(), r = Le(e), i = J(T(await q(t, {}), r));
		if (!(i > 0)) throw new L("The spot is black: there is nothing to match.");
		return D.settings.set(A.match, i), {
			kind: "done",
			status: `Measured ${z(Math.log2(i / n))} from middle grey`
		};
	});
}
function ze(e, t) {
	return Y(async () => {
		if (t.match === null) throw new L("Measure a spot on a reference photo first.");
		let n = U(), r = Le(e), { ev: i } = await c(async (e) => J(T(await q(n, { ev: e }), r)), n.exposure.ev, t.match, Se), a = Z(i);
		return X(n, y({ ev: a }), "match"), {
			kind: "done",
			status: `Exposure ${z(a)}`
		};
	});
}
function Be(e, t = D.stores.useCatalogStore.getState().photos) {
	if (!e) return null;
	let n = t.find((t) => t.id === e)?.exif.exposureCompensation;
	return typeof n == "number" && Number.isFinite(n) && n !== 0 ? n : null;
}
function Ve() {
	let e = R();
	if (!e.photoId) return F(Te);
	let t = Be(e.photoId);
	if (t === null) return F("The camera recorded no exposure compensation.");
	let n = r(Z(-t), N);
	return e.setDynParams(y({ ev: n })), e.commitEdit("Advanced Exposure undo camera compensation"), {
		kind: "done",
		status: `Exposure ${z(n)}`
	};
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
}, qe = (e) => void D.ui.notify(Ke(e));
function Q(e) {
	let t = D.ui.notify({
		message: "Measuring…",
		progress: 0
	});
	e().then((e) => t.update({
		...Ke(e),
		progress: null
	}));
}
function Je(e) {
	let t = E.useRef(!1);
	return E.useEffect(() => () => {
		t.current && D.develop.setViewValues(null);
	}, []), (n) => n && ((r) => {
		t.current = r, D.develop.setViewValues(r ? ae(n, e) : null);
	});
}
function Ye(e) {
	let t = E.useRef(/* @__PURE__ */ new Map());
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
	let { Stack: e } = D.ui, t = D.develop.useParamScope();
	return /* @__PURE__ */ E.createElement(e, {
		gap: 0,
		style: t.maskId === null ? { padding: 12 } : void 0
	}, t.maskId === null ? /* @__PURE__ */ E.createElement(Qe, { scope: t }) : /* @__PURE__ */ E.createElement(Ze, { scope: t }));
}
function Ze({ scope: n, preview: r, onAutoBlack: a }) {
	let { Slider: o } = D.components, { Stack: s } = D.ui, c = b(n.getParams()), l = Ye(n);
	return /* @__PURE__ */ E.createElement(s, { gap: 2 }, We.map(({ key: n, label: s }) => /* @__PURE__ */ E.createElement(o, {
		key: n,
		label: s,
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
	let { AutoButton: t, Slider: n } = D.components, { Section: r, Stack: a } = D.ui, c = ve(), l = D.stores.useDevelopStore((e) => e.photoId !== null), u = v(e.getParams()), d = Je(c), f = Ye(e), p = () => {
		let e = M();
		if (e.mode === "spot") {
			let e = D.ui.notify("Drag a rectangle on the image, or click a spot. Esc cancels.");
			D.develop.setAreaPick({
				onPick: (t) => {
					e.close(), Q(() => Ne(M(), t));
				},
				onCancel: () => e.close()
			});
		} else Q(() => Ne(e));
	}, m = {
		ev: p,
		whites: () => Q(() => Pe(M())),
		blacks: () => Q(() => Fe(M()))
	}, g = (e, t, r = t.toLowerCase(), a) => /* @__PURE__ */ E.createElement(n, {
		key: e,
		icon: a,
		label: t,
		value: i(u[e], o[e]),
		min: o[e].min,
		max: o[e].max,
		step: o[e].step,
		defaultValue: s[e],
		onChange: (t) => f.change(h(e), t, s[e]),
		onCommit: () => f.commit(h(e), `Advanced Exposure ${r}`),
		onModifierPreview: d(Ge[e]),
		onAuto: m[e]
	});
	return /* @__PURE__ */ E.createElement(E.Fragment, null, /* @__PURE__ */ E.createElement(t, {
		title: `Auto exposure (${O[c.mode]})`,
		disabled: !l,
		onClick: p
	}), /* @__PURE__ */ E.createElement(a, { gap: 4 }, /* @__PURE__ */ E.createElement(a, { gap: 2 }, He.map(({ key: e, label: t }) => g(e, t, t.toLowerCase(), `core.${e === "ev" ? "exposure" : e}`))), /* @__PURE__ */ E.createElement(r, { title: "Highlight compression" }, /* @__PURE__ */ E.createElement(a, { gap: 2 }, Ue.map(({ key: e, label: t, commit: n }) => g(e, t, n)))), /* @__PURE__ */ E.createElement(r, { title: "Black level and midtones" }, /* @__PURE__ */ E.createElement(Ze, {
		scope: e,
		preview: d,
		onAutoBlack: () => Q(() => Ie(M()))
	})), /* @__PURE__ */ E.createElement($e, { prefs: c }), /* @__PURE__ */ E.createElement(et, {
		report: qe,
		measuring: Q
	})));
}
function $e({ prefs: e }) {
	let { Slider: t } = D.components, { Section: n, Select: r, SegmentedControl: a, Stack: o } = D.ui, [s, c] = E.useState(null), l = E.useRef(null);
	return /* @__PURE__ */ E.createElement(n, { title: "Metering" }, /* @__PURE__ */ E.createElement(o, { gap: 6 }, /* @__PURE__ */ E.createElement(r, {
		ariaLabel: "Meter mode",
		value: e.mode,
		options: he.map((e) => ({
			value: e,
			label: O[e]
		})),
		onChange: (e) => D.settings.set(A.mode, e)
	}), /* @__PURE__ */ E.createElement(a, {
		size: "sm",
		value: String(e.intensity),
		options: ge.map((e) => ({
			value: String(e),
			label: _e[e],
			title: `${e} % of the metered change`
		})),
		onChange: (e) => D.settings.set(A.intensity, Number(e))
	}), /* @__PURE__ */ E.createElement(t, {
		label: "Target",
		value: i(s ?? e.target, k),
		min: k.min,
		max: k.max,
		step: k.step,
		defaultValue: 0,
		onChange: (e) => {
			l.current = i(e, k), c(l.current);
		},
		onCommit: () => {
			l.current !== null && D.settings.set(A.target, l.current), l.current = null, c(null);
		}
	})));
}
function et({ report: e, measuring: t }) {
	let { Button: n, Row: r, Section: i } = D.ui, a = D.stores.useDevelopStore((e) => e.photoId), o = Be(a, D.stores.useCatalogStore((e) => e.photos)), s = D.develop.usePickDragHeld(), [c, l] = E.useState(null);
	E.useEffect(() => {
		s || l(null);
	}, [s]), E.useEffect(() => c ? (D.develop.setPickDrag({ onPress: (e, n = null) => {
		l(null), t(() => c === "measure" ? Re(n) : ze(n, M()));
	} }), () => D.develop.setPickDrag(null)) : void 0, [c, t]);
	let u = (e, t, r) => /* @__PURE__ */ E.createElement(n, {
		size: "sm",
		active: c === e,
		"aria-pressed": c === e,
		title: `${r} (Esc cancels)`,
		disabled: !a,
		onClick: () => l(c === e ? null : e)
	}, t);
	return /* @__PURE__ */ E.createElement(i, { title: "Series" }, /* @__PURE__ */ E.createElement(r, {
		gap: 6,
		wrap: !0
	}, /* @__PURE__ */ E.createElement(n, {
		size: "sm",
		disabled: o === null,
		onClick: () => e(Ve()),
		title: "Set Exposure to cancel the compensation the camera was set to"
	}, o === null ? "Undo camera EC" : `Undo camera EC (${z(o)})`), /* @__PURE__ */ E.createElement(r, { gap: 6 }, u("measure", "Measure", "Click a spot on the reference photo to keep its brightness"), u("match", "Match", "Click the same subject on this photo to give it the measured brightness"))));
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
	me(e), e.registerProcessingStage(it()), e.registerProcessingStage(ot()), e.registerProcessingStage(ct()), e.registerPanel({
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
			let t = e.stores.useDevelopStore.getState(), n = ne(t.paramBag);
			Object.keys(n).length !== 0 && (t.setDynParams(n), t.commitEdit("Advanced Exposure reset", { detail: ut(n) }));
		},
		mask: {
			component: Xe,
			owns: g.map(_)
		}
	}), e.registerSettings(ye);
}
//#endregion
export { lt as PANEL_ID, dt as activate };

//# sourceMappingURL=index.js.map