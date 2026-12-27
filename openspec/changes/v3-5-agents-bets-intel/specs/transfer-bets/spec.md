## ADDED Requirements

### Requirement: Director political transfer bets on new signings
The system SHALL allow the director to stake political credibility on up to 2 current-season transfer signings per season via either an immediate-impact single-season bet or a two-season value-growth bet.

#### Scenario: Placing a transfer bet lifts coach sabotage immediately
- **WHEN** the director places a transfer bet on a player signed this season
- **THEN** the bet is recorded as active, board trust rises by 3, and any active coach sabotage benching on that player is immediately lifted

#### Scenario: Winning a growth bet early by selling at a profit
- **WHEN** a player under an active `growth` transfer bet is sold for at least 140% of their purchase cost
- **THEN** the bet immediately settles as won, granting the cross-season Golden Eye aura (`goldenEyeUntilSeason`), a `favor_owner_owe` leverage card, trust, and reputation

#### Scenario: Losing a transfer bet leaves cross-season persistent flop dirt
- **WHEN** a transfer bet reaches its deadline without meeting its target (or the player is sold at a ≥ 25% loss)
- **THEN** the bet settles as lost, deducts trust and reputation, and appends a persistent 3★ flop dirt record that survives seasonal leverage resets into the next season's rival blackmail pool
