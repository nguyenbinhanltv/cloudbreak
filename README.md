<p align="center">
  <a href="https://cloudbreak.alandev.io.vn"><img src="docs/media/cover.webp" width="100%" alt="A red SAO LA boosts along the pass of Ô Quy Hồ at sunrise, three rivals ahead and a sea of clouds beside the road"></a>
</p>

<h1 align="center">CLOUDBREAK</h1>

<p align="center">
  <b>XÉ MÂY</b> ("tear through the clouds")<br>
  A free 3D arcade racing game on six mountain passes of Vietnam. It runs in the browser, with nothing to install.
</p>

<p align="center">
  <a href="https://cloudbreak.alandev.io.vn"><img src="docs/media/play-en.webp" height="52" alt="Play in the browser"></a>
</p>

<p align="center">
  <a href="README.vi.md">Tiếng Việt</a> &nbsp;|&nbsp;
  <a href="#the-six-passes">Passes</a> &nbsp;|&nbsp;
  <a href="#the-eight-cars">Cars</a> &nbsp;|&nbsp;
  <a href="#controls">Controls</a> &nbsp;|&nbsp;
  <a href="#run-it">Run it</a> &nbsp;|&nbsp;
  <a href="docs/DEVELOPMENT.md">Development</a>
</p>

<p align="center">
  <a href="https://github.com/nguyenbinhanltv/cloudbreak/actions/workflows/release.yml"><img src="https://github.com/nguyenbinhanltv/cloudbreak/actions/workflows/release.yml/badge.svg?branch=main" alt="State of the release workflow"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-code_Apache_2.0%2C_assets_reserved-3a3f47" alt="License: code Apache 2.0, assets all rights reserved"></a>
  <a href="https://threejs.org"><img src="https://img.shields.io/badge/three.js-WebGL_2-3a3f47?logo=threedotjs&logoColor=white" alt="Made with three.js on WebGL 2"></a>
  <a href="https://www.typescriptlang.org"><img src="https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white" alt="Written in TypeScript"></a>
</p>

<p align="center">
  <img src="docs/media/gameplay.webp" width="800" alt="Seven seconds of racing: a green BÒ TÓT drifts through a hairpin of Ngoạn Mục behind the field, then a red SAO LA passes two rivals with boost on Ô Quy Hồ"><br>
  <sub>A drift through a hairpin of Ngoạn Mục, then boost past two rivals on Ô Quy Hồ.</sub>
</p>

## The six passes

The tracks are modeled after real passes. Each has a weather it was made for, and every one can be driven in all seven weathers.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/pass-hai-van.webp" alt="Hải Vân: the road runs down towards the sea, a railway viaduct and an island">
      <b>Hải Vân:</b> Ocean Above the Clouds<br>
      <sub>3.6 km, Intermediate, made for Golden Sunrise</sub><br>
      Up through rainforest to the brick gate of Hải Vân Quan, then down to the Lăng Cô lagoon.
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/pass-khau-pha.webp" alt="Khau Phạ: a red SAO LA and a white BÁO GẤM drift side by side between golden rice terraces">
      <b>Khau Phạ:</b> Golden Harvest<br>
      <sub>3.8 km, Intermediate, made for Golden Hour</sub><br>
      S-curves along rice terraces that are ready for harvest.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/pass-vinh-hy.webp" alt="Vĩnh Hy: a fast road above a turquoise bay with fishing boats">
      <b>Vĩnh Hy:</b> Sapphire Coast<br>
      <sub>4.5 km, Intermediate, made for Tropical Noon</sub><br>
      Granite, thorn scrub and clear water. A road for high speed.
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/pass-o-quy-ho.webp" alt="Ô Quy Hồ: a white TRĨ SAO boosts along the edge of a sea of clouds">
      <b>Ô Quy Hồ:</b> Sea of Clouds<br>
      <sub>4.2 km, Advanced, made for Above the Clouds</sub><br>
      Out of mossy forest and cold fog onto a ridge above the clouds.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/pass-ngoan-muc.webp" alt="Ngoạn Mục: a green BÒ TÓT drifts through a hairpin high above the plain">
      <b>Ngoạn Mục:</b> Free Fall<br>
      <sub>3.4 km, Expert, made for Golden Hour</sub><br>
      Five hairpins down from the Đà Lạt plateau, across two white pipelines.
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/pass-ma-pi-leng.webp" alt="Mã Pì Lèng: a yellow BÁO GẤM on a cliff road, the emerald river far below">
      <b>Mã Pì Lèng:</b> Emerald Abyss<br>
      <sub>3.2 km, Expert, made for Golden Hour</sub><br>
      A narrow road on limestone cliffs, high above the Nho Quế River.
    </td>
  </tr>
</table>

## The eight cars

