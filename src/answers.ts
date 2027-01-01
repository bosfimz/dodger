import { type IThreatAhead } from "./ahead"
import { type IDanger } from "./danger"
import { AimsSelf, IMMUNE, UNTOUCHABLE } from "./dodges"
import { ExtraLag } from "./lag"
import { LandingError } from "./landing"
import { Settings } from "./menu"

const BKB_REACH = 1200
const BKB = new Set(["item_black_king_bar", "item_minotaur_horn"])
const ATTACK_IMMUNE = 1n << BigInt(modifierstate.MODIFIER_STATE_ATTACK_IMMUNE)
/** How much longer than the landing a guard put up at once has to stand, seconds. */
const OUTLASTS = 0.15
/** The share of a short guard, such as Manta's split, that comes before the landing. */
const SHORT_GUARD = 0.6
/** The longest a hook or a wave takes to pass for a short guard to be tried on it, seconds. */
const PASSING = 0.4
/** How much before such a landing that guard comes up, seconds. */
const PARTIAL_LEAD = 0.045
const SPOTS = [EEscapeSpot.Nearest, EEscapeSpot.Farthest, EEscapeSpot.Home]

/** Why the dodge just considered does not go; empty when it simply does not apply. */
let reason = ""

export function ClearReason(): void {
	reason = ""
}

/** The refusal set since {@link ClearReason}, for the card that says what was missed. */
export function Reason(): string {
	return reason
}

/** Records `text` as the refusal and answers nothing. The first reason is the one kept. */
function refuse(text: string): undefined {
	if (reason === "") {
		reason = text
	}
	return undefined
}

/** A dodge that answers a danger: what to order and when it stands. */
export interface IAnswer {
	/** None for a walk. */
	readonly Ability: Nullable<Ability>
	/** Where it is cast or walked to; neither for a cast at nothing. */
	readonly Target?: Nullable<Unit>
	readonly Position?: Nullable<Vector3>
	/** Game times it is up from and has to hold until. */
	readonly Up: number
	readonly Until: number
	/** What of the threat it takes off; nothing for one that only pays back. */
	readonly Takes: EThreatPart
	/** True while it is too early for it. */
	readonly Wait: boolean
	/** Whether it covers the landing but not all of it: for want of a better one. */
	readonly Partial?: boolean
}

function margin(): number {
	return Settings.Margin.value / 1000
}

function isEarly(): boolean {
	return Settings.When.SelectedID === 0
}

/**
 * Whether a move out of `threat` has to wait for its time: not once the spell is on its way, or is
 * cast at the hero himself - only one still being aimed may yet be turned after him.
 */
function waitsFor(threat: Threat, hero: Unit, deadline: number): boolean {
	const now = GameState.RawGameTime
	const settled = threat.GoesOffAt <= now || threat.BoundTo(hero)
	return !(isEarly() && settled) && now < deadline - margin() - ExtraLag()
}

/** Whether taking `part` off is worth it against `danger`. */
function enough(danger: IDanger, part: EThreatPart): boolean {
	if (danger.Lethal) {
		return (part & EThreatPart.Damage) !== 0
	}
	return (part & (danger.Holds ? EThreatPart.Hold : EThreatPart.Damage)) !== 0
}

function enemiesAround(hero: Unit): number {
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	let count = 0
	for (let i = 0, end = heroes.length; i < end; i++) {
		const enemy = heroes[i]
		if (
			enemy.IsAlive &&
			enemy.IsVisible &&
			!enemy.IsIllusion &&
			enemy.IsEnemy(hero) &&
			enemy.Distance2D(hero) <= BKB_REACH
		) {
			count++
		}
	}
	return count
}

/** The own rules of Black King Bar and its kin. */
function isHeldBack(
	ability: Ability,
	hero: Unit,
	danger: Pick<IDanger, "Holds" | "Lethal">
): boolean {
	return (
		BKB.has(ability.Name) &&
		((!danger.Holds && !danger.Lethal && !Settings.BkbDamage.value) ||
			enemiesAround(hero) < Settings.BkbEnemies.value)
	)
}

