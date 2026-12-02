// Verbatim copy of the prompt code in `skills` 1.9.1 (vercel-labs/skills, MIT License,
// dist/_chunks/remove.mjs lines 967-1361): searchMultiselect and its helpers. Only the imports
// and the exports at the bottom are ours, plus one change marked `sk: unit`: an optional `unit`
// option for the two Select All descriptions (default "skills", as upstream).
import * as readline from "readline";
import { Writable } from "stream";
import { stripVTControlCharacters } from "node:util";
import picocolors from "picocolors";
// sk: types for the strict build.
export type MultiselectItem = { value: string; label: string; hint?: string; detail?: string; group?: string };
export type SearchEntry = { type: "item"; item: MultiselectItem } | { type: "group"; group: string; items: MultiselectItem[]; collapsed: boolean };
export type MultiselectOptions = { message: string; items: MultiselectItem[]; maxVisible?: number; initialSelected?: string[]; required?: boolean; lockedSection?: { title: string; items: { value: string; label: string }[]; hiddenCount?: number }; searchable?: boolean; showDetail?: boolean; detailLines?: number; showSelectedSummary?: boolean; selectGroups?: boolean; selectAll?: boolean; unit?: string };
const env = process.env;
const argv = process.argv;
const isTTY = process.stdout.isTTY === true;
const colorEnabled = !(env.NO_COLOR || argv.includes("--no-color")) && !!(env.FORCE_COLOR || argv.includes("--color") || env.CI || isTTY && env.TERM !== "dumb");
const pc = picocolors.createColors(colorEnabled);
const silentOutput = new Writable({ write(_chunk, _encoding, callback) {
	callback();
} });
const S_STEP_ACTIVE = pc.green("◆");
const S_STEP_CANCEL = pc.red("■");
const S_STEP_SUBMIT = pc.green("◇");
const S_RADIO_ACTIVE = pc.green("●");
const S_RADIO_INACTIVE = pc.dim("○");
pc.green("✓");
const S_BULLET = pc.green("•");
const S_BAR = pc.dim("│");
const S_BAR_H = pc.dim("─");
const cancelSymbol = Symbol("cancel");
function approxStringWidth(plain: string) {
	let width = 0;
	for (const ch of plain) {
		const code = ch.codePointAt(0);
		if (code === undefined || code === 0) continue;
		width += code >= 4352 && code <= 4447 || code >= 8986 && code <= 8987 || code >= 9001 && code <= 9002 || code >= 9193 && code <= 9196 || code === 9200 || code === 9203 || code >= 9725 && code <= 9726 || code >= 9748 && code <= 9749 || code >= 9800 && code <= 9811 || code >= 9855 && code <= 9855 || code >= 9875 && code <= 9875 || code >= 9889 && code <= 9889 || code >= 9898 && code <= 9899 || code >= 9917 && code <= 9918 || code >= 9924 && code <= 9925 || code >= 9934 && code <= 9934 || code >= 9940 && code <= 9940 || code >= 9962 && code <= 9962 || code >= 9970 && code <= 9971 || code >= 9973 && code <= 9973 || code >= 9978 && code <= 9978 || code >= 9981 && code <= 9981 || code >= 9989 && code <= 9989 || code >= 9994 && code <= 9995 || code >= 10024 && code <= 10024 || code >= 10060 && code <= 10060 || code >= 10062 && code <= 10062 || code >= 10067 && code <= 10069 || code >= 10071 && code <= 10071 || code >= 10133 && code <= 10135 || code >= 10160 && code <= 10160 || code >= 10175 && code <= 10175 || code >= 11035 && code <= 11036 || code >= 11088 && code <= 11088 || code >= 11093 && code <= 11093 || code >= 11904 && code <= 42191 && code !== 12351 || code >= 43360 && code <= 43388 || code >= 44032 && code <= 55203 || code >= 63744 && code <= 64255 || code >= 65040 && code <= 65049 || code >= 65072 && code <= 65135 || code >= 65280 && code <= 65376 || code >= 65504 && code <= 65510 || code >= 126976 && code <= 129535 ? 2 : 1;
	}
	return width;
}
function visualRowsForLine(line: string, columns: number) {
	const plain = stripVTControlCharacters(line);
	const cols = Math.max(1, columns);
	const w = approxStringWidth(plain);
	return Math.max(1, Math.ceil(w / cols));
}
function countVisualRowsForLines(lines: string[], columns?: number) {
	const cols = columns !== void 0 && columns > 0 ? columns : process.stdout.columns && process.stdout.columns > 0 ? process.stdout.columns : 80;
	return lines.reduce((sum, line) => sum + visualRowsForLine(line, cols), 0);
}
function truncateToWidth(text: string, width: number) {
	let truncated = "";
	for (const char of text) {
		if (approxStringWidth(truncated + char) > width) break;
		truncated += char;
	}
	return truncated;
}
function formatDetailLines(detail: string | undefined, width: number, maxLines: number) {
	const safeWidth = Math.max(1, width);
	const normalized = detail?.replace(/\s+/g, " ").trim() ?? "";
	const lines: string[] = [];
	let remaining = normalized;
	while (remaining && lines.length < maxLines) {
		if (approxStringWidth(remaining) <= safeWidth) {
			lines.push(remaining);
			remaining = "";
			break;
		}
		const candidate = truncateToWidth(remaining, safeWidth);
		const breakAt = candidate.lastIndexOf(" ");
		if (breakAt > 0) {
			lines.push(candidate.slice(0, breakAt).trimEnd());
			remaining = remaining.slice(breakAt).trimStart();
		} else {
			lines.push(candidate);
			remaining = remaining.slice(candidate.length).trimStart();
		}
	}
	if (remaining && lines.length > 0) {
		const last = lines.length - 1;
		lines[last] = `${truncateToWidth(lines[last], Math.max(0, safeWidth - 1)).trimEnd()}…`;
	}
	while (lines.length < maxLines) lines.push("");
	return lines;
}
function buildSearchEntries(items: MultiselectItem[], selectGroups: boolean, collapsedGroups: Set<string> = /* @__PURE__ */ new Set()): SearchEntry[] {
	if (!selectGroups) return items.map<SearchEntry>((item) => ({
		type: "item",
		item
	}));
	const entries: SearchEntry[] = [];
	let index = 0;
	while (index < items.length) {
		const item = items[index];
		if (!item.group) {
			entries.push({
				type: "item",
				item
			});
			index += 1;
			continue;
		}
		const groupItems: MultiselectItem[] = [];
		while (index < items.length && items[index].group === item.group) {
			groupItems.push(items[index]);
			index += 1;
		}
		const collapsed = collapsedGroups.has(item.group);
		entries.push({
			type: "group",
			group: item.group,
			items: groupItems,
			collapsed
		});
		if (!collapsed) entries.push(...groupItems.map<SearchEntry>((groupItem) => ({
			type: "item",
			item: groupItem
		})));
	}
	return entries;
}
function toggleSearchEntry(selected: Set<string>, entry: SearchEntry | undefined) {
	if (entry?.type === "group") {
		const allSelected = entry.items.every((item) => selected.has(item.value));
		for (const item of entry.items) if (allSelected) selected.delete(item.value);
		else selected.add(item.value);
	} else if (entry?.type === "item") {
		if (selected.has(entry.item.value)) selected.delete(entry.item.value);
		else selected.add(entry.item.value);
	}
}
function getSelectAllState(selected: Set<string>, items: MultiselectItem[]) {
	const selectedCount = items.filter((item) => selected.has(item.value)).length;
	if (selectedCount === 0) return "none";
	if (selectedCount === items.length) return "all";
	return "partial";
}
function toggleAllItems(selected: Set<string>, items: MultiselectItem[]) {
	const shouldClear = getSelectAllState(selected, items) === "all";
	for (const item of items) if (shouldClear) selected.delete(item.value);
	else selected.add(item.value);
}
async function searchMultiselect(options: MultiselectOptions) {
	const { message, items, maxVisible = 8, initialSelected = [], required = false, lockedSection, searchable = true, showDetail = false, detailLines = 2, showSelectedSummary = true, selectGroups = false, selectAll = false } = options;
	return new Promise<string[] | typeof cancelSymbol>((resolve) => {
		const rl = readline.createInterface({
			input: process.stdin,
			output: silentOutput,
			terminal: false
		});
		if (process.stdin.isTTY) process.stdin.setRawMode(true);
		readline.emitKeypressEvents(process.stdin, rl);
		let query = "";
		let cursor = 0;
		const selected = new Set<string>(initialSelected);
		const collapsedGroups = /* @__PURE__ */ new Set<string>();
		let lastRenderHeight = 0;
		const lockedValues = lockedSection ? lockedSection.items.map((i) => i.value) : [];
		const filter = (item: MultiselectItem, q: string) => {
			if (!q) return true;
			const lowerQ = q.toLowerCase();
			return item.label.toLowerCase().includes(lowerQ) || String(item.value).toLowerCase().includes(lowerQ);
		};
		const getFiltered = () => {
			return items.filter((item) => filter(item, query));
		};
		const render = (state = "active") => {
			const lines: string[] = [];
			const filtered = getFiltered();
			const entries = buildSearchEntries(filtered, selectGroups, collapsedGroups);
			const hasSelectAll = selectAll && items.length > 0;
			const entryCursor = cursor - (hasSelectAll ? 1 : 0);
			const icon = state === "active" ? S_STEP_ACTIVE : state === "cancel" ? S_STEP_CANCEL : S_STEP_SUBMIT;
			lines.push(`${icon}  ${pc.bold(message)}`);
			if (state === "active") {
				if (lockedSection && lockedSection.items.length > 0) {
					lines.push(`${S_BAR}`);
					const lockedTitle = `${pc.bold(lockedSection.title)} ${pc.dim("── always included")}`;
					lines.push(`${S_BAR}  ${S_BAR_H}${S_BAR_H} ${lockedTitle} ${S_BAR_H.repeat(12)}`);
					for (const item of lockedSection.items) lines.push(`${S_BAR}    ${S_BULLET} ${pc.bold(item.label)}`);
					if (lockedSection.hiddenCount && lockedSection.hiddenCount > 0) lines.push(`${S_BAR}    ${pc.dim(`…and ${lockedSection.hiddenCount} more`)}`);
					lines.push(`${S_BAR}`);
					lines.push(`${S_BAR}  ${S_BAR_H}${S_BAR_H} ${pc.bold("Additional agents")} ${S_BAR_H.repeat(29)}`);
				}
				if (searchable) {
					const searchLine = `${S_BAR}  ${pc.dim("Search:")} ${query}${pc.inverse(" ")}`;
					lines.push(searchLine);
					lines.push(`${S_BAR}  ${pc.dim("↑↓ move, space select, ctrl+a select all, enter confirm")}`);
					lines.push(`${S_BAR}`);
				}
				if (hasSelectAll) {
					const selectedCount = items.filter((item) => selected.has(item.value)).length;
					const selectAllState = getSelectAllState(selected, items);
					const radio = selectAllState === "all" ? S_RADIO_ACTIVE : selectAllState === "partial" ? pc.yellow("◐") : S_RADIO_INACTIVE;
					const isCursor = cursor === 0;
					const prefix = isCursor ? pc.cyan("❯") : " ";
					const label = isCursor ? pc.underline(pc.bold("Select All")) : pc.bold("Select All");
					lines.push(`${S_BAR} ${prefix} ${radio} ${label} ${pc.dim(`(${selectedCount}/${items.length})`)}`);
					lines.push(`${S_BAR}   ${S_BAR_H.repeat(36)}`);
				}
				const columns = process.stdout.columns && process.stdout.columns > 0 ? process.stdout.columns : 80;
				const buildFooterLines = (includeDetail: boolean, includeSelectedSummary: boolean) => {
					const footerLines: string[] = [];
					if (includeDetail) {
						const entry = entries[entryCursor];
						const detail = hasSelectAll && cursor === 0 ? `Select or clear all ${items.length} ${options.unit ?? "skills"}.` /* sk: unit */ : entry?.type === "group" ? `Select all ${entry.items.length} ${options.unit ?? "skills"} in ${entry.group}.` /* sk: unit */ : entry?.item.detail;
						const detailWidth = Math.max(1, columns - 5);
						footerLines.push(`${S_BAR}`);
						footerLines.push(`${S_BAR}  ${pc.dim("Description")}`);
						for (const line of formatDetailLines(detail, detailWidth, detailLines)) footerLines.push(`${S_BAR}  ${pc.dim(line)}`);
					}
					if (includeSelectedSummary) {
						footerLines.push(`${S_BAR}`);
						const allSelectedLabels = [...lockedSection ? lockedSection.items.map((i) => i.label) : [], ...items.filter((item) => selected.has(item.value)).map((item) => item.label)];
						if (allSelectedLabels.length === 0) footerLines.push(`${S_BAR}  ${pc.dim("Selected: (none)")}`);
						else {
							const summary = allSelectedLabels.length <= 3 ? allSelectedLabels.join(", ") : `${allSelectedLabels.slice(0, 3).join(", ")} +${allSelectedLabels.length - 3} more`;
							footerLines.push(`${S_BAR}  ${pc.green("Selected:")} ${summary}`);
						}
					}
					if (!searchable) {
						footerLines.push(`${S_BAR}`);
						footerLines.push(`${S_BAR}  ${pc.dim("↑↓ move, ←→ collapse/expand, space select, enter confirm")}`);
					}
					footerLines.push(`${pc.dim("└")}`);
					return footerLines;
				};
				const buildItemLines = (visibleLimit: number) => {
					if (filtered.length === 0) return [`${S_BAR}  ${pc.dim("No matches found")}`];
					const itemLines: string[] = [];
					const visibleStart = Math.max(0, Math.min(entryCursor - Math.floor(visibleLimit / 2), entries.length - visibleLimit));
					const visibleEnd = Math.min(entries.length, visibleStart + visibleLimit);
					const visibleEntries = entries.slice(visibleStart, visibleEnd);
					for (let i = 0; i < visibleEntries.length; i++) {
						const entry = visibleEntries[i];
						const isCursor = visibleStart + i === entryCursor;
						if (entry.type === "group") {
							const selectedCount = entry.items.filter((item) => selected.has(item.value)).length;
							const radio = selectedCount === entry.items.length ? S_RADIO_ACTIVE : selectedCount > 0 ? pc.yellow("◐") : S_RADIO_INACTIVE;
							const label = isCursor ? pc.underline(pc.bold(entry.group)) : pc.bold(entry.group);
							const prefix = isCursor ? pc.cyan("❯") : " ";
							const disclosure = pc.dim(entry.collapsed ? "▸" : "▾");
							itemLines.push(`${S_BAR} ${prefix} ${disclosure} ${radio} ${label}`);
							continue;
						}
						const item = entry.item;
						const radio = selected.has(item.value) ? S_RADIO_ACTIVE : S_RADIO_INACTIVE;
						const label = isCursor ? pc.underline(item.label) : item.label;
						const hint = item.hint ? pc.dim(` (${item.hint})`) : "";
						const prefix = isCursor ? pc.cyan("❯") : " ";
						const groupItems = selectGroups && item.group ? filtered.filter((i) => i.group === item.group) : [];
						const isLastInGroup = groupItems.at(-1) === item;
						const tree = groupItems.length > 0 ? `${pc.dim(isLastInGroup ? "└─" : "├─")} ` : "";
						itemLines.push(`${S_BAR} ${prefix} ${tree}${radio} ${label}${hint}`);
					}
					const hiddenBefore = visibleStart;
					const hiddenAfter = entries.length - visibleEnd;
					if (hiddenBefore > 0 || hiddenAfter > 0) {
						const parts: string[] = [];
						if (hiddenBefore > 0) parts.push(`↑ ${hiddenBefore} more`);
						if (hiddenAfter > 0) parts.push(`↓ ${hiddenAfter} more`);
						itemLines.push(`${S_BAR}  ${pc.dim(parts.join("  "))}`);
					}
					return itemLines;
				};
				const terminalRows = process.stdout.rows && process.stdout.rows > 0 ? process.stdout.rows : void 0;
				const maxFrameRows = terminalRows ? Math.max(1, terminalRows - 1) : void 0;
				const fitFrame = (includeDetail: boolean, includeSelectedSummary: boolean) => {
					const footerLines = buildFooterLines(includeDetail, includeSelectedSummary);
					let visibleLimit = Math.max(1, maxVisible);
					let itemLines = buildItemLines(visibleLimit);
					let frameRows = countVisualRowsForLines([
						...lines,
						...itemLines,
						...footerLines
					], columns);
					while (maxFrameRows && frameRows > maxFrameRows && visibleLimit > 1) {
						visibleLimit -= 1;
						itemLines = buildItemLines(visibleLimit);
						frameRows = countVisualRowsForLines([
							...lines,
							...itemLines,
							...footerLines
						], columns);
					}
					return {
						itemLines,
						footerLines,
						frameRows
					};
				};
				let includeDetail = showDetail;
				let includeSelectedSummary = showSelectedSummary;
				let fitted = fitFrame(includeDetail, includeSelectedSummary);
				if (maxFrameRows && fitted.frameRows > maxFrameRows && includeDetail) {
					includeDetail = false;
					fitted = fitFrame(includeDetail, includeSelectedSummary);
				}
				if (maxFrameRows && fitted.frameRows > maxFrameRows && includeSelectedSummary) {
					includeSelectedSummary = false;
					fitted = fitFrame(includeDetail, includeSelectedSummary);
				}
				lines.push(...fitted.itemLines, ...fitted.footerLines);
			} else if (state === "submit") {
				const allSelectedLabels = [...lockedSection ? lockedSection.items.map((i) => i.label) : [], ...items.filter((item) => selected.has(item.value)).map((item) => item.label)];
				lines.push(`${S_BAR}  ${pc.dim(allSelectedLabels.join(", "))}`);
			} else if (state === "cancel") lines.push(`${S_BAR}  ${pc.strikethrough(pc.dim("Cancelled"))}`);
			const clearPreviousFrame = lastRenderHeight > 0 ? `\x1b[${lastRenderHeight}A\x1b[J` : "";
			process.stdout.write(clearPreviousFrame + lines.join("\n") + "\n");
			lastRenderHeight = countVisualRowsForLines(lines, process.stdout.columns);
		};
		const cleanup = () => {
			rl.removeListener("close", closeHandler);
			process.stdin.removeListener("keypress", keypressHandler);
			if (process.stdin.isTTY) process.stdin.setRawMode(false);
			rl.close();
		};
		let settled = false;
		const submit = () => {
			if (settled) return;
			if (required && selected.size === 0 && lockedValues.length === 0) return;
			settled = true;
			render("submit");
			cleanup();
			resolve([...lockedValues, ...Array.from(selected)]);
		};
		const cancel = () => {
			if (settled) return;
			settled = true;
			render("cancel");
			cleanup();
			resolve(cancelSymbol);
		};
		const closeHandler = () => {
			cancel();
		};
		const keypressHandler = (_str: string | undefined, key: readline.Key | undefined) => {
			if (!key) return;
			const entries = buildSearchEntries(getFiltered(), selectGroups, collapsedGroups);
			const hasSelectAll = selectAll && items.length > 0;
			const cursorOffset = hasSelectAll ? 1 : 0;
			const entry = entries[cursor - cursorOffset];
			if (key.name === "return") {
				submit();
				return;
			}
			if (key.name === "escape" || key.ctrl && key.name === "c") {
				cancel();
				return;
			}
			if (key.name === "up") {
				cursor = Math.max(0, cursor - 1);
				render();
				return;
			}
			if (key.name === "down") {
				cursor = Math.min(entries.length + cursorOffset - 1, cursor + 1);
				render();
				return;
			}
			if (selectGroups && key.name === "right") {
				if (entry?.type === "group" && entry.collapsed) {
					collapsedGroups.delete(entry.group);
					render();
				}
				return;
			}
			if (selectGroups && key.name === "left") {
				const group = entry?.type === "group" ? entry.group : entry?.item.group;
				if (group) {
					collapsedGroups.add(group);
					cursor = buildSearchEntries(getFiltered(), selectGroups, collapsedGroups).findIndex((collapsedEntry) => collapsedEntry.type === "group" && collapsedEntry.group === group) + cursorOffset;
					render();
				}
				return;
			}
			if (key.name === "space") {
				if (hasSelectAll && cursor === 0) toggleAllItems(selected, items);
				else toggleSearchEntry(selected, entry);
				render();
				return;
			}
			if (key.ctrl && key.name === "a") {
				const filtered = getFiltered();
				const allSelected = filtered.every((item) => selected.has(item.value));
				for (const item of filtered) if (allSelected) selected.delete(item.value);
				else selected.add(item.value);
				render();
				return;
			}
			if (key.name === "backspace") {
				query = query.slice(0, -1);
				cursor = 0;
				render();
				return;
			}
			if (searchable && key.sequence && !key.ctrl && !key.meta && key.sequence.length === 1) {
				query += key.sequence;
				cursor = 0;
				render();
				return;
			}
		};
		process.stdin.on("keypress", keypressHandler);
		rl.on("close", closeHandler);
		if (process.stdin.readableEnded || process.stdin.destroyed) {
			cancel();
			return;
		}
		render();
	});
}
const isCancelled = (value: unknown) => typeof value === "symbol";
export { searchMultiselect, isCancelled, cancelSymbol, pc, S_BAR, S_BAR_H, S_STEP_ACTIVE, S_STEP_SUBMIT, S_STEP_CANCEL, S_RADIO_ACTIVE, S_RADIO_INACTIVE, formatDetailLines, countVisualRowsForLines };
