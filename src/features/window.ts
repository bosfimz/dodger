import { EnemyThreats, FlyingItems, InstantItems, OtherThreats } from "../catalogue"
import { DodgesOf, IsDodgeOn, WALK } from "../dodges"
import { Settings, State, WindowPlace } from "../menu"
import { RivalName } from "../rivals"
import {
	HasOwnRules,
	IsAllowed,
	IsAllySaved,
	IsThreatOn,
	ResetChoices,
	SetAllowed,
	SetAlly,
	SetDodge,
	SetOrder,
	SetThreats,
	StoreVersion
} from "../store"

const enum ETile {
	Dodge,
	Threat,
	Hero,
	Ally
}

/** A tile of the window; its place is in dp from the window's corner. */
interface ITile {
	readonly Kind: ETile
	readonly Name: string
	/** The threats a hero's portrait switches together. */
	readonly Names: readonly string[]
	readonly Picture: string
	readonly X: number
	readonly Y: number
	readonly W: number
	readonly H: number
}

interface ILabel {
	readonly Text: string
	readonly Y: number
	readonly Heading: boolean
}

/** A plate behind one group of icons. */
interface IBand {
	readonly Y: number
	readonly H: number
}

const WIDTH = 324
const PAD = 12
const HEADER = 36
const GAP = 6
const LABEL = 24
const FOOTER = 28
const SPELL = 34
const ITEM = 46
const PORTRAIT = 48
const CORNER = 5
const CLOSE = 22
const DRAG_START = 5
const REBUILD_MS = 500
/** The walk's picture, a white glyph on a plate, and the space it keeps to the tile's edge. */
const CURSOR = `${__OCT_PACKAGE_ROOT__}/scripts_files/images/cursor.svg`
const CURSOR_INSET = 6

const panel = new MenuSDK.OverlayPanel(
	WindowPlace,
	"dodger:window",
	MenuSDK.EPanelLife.MenuBound
)
panel.Dockable = false
panel.SetupHint = false

const toggle = new MenuSDK.CHudSwitch()
const cancelSwitch = new MenuSDK.CHudSwitch()
const at = new Vector2()
const size = new Vector2()
const corner = new Vector2()
const grabbedAt = new Vector2()
const dimmed = new Color(95, 95, 95)

let opened = false
/** Whether the last frame had the window on the screen: only then it takes clicks. */
let drawn = false
let scale = 1
let tiles: ITile[] = []
let labels: ILabel[] = []
let bands: IBand[] = []
let height = HEADER
/** Top of the cancel-casts row, in dp from the window corner. */
let cancelY = HEADER + 4
let dodgesEnd = 0
let builtAt = -Infinity
let builtVersion = -1
/** The threat whose own dodges are being picked. */
let picked: Nullable<string>
let grabbed: Nullable<ITile>
let dragging = false

function t(text: string): string {
	return Menu.Localization.Localize(text)
}

function pictureOf(name: string): string {
	if (name === WALK) {
		return CURSOR
	}
	return name.startsWith("item_")
		? ImageData.GetItemTexture(name)
		: ImageData.GetSpellTexture(name)
}

function widthOf(name: string): number {
	return name.startsWith("item_") ? ITEM : SPELL
}

/** Lays `names` out in centred rows from `y`; the height they take. */
function rows(kind: ETile, names: readonly string[], y: number): number {
	const room = WIDTH - PAD * 2
	let line: string[] = []
	let used = 0
	let top = y
	function flush(): void {
		let x = (WIDTH - used + GAP) / 2
		for (const name of line) {
			place(kind, name, x, top)
			x += widthOf(name) + GAP
		}
		if (line.length !== 0) {
			top += SPELL + GAP
		}
		line = []
		used = 0
	}
	for (const name of names) {
		const width = widthOf(name) + GAP
		if (used + width - GAP > room) {
			flush()
		}
		line.push(name)
		used += width
	}
	flush()
	return top - y
}

function place(kind: ETile, name: string, x: number, y: number): void {
	tiles.push({
		Kind: kind,
		Name: name,
		Names: [name],
		Picture: pictureOf(name),
		X: x,
		Y: y,
		W: widthOf(name),
		H: SPELL
	})
}

