import { channeling, pickCancel } from "../cancel"
import { Settings, State } from "../menu"
import { Owner } from "../orders"
import { IsDodging } from "./dodger"

const friends: Hero[] = []
let nextTry = -Infinity
/**
 * Channels worth stopping as soon as a stun or a root can reach the caster.
 * A TP does not hit anyone, and Black Hole is still worth cutting from outside the pit.
 */
const IMPORTANT = new Set([
	"enigma_black_hole",
	"crystal_maiden_freezing_field",
	"dawnbreaker_solar_guardian",
	"item_tpscroll",
	"item_travel_boots",
	"item_travel_boots_2",
	"witch_doctor_death_ward",
	"sandking_epicenter",
	"warlock_upheaval",
	"bane_fiends_grip",
	"shadow_shaman_shackles",
	"pugna_life_drain",
	"phoenix_supernova",
	"tinker_rearm",
	"furion_teleportation",
	"keeper_of_the_light_illuminate",
	"elder_titan_earth_splitter",
	"snapfire_mortimer_kisses",
	"drow_ranger_multishot",
	"windrunner_powershot"
])

function fillFriends(hero: Hero): void {
	friends.length = 0
	friends.push(hero)
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0, end = heroes.length; i < end; i++) {
		const other = heroes[i]
		if (
			other !== hero &&
			other.IsAlive &&
			!other.IsIllusion &&
			!other.IsClone &&
			!other.IsEnemy(hero)
		) {
			friends.push(other)
		}
	}
}

function abilityNamed(enemy: Hero, name: string): Ability | undefined {
	const spells = enemy.Spells
	for (let i = 0; i < spells.length; i++) {
		const ability = spells[i]
		if (ability !== undefined && ability.Name === name) {
			return ability
		}
	}
	const items = enemy.Items
	for (let i = 0; i < items.length; i++) {
		if (items[i].Name === name) {
			return items[i]
		}
	}
	return undefined
}

/** The channel reaches you or an ally. A point channel uses its area, anything else a short reach. */
function hitsSide(caster: Hero, ability: Ability): boolean {
	const reach = ability.AOERadius > 0 ? ability.AOERadius + 100 : 700
	for (let i = 0; i < friends.length; i++) {
		const friend = friends[i]
		if (friend.IsAlive && caster.Position.Distance2D(friend.Position) <= reach) {
			return true
		}
	}
	return false
}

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

function tryCast(hero: Hero, enemy: Hero, itemChannel: boolean): boolean {
	const ability = pickCancel(hero, enemy, itemChannel)
	return ability !== undefined && send(hero, ability, enemy)
}

EventsSDK.on("PostDataUpdate", delta => {
	if (
		delta === 0 ||
		GameRules?.IsPaused !== false ||
		!State.value ||
		!Settings.CancelChannels.value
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
	if (hero.IsChanneling && !Settings.BreakChannel.value) {
		return
	}
	const now = GameState.RawGameTime
	if (now < nextTry) {
		return
	}
	fillFriends(hero)
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0, end = heroes.length; i < end; i++) {
		const enemy = heroes[i]
		if (
			!enemy.IsAlive ||
			!enemy.IsVisible ||
			enemy.IsIllusion ||
			!enemy.IsEnemy(hero)
		) {
			continue
		}
		const channel = channeling(enemy)
		const shardMaiden = enemy.HasBuffByName("modifier_crystal_maiden_freezing_field")
		const name = channel?.name ?? (shardMaiden ? "crystal_maiden_freezing_field" : "")
		const itemChannel = channel?.item ?? false
		if (name === "") {
			continue
		}
		const important = IMPORTANT.has(name)
		if (!important && channel !== undefined && !enemy.CastBreaksChannel) {
			continue
		}
		const ability = important ? undefined : abilityNamed(enemy, name)
		if (!important && (ability === undefined || !hitsSide(enemy, ability))) {
			continue
		}
		if (tryCast(hero, enemy, itemChannel)) {
			nextTry = now + 0.4
			return
		}
	}
})

EventsSDK.on("GameEnded", () => {
	nextTry = -Infinity
	friends.length = 0
})
