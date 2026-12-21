> [Meng To · upstream guide](https://github.com/MengTo/Skills/blob/e822e1e038c94172ed35ecf986c81249795bb7a8/agent-skills/game-development/build-game-audio-feedback/SKILL.md) · [MIT](../../LICENSE-MengTo.txt)
> Reference material from another project. Its paths, tools, permissions and workflow choices belong to that project.

# Build Game Audio Feedback

Use audio to confirm player intent and combat state, not to add constant noise.

## Map feedback

Assign distinct cues for input accepted, windup, contact, block, miss, damage, interrupt, pickup, warning, death, and objective completion. Define priority so critical feedback remains audible during crowded encounters.

## Build for browsers

Unlock audio from a user gesture, respect mute/volume settings, release completed nodes, cap simultaneous voices, and provide subtitles or visual equivalents for meaningful cues. Change music by state with controlled transitions rather than restarts.

## Verify

Test first interaction, rapid actions, pause, tab/background return, mobile, muted state, and reduced motion/accessibility. Check memory and console health after a representative session.
