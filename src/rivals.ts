// Hero scripts with a dodge of their own: two dodgers on one hero spend two dodges on one spell.
import { Heroes, Page, Settings } from "./menu"

const TAG = "[dodger]"
const PERIOD_MS = 1000
/** How deep the rows of a hero's page are looked through: a tab, a card, its settings. */
const DEPTH = 4
const DODGE = /dodge/i
/** Only tells of a dodge, does none. */
const TELLS = /\b(show|draw|sound|notify|chat|log)\b/i
/**
 * Has a dodge of its own and still needs this one. Arc Warden Pro's combo dodge
 * matched the word "dodge" and made this script skip every spell on that hero.
 */
const KEEPS = new Set(["Arc Warden Pro"])

let rival = ""
let reported: Nullable<string>

function isNode(handle: MenuSDK.AnyHandle): handle is MenuSDK.Node {
	return handle.entry.kind === "node"
}

function dodges(node: MenuSDK.Node, depth: number): boolean {
	return node.entries.some(row => {
		if (isNode(row)) {
			return depth > 0 && dodges(row, depth - 1)
		}
		return (
			row.entry.kind === "toggle" &&
			DODGE.test(row.InternalName) &&
			!TELLS.test(row.InternalName) &&
			(row as MenuSDK.Toggle).value &&
			// Off with its page or its card, it does nothing.
			!MenuSDK.IsEntryInert(row.entry)
		)
	})
}

/** The page of a script that plays `hero` and dodges for him now. */
function find(hero: Hero): Nullable<MenuSDK.Node> {
	return Heroes.entries.find(
		(page): page is MenuSDK.Node =>
			isNode(page) &&
			page.entry !== Page.entry &&
			!KEEPS.has(page.InternalName) &&
			(page.IconPath.includes(hero.Name) || page.InternalName === hero.Name) &&
			dodges(page, DEPTH)
	)
}

function update(): void {
	if (!MenuSDK.ConfigSettled()) {
		return
	}
	const hero = LocalPlayer?.Hero
	const page = hero !== undefined && Settings.Yield.value ? find(hero) : undefined
	rival = page?.InternalName ?? ""
	// Set only when it says something new: each set draws the menu over.
	if (rival === reported) {
		return
	}
	reported = rival
	Settings.Rival.Status =
		rival === ""
			? { text: "Not found", tone: "good" }
			: { text: "Dodges instead of this one", tone: "bad", detail: rival }
	if (rival !== "") {
		console.log(TAG, `gives way to ${rival}: it has a dodge of its own`)
	}
}

/** The name of the script that dodges for the hero in this one's place; "" for none. */
export function RivalName(): string {
	return rival
}

Settings.Yield.OnValue(update)
setInterval(update, PERIOD_MS)
