import * as THREE from 'three';

/**
 * Helper: creates a cylindrical tube segment connecting two 3D points.
 */
export function createTubeBetween(p1, p2, radius, material, radialSegments = 12) {
    const start = new THREE.Vector3(...p1);
    const end = new THREE.Vector3(...p2);
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = dir.length();
    const geom = new THREE.CylinderGeometry(radius, radius, len, radialSegments);
    const mesh = new THREE.Mesh(geom, material);
    mesh.position.copy(start).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
}

/**
 * Builds the brushed titanium/aluminum tubular chassis, cross-braces,
 * telescopic bed-extension slide rails, and rear anti-tip rollers.
 */
export function buildChassisFrame(mats) {
    const frameGroup = new THREE.Group();
    frameGroup.name = 'metallic_frame';

    const rMain = 0.017;
    const rBrace = 0.013;

    [-1, 1].forEach((side) => {
        const x = side * 0.235;
        // Lower chassis rail
        frameGroup.add(createTubeBetween([x, 0.26, -0.24], [x, 0.26, 0.27], rMain, mats.frameTitanium));
        // Front vertical caster riser
        frameGroup.add(createTubeBetween([x, 0.23, 0.27], [x, 0.44, 0.24], rMain, mats.frameTitanium));
        // Rear axle upright post
        frameGroup.add(createTubeBetween([x, 0.26, -0.21], [x, 0.45, -0.22], rMain, mats.frameTitanium));
        // Diagonal truss strut
        frameGroup.add(createTubeBetween([x, 0.26, -0.18], [x, 0.44, 0.22], rBrace, mats.frameTitanium));
        // Upper seat rail (outer fixed guide for telescopic bed slide)
        frameGroup.add(createTubeBetween([x, 0.44, -0.23], [x, 0.44, 0.26], rMain, mats.brushedAluminum));

        // Linear rail bearing blocks (visible mechanical conversion hardware)
        [-0.08, 0.14].forEach((rz) => {
            const block = new THREE.Mesh(
                new THREE.BoxGeometry(0.036, 0.036, 0.055),
                mats.chromeAccent
            );
            block.position.set(x, 0.455, rz);
            block.castShadow = true;
            frameGroup.add(block);
        });

        // Rear anti-tip stabilizer arm + small nylon roller
        frameGroup.add(createTubeBetween([x * 0.85, 0.25, -0.23], [x * 0.85, 0.075, -0.40], 0.011, mats.matteBlackMetal));
        const roller = new THREE.Mesh(
            new THREE.CylinderGeometry(0.032, 0.032, 0.022, 16),
            mats.rubberTire
        );
        roller.rotation.z = Math.PI / 2;
        roller.position.set(x * 0.85, 0.055, -0.41);
        roller.castShadow = true;
        frameGroup.add(roller);
    });

    // Cross-members for structural rigidity
    const crossPositions = [
        [0.26, -0.20],
        [0.26, 0.22],
        [0.43, -0.22],
        [0.43, 0.23],
    ];
    crossPositions.forEach(([y, z]) => {
        frameGroup.add(createTubeBetween([-0.235, y, z], [0.235, y, z], rBrace, mats.frameTitanium));
    });

    // Rear axle housing tube
    frameGroup.add(createTubeBetween([-0.31, 0.305, -0.20], [0.31, 0.305, -0.20], 0.019, mats.matteBlackMetal));

    return frameGroup;
}

/**
 * Builds a realistic 24-inch motorized rear drive wheel with tire tread,
 * alloy rim, 8 spokes, hubcap, and hand push-rim.
 */
