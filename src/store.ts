/** What the player picked in the dodger's window. */
interface IChoices {
	/** Dodges and threats switched by hand; one that is missing is as it comes. */
	readonly dodges: Record<string, boolean>
	readonly threats: Record<string, boolean>
	/** The dodges in the order they are tried. */
	order: string[]
	/** The dodges never used against a threat, by the threat's name. */
	readonly blocked: Record<string, string[]>
	/** Allied heroes the lotus and the like are spent on. Missing means no. */
	readonly allies: Record<string, boolean>
}

/**
 * Threats left off until the player turns them on. Empty: a cyclone, a shove or a disarm is dodged
 * like any other spell, and the window is where that is switched off.
 */
const THREATS_OFF = new Set<string>()

const data = MenuSDK.ConfigData<IChoices>("dodger-choices")
let choices = read(undefined)

/** Moves each time a choice changes: what was laid out from them is stale then. */
export let StoreVersion = 0

// A config may come from somebody else: everything that is not of the expected shape is dropped.
function record<T>(
	source: unknown,
	fits: (value: unknown) => value is T
): Record<string, T> {
	const entries =
		typeof source === "object" && source !== null ? Object.entries(source) : []
	return Object.fromEntries(
		entries.filter((entry): entry is [string, T] => fits(entry[1]))
	)
}

function isBoolean(value: unknown): value is boolean {
	return typeof value === "boolean"
}

function isNames(value: unknown): value is string[] {
	return Array.isArray(value) && value.every(name => typeof name === "string")
}

function read(value: Nullable<IChoices>): IChoices {
	const source: Partial<Record<keyof IChoices, unknown>> =
		typeof value === "object" && value !== null ? value : {}
	return {
		dodges: record(source.dodges, isBoolean),
		threats: record(source.threats, isBoolean),
		order: isNames(source.order) ? [...source.order] : [],
		blocked: record(source.blocked, isNames),
		allies: record(source.allies, isBoolean)
	}
}

const listeners: (() => void)[] = []

function save(): void {
	StoreVersion++
	data.Set(choices)
	for (let i = 0; i < listeners.length; i++) {
		listeners[i]()
	}
}

/** Runs after every change of the window, including a preset being applied. */
export function OnChoices(callback: () => void): void {
	listeners.push(callback)
}

/** A copy of the window as it is now. */
export function Snapshot(): IChoices {
	return read(choices)
}

/** Replaces the window with `next`. */
export function ApplyChoices(next: IChoices): void {
	choices = read(next)
	save()
}

/** Sets each `name` on or off in one write. A name in `on` is on. */
export function SetDodgeMap(names: readonly string[], on: ReadonlySet<string>): void {
	for (let i = 0; i < names.length; i++) {
		choices.dodges[names[i]] = on.has(names[i])
	}
	save()
}

data.OnLoad(value => {
	choices = read(value)
	StoreVersion++
})

export function DodgeChoice(name: string): Nullable<boolean> {
	return choices.dodges[name]
}

export function SetDodge(name: string, on: boolean): void {
	choices.dodges[name] = on
	save()
}

/** The name a threat's choices go by: the five levels of Dagon are one. */
export function ThreatKey(name: string): string {
	return name.startsWith("item_dagon") ? "item_dagon" : name
}

export function IsThreatOn(name: string): boolean {
	return choices.threats[ThreatKey(name)] ?? !THREATS_OFF.has(ThreatKey(name))
}

/** Whether a lotus and the like may be spent on this allied hero. Off until picked. */
export function IsAllySaved(name: string): boolean {
	return choices.allies[name] === true
}

export function SetAlly(name: string, on: boolean): void {
	if (on) {
		choices.allies[name] = true
	} else {
		delete choices.allies[name]
	}
	save()
}

export function SetThreats(names: readonly string[], on: boolean): void {
	for (const name of names) {
		choices.threats[name] = on
	}
	save()
}

/** Whether `dodge` may answer `threat`. */
export function IsAllowed(threat: string, dodge: string): boolean {
	return choices.blocked[ThreatKey(threat)]?.includes(dodge) !== true
}

export function HasOwnRules(threat: string): boolean {
	return (choices.blocked[threat]?.length ?? 0) !== 0
}

export function SetAllowed(threat: string, dodge: string, allowed: boolean): void {
	const rest = (choices.blocked[threat] ?? []).filter(name => name !== dodge)
	if (!allowed) {
		rest.push(dodge)
	}
	if (rest.length === 0) {
		delete choices.blocked[threat]
	} else {
		choices.blocked[threat] = rest
	}
	save()
}

/** Where the player put `name` among the dodges; -1 for one never moved. */
export function PlaceOf(name: string): number {
	return choices.order.indexOf(name)
}

/** Keeps the order `names`; the dodges of other heroes keep theirs behind them. */
export function SetOrder(names: readonly string[]): void {
	choices.order = [...names, ...choices.order.filter(name => !names.includes(name))]
	save()
}

export function ResetChoices(): void {
	choices = read(undefined)
	save()
}
