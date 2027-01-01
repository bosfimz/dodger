import { DodgeCatalogue, DodgeStartsOn, IsDodgeOn, WALK } from "../dodges"
import { Settings } from "../menu"
import { ApplyChoices, OnChoices, SetDodgeMap, Snapshot } from "../store"

interface ISaved {
	id: number
	choices: ReturnType<typeof Snapshot>
}

const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
const CODE_LIMIT = 8000
/** Indexes in a share code. Append only: an old code stores these numbers. */
const WORDS = [
	"walk",
	"antimage_counterspell",
	"puck_phase_shift",
	"templar_assassin_refraction",
	"item_manta",
	"item_lotus_orb",
	"item_blade_mail",
	"item_cyclone",
	"item_wind_waker",
	"item_force_staff",
	"item_hurricane_pike",
	"item_blink",
	"item_arcane_blink",
	"item_swift_blink",
	"item_overwhelming_blink",
	"item_glimmer_cape",
	"item_ghost",
	"item_pipe",
	"item_minotaur_horn",
	"item_black_king_bar",
	"axe_culling_blade",
	"chaos_knight_phantasm",
	"dawnbreaker_solar_guardian",
	"faceless_void_time_walk_reverse",
	"furion_teleportation",
	"item_bottle",
	"item_invis_sword",
	"item_satanic",
	"item_shadow_amulet",
	"item_silver_edge",
	"juggernaut_omni_slash",
	"juggernaut_swift_slash",
	"life_stealer_infest",
	"magnataur_skewer",
	"muerta_pierce_the_veil",
	"phoenix_supernova",
	"rattletrap_hookshot",
	"spectre_reality",
	"techies_suicide",
	"troll_warlord_battle_trance",
	"tusk_snowball",
	"vengefulspirit_nether_swap"
]
const WORD_ID = new Map<string, number>()
for (let i = 0; i < WORDS.length; i++) {
	WORD_ID.set(WORDS[i], i)
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}

function namesOf(value: unknown): string[] | undefined {
	if (!Array.isArray(value) || value.length > 200) {
		return undefined
	}
	const names: string[] = []
	for (let i = 0; i < value.length; i++) {
		const name = value[i]
		if (typeof name !== "string" || name.length === 0 || name.length > 80) {
			return undefined
		}
		names.push(name)
	}
	return names
}

function flagsOf(value: unknown): Record<string, boolean> | undefined {
	if (!isRecord(value)) {
		return undefined
	}
	const flags: Record<string, boolean> = {}
	const keys = Object.keys(value)
	if (keys.length > 400) {
		return undefined
	}
	for (let i = 0; i < keys.length; i++) {
		const key = keys[i]
		const flag = value[key]
		if (key.length === 0 || key.length > 80 || typeof flag !== "boolean") {
			return undefined
		}
		flags[key] = flag
	}
	return flags
}

function blocksOf(value: unknown): Record<string, string[]> | undefined {
	if (!isRecord(value)) {
		return undefined
	}
	const blocked: Record<string, string[]> = {}
	const keys = Object.keys(value)
	if (keys.length > 400) {
		return undefined
	}
	for (let i = 0; i < keys.length; i++) {
		const key = keys[i]
		const names = namesOf(value[key])
		if (key.length === 0 || key.length > 80 || names === undefined) {
			return undefined
		}
		blocked[key] = names
	}
	return blocked
}

function encodeBytes(bytes: number[]): string {
	let value = 0n
	for (let i = 0; i < bytes.length; i++) {
		value = (value << 8n) | BigInt(bytes[i])
	}
	if (value === 0n) {
		return ALPHABET[0]
	}
	let text = ""
	while (value > 0n) {
		text = ALPHABET[Number(value % 62n)] + text
		value /= 62n
	}
	return text
}

function decodeBytes(text: string): number[] | undefined {
	let value = 0n
	for (let i = 0; i < text.length; i++) {
		const digit = ALPHABET.indexOf(text[i])
		if (digit < 0) {
			return undefined
		}
		value = value * 62n + BigInt(digit)
	}
	if (value === 0n) {
		return [0]
	}
	const bytes: number[] = []
	while (value > 0n) {
		bytes.push(Number(value & 0xffn))
		value >>= 8n
	}
	bytes.reverse()
	return bytes
}

