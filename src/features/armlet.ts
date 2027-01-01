// Below Minimum health: off, then on. Full health is left alone. A dodge in progress is left alone.
import { Settings, State } from "../menu"
import { IsDodging } from "./dodger"

const HELD = ["modifier_dazzle_shallow_grave", "modifier_oracle_false_promise"]
const HEALS: Constructor<Item>[] = [
	item_faerie_fire,
	item_famango,
	item_great_famango,
	item_greater_famango,
	item_magic_wand,
	item_magic_stick
]

const owner = new OrderOwner("dodger-armlet")
/** When the next toggle may be sent. */
let nextToggle = -Infinity
/** The off was sent. The next toggle turns it on. */
let wantOn = false
let sipped = false
let toldDrop = -Infinity

function act(hero: Hero, ability: Ability, toggle: boolean): boolean {
	const order = ExecuteOrder.PrepareOrder({
		issuers: [hero],
		ability,
		orderType: toggle
			? dotaunitorder_t.DOTA_UNIT_ORDER_CAST_TOGGLE
			: dotaunitorder_t.DOTA_UNIT_ORDER_CAST_NO_TARGET,
		isPlayerInput: false,
		owner,
		priority: EOrderPriority.Escape,
		now: true
	})
	if (order.Stage === EOrderStage.Dropped) {
		const now = GameState.RawGameTime
		if (now - toldDrop > 2) {
			toldDrop = now
			console.log("[dodger-armlet]", order.DropReason)
		}
		return false
	}
	return true
}

function held(hero: Hero): number {
	let left = 0
	for (let i = 0; i < HELD.length; i++) {
		const buff = hero.GetBuffByName(HELD[i])
		if (buff !== undefined && buff.RemainingTime > left) {
			left = buff.RemainingTime
		}
	}
	return left
}

function sip(hero: Hero): void {
	if (sipped || hero.IsMuted || hero.HealingDisabledUntil > GameState.RawGameTime) {
		return
	}
	for (let i = 0, end = HEALS.length; i < end; i++) {
		const item = hero.GetItemByClass(HEALS[i])
		if (
			item !== undefined &&
			item.Cooldown <= 0 &&
			item.IsHealthRestore() &&
			item.GetHealthRestore(hero) > 0 &&
			act(hero, item, false)
		) {
			sipped = true
			return
		}
	}
}

function reset(): void {
	nextToggle = -Infinity
	wantOn = false
	sipped = false
	toldDrop = -Infinity
}

EventsSDK.on("PostDataUpdate", delta => {
	if (delta === 0 || GameRules?.IsPaused !== false) {
		return
	}
	const hero = LocalPlayer?.Hero
	const armlet = hero?.IsAlive === true ? hero.GetItemByClass(item_armlet) : undefined
	if (
		hero === undefined ||
		armlet === undefined ||
		!State.value ||
		!Settings.Armlet.value
	) {
		wantOn = false
		return
	}
	if (hero.IsStunned || hero.IsHexed || hero.IsMuted) {
		return
	}
	const now = GameState.RawGameTime
	const elapsed = armlet.UnholyElapsed(hero)
	const on = armlet.IsToggled || elapsed !== undefined
	if (wantOn) {
		if (on) {
			if (now < nextToggle + 0.3) {
				return
			}
			wantOn = false
		} else {
			if (now < nextToggle) {
				if (!sipped) {
					sip(hero)
				}
				return
			}
			if (act(hero, armlet, true)) {
				wantOn = false
				sipped = false
				nextToggle = now + item_armlet.UnholyRamp
			}
			return
		}
	}
	if (hero.HP > Settings.ArmletHealth.value) {
		return
	}
	if (!on) {
		if (now < nextToggle) {
			return
		}
		if (act(hero, armlet, true)) {
			nextToggle = now + item_armlet.UnholyRamp
		}
		return
	}
	if (now < nextToggle || IsDodging(hero)) {
		return
	}
	if (held(hero) > 0.25 || armlet.UnholyHealsFrom(hero) > now) {
		return
	}
	if (!act(hero, armlet, true)) {
		return
	}
	wantOn = true
	sipped = false
	nextToggle = now + Math.max(armlet.ToggleCooldown, GameState.TickInterval)
})

EventsSDK.on("GameEnded", reset)
