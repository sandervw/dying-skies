# Dying Skies

Live at [dyingskies.com](https://dyingskies.com)

An infinite, procedurally-generated universe. Every sky is a unique world, and millions of them die every second.

## The experience

You arrive on a black field. Stars fall across it, each one a whole sky waiting to exist. Watch, and they slip past the bottom edge unseen. Every star that falls away unclicked is a sky that no one will ever visit, gone. The homepage keeps the tally: how many skies humanity has *saved*, *destroyed*, and *let die*.

Click a falling star and you save it. Its sky opens around you, generated art, and new stars begin to fall through it. Click again and you fall into the next. There is no end to this. You can traverse skies forever, each born from the one before.

Every sky comes from a 256-bit seed, so the art is fixed and repeatable while the falling stars are always new. Open the same seed twice and you get the same world with a fresh chance to save the stars crossing it. Any sky is a shareable link, so you can hand someone the exact world you found.

Most stars will die.

## The project

Three pieces, each self-contained, integrating over defined contracts, shipped as one Cloudflare Worker.

**Frontend**. The visual layer: seed rendering, routing, interaction, and the counter. Vite and React with a Canvas 2D renderer.

**Backend**. Seed issuance, save verification, the global counters, persistence, and auth. Hono on a Cloudflare Worker, with D1.

**Analytics**. The public breakdown at dyingskies.com/analytics. Observable Framework.

## Deploy

Every merge to main deploys the Worker through Cloudflare Workers Builds.

Each piece carries its own docs; cross-cutting design lives in .docs, and the full concept is in .docs/outline.md.
