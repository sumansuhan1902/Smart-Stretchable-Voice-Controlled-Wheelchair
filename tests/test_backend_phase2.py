"""Automated unit and REST API tests for Phase 2 movement, voice intents, speed, and safety."""

import unittest

from backend.ai.command_processor import CommandProcessor
from backend.app import create_app


class TestVoiceAndTextCommandsPhase2(unittest.TestCase):
    def setUp(self) -> None:
        self.processor = CommandProcessor()

    def test_recognizes_all_phase2_voice_and_text_commands(self) -> None:
        cases = {
            "Forward": "MOVE_FORWARD",
            "move forward": "MOVE_FORWARD",
            "Backward": "MOVE_BACKWARD",
            "move backward": "MOVE_BACKWARD",
            "Left": "TURN_LEFT",
            "turn left": "TURN_LEFT",
            "Right": "TURN_RIGHT",
            "turn right": "TURN_RIGHT",
            "Stop": "STOP",
            "emergency stop": "EMERGENCY_STOP",
        }
        for phrase, expected_intent in cases.items():
            result = self.processor.interpret(phrase)
            self.assertEqual(result.intent, expected_intent, f"Failed for phrase: {phrase}")
            self.assertGreaterEqual(result.confidence, 0.9)


class TestMovementSafetyAndSpeedApiPhase2(unittest.TestCase):
    def setUp(self) -> None:
        self.app = create_app()
        self.client = self.app.test_client()

    def test_forward_backward_left_right_and_stop(self) -> None:
        # Forward
        fwd = self.client.post("/api/command", json={"command": "move forward", "source": "TEXT_INPUT"})
        self.assertEqual(fwd.status_code, 200)
        fwd_data = fwd.get_json()
        self.assertTrue(fwd_data["executed"])
        self.assertEqual(fwd_data["state"]["movement"]["direction"], "FORWARD")
        self.assertEqual(fwd_data["state"]["movement"]["status"], "MOVING_FORWARD")
        self.assertGreater(fwd_data["state"]["movement"]["speed_mps"], 0.0)
        self.assertGreater(fwd_data["state"]["movement"]["wheel_rpm_left"], 0.0)
        self.assertGreater(fwd_data["state"]["movement"]["wheel_rpm_right"], 0.0)

        # Reverse
        rev = self.client.post("/api/command", json={"command": "move backward", "source": "VOICE"})
        self.assertEqual(rev.status_code, 200)
        rev_mov = rev.get_json()["state"]["movement"]
        self.assertEqual(rev_mov["direction"], "BACKWARD")
        self.assertEqual(rev_mov["status"], "MOVING_BACKWARD")
        self.assertLess(rev_mov["speed_mps"], 0.0)

        # Turn Left (CCW -> positive angular_rps, right wheel forward, left wheel reverse)
        left = self.client.post("/api/command", json={"command": "turn left", "source": "TEXT_INPUT"})
        self.assertEqual(left.status_code, 200)
        left_mov = left.get_json()["state"]["movement"]
        self.assertEqual(left_mov["direction"], "LEFT")
        self.assertEqual(left_mov["status"], "TURNING_LEFT")
        self.assertGreater(left_mov["angular_rps"], 0.0)
        self.assertGreater(left_mov["wheel_rpm_right"], 0.0)
        self.assertLess(left_mov["wheel_rpm_left"], 0.0)

        # Turn Right (CW -> negative angular_rps, left wheel forward, right wheel reverse)
        right = self.client.post("/api/command", json={"command": "turn right", "source": "VOICE"})
        self.assertEqual(right.status_code, 200)
        right_mov = right.get_json()["state"]["movement"]
        self.assertEqual(right_mov["direction"], "RIGHT")
        self.assertEqual(right_mov["status"], "TURNING_RIGHT")
        self.assertLess(right_mov["angular_rps"], 0.0)
        self.assertGreater(right_mov["wheel_rpm_left"], 0.0)
        self.assertLess(right_mov["wheel_rpm_right"], 0.0)

        # Stop immediately zeroes velocities
        stop = self.client.post("/api/command", json={"command": "stop", "source": "DASHBOARD_BUTTON"})
        self.assertEqual(stop.status_code, 200)
        stop_mov = stop.get_json()["state"]["movement"]
        self.assertEqual(stop_mov["status"], "IDLE")
        self.assertEqual(stop_mov["direction"], "NONE")
        self.assertEqual(stop_mov["speed_mps"], 0.0)
        self.assertEqual(stop_mov["angular_rps"], 0.0)
        self.assertEqual(stop_mov["wheel_rpm_left"], 0.0)
        self.assertEqual(stop_mov["wheel_rpm_right"], 0.0)

    def test_speed_control_updates_active_movement(self) -> None:
        self.client.post("/api/command", json={"command": "move forward"})
        res = self.client.post("/api/config/speed", json={"speed_mps": 1.2})
        self.assertEqual(res.status_code, 200)
        mov = res.get_json()["state"]["movement"]
        self.assertEqual(mov["target_speed_mps"], 1.2)
        self.assertEqual(mov["speed_mps"], 1.2)

        # Turning speed scales with speed slider
        self.client.post("/api/command", json={"command": "turn left"})
        low = self.client.post("/api/config/speed", json={"speed_mps": 0.3}).get_json()["state"]["movement"]["angular_rps"]
        high = self.client.post("/api/config/speed", json={"speed_mps": 1.4}).get_json()["state"]["movement"]["angular_rps"]
        self.assertGreater(high, low)

    def test_emergency_stop_blocks_movement_until_reset(self) -> None:
        # Start moving forward first
        self.client.post("/api/command", json={"command": "move forward"})

        # Trigger Emergency Stop
        estop = self.client.post("/api/command", json={"command": "emergency stop"})
        self.assertEqual(estop.status_code, 200)
        estop_state = estop.get_json()["state"]
        self.assertTrue(estop_state["safety"]["emergency_stop"])
        self.assertTrue(estop_state["safety"]["motion_locked"])
        self.assertEqual(estop_state["safety"]["status"], "EMERGENCY_STOP")
        self.assertEqual(estop_state["movement"]["speed_mps"], 0.0)
        self.assertEqual(estop_state["movement"]["angular_rps"], 0.0)

        # Any movement command must be blocked (HTTP 423) while E-stop is active
        for cmd in ("move forward", "move backward", "turn left", "turn right"):
            blocked = self.client.post("/api/command", json={"command": cmd})
            self.assertEqual(blocked.status_code, 423)
            body = blocked.get_json()
            self.assertFalse(body["executed"])
            self.assertTrue(body["blocked_by_safety"])
            self.assertEqual(body["state"]["movement"]["speed_mps"], 0.0)

        # Speed change must NOT bypass emergency stop lock
        speed_res = self.client.post("/api/config/speed", json={"speed_mps": 1.3})
        self.assertEqual(speed_res.status_code, 200)
        self.assertEqual(speed_res.get_json()["state"]["movement"]["speed_mps"], 0.0)

        # Stop command must not unlock emergency stop
        stop_res = self.client.post("/api/command", json={"command": "stop"})
        self.assertEqual(stop_res.status_code, 200)
        self.assertTrue(stop_res.get_json()["state"]["safety"]["emergency_stop"])

        # Reset releases lock and allows movement to resume
        reset = self.client.post("/api/reset")
        self.assertEqual(reset.status_code, 200)
        self.assertFalse(reset.get_json()["state"]["safety"]["emergency_stop"])

        resumed = self.client.post("/api/command", json={"command": "move forward"})
        self.assertEqual(resumed.status_code, 200)
        self.assertTrue(resumed.get_json()["executed"])
        self.assertGreater(resumed.get_json()["state"]["movement"]["speed_mps"], 0.0)

    def test_kinematics_step_and_arena_bounds(self) -> None:
        self.client.post("/api/config/speed", json={"speed_mps": 1.0})
        self.client.post("/api/command", json={"command": "move forward"})
        step = self.client.post("/api/simulation/step", json={"dt": 0.5})
        self.assertEqual(step.status_code, 200)
        pos = step.get_json()["state"]["movement"]["position"]
        self.assertAlmostEqual(pos["z"], 0.5, places=3)

        # Step many times to verify arena clamping (±4.2m)
        for _ in range(20):
            last = self.client.post("/api/simulation/step", json={"dt": 0.5}).get_json()["state"]
        self.assertLessEqual(last["movement"]["position"]["z"], 4.2)

    def test_phase2_routes_and_simulation_mode_intact(self) -> None:
        hw = self.client.get("/api/hardware/status").get_json()
        self.assertFalse(hw["is_physical_hardware"])

        motion_js = self.client.get("/js/motion_controller.js")
        self.assertEqual(motion_js.status_code, 200)
        motion_js.close()

        voice_js = self.client.get("/js/voice.js")
        self.assertEqual(voice_js.status_code, 200)
        voice_js.close()