export function buildDriveWheel(mats, sideSign) {
    const wheelGroup = new THREE.Group();
    wheelGroup.name = sideSign > 0 ? 'rear_wheel_left' : 'rear_wheel_right';

    const outerRadius = 0.305;
    const tireTubeRadius = 0.032;
    const rimRadius = outerRadius - tireTubeRadius * 1.65;

    // Pneumatic tire torus (aligned in YZ plane, rotating around X axis)
    const tireGeom = new THREE.TorusGeometry(outerRadius - tireTubeRadius, tireTubeRadius, 14, 36);
    tireGeom.rotateY(Math.PI / 2);
    const tireMesh = new THREE.Mesh(tireGeom, mats.rubberTire);
    tireMesh.castShadow = true;
    tireMesh.receiveShadow = true;
    wheelGroup.add(tireMesh);

    // Subtle tread ribs around tire circumference
    const treadCount = 24;
    for (let i = 0; i < treadCount; i++) {
        const theta = (i / treadCount) * Math.PI * 2;
        const rib = new THREE.Mesh(
            new THREE.BoxGeometry(0.044, 0.008, 0.018),
            mats.rubberTire
        );
        rib.position.set(0, Math.cos(theta) * (outerRadius - 0.002), Math.sin(theta) * (outerRadius - 0.002));
        rib.rotation.x = -theta;
        wheelGroup.add(rib);
    }

    // Alloy wheel rim
    const rimGeom = new THREE.TorusGeometry(rimRadius, 0.013, 10, 32);
    rimGeom.rotateY(Math.PI / 2);
    const rimMesh = new THREE.Mesh(rimGeom, mats.brushedAluminum);
    rimMesh.castShadow = true;
    wheelGroup.add(rimMesh);

    // 8 radial spokes
    for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const spoke = new THREE.Mesh(
            new THREE.CylinderGeometry(0.007, 0.009, rimRadius * 1.9, 8),
            mats.frameTitanium
        );
        spoke.rotation.x = angle;
        spoke.castShadow = true;
        wheelGroup.add(spoke);
    }

    // Central hub & motor flange
    const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.062, 0.062, 0.056, 20),
        mats.matteBlackMetal
    );
    hub.rotation.z = Math.PI / 2;
    hub.castShadow = true;
    wheelGroup.add(hub);

    const hubCap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.036, 0.064, 16),
        mats.accentCyan
    );
    hubCap.rotation.z = Math.PI / 2;
    wheelGroup.add(hubCap);

    // Outer ergonomic push-rim ring
    const pushRimGeom = new THREE.TorusGeometry(rimRadius - 0.018, 0.007, 8, 28);
    pushRimGeom.rotateY(Math.PI / 2);
    const pushRim = new THREE.Mesh(pushRimGeom, mats.chromeAccent);
    pushRim.position.x = sideSign * 0.042;
    wheelGroup.add(pushRim);

    return wheelGroup;
}

/**
 * Builds an articulated front caster wheel assembly with swivel fork & stem.
 */
export function buildCasterAssembly(mats, sideSign) {
    const casterPivot = new THREE.Group();
    casterPivot.name = sideSign > 0 ? 'front_caster_left' : 'front_caster_right';

    // Vertical bearing housing stem
    const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.022, 0.022, 0.05, 14),
        mats.chromeAccent
    );
    stem.position.y = -0.02;
    casterPivot.add(stem);

    // Angled caster fork arms trailing +0.03m forward/back
    [-0.028, 0.028].forEach((offsetX) => {
        casterPivot.add(createTubeBetween([offsetX, -0.035, 0], [offsetX, -0.145, 0.028], 0.009, mats.brushedAluminum));
    });

    // Fork crown
    const crown = new THREE.Mesh(
        new THREE.BoxGeometry(0.072, 0.02, 0.032),
        mats.brushedAluminum
    );
    crown.position.set(0, -0.04, 0.004);
    casterPivot.add(crown);

    // Caster wheel group (centered at axle y = -0.145, z = +0.028 relative to stem at y = 0.24)
    const wheelGroup = new THREE.Group();
    wheelGroup.name = sideSign > 0 ? 'caster_wheel_left' : 'caster_wheel_right';
    wheelGroup.position.set(0, -0.145, 0.028);

    const tireGeom = new THREE.TorusGeometry(0.075, 0.02, 10, 24);
    tireGeom.rotateY(Math.PI / 2);
    const tire = new THREE.Mesh(tireGeom, mats.rubberTire);
    tire.castShadow = true;
    wheelGroup.add(tire);

    const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.034, 16),
        mats.brushedAluminum
    );
    hub.rotation.z = Math.PI / 2;
    wheelGroup.add(hub);

    // Axle bolt
    const bolt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.008, 0.008, 0.074, 10),
        mats.chromeAccent
    );
    bolt.rotation.z = Math.PI / 2;
    wheelGroup.add(bolt);

    casterPivot.add(wheelGroup);
    return { casterPivot, wheelGroup };
}

