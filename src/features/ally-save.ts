import { IsDodgeOn } from "../dodges"
import { State } from "../menu"
import { IsReady, Owner } from "../orders"
import { IsAllySaved, IsThreatOn } from "../store"
import { IsDodging } from "./dodger"

const LOTUS = "modifier_item_lotus_orb_active"
let nextTry = -Infinity

function shielded(ally: Hero): boolean {
	return ally.HasBuffByName(LOTUS)
}

function incoming(ally: Hero, horizon: number): boolean {
	const now = GameState.RawGameTime
	const threats = PredictionSDK.Threats.Threats
	for (let i = 0, end = threats.length; i < end; i++) {
		const threat = threats[i]
		if (
			!(threat.Caster instanceof Hero) ||
			!threat.Caster.IsEnemy(ally) ||
			!IsThreatOn(threat.Ability.Name) ||
			!threat.TriggersSpellBlock ||
			!threat.BoundTo(ally) ||
			threat.AnswerFor(ally) !== undefined
		) {
			continue
		}
		const takes = threat.TakesFrom(ally, horizon)
		if (Number.isFinite(takes) && takes >= now - 0.05 && takes <= now + horizon) {
			return true
		}
	}
	return false
}

function shellFor(hero: Hero, ally: Hero): Ability | undefined {
	const items = hero.Items
	for (let i = 0; i < items.length; i++) {
		const item = items[i]
		if (
			IsDodgeOn(item.Name) &&
			(item.BlocksTargetedSpells || item.ReflectsTargetedSpells) &&
			item.MayAimAt(ally) &&
			IsReady(item, hero) &&
			hero.Position.Distance2D(ally.Position) <= item.CastRange + 50
		) {
			return item
		}
	}
	return undefined
}

function cast(hero: Hero, item: Ability, ally: Hero): boolean {
	const order = ExecuteOrder.PrepareOrder({
		issuers: [hero],
		ability: item,
		target: ally,
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
		isPlayerInput: false,
		owner: Owner,
		priority: EOrderPriority.Escape,
		now: true
	})
	return order.Stage !== EOrderStage.Dropped
}

EventsSDK.on("PostDataUpdate", delta => {
	if (delta === 0 || GameRules?.IsPaused !== false || !State.value) {
		return
	}
	const hero = LocalPlayer?.Hero
	if (
		hero === undefined ||
		!hero.IsAlive ||
		hero.IsStunned ||
		hero.IsHexed ||
		hero.IsMuted ||
		IsDodging(hero)
	) {
		return
	}
	const now = GameState.RawGameTime
	if (now < nextTry) {
		return
	}
	const horizon = PredictionSDK.Tuning.ThreatHorizon
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0, end = heroes.length; i < end; i++) {
		const ally = heroes[i]
		if (
			ally === hero ||
			!ally.IsAlive ||
			!ally.IsVisible ||
			ally.IsIllusion ||
			ally.IsClone ||
			ally.IsEnemy(hero) ||
			!IsAllySaved(ally.Name) ||
			shielded(ally)
		) {
			continue
		}
		const item = shellFor(hero, ally)
		if (item === undefined || !incoming(ally, horizon)) {
			continue
		}
		if (cast(hero, item, ally)) {
			nextTry = now + 0.4
			return
		}
	}
})

EventsSDK.on("GameEnded", () => {
	nextTry = -Infinity
})
