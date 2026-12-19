"""Python-based intelligent command processor for the Smart Wheelchair.

Uses deterministic phrase matching, synonym normalization, and token-overlap
scoring (lightweight for Intel i5-6200U with zero paid APIs or heavy ML runtimes)
to interpret natural-language voice or text commands into structured intents.
"""

from dataclasses import dataclass, asdict
from difflib import SequenceMatcher
import re
from typing import Dict, List, Tuple, Any


@dataclass
class CommandInterpretation:
    raw_text: str
    normalized_text: str
    intent: str
    category: str
    confidence: float
    explanation: str
    phase_required: int
    parameters: Dict[str, Any]

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


INTENT_CATALOG: List[Tuple[str, str, int, List[str], str]] = [
    (
        "EMERGENCY_STOP",
        "SAFETY",
        2,
        ["emergency stop", "e stop", "estop", "brake now", "abort", "panic stop", "freeze"],
        "Immediate safety halt; locks all virtual motor outputs until reset.",
    ),
    (
        "STOP",
        "MOVEMENT",
        2,
        ["stop", "halt", "stand still", "hold", "pause", "brake"],
        "Stop wheelchair locomotion cleanly.",
    ),
    (
        "MOVE_FORWARD",
        "MOVEMENT",
        2,
        ["move forward", "go forward", "forward", "go straight", "ahead", "drive forward"],
        "Engage both rear drive motors forward along the current heading.",
    ),
    (
        "MOVE_BACKWARD",
        "MOVEMENT",
        2,
        ["move backward", "go backward", "backward", "reverse", "back up", "go back"],
        "Engage both rear drive motors in reverse with rear ultrasonic watch.",
    ),
    (
        "TURN_LEFT",
        "MOVEMENT",
        2,
        ["turn left", "go left", "left", "rotate left", "steer left"],
        "Apply differential drive torque to rotate wheelchair counter-clockwise (left).",
    ),
    (
        "TURN_RIGHT",
        "MOVEMENT",
        2,
        ["turn right", "go right", "right", "rotate right", "steer right"],
        "Apply differential drive torque to rotate wheelchair clockwise (right).",
    ),
    (
        "CONVERT_TO_BED",
        "TRANSFORMATION",
        4,
        ["convert to bed", "bed mode", "transform to bed", "recline to bed", "stretch to bed", "lie down"],
        "Initiate mechanical wheelchair-to-bed extension and backrest recline.",
    ),
    (
        "RETURN_TO_WHEELCHAIR",
        "TRANSFORMATION",
        4,
        ["return to wheelchair", "wheelchair mode", "chair mode", "sit up", "convert to chair", "fold back"],
        "Retract bed extension and restore upright wheelchair seating posture.",
    ),
    (
        "SYSTEM_STATUS",
        "DIAGNOSTICS",
        1,
        ["status", "system status", "health", "diagnostics", "battery", "report"],
        "Report current simulation telemetry, safety state, and battery health.",
    ),
]


class CommandProcessor:
    """Natural-language command classifier for wheelchair voice & text input."""

    @staticmethod
    def normalize(text: str) -> str:
        cleaned = re.sub(r"[^a-z0-9\s]", " ", (text or "").lower())
        return re.sub(r"\s+", " ", cleaned).strip()

    def interpret(self, raw_text: str) -> CommandInterpretation:
        normalized = self.normalize(raw_text)
        if not normalized:
            return CommandInterpretation(
                raw_text=raw_text or "",
                normalized_text="",
                intent="UNKNOWN",
                category="INVALID",
                confidence=0.0,
                explanation="Empty command received.",
                phase_required=1,
                parameters={},
            )

        best_match = None
        best_score = 0.0

        for intent, category, phase_req, phrases, explanation in INTENT_CATALOG:
            for phrase in phrases:
                if normalized == phrase:
                    score = 1.0
                elif phrase in normalized:
                    score = 0.92
                else:
                    score = SequenceMatcher(None, normalized, phrase).ratio()
                if score > best_score:
                    best_score = score
                    best_match = (intent, category, phase_req, explanation)

        if best_match is None or best_score < 0.55:
            return CommandInterpretation(
                raw_text=raw_text,
                normalized_text=normalized,
                intent="UNKNOWN",
                category="UNRECOGNIZED",
                confidence=round(best_score, 3),
                explanation=(
                    f"Command '{raw_text}' could not be mapped to a safe wheelchair intent."
                ),
                phase_required=1,
                parameters={},
            )

        intent, category, phase_req, explanation = best_match
        return CommandInterpretation(
            raw_text=raw_text,
            normalized_text=normalized,
            intent=intent,
            category=category,
            confidence=round(best_score, 3),
            explanation=explanation,
            phase_required=phase_req,
            parameters={},
        )
