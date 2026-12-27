## ADDED Requirements

### Requirement: Fake-bid smokescreen to drain direct rivals
The system SHALL allow the director during open transfer windows to spend 1 AP (max 2 per window) to leak a fake rival bid, forcing a direct league rival to overpay and lose real transfer cash and FFP margin, with blowback risk when repeated or with low PR staff.

#### Scenario: Successful fake bid drains a league rival's budget
- **WHEN** the director triggers a fake bid smokescreen during an open transfer window
- **THEN** a direct rival club loses €6M–€15M of real world cash and FFP margin and the event is logged in transfer news

### Requirement: Media tap-up to force target discounts
The system SHALL allow the director during open transfer windows to spend 1 AP (max 2 per window, once per target) to feed media tap-up stories on a transfer target, applying a 15%–20% asking-fee discount in `effectiveAskingFee` while severely damaging seller club diplomacy and risking tapping-up blackmail dirt.

#### Scenario: Media tap-up discounts asking price at diplomatic cost
- **WHEN** the director launches a media tap-up on an available transfer target
- **THEN** `effectiveAskingFee` for that target decreases by 15% (20% with an active informant), seller club relation drops by 22, and the target cannot be tapped up again in the same window

### Requirement: Seasonal insider journalist informant
The system SHALL allow the director to hire an insider transfer journalist once per season for €2M (0 AP) who delivers roundly actionable intelligence briefings, reduces smokescreen blowback risk, reveals rival hidden dirt automatically, and previews market/hijack opportunities.

#### Scenario: Active informant delivers intelligence and reveals hidden coach dirt
- **WHEN** a new round begins while the director has hired the seasonal informant
- **THEN** the informant automatically reveals 1 unrevealed rival dirt card (if present) or uncovers an undervalued/high-potential market target and posts a concise confidential intel brief