/**
 * Builds left/right 24V geared DC motor assemblies with cooling fins & brackets.
 */
export function buildMotorAssembly(mats, sideSign) {
    const motorGroup = new THREE.Group();
    motorGroup.name = sideSign > 0 ? 'motor_assembly_left' : 'motor_assembly_right';

    // Main cylindrical motor body
    const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.058, 0.058, 0.14, 18),
        mats.matteBlackMetal
    );
    body.rotation.z = Math.PI / 2;
    body.castShadow = true;
    motorGroup.add(body);

    // Cooling fin rings
    for (let i = -2; i <= 2; i++) {
        const fin = new THREE.Mesh(
            new THREE.CylinderGeometry(0.064, 0.064, 0.008, 18),
            mats.frameTitanium
        );
        fin.rotation.z = Math.PI / 2;
        fin.position.x = i * 0.02;
        motorGroup.add(fin);
    }

    // Gearbox flange facing the drive wheel
    const gearbox = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.11, 0.11),
        mats.brushedAluminum
    );
    gearbox.position.x = sideSign * 0.085;
    gearbox.castShadow = true;
    motorGroup.add(gearbox);

    // Electromagnetic brake end-cap
    const endCap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.044, 0.048, 0.035, 16),
        mats.accentCyan
    );
    endCap.rotation.z = Math.PI / 2;
    endCap.position.x = -sideSign * 0.082;
    motorGroup.add(endCap);

    return motorGroup;
}

/**
 * Builds the under-seat 24V Li-ion battery compartment with status bar & terminals.
 */
export function buildBatteryPack(mats) {
    const batteryGroup = new THREE.Group();
    batteryGroup.name = 'battery_compartment';

    const housing = new THREE.Mesh(
        new THREE.BoxGeometry(0.30, 0.13, 0.27),
        mats.batteryHousing
    );
    housing.castShadow = true;
    housing.receiveShadow = true;
    batteryGroup.add(housing);

    // Top mounting tray
    const tray = new THREE.Mesh(
        new THREE.BoxGeometry(0.33, 0.018, 0.29),
        mats.frameTitanium
    );
    tray.position.y = -0.065;
    batteryGroup.add(tray);

    // Side structural ribs & accent strip
    [-1, 1].forEach((side) => {
        const stripe = new THREE.Mesh(
            new THREE.BoxGeometry(0.008, 0.024, 0.22),
            mats.accentCyan
        );
        stripe.position.set(side * 0.152, 0.02, 0);
        batteryGroup.add(stripe);
    });

    // Charge indicator LEDs on front-side face
    for (let i = 0; i < 4; i++) {
        const led = new THREE.Mesh(
            new THREE.BoxGeometry(0.022, 0.01, 0.008),
            mats.ledGreen
        );
        led.position.set(-0.045 + i * 0.03, 0.025, 0.137);
        batteryGroup.add(led);
    }

    // Power connector terminals
    [-0.04, 0.04].forEach((tx, idx) => {
        const term = new THREE.Mesh(
            new THREE.CylinderGeometry(0.012, 0.012, 0.02, 10),
            idx === 0 ? mats.emergencyRed : mats.matteBlackMetal
        );
        term.position.set(tx, 0.072, -0.09);
        batteryGroup.add(term);
    });

    return batteryGroup;
}

