"""Authoritative state container for the Smart Wheelchair software simulation.

Supports full software-simulated differential-drive kinematics, 4-channel virtual
ultrasonic obstacle detection with automatic safety stopping, Emergency Stop
interlocking, and mechanical wheelchair-to-bed transformation state tracking.
"""

from copy import deepcopy
from datetime import datetime, timezone
import math
from threading import Lock
from typing import Any, Dict, List, Optional, Tuple

from backend.config import PROJECT_METADATA, WHEELCHAIR_SPECS
from backend.hardware.interface import WheelchairHardwareInterface


DEFAULT_OBSTACLES: List[Dict[str, Any]] = [
    {"id": "obs_front", "label": "Forward Crate", "x": 0.0, "z": 2.45, "radius": 0.34, "height": 0.65},
    {"id": "obs_left", "label": "Lab Pillar Left", "x": 1.85, "z": 1.15, "radius": 0.28, "height": 0.85},
    {"id": "obs_rear", "label": "Rear Barrier", "x": -0.55, "z": -2.35, "radius": 0.32, "height": 0.60},
]

# Local-frame sensor mounts: (name, local_x, local_z, yaw_offset_deg)
ULTRASONIC_MOUNTS: List[Tuple[str, float, float, float]] = [
    ("front_left_cm", 0.20, 0.30, 14.0),
    ("front_center_cm", 0.00, 0.25, 0.0),
    ("front_right_cm", -0.20, 0.30, -14.0),
    ("rear_cm", 0.00, -0.25, 180.0),
]

MAX_SENSOR_RANGE_CM = 240.0
SENSOR_HALF_CONE_RAD = math.radians(24.0)


