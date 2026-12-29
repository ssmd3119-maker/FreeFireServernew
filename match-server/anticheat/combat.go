package anticheat

import (
	"fmt"
	"math"
	"time"
)

// maxReportedDamage is the largest single hit accepted from a client.
const maxReportedDamage = 2000

// CombatDetector validates hit events, damage magnitudes, weapon ranges, and life states.
type CombatDetector struct{}

// NewCombatDetector creates a new CombatDetector.
func NewCombatDetector() *CombatDetector {
	return &CombatDetector{}
}

// ValidateHit validates a cmd 106 (RUDP_TAKE_DAMAGE) event.
func (d *CombatDetector) ValidateHit(attackerID, victimID uint64, attackerPos, victimPos Vec3, weaponID uint32, reportedDamage uint16, bodyPart uint8, isAttackerAlive, isVictimAlive bool) (*DetectionSignal, uint16) {
	now := time.Now()

	// 1. Check if attacker is dead
	if !isAttackerAlive {
		return &DetectionSignal{
			Type:       CheatCombatInvalid,
			Score:      65.0,
			Confidence: 0.90,
			Reason:     fmt.Sprintf("Attacker (id=%d) attempted to deal damage while dead", attackerID),
			Evidence: map[string]interface{}{
				"attacker_id": attackerID,
				"victim_id":   victimID,
				"damage":      reportedDamage,
			},
			Timestamp: now,
		}, 0
	}

	// 2. Check distance between attacker and victim
	dist := math.Sqrt(attackerPos.Distance(victimPos))

	// Max range check per weapon class
	maxAllowedDistance := 500.0 // Default maximum world combat distance
	switch weaponClassOf(weaponID) {
	case classMelee:
		maxAllowedDistance = 12.0 // 2.5 m reach, plus what both players run during the round trip
	case classShotgun:
		maxAllowedDistance = 120.0
	case classSniper:
		maxAllowedDistance = 800.0
	}

	if dist > maxAllowedDistance {
		return &DetectionSignal{
			Type:       CheatCombatInvalid,
			Score:      75.0,
			Confidence: 0.94,
			Reason:     fmt.Sprintf("Weapon range violation: weapon %d hit at %.1fm (max allowed: %.1fm)", weaponID, dist, maxAllowedDistance),
			Evidence: map[string]interface{}{
				"weapon_id":    weaponID,
				"distance":     dist,
				"max_allowed":  maxAllowedDistance,
				"attacker_pos": attackerPos,
				"victim_pos":   victimPos,
			},
			Timestamp: now,
		}, 0
	}

	// 3. Impossible damage value validation
	// The client reports the damage before the victim's HP limits it: normal headshots arrive as 1100.
	if reportedDamage > maxReportedDamage {
		return &DetectionSignal{
			Type:       CheatCombatInvalid,
			Score:      90.0,
			Confidence: 0.99,
			Reason:     fmt.Sprintf("Impossible single-hit damage magnitude: %d HP (max possible: %d HP)", reportedDamage, maxReportedDamage),
			Evidence: map[string]interface{}{
				"reported_dmg": reportedDamage,
				"weapon_id":    weaponID,
				"body_part":    bodyPart,
			},
			Timestamp: now,
		}, 0 // Nullify damage
	}

	return nil, reportedDamage
}
