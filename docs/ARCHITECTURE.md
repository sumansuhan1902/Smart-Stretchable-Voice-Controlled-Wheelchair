# System Architecture & Hardware-Readiness

## 1. Layered Separation

1. **Presentation & 3D Simulation (`frontend/` + `models_3d/`)**
   - `models_3d/wheelchair_parts.js` and `models_3d/wheelchair_assembly.js` build a 12-subsystem 3D wheelchair with explicit kinematic pivots (`seatSlide`, `backrestPivot`, `legrestPivot`, `footrestExtend`, rear drive wheels, and front caster forks).
   - `frontend/js/api.js` communicates strictly over REST JSON with the Flask backend.
2. **Backend Control & AI Layer (`backend/`)**
   - `backend/ai/command_processor.py`: Interprets natural-language voice/text commands into structured intents (`MOVE_FORWARD`, `MOVE_BACKWARD`, `TURN_LEFT`, `TURN_RIGHT`, `STOP`, `EMERGENCY_STOP`, `CONVERT_TO_BED`, `RETURN_TO_WHEELCHAIR`, `SYSTEM_STATUS`).
   - `backend/simulation/wheelchair_state.py`: Thread-safe state store holding mode, kinematics, ultrasonic readings, safety locks, battery telemetry, and transformation progress.
3. **Hardware Abstraction Layer (`backend/hardware/interface.py`)**
   - `WheelchairHardwareInterface` defines abstract actuator/sensor methods.
   - `SimulatedHardwareAdapter` executes safely in software.
   - `ArduinoSerialAdapter` documents the integration boundary for future Arduino Uno/Mega/ESP32 + motor driver + HC-SR04 hardware without altering the AI or frontend layers.

## 2. Development Phases

- **Phase 1 (Implemented & Verified):** Project structure, realistic 3D wheelchair model, subsystem CAD inspector, Flask REST API, HAL stub, and engineering dashboard.
- **Phase 2 (Implemented & Verified):** Real-time movement physics (`motion_controller.js`), rear wheel rotation & front caster swivel, speed control, Web Speech API voice control (`voice.js`) + text fallback, and Emergency Stop safety lock/reset.
- **Phase 3 (Implemented & Verified):** Virtual ultrasonic sensor raycasting, dynamic obstacle placement, configurable safety threshold stopping, and automatic obstacle stops.
- **Phase 4 (Implemented & Verified):** Mechanical wheelchair-to-bed and return-to-wheelchair animation, functional AI control panel, and interactive Demonstration Test Mode.
