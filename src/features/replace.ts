// Stands in for the built-in dodger: its page is hidden and switched off while this one replaces it.
import { Heroes, Page, Settings } from "../menu"

const TAG = "[dodger]"
const PERIOD_MS = 1000
const NAMED = /^(auto ?)?dodger?$/i
const SWITCH = /^(state|enabled?\b.*)$/i

/** Whether the built-in dodger was on before it was replaced, to give it back as it was. */
const wasOn = MenuSDK.ConfigData<boolean>("dodger-replaced-was-on")
let reported = ""

function isNode(handle: MenuSDK.AnyHandle): handle is MenuSDK.Node {
	return handle.entry.kind === "node"
}

function isToggle(handle: Nullable<MenuSDK.AnyHandle>): handle is MenuSDK.Toggle {
	return handle?.entry.kind === "toggle"
}

function isDodger(node: MenuSDK.Node): boolean {
	return (
		node.entry !== Page.entry &&
		(NAMED.test(node.InternalName) || node.IconPath === Menu.Icons.IconDodger)
	)
}

/** The built-in dodger's page: in the tab itself or in its General page, never in a hero's own. */
function find(): Nullable<MenuSDK.Node> {
	const pages = Heroes.entries.filter(isNode)
	return (
		pages.find(isDodger) ??
		pages
			.filter(page => /^general$/i.test(page.InternalName))
			.flatMap(page => page.entries.filter(isNode))
			.find(isDodger)
	)
}

/** What switches the page: its gate or header, else the switch named so on it or on a card of it. */
function switchOf(page: MenuSDK.Node): Nullable<MenuSDK.Toggle> {
	if (page.Gate !== undefined) {
		return page.Gate
	}
	if (isToggle(page.HeaderControl)) {
		return page.HeaderControl
	}
	const rows = page.entries
	return [...rows, ...rows.filter(isNode).flatMap(card => card.entries)]
		.filter(isToggle)
		.find(row => SWITCH.test(row.InternalName))
}

function report(state: string, good: boolean): void {
	// Set only when it says something new: each set draws the menu over.
	if (state === reported) {
		return
	}
	reported = state
	Settings.BuiltIn.Status = {
		text: state,
		tone: good ? "good" : "bad"
	}
	console.log(TAG, "built-in dodger:", state)
}

function update(): void {
	// Before the saved settings are in, the switches still read as their defaults.
	if (!MenuSDK.ConfigSettled()) {
		return
	}
	const page = find()
	if (page === undefined) {
		report("Not found", false)
		return
	}
	const toggle = switchOf(page)
	if (!Settings.Replace.value) {
		if (page.IsHidden) {
			page.IsHidden = false
		}
		if (wasOn.Value === true && toggle !== undefined) {
			toggle.value = true
			wasOn.Set(undefined)
		}
		report("Left as is", true)
		return
	}
	if (toggle === undefined) {
		// Hidden and still running it would dodge beside this one, with no way to see why.
		report("Could not be switched off", false)
		return
	}
	if (toggle.value) {
		wasOn.Set(true)
		toggle.value = false
	}
	if (!page.IsHidden) {
		page.IsHidden = true
	}
	report("Replaced", true)
}

// The built-in scripts may load after this one, and a config switched to brings their settings anew.
setInterval(update, PERIOD_MS)