function utf8(text: string): number[] {
	const bytes: number[] = []
	for (let i = 0; i < text.length; i++) {
		const code = text.charCodeAt(i)
		if (code < 0x80) {
			bytes.push(code)
		} else if (code < 0x800) {
			bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
		} else {
			bytes.push(
				0xe0 | (code >> 12),
				0x80 | ((code >> 6) & 0x3f),
				0x80 | (code & 0x3f)
			)
		}
	}
	return bytes
}

function fromUtf8(bytes: number[]): string | undefined {
	let text = ""
	for (let i = 0; i < bytes.length; i++) {
		const byte = bytes[i]
		if (byte < 0x80) {
			text += String.fromCharCode(byte)
			continue
		}
		if ((byte & 0xe0) === 0xc0 && i + 1 < bytes.length) {
			text += String.fromCharCode(((byte & 0x1f) << 6) | (bytes[i + 1] & 0x3f))
			i += 1
			continue
		}
		if ((byte & 0xf0) === 0xe0 && i + 2 < bytes.length) {
			text += String.fromCharCode(
				((byte & 0x0f) << 12) |
					((bytes[i + 1] & 0x3f) << 6) |
					(bytes[i + 2] & 0x3f)
			)
			i += 2
			continue
		}
		return undefined
	}
	return text
}

function pushText(bytes: number[], text: string): void {
	const raw = utf8(text).slice(0, 255)
	bytes.push(raw.length)
	for (let i = 0; i < raw.length; i++) {
		bytes.push(raw[i])
	}
}

function pushName(bytes: number[], name: string): void {
	const id = WORD_ID.get(name)
	if (id !== undefined) {
		bytes.push(id)
		return
	}
	const raw = utf8(name).slice(0, 255)
	bytes.push(255, raw.length)
	for (let i = 0; i < raw.length; i++) {
		bytes.push(raw[i])
	}
}

function pushCount(bytes: number[], count: number): void {
	bytes.push(count & 255, (count >> 8) & 255)
}

function group(text: string): string {
	let out = ""
	for (let i = 0; i < text.length; i++) {
		if (i > 0 && i % 4 === 0) {
			out += "-"
		}
		out += text[i]
	}
	return out
}

interface IRead {
	bytes: number[]
	at: number
}

function readByte(cursor: IRead): number | undefined {
	if (cursor.at >= cursor.bytes.length) {
		return undefined
	}
	const byte = cursor.bytes[cursor.at]
	cursor.at++
	return byte
}

function readCount(cursor: IRead): number | undefined {
	const low = readByte(cursor)
	const high = readByte(cursor)
	if (low === undefined || high === undefined) {
		return undefined
	}
	return low | (high << 8)
}

function readText(cursor: IRead): string | undefined {
	const length = readByte(cursor)
	if (length === undefined) {
		return undefined
	}
	const raw: number[] = []
	for (let i = 0; i < length; i++) {
		const byte = readByte(cursor)
		if (byte === undefined) {
			return undefined
		}
		raw.push(byte)
	}
	return fromUtf8(raw)
}

function readName(cursor: IRead): string | undefined {
	const id = readByte(cursor)
	if (id === undefined) {
		return undefined
	}
	if (id < 255) {
		return WORDS[id]
	}
	return readText(cursor)
}

function pack(choices: ISaved["choices"], name: string): string {
	const bytes: number[] = [2]
	pushText(bytes, name.slice(0, 32))
	const dodgeKeys = Object.keys(choices.dodges).filter(
		key => choices.dodges[key] !== DodgeStartsOn(key)
	)
	pushCount(bytes, dodgeKeys.length)
	for (let i = 0; i < dodgeKeys.length; i++) {
		pushName(bytes, dodgeKeys[i])
		bytes.push(choices.dodges[dodgeKeys[i]] ? 1 : 0)
	}
	pushCount(bytes, choices.order.length)
	for (let i = 0; i < choices.order.length; i++) {
		pushName(bytes, choices.order[i])
	}
	const threatKeys = Object.keys(choices.threats)
	pushCount(bytes, threatKeys.length)
	for (let i = 0; i < threatKeys.length; i++) {
		pushName(bytes, threatKeys[i])
		bytes.push(choices.threats[threatKeys[i]] ? 1 : 0)
	}
	const blockKeys = Object.keys(choices.blocked)
	pushCount(bytes, blockKeys.length)
	for (let i = 0; i < blockKeys.length; i++) {
		const list = choices.blocked[blockKeys[i]]
		pushName(bytes, blockKeys[i])
		pushCount(bytes, list.length)
		for (let j = 0; j < list.length; j++) {
			pushName(bytes, list[j])
		}
	}
	const allyKeys = Object.keys(choices.allies).filter(key => choices.allies[key])
	if (allyKeys.length > 0) {
		pushCount(bytes, allyKeys.length)
		for (let i = 0; i < allyKeys.length; i++) {
			pushName(bytes, allyKeys[i])
		}
	}
	let sum = 0
	for (let i = 0; i < bytes.length; i++) {
		sum = (sum + bytes[i]) & 255
	}
	bytes.push(sum)
	return group(encodeBytes(bytes))
}

