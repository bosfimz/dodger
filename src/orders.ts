import { type IAnswer } from "./answers"
import { Settings } from "./menu"

/** Who gives the dodger's orders. */
export const Owner = new OrderOwner("dodger")

/** Whether `ability` can be used now as far as the hero and the page's settings go. */
export function IsReady(ability: Ability, hero: Hero): boolean {
	return (
		(!hero.IsInvisible || Settings.BreakInvisibility.value) &&
		ability.IsValid &&
		!(ability.IsItem && hero.IsMuted) &&
		ability.CanBeCasted() &&
		ability.CanBeCastedAt(GameState.RawGameTime)
	)
}

/** Orders `answer` ahead of everything else that waits. */
export function Give(hero: Hero, answer: IAnswer): ExecuteOrder {
	const { Ability: ability, Target: target, Position: position } = answer
	const common = {
		issuers: [hero],
		isPlayerInput: false,
		owner: Owner,
		priority: EOrderPriority.Escape,
		now: true
	}
	if (ability === undefined) {
		return ExecuteOrder.PrepareOrder({
			...common,
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_MOVE_TO_POSITION,
			position
		})
	}
	if (
		ability.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_TOGGLE) &&
		!ability.IsToggled
	) {
		return ExecuteOrder.PrepareOrder({
			...common,
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TOGGLE,
			ability
		})
	}
	if (ability.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_NO_TARGET)) {
		return ExecuteOrder.PrepareOrder({
			...common,
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
			ability
		})
	}
	const tree =
		ability.MovesOntoTrees && position !== undefined
			? ability.TreeToward(position)
			: undefined
	if (tree !== undefined) {
		return hero.CastTargetTree(ability, tree)
	}
	if (
		position !== undefined &&
		ability.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_VECTOR_TARGETING)
	) {
		// A dash with a strike of its own: on the way it goes.
		const beyond = hero.Distance2D(position) + 100
		return hero.CastVectorTargetPosition(
			ability,
			position,
			hero.Position.Extend2D(position, beyond)
		)
	}
	const atPoint =
		target === undefined &&
		position !== undefined &&
		ability.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_POINT)
	if (
		!atPoint &&
		ability.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_UNIT_TARGET)
	) {
		// A push along the facing, such as Force Staff's, is cast at the hero himself.
		return ExecuteOrder.PrepareOrder({
			...common,
			orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TARGET,
			target: target ?? hero,
			ability
		})
	}
	return ExecuteOrder.PrepareOrder({
		...common,
		orderType: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_POSITION,
		position: position ?? hero.Position,
		ability
	})
}
