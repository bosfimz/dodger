import { SavesPlace, Settings } from "../menu"
import { IsAllySaved, SetAlly, StoreVersion } from "../store"

const WIDTH = 280
const PAD = 12
const HEADER = 36
const GAP = 6
const LABEL = 24
const FOOTER = 28
const PORTRAIT = 48
const CORNER = 5
const CLOSE = 22
const REBUILD_MS = 500

const panel = new MenuSDK.OverlayPanel(
	SavesPlace,
	"dodger:saves",
	MenuSDK.EPanelLife.MenuBound
)
panel.Dockable = false
panel.SetupHint = false

const at = new Vector2()
const size = new Vector2()
const corner = new Vector2()
const dimmed = new Color(95, 95, 95)

interface IFace {
	readonly Name: string
	readonly Picture: string
	readonly X: number
	readonly Y: number
}

let opened = false
let drawn = false
let scale = 1
let faces: IFace[] = []
let height = HEADER
let builtAt = -Infinity
let builtVersion = -1
let empty = true

function t(text: string): string {
	return Menu.Localization.Localize(text)
}

function allies(): string[] {
	const hero = LocalPlayer?.Hero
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

function build(): void {
	faces = []
	const names = allies()
	empty = names.length === 0
	let x = PAD
	let y = HEADER + 4 + LABEL
	for (let i = 0; i < names.length; i++) {
		if (x + PORTRAIT > WIDTH - PAD) {
			x = PAD
			y += PORTRAIT + GAP
		}
		faces.push({
			Name: names[i],
			Picture: ImageData.GetHeroTexture(names[i], true),
			X: x,
			Y: y
		})
		x += PORTRAIT + GAP
	}
	const body = empty ? LABEL : y - (HEADER + 4) + PORTRAIT + GAP
	height = HEADER + 4 + body + FOOTER
	builtAt = hrtime()
	builtVersion = StoreVersion
}

function hovers(x: number, y: number, w: number, h: number): boolean {
	const cursor = InputManager.CursorOnScreen
	const left = (cursor.x - corner.x) / scale
	const top = (cursor.y - corner.y) / scale
	return left >= x && left < x + w && top >= y && top < y + h
}

function faceUnder(): IFace | undefined {
	return faces.find(face => hovers(face.X, face.Y, PORTRAIT, PORTRAIT))
}

function drawFace(face: IFace, hovered: boolean): void {
	const on = IsAllySaved(face.Name)
	const x = corner.x + face.X * scale
	const y = corner.y + face.Y * scale
	const w = PORTRAIT * scale
	const h = PORTRAIT * scale
	at.SetVector(x, y)
	size.SetVector(w, h)
	MenuSDK.HudCard.Image(
		face.Picture,
		at,
		size,
		on ? Color.White : dimmed,
		MenuSDK.hudAlpha(on ? 255 : hovered ? 170 : 110),
		CORNER * scale,
		0,
		"cover"
	)
	if (hovered || on) {
		MenuSDK.HudCard.Chip(
			x,
			y,
			w,
			h,
			CORNER,
			on ? MenuSDK.HudColors.accent : MenuSDK.HudColors.sub,
			0,
			MenuSDK.hudAlpha(on ? 160 : 90)
		)
	}
}

function draw(origin: Vector2): void {
	corner.SetVector(origin.x, origin.y)
	drawn = true
	const colors = MenuSDK.HudColors
	MenuSDK.HudCard.Frame(
		new Rectangle(
			new Vector2(origin.x, origin.y),
			new Vector2(origin.x + WIDTH * scale, origin.y + height * scale)
		)
	)
	const middle = origin.y + (HEADER / 2) * scale
	at.SetVector(origin.x + PAD * scale, middle - 8 * scale)
	size.SetVector(16 * scale, 16 * scale)
	MenuSDK.HudCard.Image(Menu.Icons.Heart, at, size, colors.accent, MenuSDK.hudAlpha())
	MenuSDK.HudText.Left(
		origin.x + (PAD + 24) * scale,
		middle,
		t("Saves"),
		14,
		colors.title,
		MenuSDK.HudBold
	)
	const lit = hovers(WIDTH - PAD - CLOSE, 0, CLOSE, HEADER)
	at.SetVector(origin.x + (WIDTH - PAD - 14) * scale, middle - 7 * scale)
	size.SetVector(14 * scale, 14 * scale)
	MenuSDK.HudCard.Image(
		Menu.Icons.X,
		at,
		size,
		lit ? colors.title : colors.sub,
		MenuSDK.hudAlpha()
	)
	MenuSDK.HudCard.Separator(origin.x, origin.y + HEADER * scale, WIDTH * scale)
	MenuSDK.HudText.Center(
		origin.x,
		origin.y + (HEADER + 4 + LABEL / 2) * scale,
		WIDTH * scale,
		t(empty ? "No allies in this match yet" : "Allies to save"),
		12,
		empty ? colors.sub : colors.body,
		empty ? MenuSDK.HudRegular : MenuSDK.HudBold
	)
	const hovered = panel.HandlesInput() ? faceUnder() : undefined
	for (let i = 0; i < faces.length; i++) {
		drawFace(faces[i], faces[i] === hovered)
	}
	MenuSDK.HudText.Center(
		origin.x,
		origin.y + (height - FOOTER / 2 - 2) * scale,
		WIDTH * scale,
		t(
			hovered === undefined
				? "Click a portrait to save that ally"
				: "Click: save this ally or leave them"
		),
		10.5,
		colors.sub
	)
}

function show(on: boolean): void {
	opened = on
	if (on) {
		builtAt = -Infinity
		panel.Focus()
	} else {
		drawn = false
		panel.Reset()
	}
}

function press(key: VMouseKeys): boolean {
	if (!opened || !drawn || !panel.HandlesInput()) {
		return true
	}
	if (key !== VMouseKeys.MK_LBUTTON) {
		panel.MouseKeyDown(key)
		return false
	}
	if (hovers(WIDTH - PAD - CLOSE, 0, CLOSE + PAD, HEADER)) {
		show(false)
		return false
	}
	const face = faceUnder()
	if (face !== undefined) {
		SetAlly(face.Name, !IsAllySaved(face.Name))
		return false
	}
	panel.MouseKeyDown(key)
	return false
}

MenuSDK.OnPanelPress(press)
EventsSDK.on("MouseKeyUp", key => {
	if (key === VMouseKeys.MK_LBUTTON) {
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
	if (builtVersion !== StoreVersion || hrtime() - builtAt > REBUILD_MS) {
		build()
	}
	panel.Draw(new Vector2(WIDTH * scale, height * scale), draw, HEADER * scale)
})

Settings.SavesKey.ActivatesInMenu = true
Settings.SavesKey.OnPressed(() => show(!opened))
Settings.OpenSaves.OnValue(() => show(!opened))
