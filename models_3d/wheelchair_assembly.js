import * as THREE from 'three';
import { createWheelchairMaterials } from './materials.js';
import {
    buildArmrests,
    buildBatteryPack,
    buildCasterAssembly,
    buildChassisFrame,
    buildControllerEnclosure,
    buildDriveWheel,
    buildFootrestAssembly,
    buildJoystickModule,
    buildMicrophoneModule,
    buildMotorAssembly,
    buildSeatAndBackrest,
    buildUltrasonicSensor,
} from './wheelchair_parts.js';

/**
 * Component metadata catalog for interactive CAD inspection & highlighting.
 */
export const WHEELCHAIR_COMPONENT_CATALOG = [
    { key: 'metallic_frame', label: 'Metallic Frame & Slide Rails', desc: 'Brushed aluminum/titanium chassis with telescopic bed-conversion guide rails' },
    { key: 'drive_wheels', label: 'Motorized Rear Wheels (24")', desc: 'Pneumatic treaded tires, 8-spoke alloy rims, and ergonomic push-rims' },
    { key: 'front_casters', label: 'Front Swivel Caster Wheels', desc: '7.5-inch swivel caster assemblies with trailing forks' },
    { key: 'seat_and_backrest', label: 'Cushioned Seat & Reclining Backrest', desc: 'Contoured foam cushions on linear slide & mechanical hinge pivot' },
    { key: 'armrests', label: 'Ergonomic Armrests', desc: 'Padded armrests with side guards and peripheral mounts' },
    { key: 'footrests', label: 'Articulated Footrests', desc: 'Hinged legrest tubes and telescoping aluminum footplates' },
    { key: 'joystick_controller', label: 'Joystick Module', desc: 'Proportional drive joystick pod with power & mode LEDs' },
    { key: 'voice_microphone', label: 'Voice Control Microphone', desc: 'Gooseneck acoustic microphone with windscreen & status ring' },
    { key: 'battery_compartment', label: '24V Battery Compartment', desc: 'Under-seat dual Li-ion pack enclosure with charge indicator' },
    { key: 'motor_assemblies', label: '24V Geared Motor Assemblies', desc: 'Left & right differential transaxle drive motors with cooling fins' },
    { key: 'ultrasonic_sensors', label: 'Ultrasonic Sensor Array (4x)', desc: 'Front-left, front-center, front-right, and rear HC-SR04 virtual sensors' },
    { key: 'controller_enclosure', label: 'Controller & E-Stop Enclosure', desc: 'Heatsink-cooled motor/AI controller box with physical E-Stop button' },
];

/**
 * Assembles the complete articulated 3D Smart Wheelchair.
 *
 * Coordinate convention:
 *   +Y : Up (floor plane y = 0.0)
 *   +Z : Forward direction of wheelchair travel
 *   +X : Patient's Left side | -X : Patient's Right side
 */
