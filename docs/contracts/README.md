# Contracts — deliberately empty

The player speaks three contracts. **None of them is stored here**, and none of them may be copied
here:

| Contract | Path |
| --- | --- |
| Player API — enroll, session, heartbeat, manifest, telemetry | `../digital-signage/docs/contracts/player-api.md` |
| Manifest, `schemaVersion: 3` | `../digital-signage/docs/contracts/manifest-contract.md` |
| Telemetry — proof-of-play, errors, health | `../digital-signage/docs/contracts/telemetry-contract.md` |

Three players already read them — Android, LG and, through the LG core, this one. A copy in a
player's repository is the one nobody updates when the server changes, and the symptom is two screens
in one room playing different content.

## What may live here

Notes about *this player's* use of a contract — how a header survives `tizen.download`, for instance
— written as a note that points at the contract section it qualifies, never as a restatement.
