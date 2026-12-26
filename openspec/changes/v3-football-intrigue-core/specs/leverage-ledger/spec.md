## ADDED Requirements

### Requirement: Seasonal Leverage Card Ledger
The engine SHALL maintain a per-season leverage ledger (`s.director.leverage`) holding up to 6 active cards of kind `dirt`, `favor`, or `debt`.

#### Scenario: Gain leverage card within cap
- **WHEN** the director uncovers coach kickback evidence via an investigation action or retains a caught mole as an asset
- **THEN** a structured `LeverageCard` (`dirt_kickback` or `dirt_mole_tape`) is added to `s.director.leverage.cards` and recorded in career facts

#### Scenario: Capacity cap protection for debts
- **WHEN** `s.director.leverage.cards` already has 6 cards and a new card is added
- **THEN** the engine replaces the lowest-strength non-debt card (or rejects discarding an unpaid `debt` card) so unpaid debts cannot be silently dropped

#### Scenario: End-of-season full reset
- **WHEN** a season concludes T12 audit/hearing and transitions into the next season via `nextSeason(s)`
- **THEN** all cards in `s.director.leverage.cards` are cleared for the new season while long-term formal commitments remain tracked in `s.world.promises`

### Requirement: Investigation AP Actions and Card-Driven Counters
The engine SHALL provide AP-driven intrigue actions that produce leverage cards and allow spending cards to unlock decisive outcomes in events, negotiations, deadline lines, and board hearings.

#### Scenario: Investigate coach or agent for dirt
- **WHEN** the director spends 1 AP on `apInvestigate(s, scope)` with sufficient staff level
- **THEN** the engine evaluates staff-weighted odds and on success grants a matching `dirt` card (`dirt_kickback`, `dirt_coach_affair`, `dirt_fake_bid`, or `dirt_press_wave`)

#### Scenario: Play leverage card to break deadlock in an event
- **WHEN** an active inbox event matches a held `dirt` or `favor` card and the director picks the leverage-break option
- **THEN** the matched card is consumed and the event resolves with the decisive counter outcome instead of a trade-off penalty