class TestPhase3And4Simulation(unittest.TestCase):
    def setUp(self) -> None:
        self.app = create_app()
        self.client = self.app.test_client()

    def test_obstacle_api_and_automatic_forward_stop(self) -> None:
        add = self.client.post(
            "/api/obstacles",
            json={"x": 0.0, "z": 0.8, "radius": 0.34, "label": "Test Barrier"},
        )
        self.assertEqual(add.status_code, 200)
        state = add.get_json()["state"]
        self.assertTrue(state["sensors"]["obstacle_detected"])

        self.client.post("/api/config/safety-distance", json={"distance_cm": 60})
        move = self.client.post("/api/command", json={"command": "move forward"})
        self.assertEqual(move.status_code, 423)
        body = move.get_json()
        self.assertFalse(body["executed"])
        self.assertTrue(body["blocked_by_safety"])
        self.assertEqual(body["state"]["movement"]["status"], "OBSTACLE_STOP")

    def test_bed_transformation_progress_and_return(self) -> None:
        convert = self.client.post("/api/command", json={"command": "convert to bed"})
        self.assertEqual(convert.status_code, 200)
        self.assertTrue(convert.get_json()["executed"])
        self.assertEqual(convert.get_json()["state"]["mode"], "TRANSFORMING_TO_BED")

        progress = self.client.post("/api/transformation/progress", json={"progress": 1.0})
        self.assertEqual(progress.status_code, 200)
        bed_state = progress.get_json()["state"]
        self.assertEqual(bed_state["mode"], "BED")
        self.assertEqual(bed_state["transformation"]["progress"], 1.0)

        chair = self.client.post("/api/command", json={"command": "return to wheelchair"})
        self.assertEqual(chair.status_code, 200)
        self.assertEqual(chair.get_json()["state"]["mode"], "TRANSFORMING_TO_WHEELCHAIR")

        returned = self.client.post("/api/transformation/progress", json={"progress": 0.0})
        self.assertEqual(returned.get_json()["state"]["mode"], "WHEELCHAIR")

    def test_phase4_frontend_modules_are_served(self) -> None:
        for path in (
            "/js/obstacles.js",
            "/js/demo_runner.js",
            "/js/dashboard.js",
        ):
            res = self.client.get(path)
            self.assertEqual(res.status_code, 200)
            res.close()


if __name__ == "__main__":
    unittest.main()
