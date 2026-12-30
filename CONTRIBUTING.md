# Contributing

Problems and ideas go into [an issue](https://github.com/nguyenbinhanltv/cloudbreak/issues/new/choose), in English or in Vietnamese. (Bạn có thể viết bằng tiếng Việt.) For anything larger than a small repair, open an issue before you write code, so that no work is wasted.

## Run it

You need Node.js 22.12 or newer and a browser with WebGL 2.

```bash
npm install
npm run dev
```

The game is at http://127.0.0.1:5317. With `?debug` at the end of the address the test tools are in the console as `vetnang`. [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explain the rest.

## Test it

```bash
npm run typecheck
npm test
```

The tests drive whole races on every track, so they take a while. To run only a part, give its folder: `npm test -- tests/driving`.

## What a pull request needs

- One topic per pull request, with a sentence on what changes and why.
- Types and tests pass. GitHub runs them again.
- For a visible change, add before and after screenshots. For a change to the driving, name the track and the car you tried.
- Player-facing text lives in `src/i18n/en.ts` and `src/i18n/vi.ts`, or as `{ en, vi }` next to their data. The project does not compile if one is missing.
- Models, pictures and sounds are original work: nothing downloaded, no brand names, no copies of other games. Please ask in an issue before you make any.
- A new package brings its license text into `THIRD-PARTY-LICENSES.txt`.

**A merge into `main` is a release.** The workflow tests it, builds the image and publishes it, and a few minutes later it is live. The way back is in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#going-back).

Code you send in is published under the [Apache License 2.0](LICENSE). [NOTICE](NOTICE) says what it covers and what it does not.