/** What the states and the shell `ability` puts on `hero` take off the threat. */
function keepsOff(ability: Ability, hero: Unit, danger: IDanger): EThreatPart {
	const threat = danger.Threat
	const effect = threat.Ability
	const states = ability.GuardUnitState
	if (
		(states & UNTOUCHABLE & effect.KeptOffBy) !== 0n &&
		(ability.GuardsHoming || threat.Homing === undefined)
	) {
		return EThreatPart.All
	}
	const attack = effect.IsAttack
	if (attack && (ability.EvadesAttacks || (states & ATTACK_IMMUNE) !== 0n)) {
		return EThreatPart.All
	}
	if ((states & IMMUNE) !== 0n && !threat.PiercesImmunity) {
		return EThreatPart.All
	}
	const meetsShell = threat.BoundTo(hero) && threat.TriggersSpellBlock
	if (meetsShell && ability.BlocksTargetedSpells) {
		return EThreatPart.All
	}
	if (
		meetsShell &&
		ability.ReflectsTargetedSpells &&
		effect instanceof Ability &&
		effect.SentBackFrees
	) {
		return EThreatPart.Hold
	}
	if (ability.GuardsDamageOf(effect.DamageType, threat.PiercesImmunity)) {
		return EThreatPart.Damage
	}
	if (ability.KeepsAlive && danger.Lethal) {
		return EThreatPart.Damage
	}
	const barrier = ability.BarrierOn(hero)
	if (barrier <= 0) {
		return EThreatPart.None
	}
	const fits =
		threat.Damage(hero) > 0 &&
		(ability.BarrierType === DAMAGE_TYPES.DAMAGE_TYPE_NONE ||
			(ability.BarrierType & effect.DamageType) !== 0) &&
		(!ability.BarrierOfAttacks || attack || effect.StrikesAsAttack)
	const kept = Math.min(barrier, threat.Damage(hero) * ability.BarrierShare)
	return fits && kept >= threat.Damage(hero) / 2 ? EThreatPart.Damage : EThreatPart.None
}

/** Where `ability` is cast for what it puts on its caster; `undefined` with no such place. */
function aimOf(
	ability: Ability,
	hero: Unit
): Nullable<Pick<IAnswer, "Target" | "Position">> {
	const behaves = (flag: bigint) => ability.HasBehavior(flag)
	const noTarget = behaves(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_NO_TARGET)
	const atUnit = behaves(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_UNIT_TARGET)
	const atPoint = behaves(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_POINT)
	const unitOptional = behaves(
		DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_OPTIONAL_UNIT_TARGET
	)
	const pointOptional = behaves(
		DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_OPTIONAL_POINT
	)
	// Cast at nothing when that is a real cast: Phase Shift, Manta, and a spell
	// whose point or unit is only an option.
	if (noTarget && (!atUnit || unitOptional) && (!atPoint || pointOptional)) {
		return {}
	}
	if (atUnit && !unitOptional) {
		const target = AimsSelf(ability, hero) ? hero : ability.StatesTargetOf(hero)
		if (target !== undefined) {
			return { Target: target }
		}
	}
	if (atPoint) {
		const position = ability.StatesSpotOf(hero)
		if (position !== undefined) {
			return { Position: position }
		}
	}
	if (atUnit) {
		const target = AimsSelf(ability, hero) ? hero : ability.StatesTargetOf(hero)
		if (target !== undefined) {
			return { Target: target }
		}
	}
	return noTarget ? {} : undefined
}

