import * as THREE from 'three';
import { OrbitControls } from '/assets/vendor/three/OrbitControls.js';
import { createSmartWheelchair } from '/models_3d/wheelchair_assembly.js';
import { WheelchairApi } from './api.js';
import { createDashboardController } from './dashboard.js';
import { createWheelchairMotionController } from './motion_controller.js';
import { createVoiceController } from './voice.js';
import { createObstacleVisualizer } from './obstacles.js';
import { createDemoRunner } from './demo_runner.js';

const CAMERA_PRESETS = {
    iso: { offset: [1.45, 1.18, 1.55], targetOffset: [0, 0.45, 0.02] },
    front: { offset: [0, 0.62, 1.85], targetOffset: [0, 0.45, 0.0] },
    side: { offset: [1.9, 0.62, 0.0], targetOffset: [0, 0.45, 0.0] },
    rear: { offset: [0, 0.68, -1.85], targetOffset: [0, 0.45, 0.0] },
    top: { offset: [0, 2.25, 0.05], targetOffset: [0, 0.4, 0.0] },
};

function initThreeScene(container) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c1320);
    scene.fog = new THREE.Fog(0x0c1320, 8, 22);

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 540;

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.05, 45);
    camera.position.set(...CAMERA_PRESETS.iso.offset);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'default' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.target.set(...CAMERA_PRESETS.iso.targetOffset);
    controls.minDistance = 0.85;
    controls.maxDistance = 8.0;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;

    // Laboratory lighting
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
    keyLight.position.set(2.5, 4.5, 2.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 16;
    const d = 5.0;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.5);
    rimLight.position.set(-2.5, 2.0, -2.5);
    scene.add(rimLight);

    // Testing Lab Floor & Reference Grid
    const floorGeom = new THREE.PlaneGeometry(18, 18);
    const floorMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        metalness: 0.1,
        roughness: 0.88,
    });
    const floorMesh = new THREE.Mesh(floorGeom, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const gridHelper = new THREE.GridHelper(10, 20, 0x38bdf8, 0x1e293b);
    gridHelper.position.y = 0.002;
    scene.add(gridHelper);

    // Home origin marker ring
    const padGeom = new THREE.RingGeometry(0.68, 0.71, 48);
    padGeom.rotateX(-Math.PI / 2);
    const padMat = new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.45 });
    const padMesh = new THREE.Mesh(padGeom, padMat);
    padMesh.position.y = 0.004;
    scene.add(padMesh);

    // Virtual test arena boundary perimeter (8.4m x 8.4m)
    const arenaSize = 8.4;
    const arenaGeom = new THREE.EdgesGeometry(new THREE.BoxGeometry(arenaSize, 0.02, arenaSize));
    const arenaBorder = new THREE.LineSegments(
        arenaGeom,
        new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 })
    );
    arenaBorder.position.y = 0.012;
    scene.add(arenaBorder);

    // Smart Wheelchair 3D Assembly
    const wheelchair = createSmartWheelchair();
    scene.add(wheelchair.root);

    function applyCameraPreset(presetKey) {
        const preset = CAMERA_PRESETS[presetKey] || CAMERA_PRESETS.iso;
        const pos = wheelchair.root.position;
        camera.position.set(
            pos.x + preset.offset[0],
            preset.offset[1],
            pos.z + preset.offset[2]
        );
        controls.target.set(
            pos.x + preset.targetOffset[0],
            preset.targetOffset[1],
            pos.z + preset.targetOffset[2]
        );
        controls.update();
    }

    function onResize() {
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (!w || !h) return;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
    }

    window.addEventListener('resize', onResize);

    return {
        scene,
        camera,
        renderer,
        controls,
        gridHelper,
        wheelchair,
        applyCameraPreset,
    };
}

