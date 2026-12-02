// Verbatim copy of `skills` 1.9.1 `find` (vercel-labs/skills, MIT License):
//   dist/_chunks/remove.mjs: terminal-escape stripping and sanitizeMetadata (952-963)
//   dist/cli.mjs: formatInstalls (14-19) and searchSkillsAPI through runSearchPrompt (42-212)
// Only imports, SEARCH_API_BASE and the exports are ours, plus lines marked `sk`: runSearchPrompt
// takes an optional third argument { label, none, search } so the same prompt can search Context7
// libraries. Without it, it is upstream's prompt unchanged.
import * as readline from "readline";
// sk: types for the strict build.
export type SearchHit = { name: string; slug?: string; source?: string; installs?: number };
export type SearchResult = { skills: SearchHit[]; exactCount?: number };
export type SearchOptions = { label?: string; none?: string; failed?: string; search?(query: string, owner: string | undefined, signal?: AbortSignal): Promise<SearchResult> };
const env = process.env;
const argv = process.argv;
const isTTY = process.stdout.isTTY === true;
const colorEnabled = !(env.NO_COLOR || argv.includes("--no-color")) && !!(env.FORCE_COLOR || argv.includes("--color") || env.CI || isTTY && env.TERM !== "dumb");
const sgr = (code: string) => colorEnabled ? `\x1b[${code}m` : "";
const RESET = sgr("0");
const BOLD = sgr("1");
const DIM = sgr("38;5;102");
const TEXT = sgr("38;5;145");
const CYAN = sgr("36");
const SEARCH_API_BASE = process.env.SKILLS_API_URL || "https://skills.sh";
const CSI_RE = /\x1b\[[\x30-\x3f]*[\x20-\x2f]*[\x40-\x7e]/g;
const OSC_RE = /\x1b\][\s\S]*?(?:\x07|\x1b\\)/g;
const DCS_PM_APC_RE = /\x1b[P^_][\s\S]*?(?:\x1b\\)/g;
const SIMPLE_ESC_RE = /\x1b[\x20-\x7e]/g;
const C1_RE = /[\x80-\x9f]/g;
const CONTROL_RE = /[\x00-\x06\x07\x08\x0b\x0c\x0d-\x1a\x1c-\x1f\x7f]/g;
function stripTerminalEscapes(str: string) {
	return str.replace(OSC_RE, "").replace(DCS_PM_APC_RE, "").replace(CSI_RE, "").replace(SIMPLE_ESC_RE, "").replace(C1_RE, "").replace(CONTROL_RE, "");
}
function sanitizeMetadata(str: string) {
	return stripTerminalEscapes(str).replace(/[\r\n]+/g, " ").trim();
}
function formatInstalls(count: number | undefined) {
	if (!count || count <= 0) return "";
	if (count >= 1e6) return `${(count / 1e6).toFixed(1).replace(/\.0$/, "")}M installs`;
	if (count >= 1e3) return `${(count / 1e3).toFixed(1).replace(/\.0$/, "")}K installs`;
	return `${count} install${count === 1 ? "" : "s"}`;
}
async function searchSkillsAPI(query: string, owner?: string): Promise<SearchHit[]> {
	try {
		const params = new URLSearchParams({ q: query });
		if (owner) params.set("owner", owner);
		const url = `${SEARCH_API_BASE}/api/search?${params.toString()}`;
		const res = await fetch(url);
		if (!res.ok) return [];
		return (await res.json()).skills.map((skill: { name: string; id: string; source?: string; installs?: number }) => ({
			name: sanitizeMetadata(skill.name),
			slug: sanitizeMetadata(skill.id),
			source: sanitizeMetadata(skill.source || ""),
			installs: skill.installs
		}));
	} catch {
		return [];
	}
}
const MIN_EXACT_RESULTS = 10;
const MAX_FALLBACK_TERMS = 6;
const MAX_MERGED_RESULTS = 25;
async function searchSkills(query: string, owner?: string) {
	const exact = await searchSkillsAPI(query, owner);
	const terms = [...new Set(query.trim().split(/\s+/).filter(Boolean))];
	if (exact.length >= MIN_EXACT_RESULTS || terms.length < 2 || terms.length > MAX_FALLBACK_TERMS) return {
		skills: exact,
		exactCount: exact.length
	};
	const subqueries = terms.map((_, i) => terms.filter((_, j) => j !== i).join(" "));
	const partialLists = await Promise.all(subqueries.map((q) => searchSkillsAPI(q, owner)));
	const seen = new Set(exact.map((skill) => skill.slug));
	const candidates = /* @__PURE__ */ new Map<string | undefined, { skill: SearchHit; hits: number; bestRank: number }>();
	for (const list of partialLists) list.forEach((skill, rank) => {
		if (seen.has(skill.slug)) return;
		const entry = candidates.get(skill.slug);
		if (entry) {
			entry.hits++;
			entry.bestRank = Math.min(entry.bestRank, rank);
		} else candidates.set(skill.slug, {
			skill,
			hits: 1,
			bestRank: rank
		});
	});
	const partial = [...candidates.values()].sort((a, b) => b.hits - a.hits || a.bestRank - b.bestRank || (b.skill.installs || 0) - (a.skill.installs || 0)).slice(0, Math.max(0, MAX_MERGED_RESULTS - exact.length)).map((entry) => entry.skill);
	return {
		skills: [...exact, ...partial],
		exactCount: exact.length
	};
}
const HIDE_CURSOR = "\x1B[?25l";
const SHOW_CURSOR = "\x1B[?25h";
const CLEAR_DOWN = "\x1B[J";
const MOVE_UP = (n: number) => `\x1b[${n}A`;
const MOVE_TO_COL = (n: number) => `\x1b[${n}G`;
async function runSearchPrompt(initialQuery = "", owner?: string, sk: SearchOptions = {}) { /* sk: optional label, noun and search function */
	let results: SearchHit[] = [];
	let selectedIndex = 0;
	let query = initialQuery;
	let loading = false;
	let debounceTimer: ReturnType<typeof setTimeout> | null = null;
	// sk: cancel superseded adapter requests and only offer rows for the current query.
	let request: AbortController | undefined, failed = false;
	let lastRenderedLines = 0;
	if (process.stdin.isTTY) process.stdin.setRawMode(true);
	readline.emitKeypressEvents(process.stdin);
	process.stdin.resume();
	process.stdout.write(HIDE_CURSOR);
	function render() {
		if (lastRenderedLines > 0) process.stdout.write(MOVE_UP(lastRenderedLines) + MOVE_TO_COL(1));
		process.stdout.write(CLEAR_DOWN);
		const lines: string[] = [];
		const cursor = `${BOLD}_${RESET}`;
		lines.push(`${TEXT}${sk.label ?? "Search skills:"}${RESET} ${query}${cursor}`); /* sk */
		lines.push("");
		if (!query || query.length < 2) lines.push(`${DIM}Start typing to search (min 2 chars)${RESET}`);
		else if (results.length === 0 && loading) lines.push(`${DIM}Searching…${RESET}`);
		else if (results.length === 0) lines.push(`${DIM}${failed ? sk.failed ?? "Search failed" : sk.none ?? "No skills found"}${RESET}`); /* sk */
		else {
			const offset = sk.search ? Math.max(0, selectedIndex - 7) : 0; /* sk: keep the selected adapter row visible */
			const visible = results.slice(offset, offset + 8);
			for (let i = 0; i < visible.length; i++) {
				const skill = visible[i];
				const isSelected = offset + i === selectedIndex;
				const arrow = isSelected ? `${BOLD}>${RESET}` : " ";
				const name = isSelected ? `${BOLD}${skill.name}${RESET}` : `${TEXT}${skill.name}${RESET}`;
				const source = skill.source ? ` ${DIM}${skill.source}${RESET}` : "";
				const installs = formatInstalls(skill.installs);
				const installsBadge = installs ? ` ${CYAN}${installs}${RESET}` : "";
				const loadingIndicator = loading && i === 0 ? ` ${DIM}…${RESET}` : "";
				lines.push(`  ${arrow} ${name}${source}${installsBadge}${loadingIndicator}`);
			}
		}
		lines.push("");
		lines.push(`${DIM}up/down navigate | enter select | esc cancel${RESET}`);
		for (const line of lines) process.stdout.write(line + "\n");
		lastRenderedLines = lines.length;
	}
	function triggerSearch(q: string) {
		// sk: default find retains upstream's behaviour.
		if (sk.search) {
			request?.abort();
			request = new AbortController();
			results = [];
			selectedIndex = 0;
			failed = false;
		}
		const signal = request?.signal;
		if (debounceTimer) {
			clearTimeout(debounceTimer);
			debounceTimer = null;
		}
		loading = false;
		if (!q || q.length < 2) {
			results = [];
			selectedIndex = 0;
			render();
			return;
		}
		loading = true;
		render();
		const debounceMs = Math.max(150, 350 - q.length * 50);
		debounceTimer = setTimeout(async () => {
			try {
				const found = await (sk.search ?? searchSkills)(q, owner, signal); /* sk */
				if (signal?.aborted) return;
				results = found.skills;
				selectedIndex = 0;
			} catch {
				if (signal?.aborted) return;
				failed = !!sk.search;
				results = [];
			} finally {
				if (!signal?.aborted) {
					loading = false;
					debounceTimer = null;
					render();
				}
			}
		}, debounceMs);
	}
	if (initialQuery) triggerSearch(initialQuery);
	render();
	return new Promise<SearchHit | null>((resolve) => {
		function cleanup() {
			if (sk.search) {
				clearTimeout(debounceTimer ?? undefined);
				request?.abort();
			}
			process.stdin.removeListener("keypress", handleKeypress);
			if (process.stdin.isTTY) process.stdin.setRawMode(false);
			process.stdout.write(SHOW_CURSOR);
			process.stdin.pause();
		}
		function handleKeypress(_ch: string | undefined, key: readline.Key | undefined) {
			if (!key) return;
			if (key.name === "escape" || key.ctrl && key.name === "c") {
				cleanup();
				resolve(null);
				return;
			}
			if (key.name === "return") {
				if (sk.search && (loading || !results[selectedIndex])) return;
				cleanup();
				resolve(results[selectedIndex] || null);
				return;
			}
			if (key.name === "up") {
				selectedIndex = Math.max(0, selectedIndex - 1);
				render();
				return;
			}
			if (key.name === "down") {
				selectedIndex = Math.min(Math.max(0, results.length - 1), selectedIndex + 1);
				render();
				return;
			}
			if (key.name === "backspace") {
				if (query.length > 0) {
					query = query.slice(0, -1);
					triggerSearch(query);
				}
				return;
			}
			if (key.sequence && !key.ctrl && !key.meta && key.sequence.length === 1) {
				const char = key.sequence;
				if (char >= " " && char <= "~") {
					query += char;
					triggerSearch(query);
				}
			}
		}
		process.stdin.on("keypress", handleKeypress);
	});
}
export { formatInstalls, searchSkills, runSearchPrompt, RESET, BOLD, DIM, TEXT, CYAN };
