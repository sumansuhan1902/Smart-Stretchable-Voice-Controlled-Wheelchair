"""Hardware Abstraction Layer (HAL) separating simulation logic from physical I/O.

Phase 1 uses SimulatedHardwareAdapter exclusively. ArduinoSerialAdapter is a
non-executing architectural stub showing how future microcontroller commands
(e.g., via PySerial to an Arduino Mega / motor driver + HC-SR04 array) plug in
without rewriting the AI or dashboard layers.
"""

from abc import ABC, abstractmethod
from dataclasses import dataclass, asdict
from typing import Dict, Any


@dataclass
class HardwareStatus:
    adapter_name: str
    is_physical_hardware: bool
    connected: bool
    port: str
    baudrate: int
    capabilities: Dict[str, bool]
    notice: str

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


class WheelchairHardwareInterface(ABC):
    """Abstract interface for wheelchair actuators and sensors."""

    @abstractmethod
    def get_status(self) -> HardwareStatus:
        """Return current adapter and connection metadata."""

    @abstractmethod
    def send_drive_command(self, linear_mps: float, angular_rps: float) -> Dict[str, Any]:
        """Dispatch velocity setpoints to virtual or physical drive motors."""

    @abstractmethod
    def trigger_emergency_stop(self) -> Dict[str, Any]:
        """Immediately halt actuator outputs."""

    @abstractmethod
    def set_bed_actuator_target(self, progress: float) -> Dict[str, Any]:
        """Command linear actuators for wheelchair-to-bed transformation (0.0 to 1.0)."""

    @abstractmethod
    def read_ultrasonic_array(self) -> Dict[str, float]:
        """Read ultrasonic distance channels in centimeters."""


class SimulatedHardwareAdapter(WheelchairHardwareInterface):
    """Software-only hardware adapter used during simulation and verification."""

    def __init__(self) -> None:
        self._last_drive = {"linear_mps": 0.0, "angular_rps": 0.0}
        self._bed_target = 0.0
        self._estop_active = False

    def get_status(self) -> HardwareStatus:
        return HardwareStatus(
            adapter_name="SimulatedHardwareAdapter",
            is_physical_hardware=False,
            connected=True,
            port="VIRTUAL_BUS",
            baudrate=0,
            capabilities={
                "differential_drive": True,
                "ultrasonic_array": True,
                "bed_linear_actuators": True,
                "hardware_estop": True,
            },
            notice=(
                "Running in software simulation. No physical motors, sensors, or "
                "actuators are energized."
            ),
        )

    def send_drive_command(self, linear_mps: float, angular_rps: float) -> Dict[str, Any]:
        if self._estop_active:
            self._last_drive = {"linear_mps": 0.0, "angular_rps": 0.0}
            return {"accepted": False, "reason": "EMERGENCY_STOP_LOCKED"}
        self._last_drive = {"linear_mps": linear_mps, "angular_rps": angular_rps}
        return {"accepted": True, **self._last_drive}

    def trigger_emergency_stop(self) -> Dict[str, Any]:
        self._estop_active = True
        self._last_drive = {"linear_mps": 0.0, "angular_rps": 0.0}
        return {"estop_engaged": True}

    def release_emergency_stop(self) -> Dict[str, Any]:
        self._estop_active = False
        return {"estop_engaged": False}

    def set_bed_actuator_target(self, progress: float) -> Dict[str, Any]:
        clamped = max(0.0, min(1.0, float(progress)))
        self._bed_target = clamped
        return {"accepted": True, "target_progress": clamped}

    def read_ultrasonic_array(self) -> Dict[str, float]:
        return {
            "front_left_cm": 240.0,
            "front_center_cm": 240.0,
            "front_right_cm": 240.0,
            "rear_cm": 240.0,
        }


class ArduinoSerialAdapter(WheelchairHardwareInterface):
    """Architectural placeholder for future Arduino/ESP32 serial communication."""

    def __init__(self, port: str = "COM3", baudrate: int = 115200) -> None:
        self.port = port
        self.baudrate = baudrate

    def get_status(self) -> HardwareStatus:
        return HardwareStatus(
            adapter_name="ArduinoSerialAdapter (Stub)",
            is_physical_hardware=True,
            connected=False,
            port=self.port,
            baudrate=self.baudrate,
            capabilities={
                "differential_drive": False,
                "ultrasonic_array": False,
                "bed_linear_actuators": False,
                "hardware_estop": False,
            },
            notice=(
                "Physical Arduino serial bridge is not connected in simulation mode. "
                "Install pyserial and implement serial packet framing for hardware tests."
            ),
        )

    def send_drive_command(self, linear_mps: float, angular_rps: float) -> Dict[str, Any]:
        raise NotImplementedError("Arduino serial bridge is not connected in software simulation.")

    def trigger_emergency_stop(self) -> Dict[str, Any]:
        raise NotImplementedError("Arduino serial bridge is not connected in software simulation.")

    def set_bed_actuator_target(self, progress: float) -> Dict[str, Any]:
        raise NotImplementedError("Arduino serial bridge is not connected in software simulation.")

    def read_ultrasonic_array(self) -> Dict[str, float]:
        raise NotImplementedError("Arduino serial bridge is not connected in software simulation.")