/**
 * Builds the ergonomic cushioned seat (on sliding sub-frame) and articulated
 * reclining backrest with mechanical hinge quadrant and headrest.
 */
export function buildSeatAndBackrest(mats) {
    // 1. Sliding seat pan + cushion
    const seatSlideGroup = new THREE.Group();
    seatSlideGroup.name = 'seat_cushion_assembly';

    // Inner telescopic slide rails
    [-0.215, 0.215].forEach((x) => {
        const innerRail = new THREE.Mesh(
            new THREE.BoxGeometry(0.022, 0.024, 0.44),
            mats.chromeAccent
        );
        innerRail.position.set(x, 0.455, 0.01);
        seatSlideGroup.add(innerRail);
    });

    // Seat support pan
    const pan = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.02, 0.45),
        mats.matteBlackMetal
    );
    pan.position.set(0, 0.468, 0.01);
    pan.castShadow = true;
    seatSlideGroup.add(pan);

    // Main contoured seat cushion
    const seatFoam = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.075, 0.46),
        mats.cushionFabric
    );
    seatFoam.position.set(0, 0.51, 0.01);
    seatFoam.castShadow = true;
    seatFoam.receiveShadow = true;
    seatSlideGroup.add(seatFoam);

    // Side ergonomic bolsters
    [-0.205, 0.205].forEach((bx) => {
        const bolster = new THREE.Mesh(
            new THREE.BoxGeometry(0.055, 0.088, 0.45),
            mats.cushionBolster
        );
        bolster.position.set(bx, 0.516, 0.01);
        bolster.castShadow = true;
        seatSlideGroup.add(bolster);
    });

    // 2. Articulated reclining backrest pivoted at hinge axis (y = 0.48, z = -0.22)
    const backrestPivot = new THREE.Group();
    backrestPivot.name = 'backrest_assembly';
    backrestPivot.position.set(0, 0.48, -0.22);

    // Visible recliner hinge quadrants & actuator clevis
    [-0.235, 0.235].forEach((hx) => {
        const hingeDisc = new THREE.Mesh(
            new THREE.CylinderGeometry(0.042, 0.042, 0.024, 18),
            mats.chromeAccent
        );
        hingeDisc.rotation.z = Math.PI / 2;
        backrestPivot.add(hingeDisc);

        const pivotBolt = new THREE.Mesh(
            new THREE.CylinderGeometry(0.014, 0.014, 0.036, 12),
            mats.matteBlackMetal
        );
        pivotBolt.rotation.z = Math.PI / 2;
        backrestPivot.add(pivotBolt);

        // Upright backrest frame tube
        backrestPivot.add(createTubeBetween([hx, 0, 0], [hx, 0.56, 0], 0.015, mats.frameTitanium));
        // Push handle curving rearward at top
        backrestPivot.add(createTubeBetween([hx, 0.56, 0], [hx, 0.58, -0.11], 0.014, mats.frameTitanium));
        const grip = new THREE.Mesh(
            new THREE.CylinderGeometry(0.018, 0.018, 0.10, 12),
            mats.rubberTire
        );
        grip.rotation.x = Math.PI / 2;
        grip.position.set(hx, 0.58, -0.12);
        backrestPivot.add(grip);
    });

    // Backrest cross-bar
    backrestPivot.add(createTubeBetween([-0.235, 0.44, 0], [0.235, 0.44, 0], 0.012, mats.frameTitanium));

    // Backrest main cushion
    const backCushion = new THREE.Mesh(
        new THREE.BoxGeometry(0.44, 0.48, 0.072),
        mats.cushionFabric
    );
    backCushion.position.set(0, 0.28, 0.032);
    backCushion.castShadow = true;
    backCushion.receiveShadow = true;
    backrestPivot.add(backCushion);

    // Lumbar & side bolsters
    [-0.195, 0.195].forEach((bx) => {
        const bBolster = new THREE.Mesh(
            new THREE.BoxGeometry(0.055, 0.46, 0.088),
            mats.cushionBolster
        );
        bBolster.position.set(bx, 0.28, 0.036);
        backrestPivot.add(bBolster);
    });

    // Headrest stem + ergonomic pillow
    backrestPivot.add(createTubeBetween([0, 0.48, 0.01], [0, 0.62, 0.02], 0.012, mats.chromeAccent));
    const headrest = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.13, 0.068),
        mats.cushionBolster
    );
    headrest.position.set(0, 0.64, 0.035);
    headrest.castShadow = true;
    backrestPivot.add(headrest);

    // Default ergonomic slight recline (~10 degrees backward)
    backrestPivot.rotation.x = -THREE.MathUtils.degToRad(10);

    return { seatSlideGroup, backrestPivot };
}