/** A guard: an invulnerability, an immunity, a shell, a barrier. */
function guard(
	ability: Ability,
	hero: Unit,
	danger: IDanger,
	horizon: number
): Nullable<IAnswer> {
	const threat = danger.Threat
	const part = keepsOff(ability, hero, danger)
	if (!enough(danger, part)) {
		return undefined
	}
	const aim = aimOf(ability, hero)
	if (aim === undefined) {
		return undefined
	}
	const soonest = hero.ResponseTime(ability, aim.Target ?? aim.Position)
	const up = soonest + ExtraLag()
	const error = LandingError(threat.Ability.Name)
	// A dodge that sheds the projectile first has it come down where the hero stood.
	const takes =
		ability.Disjoints && threat.Disjointable
			? threat.ImpactDodgedAt(hero, hero.DodgeTime(ability), horizon) + error
			: danger.Takes
	// The lag learnt moves the order sooner; it is no reason to give up on one that may make it.
	if (soonest > takes) {
		return refuse("late")
	}
	const states = ability.GuardUnitState
	const shell =
		ability.BlocksTargetedSpells && threat.BoundTo(hero) && threat.TriggersSpellBlock
	let until = takes
	if (!shell) {
		until = Math.max(until, threat.TakesUntil(hero, horizon, states) + error)
	}
	if (!Number.isFinite(until)) {
		until = takes
	}
	const lasts = ability.GuardDuration(hero)
	const outOfPlay = (states & UNTOUCHABLE) !== 0n || ability.MaxChannelTime > 0
	// A shell or an immunity costs the hero nothing while it stands: up at once, as soon as it
	// outlasts the landing. What takes him out of play goes up last, the landing well inside it.
	// Manta's split is shorter than a hook or a wave takes to pass. It still takes the first of it,
	// and sets the hero down elsewhere among his images: as late as it can, to see the most of it by.
	const partial =
		ability.Disjoints &&
		lasts < until - takes + lasts * SHORT_GUARD &&
		until - takes <= PASSING
	// Early mode keeps more than the slider asks: a late packet still lands inside the guard.
	const spare = isEarly() ? Math.max(margin(), 0.32) : margin()
	const last = takes - (partial ? PARTIAL_LEAD : Math.min(spare, lasts * SHORT_GUARD))
	const start =
		isEarly() && !outOfPlay ? Math.min(until - lasts + OUTLASTS, last) : last
	if (Math.max(soonest, start) + lasts <= (partial ? takes : until)) {
		return refuse("short")
	}
	// Up before the cast goes off, it only makes the enemy cast again a moment later.
	const goesOff = threat.GoesOffAt
	const baits =
		(states & UNTOUCHABLE) !== 0n &&
		threat.BoundTo(hero) &&
		up <= goesOff &&
		goesOff + OUTLASTS < takes
	return {
		...aim,
		Ability: ability,
		Up: up,
		Until: until,
		Takes: part,
		// The next tick's order would come up a tick later: the nearer of the two goes.
		Wait: up + GameState.TickInterval / 2 < start || baits,
		Partial: partial
	}
}

/** Shedding the projectile, for a cast that leaves the hero where he is. */
function disjoint(ability: Ability, hero: Unit, danger: IDanger): Nullable<IAnswer> {
	if (!ability.Disjoints || ability.MovesCaster || danger.Threat.Ability.LandsDodged) {
		return undefined
	}
	const at = hero.DodgeTime(ability)
	const aim = aimOf(ability, hero)
	return aim !== undefined && at < danger.Takes && danger.Threat.DodgedAt(hero, at)
		? {
				...aim,
				Ability: ability,
				Up: at,
				Until: at,
				Takes: EThreatPart.All,
				Wait: false
			}
		: undefined
}