/** A hero's portrait with the abilities beside it; the height of the row. */
function heroRow(hero: string, names: readonly string[], y: number): number {
	tiles.push({
		Kind: ETile.Hero,
		Name: hero,
		Names: names,
		Picture: ImageData.GetHeroTexture(hero, true),
		X: PAD,
		Y: y,
		W: PORTRAIT,
		H: PORTRAIT
	})
	const left = PAD + PORTRAIT + GAP * 2
	let x = left
	let top = y
	for (const name of names) {
		if (x + SPELL > WIDTH - PAD) {
			x = left
			top += SPELL + GAP
		}
		place(ETile.Threat, name, x, top)
		x += SPELL + GAP
	}
	return Math.max(PORTRAIT, top - y + SPELL) + GAP
}

function alliedHeroes(hero: Nullable<Hero>): string[] {
	if (hero === undefined) {
		return []
	}
	const names: string[] = []
	const seen = new Set<string>()
	const heroes = EntityManager.GetEntitiesByClass(Hero)
	for (let i = 0, end = heroes.length; i < end; i++) {
		const ally = heroes[i]
		if (
			ally === hero ||
			!ally.IsAlive ||
			ally.IsIllusion ||
			ally.IsClone ||
			ally.IsEnemy(hero) ||
			seen.has(ally.Name)
		) {
			continue
		}
		seen.add(ally.Name)
		names.push(ally.Name)
	}
	return names
}

function allyRow(names: readonly string[], y: number): number {
	let x = PAD
	let top = y
	for (let i = 0; i < names.length; i++) {
		if (x + PORTRAIT > WIDTH - PAD) {
			x = PAD
			top += PORTRAIT + GAP
		}
		tiles.push({
			Kind: ETile.Ally,
			Name: names[i],
			Names: [names[i]],
			Picture: ImageData.GetHeroTexture(names[i], true),
			X: x,
			Y: top,
			W: PORTRAIT,
			H: PORTRAIT
		})
		x += PORTRAIT + GAP
	}
	return top - y + PORTRAIT + GAP
}

function label(text: string, y: number, heading: boolean): number {
	labels.push({ Text: text, Y: y, Heading: heading })
	return LABEL
}

/** Remembers the plate behind the group that started at `from` and ends at `to`. */
function band(from: number, to: number): void {
	if (to > from + 4) {
		bands.push({ Y: from, H: to - from })
	}
}

function build(): void {
	tiles = []
	labels = []
	bands = []
	const hero = LocalPlayer?.Hero
	let y = HEADER + 4
	cancelY = y
	y += LABEL + 4
	const rival = RivalName()
	if (rival !== "") {
		y += label(`${t("Dodges instead of this one")}: ${rival}`, y, false)
	}
	const dodgesFrom = y
	y += label(picked === undefined ? "My dodges" : "Dodges for this spell only", y, true)
	if (hero === undefined) {
		y += label("Your dodges show up in a match", y, false)
	} else {
		const names = DodgesOf(hero).map(dodge => dodge.Name)
		y += rows(ETile.Dodge, names, y)
	}
	dodgesEnd = y + 2
	band(dodgesFrom, dodgesEnd)
	y = dodgesEnd + 8
	const allies = alliedHeroes(hero)
	const alliesFrom = y
	y += label("Allies to save", y, true)
	y +=
		allies.length === 0
			? label("No allies in this match yet", y, false)
			: allyRow(allies, y)
	band(alliesFrom, y)
	y += 8
	const enemies = hero === undefined ? [] : EnemyThreats(hero)
	const enemiesFrom = y
	y += label("Enemy abilities", y, true)
	if (enemies.length === 0) {
		y += label("No enemy heroes seen yet", y, false)
	}
	for (const enemy of enemies) {
		y += heroRow(enemy.Hero, enemy.Names, y)
	}
	band(enemiesFrom, y)
	const instant = InstantItems()
	if (instant.length !== 0) {
		const from = y
		y += label("Instant items: guard in advance", y, true)
		y += rows(ETile.Threat, instant, y)
		band(from, y)
	}
	const flying = FlyingItems()
	if (flying.length !== 0) {
		const from = y
		y += label("Flying items: dodge on the way", y, true)
		y += rows(ETile.Threat, flying, y)
		band(from, y)
	}
	const others = OtherThreats()
	if (others.length !== 0) {
		const from = y
		y += label("Other abilities", y, true)
		y += rows(ETile.Threat, others, y)
		band(from, y)
	}
	height = y + FOOTER
	builtAt = hrtime()
	builtVersion = StoreVersion
}

