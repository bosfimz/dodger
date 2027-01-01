// When each spell really lands against when it was reckoned to: a split second matters to a guard as
// short as Manta's. Learnt from the spells that hit the hero.

/** Seconds from the landing it was reckoned to, known beforehand: Huskar strikes short of the hull. */
const KNOWN: readonly (readonly [string, number])[] = [["huskar_life_break", -0.025]]
/** The reckoning is taken this long before the landing, seconds: when a dodge is decided on. */
const FROM = 0.25
const TILL = 0.08
/** Farther off than this it was another blow of the spell. */
const LIKELY = 0.2
const MOST = 0.12
const LEARN = 0.6

const errors = new Map(KNOWN)
const reckoned = new Map<Threat, number>()

/** Seconds `name` lands later than reckoned; below 0 for sooner. */
export function LandingError(name: string): number {
	return errors.get(name) ?? 0
}

/** Remembers when `threat` is reckoned to strike `hero`, to compare with when it does. */
export function NoteLanding(threat: Threat, hero: Unit, horizon: number): void {
	if (reckoned.has(threat)) {
		return
	}
	const lands = threat.ImpactTime(hero, horizon)
	const left = lands - GameState.RawGameTime
	if (left >= TILL && left <= FROM) {
		reckoned.set(threat, lands)
	}
}

EventsSDK.on("ThreatLanded", (threat, unit) => {
	const lands = reckoned.get(threat)
	if (lands === undefined || unit !== LocalPlayer?.Hero) {
		return
	}
	reckoned.delete(threat)
	const name = threat.Ability.Name
	const error = GameState.RawGameTime - lands
	if (Math.abs(error) <= LIKELY) {
		const known = LandingError(name)
		const next = known + (error - known) * LEARN
		errors.set(name, Math.min(Math.max(next, -MOST), MOST))
	}
})
EventsSDK.on("ThreatRemoved", threat => reckoned.delete(threat))
EventsSDK.on("GameEnded", () => reckoned.clear())