/** Leaving the area, the reach of the cast, or the projectile behind. */
function leap(ability: Ability, hero: Unit, danger: IDanger): Nullable<IAnswer> {
	if (!ability.MovesCaster) {
		return undefined
	}
	const threat = danger.Threat
	const now = GameState.RawGameTime
	const turns = !ExecuteOrder.CursorBound && !ability.MovesAlongFacing
	const spot = SPOTS[Settings.BlinkTo.SelectedID] ?? EEscapeSpot.Home
	const escape = hero.BlinkEscape(ability, [threat], turns, spot)
	if (escape !== undefined) {
		return now + escape.Travel > escape.Impact
			? refuse("late")
			: {
					Ability: ability,
					Target: escape.Target,
					Position: escape.Position,
					Up: now + escape.Travel,
					Until: escape.Impact,
					Takes: EThreatPart.All,
					Wait: waitsFor(threat, hero, escape.Deadline)
				}
	}
	// Nowhere to get clear of it, but a projectile loses a hero that blinks at all.
	if (!ability.Disjoints || ability.NeedsAnchor) {
		return undefined
	}
	const position = ability.DoubleTapPoint ?? hero.InFront(ability.MoveLength)
	const at = hero.ResponseTime(ability, position) + ability.DisjointDelay
	return at < danger.Takes && threat.DodgedAt(hero, at)
		? {
				Ability: ability,
				Position: position,
				Up: at,
				Until: at,
				Takes: EThreatPart.All,
				Wait: false
			}
		: undefined
}

/** Out of sight before the cast at the hero goes off: it breaks. */
function hide(ability: Ability, hero: Unit, danger: IDanger): Nullable<IAnswer> {
	const threat = danger.Threat
	if (
		!ability.IsInvisibility ||
		!threat.BoundTo(hero) ||
		hero.IsInvisible ||
		hero.IsTrueSightedForEnemies
	) {
		return undefined
	}
	const aim = aimOf(ability, hero)
	if (aim === undefined) {
		return undefined
	}
	const up = hero.ResponseTime(ability, aim.Target ?? aim.Position) + ability.FadeLag
	const goesOff = threat.GoesOffAt
	return up < goesOff
		? {
				...aim,
				Ability: ability,
				Up: up,
				Until: goesOff,
				Takes: EThreatPart.All,
				Wait: false
			}
		: undefined
}

/** Paying back: Lotus Orb, Blade Mail. The spell lands all the same. */
function payBack(
	ability: Ability,
	hero: Unit,
	danger: IDanger,
	horizon: number
): Nullable<IAnswer> {
	const threat = danger.Threat
	const reflects =
		ability.ReflectsTargetedSpells &&
		threat.BoundTo(hero) &&
		threat.TriggersSpellBlock
	if (!reflects && !ability.ReturnsDamage) {
		return undefined
	}
	const aim = aimOf(ability, hero)
	if (aim === undefined) {
		return undefined
	}
	const up = hero.ResponseTime(ability, aim.Target ?? aim.Position)
	const meets = reflects ? threat.MeetsAt(hero, horizon) : danger.Takes
	return up <= meets
		? {
				...aim,
				Ability: ability,
				Up: up,
				Until: meets,
				Takes: EThreatPart.None,
				Wait:
					up < meets - (isEarly() ? ability.GuardDuration(hero) / 2 : margin())
			}
		: undefined
}

/** How `ability` answers `danger`, `undefined` when it does not or is late. */
export function AnswerBy(
	ability: Ability,
	hero: Unit,
	danger: IDanger,
	horizon: number
): Nullable<IAnswer> {
	if (isHeldBack(ability, hero, danger)) {
		return refuse("saved")
	}
	// A toggle that is already on is the guard. Casting it again would turn it off.
	if (
		ability.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_TOGGLE) &&
		ability.IsToggled
	) {
		return undefined
	}
	if (danger.Standing) {
		// A guard only waits in it: to leave it there is a leap, for what is worth one.
		return danger.Holds || danger.Lethal ? leap(ability, hero, danger) : undefined
	}
	// A blink, a wave or a roll leaves first. The immunity on the way is the same cast.
	// Guard is the fallback when there is nowhere to land clear.
	const moved = ability.MovesCaster
		? (leap(ability, hero, danger) ?? guard(ability, hero, danger, horizon))
		: (guard(ability, hero, danger, horizon) ?? leap(ability, hero, danger))
	return (
		disjoint(ability, hero, danger) ??
		moved ??
		hide(ability, hero, danger) ??
		payBack(ability, hero, danger, horizon)
	)
}