/**
 * Builds left and right padded armrests with tubular side guards.
 */
export function buildArmrests(mats) {
    const armrestGroup = new THREE.Group();
    armrestGroup.name = 'armrests';

    [-1, 1].forEach((side) => {
        const x = side * 0.265;
        // Front & rear support uprights
        armrestGroup.add(createTubeBetween([x, 0.45, 0.16], [x, 0.69, 0.16], 0.013, mats.frameTitanium));
        armrestGroup.add(createTubeBetween([x, 0.45, -0.15], [x, 0.69, -0.15], 0.013, mats.frameTitanium));
        armrestGroup.add(createTubeBetween([x, 0.69, -0.16], [x, 0.69, 0.18], 0.013, mats.frameTitanium));

        // Side clothing guard panel
        const guard = new THREE.Mesh(
            new THREE.BoxGeometry(0.01, 0.14, 0.28),
            mats.matteBlackMetal
        );
        guard.position.set(x * 0.96, 0.54, 0.0);
        armrestGroup.add(guard);

        // Padded polyurethane arm pad
        const pad = new THREE.Mesh(
            new THREE.BoxGeometry(0.062, 0.034, 0.34),
            mats.cushionFabric
        );
        pad.position.set(x, 0.715, 0.02);
        pad.castShadow = true;
        armrestGroup.add(pad);
    });

    return armrestGroup;
}

/**
 * Builds the hinged & extendable footrest assembly (pivots up for bed mode).
 */
export function buildFootrestAssembly(mats) {
    const legrestPivot = new THREE.Group();
    legrestPivot.name = 'footrest_assembly';
    legrestPivot.position.set(0, 0.45, 0.24);

    // Dual hinge clevises at front of seat frame
    [-0.19, 0.19].forEach((x) => {
        const clevis = new THREE.Mesh(
            new THREE.CylinderGeometry(0.022, 0.022, 0.036, 12),
            mats.chromeAccent
        );
        clevis.rotation.z = Math.PI / 2;
        clevis.position.set(x, 0, 0);
        legrestPivot.add(clevis);

        // Upper fixed legrest sleeve tube
        legrestPivot.add(createTubeBetween([x, 0, 0], [x, -0.22, 0.12], 0.014, mats.frameTitanium));
    });

    // Calf support cushion bar (rotates flat in Bed Mode to align at y = 0.547m)
    const calfPad = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.06, 0.28),
        mats.cushionBolster
    );
    calfPad.position.set(0, -0.108, 0.135);
    calfPad.rotation.x = THREE.MathUtils.degToRad(61.4);
    calfPad.castShadow = true;
    legrestPivot.add(calfPad);

    // Extendable lower telescoping section + footplates
    const footrestExtend = new THREE.Group();
    footrestExtend.name = 'footrest_extension';
    footrestExtend.position.set(0, -0.22, 0.12);

    [-0.19, 0.19].forEach((x) => {
        footrestExtend.add(createTubeBetween([x, 0.03, -0.015], [x, -0.10, 0.055], 0.011, mats.chromeAccent));

        // Hinged textured aluminum footplate
        const plate = new THREE.Mesh(
            new THREE.BoxGeometry(0.165, 0.016, 0.18),
            mats.brushedAluminum
        );
        plate.position.set(x * 0.72, -0.105, 0.125);
        plate.castShadow = true;
        footrestExtend.add(plate);

        // Heel stop lip
        const heelLip = new THREE.Mesh(
            new THREE.BoxGeometry(0.165, 0.028, 0.014),
            mats.matteBlackMetal
        );
        heelLip.position.set(x * 0.72, -0.09, 0.04);
        footrestExtend.add(heelLip);
    });

    legrestPivot.add(footrestExtend);
    return { legrestPivot, footrestExtend };
}

