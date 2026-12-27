## ADDED Requirements

### Requirement: Multi-front adversary rotation and board envoy
The system SHALL compute the dominant political adversary (`coach` | `super_agent` | `board_envoy`) from the current season and power dynamics, and SHALL introduce a Board Envoy adversary in Season 2+ when coach-director relations are stable so mid/late-game intrigue stays active.

#### Scenario: Board envoy activates in Season 2+ under stable coach relations
- **WHEN** the save is in Season 2 or later during T03–T09 and the head coach has relation ≥ 60 and power < 65
- **THEN** the board envoy can activate with clout (30–80), eroding board support each round until countered

#### Scenario: Rallying the head coach against the board envoy
- **WHEN** the director spends 1 AP to ally with a supportive head coach (relation ≥ 60) against an active board envoy
- **THEN** the envoy's clout decreases by 25, board seat bias shifts toward the director, and if clout drops to 0 the envoy is ousted with trust and reputation bonuses

#### Scenario: Ousting the board envoy with dirt leverage or senior staff
- **WHEN** the director exposes the board envoy using a `dirt` leverage card (or high-level CFO/Scout evidence for 1 AP)
- **THEN** the envoy is immediately removed from the club, board trust increases, and the envoy no longer penalizes the owner seat in board hearings

### Requirement: Super-agent oligarchs, package deals, and squad pressure
The system SHALL enrich the three existing agencies with distinct super-agent personas, real-time squad influence counts, optional star-plus-deadwood package deals during open windows, and squad-pressure ultimatums when a powerful agency is snubbed.

#### Scenario: Accepting a super-agent package deal
- **WHEN** the window is open and the director accepts a super-agent package deal for a top target
- **THEN** the target receives a 25% discount and relaxed willingness while the director simultaneously absorbs a high-wage bundled client (or incurs a heavy agent debt) and increases agency favor

#### Scenario: Resolving a super-agent squad ultimatum
- **WHEN** an agency controlling ≥ 2 first-team players issues a squad ultimatum
- **THEN** the director SHALL be able to resolve it via €3M appeasement commission, a 0-cost `dirt` leverage counter-play, or hardline refusal (with locker-room penalty and agency favor reset)