/** The least a guard put up before the item is used has to stand, seconds: nobody knows the moment. */
const AHEAD_LASTS = 1
/** How long the enemy is given to use the item, for a leap out of its reach, seconds. */
const AHEAD_LEAP = 0.5

/** Whether what `ability` puts on `hero` keeps the spell or the item off him. */
function keepsAheadOff(ability: Ability, ahead: IThreatAhead): boolean {
	const spell = ahead.Spell
	const states = ability.GuardUnitState
	return (
		(states & UNTOUCHABLE & spell.KeptOffBy) !== 0n ||
		((states & IMMUNE) !== 0n && !spell.CanHitSpellImmuneEnemy) ||
		(ability.BlocksTargetedSpells && spell.TriggersSpellBlock)
	)
}

/** How `ability` guards against what is not cast yet, `undefined` when it does not. */
export function AnswerAhead(
	ability: Ability,
	hero: Unit,
	ahead: IThreatAhead
): Nullable<IAnswer> {
	if (isHeldBack(ability, hero, ahead)) {
		return undefined
	}
	const now = GameState.RawGameTime
	if (ability.MovesCaster) {
		const turns = !ExecuteOrder.CursorBound && !ability.MovesAlongFacing
		const away = hero.BlinkOutOfReach(
			ability,
			ahead.Spell,
			now + AHEAD_LEAP,
			turns,
			EEscapeSpot.Farthest
		)
		return away === undefined
			? undefined
			: {
					Ability: ability,
					Target: away.Target,
					Position: away.Position,
					Up: now + away.Travel,
					Until: now + away.Travel,
					Takes: EThreatPart.All,
					Wait: false
				}
	}
	// A channel would hold the hero in place for an item that may never come.
	if (
		ability.MaxChannelTime > 0 ||
		ability.GuardDuration(hero) < AHEAD_LASTS ||
		!keepsAheadOff(ability, ahead)
	) {
		return undefined
	}
	const aim = aimOf(ability, hero)
	if (aim === undefined) {
		return undefined
	}
	const up = hero.ResponseTime(ability, aim.Target ?? aim.Position)
	return {
		...aim,
		Ability: ability,
		Up: up,
		Until: up,
		Takes: EThreatPart.All,
		Wait: false
	}
}

/** How a walk answers `danger`, `undefined` when it follows the hero or is not made in time. */
export function AnswerByWalk(hero: Unit, danger: IDanger): Nullable<IAnswer> {
	if (
		danger.Threat.BoundTo(hero) ||
		!hero.CanMove(false, false) ||
		// With the humanizer off no click of the script's lands there: an item has to do.
		!ExecuteOrder.CursorOrdersGo
	) {
		return undefined
	}
	const escape = hero.Escape()
	if (escape === undefined) {
		return refuse("no path")
	}
	const now = GameState.RawGameTime
	if (!danger.Standing && now > escape.Deadline && !hero.StaysClear(escape.Position)) {
		return refuse("late")
	}
	return {
		Ability: undefined,
		Position: escape.Position,
		Up: now + escape.Travel,
		Until: danger.Standing
			? now + escape.Travel
			: Math.max(escape.Impact, now + escape.Travel),
		Takes: EThreatPart.All,
		Wait: waitsFor(danger.Threat, hero, escape.Deadline)
	}
}

/** Whether `answer`, already given, takes `danger` off too. */
export function AlsoAnswers(answer: IAnswer, hero: Unit, danger: IDanger): boolean {
	const ability = answer.Ability
	if (ability === undefined || answer.Takes === EThreatPart.None) {
		return false
	}
	if (
		ability.Disjoints &&
		GameState.RawGameTime <= answer.Up &&
		danger.Threat.DodgedAt(hero, answer.Up)
	) {
		return !danger.Threat.Ability.LandsDodged
	}
	return (
		answer.Up <= danger.Takes &&
		answer.Up + ability.GuardDuration(hero) > danger.Takes &&
		enough(danger, keepsOff(ability, hero, danger))
	)
}