function isOn(tile: ITile): boolean {
	switch (tile.Kind) {
		case ETile.Dodge:
			return picked === undefined
				? IsDodgeOn(tile.Name)
				: IsDodgeOn(tile.Name) && IsAllowed(picked, tile.Name)
		case ETile.Hero:
			return tile.Names.some(IsThreatOn)
		case ETile.Ally:
			return IsAllySaved(tile.Name)
		default:
			return IsThreatOn(tile.Name)
	}
}

/** Whether the cursor is over the box given in dp from the window's corner. */
function hovers(x: number, y: number, w: number, h: number): boolean {
	const cursor = InputManager.CursorOnScreen
	const left = (cursor.x - corner.x) / scale
	const top = (cursor.y - corner.y) / scale
	return left >= x && left < x + w && top >= y && top < y + h
}

function tileUnderCursor(): Nullable<ITile> {
	return tiles.find(tile => hovers(tile.X, tile.Y, tile.W, tile.H))
}

function drawTile(tile: ITile, x: number, y: number, hovered: boolean): void {
	const card = MenuSDK.HudCard
	const colors = MenuSDK.HudColors
	const on = isOn(tile)
	const w = tile.W * scale
	const h = tile.H * scale
	const radius = CORNER * scale
	const inset = tile.Name === WALK ? CURSOR_INSET * scale : 0
	if (inset !== 0) {
		card.Plate(x, y, w, h, radius, colors.sub, MenuSDK.hudAlpha(on ? 60 : 30))
	}
	at.SetVector(x + inset, y + inset)
	size.SetVector(w - inset * 2, h - inset * 2)
	card.Image(
		tile.Picture,
		at,
		size,
		on ? Color.White : dimmed,
		MenuSDK.hudAlpha(on ? 255 : hovered ? 170 : 110),
		radius,
		0,
		"cover"
	)
	const chosen = tile.Kind === ETile.Threat && tile.Name === picked
	if (chosen || hovered || on) {
		const edge = chosen || hovered ? 255 : 110
		card.Chip(
			x,
			y,
			w,
			h,
			CORNER,
			chosen || on ? colors.accent : colors.sub,
			0,
			MenuSDK.hudAlpha(edge)
		)
	}
	// A dot on the spells that have a list of dodges of their own.
	if (tile.Kind === ETile.Threat && HasOwnRules(tile.Name)) {
		card.Disc(
			x + w - 5 * scale,
			y + 5 * scale,
			3 * scale,
			colors.accent,
			MenuSDK.hudAlpha()
		)
	}
}

/** A name a person can read. Game tokens first, then the words of the internal name. */
function titleOf(name: string): string {
	if (name === WALK) {
		return t("Walk")
	}
	if (name.startsWith("npc_dota_hero_")) {
		const hero = Menu.Localization.Localize(name)
		return hero === name ? readable(name) : hero
	}
	const token = `DOTA_Tooltip_ability_${name}`
	const hashed = Menu.Localization.Localize(`#${token}`)
	if (hashed !== `#${token}` && hashed !== token) {
		return hashed
	}
	const plain = Menu.Localization.Localize(token)
	return plain === token ? readable(name) : plain
}

function readable(name: string): string {
	const words = name
		.replace(/^npc_dota_hero_/, "")
		.replace(/^item_/, "")
		.split("_")
	let text = ""
	for (let i = 0; i < words.length; i++) {
		const word = words[i]
		if (word === "") {
			continue
		}
		text += (text === "" ? "" : " ") + word.charAt(0).toUpperCase() + word.slice(1)
	}
	return text
}

function overCancel(): boolean {
	return hovers(0, cancelY, WIDTH, LABEL)
}

function hint(tile: Nullable<ITile>): string {
	if (tile === undefined && overCancel()) {
		return "Cancel enemy channels"
	}
	let action = "Point at an icon to see what it does"
	if (tile?.Kind === ETile.Ally) {
		action = "Click: save this ally or leave them"
	} else if (picked !== undefined) {
		action = "Click: allow or forbid. Right click: back"
	} else {
		switch (tile?.Kind) {
			case ETile.Dodge:
				action = "Click: on or off. Drag: what to use first"
				break
			case ETile.Hero:
				action = "Click: all abilities of this hero"
				break
			case ETile.Threat:
				action = "Click: on or off. Right click: pick its dodges"
				break
		}
	}
	return tile === undefined ? action : `${titleOf(tile.Name)}. ${action}`
}