export function createSmartWheelchair() {
    const mats = createWheelchairMaterials();
    const root = new THREE.Group();
    root.name = 'smart_wheelchair_root';

    // 1. Metallic Chassis Frame
    const frameGroup = buildChassisFrame(mats);
    root.add(frameGroup);

    // 2. Large Motorized Rear Wheels (Radius = 0.305m -> axle y = 0.305m)
    const driveWheelsGroup = new THREE.Group();
    driveWheelsGroup.name = 'drive_wheels';

    const rearLeftWheel = buildDriveWheel(mats, 1);
    rearLeftWheel.position.set(0.32, 0.305, -0.20);
    driveWheelsGroup.add(rearLeftWheel);

    const rearRightWheel = buildDriveWheel(mats, -1);
    rearRightWheel.position.set(-0.32, 0.305, -0.20);
    driveWheelsGroup.add(rearRightWheel);
    root.add(driveWheelsGroup);

    // 3. Front Swivel Caster Wheels (Stem y = 0.24m, wheel radius 0.095m touches y = 0)
    const castersGroup = new THREE.Group();
    castersGroup.name = 'front_casters';

    const leftCaster = buildCasterAssembly(mats, 1);
    leftCaster.casterPivot.position.set(0.235, 0.24, 0.27);
    castersGroup.add(leftCaster.casterPivot);

    const rightCaster = buildCasterAssembly(mats, -1);
    rightCaster.casterPivot.position.set(-0.235, 0.24, 0.27);
    castersGroup.add(rightCaster.casterPivot);
    root.add(castersGroup);

    // 4. Motor Assemblies (coaxial with rear drive axle)
    const motorsGroup = new THREE.Group();
    motorsGroup.name = 'motor_assemblies';

    const leftMotor = buildMotorAssembly(mats, 1);
    leftMotor.position.set(0.165, 0.305, -0.20);
    motorsGroup.add(leftMotor);

    const rightMotor = buildMotorAssembly(mats, -1);
    rightMotor.position.set(-0.165, 0.305, -0.20);
    motorsGroup.add(rightMotor);
    root.add(motorsGroup);

    // 5. Under-seat Battery Compartment
    const batteryGroup = buildBatteryPack(mats);
    batteryGroup.position.set(0, 0.31, -0.02);
    root.add(batteryGroup);

    // 6. Cushioned Seat (sliding) + Reclining Backrest
    const seatAndBackGroup = new THREE.Group();
    seatAndBackGroup.name = 'seat_and_backrest';
    const { seatSlideGroup, backrestPivot } = buildSeatAndBackrest(mats);
    seatAndBackGroup.add(seatSlideGroup);
    seatAndBackGroup.add(backrestPivot);
    root.add(seatAndBackGroup);

    // 7. Armrests (mounted cleanly alongside seat chassis)
    const armrestsGroup = buildArmrests(mats);
    root.add(armrestsGroup);

    // 8. Articulated Footrests
    const { legrestPivot, footrestExtend } = buildFootrestAssembly(mats);
    root.add(legrestPivot);

    // 9. Joystick Module (Right Armrest: -X side)
    const joystickGroup = buildJoystickModule(mats);
    joystickGroup.position.set(-0.265, 0.725, 0.22);
    root.add(joystickGroup);

    // 10. Voice Microphone (Left Armrest/Frame: +X side)
    const micGroup = buildMicrophoneModule(mats);
    micGroup.position.set(0.278, 0.70, 0.14);
    root.add(micGroup);

    // 11. Ultrasonic Sensor Array (4x)
    const sensorsGroup = new THREE.Group();
    sensorsGroup.name = 'ultrasonic_sensors';

    const sensorFL = buildUltrasonicSensor(mats, 'sensor_front_left');
    sensorFL.position.set(0.20, 0.265, 0.295);
    sensorFL.rotation.y = THREE.MathUtils.degToRad(14);
    sensorsGroup.add(sensorFL);

    const sensorFC = buildUltrasonicSensor(mats, 'sensor_front_center');
    sensorFC.position.set(0, 0.26, 0.242);
    sensorsGroup.add(sensorFC);

    const sensorFR = buildUltrasonicSensor(mats, 'sensor_front_right');
    sensorFR.position.set(-0.20, 0.265, 0.295);
    sensorFR.rotation.y = THREE.MathUtils.degToRad(-14);
    sensorsGroup.add(sensorFR);

    const sensorRear = buildUltrasonicSensor(mats, 'sensor_rear');
    sensorRear.position.set(0, 0.27, -0.245);
    sensorRear.rotation.y = Math.PI;
    sensorsGroup.add(sensorRear);

    root.add(sensorsGroup);

    // 12. Rear Controller & E-Stop Enclosure
    const controllerGroup = buildControllerEnclosure(mats);
    controllerGroup.position.set(0, 0.36, -0.285);
    root.add(controllerGroup);

    // Map of named subsystem groups for interactive component inspection
    const components = {
        metallic_frame: frameGroup,
        drive_wheels: driveWheelsGroup,
        front_casters: castersGroup,
        seat_and_backrest: seatAndBackGroup,
        armrests: armrestsGroup,
        footrests: legrestPivot,
        joystick_controller: joystickGroup,
        voice_microphone: micGroup,
        battery_compartment: batteryGroup,
        motor_assemblies: motorsGroup,
        ultrasonic_sensors: sensorsGroup,
        controller_enclosure: controllerGroup,
    };

    // Store original materials for non-destructive inspection highlighting
    const originalMaterialMap = new Map();
    root.traverse((obj) => {
        if (obj.isMesh) {
            originalMaterialMap.set(obj, obj.material);
        }
    });

    const highlightMaterial = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.55,
        metalness: 0.3,
        roughness: 0.3,
    });

    const dimMaterial = new THREE.MeshStandardMaterial({
        color: 0x334155,
        metalness: 0.2,
        roughness: 0.75,
        transparent: true,
        opacity: 0.26,
    });

    function setInspectionHighlight(componentKey) {
        // Restore everything first
        originalMaterialMap.forEach((mat, mesh) => {
            mesh.material = mat;
        });
        if (!componentKey || !components[componentKey]) {
            return;
        }
        // Dim non-selected parts and highlight the selected subsystem
        root.traverse((obj) => {
            if (obj.isMesh) {
                obj.material = dimMaterial;
            }
        });
        components[componentKey].traverse((obj) => {
            if (obj.isMesh) {
                obj.material = highlightMaterial;
            }
        });
    }

    function setBedTransformation(progress) {
        const p = THREE.MathUtils.clamp(Number(progress) || 0, 0, 1);
        // Smooth ease-in-out curve for realistic linear actuator motion
        const eased = p * p * (3 - 2 * p);

        // 1. Slide seat forward along telescopic guide rails (+0.16m)
        const seatSlideZ = eased * 0.16;
        seatSlideGroup.position.z = seatSlideZ;

        // 2. Recline backrest from -10 deg (upright) to -90 deg (flat horizontal)
        //    and advance hinge carriage forward (-0.22 -> -0.06) to meet slid seat
        backrestPivot.rotation.x = -THREE.MathUtils.degToRad(10 + eased * 80);
        backrestPivot.position.z = -0.22 + eased * 0.16;

        // 3. Shift legrest pivot with seat and swing up to horizontal (-61.4 deg)
        legrestPivot.position.z = 0.24 + seatSlideZ;
        legrestPivot.rotation.x = -THREE.MathUtils.degToRad(eased * 61.4);

        // 4. Telescope lower footrest extension outward along legrest tube axis
        const ext = eased * 0.14;
        footrestExtend.position.set(0, -0.22 - ext * 0.878, 0.12 + ext * 0.479);
    }

    return {
        root,
        components,
        wheels: {
            rearLeft: rearLeftWheel,
            rearRight: rearRightWheel,
            casterLeftPivot: leftCaster.casterPivot,
            casterRightPivot: rightCaster.casterPivot,
            casterLeftWheel: leftCaster.wheelGroup,
            casterRightWheel: rightCaster.wheelGroup,
        },
        joints: {
            seatSlide: seatSlideGroup,
            backrestPivot,
            legrestPivot,
            footrestExtend,
        },
        setInspectionHighlight,
        setBedTransformation,
    };
}
