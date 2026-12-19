"""Configuration constants for the Smart Wheelchair simulation backend.

All physical dimensions follow realistic adult electric wheelchair ergonomics (in meters)
so the 3D simulation, sensor thresholds, and kinematics stay consistent.
"""

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"
MODELS_3D_DIR = BASE_DIR / "models_3d"
ASSETS_DIR = BASE_DIR / "assets"

SERVER_HOST = os.environ.get("WHEELCHAIR_HOST", "127.0.0.1")
SERVER_PORT = int(os.environ.get("WHEELCHAIR_PORT", "5000"))
DEBUG_MODE = os.environ.get("WHEELCHAIR_DEBUG", "false").lower() == "true"

# Hardware execution mode: "simulation" (default) or "arduino_serial" (future hardware)
HARDWARE_MODE = os.environ.get("WHEELCHAIR_HW_MODE", "simulation")
SERIAL_PORT = os.environ.get("WHEELCHAIR_SERIAL_PORT", "COM3")
SERIAL_BAUDRATE = int(os.environ.get("WHEELCHAIR_SERIAL_BAUD", "115200"))

# Realistic mechanical dimensions (meters)
WHEELCHAIR_SPECS = {
    "wheelbase_m": 0.56,
    "track_width_m": 0.62,
    "rear_wheel_radius_m": 0.305,   # ~24-inch diameter main drive wheel
    "caster_wheel_radius_m": 0.10,  # ~8-inch diameter front caster
    "seat_width_m": 0.48,
    "seat_depth_m": 0.46,
    "seat_height_m": 0.50,
    "backrest_height_m": 0.54,
    "bed_length_m": 1.76,
    "max_speed_mps": 1.5,
    "default_speed_mps": 0.6,
    "default_safety_distance_cm": 60.0,
    "min_safety_distance_cm": 30.0,
    "max_safety_distance_cm": 150.0,
    "arena_half_extent_m": 4.2,
}

PROJECT_METADATA = {
    "title": "Smart Stretchable Voice-Controlled Wheelchair",
    "domain": "VTU 5th Semester AIML Engineering Project",
    "mode_disclaimer": (
        "Software Simulation Mode: Virtual motors, ultrasonic sensors, and "
        "mechanical transformations are simulated in software. Hardware abstraction "
        "layer is structured for future Arduino/motor-driver integration."
    ),
    "active_phase": 4,
}
