## ADDED Requirements

### Requirement: Default Staff Delegation with Manual Override
The engine SHALL default routine administrative workflows (`roster`, `operations`, `medical`) to staff-delegated auto mode (`s.director.delegation`) while allowing the player to toggle any workflow back to manual control at any time.

#### Scenario: Default delegation state on new or migrated saves
- **WHEN** a new career starts or an older save is migrated via `ensureStateV11(s)`
- **THEN** `s.director.delegation` defaults to `{ roster: true, operations: true, medical: true }`

#### Scenario: Toggle delegation off to restore manual controls
- **WHEN** the player toggles a delegation flag via `setDelegation(s, key, false)`
- **THEN** the engine persists the preference on the save, exposes full manual management controls for that subsystem, and leaves underlying operations/availability/medical mechanics intact
