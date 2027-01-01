import { FollowEnemies, ThreatsAhead } from "../ahead"
import {
	AlsoAnswers,
	AnswerAhead,
	AnswerBy,
	AnswerByWalk,
	ClearReason,
	type IAnswer,
	Reason
} from "../answers"
import { channeling, pickCancel } from "../cancel"
import { type IDanger, Weigh } from "../danger"
import { DodgesOf, type IDodge, IsDodgeOn } from "../dodges"
import { LearnLag } from "../lag"
import { Settings, State } from "../menu"
import { Give, IsReady, Owner } from "../orders"
import { RivalName } from "../rivals"
import { IsAllowed } from "../store"
import { EVerdict, Note } from "../verdicts"

const SOUND = "General.Ping"
/** Seconds an order may stay without the game acting on it before it is given up on. */
const PATIENCE = 0.3
/** Seconds between two dodges put up in advance. */
const AHEAD_PAUSE = 1
/** A walk that still has the spell landing on the hero this soon is not trusted any more, seconds. */
const WALK_RESCUE = 0.35
/** What answers a spell ahead of the player's own order of dodges: nothing else is as good. */
const BEST = new Map([["huskar_life_break", "item_manta"]])
/** Seconds within which one spell is told of once. */
const ANNOUNCE_PAUSE = 1.5
/** An item that lands this little after an answer would be up is too quick to wait for, seconds. */
const AHEAD_SLACK = 0.1

/** The dodge under way: ordered, then held until the threats it answers have passed. */
interface IActive {
	readonly Answer: IAnswer
	readonly Order: ExecuteOrder
	readonly Threats: Threat[]
	/** The name of what it answers. */
	readonly Against: string
	/** Whether it was put up before the threat showed. */
	readonly Ahead: boolean
	/** Whether it is a walk out of a field the hero stands in. */
	readonly Leaves: boolean
	readonly OrderedAt: number
	Until: number
	/** Whether the game has acted on the order, and the player was told. */
	Went: boolean
	/** Whether its channel was seen: the game shows it a ping after it began. */
	Channelled: boolean
}

const dangers: IDanger[] = []
/** The dodges that were tried against a threat and did not go off, or only paid back. */
const spent = new Map<Threat, Set<string>>()
/** The dodge under way on each hero the player controls: the main one, a Meepo, a Tempest Double. */
const running = new Map<Hero, IActive>()
/** Heroes guarded this tick. One array, filled again each tick. */
const subjects: Hero[] = []
/** Until then no dodge goes up in advance: the last one is still on its way to show. */
let quietUntil = -Infinity
let announced = ""
let announcedAt = -Infinity
/** The casts answered already, by who cast what, with the game time each is over by. */
const settled = new Map<string, number>()
/** The dodge ordered last on that hero: until it is over, what it keeps off needs no other. */
const covering = new Map<Hero, IAnswer>()
/** The dodges that did not go off in advance, with the time each may be tried again. */
const failed = new Map<string, number>()

function isSpent(threat: Threat, name: string): boolean {
	return spent.get(threat)?.has(name) === true
}

function spend(threat: Threat, name: string): void {
	const names = spent.get(threat)
	if (names === undefined) {
		spent.set(threat, new Set([name]))
	} else {
		names.add(name)
	}
}

/**
 * One cast comes as several threats: the cast itself, then its projectile, its mark on the ground or
 * its modifier on the hero. By this name they are one.
 */
function castOf(threat: Threat): string {
	return `${threat.Caster.Index}:${threat.Ability.Name}`
}

/** Game time the whole of `threat` is over for the hero, its ending blow with it. */
function endOf(threat: Threat, hero: Hero, least: number): number {
	const ends = threat.LandsUntil(hero, PredictionSDK.Tuning.ThreatHorizon)
	return Number.isFinite(ends) ? Math.max(ends, least) : least
}

/** Whether `danger` needs no dodge of its own: a part of a cast answered, or kept off already. */
function isSettled(danger: IDanger, hero: Hero): boolean {
	const now = GameState.RawGameTime
	if (now <= (settled.get(castOf(danger.Threat)) ?? -Infinity)) {
		return true
	}
	const standing = covering.get(hero)
	if (standing === undefined || !AlsoAnswers(standing, hero, danger)) {
		return false
	}
	settle(danger.Threat, hero, standing, danger.Takes)
	return true
}

