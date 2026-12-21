<div align="center">

# ⚔️ HENRY'S WRATH ⚔️

### Total war. No quarter.

**A real-time strategy game that runs in your browser. Up to 8 commanders, one link.**

## [▶ &nbsp;DEPLOY NOW](https://polite-froyo-0140c9.netlify.app/)

No download. No account. No mercy.

![Henry's Wrath title screen](docs/title.png)

</div>

---

## 📡 Incoming transmission

> *Commander. The ceasefire lasted eleven minutes.*
>
> *The ore fields are contested, the grid is failing, and eight nations have each decided the map is theirs. You have one Construction crew, a modest war chest and a horizon full of bad neighbours.*
>
> *Build. Arm. Advance. History will be written by whoever still has a headquarters.*

---

## 🎖️ What you get

| | |
|---|---|
| 🏗️ **Build a war machine** | Harvest ore, hold the power grid, climb the tech tree |
| 🌍 **8 nations** | Each with its own perk, special unit and champion |
| 🦸 **Champions** | They level up, unleash abilities, and come back angry |
| 💥 **Superweapons** | Orbital strikes, lightning storms, teleporting armies |
| 🌫️ **Fog of war** | What you cannot see is probably loading a shell |
| 🤝 **Online for 8** | Free for all, two teams, or everyone against the machine |
| 🤖 **Computer opponents** | Easy, Normal and Hard |
| 🗺️ **4 theatres** | Lowlands, Frozen, Desert and Islands |

---

## 🛡️ Choose your allegiance

### 🔷 Vanguard Pact
*Precision warfare. Fast armour, beam weapons, air superiority.*

| Nation | Edge | Special unit | Champion |
|---|---|---|---|
| **Skarn Highlands** | +20% sight | Ridgeback Walker | Marshal Ysolde Vane |
| **Caldera Republic** | +3% ore income | Cinder Skimmer | Ignatius Roe |
| **Norvale Union** | Vehicles build 15% faster | Aegis Carrier | Dr. Sable Quinn |
| **Meridian Isles** | Air and naval 10% cheaper | Stormpetrel | Wing Captain Teo Marr |

### 🔶 Iron Dominion
*Brute industrial might. Heavy armour, electric arcs, mass firepower.*

| Nation | Edge | Special unit | Champion |
|---|---|---|---|
| **Varkos** | Buildings +20% hp | Breaker Ram | Warden Korr |
| **Ashkar Dunes** | Infantry 15% cheaper | Dust Raider | Sahra the Veiled |
| **Hollowmere** | Units slowly regenerate | Blight Sprayer | Mother Nettle |
| **Tundrak** | Vehicles +6% hp | Frost Crawler | Jarl Hakon Ise |

---

## ☄️ Weapons of last resort

| Superweapon | What happens next |
|---|---|
| **Rift Jump** | Your strike group is suddenly somewhere rude |
| **Hellstorm** | Lightning scours the earth |
| **Ironhide** | Your vehicles and structures refuse to break |
| **Skyfall Strike** | An orbital impactor levels everything |
| **Airborne Assault** | Six paratroopers drop into the fight |

---

## 🚀 Your first five minutes

1. **Power first.** No power, no defences, no dignity.
2. **Raise a refinery.** It comes with a harvester. Guard it with your life.
3. **Open a barracks,** then a vehicle factory.
4. **Train your champion** and keep them alive long enough to matter.
5. **Scout.** The enemy is doing something. Find out what.

---

## 🌐 Play with friends

1. Click **Play with friends**.
2. Send the invite link to up to 7 people.
3. They pick a nation and click **Join battle**.
4. When everyone is listed, click **Start battle**.

**Host's orders:** you are the hub, so keep the game open. Everyone should use Chrome or Edge and reload before a match. Some VPNs and office or school networks block direct connections.

---

## 🎮 Field manual

| Command | Action |
|---|---|
| Left click / drag | Select one / box select |
| Right click | Move, attack, harvest, capture |
| `A` then click | Attack-move |
| `S` / `G` / `X` | Stop / Guard / Scatter |
| `D` / `U` | Deploy / Unload |
| `Q` / `W` | Champion abilities |
| `Ctrl` + `1`–`9` | Save a control group |
| `H` / `Space` | Jump to base / last alert |
| Arrows, screen edge, middle drag | Move the camera |
| Mouse wheel | Zoom |
| `Esc` or `P` | Pause |
| `F1` or `?` | Help |

---

## 🔧 Engineering bay

Plain JavaScript with no build step. Open `index.html` and you are at war.
An internet connection is needed for the 3D graphics and online play.

| Path | What lives there |
|---|---|
| `js/defs.js` | Every unit, building, nation and weapon. Start here to tweak balance |
| `js/sim.js`, `js/map.js` | Game rules and map generation |
| `js/ai.js` | The computer commander |
| `js/render3d.js` | 3D battlefield (`js/render.js` is the 2D fallback) |
| `js/ui.js`, `css/` | Menus and HUD |
| `js/net.js` | Online play |
| `js/audio.js` | Synthesised sound and music |

Every push to `main` publishes the game automatically.

---

## 🏅 Honours

- 3D engine: [three.js](https://threejs.org)
- Player connections: [PeerJS](https://peerjs.com)
- Textures: [ambientCG](https://ambientcg.com), CC0 ([details](assets/CREDITS.md))

<div align="center">

### *Wrath spares no one. Answer it with tanks.*

</div>
