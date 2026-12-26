## ADDED Requirements

### Requirement: Five-Slot Political Transfer Proposal Desk
During open transfer windows (T03, T04, T08), the engine SHALL generate and cache up to 5 politically tagged transfer proposals (`coach_pick`, `scout_gem`, `owner_wish`, `agent_bundle`, `squad_cleanse`) tied to real database players and prestige constraints.

#### Scenario: Deterministic window proposal generation
- **WHEN** a transfer window opens at T03, T04, or T08
- **THEN** `ensurePoliticalProposals(s)` builds a window-cached dossier set containing distinct political sponsors and clears stale proposals when the window changes

#### Scenario: Political response consequences
- **WHEN** the director explicitly approves, investigates, or rejects a proposal on the proposal desk
- **THEN** approving opens negotiation/listing with sponsor stakes, investigating consumes 1 AP with a chance to yield a relevant `dirt` card, and rejecting applies the sponsor's immediate political reaction (e.g., coach relation or owner trust change) and marks the proposal decided
