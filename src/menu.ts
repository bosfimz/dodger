// What you typed in the launcher. The name and the description stay on one line however long they are:
// prettier-ignore keeps the formatter from moving them.
const TAB = "Heroes"
// The config keeps the page under this name, and the translations show it as "Dodger": the built-in
// page has that name already, and two pages of one name are one page.
// prettier-ignore
const NAME = "Dodger Pro"
// prettier-ignore
const TOOLTIP = "Замена обычному доджеру"

/** The tab where the built-in dodger stands. */
export const Heroes = Menu.AddEntry(TAB)

/** The script's page in the menu, in the built-in dodger's place. */
export const Page = Heroes.AddNode(NAME, Menu.Icons.IconDodger, TOOLTIP)
// A row of its own in the tab's column, under General, as Kill steal has.
Page.BesideGeneral = true
Page.SortNodes = false

/** The master switch on the page's header. Every feature returns early while it is off. */
export const State = Page.AddToggle("State", true)
Page.HeaderControl = State
Page.Gate = State

function card(name: string, icon: string, tooltip?: string): Menu.Node {
	const node = Page.AddNode(name, icon, tooltip)
	node.SortNodes = false
	return node
}

// Created first so the page lists them above General.
const saves = card(
	"Saves",
	Menu.Icons.Heart,
	"Lotus, Linken's and spell reflect on the allies you pick"
)
const channels = card(
	"Cancel enemy channels",
	ImageData.GetSpellTexture("crystal_maiden_freezing_field"),
	"Stops Black Hole, Freezing Field, a TP, Solar Guardian and the other big channels with a stun, root, silence, hex or cyclone as soon as that cast reaches the caster"
)
const disable = card(
	"Disabler",
	ImageData.GetItemTexture("item_sheepstick"),
	"Casts one stun, hex, silence, cyclone or root when an enemy hero starts a spell near you"
)
const general = card("General", Menu.Icons.Settings)
const limits = card("What counts as danger", Menu.Icons.CircleAlert)
const interrupts = card("What a dodge may interrupt", Menu.Icons.Ban)
const ahead = card("Instant spells and items", Menu.Icons.Zap)
const specific = card("Black King Bar and blinks", Menu.Icons.ShieldCheck)
const armlet = card("Armlet abuse", ImageData.GetItemTexture("item_armlet"))
const timing = card("Timing", Menu.Icons.Timer)

