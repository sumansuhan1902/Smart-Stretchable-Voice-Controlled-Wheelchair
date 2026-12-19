# Smart Stretchable Voice-Controlled Wheelchair

**VTU 5th Semester AIML Engineering Project — Software Simulation**

> **Engineering Notice:** This is a software simulation built with Three.js and Python/Flask. Virtual motors, ultrasonic sensors, and wheelchair-to-bed transformations run in software. A Hardware Abstraction Layer (`backend/hardware/interface.py`) keeps the architecture ready for future Arduino / motor-driver integration.

## Project Structure

- `backend/` — Flask REST API, simulation state machine, AI command processor, and Hardware Abstraction Layer
- `frontend/` — Engineering control dashboard (HTML, CSS, modular ES6 JavaScript)
- `models_3d/` — Modular Three.js 3D wheelchair assembly, mechanical joints, and PBR materials
- `assets/` — Local Three.js vendor modules for reliable offline execution
- `docs/` — Architecture notes and setup/testing instructions
- `tests/` — Automated backend unit and REST API tests (`unittest`)

## Current Status: Phase 4

- **Phase 1 (Complete):** Modular architecture, detailed 12-subsystem 3D wheelchair CAD model with interactive inspector, Flask REST API, and Hardware Abstraction Layer.
- **Phase 2 (Complete):** Real-time 3D movement (Forward, Reverse, Left, Right, Stop), differential-drive rear wheel rotation & front caster swiveling, live speed slider control, Web Speech API voice recognition with text-command fallback, and Emergency Stop safety interlock requiring Reset.

- **Phase 3 (Complete):** Virtual four-channel ultrasonic detection, dynamic obstacle placement, configurable safety distance, and automatic movement stopping.
- **Phase 4 (Complete):** Wheelchair-to-bed and bed-to-wheelchair animations, functional AI/text/voice panel, and an automated in-browser demonstration sequence.

See [SETUP_AND_USAGE.md](docs/SETUP_AND_USAGE.md) for installation, running, and testing instructions.
