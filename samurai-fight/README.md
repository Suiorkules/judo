# Samurai fight — 5 s, 1080×1920, 30 fps, 150 frames

`out/samurai-fight.mp4` is the finished film. Everything in it is real-time-style 3D
(Three.js) rendered frame by frame through Remotion. No image or video assets.

The characters and courtyard are original. The look follows the project's toon 3D
viewer: 3-step cel ramp, dark inverted-hull outlines, sunset sky. Blender is not used.

## Run it

```bash
npm install
npm run qc        # numeric animation checks on all frames
npm run audio     # rebuilds public/fight.wav from the animation's events
npm run preview   # 360×640 -> out/preview.mp4
npm run render    # 1080×1920 -> out/samurai-fight.mp4
npm run studio    # scrub frames in Remotion Studio
node scripts/render.mjs stills 17,57,120 1   # single frames -> out/frames/
```

`BROWSER=/path/to/headless-shell` and `GL=angle` override the render browser and
WebGL backend (default: software `swangle`).

## Where to change things

| File | What it holds |
| --- | --- |
| `src/choreography.js` | The fight: clash points, hips, torso, sword and foot keys, hit stops, slow motion |
| `src/combat.js` | Reusable building blocks: `plant`, `run`, `sw`, `hit`, keyframe compiler, rebounds, time warp |
| `src/math.js` | Eased keyframe tracks (`auto`, `stop`, `hit`, `thru`) |
| `src/rig.js` | 20-joint skeleton, two-bone IK, two-handed grip, foot locking |
| `src/fight.js` | Pose of both fighters at any frame, blade-on-blade constraint |
| `src/characters.js` | Skinned low-poly bodies, heads, armour, katanas |
| `src/sim.js` | Headband, hair, sleeve and coat ribbons |
| `src/camera.js` | Shot list and auto-framing |
| `src/effects.js` | Sparks, dust, leaves, sword trails |
| `src/environment.js` | Courtyard and sky |
| `src/renderer.js` | Lights, outlines, motion blur, bloom, impact flash |
| `scripts/audio.mjs` | Synthesized, frame-synced sound |

Frame numbers in `choreography.js` are the output frames. After editing, run
`npm run qc`: it reports detached hands, sliding or unreachable feet, forced pelvis
drops, blades passing through each other and body or arm intersections.

## Swapping in other characters

`buildSamurai(who)` in `src/characters.js` returns `{ group, apply(state) }`, where
`state` is the solved rig (joint positions and rotations, fists, sword). A model with
its own skeleton can be driven by implementing the same `apply`, mapping its bones to
the names in `src/rig.js` and matching the proportions in `L` and `BIND`.

## Stickman version

The same fight with stickman fighters (`src/stickman.js`). Choreography, camera,
effects and sound are shared with the samurai version.

```bash
npm run render:stickman   # writes out/stickman-fight.mp4
```