/** Everything the player sets on the page; the tiles of the dodger's window are in `store.ts`. */
export const Settings = {
	OpenSaves: saves.AddButton("Open saves"),
	SavesKey: saves.AddKeybind(
		"Saves key",
		"",
		"Opens and closes the saves window",
		0,
		false,
		true
	),
	CancelChannels: channels.AddToggle(
		"Cancel enemy channels",
		true,
		"Stops Black Hole, Freezing Field, a TP, Solar Guardian and the other big channels with a stun, root, silence, hex or cyclone as soon as that cast reaches the caster"
	),
	CancelNote: channels.AddShortDescription(
		"Black Hole, Freezing Field, a TP, Solar Guardian and the other big channels"
	),
	Disabler: disable.AddToggle(
		"Disabler",
		true,
		"Casts one stun, hex, silence, cyclone or root when an enemy hero starts a spell near you"
	),
	JumpIn: disable.AddToggle(
		"Answer a blink onto you",
		true,
		"When an enemy hero lands on you from far away, blinks away or casts a stun, hex, silence or root"
	),
	Presets: general.AddPresetSelector(
		"Preset",
		"Default",
		"Saves the window: which dodges are on, their order, and which spells you dodge"
	),
	MakeCode: general.AddButton(
		"Make share code",
		"Puts a code for the selected preset into the field below"
	),
	ShareCode: general.AddTextInput("Share code", "Appears here"),
	PasteCode: general.AddTextInput("Paste a code", "A code from a friend"),
	AddFromCode: general.AddButton(
		"Add preset from code",
		"Adds a preset from the code above and selects it"
	),
	ShareNote: general.AddShortDescription("Preset code"),
	WindowKey: general.AddKeybind(
		"Window key",
		"",
		"Opens and closes the dodger window: what to dodge and with what",
		0,
		false,
		true
	),
	WindowButton: general.AddButton("Open or close the window"),
	StateKey: general.AddKeybind("On/off key", "", "Turns the whole dodger on and off"),
	Notify: general.AddToggle(
		"Show what was dodged",
		true,
		"A card on the screen: what was coming and what answered it"
	),
	NotifyMissed: general.AddToggle(
		"Show what was missed",
		true,
		"A card with the spell that landed on you and the reason it was not dodged"
	),
	Sound: general.AddToggle("Dodge sound", false),
	Replace: general.AddToggle(
		"Replace the built-in dodger",
		true,
		"Hides the built-in Dodger page and switches it off. Off: gives it back"
	),
	BuiltIn: general.AddShortDescription("Built-in dodger"),
	Yield: general.AddToggle(
		"Give way to hero scripts that dodge",
		true,
		"When the script of the hero you play has a dodge of its own switched on, this dodger stands aside"
	),
	Rival: general.AddShortDescription("Hero script with a dodge"),

	MinDamage: limits.AddSlider(
		"Damage, % of current health",
		0,
		0,
		100,
		0,
		"A spell that disables nobody is dodged when it takes at least this much. 0: dodge every one"
	),
	Lethal: limits.AddToggle(
		"Always dodge lethal damage",
		true,
		"Against a killing blow any dodge that saves your life will do"
	),
	WeakDisables: limits.AddToggle(
		"Silences, roots and disarms",
		true,
		"Off: only stuns, hexes and other full disables count"
	),
	MinDisable: limits.AddSlider(
		"Ignore disables shorter than, sec",
		0.3,
		0,
		2,
		1,
		"Such a spell is still dodged for its damage"
	),
	Fields: limits.AddToggle(
		"Walk out of fields on the ground",
		true,
		"Macropyre, Shrapnel and the like under your feet"
	),
	Guessed: limits.AddToggle(
		"Dodge guessed casts",
		true,
		"The game hides where some spells are aimed. Off: wait until it is certain"
	),

	BreakInvisibility: interrupts.AddToggle(
		"Interrupt invisibility",
		false,
		"Walking out of a spell is allowed either way",
		0,
		ImageData.GetItemTexture("item_invis_sword")
	),
	BreakTeleport: interrupts.AddToggle(
		"Interrupt teleport",
		false,
		"",
		0,
		ImageData.GetItemTexture("item_tpscroll")
	),
	BreakChannel: interrupts.AddToggle(
		"Interrupt other channels",
		false,
		"",
		0,
		ImageData.GetSpellTexture("crystal_maiden_freezing_field")
	),
	BreakCast: interrupts.AddToggle(
		"Interrupt my casts",
		true,
		"",
		0,
		ImageData.GetSpellTexture("lina_light_strike_array")
	),

	GuardAhead: ahead.AddDropdown(
		"Guard in advance",
		["Never", "When an enemy jumps on me", "Whenever an enemy is in range"],
		1,
		"Scythe of Vyse, Echo Slam and the like land at once: the dodge has to come before them"
	),

	BkbEnemies: specific.AddSlider(
		"Black King Bar: enemies nearby",
		0,
		0,
		5,
		0,
		"Uses it only with at least this many enemy heroes in sight within 1200. 0: always"
	),
	BkbDamage: specific.AddToggle(
		"Black King Bar against damage",
		false,
		"Off: only against disables and killing blows"
	),
	BlinkTo: specific.AddDropdown(
		"Blink to",
		["Nearest safe spot", "As far as possible", "Toward the fountain"],
		2
	),

	Armlet: armlet.AddToggle(
		"Use Armlet abuse",
		true,
		"Toggles the Armlet off and on while health is at or below Minimum health. Leaves it on during a dodge"
	),
	ArmletHealth: armlet.AddSlider(
		"Minimum health",
		400,
		50,
		2000,
		0,
		"The Armlet toggles while health is at or below this"
	),

	When: timing.AddDropdown(
		"When to dodge",
		["As early as possible", "At the last moment"],
		0,
		"Early is safer. Late wastes less on casts the enemy takes back"
	),
	Margin: timing.AddSlider(
		"Time to spare, ms",
		280,
		40,
		450,
		0,
		"How much before the landing the dodges that take you out of play go up: Manta, Eul, Phase Shift"
	),
	Hold: timing.AddSlider(
		"Hold after a dodge, ms",
		50,
		0,
		500,
		0,
		"How long Phase Shift and the like stay up once the spell has passed"
	),
	Resume: timing.AddToggle(
		"Return to my last order",
		true,
		"Repeats the order of yours that the dodge held back"
	),
	ResetButton: timing.AddButton(
		"Reset the window",
		"Forgets the order of the dodges and every icon switched by hand"
	)
}

/** Keeps the window's place on the screen and its size. */
export const WindowPlace = new MenuSDK.OverlayMenu(general, 60, 160)
/** The saves window, beside the dodger window so the two do not open on top of each other. */
export const SavesPlace = new MenuSDK.OverlayMenu(saves, 400, 160)

channels.HeaderControl = Settings.CancelChannels
disable.HeaderControl = Settings.Disabler

Settings.StateKey.OnPressed(() => (State.value = !State.value))
