import { pickCancel } from "../cancel"
import { Settings, State } from "../menu"
import { Owner } from "../orders"
import { IsDodging } from "./dodger"

let nextTry = -Infinity

function send(hero: Hero, ability: Ability, enemy: Hero): boolean {
	const common = {
		issuers: [hero],
		ability,
		isPlayerInput: false,
		owner: Owner,
		priority: EOrderPriority.Escape,
		now: true
	}
	const order = ability.HasBehavior(
		DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_NO_TARGET
	)
		? ExecuteOrder.PrepareOrder({
				...common,
				orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET
			})
		: ability.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_UNIT_TARGET)
			? ExecuteOrder.PrepareOrder({
					...common,
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
					target: enemy
				})
			: ExecuteOrder.PrepareOrder({
					...common,
					orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
					position: enemy.Position
				})
	return order.Stage !== EOrderStage.Dropped
}

EventsSDK.on("PostDataUpdate", delta => {
	if (
		delta === 0 ||
		GameRules?.IsPaused !== false ||
		!State.value ||
		!Settings.Disabler.value
	) {
		return
	}
	const hero = LocalPlayer?.Hero
	if (
		hero === undefined ||
		!hero.IsAlive ||
		hero.IsStunned ||
		hero.IsHexed ||
		IsDodging(hero)
	) {
		return
	}
	const now = GameState.RawGameTime
	if (now < nextTry) {
		return
	}
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0, end = heroes.length; i < end; i++) {
		const enemy = heroes[i]
		if (
			!enemy.IsAlive ||
			!enemy.IsVisible ||
			enemy.IsIllusion ||
			!enemy.IsEnemy(hero) ||
			!enemy.IsInAbilityPhase ||
			hero.Position.Distance2D(enemy.Position) > 1200
		) {
			continue
		}
		const ability = pickCancel(hero, enemy, false)
		if (ability !== undefined && send(hero, ability, enemy)) {
			nextTry = now + 0.6
			return
		}
	}
})

EventsSDK.on("GameEnded", () => {
	nextTry = -Infinity
})