/** Marks `threat` answered by `answer`, every threat of the same cast with it. */
function settle(threat: Threat, hero: Hero, answer: IAnswer, least: number): void {
	const ability = answer.Ability
	if (ability === undefined) {
		return
	}
	// A projectile shed is done with; the next of its kind is another, and has to be shed too.
	const until =
		ability.Disjoints && threat.Disjointable ? least : endOf(threat, hero, least)
	settled.set(castOf(threat), until + PATIENCE)
	threat.Answer(hero, ability, until + PATIENCE, answer.Takes)
	Note(threat, EVerdict.Answered)
}

function holdTime(): number {
	return Settings.Hold.value / 1000
}

/** Whether a dodge is still holding `hero`. */
export function IsDodging(hero: Hero): boolean {
	const active = running.get(hero)
	return active !== undefined && GameState.RawGameTime <= active.Until + holdTime()
}

/** Whether what the hero does now may be given up for a dodge. */
function mayInterrupt(hero: Hero): boolean {
	if (hero.IsInAbilityPhase && !Settings.BreakCast.value) {
		return false
	}
	if (!hero.IsChanneling || !hero.CastBreaksChannel) {
		return true
	}
	return hero.GetItemByClass(item_tpscroll)?.IsChanneling === true
		? Settings.BreakTeleport.value
		: Settings.BreakChannel.value
}

function announce(name: string, ability: Nullable<Ability>, ahead = false): void {
	// A walk thought over on the way is one dodge to the player.
	const now = GameState.RawGameTime
	if (name === announced && Math.abs(now - announcedAt) < ANNOUNCE_PAUSE) {
		return
	}
	announced = name
	announcedAt = now
	if (Settings.Sound.value) {
		SoundSDK.EmitStartSoundEvent(SOUND)
	}
	if (!Settings.Notify.value) {
		return
	}
	const isItem = name.startsWith("item_")
	MenuSDK.Notifications.Show({
		title: Menu.Localization.Localize(ahead ? "Guarded in advance" : "Dodged"),
		message:
			ability === undefined
				? Menu.Localization.Localize("Walked out of it")
				: Menu.Localization.Localize("Answered with"),
		titleIcon: isItem
			? ImageData.GetItemTexture(name)
			: ImageData.GetSpellTexture(name),
		messageIcon: ability?.TexturePath,
		duration: 2.5
	})
}

function start(hero: Hero, danger: IDanger, name: string, answer: IAnswer): void {
	const order = Give(hero, answer)
	// The same walk twice is no failure: the hero is on his way already.
	if (
		order.Stage === EOrderStage.Dropped &&
		order.DropReason !== EOrderDrop.Duplicate
	) {
		spend(danger.Threat, name)
		return
	}
	Note(danger.Threat, EVerdict.Answered)
	const ability = answer.Ability
	const threats = [danger.Threat]
	let until = answer.Until
	if (answer.Takes === EThreatPart.None) {
		// It pays back and nothing more: the threat is still there for the next dodge.
		spend(danger.Threat, name)
		announce(danger.Threat.Ability.Name, ability)
		return
	}
	for (const other of dangers) {
		if (other !== danger && AlsoAnswers(answer, hero, other)) {
			threats.push(other.Threat)
			until = Math.max(until, other.Takes)
		}
	}
	for (const threat of threats) {
		settle(threat, hero, answer, until)
	}
	covering.set(hero, answer)
	const dodge: IActive = {
		Answer: answer,
		Order: order,
		Threats: threats,
		Against: danger.Threat.Ability.Name,
		Ahead: false,
		Leaves: danger.Standing,
		OrderedAt: GameState.RawGameTime,
		Until: until,
		Went: false,
		Channelled: false
	}
	running.set(hero, dodge)
	guard(hero, dodge)
}