class WheelchairSimulationState:
    """Thread-safe state store for the simulated smart wheelchair."""

    def __init__(self, hardware: WheelchairHardwareInterface) -> None:
        self._lock = Lock()
        self._hardware = hardware
        self._state = self._build_initial_state()
        self._recompute_sensors_locked()

    def _build_initial_state(self) -> Dict[str, Any]:
        hw_status = self._hardware.get_status()
        now_iso = datetime.now(timezone.utc).isoformat()
        return {
            "project": deepcopy(PROJECT_METADATA),
            "specs": deepcopy(WHEELCHAIR_SPECS),
            "mode": "WHEELCHAIR",
            "movement": {
                "status": "IDLE",
                "direction": "NONE",
                "speed_mps": 0.0,
                "target_speed_mps": WHEELCHAIR_SPECS["default_speed_mps"],
                "angular_rps": 0.0,
                "wheel_rpm_left": 0.0,
                "wheel_rpm_right": 0.0,
                "position": {"x": 0.0, "y": 0.0, "z": 0.0},
                "heading_deg": 0.0,
            },
            "obstacles": deepcopy(DEFAULT_OBSTACLES),
            "sensors": {
                "front_left_cm": MAX_SENSOR_RANGE_CM,
                "front_center_cm": MAX_SENSOR_RANGE_CM,
                "front_right_cm": MAX_SENSOR_RANGE_CM,
                "rear_cm": MAX_SENSOR_RANGE_CM,
                "safety_distance_cm": WHEELCHAIR_SPECS["default_safety_distance_cm"],
                "obstacle_detected": False,
                "obstacle_direction": None,
                "warning_level": "CLEAR",
                "warning_message": "Path clear",
                "closest_obstacle_cm": MAX_SENSOR_RANGE_CM,
            },
            "safety": {
                "status": "NOMINAL",
                "emergency_stop": False,
                "motion_locked": False,
                "hardware_mode": "SOFTWARE_SIMULATION"
                if not hw_status.is_physical_hardware
                else "HARDWARE_CONNECTED",
            },
            "battery": {
                "percentage": 92.0,
                "voltage_v": 25.4,
                "current_a": 1.2,
                "temperature_c": 29.5,
                "status": "OPTIMAL",
            },
            "transformation": {
                "progress": 0.0,
                "target_progress": 0.0,
                "state": "CHAIR_LOCKED",
                "backrest_angle_deg": 100.0,
                "seat_extension_m": 0.0,
                "footrest_angle_deg": 75.0,
            },
            "ai": {
                "last_command": "--",
                "interpretation": "All simulation subsystems ready (Movement, Sensors, Bed Mode, Demo)",
                "intent": "SYSTEM_READY",
                "confidence": 1.0,
                "source": "SYSTEM",
                "timestamp": now_iso,
            },
            "phase": {
                "active_phase": 4,
                "label": "Full Simulation Suite (Movement, Obstacles, Bed Mode, Demo)",
                "features": {
                    "3d_wheelchair_model": True,
                    "engineering_dashboard": True,
                    "rest_api_telemetry": True,
                    "hardware_abstraction_layer": True,
                    "voice_and_movement": True,
                    "obstacle_detection": True,
                    "bed_transformation": True,
                    "test_suite_runner": True,
                },
            },
            "updated_at": now_iso,
        }

    @staticmethod
    def _compute_wheel_rpms(linear_mps: float, angular_rps: float) -> Tuple[float, float]:
        """Compute left and right rear drive wheel RPMs for differential drive."""
        radius = WHEELCHAIR_SPECS["rear_wheel_radius_m"]
        track = WHEELCHAIR_SPECS["track_width_m"]
        v_left = linear_mps - angular_rps * (track * 0.5)
        v_right = linear_mps + angular_rps * (track * 0.5)
        circumference = 2.0 * math.pi * radius
        return round((v_left / circumference) * 60.0, 1), round((v_right / circumference) * 60.0, 1)

    @staticmethod
    def _compute_turn_rate(target_speed_mps: float) -> float:
        """Map target speed setpoint to smooth angular turn velocity (rad/s)."""
        return round(0.55 + target_speed_mps * 0.85, 3)

    def _apply_drive_locked(self, direction: str, status: str, linear_mps: float, angular_rps: float) -> None:
        self._hardware.send_drive_command(linear_mps, angular_rps)
        rpm_l, rpm_r = self._compute_wheel_rpms(linear_mps, angular_rps)
        self._state["movement"]["direction"] = direction
        self._state["movement"]["status"] = status
        self._state["movement"]["speed_mps"] = round(linear_mps, 3)
        self._state["movement"]["angular_rps"] = round(angular_rps, 3)
        self._state["movement"]["wheel_rpm_left"] = rpm_l
        self._state["movement"]["wheel_rpm_right"] = rpm_r
        self._state["battery"]["current_a"] = round(
            1.2 + abs(linear_mps) * 4.5 + abs(angular_rps) * 2.2, 2
        )

    def _recompute_sensors_locked(self) -> None:
        """Compute 4-channel ultrasonic distances in world XZ space."""
        pos = self._state["movement"]["position"]
        wx, wz = float(pos["x"]), float(pos["z"])
        heading = math.radians(float(self._state["movement"]["heading_deg"]))
        cos_h = math.cos(heading)
        sin_h = math.sin(heading)
        bound = WHEELCHAIR_SPECS["arena_half_extent_m"] + 0.4  # virtual lab wall slightly beyond arena line
        safety_cm = float(self._state["sensors"]["safety_distance_cm"])

        readings: Dict[str, float] = {}

        for key, lx, lz, yaw_deg in ULTRASONIC_MOUNTS:
            # Sensor origin in world coordinates (+Z forward rotated by heading)
            sx = wx + lx * cos_h + lz * sin_h
            sz = wz - lx * sin_h + lz * cos_h
            beam_angle = heading + math.radians(yaw_deg)
            dx = math.sin(beam_angle)
            dz = math.cos(beam_angle)

            min_dist_m = MAX_SENSOR_RANGE_CM / 100.0

            # Distance to virtual lab boundary walls
            for axis_val, axis_dir in ((sx, dx), (sz, dz)):
                if abs(axis_dir) > 1e-6:
                    t_wall = ((bound - axis_val) / axis_dir) if axis_dir > 0 else ((-bound - axis_val) / axis_dir)
                    if 0.0 <= t_wall < min_dist_m:
                        min_dist_m = t_wall

            # Distance to circular obstacles within ultrasonic beam cone
            for obs in self._state["obstacles"]:
                ox = float(obs["x"]) - sx
                oz = float(obs["z"]) - sz
                center_dist = math.hypot(ox, oz)
                obs_r = float(obs.get("radius", 0.3))
                if center_dist <= obs_r:
                    min_dist_m = 0.0
                    break
                proj = ox * dx + oz * dz
                if proj <= 0.0:
                    continue
                perp = abs(ox * dz - oz * dx)
                # Cone spread expands with distance plus obstacle radius
                cone_limit = obs_r + proj * math.tan(SENSOR_HALF_CONE_RAD)
                if perp <= cone_limit:
                    surface_dist = max(0.0, proj - obs_r)
                    if surface_dist < min_dist_m:
                        min_dist_m = surface_dist

            readings[key] = round(min(MAX_SENSOR_RANGE_CM, min_dist_m * 100.0), 1)

        front_min = min(readings["front_left_cm"], readings["front_center_cm"], readings["front_right_cm"])
        rear_min = readings["rear_cm"]
        closest = min(front_min, rear_min)

        if closest <= safety_cm:
            warning_level = "DANGER"
            detected = True
            direction = "FRONT" if front_min <= rear_min else "REAR"
            msg = f"Obstacle within {round(closest)} cm ({direction.lower()} safety threshold {round(safety_cm)} cm)"
        elif closest <= safety_cm * 1.75:
            warning_level = "CAUTION"
            detected = False
            direction = "FRONT" if front_min <= rear_min else "REAR"
            msg = f"Obstacle approaching at {round(closest)} cm ({direction.lower()})"
        else:
            warning_level = "CLEAR"
            detected = False
            direction = None
            msg = "Path clear"

        self._state["sensors"].update(
            {
                **readings,
                "obstacle_detected": detected,
                "obstacle_direction": direction,
                "warning_level": warning_level,
                "warning_message": msg,
                "closest_obstacle_cm": round(closest, 1),
            }
        )

    def _is_direction_blocked_by_obstacle_locked(self, intent: str) -> Optional[Tuple[str, float]]:
        """Check if intended linear travel direction is within safety threshold."""
        sensors = self._state["sensors"]
        safety_cm = float(sensors["safety_distance_cm"])
        if intent == "MOVE_FORWARD":
            front_min = min(sensors["front_left_cm"], sensors["front_center_cm"], sensors["front_right_cm"])
            if front_min <= safety_cm:
                return "FRONT", front_min
        elif intent == "MOVE_BACKWARD":
            if sensors["rear_cm"] <= safety_cm:
                return "REAR", sensors["rear_cm"]
        return None

    def _update_transformation_metrics_locked(self, progress: float) -> None:
        p = max(0.0, min(1.0, float(progress)))
        t = self._state["transformation"]
        t["progress"] = round(p, 3)
        t["backrest_angle_deg"] = round(100.0 + p * 80.0, 1)  # 100° seated -> 180° flat
        t["seat_extension_m"] = round(p * 0.16, 3)
        t["footrest_angle_deg"] = round(75.0 + p * 105.0, 1)  # 75° down -> 180° flat

        if p <= 0.001:
            self._state["mode"] = "WHEELCHAIR"
            t["state"] = "CHAIR_LOCKED"
        elif p >= 0.999:
            self._state["mode"] = "BED"
            t["state"] = "BED_LOCKED"
        elif t["target_progress"] > p:
            self._state["mode"] = "TRANSFORMING_TO_BED"
            t["state"] = "EXTENDING_TO_BED"
        else:
            self._state["mode"] = "TRANSFORMING_TO_WHEELCHAIR"
            t["state"] = "RETRACTING_TO_CHAIR"

    def get_snapshot(self) -> Dict[str, Any]:
        with self._lock:
            return deepcopy(self._state)

    def reset(self) -> Dict[str, Any]:
        with self._lock:
            if hasattr(self._hardware, "release_emergency_stop"):
                self._hardware.release_emergency_stop()
            self._hardware.send_drive_command(0.0, 0.0)
            self._hardware.set_bed_actuator_target(0.0)
            self._state = self._build_initial_state()
            self._recompute_sensors_locked()
            return deepcopy(self._state)

    def update_ai_status(
        self,
        raw_command: str,
        interpretation: str,
        intent: str,
        confidence: float,
        source: str = "TEXT",
    ) -> Dict[str, Any]:
        with self._lock:
            now_iso = datetime.now(timezone.utc).isoformat()
            self._state["ai"] = {
                "last_command": raw_command,
                "interpretation": interpretation,
                "intent": intent,
                "confidence": round(float(confidence), 3),
                "source": source,
                "timestamp": now_iso,
            }
            self._state["updated_at"] = now_iso
            return deepcopy(self._state)

    def set_target_speed(self, speed_mps: float) -> Dict[str, Any]:
        max_speed = WHEELCHAIR_SPECS["max_speed_mps"]
        clamped = round(max(0.1, min(max_speed, float(speed_mps))), 2)
        with self._lock:
            self._state["movement"]["target_speed_mps"] = clamped
            if (
                not self._state["safety"]["emergency_stop"]
                and not self._state["safety"]["motion_locked"]
                and self._state["mode"] == "WHEELCHAIR"
            ):
                direction = self._state["movement"]["direction"]
                if direction == "FORWARD":
                    self._apply_drive_locked("FORWARD", "MOVING_FORWARD", clamped, 0.0)
                elif direction == "BACKWARD":
                    self._apply_drive_locked("BACKWARD", "MOVING_BACKWARD", -clamped, 0.0)
                elif direction == "LEFT":
                    self._apply_drive_locked("LEFT", "TURNING_LEFT", 0.0, self._compute_turn_rate(clamped))
                elif direction == "RIGHT":
                    self._apply_drive_locked("RIGHT", "TURNING_RIGHT", 0.0, -self._compute_turn_rate(clamped))
            self._state["updated_at"] = datetime.now(timezone.utc).isoformat()
            return deepcopy(self._state)

    def set_safety_distance(self, distance_cm: float) -> Dict[str, Any]:
        min_d = WHEELCHAIR_SPECS["min_safety_distance_cm"]
        max_d = WHEELCHAIR_SPECS["max_safety_distance_cm"]
        clamped = round(max(min_d, min(max_d, float(distance_cm))), 1)
        with self._lock:
            self._state["sensors"]["safety_distance_cm"] = clamped
            self._recompute_sensors_locked()
            # Trigger immediate obstacle stop if currently driving into newly enlarged safety zone
            dir_now = self._state["movement"]["direction"]
            intent_map = {"FORWARD": "MOVE_FORWARD", "BACKWARD": "MOVE_BACKWARD"}
            if dir_now in intent_map:
                blocked = self._is_direction_blocked_by_obstacle_locked(intent_map[dir_now])
                if blocked:
                    zone, dist_cm = blocked
                    self._apply_drive_locked("NONE", "OBSTACLE_STOP", 0.0, 0.0)
                    self._state["ai"]["interpretation"] = (
                        f"AUTOMATIC SAFETY STOP: {zone} obstacle at {dist_cm} cm (limit {clamped} cm)."
                    )
            self._state["updated_at"] = datetime.now(timezone.utc).isoformat()
            return deepcopy(self._state)

    def add_obstacle(self, x: float, z: float, radius: float = 0.34, label: str = "Virtual Obstacle") -> Dict[str, Any]:
        bound = WHEELCHAIR_SPECS["arena_half_extent_m"]
        ox = round(max(-bound, min(bound, float(x))), 2)
        oz = round(max(-bound, min(bound, float(z))), 2)
        rad = round(max(0.15, min(0.8, float(radius))), 2)
        with self._lock:
            idx = len(self._state["obstacles"]) + 1
            self._state["obstacles"].append(
                {"id": f"obs_{idx}", "label": label, "x": ox, "z": oz, "radius": rad, "height": 0.65}
            )
            self._recompute_sensors_locked()
            self._state["updated_at"] = datetime.now(timezone.utc).isoformat()
            return deepcopy(self._state)

    def clear_obstacles(self) -> Dict[str, Any]:
        with self._lock:
            self._state["obstacles"] = []
            self._recompute_sensors_locked()
            self._state["updated_at"] = datetime.now(timezone.utc).isoformat()
            return deepcopy(self._state)

    def reset_default_obstacles(self) -> Dict[str, Any]:
        with self._lock:
            self._state["obstacles"] = deepcopy(DEFAULT_OBSTACLES)
            self._recompute_sensors_locked()
            self._state["updated_at"] = datetime.now(timezone.utc).isoformat()
            return deepcopy(self._state)

    def sync_pose_and_check_safety(self, x: float, z: float, heading_deg: float) -> Dict[str, Any]:
        """Update authoritative pose from frontend 60fps loop and enforce obstacle safety."""
        bound = WHEELCHAIR_SPECS["arena_half_extent_m"]
        with self._lock:
            self._state["movement"]["position"]["x"] = round(max(-bound, min(bound, float(x))), 4)
            self._state["movement"]["position"]["z"] = round(max(-bound, min(bound, float(z))), 4)
            self._state["movement"]["heading_deg"] = round(((float(heading_deg) + 180.0) % 360.0) - 180.0, 2)
            self._recompute_sensors_locked()

            dir_now = self._state["movement"]["direction"]
            intent_map = {"FORWARD": "MOVE_FORWARD", "BACKWARD": "MOVE_BACKWARD"}
            if dir_now in intent_map:
                blocked = self._is_direction_blocked_by_obstacle_locked(intent_map[dir_now])
                if blocked:
                    zone, dist_cm = blocked
                    self._apply_drive_locked("NONE", "OBSTACLE_STOP", 0.0, 0.0)
                    now_iso = datetime.now(timezone.utc).isoformat()
                    self._state["ai"] = {
                        "last_command": self._state["ai"]["last_command"],
                        "interpretation": f"AUTOMATIC SAFETY STOP: {zone} obstacle detected at {dist_cm} cm.",
                        "intent": "OBSTACLE_STOP",
                        "confidence": 1.0,
                        "source": "ULTRASONIC_SAFETY",
                        "timestamp": now_iso,
                    }

            self._state["updated_at"] = datetime.now(timezone.utc).isoformat()
            return deepcopy(self._state)

    def set_transformation_progress(self, progress: float) -> Dict[str, Any]:
        with self._lock:
            self._update_transformation_metrics_locked(progress)
            self._state["updated_at"] = datetime.now(timezone.utc).isoformat()
            return deepcopy(self._state)

    def execute_intent(
        self,
        intent: str,
        raw_command: str,
        explanation: str,
        confidence: float,
        source: str = "TEXT",
    ) -> Tuple[Dict[str, Any], bool, bool]:
        """Execute movement, transformation, and safety intents with strict safety checks."""
        with self._lock:
            now_iso = datetime.now(timezone.utc).isoformat()
            self._recompute_sensors_locked()

            if intent == "EMERGENCY_STOP":
                self._hardware.trigger_emergency_stop()
                self._state["safety"]["emergency_stop"] = True
                self._state["safety"]["motion_locked"] = True
                self._state["safety"]["status"] = "EMERGENCY_STOP"
                self._apply_drive_locked("NONE", "EMERGENCY_STOP", 0.0, 0.0)
                self._state["ai"] = {
                    "last_command": raw_command,
                    "interpretation": "EMERGENCY STOP ACTIVATED: All virtual motors halted and locked until reset.",
                    "intent": intent,
                    "confidence": round(float(confidence), 3),
                    "source": source,
                    "timestamp": now_iso,
                }
                self._state["updated_at"] = now_iso
                return deepcopy(self._state), True, False

            if intent == "STOP":
                self._hardware.send_drive_command(0.0, 0.0)
                locked = self._state["safety"]["emergency_stop"] or self._state["safety"]["motion_locked"]
                self._apply_drive_locked("NONE", "EMERGENCY_STOP" if locked else "IDLE", 0.0, 0.0)
                note = (
                    "Wheelchair halted. Emergency Stop lock remains active until Reset State."
                    if locked
                    else explanation
                )
                self._state["ai"] = {
                    "last_command": raw_command,
                    "interpretation": note,
                    "intent": intent,
                    "confidence": round(float(confidence), 3),
                    "source": source,
                    "timestamp": now_iso,
                }
                self._state["updated_at"] = now_iso
                return deepcopy(self._state), True, False

            # Safety lock check for both movement and transformation
            if self._state["safety"]["emergency_stop"] or self._state["safety"]["motion_locked"]:
                if intent in {
                    "MOVE_FORWARD",
                    "MOVE_BACKWARD",
                    "TURN_LEFT",
                    "TURN_RIGHT",
                    "CONVERT_TO_BED",
                    "RETURN_TO_WHEELCHAIR",
                }:
                    self._hardware.send_drive_command(0.0, 0.0)
                    self._apply_drive_locked("NONE", "EMERGENCY_STOP", 0.0, 0.0)
                    self._state["ai"] = {
                        "last_command": raw_command,
                        "interpretation": "SAFETY LOCK: Action blocked while Emergency Stop is active. Click Reset State to resume.",
                        "intent": intent,
                        "confidence": round(float(confidence), 3),
                        "source": source,
                        "timestamp": now_iso,
                    }
                    self._state["updated_at"] = now_iso
                    return deepcopy(self._state), False, True

            # Wheelchair <-> Bed Transformations
            if intent == "CONVERT_TO_BED":
                self._apply_drive_locked("NONE", "IDLE", 0.0, 0.0)
                self._hardware.set_bed_actuator_target(1.0)
                self._state["transformation"]["target_progress"] = 1.0
                if self._state["transformation"]["progress"] < 0.999:
                    self._state["mode"] = "TRANSFORMING_TO_BED"
                    self._state["transformation"]["state"] = "EXTENDING_TO_BED"
                else:
                    self._state["mode"] = "BED"
                    self._state["transformation"]["state"] = "BED_LOCKED"
                self._state["battery"]["current_a"] = 4.8
                self._state["ai"] = {
                    "last_command": raw_command,
                    "interpretation": explanation,
                    "intent": intent,
                    "confidence": round(float(confidence), 3),
                    "source": source,
                    "timestamp": now_iso,
                }
                self._state["updated_at"] = now_iso
                return deepcopy(self._state), True, False

            if intent == "RETURN_TO_WHEELCHAIR":
                self._apply_drive_locked("NONE", "IDLE", 0.0, 0.0)
                self._hardware.set_bed_actuator_target(0.0)
                self._state["transformation"]["target_progress"] = 0.0
                if self._state["transformation"]["progress"] > 0.001:
                    self._state["mode"] = "TRANSFORMING_TO_WHEELCHAIR"
                    self._state["transformation"]["state"] = "RETRACTING_TO_CHAIR"
                else:
                    self._state["mode"] = "WHEELCHAIR"
                    self._state["transformation"]["state"] = "CHAIR_LOCKED"
                self._state["battery"]["current_a"] = 4.2
                self._state["ai"] = {
                    "last_command": raw_command,
                    "interpretation": explanation,
                    "intent": intent,
                    "confidence": round(float(confidence), 3),
                    "source": source,
                    "timestamp": now_iso,
                }
                self._state["updated_at"] = now_iso
                return deepcopy(self._state), True, False

            movement_intents = {"MOVE_FORWARD", "MOVE_BACKWARD", "TURN_LEFT", "TURN_RIGHT"}
            if intent in movement_intents:
                if self._state["mode"] != "WHEELCHAIR":
                    self._apply_drive_locked("NONE", "IDLE", 0.0, 0.0)
                    self._state["ai"] = {
                        "last_command": raw_command,
                        "interpretation": f"Movement disabled in {self._state['mode']} mode. Return to WHEELCHAIR mode first.",
                        "intent": intent,
                        "confidence": round(float(confidence), 3),
                        "source": source,
                        "timestamp": now_iso,
                    }
                    self._state["updated_at"] = now_iso
                    return deepcopy(self._state), False, True

                blocked_obs = self._is_direction_blocked_by_obstacle_locked(intent)
                if blocked_obs:
                    zone, dist_cm = blocked_obs
                    self._apply_drive_locked("NONE", "OBSTACLE_STOP", 0.0, 0.0)
                    self._state["ai"] = {
                        "last_command": raw_command,
                        "interpretation": f"AUTOMATIC SAFETY STOP: {zone} obstacle at {dist_cm} cm (safety threshold {self._state['sensors']['safety_distance_cm']} cm).",
                        "intent": "OBSTACLE_STOP",
                        "confidence": 1.0,
                        "source": "ULTRASONIC_SAFETY",
                        "timestamp": now_iso,
                    }
                    self._state["updated_at"] = now_iso
                    return deepcopy(self._state), False, True

                target = self._state["movement"]["target_speed_mps"]
                if intent == "MOVE_FORWARD":
                    self._apply_drive_locked("FORWARD", "MOVING_FORWARD", target, 0.0)
                elif intent == "MOVE_BACKWARD":
                    self._apply_drive_locked("BACKWARD", "MOVING_BACKWARD", -target, 0.0)
                elif intent == "TURN_LEFT":
                    self._apply_drive_locked("LEFT", "TURNING_LEFT", 0.0, self._compute_turn_rate(target))
                elif intent == "TURN_RIGHT":
                    self._apply_drive_locked("RIGHT", "TURNING_RIGHT", 0.0, -self._compute_turn_rate(target))

                self._state["ai"] = {
                    "last_command": raw_command,
                    "interpretation": explanation,
                    "intent": intent,
                    "confidence": round(float(confidence), 3),
                    "source": source,
                    "timestamp": now_iso,
                }
                self._state["updated_at"] = now_iso
                return deepcopy(self._state), True, False

            # Diagnostic status
            self._state["ai"] = {
                "last_command": raw_command,
                "interpretation": explanation,
                "intent": intent,
                "confidence": round(float(confidence), 3),
                "source": source,
                "timestamp": now_iso,
            }
            self._state["updated_at"] = now_iso
            return deepcopy(self._state), True, False

    def step_kinematics(self, dt_seconds: float) -> Dict[str, Any]:
        """Advance virtual wheelchair pose, ultrasonic sensors, battery, and bed actuator."""
        dt = max(0.0, min(0.5, float(dt_seconds)))
        bound = WHEELCHAIR_SPECS["arena_half_extent_m"]
        with self._lock:
            # Advance bed transformation actuator smoothly if in transition
            t = self._state["transformation"]
            if abs(t["target_progress"] - t["progress"]) > 0.001:
                step = dt / 2.2  # ~2.2 seconds full mechanical stroke
                if t["target_progress"] > t["progress"]:
                    new_p = min(t["target_progress"], t["progress"] + step)
                else:
                    new_p = max(t["target_progress"], t["progress"] - step)
                self._update_transformation_metrics_locked(new_p)

            if self._state["mode"] != "WHEELCHAIR":
                self._apply_drive_locked("NONE", "IDLE", 0.0, 0.0)
                self._recompute_sensors_locked()
                self._state["updated_at"] = datetime.now(timezone.utc).isoformat()
                return deepcopy(self._state)

            if self._state["safety"]["emergency_stop"] or self._state["safety"]["motion_locked"]:
                self._recompute_sensors_locked()
                return deepcopy(self._state)

            linear = self._state["movement"]["speed_mps"]
            angular = self._state["movement"]["angular_rps"]
            heading_rad = math.radians(self._state["movement"]["heading_deg"])

            heading_rad += angular * dt
            heading_deg = ((math.degrees(heading_rad) + 180.0) % 360.0) - 180.0

            pos = self._state["movement"]["position"]
            next_x = pos["x"] + math.sin(heading_rad) * linear * dt
            next_z = pos["z"] + math.cos(heading_rad) * linear * dt

            pos["x"] = round(max(-bound, min(bound, next_x)), 4)
            pos["z"] = round(max(-bound, min(bound, next_z)), 4)
            self._state["movement"]["heading_deg"] = round(heading_deg, 2)

            self._recompute_sensors_locked()

            # Automatic obstacle stop during simulation step
            dir_now = self._state["movement"]["direction"]
            intent_map = {"FORWARD": "MOVE_FORWARD", "BACKWARD": "MOVE_BACKWARD"}
            if dir_now in intent_map:
                blocked = self._is_direction_blocked_by_obstacle_locked(intent_map[dir_now])
                if blocked:
                    zone, dist_cm = blocked
                    self._apply_drive_locked("NONE", "OBSTACLE_STOP", 0.0, 0.0)
                    now_iso = datetime.now(timezone.utc).isoformat()
                    self._state["ai"] = {
                        "last_command": self._state["ai"]["last_command"],
                        "interpretation": f"AUTOMATIC SAFETY STOP: {zone} obstacle detected at {dist_cm} cm.",
                        "intent": "OBSTACLE_STOP",
                        "confidence": 1.0,
                        "source": "ULTRASONIC_SAFETY",
                        "timestamp": now_iso,
                    }

            # Gentle simulated battery discharge when drawing active load
            if abs(linear) > 0.01 or abs(angular) > 0.01:
                pct = max(10.0, self._state["battery"]["percentage"] - dt * 0.04)
                self._state["battery"]["percentage"] = round(pct, 2)
                self._state["battery"]["voltage_v"] = round(22.0 + (pct / 100.0) * 3.7, 2)

            self._state["updated_at"] = datetime.now(timezone.utc).isoformat()
            return deepcopy(self._state)
