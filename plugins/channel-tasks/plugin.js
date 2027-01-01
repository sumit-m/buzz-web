// Built from github.com/sumit-m/buzz-tasks at 459b7f8 by update.sh: change it there.
// biome-ignore-all lint: built
// biome-ignore-all format: built
const load = (React) => {
const ReactDOM = {
  unstable_batchedUpdates: (run, value) => run(value),
  createPortal: (children) => children,
};
var plugin = (function(exports, react, react_dom) {

Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
// \0rolldown/runtime.js
	var __create = Object.create;
	var __defProp = Object.defineProperty;
	var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
	var __getOwnPropNames = Object.getOwnPropertyNames;
	var __getProtoOf = Object.getPrototypeOf;
	var __hasOwnProp = Object.prototype.hasOwnProperty;
	var __copyProps = (to, from, except, desc) => {
		if (from && typeof from === "object" || typeof from === "function") {
			for (let key of __getOwnPropNames(from)) {
				if (!__hasOwnProp.call(to, key) && key !== except) {
					desc = __getOwnPropDesc(from, key);
					__defProp(to, key, {
						get: desc && desc.get && !desc.configurable ? desc.get : () => from[key],
						enumerable: !desc || desc.enumerable
					});
				}
			}
		}
		return to;
	};
	var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(isNodeMode || !mod || !mod.__esModule || !__hasOwnProp.call(mod, "default") ? __defProp(target, "default", {
		value: mod,
		enumerable: true
	}) : target, mod));

let react$1 = __toESM(react, 1);
react = __toESM(react);

// ../node_modules/.pnpm/@noble+hashes@2.0.1/node_modules/@noble/hashes/utils.js
/*! noble-hashes - MIT License (c) 2022 Paul Miller (paulmillr.com) */
	function isBytes(a) {
		return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array";
	}
	function abytes(value, length, title = "") {
		const bytes = isBytes(value);
		const len = value?.length;
		const needsLen = length !== void 0;
		if (!bytes || needsLen && len !== length) {
			const prefix = title && `"${title}" `;
			const ofLen = needsLen ? ` of length ${length}` : "";
			const got = bytes ? `length=${len}` : `type=${typeof value}`;
			throw new Error(prefix + "expected Uint8Array" + ofLen + ", got " + got);
		}
		return value;
	}
	function aexists(instance, checkFinished = true) {
		if (instance.destroyed) throw new Error("Hash instance has been destroyed");
		if (checkFinished && instance.finished) throw new Error("Hash#digest() has already been called");
	}
	function aoutput(out, instance) {
		abytes(out, void 0, "digestInto() output");
		const min = instance.outputLen;
		if (out.length < min) throw new Error("\"digestInto() output\" expected to be of length >=" + min);
	}
	function clean(...arrays) {
		for (let i = 0; i < arrays.length; i++) arrays[i].fill(0);
	}
	function createView(arr) {
		return new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
	}
	function rotr(word, shift) {
		return word << 32 - shift | word >>> shift;
	}
	const hasHexBuiltin = /* @__PURE__ */ (() => typeof Uint8Array.from([]).toHex === "function" && typeof Uint8Array.fromHex === "function")();
	const hexes = /* @__PURE__ */ Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));
	function bytesToHex(bytes) {
		abytes(bytes);
		if (hasHexBuiltin) return bytes.toHex();
		let hex = "";
		for (let i = 0; i < bytes.length; i++) hex += hexes[bytes[i]];
		return hex;
	}
	function utf8ToBytes(str) {
		if (typeof str !== "string") throw new Error("string expected");
		return new Uint8Array(new TextEncoder().encode(str));
	}
	function createHasher(hashCons, info = {}) {
		const hashC = (msg, opts) => hashCons(opts).update(msg).digest();
		const tmp = hashCons(void 0);
		hashC.outputLen = tmp.outputLen;
		hashC.blockLen = tmp.blockLen;
		hashC.create = (opts) => hashCons(opts);
		Object.assign(hashC, info);
		return Object.freeze(hashC);
	}
	const oidNist = (suffix) => ({ oid: Uint8Array.from([
		6,
		9,
		96,
		134,
		72,
		1,
		101,
		3,
		4,
		2,
		suffix
	]) });

// ../node_modules/.pnpm/@noble+hashes@2.0.1/node_modules/@noble/hashes/_md.js
	function Chi(a, b, c) {
		return a & b ^ ~a & c;
	}
	function Maj(a, b, c) {
		return a & b ^ a & c ^ b & c;
	}
	var HashMD = class {
		blockLen;
		outputLen;
		padOffset;
		isLE;
		buffer;
		view;
		finished = false;
		length = 0;
		pos = 0;
		destroyed = false;
		constructor(blockLen, outputLen, padOffset, isLE) {
			this.blockLen = blockLen;
			this.outputLen = outputLen;
			this.padOffset = padOffset;
			this.isLE = isLE;
			this.buffer = new Uint8Array(blockLen);
			this.view = createView(this.buffer);
		}
		update(data) {
			aexists(this);
			abytes(data);
			const { view, buffer, blockLen } = this;
			const len = data.length;
			for (let pos = 0; pos < len;) {
				const take = Math.min(blockLen - this.pos, len - pos);
				if (take === blockLen) {
					const dataView = createView(data);
					for (; blockLen <= len - pos; pos += blockLen) this.process(dataView, pos);
					continue;
				}
				buffer.set(data.subarray(pos, pos + take), this.pos);
				this.pos += take;
				pos += take;
				if (this.pos === blockLen) {
					this.process(view, 0);
					this.pos = 0;
				}
			}
			this.length += data.length;
			this.roundClean();
			return this;
		}
		digestInto(out) {
			aexists(this);
			aoutput(out, this);
			this.finished = true;
			const { buffer, view, blockLen, isLE } = this;
			let { pos } = this;
			buffer[pos++] = 128;
			clean(this.buffer.subarray(pos));
			if (this.padOffset > blockLen - pos) {
				this.process(view, 0);
				pos = 0;
			}
			for (let i = pos; i < blockLen; i++) buffer[i] = 0;
			view.setBigUint64(blockLen - 8, BigInt(this.length * 8), isLE);
			this.process(view, 0);
			const oview = createView(out);
			const len = this.outputLen;
			if (len % 4) throw new Error("_sha2: outputLen must be aligned to 32bit");
			const outLen = len / 4;
			const state = this.get();
			if (outLen > state.length) throw new Error("_sha2: outputLen bigger than state");
			for (let i = 0; i < outLen; i++) oview.setUint32(4 * i, state[i], isLE);
		}
		digest() {
			const { buffer, outputLen } = this;
			this.digestInto(buffer);
			const res = buffer.slice(0, outputLen);
			this.destroy();
			return res;
		}
		_cloneInto(to) {
			to ||= new this.constructor();
			to.set(...this.get());
			const { blockLen, buffer, length, finished, destroyed, pos } = this;
			to.destroyed = destroyed;
			to.finished = finished;
			to.length = length;
			to.pos = pos;
			if (length % blockLen) to.buffer.set(buffer);
			return to;
		}
		clone() {
			return this._cloneInto();
		}
	};
	const SHA256_IV = /* @__PURE__ */ Uint32Array.from([
		0x6a09e667,
		0xbb67ae85,
		0x3c6ef372,
		0xa54ff53a,
		0x510e527f,
		0x9b05688c,
		528734635,
		0x5be0cd19
	]);

// ../node_modules/.pnpm/@noble+hashes@2.0.1/node_modules/@noble/hashes/sha2.js
	const SHA256_K = /* @__PURE__ */ Uint32Array.from([
		0x428a2f98,
		0x71374491,
		0xb5c0fbcf,
		0xe9b5dba5,
		961987163,
		0x59f111f1,
		0x923f82a4,
		0xab1c5ed5,
		0xd807aa98,
		310598401,
		607225278,
		0x550c7dc3,
		0x72be5d74,
		0x80deb1fe,
		0x9bdc06a7,
		0xc19bf174,
		0xe49b69c1,
		0xefbe4786,
		0xfc19dc6,
		604807628,
		770255983,
		0x4a7484aa,
		0x5cb0a9dc,
		0x76f988da,
		0x983e5152,
		0xa831c66d,
		0xb00327c8,
		0xbf597fc7,
		0xc6e00bf3,
		0xd5a79147,
		0x6ca6351,
		338241895,
		666307205,
		773529912,
		0x4d2c6dfc,
		0x53380d13,
		0x650a7354,
		0x766a0abb,
		0x81c2c92e,
		0x92722c85,
		0xa2bfe8a1,
		0xa81a664b,
		0xc24b8b70,
		0xc76c51a3,
		0xd192e819,
		0xd6990624,
		0xf40e3585,
		275423344,
		430227734,
		506948616,
		659060556,
		883997877,
		958139571,
		0x4ed8aa4a,
		0x5b9cca4f,
		0x682e6ff3,
		0x748f82ee,
		0x78a5636f,
		0x84c87814,
		0x8cc70208,
		0x90befffa,
		0xa4506ceb,
		0xbef9a3f7,
		0xc67178f2
	]);
	const SHA256_W = /* @__PURE__ */ new Uint32Array(64);
	var SHA2_32B = class extends HashMD {
		constructor(outputLen) {
			super(64, outputLen, 8, false);
		}
		get() {
			const { A, B, C, D, E, F, G, H } = this;
			return [
				A,
				B,
				C,
				D,
				E,
				F,
				G,
				H
			];
		}
		set(A, B, C, D, E, F, G, H) {
			this.A = A | 0;
			this.B = B | 0;
			this.C = C | 0;
			this.D = D | 0;
			this.E = E | 0;
			this.F = F | 0;
			this.G = G | 0;
			this.H = H | 0;
		}
		process(view, offset) {
			for (let i = 0; i < 16; i++, offset += 4) SHA256_W[i] = view.getUint32(offset, false);
			for (let i = 16; i < 64; i++) {
				const W15 = SHA256_W[i - 15];
				const W2 = SHA256_W[i - 2];
				const s0 = rotr(W15, 7) ^ rotr(W15, 18) ^ W15 >>> 3;
				const s1 = rotr(W2, 17) ^ rotr(W2, 19) ^ W2 >>> 10;
				SHA256_W[i] = s1 + SHA256_W[i - 7] + s0 + SHA256_W[i - 16] | 0;
			}
			let { A, B, C, D, E, F, G, H } = this;
			for (let i = 0; i < 64; i++) {
				const sigma1 = rotr(E, 6) ^ rotr(E, 11) ^ rotr(E, 25);
				const T1 = H + sigma1 + Chi(E, F, G) + SHA256_K[i] + SHA256_W[i] | 0;
				const T2 = (rotr(A, 2) ^ rotr(A, 13) ^ rotr(A, 22)) + Maj(A, B, C) | 0;
				H = G;
				G = F;
				F = E;
				E = D + T1 | 0;
				D = C;
				C = B;
				B = A;
				A = T1 + T2 | 0;
			}
			A = A + this.A | 0;
			B = B + this.B | 0;
			C = C + this.C | 0;
			D = D + this.D | 0;
			E = E + this.E | 0;
			F = F + this.F | 0;
			G = G + this.G | 0;
			H = H + this.H | 0;
			this.set(A, B, C, D, E, F, G, H);
		}
		roundClean() {
			clean(SHA256_W);
		}
		destroy() {
			this.set(0, 0, 0, 0, 0, 0, 0, 0);
			clean(this.buffer);
		}
	};
	var _SHA256 = class extends SHA2_32B {
		A = SHA256_IV[0] | 0;
		B = SHA256_IV[1] | 0;
		C = SHA256_IV[2] | 0;
		D = SHA256_IV[3] | 0;
		E = SHA256_IV[4] | 0;
		F = SHA256_IV[5] | 0;
		G = SHA256_IV[6] | 0;
		H = SHA256_IV[7] | 0;
		constructor() {
			super(32);
		}
	};
	const sha256 = /* @__PURE__ */ createHasher(() => new _SHA256(), /* @__PURE__ */ oidNist(1));

// src/record.ts
	const RECORD_KIND = 45010;
	const tag = (event, name) => event.tags.find((entry) => entry[0] === name)?.[1];
	const recordOf = (event) => tag(event, "d") ?? "";
	const isDeletion = (event) => tag(event, "op") === "delete";
	const ENVELOPE = /* @__PURE__ */ new Set([
		"ar",
		"d",
		"h",
		"type",
		"title",
		"op",
		"prev",
		"root"
	]);
	const NOT_KEPT = /* @__PURE__ */ new Set(["auth", "preview"]);
	function revision(at, head, next, owned = /* @__PURE__ */ new Set()) {
		const kept = (head?.tags ?? []).filter(([name = ""]) => !ENVELOPE.has(name) && !NOT_KEPT.has(name) && !owned.has(name));
		return {
			kind: RECORD_KIND,
			content: next.content,
			tags: [
				...envelope(at, !head ? "create" : isDeletion(head) ? "restore" : "update"),
				["title", next.title],
				...head ? [["prev", head.id]] : [],
				...next.root ? [["root", next.root]] : [],
				...next.tags,
				...kept.map((entry) => [...entry])
			]
		};
	}
	function deletion(head) {
		const root = tag(head, "root");
		return {
			kind: RECORD_KIND,
			content: "",
			tags: [
				...envelope({
					channel: tag(head, "h") ?? "",
					type: tag(head, "type") ?? "",
					id: recordOf(head)
				}, "delete"),
				["prev", head.id],
				...root ? [["root", root]] : []
			]
		};
	}
	const envelope = ({ channel, type, id }, op) => [
		["ar", "1"],
		["d", id],
		["h", channel],
		["type", type],
		["op", op]
	];
	function derivedId(channel, type, key) {
		const hash = bytesToHex(sha256(utf8ToBytes(`nip-ar-artifact\0${channel}\0${type}\0${key}`)));
		const variant = (Number.parseInt(hash.slice(16, 18), 16) & 63 | 128).toString(16).padStart(2, "0");
		return [
			hash.slice(0, 8),
			hash.slice(8, 12),
			`8${hash.slice(13, 16)}`,
			`${variant}${hash.slice(18, 20)}`,
			hash.slice(20, 32)
		].join("-");
	}
	const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
	function contentOf(event) {
		try {
			const value = JSON.parse(event.content);
			return isObject(value) ? value : void 0;
		} catch {
			return;
		}
	}
	function inOrder(revisions) {
		const after = new Map(revisions.map((event) => [tag(event, "prev"), event]));
		const known = new Set(revisions.map(({ id }) => id));
		let next = revisions.find((event) => {
			const previous = tag(event, "prev");
			return previous === void 0 || !known.has(previous);
		});
		const ordered = [];
		while (next && ordered.length < revisions.length) {
			ordered.push(next);
			next = after.get(next.id);
		}
		return ordered;
	}
	function restoration(deleted, last) {
		return revision({
			channel: tag(last, "h") ?? "",
			type: tag(last, "type") ?? "",
			id: recordOf(last)
		}, deleted, {
			title: tag(last, "title") ?? "",
			root: tag(last, "root"),
			content: last.content,
			tags: last.tags.filter(([name = ""]) => !ENVELOPE.has(name) && !NOT_KEPT.has(name)).map((entry) => [...entry])
		});
	}

// src/roles.ts
	const ACTIONS = [
		"addTasks",
		"editTasks",
		"deleteTasks",
		"editLabels",
		"deleteLabels",
		"changeLanes"
	];
	const DEFAULT_PERMISSIONS = {
		addTasks: "everyone",
		editTasks: "everyone",
		deleteTasks: "admins",
		editLabels: "admins",
		deleteLabels: "admins",
		changeLanes: "admins"
	};
	const isAdmin = (role) => role === "owner" || role === "admin";
	const rolesHidden = (role) => !role || role === "guest";
	function may(role, action, permissions) {
		if (isAdmin(role)) return true;
		if (role !== "member" && role !== "bot") return false;
		return action !== "changePermissions" && permissions[action] === "everyone";
	}
	const rosterOf = (event) => new Map(event?.tags.flatMap(([name, pubkey, , role]) => name === "p" && pubkey ? [[pubkey, role || "member"]] : []));
	const PUT_MEMBER = 9e3;
	const REMOVED = 9001;
	const JOINED = 9021;
	const LEFT = 9022;
	const CREATED = 9007;
	const MEMBER_CHANGES = [PUT_MEMBER, REMOVED];
	const OWN_CHANGES = [JOINED, LEFT];
	function roleAt(changes, pubkey, time) {
		let role;
		for (const event of [...changes].sort((a, b) => a.created_at - b.created_at)) {
			if (event.created_at > time) break;
			if (event.pubkey === pubkey && event.kind === 9007) role = "owner";
			else if (event.pubkey === pubkey && event.kind === LEFT) role = void 0;
			else if (event.pubkey === pubkey && event.kind === JOINED) role ??= "member";
			else if (!MEMBER_CHANGES.includes(event.kind)) continue;
			else if (tag(event, "p") === pubkey) role = event.kind === PUT_MEMBER ? tag(event, "role") ?? "member" : void 0;
		}
		return role;
	}

// src/settings.ts
	const LANE_TYPES = [
		"backlog",
		"todo",
		"doing",
		"done",
		"canceled"
	];
	const STATUS_OF = {
		backlog: "open",
		todo: "open",
		doing: "active",
		done: "done",
		canceled: "canceled"
	};
	const DEFAULT_LANES = {
		lanes: [
			{
				id: "backlog",
				name: "Backlog",
				type: "backlog"
			},
			{
				id: "todo",
				name: "To do",
				type: "todo"
			},
			{
				id: "doing",
				name: "In progress",
				type: "doing"
			},
			{
				id: "review",
				name: "Review",
				type: "doing"
			},
			{
				id: "done",
				name: "Done",
				type: "done"
			},
			{
				id: "canceled",
				name: "Canceled",
				type: "canceled"
			}
		],
		moved: {}
	};
	const isUnfinished = ({ type }) => type !== "done" && type !== "canceled";
	const hasWhatItNeeds = (lanes) => lanes.some(({ type }) => type === "done") && lanes.some(isUnfinished);
	function lanesOf(event) {
		const content = contentOf(event);
		if (!Array.isArray(content?.lanes)) return void 0;
		const seen = /* @__PURE__ */ new Set();
		const lanes = content.lanes.flatMap((lane) => {
			if (!isObject(lane)) return [];
			const { id, name, type } = lane;
			if (typeof id !== "string" || typeof name !== "string" || seen.has(id)) return [];
			if (!LANE_TYPES.includes(type)) return [];
			seen.add(id);
			return [{
				id,
				name,
				type
			}];
		});
		if (!hasWhatItNeeds(lanes)) return void 0;
		const moved = isObject(content.moved) ? content.moved : {};
		return {
			lanes,
			moved: Object.fromEntries(Object.entries(moved).filter((entry) => typeof entry[1] === "string"))
		};
	}
	function laneFor({ lanes, moved }, task) {
		const visited = /* @__PURE__ */ new Set();
		for (let id = task.lane; id && !visited.has(id); id = moved[id]) {
			visited.add(id);
			const lane = lanes.find((other) => other.id === id);
			if (lane) return lane;
		}
		const fitting = task.status === "open" ? ["todo", "backlog"] : task.status === "active" ? ["doing"] : [task.status, "done"];
		for (const type of fitting) {
			const lane = lanes.find((other) => other.type === type);
			if (lane) return lane;
		}
		return lanes.find(isUnfinished) ?? lanes[0];
	}
	const place = (lanes, lane, before) => {
		const rest = lanes.filter(({ id }) => id !== lane.id);
		const at = rest.findIndex(({ id }) => id === before);
		return rest.toSpliced(at === -1 ? rest.length : at, 0, lane);
	};
	function changeLanes(current, change) {
		const lane = (id) => {
			const found = current.lanes.find((other) => other.id === id);
			if (!found) throw new Error("This lane was deleted.");
			return found;
		};
		const having = (lanes, moved = current.moved) => {
			if (!hasWhatItNeeds(lanes)) throw new Error("Keep at least one lane for finished tasks and one for open tasks.");
			return {
				lanes,
				moved
			};
		};
		if ("add" in change) return having(place(current.lanes, change.add, change.before));
		if ("move" in change) return having(place(current.lanes, lane(change.move), change.before));
		if ("remove" in change) {
			const { remove, tasksTo } = change;
			if (lane(remove) === lane(tasksTo)) throw new Error("Choose another lane for its tasks.");
			return having(current.lanes.filter(({ id }) => id !== remove), {
				...current.moved,
				[remove]: tasksTo
			});
		}
		const changed = "rename" in change ? {
			...lane(change.rename),
			name: named$1(change.name)
		} : {
			...lane(change.retype),
			type: change.type
		};
		return having(current.lanes.map((other) => other.id === changed.id ? changed : other));
	}
	function permissionsOf(event) {
		const content = contentOf(event);
		if (!content) return void 0;
		const audience = (action) => {
			const value = content[action];
			return value === "everyone" || value === "admins" ? value : DEFAULT_PERMISSIONS[action];
		};
		return Object.fromEntries(ACTIONS.map((action) => [action, audience(action)]));
	}
	const COLORS = [
		"blue",
		"green",
		"yellow",
		"red",
		"teal",
		"purple",
		"orange",
		"pink",
		"indigo",
		"gray"
	];
	function nameOf(event) {
		const name = contentOf(event)?.name;
		return typeof name === "string" && name.trim() ? name : void 0;
	}
	function moduleOf(event) {
		const name = nameOf(event);
		const { archived, description } = contentOf(event) ?? {};
		return name ? {
			id: recordOf(event),
			name,
			description: typeof description === "string" ? description : "",
			archived: archived === true
		} : void 0;
	}
	function labelOf(event) {
		const name = nameOf(event);
		const color = contentOf(event)?.color;
		return name ? {
			id: recordOf(event),
			name,
			color: COLORS.includes(color) ? color : "gray"
		} : void 0;
	}
	function nextColor(labels) {
		const uses = (color) => labels.filter((label) => label.color === color).length;
		return COLORS.reduce((best, color) => uses(color) < uses(best) ? color : best);
	}
	function named$1(text) {
		const name = text.replace(/\s+/g, " ").trim();
		if (!name) throw new Error("Enter a name.");
		if (new TextEncoder().encode(name).length > 512) throw new Error("This name is too long.");
		return name;
	}
	const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
	const withFields = (content, fields) => JSON.stringify({
		version: 1,
		...content,
		...fields
	});

// src/relations.ts
	const RELATIONS = [
		"blocks",
		"blockedBy",
		"relates"
	];
	const FROM_THE_OTHER = {
		blocks: "blockedBy",
		blockedBy: "blocks",
		relates: "relates"
	};
	const GITHUB = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/(pull|issues)\/(\d+)\/?$/i;
	const LINEAR = /^https:\/\/linear\.app\/[^/]+\/issue\/([a-z0-9]+-\d+)(\/|$)/i;
	function refOf(address) {
		const text = address.trim();
		if (!URL.canParse(text) || /[\s<>]/.test(text)) return void 0;
		const url = new URL(text);
		if (url.protocol === "buzz:") return { key: `url:${url.href}` };
		if (url.protocol !== "https:" && url.protocol !== "http:") return void 0;
		const { href } = url;
		url.hash = "";
		const [, owner, repo, kind, number] = GITHUB.exec(url.href) ?? [];
		if (owner && repo) return {
			key: `github:${kind === "pull" ? "pr" : "issue"}:${`${owner}/${repo}`.toLowerCase()}#${number}`,
			url: href
		};
		const issue = LINEAR.exec(url.href)?.[1];
		return {
			key: issue ? `linear:issue:${issue.toUpperCase()}` : `url:${url.href.replace(/#$/, "")}`,
			url: href
		};
	}
	const addressOf = ({ key, url }) => url ?? (/^url:(https?|buzz):/.test(key) ? key.slice(4) : void 0);
	function relationsOf(task, tasks) {
		const found = /* @__PURE__ */ new Map();
		const add = (relation) => found.set(`${relation.kind} ${relation.task}`, relation);
		task.links.forEach(add);
		for (const other of tasks) for (const { kind, task: to } of other.links) if (to === task.id) add({
			kind: FROM_THE_OTHER[kind],
			task: other.id
		});
		return [...found.values()];
	}
	function unlinked(task, relation, tasks) {
		const other = tasks.find(({ id }) => id === relation.task);
		const without = (from, kind, to) => {
			const links = from.links.filter((link) => link.kind !== kind || link.task !== to);
			return links.length < from.links.length ? [{
				task: from,
				links
			}] : [];
		};
		return [...without(task, relation.kind, relation.task), ...other ? without(other, FROM_THE_OTHER[relation.kind], task.id) : []];
	}
	function blockersOf(task, tasks, lanes) {
		const ids = relationsOf(task, tasks).filter(({ kind }) => kind === "blockedBy").map((relation) => relation.task);
		return tasks.filter((other) => ids.includes(other.id) && !other.archived && isUnfinished(laneFor(lanes, other)));
	}
	function blockedTasks(tasks, lanes) {
		const unfinished = new Set(tasks.filter((task) => !task.archived && !["done", "canceled"].includes(laneFor(lanes, task).type)).map(({ id }) => id));
		const blocked = /* @__PURE__ */ new Set();
		for (const { id, links } of tasks) for (const { kind, task } of links) {
			if (kind === "blockedBy" && unfinished.has(task)) blocked.add(id);
			if (kind === "blocks" && unfinished.has(id)) blocked.add(task);
		}
		return new Set([...blocked].filter((id) => unfinished.has(id)));
	}

// src/dates.ts
	const pad = (value) => String(value).padStart(2, "0");
	const dayOf = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
	function dateOf$1(day, days = 0) {
		const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
		return new Date(year, month - 1, date + days);
	}
	const addDays = (day, days) => dayOf(dateOf$1(day, days));
	const addMonths = (day, months) => {
		const date = dateOf$1(day);
		return dayOf(new Date(date.getFullYear(), date.getMonth() + months, 1));
	};
	const weekdayOf = (day) => dateOf$1(day).getDay();
	const daysBetween = (from, to) => Math.round((dateOf$1(to).getTime() - dateOf$1(from).getTime()) / 864e5);
	function monthDays(day) {
		const first = addMonths(day, 0);
		const start = addDays(first, -dateOf$1(first).getDay());
		const past = addMonths(day, 1);
		const days = [];
		for (let at = start; at < past || days.length % 7; at = addDays(at, 1)) days.push(at);
		return days;
	}
	const WEEKDAYS = monthDays("2026-02-01").slice(0, 7).map((day) => dateOf$1(day).toLocaleDateString(void 0, { weekday: "short" }));
	const monthLabel = (day) => dateOf$1(day).toLocaleDateString(void 0, {
		month: "long",
		year: "numeric"
	});
	const longDay = (day) => dateOf$1(day).toLocaleDateString(void 0, { dateStyle: "full" });
	function dayLabel(day, today) {
		if (day === today) return "Today";
		if (day === addDays(today, 1)) return "Tomorrow";
		if (day === addDays(today, -1)) return "Yesterday";
		return dateLabel(day, today);
	}
	function dateLabel(day, today) {
		return dateOf$1(day).toLocaleDateString(void 0, {
			day: "numeric",
			month: "short",
			...isNear(day, today) ? {} : { year: "numeric" }
		});
	}
	const isNear = (day, today) => day.slice(0, 4) === today.slice(0, 4) || day > addDays(today, -90) && day < addDays(today, 90);
	function clockLabel(seconds) {
		const at = /* @__PURE__ */ new Date(seconds * 1e3);
		const { hour12 } = new Intl.DateTimeFormat(void 0, { hour: "numeric" }).resolvedOptions();
		return at.toLocaleTimeString(void 0, {
			hour: "numeric",
			...hour12 && !at.getMinutes() ? {} : { minute: "2-digit" }
		});
	}
	const momentLabel = (seconds, today) => `${dayLabel(dayOf(/* @__PURE__ */ new Date(seconds * 1e3)), today)}, ${clockLabel(seconds)}`;
	const pastMoment = (seconds) => `${dateLabel(dayOf(/* @__PURE__ */ new Date(seconds * 1e3)), dayOf(/* @__PURE__ */ new Date()))}, ${clockLabel(seconds)}`;
	const momentAt = (day, clock) => Math.floor((/* @__PURE__ */ new Date(`${day}T${clock}`)).getTime() / 1e3);
	const clockOf = (seconds) => {
		const at = /* @__PURE__ */ new Date(seconds * 1e3);
		return `${pad(at.getHours())}:${pad(at.getMinutes())}`;
	};
	const START_CLOCK = "09:00";
	const zoneHere = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
	const wallAt = (seconds, zone) => (/* @__PURE__ */ new Date(seconds * 1e3)).toLocaleString("sv-SE", { timeZone: zone }).slice(0, 16).replace(" ", "T");
	function momentIn$1(day, clock, zone) {
		const read = (wall) => Date.parse(`${wall}Z`) / 1e3;
		const wanted = read(`${day}T${clock}`);
		return [0, 1].reduce((at) => at + wanted - read(wallAt(at, zone)), wanted);
	}

// src/start.ts
	const PATIENCE_S = 300;
	const seconds = () => Math.floor(Date.now() / 1e3);
	const isUnstarted = (task, lanes) => !task.archived && !isStarted(task, lanes);
	const isStarted = (task, lanes) => !["backlog", "todo"].includes(laneFor(lanes, task).type);
	const isDeferred = (task, lanes) => task.start !== void 0 && isUnstarted(task, lanes);
	const withoutTimer = ({ assignees, scheduled, start }, isAgent) => assignees.filter((pubkey) => isAgent(pubkey) && !scheduled.some((timer) => timer.by === pubkey && timer.for === start));
	const scheduledBy = ({ assignees, scheduled, start }, by) => start === void 0 ? [] : [...scheduled.filter((timer) => timer.for === start && timer.by !== by && assignees.includes(timer.by)), {
		by,
		for: start
	}];
	const startDay = (start) => dayOf(/* @__PURE__ */ new Date(start * 1e3));
	const isBeside = (day, today) => day >= addDays(today, -1) && day <= addDays(today, 1);
	const dayText = (day, today) => isBeside(day, today) ? dayLabel(day, today).toLowerCase() : dayLabel(day, today);
	const isPutOff = (start, today) => start !== void 0 && startDay(start) > today;
	function lookOf(task, isAgent, today) {
		if (startDay(task.start) < today) return "missed";
		if (!task.assignees.some(isAgent)) return "plain";
		return withoutTimer(task, isAgent).length ? "unset" : "set";
	}
	function startText({ start }, today) {
		const day = startDay(start);
		return day < today ? "Missed start" : `Starts ${dayText(day, today)}`;
	}
	function startHint(task, isAgent, name, today) {
		const at = startDay(task.start);
		const day = dayText(at, today);
		const look = lookOf(task, isAgent, today);
		if (look === "missed") return `Should have started ${isBeside(at, today) ? "" : "on "}${day}`;
		if (look === "plain") return `Starts ${day}, ${clockLabel(task.start)}`;
		const missing = withoutTimer(task, isAgent);
		const have = task.assignees.filter((pubkey) => isAgent(pubkey) && !missing.includes(pubkey));
		const named = (some) => some.map(name).join(" and ");
		if (!missing.length) return `${named(have)} set a timer for ${day}`;
		const verb = missing.length === 1 ? "hasn’t" : "haven’t";
		return have.length ? `${named(have)} set a timer for ${day}, ${named(missing)} ${verb} yet` : `${named(missing)} ${verb} set a timer for ${day} yet`;
	}
	function startLine(task, who, now) {
		const { asked = 0, assignees, start } = task;
		const today = dayOf(/* @__PURE__ */ new Date(now * 1e3));
		const look = lookOf(task, who.isAgent, today);
		const agents = assignees.filter(who.isAgent);
		const missing = withoutTimer(task, who.isAgent);
		const [first = ""] = missing;
		const several = (one) => missing.length === 1 ? who.name(first) ?? "You" : one;
		const lately = (since) => now - since < PATIENCE_S;
		if (look === "missed" || agents.length && start <= now && !lately(start)) return {
			look,
			text: notStarted(agents.length ? agents : assignees, who)
		};
		if (!missing.length) return {
			look,
			text: agents.length ? "Scheduled" : `Starts ${inDays(start, now)}`
		};
		if (start <= now) return {
			look,
			starting: true,
			text: `Asked ${several(`${missing.length} agents`)} to start now`
		};
		if (lately(asked)) return {
			look,
			text: `Asked ${several(`${missing.length} agents`)} to set a timer`
		};
		return {
			look,
			again: true,
			text: missing.length < agents.length ? `${several(`${missing.length} agents`)} ${missing.length === 1 ? "has" : "have"} no timer.` : agents.length === 1 ? "No timer yet." : "No timers yet."
		};
	}
	function notStarted(people, { name }) {
		const [first] = people;
		if (!first || people.length > 1) return "Nobody has started yet";
		const called = name(first);
		return called ? `${called} hasn’t started yet` : "You haven’t started yet";
	}
	function inDays(start, now) {
		const noon = (at) => (/* @__PURE__ */ new Date(`${startDay(at)}T12:00`)).getTime();
		const days = Math.round((noon(start) - noon(now)) / 864e5);
		if (days <= 0) return "today";
		return days === 1 ? "tomorrow" : `in ${days} days`;
	}

// src/blocks.ts
	function howEnded(task, lanes) {
		if (!task) return "deleted";
		if (task.archived) return "archived";
		const { type } = laneFor(lanes, task);
		if (type === "done") return "finished";
		return type === "canceled" ? "canceled" : "unlinked";
	}
	function blocksOf(tasks, lanes, was, now) {
		const id = (now ?? was)?.id;
		const others = tasks.filter((task) => task.id !== id);
		const before = was ? [...others, was] : others;
		const after = now ? [...others, now] : others;
		const freed = [];
		const held = [];
		for (const task of after) {
			if (!isUnstarted(task, lanes) || (task.start ?? 0) > seconds()) continue;
			const old = before.find((one) => one.id === task.id);
			if (!old) continue;
			const blockers = blockersOf(old, before, lanes);
			const left = blockersOf(task, after, lanes);
			if (blockers.length && !left.length) freed.push({
				task,
				by: blockers,
				how: task.id === id ? "unlinked" : howEnded(now, lanes)
			});
			if (!blockers.length && left.length) held.push({
				task,
				by: left,
				assignees: old.assignees
			});
		}
		return {
			freed,
			held
		};
	}

// src/order.ts
	const DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";
	const digit = (position, at) => Math.max(0, DIGITS.indexOf(position[at] ?? "0"));
	function between(before = "", after = "") {
		if (!after || before >= after) return following(before);
		let shared = "";
		for (let at = 0;; at++) {
			const low = digit(before, at);
			const high = at < after.length && after.startsWith(shared) ? digit(after, at) : 36;
			if (high - low > 1) return shared + DIGITS[Math.floor((low + high) / 2)];
			shared += DIGITS[low];
		}
	}
	function following(last) {
		if (!last) return "i";
		const next = DIGITS[digit(last, last.length - 1) + 1];
		return next ? last.slice(0, -1) + next : `${last}1`;
	}

// src/checklist.ts
	const BOX = /^[\s>]*(?:[-*+]|\d{1,9}[.)])\s+\[([ xX])\]\s+(?=\S)/;
	const FENCE = /^[\s>]*(?:[-*+]\s+)?(`{3,}|~{3,})(.*)/;
	function itemsIn(notes) {
		const items = [];
		let code = "";
		let start = 0;
		for (const line of notes.split("\n")) {
			const [, fence = "", after = ""] = FENCE.exec(line) ?? [];
			const box = BOX.exec(line);
			if (code) {
				if (fence.startsWith(code) && !after.trim()) code = "";
			} else if (fence && !after.includes("`")) code = fence;
			else if (box) items.push({
				text: line.slice(box[0].length).trim(),
				done: box[1] !== " ",
				at: start + box[0].indexOf("[") + 1
			});
			start += line.length + 1;
		}
		return items;
	}
	function withoutItem(notes, { at }) {
		const lines = notes.split("\n");
		const row = notes.slice(0, at).split("\n").length - 1;
		const depth = (line = "") => line.length - line.trimStart().length;
		let end = row + 1;
		for (let next = end; next < lines.length; next++) {
			if (!lines[next]?.trim()) continue;
			if (depth(lines[next]) <= depth(lines[row])) break;
			end = next + 1;
		}
		const below = lines.slice(row + 1, end);
		const edge = Math.min(...below.filter((line) => line.trim()).map(depth));
		return {
			notes: lines.toSpliced(row, end - row).join("\n"),
			below: below.map((line) => line.slice(edge)).join("\n")
		};
	}
	const wordsOf = (text) => text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\*\*|__|~~|`/g, "").trim();
	const ticked = (notes, { at }, done) => notes.slice(0, at) + (done ? "x" : " ") + notes.slice(at + 1);
	const unticked = (notes) => itemsIn(notes).reduce((text, item) => ticked(text, item, false), notes);
	function ticksBetween(before, after) {
		const [was, now] = [itemsIn(before), itemsIn(after)];
		if (unticked(before) !== unticked(after)) return void 0;
		return now.flatMap(({ done, text }, index) => done === was[index]?.done ? [] : [{
			text,
			nth: now.slice(0, index).filter((one) => one.text === text).length,
			done
		}]);
	}
	function withTicks(notes, ticks) {
		let next = notes;
		for (const { done, nth, text } of ticks) {
			const alike = itemsIn(next).filter((item) => item.text === text);
			const item = alike[nth] ?? alike.at(-1);
			if (!item) return void 0;
			next = ticked(next, item, done);
		}
		return next;
	}
	function mergedNotes(base, mine, theirs) {
		const [my, their] = [ticksBetween(base, mine), ticksBetween(base, theirs)];
		return (my && withTicks(theirs, my)) ?? (their && withTicks(mine, their));
	}
	const LIST_LINE = /^([\s>]*)([-*+]|\d{1,9}[.)])\s+(\[[ xX]\](?:\s+|$))?/;
	const EMPTY_ITEM = /(?:^|\n)[\s>]*(?:[-*+]|\d{1,9}[.)])\s+\[ \]\s*$/;
	function itemUnder(line) {
		const [, indent, marker] = LIST_LINE.exec(line) ?? [];
		return marker === void 0 ? void 0 : `\n${indent}${marker.replace(/\d+/, (number) => `${Number(number) + 1}`)} [ ] `;
	}
	function withNewItem(notes) {
		const text = notes.trimEnd();
		if (!text) return "- [ ] ";
		return text + (itemUnder(text.slice(text.lastIndexOf("\n") + 1)) ?? "\n\n- [ ] ");
	}
	const withoutEmptyItem = (notes) => notes.replace(EMPTY_ITEM, "");
	function onEnter(notes, caret) {
		const start = caret && notes.lastIndexOf("\n", caret - 1) + 1;
		const [line = ""] = notes.slice(start).split("\n", 1);
		const [head, , , box] = LIST_LINE.exec(line) ?? [];
		if (!head || !box || caret < start + head.length) return void 0;
		return line.slice(head.length).trim() ? {
			from: caret,
			to: caret,
			text: itemUnder(line) ?? ""
		} : {
			from: start,
			to: start + line.length,
			text: start ? "\n" : ""
		};
	}

// src/repeat.ts
	const COPIED = [
		"title",
		"notes",
		"doneWhen",
		"kind",
		"priority",
		"labels",
		"module",
		"assignees"
	];
	function* datesAfter(rule, after, first = addDays(after, 1)) {
		const sunday = addDays(after, -weekdayOf(after));
		for (let at = 0;; at += rule.every) {
			const month = addMonths(after, at);
			const end = addDays(addMonths(month, 1), -1);
			const dates = rule.unit === "week" ? rule.days.map((day) => addDays(sunday, at * 7 + day)) : [rule.day === "last" || rule.day > Number(end.slice(8)) ? end : addDays(month, rule.day - 1)];
			for (const date of dates.sort()) if (date > after && date >= first) yield date;
		}
	}
	function comingDates(repeat, most) {
		const dates = [];
		for (const date of datesAfter(repeat, repeat.for)) {
			if (dates.length >= most || repeat.until && date > repeat.until) break;
			dates.push(date);
		}
		return dates;
	}
	function nextDate(repeat, now) {
		for (const date of datesAfter(repeat, repeat.for)) {
			if (repeat.until && date > repeat.until) return void 0;
			if (repeat.skip.includes(date)) continue;
			if (momentIn$1(date, repeat.clock, repeat.zone) > now) return date;
		}
	}
	const firstDate = (rule, from) => datesAfter({
		...rule,
		every: 1
	}, addDays(from, -1)).next().value;
	const still = (repeat, dates) => dates.filter((date) => datesAfter(repeat, repeat.for, date).next().value === date);
	function repeating(rule, { due, start }, now, { chosen = true, zone = zoneHere() } = {}) {
		const [day = "", clock = START_CLOCK] = start ? wallAt(start, zone).split("T") : [];
		const today = wallAt(now, zone).slice(0, 10);
		const soonest = momentIn$1(today, clock, zone) > now ? today : addDays(today, 1);
		const date = firstDate(rule, chosen && day ? day : soonest);
		const dueAfter = due && day ? daysBetween(day, due) : void 0;
		const repeat = {
			...rule,
			for: date,
			clock,
			zone,
			dueAfter,
			skip: []
		};
		return {
			repeat: {
				...repeat,
				skip: still(repeat, rule.skip ?? [])
			},
			start: date === day && start ? start : momentIn$1(date, clock, zone),
			due: dueAfter !== void 0 ? addDays(date, dueAfter) : due && due < date ? date : due
		};
	}
	function repeatingFrom(rule, { due, start }, now, zone = zoneHere()) {
		const [day = "", clock = ""] = wallAt(start ?? now, zone).split("T");
		const repeat = {
			...rule,
			for: day,
			clock: start ? clock : START_CLOCK,
			zone,
			dueAfter: start && due ? daysBetween(day, due) : void 0,
			skip: []
		};
		return {
			...repeat,
			skip: still(repeat, rule.skip ?? [])
		};
	}
	function movedTo(rule, start) {
		const day = dayOf(/* @__PURE__ */ new Date(start * 1e3));
		if (rule.unit === "week") return rule.days.length > 1 ? rule : {
			...rule,
			days: [weekdayOf(day)]
		};
		return rule.day === "last" ? rule : {
			...rule,
			day: Number(day.slice(8))
		};
	}
	function newestOf(task, tasks) {
		const seen = /* @__PURE__ */ new Set();
		let newest = task;
		while (newest?.next && !seen.has(newest)) {
			seen.add(newest);
			const { id } = newest;
			newest = tasks.find(({ previous }) => previous === id);
		}
		return newest;
	}
	const comesAgain = ({ next, repeat }) => !next && !!repeat && comingDates(repeat, repeat.skip.length + 1).some((date) => !repeat.skip.includes(date));
	const same$1 = (a, b) => JSON.stringify(a) === JSON.stringify(b);
	const differs = (field, a, b) => field === "notes" ? unticked(a.notes) !== unticked(b.notes) : !same$1(a[field], b[field]);
	function forNext(changes, now) {
		const copied = Object.fromEntries(COPIED.flatMap((field) => field in changes ? [[field, changes[field]]] : []));
		if (!Object.keys(copied).length) return void 0;
		const { assignees, notes } = copied;
		return {
			...copied,
			...notes !== void 0 && { notes: unticked(notes) },
			...assignees && { asked: now }
		};
	}
	function laterOf(was, now, revision, forAll) {
		const { repeat } = now;
		if (!repeat || !was.repeat) return {
			repeat,
			later: {}
		};
		if (was.next) return {
			repeat,
			later: was.later
		};
		const later = { ...now.later };
		for (const field of COPIED) {
			if (!differs(field, was, now)) continue;
			if (forAll) delete later[field];
			else later[field] ??= revision;
		}
		const moved = was.start !== now.start || was.due !== now.due;
		if (!forAll || !moved || !now.start || !same$1(was.repeat, repeat)) return {
			repeat,
			later
		};
		const [day = "", clock = ""] = wallAt(now.start, repeat.zone).split("T");
		const dueAfter = now.due ? daysBetween(day, now.due) : void 0;
		return {
			repeat: {
				...repeat,
				clock,
				dueAfter
			},
			later
		};
	}
	function followerOf(task, { for: day }, repeat, revisions, now) {
		const { clock, dueAfter, skip, zone } = repeat;
		const kept = (field) => (revisions.get(task.later[field] ?? "") ?? task)[field];
		return {
			title: kept("title"),
			notes: unticked(kept("notes")),
			doneWhen: kept("doneWhen"),
			kind: kept("kind"),
			priority: kept("priority"),
			labels: kept("labels"),
			module: kept("module"),
			assignees: kept("assignees"),
			start: momentIn$1(day, clock, zone),
			asked: now,
			due: dueAfter === void 0 ? void 0 : addDays(day, dueAfter),
			repeat: {
				...repeat,
				for: day,
				skip: skip.filter((date) => date > day)
			},
			previous: task.id
		};
	}
	const nameOfDay = (day, weekday, locale) => new Date(2026, 1, 1 + day).toLocaleDateString(locale, { weekday });
	const listed$1 = (names) => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
	const ORDINALS = new Intl.PluralRules("en", { type: "ordinal" });
	const ENDING = {
		one: "st",
		two: "nd",
		few: "rd"
	};
	const ordinal = (day) => `${day}${ENDING[ORDINALS.select(day)] ?? "th"}`;
	function ruleText(rule, locale) {
		const { every } = rule;
		if (rule.unit === "month") {
			const day = rule.day === "last" ? "last day" : ordinal(rule.day);
			return every === 1 ? rule.day === "last" ? "on the last day of every month" : `every month on the ${day}` : `every ${every} months on the ${day}`;
		}
		const days = rule.days;
		const names = listed$1(days.map((day) => nameOfDay(day, days.length > 2 ? "short" : "long", locale)));
		if (every > 1) return `every ${every} weeks on ${names}`;
		if (days.length === 7) return "every day";
		return `every ${String(days) === "1,2,3,4,5" ? "weekday" : names}`;
	}
	const ruleName = (rule) => {
		const text = ruleText(rule).replace(/^on the /, "");
		return text.charAt(0).toUpperCase() + text.slice(1);
	};
	const SHOWN = 3;
	function againText(repeat, today) {
		const dates = comingDates(repeat, 4 + repeat.skip.length).filter((date) => !repeat.skip.includes(date)).map((date) => dateLabel(date, today));
		if (!dates.length) return "This is the last one";
		return dates.length > SHOWN ? `Again on ${dates.slice(0, SHOWN).join(", ")}…` : `Again on ${listed$1(dates)}, then it ends`;
	}
	const DAYS = [
		"sun",
		"mon",
		"tue",
		"wed",
		"thu",
		"fri",
		"sat"
	];
	function ruleIn(words, from) {
		const text = words.toLowerCase().trim();
		const every = Number(/\b(\d+)[ -]?(?:weeks?|months?)\b/.exec(text)?.[1] ?? 1);
		if (every < 1 || every > 99) return void 0;
		if (/\bmonth/.test(text)) {
			if (/\blast\b/.test(text)) return {
				every,
				unit: "month",
				day: "last"
			};
			const [, day = from.slice(8)] = /\bmonth(?:s|ly)?\b\D*(\d+)/.exec(text) ?? [];
			return Number(day) >= 1 && Number(day) <= 31 ? {
				every,
				unit: "month",
				day: Number(day)
			} : void 0;
		}
		const week = (days) => ({
			every,
			unit: "week",
			days
		});
		if (/\bweekdays?\b/.test(text)) return week([
			1,
			2,
			3,
			4,
			5
		]);
		if (/^(?:daily|every ?day)$/.test(text)) return week([
			0,
			1,
			2,
			3,
			4,
			5,
			6
		]);
		const named = DAYS.flatMap((name, day) => new RegExp(`\\b${name}[a-z]*\\b`).test(text) ? [day] : []);
		if (named.length) return week(named);
		return /^(?:weekly|every (?:\d+ )?weeks?)$/.test(text) ? week([weekdayOf(from)]) : void 0;
	}
	const DAY$1 = /^\d{4}-\d{2}-\d{2}$/;
	const isDay = (value) => typeof value === "string" && DAY$1.test(value);
	const isZone = (value) => {
		try {
			return !!value && !!new Intl.DateTimeFormat("en", { timeZone: String(value) });
		} catch {
			return false;
		}
	};
	const isWhole = (value, from, to) => Number.isInteger(value) && value >= from && value <= to;
	function repeatOf(value) {
		const { clock, day, days, dueAfter, every, skip, unit, until, zone } = value;
		if (!isWhole(every, 1, 99) || !isDay(value.for)) return void 0;
		const rest = {
			for: value.for,
			clock: /^\d{2}:\d{2}$/.test(String(clock)) ? String(clock) : START_CLOCK,
			zone: isZone(zone) ? zone : zoneHere(),
			dueAfter: isWhole(dueAfter, 0, 9999) ? dueAfter : void 0,
			until: isDay(until) ? until : void 0,
			skip: Array.isArray(skip) ? skip.filter(isDay) : []
		};
		if (unit === "month") return day === "last" || isWhole(day, 1, 31) ? {
			every,
			unit,
			day,
			...rest
		} : void 0;
		const on = (Array.isArray(days) ? days : []).filter((one) => isWhole(one, 0, 6));
		return unit === "week" && on.length ? {
			every,
			unit,
			days: [...new Set(on)].sort(),
			...rest
		} : void 0;
	}

// src/subtasks.ts
	function familiesOf(tasks) {
		const known = new Map(tasks.map((task) => [task.id, task]));
		const named = ({ id, parent }) => parent && parent !== id ? known.get(parent) : void 0;
		const parents = /* @__PURE__ */ new Map();
		const parts = /* @__PURE__ */ new Map();
		for (const task of tasks) {
			const parent = named(task);
			if (!parent || named(parent)) continue;
			parents.set(task.id, parent);
			parts.set(parent.id, [...parts.get(parent.id) ?? [], task]);
		}
		for (const some of parts.values()) some.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
		return {
			parentOf: (id) => parents.get(id),
			partsOf: (id) => parts.get(id) ?? []
		};
	}
	const isOpen = (task, lanes) => !task.archived && isUnfinished(laneFor(lanes, task));
	const openParts = (id, families, lanes) => families.partsOf(id).filter((part) => isOpen(part, lanes));
	const inLane = (type, lanes) => (task) => !task.archived && laneFor(lanes, task).type === type;
	function progressOf(parts, lanes) {
		const done = parts.filter(inLane("done", lanes)).length;
		return {
			done,
			all: done + parts.filter((part) => isOpen(part, lanes)).length
		};
	}
	const relatedTo = (id, { parentOf, partsOf }) => {
		const parent = id && parentOf(id);
		return new Set(parent ? [parent.id] : id ? partsOf(id).map((part) => part.id) : []);
	};
	function notPartOf(task, parent, { parentOf, partsOf }) {
		if (task?.id === parent.id) return "A task can't be its own subtask.";
		const its = parentOf(parent.id);
		if (its) return `Task #${parent.number} is a subtask of Task #${its.number}, so it can't have subtasks. Make this one a subtask of Task #${its.number} instead.`;
		if (task && partsOf(task.id).length) return `Task #${task.number} has subtasks, so it can't be a subtask itself.`;
	}
	var UnfinishedParts = class extends Error {
		parts;
		constructor(parts) {
			super("This task has unfinished subtasks.");
			this.parts = parts;
		}
	};
	const finishes = (was, now, lanes) => laneFor(lanes, was).type !== "done" && laneFor(lanes, now).type === "done";
	function partsChanged(tasks, lanes, was, now) {
		const id = (now ?? was)?.id;
		const others = tasks.filter((task) => task.id !== id);
		const [before, after] = [was, now].map((task) => familiesOf(task ? [...others, task] : others));
		for (const parentId of /* @__PURE__ */ new Set([was?.parent, now?.parent])) {
			const parent = others.find((task) => task.id === parentId);
			if (!parent) continue;
			const [had, has] = [before, after].map((families) => openParts(parent.id, families, lanes));
			if (laneFor(lanes, parent).type === "done" && !parent.archived && has.some((part) => !had.some((old) => old.id === part.id))) return { reopens: parent };
			if (!isOpen(parent, lanes) || !had.length || has.length) continue;
			const parts = after.partsOf(parent.id);
			const canceled = parts.filter(inLane("canceled", lanes));
			const none = !parts.some(inLane("done", lanes));
			if (!none || canceled.length) return { complete: {
				task: parent,
				canceled,
				none
			} };
		}
		return {};
	}

// src/files.ts
	const NAME_BYTES = 255;
	const isPicture = ({ type }) => /^image\/(png|jpeg|gif|webp)$/.test(type);
	const isSameFile = (a, b) => a.name === b.name && a.hash === b.hash;
	const fileIn = (tag) => {
		if (tag[0] !== "imeta") return void 0;
		const field = (name) => tag.find((one) => one.startsWith(`${name} `))?.slice(name.length + 1);
		const [url, type, hash] = [
			field("url"),
			field("m"),
			field("x")
		];
		if (!url || !type || !hash) return void 0;
		const dim = field("dim");
		return {
			name: field("filename") || "File",
			url,
			type,
			size: Number(field("size")) || 0,
			hash,
			...dim ? { dim } : {}
		};
	};
	const filesOf = ({ tags }) => tags.flatMap((tag) => fileIn(tag) ?? []);
	function fileTag(file, before) {
		const had = before?.tags.find((tag) => {
			const its = fileIn(tag);
			return its && isSameFile(its, file);
		});
		if (had) return [...had];
		const { dim, hash, name, size, type, url } = file;
		return [
			"imeta",
			`url ${url}`,
			`m ${type}`,
			`size ${size}`,
			`x ${hash}`,
			`filename ${name}`,
			...dim ? [`dim ${dim}`] : []
		];
	}
	const UNKNOWN_TYPE = "application/octet-stream";
	const STARTS = [
		["image/png", /^\x89PNG/],
		["image/jpeg", /^\xff\xd8\xff/],
		["image/gif", /^GIF8/],
		["image/webp", /^RIFF.{4}WEBP/s],
		["video/mp4", /^.{4}ftyp/s]
	];
	function typeOf(data) {
		const start = String.fromCharCode(...data.subarray(0, 16));
		const [type] = STARTS.find(([, begins]) => begins.test(start)) ?? [];
		return type ?? "application/octet-stream";
	}
	const withFile = (files, file) => [...files.filter(({ name }) => name !== file.name), file];
	function fileName(name) {
		const clean = name.replace(/[\p{C}/\\]/gu, " ").trim();
		const extension = /\.[A-Za-z0-9]{1,10}$/.exec(clean)?.[0] ?? "";
		const stem = [...clean.slice(0, clean.length - extension.length)];
		const whole = () => stem.join("") + extension;
		while (new TextEncoder().encode(whole()).length > NAME_BYTES) stem.pop();
		return whole().trim() || "File";
	}
	const nameIn = (path) => fileName(path.split(/[\\/]/).pop() ?? "");
	function sizeText(bytes) {
		const units = [
			"B",
			"KB",
			"MB",
			"GB"
		];
		let size = bytes;
		while (size >= 1024 && units.length > 1) {
			size /= 1024;
			units.shift();
		}
		return `${Math.round(size)} ${units[0]}`;
	}

// src/task.ts
	const PLUGIN_ID = "sumit-m.buzz-tasks";
	const TASK_VERSION = 1;
	const CONTENT_BYTES = 32768;
	const EXTENSION_BYTES = 8192;
	const KINDS = [
		"task",
		"bug",
		"feature",
		"improvement"
	];
	const PRIORITIES = [
		"urgent",
		"high",
		"medium",
		"low",
		"none"
	];
	const NEW_TASK = {
		title: "",
		notes: "",
		lane: void 0,
		order: "",
		kind: "task",
		priority: "none",
		due: void 0,
		start: void 0,
		asked: void 0,
		scheduled: [],
		repeat: void 0,
		later: {},
		next: void 0,
		previous: void 0,
		labels: [],
		module: void 0,
		assignees: [],
		parent: void 0,
		thread: void 0,
		doneWhen: "",
		evidence: "",
		waiting: void 0,
		links: [],
		refs: [],
		files: [],
		archived: false
	};
	const unplaced = (number) => `z${(Number(number) || 0).toString(36).padStart(5, "0")}`;
	const DAY = /^\d{4}-\d{2}-\d{2}$/;
	const text$2 = (value) => typeof value === "string" ? value : "";
	const optional = (value) => text$2(value) || void 0;
	const time = (value) => typeof value === "number" && value > 0 ? value : void 0;
	const list$1 = (value) => Array.isArray(value) ? value : [];
	const oneOf$1 = (values, value, otherwise) => values.includes(value) ? value : otherwise;
	const people = (content) => list$1(content?.people).filter((person) => isObject(person) && typeof person.pubkey === "string");
	const references = (content) => list$1(content?.refs).filter((ref) => isObject(ref) && !!text$2(ref.key));
	const isAssignee = (person) => person.role === "assignee";
	const extensions = (content) => isObject(content?.ext) ? content.ext : {};
	function waitingIn$1(value) {
		if (!isObject(value) || !text$2(value.reason).trim()) return void 0;
		const { by, person, reason } = value;
		return {
			person: optional(person),
			reason: text$2(reason),
			by: text$2(by)
		};
	}
	function nextIn(value) {
		if (!isObject(value) || !Number.isInteger(value.number)) return void 0;
		const day = text$2(value.for);
		return DAY.test(day) ? {
			number: value.number,
			for: day,
			lane: optional(value.lane),
			order: optional(value.order)
		} : void 0;
	}
	const laterIn = (value) => Object.fromEntries(COPIED.flatMap((field) => {
		const revision = isObject(value) && text$2(value[field]);
		return revision ? [[field, revision]] : [];
	}));
	function taskOf(event) {
		const content = contentOf(event);
		const title = text$2(content?.title).trim() || tag(event, "title");
		if (!content || !title) return void 0;
		const own = extensions(content)[PLUGIN_ID];
		const ours = isObject(own) ? own : {};
		const due = text$2(ours.due);
		return {
			id: recordOf(event),
			number: Number.isInteger(ours.number) ? ours.number : void 0,
			title,
			notes: text$2(content.notes),
			status: oneOf$1([
				"open",
				"active",
				"done",
				"canceled"
			], content.status, "open"),
			lane: optional(ours.lane),
			order: text$2(ours.order) || unplaced(ours.number),
			kind: oneOf$1(KINDS, ours.kind, "task"),
			priority: oneOf$1(PRIORITIES, ours.priority, "none"),
			due: DAY.test(due) ? due : void 0,
			start: time(ours.start),
			asked: time(ours.asked),
			scheduled: list$1(ours.scheduled).flatMap((timer) => isObject(timer) && text$2(timer.by) && time(timer.for) ? [{
				by: text$2(timer.by),
				for: time(timer.for)
			}] : []),
			repeat: isObject(ours.repeat) ? repeatOf(ours.repeat) : void 0,
			later: laterIn(ours.later),
			next: nextIn(ours.next),
			previous: optional(ours.previous),
			labels: list$1(ours.labels).filter((id) => typeof id === "string"),
			module: optional(ours.module),
			assignees: people(content).filter(isAssignee).map(({ pubkey }) => pubkey),
			parent: optional(content.parent),
			thread: optional(content.source),
			doneWhen: text$2(ours.doneWhen),
			evidence: text$2(ours.evidence),
			waiting: waitingIn$1(ours.waiting),
			links: list$1(ours.links).flatMap((link) => {
				const kind = RELATIONS.find((name) => isObject(link) && link.kind === name);
				return kind && text$2(link.task) ? [{
					kind,
					task: text$2(link.task)
				}] : [];
			}),
			refs: references(content).map(({ key, title, url }) => ({
				key,
				...text$2(url) ? { url: text$2(url) } : {},
				...text$2(title) ? { title: text$2(title) } : {}
			})),
			files: filesOf(event),
			archived: ours.archived === true,
			createdBy: text$2(content.createdBy),
			createdAt: time(content.createdAt) ?? event.created_at,
			updatedAt: time(content.updatedAt) ?? event.created_at,
			finishedAt: time(ours.finishedAt),
			newer: Number(content.version) > 1,
			head: event
		};
	}
	const TASK_TAGS = /* @__PURE__ */ new Set([
		"status",
		"parent",
		"channel",
		"p",
		"ref",
		"ext",
		"lane",
		"imeta"
	]);
	const bytes = (value) => new TextEncoder().encode(JSON.stringify(value)).length;
	function taskSnapshot(task, now, before) {
		const was = before && contentOf(before);
		const title = named$1(task.title);
		const others = people(was).filter((person) => !isAssignee(person) && !task.assignees.includes(person.pubkey));
		const own = extensions(was)[PLUGIN_ID];
		const block = {
			version: 1,
			...isObject(own) ? own : {},
			number: task.number,
			lane: task.lane,
			order: task.order,
			kind: task.kind,
			priority: task.priority,
			due: task.due,
			start: task.start,
			asked: task.asked,
			scheduled: task.scheduled.length ? task.scheduled : void 0,
			repeat: task.repeat,
			later: Object.keys(task.later).length ? task.later : void 0,
			next: task.next,
			previous: task.previous,
			labels: task.labels,
			module: task.module,
			doneWhen: task.doneWhen.trim() || void 0,
			evidence: task.evidence.trim() || void 0,
			waiting: task.waiting,
			links: task.links.length ? task.links : void 0,
			archived: task.archived || void 0,
			finishedAt: task.finishedAt
		};
		if (bytes(block) > EXTENSION_BYTES) throw new Error("This task is too large to save. Shorten its fields or remove some links.");
		const content = {
			...was,
			version: 1,
			title,
			status: task.status,
			parent: task.parent,
			source: task.thread,
			people: [...others, ...task.assignees.map((pubkey) => ({
				pubkey,
				role: "assignee"
			}))],
			refs: task.refs.map((ref) => ({
				...references(was).find(({ key }) => key === ref.key),
				...ref
			})),
			notes: task.notes,
			ext: {
				...extensions(was),
				[PLUGIN_ID]: block
			},
			createdBy: task.createdBy,
			createdAt: task.createdAt,
			updatedAt: now
		};
		if (bytes(content) > CONTENT_BYTES) throw new Error("This task is too long to save. Shorten its notes.");
		return {
			title,
			root: task.thread,
			content: JSON.stringify(content),
			tags: [
				["status", task.status],
				...["parent", "channel"].flatMap((name) => text$2(content[name]) ? [[name, text$2(content[name])]] : []),
				...people(content).map(({ pubkey }) => ["p", pubkey]),
				...task.refs.map(({ key }) => ["ref", key]),
				...Object.keys(extensions(content)).map((id) => ["ext", id]),
				...task.lane ? [["lane", task.lane]] : [],
				...task.files.map((file) => fileTag(file, before))
			]
		};
	}
	const SETS = [
		"labels",
		"assignees",
		"links",
		"refs",
		"files",
		"scheduled"
	];
	const mark = (one) => typeof one === "string" ? one : "by" in one ? `${one.by} ${one.for}` : "key" in one ? one.key : "hash" in one ? `${one.hash} ${one.name}` : `${one.kind} ${one.task}`;
	const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
	function rebase(base, changes, now) {
		const next = { ...changes };
		const clashes = [];
		for (const field of Object.keys(changes)) {
			if (same(base[field], now[field]) || same(changes[field], now[field])) continue;
			const set = SETS.find((name) => name === field);
			const notes = field === "notes" ? mergedNotes(base.notes, changes.notes ?? "", now.notes) : void 0;
			if (notes !== void 0) {
				next.notes = notes;
				continue;
			}
			if (!set) {
				if (field !== "order" && field !== "asked") clashes.push(field);
				continue;
			}
			const wanted = changes[set] ?? [];
			const marks = (all) => new Set(all.map(mark));
			const [was, mine, theirs] = [
				base[set],
				wanted,
				now[set]
			].map(marks);
			next[set] = [...now[set].filter((one) => mine.has(mark(one)) || !was.has(mark(one))), ...wanted.filter((one) => !was.has(mark(one)) && !theirs.has(mark(one)))];
			if (set === "files") next.files = next.files.filter(({ name }, at, files) => files.findLastIndex((file) => file.name === name) === at);
		}
		return {
			changes: next,
			clashes
		};
	}

// src/board.ts
	const TYPE = {
		task: "buzz-tasks.task",
		lanes: "buzz-tasks.lanes",
		permissions: "buzz-tasks.permissions",
		label: "buzz-tasks.label",
		module: "buzz-tasks.module"
	};
	const SETTINGS = [
		TYPE.lanes,
		TYPE.permissions,
		TYPE.label,
		TYPE.module
	];
	const hasTasks = (channelType) => [
		"stream",
		"forum",
		"solo"
	].includes(channelType ?? "");
	const SOLO = "buzz.solo";
	const ATTEMPTS = 8;
	const NUMBERS_AT_ONCE = 200;
	const SAVE_MS = 2e4;
	const READ_WAIT = 90;
	const SAVE_WAIT = 10;
	const RETRY_MS$2 = 1e4;
	const CHAT_KINDS = [
		9,
		40002,
		45001,
		45003
	];
	const ARRIVAL_WAITS = [
		150,
		300,
		600,
		1200,
		2400,
		4800
	];
	const READ_LIMIT = 500;
	const NEXT_S = 60;
	function openBoard(port, { now = () => Math.floor(Date.now() / 1e3), onBlocks, onComplete, onNext, onReopened, tends = false } = {}) {
		const { channel, viewer } = port;
		const closed = new AbortController();
		const listeners = /* @__PURE__ */ new Set();
		const deadline = () => AbortSignal.any([closed.signal, AbortSignal.timeout(SAVE_MS)]);
		let state = {
			status: "loading",
			partial: false,
			tasks: [],
			lanes: DEFAULT_LANES,
			labels: [],
			modules: [],
			permissions: DEFAULT_PERMISSIONS,
			roster: /* @__PURE__ */ new Map(),
			role: void 0,
			archived: false,
			found: true,
			hasTasks: true,
			solo: false
		};
		const set = (change) => {
			if (closed.signal.aborted) return;
			state = {
				...state,
				...change
			};
			for (const listener of [...listeners]) listener();
		};
		const filter = (types, more = {}) => ({
			artifact: "current",
			kinds: [RECORD_KIND],
			"#h": [channel],
			"#type": [...types],
			...more
		});
		async function read(query) {
			for (;;) try {
				return await port.read({ ...query }, deadline());
			} catch (reason) {
				await waitOut(messageOf$2(reason), closed.signal, READ_WAIT, reason);
			}
		}
		const readHeads = (ids) => read({
			artifact: "head",
			kinds: [RECORD_KIND],
			"#h": [channel],
			"#d": ids,
			limit: ids.length
		});
		const readHead = async (id) => (await readHeads([id]))[0];
		async function readRevisions(id) {
			const revisions = [];
			for (;;) {
				const page = await read({
					artifact: "history",
					kinds: [RECORD_KIND],
					"#h": [channel],
					"#d": [id],
					limit: READ_LIMIT,
					offset: revisions.length
				});
				revisions.push(...page);
				if (page.length < READ_LIMIT) return inOrder(revisions);
			}
		}
		let views = [];
		const saved = /* @__PURE__ */ new Map();
		const heads = () => {
			const found = new Map(views.flatMap((view) => view.snapshot().events).map((event) => [recordOf(event), event]));
			for (const [id, { event, after }] of saved) if (after.has(found.get(id)?.id)) {
				if (isDeletion(event)) found.delete(id);
				else found.set(id, event);
			} else saved.delete(id);
			return found;
		};
		const settingId = (type) => derivedId(channel, type, "channel");
		const trusted = /* @__PURE__ */ new Map();
		const wasAdmin = async (event) => {
			if (rolesHidden(state.role)) return true;
			if (isAdmin(state.roster.get(event.pubkey))) return true;
			const changes = await Promise.all([
				read({
					kinds: [CREATED],
					"#h": [channel],
					limit: 1
				}),
				read({
					kinds: MEMBER_CHANGES,
					"#h": [channel],
					"#p": [event.pubkey],
					limit: READ_LIMIT
				}),
				read({
					kinds: OWN_CHANGES,
					"#h": [channel],
					authors: [event.pubkey],
					limit: READ_LIMIT
				})
			]);
			return isAdmin(roleAt(changes.flat(), event.pubkey, event.created_at));
		};
		const missing = /* @__PURE__ */ new Map();
		const lastTrusted = async (newest) => {
			if (trusted.has(newest.id)) return trusted.get(newest.id);
			let found;
			if (!isDeletion(newest) && await wasAdmin(newest)) found = newest;
			else for (const event of (await readRevisions(recordOf(newest))).toReversed()) if (!isDeletion(event) && await wasAdmin(event)) {
				found = event;
				break;
			}
			trusted.set(newest.id, found);
			return found;
		};
		const setting = (id, live) => {
			if (live) {
				missing.delete(id);
				return lastTrusted(live);
			}
			const asked = missing.get(id) ?? readHead(id).then((head) => head && lastTrusted(head));
			missing.set(id, asked);
			asked.catch(() => missing.delete(id));
			return asked;
		};
		const ordered = (tasks) => tasks.sort((a, b) => a.order === b.order ? (a.number ?? 0) - (b.number ?? 0) : a.order < b.order ? -1 : 1);
		const byName = (a, b) => a.name.localeCompare(b.name);
		let known = [];
		const pending = /* @__PURE__ */ new Map();
		const shown = () => ordered(known.map((task) => ({
			...task,
			...pending.get(task.id)
		})));
		let running;
		let again = false;
		function refresh() {
			again = true;
			running ??= (async () => {
				try {
					while (again && !closed.signal.aborted) {
						again = false;
						await show();
					}
				} catch (reason) {
					set({
						status: "error",
						error: messageOf$2(reason)
					});
				} finally {
					running = void 0;
				}
			})();
			return running;
		}
		async function show() {
			const sets = views.map((view) => view.snapshot());
			const failed = sets.find(({ status }) => status === "error");
			if (failed) {
				if (/exceeds max_events/.test(failed.error ?? "") && !state.partial) {
					open(true);
					return;
				}
				throw new Error(failed.error ?? "Unable to load this channel's tasks.");
			}
			if (!sets.length || sets.some(({ status }) => status === "loading")) return;
			const current = heads();
			const [permissionsEvent, lanesEvent] = await Promise.all([TYPE.permissions, TYPE.lanes].map((type) => setting(settingId(type), current.get(settingId(type)))));
			const permissions = (permissionsEvent && permissionsOf(permissionsEvent)) ?? DEFAULT_PERMISSIONS;
			const newestLanes = current.get(settingId(TYPE.lanes));
			const lanes = (permissions.changeLanes === "everyone" && newestLanes ? lanesOf(newestLanes) : lanesEvent && lanesOf(lanesEvent)) ?? DEFAULT_LANES;
			const of = (type, parse) => [...current.values()].filter((event) => tag(event, "type") === type).flatMap((event) => parse(event) ?? []);
			known = of(TYPE.task, taskOf);
			set({
				status: "ready",
				error: void 0,
				permissions,
				lanes,
				tasks: shown(),
				labels: of(TYPE.label, labelOf).sort(byName),
				modules: of(TYPE.module, moduleOf).sort(byName)
			});
			lookForOwed();
		}
		let stopViews = () => {};
		function open(partial) {
			stopViews();
			views = partial ? [port.live(filter(SETTINGS)), port.live(filter([TYPE.task], { "#status": ["open", "active"] }))] : [port.live(filter([TYPE.task, ...SETTINGS]))];
			const stops = views.map((view) => view.subscribe(() => void refresh()));
			stopViews = () => {
				for (const stop of stops) stop();
				for (const view of views) view.dispose();
			};
			state = {
				...state,
				partial
			};
			refresh();
		}
		async function readChannel() {
			const events = await read({
				kinds: [39e3, 39002],
				authors: [port.relay],
				"#d": [channel],
				limit: 2
			});
			const newest = (kind) => events.filter((event) => event.kind === kind && event.pubkey === port.relay).sort((a, b) => b.created_at - a.created_at)[0];
			const roster = rosterOf(newest(39002));
			const about = newest(39e3);
			trusted.clear();
			missing.clear();
			set({
				roster,
				role: roster.get(viewer),
				archived: !!about && tag(about, "archived") === "true",
				found: !!about,
				hasTasks: hasTasks((about && tag(about, "t")) ?? "stream"),
				solo: !!about?.tags.some(([name, value]) => name === "t" && value === SOLO)
			});
		}
		let retrying;
		async function start() {
			clearTimeout(retrying);
			try {
				await readChannel();
				if (closed.signal.aborted) return;
				if (views.length) await refresh();
				else open(false);
			} catch (reason) {
				set({
					status: "error",
					error: messageOf$2(reason)
				});
				clearTimeout(retrying);
				if (!closed.signal.aborted) retrying = setTimeout(start, RETRY_MS$2);
			}
		}
		const stopChannel = port.onChannelChange(() => void start());
		start();
		const can = (action) => !state.archived && may(state.role, action, state.permissions);
		const check = (action) => {
			if (state.status !== "ready") throw new Error("Tasks are still loading.");
			if (!can(action)) throw new Error("You can't do that in this channel.");
		};
		async function save(template) {
			const signal = deadline();
			let outcome = await port.save(template, signal);
			while (outcome.refusal === "busy") {
				await waitOut(outcome.message ?? "", signal, SAVE_WAIT, /* @__PURE__ */ new Error("Too many changes at once. Try again in a few seconds."));
				outcome = await port.save(template, signal);
			}
			const { event, refusal, message } = outcome;
			if (refusal === "conflict") return false;
			if (refusal === "denied") throw new Error("You can't change tasks in this channel.");
			if (refusal === "unsent") throw new Error("Not saved. Check your connection and try again.");
			if (refusal === "unknown" && (await readHead(recordOf(event)))?.id !== event.id) throw new Error("Unable to reach the server. Check whether your change was saved.");
			if (refusal && refusal !== "unknown") throw new Error(message ?? "The server refused this change.");
			const id = recordOf(event);
			const prev = tag(event, "prev");
			const last = saved.get(id);
			const after = last?.event.id === prev ? last?.after : void 0;
			saved.set(id, {
				event,
				after: /* @__PURE__ */ new Set([prev, ...after ?? []])
			});
			refresh();
			return event;
		}
		const current = async (id) => heads().get(id) ?? await readHead(id);
		const lost = () => /* @__PURE__ */ new Error("Someone else is changing this too. Try again.");
		async function change(id, next, first) {
			let head = first ?? await current(id);
			for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
				const template = next(head);
				if (!template) return head;
				const event = await save(template);
				if (event) return event;
				head = await readHead(id);
			}
			throw lost();
		}
		const owes = (task) => task.next ? !known.some(({ previous }) => previous === task.id) : !task.archived && isStarted(task, state.lanes) && !!task.repeat && !!nextDate(task.repeat, now());
		const owed = /* @__PURE__ */ new Map();
		function lookForOwed() {
			if (!tends || !can("addTasks") || !can("editTasks")) return;
			for (const task of known) {
				const { id, next, updatedAt } = task;
				const key = `${id} ${next?.number ?? ""}`;
				if (task.newer || owed.has(key) || !owes(task)) continue;
				const wait = Math.max(0, updatedAt + NEXT_S - now()) + Math.random() * 5;
				owed.set(key, setTimeout(() => {
					const still = known.find((other) => other.id === id);
					if (still && owes(still)) (still.next ? addNext(still) : editTask(still, {})).catch(() => owed.delete(key));
				}, wait * 1e3));
			}
		}
		const placed = (fields) => {
			const lane = laneFor(state.lanes, {
				lane: fields.lane,
				status: "open"
			});
			return {
				lane: lane.id,
				status: STATUS_OF[lane.type]
			};
		};
		const endOf = (lane) => between(state.tasks.filter((task) => laneFor(state.lanes, task).id === lane).at(-1)?.order);
		async function numbered(from) {
			const heads = [];
			for (let start = from;; start += NUMBERS_AT_ONCE) {
				const ids = Array.from({ length: NUMBERS_AT_ONCE }, (_, at) => derivedId(channel, TYPE.task, String(start + at)));
				const found = await readHeads(ids);
				heads.push(...found);
				const taken = new Set(found.map(recordOf));
				const last = ids.findLastIndex((id) => taken.has(id));
				if (last < 199) return {
					heads,
					free: start + last + 1
				};
			}
		}
		const highest = () => Math.max(0, ...state.tasks.map((other) => other.number ?? 0));
		async function create(fields, number) {
			const { lane, status } = placed(fields);
			const at = now();
			const event = await save(revision({
				channel,
				type: TYPE.task,
				id: derivedId(channel, TYPE.task, String(number))
			}, void 0, taskSnapshot({
				...fields,
				number,
				lane,
				status,
				order: fields.order || endOf(lane),
				createdBy: viewer,
				createdAt: at,
				finishedAt: status === "done" || status === "canceled" ? at : void 0
			}, at)));
			return event ? taskOf(event) : void 0;
		}
		function changed(was, now) {
			if (!onBlocks) return;
			const blocks = blocksOf(state.tasks, state.lanes, was, now);
			if (blocks.freed.length || blocks.held.length) onBlocks(blocks);
		}
		async function withSiblings(was, now) {
			const { lanes, tasks } = state;
			const goesOn = now && now.parent === was?.parent && isOpen(now, lanes);
			if (!was?.parent || !isOpen(was, lanes) || goesOn) return tasks;
			const open = openParts(was.parent, familiesOf(tasks), lanes).map(({ id }) => id).filter((id) => id !== was.id);
			if (!open.length) return tasks;
			const heads = new Map((await readHeads(open).catch(() => [])).map((event) => [recordOf(event), isDeletion(event) ? void 0 : taskOf(event)]));
			const ended = now?.updatedAt ?? Number.POSITIVE_INFINITY;
			const isLater = (task) => !!task && !isOpen(task, lanes) && task.updatedAt > ended;
			return [...heads.values()].some(isLater) ? void 0 : tasks.flatMap((task) => heads.has(task.id) ? heads.get(task.id) ?? [] : task);
		}
		async function followUp(was, now) {
			const tasks = await withSiblings(was, now);
			if (!tasks) return;
			const { complete, reopens } = partsChanged(tasks, state.lanes, was, now);
			if (complete) onComplete?.(complete);
			const doing = state.lanes.lanes.find(({ type }) => type === "doing");
			if (!reopens || !now || !doing || !can("editTasks")) return;
			const result = await saveChanges(reopens, { lane: doing.id }).catch(() => void 0);
			if (result?.status === "saved") onReopened?.({
				parent: {
					was: reopens,
					now: result.task
				},
				part: {
					...was && { was },
					now
				}
			});
		}
		function checkParent(task, id) {
			if (!id) return;
			const parent = state.tasks.find((other) => other.id === id);
			if (!parent) throw new Error("There is no such task any more.");
			const reason = notPartOf(task, parent, familiesOf(state.tasks));
			if (reason) throw new Error(reason);
		}
		function leftBy({ id }, changes) {
			const task = state.tasks.find((other) => other.id === id);
			return task && finishes(task, {
				...task,
				...changes
			}, state.lanes) ? openParts(id, familiesOf(state.tasks), state.lanes) : [];
		}
		async function addTask(fields) {
			check("addTasks");
			checkParent(void 0, fields.parent);
			const task = {
				...NEW_TASK,
				...fields
			};
			let number = highest() + 1;
			for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
				const added = await create(task, number);
				if (added) {
					changed(void 0, added);
					await followUp(void 0, added);
					if (owes(added)) await editTask(added, {});
					return added;
				}
				number = (await numbered(number)).free;
			}
			throw lost();
		}
		async function laterFrom({ later }) {
			const ids = [...new Set(Object.values(later))];
			if (!ids.length) return /* @__PURE__ */ new Map();
			const events = await read({
				ids,
				kinds: [RECORD_KIND],
				"#h": [channel],
				limit: ids.length
			});
			return new Map(events.flatMap((event) => {
				const task = taskOf(event);
				return task ? [[event.id, task]] : [];
			}));
		}
		async function addNext(started) {
			const revisions = await laterFrom(started);
			let task = started;
			for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
				const { next, repeat } = task;
				if (!next || !repeat) return void 0;
				const follower = followerOf(task, next, repeat, revisions, now());
				const lane = state.lanes.lanes.find(({ id }) => id === next.lane);
				const added = await create({
					...NEW_TASK,
					...follower,
					assignees: (follower.assignees ?? []).filter((pubkey) => state.roster.has(pubkey)),
					...lane && ["backlog", "todo"].includes(lane.type) && {
						lane: lane.id,
						order: next.order ?? ""
					}
				}, next.number);
				if (added) {
					onNext?.(added);
					return added;
				}
				const taken = (await readRevisions(derivedId(channel, TYPE.task, String(next.number)))).findLast((event) => !isDeletion(event));
				if (taken && taskOf(taken)?.previous === task.id) return void 0;
				const { free } = await numbered(next.number);
				const event = await change(task.id, (head) => {
					const now = head && !isDeletion(head) ? taskOf(head) : void 0;
					return now?.next?.number === next.number ? resaved(now, { next: {
						...next,
						number: free
					} }) : void 0;
				}, await readHead(task.id));
				task = event && !isDeletion(event) ? taskOf(event) : void 0;
				if (!task) return void 0;
			}
			throw lost();
		}
		const queues = /* @__PURE__ */ new Map();
		async function editTask(base, changes, forAll = false) {
			check("editTasks");
			const left = leftBy(base, changes);
			if (left.length) throw new UnfinishedParts(left);
			const was = state.tasks.find(({ id }) => id === base.id) ?? base;
			if (changes.parent !== was.parent) checkParent(was, changes.parent);
			const result = await saveChanges(base, changes, forAll);
			if (result.status === "saved") await followUp(was, result.task);
			return result;
		}
		async function saveChanges(base, changes, forAll = false) {
			const { id } = base;
			const was = state.tasks.find((task) => task.id === id) ?? base;
			const { lane } = changes;
			const wanted = lane && changes.order === void 0 && lane !== base.lane ? {
				...changes,
				order: endOf(lane)
			} : changes;
			pending.set(id, {
				...pending.get(id),
				...wanted
			});
			set({ tasks: shown() });
			const saving = (queues.get(id) ?? Promise.resolve()).then(() => saveEdit(base, wanted, forAll));
			const settled = saving.then(refresh, refresh).then(() => {
				if (queues.get(id) !== settled) return;
				queues.delete(id);
				pending.delete(id);
				set({ tasks: shown() });
			});
			queues.set(id, settled);
			return saving.then(async (result) => {
				const { next } = result.task;
				if (result.status === "saved") changed(was, result.task);
				if (result.status === "saved" && next && !base.next && can("addTasks")) await addNext(result.task).catch(() => {});
				return result;
			});
		}
		async function step(was, changes) {
			const result = await saveChanges(was, changes);
			if (result.status === "clash") throw new Error(`Someone else just changed #${was.number}. Try again.`);
			return {
				was,
				now: result.task
			};
		}
		async function finishWith(task, changes, answers) {
			check("editTasks");
			const lane = (type) => state.lanes.lanes.find((one) => one.type === type)?.id;
			const steps = [];
			for (const part of leftBy(task, changes)) {
				const answer = answers.get(part.id);
				if (!answer) throw new UnfinishedParts([part]);
				const ends = lane(answer === "cancel" ? "canceled" : "done");
				steps.push(await step(part, answer === "keep" || !ends ? { parent: void 0 } : { lane: ends }));
			}
			const more = leftBy(task, changes);
			if (more.length) throw new UnfinishedParts(more);
			return [...steps, await step(task, changes)];
		}
		async function takeBack(steps) {
			check("editTasks");
			for (const { now, was } of steps.toReversed()) {
				const { archived, lane, order, parent, waiting } = was;
				await step(now, {
					archived,
					lane,
					order,
					parent,
					waiting
				});
			}
		}
		function promised(was, task) {
			if (task.next || task.archived || !isStarted(task, state.lanes)) return task.next;
			const date = task.repeat && nextDate(task.repeat, now());
			if (!date) return void 0;
			const promise = {
				number: highest() + 1,
				for: date
			};
			return isStarted(was, state.lanes) ? promise : {
				...promise,
				lane: laneFor(state.lanes, was).id,
				order: was.order
			};
		}
		function resaved(task, changes, forAll = false) {
			const { head, id } = task;
			const next = {
				...task,
				...changes
			};
			const lane = laneFor(state.lanes, next);
			const status = STATUS_OF[lane.type];
			const finished = status === "done" || status === "canceled";
			const at = now();
			const series = {
				...next,
				...laterOf(task, next, head.id, forAll),
				lane: lane.id,
				status
			};
			return revision({
				channel,
				type: TYPE.task,
				id
			}, head, taskSnapshot({
				...series,
				next: promised(task, series),
				waiting: finished ? void 0 : next.waiting,
				finishedAt: finished ? status === task.status ? task.finishedAt ?? at : at : void 0
			}, at, head), TASK_TAGS);
		}
		async function saveEdit(base, changes, forAll) {
			let clash;
			const event = await change(base.id, (head) => {
				const task = head && !isDeletion(head) ? taskOf(head) : void 0;
				if (!task) throw new Error("This task was deleted.");
				if (task.newer) throw new Error("Update Channel Tasks to change this task.");
				const rebased = rebase(base, changes, task);
				if (rebased.clashes.length) {
					clash = {
						status: "clash",
						task,
						fields: rebased.clashes
					};
					return;
				}
				return resaved(task, rebased.changes, forAll);
			});
			return clash ?? {
				status: "saved",
				task: taskOf(event)
			};
		}
		const remove = (id) => change(id, (head) => head && !isDeletion(head) ? deletion(head) : void 0).then(() => {});
		async function deletedTasks() {
			check("deleteTasks");
			const deletions = (await numbered(1)).heads.filter(isDeletion);
			const before = /* @__PURE__ */ new Map();
			for (let from = 0; from < deletions.length; from += NUMBERS_AT_ONCE) {
				const ids = deletions.slice(from, from + NUMBERS_AT_ONCE).flatMap((event) => tag(event, "prev") ?? []);
				for (const event of await read({
					ids,
					kinds: [RECORD_KIND],
					"#h": [channel],
					limit: ids.length
				})) before.set(event.id, event);
			}
			return deletions.flatMap((event) => {
				const last = before.get(tag(event, "prev"));
				const task = last && taskOf(last);
				return task ? [{
					task,
					by: event.pubkey,
					at: event.created_at
				}] : [];
			}).sort((a, b) => b.at - a.at);
		}
		async function restoreTask(id) {
			check("deleteTasks");
			const last = (await readRevisions(id)).findLast((event) => !isDeletion(event));
			if (!last) throw new Error("This task can no longer be restored.");
			const event = await change(id, (head) => head && isDeletion(head) ? restoration(head, last) : void 0);
			await followUp(void 0, event && taskOf(event));
		}
		const hasMessage = async (id) => (await read({
			ids: [id],
			kinds: CHAT_KINDS,
			"#h": [channel],
			limit: 1
		})).length > 0;
		const history = async (id) => (await readRevisions(id)).map((event) => ({
			by: event.pubkey,
			at: event.created_at,
			task: isDeletion(event) ? void 0 : taskOf(event)
		}));
		async function saveSetting(type, title, next, whoever = false) {
			const id = settingId(type);
			for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
				const head = await readHead(id);
				const counts = head && (whoever && !isDeletion(head) ? head : await lastTrusted(head));
				if (await save(revision({
					channel,
					type,
					id
				}, head, {
					title,
					tags: [],
					content: withFields(counts && contentOf(counts), next(counts))
				}))) return;
			}
			throw lost();
		}
		const lanesIn = (event) => (event && lanesOf(event)) ?? DEFAULT_LANES;
		async function editLanes(edit) {
			check("changeLanes");
			await saveSetting(TYPE.lanes, "Lanes", (event) => changeLanes(lanesIn(event), edit), state.permissions.changeLanes === "everyone");
		}
		async function setPermissions(edit) {
			check("changePermissions");
			if (state.permissions.changeLanes === "everyone" && edit.changeLanes === "admins") await saveSetting(TYPE.lanes, "Lanes", lanesIn, true);
			await saveSetting(TYPE.permissions, "Permissions", (event) => {
				const was = (event && permissionsOf(event)) ?? DEFAULT_PERMISSIONS;
				return Object.fromEntries(ACTIONS.map((action) => [action, edit[action] ?? was[action]]));
			});
		}
		const collection = (type) => type === TYPE.label ? state.labels : state.modules;
		async function addNamed(type, text, fields) {
			check("editLabels");
			const name = named$1(text);
			const existing = collection(type).find((other) => sameName(other.name, name));
			if (existing) {
				if ("archived" in existing && existing.archived) await editNamed(type, existing.id, { archived: false });
				return existing.id;
			}
			const key = name.toLowerCase();
			for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
				const id = derivedId(channel, type, attempt ? `${key}\0${attempt}` : key);
				if (await save(revision({
					channel,
					type,
					id
				}, void 0, {
					title: name,
					tags: [],
					content: withFields(void 0, {
						name,
						...fields
					})
				}))) return id;
				const head = await readHead(id);
				if (!head || isDeletion(head)) continue;
				if (sameName(nameOf(head) ?? "", name)) return id;
			}
			throw lost();
		}
		async function editNamed(type, id, fields) {
			check("editLabels");
			const name = fields.name === void 0 ? void 0 : named$1(fields.name);
			if (name && collection(type).some((other) => other.id !== id && sameName(other.name, name))) throw new Error(`There already is one named ${name}.`);
			await change(id, (head) => {
				if (!head || isDeletion(head)) throw new Error("It was deleted.");
				return revision({
					channel,
					type,
					id
				}, head, {
					title: name ?? tag(head, "title") ?? "",
					tags: [],
					content: withFields(contentOf(head), {
						...fields,
						...name ? { name } : {}
					})
				});
			});
		}
		return {
			snapshot: () => state,
			subscribe(listener) {
				listeners.add(listener);
				return () => void listeners.delete(listener);
			},
			close() {
				closed.abort();
				clearTimeout(retrying);
				for (const timer of owed.values()) clearTimeout(timer);
				stopViews();
				stopChannel();
				listeners.clear();
			},
			retry: start,
			can,
			addTask,
			editTask,
			leftBy,
			finishWith,
			takeBack,
			deleteTask: async (id) => {
				check("deleteTasks");
				const was = state.tasks.find((task) => task.id === id);
				await remove(id);
				changed(was, void 0);
				await followUp(was, void 0);
			},
			deletedTasks,
			restoreTask,
			hasMessage,
			async messageArrives(id) {
				for (const wait of ARRIVAL_WAITS) {
					await new Promise((done) => setTimeout(done, wait));
					if (await hasMessage(id)) return true;
				}
				return false;
			},
			history,
			editLanes,
			setPermissions,
			addLabel: (name) => addNamed(TYPE.label, name, { color: nextColor(state.labels) }),
			addModule: (name) => addNamed(TYPE.module, name, {}),
			editLabel: (id, fields) => editNamed(TYPE.label, id, fields),
			editModule: (id, fields) => editNamed(TYPE.module, id, fields),
			deleteLabel: async (id) => {
				check("deleteLabels");
				await remove(id);
			},
			deleteModule: async (id) => {
				check("deleteLabels");
				await remove(id);
			}
		};
	}
	async function waitOut(message, signal, most, otherwise) {
		const asked = /retry in (\d+)s/.exec(message)?.[1];
		if (!asked && !/rate-limited/.test(message)) throw otherwise;
		const seconds = Number(asked ?? 2);
		if (seconds > most) throw otherwise;
		const until = (seconds + Math.random()) * 1e3;
		await new Promise((done) => {
			const timer = setTimeout(done, until);
			signal.addEventListener("abort", () => {
				clearTimeout(timer);
				done();
			});
		});
		if (signal.aborted) throw otherwise;
	}
	const messageOf$2 = (reason) => reason instanceof Error ? reason.message : String(reason);

// src/host.ts
	const ANSWER_MS = 8e3;
	function refusalOf(reason) {
		if (/^conflict:/.test(reason)) return "conflict";
		if (/^rate-limited:|retry in \d+s/.test(reason)) return "busy";
		if (/^(restricted|forbidden|auth-required|blocked):/.test(reason)) return "denied";
		if (/^invalid:/.test(reason)) return "invalid";
		return "unknown";
	}
	const reasonOf = (error) => {
		if (!(error instanceof Error)) return String(error);
		const { reason } = error;
		return typeof reason === "string" ? reason : error.message;
	};
	function liveOf({ artifacts }, filter) {
		const view = artifacts.sync(filter);
		return {
			subscribe: view.subscribe,
			dispose: view.dispose,
			snapshot() {
				const { status, events, error } = view.snapshot();
				if (status === "loading") return {
					status,
					events
				};
				if (status === "live" || status === "stale") return {
					status: "live",
					events
				};
				return {
					status: "error",
					events,
					error: status === "unsupported" ? "This server doesn't support tasks." : error
				};
			}
		};
	}
	const onChannels = ({ artifacts }, channels, listener) => artifacts.follow(channels, (events) => {
		if (events.some(({ kind }) => kind === 39e3 || kind === 39002)) listener();
	}, listener);
	function portOf(session, channel) {
		const { relayAuthor: relay, viewer } = session;
		const { configArtifactWriter: writer, snapshotRead } = session;
		if (!viewer || !relay || !snapshotRead || !writer) throw new Error("Tasks aren't available in this community.");
		return {
			channel,
			viewer,
			relay,
			live: (filter) => liveOf(session, filter),
			read: (filter, signal) => snapshotRead([filter], { signal }),
			async save(template, signal) {
				const event = await writer.sign({
					...template,
					created_at: Math.floor(Date.now() / 1e3)
				}, signal);
				for (let attempt = 0;; attempt++) try {
					await writer.publish(event, AbortSignal.any([signal, AbortSignal.timeout(ANSWER_MS)]));
					return { event };
				} catch (error) {
					const message = reasonOf(error);
					if (/^duplicate:/.test(message)) return { event };
					const refused = refusalOf(message);
					const refusal = refused === "unknown" && writer.isNotSent?.(error) ? "unsent" : refused;
					if (refusal !== "unknown" || attempt || signal.aborted) return {
						event,
						refusal,
						message
					};
				}
			},
			onChannelChange: (listener) => onChannels(session, [channel], listener)
		};
	}

// src/boards.ts
	const LINGER_MS$1 = 3e4;
	function createBoards(announce) {
		const held = /* @__PURE__ */ new Map();
		const drop = (channel) => {
			const entry = held.get(channel);
			clearTimeout(entry?.closing);
			entry?.board.close();
			held.delete(channel);
		};
		const opened = /* @__PURE__ */ new Map();
		const listeners = /* @__PURE__ */ new Set();
		return {
			use(session, channel) {
				if (held.get(channel)?.session !== session) drop(channel);
				let entry = held.get(channel);
				if (!entry) {
					const board = openBoard(portOf(session, channel), {
						onNext: (task) => announce.next(session, board, channel, task),
						onBlocks: (blocks) => announce.blocks(session, board, channel, blocks),
						onComplete: (complete) => announce.complete(session, board, channel, complete),
						onReopened: (reopened) => announce.reopened(board, reopened),
						tends: true
					});
					entry = {
						board,
						session,
						uses: 0
					};
					held.set(channel, entry);
				}
				const using = entry;
				using.uses++;
				clearTimeout(using.closing);
				return {
					board: using.board,
					done() {
						if (--using.uses || held.get(channel) !== using) return;
						using.closing = setTimeout(() => drop(channel), LINGER_MS$1);
					}
				};
			},
			close() {
				for (const channel of [...held.keys()]) drop(channel);
				listeners.clear();
			},
			openTask: (channel) => opened.get(channel),
			show({ channel, task }) {
				if (task) opened.set(channel, task);
				else opened.delete(channel);
				for (const listener of [...listeners]) listener();
			},
			subscribe(listener) {
				listeners.add(listener);
				return () => void listeners.delete(listener);
			}
		};
	}

// src/links.ts
	const PAGE$1 = "tasks";
	const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
	function linkTo({ channel, task }) {
		const place = `buzz://plugin?id=${PLUGIN_ID}&page=${PAGE$1}&route.channel=${channel}`;
		return task ? `${place}&route.task=${task}` : place;
	}
	const tabOf = (channel) => `${PLUGIN_ID}:${channel}`;
	function channelOfTab(target) {
		const channel = target.slice(PLUGIN_ID.length + 1);
		return target === tabOf(channel) && UUID.test(channel) ? channel : void 0;
	}
	function placeOf(params) {
		if (typeof params !== "object" || !params) return void 0;
		const { channel, task } = params;
		if (typeof channel !== "string" || !UUID.test(channel)) return void 0;
		if (task === void 0) return { channel };
		return typeof task === "string" && UUID.test(task) ? {
			channel,
			task
		} : void 0;
	}
	function placeIn(link) {
		if (!URL.canParse(link)) return void 0;
		const { protocol, host, searchParams } = new URL(link);
		if (protocol !== "buzz:" || host !== "plugin") return void 0;
		if (searchParams.get("id") !== "sumit-m.buzz-tasks") return void 0;
		return placeOf({
			channel: searchParams.get("route.channel"),
			task: searchParams.get("route.task") ?? void 0
		});
	}
	function taskIn(link) {
		const place = placeIn(link);
		return place?.task ? {
			channel: place.channel,
			task: place.task
		} : void 0;
	}
	const ABOUT = /^(?:@(.+) I assigned you )?#\d+: .*\n(\S+)(?:\n\n([\s\S]+))?$/;
	const chatMessage = (task, channel) => `#${task.number}: ${task.title}\n${linkTo({
		channel,
		task: task.id
	})}`;
	const called = (names) => names.map((name) => `@${name}`).join(" ");
	const assignedMessage = (names, task, channel) => `${called(names)} I assigned you ${chatMessage(task, channel)}`;
	const at = ({ id }, channel) => linkTo({
		channel,
		task: id
	});
	function momentText(seconds) {
		const moment = /* @__PURE__ */ new Date(seconds * 1e3);
		const written = (timeZone) => ({
			day: moment.toLocaleDateString("en-GB", {
				weekday: "long",
				day: "numeric",
				month: "long",
				year: "numeric",
				timeZone
			}),
			clock: moment.toLocaleTimeString("en-GB", {
				hour: "2-digit",
				minute: "2-digit",
				timeZone
			})
		});
		const [here, utc] = [written(), written("UTC")];
		if (here.day !== utc.day) return `${here.day} at ${here.clock} (${utc.day} at ${utc.clock} UTC)`;
		return here.clock === utc.clock ? `${here.day} at ${here.clock} UTC` : `${here.day} at ${here.clock} (${utc.clock} UTC)`;
	}
	const LATER = "Set a timer for that time now, then mark the task as scheduled. When the timer goes off, read the task again: if it's still assigned to you and not finished, do it and answer in the task's chat. Otherwise leave it alone.";
	const startsLater = (start) => `Don't start yet. This task starts on ${momentText(start)}. ${LATER}`;
	function startMessage(names, task, was, now, channel, by = []) {
		const { number, start } = task;
		const then = was === void 0 ? "" : momentText(was);
		const text = start === void 0 ? `#${number} no longer has a start date. ${by.length ? `Delete your timer, but don't start yet: ${blockedBy(by)}` : "Delete your timer and start now."}` : start > now ? then ? `#${number} now starts on ${momentText(start)} instead of ${then}. Move your timer to the new time, then mark the task as scheduled again.` : `#${number} now has a start date. ${startsLater(start)}` : was !== void 0 && was <= now ? `#${number} should have started on ${then}. Start it now. If you still have a timer for it, delete it.` : `Start #${number} now${then && ` instead of on ${then}`}. If you set a timer for it, delete it.`;
		return `${called(names)} ${text}\n${at(task, channel)}`;
	}
	const tasksNamed = (tasks) => {
		const numbers = tasks.map(({ number }) => `#${number}`);
		const last = numbers.pop();
		return numbers.length ? `Tasks ${numbers.join(", ")} and ${last}` : `Task ${last}`;
	};
	const blockedBy = (by, where = "here") => `${tasksNamed(by)} ${by.length > 1 ? "have" : "has"} to be finished first. You'll get a message ${where} when ${by.length > 1 ? "they are" : "it is"}.`;
	const heldMessage = (names, { task, by }, channel) => `${called(names)} Don't start Task #${task.number} yet: ${blockedBy(by)}\n${at(task, channel)}`;
	function freedText({ task, by, how }) {
		const [it, was] = [`Task #${task.number}`, tasksNamed(by)];
		const many = by.length > 1;
		if (how === "unlinked") return `${it} is no longer blocked by ${was}, so you can start it now.`;
		if (how === "finished") return `${was} ${many ? "are" : "is"} finished, so you can start ${it} now.`;
		return `${was} ${many ? "are" : "is"} ${how} and no longer ${many ? "block" : "blocks"} ${it}. Confirm that ${it} remains valid without ${was}'s results, then proceed to start it.`;
	}
	const freedMessage = (names, freed, channel) => `${called(names)} ${freedText(freed)}\n${at(freed.task, channel)}`;
	function completeText({ canceled, none, task }) {
		const it = `Task #${task.number}`;
		if (none) return `All subtasks for ${it} were canceled. Check whether the task is still needed.`;
		return `All subtasks for ${it} are complete.${canceled.length ? ` ${tasksNamed(canceled)} ${canceled.length > 1 ? "were" : "was"} canceled.` : ""} Check the combined results to ensure everything works together before finishing the task.`;
	}
	const completeMessage = (names, complete, channel) => `${called(names)} ${completeText(complete)}\n${at(complete.task, channel)}`;
	const againMessage = (names, task, channel) => `${called(names)} #${task.number} starts on ${momentText(task.start)}, but it isn't marked as scheduled yet. Make sure you have a timer for that time, then mark the task as scheduled.\n${at(task, channel)}`;
	const waitingMessage = (name, reason, { id, number }, channel) => `@${name} #${number} is waiting for you: ${reason}\n${linkTo({
		channel,
		task: id
	})}`;
	const waitedMessage = (name, reason, { id, number }, channel) => `@${name} #${number} isn't waiting any more, so it can go on. It waited for: ${reason}\n${linkTo({
		channel,
		task: id
	})}`;
	function messageTask(content) {
		const text = content.trim();
		const about = ABOUT.exec(text);
		const task = taskIn(about?.[2] ?? text.replace(/^<(\S+)>$/, "$1"));
		const [told, more] = [about?.[1]?.split(" @") ?? [], about?.[3]];
		return task && (told.length || !more) ? {
			task,
			told,
			more
		} : void 0;
	}

// src/agent.ts
	const PAGE = 200;
	const MOST = 4096;
	const TOO_MANY = "error: sync set exceeds max_events";
	const CALL_MS = 6e4;
	const UPLOAD_MS = 6e5;
	const MESSAGE = 9;
	const PROFILE = 0;
	const messageOf$1 = (error) => error instanceof Error ? error.message : String(error);
	const REASON = /\b(conflict|duplicate|rate-limited|restricted|forbidden|auth-required|blocked|invalid):.*/s;
	const UNCONFIRMED = /event ([0-9a-f]{64}) unconfirmed/;
	function agentPort(client, relay, channel, signal) {
		const read = (filter, until = signal) => client.query([filter], { signal: until });
		async function readAll(filter) {
			const all = /* @__PURE__ */ new Map();
			for (let offset = 0;; offset += PAGE) {
				const page = await read({
					...filter,
					limit: PAGE,
					offset
				});
				for (const event of page) all.set(event.id, event);
				if (page.length < PAGE) return [...all.values()];
				if (all.size >= MOST) throw new Error(TOO_MANY);
			}
		}
		return {
			channel,
			viewer: client.pubkey,
			relay,
			read,
			live(filter) {
				let set = {
					status: "loading",
					events: []
				};
				const listeners = /* @__PURE__ */ new Set();
				const show = (next) => {
					set = next;
					for (const listener of listeners) listener();
				};
				readAll(filter).then((events) => show({
					status: "live",
					events
				}), (error) => show({
					status: "error",
					events: [],
					error: messageOf$1(error)
				}));
				return {
					snapshot: () => set,
					subscribe(listener) {
						listeners.add(listener);
						return () => void listeners.delete(listener);
					},
					dispose: () => listeners.clear()
				};
			},
			async save(template) {
				signal.throwIfAborted();
				try {
					return { event: await client.publish(template) };
				} catch (error) {
					const said = messageOf$1(error);
					const message = REASON.exec(said)?.[0] ?? said;
					const id = UNCONFIRMED.exec(said)?.[1];
					const event = {
						...template,
						id: id ?? "",
						pubkey: client.pubkey,
						created_at: Math.floor(Date.now() / 1e3)
					};
					const refusal = id ? "unknown" : refusalOf(message);
					return {
						event,
						message,
						refusal: refusal === "unknown" && !id ? "invalid" : refusal
					};
				}
			},
			onChannelChange: () => () => {}
		};
	}
	function calledIn(profile) {
		try {
			const content = JSON.parse(profile.content);
			if (!isObject(content)) return void 0;
			return [content.display_name, content.name].map((name) => typeof name === "string" ? name.trim() : "").find(Boolean);
		} catch {
			return;
		}
	}
	async function atBoard(client, channel, read, work, most = CALL_MS) {
		const relay = client.relayAuthor ?? await client.relayAuthorLookup?.();
		if (!relay) throw new Error("Tasks aren't available in this community.");
		const signal = AbortSignal.any([AbortSignal.timeout(most), ...client.signal ? [client.signal] : []]);
		signal.throwIfAborted();
		const added = [];
		const blocks = [];
		const complete = [];
		const reopened = [];
		const board = openBoard(agentPort(client, relay, channel, signal), {
			onBlocks: (some) => blocks.push(some),
			onComplete: (one) => complete.push(one),
			onReopened: (one) => reopened.push(one),
			onNext: (task) => added.push(task)
		});
		signal.addEventListener("abort", board.close);
		try {
			await new Promise((ready, fail) => {
				const look = () => {
					const { error, status } = board.snapshot();
					if (status === "ready") ready();
					if (status === "error") fail(new Error(error ?? "Unable to load this channel's tasks."));
				};
				signal.addEventListener("abort", () => fail(signal.reason));
				board.subscribe(look);
				look();
			});
			const { found, hasTasks } = board.snapshot();
			if (!found) throw new Error("There is no such channel, or you can't see it.");
			if (!hasTasks) throw new Error("Direct messages have no tasks. Give a channel.");
			return await work({
				board,
				channel,
				viewer: client.pubkey,
				today: dayOf(/* @__PURE__ */ new Date()),
				read,
				added,
				blocks,
				complete,
				reopened,
				async names(pubkeys) {
					const authors = [...new Set(pubkeys)];
					const names = /* @__PURE__ */ new Map();
					for (let from = 0; from < authors.length; from += PAGE) {
						const some = authors.slice(from, from + PAGE);
						const profiles = await client.query([{
							kinds: [PROFILE],
							authors: some,
							limit: some.length
						}], { signal });
						for (const profile of profiles) {
							const name = calledIn(profile);
							if (name) names.set(profile.pubkey, name);
						}
					}
					return names;
				},
				async post(content, to) {
					signal.throwIfAborted();
					const { id } = await client.publish({
						kind: MESSAGE,
						content,
						tags: [
							["h", channel],
							...to?.root ? [[
								"e",
								to.root,
								"",
								"reply"
							]] : [],
							...(to?.mentions ?? []).map((pubkey) => ["p", pubkey])
						]
					});
					return id;
				},
				opener: client.opener ?? "call media_get with its address",
				async attach(path) {
					if (!client.read || !client.upload) throw new Error("Files can't be attached here.");
					const data = await client.read(path);
					if (!data.length) throw new Error(`Nothing saved: ${path} is empty.`);
					signal.throwIfAborted();
					const { dim, sha256, size, type, url } = await client.upload(data, typeOf(data));
					signal.throwIfAborted();
					return {
						name: nameIn(path),
						url,
						type,
						size,
						hash: sha256,
						dim
					};
				}
			});
		} finally {
			signal.removeEventListener("abort", board.close);
			board.close();
		}
	}

// src/chat.ts
	async function newChat(board, channel, task, post) {
		const thread = await post(chatMessage(task, channel));
		if (!await board.messageArrives(thread)) throw new Error("Unable to send the message.");
		if (board.can("editTasks")) await board.editTask(task, { thread });
		return thread;
	}
	async function chatOf(board, channel, task, post) {
		const { thread } = task;
		return thread && await board.hasMessage(thread) ? thread : newChat(board, channel, task, post);
	}
	async function tell$1(board, channel, task, people, message, post) {
		const mentions = people.map(({ pubkey }) => pubkey);
		return board.snapshot().solo ? post(message, { mentions }) : post(message, {
			root: await chatOf(board, channel, task, post),
			mentions
		});
	}
	const handles = (people) => people.map(({ handle }) => handle);
	const blockersNow = (board, task) => {
		const { lanes, tasks } = board.snapshot();
		return isUnstarted(task, lanes) ? blockersOf(task, tasks, lanes) : [];
	};
	async function tellAssigned(board, channel, task, people, post) {
		const { start = 0 } = task;
		const later = start > seconds() && isUnstarted(task, board.snapshot().lanes);
		const blockers = blockersNow(board, task);
		const waits = later || blockers.length ? people.filter(({ agent }) => agent) : [];
		const rest = people.filter((one) => !waits.includes(one));
		const chatting = waits.length && rest.length && !board.snapshot().solo ? {
			...task,
			thread: await chatOf(board, channel, task, post)
		} : task;
		for (const [some, more] of [[rest, ""], [waits, `\n\n${later ? startsLater(start) : `Don't start yet: ${blockedBy(blockers)}`}`]]) if (some.length) await tell$1(board, channel, chatting, some, `${assignedMessage(handles(some), task, channel)}${more}`, post);
	}
	const startConcerns = (board, before, after, isAgent) => before.start !== after.start && isUnstarted(after, board.snapshot().lanes) ? after.assignees.filter((pubkey) => isAgent(pubkey) && before.assignees.includes(pubkey)) : [];
	const tellStart = (board, channel, task, before, agents, post) => tell$1(board, channel, task, agents, startMessage(handles(agents), task, before.start, seconds(), channel, blockersNow(board, task)), post);
	async function tellBlocks(board, channel, { freed, held }, viewer, known, post) {
		const { roster } = board.snapshot();
		const others = (pubkeys) => known(pubkeys.filter((who) => who !== viewer && roster.has(who)));
		const told = [];
		const say = async (task, people, message) => {
			if (!people.length) return;
			await tell$1(board, channel, task, people, message, post);
			told.push(...people);
		};
		for (const one of freed) {
			const people = await others(one.task.assignees);
			await say(one.task, people, freedMessage(handles(people), one, channel));
		}
		for (const one of held) {
			const agents = (await others(one.assignees)).filter(({ agent, pubkey }) => agent && one.task.assignees.includes(pubkey));
			await say(one.task, agents, heldMessage(handles(agents), one, channel));
		}
		return told;
	}
	async function tellComplete(board, channel, complete, viewer, known, post) {
		const { roster } = board.snapshot();
		const people = await known(complete.task.assignees.filter((who) => who !== viewer && roster.has(who)));
		if (people.length) await tell$1(board, channel, complete.task, people, completeMessage(handles(people), complete, channel), post);
		return people;
	}
	async function askAgain(board, channel, task, people, post) {
		const { start } = task;
		const missing = withoutTimer(task, (pubkey) => people.some((one) => one.agent && one.pubkey === pubkey));
		const asked = people.filter(({ pubkey }) => missing.includes(pubkey));
		if (start === void 0 || !asked.length) return;
		await tell$1(board, channel, task, asked, againMessage(handles(asked), {
			...task,
			start
		}, channel), post);
	}
	function concerned(before, after, viewer) {
		const who = after ? after.person : before?.by;
		const known = !!after && after.person === before?.person && after.reason === before?.reason;
		return who && who !== viewer && !known ? who : void 0;
	}
	function tellWaiting(board, channel, task, before, who, post) {
		const { waiting } = task;
		const message = waiting ? waitingMessage(who.handle, waiting.reason, task, channel) : waitedMessage(who.handle, before?.reason ?? "", task, channel);
		return tell$1(board, channel, task, [who], message, post);
	}

// src/overview.ts
	const DUES = [
		"overdue",
		"today",
		"week",
		"none"
	];
	function isDue(day, due, today) {
		switch (due) {
			case "overdue": return !!day && day < today;
			case "today": return day === today;
			case "week": return !!day && day >= today && day <= addDays(today, 7);
			case "none": return !day;
		}
	}
	const NO_LOAD = {
		open: 0,
		doing: 0,
		overdue: 0
	};
	function overviewOf(tasks, lanes, today) {
		const counted = tasks.filter(({ archived }) => !archived).map((task) => ({
			task,
			type: laneFor(lanes, task).type
		})).filter(({ type }) => type !== "canceled");
		const open = counted.filter(({ type }) => type !== "done");
		const loads = /* @__PURE__ */ new Map();
		for (const { task, type } of open) for (const who of task.assignees.length ? task.assignees : [""]) {
			const load = loads.get(who) ?? NO_LOAD;
			loads.set(who, {
				open: load.open + 1,
				doing: load.doing + Number(type === "doing"),
				overdue: load.overdue + Number(isDue(task.due, "overdue", today))
			});
		}
		const dueIn = (due) => open.map(({ task }) => task).filter((task) => isDue(task.due, due, today));
		const overdue = dueIn("overdue");
		return {
			count: (wanted) => counted.filter(({ type }) => type === wanted).length,
			open: open.length,
			overdue: overdue.length,
			waiting: open.map(({ task }) => task).filter(({ waiting }) => waiting),
			dueSoon: [...overdue, ...dueIn("week")].sort((a, b) => (a.due ?? "").localeCompare(b.due ?? "")),
			finished: counted.filter(({ type }) => type === "done").map(({ task }) => task).sort((a, b) => (b.finishedAt ?? b.updatedAt) - (a.finishedAt ?? a.updatedAt)),
			loads,
			progress: (has) => {
				const mine = counted.filter(({ task }) => has(task));
				return {
					done: mine.filter(({ type }) => type === "done").length,
					total: mine.length
				};
			}
		};
	}
	const percentOf = ({ done, total }) => total ? Math.floor(done * 100 / total) : 0;

// src/filters.ts
	const NO_FILTERS = {
		assignees: [],
		kinds: [],
		priorities: [],
		labels: [],
		modules: [],
		dues: []
	};
	const isFiltered = (filters) => Object.values(filters).some((chosen) => chosen.length > 0);
	function startsUnder(filters, viewer, today) {
		const { assignees, dues, kinds, labels, modules, priorities } = filters;
		const one = (chosen, usual) => chosen.includes(usual) ? usual : chosen[0] ?? usual;
		const who = one(assignees, assignees.includes(viewer) ? viewer : "");
		const due = dues.includes("none") ? void 0 : dues.includes("today") ? today : dues.includes("week") ? addDays(today, 7) : void 0;
		return {
			kind: one(kinds, NEW_TASK.kind),
			priority: one(priorities, NEW_TASK.priority),
			module: modules[0],
			labels: labels.slice(0, 1),
			assignees: who ? [who] : [],
			due
		};
	}
	const toggled = (values, value) => values.includes(value) ? values.filter((other) => other !== value) : [...values, value];
	function isFound(task, search) {
		const words = search.toLowerCase().split(/\s+/).filter(Boolean);
		const text = `#${task.number} ${task.title} ${task.notes}`.toLowerCase();
		return words.every((word) => text.includes(word));
	}
	function matches(task, filters, search, { finished, today }) {
		const any = (chosen, has) => !chosen.length || chosen.some(has);
		return isFound(task, search) && any(filters.assignees, (who) => who ? task.assignees.includes(who) : !task.assignees.length) && any(filters.kinds, (kind) => task.kind === kind) && any(filters.priorities, (priority) => task.priority === priority) && any(filters.labels, (id) => task.labels.includes(id)) && any(filters.modules, (id) => task.module === id) && any(filters.dues, (due) => (!finished || due === "none") && isDue(task.due, due, today));
	}
	function orderAt(slot, shown, all) {
		const next = shown[slot];
		if (next) return between(all[all.indexOf(next) - 1]?.order, next.order);
		const last = shown.at(-1) ?? all.at(-1);
		return between(last?.order, last && all[all.indexOf(last) + 1]?.order);
	}

// src/commands.ts
	const EMPTIED = {
		notes: { notes: "" },
		due: { due: void 0 },
		start: {
			start: void 0,
			asked: void 0
		},
		labels: { labels: [] },
		module: { module: void 0 },
		assigned_to: { assignees: [] },
		subtask_of: { parent: void 0 },
		done_when: { doneWhen: "" },
		waiting_reason: { waiting: void 0 },
		waiting_for: { waiting: void 0 }
	};
	const LISTED$1 = 100;
	const NAMED = 40;
	const SAME = .8;
	const ALIKE = .5;
	function text$1(args, name) {
		const value = args[name];
		return typeof value === "string" || typeof value === "number" ? String(value).trim() || void 0 : void 0;
	}
	function texts$1(args, name) {
		const value = args[name];
		const all = (Array.isArray(value) ? value : [value]).flatMap((one) => text$1({ one }, "one") ?? []);
		return all.length ? all : void 0;
	}
	function required(args, name, what) {
		const value = text$1(args, name);
		if (!value) throw new Error(`Give ${name}: ${what}`);
		return value;
	}
	const listed = (names) => names.length > NAMED ? `${names.slice(0, NAMED).join(", ")} and ${names.length - NAMED} more` : names.join(", ") || "none";
	const none = (what, wanted, names) => /* @__PURE__ */ new Error(`No ${what} "${wanted}". There are: ${listed(names)}.`);
	function oneOf(what, all, wanted) {
		const found = all.find((one) => sameName(one, wanted));
		if (!found) throw none(what, wanted, all);
		return found;
	}
	function byName(what, all, wanted) {
		const found = all.find(({ name }) => sameName(name, wanted));
		if (!found) throw none(what, wanted, all.map(({ name }) => name));
		return found;
	}
	function dayIn(value) {
		const day = /* @__PURE__ */ new Date(`${value}T00:00:00Z`);
		if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(day.getTime()) || !day.toISOString().startsWith(value)) throw new Error(`"${value}" isn't a day. Write it as 2026-12-31.`);
		return value;
	}
	const MOMENT = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?\s*(?:(Z|UTC)|([+-]\d{2}):?(\d{2}))?)?$/i;
	function momentIn(value) {
		const [, day, clock = START_CLOCK, utc, hours, minutes] = MOMENT.exec(value) ?? [];
		const zone = utc ? "Z" : hours ? `${hours}:${minutes}` : "";
		const moment = day && momentAt(dayIn(day), `${clock}${zone}`);
		if (!moment) throw new Error(`Unable to read the start date "${value}". Write it as 2026-12-31, which starts at 9:00, or with a time, as 2026-12-31T14:00Z.`);
		return moment;
	}
	const secondsTo = (start) => start - seconds();
	const momentOf = (seconds) => `${(/* @__PURE__ */ new Date(seconds * 1e3)).toISOString().slice(0, 16).replace("T", " ")} UTC`;
	const DOING = {
		addTasks: "add tasks",
		editTasks: "change tasks",
		deleteTasks: "delete tasks"
	};
	function allow({ board }, action) {
		if (board.can(action)) return;
		const { archived, role } = board.snapshot();
		if (archived) throw new Error("This channel is archived.");
		if (!role) throw new Error("You aren't a member of this channel.");
		throw new Error(`Only this channel's owner and admins can ${DOING[action]}.${role === "guest" ? " You are a guest here." : ""}`);
	}
	function taskNamed({ board, channel }, wanted) {
		const { partial, tasks } = board.snapshot();
		const link = taskIn(wanted);
		if (link && link.channel !== channel) throw new Error("That task is in another channel.");
		const number = Number(wanted.replace(/^#/, ""));
		const task = tasks.find((one) => link ? one.id === link.task : one.number === number);
		if (!task) throw new Error(`No task ${link ? "at that link" : `#${wanted.replace(/^#/, "")}`}.${partial ? " It may be finished: this channel has too many tasks to look those up." : ""}`);
		return task;
	}
	const taskGiven = (desk, args) => taskNamed(desk, required(args, "task", "its number or link."));
	async function membersNamed({ board, names, viewer }, wanted) {
		if (wanted.every((name) => sameName(name, "me"))) return [viewer];
		const members = [...board.snapshot().roster].filter(([, role]) => role !== "writer").map(([pubkey]) => pubkey);
		const known = await names(members);
		const found = wanted.map((one) => {
			const name = one.replace(/^@/, "");
			if (sameName(name, "me")) return viewer;
			if (members.includes(name.toLowerCase())) return name.toLowerCase();
			const same = members.filter((member) => sameName(known.get(member) ?? "", name));
			if (same.length > 1) throw new Error(`${same.length} members are named "${name}". Give the public key: ${same.join(" or ")}.`);
			const [member] = same;
			if (!member) throw none("member", name, members.map((pubkey) => known.get(pubkey) ?? pubkey));
			return member;
		});
		return [...new Set(found)];
	}
	const wordsIn = (text) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
	function itemNamed(notes, wanted, done) {
		const items = itemsIn(notes);
		const words = ` ${wordsIn(wanted).join(" ")} `;
		const has = (match) => items.filter(({ text }) => match(` ${wordsIn(text).join(" ")} `));
		const same = has((its) => its === words);
		const found = same.length ? same : has((its) => its.includes(words));
		const names = [...new Set(found.map(({ text }) => text))];
		if (names.length > 1) throw new Error(`"${wanted}" matches ${names.length} checklist items: ${listed(names)}. Use the full text of one.`);
		const item = found.find((one) => one.done !== done) ?? found[0];
		if (!item) throw new Error(`No checklist item matches "${wanted}". Available items: ${listed(items.map(({ text }) => text))}.`);
		return item;
	}
	const TICKS = [["tick", true], ["untick", false]];
	const isTicking = (args) => TICKS.some(([name]) => texts$1(args, name));
	const tickedAs = (args, notes) => TICKS.reduce((all, [name, done]) => (texts$1(args, name) ?? []).reduce((text, item) => ticked(text, itemNamed(text, item, done), done), all), notes);
	async function filesIn({ attach }, args, was) {
		const paths = texts$1(args, "files") ?? [];
		const removed = (texts$1(args, "remove_files") ?? []).map((name) => byName("file", was, name));
		if (!paths.length && !removed.length) return {};
		const names = paths.map(nameIn);
		const twice = names.find((name, at) => names.indexOf(name) !== at);
		if (twice) throw new Error(`Two of these files are named ${twice}. Rename one.`);
		let files = was.filter((file) => !removed.includes(file));
		const over = (/* @__PURE__ */ new Set([...files.map(({ name }) => name), ...names])).size - 20;
		if (over > 0) throw new Error(`File limit reached (${20} per task). Remove at least ${over === 1 ? "1 file" : `${over} files`}, then try again.`);
		for (const path of paths) files = withFile(files, await attach(path));
		return { files };
	}
	const filesLeft = (args, { files }) => texts$1(args, "files") || texts$1(args, "remove_files") ? `Files on the task now: ${listed(files.map(({ name }) => name))}` : "";
	const REASON_LENGTH = 200;
	async function waitingIn(desk, args) {
		const who = text$1(args, "waiting_for");
		const reason = text$1(args, "waiting_reason");
		if (!reason) {
			if (who) throw new Error("Give waiting_reason: one line on what is needed.");
			return;
		}
		if (reason.length > REASON_LENGTH) throw new Error(`Keep waiting_reason to ${REASON_LENGTH} characters. The rest can go in the task's chat.`);
		const [person] = who ? await membersNamed(desk, [who]) : [];
		return {
			person,
			reason: named$1(reason),
			by: desk.viewer
		};
	}
	const inEnglish = (rule) => ruleText(rule, "en-GB");
	function repeatIn({ board }, args, was, now) {
		const words = text$1(args, "repeat");
		const end = text$1(args, "repeat_until");
		if (!words && !end) return {};
		if (words && sameName(words, "never")) return { repeat: void 0 };
		const { due, lane, start } = {
			...was,
			...now
		};
		const today = dayOf(/* @__PURE__ */ new Date((start ?? seconds()) * 1e3));
		const rule = words ? ruleIn(words, today) : was.repeat;
		if (!rule) throw new Error(words ? `Unable to read the repeat "${words}". Write it as "every wednesday", "every 2 weeks on mon, thu", "every month on 30" or "every month on the last day". "never" stops it.` : "This task doesn't repeat yet. Give repeat too.");
		const until = !end ? was.repeat?.until : sameName(end, "never") ? void 0 : dayIn(end);
		const given = {
			...rule,
			until,
			skip: was.repeat?.skip ?? []
		};
		const again = was.next && { next: void 0 };
		if (isStarted({
			lane,
			status: "open"
		}, board.snapshot().lanes)) return {
			...again,
			repeat: repeatingFrom(given, {
				due,
				start
			}, seconds())
		};
		const first = repeating(given, {
			due,
			start
		}, seconds());
		if (until && until < first.repeat.for) throw new Error(`repeat_until (${until}) can't be before the first start date (${first.repeat.for}).`);
		return {
			...again,
			...first
		};
	}
	function startIn({ viewer }, args, was, now) {
		const start = "start" in now ? now.start : was.start;
		const { assignees = was.assignees } = now;
		const due = "due" in now ? now.due : was.due;
		const marks = args.scheduled === true;
		if (start === void 0) {
			if (marks) throw new Error("This task has no start date, so there is nothing to schedule. Leave out scheduled.");
			return {};
		}
		if (due && dayOf(/* @__PURE__ */ new Date(start * 1e3)) > due) throw new Error(`The start date can't be after the due date (${due}).`);
		const moves = start !== was.start;
		if (args.without_notifying === true && (moves || now.assignees)) throw new Error("Not saved: a task with a start date is always announced, so that its agents know to set a timer. Remove without_notifying and try again.");
		if (marks && !assignees.includes(viewer)) throw new Error("You can't mark this task as scheduled, as it isn't assigned to you.");
		return {
			...(moves || now.assignees) && { asked: seconds() },
			...marks && { scheduled: scheduledBy({
				...was,
				assignees,
				start
			}, viewer) }
		};
	}
	async function fieldsIn(desk, args, was) {
		const { labels, lanes, modules } = desk.board.snapshot();
		const cleared = (texts$1(args, "clear") ?? []).map((name) => oneOf("field to clear", Object.keys(EMPTIED), name.replaceAll("-", "_")));
		const title = text$1(args, "title");
		const notes = text$1(args, "notes");
		const laneName = text$1(args, "lane");
		const lane = laneName && byName("lane", lanes.lanes, laneName);
		if (lane && lane.type === "done") throw new Error("To mark it done, use channel_tasks_finish.");
		const kind = text$1(args, "type");
		const priority = text$1(args, "priority");
		const due = text$1(args, "due");
		const start = text$1(args, "start");
		const labelNames = texts$1(args, "labels");
		const module = text$1(args, "module");
		const assigned = texts$1(args, "assigned_to");
		const doneWhen = text$1(args, "done_when");
		const waiting = await waitingIn(desk, args);
		const links = texts$1(args, "blocked_by")?.map((task) => ({
			kind: "blockedBy",
			task: taskNamed(desk, task).id
		}));
		if (links?.some(({ task }) => task === was.id)) throw new Error("A task can't wait for itself.");
		const parent = text$1(args, "subtask_of");
		const refs = texts$1(args, "links")?.map((address) => {
			const ref = refOf(address);
			if (!ref) throw new Error(`"${address}" isn't a web address.`);
			return ref;
		});
		const changes = {
			...Object.assign({}, ...cleared.map((name) => EMPTIED[name])),
			...title && { title: named$1(title) },
			...notes && { notes },
			...isTicking(args) && { notes: tickedAs(args, notes ?? was.notes) },
			...lane && { lane: lane.id },
			...kind && { kind: oneOf("type", KINDS, kind) },
			...priority && { priority: oneOf("priority", PRIORITIES, priority) },
			...due && { due: dayIn(due) },
			...start && { start: momentIn(start) },
			...labelNames && { labels: labelNames.map((name) => byName("label", labels, name).id) },
			...module && { module: byName("module", modules.filter(({ archived }) => !archived), module).id },
			...assigned && { assignees: await membersNamed(desk, assigned) },
			...parent && { parent: taskNamed(desk, parent).id },
			...doneWhen && { doneWhen },
			...waiting && { waiting },
			...links && { links: [...was.links, ...links.filter(({ task }) => !was.links.some((link) => link.kind === "blockedBy" && link.task === task))] },
			...refs && { refs: [...was.refs, ...refs.filter(({ key }) => !was.refs.some((ref) => ref.key === key))] },
			...typeof args.archived === "boolean" && { archived: args.archived }
		};
		const dated = {
			...changes,
			...repeatIn(desk, args, was, changes)
		};
		return {
			...dated,
			...startIn(desk, args, was, dated),
			...await filesIn(desk, args, was.files)
		};
	}
	const calling = ({ viewer }, names) => (pubkey) => pubkey === viewer ? "you" : names.get(pubkey) ?? pubkey.slice(0, 8);
	const waitsFor = ({ person, reason }, name) => `waiting for ${person ? `${name(person)}: ` : ""}${reason}`;
	const startsOf = (start, today) => start > seconds() ? `starts ${momentOf(start)}` : dayOf(/* @__PURE__ */ new Date(start * 1e3)) < today ? `should have started ${momentOf(start)}` : "";
	function lineOf({ board, today }, task, person) {
		const { lanes, tasks } = board.snapshot();
		const lane = laneFor(lanes, task);
		const families = familiesOf(tasks);
		const parent = families.parentOf(task.id);
		const { all, done } = progressOf(families.partsOf(task.id), lanes);
		const about = [
			task.kind === "task" ? "" : task.kind,
			task.priority === "none" ? "" : task.priority,
			task.due ? `due ${task.due}` : "",
			task.due && task.due < today && isUnfinished(lane) ? "overdue" : "",
			task.start && isUnstarted(task, lanes) ? startsOf(task.start, today) : "",
			task.repeat && isUnstarted(task, lanes) ? `repeats ${inEnglish(task.repeat)}` : "",
			parent ? `subtask of #${parent.number}` : "",
			all ? `${done} of ${all} subtasks finished` : "",
			blockedTasks(tasks, lanes).has(task.id) ? "blocked" : "",
			task.waiting ? person ? waitsFor(task.waiting, person) : "waiting" : "",
			task.archived ? "archived" : ""
		].filter(Boolean);
		const title = task.title.replace(/\s+/g, " ");
		return [
			`#${task.number ?? "?"} [${lane.name}] ${title}`,
			about.length ? ` (${about.join(", ")})` : "",
			person && task.assignees.length ? ` - ${task.assignees.map(person).join(", ")}` : ""
		].join("");
	}
	const list = async (desk, args) => {
		const { board, channel, today } = desk;
		const { labels, lanes, modules, partial, tasks } = board.snapshot();
		const laneName = text$1(args, "lane");
		const lane = laneName && byName("lane", lanes.lanes, laneName);
		const type = text$1(args, "type");
		const priority = text$1(args, "priority");
		const label = text$1(args, "label");
		const module = text$1(args, "module");
		const due = text$1(args, "due");
		const who = text$1(args, "assigned_to");
		const archived = args.archived === true;
		const finished = args.finished === true || archived;
		const filters = {
			...NO_FILTERS,
			kinds: type ? [oneOf("type", KINDS, type)] : [],
			priorities: priority ? [oneOf("priority", PRIORITIES, priority)] : [],
			labels: label ? [byName("label", labels, label).id] : [],
			modules: module ? [byName("module", modules, module).id] : [],
			dues: due ? [oneOf("due filter", DUES, due)] : [],
			assignees: !who ? [] : sameName(who, "nobody") ? [""] : await membersNamed(desk, [who])
		};
		const place = (task) => lanes.lanes.indexOf(laneFor(lanes, task));
		const found = tasks.filter((task) => {
			const its = laneFor(lanes, task);
			const over = !isUnfinished(its);
			return task.archived === archived && (lane ? its === lane : finished || !over) && matches(task, filters, text$1(args, "search") ?? "", {
				finished: over,
				today
			});
		}).sort((a, b) => place(a) - place(b));
		const shown = found.slice(0, LISTED$1);
		const person = calling(desk, await desk.names(shown.flatMap(({ assignees, waiting }) => [...assignees, ...waiting?.person ? [waiting.person] : []])));
		return [
			shown.map((task) => lineOf(desk, task, person)).join("\n") || "No tasks like that.",
			found.length > LISTED$1 ? `And ${found.length - LISTED$1} more: filter to see them.` : "",
			partial && (finished || lane && !isUnfinished(lane)) ? "This channel has too many tasks to list the finished ones." : "",
			`Lanes: ${lanes.lanes.map(({ name }) => name).join(", ")}`,
			`Board: ${linkTo({ channel })}`
		].filter(Boolean).join("\n\n");
	};
	const RELATED$1 = {
		blockedBy: "Blocked by",
		blocks: "Blocks",
		relates: "Related to"
	};
	function repeatsOf(repeat) {
		const { skip, until } = repeat;
		return `${[
			inEnglish(repeat),
			...until ? [`until ${until}`] : [],
			...skip.length ? [`but not on ${listed(skip)}`] : []
		].join(", ")}. The next one is added when this one starts.`;
	}
	const dayAt = (seconds) => (/* @__PURE__ */ new Date(seconds * 1e3)).toISOString().slice(0, 10);
	const show = async (desk, args) => {
		const { board, channel, opener, read, viewer } = desk;
		const { labels, lanes, modules, solo, tasks } = board.snapshot();
		const task = taskGiven(desk, args);
		read.set(task.id, task);
		const { waiting } = task;
		const person = calling(desk, await desk.names([
			...task.assignees,
			...familiesOf(tasks).partsOf(task.id).flatMap(({ assignees }) => assignees),
			task.createdBy,
			...(waiting ? [waiting.by, waiting.person ?? ""] : []).filter(Boolean)
		]));
		const nameOf = (id, all) => all.find((one) => one.id === id)?.name;
		const relations = relationsOf(task, tasks);
		const families = familiesOf(tasks);
		const parent = families.parentOf(task.id);
		const parts = families.partsOf(task.id);
		const next = tasks.find(({ previous }) => previous === task.id);
		const blockers = task.assignees.includes(viewer) && isUnstarted(task, lanes) ? blockersOf(task, tasks, lanes) : [];
		const lines = [
			["Assigned to", task.assignees.map(person).join(", ") || "nobody"],
			["Subtask of", parent && lineOf(desk, parent)],
			["Subtasks", parts.length && ["", ...parts.map((part) => `- ${lineOf(desk, part, person)}`)].join("\n")],
			["Waiting for", waiting && `${waiting.person ? `${person(waiting.person)}: ` : ""}${waiting.reason} (asked by ${person(waiting.by)})`],
			["Start date", task.start && `${momentOf(task.start)}${task.start > seconds() ? `, in ${secondsTo(task.start)} seconds. Don't start before then.` : ""}`],
			["Repeats", task.repeat && !task.next && repeatsOf(task.repeat)],
			["Next one", next && lineOf(desk, next)],
			["Timers set by", task.scheduled.filter((timer) => timer.for === task.start).map(({ by }) => person(by)).join(", ")],
			["Done when", task.doneWhen],
			["Why it's done", task.evidence],
			["Labels", task.labels.flatMap((id) => nameOf(id, labels) ?? []).join()],
			["Module", task.module && nameOf(task.module, modules)],
			...RELATIONS.map((kind) => [RELATED$1[kind], relations.flatMap((relation) => {
				const other = relation.kind === kind && tasks.find(({ id }) => id === relation.task);
				return other ? [lineOf(desk, other)] : [];
			}).join("; ")]),
			["Links", task.refs.flatMap((ref) => {
				const address = addressOf(ref);
				return address ? [ref.title ? `${ref.title} ${address}` : address] : [];
			}).join(", ")],
			["Files", task.files.length ? [
				"",
				...task.files.map(({ name, size, type, url }) => `- ${name} (${type === "application/octet-stream" ? "" : `${type}, `}${sizeText(size)}): ${url}`),
				`To open one, ${opener}.`
			].join("\n") : void 0],
			["Chat", task.thread && `thread ${task.thread} in channel ${channel}`],
			["Added", `by ${person(task.createdBy)} on ${dayAt(task.createdAt)}`],
			["Link", linkTo({
				channel,
				task: task.id
			})],
			["Notes", task.notes && `\n${task.notes}`]
		];
		return [
			lineOf(desk, task),
			...blockers.length ? [`Don't start yet: ${blockedBy(blockers, solo ? "in this chat" : "in the task's chat")}`] : [],
			...lines.flatMap(([name, value]) => value ? [`${name}: ${value}`] : [])
		].join("\n");
	};
	function likeness(a, b) {
		const [mine, theirs] = [a, b].map((title) => new Set(wordsIn(title)));
		const shared = [...mine].filter((word) => theirs.has(word)).length;
		return shared / (mine.size + theirs.size - shared || 1);
	}
	function refuseTwin(desk, { parent, title }, confirmed) {
		const { lanes, tasks } = desk.board.snapshot();
		const isFamily = (task) => !!parent && (task.id === parent || task.parent === parent);
		const [twin] = tasks.filter((task) => !task.archived && isUnfinished(laneFor(lanes, task))).map((task) => ({
			task,
			like: likeness(task.title, title)
		})).filter(({ like, task }) => like >= (isFamily(task) ? SAME : ALIKE)).sort((a, b) => b.like - a.like);
		if (!twin) return;
		const line = lineOf(desk, twin.task);
		if (twin.like >= SAME) throw new Error(confirmed ? `Not added: ${line} has the same title. Give yours one that tells them apart.` : `Not added, as this task exists already: ${line}. Use it instead.`);
		if (!confirmed) throw new Error(`Not added, as it may be the same as ${line}. Ask whoever asked you before adding it.`);
	}
	async function tell(desk, args, task, before) {
		const { board, channel, post, viewer } = desk;
		const isAgent = (pubkey) => board.snapshot().roster.get(pubkey) === "bot";
		const given = args.without_notifying === true ? [] : task.assignees.filter((pubkey) => pubkey !== viewer && !before.assignees.includes(pubkey));
		const asked = concerned(before.waiting, task.waiting, viewer);
		const waits = asked && board.snapshot().roster.has(asked) ? asked : void 0;
		const moved = startConcerns(board, before, task, isAgent).filter((pubkey) => pubkey !== viewer);
		if (!given.length && !moved.length && !waits) return "";
		const names = await desk.names([
			...given,
			...moved,
			...waits ? [waits] : []
		]);
		const toldOf = (pubkey) => ({
			pubkey,
			handle: names.get(pubkey) ?? pubkey.slice(0, 8),
			agent: isAgent(pubkey)
		});
		const people = given.map(toldOf);
		const agents = moved.map(toldOf);
		const everyone = [
			...people,
			...agents,
			...waits ? [toldOf(waits)] : []
		];
		const told = [...new Set(everyone.map(({ handle }) => handle))].join(", ");
		try {
			const { solo } = board.snapshot();
			const chatting = solo ? task : {
				...task,
				thread: await chatOf(board, channel, task, post)
			};
			if (people.length) await tellAssigned(board, channel, chatting, people, post);
			if (agents.length) await tellStart(board, channel, chatting, before, agents, post);
			if (waits) {
				const who = toldOf(waits);
				await tellWaiting(board, channel, chatting, before.waiting, who, post);
			}
			return `Told ${told} in ${solo ? "this chat" : "the task's chat"}.`;
		} catch {
			return `Saved, but unable to send the message to ${told}.`;
		}
	}
	async function tellFreed(desk) {
		const { board, channel, post, viewer } = desk;
		const { roster, solo } = board.snapshot();
		const lines = [];
		for (const blocks of desk.blocks.splice(0)) {
			for (const freed of blocks.freed) if (freed.task.assignees.includes(viewer)) lines.push(freedText(freed));
			const known = async (pubkeys) => {
				const names = await desk.names(pubkeys);
				return pubkeys.map((pubkey) => ({
					pubkey,
					handle: names.get(pubkey) ?? pubkey.slice(0, 8),
					agent: roster.get(pubkey) === "bot"
				}));
			};
			const numbers = [...blocks.freed, ...blocks.held].map(({ task }) => `#${task.number}`).join(", ");
			try {
				const told = await tellBlocks(board, channel, blocks, viewer, known, post);
				const who = [...new Set(told.map(({ handle }) => handle))].join(", ");
				if (who) lines.push(`Told ${who} in ${solo ? "this chat" : `the chat of ${numbers}`}.`);
			} catch {
				lines.push(`Saved, but unable to send the message about ${numbers}.`);
			}
		}
		return lines;
	}
	async function tellParents(desk) {
		const { board, channel, complete, post, reopened, viewer } = desk;
		const { lanes, roster, solo } = board.snapshot();
		const lines = reopened.map(({ parent: { now } }) => `Task #${now.number} was finished. It moved back to ${laneFor(lanes, now).name}, as it has an unfinished subtask again.`);
		for (const one of complete.splice(0)) {
			const { assignees, number } = one.task;
			if (assignees.includes(viewer)) lines.push(completeText(one));
			try {
				const told = await tellComplete(board, channel, one, viewer, async (pubkeys) => {
					const names = await desk.names(pubkeys);
					return pubkeys.map((pubkey) => ({
						pubkey,
						handle: names.get(pubkey) ?? pubkey.slice(0, 8),
						agent: roster.get(pubkey) === "bot"
					}));
				}, post);
				if (told.length) lines.push(`Told ${told.map(({ handle }) => handle).join(", ")} in ${solo ? "this chat" : `the chat of #${number}`} that all its subtasks are complete.`);
			} catch {
				lines.push(`Saved, but unable to send the message about #${number}.`);
			}
		}
		return lines;
	}
	const lanesOfParts = ({ board }, parts) => {
		const { lanes } = board.snapshot();
		const names = parts.map((part) => `#${part.number} (${laneFor(lanes, part).name})`);
		const last = names.pop();
		return names.length ? `${names.join(", ")} and ${last}` : `${last}`;
	};
	function unfinishedText(desk, { number }, parts) {
		const it = `Task #${number}`;
		const named = lanesOfParts(desk, parts);
		return parts.length > 1 ? `${it} can't be finished yet: subtasks ${named} aren't finished. Wait for them, or finish one yourself if you've checked that its work is done. If a subtask is no longer needed, cancel it. If it's still needed, but not for ${it}, remove it from ${it} and it becomes a separate task.` : `${it} can't be finished yet: subtask ${named} isn't finished. Wait for it, or finish it yourself if you've checked that its work is done. If it's no longer needed, cancel it. If it's still needed, but not for ${it}, remove it from ${it} and it becomes a separate task.`;
	}
	const openOf = ({ board }, { id }) => {
		const { lanes, tasks } = board.snapshot();
		return openParts(id, familiesOf(tasks), lanes);
	};
	function aboutWaiting(desk, task, before) {
		const { lanes, solo, tasks } = desk.board.snapshot();
		const parent = familiesOf(tasks).parentOf(task.id);
		const given = task.parent !== before.parent || task.assignees.some((who) => !before.assignees.includes(who));
		if (!parent?.assignees.includes(desk.viewer) || !given) return "";
		if (!task.assignees.some((who) => who !== desk.viewer)) return "";
		return isUnfinished(laneFor(lanes, task)) ? `You'll get a message in ${solo ? "this chat" : `Task #${parent.number}'s chat`} when all its subtasks are finished or canceled. Don't wait or check until then.` : "";
	}
	function aboutLeft(desk, task, before) {
		const { lanes } = desk.board.snapshot();
		const canceled = (one) => laneFor(lanes, one).type === "canceled";
		const parts = openOf(desk, task);
		if (!canceled(task) || canceled(before) || !parts.length) return "";
		return parts.length > 1 ? `Its subtasks ${lanesOfParts(desk, parts)} aren't finished. Cancel those that are no longer needed.` : `Its subtask ${lanesOfParts(desk, parts)} isn't finished. Cancel it if it's no longer needed.`;
	}
	function aboutBlockers({ board }, task, before) {
		const { lanes, tasks } = board.snapshot();
		if (!(isUnfinished(laneFor(lanes, task)) && isStarted(task, lanes)) || before && isStarted(before, lanes)) return "";
		const by = blockersOf(task, tasks, lanes).map((one) => `Task #${one.number} (${laneFor(lanes, one).name})`);
		return by.length ? `Task #${task.number} is still blocked by ${by.join(" and ")}. Unless you were asked to start anyway, move it back and wait.` : "";
	}
	function aboutTimer({ board, viewer }, args, task) {
		const { number, start = 0 } = task;
		if (start <= seconds() || !isUnstarted(task, board.snapshot().lanes)) return "";
		if (args.scheduled === true) return `#${number} starts in ${secondsTo(start)} seconds. If your timer counts seconds, make sure it has that many left.`;
		return withoutTimer(task, (pubkey) => pubkey === viewer).length ? `#${number} is assigned to you and starts on ${momentOf(start)}, in ${secondsTo(start)} seconds. Don't start yet: set a timer for that time, then mark it as scheduled.` : "";
	}
	function aboutNextTimer({ board, viewer }, task, next, isNew) {
		const { number, start = 0 } = next;
		if (start <= seconds() || !isUnstarted(next, board.snapshot().lanes)) return "";
		if (!withoutTimer(next, (pubkey) => pubkey === viewer).length) return "";
		const when = `It starts on ${momentOf(start)}, in ${secondsTo(start)} seconds, and nobody starts it without a timer.`;
		return isNew ? `#${number} is assigned to you as well. ${when} Before you go on with #${task.number}, set a timer for that time and mark #${number} as scheduled.` : `You haven't set a timer for #${number}, the next one, yet. ${when} Set one for that time now and mark #${number} as scheduled.`;
	}
	async function nextUp(desk, task, before) {
		const isNext = ({ previous }) => previous === task.id;
		const added = desk.added.find(isNext);
		if (added) return [
			`Added the next one: ${lineOf(desk, added)}`,
			await tell(desk, {}, added, NEW_TASK),
			aboutNextTimer(desk, task, added, true)
		];
		if (task.next && !before?.next) return [`Unable to add the next task for repeating task #${task.number}. No action is needed: it will be added automatically the next time someone opens this channel's tasks.`];
		const next = desk.board.snapshot().tasks.find(isNext);
		return next ? [aboutNextTimer(desk, task, next, false)] : [];
	}
	const add$1 = async (desk, args) => {
		allow(desk, "addTasks");
		const title = named$1(required(args, "title", "what has to be done."));
		const main = text$1(args, "subtask_of");
		refuseTwin(desk, {
			title,
			parent: main && taskNamed(desk, main).id
		}, args.confirmed_different === true);
		const fields = await fieldsIn(desk, args, NEW_TASK);
		const task = await desk.board.addTask({
			...fields,
			title
		});
		return [
			`Added ${lineOf(desk, task)}`,
			linkTo({
				channel: desk.channel,
				task: task.id
			}),
			filesLeft(args, task),
			await tell(desk, args, task, NEW_TASK),
			aboutTimer(desk, args, task),
			aboutBlockers(desk, task, void 0),
			aboutWaiting(desk, task, NEW_TASK),
			...await tellFreed(desk),
			...await tellParents(desk),
			...await nextUp(desk, task)
		].filter(Boolean).join("\n");
	};
	const FIELD = {
		kind: "type",
		doneWhen: "done when",
		parent: "subtask of",
		start: "start date",
		waiting: "waiting for"
	};
	async function save(desk, task, changesTo, { forAll = false, onlyTicks = false } = {}) {
		const { board, read } = desk;
		const seen = read.get(task.id) ?? task;
		const base = {
			...seen,
			files: task.files,
			...onlyTicks && { notes: task.notes }
		};
		const changes = await changesTo(base);
		if (!Object.keys(changes).length) throw new Error("Nothing to change: give the fields to change.");
		const result = await board.editTask(base, changes, forAll);
		if (result.status === "saved") {
			const notes = onlyTicks ? mergedNotes(task.notes, changes.notes ?? "", seen.notes) : void 0;
			if (read.has(task.id)) read.set(task.id, {
				...seen,
				...changes,
				...onlyTicks && { notes: notes ?? seen.notes }
			});
			return {
				task: result.task,
				changes
			};
		}
		const { fields, task: theirs } = result;
		read.set(task.id, {
			...seen,
			...Object.fromEntries(fields.map((field) => [field, theirs[field]]))
		});
		const { lanes, modules, tasks } = board.snapshot();
		const parent = tasks.find(({ id }) => id === theirs.parent);
		const now = (field) => field === "lane" ? laneFor(lanes, theirs).name : field === "parent" ? parent && `#${parent.number}` : field === "module" ? modules.find(({ id }) => id === theirs.module)?.name : field === "waiting" ? theirs.waiting?.reason : field === "start" ? theirs.start && momentOf(theirs.start) : theirs[field];
		throw new Error([
			`Not saved: someone else changed #${theirs.number} since you read it. It now has:`,
			...fields.map((field) => `${FIELD[field] ?? field}: ${now(field) || "nothing"}`),
			"Work that into yours, then try again."
		].join("\n"));
	}
	async function changeNext(desk, started, next, changes) {
		const copied = forNext(changes, seconds());
		if (!copied) return [];
		const { task } = await save(desk, next, async () => copied, { forAll: true });
		return [
			`Changed in #${task.number} too, and with it in all later ones.`,
			await tell(desk, {}, task, next),
			aboutNextTimer(desk, started, task, false)
		];
	}
	const REPEATS = ["repeat", "repeat_until"];
	const edit = async (desk, args) => {
		allow(desk, "editTasks");
		const { lanes, tasks } = desk.board.snapshot();
		const before = taskGiven(desk, args);
		const newest = newestOf(before, tasks);
		const next = newest && newest !== before && isUnstarted(newest, lanes) ? newest : void 0;
		if (next && REPEATS.some((name) => text$1(args, name))) {
			const [repeat, repeat_until] = REPEATS.map((name) => args[name]);
			const its = {
				repeat,
				repeat_until,
				task: String(next.number)
			};
			const rest = {
				...args,
				repeat: void 0,
				repeat_until: void 0
			};
			const changed = await edit(desk, its);
			const more = Object.entries(rest).some(([name, value]) => !["task", "channel"].includes(name) && (value === true || texts$1({ value }, "value")));
			return [
				`#${before.number} has already started, so its repeat was changed on the next one:`,
				changed,
				...more ? [await edit(desk, rest)] : []
			].join("\n");
		}
		const forAll = args.later_too === true;
		if (forAll && !next && !before.repeat && !text$1(args, "repeat")) throw new Error("This task doesn't repeat, so there are no later ones. Leave out later_too.");
		const { changes, task } = await save(desk, before, (base) => fieldsIn(desk, args, base), {
			forAll,
			onlyTicks: isTicking(args) && !text$1(args, "notes")
		});
		return [
			`Saved ${lineOf(desk, task)}`,
			filesLeft(args, task),
			await tell(desk, args, task, before),
			aboutTimer(desk, args, task),
			aboutBlockers(desk, task, before),
			aboutWaiting(desk, task, before),
			aboutLeft(desk, task, before),
			...await tellFreed(desk),
			...await tellParents(desk),
			...forAll && next ? await changeNext(desk, task, next, changes) : await nextUp(desk, task, before)
		].filter(Boolean).join("\n");
	};
	const finish = async (desk, args) => {
		allow(desk, "editTasks");
		const { lanes } = desk.board.snapshot();
		const before = taskGiven(desk, args);
		const evidence = named$1(required(args, "evidence", "one line on why it's done."));
		const done = lanes.lanes.find(({ type }) => type === "done");
		const isDone = laneFor(lanes, before).type === "done";
		const parts = openOf(desk, before);
		if (!isDone && parts.length) throw new Error(unfinishedText(desk, before, parts));
		const { task } = await save(desk, before, async ({ files }) => ({
			evidence,
			...!isDone && done && { lane: done.id },
			...await filesIn(desk, args, files)
		}));
		const open = itemsIn(task.notes).filter((item) => !item.done);
		return [
			`Finished ${lineOf(desk, task)}`,
			filesLeft(args, task),
			open.length ? `Still unticked in the task's checklist: ${listed(open.map((item) => item.text))}` : "",
			...await tellFreed(desk),
			...await tellParents(desk),
			...await nextUp(desk, task, before)
		].filter(Boolean).join("\n");
	};
	const remove = async (desk, args) => {
		allow(desk, "deleteTasks");
		const task = taskGiven(desk, args);
		await desk.board.deleteTask(task.id);
		return [
			`Deleted ${lineOf(desk, task)}`,
			...await tellFreed(desk),
			...await tellParents(desk)
		].join("\n");
	};

// src/tools.ts
	const INSTRUCTIONS = "Each channel has a task board, shared by its people and agents. Read and change its tasks with the channel_tasks_* tools.";
	const text = (description) => ({
		type: "string",
		...description && { description }
	});
	const texts = (description) => ({
		type: "array",
		items: { type: "string" },
		description
	});
	const yes = (description) => ({
		type: "boolean",
		description
	});
	const choice = (values, description) => ({
		type: "string",
		enum: values,
		...description && { description }
	});
	const channel = text("A channel's id. Default: the channel you're working in.");
	const task = text("Its number, such as 12, or its link.");
	const files = texts("Local files to attach, by path: finished work, or something others need in order to help, such as a long log. Don't attach working files. Never attach secrets: anyone in the community with a file's address can open it. A file with the same name replaces the one on the task.");
	const fields = {
		title: text(),
		notes: text("Markdown."),
		lane: text("Its name."),
		type: choice(KINDS),
		priority: choice(PRIORITIES),
		due: text("A day, as 2026-12-31."),
		start: text("When work should start, and not before: 2026-12-31, which starts at 9:00, or with a time, 2026-12-31T14:00Z. Assigned agents are asked to set a timer."),
		repeat: text("Makes the task repeat: \"every wednesday\", \"every 2 weeks on mon, thu\", \"every month on 30\" or \"every month on the last day\". Starting one adds the next by itself, so don't add those yourself. \"never\" stops it."),
		repeat_until: text("The last day one may start on, as 2026-12-31, or \"never\". Leave out to go on without end."),
		labels: texts("Names of the channel's labels. Replaces those it has."),
		module: text("Its name."),
		assigned_to: texts("Names of channel members, or \"me\". Replaces who it's assigned to now."),
		without_notifying: yes("Assign without telling people. Otherwise they're told in the task's chat."),
		done_when: text("One line on what finished looks like."),
		waiting_reason: text("The task can't go on without this: a question, or what has to come. One line."),
		waiting_for: text("Whom it waits for: a channel member's name. They're asked in the task's chat. Leave out for something outside the channel."),
		blocked_by: texts("Tasks to finish first, by number. Added to those it has."),
		links: texts("Web addresses, such as a pull request. Added to those it has."),
		files
	};
	const SPLITTING = `The number of the main task this is a part of.

Split a task when it's too big to do in one go and its parts can be finished separately: by different people or agents, at the same time, or because someone wants to follow each part on the board.

Don't split small tasks, or steps you do yourself one after the other. Put those in a checklist in the notes.

How to split: if you're in charge of the main task, assign it to yourself first, because its assignee gets a message when all subtasks are finished. Then add one subtask for each part. Whoever does it may not know the rest, so give it a clear title, what they need to know in the notes, and done_when. Assign it to whoever should do it. If a part needs the result of another, set blocked_by. Subtasks can't have subtasks.`;
	function operation(name, description, properties, required, command) {
		return {
			name,
			description,
			properties: {
				channel,
				...properties
			},
			required,
			async run(client, context, args, read) {
				const given = typeof args.channel === "string" && args.channel.trim();
				const linked = typeof args.task === "string" && placeIn(args.task.trim())?.channel;
				const at = given || linked || context.channel;
				if (!at) throw new Error("Which channel? Give channel, its id.");
				const most = args.files ? UPLOAD_MS : void 0;
				return atBoard(client, at, read, (desk) => command(desk, args), most);
			}
		};
	}
	const OPERATIONS = [
		operation("list", "List a channel's open tasks (number, lane, title, priority, dates, assignees). Filter to narrow.", {
			search: text("Words in the title or notes, or a number."),
			lane: text("Its name."),
			assigned_to: text("A member's name, \"me\" or \"nobody\"."),
			type: fields.type,
			priority: fields.priority,
			label: text("Its name."),
			module: text("Its name."),
			due: choice(DUES, "\"week\": today and the next seven days."),
			finished: yes("Also list done and canceled tasks."),
			archived: yes("List archived tasks instead.")
		}, [], list),
		operation("show", "Show one task in full: \"done when\", notes, files, linked tasks, chat. Read before starting a task.", { task }, ["task"], show),
		operation("add", "Add a task. If an open task looks the same, nothing is added and that task is named: tell the requester, and add yours only if they say it differs. To split a big task into subtasks, read what subtask_of says first.", {
			...fields,
			subtask_of: text(SPLITTING),
			confirmed_different: yes("Only after the person who asked said it's not the same task.")
		}, ["title"], add$1),
		operation("edit", "Change only the fields given. Move a task to In progress before starting; if the finished work needs a look, move it to Review and tell the reviewer. If blocked, set waiting_reason (and waiting_for if it's on a channel member); clear both when you resume. To mark done, use channel_tasks_finish.", {
			task,
			...fields,
			subtask_of: text("Makes it a subtask of that task, by number. To make it a separate task again, clear this field."),
			remove_files: texts("Names of files to remove from the task."),
			tick: texts("Checklist items in the notes to tick, matched by their text."),
			untick: texts("Checklist items in the notes to untick, matched by their text."),
			clear: {
				type: "array",
				items: choice(Object.keys(EMPTIED)),
				description: "Fields to empty."
			},
			later_too: yes("For a repeating task: make these changes in all later ones too, as when someone says \"from now on\". Otherwise only this one changes."),
			scheduled: yes("true once you've set a timer for the task's start date. Don't use waiting_reason for that."),
			archived: yes("true archives it, false brings it back.")
		}, ["task"], edit),
		operation("finish", "Mark a task done. Check its \"done when\" first, and give a one-line reason, e.g. the merged pull request.", {
			task,
			evidence: text("One line on why it's done."),
			files
		}, ["task", "evidence"], finish),
		operation("delete", "Delete a task. Usually owner and admins only. To keep a task but put it away, archive it with channel_tasks_edit.", { task }, ["task"], remove)
	];
	const reads = /* @__PURE__ */ new Map();
	const TOOLS = OPERATIONS.map(({ description, name, properties, required, run }) => ({
		name: `channel_tasks_${name}`,
		description,
		inputSchema: {
			type: "object",
			properties,
			required,
			additionalProperties: false
		},
		async call(client, context, args) {
			const reader = [
				client.key,
				context.channel,
				context.root
			].join();
			const read = reads.get(reader) ?? /* @__PURE__ */ new Map();
			reads.set(reader, read);
			return run(client, context, args, read);
		}
	}));
	function addTools(agents) {
		for (const one of TOOLS) agents.addTool(one);
		agents.addInstructions({
			id: "tasks",
			text: INSTRUCTIONS
		});
	}

// src/ui/announce.ts
	const postIn = ({ messages }, channel) => async (content, to) => {
		const id = to?.root ? messages?.reply(channel, to.root, content, to.mentions) : messages?.send(channel, content, to?.mentions);
		if (!id) throw new Error("Unable to send the message.");
		return id;
	};
	async function toldIn({ profiles }, board, pubkeys) {
		if (pubkeys.length) await profiles.ensure(pubkeys).catch(() => {});
		const { roster } = board.snapshot();
		return pubkeys.map((pubkey) => {
			const profile = profiles.snapshot().get(pubkey);
			return {
				pubkey,
				handle: profile?.name ?? pubkey.slice(0, 8),
				agent: roster.get(pubkey) === "bot" || !!profile?.isAgent
			};
		});
	}
	const announceBlocks = (session, board, channel, blocks) => tellBlocks(board, channel, blocks, session.viewer ?? "", (pubkeys) => toldIn(session, board, pubkeys), postIn(session, channel));
	const announceComplete = (session, board, channel, complete) => tellComplete(board, channel, complete, session.viewer ?? "", (pubkeys) => toldIn(session, board, pubkeys), postIn(session, channel));
	async function announceNext(session, board, channel, task) {
		const others = task.assignees.filter((pubkey) => pubkey !== session.viewer);
		if (!others.length) return;
		await tellAssigned(board, channel, task, await toldIn(session, board, others), postIn(session, channel)).catch(() => {});
	}

// src/ui/icons.tsx
/*! Tabler's icons (MIT License, Copyright (c) 2020-2026 Paweł Kuna), and three of our
	* own: the board, as on icon.svg, the half-filled circle of work in progress
	* and the bars of a priority. */
	const GRID = "M4 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1zM14 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1zM4 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1zM14 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z";
	const PATHS = {
		alert: "M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0M12 8v4M12 16h.01",
		archive: "M3 6a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-10M10 12h4",
		arrow: "M5 12h14M5 12l6 6M5 12l6 -6",
		back: "M15 6l-6 6l6 6",
		board: "M3 5a1 1 0 0 1 1 -1h3a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-3a1 1 0 0 1 -1 -1zM11 5a1 1 0 0 1 1 -1h3a1 1 0 0 1 1 1v5a1 1 0 0 1 -1 1h-3a1 1 0 0 1 -1 -1zM12 17l3 3l6 -6",
		bug: "M9 9v-1a3 3 0 0 1 6 0v1M8 9h8a6 6 0 0 1 1 3v3a5 5 0 0 1 -10 0v-3a6 6 0 0 1 1 -3M3 13h4M17 13h4M12 20v-6M4 19l3.35 -2M20 19l-3.35 -2M4 7l3.75 2.4M20 7l-3.75 2.4",
		calendar: "M4 7a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2zM16 3v4M8 3v4M4 11h16",
		caret: "M6 9l6 6l6 -6",
		chart: "M3 13a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1zM15 9a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v10a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1zM9 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1zM4 20h14",
		chat: "M3 20l1.3 -3.9c-2.324 -3.437 -1.426 -7.872 2.1 -10.374c3.526 -2.501 8.59 -2.296 11.845 .48c3.255 2.777 3.695 7.266 1.029 10.501c-2.666 3.235 -7.615 4.215 -11.574 2.293l-4.7 1",
		check: "M5 12l5 5l10 -10",
		checkbox: "M9 11l3 3l8 -8M20 12v6a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2h9",
		checklist: "M3.5 5.5l1.5 1.5l2.5 -2.5M3.5 11.5l1.5 1.5l2.5 -2.5M3.5 17.5l1.5 1.5l2.5 -2.5M11 6h9M11 12h9M11 18h9",
		clock: "M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0M12 7v5l3 3",
		clockAlert: "M20.986 12.502a9 9 0 1 0 -5.973 7.98M12 7v5l3 3M19 16v3M19 22v.01",
		clockAsk: "M20.975 11.33a9 9 0 1 0 -5.717 9.06M12 7v5l2 2M19 22v.01M19 19a2.003 2.003 0 0 0 .914 -3.782a1.98 1.98 0 0 0 -2.414 .483",
		clockCheck: "M20.942 13.021a9 9 0 1 0 -9.407 7.967M12 7v5l3 3M15 19l2 2l4 -4",
		completed: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M9 12l2 2l4 -4",
		display: "M12 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M4 6h8M16 6h4M6 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M4 12h2M10 12h10M15 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M4 18h11M19 18h1",
		copy: "M7 9.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667zM4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1",
		details: "M13 5h8M13 9h5M13 15h8M13 19h5M3 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1zM3 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z",
		download: "M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2M7 11l5 5l5 -5M12 4v12",
		dots: "M4 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M18 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
		feature: "M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3l5.8 1.9l-5.8 1.9a2 2 0 0 0 -1.3 1.3l-1.9 5.8l-1.9 -5.8a2 2 0 0 0 -1.3 -1.3l-5.8 -1.9l5.8 -1.9a2 2 0 0 0 1.3 -1.3z",
		file: "M14 3v4a1 1 0 0 0 1 1h4M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2",
		filter: "M4 6h16M6 12h12M9 18h6",
		forward: "M9 6l6 6l-6 6",
		hand: "M8 13v-7.5a1.5 1.5 0 0 1 3 0v6.5M11 5.5v-2a1.5 1.5 0 1 1 3 0v8.5M14 5.5a1.5 1.5 0 0 1 3 0v6.5M17 7.5a1.5 1.5 0 0 1 3 0v8.5a6 6 0 0 1 -6 6h-2h.208a6 6 0 0 1 -5.012 -2.7a69.74 69.74 0 0 1 -.196 -.3c-.312 -.479 -1.407 -2.388 -3.286 -5.728a1.5 1.5 0 0 1 .536 -2.022a1.867 1.867 0 0 1 2.28 .28l1.47 1.47",
		hourglass: "M6.5 7h11M6.5 17h11M6 20v-2a6 6 0 1 1 12 0v2a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1zM6 4v2a6 6 0 1 0 12 0v-2a1 1 0 0 0 -1 -1h-10a1 1 0 0 0 -1 1z",
		hash: "M5 9h14M5 15h14M11 4l-4 16M17 4l-4 16",
		history: "M12 8v4l2 2M3.05 11a9 9 0 1 1 .5 4m-.5 5v-5h5",
		improvement: "M16 12l-4 -4l-4 4M12 16v-8M3 5a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2z",
		kanban: "M3 7a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2zM9 5v14M15 5v14",
		lane: "M8.56 3.69a9 9 0 0 0 -2.92 1.95M3.69 8.56a9 9 0 0 0 -.69 3.44M3.69 15.44a9 9 0 0 0 1.95 2.92M8.56 20.31a9 9 0 0 0 3.44 .69M15.44 20.31a9 9 0 0 0 2.92 -1.95M20.31 15.44a9 9 0 0 0 .69 -3.44M20.31 8.56a9 9 0 0 0 -1.95 -2.92M15.44 3.69a9 9 0 0 0 -3.44 -.69",
		link: "M9 15l6 -6M11 6l.463 -.536a5 5 0 0 1 7.071 7.072l-.534 .464M13 18l-.397 .534a5.068 5.068 0 0 1 -7.127 0a4.972 4.972 0 0 1 0 -7.071l.524 -.463",
		list: "M9 6h11M9 12h11M9 18h11M5 6v.01M5 12v.01M5 18v.01",
		lock: "M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2zM8 11v-4a4 4 0 1 1 8 0v4",
		module: "M12 3l8 4.5v9l-8 4.5l-8 -4.5v-9zM12 12l8 -4.5M12 12v9M12 12l-8 -4.5",
		none: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M5.7 5.7l12.6 12.6",
		overview: GRID,
		paperclip: "M15 7l-6.5 6.5a1.5 1.5 0 0 0 3 3l6.5 -6.5a3 3 0 0 0 -6 -6l-6.5 6.5a4.5 4.5 0 0 0 9 9l6.5 -6.5",
		pencil: "M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4M13.5 6.5l4 4",
		play: "M7 4v16l13 -8l-13 -8",
		plus: "M12 5v14M5 12h14",
		repeat: "M4 12v-3a3 3 0 0 1 3 -3h13m-3 -3l3 3l-3 3M20 12v3a3 3 0 0 1 -3 3h-13m3 3l-3 -3l3 -3",
		restore: "M9 14l-4 -4l4 -4M5 10h11a4 4 0 1 1 0 8h-1",
		retry: "M20 11a8.1 8.1 0 0 0 -15.5 -2m-.5 -4v4h4M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4",
		stack: "M12 4l-8 4l8 4l8 -4l-8 -4M4 12l8 4l8 -4M4 16l8 4l8 -4",
		stackOut: "M7 9.5l-3 1.5l8 4l8 -4l-3 -1.5M4 15l8 4l8 -4M12 11v-7M9 7l3 -3l3 3",
		search: "M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0M21 21l-6 -6",
		tag: "M6.5 7.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M3 6v5.172a2 2 0 0 0 .586 1.414l7.71 7.71a2.41 2.41 0 0 0 3.408 0l5.592 -5.592a2.41 2.41 0 0 0 0 -3.408l-7.71 -7.71a2 2 0 0 0 -1.414 -.586h-5.172a3 3 0 0 0 -3 3",
		task: "M3 5a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2zM9 12l2 2l4 -4",
		trash: "M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3",
		type: GRID,
		user: "M8 7a4 4 0 1 0 8 0a4 4 0 0 0 -8 0M6 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2",
		userPlus: "M8 7a4 4 0 1 0 8 0a4 4 0 0 0 -8 0M16 19h6M19 16v6M6 21v-2a4 4 0 0 1 4 -4h4",
		users: "M5 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2M16 3.13a4 4 0 0 1 0 7.75M21 21v-2a4 4 0 0 0 -3 -3.85",
		x: "M18 6l-12 12M6 6l12 12",
		reviewClosed: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M10 10l4 4m0 -4l-4 4",
		reviewDraft: "M8.56 3.69a9 9 0 0 0 -2.92 1.95M3.69 8.56a9 9 0 0 0 -.69 3.44M3.69 15.44a9 9 0 0 0 1.95 2.92M8.56 20.31a9 9 0 0 0 3.44 .69M15.44 20.31a9 9 0 0 0 2.92 -1.95M20.31 15.44a9 9 0 0 0 .69 -3.44M20.31 8.56a9 9 0 0 0 -1.95 -2.92M15.44 3.69a9 9 0 0 0 -3.44 -.69",
		reviewMerged: "M5 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M5 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M15 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M7 8l0 8M7 8a4 4 0 0 0 4 4h4",
		reviewOpen: "M4 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M4 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M16 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M6 8l0 8M11 6h5a2 2 0 0 1 2 2v8M14 9l-3 -3l3 -3"
	};
	const ENDED = {
		done: "M17 3.34a10 10 0 1 1 -14.995 8.984l-.005 -.324l.005 -.324a10 10 0 0 1 14.995 -8.336zm-1.293 5.953a1 1 0 0 0 -1.32 -.083l-.094 .083l-3.293 3.292l-1.293 -1.292l-.094 -.083a1 1 0 0 0 -1.403 1.403l.083 .094l2 2l.094 .083a1 1 0 0 0 1.226 0l.094 -.083l4 -4l.083 -.094a1 1 0 0 0 -.083 -1.32z",
		canceled: "M17 3.34a10 10 0 1 1 -14.995 8.984l-.005 -.324l.005 -.324a10 10 0 0 1 14.995 -8.336zm-7.387 4.87a1 1 0 0 0 -1.32 1.497l6 6l.094 .083a1 1 0 0 0 1.32 -1.497l-6 -6z"
	};
	const URGENT = "M19 2a3 3 0 0 1 2.995 2.824l.005 .176v14a3 3 0 0 1 -2.824 2.995l-.176 .005h-14a3 3 0 0 1 -2.995 -2.824l-.005 -.176v-14a3 3 0 0 1 2.824 -2.995l.176 -.005h14zm-6.99 13l-.127 .007a1 1 0 0 0 0 1.986l.117 .007l.127 -.007a1 1 0 0 0 0 -1.986l-.117 -.007zm-.01 -8a1 1 0 0 0 -.993 .883l-.007 .117v4l.007 .117a1 1 0 0 0 1.986 0l.007 -.117v-4l-.007 -.117a1 1 0 0 0 -.993 -.883z";
	const Svg = ({ children, filled, size = 16 }) => /* @__PURE__ */ react$1.createElement("svg", {
		"aria-hidden": "true",
		className: "cht-icon",
		fill: filled ? "currentColor" : "none",
		height: size,
		stroke: filled ? "none" : "currentColor",
		strokeLinecap: "round",
		strokeLinejoin: "round",
		strokeWidth: "2",
		viewBox: "0 0 24 24",
		width: size
	}, children);
	const iconAddress = (name) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="${PATHS[name]}"/></svg>`)}`;
	const Icon = ({ name, size }) => /* @__PURE__ */ react$1.createElement(Svg, { size }, /* @__PURE__ */ react$1.createElement("path", { d: PATHS[name] }));
	const LANE_TYPE_NAME = {
		backlog: "Backlog",
		todo: "To do",
		doing: "In progress",
		done: "Done",
		canceled: "Canceled"
	};
	const LaneMark = ({ size, type }) => /* @__PURE__ */ react$1.createElement("span", {
		className: "cht-mark",
		"data-lane-type": type
	}, ENDED[type] ? /* @__PURE__ */ react$1.createElement(Svg, {
		filled: true,
		size
	}, /* @__PURE__ */ react$1.createElement("path", { d: ENDED[type] })) : /* @__PURE__ */ react$1.createElement(Svg, { size }, type === "backlog" ? /* @__PURE__ */ react$1.createElement("path", { d: PATHS.lane }) : /* @__PURE__ */ react$1.createElement("circle", {
		cx: "12",
		cy: "12",
		r: "9"
	}), type === "doing" ? /* @__PURE__ */ react$1.createElement("path", {
		d: "M12 3a9 9 0 0 0 0 18z",
		fill: "currentColor"
	}) : null));
	const KIND_NAME = {
		task: "Task",
		bug: "Bug",
		feature: "Feature",
		improvement: "Improvement"
	};
	const KindMark = ({ kind, size }) => /* @__PURE__ */ react$1.createElement("span", {
		"aria-label": KIND_NAME[kind],
		className: "cht-mark",
		"data-kind": kind,
		role: "img"
	}, /* @__PURE__ */ react$1.createElement(Icon, {
		name: kind,
		...size ? { size } : {}
	}));
	const KindTile = ({ kind }) => /* @__PURE__ */ react$1.createElement("span", {
		"aria-label": KIND_NAME[kind],
		className: "cht-tile",
		"data-kind": kind,
		role: "img"
	}, /* @__PURE__ */ react$1.createElement(Icon, {
		name: kind,
		size: 14
	}));
	const PRIORITY_NAME = {
		urgent: "Urgent",
		high: "High",
		medium: "Medium",
		low: "Low",
		none: "No priority"
	};
	const BARS = {
		none: 0,
		low: 2,
		medium: 3,
		high: 4
	};
	const PriorityBars = ({ priority, size = 16 }) => /* @__PURE__ */ react$1.createElement("svg", {
		"aria-hidden": "true",
		className: "cht-icon",
		height: size,
		viewBox: "0 0 16 16",
		width: size
	}, [
		0,
		1,
		2,
		3
	].map((bar) => /* @__PURE__ */ react$1.createElement("rect", {
		fill: "currentColor",
		height: 4 + bar * 2.7,
		key: bar,
		opacity: bar < BARS[priority] ? 1 : .28,
		rx: "1",
		width: "2.6",
		x: 1 + bar * 3.8,
		y: 10.05 - bar * 2.7
	})));
	const PriorityMark = ({ priority, size = 16 }) => /* @__PURE__ */ react$1.createElement("span", {
		"aria-label": PRIORITY_NAME[priority],
		className: "cht-mark",
		"data-priority": priority,
		role: "img"
	}, priority === "urgent" ? /* @__PURE__ */ react$1.createElement(Svg, {
		filled: true,
		size
	}, /* @__PURE__ */ react$1.createElement("path", { d: URGENT })) : /* @__PURE__ */ react$1.createElement(PriorityBars, {
		priority,
		size
	}));

// src/ui/styles.css
	var styles_default = "/* Colours of our own in the app's light and dark; the rest follows its theme. */\n.cht {\n  --cht-blue: light-dark(#2f74e6, #61afef);\n  --cht-green: light-dark(#3f9142, #98c379);\n  --cht-yellow: light-dark(#b88600, #e5c07b);\n  --cht-red: light-dark(#d93a3f, #e06c75);\n  --cht-teal: light-dark(#0b8f94, #4fbdba);\n  --cht-purple: light-dark(#9b3fc0, #c678dd);\n  --cht-orange: light-dark(#d2691e, #e0905a);\n  --cht-pink: light-dark(#d6388f, #f17fb5);\n  --cht-indigo: light-dark(#5a50d8, #8b93f8);\n  --cht-gray: light-dark(#7b7e87, #9198a4);\n  --cht-accent: var(--affordance-accent-prominent, #527ff3);\n  --cht-panel: var(--surface-panel, Canvas);\n  --cht-line: color-mix(in srgb, var(--text-standard) 13%, transparent);\n  --cht-hover: color-mix(in srgb, var(--text-standard) 8%, transparent);\n  --cht-lane: light-dark(\n    #f1f1f1,\n    color-mix(in srgb, black 16%, var(--cht-panel))\n  );\n  --cht-card: light-dark(\n    #fff,\n    color-mix(in srgb, var(--text-standard) 6%, var(--cht-panel))\n  );\n  --cht-fill: var(--interaction-fill, var(--cht-hover));\n  --cht-fill-hover: var(--interaction-hover, var(--cht-line));\n  --cht-radius: var(--radius-control, 0.625rem);\n  --cht-menu: light-dark(\n    #fff,\n    color-mix(in srgb, var(--text-standard) 9%, var(--cht-panel))\n  );\n  color: var(--text-standard);\n  font-size: 0.875rem;\n}\n.cht * {\n  box-sizing: border-box;\n}\n.cht [data-color=\"blue\"] {\n  --tint: var(--cht-blue);\n}\n.cht [data-color=\"green\"] {\n  --tint: var(--cht-green);\n}\n.cht [data-color=\"yellow\"] {\n  --tint: var(--cht-yellow);\n}\n.cht [data-color=\"red\"] {\n  --tint: var(--cht-red);\n}\n.cht [data-color=\"teal\"] {\n  --tint: var(--cht-teal);\n}\n.cht [data-color=\"purple\"] {\n  --tint: var(--cht-purple);\n}\n.cht [data-color=\"orange\"] {\n  --tint: var(--cht-orange);\n}\n.cht [data-color=\"pink\"] {\n  --tint: var(--cht-pink);\n}\n.cht [data-color=\"indigo\"] {\n  --tint: var(--cht-indigo);\n}\n.cht [data-color=\"gray\"] {\n  --tint: var(--cht-gray);\n}\n\n/* Our own buttons; the app's have their own look. */\n.cht button[class^=\"cht-\"],\n.cht-item button,\n.cht-layouts button,\n.cht-tabs button,\n.cht-days button,\n.cht-colors button {\n  border: 0;\n  background: none;\n  color: inherit;\n  font: inherit;\n  text-align: left;\n  cursor: pointer;\n}\n.cht :focus-visible {\n  outline: 2px solid var(--cht-accent);\n  outline-offset: 1px;\n}\n.cht .cht-icon {\n  display: block;\n  flex: none;\n}\n.cht-cut {\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n.cht-space {\n  flex: 1;\n}\n.cht-hint {\n  margin: 0.5rem 0 0;\n  color: var(--text-metadata);\n  font-size: 0.8125rem;\n  line-height: 1.1875rem;\n}\n.cht-none {\n  color: var(--text-metadata);\n}\n\n/* The tab. */\n.cht-root {\n  display: flex;\n  height: 100%;\n  min-width: 0;\n  min-height: 0;\n}\n.cht-center {\n  flex-direction: column;\n  align-items: center;\n  justify-content: center;\n  gap: 0.75rem;\n  padding: 1.5rem;\n  color: var(--text-metadata);\n  text-align: center;\n}\n.cht-center p {\n  margin: 0;\n}\n.cht-pages {\n  display: flex;\n  flex: 1;\n  flex-direction: column;\n  min-width: 0;\n  min-height: 0;\n}\n.cht-work {\n  display: flex;\n  flex: 1;\n  min-width: 0;\n  min-height: 0;\n}\n.cht-head,\n.cht-row {\n  display: flex;\n  flex: none;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 0.375rem;\n  padding: 0.5rem 0.75rem;\n}\n.cht-head {\n  flex-wrap: nowrap;\n  align-items: start;\n  container: cht-head / inline-size;\n}\n/* The filters, out in a narrow tab, take room from the tools beside them. */\n@container cht-head (max-width: 30rem) {\n  .cht [aria-expanded=\"true\"] ~ .cht-tools {\n    gap: 0.1875rem;\n  }\n  .cht [aria-expanded=\"true\"] ~ .cht-tools button {\n    width: 1.75rem;\n  }\n  .cht [aria-expanded=\"true\"] ~ .cht-tools button.cht-new {\n    justify-content: center;\n    margin-left: 0;\n    padding: 0;\n  }\n  .cht [aria-expanded=\"true\"] ~ .cht-tools .cht-new > span {\n    display: none;\n  }\n}\n/* So they do beside the swimlanes' buttons in a narrow Kanban. */\n@container cht-head (max-width: 43rem) {\n  .cht .cht-layouts + .cht-layouts ~ [aria-expanded=\"true\"] ~ .cht-tools {\n    button.cht-new {\n      justify-content: center;\n      width: 2rem;\n      padding: 0;\n    }\n    .cht-new > span {\n      display: none;\n    }\n  }\n}\n/* More of them than fit beside the tools go to a row of their own. */\n.cht-filters {\n  display: flex;\n  flex: 1;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 0.375rem;\n  min-width: 0;\n  margin: 0;\n  /* As tall as the tools with one row of them. */\n  padding: 0.125rem 0;\n  border: 0;\n  container: cht-filters / inline-size;\n}\n.cht-filters[data-closed] {\n  display: none;\n}\n.cht-filters[data-slides] {\n  clip-path: inset(-0.25rem);\n  transition:\n    display 180ms allow-discrete,\n    clip-path 180ms ease-out,\n    opacity 180ms ease-out,\n    translate 180ms ease-out;\n}\n.cht-filters[data-slides][data-closed] {\n  clip-path: inset(-0.25rem 100% -0.25rem 0);\n  opacity: 0;\n  translate: -1rem 0;\n}\n@starting-style {\n  .cht-filters[data-slides]:not([data-closed]) {\n    clip-path: inset(-0.25rem 100% -0.25rem 0);\n    opacity: 0;\n    translate: -1rem 0;\n  }\n}\n@media (prefers-reduced-motion: reduce) {\n  .cht-filters[data-slides] {\n    transition: none;\n  }\n}\n.cht button.cht-filters-button {\n  position: relative;\n}\n.cht-filters-button[data-on]::after {\n  position: absolute;\n  top: 0.25rem;\n  right: 0.25rem;\n  width: 0.4375rem;\n  height: 0.4375rem;\n  border-radius: 50%;\n  background: var(--cht-accent);\n  content: \"\";\n}\n.cht-filter-icon {\n  display: none;\n}\n/* Names where all six fit on the row, else icons (`data-bare`, below). */\n@container cht-filters (max-width: 33rem) {\n  .cht .cht-filter button.cht-pill {\n    padding: 0 0.4375rem;\n  }\n  /* With one chosen, its own button clears all. */\n  .cht-filter .cht-filter-icon ~ .cht-icon,\n  .cht-filters:not(:has([data-on] ~ [data-on])) .cht-clear-all {\n    display: none;\n  }\n}\n.cht-tools {\n  display: flex;\n  flex: none;\n  align-items: center;\n  gap: 0.375rem;\n  margin-left: auto;\n}\n.cht-row {\n  padding-block: 0 0.5rem;\n}\n.cht-banner {\n  flex: none;\n  margin: 0 0.75rem 0.5rem;\n  color: var(--text-metadata);\n  font-size: 0.8125rem;\n}\n.cht button.cht-tool,\n.cht button.cht-small-tool {\n  display: grid;\n  flex: none;\n  place-items: center;\n  width: 2rem;\n  height: 2rem;\n  padding: 0;\n  border-radius: 0.5rem;\n}\n.cht button.cht-small-tool {\n  width: 1.5rem;\n  height: 1.5rem;\n  border-radius: 0.375rem;\n  color: var(--text-metadata);\n}\n.cht button.cht-tool:hover,\n.cht button.cht-tool[aria-pressed=\"true\"],\n.cht button.cht-tool[aria-expanded=\"true\"],\n.cht button.cht-small-tool:hover,\n.cht button.cht-small-tool[aria-expanded=\"true\"] {\n  background: var(--cht-hover);\n  color: var(--text-standard);\n}\n.cht button.cht-new {\n  display: inline-flex;\n  flex: none;\n  align-items: center;\n  gap: 0.25rem;\n  height: 2rem;\n  margin-left: 0.25rem;\n  padding: 0 0.75rem 0 0.625rem;\n  border-radius: 0.625rem;\n  background: var(--cht-accent);\n  color: #fff;\n  font-weight: 500;\n  white-space: nowrap;\n}\n.cht button.cht-new:hover {\n  background: color-mix(in srgb, black 10%, var(--cht-accent));\n}\n.cht-layouts {\n  display: inline-flex;\n  gap: 0.125rem;\n  height: 2rem;\n  margin-right: 0.25rem;\n  padding: 0.125rem;\n  border-radius: 0.5rem;\n  background: var(--surface-inset);\n}\n.cht .cht-layouts button {\n  display: grid;\n  place-items: center;\n  width: 1.75rem;\n  padding: 0;\n  border-radius: 0.375rem;\n  color: var(--text-subtle);\n}\n.cht .cht-layouts button[aria-pressed=\"true\"] {\n  background: color-mix(in srgb, var(--text-standard) 14%, transparent);\n  color: var(--text-standard);\n}\n.cht button.cht-plain {\n  padding: 0.25rem 0.375rem;\n  color: var(--text-metadata);\n  font-size: 0.8125rem;\n}\n.cht button.cht-plain:hover {\n  color: var(--text-standard);\n}\n.cht button.cht-pill,\n.cht-filter[data-on] {\n  display: inline-flex;\n  align-items: center;\n  gap: 0.375rem;\n  min-width: 0;\n  max-width: 100%;\n  height: 1.75rem;\n  padding: 0 0.625rem;\n  border-radius: 0.5rem;\n  background: var(--surface-inset);\n  font-size: 0.8125rem;\n  font-weight: 500;\n  white-space: nowrap;\n}\n.cht button.cht-pill:hover {\n  background: color-mix(in srgb, var(--text-standard) 6%, var(--surface-inset));\n}\n.cht-filter {\n  display: inline-flex;\n  min-width: 0;\n  max-width: 100%;\n}\n.cht-filter[data-on] {\n  gap: 0;\n  padding: 0;\n}\n.cht button.cht-clear {\n  padding: 0 0.5rem 0 0;\n  color: var(--text-metadata);\n}\n\n.cht-input {\n  margin-top: 0.375rem;\n}\n\n/* Marks. */\n.cht-mark {\n  display: inline-flex;\n  flex: none;\n  color: var(--text-subtle);\n}\n.cht-mark[data-lane-type=\"doing\"],\n.cht-mark[data-priority=\"high\"] {\n  color: var(--cht-orange);\n}\n.cht-mark[data-lane-type=\"done\"],\n:is(.cht-mark, .cht-tile)[data-kind=\"improvement\"] {\n  color: var(--cht-green);\n}\n:is(.cht-mark, .cht-tile)[data-kind=\"task\"],\n.cht-mark[data-priority=\"low\"] {\n  color: var(--cht-blue);\n}\n:is(.cht-mark, .cht-tile)[data-kind=\"bug\"],\n.cht-mark[data-priority=\"urgent\"] {\n  color: var(--cht-red);\n}\n:is(.cht-mark, .cht-tile)[data-kind=\"feature\"] {\n  color: var(--cht-indigo);\n}\n.cht-mark[data-priority=\"medium\"] {\n  color: var(--cht-yellow);\n}\n.cht-tile {\n  display: grid;\n  flex: none;\n  place-items: center;\n  width: 1.25rem;\n  height: 1.25rem;\n  border-radius: 0.3125rem;\n  background: color-mix(in srgb, currentcolor 16%, transparent);\n}\n.cht-dot {\n  flex: none;\n  width: 0.5rem;\n  height: 0.5rem;\n  border-radius: 50%;\n  background: var(--tint);\n}\n.cht-count {\n  flex: none;\n  padding: 0 0.4375rem;\n  border-radius: 0.625rem;\n  background: var(--cht-line);\n  color: var(--text-subtle);\n  font-size: 0.75rem;\n  font-weight: 500;\n  line-height: 1.25rem;\n}\n.cht-chips {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 0.3125rem;\n  min-width: 0;\n}\n.cht-chip {\n  display: inline-flex;\n  align-items: center;\n  gap: 0.3125rem;\n  max-width: 100%;\n  height: 1.375rem;\n  padding: 0 0.4375rem;\n  border: 1px solid var(--cht-line);\n  border-radius: 0.375rem;\n  color: var(--text-subtle);\n  font-size: 0.75rem;\n  font-weight: 500;\n  white-space: nowrap;\n}\n.cht-chip[data-late] {\n  color: var(--cht-red);\n}\n.cht-chip[data-merged] {\n  border-color: color-mix(in srgb, var(--cht-purple) 45%, transparent);\n  background: color-mix(in srgb, var(--cht-purple) 14%, transparent);\n  color: var(--cht-purple);\n}\n.cht-chip[data-start=\"set\"] {\n  border-color: color-mix(in srgb, var(--cht-green) 45%, transparent);\n  background: color-mix(in srgb, var(--cht-green) 14%, transparent);\n  color: var(--cht-green);\n}\n.cht-chip[data-start=\"unset\"] {\n  border-style: dashed;\n}\n.cht-corner {\n  display: inline-flex;\n  flex: none;\n  align-items: center;\n  gap: 0.375rem;\n}\n/* As big as a face, beside it. */\n.cht-start-clock {\n  display: inline-grid;\n  flex: none;\n  place-items: center;\n  width: 1.25rem;\n  height: 1.25rem;\n  border-radius: 50%;\n  background: color-mix(in srgb, var(--text-standard) 9%, transparent);\n  color: var(--text-subtle);\n}\n.cht-start-clock[data-start=\"set\"] {\n  background: color-mix(in srgb, var(--cht-green) 20%, transparent);\n  color: var(--cht-green);\n}\n.cht-start-clock[data-start=\"unset\"] {\n  outline: 1px dashed color-mix(in srgb, var(--text-subtle) 70%, transparent);\n  outline-offset: -1px;\n}\n.cht-start-clock[data-start=\"missed\"] {\n  background: color-mix(in srgb, var(--cht-red) 18%, transparent);\n  color: var(--cht-red);\n}\n/* What a subtask is a part of, on its title's line. */\n.cht-parent {\n  display: inline-flex;\n  align-items: baseline;\n  gap: 0.3125rem;\n  min-width: 0;\n  color: var(--text-metadata);\n  font-weight: 400;\n}\n.cht-parent > svg {\n  flex: none;\n  align-self: center;\n}\n.cht-parent > span {\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n.cht-title > .cht-parent {\n  margin-left: 0.75rem;\n}\n/* The task's own title goes last when there is little room. */\n.cht-htitle > .cht-parent {\n  flex-shrink: 4;\n  margin-left: 0;\n}\n.cht-repeats {\n  display: inline-flex;\n  flex: none;\n  color: var(--text-metadata);\n}\n.cht-face {\n  display: inline-grid;\n  flex: none;\n  place-items: center;\n  width: 1.25rem;\n  height: 1.25rem;\n  overflow: hidden;\n  border-radius: 50%;\n  background: var(--tint, var(--cht-gray));\n  color: light-dark(#fff, #1c1e24);\n  font-size: 0.6875rem;\n  font-weight: 600;\n}\n.cht-face[data-agent] {\n  border-radius: 0.375rem;\n}\n.cht-face img {\n  width: 100%;\n  height: 100%;\n  object-fit: cover;\n}\n.cht-faces {\n  display: inline-flex;\n  flex: none;\n}\n.cht-faces > * + * {\n  margin-left: -0.375rem;\n}\n.cht-who {\n  display: inline-flex;\n  align-items: center;\n  gap: 0.375rem;\n  min-width: 0;\n}\n.cht-id {\n  display: flex;\n  align-items: center;\n  gap: 0.4375rem;\n  min-width: 0;\n  color: var(--text-metadata);\n  font-size: 0.75rem;\n  font-weight: 500;\n  line-height: 1.25rem;\n}\n.cht-id .cht-id {\n  flex: none;\n}\n/* Digits sit this much above the middle of their line. */\n.cht-id .cht-mark {\n  translate: 0 -0.03em;\n}\n.cht-top {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 0.5rem;\n  min-height: 1.25rem;\n}\n.cht-title {\n  font-weight: 500;\n  line-height: 1.25rem;\n  overflow-wrap: anywhere;\n}\n\n.cht-title[data-done] {\n  color: var(--text-metadata);\n}\n.cht-card .cht-title {\n  display: -webkit-box;\n  overflow: hidden;\n  -webkit-box-orient: vertical;\n  -webkit-line-clamp: 3;\n}\n/* What a task waits for: on a card, in a row, over a task's fields. Red only\n * for whom it waits for. */\n.cht-waits {\n  display: flex;\n  flex-direction: column;\n  gap: 0.125rem;\n  color: var(--text-subtle);\n  font-size: 0.8125rem;\n  line-height: 1.125rem;\n}\n.cht-waits strong {\n  font-weight: 500;\n}\n.cht-waits > span {\n  display: -webkit-box;\n  overflow: hidden;\n  -webkit-box-orient: vertical;\n  -webkit-line-clamp: 2;\n  overflow-wrap: anywhere;\n}\n.cht-waits-line {\n  display: flex;\n  flex: 0 1 auto;\n  align-items: center;\n  gap: 0.375rem;\n  min-width: 1rem;\n  max-width: 55%;\n  color: var(--text-subtle);\n  font-size: 0.8125rem;\n}\n.cht [data-waiting] :is(strong, h3, .cht-waits-line) {\n  color: var(--cht-red);\n}\n/* The Overview: cards of numbers, lists and bars. */\n.cht-overview {\n  display: flex;\n  flex: 1;\n  flex-direction: column;\n  align-items: center;\n  gap: 1rem;\n  min-width: 0;\n  min-height: 0;\n  padding: 0.25rem 0.75rem 1.25rem;\n  overflow-y: auto;\n}\n.cht-overview > * {\n  flex: none;\n  width: 100%;\n  max-width: 68.75rem;\n}\n.cht-group,\n.cht button.cht-number {\n  border-radius: 0.75rem;\n  background: var(--cht-card);\n  box-shadow: 0 1px 2px light-dark(rgb(0 0 0 / 8%), transparent);\n}\n.cht-group {\n  display: flex;\n  flex-direction: column;\n  gap: 0.75rem;\n  min-width: 0;\n  padding: 1rem;\n}\n.cht-group h2 {\n  display: flex;\n  align-items: center;\n  gap: 0.5rem;\n  margin: 0;\n  font-size: 0.9375rem;\n  font-weight: 600;\n}\n.cht-group > p {\n  margin: 0;\n}\n.cht-numbers {\n  display: grid;\n  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));\n  gap: 0.75rem;\n}\n.cht button.cht-number {\n  display: flex;\n  flex-direction: column;\n  gap: 0.375rem;\n  padding: 0.875rem;\n}\n.cht button.cht-number:hover {\n  background: color-mix(in srgb, var(--text-standard) 4%, var(--cht-card));\n}\n.cht-number > span {\n  display: flex;\n  align-items: center;\n  gap: 0.5rem;\n  color: var(--text-subtle);\n  font-size: 0.8125rem;\n  font-weight: 500;\n}\n.cht-number > [data-tone=\"doing\"] {\n  color: var(--cht-orange);\n}\n.cht-number > [data-tone=\"overdue\"] {\n  color: var(--cht-red);\n}\n.cht-number > [data-tone=\"done\"] {\n  color: var(--cht-green);\n}\n.cht-number > strong {\n  font-size: 1.625rem;\n  font-weight: 600;\n  line-height: 2rem;\n}\n.cht-progress {\n  display: flex;\n  gap: 2px;\n  height: 0.625rem;\n  overflow: hidden;\n  border-radius: 0.3125rem;\n  background: var(--cht-line);\n}\n.cht-progress > span,\n.cht-legend > span::before {\n  background: color-mix(in srgb, var(--cht-gray) 50%, transparent);\n}\n.cht-progress > [data-lane-type=\"todo\"],\n.cht-legend > [data-lane-type=\"todo\"]::before {\n  background: var(--cht-gray);\n}\n.cht-progress > [data-lane-type=\"doing\"],\n.cht-legend > [data-lane-type=\"doing\"]::before {\n  background: var(--cht-orange);\n}\n.cht-progress > [data-lane-type=\"done\"],\n.cht-legend > [data-lane-type=\"done\"]::before {\n  background: var(--cht-green);\n}\n.cht-legend {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 0.25rem 1rem;\n  color: var(--text-subtle);\n  font-size: 0.8125rem;\n}\n.cht-legend > span {\n  display: inline-flex;\n  align-items: center;\n  gap: 0.375rem;\n}\n.cht-legend > span::before {\n  width: 0.5rem;\n  height: 0.5rem;\n  border-radius: 50%;\n  content: \"\";\n}\n.cht-legend > strong {\n  margin-left: auto;\n  color: var(--text-standard);\n  font-weight: 500;\n}\n.cht-pair {\n  display: grid;\n  grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));\n  align-items: start;\n  gap: 1rem;\n}\n/* What is pressed in a card reaches past its text, which stays in line. */\n.cht-rows,\n.cht-loads {\n  margin: 0 -0.375rem;\n}\n.cht-rows {\n  display: flex;\n  flex-direction: column;\n}\n.cht-row-id {\n  flex: none;\n  min-width: 1.75rem;\n  color: var(--text-metadata);\n  font-size: 0.8125rem;\n  font-weight: 500;\n}\n.cht button.cht-part,\n.cht button.cht-load {\n  min-width: 0;\n  padding: 0.375rem;\n  border-radius: 0.375rem;\n  font-weight: 500;\n}\n.cht button.cht-part:hover,\n.cht button.cht-load:hover {\n  background: var(--cht-hover);\n}\n.cht button.cht-part {\n  display: flex;\n  flex-direction: column;\n  gap: 0.25rem;\n}\n.cht-part > span {\n  display: flex;\n  align-items: center;\n  gap: 0.5rem;\n}\n.cht-overview small {\n  margin-left: auto;\n  color: var(--text-metadata);\n  font-size: 0.75rem;\n  font-weight: 400;\n  white-space: nowrap;\n}\n.cht-part > i {\n  height: 0.375rem;\n  overflow: hidden;\n  border-radius: 0.1875rem;\n  background: color-mix(in srgb, var(--text-metadata) 22%, transparent);\n}\n.cht-part b {\n  display: block;\n  height: 100%;\n  border-radius: inherit;\n  background: var(--cht-accent);\n}\n/* Two columns at most, in line with the pairs of cards. */\n.cht-loads {\n  display: grid;\n  grid-template-columns: repeat(\n      auto-fit,\n      minmax(min(100%, max(21rem, 40%)), 1fr)\n    );\n  gap: 0 2.25rem;\n}\n.cht button.cht-load {\n  display: flex;\n  align-items: center;\n  gap: 0.5rem;\n  min-height: 2.25rem;\n}\n.cht-load small {\n  display: inline-flex;\n  gap: 0.625rem;\n}\n.cht-load em {\n  color: var(--cht-red);\n  font-style: normal;\n}\n.cht-load strong {\n  flex: none;\n  min-width: 3.25rem;\n  font-size: 0.8125rem;\n  font-weight: 500;\n  text-align: right;\n}\n.cht-nobody {\n  display: grid;\n  flex: none;\n  place-items: center;\n  width: 1.25rem;\n  height: 1.25rem;\n  border: 1px dashed var(--cht-line);\n  border-radius: 50%;\n  color: var(--text-metadata);\n}\n\n/* Lanes and cards. */\n.cht-board {\n  display: flex;\n  flex: 1;\n  gap: 0.75rem;\n  min-height: 0;\n  padding: 0.25rem 0.75rem 0.75rem;\n  overflow: auto hidden;\n}\n.cht-board[data-density=\"compact\"],\n.cht-lifted[data-density=\"compact\"] {\n  --card-gap: 0.25rem;\n  --card-padding: 0.4375rem 0.625rem;\n}\n.cht-lane {\n  display: flex;\n  flex: 1 0 15rem;\n  flex-direction: column;\n  max-width: 18.75rem;\n  border-radius: 0.75rem;\n  background: var(--cht-lane);\n}\n.cht-lane-head {\n  display: flex;\n  flex: none;\n  align-items: center;\n  gap: 0.5rem;\n  min-height: 2.5rem;\n}\n.cht-lane .cht-lane-head {\n  min-height: 2.75rem;\n  padding: 0.25rem 0.5rem 0 0.875rem;\n}\n.cht-lane-head h3 {\n  display: flex;\n  flex: 1;\n  min-width: 0;\n  margin: 0;\n  font-size: 0.875rem;\n  font-weight: 600;\n}\n.cht-lane-head h3[data-movable] {\n  cursor: grab;\n  user-select: none;\n}\n.cht-lane-name {\n  display: flex;\n  align-items: center;\n  gap: 0.5rem;\n  min-width: 0;\n}\n.cht button.cht-lane-name {\n  margin: 0 -0.375rem;\n  padding: 0.25rem 0.375rem;\n  border-radius: 0.5rem;\n}\n.cht button.cht-lane-name:hover {\n  background: var(--cht-hover);\n}\n/* A folded lane, all of it a button. */\n.cht button.cht-strip {\n  display: flex;\n  flex: 0 0 2.75rem;\n  flex-direction: column;\n  align-items: center;\n  gap: 0.5rem;\n  min-width: 0;\n  padding: 0.75rem 0;\n  border-radius: 0.75rem;\n  background: var(--cht-lane);\n}\n.cht button.cht-strip:hover {\n  background: color-mix(in srgb, var(--text-standard) 5%, var(--cht-lane));\n}\n.cht button.cht-strip[data-over] {\n  outline: 1.5px dashed color-mix(in srgb, var(--cht-accent) 70%, transparent);\n  outline-offset: -1.5px;\n  background: color-mix(in srgb, var(--cht-accent) 14%, var(--cht-lane));\n}\n.cht-strip > b {\n  overflow: hidden;\n  font-size: 0.875rem;\n  font-weight: 600;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  writing-mode: vertical-rl;\n}\n.cht-lane-head .cht-small-tool + span {\n  margin-left: -0.375rem;\n}\n.cht-cards {\n  isolation: isolate;\n  display: flex;\n  flex: 1;\n  flex-direction: column;\n  gap: var(--card-gap, 0.5rem);\n  min-height: 0;\n  padding: 0.25rem 0.5rem 0.5rem;\n  overflow-y: auto;\n  scrollbar-width: thin;\n}\n.cht-card {\n  display: flex;\n  flex: none;\n  flex-direction: column;\n  gap: 0.375rem;\n  padding: var(--card-padding, 0.6875rem 0.75rem);\n  border-radius: 0.625rem;\n  background: var(--cht-card);\n  box-shadow: 0 1px 2px light-dark(rgb(0 0 0 / 8%), transparent);\n  cursor: pointer;\n  user-select: none;\n}\n.cht-card:hover {\n  background: color-mix(in srgb, var(--text-standard) 4%, var(--cht-card));\n}\n/* A task with subtasks: as cards that show from under it. */\n.cht-card[data-stacked] {\n  --edge: color-mix(in srgb, var(--text-standard) 16%, var(--cht-card));\n  position: relative;\n  margin-bottom: 0.75rem;\n  box-shadow: 0 1px 0 var(--edge);\n}\n.cht-card[data-stacked]::before,\n.cht-card[data-stacked]::after {\n  position: absolute;\n  z-index: -1;\n  height: 0.625rem;\n  border: 1px solid var(--edge);\n  border-top: 0;\n  border-radius: 0 0 0.625rem 0.625rem;\n  content: \"\";\n}\n.cht-card[data-stacked]::before {\n  inset: auto 0.4375rem -0.375rem;\n  background: color-mix(in srgb, var(--cht-card) 88%, var(--cht-lane));\n}\n.cht-card[data-stacked]::after {\n  z-index: -2;\n  inset: auto 0.875rem -0.75rem;\n  background: color-mix(in srgb, var(--cht-card) 65%, var(--cht-lane));\n}\n.cht-card[data-waiting],\n.cht-waiting-note[data-waiting] {\n  outline: 1px solid color-mix(in srgb, var(--cht-red) 55%, transparent);\n  outline-offset: -1px;\n  background: color-mix(in srgb, var(--cht-red) 12%, var(--cht-card));\n}\n.cht-card[data-waiting]:hover {\n  background: color-mix(in srgb, var(--cht-red) 18%, var(--cht-card));\n}\n/* The parent or the subtasks of the open task. */\n.cht-card[data-related],\n:is(.cht-task-row, .cht-hrow, .cht-hitem, .cht-hline)[data-related] {\n  box-shadow: inset 0 0 0 1.5px\n    color-mix(in srgb, var(--cht-accent) 55%, transparent);\n  background: color-mix(in srgb, var(--cht-accent) 13%, var(--cht-card));\n}\n:is(.cht-task-row, .cht-hrow, .cht-hline)[data-related] {\n  border-radius: 0.5rem;\n  background: color-mix(in srgb, var(--cht-accent) 13%, transparent);\n}\n.cht-card[data-selected] {\n  box-shadow: 0 0 0 2px var(--cht-accent);\n}\n.cht-card[data-dragged] {\n  opacity: 0.4;\n}\n.cht-card[data-hidden] {\n  display: none;\n}\n.cht-lifted {\n  box-shadow: 0 0.5rem 1.5rem rgb(0 0 0 / 30%);\n  cursor: grabbing;\n  rotate: 1.5deg;\n}\n.cht-gap {\n  flex: none;\n  border: 1.5px dashed color-mix(in srgb, var(--cht-accent) 70%, transparent);\n  border-radius: 0.625rem;\n  background: color-mix(in srgb, var(--cht-accent) 8%, transparent);\n}\n/* A dragged lane is out of its place, which shows where it would land. */\n.cht .cht-board [data-lane-id][data-lifted] {\n  position: relative;\n  background: none;\n}\n.cht [data-lane-id][data-lifted] > :not(.cht-gap),\n.cht [data-lifted]:not([data-lane-id]) {\n  opacity: 0;\n}\n[data-lane-id] > .cht-gap {\n  position: absolute;\n  inset: 0 0 auto;\n  border-radius: 0.75rem;\n}\n.cht-lane.cht-lifted > .cht-cards {\n  overflow: hidden;\n}\n.cht-older {\n  margin: 0;\n  padding: 0.25rem 0.375rem;\n  color: var(--text-metadata);\n  font-size: 0.75rem;\n}\n\n/* Swimlanes: the lanes' heads stay above, the rows scroll as one. */\n.cht-board[data-swimlanes] {\n  padding-top: 0;\n  overflow: auto;\n}\n.cht-swimlanes {\n  display: flex;\n  flex: 1;\n  flex-direction: column;\n  gap: 0.75rem;\n  width: max-content;\n  height: max-content;\n  padding-bottom: 0.75rem;\n}\n.cht-swimlane-heads {\n  position: sticky;\n  z-index: 1;\n  top: 0;\n  display: flex;\n  flex-direction: column;\n  gap: 0.5rem;\n  padding-block: 0.25rem;\n  background: var(--cht-panel);\n}\n.cht-cells {\n  display: flex;\n  gap: 0.75rem;\n  padding-inline: 0.625rem;\n}\n.cht-cells > .cht-lane,\n.cht-cell {\n  flex: 0 0 16.25rem;\n  min-width: 0;\n}\n.cht-cell {\n  display: flex;\n  flex-direction: column;\n  gap: var(--card-gap, 0.5rem);\n}\n.cht-cell[data-folded] {\n  flex-basis: 2.75rem;\n}\n.cht .cht-cells > button.cht-strip {\n  color: var(--text-subtle);\n  font-size: 0.75rem;\n  font-weight: 500;\n}\n.cht .cht-swimlane button.cht-strip:not([data-over]) {\n  background: color-mix(in srgb, var(--text-standard) 4%, transparent);\n}\n.cht .cht-swimlane button.cht-strip:not([data-over]):hover {\n  background: var(--cht-hover);\n}\n.cht .cht-swimlane-heads button.cht-strip {\n  justify-content: center;\n  gap: 0;\n  padding: 0;\n}\n.cht-swimlane {\n  padding-bottom: 0.625rem;\n  border-radius: 0.75rem;\n  background: var(--cht-lane);\n}\n.cht-swimlane:has(> [aria-expanded=\"false\"]) {\n  padding-bottom: 0;\n}\n.cht button.cht-swimlane-name {\n  position: sticky;\n  left: 0;\n  display: flex;\n  align-items: center;\n  gap: 0.5rem;\n  max-width: 100%;\n  padding: 0.5625rem 0.75rem;\n  font-weight: 600;\n}\n.cht button.cht-add {\n  display: flex;\n  flex: none;\n  align-items: center;\n  gap: 0.5rem;\n  padding: 0.3125rem 0.375rem;\n  border-radius: 0.5rem;\n  color: var(--text-metadata);\n  font-weight: 500;\n  white-space: nowrap;\n}\n.cht button.cht-add:hover {\n  color: var(--text-standard);\n}\n.cht button.cht-add-lane {\n  margin-top: 0.375rem;\n  background: var(--surface-inset);\n}\n.cht-empty {\n  display: grid;\n  flex: none;\n  place-items: center;\n  min-height: 4rem;\n  margin: 0;\n  border: 1px dashed var(--cht-line);\n  border-radius: 0.625rem;\n  color: var(--text-metadata);\n}\n.cht-list {\n  flex: 1;\n  min-height: 0;\n  padding: 0 0.75rem 1rem;\n  overflow-y: auto;\n}\n.cht-list section {\n  margin-bottom: 0.75rem;\n}\n.cht-list .cht-lane-head {\n  border-bottom: 1px solid var(--cht-line);\n}\n:is(.cht-list, .cht-overview) .cht-task-row {\n  display: flex;\n  align-items: center;\n  gap: 0.5rem;\n  min-height: 2.4375rem;\n  padding: 0 0.375rem;\n  border-bottom: 1px solid color-mix(in srgb, var(--cht-line) 55%, transparent);\n  cursor: pointer;\n}\n.cht-overview .cht-task-row {\n  min-height: 2.25rem;\n  border: 0;\n  border-radius: 0.375rem;\n}\n.cht-list[data-density=\"compact\"] .cht-task-row {\n  min-height: 1.9375rem;\n}\n.cht-task-row:hover,\n.cht-task-row[data-selected] {\n  background: var(--cht-hover);\n}\n.cht-task-row[data-waiting] {\n  /* Square, so the bar is straight. */\n  border-radius: 0;\n  background: color-mix(in srgb, var(--cht-red) 12%, transparent);\n  box-shadow: inset 3px 0 0 var(--cht-red);\n}\n.cht-task-row[data-waiting]:hover,\n.cht-task-row[data-waiting][data-selected] {\n  background: color-mix(in srgb, var(--cht-red) 20%, transparent);\n}\n.cht-task-row .cht-title {\n  flex: 1;\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n.cht-task-row .cht-chips {\n  flex-wrap: nowrap;\n}\n.cht-list {\n  container: cht-list / inline-size;\n}\n.cht-all-waiting {\n  container: cht-waiting / inline-size;\n}\n/* Below the title where there is no room beside it. */\n@container cht-waiting (max-width: 34rem) {\n  .cht-task-row {\n    flex-wrap: wrap;\n    row-gap: 0;\n    padding-block: 0.375rem;\n  }\n  .cht-waits-line {\n    order: 1;\n    flex-basis: 100%;\n    max-width: none;\n  }\n}\n/* With little room, only what needs someone. */\n@container cht-list (max-width: 34rem) {\n  .cht-list .cht-waits-line > .cht-cut {\n    position: absolute;\n    width: 1px;\n    clip-path: inset(50%);\n  }\n  .cht-list .cht-waits-line {\n    position: relative;\n  }\n  .cht-task-row\n    :is(\n      .cht-chip:not([data-blocked], [data-late]),\n      .cht-chips:not(:has([data-blocked], [data-late]))\n    ) {\n    display: none;\n  }\n  .cht-task-row .cht-chip[data-blocked] {\n    position: relative;\n    padding: 0;\n    border: 0;\n  }\n  .cht-task-row .cht-chip[data-blocked] > span {\n    position: absolute;\n    width: 1px;\n    overflow: hidden;\n    clip-path: inset(50%);\n  }\n}\n\n/* A task. */\n.cht .cht-panel:focus-visible {\n  outline: none;\n}\n/* A card as tall as the lanes. */\n.cht-panel {\n  display: flex;\n  position: relative;\n  flex: 1;\n  flex-direction: column;\n  min-width: 0;\n  margin: 0.25rem 0.75rem calc(0.75rem + var(--cht-scrollbar, 0px));\n  border: 1px solid var(--cht-line);\n  border-radius: 0.75rem;\n}\n.cht-panel[data-beside] {\n  /* Set by the app as its edge is dragged. */\n  flex: 0 0 var(--secondary-panel-width, 22.5rem);\n}\n/* Lanes scroll away before the task's edge, not under it. */\n.cht-work[data-beside] > :is(.cht-board, .cht-list, .cht-overview) {\n  padding-right: 0;\n}\n.cht-panel-head {\n  display: flex;\n  flex: none;\n  align-items: center;\n  gap: 0.25rem;\n  min-height: 3rem;\n  padding: 0 0.75rem 0 0.5rem;\n  container: cht-panel-head / inline-size;\n}\n/* Names say more than icons where both don't fit. */\n@container cht-panel-head (max-width: 20.25rem) {\n  .cht-tabs .cht-icon {\n    display: none;\n  }\n}\n.cht-tabs {\n  display: inline-flex;\n  gap: 0.25rem;\n}\n.cht .cht-tabs button {\n  display: inline-flex;\n  align-items: center;\n  gap: 0.375rem;\n  padding: 0.3125rem 0.625rem;\n  border-radius: 0.5rem;\n  color: var(--text-metadata);\n  font-size: 0.8125rem;\n  font-weight: 500;\n}\n.cht .cht-tabs button:hover {\n  color: var(--text-standard);\n}\n.cht .cht-tabs button[aria-pressed=\"true\"] {\n  background: var(--cht-fill);\n  color: var(--text-standard);\n}\n.cht-panel-body {\n  flex: 1;\n  min-height: 0;\n  overflow-y: auto;\n  border-radius: 0 0 0.6875rem 0.6875rem;\n}\n/* The chat scrolls itself, above its reply box. */\n.cht-panel-body:has(> :is(.cht-chat, .cht-no-chat)) {\n  display: flex;\n  overflow: hidden;\n}\n.cht-chat {\n  display: flex;\n  flex: 1;\n  flex-direction: column;\n  min-width: 0;\n  min-height: 0;\n}\n.cht-no-chat {\n  display: flex;\n  flex: 1;\n  flex-direction: column;\n  justify-content: center;\n  min-width: 0;\n  padding: 1.125rem;\n}\n.cht-details {\n  position: relative;\n  display: flex;\n  flex-direction: column;\n  box-sizing: border-box;\n  min-height: 100%;\n  padding: 0.25rem 1.125rem 1.125rem;\n}\n.cht-field {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 0.5rem;\n  min-height: 2.625rem;\n  padding: 0.25rem 0;\n  border-bottom: 1px solid var(--cht-line);\n}\n.cht-field[data-below] {\n  border-bottom: 0;\n}\n.cht-field-name {\n  display: inline-flex;\n  flex: none;\n  align-items: center;\n  gap: 0.625rem;\n  color: var(--text-subtle);\n}\n.cht-value {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: flex-end;\n  gap: 0.25rem;\n  min-width: 0;\n}\n.cht-value.cht-one-line {\n  flex-wrap: nowrap;\n}\n.cht button.cht-control {\n  display: inline-flex;\n  align-items: center;\n  gap: 0.375rem;\n  min-width: 0;\n  max-width: 100%;\n  min-height: 2rem;\n  padding: 0.25rem 1rem;\n  border-radius: var(--cht-radius);\n  background: var(--cht-fill);\n  font-weight: 500;\n  white-space: nowrap;\n}\n.cht button.cht-control:hover,\n.cht button.cht-control[aria-expanded=\"true\"] {\n  background: var(--cht-fill-hover);\n}\n.cht button.cht-plus {\n  display: grid;\n  flex: none;\n  place-items: center;\n  width: 2rem;\n  height: 2rem;\n  padding: 0;\n  border-radius: var(--cht-radius);\n  background: var(--cht-fill);\n}\n.cht button.cht-plus:hover,\n.cht button.cht-plus[aria-expanded=\"true\"] {\n  background: var(--cht-fill-hover);\n}\n/* The last of several values, with the + to change them. */\n.cht-last {\n  display: inline-flex;\n  gap: 0.25rem;\n  min-width: 0;\n  max-width: 100%;\n}\n/* Each of them as big as a single one. */\n.cht-many .cht-chip {\n  gap: 0.375rem;\n  min-width: 0;\n  height: 2rem;\n  padding: 0.25rem var(--inside, 1rem);\n  border: 0;\n  border-radius: var(--cht-radius);\n  background: var(--cht-fill);\n  color: inherit;\n  font-size: inherit;\n  cursor: pointer;\n}\n.cht-many .cht-chip:hover {\n  background: var(--cht-fill-hover);\n}\n.cht-field .cht-face {\n  width: 1rem;\n  height: 1rem;\n  font-size: 0.5625rem;\n}\n.cht-section {\n  padding-top: 0.875rem;\n}\n.cht-section > header {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  min-height: 1.75rem;\n}\n.cht-section h3 {\n  margin: 0;\n  font-size: 0.875rem;\n  font-weight: 600;\n}\n.cht-about {\n  margin-left: 0.5rem;\n  color: var(--text-metadata);\n  font-size: 0.8125rem;\n  font-weight: 400;\n}\n.cht-subtask {\n  display: flex;\n  align-items: center;\n  gap: 0.5rem;\n  min-height: 2rem;\n}\n.cht-subtask-lane {\n  display: inline-flex;\n  flex: none;\n}\n.cht-subtask > button.cht-link-task {\n  flex: 1;\n  min-width: 0;\n  text-align: left;\n}\n.cht-subtask > .cht-row-id {\n  min-width: 0;\n}\n.cht-subtask > .cht-small-tool {\n  margin-left: -0.25rem;\n}\n.cht-subtask[data-done] {\n  color: var(--text-metadata);\n}\n.cht button.cht-subtask-who {\n  display: inline-flex;\n  flex: none;\n  padding: 0;\n  border-radius: 0.625rem;\n}\n.cht button.cht-subtask-who > svg {\n  box-sizing: content-box;\n  padding: 0.1875rem;\n  border: 1px dashed color-mix(in srgb, var(--text-subtle) 60%, transparent);\n  border-radius: 50%;\n  color: var(--text-metadata);\n}\n.cht-add-subtask {\n  padding-top: 0.25rem;\n}\n/* Beside a checklist's item, over the app's own list. */\n.cht-notes > div {\n  position: relative;\n}\n.cht-split {\n  position: absolute;\n  right: 0;\n  transform: translateY(-50%);\n}\n@media (hover: hover) {\n  .cht-split:not([data-over], :focus-within) {\n    opacity: 0;\n  }\n}\n.cht-answer-form {\n  display: flex;\n  flex-direction: column;\n  gap: 1rem;\n}\n.cht-answer-all {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 0.75rem;\n  color: var(--text-subtle);\n}\n.cht-answers {\n  display: inline-flex;\n  flex: none;\n  margin: 0;\n  padding: 2px;\n  border: 0;\n  border-radius: 0.5rem;\n  background: color-mix(in srgb, var(--text-standard) 8%, transparent);\n}\n.cht .cht-answers button {\n  display: inline-flex;\n  align-items: center;\n  gap: 0.3125rem;\n  padding: 0.25rem 0.4375rem;\n  border-radius: 0.375rem;\n  color: var(--text-subtle);\n  font-size: 0.8125rem;\n  font-weight: 500;\n}\n.cht .cht-answers button:hover {\n  color: var(--text-standard);\n}\n.cht .cht-answers button[aria-pressed=\"true\"] {\n  background: color-mix(in srgb, var(--text-standard) 18%, transparent);\n  color: var(--text-standard);\n}\n.cht .cht-answers button[aria-pressed=\"true\"][data-answer=\"finish\"] {\n  background: color-mix(in srgb, var(--cht-green) 26%, transparent);\n  color: var(--cht-green);\n}\n.cht .cht-answers button[aria-pressed=\"true\"][data-answer=\"cancel\"] {\n  background: color-mix(in srgb, var(--cht-red) 24%, transparent);\n  color: var(--cht-red);\n}\n.cht-answer-rows {\n  max-height: 18rem;\n  margin: 0;\n  padding: 0;\n  overflow-y: auto;\n  border: 1px solid var(--cht-line);\n  border-radius: 0.625rem;\n  list-style: none;\n  scrollbar-width: thin;\n}\n.cht-answer-row {\n  display: flex;\n  align-items: center;\n  gap: 0.5rem;\n  min-height: 3.5rem;\n  padding: 0.375rem 0.75rem;\n}\n.cht-answer-row + .cht-answer-row {\n  border-top: 1px solid var(--cht-line);\n}\n.cht-answer-task {\n  display: flex;\n  flex: 1;\n  flex-direction: column;\n  min-width: 0;\n}\n.cht-answer-where {\n  color: var(--text-metadata);\n  font-size: 0.8125rem;\n}\n.cht-answer-row[data-answer=\"cancel\"] {\n  color: var(--text-metadata);\n}\n.cht-waiting-note {\n  margin-bottom: 0.5rem;\n  padding: 0.625rem 0.75rem 0.75rem;\n  border-radius: 0.625rem;\n  background: var(--surface-inset);\n  line-height: 1.25rem;\n}\n.cht-waiting-note h3 {\n  margin: 0;\n  font-size: 0.875rem;\n  font-weight: 500;\n}\n.cht-waiting-note[data-waiting] h3 {\n  color: var(--cht-red);\n}\n.cht-waiting-note p {\n  margin: 0.125rem 0 0;\n  overflow-wrap: anywhere;\n}\n.cht-waiting-note form {\n  margin-top: 0.625rem;\n}\n.cht-text,\n.cht-notes {\n  display: block;\n  width: calc(100% + 0.75rem);\n  min-width: 0;\n  margin: 0 -0.375rem;\n  padding: 0.25rem 0.375rem;\n  overflow: hidden;\n  border: 0;\n  border-radius: 0.375rem;\n  background: none;\n  color: inherit;\n  font: inherit;\n  line-height: 1.375rem;\n  overflow-wrap: anywhere;\n  resize: none;\n}\n.cht-text:is(textarea):hover,\n.cht-text:is(textarea):focus,\n.cht-notes[role=\"button\"]:hover {\n  background: var(--cht-hover);\n}\n.cht-notes[role=\"button\"] {\n  cursor: text;\n}\n.cht-notes input:enabled {\n  cursor: pointer;\n}\n.cht-notes li:has(> input, > p > input) {\n  list-style: none;\n}\n.cht-text::placeholder {\n  color: var(--text-metadata);\n}\n.cht-text-title {\n  margin-block: 0.25rem 0.5rem;\n  font-size: 1.125rem;\n  font-weight: 600;\n  line-height: 1.5rem;\n}\n.cht-text-notes,\n.cht-notes {\n  min-height: 4rem;\n}\n.cht-pictures {\n  display: grid;\n  grid-template-columns: repeat(auto-fill, minmax(5.5rem, 1fr));\n  gap: 0.5rem;\n  padding: 0.25rem 0;\n}\n.cht-picture {\n  position: relative;\n  aspect-ratio: 4 / 3;\n}\n.cht button.cht-picture-open {\n  display: block;\n  width: 100%;\n  height: 100%;\n  padding: 0;\n  overflow: hidden;\n  border-radius: 0.5rem;\n  background: var(--surface-inset);\n  box-shadow: inset 0 0 0 1px var(--cht-line);\n}\n.cht-picture-open img {\n  display: block;\n  width: 100%;\n  height: 100%;\n  object-fit: cover;\n}\n.cht-picture-tools {\n  position: absolute;\n  top: 0.25rem;\n  right: 0.25rem;\n  display: flex;\n  gap: 0.25rem;\n}\n.cht .cht-picture-tools > .cht-small-tool,\n.cht .cht-picture-tools > .cht-small-tool:hover {\n  background: var(--cht-card);\n}\n@media (hover: hover) {\n  .cht-picture:not(:hover, :focus-within) .cht-picture-tools {\n    opacity: 0;\n  }\n}\n.cht-file {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 0.25rem;\n}\n.cht .cht-file-link {\n  display: flex;\n  flex: 1;\n  align-items: center;\n  gap: 0.5rem;\n  min-width: 0;\n  min-height: 2rem;\n  margin-left: -0.375rem;\n  padding: 0 0.375rem;\n  border-radius: 0.375rem;\n  color: inherit;\n  text-decoration: none;\n}\n.cht button.cht-file-link:hover {\n  background: var(--cht-hover);\n}\n.cht button[class^=\"cht-\"][aria-busy=\"true\"] {\n  opacity: 0.5;\n  cursor: progress;\n}\n.cht-file-size {\n  flex: none;\n  color: var(--text-metadata);\n  font-size: 0.75rem;\n}\n.cht-file > p {\n  flex-basis: 100%;\n  margin: 0 0 0.375rem 1.5rem;\n  color: var(--cht-red);\n  font-size: 0.8125rem;\n  line-height: 1.1875rem;\n}\n.cht-drop {\n  position: absolute;\n  z-index: 1;\n  inset: 0.25rem 0.5rem 0.5rem;\n  border: 1.5px dashed color-mix(in srgb, var(--cht-accent) 70%, transparent);\n  border-radius: 0.625rem;\n  background: color-mix(in srgb, var(--cht-accent) 14%, var(--cht-panel));\n  opacity: 0.94;\n  pointer-events: none;\n}\n.cht-drop p {\n  position: sticky;\n  top: 40%;\n  margin: 0;\n  padding: 1.5rem;\n  font-weight: 600;\n  text-align: center;\n}\n.cht-link-row {\n  display: flex;\n  align-items: center;\n  gap: 0.25rem;\n  padding: 0.25rem 0;\n}\n.cht-link-row > div {\n  flex: 1;\n  min-width: 0;\n  overflow-wrap: anywhere;\n}\n.cht-link-kind {\n  display: flex;\n  align-items: center;\n  gap: 0.25rem;\n  color: var(--text-metadata);\n  font-size: 0.75rem;\n}\n/* As tall as the app's slot below a message. */\n.cht-link-card {\n  height: calc(3.5rem + 2px);\n  cursor: pointer;\n}\n.cht .cht-link-card > * {\n  width: 100%;\n  max-width: 100%;\n}\n.cht-address a[href^=\"buzz:\"] {\n  display: block;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n.cht-review {\n  display: inline-flex;\n  align-items: center;\n  gap: 0.25rem;\n}\n.cht-review[data-review=\"open\"] {\n  color: var(--cht-green);\n}\n.cht-review[data-review=\"merged\"] {\n  color: var(--cht-purple);\n}\n.cht button.cht-link-task {\n  max-width: 100%;\n  padding: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n.cht button.cht-link-task:hover {\n  text-decoration: underline;\n}\n.cht-created {\n  margin: 0.75rem 0 0;\n  color: var(--text-metadata);\n  font-size: 0.75rem;\n}\n.cht-history {\n  display: flex;\n  flex-direction: column;\n  gap: 0.875rem;\n  margin: 0;\n  padding: 0.5rem 1.125rem 1.125rem;\n  list-style: none;\n}\n.cht-history li {\n  display: flex;\n  gap: 0.625rem;\n}\n.cht-history li > div {\n  min-width: 0;\n}\n.cht-history b {\n  font-weight: 600;\n}\n.cht-history time {\n  margin-left: 0.25rem;\n  color: var(--text-metadata);\n  font-size: 0.75rem;\n}\n.cht-change {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 0 0.25rem;\n  min-height: 1.5rem;\n  color: var(--text-subtle);\n  overflow-wrap: anywhere;\n}\n.cht-change p {\n  flex: 1;\n  margin: 0;\n}\n.cht-change del,\n.cht-change ins {\n  display: -webkit-box;\n  width: 100%;\n  overflow: hidden;\n  -webkit-box-orient: vertical;\n  -webkit-line-clamp: 4;\n  color: var(--text-metadata);\n  white-space: pre-line;\n}\n.cht-change ins {\n  color: inherit;\n  text-decoration: none;\n}\n@media (hover: hover) {\n  .cht-change button {\n    opacity: 0;\n  }\n  .cht-change:hover button,\n  .cht-change button:focus-visible {\n    opacity: 1;\n  }\n}\n\n/* Menus, in the browser's top layer. */\n.cht-menu {\n  --cht-fill: var(--affordance-floating-control, var(--cht-line));\n  --cht-fill-hover: var(--affordance-floating-control-hover, var(--cht-hover));\n  position: fixed;\n  inset: auto;\n  width: max-content;\n  min-width: 11.5rem;\n  max-width: min(20rem, calc(100vw - 1rem));\n  max-height: min(28rem, calc(100vh - 1rem));\n  margin: 0;\n  padding: 0.25rem;\n  overflow-y: auto;\n  border: 1px solid transparent;\n  border-radius: var(--radius-container, 0.75rem);\n  outline: none;\n  background: var(--surface-elevated-glass, var(--cht-menu));\n  backdrop-filter: blur(8px);\n  box-shadow: var(--shadow-popover, 0 0.75rem 2rem rgb(0 0 0 / 25%));\n  color: var(--text-standard);\n  font-size: 0.875rem;\n  font-weight: 400;\n  scrollbar-width: thin;\n}\n/* All its actions at once, where the window has room for them. */\n.cht-menu[data-context] {\n  max-height: calc(100vh - 1rem);\n}\n.cht-item {\n  display: flex;\n  align-items: center;\n  border-radius: calc(var(--radius-container, 0.75rem) - 0.3125rem);\n}\n.cht-item:hover,\n.cht-item:focus-within {\n  background: var(--cht-hover);\n}\n.cht-item > button[role] {\n  display: flex;\n  flex: 1;\n  align-items: center;\n  gap: 0.5rem;\n  min-width: 0;\n  min-height: 2rem;\n  padding: 0 0.75rem;\n  outline: none;\n  white-space: nowrap;\n}\n.cht-item[data-tone=\"danger\"] {\n  color: var(--cht-red);\n}\n.cht-more {\n  margin-left: auto;\n  padding-left: 0.75rem;\n  color: var(--text-metadata);\n}\n.cht button.cht-edit {\n  flex: none;\n  padding: 0.375rem 0.5rem;\n  color: var(--text-metadata);\n}\n.cht button.cht-edit:hover {\n  color: var(--text-standard);\n}\n.cht-rule {\n  height: 1px;\n  margin: 0.25rem -0.25rem;\n  border: 0;\n  background: var(--cht-line);\n}\n.cht-caption {\n  padding: 0.375rem 0.75rem 0.125rem;\n  color: var(--text-metadata);\n  font-size: 0.75rem;\n}\n.cht-box {\n  padding: 0.375rem 0.75rem;\n}\n.cht-input {\n  display: block;\n  width: 100%;\n  height: 2rem;\n  padding: 0 0.625rem;\n  border: 1px solid var(--cht-line);\n  border-radius: 0.5rem;\n  background: var(--cht-panel);\n  color: inherit;\n  font: inherit;\n}\n.cht .cht-search:focus-visible {\n  outline: none;\n}\n.cht-input::placeholder,\n.cht-new-title::placeholder,\n.cht-new-notes::placeholder {\n  color: var(--text-metadata);\n}\n.cht-input.cht-description,\n.cht-input.cht-rename {\n  height: auto;\n  padding: 0.375rem 0.625rem;\n  line-height: 1.25rem;\n  resize: none;\n}\n.cht-input.cht-rename {\n  margin: 0;\n  border-color: var(--cht-accent);\n  font-weight: 500;\n}\n.cht-task-row .cht-rename {\n  flex: 1;\n  height: 2rem;\n  padding-block: 0.3125rem;\n}\n.cht-named-text {\n  display: flex;\n  flex-direction: column;\n  min-width: 0;\n  padding-block: 0.25rem;\n}\n.cht-named-text small {\n  color: var(--text-metadata);\n  font-size: 0.75rem;\n}\n.cht-menu > .cht-input {\n  margin-bottom: 0.25rem;\n}\n.cht-colors {\n  display: flex;\n  gap: 0.375rem;\n  padding: 0.25rem 0.375rem 0.375rem;\n}\n.cht .cht-colors button {\n  width: 1rem;\n  height: 1rem;\n  padding: 0;\n  border-radius: 50%;\n  background: var(--tint);\n}\n.cht .cht-colors button[aria-pressed=\"true\"] {\n  box-shadow:\n    0 0 0 2px var(--cht-menu),\n    0 0 0 4px var(--tint);\n}\n.cht-ask {\n  display: flex;\n  flex-wrap: wrap;\n  justify-content: flex-end;\n  gap: 0.375rem;\n  width: 15rem;\n  padding: 0.375rem;\n}\n.cht-ask p {\n  width: 100%;\n  margin: 0 0 0.25rem;\n  line-height: 1.25rem;\n  overflow-wrap: anywhere;\n}\n\n.cht-due {\n  width: 17.5rem;\n  padding: 0.5rem;\n}\n.cht-soon {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 0.25rem;\n  margin-bottom: 0.5rem;\n}\n.cht-soon button.cht-control {\n  min-height: 1.5rem;\n  padding: 0 0.625rem;\n  font-size: 0.75rem;\n}\n.cht-calendar header {\n  display: flex;\n  align-items: center;\n  gap: 0.25rem;\n  padding-left: 0.5rem;\n}\n.cht-calendar b {\n  flex: 1;\n  font-weight: 600;\n}\n.cht-days {\n  display: grid;\n  grid-template-columns: repeat(7, 1fr);\n  margin-top: 0.25rem;\n  text-align: center;\n}\n.cht-weekday {\n  padding: 0.25rem 0;\n  color: var(--text-metadata);\n  font-size: 0.75rem;\n}\n.cht .cht-days button {\n  height: 2rem;\n  padding: 0;\n  border-radius: 0.5rem;\n  text-align: center;\n}\n.cht .cht-days button[data-outside] {\n  color: var(--text-metadata);\n}\n.cht .cht-days button:hover {\n  background: var(--cht-hover);\n}\n.cht .cht-due button:disabled {\n  opacity: 0.4;\n  pointer-events: none;\n}\n.cht-clock {\n  display: flex;\n  align-items: center;\n  gap: 0.5rem;\n  margin-top: 0.375rem;\n  padding: 0.5rem 0.5rem 0;\n  border-top: 1px solid var(--cht-line);\n  color: var(--text-subtle);\n}\n.cht-clock > .cht-input {\n  width: auto;\n  height: 2rem;\n  margin-left: auto;\n}\n.cht-due > .cht-hint {\n  margin: 0.375rem 0.5rem;\n}\n.cht-repeat {\n  display: flex;\n  flex-direction: column;\n  gap: 0.5rem;\n}\n.cht-units {\n  display: grid;\n  grid-template-columns: repeat(3, 1fr);\n  gap: 0.25rem;\n}\n.cht .cht-units button.cht-control {\n  justify-content: center;\n  min-height: 1.5rem;\n  padding: 0 0.625rem;\n  font-size: 0.75rem;\n}\n.cht .cht-units button[aria-pressed=\"true\"] {\n  background: var(--cht-accent);\n  color: #fff;\n}\n.cht-repeat-line {\n  display: flex;\n  align-items: center;\n  gap: 0.5rem;\n  padding: 0 0.5rem;\n  color: var(--text-subtle);\n  white-space: nowrap;\n}\n.cht .cht-repeat-line > button.cht-control {\n  margin-left: auto;\n  padding: 0.25rem 0.75rem;\n}\n.cht-repeat-ends {\n  padding-top: 0.5rem;\n  border-top: 1px solid var(--cht-line);\n}\n.cht-month-day .cht-hint {\n  margin: 0.25rem 0.5rem 0;\n}\n.cht-month-day label {\n  display: flex;\n  align-items: center;\n  gap: 0.5rem;\n  min-height: 1.875rem;\n  padding: 0 0.5rem;\n  cursor: pointer;\n}\n.cht-month-day input {\n  width: 1rem;\n  height: 1rem;\n  margin: 0;\n  accent-color: var(--cht-accent);\n}\n.cht-dates {\n  display: grid;\n  grid-template-columns: repeat(4, 1fr);\n  gap: 0.3125rem;\n  padding: 0 0.5rem;\n}\n.cht .cht-dates button.cht-chip {\n  justify-content: center;\n  height: 1.625rem;\n  padding: 0;\n  border: 1px solid var(--cht-line);\n  font-size: 0.75rem;\n}\n.cht .cht-dates button.cht-chip:hover {\n  background: var(--cht-hover);\n}\n.cht .cht-dates button[aria-pressed=\"true\"] {\n  border-style: dashed;\n  opacity: 0.6;\n  text-decoration: line-through;\n}\n/* Below the start date, in line with its name. */\n.cht-start {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 0.5rem;\n  min-height: 1.75rem;\n  margin-top: -0.125rem;\n  padding: 0 0 0.5rem 1.625rem;\n  border-bottom: 1px solid var(--cht-line);\n}\n/* The same below how it repeats. */\n.cht-repeat-lines {\n  display: flex;\n  flex-direction: column;\n  gap: 0.5rem;\n  padding: 0 0 0.5rem 1.625rem;\n  border-bottom: 1px solid var(--cht-line);\n  color: var(--text-subtle);\n  line-height: 1.25rem;\n}\n.cht-for-all {\n  width: max-content;\n}\n.cht-start-text {\n  color: var(--text-subtle);\n  line-height: 1.25rem;\n}\n.cht-start-text[data-start=\"set\"] {\n  color: var(--cht-green);\n}\n.cht-start-text[data-start=\"missed\"] {\n  color: var(--cht-red);\n}\n.cht .cht-start button.cht-control {\n  flex: none;\n  gap: 0.3125rem;\n  min-height: 1.75rem;\n  padding: 0 0.75rem 0 0.625rem;\n  font-size: 0.8125rem;\n}\n.cht button.cht-again {\n  display: inline;\n  padding: 0;\n  color: var(--cht-accent);\n  font-weight: 500;\n}\n.cht button.cht-again:hover {\n  text-decoration: underline;\n}\n.cht .cht-days button[aria-current] {\n  color: var(--cht-accent);\n  font-weight: 600;\n}\n.cht .cht-days button[aria-pressed=\"true\"] {\n  background: var(--cht-accent);\n  color: #fff;\n}\n\n/* Dialogs. */\n.cht-dialog-title {\n  display: inline-flex;\n  align-items: center;\n  gap: 0.5rem;\n  font-size: inherit;\n}\n.cht-form {\n  display: flex;\n  flex-direction: column;\n  gap: 0.75rem;\n}\n.cht-create-more {\n  display: inline-flex;\n  align-items: center;\n  margin-right: auto;\n}\n.cht-new-title {\n  width: 100%;\n  padding: 0.25rem 0;\n  border: 0;\n  outline: none;\n  background: none;\n  color: inherit;\n  font: inherit;\n  font-size: 1.0625rem;\n  font-weight: 600;\n}\n.cht .cht-new-title:focus-visible {\n  outline: none;\n}\n.cht-new-notes {\n  width: 100%;\n  min-height: 7.625rem;\n  padding: 0.625rem 0.75rem;\n  border: 1px solid var(--cht-line);\n  border-radius: 0.625rem;\n  background: var(--surface-inset);\n  color: inherit;\n  font: inherit;\n  line-height: 1.25rem;\n  resize: vertical;\n}\n.cht-panel-form {\n  display: flex;\n  flex-direction: column;\n  gap: 0.5rem;\n  padding: 0.25rem 0 0.5rem;\n}\n.cht-panel-form .cht-hint {\n  margin: 0;\n}\n.cht-link-field {\n  display: flex;\n  align-items: center;\n  gap: 0.375rem;\n}\n.cht-link-field > :first-child {\n  flex: 1;\n  min-width: 0;\n}\n/* As high as the button beside it. */\n.cht-link-field input {\n  height: 2rem;\n  min-height: 0;\n  padding: 0 0.75rem;\n}\n/* On the red, a field without a ground of its own hardly shows. */\n.cht-waiting-note input {\n  border-color: color-mix(in srgb, var(--text-standard) 22%, transparent);\n  background: var(--cht-panel);\n}\n.cht button.cht-found-task {\n  display: flex;\n  align-items: center;\n  gap: 0.5rem;\n  width: 100%;\n  min-height: 2rem;\n  padding: 0 0.5rem;\n  border-radius: 0.5rem;\n}\n.cht button.cht-found-task:hover {\n  background: var(--cht-hover);\n}\n.cht button.cht-found-task[aria-pressed=\"true\"] {\n  background: color-mix(in srgb, var(--cht-accent) 22%, transparent);\n}\n.cht-away {\n  display: flex;\n  flex-direction: column;\n  gap: 0.5rem;\n  /* Room for the tabs' focus ring. */\n  padding-top: 0.25rem;\n}\n.cht-archived {\n  max-height: 21rem;\n  overflow-y: auto;\n}\n.cht-archived-task {\n  display: flex;\n  align-items: center;\n  gap: 0.5rem;\n  min-height: 2.75rem;\n}\n.cht-deleted-task {\n  display: flex;\n  flex: 1;\n  align-items: center;\n  gap: 0.5rem;\n  min-width: 0;\n  padding-left: 0.5rem;\n}\n.cht-deleted-task small {\n  flex: none;\n  margin-left: auto;\n  color: var(--text-metadata);\n  font-size: 0.75rem;\n}\n.cht-archived-note {\n  display: flex;\n  align-items: center;\n  gap: 0.5rem;\n  min-height: 2.5rem;\n  margin: 0 0 0.25rem;\n  padding: 0.25rem 0.25rem 0.25rem 0.75rem;\n  border-radius: 0.625rem;\n  background: var(--surface-inset);\n  color: var(--text-subtle);\n}\n/* Two sections beside each other, or below where that is too narrow. */\n.cht-form {\n  container-type: inline-size;\n}\n.cht-new-fields {\n  display: grid;\n  gap: 0.75rem 2rem;\n}\n.cht-new-fields .cht-field {\n  min-height: 2.375rem;\n  padding: 0.125rem 0;\n  border: 0;\n}\n.cht .cht-new-fields button.cht-control {\n  padding: 0.25rem 0.75rem;\n}\n.cht-new-fields .cht-many {\n  --inside: 0.75rem;\n}\n/* Two people fit beside the field's name. */\n.cht-many:has(> .cht-chip) {\n  --inside: 0.625rem;\n}\n.cht-again-on {\n  margin: 0;\n  color: var(--text-subtle);\n  line-height: 1.25rem;\n  text-align: right;\n}\n@container (min-width: 32rem) {\n  .cht-new-fields {\n    grid-template-columns: repeat(2, minmax(0, 1fr));\n  }\n  .cht-new-notes {\n    min-height: 12.625rem;\n  }\n}\n.cht-link-types {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 0.25rem;\n}\n.cht .cht-link-types button.cht-pill {\n  padding: 0 0.5rem;\n  color: var(--text-subtle);\n}\n.cht .cht-link-types button.cht-pill[aria-pressed=\"true\"] {\n  background: color-mix(in srgb, var(--text-standard) 14%, transparent);\n  color: var(--text-standard);\n}\n.cht-types {\n  display: flex;\n  flex-direction: column;\n  gap: 0.375rem;\n}\n.cht-types label {\n  display: flex;\n  align-items: center;\n  gap: 0.5rem;\n  cursor: pointer;\n}\n.cht-types input {\n  margin: 0;\n  accent-color: var(--cht-accent);\n}\n.cht-permission {\n  display: flex;\n  align-items: center;\n  gap: 1rem;\n  min-height: 2.75rem;\n  border-bottom: 1px solid var(--cht-line);\n}\n.cht-permission:nth-last-of-type(1) {\n  border: 0;\n}\n.cht-permission > span:first-child {\n  flex: 1;\n}\n\n/* In a chat. */\n.cht button.cht-chat-card {\n  display: flex;\n  flex-direction: column;\n  gap: 0.375rem;\n  width: 22rem;\n  max-width: 100%;\n  padding: 0.6875rem 0.75rem;\n  border: 1px solid var(--cht-line);\n  border-radius: 0.75rem;\n  background: var(--cht-card);\n}\n.cht button.cht-chat-card:hover {\n  background: color-mix(in srgb, var(--text-standard) 4%, var(--cht-card));\n}\n.cht-mention {\n  padding: 0 0.3125rem;\n  border-radius: 0.3125rem;\n  background: color-mix(in srgb, var(--cht-accent) 20%, transparent);\n  color: var(--text-mention, var(--cht-accent));\n  font-weight: 500;\n}\n.cht.cht-link {\n  display: inline;\n  font: inherit;\n  font-weight: 500;\n}\n.cht-link .cht-mark {\n  vertical-align: -0.125rem;\n}\n.cht-slot {\n  width: 100%;\n  height: 100%;\n}\n.cht-slot button.cht-chat-card {\n  justify-content: center;\n  gap: 0.125rem;\n  width: 100%;\n  height: 100%;\n  padding-block: 0;\n}\n.cht-slot .cht-title {\n  overflow: hidden;\n  font-size: 0.8125rem;\n  line-height: 1.125rem;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n/* The filters where their names don't fit. */\n.cht-filters[data-bare] > * {\n  margin-right: -0.1875rem;\n}\n.cht .cht-filters[data-bare] button.cht-pill {\n  gap: 0.25rem;\n  padding: 0 0.25rem;\n}\n.cht .cht-filters[data-bare] button.cht-clear {\n  padding-right: 0.25rem;\n}\n.cht-filters[data-bare] .cht-filter-icon {\n  display: block;\n}\n.cht .cht-filters[data-bare] :is(.cht-pill .cht-cut, .cht-clear-all) {\n  display: none;\n}\n\n/* The page of the viewer's tasks of all channels. */\n.cht-home {\n  container: cht-home / inline-size;\n}\n.cht h1.cht-hhead {\n  display: flex;\n  flex: none;\n  align-items: center;\n  gap: 0.5rem;\n  height: 3.25rem;\n  margin: 0;\n  padding: 0 1.25rem;\n  font-size: 1rem;\n  font-weight: 600;\n}\n.cht-hbar {\n  display: flex;\n  flex: none;\n  align-items: center;\n  gap: 0.375rem;\n  padding: 0 0.75rem 0.75rem;\n}\n.cht .cht-hwords {\n  flex: none;\n  margin-right: 0;\n}\n.cht .cht-hwords button {\n  width: auto;\n  padding: 0 0.625rem;\n  font-size: 0.8125rem;\n  font-weight: 500;\n  white-space: nowrap;\n}\n.cht-hchips {\n  display: flex;\n  align-items: center;\n  gap: 0.375rem;\n  min-width: 0;\n  margin-left: 0.375rem;\n  overflow: hidden;\n}\n.cht button.cht-hchip {\n  display: inline-flex;\n  flex: 0 1 auto;\n  align-items: center;\n  gap: 0.375rem;\n  min-width: 0;\n  height: 2rem;\n  padding: 0 0.75rem;\n  border: 1px solid var(--cht-line);\n  border-radius: 1rem;\n  font-size: 0.8125rem;\n  white-space: nowrap;\n}\n.cht button.cht-hchip:hover {\n  background: var(--cht-hover);\n}\n.cht button.cht-hchip[aria-pressed=\"true\"] {\n  border-color: transparent;\n  background: color-mix(in srgb, var(--text-standard) 14%, transparent);\n  font-weight: 600;\n}\n.cht-hchip > span:not(.cht-cut) {\n  color: var(--text-metadata);\n  font-weight: 400;\n}\n.cht-hchip em {\n  color: var(--cht-red);\n  font-style: normal;\n}\n.cht-hview {\n  display: flex;\n  flex: 1;\n  flex-direction: column;\n  min-width: 0;\n  min-height: 0;\n  container: cht-hview / inline-size;\n  overflow-y: auto;\n}\n.cht-hview[data-view=\"list\"] {\n  overflow: hidden;\n}\n.cht-lane-name[data-tone=\"red\"] > .cht-icon {\n  color: var(--cht-red);\n}\n.cht button.cht-hopen {\n  display: block;\n  max-width: 100%;\n  padding: 0;\n  border-radius: 0;\n  font-weight: 500;\n}\n.cht-hchannel {\n  display: inline-flex;\n  align-items: center;\n  gap: 0.25rem;\n  min-width: 0;\n  color: var(--text-metadata);\n  font-size: 0.8125rem;\n}\n/* A task's circle. */\n.cht-ring,\n.cht button.cht-ring {\n  --tone: var(--text-subtle);\n  display: grid;\n  flex: none;\n  place-items: center;\n  width: 1.25rem;\n  height: 1.25rem;\n  padding: 0;\n  border: 2px solid var(--tone);\n  border-radius: 50%;\n  color: transparent;\n}\n.cht .cht-ring[data-tone=\"waiting\"],\n.cht .cht-ring[data-tone=\"late\"] {\n  --tone: var(--cht-red);\n}\n.cht .cht-ring[data-tone=\"today\"] {\n  --tone: var(--cht-accent);\n}\n.cht .cht-ring[data-tone=\"doing\"] {\n  --tone: var(--cht-orange);\n}\n.cht button.cht-ring:hover {\n  background: color-mix(in srgb, var(--tone) 22%, transparent);\n  color: var(--tone);\n}\n.cht .cht-ring[data-tone=\"done\"] {\n  border-color: var(--cht-accent);\n  background: var(--cht-accent);\n  color: #fff;\n}\n.cht .cht-ring > .cht-icon {\n  stroke-width: 3.5;\n}\n\n/* Day. */\n.cht-day {\n  width: 100%;\n  max-width: 61.25rem;\n  margin: 0 auto;\n  padding: 0.75rem 1.5rem 2rem;\n}\n.cht-day > header {\n  display: flex;\n  align-items: center;\n  gap: 2rem;\n  margin-bottom: 1.375rem;\n}\n.cht .cht-day > header > span {\n  font-size: 7.25rem;\n  font-weight: 200;\n  letter-spacing: -0.375rem;\n  line-height: 6.5rem;\n}\n.cht-day h2,\n.cht-week h2 {\n  margin: 0;\n  font-size: 1.625rem;\n  font-weight: 650;\n  line-height: 2rem;\n}\n.cht-day > header p {\n  max-width: 27.5rem;\n  margin: 0.25rem 0 0;\n  color: var(--text-metadata);\n  font-size: 0.9375rem;\n  line-height: 1.375rem;\n}\n.cht-hgroup {\n  display: grid;\n  grid-template-columns: 8rem minmax(0, 1fr);\n  padding: 0.4375rem 0;\n  border-top: 1px solid var(--cht-line);\n}\n.cht .cht-hgroup > h3 {\n  margin: 0;\n  padding-top: 0.6875rem;\n  color: var(--text-metadata);\n  font-size: 0.875rem;\n  font-weight: 600;\n  line-height: 1.25rem;\n}\n.cht .cht-hgroup > h3[data-tone=\"today\"] {\n  color: var(--text-standard);\n}\n.cht-hrow {\n  display: flex;\n  align-items: center;\n  gap: 0.75rem;\n  min-height: 2.625rem;\n  padding: 0.1875rem 0.625rem;\n  border-radius: 0.5rem;\n  font-size: 0.9375rem;\n  cursor: pointer;\n}\n.cht-hrow:hover,\n.cht-hrow[data-selected] {\n  background: var(--cht-hover);\n}\n.cht-hwhat {\n  flex: 1;\n  min-width: 0;\n}\n.cht-hwhat > small {\n  display: block;\n  color: var(--text-metadata);\n  font-size: 0.8125rem;\n  line-height: 1.125rem;\n}\n.cht-hwhat > small[data-mine] {\n  color: var(--cht-red);\n}\n.cht-htitle {\n  display: flex;\n  align-items: center;\n  gap: 0.625rem;\n}\n.cht-hrow[data-done] .cht-hopen,\n.cht-task-row[data-done] .cht-hopen {\n  color: var(--text-metadata);\n}\n.cht-hrow[data-done] .cht-hopen {\n  text-decoration: line-through;\n}\n.cht-hwhen {\n  flex: none;\n  color: var(--text-metadata);\n  font-size: 0.875rem;\n}\n.cht-hwhen[data-late] {\n  color: var(--cht-red);\n}\n/* As wide in every row, so that the faces and the dates line up. */\n.cht-hwho {\n  display: inline-flex;\n  flex: none;\n  width: calc(1.25rem + (var(--faces) - 1) * 0.875rem);\n}\n.cht-hpill {\n  --tint: var(--cht-gray);\n}\n.cht-hpill,\n.cht button.cht-hpill {\n  display: inline-flex;\n  flex: none;\n  align-items: center;\n  justify-content: center;\n  gap: 0.375rem;\n  width: 9rem;\n  height: 1.75rem;\n  padding: 0 0.75rem;\n  border-radius: 1rem;\n  background: color-mix(in srgb, var(--tint) 20%, transparent);\n  color: color-mix(in srgb, var(--tint) 45%, var(--text-standard));\n  font-size: 0.875rem;\n  font-weight: 500;\n}\n.cht button.cht-hpill:hover {\n  background: color-mix(in srgb, var(--tint) 32%, transparent);\n}\n.cht .cht-lane-head button.cht-hpill {\n  width: auto;\n  max-width: 100%;\n  font-weight: 600;\n}\n.cht-home .cht-lane-head .cht-count {\n  min-width: 1.625rem;\n  padding: 0 0.3125rem;\n  border-radius: 0.8125rem;\n  font-size: 0.8125rem;\n  line-height: 1.625rem;\n  text-align: center;\n}\n.cht-hadd {\n  cursor: default;\n}\n.cht-hadd:hover {\n  background: none;\n}\n.cht-hadd input {\n  flex: 1;\n  min-width: 0;\n  height: 2rem;\n  padding: 0;\n  border: 0;\n  outline: 0;\n  background: none;\n  color: inherit;\n  font: inherit;\n}\n.cht-hadd input::placeholder {\n  color: var(--text-metadata);\n}\n.cht button.cht-hplus {\n  display: grid;\n  flex: none;\n  place-items: center;\n  width: 1.25rem;\n  padding: 0;\n  color: var(--text-metadata);\n}\n.cht-hnone {\n  margin: 0;\n  padding: 0.6875rem 0.625rem;\n  color: var(--text-metadata);\n}\n\n/* Week. */\n.cht-week {\n  display: flex;\n  flex: 1 0 auto;\n  flex-direction: column;\n  padding: 0.75rem 1.25rem 1.5rem;\n}\n.cht-week > header {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 0.25rem 1rem;\n  min-height: 2rem;\n  margin-bottom: 1rem;\n}\n.cht-hdates {\n  --tint: var(--cht-blue);\n  display: flex;\n  align-items: center;\n  gap: 0.375rem;\n  color: var(--text-metadata);\n}\n.cht-hdates > b {\n  margin-left: 0.125rem;\n  padding: 0 0.5625rem;\n  border-radius: 1rem;\n  background: color-mix(in srgb, var(--tint) 18%, transparent);\n  color: var(--tint);\n  font-size: 0.8125rem;\n  font-weight: 500;\n  line-height: 1.375rem;\n}\n.cht-hdates > b[data-late] {\n  --tint: var(--cht-red);\n}\n.cht-hdays {\n  display: grid;\n  grid-template-columns: 2.35fr repeat(6, minmax(0, 1fr));\n  min-height: 26rem;\n}\n.cht-hday {\n  min-width: 0;\n  padding: 1.125rem 0.625rem 0.75rem 0.75rem;\n  border-left: 1px solid var(--cht-line);\n}\n.cht .cht-hday > h3 {\n  margin: 0;\n  font-weight: 400;\n}\n.cht-hday > h3 > b {\n  display: block;\n  font-size: 1.625rem;\n  font-weight: 300;\n  line-height: 2rem;\n}\n.cht .cht-hday > h3 > span {\n  color: var(--text-metadata);\n  font-size: 0.8125rem;\n}\n.cht-hday[data-empty] > h3 > b {\n  color: var(--text-metadata);\n}\n.cht-hday[data-over] {\n  background: color-mix(in srgb, var(--cht-accent) 14%, transparent);\n}\n.cht-hday[data-now] {\n  margin-right: 0.5rem;\n  padding: 1.125rem 1.25rem 1.25rem;\n  border: 0;\n  border-radius: 1.25rem;\n  background: linear-gradient(\n    165deg,\n    color-mix(in srgb, var(--cht-accent) 92%, white),\n    color-mix(in srgb, var(--cht-accent) 88%, black)\n  );\n  color: #fff;\n}\n.cht-hday[data-now] + .cht-hday {\n  border-left: 0;\n}\n.cht-hday[data-now][data-over] {\n  box-shadow: 0 0 0 3px color-mix(in srgb, var(--cht-accent) 45%, transparent);\n}\n.cht-hday[data-now] > h3 {\n  display: flex;\n  align-items: baseline;\n  gap: 0.75rem;\n}\n.cht-hday[data-now] > h3 > b {\n  color: inherit;\n  font-size: 3.25rem;\n  line-height: 3.375rem;\n}\n.cht-hday[data-now] > h3 > span {\n  color: inherit;\n  font-size: 1.125rem;\n  font-weight: 650;\n}\n.cht .cht-hday > p {\n  margin: 0.75rem 0 0;\n  opacity: 0.85;\n}\n.cht-hitem {\n  display: flex;\n  flex-direction: column;\n  gap: 0.5rem;\n  margin: 0.75rem -0.375rem 0;\n  padding: 0.25rem 0.375rem;\n  border-radius: 0.5rem;\n  line-height: 1.1875rem;\n  cursor: pointer;\n}\n.cht .cht-hitem > div {\n  min-width: 0;\n}\n.cht-hitem:hover,\n.cht-hitem[data-selected] {\n  background: color-mix(in srgb, currentColor 10%, transparent);\n}\n.cht :is(.cht-hitem, .cht-hline)[data-dragged] {\n  opacity: 0.4;\n}\n.cht .cht-hitem button.cht-hopen {\n  font-weight: 600;\n  text-overflow: clip;\n  white-space: normal;\n  overflow-wrap: anywhere;\n}\n.cht-hitem small {\n  display: block;\n  margin-top: 0.125rem;\n  color: var(--text-metadata);\n  font-size: 0.78125rem;\n  line-height: 1.125rem;\n}\n/* The priority takes no width, in room kept for it, so that it never goes to a\n * line of its own. */\n.cht .cht-hitem .cht-hopen:has(> .cht-mark) {\n  padding-right: 1.375rem;\n}\n.cht-hitem .cht-hopen > .cht-mark {\n  display: inline-flex;\n  margin: 0 -1.375rem 0 0.5rem;\n  vertical-align: -0.125rem;\n}\n.cht-hitem .cht-parent {\n  display: flex;\n  margin-top: 0.1875rem;\n}\n.cht-hitem .cht-chip {\n  display: flex;\n  width: fit-content;\n  margin-top: 0.375rem;\n}\n.cht-hwhere {\n  display: flex;\n  align-items: center;\n  gap: 0.375rem;\n  margin-top: 0.375rem;\n}\n.cht-hitem .cht-hpill {\n  display: flex;\n  width: fit-content;\n  min-width: 0;\n  max-width: 100%;\n  height: 1.5rem;\n  padding: 0 0.5625rem;\n  font-size: 0.8125rem;\n}\n.cht-hday[data-now] .cht-hitem {\n  flex-direction: row;\n  gap: 0.625rem;\n  font-size: 0.9375rem;\n  line-height: 1.3125rem;\n}\n.cht-hday[data-now] .cht-hitem small {\n  color: inherit;\n  opacity: 0.88;\n}\n.cht-hday[data-now] .cht-hitem .cht-mark {\n  color: inherit;\n}\n.cht-hday[data-now] .cht-hitem :is(.cht-parent, .cht-chip) {\n  border-color: color-mix(in srgb, currentColor 45%, transparent);\n  color: inherit;\n}\n.cht-hday[data-now] .cht-hitem[data-related] {\n  box-shadow: inset 0 0 0 1.5px\n    color-mix(in srgb, currentColor 65%, transparent);\n  background: color-mix(in srgb, currentColor 18%, transparent);\n}\n.cht-hday[data-now] .cht-hpill {\n  background: color-mix(in srgb, var(--tint) 30%, rgb(0 0 0 / 38%));\n  color: inherit;\n}\n.cht .cht-hday[data-now] .cht-ring {\n  --tone: #fff;\n}\n.cht-hbelow {\n  display: grid;\n  grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));\n  gap: 1.25rem 2rem;\n  margin-top: 1.5rem;\n}\n.cht .cht-hbelow h3 {\n  margin: 0 0 0.5rem;\n  font-size: 0.875rem;\n  font-weight: 650;\n}\n.cht-hline {\n  display: flex;\n  align-items: center;\n  gap: 0.625rem;\n  min-height: 2.125rem;\n  margin: 0 -0.375rem;\n  padding: 0 0.375rem;\n  border-radius: 0.5rem;\n  cursor: pointer;\n}\n.cht-hline:hover,\n.cht-hline[data-selected] {\n  background: var(--cht-hover);\n}\n.cht-hline > .cht-htitle {\n  flex: 1;\n  min-width: 0;\n}\n.cht .cht-hline > .cht-hpill {\n  width: auto;\n  max-width: 45%;\n}\n.cht-hlifted {\n  display: inline-block;\n  max-width: 16rem;\n  padding: 0.5rem 0.75rem;\n  border-radius: 0.5rem;\n  background: var(--cht-menu);\n  box-shadow: 0 0.5rem 1.5rem rgb(0 0 0 / 35%);\n  font-weight: 600;\n  cursor: grabbing;\n}\n\n/* The list, whose rows are the channel's own List's. */\n.cht-task-row > .cht-hchannel {\n  flex: none;\n  width: 7.5rem;\n  font-size: 0.875rem;\n}\n/* A long question gives way to the title. */\n.cht-home .cht-task-row > .cht-title {\n  flex: 1 1 auto;\n}\n.cht-home .cht-task-row > .cht-waits-line {\n  flex-shrink: 1000;\n  min-width: 7rem;\n}\n.cht-task-row > .cht-faces:last-child {\n  flex: none;\n  justify-content: flex-end;\n  width: 2.75rem;\n}\n\n/* A task beside them: its channel and number, which open it there. */\n.cht button.cht-where {\n  display: inline-flex;\n  align-items: center;\n  align-self: flex-start;\n  gap: 0.375rem;\n  max-width: 100%;\n  height: 1.625rem;\n  padding: 0 0.5rem;\n  border-radius: 0.5rem;\n  background: var(--surface-inset);\n  font-size: 0.8125rem;\n}\n.cht .cht-where > .cht-id {\n  flex: none;\n  font-size: inherit;\n}\n.cht button.cht-where:hover {\n  background: color-mix(in srgb, var(--text-standard) 6%, var(--surface-inset));\n}\n\n/* On hover over the sidebar's entry. */\n.cht-hpreview {\n  width: 23rem;\n  max-width: 100%;\n  padding: 0.25rem;\n}\n.cht.cht-hpreview > p {\n  margin: 0;\n  padding: 0.375rem 0.5rem;\n  color: var(--text-metadata);\n}\n.cht.cht-hpreview h3 {\n  margin: 0;\n  padding: 0.5rem 0.5rem 0.25rem;\n  color: var(--text-metadata);\n  font-size: 0.75rem;\n  font-weight: 600;\n}\n.cht button.cht-hfew {\n  display: flex;\n  align-items: center;\n  gap: 0.75rem;\n  width: 100%;\n  height: 2rem;\n  padding: 0 0.5rem;\n  border-radius: 0.5rem;\n}\n.cht button.cht-hfew:hover {\n  background: var(--cht-hover);\n}\n.cht-hfew > .cht-cut {\n  flex: 1;\n}\n.cht-hfew > .cht-hchannel {\n  max-width: 9rem;\n}\n\n/* Over the headings' own colours above. */\n.cht h3[data-tone=\"red\"] {\n  color: var(--cht-red);\n}\n\n@container cht-hview (max-width: 52rem) {\n  .cht-hpill,\n  .cht button.cht-hpill {\n    width: auto;\n    max-width: 9rem;\n  }\n}\n/* In a day's narrow column the priority goes beside the circle. */\n@container cht-hview (min-width: 40rem) {\n  .cht-hitem {\n    position: relative;\n  }\n  .cht-hday:not([data-now]) .cht-hopen > .cht-mark {\n    position: absolute;\n    top: 0.4375rem;\n    left: 2.125rem;\n    margin: 0;\n  }\n  .cht .cht-hday:not([data-now]) .cht-hopen:has(> .cht-mark) {\n    padding-right: 0;\n  }\n}\n@container cht-hview (min-width: 40rem) and (max-width: 56rem) {\n  .cht-hdays {\n    grid-template-columns: repeat(6, minmax(0, 1fr));\n    grid-template-rows: auto minmax(12rem, 1fr);\n  }\n  .cht-hday[data-now] {\n    display: grid;\n    grid-column: 1 / -1;\n    grid-template-columns: 1fr 1fr;\n    column-gap: 1.5rem;\n    align-items: start;\n    margin: 0 0 0.75rem;\n  }\n  .cht .cht-hday[data-now] > :is(h3, p) {\n    grid-column: 1 / -1;\n  }\n}\n@container cht-hview (max-width: 40rem) {\n  .cht-day {\n    padding-inline: 1rem;\n  }\n  .cht-day > header {\n    gap: 1rem;\n  }\n  .cht .cht-day > header > span {\n    font-size: 4rem;\n    letter-spacing: -0.1875rem;\n    line-height: 4rem;\n  }\n  .cht-day h2,\n  .cht-week h2 {\n    font-size: 1.25rem;\n    line-height: 1.625rem;\n  }\n  .cht-hgroup {\n    grid-template-columns: minmax(0, 1fr);\n  }\n  .cht .cht-hgroup > h3 {\n    padding-top: 0.375rem;\n  }\n  .cht-hrow {\n    gap: 0.5rem;\n    padding-inline: 0;\n  }\n  .cht-hrow > .cht-tile {\n    display: none;\n  }\n  .cht-hdays {\n    display: flex;\n    flex-direction: column;\n    min-height: 0;\n  }\n  .cht-hday,\n  .cht-hday[data-now] + .cht-hday {\n    padding: 0.5rem 0 0.75rem;\n    border-top: 1px solid var(--cht-line);\n    border-left: 0;\n  }\n  .cht-hday[data-now] {\n    margin: 0 0 0.5rem;\n    padding: 0.75rem 1rem 1rem;\n    border-top: 0;\n  }\n  .cht-hday:not([data-now]) > h3 {\n    display: flex;\n    align-items: baseline;\n    gap: 0.5rem;\n  }\n  .cht-hday:not([data-now]) > h3 > b {\n    font-size: 1.125rem;\n    line-height: 1.5rem;\n  }\n  .cht-hitem {\n    flex-direction: row;\n  }\n  .cht-task-row > .cht-hchannel {\n    width: auto;\n    max-width: 6rem;\n  }\n}\n/* On a phone, what a row says about its task goes below the title. */\n@container cht-hview (max-width: 32rem) {\n  .cht-hrow:not(.cht-hadd) {\n    position: relative;\n    flex-wrap: wrap;\n    gap: 0.25rem 0.625rem;\n    padding: 0.375rem 0 0.375rem 1.875rem;\n  }\n  .cht-hrow:not(.cht-hadd) > .cht-ring {\n    position: absolute;\n    top: 0.4375rem;\n    left: 0;\n  }\n  .cht-hrow > .cht-hwhat {\n    flex-basis: 100%;\n  }\n  .cht-hrow > .cht-hwho {\n    width: auto;\n  }\n  .cht-hrow:not(.cht-hadd) > .cht-hpill {\n    order: -1;\n  }\n  .cht-hrow > .cht-hwhat {\n    order: -2;\n  }\n  .cht-hrow:not(.cht-hadd) > .cht-hpill {\n    height: 1.5rem;\n    padding: 0 0.5625rem;\n    font-size: 0.8125rem;\n  }\n  .cht-home .cht-task-row {\n    flex-wrap: wrap;\n    row-gap: 0.125rem;\n    padding-block: 0.375rem;\n  }\n  .cht-home .cht-task-row::before {\n    flex-basis: 100%;\n    order: 2;\n    content: \"\";\n  }\n  .cht-home .cht-task-row > .cht-id {\n    flex: none;\n  }\n  .cht-home .cht-task-row > .cht-title {\n    flex: 1 1 0;\n    min-width: 50%;\n  }\n  .cht-home .cht-task-row > .cht-faces {\n    order: 1;\n  }\n  .cht-home .cht-task-row > :is(.cht-hchannel, .cht-chips, .cht-waits-line) {\n    display: flex;\n    order: 3;\n  }\n  .cht-home .cht-task-row > .cht-hchannel {\n    max-width: 9rem;\n  }\n  .cht-home .cht-task-row .cht-chip {\n    display: inline-flex;\n  }\n  .cht-home .cht-task-row > .cht-waits-line {\n    flex: 1 1 0;\n    max-width: none;\n  }\n  .cht-home .cht-task-row > .cht-waits-line > .cht-cut {\n    position: static;\n    width: auto;\n    clip-path: none;\n  }\n}\n@container cht-home (max-width: 44rem) {\n  .cht-hbar {\n    flex-wrap: wrap;\n  }\n  .cht-hbar::after {\n    flex-basis: 100%;\n    order: 1;\n    content: \"\";\n  }\n  .cht-hbar > .cht-hwords:not(:first-child),\n  .cht-hbar > .cht-hchips {\n    order: 2;\n  }\n  .cht-hbar > .cht-hchips {\n    margin-left: 0;\n  }\n  .cht-hbar > .cht-hwords:last-of-type {\n    margin-left: auto;\n  }\n}\n";

// src/ui/page.tsx
	const PageContext = react$1.createContext(void 0);
	const PageProvider = PageContext.Provider;
	function usePage() {
		const page = react$1.useContext(PageContext);
		if (!page) throw new Error("Not inside a task page");
		return page;
	}
	function useMayEdit(task) {
		const { board } = usePage();
		return board.can("editTasks") && !task.newer;
	}
	const UiContext = react$1.createContext(void 0);
	function Hint({ children, text }) {
		const ui = react$1.useContext(UiContext);
		return ui && text ? /* @__PURE__ */ react$1.createElement(ui.Tooltip, {
			content: text,
			side: "bottom"
		}, children) : children;
	}
	function useWidth(element) {
		const [width, setWidth] = react$1.useState(0);
		react$1.useLayoutEffect(() => {
			const shown = element.current;
			if (!shown) return;
			const measure = () => setWidth(shown.clientWidth);
			measure();
			const resized = new ResizeObserver(measure);
			resized.observe(shown);
			return () => resized.disconnect();
		}, [element]);
		return width;
	}
	const STYLE = `${PLUGIN_ID}-${styles_default.length}`;
	function Styled({ as: Element = "div", className = "", ...props }) {
		return /* @__PURE__ */ react$1.createElement(Element, {
			...props,
			className: `cht ${className}`
		}, /* @__PURE__ */ react$1.createElement("style", {
			href: STYLE,
			precedence: "medium"
		}, styles_default), props.children);
	}
	const isComposing = (event) => event.isComposing || event.keyCode === 229;
	const isEnter = (event) => event.key === "Enter" && !isComposing(event.nativeEvent);
	const onEscape = (leave) => (event) => {
		if (event.key !== "Escape") return;
		event.stopPropagation();
		if (!isComposing(event.nativeEvent)) leave();
	};
	function usePeople(session, pubkeys) {
		const { media, names, profiles } = session;
		const key = pubkeys.join();
		const [, redraw] = react$1.useReducer((count) => count + 1, 0);
		react$1.useEffect(() => {
			const ids = key ? key.split(",") : [];
			const stop = [profiles.subscribe(redraw, ids), names?.subscribe(redraw)];
			profiles.ensure(ids).catch(() => {});
			return () => {
				for (const end of stop) end?.();
			};
		}, [
			key,
			names,
			profiles
		]);
		return (pubkey) => {
			const profile = profiles.snapshot().get(pubkey);
			const fallback = profile?.name ?? pubkey.slice(0, 8);
			return {
				pubkey,
				handle: fallback,
				name: names?.resolve(pubkey, fallback) ?? fallback,
				picture: profile?.picture && media(profile.picture, "avatar"),
				agent: !!profile?.isAgent
			};
		};
	}
	function useMembers() {
		const { session, state, viewer } = usePage();
		const known = usePeople(session, [.../* @__PURE__ */ new Set([...state.roster.keys(), ...state.tasks.flatMap((task) => task.assignees)])].sort());
		const person = (pubkey) => {
			const found = known(pubkey);
			return state.roster.get(pubkey) === "bot" ? {
				...found,
				agent: true
			} : found;
		};
		return {
			members: [...state.roster].filter(([, role]) => role !== "writer").map(([pubkey]) => person(pubkey)).sort((a, b) => Number(b.pubkey === viewer) - Number(a.pubkey === viewer) || a.name.localeCompare(b.name)),
			person
		};
	}
	const UNDO_MS = 5e3;
	const messageOf = (reason) => reason instanceof Error ? reason.message : "Something went wrong.";
	const FIELD_NAME$1 = {
		kind: "type",
		due: "due date",
		start: "start date",
		repeat: "repeat",
		doneWhen: "“done when”",
		parent: "“subtask of”",
		refs: "links",
		waiting: "“waiting for”"
	};
	const ForAllContext = react$1.createContext(false);
	function useChanges() {
		const forAll = react$1.useContext(ForAllContext);
		const { board, channel, closeTask, families, finishParts, session, state, ui, viewer } = usePage();
		const { person } = useMembers();
		const failed = (reason) => {
			ui.toast({
				message: messageOf(reason),
				tone: "error"
			});
		};
		const attempt = async (work) => {
			try {
				await work();
				return true;
			} catch (reason) {
				failed(reason);
				return false;
			}
		};
		const settle = (result, changes, again = (task) => edit(task, changes)) => {
			if (result.status === "saved") return;
			const { fields, task } = result;
			const what = fields.map((field) => FIELD_NAME$1[field] ?? field).join(", ");
			ui.toast({
				message: `Someone else just changed the ${what} of #${task.number}.`,
				action: {
					label: "Use mine",
					onClick: () => void again(task)
				}
			});
		};
		const edit = async (task, changes) => {
			if (board.leftBy(task, changes).length) {
				finishParts(task, changes);
				return false;
			}
			return attempt(async () => {
				const result = await board.editTask(task, changes, forAll);
				settle(result, changes);
				if (result.status === "saved") offerCancel(task, result.task);
				if (forAll) await editNewest(task, changes);
			});
		};
		const offerCancel = (before, after) => {
			const { lanes } = state;
			const to = laneFor(lanes, after);
			const parts = openParts(after.id, families, lanes);
			if (to.type !== "canceled" || !parts.length) return;
			if (laneFor(lanes, before).type === "canceled") return;
			const many = parts.length > 1;
			ui.toast({
				message: `#${after.number} is canceled, but ${many ? `${parts.length} subtasks aren’t` : "1 subtask isn’t"} finished.`,
				action: {
					label: many ? "Cancel them too" : "Cancel it too",
					onClick: () => {
						for (const part of parts) edit(part, { lane: to.id });
					}
				}
			});
		};
		const editNewest = async (task, changes) => {
			const newest = newestOf(task, state.tasks);
			if (!newest || newest.id === task.id) return;
			if (!isUnstarted(newest, state.lanes)) return;
			const copied = forNext(changes, seconds());
			if (!copied) return;
			const { assignees } = copied;
			const result = await board.editTask(newest, copied, true);
			settle(result, copied);
			if (result.status === "saved" && assignees) tell(result.task, assignees.filter((pubkey) => !newest.assignees.includes(pubkey)));
		};
		const tick = (task, item) => attempt(async () => {
			const notes = ticked(task.notes, item, !item.done);
			const { status } = await board.editTask(task, { notes });
			if (status === "clash") throw new Error("That item is gone: someone else changed the checklist in the meantime.");
		});
		const addPart = (task, fields) => attempt(() => board.addTask({
			...fields,
			parent: task.id,
			lane: state.lanes.lanes.find(({ type }) => type === "todo")?.id
		}));
		const split = async (task, item) => {
			const { below, notes } = withoutItem(task.notes, item);
			const title = wordsOf(item.text);
			const rest = [title === item.text ? "" : item.text, below];
			return await addPart(task, {
				title: title || item.text,
				notes: rest.filter(Boolean).join("\n\n")
			}) && edit(task, { notes });
		};
		const post = postIn(session, channel);
		const startChat = (task) => attempt(() => newChat(board, channel, task, post));
		const others = (pubkeys) => pubkeys.filter((pubkey) => pubkey !== viewer).map(person);
		const tell = async (task, pubkeys) => {
			const people = others(pubkeys);
			if (!people.length) return;
			try {
				await tellAssigned(board, channel, task, people, post);
			} catch {
				failed(/* @__PURE__ */ new Error("Assigned, but unable to send the message."));
			}
		};
		const unsent = () => failed(/* @__PURE__ */ new Error("Saved, but unable to send the message."));
		const setStart = async (task, start, more = {}) => {
			const changes = {
				...more,
				start,
				asked: start && seconds()
			};
			let saved;
			await attempt(async () => {
				const result = await board.editTask(task, changes, forAll);
				settle(result, changes, (theirs) => setStart(theirs, start, more));
				if (result.status === "saved") saved = result.task;
			});
			if (!saved) return false;
			const agents = others(startConcerns(board, task, saved, (pubkey) => person(pubkey).agent));
			if (agents.length) tellStart(board, channel, saved, task, agents, post).catch(unsent);
			return true;
		};
		const setRepeat = async (task, rule) => {
			const again = { next: void 0 };
			if (!rule) return edit(task, { repeat: void 0 });
			if (!isUnstarted(task, state.lanes)) return edit(task, {
				...again,
				repeat: repeatingFrom(rule, task, seconds())
			});
			const { due, repeat, start } = repeating(rule, task, seconds());
			const changes = {
				...again,
				repeat,
				...due !== task.due && { due }
			};
			return start === task.start ? edit(task, changes) : setStart(task, start, changes);
		};
		const startNow = (task) => {
			const now = seconds();
			if (task.assignees.some((pubkey) => person(pubkey).agent)) return setStart(task, now);
			const lane = state.lanes.lanes.find(({ type }) => type === "doing");
			return edit(task, {
				...lane && { lane: lane.id },
				...(!lane || (task.start ?? 0) > now) && { start: now }
			});
		};
		const remind = (task) => attempt(async () => {
			await askAgain(board, channel, task, others(task.assignees), post);
			await board.editTask(task, { asked: seconds() });
		});
		const wait = async (task, waiting) => {
			let saved;
			await attempt(async () => {
				const result = await board.editTask(task, { waiting });
				settle(result, { waiting });
				if (result.status === "saved") saved = result.task;
			});
			if (!saved) return false;
			const who = concerned(task.waiting, waiting, viewer);
			if (who && state.roster.has(who)) tellWaiting(board, channel, saved, task.waiting, person(who), post).catch(unsent);
			return true;
		};
		const reply = (task, text) => attempt(async () => {
			const { waiting } = task;
			if (!waiting) return;
			const asker = person(waiting.by);
			const sent = await tell$1(board, channel, task, [asker], `@${asker.handle} ${text}${state.solo ? `\n${linkTo({
				channel,
				task: task.id
			})}` : ""}`, post);
			if (!await board.messageArrives(sent)) throw new Error("Unable to send the message.");
			const over = { waiting: void 0 };
			if (board.can("editTasks")) settle(await board.editTask(task, over), over);
			ui.toast({ message: state.solo ? "Replied in the chat." : "Replied in the task's chat." });
		});
		const archive = async (task, archived) => {
			if (archived) closeTask(task.id);
			if (!await edit(task, { archived })) return;
			ui.toast({
				message: `#${task.number} ${archived ? "archived" : "restored"}.`,
				...archived ? {
					duration: UNDO_MS,
					action: {
						label: "Undo",
						onClick: () => void edit({
							...task,
							archived
						}, { archived: false })
					}
				} : {}
			});
		};
		const moveLane = (id, before) => attempt(() => board.editLanes({
			move: id,
			...before ? { before } : {}
		}));
		const copy = (text, done) => attempt(async () => {
			await navigator.clipboard.writeText(text);
			ui.toast({ message: done });
		});
		return {
			addPart,
			archive,
			attempt,
			copy,
			edit,
			moveLane,
			remind,
			reply,
			setRepeat,
			setStart,
			split,
			startChat,
			startNow,
			tell,
			tick,
			wait
		};
	}
	function useNames() {
		const { state } = usePage();
		const { person } = useMembers();
		return {
			lane: (task) => laneFor(state.lanes, task).name,
			label: (id) => state.labels.find((label) => label.id === id)?.name ?? "a deleted label",
			module: (id) => state.modules.find((module) => module.id === id)?.name ?? "a deleted module",
			person: (pubkey) => person(pubkey).name,
			task: (id) => {
				const task = state.tasks.find((other) => other.id === id);
				return task ? `#${task.number} ${task.title}` : "a deleted task";
			}
		};
	}

// src/reviews.ts
	const STATE_OF = {
		1630: "open",
		1631: "merged",
		1632: "closed",
		1633: "draft"
	};
	const KEY$2 = /^[0-9a-f]{64}$/i;
	function reviewIn(ref) {
		const address = addressOf(ref);
		if (!address?.startsWith("buzz://pr") || !URL.canParse(address)) return void 0;
		const { hostname, searchParams } = new URL(address);
		const [id = "", owner = "", repository = ""] = [
			"id",
			"owner",
			"d"
		].map((name) => searchParams.get(name) ?? "");
		return hostname === "pr" && KEY$2.test(id) && KEY$2.test(owner) && repository ? {
			id: id.toLowerCase(),
			owner: owner.toLowerCase(),
			repository
		} : void 0;
	}
	function mergedOf(refs, found) {
		const states = [...new Set(refs.flatMap((ref) => reviewIn(ref)?.id ?? []))].map((id) => found.get(id)?.state).filter((state) => state !== "closed");
		const merged = states.filter((state) => state === "merged").length;
		return merged ? {
			merged,
			all: states.length
		} : void 0;
	}
	function reviewAt({ id, owner, repository }, events) {
		const review = events.find((event) => event.kind === 1618 && event.id === id);
		const home = events.find((event) => event.kind === 30617 && event.pubkey === owner && tag(event, "d") === repository);
		if (!review || !home || tag(review, "a") !== `30617:${owner}:${repository}`) return void 0;
		const maintainers = home.tags.filter(([name]) => name === "maintainers").flatMap(([, ...pubkeys]) => pubkeys);
		const allowed = /* @__PURE__ */ new Set([
			review.pubkey,
			owner,
			...maintainers
		]);
		const newest = events.filter(({ kind, pubkey, tags }) => kind in STATE_OF && allowed.has(pubkey) && tags.some(([name, value, , marker]) => name === "e" && value === id && marker === "root")).reduce((last, event) => last && last.created_at > event.created_at ? last : event, void 0);
		return {
			title: tag(review, "subject") ?? review.content.split("\n")[0] ?? "",
			state: newest ? STATE_OF[newest.kind] : "open"
		};
	}
	const TOGETHER_MS = 30;
	const FRESH_MS = 1e4;
	const RETRY_MS$1 = 1e4;
	const READ_MS$1 = 15e3;
	const LOOK_AGAIN_MS$1 = 3e5;
	const AT_ONCE = 50;
	function openReviews(read, onReturn) {
		const watched = /* @__PURE__ */ new Map();
		const askedAt = /* @__PURE__ */ new Map();
		const listeners = /* @__PURE__ */ new Set();
		let due = /* @__PURE__ */ new Map();
		let found = /* @__PURE__ */ new Map();
		let soon;
		let stop;
		const ask = (places) => {
			const now = Date.now();
			for (const place of places) {
				if (now - (askedAt.get(place.id) ?? -1e4) < FRESH_MS) continue;
				askedAt.set(place.id, now);
				due.set(place.id, place);
			}
			if (due.size && !soon) soon = setTimeout(readDue, TOGETHER_MS);
		};
		const askAll = () => ask([...watched.values()].map(({ place }) => place));
		function readDue() {
			soon = void 0;
			const places = [...due.values()];
			due = /* @__PURE__ */ new Map();
			for (let at = 0; at < places.length; at += AT_ONCE) load(places.slice(at, at + AT_ONCE));
		}
		async function load(places) {
			const ids = places.map(({ id }) => id);
			let events;
			try {
				events = await read([
					{
						kinds: [1618],
						ids,
						limit: ids.length
					},
					{
						kinds: Object.keys(STATE_OF).map(Number),
						"#e": ids,
						limit: 500
					},
					{
						kinds: [30617],
						authors: [...new Set(places.map(({ owner }) => owner))],
						"#d": [...new Set(places.map(({ repository }) => repository))],
						limit: 500
					}
				], AbortSignal.timeout(READ_MS$1));
			} catch {
				for (const id of ids) askedAt.delete(id);
				setTimeout(askAll, RETRY_MS$1);
			}
			const next = new Map(found);
			for (const place of places) next.set(place.id, events ? reviewAt(place, events) : found.get(place.id));
			found = next;
			for (const listener of [...listeners]) listener();
		}
		return {
			snapshot: () => found,
			subscribe(listener) {
				listeners.add(listener);
				return () => void listeners.delete(listener);
			},
			watch(places) {
				for (const place of places) {
					const by = watched.get(place.id)?.by ?? 0;
					watched.set(place.id, {
						place,
						by: by + 1
					});
				}
				if (watched.size && !stop) {
					const looking = setInterval(askAll, LOOK_AGAIN_MS$1);
					const stopReturn = onReturn(askAll);
					stop = () => {
						clearInterval(looking);
						stopReturn();
					};
				}
				ask(places);
				return () => {
					for (const { id } of places) {
						const last = watched.get(id);
						if (last && last.by > 1) watched.set(id, {
							...last,
							by: last.by - 1
						});
						else watched.delete(id);
					}
					if (watched.size) return;
					stop?.();
					stop = void 0;
				};
			}
		};
	}

// src/ui/reviews.ts
	const opened = /* @__PURE__ */ new WeakMap();
	function onReturn(listener) {
		const shown = () => {
			if (document.visibilityState === "visible") listener();
		};
		window.addEventListener("focus", shown);
		document.addEventListener("visibilitychange", shown);
		return () => {
			window.removeEventListener("focus", shown);
			document.removeEventListener("visibilitychange", shown);
		};
	}
	function reviewsOf(session) {
		const known = opened.get(session);
		if (known) return known;
		const reviews = openReviews(async (filters, signal) => {
			if (!session.snapshotRead) throw new Error("Unable to read reviews here.");
			return session.snapshotRead(filters, { signal });
		}, onReturn);
		opened.set(session, reviews);
		return reviews;
	}
	function useReviews(refs) {
		const reviews = reviewsOf(usePage().session);
		const key = refs.map(({ key, url }) => url ?? key).join("\n");
		react$1.useEffect(() => reviews.watch(refs.flatMap((ref) => reviewIn(ref) ?? [])), [reviews, key]);
		return react$1.useSyncExternalStore(reviews.subscribe, reviews.snapshot);
	}

// src/ui/parts.tsx
	function Section({ about, action, children, name }) {
		return /* @__PURE__ */ react$1.createElement("section", {
			"aria-label": name,
			className: "cht-section"
		}, /* @__PURE__ */ react$1.createElement("header", null, /* @__PURE__ */ react$1.createElement("h3", null, name, about ? /* @__PURE__ */ react$1.createElement("span", { className: "cht-about" }, about) : null), action), children);
	}
	const TINTS$1 = [
		"blue",
		"green",
		"yellow",
		"purple",
		"orange",
		"teal",
		"indigo"
	];
	const tintOf = (pubkey) => TINTS$1[Number.parseInt(pubkey.slice(0, 6), 16) % TINTS$1.length];
	function Face({ hint = false, person }) {
		const { agent, name, picture, pubkey } = person;
		const [broken, setBroken] = react$1.useState();
		const face = /* @__PURE__ */ react$1.createElement("span", {
			"aria-hidden": "true",
			className: "cht-face",
			"data-agent": agent || void 0,
			"data-color": tintOf(pubkey)
		}, picture && picture !== broken ? /* @__PURE__ */ react$1.createElement("img", {
			alt: "",
			onError: () => setBroken(picture),
			src: picture
		}) : name.charAt(0).toUpperCase());
		return hint ? /* @__PURE__ */ react$1.createElement(Hint, { text: name }, face) : face;
	}
	function Faces({ pubkeys }) {
		const { person } = useMembers();
		if (!pubkeys.length) return null;
		const names = pubkeys.map((pubkey) => person(pubkey).name).join(", ");
		return /* @__PURE__ */ react$1.createElement("span", {
			"aria-label": `Assigned to ${names}`,
			className: "cht-faces",
			role: "img"
		}, pubkeys.slice(0, 3).map((pubkey) => /* @__PURE__ */ react$1.createElement(Face, {
			hint: true,
			key: pubkey,
			person: person(pubkey)
		})), pubkeys.length > 3 ? /* @__PURE__ */ react$1.createElement("span", { className: "cht-face" }, "+", pubkeys.length - 3) : null);
	}
	const LabelDot = ({ color }) => /* @__PURE__ */ react$1.createElement("i", {
		className: "cht-dot",
		"data-color": color
	});
	function DueChip({ task }) {
		const { state, today } = usePage();
		if (!task.due) return null;
		const late = task.due <= today && isUnfinished(laneFor(state.lanes, task));
		return /* @__PURE__ */ react$1.createElement("span", {
			className: "cht-chip",
			"data-late": late || void 0
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "calendar",
			size: 12
		}), dayLabel(task.due, today));
	}
	const START_ICON = {
		missed: "clockAlert",
		plain: "clock",
		set: "clockCheck",
		unset: "clockAsk"
	};
	const hintOf = (task, { person, today }) => startHint(task, (pubkey) => person(pubkey).agent, (pubkey) => person(pubkey).name, today);
	const lookFor = (task, { person, today }) => lookOf(task, (pubkey) => person(pubkey).agent, today);
	function StartChip(props) {
		const { lanes, task, today } = props;
		if (!isDeferred(task, lanes)) return null;
		const look = lookFor(task, props);
		return /* @__PURE__ */ react$1.createElement(Hint, { text: hintOf(task, props) }, /* @__PURE__ */ react$1.createElement("span", {
			className: "cht-chip",
			"data-late": look === "missed" || void 0,
			"data-start": look
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: START_ICON[look],
			size: 12
		}), startText(task, today)));
	}
	function StartClock({ task }) {
		const { state, today } = usePage();
		const { person } = useMembers();
		if (!isDeferred(task, state.lanes)) return null;
		const starting = {
			lanes: state.lanes,
			person,
			task,
			today
		};
		const look = lookFor(task, starting);
		const hint = hintOf(task, starting);
		return /* @__PURE__ */ react$1.createElement(Hint, { text: hint }, /* @__PURE__ */ react$1.createElement("span", {
			"aria-label": hint,
			className: "cht-start-clock",
			"data-start": look,
			role: "img"
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: START_ICON[look],
			size: 14
		})));
	}
	function StartDay({ task }) {
		const { state, today } = usePage();
		if (!isDeferred(task, state.lanes)) return null;
		const missed = dayOf(/* @__PURE__ */ new Date(task.start * 1e3)) < today;
		return /* @__PURE__ */ react$1.createElement("span", {
			className: "cht-chip",
			"data-late": missed || void 0
		}, startText(task, today));
	}
	function SubtaskSign({ task }) {
		const parent = usePage().families.parentOf(task.id);
		if (!parent) return null;
		const hint = subtaskOf(parent);
		return /* @__PURE__ */ react$1.createElement(Hint, { text: hint }, /* @__PURE__ */ react$1.createElement("span", {
			"aria-label": hint,
			className: "cht-start-clock",
			role: "img"
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "stack",
			size: 14
		})));
	}
	const subtaskOf = ({ number, title }) => `Subtask of #${number} ${title}`;
	const ParentName = ({ parent }) => parent ? /* @__PURE__ */ react$1.createElement(Hint, { text: subtaskOf(parent) }, /* @__PURE__ */ react$1.createElement("span", { className: "cht-parent" }, /* @__PURE__ */ react$1.createElement(Icon, {
		name: "stack",
		size: 15
	}), /* @__PURE__ */ react$1.createElement("span", null, parent.title))) : null;
	const ProgressChip = ({ partial = false, progress: { all, done } }) => /* @__PURE__ */ react$1.createElement(Hint, { text: partial ? `Subtasks: ${all} unfinished` : `Subtasks: ${done} of ${all} done` }, /* @__PURE__ */ react$1.createElement("span", { className: "cht-chip" }, /* @__PURE__ */ react$1.createElement(Icon, {
		name: "stack",
		size: 12
	}), partial ? all : `${done}/${all}`));
	function useProgress({ id }) {
		const { families, state } = usePage();
		return progressOf(families.partsOf(id), state.lanes);
	}
	const RepeatMark = ({ task: { repeat } }) => repeat ? /* @__PURE__ */ react$1.createElement(Hint, { text: `Repeats ${ruleText(repeat)}` }, /* @__PURE__ */ react$1.createElement("span", { className: "cht-repeats" }, /* @__PURE__ */ react$1.createElement(Icon, {
		name: "repeat",
		size: 13
	}))) : null;
	function useWaitsForMe() {
		const { state, viewer } = usePage();
		return (task) => task.waiting?.person === viewer && isWaiting(task, state.lanes);
	}
	const isWaiting = (task, lanes) => !!task.waiting && !task.archived && isUnfinished(laneFor(lanes, task));
	function Waits({ children, task }) {
		const { state, viewer } = usePage();
		const { person } = useMembers();
		const { waiting } = task;
		if (!waiting || !isWaiting(task, state.lanes)) return null;
		const asker = waiting.by && waiting.by !== viewer ? ` · ${person(waiting.by).name}` : "";
		return children(waiting.person === viewer ? `Waiting for you${asker}` : waiting.person ? `Waiting for ${person(waiting.person).name}` : "Waiting", waiting.reason);
	}
	const WaitsLine = ({ task }) => /* @__PURE__ */ react$1.createElement(Waits, { task }, (title, reason) => /* @__PURE__ */ react$1.createElement(Hint, { text: `${title}: ${reason}` }, /* @__PURE__ */ react$1.createElement("span", { className: "cht-waits-line" }, /* @__PURE__ */ react$1.createElement(Icon, {
		name: "hourglass",
		size: 14
	}), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, title, ": ", reason))));
	function useChecklist({ notes }) {
		return react$1.useMemo(() => {
			const items = itemsIn(notes);
			return {
				done: items.filter(({ done }) => done).length,
				all: items.length
			};
		}, [notes]);
	}
	function MergedChip({ all, merged }) {
		const done = merged === all;
		const some = `${merged} of ${all} linked reviews ${merged === 1 ? "is" : "are"} merged`;
		const every = all === 1 ? "The linked review is merged" : "All linked reviews are merged";
		return /* @__PURE__ */ react$1.createElement(Hint, { text: done ? every : some }, /* @__PURE__ */ react$1.createElement("span", {
			className: "cht-chip",
			"data-merged": done || void 0
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "reviewMerged",
			size: 12
		}), done ? "Merged" : `${merged} of ${all} merged`));
	}
	function useMerged(task, shown) {
		const { state } = usePage();
		const unfinished = !task.archived && isUnfinished(laneFor(state.lanes, task));
		const refs = shown && unfinished ? task.refs : [];
		return mergedOf(refs, useReviews(refs));
	}
	function Chips({ clock = false, hidden = [], task }) {
		const { blocked, state, today } = usePage();
		const { person } = useMembers();
		const shows = (field) => !hidden.includes(field);
		const labels = state.labels.filter(({ id }) => shows("labels") && task.labels.includes(id));
		const module = state.modules.find(({ id }) => shows("module") && id === task.module);
		const [first] = labels;
		const due = shows("due") && !!task.due;
		const starts = shows("start") && isDeferred(task, state.lanes);
		const waits = blocked.has(task.id);
		const { all, done } = useChecklist(task);
		const progress = useProgress(task);
		const parts = shows("checklist") && progress.all > 0;
		const checklist = shows("checklist") && all > 0 && !parts;
		const reviews = useMerged(task, shows("reviews"));
		const files = shows("files") ? task.files.length : 0;
		if (!due && !starts && !reviews && !parts && !checklist && !labels.length && !module && !files && !waits) return null;
		return /* @__PURE__ */ react$1.createElement("span", { className: "cht-chips" }, waits ? /* @__PURE__ */ react$1.createElement(Hint, { text: "Blocked by an unfinished task" }, /* @__PURE__ */ react$1.createElement("span", {
			className: "cht-chip",
			"data-blocked": true
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "hand",
			size: 12
		}), /* @__PURE__ */ react$1.createElement("span", null, "Blocked"))) : null, starts && clock ? /* @__PURE__ */ react$1.createElement(StartDay, { task }) : null, starts && !clock ? /* @__PURE__ */ react$1.createElement(StartChip, {
			lanes: state.lanes,
			person,
			task,
			today
		}) : null, reviews ? /* @__PURE__ */ react$1.createElement(MergedChip, reviews) : null, due ? /* @__PURE__ */ react$1.createElement(DueChip, { task }) : null, parts ? /* @__PURE__ */ react$1.createElement(ProgressChip, {
			partial: state.partial,
			progress
		}) : null, checklist ? /* @__PURE__ */ react$1.createElement(Hint, { text: `Checklist: ${done} of ${all} done` }, /* @__PURE__ */ react$1.createElement("span", { className: "cht-chip" }, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "checklist",
			size: 12
		}), done, "/", all)) : null, first && labels.length > 2 ? /* @__PURE__ */ react$1.createElement(Hint, { text: labels.map(({ name }) => name).join(", ") }, /* @__PURE__ */ react$1.createElement("span", { className: "cht-chip" }, /* @__PURE__ */ react$1.createElement(LabelDot, { color: first.color }), labels.length, " labels")) : labels.map((label) => /* @__PURE__ */ react$1.createElement("span", {
			className: "cht-chip",
			key: label.id
		}, /* @__PURE__ */ react$1.createElement(LabelDot, { color: label.color }), label.name)), module ? /* @__PURE__ */ react$1.createElement(Hint, { text: module.description }, /* @__PURE__ */ react$1.createElement("span", { className: "cht-chip" }, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "module",
			size: 12
		}), module.name)) : null, files ? /* @__PURE__ */ react$1.createElement(Hint, { text: files === 1 ? "1 file" : `${files} files` }, /* @__PURE__ */ react$1.createElement("span", { className: "cht-chip" }, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "paperclip",
			size: 12
		}), files)) : null);
	}

// src/ui/popover.tsx
	const GAP = 4;
	const EDGE = 8;
	function Popup({ align = "start", anchor, children, label, onClose }) {
		const popup = react$1.useRef(null);
		const close = react$1.useRef(onClose);
		close.current = onClose;
		react$1.useLayoutEffect(() => {
			const element = popup.current;
			if (!element) return;
			element.showPopover();
			const place = () => {
				const box = anchor instanceof HTMLElement ? anchor.getBoundingClientRect() : {
					left: anchor.x,
					right: anchor.x,
					top: anchor.y,
					bottom: anchor.y
				};
				const { offsetHeight: height, offsetWidth: width } = element;
				const below = box.bottom + GAP;
				const above = box.top - GAP - height;
				const fits = below + height <= innerHeight - EDGE || above < EDGE;
				const top = Math.min(fits ? below : above, innerHeight - EDGE - height);
				const start = align === "end" ? box.right - width : box.left;
				const left = Math.min(start, innerWidth - EDGE - width);
				element.style.top = `${Math.max(EDGE, top)}px`;
				element.style.left = `${Math.max(EDGE, left)}px`;
			};
			place();
			const resized = new ResizeObserver(place);
			resized.observe(element);
			const focus = () => (element.querySelector("input, [role^=menuitem], [data-day][tabindex='0']") ?? element).focus({ preventScroll: true });
			focus();
			const kept = new MutationObserver(() => {
				if (document.activeElement === document.body) focus();
			});
			kept.observe(element, {
				childList: true,
				subtree: true
			});
			const escaped = (event) => {
				if (event.key !== "Escape") return;
				event.stopPropagation();
				if (isComposing(event)) return;
				event.preventDefault();
				close.current(true);
			};
			const outside = ({ target }) => {
				if (!(target instanceof Node) || element.contains(target)) return;
				if (anchor instanceof HTMLElement && anchor.contains(target)) return;
				close.current(false);
			};
			const scrolled = (event) => {
				if (!(anchor instanceof HTMLElement)) return outside(event);
				place();
			};
			document.addEventListener("keydown", escaped, true);
			document.addEventListener("pointerdown", outside, true);
			document.addEventListener("scroll", scrolled, true);
			window.addEventListener("resize", place);
			return () => {
				kept.disconnect();
				resized.disconnect();
				document.removeEventListener("keydown", escaped, true);
				document.removeEventListener("pointerdown", outside, true);
				document.removeEventListener("scroll", scrolled, true);
				window.removeEventListener("resize", place);
			};
		}, [align, anchor]);
		const keys = (event) => {
			const step = {
				ArrowDown: 1,
				ArrowUp: -1
			}[event.key];
			if (!step || isComposing(event.nativeEvent)) return;
			if (event.target.type === "time") return;
			const items = [...event.currentTarget.querySelectorAll("input:not([type=date], [type=time]), [role^=menuitem]")];
			items[(items.indexOf(document.activeElement) + step + items.length) % items.length]?.focus();
			event.preventDefault();
		};
		return /* @__PURE__ */ react$1.createElement("div", {
			"aria-label": label,
			className: "cht-menu",
			"data-context": anchor instanceof HTMLElement ? void 0 : "",
			onKeyDown: keys,
			popover: "manual",
			ref: popup,
			role: "menu",
			tabIndex: -1
		}, children);
	}
	const CloseMenu = react$1.createContext(() => {});
	const useCloseMenu = () => react$1.useContext(CloseMenu);
	function Menu({ align, children, className, disabled, hint = false, label, trigger }) {
		const [open, setOpen] = react$1.useState(false);
		const button = react$1.useRef(null);
		const close = react$1.useCallback((refocus = true) => {
			setOpen(false);
			if (refocus) button.current?.focus({ preventScroll: true });
		}, []);
		const opener = /* @__PURE__ */ react$1.createElement("button", {
			"aria-expanded": open,
			"aria-haspopup": "menu",
			"aria-label": label,
			className,
			disabled,
			onClick: () => setOpen(!open),
			ref: button,
			type: "button"
		}, trigger);
		return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, hint ? /* @__PURE__ */ react$1.createElement(Hint, { text: label }, opener) : opener, open && button.current ? /* @__PURE__ */ react$1.createElement(CloseMenu.Provider, { value: close }, /* @__PURE__ */ react$1.createElement(Popup, {
			align,
			anchor: button.current,
			label,
			onClose: close
		}, children)) : null);
	}
	function ContextMenu({ at, children, label, onClose }) {
		return /* @__PURE__ */ react$1.createElement(CloseMenu.Provider, { value: onClose }, /* @__PURE__ */ react$1.createElement(Popup, {
			anchor: at,
			label,
			onClose
		}, children));
	}
	function MenuItem({ checked, children, icon, keepOpen, more, onSelect, tone, trailing }) {
		const close = useCloseMenu();
		return /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-item",
			"data-tone": tone
		}, /* @__PURE__ */ react$1.createElement("button", {
			...checked === void 0 ? {} : { "aria-checked": checked },
			onClick: () => {
				if (!keepOpen && !more) close();
				onSelect();
			},
			role: checked === void 0 ? "menuitem" : "menuitemcheckbox",
			type: "button"
		}, icon ? /* @__PURE__ */ react$1.createElement(Icon, { name: icon }) : null, children, more ? /* @__PURE__ */ react$1.createElement("span", { className: "cht-more" }, "›") : null, checked ? /* @__PURE__ */ react$1.createElement("span", { className: "cht-more" }, /* @__PURE__ */ react$1.createElement(Icon, { name: "check" })) : null), trailing);
	}
	const MenuLine = () => /* @__PURE__ */ react$1.createElement("hr", { className: "cht-rule" });
	const MenuTitle = ({ children }) => /* @__PURE__ */ react$1.createElement("div", { className: "cht-caption" }, children);

// src/ui/choices.tsx
	function LaneChoices({ onChange, value }) {
		const { lanes } = usePage().state.lanes;
		return lanes.map((lane) => /* @__PURE__ */ react$1.createElement(MenuItem, {
			checked: lane.id === value,
			key: lane.id,
			onSelect: () => onChange(lane.id)
		}, /* @__PURE__ */ react$1.createElement(LaneMark, { type: lane.type }), lane.name));
	}
	const KindChoices = ({ keepOpen, onChoose, value }) => KINDS.map((kind) => /* @__PURE__ */ react$1.createElement(MenuItem, {
		checked: value.includes(kind),
		keepOpen: !!keepOpen,
		key: kind,
		onSelect: () => onChoose(kind)
	}, /* @__PURE__ */ react$1.createElement(KindMark, { kind }), KIND_NAME[kind]));
	const PriorityChoices = ({ keepOpen, onChoose, value }) => PRIORITIES.map((priority) => /* @__PURE__ */ react$1.createElement(MenuItem, {
		checked: value.includes(priority),
		keepOpen: !!keepOpen,
		key: priority,
		onSelect: () => onChoose(priority)
	}, /* @__PURE__ */ react$1.createElement(PriorityMark, { priority }), PRIORITY_NAME[priority]));
	const Search$1 = ({ className = "cht-input cht-search", onChange, onEnter, placeholder, value }) => /* @__PURE__ */ react$1.createElement("input", {
		"aria-label": placeholder,
		className,
		onChange: (event) => onChange(event.target.value),
		onKeyDown: (event) => {
			if (!isEnter(event)) return;
			event.preventDefault();
			onEnter?.();
		},
		placeholder,
		value
	});
	const includes = (name, search) => name.toLowerCase().includes(search.trim().toLowerCase());
	function PeopleChoices({ filter, myself = filter ? "Me" : "Assign to me", onChange, value }) {
		const { viewer } = usePage();
		const { members } = useMembers();
		const [search, setSearch] = react$1.useState("");
		const found = members.filter(({ name }) => includes(name, search));
		const others = found.filter(({ pubkey }) => pubkey !== viewer);
		const me = members.find(({ pubkey }) => pubkey === viewer);
		const item = (person, text = person.name) => /* @__PURE__ */ react$1.createElement(MenuItem, {
			checked: value.includes(person.pubkey),
			keepOpen: true,
			key: person.pubkey,
			onSelect: () => onChange(toggled(value, person.pubkey))
		}, /* @__PURE__ */ react$1.createElement(Face, { person }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, text));
		const group = (title, people) => people.length ? /* @__PURE__ */ react$1.createElement(react$1.Fragment, { key: title }, /* @__PURE__ */ react$1.createElement(MenuTitle, null, title), people.map((person) => item(person))) : null;
		return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(Search$1, {
			onChange: setSearch,
			placeholder: "Search members",
			value: search
		}), me && found.includes(me) ? item(me, myself) : null, filter && !search ? /* @__PURE__ */ react$1.createElement(MenuItem, {
			checked: value.includes(""),
			icon: "user",
			keepOpen: true,
			onSelect: () => onChange(toggled(value, ""))
		}, "Unassigned") : null, others.length ? /* @__PURE__ */ react$1.createElement(MenuLine, null) : null, group("People", others.filter(({ agent }) => !agent)), group("Agents", others.filter(({ agent }) => agent)), found.length ? null : /* @__PURE__ */ react$1.createElement(MenuTitle, null, "No one by that name"));
	}
	function AssignChoices({ task }) {
		const { state, ui } = usePage();
		const { edit, tell } = useChanges();
		const [quietly, setQuietly] = react$1.useState(false);
		const deferred = isDeferred(task, state.lanes);
		const before = react$1.useRef(task.assignees);
		const latest = react$1.useRef(() => {});
		latest.current = () => {
			if (!quietly || deferred) tell(task, task.assignees.filter((one) => !before.current.includes(one)));
		};
		react$1.useEffect(() => () => latest.current(), []);
		return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(PeopleChoices, {
			onChange: (assignees) => void edit(task, {
				assignees,
				...deferred && { asked: seconds() }
			}),
			value: task.assignees
		}), deferred ? null : /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(MenuLine, null), /* @__PURE__ */ react$1.createElement("div", { className: "cht-box" }, /* @__PURE__ */ react$1.createElement(ui.Checkbox, {
			checked: quietly,
			label: quietLabel(state),
			onCheckedChange: setQuietly
		}))));
	}
	const quietLabel = ({ solo }) => `Assign without notifying in ${solo ? "chat" : "channel"}`;
	const PARENTS = 8;
	function ParentChoices({ onChange, task, value }) {
		const { families, openTask, state } = usePage();
		const [search, setSearch] = react$1.useState("");
		const close = useCloseMenu();
		const parent = state.tasks.find(({ id }) => id === value);
		const found = state.tasks.filter((other) => other.id !== value && isOpen(other, state.lanes) && !notPartOf(task, other, families) && isFound(other, search)).slice(0, PARENTS);
		const choose = (id) => {
			onChange(id);
			close();
		};
		return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(Search$1, {
			onChange: setSearch,
			onEnter: () => {
				if (search.trim() && found[0]) choose(found[0].id);
			},
			placeholder: "Search tasks",
			value: search
		}), task && parent ? /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "task",
			onSelect: () => openTask(parent.id)
		}, "Open #", parent.number) : null, /* @__PURE__ */ react$1.createElement(MenuItem, {
			checked: !parent,
			onSelect: () => onChange(void 0)
		}, "None"), /* @__PURE__ */ react$1.createElement(MenuLine, null), parent ? /* @__PURE__ */ react$1.createElement(MenuItem, {
			checked: true,
			onSelect: () => {}
		}, /* @__PURE__ */ react$1.createElement(KindMark, { kind: parent.kind }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, "#", parent.number, " ", parent.title)) : null, found.map((other) => /* @__PURE__ */ react$1.createElement(MenuItem, {
			checked: false,
			key: other.id,
			onSelect: () => onChange(other.id)
		}, /* @__PURE__ */ react$1.createElement(KindMark, { kind: other.kind }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, "#", other.number, " ", other.title))), found.length || parent ? null : /* @__PURE__ */ react$1.createElement(MenuTitle, null, "No matching tasks"));
	}
	function EditNamed({ item, kind, onDone }) {
		const { board, state, ui } = usePage();
		const { attempt } = useChanges();
		const [name, setName] = react$1.useState(item.name);
		const module = "description" in item ? item : void 0;
		const [description, setDescription] = react$1.useState(module?.description ?? "");
		const [deleting, setDeleting] = react$1.useState(false);
		const uses = state.tasks.filter((task) => kind === "label" ? task.labels.includes(item.id) : task.module === item.id).length;
		const save = async () => {
			if (name.trim() === item.name && (!module || description.trim() === module.description) || await attempt(() => module ? board.editModule(item.id, {
				name,
				description: description.trim()
			}) : board.editLabel(item.id, { name }))) onDone();
		};
		const remove = () => attempt(() => kind === "label" ? board.deleteLabel(item.id) : board.deleteModule(item.id)).then((done) => done && onDone());
		if (deleting) return /* @__PURE__ */ react$1.createElement("div", { className: "cht-ask" }, /* @__PURE__ */ react$1.createElement("p", null, "Delete ", item.name, "?", " ", uses ? `${uses === 1 ? "1 task uses" : `${uses} tasks use`} this ${kind}. ${uses === 1 ? "The task stays" : "They stay"}, but without it.` : "No task uses it."), /* @__PURE__ */ react$1.createElement(ui.Button, {
			onClick: () => setDeleting(false),
			size: "sm",
			variant: "subtle"
		}, "Cancel"), /* @__PURE__ */ react$1.createElement(ui.Button, {
			onClick: () => void remove(),
			size: "sm",
			variant: "destructive"
		}, "Delete"));
		return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "back",
			keepOpen: true,
			onSelect: onDone
		}, "Edit ", kind), /* @__PURE__ */ react$1.createElement(Search$1, {
			className: "cht-input",
			onChange: setName,
			onEnter: () => void save(),
			placeholder: "Name",
			value: name
		}), "color" in item ? /* @__PURE__ */ react$1.createElement("div", { className: "cht-colors" }, COLORS.map((color) => /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": color,
			"aria-pressed": color === item.color,
			"data-color": color,
			key: color,
			onClick: () => void attempt(() => board.editLabel(item.id, { color })),
			type: "button"
		}))) : null, module ? /* @__PURE__ */ react$1.createElement("textarea", {
			"aria-label": "Description",
			className: "cht-input cht-description",
			onChange: (event) => setDescription(event.target.value),
			placeholder: "What this module delivers",
			rows: 3,
			value: description
		}) : null, /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "check",
			keepOpen: true,
			onSelect: () => void save()
		}, "Save"), module ? /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: module.archived ? "restore" : "archive",
			keepOpen: true,
			onSelect: () => void attempt(() => board.editModule(item.id, { archived: !module.archived })).then((done) => done && onDone())
		}, module.archived ? "Restore" : "Archive") : null, board.can("deleteLabels") ? /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "trash",
			keepOpen: true,
			onSelect: () => setDeleting(true),
			tone: "danger"
		}, "Delete ", kind) : null);
	}
	function NamedChoices({ archived = [], items, kind, many, onChange, picking, value }) {
		const { board } = usePage();
		const { attempt } = useChanges();
		const close = useCloseMenu();
		const [search, setSearch] = react$1.useState("");
		const [editing, setEditing] = react$1.useState();
		const [away, setAway] = react$1.useState(false);
		const item = [...items, ...archived].find(({ id }) => id === editing);
		if (item) return /* @__PURE__ */ react$1.createElement(EditNamed, {
			item,
			kind,
			onDone: () => setEditing(void 0)
		});
		if (away && archived.length) return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "back",
			keepOpen: true,
			onSelect: () => setAway(false)
		}, "Archived modules"), /* @__PURE__ */ react$1.createElement(MenuLine, null), archived.map(({ id, name }) => /* @__PURE__ */ react$1.createElement(MenuItem, {
			key: id,
			more: true,
			onSelect: () => setEditing(id)
		}, /* @__PURE__ */ react$1.createElement(Icon, { name: "module" }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, name))));
		const mayEdit = !picking && board.can("editLabels");
		const name = search.trim();
		const found = items.filter((one) => includes(one.name, search));
		const isNew = !!name && !items.some((one) => sameName(one.name, name));
		const choose = (id) => {
			if (many) return onChange(toggled(value, id));
			onChange(value.includes(id) ? [] : [id]);
			close();
		};
		const create = () => attempt(async () => {
			const id = await (kind === "label" ? board.addLabel(name) : board.addModule(name));
			setSearch("");
			if (!value.includes(id)) choose(id);
		});
		const enter = () => {
			const [first] = found;
			if (isNew && mayEdit) create();
			else if (first && name) choose(first.id);
		};
		return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(Search$1, {
			onChange: setSearch,
			onEnter: enter,
			placeholder: mayEdit ? `Search or create a ${kind}` : `Search ${kind}s`,
			value: search
		}), !many && !name && (items.length || value.length) ? /* @__PURE__ */ react$1.createElement(MenuItem, {
			checked: !value.length,
			onSelect: () => {
				if (value.length) onChange([]);
			}
		}, "None") : null, found.map((one) => /* @__PURE__ */ react$1.createElement(MenuItem, {
			checked: value.includes(one.id),
			keepOpen: true,
			key: one.id,
			onSelect: () => choose(one.id),
			trailing: mayEdit ? /* @__PURE__ */ react$1.createElement("button", {
				"aria-label": `Edit ${one.name}`,
				className: "cht-edit",
				onClick: () => setEditing(one.id),
				type: "button"
			}, /* @__PURE__ */ react$1.createElement(Icon, {
				name: "pencil",
				size: 14
			})) : null
		}, "color" in one ? /* @__PURE__ */ react$1.createElement(LabelDot, { color: one.color }) : /* @__PURE__ */ react$1.createElement(Icon, { name: "module" }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-named-text" }, /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, one.name), "description" in one && (one.archived || one.description) ? /* @__PURE__ */ react$1.createElement("small", { className: "cht-cut" }, one.archived ? "Archived" : one.description) : null))), isNew && mayEdit ? /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "plus",
			keepOpen: true,
			onSelect: () => void create()
		}, "Create “", name, "”") : null, !found.length && !(isNew && mayEdit) ? /* @__PURE__ */ react$1.createElement(MenuTitle, null, items.length ? `No ${kind} by that name` : archived.length ? `All ${kind}s are archived` : `No ${kind}s yet`) : null, mayEdit && archived.length && !name ? /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(MenuLine, null), /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "archive",
			more: true,
			onSelect: () => setAway(true)
		}, "Archived")) : null);
	}
	const LabelChoices = (props) => /* @__PURE__ */ react$1.createElement(NamedChoices, {
		items: usePage().state.labels,
		kind: "label",
		many: true,
		onChange: props.onChange,
		picking: !!props.picking,
		value: props.value
	});
	function ModuleChoices({ picking = false, ...props }) {
		const { state } = usePage();
		const finished = (module) => {
			const tasks = state.tasks.filter((task) => task.module === module.id && !task.archived);
			return tasks.length > 0 && tasks.every((task) => ["done", "canceled"].includes(laneFor(state.lanes, task).type));
		};
		const items = state.modules.filter(({ archived, id }) => !archived || props.value.includes(id)).sort((a, b) => Number(finished(a)) - Number(finished(b)));
		return /* @__PURE__ */ react$1.createElement(NamedChoices, {
			...props,
			archived: state.modules.filter((module) => !items.includes(module)),
			items,
			kind: "module",
			many: picking,
			picking
		});
	}
	const SOON = [
		["Today", 0],
		["Tomorrow", 1],
		["In a week", 7],
		["In two weeks", 14]
	];
	const DUE_NAME = {
		overdue: "Overdue",
		today: "Due today",
		week: "Next 7 days",
		none: "No due date"
	};
	const DuePeriods = ({ onChange, value }) => DUES.map((due) => /* @__PURE__ */ react$1.createElement(MenuItem, {
		checked: value.includes(due),
		keepOpen: true,
		key: due,
		onSelect: () => onChange(toggled(value, due))
	}, DUE_NAME[due]));
	function DueChoices({ from, onChange, value }) {
		const { today } = usePage();
		const close = useCloseMenu();
		const choose = (day) => {
			close();
			if (day !== value) onChange(day);
		};
		return /* @__PURE__ */ react$1.createElement("div", { className: "cht-due" }, /* @__PURE__ */ react$1.createElement("div", { className: "cht-soon" }, SOON.map(([name, days]) => /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-control",
			disabled: !!from && addDays(today, days) < from,
			key: name,
			onClick: () => choose(addDays(today, days)),
			type: "button"
		}, name))), /* @__PURE__ */ react$1.createElement(Calendar, {
			from,
			onChoose: choose,
			today,
			value
		}), value ? /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-plain",
			onClick: () => choose(void 0),
			type: "button"
		}, "No due date") : null);
	}
	function StartChoices({ due, onChange, value }) {
		const { today } = usePage();
		const day = value === void 0 ? void 0 : dayOf(/* @__PURE__ */ new Date(value * 1e3));
		const [clock, setClock] = react$1.useState(value === void 0 ? START_CLOCK : clockOf(value));
		return /* @__PURE__ */ react$1.createElement("div", { className: "cht-due" }, /* @__PURE__ */ react$1.createElement("div", { className: "cht-soon" }, SOON.slice(1).map(([name, days]) => /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-control",
			disabled: !!due && addDays(today, days) > due,
			key: name,
			onClick: () => onChange(momentAt(addDays(today, days), clock)),
			type: "button"
		}, name))), /* @__PURE__ */ react$1.createElement(Calendar, {
			from: today,
			key: day,
			onChoose: (chosen) => onChange(momentAt(chosen, clock)),
			to: due,
			today,
			value: day
		}), /* @__PURE__ */ react$1.createElement("label", { className: "cht-clock" }, /* @__PURE__ */ react$1.createElement(Icon, { name: "clock" }), "Time", /* @__PURE__ */ react$1.createElement("input", {
			className: "cht-input",
			onChange: ({ target }) => {
				setClock(target.value);
				if (day && target.value) onChange(momentAt(day, target.value));
			},
			type: "time",
			value: clock
		})), /* @__PURE__ */ react$1.createElement("p", { className: "cht-hint" }, "Assigned agents start by themselves at this time."), day ? /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-plain",
			onClick: () => onChange(void 0),
			type: "button"
		}, "No start date") : null);
	}
	function StartChoicesOf({ task }) {
		const { setStart } = useChanges();
		const [start, setDraft] = react$1.useState(task.start);
		const latest = react$1.useRef(() => {});
		latest.current = () => {
			if (start !== task.start) setStart(task, start);
		};
		react$1.useEffect(() => () => latest.current(), []);
		return /* @__PURE__ */ react$1.createElement(StartChoices, {
			due: task.due,
			onChange: setDraft,
			value: start
		});
	}
	const STEPS = {
		ArrowLeft: -1,
		ArrowRight: 1,
		ArrowUp: -7,
		ArrowDown: 7
	};
	function Calendar({ from, onChoose, to, today, value }) {
		const [at, setAt] = react$1.useState(value ?? (from && from > today ? from : today));
		const grid = react$1.useRef(null);
		const walked = react$1.useRef(false);
		react$1.useEffect(() => {
			if (!walked.current) return;
			walked.current = false;
			grid.current?.querySelector(`[data-day="${at}"]`)?.focus();
		}, [at]);
		return /* @__PURE__ */ react$1.createElement("div", { className: "cht-calendar" }, /* @__PURE__ */ react$1.createElement("header", null, /* @__PURE__ */ react$1.createElement("b", null, monthLabel(at)), /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": "Previous month",
			className: "cht-small-tool",
			onClick: () => setAt(addMonths(at, -1)),
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, { name: "back" })), /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": "Next month",
			className: "cht-small-tool",
			onClick: () => setAt(addMonths(at, 1)),
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, { name: "forward" }))), /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-days",
			onKeyDown: (event) => {
				const step = STEPS[event.key];
				if (!step) return;
				event.preventDefault();
				event.stopPropagation();
				walked.current = true;
				setAt(addDays(at, step));
			},
			ref: grid
		}, WEEKDAYS.map((name) => /* @__PURE__ */ react$1.createElement("span", {
			"aria-hidden": "true",
			className: "cht-weekday",
			key: name
		}, name)), monthDays(at).map((day) => /* @__PURE__ */ react$1.createElement("button", {
			"aria-current": day === today ? "date" : void 0,
			"aria-label": longDay(day),
			"aria-pressed": day === value,
			"data-day": day,
			disabled: !!from && day < from || !!to && day > to,
			"data-outside": day.slice(0, 7) === at.slice(0, 7) ? void 0 : "",
			key: day,
			onClick: () => onChoose(day),
			tabIndex: day === at ? 0 : -1,
			type: "button"
		}, Number(day.slice(8))))));
	}

// src/ui/fields.tsx
	const FIELDS = [
		"Lane",
		"Assigned to",
		"Priority",
		"Type",
		"Labels",
		"Module",
		"Subtask of",
		"Start date",
		"Due date",
		"Repeats"
	];
	const ICON$1 = {
		Channel: /* @__PURE__ */ react$1.createElement(Icon, { name: "hash" }),
		Lane: /* @__PURE__ */ react$1.createElement(Icon, { name: "lane" }),
		"Assigned to": /* @__PURE__ */ react$1.createElement(Icon, { name: "user" }),
		Type: /* @__PURE__ */ react$1.createElement(Icon, { name: "type" }),
		Priority: /* @__PURE__ */ react$1.createElement(PriorityBars, { priority: "high" }),
		Labels: /* @__PURE__ */ react$1.createElement(Icon, { name: "tag" }),
		"Start date": /* @__PURE__ */ react$1.createElement(Icon, { name: "clock" }),
		"Due date": /* @__PURE__ */ react$1.createElement(Icon, { name: "calendar" }),
		Repeats: /* @__PURE__ */ react$1.createElement(Icon, { name: "repeat" }),
		Module: /* @__PURE__ */ react$1.createElement(Icon, { name: "module" }),
		"Subtask of": /* @__PURE__ */ react$1.createElement(Icon, { name: "stack" })
	};
	const MANY = ["Assigned to", "Labels"];
	const nothing$2 = (name) => name === "Repeats" ? "Never" : "None";
	const FieldLabel = ({ name }) => /* @__PURE__ */ react$1.createElement("span", { className: "cht-field-name" }, ICON$1[name], name);
	function FieldRow({ below, children, choices, name }) {
		const empty = nothing$2(name);
		return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-field",
			"data-below": below ? "" : void 0
		}, /* @__PURE__ */ react$1.createElement(FieldLabel, { name }), !choices ? /* @__PURE__ */ react$1.createElement("span", { className: "cht-value" }, children ?? /* @__PURE__ */ react$1.createElement("span", { className: "cht-none" }, empty)) : MANY.includes(name) ? /* @__PURE__ */ react$1.createElement(Values, {
			choices,
			name
		}, children) : /* @__PURE__ */ react$1.createElement("span", { className: "cht-value" }, /* @__PURE__ */ react$1.createElement(Menu, {
			align: "end",
			className: "cht-control",
			label: name,
			trigger: children ?? empty
		}, choices))), below);
	}
	function Values({ children, choices, name }) {
		const values = react$1.Children.toArray(children);
		return /* @__PURE__ */ react$1.createElement("span", {
			className: "cht-value cht-many",
			onClick: ({ currentTarget, target }) => {
				if (target.closest(".cht-chip")) currentTarget.querySelector(".cht-plus")?.click();
			}
		}, values.slice(0, -1), /* @__PURE__ */ react$1.createElement("span", { className: "cht-last" }, values.slice(-1), /* @__PURE__ */ react$1.createElement(Menu, {
			align: "end",
			className: "cht-plus",
			label: name,
			trigger: /* @__PURE__ */ react$1.createElement(Icon, {
				name: "plus",
				size: 14
			})
		}, choices)));
	}
	function useValues() {
		const { state, today } = usePage();
		const { person } = useMembers();
		return (name, task) => {
			switch (name) {
				case "Lane": {
					const lane = laneFor(state.lanes, {
						lane: task.lane,
						status: "open"
					});
					return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(LaneMark, { type: lane.type }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, lane.name));
				}
				case "Assigned to": return task.assignees.length ? task.assignees.map((pubkey) => /* @__PURE__ */ react$1.createElement("span", {
					className: "cht-chip",
					key: pubkey
				}, /* @__PURE__ */ react$1.createElement(Face, { person: person(pubkey) }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, person(pubkey).name))) : null;
				case "Type": return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(KindMark, { kind: task.kind }), KIND_NAME[task.kind]);
				case "Priority": return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(PriorityMark, { priority: task.priority }), PRIORITY_NAME[task.priority]);
				case "Labels": {
					const labels = state.labels.filter(({ id }) => task.labels.includes(id));
					return labels.length ? labels.map((label) => /* @__PURE__ */ react$1.createElement("span", {
						className: "cht-chip",
						key: label.id
					}, /* @__PURE__ */ react$1.createElement(LabelDot, { color: label.color }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, label.name))) : null;
				}
				case "Module": {
					const module = state.modules.find(({ id }) => id === task.module);
					return module ? /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, module.name) : null;
				}
				case "Subtask of": {
					const parent = state.tasks.find(({ id }) => id === task.parent);
					return parent ? /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, "#", parent.number, " ", parent.title) : null;
				}
				case "Start date": return task.start ? /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(Icon, { name: "clock" }), momentLabel(task.start, today)) : null;
				case "Due date": return task.due ? /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(Icon, { name: "calendar" }), dayLabel(task.due, today)) : null;
				case "Repeats": return task.repeat ? /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(Icon, { name: "repeat" }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, ruleName(task.repeat))) : null;
			}
		};
	}

// src/ui/repeats.tsx
	const EVERY = {
		week: [
			1,
			2,
			3,
			4
		],
		month: [
			1,
			2,
			3,
			6,
			12
		]
	};
	const everyText = (every, unit) => every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`;
	const DATES = 8;
	function RepeatChoices({ onChange, start, value }) {
		const { today } = usePage();
		const [choosing, setChoosing] = react$1.useState();
		const back = (name) => /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "back",
			keepOpen: true,
			onSelect: () => setChoosing(void 0)
		}, name), /* @__PURE__ */ react$1.createElement(MenuLine, null));
		if (value && choosing === "every") return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, back("How often"), EVERY[value.unit].map((every) => /* @__PURE__ */ react$1.createElement(MenuItem, {
			checked: every === value.every,
			keepOpen: true,
			key: every,
			onSelect: () => {
				setChoosing(void 0);
				onChange({
					...value,
					every
				});
			}
		}, everyText(every, value.unit))));
		if (value && choosing === "ends") {
			const end = (until) => {
				setChoosing(void 0);
				onChange({
					...value,
					until
				});
			};
			return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, back("Ends"), /* @__PURE__ */ react$1.createElement(MenuItem, {
				checked: !value.until,
				keepOpen: true,
				onSelect: () => end(void 0)
			}, "Never"), /* @__PURE__ */ react$1.createElement("div", { className: "cht-due" }, /* @__PURE__ */ react$1.createElement(Calendar, {
				from: value.for,
				onChoose: end,
				today,
				value: value.until
			})));
		}
		const { skip, until } = value ?? {};
		const rest = {
			every: 1,
			...until && { until },
			...skip && { skip }
		};
		const day = Number(start.slice(8));
		const units = [
			[
				"Never",
				void 0,
				void 0
			],
			[
				"Weekly",
				"week",
				{
					...rest,
					unit: "week",
					days: [weekdayOf(start)]
				}
			],
			[
				"Monthly",
				"month",
				{
					...rest,
					unit: "month",
					day
				}
			]
		];
		return /* @__PURE__ */ react$1.createElement("div", { className: "cht-due cht-repeat" }, /* @__PURE__ */ react$1.createElement("div", { className: "cht-units" }, units.map(([name, unit, rule]) => /* @__PURE__ */ react$1.createElement("button", {
			"aria-pressed": value?.unit === unit,
			className: "cht-control",
			key: name,
			onClick: () => value?.unit === unit || onChange(rule),
			type: "button"
		}, name))), value ? /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement("div", { className: "cht-repeat-line" }, /* @__PURE__ */ react$1.createElement(Icon, { name: "repeat" }), "How often", /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-control",
			onClick: () => setChoosing("every"),
			type: "button"
		}, everyText(value.every, value.unit), /* @__PURE__ */ react$1.createElement(Icon, {
			name: "caret",
			size: 14
		}))), value.unit === "week" ? /* @__PURE__ */ react$1.createElement("div", { className: "cht-days" }, WEEKDAYS.map((name, at) => /* @__PURE__ */ react$1.createElement("button", {
			"aria-pressed": value.days.includes(at),
			key: name,
			onClick: () => {
				const days = [...toggled(value.days, at)].sort();
				if (days.length) onChange({
					...value,
					days
				});
			},
			type: "button"
		}, name))) : /* @__PURE__ */ react$1.createElement(MonthDay, {
			onChange,
			start: day,
			value
		}), /* @__PURE__ */ react$1.createElement("div", { className: "cht-repeat-line cht-repeat-ends" }, /* @__PURE__ */ react$1.createElement(Icon, { name: "calendar" }), "Ends", /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-control",
			onClick: () => setChoosing("ends"),
			type: "button"
		}, value.until ? dateLabel(value.until, today) : "Never", /* @__PURE__ */ react$1.createElement(Icon, {
			name: "caret",
			size: 14
		}))), /* @__PURE__ */ react$1.createElement(Dates, {
			onChange,
			value
		})) : null);
	}
	function MonthDay({ onChange, start, value }) {
		const day = value.day === "last" ? start : value.day;
		return /* @__PURE__ */ react$1.createElement("div", { className: "cht-month-day" }, [day, "last"].map((one) => /* @__PURE__ */ react$1.createElement("label", { key: one }, /* @__PURE__ */ react$1.createElement("input", {
			checked: value.day === one,
			onChange: () => onChange({
				...value,
				day: one
			}),
			type: "radio"
		}), one === "last" ? "On the last day of the month" : `On the ${ordinal(one)}`)), value.day !== "last" && value.day > 28 ? /* @__PURE__ */ react$1.createElement("p", { className: "cht-hint" }, "Shorter months use their last day.") : null);
	}
	function Dates({ onChange, value }) {
		const dates = comingDates(value, DATES);
		if (!dates.length) return null;
		return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement("div", { className: "cht-repeat-line" }, "Coming dates. Click one to skip it."), /* @__PURE__ */ react$1.createElement("div", { className: "cht-dates" }, dates.map((date) => /* @__PURE__ */ react$1.createElement("button", {
			"aria-pressed": value.skip.includes(date),
			className: "cht-chip",
			key: date,
			onClick: () => onChange({
				...value,
				skip: toggled(value.skip, date)
			}),
			type: "button"
		}, dateLabel(date, date)))));
	}
	function useNewest(task) {
		const { state } = usePage();
		return newestOf(task, state.tasks) ?? task;
	}
	function useRepeat(task) {
		const newest = useNewest(task);
		return newest.next ? void 0 : newest.repeat;
	}
	function RepeatChoicesOf({ task }) {
		const { state } = usePage();
		const { setRepeat } = useChanges();
		const newest = useNewest(task);
		const [rule, setRule] = react$1.useState(useRepeat(task));
		const [changed, setChanged] = react$1.useState(false);
		const latest = react$1.useRef(() => {});
		latest.current = () => {
			if (changed) setRepeat(newest, rule);
		};
		react$1.useEffect(() => () => latest.current(), []);
		const now = seconds();
		return /* @__PURE__ */ react$1.createElement(RepeatChoices, {
			onChange: (next) => {
				setRule(next);
				setChanged(true);
			},
			start: dayOf(/* @__PURE__ */ new Date((newest.start ?? now) * 1e3)),
			value: rule && (isUnstarted(newest, state.lanes) ? repeating(rule, newest, now).repeat : repeatingFrom(rule, newest, now))
		});
	}
	function RepeatLines({ forAll, onForAll, task }) {
		const { board, openTask, state, today, ui } = usePage();
		const { lanes, tasks } = state;
		const newest = useNewest(task);
		const next = tasks.find(({ previous }) => previous === task.id);
		const later = newest === task ? comesAgain(task) : isUnstarted(newest, lanes) && !task.archived;
		const line = next ? /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, "Next:", " ", /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-again",
			onClick: () => openTask(next.id),
			type: "button"
		}, "#", next.number), next.start && isUnstarted(next, lanes) ? `, starts ${dateLabel(dayOf(/* @__PURE__ */ new Date(next.start * 1e3)), today)}` : null) : task.repeat && !task.next ? againText(task.repeat, today) : null;
		if (!line && !later) return null;
		return /* @__PURE__ */ react$1.createElement("div", { className: "cht-repeat-lines" }, line ? /* @__PURE__ */ react$1.createElement("span", null, line) : null, later && board.can("editTasks") && !task.newer ? /* @__PURE__ */ react$1.createElement(Hint, { text: "Leave it off to change only this task. The lane, links and files always stay with this one, and later ones keep their days." }, /* @__PURE__ */ react$1.createElement("span", { className: "cht-for-all" }, /* @__PURE__ */ react$1.createElement(ui.Checkbox, {
			checked: forAll,
			label: "Apply changes to all later tasks",
			onCheckedChange: onForAll
		}))) : null);
	}

// src/ui/dialogs.tsx
	const Title$1 = ({ children, icon }) => /* @__PURE__ */ react$1.createElement("span", { className: "cht cht-dialog-title" }, /* @__PURE__ */ react$1.createElement(Icon, {
		name: icon,
		size: 18
	}), children);
	const startingAt = ({ due, repeat }, start) => repeat && start ? repeating(movedTo(repeat, start), {
		due,
		start
	}, seconds()) : {
		start,
		repeat: void 0
	};
	function NewTask({ from, into, onClose }) {
		const { board, channel, openTask, state, today, ui, viewer } = usePage();
		const { attempt, tell } = useChanges();
		const [task, setTask] = react$1.useState({
			...NEW_TASK,
			...from
		});
		const [chosen, setChosen] = react$1.useState(false);
		const [quietly, setQuietly] = react$1.useState(false);
		const [saving, setSaving] = react$1.useState(false);
		const [more, setMore] = react$1.useState(false);
		const title = react$1.useRef(null);
		const set = (change) => setTask((now) => ({
			...now,
			...change
		}));
		const chosenFor = react$1.useRef(channel);
		if (chosenFor.current !== channel) {
			chosenFor.current = channel;
			set({
				lane: void 0,
				labels: [],
				module: void 0,
				parent: void 0,
				assignees: task.assignees.filter((pubkey) => state.roster.has(pubkey))
			});
		}
		const lane = laneFor(state.lanes, {
			lane: task.lane,
			status: "open"
		});
		const valueFor = useValues();
		const row = (name, choices, below) => /* @__PURE__ */ react$1.createElement(FieldRow, {
			below,
			choices,
			name
		}, valueFor(name, task));
		const others = task.assignees.some((pubkey) => pubkey !== viewer);
		const add = async () => {
			setSaving(true);
			const added = await attempt(async () => {
				const made = await board.addTask({
					...task,
					...task.repeat && repeating(task.repeat, task, seconds()),
					lane: lane.id,
					...task.start && { asked: seconds() }
				});
				if (!quietly || task.start) tell(made, made.assignees);
				if (more) ui.toast({ message: `#${made.number} added.` });
				else openTask(made.id);
			});
			setSaving(false);
			if (added && !more) onClose();
			if (!added || !more) return;
			set({
				title: "",
				notes: ""
			});
			title.current?.focus();
		};
		return /* @__PURE__ */ react$1.createElement(ui.Dialog, {
			actions: /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement("span", { className: "cht cht-create-more" }, /* @__PURE__ */ react$1.createElement(ui.Switch, {
				checked: more,
				label: "Create more",
				onCheckedChange: setMore
			})), /* @__PURE__ */ react$1.createElement(ui.Button, {
				onClick: onClose,
				variant: "subtle"
			}, "Cancel"), /* @__PURE__ */ react$1.createElement(ui.Button, {
				disabled: !task.title.trim(),
				loading: saving,
				onClick: () => void add(),
				variant: "prominent"
			}, "Add task")),
			dismissOnOutsideClick: false,
			onOpenChange: (open) => open || onClose(),
			open: true,
			title: /* @__PURE__ */ react$1.createElement(Title$1, { icon: "task" }, "New task")
		}, /* @__PURE__ */ react$1.createElement("div", { className: "cht cht-form" }, /* @__PURE__ */ react$1.createElement("input", {
			"aria-label": "Title",
			autoFocus: true,
			className: "cht-new-title",
			onChange: (event) => set({ title: event.target.value }),
			onKeyDown: (event) => {
				if (isEnter(event) && task.title.trim() && !saving) add();
			},
			placeholder: "Title",
			ref: title,
			value: task.title
		}), /* @__PURE__ */ react$1.createElement("textarea", {
			"aria-label": "Notes",
			className: "cht-new-notes",
			onChange: (event) => set({ notes: event.target.value }),
			placeholder: "Notes",
			value: task.notes
		}), /* @__PURE__ */ react$1.createElement("div", { className: "cht-new-fields" }, /* @__PURE__ */ react$1.createElement("div", null, into ? /* @__PURE__ */ react$1.createElement("div", { className: "cht-field" }, /* @__PURE__ */ react$1.createElement(FieldLabel, { name: "Channel" }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-value" }, into)) : null, row("Lane", /* @__PURE__ */ react$1.createElement(LaneChoices, {
			onChange: (id) => set({ lane: id }),
			value: lane.id
		})), row("Assigned to", /* @__PURE__ */ react$1.createElement(PeopleChoices, {
			onChange: (assignees) => set({ assignees }),
			value: task.assignees
		})), row("Start date", /* @__PURE__ */ react$1.createElement(StartChoices, {
			due: task.due,
			onChange: (start) => {
				setChosen(!!start);
				set(startingAt(task, start));
			},
			value: task.start
		})), row("Due date", /* @__PURE__ */ react$1.createElement(DueChoices, {
			from: task.start ? dayOf(/* @__PURE__ */ new Date(task.start * 1e3)) : void 0,
			onChange: (due) => set({ due }),
			value: task.due
		})), row("Repeats", /* @__PURE__ */ react$1.createElement(RepeatChoices, {
			onChange: (rule) => set(rule ? repeating(rule, task, seconds(), { chosen }) : { repeat: void 0 }),
			start: dayOf(/* @__PURE__ */ new Date((task.start ?? seconds()) * 1e3)),
			value: task.repeat
		}), task.repeat ? /* @__PURE__ */ react$1.createElement("p", { className: "cht-again-on" }, againText(task.repeat, today)) : null)), /* @__PURE__ */ react$1.createElement("div", null, row("Type", /* @__PURE__ */ react$1.createElement(KindChoices, {
			onChoose: (kind) => set({ kind }),
			value: [task.kind]
		})), row("Priority", /* @__PURE__ */ react$1.createElement(PriorityChoices, {
			onChoose: (priority) => set({ priority }),
			value: [task.priority]
		})), row("Labels", /* @__PURE__ */ react$1.createElement(LabelChoices, {
			onChange: (labels) => set({ labels }),
			value: task.labels
		})), row("Module", /* @__PURE__ */ react$1.createElement(ModuleChoices, {
			onChange: ([id]) => set({ module: id }),
			value: task.module ? [task.module] : []
		})), row("Subtask of", /* @__PURE__ */ react$1.createElement(ParentChoices, {
			onChange: (parent) => set({ parent }),
			value: task.parent
		})), others && !task.start ? /* @__PURE__ */ react$1.createElement("div", { className: "cht-field" }, /* @__PURE__ */ react$1.createElement(ui.Checkbox, {
			checked: quietly,
			label: quietLabel(state),
			onCheckedChange: setQuietly
		})) : null))));
	}
	const ACTION_NAME = {
		addTasks: "Add tasks",
		editTasks: "Edit, move, assign and archive tasks",
		deleteTasks: "Delete tasks",
		editLabels: "Create and edit labels and modules",
		deleteLabels: "Delete labels and modules",
		changeLanes: "Add, change and delete lanes"
	};
	function PermissionsDialog({ onClose }) {
		const { board, state, ui } = usePage();
		const { attempt } = useChanges();
		const [chosen, setChosen] = react$1.useState({});
		const [saving, setSaving] = react$1.useState(false);
		const save = async () => {
			setSaving(true);
			const saved = await attempt(() => board.setPermissions(chosen));
			setSaving(false);
			if (saved) onClose();
		};
		return /* @__PURE__ */ react$1.createElement(ui.Dialog, {
			actions: /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(ui.Button, {
				onClick: onClose,
				variant: "subtle"
			}, "Cancel"), /* @__PURE__ */ react$1.createElement(ui.Button, {
				loading: saving,
				onClick: () => void save(),
				variant: "prominent"
			}, "Save")),
			description: "Set task permissions for this channel. Guests can only view.",
			dismissOnOutsideClick: false,
			onOpenChange: (open) => open || onClose(),
			open: true,
			title: /* @__PURE__ */ react$1.createElement(Title$1, { icon: "lock" }, "Permissions")
		}, /* @__PURE__ */ react$1.createElement("div", { className: "cht" }, ACTIONS.map((action) => /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-permission",
			key: action
		}, /* @__PURE__ */ react$1.createElement("span", null, ACTION_NAME[action]), /* @__PURE__ */ react$1.createElement(ui.Select, {
			label: ACTION_NAME[action],
			onValueChange: (audience) => setChosen({
				...chosen,
				[action]: audience
			}),
			options: [{
				value: "everyone",
				label: "Everyone"
			}, {
				value: "admins",
				label: "Owner and admins"
			}],
			value: chosen[action] ?? state.permissions[action],
			variant: "compact"
		}))), /* @__PURE__ */ react$1.createElement("p", { className: "cht-hint" }, "Rules apply to channel tasks only, other connected apps may bypass them.")));
	}
	const AWAY = [{
		value: "archived",
		label: "Archived"
	}, {
		value: "deleted",
		label: "Deleted"
	}];
	function ArchivedTasks({ onClose }) {
		const { board, ui } = usePage();
		const [tab, setTab] = react$1.useState("archived");
		const both = board.can("deleteTasks");
		return /* @__PURE__ */ react$1.createElement(ui.Dialog, {
			onOpenChange: (open) => open || onClose(),
			open: true,
			title: /* @__PURE__ */ react$1.createElement(Title$1, { icon: "archive" }, both ? "Archived / Deleted tasks" : "Archived tasks")
		}, /* @__PURE__ */ react$1.createElement("div", { className: "cht cht-away" }, both ? /* @__PURE__ */ react$1.createElement(ui.Tabs, {
			items: AWAY,
			label: "Archived or deleted",
			onValueChange: setTab,
			value: tab,
			variant: "capsule"
		}) : null, /* @__PURE__ */ react$1.createElement("div", { className: "cht-archived" }, both && tab === "deleted" ? /* @__PURE__ */ react$1.createElement(Deleted, null) : /* @__PURE__ */ react$1.createElement(Archived, { onClose }))));
	}
	function Archived({ onClose }) {
		const { board, openTask, state, ui } = usePage();
		const { archive } = useChanges();
		const tasks = state.tasks.filter(({ archived }) => archived).sort((a, b) => b.updatedAt - a.updatedAt);
		return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, tasks.map((task) => /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-archived-task",
			key: task.id
		}, /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-found-task",
			onClick: () => {
				onClose();
				openTask(task.id);
			},
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(KindMark, { kind: task.kind }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, "#", task.number, " ", task.title)), board.can("editTasks") && !task.newer ? /* @__PURE__ */ react$1.createElement(ui.Button, {
			onClick: () => void archive(task, false),
			size: "sm",
			variant: "subtle"
		}, "Restore") : null)), tasks.length ? null : /* @__PURE__ */ react$1.createElement("p", { className: "cht-hint" }, "No archived tasks."), state.partial ? /* @__PURE__ */ react$1.createElement("p", { className: "cht-hint" }, "This channel has too many tasks to show finished ones here.") : null);
	}
	function Deleted() {
		const { board, today, ui } = usePage();
		const { attempt } = useChanges();
		const { person } = useMembers();
		const [tasks, setTasks] = react$1.useState();
		const [error, setError] = react$1.useState();
		const [restoring, setRestoring] = react$1.useState();
		react$1.useEffect(() => {
			let left = false;
			board.deletedTasks().then((found) => left || setTasks(found), (reason) => left || setError(messageOf(reason)));
			return () => {
				left = true;
			};
		}, [board]);
		const restore = async ({ id, number }) => {
			setRestoring(id);
			const done = await attempt(() => board.restoreTask(id));
			setRestoring(void 0);
			if (!done) return;
			setTasks((all) => all?.filter(({ task }) => task.id !== id));
			ui.toast({ message: `#${number} restored.` });
		};
		if (!tasks) return /* @__PURE__ */ react$1.createElement("p", { className: "cht-hint" }, error ?? "Loading…");
		if (!tasks.length) return /* @__PURE__ */ react$1.createElement("p", { className: "cht-hint" }, "No deleted tasks.");
		return tasks.map(({ at, by, task }) => /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-archived-task",
			key: task.id
		}, /* @__PURE__ */ react$1.createElement("div", { className: "cht-deleted-task" }, /* @__PURE__ */ react$1.createElement(KindMark, { kind: task.kind }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, "#", task.number, " ", task.title), /* @__PURE__ */ react$1.createElement("small", null, person(by).name, " · ", dayLabel(dayOf(/* @__PURE__ */ new Date(at * 1e3)), today))), /* @__PURE__ */ react$1.createElement(ui.Button, {
			disabled: !!restoring,
			loading: restoring === task.id,
			onClick: () => void restore(task),
			size: "sm",
			variant: "subtle"
		}, "Restore")));
	}
	function DeleteTask({ onClose, task }) {
		const { board, closeTask, ui } = usePage();
		const { attempt } = useChanges();
		const [pending, setPending] = react$1.useState(false);
		const remove = async () => {
			setPending(true);
			const done = await attempt(() => board.deleteTask(task.id));
			setPending(false);
			if (!done) return;
			closeTask(task.id);
			onClose();
			ui.toast({
				message: `#${task.number} deleted.`,
				duration: UNDO_MS,
				action: {
					label: "Undo",
					onClick: () => void attempt(() => board.restoreTask(task.id))
				}
			});
		};
		return /* @__PURE__ */ react$1.createElement(ui.AlertDialog, {
			actions: /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(ui.Button, {
				disabled: pending,
				onClick: onClose,
				variant: "subtle"
			}, "Cancel"), /* @__PURE__ */ react$1.createElement(ui.Button, {
				loading: pending,
				onClick: () => void remove(),
				variant: "destructive"
			}, "Delete")),
			description: `#${task.number} ${task.title}`,
			onOpenChange: (open) => open || onClose(),
			open: true,
			pending,
			title: "Delete this task?"
		});
	}

// src/ui/FinishParts.tsx
	const ANSWERS = [
		{
			answer: "keep",
			hint: "Keep as a separate task",
			icon: "stackOut",
			name: "Keep"
		},
		{
			answer: "finish",
			hint: "Mark as finished",
			icon: "completed",
			name: "Finish"
		},
		{
			answer: "cancel",
			hint: "Cancel this subtask",
			icon: "none",
			name: "Cancel"
		}
	];
	function Answers({ label, onChoose, value, words = false }) {
		const { lanes } = usePage().state.lanes;
		const canCancel = lanes.some(({ type }) => type === "canceled");
		return /* @__PURE__ */ react$1.createElement("fieldset", {
			"aria-label": label,
			className: "cht-answers"
		}, ANSWERS.filter(({ answer }) => canCancel || answer !== "cancel").map(({ answer, hint, icon, name }) => /* @__PURE__ */ react$1.createElement(Hint, {
			key: answer,
			text: words ? "" : hint
		}, /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": words ? void 0 : hint,
			"aria-pressed": value === answer,
			"data-answer": answer,
			onClick: () => onChoose(answer),
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, { name: icon }), words ? name : null))));
	}
	function FinishParts({ changes, onClose, task }) {
		const { board, families, state, ui } = usePage();
		const { attempt } = useChanges();
		const [answers, setAnswers] = react$1.useState(/* @__PURE__ */ new Map());
		const [saving, setSaving] = react$1.useState();
		const parts = saving ?? openParts(task.id, families, state.lanes);
		const answerTo = ({ id }) => answers.get(id) ?? "keep";
		const answer = (some, to) => setAnswers(new Map([...answers, ...some.map(({ id }) => [id, to])]));
		const [first] = parts;
		const same = parts.every((part) => answerTo(part) === (first && answerTo(first)));
		const one = parts.length === 1;
		const finish = async () => {
			setSaving(parts);
			const saved = await attempt(async () => {
				const steps = await board.finishWith(task, changes, new Map(parts.map((part) => [part.id, answerTo(part)])));
				ui.toast({
					message: `#${task.number} finished.`,
					duration: UNDO_MS,
					action: {
						label: "Undo",
						onClick: () => void attempt(() => board.takeBack(steps))
					}
				});
			});
			setSaving(void 0);
			if (saved) onClose();
		};
		const forAll = /* @__PURE__ */ react$1.createElement("div", { className: "cht-answer-all" }, /* @__PURE__ */ react$1.createElement("span", null, one ? "This subtask" : "All subtasks"), /* @__PURE__ */ react$1.createElement(Answers, {
			label: one ? "This subtask" : "All subtasks",
			onChoose: (to) => answer(parts, to),
			value: same && first ? answerTo(first) : void 0,
			words: true
		}));
		return /* @__PURE__ */ react$1.createElement(ui.AlertDialog, {
			actions: /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(ui.Button, {
				disabled: !!saving,
				onClick: onClose,
				variant: "subtle"
			}, "Go back"), /* @__PURE__ */ react$1.createElement(ui.Button, {
				loading: !!saving,
				onClick: () => void finish(),
				variant: "prominent"
			}, "Finish task")),
			description: !first ? "All subtasks are finished now." : one ? "1 subtask isn’t finished yet. If you keep it, it becomes a separate task." : `${parts.length} subtasks aren’t finished yet. Any you keep become separate tasks.`,
			onOpenChange: (open) => open || onClose(),
			open: true,
			pending: !!saving,
			title: /* @__PURE__ */ react$1.createElement(Title$1, { icon: "stack" }, "Finish this task?")
		}, first ? /* @__PURE__ */ react$1.createElement("div", { className: "cht cht-answer-form" }, one ? null : forAll, /* @__PURE__ */ react$1.createElement("ul", { className: "cht-answer-rows" }, parts.map((part) => /* @__PURE__ */ react$1.createElement("li", {
			className: "cht-answer-row",
			"data-answer": answerTo(part),
			key: part.id
		}, /* @__PURE__ */ react$1.createElement(LaneMark, { type: laneFor(state.lanes, part).type }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-answer-task" }, /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, part.title), /* @__PURE__ */ react$1.createElement("span", { className: "cht-answer-where" }, "#", part.number, " · ", laneFor(state.lanes, part).name)), one ? null : /* @__PURE__ */ react$1.createElement(Answers, {
			label: `#${part.number}`,
			onChoose: (to) => answer([part], to),
			value: answerTo(part)
		})))), one ? forAll : null) : null);
	}

// src/ui/ChannelPage.tsx
	function useConnection(relay) {
		const { session, status } = react$1.useSyncExternalStore(relay.subscribe, relay.snapshot);
		return status === "ready" ? session : void 0;
	}
	function useBoard(boards, session, channel) {
		const [found, setFound] = react$1.useState({});
		react$1.useEffect(() => {
			if (!session) return;
			try {
				const { board, done } = boards.use(session, channel);
				setFound({ board });
				return done;
			} catch (reason) {
				setFound({ error: messageOf(reason) });
			}
		}, [
			boards,
			session,
			channel
		]);
		return found;
	}
	const today = () => dayOf(/* @__PURE__ */ new Date());
	function useToday() {
		const [day, setDay] = react$1.useState(today);
		react$1.useEffect(() => {
			const timer = setInterval(() => setDay(today()), 6e4);
			return () => clearInterval(timer);
		}, []);
		return day;
	}
	const Note = ({ children, text }) => /* @__PURE__ */ react$1.createElement(Styled, { className: "cht-root cht-center" }, /* @__PURE__ */ react$1.createElement("p", null, text), children);
	function ChannelPage({ board, channel, children, closeTask, frame = (note) => note, openTask, services, session }) {
		const { boards, conversation, ui } = services;
		const state = react$1.useSyncExternalStore(board.subscribe, board.snapshot);
		const today = useToday();
		const { lanes, tasks } = state;
		const blocked = react$1.useMemo(() => blockedTasks(tasks, lanes), [tasks, lanes]);
		const families = react$1.useMemo(() => familiesOf(tasks), [tasks]);
		const [finishing, setFinishing] = react$1.useState();
		if (state.status === "error" && !state.tasks.length) return frame(/* @__PURE__ */ react$1.createElement(Note, { text: state.error ?? "Unable to load tasks." }, /* @__PURE__ */ react$1.createElement(ui.Button, {
			onClick: () => void board.retry(),
			size: "sm",
			variant: "subtle"
		}, "Try again")));
		if (state.status === "loading") return frame(/* @__PURE__ */ react$1.createElement(Note, { text: "Loading tasks…" }));
		const page = {
			ui,
			conversation,
			session,
			channel,
			viewer: session.viewer ?? "",
			board,
			state,
			today,
			blocked,
			families,
			finishParts: (task, changes) => setFinishing({
				task,
				changes
			}),
			openBeside: (target) => services.openBeside(target, channel),
			openTask: openTask ?? ((task) => boards.show({
				channel,
				task
			})),
			closeTask: closeTask ?? ((task) => {
				if (boards.openTask(channel) === task) boards.show({ channel });
			}),
			hold: () => boards.use(session, channel).done
		};
		return /* @__PURE__ */ react$1.createElement(UiContext.Provider, { value: ui }, /* @__PURE__ */ react$1.createElement(PageProvider, { value: page }, children, finishing ? /* @__PURE__ */ react$1.createElement(FinishParts, {
			...finishing,
			key: finishing.task.id,
			onClose: () => setFinishing(void 0)
		}) : null));
	}

// ../node_modules/.pnpm/@dnd-kit+utilities@3.2.2_react@19.3.1/node_modules/@dnd-kit/utilities/dist/utilities.esm.js
	const canUseDOM = typeof window !== "undefined" && typeof window.document !== "undefined" && typeof window.document.createElement !== "undefined";
	function isWindow(element) {
		const elementString = Object.prototype.toString.call(element);
		return elementString === "[object Window]" || elementString === "[object global]";
	}
	function isNode(node) {
		return "nodeType" in node;
	}
	function getWindow(target) {
		var _target$ownerDocument, _target$ownerDocument2;
		if (!target) return window;
		if (isWindow(target)) return target;
		if (!isNode(target)) return window;
		return (_target$ownerDocument = (_target$ownerDocument2 = target.ownerDocument) == null ? void 0 : _target$ownerDocument2.defaultView) != null ? _target$ownerDocument : window;
	}
	function isDocument(node) {
		const { Document } = getWindow(node);
		return node instanceof Document;
	}
	function isHTMLElement(node) {
		if (isWindow(node)) return false;
		return node instanceof getWindow(node).HTMLElement;
	}
	function isSVGElement(node) {
		return node instanceof getWindow(node).SVGElement;
	}
	function getOwnerDocument(target) {
		if (!target) return document;
		if (isWindow(target)) return target.document;
		if (!isNode(target)) return document;
		if (isDocument(target)) return target;
		if (isHTMLElement(target) || isSVGElement(target)) return target.ownerDocument;
		return document;
	}
	const useIsomorphicLayoutEffect = canUseDOM ? react.useLayoutEffect : react.useEffect;
	function useEvent(handler) {
		const handlerRef = (0, react.useRef)(handler);
		useIsomorphicLayoutEffect(() => {
			handlerRef.current = handler;
		});
		return (0, react.useCallback)(function() {
			for (var _len = arguments.length, args = new Array(_len), _key = 0; _key < _len; _key++) args[_key] = arguments[_key];
			return handlerRef.current == null ? void 0 : handlerRef.current(...args);
		}, []);
	}
	function useInterval() {
		const intervalRef = (0, react.useRef)(null);
		return [(0, react.useCallback)((listener, duration) => {
			intervalRef.current = setInterval(listener, duration);
		}, []), (0, react.useCallback)(() => {
			if (intervalRef.current !== null) {
				clearInterval(intervalRef.current);
				intervalRef.current = null;
			}
		}, [])];
	}
	function useLatestValue(value, dependencies) {
		if (dependencies === void 0) dependencies = [value];
		const valueRef = (0, react.useRef)(value);
		useIsomorphicLayoutEffect(() => {
			if (valueRef.current !== value) valueRef.current = value;
		}, dependencies);
		return valueRef;
	}
	function useLazyMemo(callback, dependencies) {
		const valueRef = (0, react.useRef)();
		return (0, react.useMemo)(() => {
			const newValue = callback(valueRef.current);
			valueRef.current = newValue;
			return newValue;
		}, [...dependencies]);
	}
	function useNodeRef(onChange) {
		const onChangeHandler = useEvent(onChange);
		const node = (0, react.useRef)(null);
		return [node, (0, react.useCallback)((element) => {
			if (element !== node.current) onChangeHandler?.(element, node.current);
			node.current = element;
		}, [])];
	}
	function usePrevious(value) {
		const ref = (0, react.useRef)();
		(0, react.useEffect)(() => {
			ref.current = value;
		}, [value]);
		return ref.current;
	}
	let ids = {};
	function useUniqueId(prefix, value) {
		return (0, react.useMemo)(() => {
			if (value) return value;
			const id = ids[prefix] == null ? 0 : ids[prefix] + 1;
			ids[prefix] = id;
			return prefix + "-" + id;
		}, [prefix, value]);
	}
	function createAdjustmentFn(modifier) {
		return function(object) {
			for (var _len = arguments.length, adjustments = new Array(_len > 1 ? _len - 1 : 0), _key = 1; _key < _len; _key++) adjustments[_key - 1] = arguments[_key];
			return adjustments.reduce((accumulator, adjustment) => {
				const entries = Object.entries(adjustment);
				for (const [key, valueAdjustment] of entries) {
					const value = accumulator[key];
					if (value != null) accumulator[key] = value + modifier * valueAdjustment;
				}
				return accumulator;
			}, { ...object });
		};
	}
	const add = /*#__PURE__*/ createAdjustmentFn(1);
	const subtract = /*#__PURE__*/ createAdjustmentFn(-1);
	function hasViewportRelativeCoordinates(event) {
		return "clientX" in event && "clientY" in event;
	}
	function isKeyboardEvent(event) {
		if (!event) return false;
		const { KeyboardEvent } = getWindow(event.target);
		return KeyboardEvent && event instanceof KeyboardEvent;
	}
	function isTouchEvent(event) {
		if (!event) return false;
		const { TouchEvent } = getWindow(event.target);
		return TouchEvent && event instanceof TouchEvent;
	}
	function getEventCoordinates(event) {
		if (isTouchEvent(event)) {
			if (event.touches && event.touches.length) {
				const { clientX: x, clientY: y } = event.touches[0];
				return {
					x,
					y
				};
			} else if (event.changedTouches && event.changedTouches.length) {
				const { clientX: x, clientY: y } = event.changedTouches[0];
				return {
					x,
					y
				};
			}
		}
		if (hasViewportRelativeCoordinates(event)) return {
			x: event.clientX,
			y: event.clientY
		};
		return null;
	}
	const CSS$1 = /*#__PURE__*/ Object.freeze({
		Translate: { toString(transform) {
			if (!transform) return;
			const { x, y } = transform;
			return "translate3d(" + (x ? Math.round(x) : 0) + "px, " + (y ? Math.round(y) : 0) + "px, 0)";
		} },
		Scale: { toString(transform) {
			if (!transform) return;
			const { scaleX, scaleY } = transform;
			return "scaleX(" + scaleX + ") scaleY(" + scaleY + ")";
		} },
		Transform: { toString(transform) {
			if (!transform) return;
			return [CSS$1.Translate.toString(transform), CSS$1.Scale.toString(transform)].join(" ");
		} },
		Transition: { toString(_ref) {
			let { property, duration, easing } = _ref;
			return property + " " + duration + "ms " + easing;
		} }
	});
	const SELECTOR = "a,frame,iframe,input:not([type=hidden]):not(:disabled),select:not(:disabled),textarea:not(:disabled),button:not(:disabled),*[tabindex]";
	function findFirstFocusableNode(element) {
		if (element.matches(SELECTOR)) return element;
		return element.querySelector(SELECTOR);
	}

// ../node_modules/.pnpm/@dnd-kit+accessibility@3.1.1_react@19.3.1/node_modules/@dnd-kit/accessibility/dist/accessibility.esm.js
	const hiddenStyles = { display: "none" };
	function HiddenText(_ref) {
		let { id, value } = _ref;
		return react.default.createElement("div", {
			id,
			style: hiddenStyles
		}, value);
	}
	function LiveRegion(_ref) {
		let { id, announcement, ariaLiveType = "assertive" } = _ref;
		return react.default.createElement("div", {
			id,
			style: {
				position: "fixed",
				top: 0,
				left: 0,
				width: 1,
				height: 1,
				margin: -1,
				border: 0,
				padding: 0,
				overflow: "hidden",
				clip: "rect(0 0 0 0)",
				clipPath: "inset(100%)",
				whiteSpace: "nowrap"
			},
			role: "status",
			"aria-live": ariaLiveType,
			"aria-atomic": true
		}, announcement);
	}
	function useAnnouncement() {
		const [announcement, setAnnouncement] = (0, react.useState)("");
		return {
			announce: (0, react.useCallback)((value) => {
				if (value != null) setAnnouncement(value);
			}, []),
			announcement
		};
	}

// ../node_modules/.pnpm/@dnd-kit+core@6.3.1_react-dom@19.3.1_react@19.3.1__react@19.3.1/node_modules/@dnd-kit/core/dist/core.esm.js
	const DndMonitorContext = /*#__PURE__*/ (0, react.createContext)(null);
	function useDndMonitor(listener) {
		const registerListener = (0, react.useContext)(DndMonitorContext);
		(0, react.useEffect)(() => {
			if (!registerListener) throw new Error("useDndMonitor must be used within a children of <DndContext>");
			return registerListener(listener);
		}, [listener, registerListener]);
	}
	function useDndMonitorProvider() {
		const [listeners] = (0, react.useState)(() => /* @__PURE__ */ new Set());
		const registerListener = (0, react.useCallback)((listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		}, [listeners]);
		return [(0, react.useCallback)((_ref) => {
			let { type, event } = _ref;
			listeners.forEach((listener) => {
				var _listener$type;
				return (_listener$type = listener[type]) == null ? void 0 : _listener$type.call(listener, event);
			});
		}, [listeners]), registerListener];
	}
	const defaultScreenReaderInstructions = { draggable: "\n    To pick up a draggable item, press the space bar.\n    While dragging, use the arrow keys to move the item.\n    Press space again to drop the item in its new position, or press escape to cancel.\n  " };
	const defaultAnnouncements = {
		onDragStart(_ref) {
			let { active } = _ref;
			return "Picked up draggable item " + active.id + ".";
		},
		onDragOver(_ref2) {
			let { active, over } = _ref2;
			if (over) return "Draggable item " + active.id + " was moved over droppable area " + over.id + ".";
			return "Draggable item " + active.id + " is no longer over a droppable area.";
		},
		onDragEnd(_ref3) {
			let { active, over } = _ref3;
			if (over) return "Draggable item " + active.id + " was dropped over droppable area " + over.id;
			return "Draggable item " + active.id + " was dropped.";
		},
		onDragCancel(_ref4) {
			let { active } = _ref4;
			return "Dragging was cancelled. Draggable item " + active.id + " was dropped.";
		}
	};
	function Accessibility(_ref) {
		let { announcements = defaultAnnouncements, container, hiddenTextDescribedById, screenReaderInstructions = defaultScreenReaderInstructions } = _ref;
		const { announce, announcement } = useAnnouncement();
		const liveRegionId = useUniqueId("DndLiveRegion");
		const [mounted, setMounted] = (0, react.useState)(false);
		(0, react.useEffect)(() => {
			setMounted(true);
		}, []);
		useDndMonitor((0, react.useMemo)(() => ({
			onDragStart(_ref2) {
				let { active } = _ref2;
				announce(announcements.onDragStart({ active }));
			},
			onDragMove(_ref3) {
				let { active, over } = _ref3;
				if (announcements.onDragMove) announce(announcements.onDragMove({
					active,
					over
				}));
			},
			onDragOver(_ref4) {
				let { active, over } = _ref4;
				announce(announcements.onDragOver({
					active,
					over
				}));
			},
			onDragEnd(_ref5) {
				let { active, over } = _ref5;
				announce(announcements.onDragEnd({
					active,
					over
				}));
			},
			onDragCancel(_ref6) {
				let { active, over } = _ref6;
				announce(announcements.onDragCancel({
					active,
					over
				}));
			}
		}), [announce, announcements]));
		if (!mounted) return null;
		const markup = react.default.createElement(react.default.Fragment, null, react.default.createElement(HiddenText, {
			id: hiddenTextDescribedById,
			value: screenReaderInstructions.draggable
		}), react.default.createElement(LiveRegion, {
			id: liveRegionId,
			announcement
		}));
		return container ? (0, react_dom.createPortal)(markup, container) : markup;
	}
	var Action;
	(function(Action) {
		Action["DragStart"] = "dragStart";
		Action["DragMove"] = "dragMove";
		Action["DragEnd"] = "dragEnd";
		Action["DragCancel"] = "dragCancel";
		Action["DragOver"] = "dragOver";
		Action["RegisterDroppable"] = "registerDroppable";
		Action["SetDroppableDisabled"] = "setDroppableDisabled";
		Action["UnregisterDroppable"] = "unregisterDroppable";
	})(Action || (Action = {}));
	function noop() {}
	function useSensor(sensor, options) {
		return (0, react.useMemo)(() => ({
			sensor,
			options: options != null ? options : {}
		}), [sensor, options]);
	}
	function useSensors() {
		for (var _len = arguments.length, sensors = new Array(_len), _key = 0; _key < _len; _key++) sensors[_key] = arguments[_key];
		return (0, react.useMemo)(() => [...sensors].filter((sensor) => sensor != null), [...sensors]);
	}
	const defaultCoordinates = /*#__PURE__*/ Object.freeze({
		x: 0,
		y: 0
	});
	function distanceBetween(p1, p2) {
		return Math.sqrt(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2));
	}
	function getRelativeTransformOrigin(event, rect) {
		const eventCoordinates = getEventCoordinates(event);
		if (!eventCoordinates) return "0 0";
		const transformOrigin = {
			x: (eventCoordinates.x - rect.left) / rect.width * 100,
			y: (eventCoordinates.y - rect.top) / rect.height * 100
		};
		return transformOrigin.x + "% " + transformOrigin.y + "%";
	}
	function sortCollisionsAsc(_ref, _ref2) {
		let { data: { value: a } } = _ref;
		let { data: { value: b } } = _ref2;
		return a - b;
	}
	function sortCollisionsDesc(_ref3, _ref4) {
		let { data: { value: a } } = _ref3;
		let { data: { value: b } } = _ref4;
		return b - a;
	}
	function cornersOfRectangle(_ref5) {
		let { left, top, height, width } = _ref5;
		return [
			{
				x: left,
				y: top
			},
			{
				x: left + width,
				y: top
			},
			{
				x: left,
				y: top + height
			},
			{
				x: left + width,
				y: top + height
			}
		];
	}
	function getFirstCollision(collisions, property) {
		if (!collisions || collisions.length === 0) return null;
		const [firstCollision] = collisions;
		return property ? firstCollision[property] : firstCollision;
	}
	function getIntersectionRatio(entry, target) {
		const top = Math.max(target.top, entry.top);
		const left = Math.max(target.left, entry.left);
		const right = Math.min(target.left + target.width, entry.left + entry.width);
		const bottom = Math.min(target.top + target.height, entry.top + entry.height);
		const width = right - left;
		const height = bottom - top;
		if (left < right && top < bottom) {
			const targetArea = target.width * target.height;
			const entryArea = entry.width * entry.height;
			const intersectionArea = width * height;
			const intersectionRatio = intersectionArea / (targetArea + entryArea - intersectionArea);
			return Number(intersectionRatio.toFixed(4));
		}
		return 0;
	}
	const rectIntersection = (_ref) => {
		let { collisionRect, droppableRects, droppableContainers } = _ref;
		const collisions = [];
		for (const droppableContainer of droppableContainers) {
			const { id } = droppableContainer;
			const rect = droppableRects.get(id);
			if (rect) {
				const intersectionRatio = getIntersectionRatio(rect, collisionRect);
				if (intersectionRatio > 0) collisions.push({
					id,
					data: {
						droppableContainer,
						value: intersectionRatio
					}
				});
			}
		}
		return collisions.sort(sortCollisionsDesc);
	};
	function isPointWithinRect(point, rect) {
		const { top, left, bottom, right } = rect;
		return top <= point.y && point.y <= bottom && left <= point.x && point.x <= right;
	}
	const pointerWithin = (_ref) => {
		let { droppableContainers, droppableRects, pointerCoordinates } = _ref;
		if (!pointerCoordinates) return [];
		const collisions = [];
		for (const droppableContainer of droppableContainers) {
			const { id } = droppableContainer;
			const rect = droppableRects.get(id);
			if (rect && isPointWithinRect(pointerCoordinates, rect)) {
				const distances = cornersOfRectangle(rect).reduce((accumulator, corner) => {
					return accumulator + distanceBetween(pointerCoordinates, corner);
				}, 0);
				const effectiveDistance = Number((distances / 4).toFixed(4));
				collisions.push({
					id,
					data: {
						droppableContainer,
						value: effectiveDistance
					}
				});
			}
		}
		return collisions.sort(sortCollisionsAsc);
	};
	function adjustScale(transform, rect1, rect2) {
		return {
			...transform,
			scaleX: rect1 && rect2 ? rect1.width / rect2.width : 1,
			scaleY: rect1 && rect2 ? rect1.height / rect2.height : 1
		};
	}
	function getRectDelta(rect1, rect2) {
		return rect1 && rect2 ? {
			x: rect1.left - rect2.left,
			y: rect1.top - rect2.top
		} : defaultCoordinates;
	}
	function createRectAdjustmentFn(modifier) {
		return function adjustClientRect(rect) {
			for (var _len = arguments.length, adjustments = new Array(_len > 1 ? _len - 1 : 0), _key = 1; _key < _len; _key++) adjustments[_key - 1] = arguments[_key];
			return adjustments.reduce((acc, adjustment) => ({
				...acc,
				top: acc.top + modifier * adjustment.y,
				bottom: acc.bottom + modifier * adjustment.y,
				left: acc.left + modifier * adjustment.x,
				right: acc.right + modifier * adjustment.x
			}), { ...rect });
		};
	}
	const getAdjustedRect = /*#__PURE__*/ createRectAdjustmentFn(1);
	function parseTransform(transform) {
		if (transform.startsWith("matrix3d(")) {
			const transformArray = transform.slice(9, -1).split(/, /);
			return {
				x: +transformArray[12],
				y: +transformArray[13],
				scaleX: +transformArray[0],
				scaleY: +transformArray[5]
			};
		} else if (transform.startsWith("matrix(")) {
			const transformArray = transform.slice(7, -1).split(/, /);
			return {
				x: +transformArray[4],
				y: +transformArray[5],
				scaleX: +transformArray[0],
				scaleY: +transformArray[3]
			};
		}
		return null;
	}
	function inverseTransform(rect, transform, transformOrigin) {
		const parsedTransform = parseTransform(transform);
		if (!parsedTransform) return rect;
		const { scaleX, scaleY, x: translateX, y: translateY } = parsedTransform;
		const x = rect.left - translateX - (1 - scaleX) * parseFloat(transformOrigin);
		const y = rect.top - translateY - (1 - scaleY) * parseFloat(transformOrigin.slice(transformOrigin.indexOf(" ") + 1));
		const w = scaleX ? rect.width / scaleX : rect.width;
		const h = scaleY ? rect.height / scaleY : rect.height;
		return {
			width: w,
			height: h,
			top: y,
			right: x + w,
			bottom: y + h,
			left: x
		};
	}
	const defaultOptions = { ignoreTransform: false };
	function getClientRect(element, options) {
		if (options === void 0) options = defaultOptions;
		let rect = element.getBoundingClientRect();
		if (options.ignoreTransform) {
			const { transform, transformOrigin } = getWindow(element).getComputedStyle(element);
			if (transform) rect = inverseTransform(rect, transform, transformOrigin);
		}
		const { top, left, width, height, bottom, right } = rect;
		return {
			top,
			left,
			width,
			height,
			bottom,
			right
		};
	}
	function getTransformAgnosticClientRect(element) {
		return getClientRect(element, { ignoreTransform: true });
	}
	function getWindowClientRect(element) {
		const width = element.innerWidth;
		const height = element.innerHeight;
		return {
			top: 0,
			left: 0,
			right: width,
			bottom: height,
			width,
			height
		};
	}
	function isFixed(node, computedStyle) {
		if (computedStyle === void 0) computedStyle = getWindow(node).getComputedStyle(node);
		return computedStyle.position === "fixed";
	}
	function isScrollable(element, computedStyle) {
		if (computedStyle === void 0) computedStyle = getWindow(element).getComputedStyle(element);
		const overflowRegex = /(auto|scroll|overlay)/;
		return [
			"overflow",
			"overflowX",
			"overflowY"
		].some((property) => {
			const value = computedStyle[property];
			return typeof value === "string" ? overflowRegex.test(value) : false;
		});
	}
	function getScrollableAncestors(element, limit) {
		const scrollParents = [];
		function findScrollableAncestors(node) {
			if (limit != null && scrollParents.length >= limit) return scrollParents;
			if (!node) return scrollParents;
			if (isDocument(node) && node.scrollingElement != null && !scrollParents.includes(node.scrollingElement)) {
				scrollParents.push(node.scrollingElement);
				return scrollParents;
			}
			if (!isHTMLElement(node) || isSVGElement(node)) return scrollParents;
			if (scrollParents.includes(node)) return scrollParents;
			const computedStyle = getWindow(element).getComputedStyle(node);
			if (node !== element) {
				if (isScrollable(node, computedStyle)) scrollParents.push(node);
			}
			if (isFixed(node, computedStyle)) return scrollParents;
			return findScrollableAncestors(node.parentNode);
		}
		if (!element) return scrollParents;
		return findScrollableAncestors(element);
	}
	function getFirstScrollableAncestor(node) {
		const [firstScrollableAncestor] = getScrollableAncestors(node, 1);
		return firstScrollableAncestor != null ? firstScrollableAncestor : null;
	}
	function getScrollableElement(element) {
		if (!canUseDOM || !element) return null;
		if (isWindow(element)) return element;
		if (!isNode(element)) return null;
		if (isDocument(element) || element === getOwnerDocument(element).scrollingElement) return window;
		if (isHTMLElement(element)) return element;
		return null;
	}
	function getScrollXCoordinate(element) {
		if (isWindow(element)) return element.scrollX;
		return element.scrollLeft;
	}
	function getScrollYCoordinate(element) {
		if (isWindow(element)) return element.scrollY;
		return element.scrollTop;
	}
	function getScrollCoordinates(element) {
		return {
			x: getScrollXCoordinate(element),
			y: getScrollYCoordinate(element)
		};
	}
	var Direction;
	(function(Direction) {
		Direction[Direction["Forward"] = 1] = "Forward";
		Direction[Direction["Backward"] = -1] = "Backward";
	})(Direction || (Direction = {}));
	function isDocumentScrollingElement(element) {
		if (!canUseDOM || !element) return false;
		return element === document.scrollingElement;
	}
	function getScrollPosition(scrollingContainer) {
		const minScroll = {
			x: 0,
			y: 0
		};
		const dimensions = isDocumentScrollingElement(scrollingContainer) ? {
			height: window.innerHeight,
			width: window.innerWidth
		} : {
			height: scrollingContainer.clientHeight,
			width: scrollingContainer.clientWidth
		};
		const maxScroll = {
			x: scrollingContainer.scrollWidth - dimensions.width,
			y: scrollingContainer.scrollHeight - dimensions.height
		};
		return {
			isTop: scrollingContainer.scrollTop <= minScroll.y,
			isLeft: scrollingContainer.scrollLeft <= minScroll.x,
			isBottom: scrollingContainer.scrollTop >= maxScroll.y,
			isRight: scrollingContainer.scrollLeft >= maxScroll.x,
			maxScroll,
			minScroll
		};
	}
	const defaultThreshold = {
		x: .2,
		y: .2
	};
	function getScrollDirectionAndSpeed(scrollContainer, scrollContainerRect, _ref, acceleration, thresholdPercentage) {
		let { top, left, right, bottom } = _ref;
		if (acceleration === void 0) acceleration = 10;
		if (thresholdPercentage === void 0) thresholdPercentage = defaultThreshold;
		const { isTop, isBottom, isLeft, isRight } = getScrollPosition(scrollContainer);
		const direction = {
			x: 0,
			y: 0
		};
		const speed = {
			x: 0,
			y: 0
		};
		const threshold = {
			height: scrollContainerRect.height * thresholdPercentage.y,
			width: scrollContainerRect.width * thresholdPercentage.x
		};
		if (!isTop && top <= scrollContainerRect.top + threshold.height) {
			direction.y = Direction.Backward;
			speed.y = acceleration * Math.abs((scrollContainerRect.top + threshold.height - top) / threshold.height);
		} else if (!isBottom && bottom >= scrollContainerRect.bottom - threshold.height) {
			direction.y = Direction.Forward;
			speed.y = acceleration * Math.abs((scrollContainerRect.bottom - threshold.height - bottom) / threshold.height);
		}
		if (!isRight && right >= scrollContainerRect.right - threshold.width) {
			direction.x = Direction.Forward;
			speed.x = acceleration * Math.abs((scrollContainerRect.right - threshold.width - right) / threshold.width);
		} else if (!isLeft && left <= scrollContainerRect.left + threshold.width) {
			direction.x = Direction.Backward;
			speed.x = acceleration * Math.abs((scrollContainerRect.left + threshold.width - left) / threshold.width);
		}
		return {
			direction,
			speed
		};
	}
	function getScrollElementRect(element) {
		if (element === document.scrollingElement) {
			const { innerWidth, innerHeight } = window;
			return {
				top: 0,
				left: 0,
				right: innerWidth,
				bottom: innerHeight,
				width: innerWidth,
				height: innerHeight
			};
		}
		const { top, left, right, bottom } = element.getBoundingClientRect();
		return {
			top,
			left,
			right,
			bottom,
			width: element.clientWidth,
			height: element.clientHeight
		};
	}
	function getScrollOffsets(scrollableAncestors) {
		return scrollableAncestors.reduce((acc, node) => {
			return add(acc, getScrollCoordinates(node));
		}, defaultCoordinates);
	}
	function getScrollXOffset(scrollableAncestors) {
		return scrollableAncestors.reduce((acc, node) => {
			return acc + getScrollXCoordinate(node);
		}, 0);
	}
	function getScrollYOffset(scrollableAncestors) {
		return scrollableAncestors.reduce((acc, node) => {
			return acc + getScrollYCoordinate(node);
		}, 0);
	}
	function scrollIntoViewIfNeeded(element, measure) {
		if (measure === void 0) measure = getClientRect;
		if (!element) return;
		const { top, left, bottom, right } = measure(element);
		if (!getFirstScrollableAncestor(element)) return;
		if (bottom <= 0 || right <= 0 || top >= window.innerHeight || left >= window.innerWidth) element.scrollIntoView({
			block: "center",
			inline: "center"
		});
	}
	const properties = [[
		"x",
		["left", "right"],
		getScrollXOffset
	], [
		"y",
		["top", "bottom"],
		getScrollYOffset
	]];
	var Rect = class {
		constructor(rect, element) {
			this.rect = void 0;
			this.width = void 0;
			this.height = void 0;
			this.top = void 0;
			this.bottom = void 0;
			this.right = void 0;
			this.left = void 0;
			const scrollableAncestors = getScrollableAncestors(element);
			const scrollOffsets = getScrollOffsets(scrollableAncestors);
			this.rect = { ...rect };
			this.width = rect.width;
			this.height = rect.height;
			for (const [axis, keys, getScrollOffset] of properties) for (const key of keys) Object.defineProperty(this, key, {
				get: () => {
					const currentOffsets = getScrollOffset(scrollableAncestors);
					const scrollOffsetsDeltla = scrollOffsets[axis] - currentOffsets;
					return this.rect[key] + scrollOffsetsDeltla;
				},
				enumerable: true
			});
			Object.defineProperty(this, "rect", { enumerable: false });
		}
	};
	var Listeners = class {
		constructor(target) {
			this.target = void 0;
			this.listeners = [];
			this.removeAll = () => {
				this.listeners.forEach((listener) => {
					var _this$target;
					return (_this$target = this.target) == null ? void 0 : _this$target.removeEventListener(...listener);
				});
			};
			this.target = target;
		}
		add(eventName, handler, options) {
			var _this$target2;
			(_this$target2 = this.target) == null || _this$target2.addEventListener(eventName, handler, options);
			this.listeners.push([
				eventName,
				handler,
				options
			]);
		}
	};
	function getEventListenerTarget(target) {
		const { EventTarget } = getWindow(target);
		return target instanceof EventTarget ? target : getOwnerDocument(target);
	}
	function hasExceededDistance(delta, measurement) {
		const dx = Math.abs(delta.x);
		const dy = Math.abs(delta.y);
		if (typeof measurement === "number") return Math.sqrt(dx ** 2 + dy ** 2) > measurement;
		if ("x" in measurement && "y" in measurement) return dx > measurement.x && dy > measurement.y;
		if ("x" in measurement) return dx > measurement.x;
		if ("y" in measurement) return dy > measurement.y;
		return false;
	}
	var EventName;
	(function(EventName) {
		EventName["Click"] = "click";
		EventName["DragStart"] = "dragstart";
		EventName["Keydown"] = "keydown";
		EventName["ContextMenu"] = "contextmenu";
		EventName["Resize"] = "resize";
		EventName["SelectionChange"] = "selectionchange";
		EventName["VisibilityChange"] = "visibilitychange";
	})(EventName || (EventName = {}));
	function preventDefault(event) {
		event.preventDefault();
	}
	function stopPropagation(event) {
		event.stopPropagation();
	}
	var KeyboardCode;
	(function(KeyboardCode) {
		KeyboardCode["Space"] = "Space";
		KeyboardCode["Down"] = "ArrowDown";
		KeyboardCode["Right"] = "ArrowRight";
		KeyboardCode["Left"] = "ArrowLeft";
		KeyboardCode["Up"] = "ArrowUp";
		KeyboardCode["Esc"] = "Escape";
		KeyboardCode["Enter"] = "Enter";
		KeyboardCode["Tab"] = "Tab";
	})(KeyboardCode || (KeyboardCode = {}));
	const defaultKeyboardCodes = {
		start: [KeyboardCode.Space, KeyboardCode.Enter],
		cancel: [KeyboardCode.Esc],
		end: [
			KeyboardCode.Space,
			KeyboardCode.Enter,
			KeyboardCode.Tab
		]
	};
	const defaultKeyboardCoordinateGetter = (event, _ref) => {
		let { currentCoordinates } = _ref;
		switch (event.code) {
			case KeyboardCode.Right: return {
				...currentCoordinates,
				x: currentCoordinates.x + 25
			};
			case KeyboardCode.Left: return {
				...currentCoordinates,
				x: currentCoordinates.x - 25
			};
			case KeyboardCode.Down: return {
				...currentCoordinates,
				y: currentCoordinates.y + 25
			};
			case KeyboardCode.Up: return {
				...currentCoordinates,
				y: currentCoordinates.y - 25
			};
		}
	};
	var KeyboardSensor = class {
		constructor(props) {
			this.props = void 0;
			this.autoScrollEnabled = false;
			this.referenceCoordinates = void 0;
			this.listeners = void 0;
			this.windowListeners = void 0;
			this.props = props;
			const { event: { target } } = props;
			this.props = props;
			this.listeners = new Listeners(getOwnerDocument(target));
			this.windowListeners = new Listeners(getWindow(target));
			this.handleKeyDown = this.handleKeyDown.bind(this);
			this.handleCancel = this.handleCancel.bind(this);
			this.attach();
		}
		attach() {
			this.handleStart();
			this.windowListeners.add(EventName.Resize, this.handleCancel);
			this.windowListeners.add(EventName.VisibilityChange, this.handleCancel);
			setTimeout(() => this.listeners.add(EventName.Keydown, this.handleKeyDown));
		}
		handleStart() {
			const { activeNode, onStart } = this.props;
			const node = activeNode.node.current;
			if (node) scrollIntoViewIfNeeded(node);
			onStart(defaultCoordinates);
		}
		handleKeyDown(event) {
			if (isKeyboardEvent(event)) {
				const { active, context, options } = this.props;
				const { keyboardCodes = defaultKeyboardCodes, coordinateGetter = defaultKeyboardCoordinateGetter, scrollBehavior = "smooth" } = options;
				const { code } = event;
				if (keyboardCodes.end.includes(code)) {
					this.handleEnd(event);
					return;
				}
				if (keyboardCodes.cancel.includes(code)) {
					this.handleCancel(event);
					return;
				}
				const { collisionRect } = context.current;
				const currentCoordinates = collisionRect ? {
					x: collisionRect.left,
					y: collisionRect.top
				} : defaultCoordinates;
				if (!this.referenceCoordinates) this.referenceCoordinates = currentCoordinates;
				const newCoordinates = coordinateGetter(event, {
					active,
					context: context.current,
					currentCoordinates
				});
				if (newCoordinates) {
					const coordinatesDelta = subtract(newCoordinates, currentCoordinates);
					const scrollDelta = {
						x: 0,
						y: 0
					};
					const { scrollableAncestors } = context.current;
					for (const scrollContainer of scrollableAncestors) {
						const direction = event.code;
						const { isTop, isRight, isLeft, isBottom, maxScroll, minScroll } = getScrollPosition(scrollContainer);
						const scrollElementRect = getScrollElementRect(scrollContainer);
						const clampedCoordinates = {
							x: Math.min(direction === KeyboardCode.Right ? scrollElementRect.right - scrollElementRect.width / 2 : scrollElementRect.right, Math.max(direction === KeyboardCode.Right ? scrollElementRect.left : scrollElementRect.left + scrollElementRect.width / 2, newCoordinates.x)),
							y: Math.min(direction === KeyboardCode.Down ? scrollElementRect.bottom - scrollElementRect.height / 2 : scrollElementRect.bottom, Math.max(direction === KeyboardCode.Down ? scrollElementRect.top : scrollElementRect.top + scrollElementRect.height / 2, newCoordinates.y))
						};
						const canScrollX = direction === KeyboardCode.Right && !isRight || direction === KeyboardCode.Left && !isLeft;
						const canScrollY = direction === KeyboardCode.Down && !isBottom || direction === KeyboardCode.Up && !isTop;
						if (canScrollX && clampedCoordinates.x !== newCoordinates.x) {
							const newScrollCoordinates = scrollContainer.scrollLeft + coordinatesDelta.x;
							const canScrollToNewCoordinates = direction === KeyboardCode.Right && newScrollCoordinates <= maxScroll.x || direction === KeyboardCode.Left && newScrollCoordinates >= minScroll.x;
							if (canScrollToNewCoordinates && !coordinatesDelta.y) {
								scrollContainer.scrollTo({
									left: newScrollCoordinates,
									behavior: scrollBehavior
								});
								return;
							}
							if (canScrollToNewCoordinates) scrollDelta.x = scrollContainer.scrollLeft - newScrollCoordinates;
							else scrollDelta.x = direction === KeyboardCode.Right ? scrollContainer.scrollLeft - maxScroll.x : scrollContainer.scrollLeft - minScroll.x;
							if (scrollDelta.x) scrollContainer.scrollBy({
								left: -scrollDelta.x,
								behavior: scrollBehavior
							});
							break;
						} else if (canScrollY && clampedCoordinates.y !== newCoordinates.y) {
							const newScrollCoordinates = scrollContainer.scrollTop + coordinatesDelta.y;
							const canScrollToNewCoordinates = direction === KeyboardCode.Down && newScrollCoordinates <= maxScroll.y || direction === KeyboardCode.Up && newScrollCoordinates >= minScroll.y;
							if (canScrollToNewCoordinates && !coordinatesDelta.x) {
								scrollContainer.scrollTo({
									top: newScrollCoordinates,
									behavior: scrollBehavior
								});
								return;
							}
							if (canScrollToNewCoordinates) scrollDelta.y = scrollContainer.scrollTop - newScrollCoordinates;
							else scrollDelta.y = direction === KeyboardCode.Down ? scrollContainer.scrollTop - maxScroll.y : scrollContainer.scrollTop - minScroll.y;
							if (scrollDelta.y) scrollContainer.scrollBy({
								top: -scrollDelta.y,
								behavior: scrollBehavior
							});
							break;
						}
					}
					this.handleMove(event, add(subtract(newCoordinates, this.referenceCoordinates), scrollDelta));
				}
			}
		}
		handleMove(event, coordinates) {
			const { onMove } = this.props;
			event.preventDefault();
			onMove(coordinates);
		}
		handleEnd(event) {
			const { onEnd } = this.props;
			event.preventDefault();
			this.detach();
			onEnd();
		}
		handleCancel(event) {
			const { onCancel } = this.props;
			event.preventDefault();
			this.detach();
			onCancel();
		}
		detach() {
			this.listeners.removeAll();
			this.windowListeners.removeAll();
		}
	};
	KeyboardSensor.activators = [{
		eventName: "onKeyDown",
		handler: (event, _ref, _ref2) => {
			let { keyboardCodes = defaultKeyboardCodes, onActivation } = _ref;
			let { active } = _ref2;
			const { code } = event.nativeEvent;
			if (keyboardCodes.start.includes(code)) {
				const activator = active.activatorNode.current;
				if (activator && event.target !== activator) return false;
				event.preventDefault();
				onActivation?.({ event: event.nativeEvent });
				return true;
			}
			return false;
		}
	}];
	function isDistanceConstraint(constraint) {
		return Boolean(constraint && "distance" in constraint);
	}
	function isDelayConstraint(constraint) {
		return Boolean(constraint && "delay" in constraint);
	}
	var AbstractPointerSensor = class {
		constructor(props, events, listenerTarget) {
			var _getEventCoordinates;
			if (listenerTarget === void 0) listenerTarget = getEventListenerTarget(props.event.target);
			this.props = void 0;
			this.events = void 0;
			this.autoScrollEnabled = true;
			this.document = void 0;
			this.activated = false;
			this.initialCoordinates = void 0;
			this.timeoutId = null;
			this.listeners = void 0;
			this.documentListeners = void 0;
			this.windowListeners = void 0;
			this.props = props;
			this.events = events;
			const { event } = props;
			const { target } = event;
			this.props = props;
			this.events = events;
			this.document = getOwnerDocument(target);
			this.documentListeners = new Listeners(this.document);
			this.listeners = new Listeners(listenerTarget);
			this.windowListeners = new Listeners(getWindow(target));
			this.initialCoordinates = (_getEventCoordinates = getEventCoordinates(event)) != null ? _getEventCoordinates : defaultCoordinates;
			this.handleStart = this.handleStart.bind(this);
			this.handleMove = this.handleMove.bind(this);
			this.handleEnd = this.handleEnd.bind(this);
			this.handleCancel = this.handleCancel.bind(this);
			this.handleKeydown = this.handleKeydown.bind(this);
			this.removeTextSelection = this.removeTextSelection.bind(this);
			this.attach();
		}
		attach() {
			const { events, props: { options: { activationConstraint, bypassActivationConstraint } } } = this;
			this.listeners.add(events.move.name, this.handleMove, { passive: false });
			this.listeners.add(events.end.name, this.handleEnd);
			if (events.cancel) this.listeners.add(events.cancel.name, this.handleCancel);
			this.windowListeners.add(EventName.Resize, this.handleCancel);
			this.windowListeners.add(EventName.DragStart, preventDefault);
			this.windowListeners.add(EventName.VisibilityChange, this.handleCancel);
			this.windowListeners.add(EventName.ContextMenu, preventDefault);
			this.documentListeners.add(EventName.Keydown, this.handleKeydown);
			if (activationConstraint) {
				if (bypassActivationConstraint != null && bypassActivationConstraint({
					event: this.props.event,
					activeNode: this.props.activeNode,
					options: this.props.options
				})) return this.handleStart();
				if (isDelayConstraint(activationConstraint)) {
					this.timeoutId = setTimeout(this.handleStart, activationConstraint.delay);
					this.handlePending(activationConstraint);
					return;
				}
				if (isDistanceConstraint(activationConstraint)) {
					this.handlePending(activationConstraint);
					return;
				}
			}
			this.handleStart();
		}
		detach() {
			this.listeners.removeAll();
			this.windowListeners.removeAll();
			setTimeout(this.documentListeners.removeAll, 50);
			if (this.timeoutId !== null) {
				clearTimeout(this.timeoutId);
				this.timeoutId = null;
			}
		}
		handlePending(constraint, offset) {
			const { active, onPending } = this.props;
			onPending(active, constraint, this.initialCoordinates, offset);
		}
		handleStart() {
			const { initialCoordinates } = this;
			const { onStart } = this.props;
			if (initialCoordinates) {
				this.activated = true;
				this.documentListeners.add(EventName.Click, stopPropagation, { capture: true });
				this.removeTextSelection();
				this.documentListeners.add(EventName.SelectionChange, this.removeTextSelection);
				onStart(initialCoordinates);
			}
		}
		handleMove(event) {
			var _getEventCoordinates2;
			const { activated, initialCoordinates, props } = this;
			const { onMove, options: { activationConstraint } } = props;
			if (!initialCoordinates) return;
			const coordinates = (_getEventCoordinates2 = getEventCoordinates(event)) != null ? _getEventCoordinates2 : defaultCoordinates;
			const delta = subtract(initialCoordinates, coordinates);
			if (!activated && activationConstraint) {
				if (isDistanceConstraint(activationConstraint)) {
					if (activationConstraint.tolerance != null && hasExceededDistance(delta, activationConstraint.tolerance)) return this.handleCancel();
					if (hasExceededDistance(delta, activationConstraint.distance)) return this.handleStart();
				}
				if (isDelayConstraint(activationConstraint)) {
					if (hasExceededDistance(delta, activationConstraint.tolerance)) return this.handleCancel();
				}
				this.handlePending(activationConstraint, delta);
				return;
			}
			if (event.cancelable) event.preventDefault();
			onMove(coordinates);
		}
		handleEnd() {
			const { onAbort, onEnd } = this.props;
			this.detach();
			if (!this.activated) onAbort(this.props.active);
			onEnd();
		}
		handleCancel() {
			const { onAbort, onCancel } = this.props;
			this.detach();
			if (!this.activated) onAbort(this.props.active);
			onCancel();
		}
		handleKeydown(event) {
			if (event.code === KeyboardCode.Esc) this.handleCancel();
		}
		removeTextSelection() {
			var _this$document$getSel;
			(_this$document$getSel = this.document.getSelection()) == null || _this$document$getSel.removeAllRanges();
		}
	};
	const events = {
		cancel: { name: "pointercancel" },
		move: { name: "pointermove" },
		end: { name: "pointerup" }
	};
	var PointerSensor = class extends AbstractPointerSensor {
		constructor(props) {
			const { event } = props;
			const listenerTarget = getOwnerDocument(event.target);
			super(props, events, listenerTarget);
		}
	};
	PointerSensor.activators = [{
		eventName: "onPointerDown",
		handler: (_ref, _ref2) => {
			let { nativeEvent: event } = _ref;
			let { onActivation } = _ref2;
			if (!event.isPrimary || event.button !== 0) return false;
			onActivation?.({ event });
			return true;
		}
	}];
	const events$1 = {
		move: { name: "mousemove" },
		end: { name: "mouseup" }
	};
	var MouseButton;
	(function(MouseButton) {
		MouseButton[MouseButton["RightClick"] = 2] = "RightClick";
	})(MouseButton || (MouseButton = {}));
	var MouseSensor = class extends AbstractPointerSensor {
		constructor(props) {
			super(props, events$1, getOwnerDocument(props.event.target));
		}
	};
	MouseSensor.activators = [{
		eventName: "onMouseDown",
		handler: (_ref, _ref2) => {
			let { nativeEvent: event } = _ref;
			let { onActivation } = _ref2;
			if (event.button === MouseButton.RightClick) return false;
			onActivation?.({ event });
			return true;
		}
	}];
	const events$2 = {
		cancel: { name: "touchcancel" },
		move: { name: "touchmove" },
		end: { name: "touchend" }
	};
	var TouchSensor = class extends AbstractPointerSensor {
		constructor(props) {
			super(props, events$2);
		}
		static setup() {
			window.addEventListener(events$2.move.name, noop, {
				capture: false,
				passive: false
			});
			return function teardown() {
				window.removeEventListener(events$2.move.name, noop);
			};
			function noop() {}
		}
	};
	TouchSensor.activators = [{
		eventName: "onTouchStart",
		handler: (_ref, _ref2) => {
			let { nativeEvent: event } = _ref;
			let { onActivation } = _ref2;
			const { touches } = event;
			if (touches.length > 1) return false;
			onActivation?.({ event });
			return true;
		}
	}];
	var AutoScrollActivator;
	(function(AutoScrollActivator) {
		AutoScrollActivator[AutoScrollActivator["Pointer"] = 0] = "Pointer";
		AutoScrollActivator[AutoScrollActivator["DraggableRect"] = 1] = "DraggableRect";
	})(AutoScrollActivator || (AutoScrollActivator = {}));
	var TraversalOrder;
	(function(TraversalOrder) {
		TraversalOrder[TraversalOrder["TreeOrder"] = 0] = "TreeOrder";
		TraversalOrder[TraversalOrder["ReversedTreeOrder"] = 1] = "ReversedTreeOrder";
	})(TraversalOrder || (TraversalOrder = {}));
	function useAutoScroller(_ref) {
		let { acceleration, activator = AutoScrollActivator.Pointer, canScroll, draggingRect, enabled, interval = 5, order = TraversalOrder.TreeOrder, pointerCoordinates, scrollableAncestors, scrollableAncestorRects, delta, threshold } = _ref;
		const scrollIntent = useScrollIntent({
			delta,
			disabled: !enabled
		});
		const [setAutoScrollInterval, clearAutoScrollInterval] = useInterval();
		const scrollSpeed = (0, react.useRef)({
			x: 0,
			y: 0
		});
		const scrollDirection = (0, react.useRef)({
			x: 0,
			y: 0
		});
		const rect = (0, react.useMemo)(() => {
			switch (activator) {
				case AutoScrollActivator.Pointer: return pointerCoordinates ? {
					top: pointerCoordinates.y,
					bottom: pointerCoordinates.y,
					left: pointerCoordinates.x,
					right: pointerCoordinates.x
				} : null;
				case AutoScrollActivator.DraggableRect: return draggingRect;
			}
		}, [
			activator,
			draggingRect,
			pointerCoordinates
		]);
		const scrollContainerRef = (0, react.useRef)(null);
		const autoScroll = (0, react.useCallback)(() => {
			const scrollContainer = scrollContainerRef.current;
			if (!scrollContainer) return;
			const scrollLeft = scrollSpeed.current.x * scrollDirection.current.x;
			const scrollTop = scrollSpeed.current.y * scrollDirection.current.y;
			scrollContainer.scrollBy(scrollLeft, scrollTop);
		}, []);
		const sortedScrollableAncestors = (0, react.useMemo)(() => order === TraversalOrder.TreeOrder ? [...scrollableAncestors].reverse() : scrollableAncestors, [order, scrollableAncestors]);
		(0, react.useEffect)(() => {
			if (!enabled || !scrollableAncestors.length || !rect) {
				clearAutoScrollInterval();
				return;
			}
			for (const scrollContainer of sortedScrollableAncestors) {
				if ((canScroll == null ? void 0 : canScroll(scrollContainer)) === false) continue;
				const index = scrollableAncestors.indexOf(scrollContainer);
				const scrollContainerRect = scrollableAncestorRects[index];
				if (!scrollContainerRect) continue;
				const { direction, speed } = getScrollDirectionAndSpeed(scrollContainer, scrollContainerRect, rect, acceleration, threshold);
				for (const axis of ["x", "y"]) if (!scrollIntent[axis][direction[axis]]) {
					speed[axis] = 0;
					direction[axis] = 0;
				}
				if (speed.x > 0 || speed.y > 0) {
					clearAutoScrollInterval();
					scrollContainerRef.current = scrollContainer;
					setAutoScrollInterval(autoScroll, interval);
					scrollSpeed.current = speed;
					scrollDirection.current = direction;
					return;
				}
			}
			scrollSpeed.current = {
				x: 0,
				y: 0
			};
			scrollDirection.current = {
				x: 0,
				y: 0
			};
			clearAutoScrollInterval();
		}, [
			acceleration,
			autoScroll,
			canScroll,
			clearAutoScrollInterval,
			enabled,
			interval,
			JSON.stringify(rect),
			JSON.stringify(scrollIntent),
			setAutoScrollInterval,
			scrollableAncestors,
			sortedScrollableAncestors,
			scrollableAncestorRects,
			JSON.stringify(threshold)
		]);
	}
	const defaultScrollIntent = {
		x: {
			[Direction.Backward]: false,
			[Direction.Forward]: false
		},
		y: {
			[Direction.Backward]: false,
			[Direction.Forward]: false
		}
	};
	function useScrollIntent(_ref2) {
		let { delta, disabled } = _ref2;
		const previousDelta = usePrevious(delta);
		return useLazyMemo((previousIntent) => {
			if (disabled || !previousDelta || !previousIntent) return defaultScrollIntent;
			const direction = {
				x: Math.sign(delta.x - previousDelta.x),
				y: Math.sign(delta.y - previousDelta.y)
			};
			return {
				x: {
					[Direction.Backward]: previousIntent.x[Direction.Backward] || direction.x === -1,
					[Direction.Forward]: previousIntent.x[Direction.Forward] || direction.x === 1
				},
				y: {
					[Direction.Backward]: previousIntent.y[Direction.Backward] || direction.y === -1,
					[Direction.Forward]: previousIntent.y[Direction.Forward] || direction.y === 1
				}
			};
		}, [
			disabled,
			delta,
			previousDelta
		]);
	}
	function useCachedNode(draggableNodes, id) {
		const draggableNode = id != null ? draggableNodes.get(id) : void 0;
		const node = draggableNode ? draggableNode.node.current : null;
		return useLazyMemo((cachedNode) => {
			var _ref;
			if (id == null) return null;
			return (_ref = node != null ? node : cachedNode) != null ? _ref : null;
		}, [node, id]);
	}
	function useCombineActivators(sensors, getSyntheticHandler) {
		return (0, react.useMemo)(() => sensors.reduce((accumulator, sensor) => {
			const { sensor: Sensor } = sensor;
			const sensorActivators = Sensor.activators.map((activator) => ({
				eventName: activator.eventName,
				handler: getSyntheticHandler(activator.handler, sensor)
			}));
			return [...accumulator, ...sensorActivators];
		}, []), [sensors, getSyntheticHandler]);
	}
	var MeasuringStrategy;
	(function(MeasuringStrategy) {
		MeasuringStrategy[MeasuringStrategy["Always"] = 0] = "Always";
		MeasuringStrategy[MeasuringStrategy["BeforeDragging"] = 1] = "BeforeDragging";
		MeasuringStrategy[MeasuringStrategy["WhileDragging"] = 2] = "WhileDragging";
	})(MeasuringStrategy || (MeasuringStrategy = {}));
	var MeasuringFrequency;
	(function(MeasuringFrequency) {
		MeasuringFrequency["Optimized"] = "optimized";
	})(MeasuringFrequency || (MeasuringFrequency = {}));
	const defaultValue = /*#__PURE__*/ new Map();
	function useDroppableMeasuring(containers, _ref) {
		let { dragging, dependencies, config } = _ref;
		const [queue, setQueue] = (0, react.useState)(null);
		const { frequency, measure, strategy } = config;
		const containersRef = (0, react.useRef)(containers);
		const disabled = isDisabled();
		const disabledRef = useLatestValue(disabled);
		const measureDroppableContainers = (0, react.useCallback)(function(ids) {
			if (ids === void 0) ids = [];
			if (disabledRef.current) return;
			setQueue((value) => {
				if (value === null) return ids;
				return value.concat(ids.filter((id) => !value.includes(id)));
			});
		}, [disabledRef]);
		const timeoutId = (0, react.useRef)(null);
		const droppableRects = useLazyMemo((previousValue) => {
			if (disabled && !dragging) return defaultValue;
			if (!previousValue || previousValue === defaultValue || containersRef.current !== containers || queue != null) {
				const map = /* @__PURE__ */ new Map();
				for (let container of containers) {
					if (!container) continue;
					if (queue && queue.length > 0 && !queue.includes(container.id) && container.rect.current) {
						map.set(container.id, container.rect.current);
						continue;
					}
					const node = container.node.current;
					const rect = node ? new Rect(measure(node), node) : null;
					container.rect.current = rect;
					if (rect) map.set(container.id, rect);
				}
				return map;
			}
			return previousValue;
		}, [
			containers,
			queue,
			dragging,
			disabled,
			measure
		]);
		(0, react.useEffect)(() => {
			containersRef.current = containers;
		}, [containers]);
		(0, react.useEffect)(() => {
			if (disabled) return;
			measureDroppableContainers();
		}, [dragging, disabled]);
		(0, react.useEffect)(() => {
			if (queue && queue.length > 0) setQueue(null);
		}, [JSON.stringify(queue)]);
		(0, react.useEffect)(() => {
			if (disabled || typeof frequency !== "number" || timeoutId.current !== null) return;
			timeoutId.current = setTimeout(() => {
				measureDroppableContainers();
				timeoutId.current = null;
			}, frequency);
		}, [
			frequency,
			disabled,
			measureDroppableContainers,
			...dependencies
		]);
		return {
			droppableRects,
			measureDroppableContainers,
			measuringScheduled: queue != null
		};
		function isDisabled() {
			switch (strategy) {
				case MeasuringStrategy.Always: return false;
				case MeasuringStrategy.BeforeDragging: return dragging;
				default: return !dragging;
			}
		}
	}
	function useInitialValue(value, computeFn) {
		return useLazyMemo((previousValue) => {
			if (!value) return null;
			if (previousValue) return previousValue;
			return typeof computeFn === "function" ? computeFn(value) : value;
		}, [computeFn, value]);
	}
	function useInitialRect(node, measure) {
		return useInitialValue(node, measure);
	}
	function useMutationObserver(_ref) {
		let { callback, disabled } = _ref;
		const handleMutations = useEvent(callback);
		const mutationObserver = (0, react.useMemo)(() => {
			if (disabled || typeof window === "undefined" || typeof window.MutationObserver === "undefined") return;
			const { MutationObserver } = window;
			return new MutationObserver(handleMutations);
		}, [handleMutations, disabled]);
		(0, react.useEffect)(() => {
			return () => mutationObserver == null ? void 0 : mutationObserver.disconnect();
		}, [mutationObserver]);
		return mutationObserver;
	}
	function useResizeObserver(_ref) {
		let { callback, disabled } = _ref;
		const handleResize = useEvent(callback);
		const resizeObserver = (0, react.useMemo)(() => {
			if (disabled || typeof window === "undefined" || typeof window.ResizeObserver === "undefined") return;
			const { ResizeObserver } = window;
			return new ResizeObserver(handleResize);
		}, [disabled]);
		(0, react.useEffect)(() => {
			return () => resizeObserver == null ? void 0 : resizeObserver.disconnect();
		}, [resizeObserver]);
		return resizeObserver;
	}
	function defaultMeasure(element) {
		return new Rect(getClientRect(element), element);
	}
	function useRect(element, measure, fallbackRect) {
		if (measure === void 0) measure = defaultMeasure;
		const [rect, setRect] = (0, react.useState)(null);
		function measureRect() {
			setRect((currentRect) => {
				if (!element) return null;
				if (element.isConnected === false) {
					var _ref;
					return (_ref = currentRect != null ? currentRect : fallbackRect) != null ? _ref : null;
				}
				const newRect = measure(element);
				if (JSON.stringify(currentRect) === JSON.stringify(newRect)) return currentRect;
				return newRect;
			});
		}
		const mutationObserver = useMutationObserver({ callback(records) {
			if (!element) return;
			for (const record of records) {
				const { type, target } = record;
				if (type === "childList" && target instanceof HTMLElement && target.contains(element)) {
					measureRect();
					break;
				}
			}
		} });
		const resizeObserver = useResizeObserver({ callback: measureRect });
		useIsomorphicLayoutEffect(() => {
			measureRect();
			if (element) {
				resizeObserver?.observe(element);
				mutationObserver?.observe(document.body, {
					childList: true,
					subtree: true
				});
			} else {
				resizeObserver?.disconnect();
				mutationObserver?.disconnect();
			}
		}, [element]);
		return rect;
	}
	function useRectDelta(rect) {
		return getRectDelta(rect, useInitialValue(rect));
	}
	const defaultValue$1 = [];
	function useScrollableAncestors(node) {
		const previousNode = (0, react.useRef)(node);
		const ancestors = useLazyMemo((previousValue) => {
			if (!node) return defaultValue$1;
			if (previousValue && previousValue !== defaultValue$1 && node && previousNode.current && node.parentNode === previousNode.current.parentNode) return previousValue;
			return getScrollableAncestors(node);
		}, [node]);
		(0, react.useEffect)(() => {
			previousNode.current = node;
		}, [node]);
		return ancestors;
	}
	function useScrollOffsets(elements) {
		const [scrollCoordinates, setScrollCoordinates] = (0, react.useState)(null);
		const prevElements = (0, react.useRef)(elements);
		const handleScroll = (0, react.useCallback)((event) => {
			const scrollingElement = getScrollableElement(event.target);
			if (!scrollingElement) return;
			setScrollCoordinates((scrollCoordinates) => {
				if (!scrollCoordinates) return null;
				scrollCoordinates.set(scrollingElement, getScrollCoordinates(scrollingElement));
				return new Map(scrollCoordinates);
			});
		}, []);
		(0, react.useEffect)(() => {
			const previousElements = prevElements.current;
			if (elements !== previousElements) {
				cleanup(previousElements);
				const entries = elements.map((element) => {
					const scrollableElement = getScrollableElement(element);
					if (scrollableElement) {
						scrollableElement.addEventListener("scroll", handleScroll, { passive: true });
						return [scrollableElement, getScrollCoordinates(scrollableElement)];
					}
					return null;
				}).filter((entry) => entry != null);
				setScrollCoordinates(entries.length ? new Map(entries) : null);
				prevElements.current = elements;
			}
			return () => {
				cleanup(elements);
				cleanup(previousElements);
			};
			function cleanup(elements) {
				elements.forEach((element) => {
					getScrollableElement(element)?.removeEventListener("scroll", handleScroll);
				});
			}
		}, [handleScroll, elements]);
		return (0, react.useMemo)(() => {
			if (elements.length) return scrollCoordinates ? Array.from(scrollCoordinates.values()).reduce((acc, coordinates) => add(acc, coordinates), defaultCoordinates) : getScrollOffsets(elements);
			return defaultCoordinates;
		}, [elements, scrollCoordinates]);
	}
	function useScrollOffsetsDelta(scrollOffsets, dependencies) {
		if (dependencies === void 0) dependencies = [];
		const initialScrollOffsets = (0, react.useRef)(null);
		(0, react.useEffect)(() => {
			initialScrollOffsets.current = null;
		}, dependencies);
		(0, react.useEffect)(() => {
			const hasScrollOffsets = scrollOffsets !== defaultCoordinates;
			if (hasScrollOffsets && !initialScrollOffsets.current) initialScrollOffsets.current = scrollOffsets;
			if (!hasScrollOffsets && initialScrollOffsets.current) initialScrollOffsets.current = null;
		}, [scrollOffsets]);
		return initialScrollOffsets.current ? subtract(scrollOffsets, initialScrollOffsets.current) : defaultCoordinates;
	}
	function useSensorSetup(sensors) {
		(0, react.useEffect)(() => {
			if (!canUseDOM) return;
			const teardownFns = sensors.map((_ref) => {
				let { sensor } = _ref;
				return sensor.setup == null ? void 0 : sensor.setup();
			});
			return () => {
				for (const teardown of teardownFns) teardown?.();
			};
		}, sensors.map((_ref2) => {
			let { sensor } = _ref2;
			return sensor;
		}));
	}
	function useSyntheticListeners(listeners, id) {
		return (0, react.useMemo)(() => {
			return listeners.reduce((acc, _ref) => {
				let { eventName, handler } = _ref;
				acc[eventName] = (event) => {
					handler(event, id);
				};
				return acc;
			}, {});
		}, [listeners, id]);
	}
	function useWindowRect(element) {
		return (0, react.useMemo)(() => element ? getWindowClientRect(element) : null, [element]);
	}
	const defaultValue$2 = [];
	function useRects(elements, measure) {
		if (measure === void 0) measure = getClientRect;
		const [firstElement] = elements;
		const windowRect = useWindowRect(firstElement ? getWindow(firstElement) : null);
		const [rects, setRects] = (0, react.useState)(defaultValue$2);
		function measureRects() {
			setRects(() => {
				if (!elements.length) return defaultValue$2;
				return elements.map((element) => isDocumentScrollingElement(element) ? windowRect : new Rect(measure(element), element));
			});
		}
		const resizeObserver = useResizeObserver({ callback: measureRects });
		useIsomorphicLayoutEffect(() => {
			resizeObserver?.disconnect();
			measureRects();
			elements.forEach((element) => resizeObserver == null ? void 0 : resizeObserver.observe(element));
		}, [elements]);
		return rects;
	}
	function getMeasurableNode(node) {
		if (!node) return null;
		if (node.children.length > 1) return node;
		const firstChild = node.children[0];
		return isHTMLElement(firstChild) ? firstChild : node;
	}
	function useDragOverlayMeasuring(_ref) {
		let { measure } = _ref;
		const [rect, setRect] = (0, react.useState)(null);
		const resizeObserver = useResizeObserver({ callback: (0, react.useCallback)((entries) => {
			for (const { target } of entries) if (isHTMLElement(target)) {
				setRect((rect) => {
					const newRect = measure(target);
					return rect ? {
						...rect,
						width: newRect.width,
						height: newRect.height
					} : newRect;
				});
				break;
			}
		}, [measure]) });
		const handleNodeChange = (0, react.useCallback)((element) => {
			const node = getMeasurableNode(element);
			resizeObserver?.disconnect();
			if (node) resizeObserver?.observe(node);
			setRect(node ? measure(node) : null);
		}, [measure, resizeObserver]);
		const [nodeRef, setRef] = useNodeRef(handleNodeChange);
		return (0, react.useMemo)(() => ({
			nodeRef,
			rect,
			setRef
		}), [
			rect,
			nodeRef,
			setRef
		]);
	}
	const defaultSensors = [{
		sensor: PointerSensor,
		options: {}
	}, {
		sensor: KeyboardSensor,
		options: {}
	}];
	const defaultData = { current: {} };
	const defaultMeasuringConfiguration = {
		draggable: { measure: getTransformAgnosticClientRect },
		droppable: {
			measure: getTransformAgnosticClientRect,
			strategy: MeasuringStrategy.WhileDragging,
			frequency: MeasuringFrequency.Optimized
		},
		dragOverlay: { measure: getClientRect }
	};
	var DroppableContainersMap = class extends Map {
		get(id) {
			var _super$get;
			return id != null ? (_super$get = super.get(id)) != null ? _super$get : void 0 : void 0;
		}
		toArray() {
			return Array.from(this.values());
		}
		getEnabled() {
			return this.toArray().filter((_ref) => {
				let { disabled } = _ref;
				return !disabled;
			});
		}
		getNodeFor(id) {
			var _this$get$node$curren, _this$get;
			return (_this$get$node$curren = (_this$get = this.get(id)) == null ? void 0 : _this$get.node.current) != null ? _this$get$node$curren : void 0;
		}
	};
	const defaultPublicContext = {
		activatorEvent: null,
		active: null,
		activeNode: null,
		activeNodeRect: null,
		collisions: null,
		containerNodeRect: null,
		draggableNodes: /*#__PURE__*/ new Map(),
		droppableRects: /*#__PURE__*/ new Map(),
		droppableContainers: /*#__PURE__*/ new DroppableContainersMap(),
		over: null,
		dragOverlay: {
			nodeRef: { current: null },
			rect: null,
			setRef: noop
		},
		scrollableAncestors: [],
		scrollableAncestorRects: [],
		measuringConfiguration: defaultMeasuringConfiguration,
		measureDroppableContainers: noop,
		windowRect: null,
		measuringScheduled: false
	};
	const defaultInternalContext = {
		activatorEvent: null,
		activators: [],
		active: null,
		activeNodeRect: null,
		ariaDescribedById: { draggable: "" },
		dispatch: noop,
		draggableNodes: /*#__PURE__*/ new Map(),
		over: null,
		measureDroppableContainers: noop
	};
	const InternalContext = /*#__PURE__*/ (0, react.createContext)(defaultInternalContext);
	const PublicContext = /*#__PURE__*/ (0, react.createContext)(defaultPublicContext);
	function getInitialState() {
		return {
			draggable: {
				active: null,
				initialCoordinates: {
					x: 0,
					y: 0
				},
				nodes: /* @__PURE__ */ new Map(),
				translate: {
					x: 0,
					y: 0
				}
			},
			droppable: { containers: new DroppableContainersMap() }
		};
	}
	function reducer(state, action) {
		switch (action.type) {
			case Action.DragStart: return {
				...state,
				draggable: {
					...state.draggable,
					initialCoordinates: action.initialCoordinates,
					active: action.active
				}
			};
			case Action.DragMove:
				if (state.draggable.active == null) return state;
				return {
					...state,
					draggable: {
						...state.draggable,
						translate: {
							x: action.coordinates.x - state.draggable.initialCoordinates.x,
							y: action.coordinates.y - state.draggable.initialCoordinates.y
						}
					}
				};
			case Action.DragEnd:
			case Action.DragCancel: return {
				...state,
				draggable: {
					...state.draggable,
					active: null,
					initialCoordinates: {
						x: 0,
						y: 0
					},
					translate: {
						x: 0,
						y: 0
					}
				}
			};
			case Action.RegisterDroppable: {
				const { element } = action;
				const { id } = element;
				const containers = new DroppableContainersMap(state.droppable.containers);
				containers.set(id, element);
				return {
					...state,
					droppable: {
						...state.droppable,
						containers
					}
				};
			}
			case Action.SetDroppableDisabled: {
				const { id, key, disabled } = action;
				const element = state.droppable.containers.get(id);
				if (!element || key !== element.key) return state;
				const containers = new DroppableContainersMap(state.droppable.containers);
				containers.set(id, {
					...element,
					disabled
				});
				return {
					...state,
					droppable: {
						...state.droppable,
						containers
					}
				};
			}
			case Action.UnregisterDroppable: {
				const { id, key } = action;
				const element = state.droppable.containers.get(id);
				if (!element || key !== element.key) return state;
				const containers = new DroppableContainersMap(state.droppable.containers);
				containers.delete(id);
				return {
					...state,
					droppable: {
						...state.droppable,
						containers
					}
				};
			}
			default: return state;
		}
	}
	function RestoreFocus(_ref) {
		let { disabled } = _ref;
		const { active, activatorEvent, draggableNodes } = (0, react.useContext)(InternalContext);
		const previousActivatorEvent = usePrevious(activatorEvent);
		const previousActiveId = usePrevious(active == null ? void 0 : active.id);
		(0, react.useEffect)(() => {
			if (disabled) return;
			if (!activatorEvent && previousActivatorEvent && previousActiveId != null) {
				if (!isKeyboardEvent(previousActivatorEvent)) return;
				if (document.activeElement === previousActivatorEvent.target) return;
				const draggableNode = draggableNodes.get(previousActiveId);
				if (!draggableNode) return;
				const { activatorNode, node } = draggableNode;
				if (!activatorNode.current && !node.current) return;
				requestAnimationFrame(() => {
					for (const element of [activatorNode.current, node.current]) {
						if (!element) continue;
						const focusableNode = findFirstFocusableNode(element);
						if (focusableNode) {
							focusableNode.focus();
							break;
						}
					}
				});
			}
		}, [
			activatorEvent,
			disabled,
			draggableNodes,
			previousActiveId,
			previousActivatorEvent
		]);
		return null;
	}
	function applyModifiers(modifiers, _ref) {
		let { transform, ...args } = _ref;
		return modifiers != null && modifiers.length ? modifiers.reduce((accumulator, modifier) => {
			return modifier({
				transform: accumulator,
				...args
			});
		}, transform) : transform;
	}
	function useMeasuringConfiguration(config) {
		return (0, react.useMemo)(() => ({
			draggable: {
				...defaultMeasuringConfiguration.draggable,
				...config == null ? void 0 : config.draggable
			},
			droppable: {
				...defaultMeasuringConfiguration.droppable,
				...config == null ? void 0 : config.droppable
			},
			dragOverlay: {
				...defaultMeasuringConfiguration.dragOverlay,
				...config == null ? void 0 : config.dragOverlay
			}
		}), [
			config == null ? void 0 : config.draggable,
			config == null ? void 0 : config.droppable,
			config == null ? void 0 : config.dragOverlay
		]);
	}
	function useLayoutShiftScrollCompensation(_ref) {
		let { activeNode, measure, initialRect, config = true } = _ref;
		const initialized = (0, react.useRef)(false);
		const { x, y } = typeof config === "boolean" ? {
			x: config,
			y: config
		} : config;
		useIsomorphicLayoutEffect(() => {
			if (!x && !y || !activeNode) {
				initialized.current = false;
				return;
			}
			if (initialized.current || !initialRect) return;
			const node = activeNode == null ? void 0 : activeNode.node.current;
			if (!node || node.isConnected === false) return;
			const rectDelta = getRectDelta(measure(node), initialRect);
			if (!x) rectDelta.x = 0;
			if (!y) rectDelta.y = 0;
			initialized.current = true;
			if (Math.abs(rectDelta.x) > 0 || Math.abs(rectDelta.y) > 0) {
				const firstScrollableAncestor = getFirstScrollableAncestor(node);
				if (firstScrollableAncestor) firstScrollableAncestor.scrollBy({
					top: rectDelta.y,
					left: rectDelta.x
				});
			}
		}, [
			activeNode,
			x,
			y,
			initialRect,
			measure
		]);
	}
	const ActiveDraggableContext = /*#__PURE__*/ (0, react.createContext)({
		...defaultCoordinates,
		scaleX: 1,
		scaleY: 1
	});
	var Status;
	(function(Status) {
		Status[Status["Uninitialized"] = 0] = "Uninitialized";
		Status[Status["Initializing"] = 1] = "Initializing";
		Status[Status["Initialized"] = 2] = "Initialized";
	})(Status || (Status = {}));
	const DndContext = /*#__PURE__*/ (0, react.memo)(function DndContext(_ref) {
		var _sensorContext$curren, _dragOverlay$nodeRef$, _dragOverlay$rect, _over$rect;
		let { id, accessibility, autoScroll = true, children, sensors = defaultSensors, collisionDetection = rectIntersection, measuring, modifiers, ...props } = _ref;
		const [state, dispatch] = (0, react.useReducer)(reducer, void 0, getInitialState);
		const [dispatchMonitorEvent, registerMonitorListener] = useDndMonitorProvider();
		const [status, setStatus] = (0, react.useState)(Status.Uninitialized);
		const isInitialized = status === Status.Initialized;
		const { draggable: { active: activeId, nodes: draggableNodes, translate }, droppable: { containers: droppableContainers } } = state;
		const node = activeId != null ? draggableNodes.get(activeId) : null;
		const activeRects = (0, react.useRef)({
			initial: null,
			translated: null
		});
		const active = (0, react.useMemo)(() => {
			var _node$data;
			return activeId != null ? {
				id: activeId,
				data: (_node$data = node == null ? void 0 : node.data) != null ? _node$data : defaultData,
				rect: activeRects
			} : null;
		}, [activeId, node]);
		const activeRef = (0, react.useRef)(null);
		const [activeSensor, setActiveSensor] = (0, react.useState)(null);
		const [activatorEvent, setActivatorEvent] = (0, react.useState)(null);
		const latestProps = useLatestValue(props, Object.values(props));
		const draggableDescribedById = useUniqueId("DndDescribedBy", id);
		const enabledDroppableContainers = (0, react.useMemo)(() => droppableContainers.getEnabled(), [droppableContainers]);
		const measuringConfiguration = useMeasuringConfiguration(measuring);
		const { droppableRects, measureDroppableContainers, measuringScheduled } = useDroppableMeasuring(enabledDroppableContainers, {
			dragging: isInitialized,
			dependencies: [translate.x, translate.y],
			config: measuringConfiguration.droppable
		});
		const activeNode = useCachedNode(draggableNodes, activeId);
		const activationCoordinates = (0, react.useMemo)(() => activatorEvent ? getEventCoordinates(activatorEvent) : null, [activatorEvent]);
		const autoScrollOptions = getAutoScrollerOptions();
		const initialActiveNodeRect = useInitialRect(activeNode, measuringConfiguration.draggable.measure);
		useLayoutShiftScrollCompensation({
			activeNode: activeId != null ? draggableNodes.get(activeId) : null,
			config: autoScrollOptions.layoutShiftCompensation,
			initialRect: initialActiveNodeRect,
			measure: measuringConfiguration.draggable.measure
		});
		const activeNodeRect = useRect(activeNode, measuringConfiguration.draggable.measure, initialActiveNodeRect);
		const containerNodeRect = useRect(activeNode ? activeNode.parentElement : null);
		const sensorContext = (0, react.useRef)({
			activatorEvent: null,
			active: null,
			activeNode,
			collisionRect: null,
			collisions: null,
			droppableRects,
			draggableNodes,
			draggingNode: null,
			draggingNodeRect: null,
			droppableContainers,
			over: null,
			scrollableAncestors: [],
			scrollAdjustedTranslate: null
		});
		const overNode = droppableContainers.getNodeFor((_sensorContext$curren = sensorContext.current.over) == null ? void 0 : _sensorContext$curren.id);
		const dragOverlay = useDragOverlayMeasuring({ measure: measuringConfiguration.dragOverlay.measure });
		const draggingNode = (_dragOverlay$nodeRef$ = dragOverlay.nodeRef.current) != null ? _dragOverlay$nodeRef$ : activeNode;
		const draggingNodeRect = isInitialized ? (_dragOverlay$rect = dragOverlay.rect) != null ? _dragOverlay$rect : activeNodeRect : null;
		const usesDragOverlay = Boolean(dragOverlay.nodeRef.current && dragOverlay.rect);
		const nodeRectDelta = useRectDelta(usesDragOverlay ? null : activeNodeRect);
		const windowRect = useWindowRect(draggingNode ? getWindow(draggingNode) : null);
		const scrollableAncestors = useScrollableAncestors(isInitialized ? overNode != null ? overNode : activeNode : null);
		const scrollableAncestorRects = useRects(scrollableAncestors);
		const modifiedTranslate = applyModifiers(modifiers, {
			transform: {
				x: translate.x - nodeRectDelta.x,
				y: translate.y - nodeRectDelta.y,
				scaleX: 1,
				scaleY: 1
			},
			activatorEvent,
			active,
			activeNodeRect,
			containerNodeRect,
			draggingNodeRect,
			over: sensorContext.current.over,
			overlayNodeRect: dragOverlay.rect,
			scrollableAncestors,
			scrollableAncestorRects,
			windowRect
		});
		const pointerCoordinates = activationCoordinates ? add(activationCoordinates, translate) : null;
		const scrollOffsets = useScrollOffsets(scrollableAncestors);
		const scrollAdjustment = useScrollOffsetsDelta(scrollOffsets);
		const activeNodeScrollDelta = useScrollOffsetsDelta(scrollOffsets, [activeNodeRect]);
		const scrollAdjustedTranslate = add(modifiedTranslate, scrollAdjustment);
		const collisionRect = draggingNodeRect ? getAdjustedRect(draggingNodeRect, modifiedTranslate) : null;
		const collisions = active && collisionRect ? collisionDetection({
			active,
			collisionRect,
			droppableRects,
			droppableContainers: enabledDroppableContainers,
			pointerCoordinates
		}) : null;
		const overId = getFirstCollision(collisions, "id");
		const [over, setOver] = (0, react.useState)(null);
		const transform = adjustScale(usesDragOverlay ? modifiedTranslate : add(modifiedTranslate, activeNodeScrollDelta), (_over$rect = over == null ? void 0 : over.rect) != null ? _over$rect : null, activeNodeRect);
		const activeSensorRef = (0, react.useRef)(null);
		const instantiateSensor = (0, react.useCallback)((event, _ref2) => {
			let { sensor: Sensor, options } = _ref2;
			if (activeRef.current == null) return;
			const activeNode = draggableNodes.get(activeRef.current);
			if (!activeNode) return;
			const activatorEvent = event.nativeEvent;
			const sensorInstance = new Sensor({
				active: activeRef.current,
				activeNode,
				event: activatorEvent,
				options,
				context: sensorContext,
				onAbort(id) {
					if (!draggableNodes.get(id)) return;
					const { onDragAbort } = latestProps.current;
					const event = { id };
					onDragAbort?.(event);
					dispatchMonitorEvent({
						type: "onDragAbort",
						event
					});
				},
				onPending(id, constraint, initialCoordinates, offset) {
					if (!draggableNodes.get(id)) return;
					const { onDragPending } = latestProps.current;
					const event = {
						id,
						constraint,
						initialCoordinates,
						offset
					};
					onDragPending?.(event);
					dispatchMonitorEvent({
						type: "onDragPending",
						event
					});
				},
				onStart(initialCoordinates) {
					const id = activeRef.current;
					if (id == null) return;
					const draggableNode = draggableNodes.get(id);
					if (!draggableNode) return;
					const { onDragStart } = latestProps.current;
					const event = {
						activatorEvent,
						active: {
							id,
							data: draggableNode.data,
							rect: activeRects
						}
					};
					(0, react_dom.unstable_batchedUpdates)(() => {
						onDragStart?.(event);
						setStatus(Status.Initializing);
						dispatch({
							type: Action.DragStart,
							initialCoordinates,
							active: id
						});
						dispatchMonitorEvent({
							type: "onDragStart",
							event
						});
						setActiveSensor(activeSensorRef.current);
						setActivatorEvent(activatorEvent);
					});
				},
				onMove(coordinates) {
					dispatch({
						type: Action.DragMove,
						coordinates
					});
				},
				onEnd: createHandler(Action.DragEnd),
				onCancel: createHandler(Action.DragCancel)
			});
			activeSensorRef.current = sensorInstance;
			function createHandler(type) {
				return async function handler() {
					const { active, collisions, over, scrollAdjustedTranslate } = sensorContext.current;
					let event = null;
					if (active && scrollAdjustedTranslate) {
						const { cancelDrop } = latestProps.current;
						event = {
							activatorEvent,
							active,
							collisions,
							delta: scrollAdjustedTranslate,
							over
						};
						if (type === Action.DragEnd && typeof cancelDrop === "function") {
							if (await Promise.resolve(cancelDrop(event))) type = Action.DragCancel;
						}
					}
					activeRef.current = null;
					(0, react_dom.unstable_batchedUpdates)(() => {
						dispatch({ type });
						setStatus(Status.Uninitialized);
						setOver(null);
						setActiveSensor(null);
						setActivatorEvent(null);
						activeSensorRef.current = null;
						const eventName = type === Action.DragEnd ? "onDragEnd" : "onDragCancel";
						if (event) {
							(0, latestProps.current[eventName])?.(event);
							dispatchMonitorEvent({
								type: eventName,
								event
							});
						}
					});
				};
			}
		}, [draggableNodes]);
		const activators = useCombineActivators(sensors, (0, react.useCallback)((handler, sensor) => {
			return (event, active) => {
				const nativeEvent = event.nativeEvent;
				const activeDraggableNode = draggableNodes.get(active);
				if (activeRef.current !== null || !activeDraggableNode || nativeEvent.dndKit || nativeEvent.defaultPrevented) return;
				const activationContext = { active: activeDraggableNode };
				if (handler(event, sensor.options, activationContext) === true) {
					nativeEvent.dndKit = { capturedBy: sensor.sensor };
					activeRef.current = active;
					instantiateSensor(event, sensor);
				}
			};
		}, [draggableNodes, instantiateSensor]));
		useSensorSetup(sensors);
		useIsomorphicLayoutEffect(() => {
			if (activeNodeRect && status === Status.Initializing) setStatus(Status.Initialized);
		}, [activeNodeRect, status]);
		(0, react.useEffect)(() => {
			const { onDragMove } = latestProps.current;
			const { active, activatorEvent, collisions, over } = sensorContext.current;
			if (!active || !activatorEvent) return;
			const event = {
				active,
				activatorEvent,
				collisions,
				delta: {
					x: scrollAdjustedTranslate.x,
					y: scrollAdjustedTranslate.y
				},
				over
			};
			(0, react_dom.unstable_batchedUpdates)(() => {
				onDragMove?.(event);
				dispatchMonitorEvent({
					type: "onDragMove",
					event
				});
			});
		}, [scrollAdjustedTranslate.x, scrollAdjustedTranslate.y]);
		(0, react.useEffect)(() => {
			const { active, activatorEvent, collisions, droppableContainers, scrollAdjustedTranslate } = sensorContext.current;
			if (!active || activeRef.current == null || !activatorEvent || !scrollAdjustedTranslate) return;
			const { onDragOver } = latestProps.current;
			const overContainer = droppableContainers.get(overId);
			const over = overContainer && overContainer.rect.current ? {
				id: overContainer.id,
				rect: overContainer.rect.current,
				data: overContainer.data,
				disabled: overContainer.disabled
			} : null;
			const event = {
				active,
				activatorEvent,
				collisions,
				delta: {
					x: scrollAdjustedTranslate.x,
					y: scrollAdjustedTranslate.y
				},
				over
			};
			(0, react_dom.unstable_batchedUpdates)(() => {
				setOver(over);
				onDragOver?.(event);
				dispatchMonitorEvent({
					type: "onDragOver",
					event
				});
			});
		}, [overId]);
		useIsomorphicLayoutEffect(() => {
			sensorContext.current = {
				activatorEvent,
				active,
				activeNode,
				collisionRect,
				collisions,
				droppableRects,
				draggableNodes,
				draggingNode,
				draggingNodeRect,
				droppableContainers,
				over,
				scrollableAncestors,
				scrollAdjustedTranslate
			};
			activeRects.current = {
				initial: draggingNodeRect,
				translated: collisionRect
			};
		}, [
			active,
			activeNode,
			collisions,
			collisionRect,
			draggableNodes,
			draggingNode,
			draggingNodeRect,
			droppableRects,
			droppableContainers,
			over,
			scrollableAncestors,
			scrollAdjustedTranslate
		]);
		useAutoScroller({
			...autoScrollOptions,
			delta: translate,
			draggingRect: collisionRect,
			pointerCoordinates,
			scrollableAncestors,
			scrollableAncestorRects
		});
		const publicContext = (0, react.useMemo)(() => {
			return {
				active,
				activeNode,
				activeNodeRect,
				activatorEvent,
				collisions,
				containerNodeRect,
				dragOverlay,
				draggableNodes,
				droppableContainers,
				droppableRects,
				over,
				measureDroppableContainers,
				scrollableAncestors,
				scrollableAncestorRects,
				measuringConfiguration,
				measuringScheduled,
				windowRect
			};
		}, [
			active,
			activeNode,
			activeNodeRect,
			activatorEvent,
			collisions,
			containerNodeRect,
			dragOverlay,
			draggableNodes,
			droppableContainers,
			droppableRects,
			over,
			measureDroppableContainers,
			scrollableAncestors,
			scrollableAncestorRects,
			measuringConfiguration,
			measuringScheduled,
			windowRect
		]);
		const internalContext = (0, react.useMemo)(() => {
			return {
				activatorEvent,
				activators,
				active,
				activeNodeRect,
				ariaDescribedById: { draggable: draggableDescribedById },
				dispatch,
				draggableNodes,
				over,
				measureDroppableContainers
			};
		}, [
			activatorEvent,
			activators,
			active,
			activeNodeRect,
			dispatch,
			draggableDescribedById,
			draggableNodes,
			over,
			measureDroppableContainers
		]);
		return react.default.createElement(DndMonitorContext.Provider, { value: registerMonitorListener }, react.default.createElement(InternalContext.Provider, { value: internalContext }, react.default.createElement(PublicContext.Provider, { value: publicContext }, react.default.createElement(ActiveDraggableContext.Provider, { value: transform }, children)), react.default.createElement(RestoreFocus, { disabled: (accessibility == null ? void 0 : accessibility.restoreFocus) === false })), react.default.createElement(Accessibility, {
			...accessibility,
			hiddenTextDescribedById: draggableDescribedById
		}));
		function getAutoScrollerOptions() {
			const activeSensorDisablesAutoscroll = (activeSensor == null ? void 0 : activeSensor.autoScrollEnabled) === false;
			const autoScrollGloballyDisabled = typeof autoScroll === "object" ? autoScroll.enabled === false : autoScroll === false;
			const enabled = isInitialized && !activeSensorDisablesAutoscroll && !autoScrollGloballyDisabled;
			if (typeof autoScroll === "object") return {
				...autoScroll,
				enabled
			};
			return { enabled };
		}
	});
	const NullContext = /*#__PURE__*/ (0, react.createContext)(null);
	const defaultRole = "button";
	const ID_PREFIX = "Draggable";
	function useDraggable(_ref) {
		let { id, data, disabled = false, attributes } = _ref;
		const key = useUniqueId(ID_PREFIX);
		const { activators, activatorEvent, active, activeNodeRect, ariaDescribedById, draggableNodes, over } = (0, react.useContext)(InternalContext);
		const { role = defaultRole, roleDescription = "draggable", tabIndex = 0 } = attributes != null ? attributes : {};
		const isDragging = (active == null ? void 0 : active.id) === id;
		const transform = (0, react.useContext)(isDragging ? ActiveDraggableContext : NullContext);
		const [node, setNodeRef] = useNodeRef();
		const [activatorNode, setActivatorNodeRef] = useNodeRef();
		const listeners = useSyntheticListeners(activators, id);
		const dataRef = useLatestValue(data);
		useIsomorphicLayoutEffect(() => {
			draggableNodes.set(id, {
				id,
				key,
				node,
				activatorNode,
				data: dataRef
			});
			return () => {
				const node = draggableNodes.get(id);
				if (node && node.key === key) draggableNodes.delete(id);
			};
		}, [draggableNodes, id]);
		return {
			active,
			activatorEvent,
			activeNodeRect,
			attributes: (0, react.useMemo)(() => ({
				role,
				tabIndex,
				"aria-disabled": disabled,
				"aria-pressed": isDragging && role === defaultRole ? true : void 0,
				"aria-roledescription": roleDescription,
				"aria-describedby": ariaDescribedById.draggable
			}), [
				disabled,
				role,
				tabIndex,
				isDragging,
				roleDescription,
				ariaDescribedById.draggable
			]),
			isDragging,
			listeners: disabled ? void 0 : listeners,
			node,
			over,
			setNodeRef,
			setActivatorNodeRef,
			transform
		};
	}
	function useDndContext() {
		return (0, react.useContext)(PublicContext);
	}
	const ID_PREFIX$1 = "Droppable";
	const defaultResizeObserverConfig = { timeout: 25 };
	function useDroppable(_ref) {
		let { data, disabled = false, id, resizeObserverConfig } = _ref;
		const key = useUniqueId(ID_PREFIX$1);
		const { active, dispatch, over, measureDroppableContainers } = (0, react.useContext)(InternalContext);
		const previous = (0, react.useRef)({ disabled });
		const resizeObserverConnected = (0, react.useRef)(false);
		const rect = (0, react.useRef)(null);
		const callbackId = (0, react.useRef)(null);
		const { disabled: resizeObserverDisabled, updateMeasurementsFor, timeout: resizeObserverTimeout } = {
			...defaultResizeObserverConfig,
			...resizeObserverConfig
		};
		const ids = useLatestValue(updateMeasurementsFor != null ? updateMeasurementsFor : id);
		const resizeObserver = useResizeObserver({
			callback: (0, react.useCallback)(() => {
				if (!resizeObserverConnected.current) {
					resizeObserverConnected.current = true;
					return;
				}
				if (callbackId.current != null) clearTimeout(callbackId.current);
				callbackId.current = setTimeout(() => {
					measureDroppableContainers(Array.isArray(ids.current) ? ids.current : [ids.current]);
					callbackId.current = null;
				}, resizeObserverTimeout);
			}, [resizeObserverTimeout]),
			disabled: resizeObserverDisabled || !active
		});
		const handleNodeChange = (0, react.useCallback)((newElement, previousElement) => {
			if (!resizeObserver) return;
			if (previousElement) {
				resizeObserver.unobserve(previousElement);
				resizeObserverConnected.current = false;
			}
			if (newElement) resizeObserver.observe(newElement);
		}, [resizeObserver]);
		const [nodeRef, setNodeRef] = useNodeRef(handleNodeChange);
		const dataRef = useLatestValue(data);
		(0, react.useEffect)(() => {
			if (!resizeObserver || !nodeRef.current) return;
			resizeObserver.disconnect();
			resizeObserverConnected.current = false;
			resizeObserver.observe(nodeRef.current);
		}, [nodeRef, resizeObserver]);
		(0, react.useEffect)(() => {
			dispatch({
				type: Action.RegisterDroppable,
				element: {
					id,
					key,
					disabled,
					node: nodeRef,
					rect,
					data: dataRef
				}
			});
			return () => dispatch({
				type: Action.UnregisterDroppable,
				key,
				id
			});
		}, [id]);
		(0, react.useEffect)(() => {
			if (disabled !== previous.current.disabled) {
				dispatch({
					type: Action.SetDroppableDisabled,
					id,
					key,
					disabled
				});
				previous.current.disabled = disabled;
			}
		}, [
			id,
			key,
			disabled,
			dispatch
		]);
		return {
			active,
			rect,
			isOver: (over == null ? void 0 : over.id) === id,
			node: nodeRef,
			over,
			setNodeRef
		};
	}
	function AnimationManager(_ref) {
		let { animation, children } = _ref;
		const [clonedChildren, setClonedChildren] = (0, react.useState)(null);
		const [element, setElement] = (0, react.useState)(null);
		const previousChildren = usePrevious(children);
		if (!children && !clonedChildren && previousChildren) setClonedChildren(previousChildren);
		useIsomorphicLayoutEffect(() => {
			if (!element) return;
			const key = clonedChildren == null ? void 0 : clonedChildren.key;
			const id = clonedChildren == null ? void 0 : clonedChildren.props.id;
			if (key == null || id == null) {
				setClonedChildren(null);
				return;
			}
			Promise.resolve(animation(id, element)).then(() => {
				setClonedChildren(null);
			});
		}, [
			animation,
			clonedChildren,
			element
		]);
		return react.default.createElement(react.default.Fragment, null, children, clonedChildren ? (0, react.cloneElement)(clonedChildren, { ref: setElement }) : null);
	}
	const defaultTransform = {
		x: 0,
		y: 0,
		scaleX: 1,
		scaleY: 1
	};
	function NullifiedContextProvider(_ref) {
		let { children } = _ref;
		return react.default.createElement(InternalContext.Provider, { value: defaultInternalContext }, react.default.createElement(ActiveDraggableContext.Provider, { value: defaultTransform }, children));
	}
	const baseStyles = {
		position: "fixed",
		touchAction: "none"
	};
	const defaultTransition = (activatorEvent) => {
		return isKeyboardEvent(activatorEvent) ? "transform 250ms ease" : void 0;
	};
	const PositionedOverlay = /*#__PURE__*/ (0, react.forwardRef)((_ref, ref) => {
		let { as, activatorEvent, adjustScale, children, className, rect, style, transform, transition = defaultTransition } = _ref;
		if (!rect) return null;
		const scaleAdjustedTransform = adjustScale ? transform : {
			...transform,
			scaleX: 1,
			scaleY: 1
		};
		const styles = {
			...baseStyles,
			width: rect.width,
			height: rect.height,
			top: rect.top,
			left: rect.left,
			transform: CSS$1.Transform.toString(scaleAdjustedTransform),
			transformOrigin: adjustScale && activatorEvent ? getRelativeTransformOrigin(activatorEvent, rect) : void 0,
			transition: typeof transition === "function" ? transition(activatorEvent) : transition,
			...style
		};
		return react.default.createElement(as, {
			className,
			style: styles,
			ref
		}, children);
	});
	const defaultDropAnimationSideEffects = (options) => (_ref) => {
		let { active, dragOverlay } = _ref;
		const originalStyles = {};
		const { styles, className } = options;
		if (styles != null && styles.active) for (const [key, value] of Object.entries(styles.active)) {
			if (value === void 0) continue;
			originalStyles[key] = active.node.style.getPropertyValue(key);
			active.node.style.setProperty(key, value);
		}
		if (styles != null && styles.dragOverlay) for (const [key, value] of Object.entries(styles.dragOverlay)) {
			if (value === void 0) continue;
			dragOverlay.node.style.setProperty(key, value);
		}
		if (className != null && className.active) active.node.classList.add(className.active);
		if (className != null && className.dragOverlay) dragOverlay.node.classList.add(className.dragOverlay);
		return function cleanup() {
			for (const [key, value] of Object.entries(originalStyles)) active.node.style.setProperty(key, value);
			if (className != null && className.active) active.node.classList.remove(className.active);
		};
	};
	const defaultKeyframeResolver = (_ref2) => {
		let { transform: { initial, final } } = _ref2;
		return [{ transform: CSS$1.Transform.toString(initial) }, { transform: CSS$1.Transform.toString(final) }];
	};
	const defaultDropAnimationConfiguration = {
		duration: 250,
		easing: "ease",
		keyframes: defaultKeyframeResolver,
		sideEffects: /*#__PURE__*/ defaultDropAnimationSideEffects({ styles: { active: { opacity: "0" } } })
	};
	function useDropAnimation(_ref3) {
		let { config, draggableNodes, droppableContainers, measuringConfiguration } = _ref3;
		return useEvent((id, node) => {
			if (config === null) return;
			const activeDraggable = draggableNodes.get(id);
			if (!activeDraggable) return;
			const activeNode = activeDraggable.node.current;
			if (!activeNode) return;
			const measurableNode = getMeasurableNode(node);
			if (!measurableNode) return;
			const { transform } = getWindow(node).getComputedStyle(node);
			const parsedTransform = parseTransform(transform);
			if (!parsedTransform) return;
			const animation = typeof config === "function" ? config : createDefaultDropAnimation(config);
			scrollIntoViewIfNeeded(activeNode, measuringConfiguration.draggable.measure);
			return animation({
				active: {
					id,
					data: activeDraggable.data,
					node: activeNode,
					rect: measuringConfiguration.draggable.measure(activeNode)
				},
				draggableNodes,
				dragOverlay: {
					node,
					rect: measuringConfiguration.dragOverlay.measure(measurableNode)
				},
				droppableContainers,
				measuringConfiguration,
				transform: parsedTransform
			});
		});
	}
	function createDefaultDropAnimation(options) {
		const { duration, easing, sideEffects, keyframes } = {
			...defaultDropAnimationConfiguration,
			...options
		};
		return (_ref4) => {
			let { active, dragOverlay, transform, ...rest } = _ref4;
			if (!duration) return;
			const delta = {
				x: dragOverlay.rect.left - active.rect.left,
				y: dragOverlay.rect.top - active.rect.top
			};
			const scale = {
				scaleX: transform.scaleX !== 1 ? active.rect.width * transform.scaleX / dragOverlay.rect.width : 1,
				scaleY: transform.scaleY !== 1 ? active.rect.height * transform.scaleY / dragOverlay.rect.height : 1
			};
			const finalTransform = {
				x: transform.x - delta.x,
				y: transform.y - delta.y,
				...scale
			};
			const animationKeyframes = keyframes({
				...rest,
				active,
				dragOverlay,
				transform: {
					initial: transform,
					final: finalTransform
				}
			});
			const [firstKeyframe] = animationKeyframes;
			const lastKeyframe = animationKeyframes[animationKeyframes.length - 1];
			if (JSON.stringify(firstKeyframe) === JSON.stringify(lastKeyframe)) return;
			const cleanup = sideEffects == null ? void 0 : sideEffects({
				active,
				dragOverlay,
				...rest
			});
			const animation = dragOverlay.node.animate(animationKeyframes, {
				duration,
				easing,
				fill: "forwards"
			});
			return new Promise((resolve) => {
				animation.onfinish = () => {
					cleanup?.();
					resolve();
				};
			});
		};
	}
	let key = 0;
	function useKey(id) {
		return (0, react.useMemo)(() => {
			if (id == null) return;
			key++;
			return key;
		}, [id]);
	}
	const DragOverlay = /*#__PURE__*/ react.default.memo((_ref) => {
		let { adjustScale = false, children, dropAnimation: dropAnimationConfig, style, transition, modifiers, wrapperElement = "div", className, zIndex = 999 } = _ref;
		const { activatorEvent, active, activeNodeRect, containerNodeRect, draggableNodes, droppableContainers, dragOverlay, over, measuringConfiguration, scrollableAncestors, scrollableAncestorRects, windowRect } = useDndContext();
		const transform = (0, react.useContext)(ActiveDraggableContext);
		const key = useKey(active == null ? void 0 : active.id);
		const modifiedTransform = applyModifiers(modifiers, {
			activatorEvent,
			active,
			activeNodeRect,
			containerNodeRect,
			draggingNodeRect: dragOverlay.rect,
			over,
			overlayNodeRect: dragOverlay.rect,
			scrollableAncestors,
			scrollableAncestorRects,
			transform,
			windowRect
		});
		const initialRect = useInitialValue(activeNodeRect);
		const dropAnimation = useDropAnimation({
			config: dropAnimationConfig,
			draggableNodes,
			droppableContainers,
			measuringConfiguration
		});
		const ref = initialRect ? dragOverlay.setRef : void 0;
		return react.default.createElement(NullifiedContextProvider, null, react.default.createElement(AnimationManager, { animation: dropAnimation }, active && key ? react.default.createElement(PositionedOverlay, {
			key,
			id: active.id,
			ref,
			as: wrapperElement,
			activatorEvent,
			adjustScale,
			className,
			transition,
			rect: initialRect,
			style: {
				zIndex,
				...style
			},
			transform: modifiedTransform
		}, children) : null));
	});

// src/swimlanes.ts
	const SWIMLANES = [
		"none",
		"module",
		"priority",
		"label"
	];
	function swimlanesOf(by, modules, labels) {
		switch (by) {
			case "none": return [];
			case "priority": return PRIORITIES.map((priority) => ({
				key: priority,
				has: (task) => task.priority === priority,
				starts: { priority },
				take: () => ({ priority })
			}));
			case "module": {
				const known = new Set(modules.map(({ id }) => id));
				return [...modules.map(({ id }) => ({
					key: id,
					has: (task) => task.module === id,
					starts: { module: id },
					take: () => ({ module: id })
				})), {
					key: "",
					has: ({ module }) => !module || !known.has(module),
					starts: {},
					take: () => ({ module: void 0 })
				}];
			}
			case "label": {
				const known = new Set(labels.map(({ id }) => id));
				return [...labels.map(({ id }) => ({
					key: id,
					has: (task) => task.labels.includes(id),
					starts: { labels: [id] },
					take: (task, from) => ({ labels: [...task.labels.filter((one) => one !== from.key && one !== id), id] })
				})), {
					key: "",
					has: (task) => !task.labels.some((id) => known.has(id)),
					starts: {},
					take: () => ({ labels: [] })
				}];
			}
		}
	}

// src/ui/drag.ts
	function useUnderPointer(board, drag, find, same = Object.is) {
		const [found, setFound] = react$1.useState(null);
		react$1.useEffect(() => {
			const root = board.current;
			if (!drag || !root) return;
			let pointer;
			const look = () => {
				if (!pointer) return;
				const next = find(root, pointer, drag);
				setFound((was) => same(was, next) ? was : next);
			};
			const move = ({ clientX, clientY }) => {
				pointer = {
					x: clientX,
					y: clientY
				};
				look();
			};
			const stay = (event) => {
				if (event.key === "Escape") event.preventDefault();
			};
			window.addEventListener("keydown", stay, true);
			window.addEventListener("pointermove", move, true);
			root.addEventListener("scroll", look, true);
			return () => {
				window.removeEventListener("keydown", stay, true);
				window.removeEventListener("pointermove", move, true);
				root.removeEventListener("scroll", look, true);
				setFound(null);
			};
		}, [
			board,
			drag,
			find,
			same
		]);
		return found;
	}

// src/ui/laneOrder.ts
	const boxOf = (board, { id }) => board.querySelector(`[data-lane-id="${CSS.escape(id)}"]`)?.getBoundingClientRect();
	function slotOf(board, { x }, { grip, lane, width }) {
		const own = boxOf(board, lane);
		if (!own) return null;
		const left = x - grip;
		return [...board.querySelectorAll("[data-lane-id]")].filter((other) => {
			if (other.dataset.laneId === lane.id) return false;
			const box = other.getBoundingClientRect();
			const middle = box.left + box.width / 2;
			return box.left < own.left ? left >= middle : left + width > middle;
		}).length;
	}
	function useLaneGrip(lane) {
		const { board } = usePage();
		const movable = board.can("changeLanes");
		const { listeners, setNodeRef } = useDraggable({
			id: `lane ${lane.id}`,
			data: { lane },
			disabled: !movable
		});
		return {
			listeners,
			movable,
			ref: setNodeRef
		};
	}
	function useLaneOrder(board, shown) {
		const { state, ui } = usePage();
		const { moveLane } = useChanges();
		const [lifted, setLifted] = react$1.useState(null);
		const [landed, setLanded] = react$1.useState();
		const slot = useUnderPointer(board, lifted, slotOf);
		const was = shown.map(({ id }) => id).join();
		if (landed && landed.was !== was) setLanded(void 0);
		const resting = landed?.was === was ? landed.ids : shown.map(({ id }) => id);
		const ids = lifted && slot !== null ? resting.filter((id) => id !== lifted.lane.id).toSpliced(slot, 0, lifted.lane.id) : resting;
		const lift = (lane, event) => {
			const root = board.current;
			const box = root && boxOf(root, lane);
			if (!box) return;
			const { clientX } = "touches" in event ? event.touches[0] : event;
			const rows = root.querySelector(".cht-swimlanes")?.getBoundingClientRect();
			const bottom = rows ? Math.min(rows.bottom, root.getBoundingClientRect().top + root.clientHeight) : box.bottom;
			setLifted({
				lane,
				width: box.width,
				height: bottom - box.top,
				grip: clientX - box.left
			});
		};
		const land = async () => {
			setLifted(null);
			if (!lifted || ids.join() === resting.join()) return;
			const { id, name } = lifted.lane;
			const { lanes } = state.lanes;
			const others = lanes.filter((lane) => lane.id !== id);
			const at = ids.indexOf(id);
			const before = ids[at + 1] ?? others[others.findIndex((lane) => lane.id === ids[at - 1]) + 1]?.id;
			const wasBefore = lanes[lanes.findIndex((lane) => lane.id === id) + 1]?.id;
			setLanded({
				was,
				ids
			});
			if (!await moveLane(id, before)) return setLanded(void 0);
			ui.toast({
				message: `“${name}” moved for everyone.`,
				duration: UNDO_MS,
				action: {
					label: "Undo",
					onClick: () => void moveLane(id, wasBefore)
				}
			});
		};
		return {
			lifted,
			lift,
			land,
			putBack: () => setLifted(null),
			place: ({ id }) => ({
				style: { order: ids.indexOf(id) },
				"data-lifted": lifted?.lane.id === id || void 0
			})
		};
	}

// src/ui/Lanes.tsx
	const LaneName = ({ count, lane }) => /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(LaneMark, {
		size: 18,
		type: lane.type
	}), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, lane.name), /* @__PURE__ */ react$1.createElement("span", { className: "cht-count" }, count));
	function LaneHead({ count, lane, onAdd, onDialog, onFold }) {
		const { listeners, movable, ref } = useLaneGrip(lane);
		const name = /* @__PURE__ */ react$1.createElement(LaneName, {
			count,
			lane
		});
		return /* @__PURE__ */ react$1.createElement("header", {
			className: "cht-lane-head",
			ref
		}, /* @__PURE__ */ react$1.createElement("h3", {
			...listeners,
			"data-movable": onFold && movable || void 0
		}, onFold ? /* @__PURE__ */ react$1.createElement(Hint, { text: "Collapse lane" }, /* @__PURE__ */ react$1.createElement("button", {
			"aria-expanded": true,
			className: "cht-lane-name",
			"data-fold": lane.id,
			onClick: onFold,
			type: "button"
		}, name)) : /* @__PURE__ */ react$1.createElement("span", { className: "cht-lane-name" }, name)), onAdd ? /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": `New task in ${lane.name}`,
			className: "cht-small-tool",
			onClick: onAdd,
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "plus",
			size: 14
		})) : null, movable ? /* @__PURE__ */ react$1.createElement(Menu, {
			className: "cht-small-tool",
			label: `${lane.name} lane`,
			trigger: /* @__PURE__ */ react$1.createElement(Icon, {
				name: "dots",
				size: 14
			})
		}, /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "pencil",
			onSelect: () => onDialog({
				kind: "edit",
				lane
			})
		}, "Edit lane"), /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "plus",
			onSelect: () => onDialog({ kind: "add" })
		}, "Add lane"), /* @__PURE__ */ react$1.createElement(MenuLine, null), /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "trash",
			onSelect: () => onDialog({
				kind: "delete",
				lane
			}),
			tone: "danger"
		}, "Delete lane")) : null);
	}
	function LaneStrip({ children, lane, onOpen, ...rest }) {
		return /* @__PURE__ */ react$1.createElement(Hint, { text: `Expand lane: ${lane.name}` }, /* @__PURE__ */ react$1.createElement("button", {
			...rest,
			"aria-expanded": false,
			"aria-label": `Expand lane: ${lane.name}`,
			className: "cht-strip",
			"data-lane": lane.type,
			onClick: onOpen,
			type: "button"
		}, children));
	}
	function LaneStripHead(props) {
		const { lane } = props;
		const { listeners, ref } = useLaneGrip(lane);
		return /* @__PURE__ */ react$1.createElement(LaneStrip, {
			...listeners,
			...props,
			"data-fold": lane.id,
			"data-lane-id": lane.id,
			ref
		});
	}
	function EditLane({ lane, onClose }) {
		const { board, ui } = usePage();
		const { attempt } = useChanges();
		const [name, setName] = react$1.useState(lane?.name ?? "");
		const [type, setType] = react$1.useState(lane?.type ?? "doing");
		const [saving, setSaving] = react$1.useState(false);
		const save = async () => {
			setSaving(true);
			const saved = await attempt(async () => {
				if (!lane) return board.editLanes({ add: {
					id: crypto.randomUUID(),
					name: name.trim(),
					type
				} });
				if (name.trim() !== lane.name) await board.editLanes({
					rename: lane.id,
					name
				});
				if (type !== lane.type) await board.editLanes({
					retype: lane.id,
					type
				});
			});
			setSaving(false);
			if (saved) onClose();
		};
		return /* @__PURE__ */ react$1.createElement(ui.Dialog, {
			actions: /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(ui.Button, {
				onClick: onClose,
				variant: "subtle"
			}, "Cancel"), /* @__PURE__ */ react$1.createElement(ui.Button, {
				disabled: !name.trim(),
				loading: saving,
				onClick: () => void save(),
				variant: "prominent"
			}, lane ? "Save" : "Add lane")),
			dismissOnOutsideClick: false,
			onOpenChange: (open) => open || onClose(),
			open: true,
			size: "compact",
			title: lane ? "Edit lane" : "Add lane"
		}, /* @__PURE__ */ react$1.createElement("form", {
			className: "cht cht-form",
			onSubmit: (event) => {
				event.preventDefault();
				if (name.trim() && !saving) save();
			}
		}, /* @__PURE__ */ react$1.createElement(ui.Input, {
			"aria-label": "Name",
			maxLength: 80,
			onValueChange: setName,
			placeholder: "Name",
			value: name
		}), /* @__PURE__ */ react$1.createElement(MenuTitle, null, "Type"), /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-types",
			role: "radiogroup"
		}, LANE_TYPES.map((each) => /* @__PURE__ */ react$1.createElement("label", { key: each }, /* @__PURE__ */ react$1.createElement("input", {
			checked: each === type,
			name: "cht-lane-type",
			onChange: () => setType(each),
			type: "radio"
		}), /* @__PURE__ */ react$1.createElement(LaneMark, { type: each }), LANE_TYPE_NAME[each]))), /* @__PURE__ */ react$1.createElement("p", { className: "cht-hint" }, "The type sets the lane's icon and whether its tasks count as finished.")));
	}
	function DeleteLane({ lane, onClose }) {
		const { board, state, ui } = usePage();
		const { attempt } = useChanges();
		const others = state.lanes.lanes.filter(({ id }) => id !== lane.id);
		const [to, setTo] = react$1.useState((others.find(({ type }) => type === lane.type) ?? others[0])?.id ?? "");
		const [pending, setPending] = react$1.useState(false);
		const remove = async () => {
			setPending(true);
			const done = await attempt(() => board.editLanes({
				remove: lane.id,
				tasksTo: to
			}));
			setPending(false);
			if (done) onClose();
		};
		return /* @__PURE__ */ react$1.createElement(ui.AlertDialog, {
			actions: /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(ui.Button, {
				disabled: pending,
				onClick: onClose,
				variant: "subtle"
			}, "Cancel"), /* @__PURE__ */ react$1.createElement(ui.Button, {
				loading: pending,
				onClick: () => void remove(),
				variant: "destructive"
			}, "Delete")),
			description: "Its tasks move to another lane.",
			onOpenChange: (open) => open || onClose(),
			open: true,
			pending,
			title: `Delete ${lane.name}?`
		}, /* @__PURE__ */ react$1.createElement(ui.Select, {
			label: "Move its tasks to",
			onValueChange: setTo,
			options: others.map(({ id, name }) => ({
				value: id,
				label: name
			})),
			value: to,
			variant: "field"
		}));
	}
	function LaneDialogs({ dialog, onClose }) {
		if (!dialog) return null;
		if (dialog.kind === "add") return /* @__PURE__ */ react$1.createElement(EditLane, { onClose });
		return dialog.kind === "edit" ? /* @__PURE__ */ react$1.createElement(EditLane, {
			lane: dialog.lane,
			onClose
		}) : /* @__PURE__ */ react$1.createElement(DeleteLane, {
			lane: dialog.lane,
			onClose
		});
	}

// src/ui/view.ts
	const PANES = ["main", "side"];
	const CARD_FIELDS = [
		"number",
		"priority",
		"assignees",
		"start",
		"reviews",
		"due",
		"checklist",
		"labels",
		"module",
		"files"
	];
	const DONE_DAYS = {
		week: 7,
		month: 30,
		all: void 0
	};
	const DONE_NAME = {
		week: "Last 7 days",
		month: "Last 30 days",
		all: "All tasks"
	};
	const DENSITIES = ["comfortable", "compact"];
	const foldOf = (channel, { id }) => `${channel}/${id}`;
	const KEY$1 = `${PLUGIN_ID}.display`;
	const listeners$1 = /* @__PURE__ */ new Set();
	const views = /* @__PURE__ */ new Map();
	const FRESH = {
		filters: NO_FILTERS,
		search: void 0
	};
	const DEFAULTS = {
		layout: "kanban",
		overview: false,
		hiddenLanes: [],
		foldedLanes: [],
		hiddenFields: [],
		swimlanes: "none",
		density: "comfortable",
		doneWindow: "month",
		filters: false,
		pane: "main"
	};
	function stored$1() {
		try {
			const kept = JSON.parse(localStorage.getItem(KEY$1) ?? "{}");
			const one = (key, values) => values.includes(kept[key]) ? kept[key] : DEFAULTS[key];
			const some = (key, values) => values.filter((value) => kept[key]?.includes?.(value));
			return {
				layout: one("layout", ["kanban", "list"]),
				overview: one("overview", [true, false]),
				hiddenLanes: some("hiddenLanes", LANE_TYPES),
				foldedLanes: Array.isArray(kept.foldedLanes) ? kept.foldedLanes.filter((lane) => typeof lane === "string") : DEFAULTS.foldedLanes,
				hiddenFields: some("hiddenFields", CARD_FIELDS),
				swimlanes: one("swimlanes", SWIMLANES),
				density: one("density", DENSITIES),
				doneWindow: one("doneWindow", Object.keys(DONE_DAYS)),
				filters: one("filters", [true, false]),
				pane: one("pane", PANES)
			};
		} catch {
			return DEFAULTS;
		}
	}
	let display;
	const changed = () => {
		for (const listener of [...listeners$1]) listener();
	};
	const subscribe$1 = (listener) => {
		listeners$1.add(listener);
		return () => void listeners$1.delete(listener);
	};
	const displayNow = () => {
		display ??= stored$1();
		return display;
	};
	function setDisplay(change) {
		display = {
			...displayNow(),
			...change
		};
		try {
			localStorage.setItem(KEY$1, JSON.stringify(display));
		} catch {}
		changed();
	}
	const useDisplay = () => [react$1.useSyncExternalStore(subscribe$1, displayNow), setDisplay];
	function useView(channel) {
		const now = react$1.useSyncExternalStore(subscribe$1, () => views.get(channel) ?? FRESH);
		const set = (change) => {
			views.set(channel, {
				...views.get(channel) ?? FRESH,
				...change
			});
			changed();
		};
		return [now, set];
	}

// src/ui/Board.tsx
	const presses = (toggle, rename) => ({
		onClick: toggle,
		onDoubleClick: rename,
		onKeyDown: (event) => {
			if (event.key !== "Enter" && event.key !== " ") return;
			if (event.target !== event.currentTarget) return;
			event.preventDefault();
			toggle();
		},
		role: "button",
		tabIndex: 0
	});
	function Title({ children, onRenamed, task }) {
		const { state } = usePage();
		const { edit } = useChanges();
		const { type } = laneFor(state.lanes, task);
		if (!onRenamed) return /* @__PURE__ */ react$1.createElement("span", {
			className: "cht-title",
			"data-done": type === "done" || type === "canceled" || void 0
		}, task.title, children);
		const save = (text) => {
			const title = text.trim();
			if (title && title !== task.title) edit(task, { title });
			onRenamed();
		};
		return /* @__PURE__ */ react$1.createElement("textarea", {
			"aria-label": "Task title",
			autoFocus: true,
			className: "cht-input cht-rename",
			defaultValue: task.title,
			onBlur: (event) => save(event.currentTarget.value),
			onClick: (event) => event.stopPropagation(),
			onDoubleClick: (event) => event.stopPropagation(),
			onFocus: (event) => event.currentTarget.select(),
			onKeyDown: (event) => {
				const field = event.currentTarget;
				onEscape(() => {
					field.value = task.title;
					onRenamed();
				})(event);
				if (!isEnter(event)) return;
				event.preventDefault();
				save(field.value);
			},
			rows: 2
		});
	}
	const TaskId = ({ hidden = [], task }) => /* @__PURE__ */ react$1.createElement("span", { className: "cht-id" }, /* @__PURE__ */ react$1.createElement(KindTile, { kind: task.kind }), task.number && !hidden.includes("number") ? `#${task.number}` : null, hidden.includes("priority") ? null : /* @__PURE__ */ react$1.createElement(PriorityMark, {
		priority: task.priority,
		size: 12
	}), /* @__PURE__ */ react$1.createElement(RepeatMark, { task }));
	function CardBody({ onRenamed, task }) {
		const [{ hiddenFields }] = useDisplay();
		const shows = (field) => !hiddenFields.includes(field);
		return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement("span", { className: "cht-top" }, /* @__PURE__ */ react$1.createElement(TaskId, {
			hidden: hiddenFields,
			task
		}), /* @__PURE__ */ react$1.createElement("span", { className: "cht-corner" }, shows("assignees") ? /* @__PURE__ */ react$1.createElement(Faces, { pubkeys: task.assignees }) : null, shows("start") ? /* @__PURE__ */ react$1.createElement(StartClock, { task }) : null, /* @__PURE__ */ react$1.createElement(SubtaskSign, { task }))), /* @__PURE__ */ react$1.createElement(Title, {
			...onRenamed ? { onRenamed } : {},
			task
		}), /* @__PURE__ */ react$1.createElement(Waits, { task }, (title, reason) => /* @__PURE__ */ react$1.createElement("span", { className: "cht-waits" }, /* @__PURE__ */ react$1.createElement("strong", null, title), /* @__PURE__ */ react$1.createElement("span", null, reason))), /* @__PURE__ */ react$1.createElement(Chips, {
			clock: true,
			hidden: hiddenFields,
			task
		}));
	}
	function Older({ count }) {
		const [{ doneWindow }] = useDisplay();
		return count ? /* @__PURE__ */ react$1.createElement("p", { className: "cht-older" }, count, " older hidden · ", DONE_NAME[doneWindow].toLowerCase(), " shown") : null;
	}
	function Card$1({ cell, hidden, movable, onRename, related, renaming, selected, task }) {
		const { openTask } = usePage();
		const waitsForMe = useWaitsForMe();
		const { all: parts } = useProgress(task);
		const { isDragging, listeners, setNodeRef } = useDraggable({
			id: `${cell} ${task.id}`,
			data: {
				cell,
				task
			},
			disabled: !movable || renaming
		});
		return /* @__PURE__ */ react$1.createElement("div", {
			...listeners,
			...presses(() => openTask(selected ? void 0 : task.id), movable ? () => onRename(task.id) : void 0),
			className: "cht-card",
			"data-dragged": isDragging || void 0,
			"data-hidden": isDragging && hidden || void 0,
			"data-related": related || void 0,
			"data-selected": selected || void 0,
			"data-stacked": parts > 0 || void 0,
			"data-task": task.id,
			"data-waiting": waitsForMe(task) || void 0,
			ref: setNodeRef
		}, /* @__PURE__ */ react$1.createElement(CardBody, {
			...renaming ? { onRenamed: () => onRename(void 0) } : {},
			task
		}));
	}
	function AddTask({ lane, onClose, starts }) {
		const { board, channel, today, ui, viewer } = usePage();
		const { attempt, tell } = useChanges();
		const [{ filters, search }, setView] = useView(channel);
		const [title, setTitle] = react$1.useState("");
		const add = async () => {
			if (!title.trim()) return onClose();
			setTitle("");
			const finished = !isUnfinished(lane);
			const { due, labels = [], ...shown } = startsUnder(filters, viewer, today);
			if (!await attempt(async () => {
				const task = await board.addTask({
					...shown,
					due: finished ? void 0 : due,
					...starts,
					labels: [.../* @__PURE__ */ new Set([...labels, ...starts?.labels ?? []])],
					title,
					lane: lane.id
				});
				tell(task, task.assignees);
				const found = (words) => matches(task, filters, words, {
					finished,
					today
				});
				if (!found(search ?? "")) ui.toast({
					message: `#${task.number} was added, but ${found("") ? "it doesn't match your search" : "your filters hide it"}.`,
					action: {
						label: "Show all",
						onClick: () => setView({
							filters: NO_FILTERS,
							search: void 0
						})
					}
				});
			})) setTitle((typed) => typed || title);
		};
		return /* @__PURE__ */ react$1.createElement("input", {
			"aria-label": `New task in ${lane.name}`,
			autoFocus: true,
			className: "cht-input",
			onBlur: () => {
				if (title.trim()) add();
				onClose();
			},
			onChange: (event) => setTitle(event.target.value),
			onKeyDown: (event) => {
				if (isEnter(event)) add();
				onEscape(() => {
					setTitle("");
					onClose();
				})(event);
			},
			placeholder: "Title, then Enter",
			value: title
		});
	}
	const cellsOf = (columns, swimlane) => columns.map((column) => ({
		id: `${column.lane.id}/${swimlane?.key ?? ""}`,
		column,
		...swimlane ? { swimlane } : {},
		shown: swimlane ? column.shown.filter(swimlane.has) : column.shown
	}));
	function dropOf(root, { x, y }) {
		const edge = root.getBoundingClientRect();
		if (x < edge.left || x > edge.right || y < edge.top || y > edge.bottom) return null;
		const [nearest] = [...root.querySelectorAll("[data-cell]")].map((cell) => {
			const box = cell.getBoundingClientRect();
			return {
				cell,
				away: Math.max(box.left - x, 0, x - box.right) + Math.max(box.top - y, 0, y - box.bottom)
			};
		}).sort((a, b) => a.away - b.away);
		const id = nearest?.cell.dataset.cell;
		if (!nearest || !id) return null;
		const cards = [...nearest.cell.querySelectorAll("[data-task]:not([data-dragged])")];
		const slot = cards.findIndex((card) => {
			const box = card.getBoundingClientRect();
			return y < box.top + box.height / 2;
		});
		return {
			cell: id,
			slot: slot < 0 ? cards.length : slot
		};
	}
	const sameDrop = (one, other) => one?.cell === other?.cell && one?.slot === other?.slot;
	function DraggedLane({ column: { lane, shown }, density, folded, height, width }) {
		if (folded) return /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-strip cht-lifted",
			style: {
				height,
				width
			},
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(StripName, {
			count: shown.length,
			lane
		}));
		return /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-lane cht-lifted",
			"data-density": density,
			style: {
				height,
				width
			}
		}, /* @__PURE__ */ react$1.createElement("div", { className: "cht-lane-head" }, /* @__PURE__ */ react$1.createElement("h3", null, /* @__PURE__ */ react$1.createElement("span", { className: "cht-lane-name" }, /* @__PURE__ */ react$1.createElement(LaneName, {
			count: shown.length,
			lane
		})))), /* @__PURE__ */ react$1.createElement("div", { className: "cht-cards" }, shown.map((task) => /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-card",
			key: task.id
		}, /* @__PURE__ */ react$1.createElement(CardBody, { task })))));
	}
	const StripName = ({ count, lane }) => /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(LaneMark, {
		size: 18,
		type: lane.type
	}), /* @__PURE__ */ react$1.createElement("span", { className: "cht-count" }, count), /* @__PURE__ */ react$1.createElement("b", null, lane.name));
	function Kanban({ columns, narrowed, onDialog, onRename, related, renaming, selected }) {
		const { board, channel, state } = usePage();
		const { edit } = useChanges();
		const [{ density, foldedLanes, swimlanes: by }, setDisplay] = useDisplay();
		const [adding, setAdding] = react$1.useState();
		const [foldedRows, setFoldedRows] = react$1.useState([]);
		const [drag, setDrag] = react$1.useState(null);
		const root = react$1.useRef(null);
		const drop = useUnderPointer(root, drag, dropOf, sameDrop);
		const { land: landLane, lift, lifted, place, putBack } = useLaneOrder(root, columns.map(({ lane }) => lane));
		const liftedColumn = columns.find(({ lane }) => lane.id === lifted?.lane.id);
		react$1.useLayoutEffect(() => {
			const board = root.current;
			const work = board?.parentElement;
			if (!board || !work) return;
			const measure = () => work.style.setProperty("--cht-scrollbar", `${board.offsetHeight - board.clientHeight}px`);
			measure();
			const resized = new ResizeObserver(measure);
			resized.observe(board);
			return () => {
				resized.disconnect();
				work.style.removeProperty("--cht-scrollbar");
			};
		}, []);
		const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 4 } }), useSensor(TouchSensor, { activationConstraint: {
			delay: 250,
			tolerance: 6
		} }));
		const mayAdd = board.can("addTasks");
		const mayMove = board.can("editTasks");
		const modules = state.modules.filter(({ archived, id }) => !archived || columns.some(({ shown }) => shown.some(({ module }) => module === id)));
		const rows = swimlanesOf(by, modules, state.labels).map((swimlane) => ({
			swimlane,
			cells: cellsOf(columns, swimlane)
		}));
		const cells = rows.length ? rows.flatMap((row) => row.cells) : cellsOf(columns);
		const land = () => {
			setDrag(null);
			const to = cells.find(({ id }) => id === drop?.cell);
			const from = cells.find(({ id }) => id === drag?.from);
			if (!drag || !drop || !to) return;
			const { task } = drag;
			if (to.shown.findIndex(({ id }) => id === task.id) === drop.slot && to.id === drag.from) return;
			const without = (tasks) => tasks.filter(({ id }) => id !== task.id);
			edit(task, {
				lane: to.column.lane.id,
				order: orderAt(drop.slot, without(to.shown), without(to.column.all)),
				...to.swimlane && from?.swimlane && to.swimlane.key !== from.swimlane.key ? to.swimlane.take(task, from.swimlane) : {}
			});
		};
		const isFolded = (lane) => foldedLanes.includes(foldOf(channel, lane));
		const fold = (lane) => {
			setDisplay({ foldedLanes: toggled(foldedLanes, foldOf(channel, lane)) });
			requestAnimationFrame(() => root.current?.querySelector(`[data-fold="${CSS.escape(lane.id)}"]`)?.focus({ preventScroll: true }));
		};
		const cards = ({ id: cell, shown }) => {
			const slot = drop?.cell === cell ? drop.slot : void 0;
			const others = shown.filter(({ id }) => id !== drag?.task.id);
			const gap = /* @__PURE__ */ react$1.createElement("div", {
				className: "cht-gap",
				style: { height: drag?.height }
			});
			return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, shown.map((task) => /* @__PURE__ */ react$1.createElement(react$1.Fragment, { key: task.id }, slot !== void 0 && others[slot]?.id === task.id ? gap : null, /* @__PURE__ */ react$1.createElement(Card$1, {
				cell,
				hidden: !!drop,
				movable: mayMove && !task.newer,
				onRename,
				related: related.has(task.id),
				renaming: task.id === renaming,
				selected: task.id === selected,
				task
			}))), slot !== void 0 && slot >= others.length ? gap : null, !shown.length && slot === void 0 ? /* @__PURE__ */ react$1.createElement("p", { className: "cht-empty" }, rows.length ? "Empty" : narrowed ? "No matching tasks" : mayMove ? "Drop tasks here" : "No tasks") : null);
		};
		const head = ({ lane, shown }) => /* @__PURE__ */ react$1.createElement(LaneHead, {
			count: shown.length,
			lane,
			onDialog,
			onFold: () => fold(lane),
			...mayAdd ? { onAdd: () => setAdding(lane.id) } : {}
		});
		const adder = (id, lane, starts) => adding === id ? /* @__PURE__ */ react$1.createElement(AddTask, {
			lane,
			onClose: () => setAdding(void 0),
			starts
		}) : mayAdd ? /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-add",
			onClick: () => setAdding(id),
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, { name: "plus" }), "New task") : null;
		const lanePlace = (lane) => lifted?.lane.id === lane.id ? /* @__PURE__ */ react$1.createElement("span", {
			className: "cht-gap",
			style: { height: lifted.height }
		}) : null;
		const part = (lane, content) => /* @__PURE__ */ react$1.createElement("div", {
			...place(lane),
			className: "cht-cell",
			"data-folded": isFolded(lane) || void 0,
			key: lane.id
		}, isFolded(lane) ? null : content);
		const addLane = board.can("changeLanes") ? /* @__PURE__ */ react$1.createElement(Hint, { text: "Add lane" }, /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": "Add lane",
			className: "cht-tool cht-add-lane",
			onClick: () => onDialog({ kind: "add" }),
			style: { order: columns.length },
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, { name: "plus" }))) : null;
		return /* @__PURE__ */ react$1.createElement(DndContext, {
			autoScroll: { threshold: {
				x: .1,
				y: lifted ? -1 : .15
			} },
			onDragCancel: () => {
				setDrag(null);
				putBack();
			},
			onDragEnd: () => lifted ? void landLane() : land(),
			onDragStart: ({ active, activatorEvent }) => {
				const dragged = active.data.current;
				if ("lane" in dragged) return lift(dragged.lane, activatorEvent);
				const { cell, task } = dragged;
				const box = activatorEvent.target.closest("[data-task]")?.getBoundingClientRect();
				if (box) setDrag({
					task,
					from: cell,
					width: box.width,
					height: box.height
				});
			},
			sensors
		}, /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-board",
			"data-density": density,
			"data-swimlanes": rows.length ? "" : void 0,
			ref: root
		}, rows.length ? /* @__PURE__ */ react$1.createElement("div", { className: "cht-swimlanes" }, /* @__PURE__ */ react$1.createElement("div", { className: "cht-swimlane-heads" }, /* @__PURE__ */ react$1.createElement("div", { className: "cht-cells" }, columns.map((column) => {
			const { lane, shown } = column;
			return isFolded(lane) ? /* @__PURE__ */ react$1.createElement(LaneStripHead, {
				...place(lane),
				key: lane.id,
				lane,
				onOpen: () => fold(lane)
			}, /* @__PURE__ */ react$1.createElement(LaneMark, {
				size: 16,
				type: lane.type
			}), /* @__PURE__ */ react$1.createElement("span", null, shown.length), lanePlace(lane)) : /* @__PURE__ */ react$1.createElement("div", {
				...place(lane),
				className: "cht-lane",
				"data-lane": lane.type,
				"data-lane-id": lane.id,
				key: lane.id
			}, head(column), lanePlace(lane));
		}), addLane), columns.some(({ lane }) => lane.id === adding) ? /* @__PURE__ */ react$1.createElement("div", { className: "cht-cells" }, columns.map(({ lane }) => part(lane, lane.id === adding ? adder(lane.id, lane) : null))) : null), rows.map(({ cells, swimlane: { key, starts } }) => /* @__PURE__ */ react$1.createElement(SwimlaneRow, {
			by,
			count: new Set(cells.flatMap(({ shown }) => shown.map(({ id }) => id))).size,
			folded: foldedRows.includes(key),
			id: key,
			key,
			onFold: () => setFoldedRows(toggled(foldedRows, key))
		}, cells.map((cell) => {
			const { lane } = cell.column;
			return isFolded(lane) ? /* @__PURE__ */ react$1.createElement(LaneStrip, {
				...place(lane),
				"data-cell": cell.id,
				"data-over": drop?.cell === cell.id || void 0,
				key: cell.id,
				lane,
				onOpen: () => fold(lane)
			}, /* @__PURE__ */ react$1.createElement("span", null, cell.shown.length || null)) : /* @__PURE__ */ react$1.createElement("div", {
				...place(lane),
				className: "cht-cell",
				"data-cell": cell.id,
				key: cell.id
			}, cards(cell), adder(cell.id, lane, starts));
		}))), columns.some(({ older }) => older) ? /* @__PURE__ */ react$1.createElement("div", { className: "cht-cells" }, columns.map(({ lane, older }) => part(lane, /* @__PURE__ */ react$1.createElement(Older, { count: older })))) : null) : /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, cells.map((cell) => {
			const { lane, older } = cell.column;
			return isFolded(lane) ? /* @__PURE__ */ react$1.createElement(LaneStripHead, {
				...place(lane),
				"data-cell": cell.id,
				"data-over": drop?.cell === cell.id || void 0,
				key: lane.id,
				lane,
				onOpen: () => fold(lane)
			}, /* @__PURE__ */ react$1.createElement(StripName, {
				count: cell.shown.length,
				lane
			}), lanePlace(lane)) : /* @__PURE__ */ react$1.createElement("section", {
				...place(lane),
				"aria-label": lane.name,
				className: "cht-lane",
				"data-lane": lane.type,
				"data-lane-id": lane.id,
				key: lane.id
			}, lanePlace(lane), head(cell.column), /* @__PURE__ */ react$1.createElement("div", {
				className: "cht-cards",
				"data-cell": cell.id
			}, cards(cell), adder(lane.id, lane), /* @__PURE__ */ react$1.createElement(Older, { count: older })));
		}), addLane)), /* @__PURE__ */ react$1.createElement(DragOverlay, { dropAnimation: null }, drag ? /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-card cht-lifted",
			"data-density": density,
			style: { width: drag.width }
		}, /* @__PURE__ */ react$1.createElement(CardBody, { task: drag.task })) : lifted && liftedColumn ? /* @__PURE__ */ react$1.createElement(DraggedLane, {
			column: liftedColumn,
			density,
			folded: isFolded(lifted.lane),
			height: lifted.height,
			width: lifted.width
		}) : null));
	}
	function SwimlaneName({ by, id }) {
		const { labels, modules } = usePage().state;
		if (by === "priority") {
			const priority = id;
			return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(PriorityMark, { priority }), PRIORITY_NAME[priority]);
		}
		if (by === "module") return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(Icon, { name: "module" }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, modules.find((module) => module.id === id)?.name ?? "No module"));
		const label = labels.find((one) => one.id === id);
		return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, label ? /* @__PURE__ */ react$1.createElement(LabelDot, { color: label.color }) : /* @__PURE__ */ react$1.createElement(Icon, { name: "tag" }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, label?.name ?? "No label"));
	}
	function SwimlaneRow({ by, children, count, folded, id, onFold }) {
		return /* @__PURE__ */ react$1.createElement("section", { className: "cht-swimlane" }, /* @__PURE__ */ react$1.createElement("button", {
			"aria-expanded": !folded,
			className: "cht-swimlane-name",
			onClick: onFold,
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: folded ? "forward" : "caret",
			size: 14
		}), /* @__PURE__ */ react$1.createElement(SwimlaneName, {
			by,
			id
		}), /* @__PURE__ */ react$1.createElement("span", { className: "cht-count" }, count === 1 ? "1 task" : `${count} tasks`)), folded ? null : /* @__PURE__ */ react$1.createElement("div", { className: "cht-cells" }, children));
	}
	function List({ columns, onDialog, onRename, related, renaming, selected }) {
		const { board, families, openTask } = usePage();
		const [adding, setAdding] = react$1.useState();
		const [{ density }] = useDisplay();
		const waitsForMe = useWaitsForMe();
		const mayAdd = board.can("addTasks");
		return /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-list",
			"data-density": density
		}, columns.map(({ lane, older, shown }) => /* @__PURE__ */ react$1.createElement("section", {
			"aria-label": lane.name,
			"data-lane": lane.type,
			key: lane.id
		}, /* @__PURE__ */ react$1.createElement(LaneHead, {
			count: shown.length,
			lane,
			onDialog,
			...mayAdd ? { onAdd: () => setAdding(lane.id) } : {}
		}), shown.map((task) => /* @__PURE__ */ react$1.createElement("div", {
			...presses(() => openTask(task.id === selected ? void 0 : task.id), board.can("editTasks") && !task.newer ? () => onRename(task.id) : void 0),
			className: "cht-task-row",
			"data-related": related.has(task.id) || void 0,
			"data-selected": task.id === selected || void 0,
			"data-task": task.id,
			"data-waiting": waitsForMe(task) || void 0,
			key: task.id
		}, /* @__PURE__ */ react$1.createElement(TaskId, { task }), /* @__PURE__ */ react$1.createElement(Title, {
			...task.id === renaming ? { onRenamed: () => onRename(void 0) } : {},
			task
		}, /* @__PURE__ */ react$1.createElement(ParentName, { parent: families.parentOf(task.id) })), /* @__PURE__ */ react$1.createElement(WaitsLine, { task }), /* @__PURE__ */ react$1.createElement(Chips, { task }), /* @__PURE__ */ react$1.createElement(Faces, { pubkeys: task.assignees }))), adding === lane.id ? /* @__PURE__ */ react$1.createElement(AddTask, {
			lane,
			onClose: () => setAdding(void 0)
		}) : null, /* @__PURE__ */ react$1.createElement(Older, { count: older }))));
	}

// src/ui/cards.tsx
	const nothing$1 = () => () => {};
	function useTask({ boards, relay }, { channel, task: id }) {
		const session = useConnection(relay);
		const { board } = useBoard(boards, session, channel);
		const state = react$1.useSyncExternalStore(board?.subscribe ?? nothing$1, () => board?.snapshot());
		const task = state?.tasks.find((other) => other.id === id);
		const people = task?.assignees ?? [];
		const known = usePeopleOf(session, people);
		const loading = !state || state.status === "loading";
		return {
			...task ? { task } : {},
			...state ? { state } : {},
			missing: loading ? "Loading task…" : state.status === "error" ? "A task you can't see" : state.partial ? "A finished task" : "This task was deleted, or you can't see it",
			person: (pubkey) => ({
				...known(pubkey),
				...state?.roster.get(pubkey) === "bot" ? { agent: true } : {}
			})
		};
	}
	const NO_ONE = {
		profiles: {
			snapshot: () => /* @__PURE__ */ new Map(),
			subscribe: nothing$1,
			ensure: async () => {}
		},
		media: () => void 0
	};
	const usePeopleOf = (session, pubkeys) => usePeople(session ?? NO_ONE, pubkeys);
	const Where = ({ state, task }) => {
		const lane = laneFor(state.lanes, task);
		if (task.archived) return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "archive",
			size: 14
		}), "Archived");
		return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(LaneMark, {
			size: 14,
			type: lane.type
		}), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, lane.name));
	};
	function Due({ state, task }) {
		if (!task.due) return null;
		const today = dayOf(/* @__PURE__ */ new Date());
		const { type } = laneFor(state.lanes, task);
		const late = task.due <= today && type !== "done" && type !== "canceled";
		return /* @__PURE__ */ react$1.createElement("span", {
			className: "cht-chip",
			"data-late": late || void 0
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "calendar",
			size: 12
		}), dayLabel(task.due, today));
	}
	function TaskCard({ assigned, onOpen, place, services }) {
		const { missing, person, state, task } = useTask(services, place);
		return /* @__PURE__ */ react$1.createElement(Styled, null, /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-chat-card",
			onClick: onOpen,
			type: "button"
		}, task && state ? /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement("span", { className: "cht-top" }, /* @__PURE__ */ react$1.createElement(TaskId, { task }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-id" }, /* @__PURE__ */ react$1.createElement(Where, {
			state,
			task
		}))), /* @__PURE__ */ react$1.createElement("span", { className: "cht-title" }, task.title), task.assignees.length || task.due || task.start ? /* @__PURE__ */ react$1.createElement("span", { className: "cht-chips" }, assigned && task.assignees.length ? "Assigned to" : null, task.assignees.map((pubkey) => assigned ? /* @__PURE__ */ react$1.createElement("span", {
			className: "cht-mention",
			key: pubkey
		}, "@", person(pubkey).name) : /* @__PURE__ */ react$1.createElement("span", {
			className: "cht-who",
			key: pubkey
		}, /* @__PURE__ */ react$1.createElement(Face, { person: person(pubkey) }), person(pubkey).name)), /* @__PURE__ */ react$1.createElement(StartChip, {
			lanes: state.lanes,
			person,
			task,
			today: dayOf(/* @__PURE__ */ new Date())
		}), /* @__PURE__ */ react$1.createElement(Due, {
			state,
			task
		})) : null) : /* @__PURE__ */ react$1.createElement("span", { className: "cht-id" }, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "task",
			size: 14
		}), missing)));
	}
	function TaskLink({ services, url }) {
		const place = taskIn(url);
		const { missing, task } = useTask(services, place);
		return /* @__PURE__ */ react$1.createElement(Styled, {
			as: "span",
			className: "cht-link",
			onClick: (event) => {
				if (event.ctrlKey || event.metaKey || !services.follow(place)) return;
				event.preventDefault();
				event.stopPropagation();
			}
		}, task ? /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(KindMark, { kind: task.kind }), " #", task.number, " ", task.title) : missing);
	}
	function SlotCard({ onOpen, services, url }) {
		const place = taskIn(url);
		const { missing, person, state, task } = useTask(services, place);
		return /* @__PURE__ */ react$1.createElement(UiContext.Provider, { value: services.ui }, /* @__PURE__ */ react$1.createElement(Styled, { className: "cht-slot" }, /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-chat-card",
			onClick: () => onOpen(place),
			type: "button"
		}, task && state ? /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement("span", { className: "cht-id" }, /* @__PURE__ */ react$1.createElement(TaskId, { task }), /* @__PURE__ */ react$1.createElement(Where, {
			state,
			task
		}), task.assignees.slice(0, 3).map((pubkey) => /* @__PURE__ */ react$1.createElement(Face, {
			hint: true,
			key: pubkey,
			person: person(pubkey)
		}))), /* @__PURE__ */ react$1.createElement("span", { className: "cht-title" }, task.title)) : /* @__PURE__ */ react$1.createElement("span", { className: "cht-id" }, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "task",
			size: 14
		}), missing))));
	}
	const Told = ({ more, names }) => /* @__PURE__ */ react$1.createElement(Styled, null, /* @__PURE__ */ react$1.createElement("span", { className: "cht-chips" }, "Assigned to", names.map((name) => /* @__PURE__ */ react$1.createElement("span", {
		className: "cht-mention",
		key: name
	}, "@", name))), more ? /* @__PURE__ */ react$1.createElement("p", { className: "cht-told" }, more) : null);
	const chatParts = (services) => ({
		message: {
			id: "task",
			title: "Tasks",
			ownsSurface: true,
			matches: ({ content }) => !!messageTask(content),
			component({ message }) {
				const about = messageTask(message.content);
				if (about?.told.length && message.threadRootId) return /* @__PURE__ */ react$1.createElement(Told, {
					more: about.more,
					names: about.told
				});
				return about ? /* @__PURE__ */ react$1.createElement(TaskCard, {
					assigned: about.told.length > 0,
					onOpen: () => services.follow(about.task),
					place: about.task,
					services
				}) : null;
			}
		},
		link: {
			id: "task",
			title: "Task links",
			matches: (url) => !!taskIn(url),
			component: ({ url }) => /* @__PURE__ */ react$1.createElement(TaskLink, {
				services,
				url
			})
		},
		preview: {
			id: "task",
			title: "Tasks",
			matches: (url) => !!taskIn(url),
			component: ({ open, url }) => /* @__PURE__ */ react$1.createElement(SlotCard, {
				onOpen: (place) => {
					if (!services.follow(place)) open();
				},
				services,
				url
			})
		}
	});

// src/agenda.ts
	const GROUPS = [
		"waiting",
		"late",
		"today",
		"week",
		"doing",
		"todo",
		"backlog",
		"done"
	];
	const GROUP_NAME = {
		waiting: "Waiting for you",
		late: "Late",
		today: "Today",
		week: "Next 7 days",
		doing: "In progress",
		todo: "To do",
		backlog: "Backlog",
		done: "Done today"
	};
	function groupOf({ lane, task }, viewer, today) {
		if (lane === "done" || lane === "canceled") return "done";
		if (task.waiting?.person === viewer) return "waiting";
		if (task.due) {
			if (task.due < today) return "late";
			if (task.due === today) return "today";
			if (task.due <= addDays(today, 7)) return "week";
		}
		return lane;
	}
	const isMine = ({ task }, viewer, isOwnAgent) => task.waiting?.person === viewer || task.assignees.some((pubkey) => pubkey === viewer || isOwnAgent(pubkey));
	const byPriority = (a, b) => PRIORITIES.indexOf(a.task.priority) - PRIORITIES.indexOf(b.task.priority);
	const byDue = (a, b) => (a.task.due ?? "~").localeCompare(b.task.due ?? "~");
	const byAge = (a, b) => a.task.createdAt - b.task.createdAt;
	const lastFinished = (a, b) => (b.task.finishedAt ?? 0) - (a.task.finishedAt ?? 0);
	function agendaOf(tasks, viewer, today) {
		const groups = Object.fromEntries(GROUPS.map((name) => [name, []]));
		for (const one of tasks) {
			const group = groupOf(one, viewer, today);
			const unstarted = one.lane === "todo" || one.lane === "backlog";
			if (group === "waiting" || !unstarted || !isPutOff(one.task.start, today)) groups[group].push(one);
		}
		for (const name of GROUPS) groups[name].sort(name === "done" ? lastFinished : (a, b) => byDue(a, b) || byPriority(a, b) || byAge(a, b));
		return groups;
	}
	const isLate = ({ lane, task }, today) => lane !== "done" && lane !== "canceled" && !!task.due && task.due < today;
	const pressing = ({ late, today, waiting }) => [
		...waiting,
		...late,
		...today
	];
	function weekOf(agenda, today) {
		const open = GROUPS.filter((name) => name !== "done" && name !== "backlog").flatMap((name) => agenda[name]);
		const last = addDays(today, 6);
		const isIn = ({ task }) => !!task.due && task.due <= last;
		const rest = (name) => agenda[name].filter((one) => !isIn(one));
		return {
			days: Array.from({ length: 7 }, (_, at) => {
				const day = addDays(today, at);
				return {
					day,
					tasks: open.filter(({ task }) => task.due === day || !at && isDueBefore(task.due, day)).sort(byDue)
				};
			}),
			waiting: rest("waiting"),
			doing: rest("doing"),
			todo: [...rest("week"), ...rest("todo")]
		};
	}
	const isDueBefore = (due, day) => !!due && due < day;
	const NUMBERS = "no one two three four five six seven eight nine ten".split(" ");
	const many = (count, one, more) => `${NUMBERS[count] ?? count} ${count === 1 ? one : more}`;
	function summaryOf(agenda, today, isAgent) {
		const { waiting } = agenda;
		const late = pressing(agenda).filter((one) => isLate(one, today)).length;
		const due = pressing(agenda).filter(({ task }) => task.due === today).length;
		const askers = new Set(waiting.map(({ task }) => task.waiting?.by ?? ""));
		const agents = [...askers].every((pubkey) => pubkey && isAgent(pubkey));
		const parts = [
			...waiting.length ? [agents ? many(askers.size, "agent waits for your answer", "agents wait for your answer") : many(waiting.length, "task waits for your answer", "tasks wait for your answer")] : [],
			...late ? [many(late, "task is late", "tasks are late")] : [],
			...due ? [many(due, "is due today", "are due today")] : []
		];
		const last = parts.pop();
		if (!last) return agenda.doing.length || agenda.todo.length || agenda.week.length ? "Nothing is late, due today or waiting for you." : "You have no tasks right now.";
		const said = !parts.length && due && !late && !waiting.length ? many(due, "task is due today", "tasks are due today") : last;
		const text = parts.length ? `${parts.join(", ")} and ${said}` : said;
		return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
	}
	function sinceLabel(due, today) {
		if (due === addDays(today, -1)) return "since yesterday";
		return due > addDays(today, -7) ? `since ${weekday(due)}` : `since ${shortDay(due, today)}`;
	}
	function comingLabel(due, today) {
		if (due === today) return "today";
		if (due === addDays(today, 1)) return "tomorrow";
		return due < addDays(today, 7) ? weekday(due) : shortDay(due, today);
	}
	const dateOf = (day) => /* @__PURE__ */ new Date(`${day}T12:00`);
	const weekday = (day, length = "long") => dateOf(day).toLocaleDateString(void 0, { weekday: length });
	const monthName = (day) => dateOf(day).toLocaleDateString(void 0, { month: "long" });
	const shortDay = (day, today) => dateOf(day).toLocaleDateString(void 0, {
		day: "numeric",
		month: "short",
		...day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }
	});

// src/ui/homeParts.tsx
	const HomeContext = react$1.createContext(void 0);
	const HomeProvider = HomeContext.Provider;
	function useHomePage() {
		const page = react$1.useContext(HomeContext);
		if (!page) throw new Error("Not inside the tasks page");
		return page;
	}
	const TINTS = COLORS.filter((color) => color !== "gray" && color !== "red");
	const iconOf = (channelType = "stream", visibility = "open") => channelType === "solo" ? "chat" : visibility === "private" ? "lock" : "hash";
	function useChannels() {
		const { session, state } = useHomePage();
		const tints = react$1.useMemo(() => {
			const taken = /* @__PURE__ */ new Map();
			for (const id of [...state.channels.keys()].sort()) {
				const from = Number.parseInt(id.slice(0, 6), 16);
				const free = TINTS.findIndex((_, at) => ![...taken.values()].includes(TINTS[(from + at) % TINTS.length] ?? ""));
				taken.set(id, TINTS[(from + Math.max(0, free)) % TINTS.length] ?? "blue");
			}
			return taken;
		}, [state.channels]);
		return (id) => {
			const about = session.channels.get?.(id);
			return {
				name: about?.name ?? (state.channels.get(id)?.name || "a channel"),
				icon: iconOf(about?.channelType, about?.visibility),
				solo: about?.channelType === "solo",
				tint: tints.get(id) ?? "gray"
			};
		};
	}
	function ChannelName({ id, size = 12 }) {
		const { icon, name } = useChannels()(id);
		return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(Icon, {
			name: icon,
			size
		}), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, name));
	}
	function ChannelPill({ id }) {
		const { tint } = useChannels()(id);
		return /* @__PURE__ */ react$1.createElement("span", {
			className: "cht-hpill",
			"data-color": tint
		}, /* @__PURE__ */ react$1.createElement(ChannelName, {
			id,
			size: 14
		}));
	}
	function useHomeChanges() {
		const { finishParts, home, state, ui } = useHomePage();
		const attempt = async (work) => {
			try {
				await work();
				return true;
			} catch (reason) {
				ui.toast({
					message: messageOf(reason),
					tone: "error"
				});
				return false;
			}
		};
		const edit = async (one, change) => {
			const result = await home.edit(one, change);
			if (result.status === "clash") throw new Error(`Someone else just changed #${one.task.number}. Try again.`);
			return {
				...one,
				task: result.task
			};
		};
		const finish = async (one) => {
			const isPart = ({ lane, task }) => lane !== "done" && state.parents.get(task.id)?.id === one.task.id;
			return state.tasks.some(isPart) ? finishParts(one) : finishAlone(one);
		};
		const finishAlone = (one) => attempt(async () => {
			const { lane, order, waiting } = one.task;
			const over = await edit(one, ({ lanes }) => ({ lane: lanes.find(({ type }) => type === "done")?.id })).catch((reason) => {
				if (reason instanceof UnfinishedParts) finishParts(one);
				else throw reason;
			});
			if (!over) return;
			ui.toast({
				message: `#${one.task.number} finished.`,
				duration: UNDO_MS,
				action: {
					label: "Undo",
					onClick: () => void attempt(() => edit(over, () => ({
						lane,
						order,
						waiting
					})))
				}
			});
		});
		const reopen = (one) => attempt(async () => {
			await edit(one, ({ lanes }) => ({ lane: (lanes.find(({ type }) => type === "todo") ?? lanes.find(({ type }) => type !== "done" && type !== "canceled"))?.id }));
			ui.toast({ message: `#${one.task.number} is open again.` });
		});
		const setDue = (one, due) => attempt(() => edit(one, () => ({ due })));
		return {
			attempt,
			finish,
			reopen,
			setDue
		};
	}
	const mayEdit = ({ state }, { channel, task }) => !task.newer && !!state.channels.get(channel)?.can("editTasks");
	function ChannelButton({ children, className = "cht-where", hint, id, onClick }) {
		const { name, tint } = useChannels()(id);
		return /* @__PURE__ */ react$1.createElement(Hint, { text: hint(name) }, /* @__PURE__ */ react$1.createElement("button", {
			className,
			"data-color": tint,
			onClick,
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(ChannelName, {
			id,
			size: 14
		}), children));
	}
	function Ring({ one }) {
		const page = useHomePage();
		const { finish, reopen } = useHomeChanges();
		const group = groupOf(one, page.viewer, page.today);
		const done = group === "done";
		const { number } = one.task;
		const tone = isLate(one, page.today) ? "late" : group;
		if (!mayEdit(page, one)) return /* @__PURE__ */ react$1.createElement("span", {
			className: "cht-ring",
			"data-tone": tone
		});
		const label = done ? `Open #${number} again` : `Finish #${number}`;
		return /* @__PURE__ */ react$1.createElement(Hint, { text: done ? "Open again" : "Finish" }, /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": label,
			className: "cht-ring",
			"data-tone": tone,
			onClick: (event) => {
				event.stopPropagation();
				(done ? reopen : finish)(one);
			},
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "check",
			size: 12
		})));
	}
	function When({ one }) {
		const { today } = useHomePage();
		const { due, finishedAt } = one.task;
		if (one.lane === "done") return finishedAt ? /* @__PURE__ */ react$1.createElement("span", { className: "cht-hwhen" }, (/* @__PURE__ */ new Date(finishedAt * 1e3)).toLocaleTimeString(void 0, {
			hour: "numeric",
			minute: "2-digit"
		})) : null;
		if (!due || due === today) return null;
		return /* @__PURE__ */ react$1.createElement("span", {
			className: "cht-hwhen",
			"data-late": due < today || void 0
		}, due < today ? sinceLabel(due, today) : comingLabel(due, today));
	}
	const holdersOf = ({ lane, task }, viewer) => lane === "done" ? [] : task.assignees.filter((pubkey) => pubkey !== viewer).slice(0, 3);
	function Holders({ one }) {
		const { person, viewer } = useHomePage();
		const holders = holdersOf(one, viewer);
		return holders.length ? /* @__PURE__ */ react$1.createElement("span", { className: "cht-faces" }, holders.map((pubkey) => /* @__PURE__ */ react$1.createElement(Face, {
			hint: true,
			key: pubkey,
			person: person(pubkey)
		}))) : null;
	}
	function useWait(one) {
		const { person, viewer } = useHomePage();
		const { waiting } = one.task;
		if (!waiting || one.lane === "done") return void 0;
		const { by, reason } = waiting;
		const mine = waiting.person === viewer;
		return {
			mine,
			text: `${mine ? by && by !== viewer ? person(by).name : "Waiting for you" : waiting.person ? `Waiting for ${person(waiting.person).name}` : "Waiting"}: ${reason}`
		};
	}
	const useOpener = (one) => {
		const { open, openId, related } = useHomePage();
		const selected = openId === one.task.id;
		return {
			"data-home": one.task.id,
			"data-related": related.has(one.task.id) || void 0,
			"data-selected": selected || void 0,
			onClick: () => open(selected ? void 0 : one)
		};
	};
	const OpenTitle = ({ children, one }) => /* @__PURE__ */ react$1.createElement("button", {
		className: "cht-hopen cht-cut",
		type: "button"
	}, one.task.title, children);
	const Priority = ({ one }) => one.task.priority === "none" ? null : /* @__PURE__ */ react$1.createElement(PriorityMark, {
		priority: one.task.priority,
		size: 14
	});
	function FamilyOf({ one: { task } }) {
		const { state } = useHomePage();
		const progress = state.progress.get(task.id);
		return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(ParentName, { parent: state.parents.get(task.id) }), progress?.all ? /* @__PURE__ */ react$1.createElement(ProgressChip, {
			partial: state.partial,
			progress
		}) : null);
	}
	const TitleLine = ({ one }) => /* @__PURE__ */ react$1.createElement("span", { className: "cht-htitle" }, /* @__PURE__ */ react$1.createElement(OpenTitle, { one }), /* @__PURE__ */ react$1.createElement(FamilyOf, { one }), /* @__PURE__ */ react$1.createElement(Priority, { one }), /* @__PURE__ */ react$1.createElement(RepeatMark, { task: one.task }));
	const RED = /* @__PURE__ */ new Set(["waiting", "late"]);

// src/home.ts
	const CHANNELS_AT_ONCE = 250;
	const FINISHED = 200;
	const ELSEWHERE = 200;
	const READ_MS = 3e4;
	const RETRY_MS = 1e4;
	const SETTLE_MS = 400;
	const LOOK_AGAIN_MS = 3e5;
	const BOARD_MS = 2e4;
	const chunks = (all) => Array.from({ length: Math.ceil(all.length / CHANNELS_AT_ONCE) }, (_, at) => all.slice(at * CHANNELS_AT_ONCE, (at + 1) * CHANNELS_AT_ONCE));
	const midnight = () => (/* @__PURE__ */ new Date()).setHours(0, 0, 0, 0) / 1e3;
	const channelOf = (event) => tag(event, "h") ?? "";
	function openHome(port, startOfDay = midnight) {
		const { viewer } = port;
		const closed = new AbortController();
		const listeners = /* @__PURE__ */ new Set();
		let state = {
			status: "loading",
			partial: false,
			tasks: [],
			channels: /* @__PURE__ */ new Map(),
			parents: /* @__PURE__ */ new Map(),
			progress: /* @__PURE__ */ new Map()
		};
		const set = (change) => {
			if (closed.signal.aborted) return;
			state = {
				...state,
				...change
			};
			for (const listener of [...listeners]) listener();
		};
		const read = (filter) => port.read({ ...filter }, AbortSignal.any([closed.signal, AbortSignal.timeout(READ_MS)]));
		const current = (types, more) => ({
			artifact: "current",
			kinds: [RECORD_KIND],
			"#type": [...types],
			...more
		});
		let joined = [];
		let views = [];
		let taskViews = [];
		let broken = false;
		let finished = [];
		let finishedParts = [];
		let elsewhere = [];
		let abouts = /* @__PURE__ */ new Map();
		let rosters = /* @__PURE__ */ new Map();
		const pending = /* @__PURE__ */ new Map();
		const saved = /* @__PURE__ */ new Map();
		function channelsNow(events) {
			const settings = new Map(events.map((event) => [recordOf(event), event]));
			const of = (channel, type) => [...settings.values()].find((event) => channelOf(event) === channel && tag(event, "type") === type);
			const known = [...joined, ...elsewhere.map(channelOf)];
			return new Map(known.map((id) => {
				const roster = rosters.get(id) ?? /* @__PURE__ */ new Map();
				const trusted = (event) => event && (rolesHidden(roster.get(viewer)) || isAdmin(roster.get(event.pubkey))) ? event : void 0;
				const allowed = trusted(of(id, TYPE.permissions));
				const permissions = (allowed && permissionsOf(allowed)) ?? DEFAULT_PERMISSIONS;
				const newest = of(id, TYPE.lanes);
				const laid = permissions.changeLanes === "everyone" ? newest : trusted(newest);
				const about = abouts.get(id);
				return [id, {
					id,
					name: about?.name ?? "",
					joined: joined.includes(id),
					lanes: (laid && lanesOf(laid)) ?? DEFAULT_LANES,
					can: (action) => !about?.archived && may(roster.get(viewer), action, permissions),
					isAgent: (pubkey) => roster.get(pubkey) === "bot"
				}];
			}));
		}
		function show() {
			const sets = views.map((view) => view.snapshot());
			const failed = sets.find(({ status }) => status === "error");
			broken = !!failed;
			if (failed) {
				if (/exceeds max_events/.test(failed.error ?? "") && !state.partial) {
					state = {
						...state,
						partial: true
					};
					return watch();
				}
				again();
				if (/^restricted/.test(failed.error ?? "") && state.status === "ready") return;
				return set({
					status: "error",
					error: failed.error ?? "Unable to load your tasks."
				});
			}
			if (sets.some(({ status }) => status === "loading")) return;
			const events = sets.flatMap(({ events }) => events);
			const channels = channelsNow(events);
			const found = /* @__PURE__ */ new Map();
			for (const event of [
				...elsewhere,
				...finished,
				...finishedParts,
				...events
			]) {
				if (tag(event, "type") !== TYPE.task) continue;
				const channel = channelOf(event);
				const task = channels.has(channel) ? taskOf(event) : void 0;
				const other = task && found.get(task.id)?.task;
				if (task && !(other && other.updatedAt > task.updatedAt)) found.set(task.id, {
					task,
					channel
				});
			}
			for (const [id, one] of saved) {
				const there = found.get(id)?.task.head.id;
				if (there === void 0 || one.after.has(there)) found.set(id, one);
				else saved.delete(id);
			}
			const today = startOfDay();
			const tasks = [...found.values()].flatMap(({ channel, task }) => {
				const shown = {
					...task,
					...pending.get(task.id)
				};
				const lanes = channels.get(channel)?.lanes ?? DEFAULT_LANES;
				const lane = laneFor(lanes, shown);
				if (shown.archived) return [];
				if (isUnfinished(lane) || pending.has(task.id)) return [{
					channel,
					task: shown,
					lane: lane.type
				}];
				return lane.type === "done" && (shown.finishedAt ?? 0) >= today ? [{
					channel,
					task: shown,
					lane: lane.type
				}] : [];
			});
			const all = [...found.values()].map(({ channel, task }) => ({
				channel,
				task: {
					...task,
					...pending.get(task.id)
				}
			}));
			const { parentOf, partsOf } = familiesOf(all.map(({ task }) => task));
			const parents = /* @__PURE__ */ new Map();
			const progress = /* @__PURE__ */ new Map();
			for (const { channel, task } of all) {
				const parent = parentOf(task.id);
				if (parent) parents.set(task.id, parent);
				const parts = partsOf(task.id);
				const lanes = channels.get(channel)?.lanes ?? DEFAULT_LANES;
				if (parts.length) progress.set(task.id, progressOf(parts, lanes));
			}
			set({
				status: "ready",
				error: void 0,
				tasks,
				channels,
				parents,
				progress
			});
		}
		let stopViews = () => {};
		function watch() {
			stopViews();
			const mine = state.partial ? { "#p": [viewer] } : {};
			taskViews = chunks(joined).map((channels) => port.live(current([TYPE.task], {
				"#h": channels,
				"#status": ["open", "active"],
				...mine
			})));
			views = [...taskViews, ...chunks(joined).map((channels) => port.live(current([TYPE.lanes, TYPE.permissions], { "#h": channels })))];
			let before = /* @__PURE__ */ new Set();
			const stops = views.map((view) => view.subscribe(() => {
				const ids = new Set(taskViews.flatMap((one) => one.snapshot().events).map(recordOf));
				if ([...before].some((id) => !ids.has(id))) finishedSoon();
				if (ids.size !== before.size || [...ids].some((id) => !before.has(id))) partsSoon();
				before = ids;
				show();
			}));
			stopViews = () => {
				for (const stop of stops) stop();
				for (const view of views) view.dispose();
			};
			show();
		}
		const soon = (run, wait = SETTLE_MS) => {
			let timer;
			const later = () => {
				clearTimeout(timer);
				if (!closed.signal.aborted) timer = setTimeout(() => void run(), wait);
			};
			closed.signal.addEventListener("abort", () => clearTimeout(timer));
			return later;
		};
		const readFinished = async () => (await Promise.all(chunks(joined).map((channels) => read(current([TYPE.task], {
			"#h": channels,
			"#status": ["done"],
			limit: FINISHED
		}))))).flat();
		const finishedSoon = soon(async () => {
			try {
				finished = await readFinished();
				show();
			} catch {}
		});
		const partsSoon = soon(async () => {
			const isMine = (event) => event.tags.some(([name, value]) => name === "p" && value === viewer);
			const open = taskViews.flatMap((view) => view.snapshot().events);
			const ids = [...open.filter(isMine), ...open].map(recordOf).filter((id, at, all) => all.indexOf(id) === at).slice(0, CHANNELS_AT_ONCE);
			if (!ids.length) return;
			try {
				finishedParts = (await Promise.all(chunks(joined).map((channels) => read(current([TYPE.task], {
					"#h": channels,
					"#parent": ids,
					"#status": ["done"],
					limit: FINISHED
				}))))).flat();
				show();
			} catch {}
		});
		async function readAbouts(channels) {
			const events = (await Promise.all(chunks(channels).map((some) => read({
				kinds: [39e3, 39002],
				authors: [port.relay],
				"#d": some,
				limit: some.length * 2
			})))).flat().filter(({ pubkey }) => pubkey === port.relay).sort((a, b) => a.created_at - b.created_at);
			const of = (kind) => new Map(events.filter((event) => event.kind === kind).map((event) => [tag(event, "d") ?? "", event]));
			return {
				rosters: new Map([...of(39002)].map(([id, event]) => [id, rosterOf(event)])),
				abouts: new Map([...of(39e3)].map(([id, event]) => [id, {
					name: tag(event, "name") ?? "",
					archived: tag(event, "archived") === "true",
					tasks: hasTasks(tag(event, "t") ?? "stream")
				}]))
			};
		}
		let reading = 0;
		let stopChannels = () => {};
		async function load() {
			const turn = ++reading;
			const channels = [...port.channels()].sort();
			try {
				const away = (await read(current([TYPE.task], {
					"#p": [viewer],
					"#status": ["open", "active"],
					limit: ELSEWHERE
				}))).filter((event) => !channels.includes(channelOf(event)));
				const about = await readAbouts([.../* @__PURE__ */ new Set([...channels, ...away.map(channelOf)])]);
				if (turn !== reading || closed.signal.aborted) return;
				const same = String(channels) === String(joined) && views.length > 0;
				joined = channels;
				elsewhere = away.filter((event) => {
					const its = about.abouts.get(channelOf(event));
					return its?.tasks && !its.archived;
				});
				({rosters} = about);
				({abouts} = about);
				finished = await readFinished();
				if (turn !== reading || closed.signal.aborted) return;
				if (same && !broken) return show();
				stopChannels();
				stopChannels = channels.length ? port.onChange(channels, loadSoon) : () => {};
				state = {
					...state,
					partial: false
				};
				watch();
			} catch (reason) {
				if (turn !== reading || closed.signal.aborted) return;
				set({
					status: "error",
					error: reason instanceof Error ? reason.message : String(reason)
				});
				again();
			}
		}
		const loadSoon = soon(load);
		const again = soon(load, RETRY_MS);
		const stopList = port.onChannels(() => {
			if (String([...port.channels()].sort()) !== String(joined)) loadSoon();
		});
		const looking = setInterval(() => void load(), LOOK_AGAIN_MS);
		load();
		async function edit({ channel, task }, change) {
			const lanes = state.channels.get(channel)?.lanes ?? DEFAULT_LANES;
			pending.set(task.id, {
				...pending.get(task.id),
				...change(lanes)
			});
			show();
			const { board, done } = port.board(channel);
			try {
				await ready(board, closed.signal);
				const result = await board.editTask(task, change(board.snapshot().lanes));
				if (result.status === "saved") saved.set(task.id, {
					task: result.task,
					channel,
					after: /* @__PURE__ */ new Set([task.head.id, ...saved.get(task.id)?.after ?? []])
				});
				return result;
			} finally {
				pending.delete(task.id);
				show();
				done();
			}
		}
		async function add(channel, fields) {
			const { board, done } = port.board(channel);
			try {
				await ready(board, closed.signal);
				const task = await board.addTask(fields);
				saved.set(task.id, {
					task,
					channel,
					after: /* @__PURE__ */ new Set()
				});
				show();
				return task;
			} finally {
				done();
			}
		}
		return {
			snapshot: () => state,
			subscribe(listener) {
				listeners.add(listener);
				return () => void listeners.delete(listener);
			},
			retry: () => void load(),
			add,
			edit,
			close() {
				closed.abort();
				clearInterval(looking);
				stopViews();
				stopChannels();
				stopList();
				listeners.clear();
			}
		};
	}
	function ready(board, signal) {
		return new Promise((done, fail) => {
			const ended = AbortSignal.any([signal, AbortSignal.timeout(BOARD_MS)]);
			const look = () => {
				const { error, status } = board.snapshot();
				if (status === "loading" && !ended.aborted) return;
				stop();
				ended.removeEventListener("abort", look);
				if (status === "ready") done();
				else fail(new Error(error ?? "Unable to load this channel's tasks."));
			};
			const stop = board.subscribe(look);
			ended.addEventListener("abort", look);
			look();
		});
	}

// src/ui/homes.ts
	const LINGER_MS = 3e4;
	function openFor(session, boards) {
		const { relayAuthor: relay, snapshotRead, viewer } = session;
		if (!viewer || !relay || !snapshotRead) throw new Error("Tasks aren't available in this community.");
		return openHome({
			viewer,
			relay,
			channels: () => (session.channels.list().channels ?? []).filter(({ archived, channelType }) => !archived && hasTasks(channelType)).map(({ id }) => id),
			onChannels: session.channels.subscribeList,
			onChange: (channels, listener) => onChannels(session, channels, listener),
			live: (filter) => liveOf(session, filter),
			read: (filter, signal) => snapshotRead([filter], { signal }),
			board: (channel) => boards.use(session, channel)
		});
	}
	function createHomes(boards) {
		let held;
		let opened;
		const listeners = /* @__PURE__ */ new Set();
		const drop = () => {
			clearTimeout(held?.closing);
			held?.home.close();
			held = void 0;
		};
		return {
			use(session) {
				if (held?.session !== session) drop();
				held ??= {
					home: openFor(session, boards),
					session,
					uses: 0
				};
				const using = held;
				using.uses++;
				clearTimeout(using.closing);
				return {
					home: using.home,
					done() {
						if (--using.uses || held !== using) return;
						using.closing = setTimeout(drop, LINGER_MS);
					}
				};
			},
			close() {
				drop();
				listeners.clear();
			},
			opened: () => opened,
			show(place) {
				opened = place;
				for (const listener of [...listeners]) listener();
			},
			subscribe(listener) {
				listeners.add(listener);
				return () => void listeners.delete(listener);
			}
		};
	}
	const LOADING = {
		status: "loading",
		partial: false,
		tasks: [],
		channels: /* @__PURE__ */ new Map(),
		parents: /* @__PURE__ */ new Map(),
		progress: /* @__PURE__ */ new Map()
	};
	const nothing = () => () => {};
	function useEverywhere({ homes }, session) {
		const [{ error, home }, setHome] = react$1.useState({});
		react$1.useEffect(() => {
			try {
				const { done, home } = homes.use(session);
				setHome({ home });
				return done;
			} catch (reason) {
				setHome({ error: messageOf(reason) });
			}
		}, [homes, session]);
		const state = react$1.useSyncExternalStore(home?.subscribe ?? nothing, home?.snapshot ?? (() => LOADING));
		const today = useToday();
		const viewer = session.viewer ?? "";
		const people = react$1.useMemo(() => [...new Set(state.tasks.flatMap(({ task }) => [...task.assignees, ...[task.waiting?.by, task.waiting?.person].filter((pubkey) => pubkey !== void 0)]))].sort(), [state.tasks]);
		const known = usePeople(session, people);
		const person = (pubkey) => {
			const found = known(pubkey);
			return [...state.channels.values()].some((channel) => channel.isAgent(pubkey)) ? {
				...found,
				agent: true
			} : found;
		};
		if (!home) return error ? { error } : {};
		const owned = (pubkey) => session.profiles.snapshot().get(pubkey)?.ownerPubkey === viewer;
		return { found: {
			home,
			session,
			state,
			viewer,
			today,
			mine: state.tasks.filter((one) => isMine(one, viewer, owned)),
			person
		} };
	}
	const VIEWS = [
		"day",
		"week",
		"list"
	];
	const KEY = `${PLUGIN_ID}.home`;
	const FIRST = {
		view: "day",
		everyone: false,
		by: "date",
		into: void 0
	};
	function stored() {
		try {
			const kept = JSON.parse(localStorage.getItem(KEY) ?? "{}");
			return {
				view: VIEWS.includes(kept.view) ? kept.view : FIRST.view,
				everyone: kept.everyone === true,
				by: kept.by === "channel" ? "channel" : "date",
				into: typeof kept.into === "string" ? kept.into : void 0
			};
		} catch {
			return FIRST;
		}
	}
	let shown;
	const viewers = /* @__PURE__ */ new Set();
	const viewNow = () => {
		shown ??= stored();
		return shown;
	};
	function setHomeView(change) {
		shown = {
			...viewNow(),
			...change
		};
		try {
			localStorage.setItem(KEY, JSON.stringify(shown));
		} catch {}
		for (const viewer of [...viewers]) viewer();
	}
	const useHomeView = () => react$1.useSyncExternalStore((listener) => {
		viewers.add(listener);
		return () => void viewers.delete(listener);
	}, viewNow);

// src/ui/AddLine.tsx
	function useTargets() {
		const { state } = useHomePage();
		const about = useChannels();
		const { into } = useHomeView();
		const all = [...state.channels.values()].filter(({ can, joined }) => joined && can("addTasks")).map(({ id }) => id).sort((a, b) => Number(about(a).solo) - Number(about(b).solo) || about(a).name.localeCompare(about(b).name));
		const count = (channel) => state.tasks.filter((one) => one.channel === channel).length;
		const busiest = [...all].sort((a, b) => count(b) - count(a))[0];
		return {
			all,
			chosen: into && all.includes(into) ? into : busiest
		};
	}
	function ChannelMenu({ align = "end", className = "cht-hpill", value }) {
		const { all } = useTargets();
		return /* @__PURE__ */ react$1.createElement(Menu, {
			align,
			className,
			label: "Channel",
			trigger: /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(ChannelName, {
				id: value,
				size: 14
			}), /* @__PURE__ */ react$1.createElement(Icon, {
				name: "caret",
				size: 12
			}))
		}, all.map((id) => /* @__PURE__ */ react$1.createElement(MenuItem, {
			checked: id === value,
			key: id,
			onSelect: () => setHomeView({ into: id })
		}, /* @__PURE__ */ react$1.createElement(ChannelName, {
			id,
			size: 14
		}))));
	}
	function AddLine() {
		const { home, ui, viewer } = useHomePage();
		const { attempt } = useHomeChanges();
		const name = useChannels();
		const { chosen } = useTargets();
		const [title, setTitle] = react$1.useState("");
		const field = react$1.useRef(null);
		if (!chosen) return /* @__PURE__ */ react$1.createElement("p", { className: "cht-hnone" }, "Join a channel to add tasks to it.");
		const add = async () => {
			const text = title.trim();
			if (!text) return;
			setTitle("");
			if (!await attempt(async () => {
				const { number } = await home.add(chosen, {
					title: text,
					assignees: [viewer]
				});
				ui.toast({ message: `#${number} added to ${name(chosen).name}.` });
			})) setTitle((typed) => typed || text);
		};
		return /* @__PURE__ */ react$1.createElement("div", { className: "cht-hrow cht-hadd" }, /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": "Add",
			className: "cht-hplus",
			onClick: () => title.trim() ? void add() : field.current?.focus(),
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "plus",
			size: 18
		})), /* @__PURE__ */ react$1.createElement("input", {
			"aria-label": "Add something to do",
			onChange: (event) => setTitle(event.target.value),
			onKeyDown: (event) => {
				if (isEnter(event)) add();
				onEscape(() => {
					setTitle("");
					field.current?.blur();
				})(event);
			},
			placeholder: "Add something to do",
			ref: field,
			value: title
		}), /* @__PURE__ */ react$1.createElement(ChannelMenu, { value: chosen }));
	}

// src/ui/Day.tsx
	function Day() {
		const { agenda, person, today, viewer } = useHomePage();
		const groups = GROUPS.filter((name) => name !== "backlog" && agenda[name].length);
		const faces = Math.max(0, ...groups.flatMap((name) => agenda[name].map((one) => holdersOf(one, viewer).length)));
		return /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-day",
			style: { "--faces": faces }
		}, /* @__PURE__ */ react$1.createElement("header", null, /* @__PURE__ */ react$1.createElement("span", { "aria-hidden": "true" }, Number(today.slice(8))), /* @__PURE__ */ react$1.createElement("div", null, /* @__PURE__ */ react$1.createElement("h2", null, weekday(today), ", ", monthName(today)), /* @__PURE__ */ react$1.createElement("p", null, summaryOf(agenda, today, (pubkey) => person(pubkey).agent)))), /* @__PURE__ */ react$1.createElement("section", { className: "cht-hgroup" }, /* @__PURE__ */ react$1.createElement("h3", null, "New"), /* @__PURE__ */ react$1.createElement(AddLine, null)), groups.map((name) => /* @__PURE__ */ react$1.createElement("section", {
			className: "cht-hgroup",
			key: name
		}, /* @__PURE__ */ react$1.createElement("h3", { "data-tone": RED.has(name) ? "red" : name }, GROUP_NAME[name]), /* @__PURE__ */ react$1.createElement("div", null, agenda[name].map((one) => /* @__PURE__ */ react$1.createElement(Row$2, {
			key: one.task.id,
			one,
			withFaces: faces > 0
		}))))));
	}
	function Row$2({ one, withFaces }) {
		const wait = useWait(one);
		return /* @__PURE__ */ react$1.createElement("div", {
			...useOpener(one),
			className: "cht-hrow",
			"data-done": one.lane === "done" || void 0
		}, /* @__PURE__ */ react$1.createElement(Ring, { one }), /* @__PURE__ */ react$1.createElement(KindTile, { kind: one.task.kind }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-hwhat" }, /* @__PURE__ */ react$1.createElement(TitleLine, { one }), wait ? /* @__PURE__ */ react$1.createElement("small", {
			className: "cht-cut",
			"data-mine": wait.mine || void 0
		}, wait.text) : null), /* @__PURE__ */ react$1.createElement(When, { one }), withFaces ? /* @__PURE__ */ react$1.createElement("span", { className: "cht-hwho" }, /* @__PURE__ */ react$1.createElement(Holders, { one })) : null, /* @__PURE__ */ react$1.createElement(ChannelPill, { id: one.channel }));
	}

// src/ui/HomeList.tsx
	const ICON = {
		waiting: "hourglass",
		late: "alert",
		today: "calendar",
		week: "calendar"
	};
	const LANE = {
		doing: "doing",
		todo: "todo",
		backlog: "backlog",
		done: "done"
	};
	function HomeList() {
		const { agenda, openPage } = useHomePage();
		const { by } = useHomeView();
		const about = useChannels();
		if (by === "date") return /* @__PURE__ */ react$1.createElement("div", { className: "cht-list" }, GROUPS.filter((name) => agenda[name].length).map((name) => /* @__PURE__ */ react$1.createElement("section", {
			"aria-label": GROUP_NAME[name],
			key: name
		}, /* @__PURE__ */ react$1.createElement(Head, {
			count: agenda[name].length,
			red: RED.has(name)
		}, ICON[name] ? /* @__PURE__ */ react$1.createElement(Icon, { name: ICON[name] }) : /* @__PURE__ */ react$1.createElement(LaneMark, { type: LANE[name] }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, GROUP_NAME[name])), agenda[name].map((one) => /* @__PURE__ */ react$1.createElement(Row$1, {
			key: one.task.id,
			one
		})))));
		const all = GROUPS.filter((name) => name !== "done").flatMap((name) => agenda[name]);
		const channels = [...new Set(all.map(({ channel }) => channel))].sort((a, b) => about(a).name.localeCompare(about(b).name));
		return /* @__PURE__ */ react$1.createElement("div", { className: "cht-list" }, channels.map((id) => {
			const its = all.filter(({ channel }) => channel === id);
			return /* @__PURE__ */ react$1.createElement("section", {
				"aria-label": about(id).name,
				key: id
			}, /* @__PURE__ */ react$1.createElement(Head, { count: its.length }, /* @__PURE__ */ react$1.createElement(ChannelButton, {
				className: "cht-hpill",
				hint: (name) => `All tasks in ${name}`,
				id,
				onClick: () => openPage({ channel: id })
			})), its.map((one) => /* @__PURE__ */ react$1.createElement(Row$1, {
				key: one.task.id,
				one
			})));
		}));
	}
	const Head = ({ children, count, red = false }) => /* @__PURE__ */ react$1.createElement("header", { className: "cht-lane-head" }, /* @__PURE__ */ react$1.createElement("h3", null, /* @__PURE__ */ react$1.createElement("span", {
		className: "cht-lane-name",
		"data-tone": red ? "red" : void 0
	}, children, /* @__PURE__ */ react$1.createElement("span", { className: "cht-count" }, count))));
	function Row$1({ one }) {
		const { person, today, viewer } = useHomePage();
		const { by } = useHomeView();
		const wait = useWait(one);
		const { assignees, due, kind, number, priority } = one.task;
		const group = groupOf(one, viewer, today);
		return /* @__PURE__ */ react$1.createElement("div", {
			...useOpener(one),
			className: "cht-task-row",
			"data-done": group === "done" || void 0,
			"data-waiting": group === "waiting" || void 0
		}, /* @__PURE__ */ react$1.createElement("span", { className: "cht-id" }, /* @__PURE__ */ react$1.createElement(KindTile, { kind }), number ? `#${number}` : null, /* @__PURE__ */ react$1.createElement(PriorityMark, {
			priority,
			size: 12
		}), /* @__PURE__ */ react$1.createElement(RepeatMark, { task: one.task })), /* @__PURE__ */ react$1.createElement("span", { className: "cht-title cht-htitle" }, /* @__PURE__ */ react$1.createElement(OpenTitle, { one }), /* @__PURE__ */ react$1.createElement(FamilyOf, { one })), wait ? /* @__PURE__ */ react$1.createElement("span", { className: "cht-waits-line" }, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "hourglass",
			size: 14
		}), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, wait.text)) : null, due && group !== "done" ? /* @__PURE__ */ react$1.createElement("span", { className: "cht-chips" }, /* @__PURE__ */ react$1.createElement("span", {
			className: "cht-chip",
			"data-late": due <= today || void 0
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "calendar",
			size: 12
		}), dayLabel(due, today))) : null, by === "date" ? /* @__PURE__ */ react$1.createElement("span", { className: "cht-hchannel" }, /* @__PURE__ */ react$1.createElement(ChannelName, {
			id: one.channel,
			size: 14
		})) : null, /* @__PURE__ */ react$1.createElement("span", { className: "cht-faces" }, assignees.slice(0, 3).map((pubkey) => /* @__PURE__ */ react$1.createElement(Face, {
			hint: true,
			key: pubkey,
			person: person(pubkey)
		}))));
	}

// src/history.ts
	const RELATED = {
		blocks: "Blocks",
		blockedBy: "Blocked by",
		relates: "Relates to"
	};
	const startOf = ({ start }) => start === void 0 ? void 0 : pastMoment(start);
	const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
	function added(field, before, after, name, [add, remove]) {
		const listed = (some) => some.map(name).join(", ");
		const has = (some, one) => some.some((other) => JSON.stringify(other) === JSON.stringify(one));
		const more = after.filter((one) => !has(before, one));
		const less = before.filter((one) => !has(after, one));
		return [...more.length ? [{
			field,
			text: `${add} ${listed(more)}`
		}] : [], ...less.length ? [{
			field,
			text: `${remove} ${listed(less)}`
		}] : []];
	}
	const refName = (ref) => ref.title ?? addressOf(ref) ?? ref.key;
	function filesChanged(before, after) {
		const without = (some, others) => some.filter((one) => !others.some((other) => isSameFile(one, other)));
		const [more, less] = [without(after, before), without(before, after)];
		const renewed = more.filter(({ name }) => less.some((old) => old.name === name));
		const rest = (some) => some.filter(({ name }) => !renewed.some((one) => one.name === name));
		const name = (file) => file.name;
		return [...added("files", [], renewed, name, ["Replaced file", ""]), ...added("files", rest(less), rest(more), name, ["Added file", "Removed file"])];
	}
	function notesChanged(before, after) {
		if (before === after) return [];
		const field = "notes";
		const ticks = ticksBetween(before, after);
		if (!ticks) return [{
			field,
			text: before ? "Changed notes" : "Added notes",
			was: before,
			now: after
		}];
		return [true, false].flatMap((done) => {
			const items = ticks.filter((tick) => tick.done === done);
			const names = items.map(({ text }) => `“${text}”`).join(", ");
			return items.length ? [{
				field,
				text: `${done ? "Ticked" : "Unticked"} ${names}`
			}] : [];
		});
	}
	function repeatChanged(before, after) {
		if (!after) return before ? [{ text: "Stopped it from repeating" }] : [];
		const rule = ruleText(after);
		const until = after.until && dateLabel(after.until, dayOf(/* @__PURE__ */ new Date()));
		const end = until ? `until ${until}` : "without an end date";
		const dates = (some, others) => some.filter((date) => !others.includes(date)).map((date) => dateLabel(date, dayOf(/* @__PURE__ */ new Date()))).join(", ");
		if (!before || ruleText(before) !== rule) return [{ text: `Repeats ${rule}${until ? `, ${end}` : ""}` }];
		const [more, less] = [dates(after.skip, before.skip), dates(before.skip, after.skip)];
		return [
			...before.until === after.until ? [] : [{ text: `Repeats ${end}` }],
			...more ? [{ text: `Skips ${more}` }] : [],
			...less ? [{ text: `No longer skips ${less}` }] : []
		];
	}
	function changesOf(before, after, names) {
		if (!after) return [{ text: "Deleted it" }];
		if (!before) return [{ text: "Added it" }];
		const set = (field, name, was, now) => was === now ? [] : [{
			field,
			text: now ? `Set ${name} to ${now}` : `Cleared ${name}`,
			...was ? { was } : {}
		}];
		const lanes = [names.lane(before), names.lane(after)];
		const waits = ({ person, reason }) => `${person ? `${names.person(person)}: ` : ""}“${reason}”`;
		const waited = [before, after].map(({ waiting }) => waiting && waits(waiting));
		const link = ["Added link", "Removed link"];
		return [
			...before.title === after.title ? [] : [{
				field: "title",
				text: `Renamed it to “${after.title}”`,
				was: before.title
			}],
			...lanes[0] === lanes[1] ? [] : [{
				field: "lane",
				text: `Moved it from ${lanes[0]} to ${lanes[1]}`
			}],
			...added("assignees", before.assignees, after.assignees, names.person, ["Assigned", "Unassigned"]),
			...before.parent === after.parent ? [] : [{
				field: "parent",
				text: after.parent ? `Made it a subtask of ${names.task(after.parent)}` : "Made it a separate task",
				...before.parent && after.parent ? { was: names.task(before.parent) } : {}
			}],
			...set("kind", "type", capital(before.kind), capital(after.kind)),
			...set("priority", "priority", capital(before.priority), capital(after.priority)),
			...added("labels", before.labels, after.labels, names.label, ["Added label", "Removed label"]),
			...set("module", "module", before.module && names.module(before.module), after.module && names.module(after.module)),
			...set("due", "due date", before.due, after.due),
			...set("start", "start date", startOf(before), startOf(after)),
			...repeatChanged(before.repeat, after.repeat),
			...after.scheduled.filter(({ by, for: at }) => !before.scheduled.some((timer) => timer.by === by && timer.for === at)).map((timer) => ({ text: `Set a timer for ${pastMoment(timer.for)}` })),
			...added("links", before.links, after.links, ({ kind, task }) => `“${RELATED[kind]} ${names.task(task)}”`, link),
			...added("refs", before.refs, after.refs, refName, link),
			...filesChanged(before.files, after.files),
			...notesChanged(before.notes, after.notes),
			...set("doneWhen", "done when", before.doneWhen, after.doneWhen),
			...set("evidence", "evidence", before.evidence, after.evidence),
			...waited[0] === waited[1] ? [] : [{
				field: "waiting",
				text: waited[1] ? `Waiting for ${waited[1]}` : "Cleared waiting for",
				...waited[0] ? { was: waited[0] } : {}
			}],
			...before.archived === after.archived ? [] : [{ text: after.archived ? "Archived it" : "Restored it" }]
		];
	}

// src/ui/Chat.tsx
	function useStarted(thread) {
		const { board } = usePage();
		const [found, setFound] = react$1.useState();
		react$1.useEffect(() => {
			if (!thread) return;
			let left = false;
			const say = (is) => {
				if (!left) setFound({
					thread,
					is
				});
			};
			board.hasMessage(thread).then(say, () => say(true));
			return () => {
				left = true;
			};
		}, [board, thread]);
		if (!thread) return false;
		return found?.thread === thread ? found.is : void 0;
	}
	function Chat({ task }) {
		const { board, channel, conversation, session, ui } = usePage();
		const { person } = useMembers();
		const { startChat } = useChanges();
		const [starting, setStarting] = react$1.useState(false);
		const { thread } = task;
		const started = useStarted(thread);
		const { Workspace } = conversation.ui;
		if (started === void 0 || starting) return /* @__PURE__ */ react$1.createElement("p", { className: "cht-hint cht-details" }, starting ? "Starting…" : "Loading…");
		if (thread && started && Workspace) return /* @__PURE__ */ react$1.createElement("div", { className: "cht-chat" }, /* @__PURE__ */ react$1.createElement(Workspace, {
			composerDefault: task.assignees.find((who) => person(who).agent),
			embedded: true,
			id: `task:${task.id}`,
			key: thread,
			label: `Chat about #${task.number}`,
			scope: session.scope,
			session,
			target: {
				channelId: channel,
				threadId: thread
			}
		}));
		const mayStart = board.can("editTasks") && !task.newer && !!session.messages;
		return /* @__PURE__ */ react$1.createElement("div", { className: "cht-no-chat" }, /* @__PURE__ */ react$1.createElement(ui.EmptyState, {
			action: mayStart ? /* @__PURE__ */ react$1.createElement(ui.Button, {
				onClick: () => {
					setStarting(true);
					startChat(task).finally(() => setStarting(false));
				},
				size: "sm",
				variant: "prominent"
			}, "Start chat") : void 0,
			description: mayStart ? "Starting a chat will post this task to the channel, without notifying anyone." : "Anyone who can edit tasks can start a chat.",
			frame: "none",
			icon: /* @__PURE__ */ react$1.createElement(Icon, {
				name: "chat",
				size: 24
			}),
			title: thread ? "This chat was deleted" : "No messages yet"
		}));
	}

// src/ui/Files.tsx
	const SAVING_MS = 6e4;
	function Download({ children, className, file, hint = "" }) {
		const { session } = usePage();
		const { attempt } = useChanges();
		const [busy, setBusy] = react$1.useState(false);
		const source = session.media(file.url);
		const save = async () => {
			const answer = source ? await fetch(source).catch(() => void 0) : void 0;
			if (!answer?.ok) throw new Error(`Unable to download ${file.name}.`);
			const address = URL.createObjectURL(await answer.blob());
			const link = document.createElement("a");
			link.href = address;
			link.download = file.name;
			link.click();
			setTimeout(() => URL.revokeObjectURL(address), SAVING_MS);
		};
		return /* @__PURE__ */ react$1.createElement(Hint, { text: hint }, /* @__PURE__ */ react$1.createElement("button", {
			"aria-busy": busy,
			"aria-label": `Download ${file.name}, ${sizeText(file.size)}`,
			className,
			disabled: busy,
			onClick: async () => {
				setBusy(true);
				await attempt(save);
				setBusy(false);
			},
			type: "button"
		}, children));
	}
	function Remove({ file, onRemove }) {
		return /* @__PURE__ */ react$1.createElement(Hint, { text: "Remove" }, /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": `Remove file: ${file.name}`,
			className: "cht-small-tool",
			onClick: onRemove,
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "x",
			size: 14
		})));
	}
	function Picture({ file, onRemove }) {
		const { conversation, session } = usePage();
		const { ImageViewer } = conversation.ui;
		const [open, setOpen] = react$1.useState(false);
		return /* @__PURE__ */ react$1.createElement("div", { className: "cht-picture" }, /* @__PURE__ */ react$1.createElement(Hint, { text: `${file.name} · ${sizeText(file.size)}` }, /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": `Open ${file.name}`,
			className: "cht-picture-open",
			onClick: () => setOpen(true),
			type: "button"
		}, /* @__PURE__ */ react$1.createElement("img", {
			alt: "",
			loading: "lazy",
			src: session.media(file.url, "small")
		}))), /* @__PURE__ */ react$1.createElement("span", { className: "cht-picture-tools" }, /* @__PURE__ */ react$1.createElement(Download, {
			className: "cht-small-tool",
			file,
			hint: "Download"
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "download",
			size: 14
		})), onRemove ? /* @__PURE__ */ react$1.createElement(Remove, {
			file,
			onRemove
		}) : null), open && ImageViewer ? /* @__PURE__ */ react$1.createElement(ImageViewer, {
			name: file.name,
			onClose: () => setOpen(false),
			src: file.url
		}) : null);
	}
	const OtherFile = ({ file, onRemove }) => /* @__PURE__ */ react$1.createElement("div", { className: "cht-file" }, /* @__PURE__ */ react$1.createElement(Download, {
		className: "cht-file-link",
		file
	}, /* @__PURE__ */ react$1.createElement(Icon, { name: "file" }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, file.name), /* @__PURE__ */ react$1.createElement("span", { className: "cht-file-size" }, sizeText(file.size)), /* @__PURE__ */ react$1.createElement("span", { className: "cht-space" }), /* @__PURE__ */ react$1.createElement(Icon, {
		name: "download",
		size: 14
	})), onRemove ? /* @__PURE__ */ react$1.createElement(Remove, {
		file,
		onRemove
	}) : null);
	function Sending({ upload, uploads }) {
		const { error, file, sent, state } = upload;
		const failed = state === "failed";
		return /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-file",
			"data-failed": failed || void 0
		}, /* @__PURE__ */ react$1.createElement("span", { className: "cht-file-link" }, /* @__PURE__ */ react$1.createElement(Icon, { name: "file" }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, file.name), /* @__PURE__ */ react$1.createElement("span", {
			className: "cht-file-size",
			role: "status"
		}, failed ? "Not added" : state === "waiting" ? "Waiting" : sent ? `Uploading ${Math.floor(sent * 100)}%` : "Uploading")), failed ? /* @__PURE__ */ react$1.createElement(Hint, { text: "Try again" }, /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": `Try again: ${file.name}`,
			className: "cht-small-tool",
			onClick: () => uploads.retry(upload),
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "retry",
			size: 14
		}))) : null, /* @__PURE__ */ react$1.createElement(Hint, { text: failed ? "Dismiss" : "Cancel upload" }, /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": `${failed ? "Dismiss" : "Cancel upload"}: ${file.name}`,
			className: "cht-small-tool",
			onClick: () => uploads.cancel(upload),
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "x",
			size: 14
		}))), error ? /* @__PURE__ */ react$1.createElement("p", null, error) : null);
	}
	function Files({ task, uploads }) {
		const { edit } = useChanges();
		const may = useMayEdit(task);
		const picker = react$1.useRef(null);
		if (!uploads && !task.files.length) return null;
		const props = (file) => ({
			file,
			onRemove: may ? () => void edit(task, { files: task.files.filter((one) => !isSameFile(one, file)) }) : void 0
		});
		const pictures = task.files.filter(isPicture);
		const others = task.files.filter((file) => !isPicture(file));
		return /* @__PURE__ */ react$1.createElement(Section, {
			action: uploads ? /* @__PURE__ */ react$1.createElement(Hint, { text: "Add files, or drop or paste them here" }, /* @__PURE__ */ react$1.createElement("button", {
				"aria-label": "Add files",
				className: "cht-small-tool",
				onClick: () => picker.current?.click(),
				type: "button"
			}, /* @__PURE__ */ react$1.createElement(Icon, {
				name: "plus",
				size: 14
			}))) : null,
			name: "Attachments"
		}, /* @__PURE__ */ react$1.createElement("input", {
			"aria-label": "Files to add",
			hidden: true,
			multiple: true,
			onChange: ({ currentTarget: input }) => {
				uploads?.add([...input.files ?? []]);
				input.value = "";
			},
			ref: picker,
			type: "file"
		}), pictures.length ? /* @__PURE__ */ react$1.createElement("div", { className: "cht-pictures" }, pictures.map((file) => /* @__PURE__ */ react$1.createElement(Picture, {
			key: `${file.hash} ${file.name}`,
			...props(file)
		}))) : null, others.map((file) => /* @__PURE__ */ react$1.createElement(OtherFile, {
			key: `${file.hash} ${file.name}`,
			...props(file)
		})), uploads?.all.map((upload) => /* @__PURE__ */ react$1.createElement(Sending, {
			key: upload.id,
			upload,
			uploads
		})));
	}
	function named(file) {
		const [, extension] = /^image\.(\w+)$/.exec(file.name) ?? [];
		if (!extension) return file;
		const now = /* @__PURE__ */ new Date();
		const two = (part) => String(part).padStart(2, "0");
		const day = [
			now.getFullYear(),
			two(now.getMonth() + 1),
			two(now.getDate())
		];
		const time = [
			now.getHours(),
			now.getMinutes(),
			now.getSeconds()
		].map(two);
		const name = `Pasted image ${day.join("-")} ${time.join(".")}.${extension}`;
		return new File([file], name, { type: file.type });
	}
	const hasFiles = ({ dataTransfer }) => dataTransfer.types.includes("Files");
	function FileDrop({ children, className, uploads }) {
		const { ui } = usePage();
		const [over, setOver] = react$1.useState(false);
		const area = react$1.useRef(null);
		const latest = react$1.useRef(uploads);
		latest.current = uploads;
		react$1.useEffect(() => {
			const page = area.current?.closest(".cht-root");
			const paste = (event) => {
				const { clipboardData } = event;
				const files = [...clipboardData?.files ?? []];
				if (!latest.current || !files.length || event.defaultPrevented) return;
				const focused = document.activeElement;
				if (!focused || !page?.contains(focused)) return;
				if (focused.matches("input, textarea") && clipboardData?.types.includes("text/plain")) return;
				event.preventDefault();
				event.stopPropagation();
				latest.current.add(files.map(named));
			};
			document.addEventListener("paste", paste, true);
			return () => document.removeEventListener("paste", paste, true);
		}, []);
		return /* @__PURE__ */ react$1.createElement("div", {
			className,
			"data-own-drops": "",
			onDragLeave: ({ currentTarget, relatedTarget }) => {
				if (!currentTarget.contains(relatedTarget)) setOver(false);
			},
			onDragOver: (event) => {
				if (!uploads || !hasFiles(event)) return;
				event.preventDefault();
				event.dataTransfer.dropEffect = "copy";
				setOver(true);
			},
			onDrop: (event) => {
				setOver(false);
				if (!uploads || !hasFiles(event)) return;
				event.preventDefault();
				const { files, items } = event.dataTransfer;
				const folders = [...items].map((item) => item.webkitGetAsEntry?.()?.isDirectory);
				const chosen = [...files].filter((_, at) => !folders[at]);
				if (chosen.length < files.length) ui.toast({
					message: "Folders can't be added. Add their files, or a zip.",
					tone: "error"
				});
				if (chosen.length) uploads.add(chosen);
			},
			ref: area
		}, children, over ? /* @__PURE__ */ react$1.createElement("div", { className: "cht-drop" }, /* @__PURE__ */ react$1.createElement("p", null, "Drop to add to this task")) : null);
	}

// src/linkCards.ts
	const attempt = (ask) => {
		try {
			return ask();
		} catch {
			return;
		}
	};
	function cardFor(url, renderers) {
		if (!url.startsWith("buzz://") || !URL.canParse(url)) return void 0;
		const { hostname, searchParams } = new URL(url);
		const plugin = hostname === "plugin" ? searchParams.get("id") : void 0;
		const orderOf = ({ order = 0 }) => (typeof order === "number" ? order : attempt(() => order(url))) ?? 0;
		const [first] = renderers.filter((renderer) => (plugin === void 0 || renderer.pluginId === plugin) && attempt(() => renderer.matches(url))).sort((a, b) => orderOf(a) - orderOf(b) || (a.key < b.key ? -1 : 1));
		if (!first || first.status && attempt(first.status) !== "ready") return void 0;
		const sizes = attempt(() => first.sizes?.(url));
		return sizes?.large && !sizes.small ? void 0 : first;
	}

// src/ui/LinkCard.tsx
	const NO_CARDS = {
		snapshot: () => NONE$1,
		subscribe: () => () => {}
	};
	const NONE$1 = [];
	var Guard = class extends react$1.Component {
		state = { failed: false };
		static getDerivedStateFromError = () => ({ failed: true });
		render() {
			return this.state.failed ? this.props.instead : this.props.children;
		}
	};
	function Card({ card, instead, url }) {
		const { conversation, openBeside, session } = usePage();
		const { Markdown } = conversation.ui;
		const link = react$1.useRef(null);
		const [empty, setEmpty] = react$1.useState(false);
		const report = react$1.useCallback((content) => setEmpty(content === "empty"), []);
		if (empty) return instead;
		const open = () => {
			const shown = link.current?.querySelector("a");
			shown?.click();
			return !!shown;
		};
		const { component: Drawn } = card;
		return /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-link-card",
			onClick: ({ target }) => {
				if (target instanceof Element && !target.closest("a, button")) open();
			}
		}, /* @__PURE__ */ react$1.createElement(Drawn, {
			messageId: "",
			open,
			opener: {
				canOpen: () => true,
				open: (target) => openBeside(target) || open()
			},
			report,
			size: "small",
			url
		}), /* @__PURE__ */ react$1.createElement("span", {
			hidden: true,
			ref: link
		}, /* @__PURE__ */ react$1.createElement(Markdown, {
			content: `<${url}>`,
			session
		})));
	}
	function LinkCard({ instead, url }) {
		const { linkPreviews = NO_CARDS } = usePage().conversation;
		const card = cardFor(url, react$1.useSyncExternalStore(linkPreviews.subscribe, linkPreviews.snapshot));
		return card ? /* @__PURE__ */ react$1.createElement(Guard, {
			instead,
			key: `${card.key} ${card.revision} ${url}`
		}, /* @__PURE__ */ react$1.createElement(Card, {
			card,
			instead,
			url
		})) : instead;
	}

// src/ui/TaskMenu.tsx
	function FieldChoices({ field, task }) {
		const { state } = usePage();
		const { edit } = useChanges();
		switch (field) {
			case "Lane": return /* @__PURE__ */ react$1.createElement(LaneChoices, {
				onChange: (lane) => void edit(task, { lane }),
				value: laneFor(state.lanes, task).id
			});
			case "Assigned to": return /* @__PURE__ */ react$1.createElement(AssignChoices, { task });
			case "Priority": return /* @__PURE__ */ react$1.createElement(PriorityChoices, {
				onChoose: (priority) => void edit(task, { priority }),
				value: [task.priority]
			});
			case "Type": return /* @__PURE__ */ react$1.createElement(KindChoices, {
				onChoose: (kind) => void edit(task, { kind }),
				value: [task.kind]
			});
			case "Labels": return /* @__PURE__ */ react$1.createElement(LabelChoices, {
				onChange: (labels) => void edit(task, { labels }),
				value: task.labels
			});
			case "Module": return /* @__PURE__ */ react$1.createElement(ModuleChoices, {
				onChange: ([module]) => void edit(task, { module }),
				value: task.module ? [task.module] : []
			});
			case "Subtask of": return /* @__PURE__ */ react$1.createElement(ParentChoices, {
				onChange: (parent) => void edit(task, { parent }),
				task,
				value: task.parent
			});
			case "Start date": return /* @__PURE__ */ react$1.createElement(StartChoicesOf, { task });
			case "Due date": return /* @__PURE__ */ react$1.createElement(DueChoices, {
				from: isDeferred(task, state.lanes) ? dayOf(/* @__PURE__ */ new Date(task.start * 1e3)) : void 0,
				onChange: (due) => void edit(task, { due }),
				value: task.due
			});
			case "Repeats": return /* @__PURE__ */ react$1.createElement(RepeatChoicesOf, { task });
		}
	}
	function TaskActions({ onAsk, task }) {
		const { board, channel } = usePage();
		const { archive, copy } = useChanges();
		const mayArchive = board.can("editTasks") && !task.newer;
		const mayDelete = board.can("deleteTasks");
		return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "link",
			onSelect: () => void copy(linkTo({
				channel,
				task: task.id
			}), "Link copied.")
		}, "Copy link"), task.number ? /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "copy",
			onSelect: () => void copy(`#${task.number}`, `#${task.number} copied.`)
		}, "Copy ID") : null, mayArchive || mayDelete ? /* @__PURE__ */ react$1.createElement(MenuLine, null) : null, mayArchive ? /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: task.archived ? "restore" : "archive",
			onSelect: () => void archive(task, !task.archived)
		}, task.archived ? "Restore" : "Archive") : null, mayDelete ? /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "trash",
			onSelect: () => onAsk("delete", task),
			tone: "danger"
		}, "Delete task") : null);
	}
	function TaskMenu({ onAsk, task }) {
		const { board, families, openTask, state } = usePage();
		const { startNow } = useChanges();
		const [field, setField] = react$1.useState();
		if (field) return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "back",
			keepOpen: true,
			onSelect: () => setField(void 0)
		}, field), /* @__PURE__ */ react$1.createElement(MenuLine, null), /* @__PURE__ */ react$1.createElement(FieldChoices, {
			field,
			task
		}));
		const mayEdit = board.can("editTasks") && !task.newer;
		const isSplit = families.partsOf(task.id).length > 0;
		return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "task",
			onSelect: () => openTask(task.id)
		}, "Open"), mayEdit ? /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, isDeferred(task, state.lanes) ? /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "play",
			onSelect: () => void startNow(task)
		}, "Start now") : null, /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "pencil",
			onSelect: () => onAsk("rename", task)
		}, "Rename"), board.can("addTasks") && !families.parentOf(task.id) ? /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "stack",
			onSelect: () => onAsk("subtask", task)
		}, "Add subtask") : null, /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "plus",
			onSelect: () => onAsk("link", task)
		}, "Add link"), isUnfinished(laneFor(state.lanes, task)) ? /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "hourglass",
			onSelect: () => onAsk("waiting", task)
		}, "Waiting for") : null, /* @__PURE__ */ react$1.createElement(MenuLine, null), FIELDS.filter((name) => !isSplit || name !== "Subtask of").map((name) => /* @__PURE__ */ react$1.createElement(MenuItem, {
			key: name,
			more: true,
			onSelect: () => setField(name)
		}, name))) : null, /* @__PURE__ */ react$1.createElement(MenuLine, null), /* @__PURE__ */ react$1.createElement(TaskActions, {
			onAsk,
			task
		}));
	}

// src/pictures.ts
	const viewOf = ({ buffer, byteLength, byteOffset }) => new DataView(buffer, byteOffset, byteLength);
	function bareJpeg(bytes) {
		const view = viewOf(bytes);
		const kept = [bytes.subarray(0, 2)];
		let at = 2;
		while (at + 4 <= bytes.length) {
			const marker = view.getUint16(at);
			if (marker === 65498) break;
			const end = at + 2 + view.getUint16(at + 2);
			if (marker !== 65534 && (marker < 65504 || marker > 65519)) kept.push(bytes.subarray(at, end));
			at = end;
		}
		return [...kept, bytes.subarray(at)];
	}
	const DRAWS = /^([A-Z]...|tRNS|acTL|fcTL|fdAT)$/;
	function barePng(bytes) {
		const view = viewOf(bytes);
		const kept = [bytes.subarray(0, 8)];
		for (let at = 8; at + 12 <= bytes.length;) {
			const end = at + 12 + view.getUint32(at);
			const name = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
			if (DRAWS.test(name)) kept.push(bytes.subarray(at, end));
			at = end;
		}
		return kept;
	}
	async function bare(data) {
		const type = typeOf(data);
		if (type === "image/jpeg") return joined(bareJpeg(data));
		return type === "image/png" ? joined(barePng(data)) : data;
	}
	const joined = async (parts) => new Uint8Array(await new Blob(parts).arrayBuffer());

// src/ui/pictures.ts
	const MOST_PIXELS = 25e6;
	const MOVES = /acTL|ANIM/;
	async function cleanPicture(file) {
		if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
		const start = await file.slice(0, 65536).arrayBuffer();
		if (MOVES.test(new TextDecoder("latin1").decode(start))) return file;
		const image = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
			throw new Error("Unable to read this picture. It may be damaged.");
		});
		const { height, width } = image;
		const scale = Math.min(1, Math.sqrt(MOST_PIXELS / (width * height)));
		const canvas = document.createElement("canvas");
		canvas.width = Math.floor(width * scale);
		canvas.height = Math.floor(height * scale);
		canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
		image.close();
		const type = file.type === "image/jpeg" ? file.type : "image/png";
		const drawn = await new Promise((done) => canvas.toBlob(done, type, .95));
		if (!drawn) throw new Error("Unable to prepare this picture.");
		const bytes = new Uint8Array(await drawn.arrayBuffer());
		return new File([await bare(bytes)], file.name.replace(/\.webp$/i, ".png"), { type });
	}

// src/ui/uploads.ts
	const NONE = [];
	const uploads = /* @__PURE__ */ new Map();
	const listeners = /* @__PURE__ */ new Set();
	const subscribe = (listener) => {
		listeners.add(listener);
		return () => void listeners.delete(listener);
	};
	const set = (task, all) => {
		if (all.length) uploads.set(task, all);
		else uploads.delete(task);
		for (const listener of [...listeners]) listener();
	};
	const change = (task, id, to) => set(task, (uploads.get(task) ?? NONE).map((one) => one.id === id ? {
		...one,
		...to
	} : one));
	const drop = (task, id) => set(task, (uploads.get(task) ?? NONE).filter((one) => one.id !== id));
	let count = 0;
	let line = Promise.resolve();
	function useUploads(task) {
		const { board, channel, hold, session, ui } = usePage();
		const may = useMayEdit(task);
		const all = react$1.useSyncExternalStore(subscribe, () => uploads.get(task.id) ?? NONE);
		const { attachments } = session;
		if (!attachments || !may) return void 0;
		async function send({ file, id, stop }) {
			if (!attachments || stop.signal.aborted) return;
			try {
				if (!file.size) throw new Error("This file is empty.");
				change(task.id, id, { state: "sending" });
				const clean = await cleanPicture(file);
				const { dim, sha256, size, type, url } = await attachments.upload(clean, channel, stop.signal, (sent, total) => change(task.id, id, { sent: sent / total }));
				const newest = board.snapshot().tasks.find((one) => one.id === task.id);
				if (!newest) throw new Error("This task was deleted.");
				const added = {
					name: fileName(clean.name),
					url,
					type,
					size,
					hash: sha256,
					dim
				};
				await board.editTask(newest, { files: withFile(newest.files, added) });
				drop(task.id, id);
			} catch (reason) {
				if (!stop.signal.aborted) change(task.id, id, {
					state: "failed",
					error: messageOf(reason)
				});
			}
		}
		const start = (upload) => {
			const done = hold();
			line = line.then(() => send(upload)).finally(done);
		};
		const enqueue = (files) => {
			const added = files.map((file) => ({
				id: count++,
				file,
				state: "waiting",
				stop: new AbortController()
			}));
			set(task.id, [...uploads.get(task.id) ?? NONE, ...added]);
			added.forEach(start);
		};
		return {
			all,
			add(files) {
				const room = 20 - task.files.length - all.length;
				if (files.length > room) ui.toast({
					message: `File limit reached (${20} per task). Remove a file to add another.`,
					tone: "error"
				});
				enqueue(files.slice(0, Math.max(0, room)));
			},
			cancel({ id, stop }) {
				stop.abort();
				drop(task.id, id);
			},
			retry({ file, id }) {
				drop(task.id, id);
				enqueue([file]);
			}
		};
	}

// src/ui/TaskPanel.tsx
	function Field({ below, children, name, task }) {
		const may = useMayEdit(task);
		return /* @__PURE__ */ react$1.createElement(FieldRow, {
			below,
			choices: may ? /* @__PURE__ */ react$1.createElement(FieldChoices, {
				field: name,
				task
			}) : void 0,
			name
		}, children);
	}
	function useSeconds() {
		const [now, setNow] = react$1.useState(seconds);
		react$1.useEffect(() => {
			const timer = setInterval(() => setNow(seconds()), 15e3);
			return () => clearInterval(timer);
		}, []);
		return Math.max(now, seconds());
	}
	function StartLineOf({ task }) {
		const { viewer } = usePage();
		const { person } = useMembers();
		const { remind, startNow } = useChanges();
		const may = useMayEdit(task);
		const now = useSeconds();
		const { again, look, starting, text } = startLine(task, {
			isAgent: (pubkey) => person(pubkey).agent,
			name: (pubkey) => pubkey === viewer ? void 0 : person(pubkey).name
		}, now);
		return /* @__PURE__ */ react$1.createElement("div", { className: "cht-start" }, /* @__PURE__ */ react$1.createElement("span", {
			className: "cht-start-text",
			"data-start": look
		}, text, again && may ? /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, " ", /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-again",
			onClick: () => void remind(task),
			type: "button"
		}, "Ask again")) : null), may && !starting ? /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-control",
			onClick: () => void startNow(task),
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "play",
			size: 14
		}), "Start now") : null);
	}
	const TYPING_PAUSE_MS = 2e3;
	function Text({ begin, label, lines, name, placeholder, task }) {
		const { edit } = useChanges();
		const [opened] = react$1.useState(begin);
		const [typed, setTyped] = react$1.useState(opened);
		const over = react$1.useRef(task);
		const latest = react$1.useRef({
			edit,
			typed
		});
		latest.current = {
			edit,
			typed
		};
		const area = react$1.useRef(null);
		const value = typed ?? task[name];
		react$1.useLayoutEffect(() => {
			const element = area.current;
			if (!element) return;
			element.style.height = "auto";
			element.style.height = `${element.scrollHeight}px`;
		}, [value]);
		react$1.useLayoutEffect(() => {
			const end = opened?.length;
			if (end) area.current?.setSelectionRange(end, end);
		}, [opened]);
		const save = react$1.useCallback(async () => {
			const { edit, typed } = latest.current;
			if (typed === void 0) return;
			const text = lines === "one" ? typed.trim() : withoutEmptyItem(typed).trimEnd();
			const before = over.current;
			if (text === before[name].trimEnd()) return;
			if (name === "title" && !text) return;
			over.current = {
				...before,
				[name]: text
			};
			if (!await edit(before, { [name]: text }) && over.current[name] === text) over.current = before;
		}, [lines, name]);
		react$1.useEffect(() => {
			if (typed === void 0) return;
			const timer = setTimeout(() => void save(), TYPING_PAUSE_MS);
			return () => clearTimeout(timer);
		}, [typed, save]);
		react$1.useEffect(() => () => void save(), [save]);
		return /* @__PURE__ */ react$1.createElement("textarea", {
			"aria-label": label,
			className: `cht-text cht-text-${name}`,
			onBlur: () => {
				save();
				setTyped(void 0);
			},
			onChange: (event) => setTyped(event.target.value),
			onFocus: () => {
				over.current = task;
			},
			onKeyDown: (event) => {
				const field = event.currentTarget;
				const leave = () => field.closest("aside")?.focus();
				if (isEnter(event) && (lines === "one" || event.ctrlKey)) {
					event.preventDefault();
					leave();
				} else if (isEnter(event) && !event.shiftKey) {
					const { selectionEnd, selectionStart, value } = field;
					const next = selectionStart === selectionEnd && onEnter(value, selectionStart);
					if (next) {
						event.preventDefault();
						field.setSelectionRange(next.from, next.to);
						document.execCommand(next.text ? "insertText" : "delete", false, next.text);
					}
				}
				onEscape(leave)(event);
			},
			placeholder,
			ref: area,
			rows: 1,
			value
		});
	}
	const NEAR_PX = 12;
	function isOn(box, { clientX, clientY, target }) {
		const { height, left, top, width } = box.getBoundingClientRect();
		return box === target || Math.abs(clientX - left - width / 2) <= NEAR_PX && Math.abs(clientY - top - height / 2) <= NEAR_PX;
	}
	function ShownNotes({ task }) {
		const { board, conversation, families, session } = usePage();
		const { Markdown } = conversation.ui;
		const { tick } = useChanges();
		const may = useMayEdit(task);
		const maySplit = may && board.can("addTasks") && !families.parentOf(task.id);
		const { notes } = task;
		const items = react$1.useMemo(() => itemsIn(notes), [notes]);
		const shown = react$1.useRef(null);
		react$1.useLayoutEffect(() => {
			const element = shown.current;
			if (!element || !may) return;
			const switchOn = () => {
				const all = [...element.querySelectorAll("input")];
				for (const [at, box] of all.entries()) {
					box.disabled = all.length !== items.length;
					box.setAttribute("aria-label", items[at]?.text ?? "");
				}
			};
			switchOn();
			const drawn = new MutationObserver(switchOn);
			drawn.observe(element, {
				childList: true,
				subtree: true
			});
			return () => drawn.disconnect();
		}, [items, may]);
		return /* @__PURE__ */ react$1.createElement("div", {
			onClick: (event) => {
				const boxes = [...event.currentTarget.querySelectorAll("input")];
				const item = items[boxes.findIndex((box) => !box.disabled && isOn(box, event))];
				if (!item) return;
				event.stopPropagation();
				tick(task, item);
			},
			ref: shown
		}, /* @__PURE__ */ react$1.createElement(Markdown, {
			content: notes,
			scale: "message",
			session
		}), maySplit ? /* @__PURE__ */ react$1.createElement(SplitButtons, {
			items,
			notes: shown,
			task
		}) : null);
	}
	function SplitButtons({ items, notes, task }) {
		const { split } = useChanges();
		const [places, setPlaces] = react$1.useState([]);
		const [over, setOver] = react$1.useState();
		const [busy, setBusy] = react$1.useState(false);
		react$1.useEffect(() => {
			const element = notes.current;
			if (!element) return;
			const boxes = () => [...element.querySelectorAll("input[type=checkbox]")];
			const measure = () => {
				const { top } = element.getBoundingClientRect();
				const found = boxes().map((box) => {
					const { height, top: its } = box.getBoundingClientRect();
					return Math.round(its + height / 2 - top);
				});
				setPlaces((old) => String(old) === String(found) ? old : found);
			};
			const point = ({ clientY }) => setOver(boxes().map((box) => (box.closest("li") ?? box).getBoundingClientRect()).findLastIndex(({ bottom, top }) => clientY >= top && clientY <= bottom));
			const leave = () => setOver(void 0);
			measure();
			const resized = new ResizeObserver(measure);
			resized.observe(element);
			const drawn = new MutationObserver(measure);
			drawn.observe(element, {
				childList: true,
				subtree: true
			});
			element.addEventListener("pointermove", point);
			element.addEventListener("pointerleave", leave);
			return () => {
				resized.disconnect();
				drawn.disconnect();
				element.removeEventListener("pointermove", point);
				element.removeEventListener("pointerleave", leave);
			};
		}, [notes]);
		if (places.length !== items.length) return null;
		return items.map((item, at) => item.done ? null : /* @__PURE__ */ react$1.createElement("span", {
			className: "cht-split",
			"data-over": over === at || void 0,
			key: item.at,
			style: { top: places[at] }
		}, /* @__PURE__ */ react$1.createElement(Hint, { text: "Turn into a subtask" }, /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": `Turn into a subtask: ${item.text}`,
			className: "cht-small-tool",
			disabled: busy,
			onClick: (event) => {
				event.stopPropagation();
				setBusy(true);
				split(task, item).then(() => setBusy(false));
			},
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "stack",
			size: 14
		})))));
	}
	function Notes({ task }) {
		const [editing, setEditing] = react$1.useState(false);
		if (!useMayEdit(task)) return task.notes ? /* @__PURE__ */ react$1.createElement(Section, { name: "Notes" }, /* @__PURE__ */ react$1.createElement("div", { className: "cht-notes" }, /* @__PURE__ */ react$1.createElement(ShownNotes, { task }))) : null;
		return /* @__PURE__ */ react$1.createElement(Section, {
			action: /* @__PURE__ */ react$1.createElement(Hint, { text: "Add checklist item" }, /* @__PURE__ */ react$1.createElement("button", {
				"aria-label": "Add checklist item",
				className: "cht-small-tool",
				onClick: () => setEditing("item"),
				type: "button"
			}, /* @__PURE__ */ react$1.createElement(Icon, {
				name: "checkbox",
				size: 14
			}))),
			name: "Notes"
		}, editing || !task.notes ? /* @__PURE__ */ react$1.createElement("div", {
			onBlur: () => setEditing(false),
			onFocus: () => setEditing((as) => as || "text"),
			ref: (box) => {
				if (editing) box?.querySelector("textarea")?.focus();
			}
		}, /* @__PURE__ */ react$1.createElement(Text, {
			begin: editing === "item" ? withNewItem(task.notes) : void 0,
			key: editing === "item" ? "item" : "text",
			label: "Notes",
			lines: "many",
			name: "notes",
			placeholder: "Add notes…",
			task
		})) : /* @__PURE__ */ react$1.createElement("div", {
			"aria-label": "Edit notes",
			className: "cht-notes",
			onClick: (event) => {
				if (!event.target.closest("a, button, input")) setEditing("text");
			},
			onKeyDown: (event) => {
				if (event.target !== event.currentTarget || event.key !== "Enter") return;
				event.preventDefault();
				setEditing("text");
			},
			role: "button",
			tabIndex: 0
		}, /* @__PURE__ */ react$1.createElement(ShownNotes, { task })));
	}
	function Line({ hint, label, name, task }) {
		const may = useMayEdit(task);
		if (!may && !task[name]) return null;
		return /* @__PURE__ */ react$1.createElement(Section, { name: label }, may ? /* @__PURE__ */ react$1.createElement(Text, {
			label,
			lines: "one",
			name,
			placeholder: hint,
			task
		}) : /* @__PURE__ */ react$1.createElement("p", { className: "cht-text" }, task[name]));
	}
	function PersonChoice({ onChoose, person }) {
		const close = useCloseMenu();
		return /* @__PURE__ */ react$1.createElement(PeopleChoices, {
			myself: "Me",
			onChange: (chosen) => {
				onChoose(chosen.find((one) => one !== person));
				close();
			},
			value: person ? [person] : []
		});
	}
	function WaitForm({ onClose, task }) {
		const { state, ui, viewer } = usePage();
		const { person } = useMembers();
		const { wait } = useChanges();
		const [who, setWho] = react$1.useState(task.waiting?.person);
		const [reason, setReason] = react$1.useState(task.waiting?.reason ?? "");
		const [saving, setSaving] = react$1.useState(false);
		const form = react$1.useRef(null);
		react$1.useEffect(() => {
			form.current?.querySelector("input")?.focus();
		}, []);
		const save = async () => {
			setSaving(true);
			const saved = await wait(task, {
				person: who,
				reason: reason.trim(),
				by: viewer
			});
			setSaving(false);
			if (saved) onClose();
		};
		return /* @__PURE__ */ react$1.createElement("form", {
			className: "cht-panel-form",
			onKeyDown: onEscape(onClose),
			onSubmit: (event) => {
				event.preventDefault();
				if (reason.trim() && !saving) save();
			},
			ref: form
		}, /* @__PURE__ */ react$1.createElement("span", { className: "cht-link-types" }, /* @__PURE__ */ react$1.createElement(Menu, {
			className: "cht-pill",
			label: "Who it waits for",
			trigger: who ? /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(Face, { person: person(who) }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, who === viewer ? "Me" : person(who).name)) : /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(Icon, {
				name: "user",
				size: 14
			}), "Choose a person (optional)")
		}, /* @__PURE__ */ react$1.createElement(PersonChoice, {
			onChoose: setWho,
			person: who
		}))), /* @__PURE__ */ react$1.createElement("div", { className: "cht-link-field" }, /* @__PURE__ */ react$1.createElement(ui.Input, {
			"aria-label": "What is needed",
			maxLength: 200,
			onValueChange: setReason,
			placeholder: "What is this task waiting for?",
			value: reason
		}), /* @__PURE__ */ react$1.createElement(ui.Button, {
			disabled: !reason.trim(),
			loading: saving,
			size: "sm",
			type: "submit"
		}, task.waiting ? "Save" : "Set")), /* @__PURE__ */ react$1.createElement("p", { className: "cht-hint" }, !who ? "Pick the channel member it's waiting on. Leave empty if it's waiting on something outside the channel." : who === viewer ? "The task shows in red for you." : `${person(who).name} will be asked in the ${state.solo ? "" : "task's "}chat.`));
	}
	function WaitingNote({ task }) {
		const { state, ui, viewer } = usePage();
		const { person } = useMembers();
		const { reply } = useChanges();
		const [text, setText] = react$1.useState("");
		const [sending, setSending] = react$1.useState(false);
		const mine = useWaitsForMe()(task);
		const asker = task.waiting?.by ?? "";
		const answers = mine && asker !== viewer && state.roster.has(asker) && !task.newer && !state.archived;
		const send = async () => {
			setSending(true);
			if (await reply(task, text.trim())) setText("");
			setSending(false);
		};
		return /* @__PURE__ */ react$1.createElement(Waits, { task }, (title, reason) => /* @__PURE__ */ react$1.createElement("section", {
			"aria-label": "Waiting",
			className: "cht-waiting-note",
			"data-waiting": mine || void 0
		}, /* @__PURE__ */ react$1.createElement("h3", null, title), /* @__PURE__ */ react$1.createElement("p", null, reason), answers ? /* @__PURE__ */ react$1.createElement("form", {
			className: "cht-link-field",
			onSubmit: (event) => {
				event.preventDefault();
				if (text.trim() && !sending) send();
			}
		}, /* @__PURE__ */ react$1.createElement(ui.Input, {
			"aria-label": "Reply",
			onValueChange: setText,
			placeholder: `Reply to ${person(asker).name}`,
			value: text
		}), /* @__PURE__ */ react$1.createElement(ui.Button, {
			disabled: !text.trim(),
			loading: sending,
			size: "sm",
			type: "submit",
			variant: "prominent"
		}, "Reply")) : null));
	}
	function WaitingField({ onEdit, task }) {
		const { viewer } = usePage();
		const { person } = useMembers();
		const { wait } = useChanges();
		const { waiting } = task;
		const who = waiting?.person;
		return /* @__PURE__ */ react$1.createElement("div", { className: "cht-field" }, /* @__PURE__ */ react$1.createElement("span", { className: "cht-field-name" }, /* @__PURE__ */ react$1.createElement(Icon, { name: "hourglass" }), "Waiting for"), /* @__PURE__ */ react$1.createElement("span", { className: "cht-value cht-one-line" }, /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": "Waiting for",
			className: "cht-control",
			onClick: onEdit,
			type: "button"
		}, who ? /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(Face, { person: person(who) }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, who === viewer ? "Me" : person(who).name)) : /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, waiting?.reason ?? "None")), waiting ? /* @__PURE__ */ react$1.createElement(Hint, { text: "Clear" }, /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": "Clear waiting for",
			className: "cht-small-tool",
			onClick: () => void wait(task, void 0),
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "x",
			size: 14
		}))) : null));
	}
	function Subtasks({ adding, onAdding, task }) {
		const { board, families, openTask, state, ui } = usePage();
		const { addPart, edit } = useChanges();
		const may = useMayEdit(task);
		const [title, setTitle] = react$1.useState("");
		const field = react$1.useRef(null);
		const mayAdd = may && board.can("addTasks");
		react$1.useEffect(() => {
			if (adding) field.current?.querySelector("input")?.focus();
		}, [adding]);
		const parts = families.partsOf(task.id).filter(({ archived }) => !archived);
		if (families.parentOf(task.id) || !parts.length && !mayAdd) return null;
		const { all, done } = progressOf(parts, state.lanes);
		const add = async () => {
			const wanted = title.trim();
			if (!wanted) return;
			setTitle("");
			if (!await addPart(task, { title: wanted })) setTitle((typed) => typed || wanted);
		};
		return /* @__PURE__ */ react$1.createElement(Section, {
			action: mayAdd ? /* @__PURE__ */ react$1.createElement("button", {
				"aria-expanded": adding,
				"aria-label": adding ? "Cancel subtask" : "Add subtask",
				className: "cht-small-tool",
				onClick: () => onAdding(!adding),
				type: "button"
			}, /* @__PURE__ */ react$1.createElement(Icon, {
				name: adding ? "x" : "plus",
				size: 14
			})) : null,
			about: all && !state.partial ? `${done} of ${all} done` : void 0,
			name: "Subtasks"
		}, parts.map((part) => /* @__PURE__ */ react$1.createElement(PartRow, {
			key: part.id,
			onOpen: () => openTask(part.id),
			onRemove: may && !part.newer ? () => void edit(part, { parent: void 0 }) : void 0,
			part
		})), mayAdd && adding ? /* @__PURE__ */ react$1.createElement("form", {
			className: "cht-add-subtask",
			onKeyDown: onEscape(() => {
				setTitle("");
				onAdding(false);
			}),
			onSubmit: (event) => {
				event.preventDefault();
				add();
			},
			ref: field
		}, /* @__PURE__ */ react$1.createElement(ui.Input, {
			"aria-label": "New subtask",
			onValueChange: setTitle,
			placeholder: "Add subtask…",
			value: title
		})) : null);
	}
	function PartRow({ onOpen, onRemove, part }) {
		const { state } = usePage();
		const lane = laneFor(state.lanes, part);
		const people = part.assignees.length ? /* @__PURE__ */ react$1.createElement(Faces, { pubkeys: part.assignees }) : null;
		return /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-subtask",
			"data-done": !isUnfinished(lane) || void 0
		}, /* @__PURE__ */ react$1.createElement(Hint, { text: lane.name }, /* @__PURE__ */ react$1.createElement("span", { className: "cht-subtask-lane" }, /* @__PURE__ */ react$1.createElement(LaneMark, { type: lane.type }))), /* @__PURE__ */ react$1.createElement("span", { className: "cht-row-id" }, "#", part.number), /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-link-task",
			onClick: onOpen,
			type: "button"
		}, part.title), onRemove ? /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(Menu, {
			align: "end",
			className: "cht-subtask-who",
			label: `Assign #${part.number}`,
			trigger: people ?? /* @__PURE__ */ react$1.createElement(Icon, {
				name: "userPlus",
				size: 12
			})
		}, /* @__PURE__ */ react$1.createElement(AssignChoices, { task: part })), /* @__PURE__ */ react$1.createElement(Hint, { text: "Make it a separate task" }, /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": `Make #${part.number} a separate task`,
			className: "cht-small-tool",
			onClick: onRemove,
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "x",
			size: 14
		})))) : people);
	}
	const LINK_TYPES = ["address", ...RELATIONS];
	const RESULTS = 8;
	function AddLink({ onClose, task }) {
		const { state, ui } = usePage();
		const { edit } = useChanges();
		const names = useNames();
		const [type, setType] = react$1.useState("address");
		const [text, setText] = react$1.useState("");
		const [saving, setSaving] = react$1.useState(false);
		const form = react$1.useRef(null);
		react$1.useEffect(() => {
			form.current?.querySelector("input")?.focus();
		}, [type]);
		const linked = relationsOf(task, state.tasks);
		const found = type === "address" ? [] : state.tasks.filter((other) => other.id !== task.id && !other.archived && !linked.some((link) => link.kind === type && link.task === other.id) && isFound(other, text)).slice(0, RESULTS);
		const ref = type === "address" ? refOf(text) : void 0;
		const save = async (changes) => {
			setSaving(true);
			const saved = await edit(task, changes);
			setSaving(false);
			if (saved) onClose();
		};
		const toTask = (other) => {
			if (type !== "address") save({ links: [...task.links, {
				kind: type,
				task: other
			}] });
		};
		return /* @__PURE__ */ react$1.createElement("form", {
			className: "cht-panel-form cht-add-link",
			onKeyDown: onEscape(onClose),
			onSubmit: (event) => {
				event.preventDefault();
				const [first] = found;
				if (saving) return;
				if (first && text.trim()) toTask(first.id);
				if (!ref) return;
				if (task.refs.some(({ key }) => key === ref.key)) onClose();
				else save({ refs: [...task.refs, ref] });
			},
			ref: form
		}, /* @__PURE__ */ react$1.createElement("span", { className: "cht-link-types" }, LINK_TYPES.map((each) => /* @__PURE__ */ react$1.createElement("button", {
			"aria-pressed": each === type,
			className: "cht-pill",
			key: each,
			onClick: () => setType(each),
			type: "button"
		}, each === "address" ? "Link" : RELATED[each]))), /* @__PURE__ */ react$1.createElement("div", { className: "cht-link-field" }, /* @__PURE__ */ react$1.createElement(ui.Input, {
			"aria-label": type === "address" ? "Address" : "Search tasks",
			onValueChange: setText,
			placeholder: type === "address" ? "https://… or buzz://…" : "Search tasks",
			value: text
		}), type === "address" ? /* @__PURE__ */ react$1.createElement(ui.Button, {
			disabled: !ref,
			loading: saving,
			size: "sm",
			type: "submit"
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "plus",
			size: 14
		}), "Add") : null), type === "address" ? /* @__PURE__ */ react$1.createElement("p", { className: "cht-hint" }, "A web address, or a Buzz link to a message, commit, review or file.") : /* @__PURE__ */ react$1.createElement("div", null, found.map((other) => /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-found-task",
			disabled: saving,
			key: other.id,
			onClick: () => toTask(other.id),
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(KindMark, { kind: other.kind }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, names.task(other.id)))), found.length ? null : /* @__PURE__ */ react$1.createElement("p", { className: "cht-hint" }, "No matching tasks.")));
	}
	const REVIEW = {
		open: {
			icon: "reviewOpen",
			name: "Open"
		},
		draft: {
			icon: "reviewDraft",
			name: "Draft"
		},
		merged: {
			icon: "reviewMerged",
			name: "Merged"
		},
		closed: {
			icon: "reviewClosed",
			name: "Closed"
		}
	};
	const linkText = (address, title) => title ? `[${title.replace(/[!-/:-@[-`{-~]/g, "\\$&")}](<${address}>)` : `<${address}>`;
	const LinkKind = ({ kind, review }) => /* @__PURE__ */ react$1.createElement("span", { className: "cht-link-kind" }, kind, review ? /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement("span", { "aria-hidden": "true" }, "·"), /* @__PURE__ */ react$1.createElement("span", {
		className: "cht-review",
		"data-review": review
	}, /* @__PURE__ */ react$1.createElement(Icon, {
		name: REVIEW[review].icon,
		size: 12
	}), REVIEW[review].name)) : null);
	function Links({ adding, onAdding, task }) {
		const { conversation, openTask, session, state } = usePage();
		const { Markdown } = conversation.ui;
		const { edit } = useChanges();
		const names = useNames();
		const may = useMayEdit(task);
		const relations = relationsOf(task, state.tasks);
		const reviews = useReviews(task.refs);
		if (!may && !relations.length && !task.refs.length) return null;
		const row = (key, kind, text, content, remove) => /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-link-row",
			key
		}, /* @__PURE__ */ react$1.createElement("div", null, content), may ? /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": `Remove link: ${kind} ${text}`,
			className: "cht-small-tool",
			onClick: remove,
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "x",
			size: 14
		})) : null);
		return /* @__PURE__ */ react$1.createElement(Section, {
			action: may ? /* @__PURE__ */ react$1.createElement("button", {
				"aria-expanded": adding,
				"aria-label": adding ? "Cancel link" : "Add link",
				className: "cht-small-tool",
				onClick: () => onAdding(!adding),
				type: "button"
			}, /* @__PURE__ */ react$1.createElement(Icon, {
				name: adding ? "x" : "plus",
				size: 14
			})) : null,
			name: "Links"
		}, may && adding ? /* @__PURE__ */ react$1.createElement(AddLink, {
			onClose: () => onAdding(false),
			task
		}) : null, relations.map((relation) => {
			const { kind, task: id } = relation;
			const name = names.task(id);
			return row(`${kind} ${id}`, RELATED[kind], name, /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(LinkKind, { kind: RELATED[kind] }), state.tasks.some((other) => other.id === id) ? /* @__PURE__ */ react$1.createElement("button", {
				className: "cht-link-task",
				onClick: () => openTask(id),
				type: "button"
			}, name) : /* @__PURE__ */ react$1.createElement("span", { className: "cht-none" }, state.partial ? "A finished task" : "A deleted task")), () => {
				for (const { links, task: from } of unlinked(task, relation, state.tasks)) edit(from, { links });
			});
		}), task.refs.map((ref) => {
			const address = addressOf(ref);
			const id = reviewIn(ref)?.id;
			const review = id ? reviews.get(id) : void 0;
			const kind = id ? "Review" : "Link";
			const plain = /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(LinkKind, {
				kind,
				review: review?.state
			}), id && !reviews.has(id) ? /* @__PURE__ */ react$1.createElement("span", { className: "cht-none" }, "Loading review…") : address ? /* @__PURE__ */ react$1.createElement("div", { className: "cht-address" }, /* @__PURE__ */ react$1.createElement(Markdown, {
				content: linkText(address, review?.title),
				scale: "message",
				session
			})) : /* @__PURE__ */ react$1.createElement("span", null, refName(ref)));
			return row(ref.key, kind, review?.title || refName(ref), address ? /* @__PURE__ */ react$1.createElement(LinkCard, {
				instead: plain,
				url: address
			}) : plain, () => void edit(task, { refs: task.refs.filter(({ key }) => key !== ref.key) }));
		}));
	}
	const timestamp = (at) => (/* @__PURE__ */ new Date(at * 1e3)).toLocaleString(void 0, {
		dateStyle: "medium",
		timeStyle: "short"
	});
	function Details(props) {
		const { id } = props.task;
		const [ticked, setTicked] = react$1.useState();
		const forAll = ticked === id;
		return /* @__PURE__ */ react$1.createElement(ForAllContext.Provider, { value: forAll }, /* @__PURE__ */ react$1.createElement(DetailsOf, {
			...props,
			forAll,
			onForAll: (on) => setTicked(on ? id : void 0)
		}));
	}
	function DetailsOf({ filling, forAll, onFill, onForAll, showNumber = (number) => /* @__PURE__ */ react$1.createElement("span", { className: "cht-id" }, number), task }) {
		const { families, session, state, ui } = usePage();
		const { archive } = useChanges();
		const isSplit = families.partsOf(task.id).length > 0;
		const creator = usePeople(session, task.createdBy ? [task.createdBy] : []);
		const may = useMayEdit(task);
		const uploads = useUploads(task);
		const lane = laneFor(state.lanes, task);
		const valueFor = useValues();
		const repeat = useRepeat(task);
		const number = task.number ? `#${task.number}` : "No number";
		const waitForm = may && filling === "waiting" ? /* @__PURE__ */ react$1.createElement(Section, {
			action: /* @__PURE__ */ react$1.createElement("button", {
				"aria-label": "Cancel waiting for",
				className: "cht-small-tool",
				onClick: () => onFill(void 0),
				type: "button"
			}, /* @__PURE__ */ react$1.createElement(Icon, {
				name: "x",
				size: 14
			})),
			name: "Waiting for"
		}, /* @__PURE__ */ react$1.createElement(WaitForm, {
			onClose: () => onFill(void 0),
			task
		})) : null;
		return /* @__PURE__ */ react$1.createElement(FileDrop, {
			className: "cht-details",
			uploads
		}, showNumber(number), may ? /* @__PURE__ */ react$1.createElement(Text, {
			key: task.id,
			label: "Title",
			lines: "one",
			name: "title",
			placeholder: "Title",
			task
		}) : /* @__PURE__ */ react$1.createElement("h2", { className: "cht-text-title" }, task.title), task.archived ? /* @__PURE__ */ react$1.createElement("p", { className: "cht-archived-note" }, /* @__PURE__ */ react$1.createElement(Icon, { name: "archive" }), "Archived", /* @__PURE__ */ react$1.createElement("span", { className: "cht-space" }), may ? /* @__PURE__ */ react$1.createElement(ui.Button, {
			onClick: () => void archive(task, false),
			size: "sm",
			variant: "subtle"
		}, "Restore") : null) : null, task.newer ? /* @__PURE__ */ react$1.createElement("p", { className: "cht-hint" }, "A newer version of Channel Tasks saved this task. Update to change it.") : null, /* @__PURE__ */ react$1.createElement(WaitingNote, {
			key: `${task.id} waiting`,
			task
		}), /* @__PURE__ */ react$1.createElement(Field, {
			name: "Lane",
			task
		}, /* @__PURE__ */ react$1.createElement(LaneMark, { type: lane.type }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, task.status === "canceled" && lane.type !== "canceled" ? `${lane.name} (canceled)` : lane.name)), isSplit ? null : /* @__PURE__ */ react$1.createElement(Field, {
			name: "Subtask of",
			task
		}, valueFor("Subtask of", task)), [
			"Assigned to",
			"Type",
			"Priority",
			"Labels"
		].map((name) => /* @__PURE__ */ react$1.createElement(Field, {
			key: name,
			name,
			task
		}, valueFor(name, task))), /* @__PURE__ */ react$1.createElement(Field, {
			below: isDeferred(task, state.lanes) ? /* @__PURE__ */ react$1.createElement(StartLineOf, { task }) : null,
			name: "Start date",
			task
		}, valueFor("Start date", task)), /* @__PURE__ */ react$1.createElement(Field, {
			name: "Due date",
			task
		}, valueFor("Due date", task)), /* @__PURE__ */ react$1.createElement(Field, {
			below: /* @__PURE__ */ react$1.createElement(RepeatLines, {
				forAll,
				onForAll,
				task
			}),
			name: "Repeats",
			task
		}, valueFor("Repeats", {
			...task,
			repeat
		})), /* @__PURE__ */ react$1.createElement(Field, {
			name: "Module",
			task
		}, valueFor("Module", task)), may && isUnfinished(lane) ? waitForm ?? /* @__PURE__ */ react$1.createElement(WaitingField, {
			onEdit: () => onFill("waiting"),
			task
		}) : null, /* @__PURE__ */ react$1.createElement(Subtasks, {
			adding: filling === "subtask",
			onAdding: (on) => onFill(on ? "subtask" : void 0),
			task
		}), /* @__PURE__ */ react$1.createElement(Links, {
			adding: filling === "link",
			onAdding: (on) => onFill(on ? "link" : void 0),
			task
		}), /* @__PURE__ */ react$1.createElement(Files, {
			task,
			uploads
		}), /* @__PURE__ */ react$1.createElement(Line, {
			hint: "What finished looks like…",
			label: "Done when",
			name: "doneWhen",
			task
		}), lane.type === "done" || lane.type === "canceled" || task.evidence ? /* @__PURE__ */ react$1.createElement(Line, {
			hint: "Why it is finished…",
			label: "Evidence",
			name: "evidence",
			task
		}) : null, /* @__PURE__ */ react$1.createElement(Notes, {
			key: `${task.id} notes`,
			task
		}), /* @__PURE__ */ react$1.createElement("p", { className: "cht-created" }, "Created ", timestamp(task.createdAt), task.createdBy ? ` by ${creator(task.createdBy).name}` : null));
	}
	function History({ task }) {
		const { board, session } = usePage();
		const { edit, setStart, tell } = useChanges();
		const names = useNames();
		const may = useMayEdit(task);
		const [read, setRead] = react$1.useState();
		const [error, setError] = react$1.useState();
		const { id } = task;
		const version = task.head.id;
		react$1.useEffect(() => {
			let current = true;
			board.history(id).then((versions) => current && setRead(versions), (reason) => current && setError(messageOf(reason)));
			return () => {
				current = false;
			};
		}, [
			board,
			id,
			version
		]);
		const person = usePeople(session, [...new Set(read?.map(({ by }) => by))]);
		if (!read) return /* @__PURE__ */ react$1.createElement("p", { className: "cht-hint cht-details" }, error ?? "Loading…");
		const entries = read.map((entry, at) => ({
			...entry,
			changes: changesOf(read[at - 1]?.task, entry.task, names)
		})).filter(({ changes }) => changes.length).reverse();
		const putBack = async (then, field) => {
			if (field === "start") return void setStart(task, then.start);
			if (await edit(task, { [field]: then[field] }) && field === "assignees") tell(task, then.assignees.filter((one) => !task.assignees.includes(one)));
		};
		const since = /* @__PURE__ */ new Set();
		return /* @__PURE__ */ react$1.createElement("ol", { className: "cht-history" }, entries.map(({ at, by, changes, task: then }, index) => {
			const past = new Set(since);
			for (const { field } of changes) if (field) since.add(field);
			return /* @__PURE__ */ react$1.createElement("li", { key: entries.length - index }, /* @__PURE__ */ react$1.createElement(Face, { person: person(by) }), /* @__PURE__ */ react$1.createElement("div", null, /* @__PURE__ */ react$1.createElement("b", null, person(by).name), " ", /* @__PURE__ */ react$1.createElement("time", { dateTime: (/* @__PURE__ */ new Date(at * 1e3)).toISOString() }, timestamp(at)), changes.map(({ field, now, text, was }) => {
				const first = !!field && past.delete(field);
				return /* @__PURE__ */ react$1.createElement("div", {
					className: "cht-change",
					key: text
				}, /* @__PURE__ */ react$1.createElement("p", null, text), first && then && may ? /* @__PURE__ */ react$1.createElement("button", {
					"aria-label": `Restore this value: ${text}`,
					className: "cht-small-tool",
					onClick: () => void putBack(then, field),
					type: "button"
				}, /* @__PURE__ */ react$1.createElement(Icon, {
					name: "restore",
					size: 14
				})) : null, was ? /* @__PURE__ */ react$1.createElement("del", null, was) : null, now ? /* @__PURE__ */ react$1.createElement("ins", null, now) : null);
			})));
		}));
	}
	const TABS = [
		{
			icon: "details",
			name: "Details"
		},
		{
			icon: "chat",
			name: "Chat"
		},
		{
			icon: "history",
			name: "History"
		}
	];
	let current = "Details";
	const watching = /* @__PURE__ */ new Set();
	function showTab(tab) {
		current = tab;
		for (const changed of watching) changed();
	}
	const watchTab = (changed) => {
		watching.add(changed);
		return () => void watching.delete(changed);
	};
	function TaskPanel({ filling, handle, onAsk, onFill, showNumber, task }) {
		const { openTask, state } = usePage();
		const chosen = react$1.useSyncExternalStore(watchTab, () => current);
		const tab = state.solo && chosen === "Chat" ? "Details" : chosen;
		const close = () => openTask(void 0);
		return /* @__PURE__ */ react$1.createElement("aside", {
			"aria-label": `Task #${task.number}`,
			className: "cht-panel",
			tabIndex: -1,
			"data-beside": handle ? "" : void 0
		}, handle, /* @__PURE__ */ react$1.createElement("div", { className: "cht-panel-head" }, /* @__PURE__ */ react$1.createElement("span", { className: "cht-tabs" }, handle ? null : /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-back",
			onClick: close,
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, { name: "arrow" }), "Tasks"), TABS.filter(({ name }) => name !== "Chat" || !state.solo).map(({ icon, name }) => /* @__PURE__ */ react$1.createElement("button", {
			"aria-pressed": tab === name,
			key: name,
			onClick: () => showTab(name),
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, { name: icon }), name))), /* @__PURE__ */ react$1.createElement("span", { className: "cht-space" }), /* @__PURE__ */ react$1.createElement(Menu, {
			align: "end",
			className: "cht-tool",
			label: "Task actions",
			trigger: /* @__PURE__ */ react$1.createElement(Icon, { name: "dots" })
		}, /* @__PURE__ */ react$1.createElement(TaskActions, {
			onAsk,
			task
		})), handle ? /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": "Close task",
			className: "cht-tool",
			onClick: close,
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, { name: "x" })) : null), /* @__PURE__ */ react$1.createElement("div", { className: "cht-panel-body" }, tab === "Details" ? /* @__PURE__ */ react$1.createElement(Details, {
			filling,
			onFill,
			showNumber,
			task
		}) : tab === "Chat" ? /* @__PURE__ */ react$1.createElement(Chat, { task }) : /* @__PURE__ */ react$1.createElement(History, { task })));
	}

// src/ui/Overview.tsx
	const LISTED = 8;
	const PROGRESS = [
		"done",
		"doing",
		"todo",
		"backlog"
	];
	function Group({ children, icon, title }) {
		return /* @__PURE__ */ react$1.createElement("section", {
			"aria-label": title,
			className: "cht-group"
		}, /* @__PURE__ */ react$1.createElement("h2", null, /* @__PURE__ */ react$1.createElement(Icon, {
			name: icon,
			size: 18
		}), title), children);
	}
	const Nothing = ({ children }) => /* @__PURE__ */ react$1.createElement("p", { className: "cht-none" }, children);
	function Overview({ onRename, onShow, renaming, related, selected }) {
		const { state, today, viewer } = usePage();
		const { person } = useMembers();
		const { labels, lanes, modules, tasks } = state;
		const { count, dueSoon, finished, loads, open, overdue, progress, waiting } = react$1.useMemo(() => overviewOf(tasks, lanes, today), [
			tasks,
			lanes,
			today
		]);
		const waitsForMe = useWaitsForMe();
		const all = {
			done: count("done"),
			total: open + count("done")
		};
		const rows = (listed) => listed.slice(0, LISTED).map((task) => /* @__PURE__ */ react$1.createElement(Row, {
			key: task.id,
			onRename,
			renaming: task.id === renaming,
			related: related.has(task.id),
			selected: task.id === selected,
			task
		}));
		const people = [...loads.keys()].filter(Boolean).map(person).sort((a, b) => Number(b.pubkey === viewer) - Number(a.pubkey === viewer) || a.name.localeCompare(b.name));
		const part = (id, name, mark, has, filters) => {
			const { done, total } = progress(has);
			return /* @__PURE__ */ react$1.createElement("button", {
				className: "cht-part",
				key: id,
				onClick: () => onShow({ filters }),
				type: "button"
			}, /* @__PURE__ */ react$1.createElement("span", null, mark, /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, name), /* @__PURE__ */ react$1.createElement("small", null, done, "/", total)), /* @__PURE__ */ react$1.createElement("i", null, /* @__PURE__ */ react$1.createElement("b", { style: { width: `${percentOf({
				done,
				total
			})}%` } })));
		};
		const urgency = (task) => waitsForMe(task) ? 0 : task.waiting?.person ? 1 : 2;
		return /* @__PURE__ */ react$1.createElement("div", { className: "cht-overview" }, waiting.length ? /* @__PURE__ */ react$1.createElement(Group, {
			icon: "hourglass",
			title: "Waiting"
		}, /* @__PURE__ */ react$1.createElement("div", { className: "cht-rows cht-all-waiting" }, [...waiting].sort((a, b) => urgency(a) - urgency(b)).map((task) => /* @__PURE__ */ react$1.createElement(Row, {
			key: task.id,
			onRename,
			renaming: task.id === renaming,
			related: related.has(task.id),
			selected: task.id === selected,
			task,
			waiting: true
		})))) : null, /* @__PURE__ */ react$1.createElement("div", { className: "cht-numbers" }, /* @__PURE__ */ react$1.createElement(Tile, {
			mark: /* @__PURE__ */ react$1.createElement(LaneMark, { type: "todo" }),
			name: "Open",
			number: open,
			onPress: () => onShow({})
		}), /* @__PURE__ */ react$1.createElement(Tile, {
			mark: /* @__PURE__ */ react$1.createElement(LaneMark, { type: "doing" }),
			name: "In progress",
			number: count("doing"),
			onPress: () => onShow({ lane: "doing" }),
			tone: "doing"
		}), /* @__PURE__ */ react$1.createElement(Tile, {
			mark: /* @__PURE__ */ react$1.createElement(Icon, { name: "alert" }),
			name: "Overdue",
			number: overdue,
			onPress: () => onShow({ filters: { dues: ["overdue"] } }),
			tone: "overdue"
		}), /* @__PURE__ */ react$1.createElement(Tile, {
			mark: /* @__PURE__ */ react$1.createElement(LaneMark, { type: "done" }),
			name: "Done",
			number: count("done"),
			onPress: () => onShow({ lane: "done" }),
			tone: "done"
		})), /* @__PURE__ */ react$1.createElement(Group, {
			icon: "chart",
			title: "Progress"
		}, /* @__PURE__ */ react$1.createElement("div", {
			"aria-hidden": "true",
			className: "cht-progress"
		}, PROGRESS.filter(count).map((type) => /* @__PURE__ */ react$1.createElement("span", {
			"data-lane-type": type,
			key: type,
			style: { flexGrow: count(type) }
		}))), /* @__PURE__ */ react$1.createElement("div", { className: "cht-legend" }, PROGRESS.map((type) => /* @__PURE__ */ react$1.createElement("span", {
			"data-lane-type": type,
			key: type
		}, LANE_TYPE_NAME[type], " ", count(type))), /* @__PURE__ */ react$1.createElement("strong", null, percentOf(all), "% done"))), /* @__PURE__ */ react$1.createElement("div", { className: "cht-pair" }, /* @__PURE__ */ react$1.createElement(Group, {
			icon: "calendar",
			title: "Due soon"
		}, dueSoon.length ? /* @__PURE__ */ react$1.createElement("div", { className: "cht-rows" }, rows(dueSoon), dueSoon.length > LISTED ? /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-plain",
			onClick: () => onShow({ filters: { dues: ["overdue", "week"] } }),
			type: "button"
		}, dueSoon.length - LISTED, " more") : null) : /* @__PURE__ */ react$1.createElement(Nothing, null, "Nothing due in the next 7 days.")), /* @__PURE__ */ react$1.createElement(Group, {
			icon: "completed",
			title: "Recently completed"
		}, finished.length ? /* @__PURE__ */ react$1.createElement("div", { className: "cht-rows" }, rows(finished)) : /* @__PURE__ */ react$1.createElement(Nothing, null, "Nothing finished yet."))), /* @__PURE__ */ react$1.createElement(Group, {
			icon: "users",
			title: "Assigned tasks"
		}, open ? /* @__PURE__ */ react$1.createElement("div", { className: "cht-loads" }, [...people.map(({ pubkey }) => pubkey), ""].map((pubkey) => {
			const load = loads.get(pubkey);
			return load ? /* @__PURE__ */ react$1.createElement("button", {
				className: "cht-load",
				key: pubkey,
				onClick: () => onShow({ filters: { assignees: [pubkey] } }),
				type: "button"
			}, pubkey ? /* @__PURE__ */ react$1.createElement(Face, { person: person(pubkey) }) : /* @__PURE__ */ react$1.createElement("span", { className: "cht-nobody" }, /* @__PURE__ */ react$1.createElement(Icon, {
				name: "user",
				size: 14
			})), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, pubkey ? person(pubkey).name : "Unassigned"), /* @__PURE__ */ react$1.createElement("small", null, load.overdue ? /* @__PURE__ */ react$1.createElement("em", null, load.overdue, " overdue") : null, load.doing ? /* @__PURE__ */ react$1.createElement("span", null, load.doing, " in progress") : null), /* @__PURE__ */ react$1.createElement("strong", null, load.open, " open")) : null;
		})) : /* @__PURE__ */ react$1.createElement(Nothing, null, "No open tasks.")), /* @__PURE__ */ react$1.createElement("div", { className: "cht-pair" }, /* @__PURE__ */ react$1.createElement(Group, {
			icon: "tag",
			title: "Labels"
		}, labels.length ? /* @__PURE__ */ react$1.createElement("div", { className: "cht-rows" }, labels.map(({ color, id, name }) => part(id, name, /* @__PURE__ */ react$1.createElement(LabelDot, { color }), (task) => task.labels.includes(id), { labels: [id] }))) : /* @__PURE__ */ react$1.createElement(Nothing, null, "No labels yet.")), /* @__PURE__ */ react$1.createElement(Group, {
			icon: "module",
			title: "Modules"
		}, modules.some(({ archived }) => !archived) ? /* @__PURE__ */ react$1.createElement("div", { className: "cht-rows" }, modules.filter(({ archived }) => !archived).map(({ id, name }) => part(id, name, null, (task) => task.module === id, { modules: [id] }))) : /* @__PURE__ */ react$1.createElement(Nothing, null, "No modules yet."))));
	}
	function Tile({ mark, name, number, onPress, tone }) {
		return /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-number",
			onClick: onPress,
			type: "button"
		}, /* @__PURE__ */ react$1.createElement("span", { "data-tone": tone }, mark, name), /* @__PURE__ */ react$1.createElement("strong", null, number));
	}
	function Row({ onRename, renaming, related, selected, task, waiting = false }) {
		const { openTask, state } = usePage();
		const waitsForMe = useWaitsForMe();
		const open = isUnfinished(laneFor(state.lanes, task));
		return /* @__PURE__ */ react$1.createElement("div", {
			...presses(() => openTask(selected ? void 0 : task.id), void 0),
			className: "cht-task-row",
			"data-related": related || void 0,
			"data-selected": selected || void 0,
			"data-task": task.id,
			"data-waiting": waiting && waitsForMe(task) || void 0
		}, /* @__PURE__ */ react$1.createElement(KindTile, { kind: task.kind }), /* @__PURE__ */ react$1.createElement("span", { className: "cht-row-id" }, task.number ? `#${task.number}` : null), /* @__PURE__ */ react$1.createElement(Title, {
			...renaming ? { onRenamed: () => onRename(void 0) } : {},
			task
		}), waiting ? /* @__PURE__ */ react$1.createElement(WaitsLine, { task }) : null, open && task.priority !== "none" ? /* @__PURE__ */ react$1.createElement(PriorityMark, {
			priority: task.priority,
			size: 14
		}) : null, open ? /* @__PURE__ */ react$1.createElement(DueChip, { task }) : null, /* @__PURE__ */ react$1.createElement(Faces, { pubkeys: task.assignees }));
	}

// src/ui/Toolbar.tsx
	const HIDEABLE = ["backlog", "canceled"];
	const FIELD_NAME = {
		number: "ID",
		priority: "Priority",
		assignees: "Assigned to",
		start: "Start date",
		reviews: "Reviews",
		due: "Due date",
		checklist: "Progress",
		labels: "Labels",
		module: "Module",
		files: "File count"
	};
	const SWIMLANES_NAME = {
		none: "None",
		module: "Module",
		priority: "Priority",
		label: "Label"
	};
	const SWIMLANES_ICON = {
		none: /* @__PURE__ */ react$1.createElement(Icon, { name: "none" }),
		module: /* @__PURE__ */ react$1.createElement(Icon, { name: "module" }),
		priority: /* @__PURE__ */ react$1.createElement(PriorityBars, { priority: "high" }),
		label: /* @__PURE__ */ react$1.createElement(Icon, { name: "tag" })
	};
	const DENSITY_NAME = {
		comfortable: "Comfortable",
		compact: "Compact"
	};
	function OptionChoices({ option }) {
		const [display, setDisplay] = useDisplay();
		const choices = (key, names) => Object.keys(names).map((value) => /* @__PURE__ */ react$1.createElement(MenuItem, {
			checked: display[key] === value,
			key: value,
			onSelect: () => setDisplay({ [key]: value })
		}, names[value]));
		switch (option) {
			case "Show on cards": return CARD_FIELDS.map((field) => /* @__PURE__ */ react$1.createElement(MenuItem, {
				checked: !display.hiddenFields.includes(field),
				keepOpen: true,
				key: field,
				onSelect: () => setDisplay({ hiddenFields: toggled(display.hiddenFields, field) })
			}, FIELD_NAME[field]));
			case "Density": return choices("density", DENSITY_NAME);
			case "Done lanes show": return choices("doneWindow", DONE_NAME);
		}
	}
	const OPTIONS = [
		"Show on cards",
		"Density",
		"Done lanes show"
	];
	function DisplayOptions({ onArchived }) {
		const { board } = usePage();
		const [display, setDisplay] = useDisplay();
		const [option, setOption] = react$1.useState();
		if (option) return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "back",
			keepOpen: true,
			onSelect: () => setOption(void 0)
		}, option), /* @__PURE__ */ react$1.createElement(MenuLine, null), /* @__PURE__ */ react$1.createElement(OptionChoices, { option }));
		return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(MenuTitle, null, "Show lanes"), HIDEABLE.map((type) => /* @__PURE__ */ react$1.createElement(MenuItem, {
			checked: !display.hiddenLanes.includes(type),
			keepOpen: true,
			key: type,
			onSelect: () => setDisplay({ hiddenLanes: toggled(display.hiddenLanes, type) })
		}, /* @__PURE__ */ react$1.createElement(LaneMark, { type }), LANE_TYPE_NAME[type])), /* @__PURE__ */ react$1.createElement(MenuLine, null), OPTIONS.map((name) => /* @__PURE__ */ react$1.createElement(MenuItem, {
			key: name,
			more: true,
			onSelect: () => setOption(name)
		}, name)), /* @__PURE__ */ react$1.createElement(MenuLine, null), /* @__PURE__ */ react$1.createElement(MenuItem, {
			icon: "archive",
			onSelect: onArchived
		}, board.can("deleteTasks") ? "Archived / Deleted" : "Archived"));
	}
	function Toolbar$1({ onArchived, onNew, onPermissions, wide }) {
		const { board, channel } = usePage();
		const [{ filters, search }, setView] = useView(channel);
		const [display, setDisplay] = useDisplay();
		const { overview } = display;
		const shown = overview ? "overview" : wide ? display.layout : "list";
		const [pressed, setPressed] = react$1.useState(false);
		const tool = (name, label, pressed, onClick) => /* @__PURE__ */ react$1.createElement(Hint, { text: label }, /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": label,
			"aria-pressed": pressed,
			className: "cht-tool",
			onClick,
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, { name })));
		const choice = (icon, label, on, change) => /* @__PURE__ */ react$1.createElement(Hint, {
			key: label,
			text: label
		}, /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": label,
			"aria-pressed": on,
			onClick: () => setDisplay(change),
			type: "button"
		}, icon));
		const view = (name, label, change) => choice(/* @__PURE__ */ react$1.createElement(Icon, { name }), label, shown === name, change);
		return /* @__PURE__ */ react$1.createElement("div", { className: "cht-head" }, /* @__PURE__ */ react$1.createElement("span", { className: "cht-layouts" }, view("overview", "Overview", { overview: true }), wide ? view("kanban", "Kanban", {
			layout: "kanban",
			overview: false
		}) : null, view("list", "List", {
			...wide ? { layout: "list" } : {},
			overview: false
		})), shown === "kanban" ? /* @__PURE__ */ react$1.createElement("span", { className: "cht-layouts" }, SWIMLANES.map((by) => choice(SWIMLANES_ICON[by], `Swimlanes - ${SWIMLANES_NAME[by]}`, display.swimlanes === by, { swimlanes: by }))) : null, overview ? null : /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(Hint, { text: display.filters ? "Hide filters" : "Show filters" }, /* @__PURE__ */ react$1.createElement("button", {
			"aria-expanded": display.filters,
			"aria-label": "Filters",
			"aria-pressed": display.filters,
			className: "cht-tool cht-filters-button",
			"data-on": !display.filters && isFiltered(filters) || void 0,
			onClick: () => {
				setPressed(true);
				setDisplay({ filters: !display.filters });
			},
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, { name: "filter" }))), /* @__PURE__ */ react$1.createElement(Filters, {
			open: display.filters,
			slides: pressed
		})), /* @__PURE__ */ react$1.createElement("span", { className: "cht-tools" }, overview ? null : /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, tool("search", "Search tasks", search !== void 0, () => setView({ search: search === void 0 ? "" : void 0 })), /* @__PURE__ */ react$1.createElement(Menu, {
			className: "cht-tool",
			hint: true,
			label: "Display options",
			trigger: /* @__PURE__ */ react$1.createElement(Icon, { name: "display" })
		}, /* @__PURE__ */ react$1.createElement(DisplayOptions, { onArchived }))), board.can("changePermissions") ? tool("lock", "Permissions", void 0, onPermissions) : null, board.can("addTasks") ? /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": "New task",
			className: "cht-new",
			onClick: onNew,
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "plus",
			size: 14
		}), /* @__PURE__ */ react$1.createElement("span", null, wide ? "New task" : "New")) : null));
	}
	const NAMES_WIDTH = 368;
	function Filter({ bare, children, chosen, icon, name, onClear }) {
		const on = chosen.length > 0;
		return /* @__PURE__ */ react$1.createElement("span", {
			className: "cht-filter",
			"data-on": on || void 0
		}, /* @__PURE__ */ react$1.createElement(Menu, {
			className: "cht-pill",
			hint: bare,
			label: on ? `${name}: ${chosen.map(({ text }) => text).join(", ")}` : name,
			trigger: /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, on ? chosen.map(({ icon, key, text }) => /* @__PURE__ */ react$1.createElement(react$1.Fragment, { key }, icon, /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, text))) : null, on ? null : /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement("span", { className: "cht-filter-icon" }, icon), /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, name), /* @__PURE__ */ react$1.createElement(Icon, {
				name: "caret",
				size: 14
			})))
		}, children), on ? /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": `Clear ${name}`,
			className: "cht-clear",
			onClick: onClear,
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "x",
			size: 14
		})) : null);
	}
	function Search() {
		const { channel } = usePage();
		const [view, setView] = useView(channel);
		if (view.search === void 0) return null;
		return /* @__PURE__ */ react$1.createElement("div", { className: "cht-row" }, /* @__PURE__ */ react$1.createElement("input", {
			"aria-label": "Search tasks",
			autoFocus: true,
			className: "cht-input cht-search",
			onChange: (event) => setView({ search: event.target.value }),
			onKeyDown: onEscape(() => setView({ search: void 0 })),
			placeholder: "Search tasks",
			value: view.search
		}));
	}
	function Filters({ open, slides }) {
		const { channel, state, viewer } = usePage();
		const { person } = useMembers();
		const [{ filters }, setView] = useView(channel);
		const root = react$1.useRef(null);
		const bare = useWidth(root) <= NAMES_WIDTH;
		const set = (change) => setView({ filters: {
			...filters,
			...change
		} });
		const named = (items, ids, icon, gone) => ids.map((id) => {
			const item = items.find((other) => other.id === id);
			return {
				key: id,
				icon: icon(item),
				text: item?.name ?? gone
			};
		});
		return /* @__PURE__ */ react$1.createElement("fieldset", {
			"aria-label": "Filters",
			className: "cht-filters",
			"data-bare": bare || void 0,
			"data-closed": !open || void 0,
			"data-slides": slides || void 0,
			ref: root
		}, /* @__PURE__ */ react$1.createElement(Filter, {
			bare,
			chosen: filters.assignees.map((pubkey) => ({
				key: pubkey,
				icon: pubkey ? /* @__PURE__ */ react$1.createElement(Face, { person: person(pubkey) }) : /* @__PURE__ */ react$1.createElement(Icon, {
					name: "user",
					size: 14
				}),
				text: !pubkey ? "Unassigned" : pubkey === viewer ? "Me" : person(pubkey).name
			})),
			icon: /* @__PURE__ */ react$1.createElement(Icon, { name: "user" }),
			name: "Assigned to",
			onClear: () => set({ assignees: [] })
		}, /* @__PURE__ */ react$1.createElement(PeopleChoices, {
			filter: true,
			onChange: (assignees) => set({ assignees }),
			value: filters.assignees
		})), /* @__PURE__ */ react$1.createElement(Filter, {
			bare,
			chosen: filters.kinds.map((kind) => ({
				key: kind,
				icon: /* @__PURE__ */ react$1.createElement(KindMark, { kind }),
				text: KIND_NAME[kind]
			})),
			icon: /* @__PURE__ */ react$1.createElement(Icon, { name: "type" }),
			name: "Type",
			onClear: () => set({ kinds: [] })
		}, /* @__PURE__ */ react$1.createElement(KindChoices, {
			keepOpen: true,
			onChoose: (kind) => set({ kinds: toggled(filters.kinds, kind) }),
			value: filters.kinds
		})), /* @__PURE__ */ react$1.createElement(Filter, {
			bare,
			chosen: filters.priorities.map((priority) => ({
				key: priority,
				icon: /* @__PURE__ */ react$1.createElement(PriorityMark, { priority }),
				text: PRIORITY_NAME[priority]
			})),
			icon: /* @__PURE__ */ react$1.createElement(PriorityBars, { priority: "high" }),
			name: "Priority",
			onClear: () => set({ priorities: [] })
		}, /* @__PURE__ */ react$1.createElement(PriorityChoices, {
			keepOpen: true,
			onChoose: (priority) => set({ priorities: toggled(filters.priorities, priority) }),
			value: filters.priorities
		})), /* @__PURE__ */ react$1.createElement(Filter, {
			bare,
			chosen: named(state.labels, filters.labels, (label) => label ? /* @__PURE__ */ react$1.createElement(LabelDot, { color: label.color }) : /* @__PURE__ */ react$1.createElement(Icon, {
				name: "tag",
				size: 14
			}), "Deleted label"),
			icon: /* @__PURE__ */ react$1.createElement(Icon, { name: "tag" }),
			name: "Labels",
			onClear: () => set({ labels: [] })
		}, /* @__PURE__ */ react$1.createElement(LabelChoices, {
			onChange: (labels) => set({ labels }),
			picking: true,
			value: filters.labels
		})), /* @__PURE__ */ react$1.createElement(Filter, {
			bare,
			chosen: named(state.modules, filters.modules, () => /* @__PURE__ */ react$1.createElement(Icon, {
				name: "module",
				size: 14
			}), "Deleted module"),
			icon: /* @__PURE__ */ react$1.createElement(Icon, { name: "module" }),
			name: "Module",
			onClear: () => set({ modules: [] })
		}, /* @__PURE__ */ react$1.createElement(ModuleChoices, {
			onChange: (modules) => set({ modules }),
			picking: true,
			value: filters.modules
		})), /* @__PURE__ */ react$1.createElement(Filter, {
			bare,
			chosen: filters.dues.map((due) => ({
				key: due,
				icon: /* @__PURE__ */ react$1.createElement(Icon, {
					name: "calendar",
					size: 14
				}),
				text: DUE_NAME[due]
			})),
			icon: /* @__PURE__ */ react$1.createElement(Icon, { name: "calendar" }),
			name: "Due",
			onClear: () => set({ dues: [] })
		}, /* @__PURE__ */ react$1.createElement(DuePeriods, {
			onChange: (dues) => set({ dues }),
			value: filters.dues
		})), isFiltered(filters) ? /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-plain cht-clear-all",
			onClick: () => setView({ filters: NO_FILTERS }),
			type: "button"
		}, "Clear all") : null);
	}

// src/ui/Tasks.tsx
	const KANBAN_WIDTH = 640;
	const BESIDE_WIDTH = 760;
	const PANEL_WIDTH = 360;
	const PANEL_MIN_WIDTH = 300;
	function Tasks({ channel, services }) {
		const { boards, relay, useSplit } = services;
		const session = useConnection(relay);
		const { board, error } = useBoard(boards, session, channel);
		if (!session || !board) return /* @__PURE__ */ react$1.createElement(Note, { text: error ?? "Connecting…" });
		return /* @__PURE__ */ react$1.createElement(ChannelPage, {
			board,
			channel,
			key: channel,
			services,
			session
		}, /* @__PURE__ */ react$1.createElement(Pages$1, {
			boards,
			useSplit
		}));
	}
	function Pages$1({ boards, useSplit }) {
		const { board, channel, families, openTask, session, state, today, ui, viewer } = usePage();
		const [view, setView] = useView(channel);
		const [display, setDisplay] = useDisplay();
		const { overview } = display;
		const { handle, ref: root } = useSplit(session.scope, `${PLUGIN_ID}.task`, 360, 300);
		const width = useWidth(root);
		const [dialog, setDialog] = react$1.useState();
		const [renaming, setRenaming] = react$1.useState();
		const [filling, setFilling] = react$1.useState();
		const [sought, setSought] = react$1.useState();
		const [laneDialog, setLaneDialog] = react$1.useState();
		const [menu, setMenu] = react$1.useState();
		const openId = react$1.useSyncExternalStore(boards.subscribe, () => boards.openTask(channel));
		const open = state.tasks.find(({ id }) => id === openId);
		const related = relatedTo(open?.id, families);
		const pointed = menu && state.tasks.find(({ id }) => id === menu.id);
		const wide = width >= KANBAN_WIDTH;
		const beside = width >= 760;
		const alone = open && !beside;
		const search = view.search ?? "";
		const narrowed = isFiltered(view.filters) || !!search.trim();
		const days = DONE_DAYS[display.doneWindow];
		const since = days && Date.now() / 1e3 - days * 86400;
		const shown = state.tasks.filter(({ archived }) => !archived);
		const columns = state.lanes.lanes.filter(({ type }) => !display.hiddenLanes.includes(type)).map((lane) => {
			const all = shown.filter((task) => laneFor(state.lanes, task).id === lane.id);
			const finished = !isUnfinished(lane);
			const wanted = all.filter((task) => matches(task, view.filters, search, {
				finished,
				today
			}));
			const recent = since && finished ? wanted.filter((task) => (task.finishedAt ?? task.updatedAt) > since) : wanted;
			return {
				lane,
				all,
				shown: recent,
				older: wanted.length - recent.length
			};
		});
		const props = {
			columns,
			narrowed,
			onDialog: setLaneDialog,
			onRename: setRenaming,
			related,
			renaming,
			selected: open?.id
		};
		const about = session.channels.get?.(channel);
		const joinable = !state.role && about?.visibility === "public";
		const readOnly = state.archived ? "This channel is archived. Its tasks can only be viewed." : joinable ? "Join the channel to add and change tasks." : board.can("editTasks") || board.can("addTasks") ? void 0 : "You can view tasks here.";
		const onAsk = (what, task) => {
			if (what === "rename") return setRenaming(task.id);
			if (what === "delete") return setDialog({
				kind: what,
				task
			});
			openTask(task.id);
			setFilling({
				id: task.id,
				what
			});
			showTab("Details");
		};
		const close = () => setDialog(void 0);
		const nothing = columns.every(({ older, shown }) => !shown.length && !older);
		const kanban = display.layout === "kanban" && wide;
		const show = ({ filters, lane }) => {
			setView({
				filters: {
					...NO_FILTERS,
					...filters
				},
				search: void 0
			});
			const wanted = state.lanes.lanes.filter(({ type }) => type === lane).map((one) => foldOf(channel, one));
			setDisplay({
				overview: false,
				foldedLanes: display.foldedLanes.filter((one) => !wanted.includes(one)),
				...filters ? { filters: true } : {}
			});
			setSought(lane);
		};
		react$1.useLayoutEffect(() => {
			if (!sought || overview) return;
			root.current?.querySelector(`[data-lane="${sought}"]`)?.scrollIntoView({
				block: "nearest",
				inline: "nearest"
			});
			setSought(void 0);
		}, [
			overview,
			root,
			sought
		]);
		const above = /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(Toolbar$1, {
			onArchived: () => setDialog({ kind: "archived" }),
			onNew: () => setDialog({ kind: "new" }),
			onPermissions: () => setDialog({ kind: "permissions" }),
			wide
		}), overview ? null : /* @__PURE__ */ react$1.createElement(Search, null), readOnly ? /* @__PURE__ */ react$1.createElement("p", { className: "cht-banner" }, readOnly) : null, state.status === "error" ? /* @__PURE__ */ react$1.createElement("p", { className: "cht-banner" }, state.error, " ", /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-plain",
			onClick: () => void board.retry(),
			type: "button"
		}, "Try again")) : null, state.partial ? /* @__PURE__ */ react$1.createElement("p", { className: "cht-banner" }, "This channel has too many tasks to show them all, so finished ones are hidden.") : null, nothing && narrowed && !kanban && !overview ? /* @__PURE__ */ react$1.createElement("p", { className: "cht-banner" }, "No matching tasks.") : null, !shown.length && (overview || !wide) ? /* @__PURE__ */ react$1.createElement(ui.EmptyState, {
			description: board.can("addTasks") ? `Add what needs to be done. Everyone in the ${state.solo ? "chat" : "channel"} can see it.` : void 0,
			frame: "none",
			icon: /* @__PURE__ */ react$1.createElement(Icon, {
				name: "board",
				size: 24
			}),
			title: "No tasks yet"
		}) : null);
		return /* @__PURE__ */ react$1.createElement(Styled, {
			className: "cht-root",
			onContextMenu: (event) => {
				const id = event.target.closest("[data-task]")?.dataset.task;
				if (!id || id === renaming) return;
				event.preventDefault();
				setMenu({
					x: event.clientX,
					y: event.clientY,
					id
				});
			},
			onKeyDown: (event) => {
				const { currentTarget: page, target } = event;
				if (event.key !== "Escape" || event.defaultPrevented || !open) return;
				if (!page.contains(target)) return;
				event.stopPropagation();
				const field = target;
				if (field.isContentEditable) return field.blur();
				boards.show({ channel });
				requestAnimationFrame(() => page.querySelector(`[data-task="${open.id}"]`)?.focus({ preventScroll: true }));
			}
		}, /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-pages",
			ref: root
		}, alone ? null : above, /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-work",
			"data-beside": open && beside || void 0
		}, alone ? null : overview ? shown.length ? /* @__PURE__ */ react$1.createElement(Overview, {
			onRename: setRenaming,
			onShow: show,
			related,
			renaming,
			selected: open?.id
		}) : null : kanban ? /* @__PURE__ */ react$1.createElement(Kanban, props) : /* @__PURE__ */ react$1.createElement(List, props), open ? /* @__PURE__ */ react$1.createElement(TaskPanel, {
			handle: beside ? handle : null,
			key: open.id,
			filling: filling?.id === open.id ? filling.what : void 0,
			onAsk,
			onFill: (what) => setFilling(what && {
				id: open.id,
				what
			}),
			task: open
		}) : null)), menu && pointed ? /* @__PURE__ */ react$1.createElement(ContextMenu, {
			at: menu,
			key: `${menu.x} ${menu.y}`,
			label: `Task #${pointed.number}`,
			onClose: () => setMenu(void 0)
		}, /* @__PURE__ */ react$1.createElement(TaskMenu, {
			onAsk,
			task: pointed
		})) : null, dialog?.kind === "new" ? /* @__PURE__ */ react$1.createElement(NewTask, {
			from: startsUnder(overview ? NO_FILTERS : view.filters, viewer, today),
			onClose: close
		}) : null, dialog?.kind === "archived" ? /* @__PURE__ */ react$1.createElement(ArchivedTasks, { onClose: close }) : null, dialog?.kind === "permissions" ? /* @__PURE__ */ react$1.createElement(PermissionsDialog, { onClose: close }) : null, dialog?.kind === "delete" ? /* @__PURE__ */ react$1.createElement(DeleteTask, {
			onClose: close,
			task: dialog.task
		}) : null, /* @__PURE__ */ react$1.createElement(LaneDialogs, {
			dialog: laneDialog,
			onClose: () => setLaneDialog(void 0)
		}));
	}

// src/ui/Week.tsx
	const dayNumber = (day) => Number(day.slice(8));
	function Week() {
		const { agenda, today } = useHomePage();
		const { setDue } = useHomeChanges();
		const { everyone } = useHomeView();
		const [dragged, setDragged] = react$1.useState();
		const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 4 } }), useSensor(TouchSensor, { activationConstraint: {
			delay: 250,
			tolerance: 6
		} }));
		const { days, doing, todo, waiting } = weekOf(agenda, today);
		const [first, ...others] = days;
		const last = days.at(-1)?.day ?? today;
		const all = days.flatMap(({ tasks }) => tasks);
		const late = all.filter((one) => isLate(one, today)).length;
		const due = all.length - late;
		const month = monthName(today);
		const until = monthName(last) === month ? dayNumber(last) : `${monthName(last)} ${dayNumber(last)}`;
		return /* @__PURE__ */ react$1.createElement(DndContext, {
			collisionDetection: pointerWithin,
			onDragCancel: () => setDragged(void 0),
			onDragEnd: ({ over }) => {
				const day = over?.id;
				if (dragged && typeof day === "string" && day !== dragged.task.due) setDue(dragged, day);
				setDragged(void 0);
			},
			onDragStart: ({ active }) => setDragged(active.data.current?.one),
			sensors
		}, /* @__PURE__ */ react$1.createElement("div", { className: "cht-week" }, /* @__PURE__ */ react$1.createElement("header", null, /* @__PURE__ */ react$1.createElement("h2", null, everyone ? "Everyone's week" : "Your week"), /* @__PURE__ */ react$1.createElement("div", { className: "cht-hdates" }, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "calendar",
			size: 14
		}), /* @__PURE__ */ react$1.createElement("span", null, month, " ", dayNumber(today), " to ", until), due ? /* @__PURE__ */ react$1.createElement("b", null, due, " due") : null, late ? /* @__PURE__ */ react$1.createElement("b", { "data-late": true }, late, " late") : null)), /* @__PURE__ */ react$1.createElement("div", { className: "cht-hdays" }, first ? /* @__PURE__ */ react$1.createElement(Column, {
			day: first.day,
			now: true,
			tasks: first.tasks
		}) : null, others.map(({ day, tasks }) => /* @__PURE__ */ react$1.createElement(Column, {
			day,
			key: day,
			tasks
		}))), /* @__PURE__ */ react$1.createElement("div", { className: "cht-hbelow" }, /* @__PURE__ */ react$1.createElement(Rest, {
			name: "Waiting for you",
			red: true,
			tasks: waiting
		}), /* @__PURE__ */ react$1.createElement(Rest, {
			name: "In progress",
			tasks: doing
		}), /* @__PURE__ */ react$1.createElement(Rest, {
			name: "To do",
			tasks: todo
		}))), /* @__PURE__ */ react$1.createElement(DragOverlay, { dropAnimation: null }, dragged ? /* @__PURE__ */ react$1.createElement("span", { className: "cht cht-hlifted" }, dragged.task.title) : null));
	}
	function Column({ day, now = false, tasks }) {
		const { isOver, setNodeRef } = useDroppable({ id: day });
		return /* @__PURE__ */ react$1.createElement("section", {
			"aria-label": now ? "Today" : weekday(day),
			className: "cht-hday",
			"data-empty": !tasks.length || void 0,
			"data-now": now || void 0,
			"data-over": isOver || void 0,
			ref: setNodeRef
		}, /* @__PURE__ */ react$1.createElement("h3", null, /* @__PURE__ */ react$1.createElement("b", null, dayNumber(day)), /* @__PURE__ */ react$1.createElement("span", null, now ? "Today" : weekday(day, "short"))), tasks.map((one) => /* @__PURE__ */ react$1.createElement(Item, {
			key: one.task.id,
			one
		})), now && !tasks.length ? /* @__PURE__ */ react$1.createElement("p", null, "Nothing due today.") : null);
	}
	function useDragged(one) {
		const page = useHomePage();
		const { isDragging, listeners, setNodeRef } = useDraggable({
			id: one.task.id,
			data: { one },
			disabled: !mayEdit(page, one)
		});
		return {
			...listeners,
			...useOpener(one),
			"data-dragged": isDragging || void 0,
			ref: setNodeRef
		};
	}
	function Item({ one }) {
		const { today } = useHomePage();
		const wait = useWait(one);
		const { due = today } = one.task;
		return /* @__PURE__ */ react$1.createElement("div", {
			...useDragged(one),
			className: "cht-hitem"
		}, /* @__PURE__ */ react$1.createElement(Ring, { one }), /* @__PURE__ */ react$1.createElement("div", null, /* @__PURE__ */ react$1.createElement(OpenTitle, { one }, /* @__PURE__ */ react$1.createElement(Priority, { one })), /* @__PURE__ */ react$1.createElement(FamilyOf, { one }), wait ? /* @__PURE__ */ react$1.createElement("small", null, wait.text) : null, due < today ? /* @__PURE__ */ react$1.createElement("small", null, "Late ", sinceLabel(due, today)) : null, /* @__PURE__ */ react$1.createElement("span", { className: "cht-hwhere" }, /* @__PURE__ */ react$1.createElement(ChannelPill, { id: one.channel }), /* @__PURE__ */ react$1.createElement(Holders, { one }))));
	}
	function Rest({ name, red = false, tasks }) {
		if (!tasks.length) return null;
		return /* @__PURE__ */ react$1.createElement("section", null, /* @__PURE__ */ react$1.createElement("h3", { "data-tone": red ? "red" : void 0 }, name), tasks.map((one) => /* @__PURE__ */ react$1.createElement(RestItem, {
			key: one.task.id,
			one
		})));
	}
	function RestItem({ one }) {
		const wait = useWait(one);
		return /* @__PURE__ */ react$1.createElement(Hint, { text: wait?.text ?? "" }, /* @__PURE__ */ react$1.createElement("div", {
			...useDragged(one),
			className: "cht-hline"
		}, /* @__PURE__ */ react$1.createElement(Ring, { one }), /* @__PURE__ */ react$1.createElement(TitleLine, { one }), /* @__PURE__ */ react$1.createElement(ChannelPill, { id: one.channel })));
	}

// src/ui/Home.tsx
	const VIEW_NAME = {
		day: "Day",
		week: "Week",
		list: "List"
	};
	const BUTTON_WIDTH = 160;
	const REST_WIDTH = {
		day: 640,
		week: 640,
		list: 810
	};
	const MOST_BUTTONS = 5;
	function MyTasks({ services }) {
		const session = useConnection(services.relay);
		return session ? /* @__PURE__ */ react$1.createElement(Loaded, {
			key: session.scope,
			services,
			session
		}) : /* @__PURE__ */ react$1.createElement(Note, { text: "Connecting…" });
	}
	function Loaded({ services, session }) {
		const { error, found } = useEverywhere(services, session);
		if (!found) return /* @__PURE__ */ react$1.createElement(Note, { text: error ?? "Loading tasks…" });
		const { home, state } = found;
		if (state.status === "loading") return /* @__PURE__ */ react$1.createElement(Note, { text: "Loading tasks…" });
		if (state.status === "error" && !state.tasks.length) return /* @__PURE__ */ react$1.createElement(Note, { text: state.error ?? "Unable to load your tasks." }, /* @__PURE__ */ react$1.createElement(services.ui.Button, {
			onClick: home.retry,
			size: "sm",
			variant: "subtle"
		}, "Try again"));
		return /* @__PURE__ */ react$1.createElement(Pages, {
			everywhere: found,
			services
		});
	}
	function Pages({ everywhere, services }) {
		const { homes, openPage, ui, useSplit } = services;
		const { mine, session, state, today, viewer } = everywhere;
		const { everyone, view } = useHomeView();
		const [only, setOnly] = react$1.useState();
		const [adding, setAdding] = react$1.useState(false);
		const [finishing, setFinishing] = react$1.useState();
		const { handle, ref: root } = useSplit(session.scope, `${PLUGIN_ID}.task`, 360, 300);
		const width = useWidth(root);
		const opened = react$1.useSyncExternalStore(homes.subscribe, homes.opened);
		const shown = everyone && !state.partial ? state.tasks : mine;
		const agenda = react$1.useMemo(() => agendaOf(only ? shown.filter(({ channel }) => channel === only) : shown, viewer, today), [
			only,
			shown,
			viewer,
			today
		]);
		const related = react$1.useMemo(() => {
			const id = opened?.task;
			const parent = id && state.parents.get(id);
			return new Set(parent ? [parent.id] : [...state.parents].flatMap(([part, { id: its }]) => its === id ? [part] : []));
		}, [opened, state.parents]);
		const page = {
			...everywhere,
			ui,
			agenda,
			openId: opened?.task,
			related,
			finishParts: setFinishing,
			open: (one) => homes.show(one && {
				channel: one.channel,
				task: one.task.id
			}),
			openPage
		};
		react$1.useEffect(() => {
			if (!opened) return;
			const close = (event) => {
				const at = event.target;
				const page = root.current;
				if (event.key !== "Escape" || event.defaultPrevented) return;
				if (!page?.contains(at) && !at.contains(page)) return;
				event.stopPropagation();
				if (at.isContentEditable) at.blur();
				else homes.show(void 0);
			};
			document.addEventListener("keydown", close);
			return () => document.removeEventListener("keydown", close);
		}, [
			homes,
			opened,
			root
		]);
		const beside = width >= 760;
		const alone = opened && !beside;
		const nothing = !Object.values(agenda).some((tasks) => tasks.length);
		return /* @__PURE__ */ react$1.createElement(UiContext.Provider, { value: ui }, /* @__PURE__ */ react$1.createElement(HomeProvider, { value: page }, /* @__PURE__ */ react$1.createElement(Styled, { className: "cht-root" }, /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-pages cht-home",
			ref: root
		}, alone ? null : /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement("h1", { className: "cht-hhead" }, /* @__PURE__ */ react$1.createElement(Icon, { name: "board" }), "Tasks"), /* @__PURE__ */ react$1.createElement(Toolbar, {
			many: shown,
			onNew: () => setAdding(true),
			onOnly: setOnly,
			only,
			buttons: Math.min(MOST_BUTTONS, Math.floor((width - REST_WIDTH[view]) / BUTTON_WIDTH))
		}), state.status === "error" ? /* @__PURE__ */ react$1.createElement("p", { className: "cht-banner" }, state.error, " ", /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-plain",
			onClick: everywhere.home.retry,
			type: "button"
		}, "Try again")) : null, state.partial ? /* @__PURE__ */ react$1.createElement("p", { className: "cht-banner" }, "Your channels have too many tasks to show them all, so you only see the ones assigned to you.") : null), /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-work",
			"data-beside": opened && beside || void 0
		}, alone ? null : /* @__PURE__ */ react$1.createElement("div", {
			className: "cht-hview",
			"data-view": view
		}, view === "day" ? /* @__PURE__ */ react$1.createElement(Day, null) : view === "week" ? /* @__PURE__ */ react$1.createElement(Week, null) : nothing ? /* @__PURE__ */ react$1.createElement(ui.EmptyState, {
			description: everyone ? void 0 : "Tasks show up here when they're assigned to you or your agents, or when they need your answer.",
			frame: "none",
			icon: /* @__PURE__ */ react$1.createElement(Icon, {
				name: "board",
				size: 24
			}),
			title: everyone ? "No open tasks in your channels" : "No tasks for you"
		}) : /* @__PURE__ */ react$1.createElement(HomeList, null)), opened ? /* @__PURE__ */ react$1.createElement(Beside, {
			handle: beside ? handle : null,
			key: opened.channel,
			place: opened,
			services
		}) : null)), finishing ? /* @__PURE__ */ react$1.createElement(FinishHere, {
			key: finishing.task.id,
			one: finishing,
			onClose: () => setFinishing(void 0),
			services
		}) : null, adding ? /* @__PURE__ */ react$1.createElement(NewHere, {
			onClose: () => setAdding(false),
			services
		}) : null)));
	}
	function Toolbar({ buttons, many, onNew, onOnly, only }) {
		const { state, today } = useHomePage();
		const { by, everyone, view } = useHomeView();
		const about = useChannels();
		const { all } = useTargets();
		const open = many.filter(({ lane }) => lane !== "done" && lane !== "backlog");
		const channels = [.../* @__PURE__ */ new Set([...open.map(({ channel }) => channel), ...only ? [only] : []])].map((id) => {
			const its = open.filter(({ channel }) => channel === id);
			return {
				id,
				count: its.length,
				late: its.filter((one) => isLate(one, today)).length
			};
		}).sort((a, b) => b.count - a.count || about(a.id).name.localeCompare(about(b.id).name));
		const room = buttons > 0;
		const shown = room ? channels.slice(0, buttons) : [];
		const chosen = channels.find(({ id }) => id === only);
		if (chosen && room && !shown.includes(chosen)) shown.splice(-1, 1, chosen);
		const others = channels.filter((channel) => !shown.includes(channel));
		const choice = (label, on, choose) => /* @__PURE__ */ react$1.createElement("button", {
			"aria-pressed": on,
			key: label,
			onClick: choose,
			type: "button"
		}, label);
		const button = ({ count, id, late }) => /* @__PURE__ */ react$1.createElement("button", {
			"aria-pressed": id === only,
			className: "cht-hchip",
			key: id,
			onClick: () => onOnly(id === only ? void 0 : id),
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(ChannelName, {
			id,
			size: 16
		}), /* @__PURE__ */ react$1.createElement("span", null, count), late ? /* @__PURE__ */ react$1.createElement("em", null, late, " late") : null);
		return /* @__PURE__ */ react$1.createElement("div", { className: "cht-hbar" }, /* @__PURE__ */ react$1.createElement("span", { className: "cht-layouts cht-hwords" }, VIEWS.map((name) => choice(VIEW_NAME[name], view === name, () => setHomeView({ view: name })))), view === "list" ? /* @__PURE__ */ react$1.createElement("span", { className: "cht-layouts cht-hwords" }, choice("By date", by === "date", () => setHomeView({ by: "date" })), choice("By channel", by === "channel", () => setHomeView({ by: "channel" }))) : null, channels.length > 1 || only ? /* @__PURE__ */ react$1.createElement("span", { className: "cht-hchips" }, room ? /* @__PURE__ */ react$1.createElement("button", {
			"aria-pressed": !only,
			className: "cht-hchip",
			onClick: () => onOnly(void 0),
			type: "button"
		}, "All ", /* @__PURE__ */ react$1.createElement("span", null, open.length)) : null, shown.map(button), others.length ? /* @__PURE__ */ react$1.createElement(Menu, {
			className: "cht-hchip",
			label: "Channels",
			trigger: /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, room ? `${others.length} more` : only ? /* @__PURE__ */ react$1.createElement(ChannelName, {
				id: only,
				size: 16
			}) : "All channels", /* @__PURE__ */ react$1.createElement(Icon, {
				name: "caret",
				size: 14
			}))
		}, room ? null : /* @__PURE__ */ react$1.createElement(MenuItem, {
			checked: !only,
			onSelect: () => onOnly(void 0)
		}, "All channels"), others.map(({ count, id }) => /* @__PURE__ */ react$1.createElement(MenuItem, {
			checked: id === only,
			key: id,
			onSelect: () => onOnly(id)
		}, /* @__PURE__ */ react$1.createElement(ChannelName, {
			id,
			size: 14
		}), /* @__PURE__ */ react$1.createElement("span", { className: "cht-none" }, count)))) : null) : null, /* @__PURE__ */ react$1.createElement("span", { className: "cht-space" }), state.partial ? null : /* @__PURE__ */ react$1.createElement("span", { className: "cht-layouts cht-hwords" }, choice("Mine", !everyone, () => setHomeView({ everyone: false })), choice("Everyone's", everyone, () => setHomeView({ everyone: true }))), all.length ? /* @__PURE__ */ react$1.createElement("button", {
			"aria-label": "New task",
			className: "cht-new",
			onClick: onNew,
			type: "button"
		}, /* @__PURE__ */ react$1.createElement(Icon, {
			name: "plus",
			size: 14
		}), /* @__PURE__ */ react$1.createElement("span", null, room ? "New task" : "New")) : null);
	}
	function Beside({ handle, place: { channel, task }, services }) {
		const { session } = useHomePage();
		const { board, error } = useBoard(services.boards, session, channel);
		const { homes, openPage } = services;
		const close = () => homes.show(void 0);
		if (!board) return /* @__PURE__ */ react$1.createElement("aside", {
			className: "cht-panel",
			"data-beside": handle ? "" : void 0
		}, /* @__PURE__ */ react$1.createElement(Note, { text: error ?? "Loading…" }));
		return /* @__PURE__ */ react$1.createElement(ChannelPage, {
			board,
			channel,
			closeTask: (id) => {
				if (homes.opened()?.task === id) close();
			},
			frame: (note) => /* @__PURE__ */ react$1.createElement("aside", {
				className: "cht-panel",
				"data-beside": handle ? "" : void 0
			}, note),
			openTask: (id) => homes.show(id ? {
				channel,
				task: id
			} : void 0),
			services,
			session
		}, /* @__PURE__ */ react$1.createElement(Panel, {
			handle,
			id: task,
			onGone: close,
			showNumber: (number) => /* @__PURE__ */ react$1.createElement(ChannelButton, {
				hint: (name) => `Show in ${name}`,
				id: channel,
				onClick: () => openPage({
					channel,
					task
				})
			}, /* @__PURE__ */ react$1.createElement("span", { className: "cht-id" }, number))
		}));
	}
	function Panel({ handle, id, onGone, showNumber }) {
		const { state } = usePage();
		const [filling, setFilling] = react$1.useState();
		const [deleting, setDeleting] = react$1.useState(false);
		const task = state.tasks.find((one) => one.id === id);
		const missing = !task;
		react$1.useEffect(() => {
			if (!missing) return;
			const timer = setTimeout(onGone, 3e3);
			return () => clearTimeout(timer);
		});
		if (!task) return null;
		return /* @__PURE__ */ react$1.createElement(react$1.Fragment, null, /* @__PURE__ */ react$1.createElement(TaskPanel, {
			filling: filling?.id === id ? filling.what : void 0,
			handle,
			key: id,
			onAsk: () => setDeleting(true),
			onFill: (what) => setFilling(what && {
				id,
				what
			}),
			showNumber,
			task
		}), deleting ? /* @__PURE__ */ react$1.createElement(DeleteTask, {
			onClose: () => setDeleting(false),
			task
		}) : null);
	}
	function FinishHere({ one: { channel, task }, onClose, services }) {
		const { session } = useHomePage();
		const { board } = useBoard(services.boards, session, channel);
		const nothing = () => /* @__PURE__ */ react$1.createElement(react$1.Fragment, null);
		return board ? /* @__PURE__ */ react$1.createElement(ChannelPage, {
			board,
			channel,
			frame: nothing,
			services,
			session
		}, /* @__PURE__ */ react$1.createElement(Finish, {
			id: task.id,
			onClose
		})) : null;
	}
	function Finish({ id, onClose }) {
		const { state } = usePage();
		const task = state.tasks.find((one) => one.id === id);
		const done = state.lanes.lanes.find(({ type }) => type === "done");
		return task && done ? /* @__PURE__ */ react$1.createElement(FinishParts, {
			changes: { lane: done.id },
			onClose,
			task
		}) : null;
	}
	function NewHere({ onClose, services }) {
		const { session, viewer } = useHomePage();
		const { chosen } = useTargets();
		const { board } = useBoard(services.boards, session, chosen ?? "");
		const [ready, setReady] = react$1.useState();
		react$1.useEffect(() => {
			if (!board || !chosen) return;
			const look = () => {
				if (board.snapshot().status === "ready") setReady({
					board,
					channel: chosen
				});
			};
			look();
			return board.subscribe(look);
		}, [board, chosen]);
		if (!ready || !chosen) return null;
		return /* @__PURE__ */ react$1.createElement(ChannelPage, {
			board: ready.board,
			channel: ready.channel,
			openTask: (id) => services.homes.show(id ? {
				channel: ready.channel,
				task: id
			} : void 0),
			services,
			session
		}, /* @__PURE__ */ react$1.createElement(NewTask, {
			from: { assignees: [viewer] },
			into: /* @__PURE__ */ react$1.createElement(ChannelMenu, {
				className: "cht-control",
				value: chosen
			}),
			onClose
		}));
	}
	function Pressing({ services }) {
		const session = useConnection(services.relay);
		return session ? /* @__PURE__ */ react$1.createElement(Count, {
			services,
			session
		}) : null;
	}
	function usePressing(services, session) {
		const { found } = useEverywhere(services, session);
		const agenda = found && agendaOf(found.mine, found.viewer, found.today);
		return {
			agenda,
			found,
			tasks: agenda ? pressing(agenda) : []
		};
	}
	function Count({ services, session }) {
		const { CountBadge } = services.ui;
		const count = usePressing(services, session).tasks.length;
		if (!count) return null;
		const label = `${count} waiting for you, late or due today`;
		return CountBadge ? /* @__PURE__ */ react$1.createElement(CountBadge, {
			count,
			label
		}) : /* @__PURE__ */ react$1.createElement(Styled, {
			"aria-label": label,
			as: "span",
			className: "cht-count",
			role: "img"
		}, count);
	}
	const PREVIEWED = 8;
	function Preview({ close, services }) {
		const session = useConnection(services.relay);
		return session ? /* @__PURE__ */ react$1.createElement(Few, {
			close,
			services,
			session
		}) : null;
	}
	function Few({ close, services, session }) {
		const { agenda, found, tasks } = usePressing(services, session);
		if (!found || !agenda) return null;
		const open = (one) => {
			if (one) services.homes.show({
				channel: one.channel,
				task: one.task.id
			});
			services.openPage();
			close();
		};
		const first = new Set(tasks.slice(0, PREVIEWED));
		return /* @__PURE__ */ react$1.createElement(HomeProvider, { value: {
			...found,
			agenda,
			open,
			openId: void 0,
			related: /* @__PURE__ */ new Set(),
			finishParts: () => {},
			openPage: services.openPage,
			ui: services.ui
		} }, /* @__PURE__ */ react$1.createElement(Styled, { className: "cht-hpreview" }, tasks.length ? null : /* @__PURE__ */ react$1.createElement("p", null, "Nothing needs your attention today."), [
			"waiting",
			"late",
			"today"
		].map((name) => {
			const some = agenda[name].filter((one) => first.has(one));
			return some.length ? /* @__PURE__ */ react$1.createElement("section", { key: name }, /* @__PURE__ */ react$1.createElement("h3", { "data-tone": name === "today" ? void 0 : "red" }, GROUP_NAME[name]), some.map((one) => /* @__PURE__ */ react$1.createElement("button", {
				className: "cht-hfew",
				key: one.task.id,
				onClick: () => open(one),
				type: "button"
			}, /* @__PURE__ */ react$1.createElement("span", { className: "cht-cut" }, one.task.title), /* @__PURE__ */ react$1.createElement("span", { className: "cht-hchannel" }, /* @__PURE__ */ react$1.createElement(ChannelName, { id: one.channel }))))) : null;
		}), tasks.length > PREVIEWED ? /* @__PURE__ */ react$1.createElement("button", {
			className: "cht-plain",
			onClick: () => open(),
			type: "button"
		}, tasks.length - PREVIEWED, " more") : null));
	}

// src/ui/pane.ts
	const tabOn = (target) => [...document.querySelectorAll("[role=\"tab\"]")].find((tab) => tab.dataset.tabValue?.endsWith(`:${target}`));
	const paneOf = (tab) => tab.closest("[data-main-workspace]") ? "main" : "side";
	const moveTo = (pane, target) => tabOn(target)?.dispatchEvent(new KeyboardEvent("keydown", {
		key: pane === "main" ? "ArrowLeft" : "ArrowRight",
		altKey: true,
		shiftKey: true,
		bubbles: true,
		cancelable: true
	}));
	let ending;
	function useKeptPane(target) {
		react$1.useLayoutEffect(() => {
			const tab = tabOn(target);
			if (!tab) return;
			const pane = paneOf(tab);
			const kept = displayNow().pane;
			if (ending?.target === target && ending.pane !== pane) {
				if (pane !== kept) setDisplay({ pane });
			} else if (pane !== kept && tab.ariaSelected === "true") queueMicrotask(() => moveTo(kept, target));
			return () => {
				ending = {
					target,
					pane
				};
				queueMicrotask(() => {
					ending = void 0;
				});
			};
		}, [target]);
	}

// src/ui/reopened.ts
	function announceReopened(ui, board, { parent, part: { now, was } }) {
		const lane = laneFor(board.snapshot().lanes, parent.now).name;
		ui.toast({
			message: `#${parent.now.number} moved back to ${lane}, as #${now.number} isn't finished.`,
			duration: UNDO_MS,
			action: {
				label: "Undo",
				onClick: () => void board.takeBack([parent, {
					was: was ?? {
						...now,
						archived: true
					},
					now
				}]).catch((reason) => ui.toast({
					message: messageOf(reason),
					tone: "error"
				}))
			}
		});
	}

// src/index.tsx
	function apply(ctx) {
		const { conversation, navigation, pages, panels, relay } = ctx;
		const ui = ctx.reflect.get("ui");
		if (!ui) throw new Error("Update Buzz to use Channel Tasks.");
		const unsent = () => ui.toast({
			message: "Saved, but unable to send the message.",
			tone: "error"
		});
		const boards = createBoards({
			next: announceNext,
			blocks: (...change) => void announceBlocks(...change).catch(unsent),
			complete: (...change) => void announceComplete(...change).catch(unsent),
			reopened: (...change) => announceReopened(ui, ...change)
		});
		const homes = createHomes(boards);
		ctx.effect(() => () => {
			homes.close();
			boards.close();
		});
		const openBeside = (target, channel) => {
			const beside = ctx.reflect.get("conversationFocus")?.snapshot();
			return panels.requestOpen({
				target,
				channelId: beside?.channelId ?? channel
			});
		};
		const services = {
			boards,
			homes,
			openPage(place) {
				if (place?.task) boards.show(place);
				navigation.open({
					version: 1,
					kind: "page",
					pluginId: PLUGIN_ID,
					pageId: PAGE$1,
					...place ? { route: {
						version: 1,
						params: { channel: place.channel }
					} } : {}
				});
			},
			follow(place) {
				boards.show(place);
				return openBeside(tabOf(place.channel), place.channel);
			},
			openBeside,
			relay,
			ui,
			useSplit: panels.ui.useSplit,
			conversation
		};
		const icon = /* @__PURE__ */ react$1.createElement(Icon, { name: "board" });
		panels.register({
			id: "tasks",
			title: "Tasks",
			keepOpen: true,
			channelPlacement: "tab",
			tabIcon: () => icon,
			matches: (target) => !!channelOfTab(target),
			channelLauncher: ({ context, open }) => /* @__PURE__ */ react$1.createElement(OpenTasks, {
				channel: context.channelId,
				open,
				relay,
				ui
			}),
			component: function TasksTab({ context, target }) {
				const session = useConnection(relay);
				const channel = channelOfTab(target);
				useKeptPane(target);
				const name = !!context && context.channelId !== channel && channel && session?.channels.get?.(channel)?.name;
				panels.useTabTitle?.(name ? `Tasks · ${name}` : "Tasks", icon);
				return channel ? /* @__PURE__ */ react$1.createElement(Tasks, {
					channel,
					services
				}) : null;
			}
		});
		pages.register({
			id: PAGE$1,
			title: "Tasks",
			layout: "workspace",
			icon: iconAddress("board"),
			primary: true,
			badge: () => /* @__PURE__ */ react$1.createElement(Pressing, { services }),
			preview: ({ close }) => /* @__PURE__ */ react$1.createElement(Preview, {
				close,
				services
			}),
			route: {
				version: 1,
				validate: (params) => !!placeOf(params)
			},
			component: function TasksPage({ navigation }) {
				const target = navigation?.target;
				const params = target?.params ?? target?.route?.params;
				const place = react$1.useMemo(() => placeOf(params), [params]);
				react$1.useEffect(() => {
					if (place?.task) boards.show(place);
				}, [place]);
				return place ? /* @__PURE__ */ react$1.createElement(Tasks, {
					channel: place.channel,
					services
				}) : /* @__PURE__ */ react$1.createElement(MyTasks, { services });
			}
		});
		const chat = chatParts(services);
		conversation.registerMessage(chat.message);
		conversation.registerLink(chat.link);
		conversation.registerLinkPreview(chat.preview);
		ctx.inject(["agents"], ({ agents }) => addTools(agents));
	}
	const noChannels = () => () => {};
	function OpenTasks({ channel, open, relay, ui }) {
		const session = useConnection(relay);
		if (!react$1.useSyncExternalStore(session?.channels.subscribeList ?? noChannels, () => {
			const about = session?.channels.get?.(channel);
			return !!about && !about.archived && hasTasks(about.channelType);
		})) return null;
		return /* @__PURE__ */ react$1.createElement(ui.IconButton, {
			"aria-label": "Tasks",
			icon: /* @__PURE__ */ react$1.createElement(Icon, { name: "board" }),
			onClick: () => open(tabOf(channel)),
			size: "sm",
			title: "Tasks"
		});
	}

exports.apply = apply;
return exports;
})({}, React, ReactDOM);
return plugin;
};
export const inject = ["react","relay","panels","pages","conversation","navigation"];
export const apply = (ctx) => load(ctx.react).apply(ctx);
