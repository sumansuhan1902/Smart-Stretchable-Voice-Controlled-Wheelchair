import * as THREE from 'three';

function shortestAngleDelta(current, target) {
    let diff = (target - current + Math.PI) % (Math.PI * 2);
    if (diff < 0) diff += Math.PI * 2;
    return diff - Math.PI;
}

const SENSOR_MOUNTS = [
    { key: 'front_left_cm', lx: 0.20, lz: 0.30, yawDeg: 14 },
    { key: 'front_center_cm', lx: 0.00, lz: 0.25, yawDeg: 0 },
    { key: 'front_right_cm', lx: -0.20, lz: 0.30, yawDeg: -14 },
    { key: 'rear_cm', lx: 0.00, lz: -0.25, yawDeg: 180 },
];

const MAX_RANGE_CM = 240;
const HALF_CONE_TAN = Math.tan(THREE.MathUtils.degToRad(24));

/**
 * Evaluates 4-channel ultrasonic distances in XZ space at 60 FPS for zero-lag safety stops.
 */
export function evaluateLocalSensors(wx, wz, headingRad, obstacles = [], arenaHalfExtent = 4.2, safetyCm = 60) {
    const cosH = Math.cos(headingRad);
    const sinH = Math.sin(headingRad);
    const wallBound = arenaHalfExtent + 0.4;
    const result = { safety_distance_cm: safetyCm };

    for (const m of SENSOR_MOUNTS) {
        const sx = wx + m.lx * cosH + m.lz * sinH;
        const sz = wz - m.lx * sinH + m.lz * cosH;
        const beamAngle = headingRad + THREE.MathUtils.degToRad(m.yawDeg);
        const dx = Math.sin(beamAngle);
        const dz = Math.cos(beamAngle);

        let minDistM = MAX_RANGE_CM / 100;

        for (const [val, dir] of [[sx, dx], [sz, dz]]) {
            if (Math.abs(dir) > 1e-6) {
                const tWall = dir > 0 ? (wallBound - val) / dir : (-wallBound - val) / dir;
                if (tWall >= 0 && tWall < minDistM) {
                    minDistM = tWall;
                }
            }
        }

        for (const obs of obstacles) {
            const ox = Number(obs.x) - sx;
            const oz = Number(obs.z) - sz;
            const r = Number(obs.radius || 0.34);
            if (Math.hypot(ox, oz) <= r) {
                minDistM = 0;
                break;
            }
            const proj = ox * dx + oz * dz;
            if (proj <= 0) continue;
            const perp = Math.abs(ox * dz - oz * dx);
            if (perp <= r + proj * HALF_CONE_TAN) {
                const surfaceDist = Math.max(0, proj - r);
                if (surfaceDist < minDistM) {
                    minDistM = surfaceDist;
                }
            }
        }

        result[m.key] = Math.round(Math.min(MAX_RANGE_CM, minDistM * 100) * 10) / 10;
    }

    const frontMin = Math.min(result.front_left_cm, result.front_center_cm, result.front_right_cm);
    const rearMin = result.rear_cm;
    result.frontMin = frontMin;
    result.rearMin = rearMin;
    result.closest_obstacle_cm = Math.min(frontMin, rearMin);
    result.obstacle_detected = result.closest_obstacle_cm <= safetyCm;
    return result;
}

/**
 * Drives 3D wheelchair locomotion, wheel rotation, caster swiveling,
 * obstacle safety stopping, and wheelchair-to-bed transformation animation.
 */