/** Keeps the player's own clicks from cutting the dodge short. */
function guard(hero: Hero, dodge: IActive): void {
	const until = dodge.Until + holdTime()
	OrderPolicy.Guard(
		hero,
		dodge.Answer.Ability,
		dodge.Answer.Ability === undefined ? until : dodge.Answer.Up,
		until
	)
}

/** The order did not go off: its threats are open again, for the next dodge. */
function giveUp(hero: Hero, dodge: IActive): void {
	const ability = dodge.Answer.Ability
	const now = GameState.RawGameTime
	for (const threat of dodge.Threats) {
		if (ability !== undefined) {
			spend(threat, ability.Name)
			settled.delete(castOf(threat))
			threat.Answer(hero, ability, now - 1, EThreatPart.None)
		}
	}
	if (dodge.Ahead && ability !== undefined) {
		// The next dodge has its turn at once, this one a little later.
		failed.set(ability.Name, now + AHEAD_PAUSE)
		quietUntil = now
	}
	OrderPolicy.Guard(hero, undefined, now, now)
	covering.delete(hero)
	running.delete(hero)
}

function resume(hero: Hero): boolean {
	const order = OrderPolicy.TakeBlocked(hero)
	if (
		order === undefined ||
		!Settings.Resume.value ||
		order.OrderType < dotaunitorder_t.DOTA_UNIT_ORDER_MOVE_TO_POSITION ||
		order.OrderType > dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET
	) {
		return false
	}
	ExecuteOrder.PrepareOrder({
		orderType: order.OrderType,
		issuers: [hero],
		target: order.Target,
		position: order.Position,
		ability: order.Ability,
		owner: Owner,
		isPlayerInput: false
	})
	return true
}

/** Follows the dodge under way; true while nothing else may be ordered. */
function follow(hero: Hero): boolean {
	const active = running.get(hero)
	if (active === undefined) {
		return false
	}
	const now = GameState.RawGameTime
	const { Answer: answer, Order: order } = active
	const ability = answer.Ability
	const waiting =
		order.Stage === EOrderStage.Queued ||
		(ability !== undefined && order.Stage === EOrderStage.Sent)
	if (
		(order.Stage === EOrderStage.Dropped &&
			order.DropReason !== EOrderDrop.Duplicate) ||
		order.Stage === EOrderStage.Lost ||
		(waiting && now > Math.max(answer.Up, active.OrderedAt) + PATIENCE)
	) {
		giveUp(hero, active)
		return false
	}
	if (waiting) {
		return true
	}
	if (!active.Went) {
		active.Went = true
		// Nothing to turn to: all its wait is the order's own.
		if (
			ability !== undefined &&
			answer.Position === undefined &&
			(answer.Target ?? hero) === hero
		) {
			LearnLag(active.OrderedAt)
		}
		announce(active.Against, ability, active.Ahead)
	}
	if (ability === undefined) {
		const spot = answer.Position
		const over =
			now > active.Until ||
			spot === undefined ||
			active.Threats.every(
				threat =>
					!threat.IsValid || (active?.Leaves === true && !threat.Holds(hero))
			)
		if (over) {
			finish(hero)
			return false
		}
		// Something new lands where the hero is headed: think again.
		if (!active.Leaves && !hero.StaysClear(spot)) {
			running.delete(hero)
			covering.delete(hero)
			return false
		}
		// On the way out what follows the hero is still to answer, and what is about to land on the
		// way he goes for all the walk: then it was too slow, and an item has to do.
		for (let i = dangers.length - 1; i >= 0; i--) {
			const { Threat: threat, Takes: takes, Standing: inside } = dangers[i]
			if (!threat.BoundTo(hero) && (inside || takes - now > WALK_RESCUE)) {
				dangers.splice(i, 1)
			}
		}
		return false
	}
	const channelled = ability.IsChanneling
	if (channelled) {
		active.Channelled = true
		stretch(hero, active)
	}
	if (now <= active.Until + holdTime()) {
		// Any other cast would end a channelled guard, or a dodge still in its cast point.
		return channelled || hero.IsInAbilityPhase
	}
	// Its channel has yet to show: let go of now, it would stand till its end.
	if (
		ability.MaxChannelTime > 0 &&
		!active.Channelled &&
		now <= active.Until + holdTime() + PATIENCE
	) {
		return true
	}
	finish(hero, channelled)
	return false
}