function unpackV1(
	bytes: number[]
): { name: string; choices: ISaved["choices"] } | undefined {
	const text = fromUtf8(bytes)
	if (text === undefined) {
		return undefined
	}
	let parsed: unknown
	try {
		parsed = JSON.parse(text)
	} catch {
		return undefined
	}
	if (!isRecord(parsed) || parsed.v !== 1) {
		return undefined
	}
	const dodges = flagsOf(parsed.d)
	const order = namesOf(parsed.o)
	const threats = flagsOf(parsed.t)
	const blocked = blocksOf(parsed.b)
	const title = typeof parsed.n === "string" ? parsed.n.trim().slice(0, 32) : ""
	if (
		dodges === undefined ||
		order === undefined ||
		threats === undefined ||
		blocked === undefined
	) {
		return undefined
	}
	return {
		name: title === "" ? "Shared" : title,
		choices: { dodges, order, threats, blocked, allies: {} }
	}
}

function unpackV2(
	bytes: number[]
): { name: string; choices: ISaved["choices"] } | undefined {
	if (bytes.length < 2 || bytes[0] !== 2) {
		return undefined
	}
	let sum = 0
	for (let i = 0; i < bytes.length - 1; i++) {
		sum = (sum + bytes[i]) & 255
	}
	if (sum !== bytes[bytes.length - 1]) {
		return undefined
	}
	const cursor: IRead = { bytes: bytes.slice(0, -1), at: 1 }
	const title = readText(cursor)
	const dodgeCount = readCount(cursor)
	if (title === undefined || dodgeCount === undefined || dodgeCount > 400) {
		return undefined
	}
	const dodges: Record<string, boolean> = {}
	for (let i = 0; i < dodgeCount; i++) {
		const ability = readName(cursor)
		const flag = readByte(cursor)
		if (ability === undefined || (flag !== 0 && flag !== 1)) {
			return undefined
		}
		dodges[ability] = flag === 1
	}
	const orderCount = readCount(cursor)
	if (orderCount === undefined || orderCount > 200) {
		return undefined
	}
	const order: string[] = []
	for (let i = 0; i < orderCount; i++) {
		const ability = readName(cursor)
		if (ability === undefined) {
			return undefined
		}
		order.push(ability)
	}
	const threatCount = readCount(cursor)
	if (threatCount === undefined || threatCount > 400) {
		return undefined
	}
	const threats: Record<string, boolean> = {}
	for (let i = 0; i < threatCount; i++) {
		const ability = readName(cursor)
		const flag = readByte(cursor)
		if (ability === undefined || (flag !== 0 && flag !== 1)) {
			return undefined
		}
		threats[ability] = flag === 1
	}
	const blockCount = readCount(cursor)
	if (blockCount === undefined || blockCount > 400) {
		return undefined
	}
	const blocked: Record<string, string[]> = {}
	for (let i = 0; i < blockCount; i++) {
		const threat = readName(cursor)
		const listCount = readCount(cursor)
		if (threat === undefined || listCount === undefined || listCount > 200) {
			return undefined
		}
		const list: string[] = []
		for (let j = 0; j < listCount; j++) {
			const ability = readName(cursor)
			if (ability === undefined) {
				return undefined
			}
			list.push(ability)
		}
		blocked[threat] = list
	}
	const allies: Record<string, boolean> = {}
	if (cursor.at < cursor.bytes.length) {
		const allyCount = readCount(cursor)
		if (allyCount === undefined || allyCount > 24) {
			return undefined
		}
		for (let i = 0; i < allyCount; i++) {
			const ally = readName(cursor)
			if (ally === undefined) {
				return undefined
			}
			allies[ally] = true
		}
	}
	if (cursor.at !== cursor.bytes.length) {
		return undefined
	}
	return {
		name: title.trim() === "" ? "Shared" : title.trim().slice(0, 32),
		choices: { dodges, order, threats, blocked, allies }
	}
}