function drawHeader(): void {
	const colors = MenuSDK.HudColors
	const middle = corner.y + (HEADER / 2) * scale
	at.SetVector(corner.x + PAD * scale, middle - 8 * scale)
	size.SetVector(16 * scale, 16 * scale)
	MenuSDK.HudCard.Image(
		Menu.Icons.IconDodger,
		at,
		size,
		colors.accent,
		MenuSDK.hudAlpha()
	)
	MenuSDK.HudText.Left(
		corner.x + (PAD + 24) * scale,
		middle,
		t("Dodger"),
		14,
		colors.title,
		MenuSDK.HudBold
	)
	const face = MenuSDK.CHudSwitch.FaceWidth
	toggle.On = State.value
	toggle.Lit = hovers(switchLeft(), 0, face, HEADER)
	toggle.Draw(
		{
			x: corner.x + switchLeft() * scale,
			y: middle - (MenuSDK.CHudSwitch.Height / 2) * scale,
			w: face * scale,
			h: MenuSDK.CHudSwitch.Height * scale
		},
		hrtime()
	)
	const lit = hovers(WIDTH - PAD - CLOSE, 0, CLOSE, HEADER)
	at.SetVector(corner.x + (WIDTH - PAD - 14) * scale, middle - 7 * scale)
	size.SetVector(14 * scale, 14 * scale)
	MenuSDK.HudCard.Image(
		Menu.Icons.X,
		at,
		size,
		lit ? colors.title : colors.sub,
		MenuSDK.hudAlpha()
	)
	MenuSDK.HudCard.Separator(corner.x, corner.y + HEADER * scale, WIDTH * scale)
	const rowMiddle = corner.y + (cancelY + LABEL / 2) * scale
	MenuSDK.HudText.Left(
		corner.x + PAD * scale,
		rowMiddle,
		t("Cancel enemy channels"),
		12,
		colors.title,
		MenuSDK.HudRegular
	)
	cancelSwitch.On = Settings.CancelChannels.value
	cancelSwitch.Lit = overCancel()
	cancelSwitch.Draw(
		{
			x: corner.x + (WIDTH - PAD - face) * scale,
			y: rowMiddle - (MenuSDK.CHudSwitch.Height / 2) * scale,
			w: face * scale,
			h: MenuSDK.CHudSwitch.Height * scale
		},
		hrtime()
	)
}

function switchLeft(): number {
	return WIDTH - PAD - CLOSE - 8 - MenuSDK.CHudSwitch.FaceWidth
}

function drawContent(origin: Vector2): void {
	corner.SetVector(origin.x, origin.y)
	drawn = true
	const card = MenuSDK.HudCard
	const colors = MenuSDK.HudColors
	card.Frame(
		new Rectangle(
			new Vector2(origin.x, origin.y),
			new Vector2(origin.x + WIDTH * scale, origin.y + height * scale)
		)
	)
	drawHeader()
	for (let i = 0, end = bands.length; i < end; i++) {
		const group = bands[i]
		const mine = i === 0
		card.Chip(
			corner.x + 6 * scale,
			corner.y + group.Y * scale,
			(WIDTH - 12) * scale,
			group.H * scale,
			8,
			mine ? colors.accent : colors.sub,
			MenuSDK.hudAlpha(mine ? (picked === undefined ? 14 : 34) : 8),
			MenuSDK.hudAlpha(mine ? (picked === undefined ? 90 : 150) : 55)
		)
	}
	for (const line of labels) {
		MenuSDK.HudText.Center(
			corner.x,
			corner.y + (line.Y + LABEL / 2) * scale,
			WIDTH * scale,
			t(line.Text),
			line.Heading ? 12 : 11,
			line.Heading ? colors.body : colors.sub,
			line.Heading ? MenuSDK.HudBold : MenuSDK.HudRegular
		)
	}
	const hovered = panel.HandlesInput() ? tileUnderCursor() : undefined
	for (const tile of tiles) {
		if (!(dragging && tile === grabbed)) {
			drawTile(
				tile,
				corner.x + tile.X * scale,
				corner.y + tile.Y * scale,
				tile === hovered
			)
		}
	}
	MenuSDK.HudText.Center(
		corner.x,
		corner.y + (height - FOOTER / 2 - 2) * scale,
		WIDTH * scale,
		t(hint(hovered)),
		10.5,
		colors.sub
	)
	if (dragging && grabbed !== undefined) {
		const cursor = InputManager.CursorOnScreen
		const x = cursor.x - (grabbed.W / 2) * scale
		const y = cursor.y - (grabbed.H / 2) * scale
		const w = grabbed.W * scale
		card.LiftShadow({ x, y, w, h: grabbed.H * scale }, CORNER * scale, 1)
		drawTile(grabbed, x, y, true)
	}
}

