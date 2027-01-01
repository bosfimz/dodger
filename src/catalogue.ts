import { INSTANT_ITEMS } from "./ahead"
import { ThreatKey } from "./store"

/** The abilities of one enemy hero the window offers to dodge. */
export interface IHeroThreats {
	readonly Hero: string
	readonly Names: readonly string[]
}

/** Items that fly at the hero or land a while after they are used: answered on their way. */
const FLYING_ITEMS = [
	"item_rod_of_atos",
	"item_gungir",
	"item_ethereal_blade",
	"item_nullifier",
	"item_meteor_hammer",
	"item_shivas_guard",
	"item_harpoon",
	"item_spirit_vessel",
	"item_urn_of_shadows"
]
const CREEPS = [
	"mud_golem_hurl_boulder",
	"centaur_khan_war_stomp",
	"dark_troll_warlord_ensnare",
	"polar_furbolg_ursa_warrior_thunder_clap",
	"satyr_hellcaller_shockwave",
	"satyr_soulstealer_mana_burn",
	"harpy_storm_chain_lightning",
	"black_dragon_fireball",
	"ancient_golem_rockslide",
	"roshan_slam"
]
const SKIPPED = /^(special_bonus|generic_hidden|ability_|plus_|seasonal_)/
const INTERNAL = /(_cancel|_empty\d*)$/
/** Active abilities from the game data, including ones a Shard or Scepter grants. */
const kits = new Map<string, readonly string[]>()

/** Every name offered per hero so far: an ability swapped out of its slot stays in the window. */
const heroes = new Map<string, Set<string>>()
/** Seen on its way, and listed nowhere else. */
const others = new Set<string>()

function isKnown(name: string): boolean {
	return AbilityData.GetAbilityByName(name) !== undefined
}

/** A cast the window can show. Hidden stays out unless a Shard or a Scepter grants it. */
function listed(data: AbilityData): boolean {
	if (
		data.IsItem ||
		SKIPPED.test(data.Name) ||
		INTERNAL.test(data.Name) ||
		data.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_PASSIVE)
	) {
		return false
	}
	const hidden = data.HasBehavior(DOTA_ABILITY_BEHAVIOR.DOTA_ABILITY_BEHAVIOR_HIDDEN)
	return !hidden || data.IsGrantedByShard || data.IsGrantedByScepter
}

function kitOf(heroName: string): readonly string[] {
	const cached = kits.get(heroName)
	if (cached !== undefined) {
		return cached
	}
	if (AbilityData.globalStorage.size === 0) {
		return []
	}
	const found: string[] = []
	const seen = new Set<string>()
	function add(name: string): void {
		if (name === "" || seen.has(name)) {
			return
		}
		const data = AbilityData.GetAbilityByName(name)
		if (data === undefined || !listed(data)) {
			return
		}
		seen.add(name)
		found.push(name)
		const linked = data.LinkedAbility
		if (linked !== "") {
			add(linked)
		}
		const subs = data.SubAbilityNames
		for (let i = 0; i < subs.length; i++) {
			add(subs[i])
		}
	}
	const unit = UnitData.GetUnitDataByName(heroName)
	if (unit !== undefined) {
		for (const name of unit.Abilities.keys()) {
			add(name)
		}
		const facets = unit.Facets
		for (let i = 0; i < facets.length; i++) {
			const abilities = facets[i].Abilities
			for (let j = 0; j < abilities.length; j++) {
				add(abilities[j].AbilityName)
			}
		}
	}
	const prefix = `${heroName.replace("npc_dota_hero_", "")}_`
	for (const name of AbilityData.globalStorage.keys()) {
		if (name.startsWith(prefix)) {
			add(name)
		}
	}
	if (unit === undefined && UnitData.globalStorage.size === 0) {
		return found
	}
	kits.set(heroName, found)
	return found
}

function harms(ability: Ability): boolean {
	return (
		!ability.IsPassive &&
		!ability.IsInnateHidden &&
		!SKIPPED.test(ability.Name) &&
		(ability.HitUnitState !== 0n ||
			ability.MovesTarget ||
			ability.StrikesEnemies ||
			ability.DamageType !== DAMAGE_TYPES.DAMAGE_TYPE_NONE)
	)
}

/** The enemy heroes met this match and what of theirs there is to dodge. */
export function EnemyThreats(hero: Unit): IHeroThreats[] {
	for (const enemy of EntityManager.GetEntitiesByClass(Hero)) {
		if (!enemy.IsEnemy(hero) || enemy.IsIllusion || enemy.IsClone) {
			continue
		}
		const names = heroes.get(enemy.Name) ?? new Set()
		heroes.set(enemy.Name, names)
		const spells = enemy.Spells
		for (let slot = 0; slot < spells.length; slot++) {
			const ability = spells[slot]
			if (ability === undefined) {
				continue
			}
			// The first six slots are the bar. A utility there still belongs in the window,
			// which is how a first skill with no damage of its own was left out.
			const onBar =
				slot <= EAbilitySlot.DOTA_SPELL_SLOT_6 &&
				!ability.IsPassive &&
				!ability.IsHidden &&
				!ability.IsEmpty &&
				!ability.IsInnateHidden &&
				!SKIPPED.test(ability.Name)
			if (onBar || harms(ability)) {
				names.add(ability.Name)
			}
		}
		for (const extra of kitOf(enemy.Name)) {
			names.add(extra)
		}
	}
	return [...heroes]
		.filter(([, names]) => names.size !== 0)
		.map(([name, names]) => ({ Hero: name, Names: [...names] }))
}

export function InstantItems(): string[] {
	return INSTANT_ITEMS.filter(isKnown)
}

export function FlyingItems(): string[] {
	return FLYING_ITEMS.filter(isKnown)
}

export function OtherThreats(): string[] {
	return [...CREEPS.filter(isKnown), ...others].filter(
		name => ![...heroes.values()].some(names => names.has(name))
	)
}

EventsSDK.on("ThreatAdded", threat => {
	const name = ThreatKey(threat.Ability.Name)
	const hero = LocalPlayer?.Hero
	if (
		threat.Kind !== EThreatKind.Attack &&
		hero !== undefined &&
		threat.Caster instanceof Unit &&
		threat.Caster.IsEnemy(hero) &&
		name !== "" &&
		!INSTANT_ITEMS.includes(name) &&
		!FLYING_ITEMS.includes(name) &&
		!CREEPS.includes(name)
	) {
		others.add(name)
	}
})
EventsSDK.on("GameEnded", () => {
	heroes.clear()
	others.clear()
})