async function bootstrap() {
    const viewportEl = document.getElementById('three-viewport');
    const fpsEl = document.getElementById('fps-counter');
    const sceneCtx = initThreeScene(viewportEl);

    let latestState = null;
    let motionController = createWheelchairMotionController(sceneCtx.wheelchair, {
        rear_wheel_radius_m: 0.305,
        caster_wheel_radius_m: 0.095,
        track_width_m: 0.62,
        arena_half_extent_m: 4.2,
    });

    const obstacleVisualizer = createObstacleVisualizer(sceneCtx.scene, sceneCtx.wheelchair.root);

    async function dispatchCommand(command, source) {
        try {
            const res = await WheelchairApi.sendCommand(command, source);
            if (res.data?.state) {
                latestState = res.data.state;
                dashboard.renderState(latestState);
            }
        } catch (err) {
            console.error('Command request failed:', err);
        }
    }

    const voiceController = createVoiceController({
        onTranscript: (transcript) => dispatchCommand(transcript, 'VOICE'),
        onStatusChange: (status) => dashboard.renderVoiceStatus(status),
    });

    const dashboard = createDashboardController({
        onSelectComponent: (key) => sceneCtx.wheelchair.setInspectionHighlight(key),
        onSendCommand: dispatchCommand,
        onSpeedChange: async (speedMps) => {
            try {
                const res = await WheelchairApi.setTargetSpeed(speedMps);
                if (res.data?.state) {
                    latestState = res.data.state;
                    dashboard.renderState(latestState);
                }
            } catch (err) {
                console.error('Speed update failed:', err);
            }
        },
        onToggleVoice: () => voiceController.toggle(),
        onReset: async () => {
            try {
                const res = await WheelchairApi.resetState();
                if (res.data?.state) {
                    latestState = res.data.state;
                    dashboard.renderState(latestState);
                }
                motionController.resetPose();
                dashboard.updateLiveTelemetry(
                    motionController.getPose(),
                    latestState?.movement?.target_speed_mps
                );
                sceneCtx.applyCameraPreset('iso');
            } catch (err) {
                console.error('Reset failed:', err);
            }
        },
        onAddObstacleAhead: async () => {
            const pose = motionController.getPose();
            const heading = (pose.headingDeg * Math.PI) / 180;
            const x = pose.x + Math.sin(heading) * 1.45;
            const z = pose.z + Math.cos(heading) * 1.45;
            const res = await WheelchairApi.addObstacle(x, z, 0.34, 'Virtual Obstacle Ahead');
            if (res.data?.state) {
                latestState = res.data.state;
                dashboard.renderState(latestState);
            }
        },
        onClearObstacles: async () => {
            const res = await WheelchairApi.clearObstacles();
            if (res.data?.state) {
                latestState = res.data.state;
                dashboard.renderState(latestState);
            }
        },
        onResetObstacles: async () => {
            const res = await WheelchairApi.resetDefaultObstacles();
            if (res.data?.state) {
                latestState = res.data.state;
                dashboard.renderState(latestState);
            }
        },
        onSafetyDistanceChange: async (distanceCm) => {
            const res = await WheelchairApi.setSafetyDistance(distanceCm);
            if (res.data?.state) {
                latestState = res.data.state;
                dashboard.renderState(latestState);
            }
        },
    });

    const demoRunner = createDemoRunner({
        api: WheelchairApi,
        motionController,
        onStateUpdate: (state) => {
            latestState = state;
            dashboard.renderState(state);
        },
        onStatus: ({ running, message }) => {
            const banner = document.getElementById('demo-banner');
            banner.classList.toggle('hidden', !running);
            banner.textContent = message;
            const demoButton = document.getElementById('btn-start-demo');
            demoButton.textContent = running ? '■ STOP DEMO' : '▶ START DEMO';
        },
    });

    document.getElementById('btn-start-demo').addEventListener('click', () => demoRunner.start());

    document.getElementById('btn-toggle-beams').addEventListener('click', (event) => {
        const visible = event.currentTarget.classList.toggle('active');
        obstacleVisualizer.setBeamsVisible(visible);
        event.currentTarget.textContent = `Sensor Beams: ${visible ? 'On' : 'Off'}`;
    });

    // Camera preset buttons
    document.querySelectorAll('.camera-presets .btn-cam').forEach((btn) => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.camera-presets .btn-cam').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            sceneCtx.applyCameraPreset(btn.dataset.cam);
        });
    });

    // Auto-Orbit & Grid toggles
    const autoOrbitBtn = document.getElementById('btn-auto-rotate');
    autoOrbitBtn.addEventListener('click', () => {
        sceneCtx.controls.autoRotate = !sceneCtx.controls.autoRotate;
        sceneCtx.controls.autoRotateSpeed = 1.4;
        autoOrbitBtn.classList.toggle('active', sceneCtx.controls.autoRotate);
        autoOrbitBtn.textContent = `Auto-Orbit: ${sceneCtx.controls.autoRotate ? 'On' : 'Off'}`;
    });

    const gridBtn = document.getElementById('btn-toggle-grid');
    gridBtn.addEventListener('click', () => {
        sceneCtx.gridHelper.visible = !sceneCtx.gridHelper.visible;
        gridBtn.classList.toggle('active', sceneCtx.gridHelper.visible);
        gridBtn.textContent = `Lab Grid: ${sceneCtx.gridHelper.visible ? 'On' : 'Off'}`;
    });

    // Sync telemetry from Flask REST API
    async function syncBackend() {
        try {
            const [stateRes, hwRes] = await Promise.all([
                WheelchairApi.getState(),
                WheelchairApi.getHardwareStatus(),
            ]);
            latestState = stateRes.data;
            if (latestState?.specs) {
                // Keep specs aligned without resetting current pose
            }
            dashboard.setBackendOnline(true);
            dashboard.renderState(latestState);
            dashboard.renderHardwareStatus(hwRes.data);
        } catch (err) {
            dashboard.setBackendOnline(false);
            console.warn('Backend unreachable:', err.message);
        }
    }

    await syncBackend();
    setInterval(syncBackend, 2500);

    // Smooth 60 FPS simulation & render loop
    let lastFrameTime = performance.now();
    let frameCount = 0;
    let lastFpsTime = performance.now();
    let lastTelemetryUiTime = performance.now();
    let lastPoseSyncTime = performance.now();
    let lastProgressSyncTime = performance.now();
    let obstacleStopSyncPending = false;

    function animate(now) {
        requestAnimationFrame(animate);

        const dt = (now - lastFrameTime) / 1000;
        lastFrameTime = now;

        const livePose = motionController.update(dt, latestState);

        if (latestState?.obstacles) {
            obstacleVisualizer.syncObstacles(
                latestState.obstacles,
                latestState.sensors?.safety_distance_cm ?? 60
            );
            obstacleVisualizer.updateSensorVisuals(livePose.sensors || latestState.sensors, livePose);
        }

        if (livePose.obstacleTriggeredStop && !obstacleStopSyncPending) {
            obstacleStopSyncPending = true;
            WheelchairApi.sendCommand('stop', 'ULTRASONIC_SAFETY')
                .then((res) => {
                    if (res.data?.state) {
                        latestState = res.data.state;
                        dashboard.renderState(latestState);
                    }
                })
                .finally(() => {
                    obstacleStopSyncPending = false;
                });
        }

        if (now - lastPoseSyncTime >= 250) {
            lastPoseSyncTime = now;
            WheelchairApi.syncPose(livePose.x, livePose.z, livePose.headingDeg)
                .then((res) => {
                    if (res.data?.state) {
                        latestState = res.data.state;
                        dashboard.renderState(latestState);
                    }
                })
                .catch(() => {});
        }

        if (now - lastProgressSyncTime >= 250) {
            lastProgressSyncTime = now;
            WheelchairApi.setTransformationProgress(livePose.bedProgress)
                .then((res) => {
                    if (res.data?.state) {
                        latestState = res.data.state;
                        dashboard.renderState(latestState);
                    }
                })
                .catch(() => {});
        }

        // Gently keep camera target tracking wheelchair translation
        if (livePose.dx !== 0 || livePose.dz !== 0) {
            sceneCtx.controls.target.x += livePose.dx;
            sceneCtx.controls.target.z += livePose.dz;
            sceneCtx.camera.position.x += livePose.dx;
            sceneCtx.camera.position.z += livePose.dz;
        }

        sceneCtx.controls.update();
        sceneCtx.renderer.render(sceneCtx.scene, sceneCtx.camera);

        if (now - lastTelemetryUiTime >= 90 && latestState) {
            dashboard.updateLiveTelemetry(livePose, latestState.movement?.target_speed_mps);
            lastTelemetryUiTime = now;
        }

        frameCount += 1;
        if (now - lastFpsTime >= 1000) {
            const fps = Math.round((frameCount * 1000) / (now - lastFpsTime));
            fpsEl.textContent = `FPS: ${fps}`;
            frameCount = 0;
            lastFpsTime = now;
        }
    }

    requestAnimationFrame(animate);
}

bootstrap();
