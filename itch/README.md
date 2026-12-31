# The version for itch.io

[itch.io](https://itch.io) shows a browser game in a frame on the page of the game. The frame can store, fill the screen, use a gamepad and share, so this version is the one of the open web but for one thing: its address there is that of a file server, and the page around it passes on nothing of a link. The link to a friend and the postcard therefore name the site (`src/host/itch.ts`).

```bash
npm run build:itch
```

makes `itch/dist/` and packs it into `itch/cloudbreak-itch.zip`: 730 files, 348 MB. It stops when the zip breaks a rule of itch.io: at most 1,000 files, 500 MB in all and 200 MB for one file, no path over 240 letters. Names have to match to the letter there, and an address that ends in `/` is refused.

## Try it

```bash
node tools/itch-frame.mjs
```

unpacks the zip and shows it on a page like that of itch.io: http://localhost:5410. With `--test <folder>` it plays by itself and checks the start, the keys, the sounds, the link and the save; `--mobile` does so on a phone, `--roads 0` and `--roads 1` drive on all roads, `--strict` starts in a browser that keeps nothing for frames of other sites.

## Upload it

On the edit page of the project: kind of project "HTML", the zip as the upload with "This file will be played in the browser", then under the embed options:

| Option | Choice |
|---|---|
| How it is shown | embedded in the page, 1280 × 720 |
| Mobile friendly | on, landscape |
| Start by itself | off: browsers allow sound only after a press |
| Fullscreen button | on |
| Scrollbars | off |
| SharedArrayBuffer | off: the game does not need it, and some browsers then refuse the frame |

A later version replaces the zip on the same page. New accounts have a limit for the size of an upload that itch.io does not name; its support raises it on request. The other way is its command [butler](https://itch.io/docs/butler/): `butler push itch/dist <account>/cloudbreak:html5` sends only what has changed.

Saves belong to the browser and the address, so somebody who plays here and on the site has two.
