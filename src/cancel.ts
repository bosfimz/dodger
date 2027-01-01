// What actually ends a channel: a stun, a hex, a sleep, a cyclone, a root, a silence on a
// spell, a mute on an item. A leash does not. Dream Coil stuns only after the tether breaks.
const HARD =
	bit(modifierstate.MODIFIER_STATE_STUNNED) |
	bit(modifierstate.MODIFIER_STATE_HEXED) |
	bit(modifierstate.MODIFIER_STATE_ROOTED) |
	bit(modifierstate.MODIFIER_STATE_NIGHTMARED) |
	bit(modifierstate.MODIFIER_STATE_OUT_OF_GAME) |
	bit(modifierstate.MODIFIER_STATE_FROZEN) |
	bit(modifierstate.MODIFIER_STATE_FEARED)
const SILENCE = bit(modifierstate.MODIFIER_STATE_SILENCED)
const MUTE = bit(modifierstate.MODIFIER_STATE_MUTED)

/** Never a cancel, whatever the data says the cast does. */
const NEVER = new Set([
	"puck_dream_coil",
	"item_tpscroll",
	"item_travel_boots",
	"item_travel_boots_2",
	"item_blink",
	"item_arcane_blink",
	"item_swift_blink",
	"item_overwhelming_blink"
])

const ITEMS = [
	"item_bloodthorn",
	"item_orchid",
	"item_sheepstick",
	"item_abyssal_blade",
	"item_cyclone",
	"item_wind_waker"
]

function bit(state: modifierstate): bigint {
	return 1n << BigInt(state)
}

function carries(ability: Ability, mask: bigint): boolean {
	if ((ability.HitUnitState & mask) !== 0n || (ability.MoreUnitState & mask) !== 0n) {
		return true
	}
	const effects = ability.Effects
	for (let i = 0; i < effects.Count; i++) {
		if ((effects.StatesAt(i) & mask) !== 0n) {
			return true
		}
		if (effects.MotionAt(i) === EMotionKind.Lift) {
			return true
		}
	}
	return false
}

/** Whether landing `ability` ends a channel. `itemChannel` is a channeled item, which a silence leaves going. */
export function breaksChannel(ability: Ability, itemChannel: boolean): boolean {
	if (
		NEVER.has(ability.Name) ||
		ability.IsPassive ||
		ability.StatesOnCaster ||
		ability.Name === "puck_dream_coil"
	) {
		return false
	}
	if (carries(ability, HARD)) {
		return true
	}
	if (!itemChannel && carries(ability, SILENCE)) {
		return true
	}
	return itemChannel && carries(ability, MUTE)
}

function usable(hero: Hero, ability: Ability): boolean {
	if (!ability.IsValid || !ability.CanBeCasted()) {
		return false
	}
	return ability.IsItem ? !hero.IsMuted : !hero.IsSilenced
}

function inReach(hero: Hero, ability: Ability, enemy: Hero): boolean {
	const distance = hero.Position.Distance2D(enemy.Position)
	if (ability.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_NO_TARGET)) {
		const area = ability.AOERadius > 0 ? ability.AOERadius : ability.CastRange
		return area <= 0 || distance <= area + 50
	}
	const range = ability.CastRange > 0 ? ability.CastRange : 0
	return range <= 0 || distance <= range + 50
}

function byName(hero: Hero, name: string): Ability | undefined {
	const items = hero.Items
	for (let i = 0; i < items.length; i++) {
		if (items[i].Name === name) {
			return items[i]
		}
	}
	return undefined
}

function bySlot(hero: Hero, slot: EAbilitySlot): Ability | undefined {
	const spells = hero.Spells
	for (let i = 0; i < spells.length; i++) {
		const ability = spells[i]
		if (ability !== undefined && ability.AbilitySlot === slot) {
			return ability
		}
	}
	return undefined
}

function accept(
	hero: Hero,
	ability: Ability | undefined,
	enemy: Hero,
	itemChannel: boolean
): Ability | undefined {
	if (
		ability !== undefined &&
		breaksChannel(ability, itemChannel) &&
		usable(hero, ability) &&
		inReach(hero, ability, enemy)
	) {
		return ability
	}
	return undefined
}

/** The ability `enemy` is channeling now, if it is a spell or an item. */
export function channeling(enemy: Hero): { name: string; item: boolean } | undefined {
	const spells = enemy.Spells
	for (let i = 0; i < spells.length; i++) {
		const ability = spells[i]
		if (ability !== undefined && ability.IsChanneling) {
			return { name: ability.Name, item: false }
		}
	}
	const items = enemy.Items
	for (let i = 0; i < items.length; i++) {
		if (items[i].IsChanneling) {
			return { name: items[i].Name, item: true }
		}
	}
	return undefined
}

/** The one cast that should end `enemy`'s channel. Items before the second skill, then the fourth. */
export function pickCancel(
	hero: Hero,
	enemy: Hero,
	itemChannel: boolean
): Ability | undefined {
	for (let i = 0; i < ITEMS.length; i++) {
		const found = accept(hero, byName(hero, ITEMS[i]), enemy, itemChannel)
		if (found !== undefined) {
			return found
		}
	}
	return (
		accept(hero, bySlot(hero, EAbilitySlot.DOTA_SPELL_SLOT_2), enemy, itemChannel) ??
		accept(hero, bySlot(hero, EAbilitySlot.DOTA_SPELL_SLOT_4), enemy, itemChannel)
	)
}