They are named after animals of Vietnam, and each has a body, an engine sound and a way of driving of its own. None is the best: every one of them is the quickest somewhere. In a race against seven others, every driver has a different car.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/car-sao-la.webp" alt="The red SAO LA on a wet road below the gate of Hải Vân Quan">
      <b>SAO LA</b> (the saola)<br>
      <sub>235 km/h, 0 to 100 km/h in 4.5 s</sub><br>
      V8, at home on every road.
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/car-bao-gam.webp" alt="The yellow BÁO GẤM between the rock walls of Mã Pì Lèng">
      <b>BÁO GẤM</b> (the clouded leopard)<br>
      <sub>228 km/h, 0 to 100 km/h in 4.4 s</sub><br>
      Four cylinders, light, made for tight bends.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/car-tri-sao.webp" alt="The blue TRĨ SAO on the coast road of Vĩnh Hy">
      <b>TRĨ SAO</b> (the crested argus)<br>
      <sub>244 km/h, 0 to 100 km/h in 4.8 s</sub><br>
      V12, long, for fast open roads.
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/car-bo-tot.webp" alt="The green BÒ TÓT below the pines of Ngoạn Mục">
      <b>BÒ TÓT</b> (the gaur)<br>
      <sub>238 km/h, 0 to 100 km/h in 3.9 s</sub><br>
      Big V8, heavy, with a hard push out of every bend.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/car-cat-lon.webp" alt="The silver CẮT LỚN between the rice terraces of Khau Phạ">
      <b>CẮT LỚN</b> (the peregrine falcon)<br>
      <sub>240 km/h, 0 to 100 km/h in 4.6 s</sub><br>
      V10. The faster the bend, the harder it holds; flaps rise when it brakes.
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/car-ho-mang-chua.webp" alt="The purple HỔ MANG CHÚA in the evening light of Ngoạn Mục">
      <b>HỔ MANG CHÚA</b> (the king cobra)<br>
      <sub>239 km/h, 0 to 100 km/h in 4.6 s</sub><br>
      V6 with two turbos. It spreads its hood for a boost that lasts longer than any other.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/media/car-ca-buom.webp" alt="The white CÁ BUỒM in the rain on Hải Vân, spray behind its wheels">
      <b>CÁ BUỒM</b> (the sailfish)<br>
      <sub>241 km/h, 0 to 100 km/h in 4.7 s</sub><br>
      Flat six. A fin grows out of its back with the speed, and rain hardly bothers it.
    </td>
    <td width="50%" valign="top">
      <img src="docs/media/car-te-te.webp" alt="The orange TÊ TÊ on Ô Quy Hồ, a bank of cloud beside the road">
      <b>TÊ TÊ</b> (the pangolin)<br>
      <sub>230 km/h, 0 to 100 km/h in 4.3 s</sub><br>
      Five cylinders. Small and stubborn: it raises its scales and brakes later than the rest.
    </td>
  </tr>
</table>

## What you can do

- **Quick Race:** up to seven opponents at four levels of difficulty. They make mistakes when you press them, and brake later when they want to pass.
- **Time Trial:** your best run drives along as a car of light. It touches nothing and fades when you get close to it. The gap to it stands in the corner all the time.
- **Drift Challenge:** the longer the slide and the bigger the angle, the higher the score.
- **Snow Secrets:** Ô Quy Hồ after a snowfall. Break open the heaps, follow the hoofprints, and outrun the avalanche: when the birds leave all at once, the mountain is about to let go. Buried after all? Steer left and right to shake the snow off. It settles on the car all the way, too, until a drift throws it off. Through the quietest stretch a silver pheasant flies ahead from one good heap to the next: go along with it and catch its feathers. And something long sleeps under all that snow: it swims along beside you, leaps across the road so that you drive through under its belly, and looks out of the avalanche in your mirror. Get away, and the dragon leaves you a scale of ice, one a day. With the first a shining cloud follows your car on every road; with all seven a young dragon flies round it. Somewhere on the way stands a snowman, with another hat every day of the week: knock him over, and it lands on your roof. It is yours from then on: choose it in the garage and wear it on every road. Everybody gets the same snow on the same day, and a new one at midnight UTC. No two days running are alike: a golden day, a restless mountain that lets go twice, saola trails, a moonlit night, the last light of the evening, a snowstorm in which you see hardly further than your headlights. In the week of Tet, the lunar new year, branches of peach blossom with red envelopes stand beside the road, and more envelopes lie under the snow. Your best run of the day drives along as a green car, with the points it had at every place, and its green tracks lie in the snow ahead of you. Every day also has three small things to do, from easy to hard, and a streak that goes back by one after a missed day instead of starting over. Each day also hides one thing that no other day has, and in two weeks the album can hold all 27. The best moment of a run, such as the saola or the avalanche right behind you, comes out as a postcard to save or to send. With it goes a link that challenges a friend to the same snow, with your points to beat at every place.
- **Free Drive:** no opponents and no clock.
- **Championship:** one race on every pass against the same seven rivals, with one points table and a ceremony at the end. Tires, damage and boost carry over from race to race, and in between the crew has time for two of three jobs.
- **Weather:** Golden Sunrise, Tropical Noon, Cloudy Morning, Golden Hour, Rainy Road, Wet Night, Above the Clouds, and First Snow on Ô Quy Hồ. Wet and snowy roads have less grip. Two more change while you drive: in Rain on the Way it starts to rain in the middle of the race, and in Nightfall the sun goes down and the headlights come on.
- **Clouds to tear:** two clouds lie across every road. Drive into one, and you tear a tunnel that closes behind you. At night and in the rain the headlights draw beams, wings trail white ribbons in fast bends, the third level of the boost blows a cone of vapor off the car, and colored paper flies at the finish.
- **Medals and records:** every track has times for gold, silver and bronze. Records, season and settings stay in your browser; there is no account.
- **Car setup:** gears, tires, brake balance and suspension of every car in five steps each, with rims and a livery of your choice. Every step gives something and takes something.
- **Replay:** after the finish, watch the race again from the roadside, from behind the car or from its bumper, in slow motion if you like.
- **Garage and photo mode:** eight paints for every car, a ninth for those who have met the saola three times, and a camera you can move freely around it.
- **Two languages:** English and Vietnamese, switched at any time, also in the middle of a paused race.

