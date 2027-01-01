import { DodgeChoice, PlaceOf, StoreVersion } from "./store"

/** The name of the dodge that needs no ability: walking out. */
export const WALK = "walk"

function bits(...states: modifierstate[]): bigint {
	return states.reduce((mask, state) => mask | (1n << BigInt(state)), 0n)
}

/** States that keep an effect off the unit whatever it is. */
export const UNTOUCHABLE = bits(
	modifierstate.MODIFIER_STATE_INVULNERABLE,
	modifierstate.MODIFIER_STATE_OUT_OF_GAME,
	modifierstate.MODIFIER_STATE_UNTARGETABLE,
	modifierstate.MODIFIER_STATE_UNTARGETABLE_ENEMY,
	modifierstate.MODIFIER_STATE_ATTACK_IMMUNE
)
/** States an effect that pierces immunity goes through. */
export const IMMUNE = bits(
	modifierstate.MODIFIER_STATE_MAGIC_IMMUNE,
	modifierstate.MODIFIER_STATE_DEBUFF_IMMUNE
)

/** Looks like a dodge by its data and is none: its states go on the enemies, or it is passive. */
const NEVER = new Set(["naga_siren_song_of_the_siren", "item_sphere", "item_tpscroll"])
/** Cast at its owner, though the data calls its targets custom. */
const SELF_CAST = new Set(["item_cyclone", "item_wind_waker"])
/** Dodges, but too dear or too dangerous to go off before the player asks for them. */
const OFF = new Set([
	"axe_culling_blade",
	"chaos_knight_phantasm",
	"dawnbreaker_solar_guardian",
	"faceless_void_time_walk_reverse",
	"furion_teleportation",
	"item_blade_mail",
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
])
/** The order the dodges come in before the player moves them: cheap first, dear last. */
const DEFAULT_ORDER = [
	WALK,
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
	"item_black_king_bar"
]
const ABILITY_PLACE = 4.5
const ULTIMATE_PLACE = DEFAULT_ORDER.length

/** Whether a cast of `ability` may land on its own caster. */
export function AimsSelf(ability: Ability, hero: Unit): boolean {
	return (
		SELF_CAST.has(ability.Name) ||
		!ability.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_UNIT_TARGET) ||
		(ability.MayAimAtCaster && ability.MayAimAt(hero))
	)
}

function isDodge(ability: Ability, hero: Unit): boolean {
	if (NEVER.has(ability.Name) || ability.IsPassive) {
		return false
	}
	// An innate kept off the bar is a dodge only while it can still be cast.
	if (ability.IsInnateHidden && !ability.CanBeUsable) {
		return false
	}
	if (SELF_CAST.has(ability.Name) || ability.MovesCaster || ability.Disjoints) {
		return true
	}
	const guard = ability.GuardUnitState
	if (ability.StatesOnCaster && (guard & (UNTOUCHABLE | IMMUNE)) !== 0n) {
		return true
	}
	if (!AimsSelf(ability, hero)) {
		return false
	}
	const atUnit = ability.HasBehavior(
		DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_UNIT_TARGET
	)
	return (
		(guard & IMMUNE) !== 0n ||
		// Cast at nothing and not its caster's own, an invulnerability may be the enemies'.
		(atUnit && (guard & UNTOUCHABLE) !== 0n) ||
		ability.BlocksTargetedSpells ||
		ability.ReflectsTargetedSpells ||
		ability.ReturnsDamage ||
		ability.GuardsDamage ||
		ability.KeepsAlive ||
		ability.EvadesAttacks ||
		ability.ParriesAttacks ||
		ability.IsInvisibility ||
		ability.BarrierOn(hero) > 0
	)
}

function defaultPlace(name: string, ability: Nullable<Ability>): number {
	const place = DEFAULT_ORDER.indexOf(name)
	if (place !== -1) {
		return place
	}
	if (ability?.IsItem === true) {
		return DEFAULT_ORDER.length - 2
	}
	return ability?.IsUltimate === true ? ULTIMATE_PLACE : ABILITY_PLACE
}

/** One way out the hero has: an ability, an item, or a walk. */
export interface IDodge {
	readonly Name: string
	readonly Ability: Nullable<Ability>
}

const walk: IDodge = { Name: WALK, Ability: undefined }

export function IsDodgeOn(name: string): boolean {
	return DodgeChoice(name) ?? !OFF.has(name)
}

/** Whether a dodge starts on before anyone switches it. */
export function DodgeStartsOn(name: string): boolean {
	return !OFF.has(name)
}

/** Names a preset can claim: the usual dodges, then whatever this hero is carrying. */
export function DodgeCatalogue(hero: Nullable<Unit>): string[] {
	const names: string[] = []
	const seen = new Set<string>()
	const add = (name: string): void => {
		if (seen.has(name)) {
			return
		}
		seen.add(name)
		names.push(name)
	}
	for (let i = 0; i < DEFAULT_ORDER.length; i++) {
		add(DEFAULT_ORDER[i])
	}
	if (hero !== undefined) {
		const carried = DodgesOf(hero)
		for (let i = 0; i < carried.length; i++) {
			add(carried[i].Name)
		}
	}
	return names
}

const REFRESH = 0.25
let current: IDodge[] = []
let currentHero: Nullable<Unit>
let currentVersion = -1
let currentAt = -Infinity

/** `CollectDodges`, worked out anew a few times a second and as soon as a choice changes. */
export function DodgesOf(hero: Unit): readonly IDodge[] {
	const now = GameState.RawGameTime
	if (
		hero !== currentHero ||
		currentVersion !== StoreVersion ||
		Math.abs(now - currentAt) > REFRESH
	) {
		current = CollectDodges(hero)
		currentHero = hero
		currentVersion = StoreVersion
		currentAt = now
	}
	return current
}

/**
 * Every dodge `hero` carries, in the order they are tried: as the player dragged them, a new one
 * next to those it comes with by default.
 */
function CollectDodges(hero: Unit): IDodge[] {
	const found = new Map<string, IDodge>([[WALK, walk]])
	for (const ability of hero.Spells) {
		// Hidden spells still count when the game lets them be cast from there:
		// a remnant, a jaunt, an innate in its own slot.
		if (
			ability !== undefined &&
			ability.Level > 0 &&
			(!ability.IsHidden || ability.CanBeUsable)
		) {
			add(ability)
		}
	}
	for (const item of hero.Items) {
		add(item)
	}
	function add(ability: Ability): void {
		if (!found.has(ability.Name) && isDodge(ability, hero)) {
			found.set(ability.Name, { Name: ability.Name, Ability: ability })
		}
	}
	const all = [...found.values()].sort(
		(a, b) => defaultPlace(a.Name, a.Ability) - defaultPlace(b.Name, b.Ability)
	)
	const placed = all
		.filter(dodge => PlaceOf(dodge.Name) !== -1)
		.sort((a, b) => PlaceOf(a.Name) - PlaceOf(b.Name))
	all.forEach((dodge, index) => {
		if (!placed.includes(dodge)) {
			const before = index === 0 ? -1 : placed.indexOf(all[index - 1])
			placed.splice(before + 1, 0, dodge)
		}
	})
	return placed
}
