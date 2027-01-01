import { pickCancel } from "../cancel"
import { Settings, State } from "../menu"
import { Owner } from "../orders"
import { IsDodging } from "./dodger"

const wasX = new Map<number, number>()
const wasY = new Map<number, number>()
const away = new Vector3()
let nextTry = -Infinity

function landedOn(hero: Hero, enemy: Hero): boolean {
	const x = wasX.get(enemy.Index)
	const y = wasY.get(enemy.Index)
	const now = hero.Position.Distance2D(enemy.Position)
	if (x === undefined || y === undefined) {
		return false
	}
	const fromHere = Math.hypot(enemy.Position.x - x, enemy.Position.y - y)
	return fromHere >= 800 && now <= 400
}

function remember(enemy: Hero): void {
	wasX.set(enemy.Index, enemy.Position.x)
	wasY.set(enemy.Index, enemy.Position.y)
}

function blinkAway(hero: Hero, enemy: Hero): boolean {
	const blink =
		hero.GetItemByClass(item_swift_blink) ??
		hero.GetItemByClass(item_arcane_blink) ??
		hero.GetItemByClass(item_overwhelming_blink) ??
		hero.GetItemByClass(item_blink)
	if (blink === undefined || !blink.CanBeCasted() || hero.IsMuted) {
		return false
	}
	const dx = hero.Position.x - enemy.Position.x
	const dy = hero.Position.y - enemy.Position.y
	const length = Math.hypot(dx, dy) || 1
	const reach = Math.min(blink.CastRange > 0 ? blink.CastRange : 1200, 1200) * 0.9
	away.x = hero.Position.x + (dx / length) * reach
	away.y = hero.Position.y + (dy / length) * reach
	away.z = hero.Position.z
	const order = ExecuteOrder.PrepareOrder({
		issuers: [hero],
		ability: blink,
		position: away,
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
		isPlayerInput: false,
		owner: Owner,
		priority: EOrderPriority.Escape,
		now: true
	})
	return order.Stage !== EOrderStage.Dropped
}

function control(hero: Hero, enemy: Hero): boolean {
	const ability = pickCancel(hero, enemy, false)
	if (ability === undefined) {
		return false
	}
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
	if (delta === 0 || GameRules?.IsPaused !== false) {
		return
	}
	const hero = LocalPlayer?.Hero
	if (hero === undefined || !hero.IsAlive) {
		return
	}
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	const now = GameState.RawGameTime
	if (
		State.value &&
		Settings.JumpIn.value &&
		now >= nextTry &&
		!hero.IsStunned &&
		!hero.IsHexed &&
		!IsDodging(hero)
	) {
		for (let i = 0, end = heroes.length; i < end; i++) {
			const enemy = heroes[i]
			if (
				!enemy.IsAlive ||
				!enemy.IsVisible ||
				enemy.IsIllusion ||
				!enemy.IsEnemy(hero) ||
				!landedOn(hero, enemy)
			) {
				continue
			}
			if (blinkAway(hero, enemy) || control(hero, enemy)) {
				nextTry = now + 0.6
				break
			}
		}
	}
	for (let i = 0, end = heroes.length; i < end; i++) {
		const enemy = heroes[i]
		if (enemy.IsEnemy(hero)) {
			remember(enemy)
		}
	}
})

EventsSDK.on("GameEnded", () => {
	wasX.clear()
	wasY.clear()
	nextTry = -Infinity
})