function show(on: boolean): void {
	opened = on
	picked = undefined
	release()
	if (on) {
		builtAt = -Infinity
		panel.Focus()
	} else {
		drawn = false
		panel.Reset()
	}
}

function release(): void {
	grabbed = undefined
	dragging = false
}

function clickTile(tile: ITile): void {
	switch (tile.Kind) {
		case ETile.Dodge:
			if (picked === undefined) {
				SetDodge(tile.Name, !IsDodgeOn(tile.Name))
			} else {
				SetAllowed(picked, tile.Name, !IsAllowed(picked, tile.Name))
			}
			break
		case ETile.Hero:
		case ETile.Threat:
			SetThreats(tile.Names, !isOn(tile))
			break
		case ETile.Ally:
			SetAlly(tile.Name, !IsAllySaved(tile.Name))
			break
	}
}

/** Puts the dragged dodge in the place of the one it was dropped on. */
function drop(tile: ITile): void {
	const target = tileUnderCursor()
	if (
		target === undefined ||
		target.Kind !== ETile.Dodge ||
		target.Name === tile.Name
	) {
		return
	}
	const names = tiles.filter(x => x.Kind === ETile.Dodge).map(x => x.Name)
	const to = names.indexOf(target.Name)
	names.splice(names.indexOf(tile.Name), 1)
	names.splice(to, 0, tile.Name)
	SetOrder(names)
}

/** A press on the window; `false` keeps it from the game. */
function press(key: VMouseKeys): boolean {
	if (!opened || !drawn || !panel.HandlesInput()) {
		return true
	}
	const tile = tileUnderCursor()
	if (key === VMouseKeys.MK_RBUTTON) {
		picked =
			picked === undefined && tile?.Kind === ETile.Threat ? tile.Name : undefined
		builtAt = -Infinity
		return false
	}
	if (key !== VMouseKeys.MK_LBUTTON) {
		return true
	}
	if (hovers(WIDTH - PAD - CLOSE, 0, CLOSE + PAD, HEADER)) {
		show(false)
		return false
	}
	if (hovers(switchLeft(), 0, MenuSDK.CHudSwitch.FaceWidth, HEADER)) {
		MenuSDK.CHudSwitch.Take(() => (State.value = !State.value))
		return false
	}
	if (overCancel()) {
		MenuSDK.CHudSwitch.Take(
			() => (Settings.CancelChannels.value = !Settings.CancelChannels.value)
		)
		return false
	}
	if (tile !== undefined) {
		panel.Focus()
		grabbed = tile
		const cursor = InputManager.CursorOnScreen
		grabbedAt.SetVector(cursor.x, cursor.y)
		return false
	}
	panel.MouseKeyDown(key)
	return false
}

MenuSDK.OnPanelPress(press)
EventsSDK.on("MouseKeyUp", key => {
	if (key === VMouseKeys.MK_LBUTTON) {
		const tile = grabbed
		const moved = dragging
		release()
		if (tile !== undefined && opened) {
			if (moved) {
				drop(tile)
			} else if (tileUnderCursor()?.Name === tile.Name) {
				clickTile(tile)
			}
		}
		panel.MouseKeyUp()
	}
	return true
})

EventsSDK.on("Draw", () => {
	if (!opened) {
		return
	}
	MenuSDK.setHudScale(panel.Scale)
	scale = MenuSDK.hudH(100) / 100
	drawn = false
	if (grabbed?.Kind === ETile.Dodge && picked === undefined && !dragging) {
		dragging = grabbedAt.Distance(InputManager.CursorOnScreen) > DRAG_START * scale
	}
	// Under the hand nothing moves: the tiles are laid out again once it lets go.
	if (
		grabbed === undefined &&
		(builtVersion !== StoreVersion || hrtime() - builtAt > REBUILD_MS)
	) {
		build()
	}
	panel.Draw(new Vector2(WIDTH * scale, height * scale), drawContent, HEADER * scale)
})

Settings.WindowKey.ActivatesInMenu = true
Settings.WindowKey.OnPressed(() => show(!opened))
Settings.WindowButton.OnValue(() => show(!opened))
Settings.ResetButton.OnValue(ResetChoices)