/** Keeps a channelled guard up for the threats that came after it. */
function stretch(hero: Hero, dodge: IActive): void {
	const ability = dodge.Answer.Ability
	if (ability === undefined) {
		return
	}
	const ends = GameState.RawGameTime + ability.MaxChannelTime - ability.ChannelTime
	for (const danger of dangers) {
		if (danger.Takes < ends && danger.Takes > dodge.Until) {
			dodge.Until = danger.Takes
			dodge.Threats.push(danger.Threat)
			danger.Threat.Answer(hero, ability, danger.Takes + PATIENCE)
			guard(hero, dodge)
		}
	}
}

function finish(hero: Hero, channelled = false): void {
	running.delete(hero)
	if (!resume(hero) && channelled) {
		hero.OrderStop()
	}
}

function collect(hero: Hero, horizon: number): void {
	dangers.length = 0
	const threats = hero.Threats
	for (let i = 0, end = threats.length; i < end; i++) {
		const threat = threats[i]
		// A channel we can cut is not dodged with a TP or another escape.
		const caster = threat.Caster
		const channel =
			caster instanceof Hero && Settings.CancelChannels.value
				? channeling(caster)
				: undefined
		if (
			channel !== undefined &&
			caster instanceof Hero &&
			channel.name === threat.Ability.Name &&
			pickCancel(hero, caster, channel.item) !== undefined
		) {
			continue
		}
		const danger = Weigh(hero, threat, horizon)
		if (danger !== undefined && !isSettled(danger, hero)) {
			dangers.push(danger)
		}
	}
}

function answerWith(
	dodge: IDodge,
	hero: Hero,
	danger: IDanger,
	horizon: number
): Nullable<IAnswer> {
	const ability = dodge.Ability
	const name = danger.Threat.Ability.Name
	if (
		!IsDodgeOn(dodge.Name) ||
		!IsAllowed(name, dodge.Name) ||
		isSpent(danger.Threat, dodge.Name)
	) {
		return undefined
	}
	if (ability === undefined) {
		// He walks already, and it lands all the same.
		return running.get(hero) === undefined ? AnswerByWalk(hero, danger) : undefined
	}
	return IsReady(ability, hero) ? AnswerBy(ability, hero, danger, horizon) : undefined
}

/** `dodges` with the one that suits `name` best ahead of the rest. */
function orderFor(name: string, dodges: readonly IDodge[]): readonly IDodge[] {
	const best = BEST.get(name)
	const first = dodges.find(dodge => dodge.Name === best)
	return first === undefined
		? dodges
		: [first, ...dodges.filter(dodge => dodge !== first)]
}

/** Puts a guard up before an instant spell is cast: once one shows, every answer is late. */
function guardAhead(hero: Hero): void {
	const now = GameState.RawGameTime
	if (now < quietUntil) {
		return
	}
	for (const ahead of ThreatsAhead(hero, now + GameState.InputLag + AHEAD_SLACK)) {
		for (const { Name: name, Ability: ability } of DodgesOf(hero)) {
			if (
				ability === undefined ||
				!IsDodgeOn(name) ||
				!IsAllowed(ahead.Spell.Name, name) ||
				now < (failed.get(name) ?? -Infinity) ||
				!IsReady(ability, hero)
			) {
				continue
			}
			const answer = AnswerAhead(ability, hero, ahead)
			if (answer === undefined) {
				continue
			}
			const order = Give(hero, answer)
			if (order.Stage === EOrderStage.Dropped) {
				failed.set(name, now + AHEAD_PAUSE)
				continue
			}
			quietUntil = now + AHEAD_PAUSE
			covering.set(hero, answer)
			const dodge: IActive = {
				Answer: answer,
				Order: order,
				Threats: [],
				Against: ahead.Spell.Name,
				Ahead: true,
				Leaves: false,
				OrderedAt: now,
				Until: answer.Until,
				Went: false,
				Channelled: false
			}
			running.set(hero, dodge)
			guard(hero, dodge)
			return
		}
	}
}