export function createWheelchairMotionController(wheelchair, specs = {}) {
    const rearRadius = specs.rear_wheel_radius_m || 0.305;
    const casterRadius = specs.caster_wheel_radius_m || 0.095;
    const trackWidth = specs.track_width_m || 0.62;
    const arenaBound = specs.arena_half_extent_m || 4.2;

    const pose = {
        x: 0,
        z: 0,
        headingRad: 0,
        linearSpeed: 0,
        angularSpeed: 0,
        atBoundary: false,
        bedProgress: 0,
        obstacleStopped: false,
    };

    let casterYawLeft = 0;
    let casterYawRight = 0;

    function resetPose() {
        pose.x = 0;
        pose.z = 0;
        pose.headingRad = 0;
        pose.linearSpeed = 0;
        pose.angularSpeed = 0;
        pose.atBoundary = false;
        pose.bedProgress = 0;
        pose.obstacleStopped = false;

        casterYawLeft = 0;
        casterYawRight = 0;

        wheelchair.root.position.set(0, 0, 0);
        wheelchair.root.rotation.set(0, 0, 0);
        wheelchair.setBedTransformation(0);

        wheelchair.wheels.rearLeft.rotation.x = 0;
        wheelchair.wheels.rearRight.rotation.x = 0;
        wheelchair.wheels.casterLeftPivot.rotation.y = 0;
        wheelchair.wheels.casterRightPivot.rotation.y = 0;
        wheelchair.wheels.casterLeftWheel.rotation.x = 0;
        wheelchair.wheels.casterRightWheel.rotation.x = 0;
    }

    function update(dtSeconds, simState) {
        if (!simState || dtSeconds <= 0) {
            return { dx: 0, dz: 0, sensors: null, ...pose };
        }

        const dt = Math.min(dtSeconds, 0.08);
        const safety = simState.safety || {};
        const movement = simState.movement || {};
        const transformation = simState.transformation || {};
        const obstacles = simState.obstacles || [];
        const safetyDistCm = Number(simState.sensors?.safety_distance_cm || 60);

        // 1. Animate Wheelchair <-> Bed mechanical transformation
        const targetBed = Number(transformation.target_progress ?? 0);
        let bedTransitionJustFinished = false;
        if (Math.abs(targetBed - pose.bedProgress) > 0.001) {
            const strokeStep = dt / 2.2;
            const prev = pose.bedProgress;
            if (targetBed > prev) {
                pose.bedProgress = Math.min(targetBed, prev + strokeStep);
            } else {
                pose.bedProgress = Math.max(targetBed, prev - strokeStep);
            }
            wheelchair.setBedTransformation(pose.bedProgress);
            if (Math.abs(targetBed - pose.bedProgress) <= 0.001) {
                pose.bedProgress = targetBed;
                wheelchair.setBedTransformation(pose.bedProgress);
                bedTransitionJustFinished = true;
            }
        }

        // 2. Evaluate local 4-channel ultrasonic distances
        const liveSensors = evaluateLocalSensors(
            pose.x,
            pose.z,
            pose.headingRad,
            obstacles,
            arenaBound,
            safetyDistCm
        );

        const inBedOrLocked =
            Boolean(safety.emergency_stop) ||
            Boolean(safety.motion_locked) ||
            simState.mode !== 'WHEELCHAIR' ||
            pose.bedProgress > 0.02 ||
            movement.direction === 'NONE' ||
            movement.status === 'IDLE' ||
            movement.status === 'EMERGENCY_STOP' ||
            movement.status === 'OBSTACLE_STOP';

        let obstacleTriggeredStop = false;

        if (inBedOrLocked) {
            pose.linearSpeed = 0;
            pose.angularSpeed = 0;
            pose.obstacleStopped = false;
        } else {
            // Check safety threshold in active direction of travel
            if (movement.direction === 'FORWARD' && liveSensors.frontMin <= safetyDistCm) {
                pose.linearSpeed = 0;
                pose.angularSpeed = 0;
                obstacleTriggeredStop = true;
            } else if (movement.direction === 'BACKWARD' && liveSensors.rearMin <= safetyDistCm) {
                pose.linearSpeed = 0;
                pose.angularSpeed = 0;
                obstacleTriggeredStop = true;
            } else {
                const targetLinear = Number(movement.speed_mps || 0);
                const targetAngular = Number(movement.angular_rps || 0);
                const rampAlpha = Math.min(1, dt * 10);
                pose.linearSpeed = THREE.MathUtils.lerp(pose.linearSpeed, targetLinear, rampAlpha);
                pose.angularSpeed = THREE.MathUtils.lerp(pose.angularSpeed, targetAngular, rampAlpha);
            }
        }

        const prevX = pose.x;
        const prevZ = pose.z;

        pose.headingRad += pose.angularSpeed * dt;
        const rawX = pose.x + Math.sin(pose.headingRad) * pose.linearSpeed * dt;
        const rawZ = pose.z + Math.cos(pose.headingRad) * pose.linearSpeed * dt;

        const clampedX = THREE.MathUtils.clamp(rawX, -arenaBound, arenaBound);
        const clampedZ = THREE.MathUtils.clamp(rawZ, -arenaBound, arenaBound);
        pose.atBoundary = (clampedX !== rawX || clampedZ !== rawZ) && Math.abs(pose.linearSpeed) > 0.001;
        pose.x = clampedX;
        pose.z = clampedZ;

        wheelchair.root.position.set(pose.x, 0, pose.z);
        wheelchair.root.rotation.y = pose.headingRad;

        // Rear drive wheel rotation
        const vLeft = pose.linearSpeed - pose.angularSpeed * (trackWidth * 0.5);
        const vRight = pose.linearSpeed + pose.angularSpeed * (trackWidth * 0.5);
        wheelchair.wheels.rearLeft.rotation.x += (vLeft * dt) / rearRadius;
        wheelchair.wheels.rearRight.rotation.x += (vRight * dt) / rearRadius;

        // Front caster swivel & rolling
        const casterZ = 0.27;
        const casterX = 0.235;
        const casterAlpha = Math.min(1, dt * 9);

        const vxL = pose.angularSpeed * casterZ;
        const vzL = pose.linearSpeed - pose.angularSpeed * casterX;
        const speedL = Math.hypot(vxL, vzL);
        if (speedL > 0.015) {
            casterYawLeft += shortestAngleDelta(casterYawLeft, Math.atan2(vxL, vzL)) * casterAlpha;
            wheelchair.wheels.casterLeftPivot.rotation.y = casterYawLeft;
            wheelchair.wheels.casterLeftWheel.rotation.x += (speedL * dt) / casterRadius;
        }

        const vxR = pose.angularSpeed * casterZ;
        const vzR = pose.linearSpeed + pose.angularSpeed * casterX;
        const speedR = Math.hypot(vxR, vzR);
        if (speedR > 0.015) {
            casterYawRight += shortestAngleDelta(casterYawRight, Math.atan2(vxR, vzR)) * casterAlpha;
            wheelchair.wheels.casterRightPivot.rotation.y = casterYawRight;
            wheelchair.wheels.casterRightWheel.rotation.x += (speedR * dt) / casterRadius;
        }

        return {
            dx: pose.x - prevX,
            dz: pose.z - prevZ,
            x: pose.x,
            z: pose.z,
            headingDeg: THREE.MathUtils.radToDeg(pose.headingRad),
            linearSpeed: pose.linearSpeed,
            angularSpeed: pose.angularSpeed,
            atBoundary: pose.atBoundary,
            bedProgress: pose.bedProgress,
            bedTransitionJustFinished,
            obstacleTriggeredStop,
            sensors: liveSensors,
        };
    }

    return {
        update,
        resetPose,
        getPose: () => ({
            x: pose.x,
            z: pose.z,
            headingDeg: THREE.MathUtils.radToDeg(pose.headingRad),
            linearSpeed: pose.linearSpeed,
            angularSpeed: pose.angularSpeed,
            atBoundary: pose.atBoundary,
            bedProgress: pose.bedProgress,
        }),
    };
}
