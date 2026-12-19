"""Flask REST API & static application server for Smart Wheelchair 3D Simulation."""

import mimetypes
from pathlib import Path
from typing import Optional

from flask import Flask, jsonify, request, send_from_directory

from backend.ai.command_processor import CommandProcessor
from backend.config import (
    ASSETS_DIR,
    DEBUG_MODE,
    FRONTEND_DIR,
    HARDWARE_MODE,
    MODELS_3D_DIR,
    PROJECT_METADATA,
    SERIAL_BAUDRATE,
    SERIAL_PORT,
    SERVER_HOST,
    SERVER_PORT,
)
from backend.hardware.interface import (
    ArduinoSerialAdapter,
    SimulatedHardwareAdapter,
    WheelchairHardwareInterface,
)
from backend.simulation.wheelchair_state import WheelchairSimulationState

# Ensure ES module JavaScript files always serve with standard MIME type on Windows
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")


def _select_hardware_adapter(mode: str) -> WheelchairHardwareInterface:
    if mode == "arduino_serial":
        return ArduinoSerialAdapter(port=SERIAL_PORT, baudrate=SERIAL_BAUDRATE)
    return SimulatedHardwareAdapter()


def create_app(hardware_adapter: Optional[WheelchairHardwareInterface] = None) -> Flask:
    """Create and configure the Flask application."""
    app = Flask(__name__, static_folder=None)

    adapter = hardware_adapter or _select_hardware_adapter(HARDWARE_MODE)
    sim_state = WheelchairSimulationState(adapter)
    command_processor = CommandProcessor()

    app.config["SIM_STATE"] = sim_state
    app.config["HARDWARE_ADAPTER"] = adapter
    app.config["COMMAND_PROCESSOR"] = command_processor

    @app.after_request
    def add_cors_headers(response):
        response.headers["Access-Control-Allow-Origin"] = "*"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
        return response

    # ------------------------------------------------------------------
    # REST API Endpoints
    # ------------------------------------------------------------------

    @app.route("/api/health", methods=["GET"])
    def health():
        hw = adapter.get_status()
        return jsonify(
            {
                "status": "ok",
                "active_phase": PROJECT_METADATA["active_phase"],
                "hardware_mode": "SOFTWARE_SIMULATION"
                if not hw.is_physical_hardware
                else "HARDWARE_STUB",
                "simulation_disclaimer": PROJECT_METADATA["mode_disclaimer"],
            }
        )

    @app.route("/api/state", methods=["GET"])
    def get_state():
        return jsonify(sim_state.get_snapshot())

    @app.route("/api/hardware/status", methods=["GET"])
    def get_hardware_status():
        return jsonify(adapter.get_status().to_dict())

    @app.route("/api/config/speed", methods=["POST"])
    def update_speed():
        payload = request.get_json(silent=True) or {}
        if "speed_mps" not in payload:
            return jsonify({"error": "Missing 'speed_mps' in request body."}), 400
        try:
            speed_val = float(payload["speed_mps"])
        except (TypeError, ValueError):
            return jsonify({"error": "'speed_mps' must be numeric."}), 400

        updated = sim_state.set_target_speed(speed_val)
        return jsonify({"ok": True, "state": updated})

    @app.route("/api/command", methods=["POST"])
    def handle_command():
        payload = request.get_json(silent=True) or {}
        raw_command = str(payload.get("command", "")).strip()
        source = str(payload.get("source", "TEXT")).upper()

        if not raw_command:
            return jsonify({"error": "Command text cannot be empty."}), 400

        interpretation = command_processor.interpret(raw_command)
        active_phase = PROJECT_METADATA["active_phase"]

        if interpretation.intent == "UNKNOWN":
            state = sim_state.update_ai_status(
                raw_command=raw_command,
                interpretation=interpretation.explanation,
                intent="UNKNOWN",
                confidence=interpretation.confidence,
                source=source,
            )
            return (
                jsonify(
                    {
                        "ok": False,
                        "executed": False,
                        "interpretation": interpretation.to_dict(),
                        "state": state,
                    }
                ),
                400,
            )

        executed = interpretation.phase_required <= active_phase
        if not executed:
            note = (
                f"{interpretation.explanation} (Scheduled for Phase {interpretation.phase_required}; "
                f"currently active: Phase {active_phase}.)"
            )
            state = sim_state.update_ai_status(
                raw_command=raw_command,
                interpretation=note,
                intent=interpretation.intent,
                confidence=interpretation.confidence,
                source=source,
            )
            return jsonify(
                {
                    "ok": True,
                    "executed": False,
                    "phase_gated": True,
                    "blocked_by_safety": False,
                    "interpretation": interpretation.to_dict(),
                    "state": state,
                }
            )

        state, executed, blocked_by_safety = sim_state.execute_intent(
            intent=interpretation.intent,
            raw_command=raw_command,
            explanation=interpretation.explanation,
            confidence=interpretation.confidence,
            source=source,
        )

        status_code = 423 if blocked_by_safety else 200
        return (
            jsonify(
                {
                    "ok": not blocked_by_safety,
                    "executed": executed,
                    "phase_gated": False,
                    "blocked_by_safety": blocked_by_safety,
                    "interpretation": interpretation.to_dict(),
                    "state": state,
                }
            ),
            status_code,
        )

    @app.route("/api/simulation/step", methods=["POST"])
    def step_simulation():
        payload = request.get_json(silent=True) or {}
        try:
            dt = float(payload.get("dt", 0.05))
        except (TypeError, ValueError):
            return jsonify({"error": "'dt' must be numeric."}), 400
        state = sim_state.step_kinematics(dt)
        return jsonify({"ok": True, "state": state})

    @app.route("/api/simulation/pose", methods=["POST"])
    def sync_pose():
        payload = request.get_json(silent=True) or {}
        try:
            x = float(payload.get("x", 0.0))
            z = float(payload.get("z", 0.0))
            heading_deg = float(payload.get("heading_deg", 0.0))
        except (TypeError, ValueError):
            return jsonify({"error": "Pose values 'x', 'z', 'heading_deg' must be numeric."}), 400
        state = sim_state.sync_pose_and_check_safety(x, z, heading_deg)
        return jsonify({"ok": True, "state": state})

    @app.route("/api/config/safety-distance", methods=["POST"])
    def update_safety_distance():
        payload = request.get_json(silent=True) or {}
        if "distance_cm" not in payload:
            return jsonify({"error": "Missing 'distance_cm' in request body."}), 400
        try:
            dist = float(payload["distance_cm"])
        except (TypeError, ValueError):
            return jsonify({"error": "'distance_cm' must be numeric."}), 400
        state = sim_state.set_safety_distance(dist)
        return jsonify({"ok": True, "state": state})

    @app.route("/api/obstacles", methods=["GET", "POST", "DELETE"])
    def manage_obstacles():
        if request.method == "GET":
            snapshot = sim_state.get_snapshot()
            return jsonify({"obstacles": snapshot["obstacles"], "sensors": snapshot["sensors"]})
        if request.method == "DELETE":
            state = sim_state.clear_obstacles()
            return jsonify({"ok": True, "state": state})

        payload = request.get_json(silent=True) or {}
        if payload.get("reset_defaults"):
            state = sim_state.reset_default_obstacles()
            return jsonify({"ok": True, "state": state})
        try:
            x = float(payload.get("x", 0.0))
            z = float(payload.get("z", 1.8))
            radius = float(payload.get("radius", 0.34))
        except (TypeError, ValueError):
            return jsonify({"error": "Obstacle coordinates and radius must be numeric."}), 400
        label = str(payload.get("label", "Virtual Obstacle"))[:40]
        state = sim_state.add_obstacle(x=x, z=z, radius=radius, label=label)
        return jsonify({"ok": True, "state": state})

    @app.route("/api/transformation/progress", methods=["POST"])
    def update_transformation_progress():
        payload = request.get_json(silent=True) or {}
        if "progress" not in payload:
            return jsonify({"error": "Missing 'progress' in request body."}), 400
        try:
            progress = float(payload["progress"])
        except (TypeError, ValueError):
            return jsonify({"error": "'progress' must be numeric."}), 400
        state = sim_state.set_transformation_progress(progress)
        return jsonify({"ok": True, "state": state})

    @app.route("/api/reset", methods=["POST"])
    def reset_simulation():
        state = sim_state.reset()
        return jsonify({"ok": True, "state": state})

    # ------------------------------------------------------------------
    # Frontend, 3D Models, and Vendor Static File Serving
    # ------------------------------------------------------------------

    @app.route("/", methods=["GET"])
    def serve_index():
        return send_from_directory(str(FRONTEND_DIR), "index.html")

    @app.route("/css/<path:filename>", methods=["GET"])
    def serve_css(filename: str):
        return send_from_directory(str(FRONTEND_DIR / "css"), filename)

    @app.route("/js/<path:filename>", methods=["GET"])
    def serve_js(filename: str):
        return send_from_directory(str(FRONTEND_DIR / "js"), filename)

    @app.route("/models_3d/<path:filename>", methods=["GET"])
    def serve_models_3d(filename: str):
        return send_from_directory(str(MODELS_3D_DIR), filename)

    @app.route("/assets/<path:filename>", methods=["GET"])
    def serve_assets(filename: str):
        return send_from_directory(str(ASSETS_DIR), filename)

    @app.errorhandler(404)
    def not_found(_err):
        if request.path.startswith("/api/"):
            return jsonify({"error": f"Endpoint not found: {request.path}"}), 404
        return jsonify({"error": f"Resource not found: {request.path}"}), 404

    @app.errorhandler(500)
    def internal_error(err):
        return jsonify({"error": "Internal server error", "details": str(err)}), 500

    return app


if __name__ == "__main__":
    application = create_app()
    print(f"Starting Smart Wheelchair 3D Simulation Server at http://{SERVER_HOST}:{SERVER_PORT}")
    print(f"Frontend root : {Path(FRONTEND_DIR)}")
    print(f"3D models root: {Path(MODELS_3D_DIR)}")
    application.run(host=SERVER_HOST, port=SERVER_PORT, debug=DEBUG_MODE)