/** The living heroes this player controls: the one picked, and a Meepo or a Tempest Double of it. */
function fillSubjects(main: Hero): void {
	subjects.length = 0
	const owner = main.PlayerOwnerID
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0, end = heroes.length; i < end; i++) {
		const hero = heroes[i]
		// Manta images are left out. Meepo clones and a Tempest Double are not:
		// the double is flagged a strong illusion, a clone is flagged a clone.
		const image = hero.IsIllusion && !hero.IsClone && !hero.IsStrongIllusion
		if (
			hero.IsAlive &&
			hero.IsControllable &&
			!image &&
			hero.PlayerOwnerID === owner
		) {
			subjects.push(hero)
		}
	}
}

/** One danger of `hero`; true once a dodge for it was ordered. */
function consider(hero: Hero, dodges: readonly IDodge[], horizon: number): boolean {
	for (const danger of dangers) {
		let verdict = EVerdict.NotReady
		let spare: Nullable<[string, IAnswer]>
		const refusals: string[] = []
		for (const dodge of orderFor(danger.Threat.Ability.Name, dodges)) {
			ClearReason()
			if (
				IsDodgeOn(dodge.Name) &&
				(dodge.Ability === undefined
					? !danger.Threat.BoundTo(hero)
					: IsReady(dodge.Ability, hero))
			) {
				verdict = EVerdict.NoFit
			}
			const answer = answerWith(dodge, hero, danger, horizon)
			if (answer === undefined) {
				if (Reason() !== "") {
					refusals.push(`${dodge.Name.replace("item_", "")} ${Reason()}`)
				}
				continue
			}
			if (answer.Partial === true) {
				spare ??= [dodge.Name, answer]
				continue
			}
			if (!answer.Wait) {
				start(hero, danger, dodge.Name, answer)
				return true
			}
			// The best dodge is not due yet: one that only pays back does not hold up the rest.
			if (answer.Takes !== EThreatPart.None) {
				const committed =
					danger.Threat.GoesOffAt <= GameState.RawGameTime ||
					danger.Threat.BoundTo(hero)
				// A walk may still get out later. An item that has to be cast now must not wait for it.
				if (dodge.Ability === undefined && committed) {
					verdict = EVerdict.Waiting
					continue
				}
				verdict = EVerdict.Waiting
				break
			}
		}
		// Nothing better keeps it off: a guard that covers only the first of it is worth a try.
		if (spare !== undefined && verdict !== EVerdict.Waiting) {
			if (!spare[1].Wait) {
				start(hero, danger, ...spare)
				return true
			}
			verdict = EVerdict.Waiting
		}
		Note(danger.Threat, verdict, refusals.join(", "))
	}
	return false
}

EventsSDK.on("PostDataUpdate", delta => {
	if (delta === 0 || !State.value || GameRules?.IsPaused !== false) {
		return
	}
	const main = LocalPlayer?.Hero
	if (main === undefined) {
		running.clear()
		covering.clear()
		return
	}
	fillSubjects(main)
	for (const hero of running.keys()) {
		if (!subjects.includes(hero)) {
			running.delete(hero)
			covering.delete(hero)
		}
	}
	if (subjects.length === 0) {
		return
	}
	FollowEnemies(main)
	const horizon = PredictionSDK.Tuning.ThreatHorizon
	const yieldAll = RivalName() !== ""
	for (let i = 0, end = subjects.length; i < end; i++) {
		const hero = subjects[i]
		// A dodge begun is seen through: what holds the hero has to let him go.
		if (running.get(hero) === undefined && yieldAll) {
			continue
		}
		collect(hero, horizon)
		if (follow(hero)) {
			continue
		}
		if (!mayInterrupt(hero)) {
			for (const danger of dangers) {
				Note(danger.Threat, EVerdict.Busy)
			}
			continue
		}
		if (!consider(hero, DodgesOf(hero), horizon) && hero === main) {
			guardAhead(hero)
		}
	}
})
EventsSDK.on("ThreatRemoved", threat => spent.delete(threat))
EventsSDK.on("GameEnded", () => {
	running.clear()
	covering.clear()
	dangers.length = 0
	spent.clear()
	failed.clear()
	settled.clear()
	quietUntil = -Infinity
})
