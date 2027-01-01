import { Settings, State } from "./menu"
import { RivalName } from "./rivals"
import { IsThreatOn } from "./store"

/** Why a threat was left alone, in the words of the menu's translations. */
export const enum EVerdict {
	Unseen = "It was not seen coming",
	Off = "Switched off in the window",
	Weak = "Too weak for the limits on the page",
	Guessed = "Guessed casts are switched off",
	Busy = "Your cast or channel is protected by the settings",
	NotReady = "No dodge is ready",
	NoFit = "The ready dodges do not stop it, or it was too late",
	Waiting = "Was waiting for the right moment",
	Other = "Left to another script that answered it",
	Answered = "Answered, and it landed all the same"
}

const TAG = "[dodger]"
const verdicts = new Map<Threat, EVerdict>()
/** What each ready dodge lacked, for whoever reads the report. */
const details = new Map<Threat, string>()
/** Told already: a spell that hurts again and again is missed once. */
const told = new WeakSet<Threat>()

/** Notes the last word on `threat`; told only if it lands. */
export function Note(threat: Threat, verdict: EVerdict, detail = ""): void {
	verdicts.set(threat, verdict)
	// The last word that says something stays: "too late" at the end tells more than nothing.
	if (detail !== "") {
		details.set(threat, detail)
	}
}

/** Notes `verdict` unless something was noted on `threat` already. */
export function NoteFirst(threat: Threat, verdict: EVerdict): void {
	if (!verdicts.has(threat)) {
		verdicts.set(threat, verdict)
	}
}

/** A field the page does not walk out of, or a spell the window has switched off. */
function quiet(threat: Threat): boolean {
	if (!IsThreatOn(threat.Ability.Name)) {
		return true
	}
	const hero = LocalPlayer?.Hero
	const standing =
		threat.Stands &&
		threat.Kind !== EThreatKind.LinearProjectile &&
		(hero === undefined || !threat.BoundTo(hero))
	return standing && !Settings.Fields.value
}

function tell(threat: Threat): void {
	if (
		!State.value ||
		RivalName() !== "" ||
		told.has(threat) ||
		threat.Lingers ||
		quiet(threat)
	) {
		return
	}
	told.add(threat)
	const name = threat.Ability.Name
	const verdict = verdicts.get(threat) ?? EVerdict.Unseen
	const detail = details.get(threat) ?? ""
	console.log(
		TAG,
		`missed ${name} (${EThreatKind[threat.Kind]}): ${verdict}${detail === "" ? "" : `: ${detail}`}`
	)
	// What the player switched off himself is no news to him.
	if (!Settings.NotifyMissed.value || verdict === EVerdict.Off) {
		return
	}
	MenuSDK.Notifications.Show({
		title: Menu.Localization.Localize("Missed"),
		message:
			Menu.Localization.Localize(verdict) + (detail === "" ? "" : `. ${detail}`),
		titleIcon: name.startsWith("item_")
			? ImageData.GetItemTexture(name)
			: ImageData.GetSpellTexture(name),
		duration: 7
	})
}

function isRival(threat: Threat, hero: Hero): boolean {
	return threat.Caster instanceof Hero && threat.Caster.IsEnemy(hero)
}

/** A hero this player is controlling, a Meepo or a Tempest Double included. */
function isOurs(unit: Unit): unit is Hero {
	const main = LocalPlayer?.Hero
	return (
		main !== undefined &&
		unit instanceof Hero &&
		unit.IsControllable &&
		!unit.IsIllusion &&
		unit.PlayerOwnerID === main.PlayerOwnerID
	)
}

EventsSDK.on("ThreatLanded", (threat, unit) => {
	if (isOurs(unit) && isRival(threat, unit)) {
		tell(threat)
	}
})
EventsSDK.on("ThreatRemoved", threat => {
	// A disable with no damage lands without a word: the hero's own state tells of it.
	const hero = LocalPlayer?.Hero
	if (
		hero !== undefined &&
		isOurs(hero) &&
		verdicts.has(threat) &&
		isRival(threat, hero) &&
		(hero.IsStunned || hero.IsHexed)
	) {
		tell(threat)
	}
	verdicts.delete(threat)
	details.delete(threat)
})
EventsSDK.on("GameEnded", () => {
	verdicts.clear()
	details.clear()
})
