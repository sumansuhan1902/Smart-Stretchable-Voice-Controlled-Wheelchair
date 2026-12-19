import * as THREE from 'three';

const SENSOR_SPECS = [
    { key: 'front_left_cm', pos: [0.20, 0.265, 0.30], yawDeg: 14 },
    { key: 'front_center_cm', pos: [0.00, 0.26, 0.25], yawDeg: 0 },
    { key: 'front_right_cm', pos: [-0.20, 0.265, 0.30], yawDeg: -14 },
    { key: 'rear_cm', pos: [0.00, 0.27, -0.25], yawDeg: 180 },
];

const MAX_BEAM_M = 1.8;

/**
 * Manages 3D virtual obstacle meshes and translucent ultrasonic sensor beams.
 */
export function createObstacleVisualizer(scene, wheelchairRoot) {
    const obstacleGroup = new THREE.Group();
    obstacleGroup.name = 'virtual_obstacles';
    scene.add(obstacleGroup);

    const beamGroup = new THREE.Group();
    beamGroup.name = 'ultrasonic_beams';
    wheelchairRoot.add(beamGroup);

    const obstacleMatNormal = new THREE.MeshStandardMaterial({
        color: 0xd97706,
        metalness: 0.25,
        roughness: 0.55,
    });
    const obstacleMatDanger = new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0x991b1b,
        emissiveIntensity: 0.5,
        metalness: 0.25,
        roughness: 0.45,
    });
    const ringMat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
    });

    const beamMaterials = {};
    const beamMeshes = {};

    // Build 4 translucent ultrasonic beam cones (tip at sensor origin, expanding outward)
    SENSOR_SPECS.forEach((spec) => {
        const mat = new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.14,
            depthWrite: false,
            side: THREE.DoubleSide,
        });
        const geom = new THREE.ConeGeometry(0.28, 1.0, 14, 1, true);
        // Orient cone so apex sits at origin and expands along +Z
        geom.translate(0, -0.5, 0);
        geom.rotateX(-Math.PI / 2);

        const pivot = new THREE.Group();
        pivot.position.set(...spec.pos);
        pivot.rotation.y = THREE.MathUtils.degToRad(spec.yawDeg);

        const mesh = new THREE.Mesh(geom, mat);
        pivot.add(mesh);
        beamGroup.add(pivot);

        beamMaterials[spec.key] = mat;
        beamMeshes[spec.key] = mesh;
    });

    let lastObstacleSignature = '';
    const renderedObstacles = [];

    function syncObstacles(obstacles = [], safetyDistanceCm = 60) {
        const sig = JSON.stringify(obstacles) + `|${safetyDistanceCm}`;
        if (sig === lastObstacleSignature) return;
        lastObstacleSignature = sig;

        // Clear existing obstacle meshes cleanly
        while (obstacleGroup.children.length > 0) {
            const child = obstacleGroup.children.pop();
            child.traverse((obj) => {
                if (obj.geometry) obj.geometry.dispose();
            });
        }
        renderedObstacles.length = 0;

        const safetyOffsetM = Math.max(0.2, safetyDistanceCm / 100);
        obstacles.forEach((obs) => {
            const radius = Number(obs.radius || 0.34);
            const height = Number(obs.height || 0.65);

            const unit = new THREE.Group();
            unit.position.set(Number(obs.x || 0), 0, Number(obs.z || 0));

            const body = new THREE.Mesh(
                new THREE.CylinderGeometry(radius, radius * 1.04, height, 18),
                obstacleMatNormal
            );
            body.position.y = height * 0.5;
            body.castShadow = true;
            body.receiveShadow = true;
            unit.add(body);

            // Top hazard cap
            const cap = new THREE.Mesh(
                new THREE.CylinderGeometry(radius * 0.85, radius * 0.95, 0.05, 18),
                new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 })
            );
            cap.position.y = height + 0.025;
            unit.add(cap);

            // Safety perimeter ring on lab floor
            const halo = new THREE.Mesh(
                new THREE.RingGeometry(radius + safetyOffsetM - 0.03, radius + safetyOffsetM, 32),
                ringMat
            );
            halo.rotation.x = -Math.PI / 2;
            halo.position.y = 0.008;
            unit.add(halo);

            obstacleGroup.add(unit);
            renderedObstacles.push({ data: obs, body });
        });
    }

    function updateSensorVisuals(sensors = {}, wheelchairPose = { x: 0, z: 0 }) {
        const safetyCm = Number(sensors.safety_distance_cm || 60);

        SENSOR_SPECS.forEach((spec) => {
            const distCm = Number(sensors[spec.key] ?? 240);
            const mesh = beamMeshes[spec.key];
            const mat = beamMaterials[spec.key];
            if (!mesh || !mat) return;

            const beamLen = Math.max(0.2, Math.min(MAX_BEAM_M, distCm / 100));
            mesh.scale.set(beamLen, beamLen, beamLen);

            if (distCm <= safetyCm) {
                mat.color.setHex(0xef4444);
                mat.opacity = 0.34;
            } else if (distCm <= safetyCm * 1.75) {
                mat.color.setHex(0xf59e0b);
                mat.opacity = 0.22;
            } else {
                mat.color.setHex(0x38bdf8);
                mat.opacity = 0.12;
            }
        });

        // Highlight obstacles that are inside safety range
        const safetyM = safetyCm / 100;
        renderedObstacles.forEach(({ data, body }) => {
            const dist = Math.hypot(
                Number(data.x) - wheelchairPose.x,
                Number(data.z) - wheelchairPose.z
            ) - Number(data.radius || 0.34) - 0.35;
            body.material = dist <= safetyM ? obstacleMatDanger : obstacleMatNormal;
        });
    }

    function setBeamsVisible(visible) {
        beamGroup.visible = Boolean(visible);
    }

    return {
        syncObstacles,
        updateSensorVisuals,
        setBeamsVisible,
    };
}