/**
 * Builds the armrest-mounted proportional joystick controller module.
 */
export function buildJoystickModule(mats) {
    const joyGroup = new THREE.Group();
    joyGroup.name = 'joystick_controller';

    // Mounting arm bracket
    joyGroup.add(createTubeBetween([0, -0.02, -0.08], [0, -0.02, 0.01], 0.01, mats.chromeAccent));

    // Angled control pod enclosure
    const pod = new THREE.Mesh(
        new THREE.BoxGeometry(0.075, 0.045, 0.125),
        mats.matteBlackMetal
    );
    pod.castShadow = true;
    joyGroup.add(pod);

    // Rubber gaiter boot
    const boot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.014, 0.022, 0.036, 12),
        mats.rubberTire
    );
    boot.position.set(0, 0.035, 0.018);
    joyGroup.add(boot);

    // Joystick shaft & ergonomic mushroom knob
    const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.006, 0.006, 0.045, 10),
        mats.chromeAccent
    );
    shaft.position.set(0, 0.055, 0.018);
    joyGroup.add(shaft);

    const knob = new THREE.Mesh(
        new THREE.SphereGeometry(0.019, 14, 12),
        mats.matteBlackMetal
    );
    knob.scale.set(1.0, 0.78, 1.0);
    knob.position.set(0, 0.08, 0.018);
    joyGroup.add(knob);

    // Power & battery LED indicators on control panel face
    const ledPower = new THREE.Mesh(
        new THREE.SphereGeometry(0.005, 8, 8),
        mats.ledGreen
    );
    ledPower.position.set(-0.02, 0.025, -0.035);
    joyGroup.add(ledPower);

    const ledMode = new THREE.Mesh(
        new THREE.SphereGeometry(0.005, 8, 8),
        mats.ledCyan
    );
    ledMode.position.set(0.02, 0.025, -0.035);
    joyGroup.add(ledMode);

    return joyGroup;
}

/**
 * Builds the voice-command gooseneck microphone module with windscreen & LED ring.
 */
export function buildMicrophoneModule(mats) {
    const micGroup = new THREE.Group();
    micGroup.name = 'voice_microphone';

    // Base clamp on left armrest frame
    const clamp = new THREE.Mesh(
        new THREE.BoxGeometry(0.035, 0.04, 0.045),
        mats.matteBlackMetal
    );
    micGroup.add(clamp);

    // Segmented flexible gooseneck curve reaching user head height
    const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.02, 0),
        new THREE.Vector3(0.025, 0.14, -0.04),
        new THREE.Vector3(0.01, 0.27, -0.02),
        new THREE.Vector3(-0.045, 0.34, 0.04),
    ]);
    const gooseGeom = new THREE.TubeGeometry(curve, 18, 0.0055, 8, false);
    const gooseMesh = new THREE.Mesh(gooseGeom, mats.chromeAccent);
    gooseMesh.castShadow = true;
    micGroup.add(gooseMesh);

    // Mic capsule + foam windscreen
    const capsule = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.01, 0.042, 12),
        mats.foamWindscreen
    );
    capsule.position.set(-0.055, 0.348, 0.05);
    capsule.rotation.z = Math.PI / 3;
    micGroup.add(capsule);

    // Active voice indicator LED ring
    const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.011, 0.0028, 8, 16),
        mats.ledCyan
    );
    ring.position.set(-0.042, 0.34, 0.042);
    ring.rotation.y = Math.PI / 2;
    micGroup.add(ring);

    return micGroup;
}

