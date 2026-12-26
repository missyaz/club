## ADDED Requirements

### Requirement: Three-Round Board Hearing State Machine
The engine SHALL support a three-round closed-door board hearing (`s.director.hearing`) backed by real season facts, evaluating a 0–100 `verdict` score across three sequential charges or motions.

#### Scenario: Annual T12 hearing and verdict tiers
- **WHEN** the director completes all 3 rounds of an `annual` hearing at T12
- **THEN** the hearing settles into one of four outcomes (`mandate` ≥80, `retained` 60–79, `probation` 45–59, `dismissed` <45), adjusts trust/power/audit verdict accordingly, and clears seasonal leverage cards upon advancing season

#### Scenario: Leverage card reversal during hearing
- **WHEN** the director plays a matching `dirt` or `favor` card against a hearing charge
- **THEN** the card is consumed, `verdict` increases by the card's decisive bonus, and side effects (such as penalty-free coach dismissal or coach power drop) apply immediately

### Requirement: Director-Initiated Emergency Impeachment Hearing
The engine SHALL allow the director to proactively convene an emergency board hearing once per season (T05–T11, costing 1 AP) to impeach the incumbent head coach, with severe backlash on failure.

#### Scenario: Successful proactive impeachment
- **WHEN** the director initiates `startImpeachHearing(s)` and finishes 3 rounds with `verdict >= 70`
- **THEN** the incumbent coach is dismissed with €0 severance, coach power is cleared, and board trust increases by +8

#### Scenario: Failed proactive impeachment triggers severe trust backlash
- **WHEN** the director initiates `startImpeachHearing(s)` and finishes 3 rounds with `verdict < 70`
- **THEN** the incumbent coach survives in post, board trust drops by 20, coach power increases by 20, and coach relation drops by 35

#### Scenario: Once-per-season guard
- **WHEN** the director attempts to convene a second proactive impeachment hearing in the same season
- **THEN** the engine rejects the action with a clear reason and consumes no AP
