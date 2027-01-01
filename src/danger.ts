import { LandingError, NoteLanding } from "./landing"
import { Settings } from "./menu"
import { IsThreatOn } from "./store"
import { EVerdict, Note, NoteFirst } from "./verdicts"

const CONTROL =
	EUnitCapability.Move |
	EUnitCapability.Attack |
	EUnitCapability.Cast |
	EUnitCapability.Items

/** The least share of the hero's health a spell takes to be worth a dodge as a part of a kill. */
const LETHAL_SHARE = 0.1
/** The least damage of an attack worth a dodge, percent of the hero's health. */
const ATTACK_DAMAGE = 25

/** Why a threat has to be answered. */
export interface IDanger {
	readonly Threat: Threat
	/** Game time it first does something to the hero: a dodge has to be up by then. */
	readonly Takes: number
	/** Whether it disables the hero, as far as the page's settings count it. */
	readonly Holds: boolean
	/** Whether it kills, alone or with what else is on its way. */
	readonly Lethal: boolean
	/** Whether the hero stands in it already: it can only be left. */
	readonly Standing: boolean
}

/** What lays no state the page counts and is worth a dodge all the same, once it flies at the hero. */
const ALWAYS = new Set(["item_ethereal_blade", "item_nullifier"])

function disables(hero: Unit, threat: Threat, takes: number): boolean {
	const ability = threat.AbilityOn(hero)
	return (
		ability.MovesTarget ||
		ALWAYS.has(ability.Name) ||
		IsControl(ability, threat.StatesOnAt(hero, takes), hero)
	)
}

/** Whether `states`, laid on `hero` by `ability`, disable him as the page's settings count it. */
export function IsControl(ability: IThreatAbility, states: bigint, hero: Unit): boolean {
	const lost = CapabilitiesLost(states) & CONTROL
	if (lost === EUnitCapability.None) {
		return false
	}
	const full = (lost & EUnitCapability.Fight) === EUnitCapability.Fight
	return (
		(full || Settings.WeakDisables.value) &&
		// Zero is a length the game data does not say, not a disable of no length.
		(ability.GetAppliedDuration(hero) || Infinity) >= Settings.MinDisable.value
	)
}

/** What `threat` does to `hero` that is worth a dodge; none for one to be taken. */
export function Weigh(hero: Unit, threat: Threat, horizon: number): Nullable<IDanger> {
	if (!threat.IsValid || threat.HoldApplied) {
		return undefined
	}
	// What stands on the ground is only left: walking into it is the player's own choice.
	// A caster who rushes at the hero is no field, though a modifier shows him as it does one.
	const standing =
		threat.Stands &&
		threat.Kind !== EThreatKind.LinearProjectile &&
		!threat.BoundTo(hero)
	if (standing && (!Settings.Fields.value || !threat.Holds(hero))) {
		Note(threat, EVerdict.Off)
		return undefined
	}
	if (!IsThreatOn(threat.Ability.Name)) {
		Note(threat, EVerdict.Off)
		return undefined
	}
	if (threat.Guessed && !Settings.Guessed.value) {
		Note(threat, EVerdict.Guessed)
		return undefined
	}
	// Another script may have answered a part of it: only the rest is ours.
	const left = threat.LeftOf(hero)
	if (left === EThreatPart.None) {
		NoteFirst(threat, EVerdict.Other)
		return undefined
	}
	const takes = threat.TakesFrom(hero, horizon)
	if (!Number.isFinite(takes)) {
		return undefined
	}
	if (
		threat.BoundTo(hero) &&
		threat.TriggersSpellBlock &&
		hero.SpellBlockAt(threat.MeetsAt(hero, horizon))
	) {
		return undefined
	}
	const holds = (left & EThreatPart.Hold) !== 0 && disables(hero, threat, takes)
	const damage = (left & EThreatPart.Damage) === 0 ? 0 : threat.Damage(hero)
	const lethal =
		Settings.Lethal.value &&
		(damage >= hero.HP ||
			(damage >= hero.HP * LETHAL_SHARE && hero.DiesAt(horizon) < Infinity))
	// An orb comes with every attack: it takes a real blow to be worth a dodge.
	const least =
		threat.Kind === EThreatKind.Attack || threat.Ability.IsAttack
			? Math.max(Settings.MinDamage.value, ATTACK_DAMAGE)
			: Settings.MinDamage.value
	if (!holds && !lethal && damage < (hero.HP * least) / 100) {
		Note(threat, EVerdict.Weak)
		return undefined
	}
	if (!standing) {
		NoteLanding(threat, hero, horizon)
	}
	return {
		Threat: threat,
		Takes: takes + (standing ? 0 : LandingError(threat.Ability.Name)),
		Holds: holds,
		Lethal: lethal,
		Standing: standing
	}
}