function unpack(code: string): { name: string; choices: ISaved["choices"] } | undefined {
	const trimmed = code.replace(/[\s-]/g, "")
	if (trimmed.length === 0 || trimmed.length > CODE_LIMIT) {
		return undefined
	}
	const bytes = decodeBytes(trimmed)
	if (bytes === undefined) {
		return undefined
	}
	return bytes[0] === 2 ? unpackV2(bytes) : unpackV1(bytes)
}

function claimedNames(choices: ISaved["choices"]): string[] {
	const names: string[] = []
	const seen = new Set<string>()
	const add = (name: string, on: boolean): void => {
		if (!on || seen.has(name)) {
			return
		}
		seen.add(name)
		names.push(name)
	}
	for (let i = 0; i < catalogueNames.length; i++) {
		const name = catalogueNames[i]
		const picked = choices.dodges[name]
		add(name, picked ?? DodgeStartsOn(name))
	}
	const keys = Object.keys(choices.dodges)
	for (let i = 0; i < keys.length; i++) {
		add(keys[i], choices.dodges[keys[i]] === true)
	}
	return names
}

function uniqueName(wanted: string): string {
	const used = new Set(Settings.Presets.Presets.map(preset => preset.name))
	if (!used.has(wanted)) {
		return wanted
	}
	for (let n = 2; n < 50; n++) {
		const candidate = `${wanted} ${n}`
		if (!used.has(candidate)) {
			return candidate
		}
	}
	return `${wanted} 2`
}

function note(text: string, tone: "good" | "bad"): void {
	Settings.ShareNote.Status = { text, tone }
}

function publishCode(): void {
	const name = Settings.Presets.Selected.name
	const code = pack(Snapshot(), name)
	if (Settings.ShareCode.text !== code) {
		Settings.ShareCode.text = code
	}
}

function addFromCode(code: string): void {
	const unpacked = unpack(code)
	if (unpacked === undefined) {
		note("Not a code", "bad")
		return
	}
	const previous = Settings.Presets.Presets.map(preset => ({
		id: preset.id,
		name: preset.name,
		values: [...preset.values]
	}))
	const groups = previous.slice(1).map(preset => ({
		name: preset.name,
		values: preset.values
	}))
	groups.push({
		name: uniqueName(unpacked.name),
		values: claimedNames(unpacked.choices)
	})
	writing = true
	Settings.Presets.Load(groups, groups.length)
	Settings.Presets.SelectedID = Settings.Presets.Presets.length - 1
	writing = false
	const current = Settings.Presets.Presets
	const nextSaved = new Map<number, ISaved["choices"]>()
	for (let i = 0; i < previous.length && i < current.length; i++) {
		const snap = saved.get(previous[i].id)
		if (snap !== undefined) {
			nextSaved.set(current[i].id, snap)
		}
	}
	const created = current[current.length - 1]
	nextSaved.set(created.id, clone(unpacked.choices))
	saved.clear()
	for (const [id, choices] of nextSaved) {
		saved.set(id, choices)
	}
	seenId = created.id
	show(created.id)
	syncValues(created.id)
	persist()
	Settings.PasteCode.text = ""
	note("Preset added", "good")
	publishCode()
}

const file = MenuSDK.ConfigData<{ presets: ISaved[] }>("dodger-presets")
const saved = new Map<number, ISaved["choices"]>()
let catalogueNames: string[] = []
let catalogueKey = ""
let seenId = -1
let valuesKey = ""
let writing = false
let applying = false

function labelOf(name: string): string {
	if (name === WALK) {
		return "Walk"
	}
	const token = `DOTA_Tooltip_ability_${name}`
	const hashed = Menu.Localization.Localize(`#${token}`)
	if (hashed !== `#${token}` && hashed !== token) {
		return hashed
	}
	const plain = Menu.Localization.Localize(token)
	if (plain !== token) {
		return plain
	}
	const words = name.replace(/^item_/, "").split("_")
	let text = ""
	for (let i = 0; i < words.length; i++) {
		const word = words[i]
		if (word === "") {
			continue
		}
		text += (text === "" ? "" : " ") + word.charAt(0).toUpperCase() + word.slice(1)
	}
	return text
}

