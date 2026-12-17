# Castle Raid and Castle Defense artwork

## [Defense card illustrations](public/defenses.webp)

Generated with the built-in ImageGen tool and exported as one local WebP atlas. The four quadrants supply the illustrated cards, lineup thumbnails and active encounter badge. Labels and numbers are live UI elements. The generation prompt follows.

> Use case: stylized-concept. Asset type: a single 3:2 landscape fantasy videogame illustration ATLAS cut precisely into a 2 by 2 grid of equal FULL-BLEED individual landscape PAINTINGS, no gutters, no margins between quadrants. ONE image holding 4 distinct environment key art illustrations for a very polished dark medieval fantasy territory strategy game. No text, no borders. Each of the FOUR quadrants must meet exactly along the straight vertical and horizontal halfway lines of the canvas. Each rectangle will be cropped to a wide vignette for a defense card. Each is an epic cinematic slightly low-angle CLOSEUP depicting one distinct easy-to-read fantasy character with a strong silhouette dominating the middle horizontal band; each main focal point or face centered both vertically and horizontally in its quadrant (do not crop heads). Gorgeous illustrative digital oil paint with visible crisp energetic textured brushstrokes, atmospheric directional rim light, steel, charcoal shadows, warm torchlight, an air of mystery. Four distinct, jewel-toned but muted color schemes. Not photoreal.
> TOP LEFT: REACH. Rich deep teal and cool cyan palette. Closeup of a mysterious teal hooded sentinel, a shadowed face with glints of eyes, stationed high on a rocky medieval watchtower, quiver on their back, archery silhouette, storm and distant castle spires.
> TOP RIGHT: CONVERSATION. Warm copper, rust and fiery orange. A company of iron guards in enclosed crested helmets with bright sunlit edges above interlocked round bronze shields marching beneath bold russet banners at the entrance to a stone gatehouse. One large central helmet dominates, several smaller on both sides.
> BOTTOM LEFT: SIGNAL. Mysterious amethyst and dusky violet. A regal, powerful crowned antlered dark sorcerer with purple eyes, in weathered silver armour with pronounced antlers lit by forked violet lightning between his antlers, palm raised with hovering violet orb. Night castle battlements.
> BOTTOM RIGHT: MOMENTUM. Twilight cobalt and icy blue palette. Fast-moving galloping armoured knight on a dark horse wearing a fluttering royal blue cape and silver winged helmet, wind streaks, facing left in profile, dynamic, prominent face of horse and helmeted head in middle.
> Aim for pristine professional collectible card illustration quality. A cinematic, clear focal point at small sizes. Deep value contrast with luminous edges. ABSOLUTELY NO borders, frame, UI, divider lines, text, letters, numbers, symbols, logos, typography, modern objects, or titles. All four landscapes extend edge to edge.

## Frontier battlefields and combatants

The [raid session](src/raid/session.ts) opens a [Three.js scene](src/raid/live/scene.ts) when combat starts. The field and its actors are live WebGL 2 geometry. A transparent [Canvas layer](src/raid/draw.ts) keeps the reticle, hostile bolt outlines, damage labels and impact accents readable over the action. Health bars and controls use HTML. The world map stops rendering while the fight is open.

- The simulation's 1536 × 1024 plane projects to the ground at Y = 0. X is centered at 768 and Z is (screen Y − 512) / 0.8. Camera parallax scales with height so input stays aligned with the walkable ground. [Attack markers](src/raid/live/marks.ts) use the simulation's unscaled radii, angles and remaining windup time.
- [Field placement](src/raid/live/scenery.js) is seeded. The [terrain](src/raid/live/land.ts) uses ground albedo with stone inlays and instances of the Frontier models. A sun depth map and an overhead height map are built on room entry. A separate shadow pass tracks animated fighters every frame. [Grass and cloth](src/raid/live/meadow.ts) react to wind. [Local lights](src/raid/live/light.ts) illuminate nearby surfaces as projectiles pass. The [effects pass](src/raid/live/effects.ts) includes drifting embers, footsteps, dodge trails and the Stag King's ward.
- The [rig builder](src/raid/live/rig.js) supplies the joint hierarchy for all four roles. [Actors](src/raid/live/actors.ts) combine the armor, weapon and cloth into a single skinned mesh per combatant. Armor vertices have one joint each. Characters of one role share geometry and own separate skeletons. [Animation](src/raid/live/motion.ts) derives stride from distance, turns hips and torso separately, and times anticipation and follow-through from the attack state. Add new gear to a joint in the rig and keep animation data out of saves and server replays.
- Smaller touch targets use fewer grass clumps and smaller shadow maps. Sustained slow frames lower internal resolution without moving the controls. Reduced motion disables decorative motion, parallax and hit flashes while retaining attack indicators. On WebGL loss the running encounter stays in memory and switches to Canvas. A fresh raid attempts WebGL again.

## Rebuilding the artwork

Normal builds use the files in [src/raid/art](src/raid/art). The optional local tool uses Playwright Chromium with network requests blocked. Run `npm run art:raid` to regenerate all groups or select one group.

| Command | Output |
| --- | --- |
| `npm run art:raid -- soil` | Three ground textures for live rendering, with no figures or buildings |
| `npm run art:raid -- fields` | Preview and fallback images for Gatehouse, Banner Pass and Crown Rise |
| `npm run art:raid -- actors` | Four fallback sheets with eight facings, shared shadow sheet and matching `rects.json` |

With the production preview running, use `npm run test:raid-graphics` in a WebGL 2 browser to test live rendering, context loss, recovery, restart and reduced motion. Use `npm run test:frames` to report the active renderer and frame intervals.
