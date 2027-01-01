import { IsControl } from "./danger"
import { Settings } from "./menu"
import { IsThreatOn, ThreatKey } from "./store"

/**
 * Items that land the moment they are used: once one shows, every answer is late, so they are
 * answered before, when their bearer comes near enough to use them.
 */
export const INSTANT_ITEMS: readonly string[] = [
	"item_sheepstick",
	"item_abyssal_blade",
	"item_orchid",
	"item_bloodthorn",
	"item_dagon",
	"item_heavens_halberd",
	"item_cyclone",
	"item_wind_waker",
	"item_force_staff",
	"item_hurricane_pike",
	"item_psychic_headband",
	"item_disperser"
]

/** When the dodger guards in advance, in the order of the menu's list. */
const enum EGuard {
	Never,
	OnJump,
	InRange
}

/** Units a second no walk makes: a blink, a push, a charge. */
const JUMP_SPEED = 1200
const JUMP_STEP = 40
/** How long after a jump its bearer is taken to be on the hero, seconds. */
const JUMP_MEMORY = 1
/** An enemy out of sight this long who shows up this near jumped as well. */
const UNSEEN_FOR = 1
const AMBUSH_RANGE = 600
/** Farther than this no item of the list gets to the hero in time to matter. */
const REACH = 1600
/** The share of the hero's health that is worth a guard before it is even cast. */
const AHEAD_DAMAGE = 0.3

interface ITrack {
	readonly Position: Vector3
	SeenAt: number
	JumpedAt: number
}

/** A spell or an item about to be used on the hero, as far as its bearer's place tells. */
export interface IThreatAhead {
	/** The spell or the item. */
	readonly Spell: Ability
	readonly Holds: boolean
	readonly Lethal: boolean
}

const tracks = new Map<Hero, ITrack>()
const own = new Vector3()
let ownJumpedAt = -Infinity
let ownSeenAt = -Infinity

function isRival(enemy: Hero, hero: Hero): boolean {
	return enemy.IsEnemy(hero) && enemy.IsAlive && enemy.IsVisible && !enemy.IsIllusion
}

function follow(enemy: Hero, hero: Hero, now: number): ITrack {
	const position = enemy.Position
	const track = tracks.get(enemy)
	if (track === undefined) {
		const fresh = { Position: new Vector3(), SeenAt: now, JumpedAt: -Infinity }
		fresh.Position.CopyFrom(position)
		tracks.set(enemy, fresh)
		return fresh
	}
	const since = now - track.SeenAt
	const step = position.Distance2D(track.Position)
	const nears =
		position.Distance2D(hero.Position) < track.Position.Distance2D(hero.Position)
	const ambush =
		since >= UNSEEN_FOR &&
		now - ownJumpedAt > JUMP_MEMORY &&
		position.Distance2D(hero.Position) <= AMBUSH_RANGE
	if (ambush || (nears && step >= JUMP_STEP && step > JUMP_SPEED * since)) {
		track.JumpedAt = now
	}
	track.Position.CopyFrom(position)
	track.SeenAt = now
	return track
}

function weigh(spell: Ability, hero: Hero, lands: number): Nullable<IThreatAhead> {
	const holds =
		spell.MovesTarget || IsControl(spell, spell.StatesOnAt(hero, lands), hero)
	const damage =
		spell.DamageType === DAMAGE_TYPES.DAMAGE_TYPE_NONE ? 0 : spell.GetDamage(hero)
	const lethal = Settings.Lethal.value && damage >= hero.HP
	return holds || lethal || damage >= hero.HP * AHEAD_DAMAGE
		? { Spell: spell, Holds: holds, Lethal: lethal }
		: undefined
}

/** Keeps track of who jumped; called every tick, whether anything is asked or not. */
export function FollowEnemies(hero: Hero): void {
	const now = GameState.RawGameTime
	if (own.Distance2D(hero.Position) > JUMP_SPEED * (now - ownSeenAt) + JUMP_STEP) {
		ownJumpedAt = now
	}
	own.CopyFrom(hero.Position)
	ownSeenAt = now
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0, end = heroes.length; i < end; i++) {
		if (isRival(heroes[i], hero)) {
			follow(heroes[i], hero, now)
		}
	}
}

/**
 * The spells and the instant items the enemies could land on `hero` by the game time `late`, when an answer to
 * them would only come up.
 */
export function ThreatsAhead(hero: Hero, late: number): IThreatAhead[] {
	const mode: EGuard = Settings.GuardAhead.SelectedID
	const found: IThreatAhead[] = []
	if (mode === EGuard.Never) {
		return found
	}
	const now = GameState.RawGameTime
	for (const [enemy, track] of tracks) {
		if (
			track.SeenAt !== now ||
			(mode === EGuard.OnJump && now - track.JumpedAt > JUMP_MEMORY) ||
			enemy.Distance2D(hero) > REACH
		) {
			continue
		}
		for (const item of enemy.Items) {
			if (INSTANT_ITEMS.includes(ThreatKey(item.Name))) {
				add(item)
			}
		}
		for (const spell of enemy.Spells) {
			if (spell !== undefined && !spell.IsPassive && !spell.IsHidden) {
				add(spell)
			}
		}
	}
	function add(spell: Ability): void {
		if (!IsThreatOn(spell.Name) || !spell.CanBeCasted()) {
			return
		}
		// Infinity too when the hero is guarded already: immune, blocked, out of reach.
		const lands = spell.SoonestLandingOn(hero)
		const ahead = lands <= late ? weigh(spell, hero, lands) : undefined
		if (ahead !== undefined) {
			found.push(ahead)
		}
	}
	return found
}

EventsSDK.on("EntityDestroyed", entity => {
	if (entity instanceof Hero) {
		tracks.delete(entity)
	}
})
EventsSDK.on("GameEnded", () => {
	tracks.clear()
	ownJumpedAt = ownSeenAt = -Infinity
})
