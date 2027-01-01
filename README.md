# Dodger

Замена обычному доджеру

An Octarine script for Dota 2, made from the launcher's template.

## Working on it

- The launcher builds this folder whenever a file changes: save, then reload scripts in the client.
  A build that fails keeps the previous one running and shows a notification in the client.
- `Dota2SDK/` holds the SDK's declarations (`.d.ts` only). Everything in them is global: nothing is
  imported from the SDK. `npm run update-sdk` brings them up to date.
- Node.js 20.19 or newer. `npm install` once, then `npm run check`: types,
  lint, circular imports, and that every file is reachable from `index.ts` (an unreachable file is left
  out of the build without a word).

## Layout

- `index.ts` → `src/index.ts`: the entry; every feature is imported there.
- `src/menu.ts`: the script's page in the menu and its master switch.
- `src/features/dodger.ts`: every tick, what is dangerous, which dodge answers it and when to order it.
- `src/features/armlet.ts`: Armlet abuse, off and on between the blows on their way.
- `src/features/window.ts`: the window opened by its key: dodges, enemy abilities, items.
- `src/features/replace.ts`: hides the built-in dodger's page and switches it off while this one is used.
- `src/dodges.ts`, `src/answers.ts`: which abilities are dodges, and whether one answers a threat in time.
- `src/danger.ts`, `src/catalogue.ts`: which threats are worth a dodge, and the lists the window shows.
- `src/rivals.ts`: finds the script of the hero in play that dodges by itself, to give way to it.
- `src/landing.ts`: how far off the reckoning each spell lands, learnt from those that hit.
- `src/lag.ts`: how much later than reckoned the orders act, learnt from the dodges themselves.
- `src/ahead.ts`: who jumped on the hero, and which instant spell or item could land before any answer.
- `src/verdicts.ts`: why a spell that landed was not dodged, for the card on the screen and the console.
- `src/store.ts`: what was picked in the window, kept in the config.
- `scripts_files/translations/`: the menu's words in Russian and Chinese (the key is the English text).
