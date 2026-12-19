"""Automated unit and REST API tests for Phase 1."""

import unittest

from backend.ai.command_processor import CommandProcessor
from backend.app import create_app


class TestCommandProcessorPhase1(unittest.TestCase):
    def setUp(self) -> None:
        self.processor = CommandProcessor()

    def test_status_intent(self) -> None:
        result = self.processor.interpret("System status")
        self.assertEqual(result.intent, "SYSTEM_STATUS")
        self.assertGreaterEqual(result.confidence, 0.9)

    def test_unknown_command(self) -> None:
        result = self.processor.interpret("make coffee please")
        self.assertEqual(result.intent, "UNKNOWN")


class TestFlaskApiPhase1(unittest.TestCase):
    def setUp(self) -> None:
        self.app = create_app()
        self.client = self.app.test_client()

    def test_health_endpoint(self) -> None:
        res = self.client.get("/api/health")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data["status"], "ok")
        self.assertEqual(data["active_phase"], 4)
        self.assertEqual(data["hardware_mode"], "SOFTWARE_SIMULATION")

    def test_state_and_hardware_endpoints(self) -> None:
        state_res = self.client.get("/api/state")
        self.assertEqual(state_res.status_code, 200)
        state = state_res.get_json()
        self.assertEqual(state["mode"], "WHEELCHAIR")
        self.assertFalse(state["safety"]["emergency_stop"])

        hw_res = self.client.get("/api/hardware/status")
        self.assertEqual(hw_res.status_code, 200)
        hw = hw_res.get_json()
        self.assertFalse(hw["is_physical_hardware"])
        self.assertEqual(hw["adapter_name"], "SimulatedHardwareAdapter")

    def test_speed_validation_and_update(self) -> None:
        bad = self.client.post("/api/config/speed", json={"speed_mps": "fast"})
        self.assertEqual(bad.status_code, 400)

        good = self.client.post("/api/config/speed", json={"speed_mps": 1.1})
        self.assertEqual(good.status_code, 200)
        self.assertEqual(good.get_json()["state"]["movement"]["target_speed_mps"], 1.1)

    def test_command_endpoint_phase_gating_and_reset(self) -> None:
        status_cmd = self.client.post("/api/command", json={"command": "status", "source": "TEXT"})
        self.assertEqual(status_cmd.status_code, 200)
        self.assertTrue(status_cmd.get_json()["executed"])

        bed_cmd = self.client.post("/api/command", json={"command": "convert to bed"})
        self.assertEqual(bed_cmd.status_code, 200)
        self.assertTrue(bed_cmd.get_json()["executed"])

        reset_res = self.client.post("/api/reset")
        self.assertEqual(reset_res.status_code, 200)
        self.assertEqual(reset_res.get_json()["state"]["ai"]["intent"], "SYSTEM_READY")

    def test_frontend_and_3d_static_routes(self) -> None:
        idx = self.client.get("/")
        self.assertEqual(idx.status_code, 200)
        self.assertIn(b"SMART STRETCHABLE VOICE-CONTROLLED WHEELCHAIR", idx.data)
        idx.close()

        static_assets = [
            ("/css/styles.css", "text/css"),
            ("/js/main.js", "javascript"),
            ("/js/api.js", "javascript"),
            ("/js/dashboard.js", "javascript"),
            ("/models_3d/materials.js", "javascript"),
            ("/models_3d/wheelchair_parts.js", "javascript"),
            ("/models_3d/wheelchair_assembly.js", "javascript"),
            ("/assets/vendor/three/three.module.min.js", "javascript"),
            ("/assets/vendor/three/OrbitControls.js", "javascript"),
        ]
        for path, expected_mime in static_assets:
            res = self.client.get(path)
            self.assertEqual(res.status_code, 200, f"Failed route: {path}")
            self.assertIn(expected_mime, res.content_type, f"Unexpected MIME for {path}: {res.content_type}")
            res.close()


if __name__ == "__main__":
    unittest.main()
