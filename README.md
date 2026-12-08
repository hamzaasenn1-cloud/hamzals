# HUSH · Campus Walkthrough (1:70 → 1:1)

**HUSH — a ceiling that listens.** This revision turns the parametric proto-twin into an immersive, first-person architectural walkthrough. The same HUSH canopy rule (sense → remember → decide → respond → explain) runs live in **four buildings on one campus**. You can look at them as a **1:70 maquette on a plinth**, or step inside at **1:1**.

- **Desktop:** webcam hand tracking (MediaPipe), with mouse and keyboard as a fallback.
- **Meta Quest 3:** an *Enter VR* button, then native **WebXR hand tracking** (controllers work too).
- **No backend, no build step, no install.** It is static files only and runs directly from GitHub Pages.

Experimental Workshop · Assignment 02 · Revision — Hamza Şen

---

## 1 · Publish on GitHub Pages (about 3 minutes)

1. Create a new **public** repository on GitHub, e.g. `hush-vr`.
2. Upload **everything in this folder** (`index.html`, `css/`, `js/`, `.nojekyll`, `README.md`). Keep the folder structure.
   *Web upload:* **Add file → Upload files**, drag the folder contents in, then **Commit**.
3. Go to **Settings → Pages**. Under **Build and deployment**, set *Source* = **Deploy from a branch**, *Branch* = **main**, folder **/ (root)**, then **Save**.
4. After about 1 minute your link is ready: `https://<your-username>.github.io/hush-vr/`

The same HTTPS link works on a desktop computer and in Meta Quest Browser. HTTPS is required for WebXR, the camera and the microphone, and GitHub Pages provides it.

> Libraries are loaded from public CDNs at runtime: three.js r170 (jsDelivr), MediaPipe Tasks Vision 0.10.14 (jsDelivr) and the hand-landmarker model (Google storage). This is why no build is needed.

## 2 · Use it

### Meta Quest 3
1. Turn on hand tracking: **Settings → Movement tracking → Hand tracking**.
2. Open the link in **Meta Quest Browser**.
3. Tap **🎙 Enable microphone** and allow it. Do this *before* VR, because permission prompts are unreliable inside immersive mode.
4. Tap **Enter VR**.

| Action | Hands | Controllers |
|---|---|---|
| Point / select | aim, **pinch** | aim, **trigger** |
| Enter a building on the 1:70 model | pinch the building (or a plaque button) | trigger |
| Teleport | pinch the floor | trigger on the floor |
| Menu | turn your **left palm up** | menu floats above the left controller |
| Move / turn | teleport, or walk in your play space | left stick move · right stick snap-turn |
| Shortcuts | — | **A** hold = voice · **B/Y** model ↔ walk · **X** sound X-ray |

### Desktop · webcam hands
Press **Start · webcam hands** and allow the camera. Hold up one hand with the palm towards the camera.

- **Pinch** = click: enter a building, press a panel button, teleport to the floor
- **Pinch and move** = look around
- **Open palm** = walk forward; move the hand left/right to steer
- **Fist held for 1 s** = switch between the 1:70 model and the 1:1 walk

### Desktop · mouse and keyboard
**Click** a building or the floor · **drag** to look · **WASD/arrows** to walk · **Shift** to run · **M** model ↔ walk · **1–4** go to a building · **P** plaza · **V** hold = your voice · **X** sound X-ray · **L** listen without the canopy · **R** roofs · **G** guide voice · **H** help · **F** fullscreen.

## 3 · What the experience shows (for the jury)

| Place | State of use | What to try | Design question answered |
|---|---|---|---|
| **1:70 model** | all four canopies running live | look down into the roofless buildings: the petals bloom on the maquette | *possibility space*: one rule, different ceilings |
| **01 Library** | quiet study, 16 people, 450 lx | speak: only the module above you opens · *Rule v1* shows flapping | legibility, local response, v1 → v2 |
| **02 Dining Hall** | the original 16 × 10 × 3.6 m hall, lunch rush | **Loud table** · **Listen A/B** (hear the same room without the canopy) | absorption ↑ → reverberation ↓ (audible) |
| **03 Event Hall** | evening, 78 people, no daylight | blue modules = light-limited · **Hub light v3** opens the canopy | the light constraint and revision v3 |
| **04 Voice Lab** | empty pavilion, *your voice is the only input* | stand on the amber ring and speak · **Break sensors** · **Power cut** | sensing, failure behaviour, the safe state |
| **Plaza** | one module at 3.4 : 1 | speak to it: it blooms and glows amber | the module as an object |

**The sound is part of the argument.** Every table is a synthesized, spatialised murmur (HRTF). The reverb is a live cross-fade between a "hard room" tail and a "felt" tail. Its length and level follow the canopy's live RT₆₀ and Sabine absorption. As petals bloom, the room audibly dries up. **Listen A/B** plays the same people in the same room with no canopy.

**Your voice is an input.** The microphone gives a level in dB only (no recording, no speech recognition). Inside a building, that level becomes a voice source at your head position, so the modules above you sense it, remember it (τ), cross T1/T2 with hysteresis and bloom. The amber rings that rise from you show what reaches the sensors. Use **Calibrate** in a quiet moment so that the room tone reads about 40 dB. **Hold: my voice** simulates a raised voice when no microphone is available.

**Every panel is live.** Each building has a dashboard with these values: room level with HUSH vs. the same room without a canopy, canopy effect, RT₆₀, average bloom vs. light cap, darkest desk, comfort (% of people ≤ 65 dB), motor power and motor cycles, plus a 60 s level chart and the module-state bar.

Colours: petals/hubs **grey** rest · **green** absorb · **amber** hush + cue · **blue** light-limited · **violet** queued (power budget) · **red** fallback (dead/lying mic) · **white** safe (power cut). Heads turn **coral** when the level at that person's ear is above 65 dB.

## 4 · Files

```
index.html        UI shell, import map (three.js from CDN)
css/style.css     desktop HUD
js/main.js        app: modes (1:70 / 1:1), travel, picking, desktop + webcam input, HUD, loop
js/world.js       campus, four buildings, furniture, sculpture, studio, sky
js/hush.js        the HUSH rule (same model as the 2D proto-twin), generalised to any room
js/canopy.js      instanced petals, hubs, amber halos, v3 downlights, people, sound X-ray
js/audio.js       procedural babble, RT₆₀-driven reverb, motor hum, birds, microphone level
js/xr.js          WebXR: hand joints, pinch rays, controllers, wrist menu, snap turn
js/handcam.js     MediaPipe HandLandmarker → cursor, pinch, palm, fist
js/ui.js          building dashboards, plaza board, plinth plaque, wrist menu
js/panels.js      canvas-texture panels with buttons
```

## 5 · Troubleshooting

- **No "Enter VR" button:** open the page in Meta Quest Browser over **https** (the GitHub Pages link). A local `file://` copy cannot use WebXR.
- **The canopy does not react to my voice in VR:** enable the microphone on the start page *before* entering VR, then open the palm menu → **Calibrate** while quiet. Or use **Hold: voice** (controller **A**).
- **The webcam does not start:** allow camera access, and make sure that no other app is using the camera. The first load downloads the hand model (about 8 MB).
- **Test locally:** run `python3 -m http.server` in this folder and open `http://localhost:8000` (localhost counts as secure for the camera and microphone).

*Acoustic and lighting coefficients are illustrative, textbook-level values from the proto-twin (Sabine RT₆₀, direct + reverberant field, Lombard effect, EN 12464-1 desk light). This is a design simulation, not a certified calculation.*