<table>
  <tr>
    <td width="50%"><img src="docs/media/menu-en.webp" alt="Main menu: the car in the garage, the mountains behind the open door"></td>
    <td width="50%"><img src="docs/media/results-en.webp" alt="Results of a race: place, time, medal, standings of eight cars, top speed, drift distance"></td>
  </tr>
</table>

## Controls

| | Keyboard | Gamepad |
|---|---|---|
| Gas | W, ↑ | RT |
| Brake, reverse | S, ↓ | LT |
| Steer | A D, ← → | Left stick, D-pad |
| Drift | Space (hold) | A, B |
| Boost | Shift (hold) | X, RB |
| Change view | C | Y |
| Reset car | R | Back |
| Photo mode | F | |
| Racing line: off, braking only, full | L | D-pad up |
| Driving data: pedals, wheel, revs, G-force, sectors | T | |
| Pause | Esc, P | Start |

On a phone, turn the device sideways. The touch buttons appear by themselves. You can set their opacity and an automatic gas pedal in **Settings**. A **Reset car** button appears when the car is stuck or faces the wrong way.

Gamepads, and phones whose browser allows it, shake with what happens on the road. The closer the avalanche, the harder. A gamepad also feels the road, the tires and every gear. You can turn this off in **Settings → Driving**.

**Drift:** above roughly 60 to 75 km/h, depending on the car, steer and hold Space. **Boost** fills up with drifts and clean exits from them, overtakes, close passes, straight landings, clean lines and the wake of another car. On a full meter, hold Shift to climb from *Breakaway* to *Windrunner* to *Limit Break*.

**In a race against others** the air behind a car makes you faster, tires that slide and brake without a rest get hot and lose grip, and hard hits cost a little top speed until the finish. A small picture of the car shows up when something is wrong with it.

## Run it

You need Node.js 22.12 or newer and a browser with WebGL 2.

```bash
git clone https://github.com/nguyenbinhanltv/cloudbreak.git
cd cloudbreak
npm install
npm run dev
```

Open http://127.0.0.1:5317. For a release build:

```bash
npm run build
npm run preview
```

The preview is at http://127.0.0.1:5318.

## How it is built

**One centerline.** Each road is a single line, written down in one file such as [`src/tracks/HaiVan.ts`](src/tracks/HaiVan.ts). The asphalt, the guardrails, the opponents, the minimap and the land around the road all follow it.

**120 steps a second.** The cars are simulated 120 times a second, independent of the frame rate: they handle the same at 30 frames a second as at 120. The barriers are checked in every step, and no car gets through them, however fast it is.

**Made by scripts.** Cars, terrain, plants, rocks and landmarks come from Python scripts for Blender. The engines and all other sounds are synthesized in code while you play.

**Tests.** `npm test` drives whole races at all four difficulties, without a browser. It checks that no car crosses a barrier, sinks into the road or gets stuck.

| Document | About |
|---|---|
| [Development](docs/DEVELOPMENT.md) | Folders, publishing, graphics levels, languages, new tracks, assets, test tools |
| [Architecture](docs/ARCHITECTURE.md) | How the systems work together |
| [Build a track](docs/BUILD_A_TRACK.md) | From the road to its world |
| [Deployment](docs/DEPLOYMENT.md) | Image, cluster, going back |
| [Roadmap](docs/ROADMAP.md) | What the game has now and what comes next |

## Feedback

Tell us how it runs on your phone, tablet, Windows computer or gamepad: [report a problem or send an idea](https://github.com/nguyenbinhanltv/cloudbreak/issues/new/choose). So far the game has mostly been tried on a Mac with Chrome. [CONTRIBUTING.md](CONTRIBUTING.md) says how to send a change.

## License

The source code is under the [Apache License 2.0](LICENSE). All rights are reserved for the models, pictures, sounds and texts of the game. [NOTICE](NOTICE) says which folders that means.

The game also contains three.js, meshoptimizer, the Basis Universal transcoder with its Zstandard decoder, and the fonts Archivo and Saira. Their licenses are in [THIRD-PARTY-LICENSES.txt](THIRD-PARTY-LICENSES.txt); the build carries the file along, and **Settings** links to it.

The notes on the real passes in `docs/` use OpenStreetMap data (© OpenStreetMap contributors, ODbL), SRTM heights, and published articles and photographs.
