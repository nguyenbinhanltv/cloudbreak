# The version for RUN

[RUN](https://run.world) shows games in a frame of its own. The frame has no storage, no full screen and no files beside the page, so this version differs from the one on the web in one place: `src/host/run.ts` instead of `src/host/web.ts`. RUN keeps the save with the player's account, serves the files from its own servers and keeps the list of the day for the snow mode.

```
vite.config.ts                        the build: run/dist, and the big files in run/public/cdn-assets
rundot/leaderboard.config.json        the list of the day
public/thumbnail.jpg                  the picture in the catalogue, exactly 512 x 512
src                                   a link to ../src: the checks of `rundot` read the game's code there
```

## Try it without an account

The SDK of RUN may only be used by people who have an account there, so it is not part of this project. `tools/run-standin.ts` answers in its place, and `tools/run-frame.mjs` copies the frame: its attributes, its rules about scripts and addresses, files under other names. Never upload a build with the stand-in.

```bash
RUN_STANDIN=1 npx vite build --config run/vite.config.ts
node tools/run-frame.mjs
```

The game is then at http://127.0.0.1:5391. With `--test <folder>` it plays a race by itself and checks the save, the list, the pause, the sounds and the files; `--mobile` does so on a phone with a notch.

## Upload it

1. Make an account on run.world and accept its terms.
2. Install the command `rundot` as RUN describes it, then in this folder: `npm install --ignore-scripts`, `rundot login`.
3. Once: `rundot init --name "…" --build-path ./dist --orientation Landscape`. It makes a game in the account and writes `game.config.prod.json`. Keep that file; without it the next upload is another game.
4. `npm run build`, then `rundot predeploy`. It must find nothing critical. Without the link `src` it reads the packages in `node_modules` instead and stops at addresses in the SDK itself; do not go around that with `--force`. A method of our own called `confirm` counts as a dialog of the browser, so none has that name.
5. `rundot deploy --orientation Landscape`. This gives a private link, and everybody who has it can play. The catalogue shows the game only after `rundot game set-public --version <number>` (it refuses the word `latest`) or `rundot deploy --public`. Both hand it to RUN for a review first; it becomes public by itself afterwards.

`npm run build` stops when the SDK is missing. It puts the big files into `public/cdn-assets` (330 MB, 630 files), because the command uploads them from there, and leaves about 4 MB for the bundle.

## Look at this on the private link

- With a new account the first press on "Race now" starts the snow of the day (`first` in `src/host/run.ts`), and after another race the one that was chosen.
- The menu, a race on each road, the snow mode, sound after the first touch, the same on a phone.
- Close the game and open it again: records, settings and album are still there.
- A finished run on the snow of the day stands on the list. One run a minute counts; a lower score than the own best is refused, which the game does not mention.
- The results of the snow of the day have a button for a message. On a phone it asks for the permission, and the message comes at ten the next morning with new snow. In a browser RUN puts it into its own bell.
- The results of a run in the snow have a small postcard, "Send to a friend". It opens the card with two buttons. The first one sends the picture through the sheet of the phone. RUN takes one picture every three seconds. Where it does not open, the card says to hold the picture instead.
- The second one, "Send a link", sends a link. Here it goes by itself and not with the picture, because `shareLinkAsync` opens a sheet of its own. RUN makes the link and shows the sheet of the phone, or copies the link in a browser. Open it as somebody else: the game should start with the points of the friend and a button to the same snow. If it starts with the menu, `resolveLaunchIntent` did not bring `duel`. These links lead to the public version. While there is none, try one by adding `&s=` and the letters from the link (`w.run/s/…`) to the address that the private link opens.
- A present in the snow: after a run on the snow of the day press "Remind me tomorrow", then the button that comes in its place, and bury something. RUN asks for the account first. Somebody else should find the flag with that name within three days, and the next day the menu says how many have dug it out. Presents are entries of the type `snow-gift`: `rundot ugc list` shows them, `rundot ugc delete <id>` takes one away. The private link and the public game share them, so delete those you have only tried.
- RUN counts how far a newcomer gets in seven steps (`src/core/FirstRun.ts`, funnel `first_run`): `rundot analytics export funnel_steps_30d`. `session_end_summary_30d` says on which screen people leave. Both need a day before they show something.
- After the second run to the end, with a medal, RUN asks once whether the player likes the game. It asks nobody who has said so already, and gives nothing for it.
- RUN starts the game before it knows who plays. When it finds out late, it refuses the first question for the save; `src/host/run.ts` asks once more then. Open the game a few times in a row: the album must be there every time.
- Sign in while the game runs: the album of the account must still be there after the next start. So far only `tests/core/run-host.test.ts` has tried this.
- The list starts empty at midnight UTC, together with the new snow.
- On phones RUN draws at no more than 1.5 pixels for each point (`maxDpr` in `game.config.prod.json`).
- On a Pixel 10 Pro with Android 17 games with shadows may lose their picture at the start, says `rundot predeploy`.