function clone(choices: ISaved["choices"]): ISaved["choices"] {
	return JSON.parse(JSON.stringify(choices)) as ISaved["choices"]
}

function persist(): void {
	const live = new Set(Settings.Presets.Presets.map(preset => preset.id))
	const presets: ISaved[] = []
	for (const [id, choices] of saved) {
		if (live.has(id)) {
			presets.push({ id, choices })
		} else {
			saved.delete(id)
		}
	}
	file.Set({ presets })
}

function remember(id: number): void {
	saved.set(id, Snapshot())
	persist()
}

function show(id: number): void {
	const next = saved.get(id)
	if (next === undefined) {
		remember(id)
		return
	}
	applying = true
	ApplyChoices(clone(next))
	applying = false
}

/** The panel lists the dodges that are on. The base preset claims none. */
function syncValues(id: number): void {
	if (id === 0) {
		return
	}
	const preset = Settings.Presets.Presets.find(item => item.id === id)
	if (preset === undefined) {
		return
	}
	const names: string[] = []
	for (let i = 0; i < catalogueNames.length; i++) {
		if (IsDodgeOn(catalogueNames[i])) {
			names.push(catalogueNames[i])
		}
	}
	valuesKey = names.join("\0")
	if (preset.values.join("\0") === valuesKey) {
		return
	}
	writing = true
	preset.values.splice(0, preset.values.length, ...names)
	writing = false
}

function refreshCatalogue(): void {
	const names = DodgeCatalogue(LocalPlayer?.Hero)
	const key = names.join("\0")
	if (key === catalogueKey) {
		return
	}
	catalogueKey = key
	catalogueNames = names
	const values: MenuSDK.CatalogueValue[] = []
	for (let i = 0; i < names.length; i++) {
		values.push({ value: names[i], label: labelOf(names[i]) })
	}
	writing = true
	Settings.Presets.Catalogue = [{ title: "Dodges", values }]
	writing = false
}

Settings.Presets.OnValue(selector => {
	if (writing) {
		return
	}
	const selected = selector.Selected
	const id = selected.id
	if (id !== seenId) {
		if (seenId !== -1) {
			remember(seenId)
		}
		seenId = id
		show(id)
		syncValues(id)
		valuesKey = selected.values.join("\0")
		return
	}
	if (id === 0) {
		return
	}
	const key = selected.values.join("\0")
	if (key === valuesKey) {
		return
	}
	valuesKey = key
	const claimed = new Set(selected.values)
	applying = true
	SetDodgeMap(catalogueNames, claimed)
	applying = false
	remember(id)
})

Settings.Presets.OnCopySettings((from, to) => {
	const source = from.id === seenId ? Snapshot() : saved.get(from.id)
	if (source === undefined) {
		return
	}
	saved.set(to.id, clone(source))
	if (to.id === seenId) {
		applying = true
		ApplyChoices(clone(source))
		applying = false
		syncValues(to.id)
	}
	persist()
})

OnChoices(() => {
	if (applying || seenId < 0) {
		return
	}
	remember(seenId)
	syncValues(seenId)
})

file.OnLoad(value => {
	saved.clear()
	const rows = value?.presets
	if (Array.isArray(rows)) {
		for (let i = 0; i < rows.length; i++) {
			const row = rows[i]
			if (typeof row?.id === "number" && row.choices !== undefined) {
				saved.set(row.id, clone(row.choices))
			}
		}
	}
	const id = Settings.Presets.Selected.id
	seenId = id
	if (saved.has(id)) {
		show(id)
		syncValues(id)
	}
})

let armed = false
Settings.MakeCode.OnValue(() => {
	if (!armed) {
		return
	}
	publishCode()
	note("Copy the code", "good")
})
Settings.AddFromCode.OnValue(() => {
	if (!armed) {
		return
	}
	addFromCode(Settings.PasteCode.text)
})
armed = true

EventsSDK.on("PostDataUpdate", delta => {
	if (delta === 0 || GameRules?.IsPaused !== false) {
		return
	}
	refreshCatalogue()
})
