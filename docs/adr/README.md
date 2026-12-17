# Decisions

Two levels, two homes — the same split as `Digital-Signage-LG`.

## Platform decisions — in `digital-signage`

Anything that touches the backend, a contract, or another player belongs in
`../digital-signage/docs/adr/`.

The decision that creates this repository is **ADR-018: Samsung Tizen player on the LG player's
core**. While it is a proposal it lives here, as `propozim-ADR-018-samsung-tizen-player.md`. Once the
owner accepts it, it moves to `../digital-signage/docs/adr/ADR-018-samsung-tizen-player.md`, and this
line becomes the pointer.

It builds on ADR-017 (LG), and reads three earlier decisions this way:

| Decision | What it means for Samsung |
| --- | --- |
| ADR-001 — offline-first | holds on panels. On consumer TVs it depends on SAM-002: Tizen's file APIs are public, unlike LG TV's |
| ADR-003 — the zone is the unit of playback | unchanged. Decoders are budgeted through the shared `DecoderArbiter`, starting at 1 |
| ADR-005 — credential audiences | as amended by ADR-017: no hardware seal, revocation is the control, until Key Manager is proven |

## Player-internal decisions — here

Numbered `ADR-SAM-001`, `ADR-SAM-002`, … for choices inside this player that are hard to reverse:
the storage layout under `wgt-private`, the atomic-write strategy, the package id.

A decision that changes the shared core belongs in the LG repository, which owns that core. A decision
that changes the backend, a contract or another player belongs in `digital-signage`.

Format: Status · Context · Decision · Consequences · Alternatives considered · Related documents.