/**
 * Builds an HC-SR04 style dual-transducer ultrasonic distance sensor module.
 */
export function buildUltrasonicSensor(mats, name) {
    const sensorGroup = new THREE.Group();
    sensorGroup.name = name;

    // Blue PCB backing board
    const pcb = new THREE.Mesh(
        new THREE.BoxGeometry(0.052, 0.024, 0.006),
        mats.pcbBlue
    );
    sensorGroup.add(pcb);

    // Twin ultrasonic transmitter/receiver cylinders
    [-0.014, 0.014].forEach((tx) => {
        const barrel = new THREE.Mesh(
            new THREE.CylinderGeometry(0.0085, 0.0085, 0.014, 14),
            mats.sensorMesh
        );
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(tx, 0, 0.009);
        sensorGroup.add(barrel);

        const coneInner = new THREE.Mesh(
            new THREE.CylinderGeometry(0.006, 0.006, 0.003, 12),
            mats.matteBlackMetal
        );
        coneInner.rotation.x = Math.PI / 2;
        coneInner.position.set(tx, 0, 0.0155);
        sensorGroup.add(coneInner);
    });

    // Bracket mount
    const bracket = new THREE.Mesh(
        new THREE.BoxGeometry(0.022, 0.018, 0.018),
        mats.matteBlackMetal
    );
    bracket.position.set(0, 0, -0.01);
    sensorGroup.add(bracket);

    return sensorGroup;
}

/**
 * Builds the rear-mounted microcontroller, motor driver & emergency-stop enclosure.
 */
export function buildControllerEnclosure(mats) {
    const ctrlGroup = new THREE.Group();
    ctrlGroup.name = 'controller_enclosure';

    // Main anodized aluminum controller housing
    const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.145, 0.088),
        mats.frameTitanium
    );
    box.castShadow = true;
    box.receiveShadow = true;
    ctrlGroup.add(box);

    // Rear heatsink fins
    for (let i = -4; i <= 4; i++) {
        const fin = new THREE.Mesh(
            new THREE.BoxGeometry(0.006, 0.11, 0.014),
            mats.brushedAluminum
        );
        fin.position.set(i * 0.022, 0.005, -0.048);
        ctrlGroup.add(fin);
    }

    // Status LED panel strip (Power, AI Core, Safety OK)
    const ledMaterials = [mats.ledGreen, mats.ledCyan, mats.ledAmber];
    ledMaterials.forEach((mat, idx) => {
        const led = new THREE.Mesh(
            new THREE.BoxGeometry(0.016, 0.009, 0.008),
            mat
        );
        led.position.set(-0.075 + idx * 0.028, 0.052, -0.045);
        ctrlGroup.add(led);
    });

    // Physical emergency stop mushroom switch on upper corner of controller
    const eStopCollar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.022, 0.022, 0.012, 14),
        mats.ledAmber
    );
    eStopCollar.position.set(0.085, 0.078, 0);
    ctrlGroup.add(eStopCollar);

    const eStopCap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.02, 0.016, 0.018, 14),
        mats.emergencyRed
    );
    eStopCap.position.set(0.085, 0.092, 0);
    ctrlGroup.add(eStopCap);

    // Cable harness glands exiting bottom toward motors
    [-0.06, 0, 0.06].forEach((gx) => {
        const gland = new THREE.Mesh(
            new THREE.CylinderGeometry(0.009, 0.009, 0.022, 10),
            mats.matteBlackMetal
        );
        gland.position.set(gx, -0.08, 0);
        ctrlGroup.add(gland);
    });

    return ctrlGroup;
}
