// How much later than the SDK reckons an order really acts: the humanizer, a busy server, a bad line.
// Learnt from the casts themselves, so the next dodge sets out that much sooner.
const LEARN = 0.35
const MOST = 0.25

let extra = 0

/** Seconds an order acts later than `Unit.ResponseTime` tells, by the last dodges. */
export function ExtraLag(): number {
	return extra
}

/** A cast ordered at the game time `orderedAt` was just seen to begin. */
export function LearnLag(orderedAt: number): void {
	// The tick it is seen on is up to a tick after the one it began on.
	const late =
		GameState.RawGameTime - orderedAt - GameState.AnswerLag - GameState.TickInterval
	extra += (Math.min(Math.max(late, 0), MOST) - extra) * LEARN
}

EventsSDK.on("GameEnded", () => {
	extra = 0
})
