import * as THREE from 'three';

/**
 * Shared lightweight PBR materials for the Smart Wheelchair 3D simulation.
 * Sharing material instances minimizes draw-call state switches on integrated GPUs.
 */
export function createWheelchairMaterials() {
    return {
        frameTitanium: new THREE.MeshStandardMaterial({
            color: 0x3b4452,
            metalness: 0.78,
            roughness: 0.28,
        }),
        brushedAluminum: new THREE.MeshStandardMaterial({
            color: 0xc2cbd6,
            metalness: 0.85,
            roughness: 0.25,
        }),
        chromeAccent: new THREE.MeshStandardMaterial({
            color: 0xe2e8f0,
            metalness: 0.92,
            roughness: 0.14,
        }),
        matteBlackMetal: new THREE.MeshStandardMaterial({
            color: 0x1b1f26,
            metalness: 0.55,
            roughness: 0.55,
        }),
        rubberTire: new THREE.MeshStandardMaterial({
            color: 0x17191e,
            metalness: 0.05,
            roughness: 0.88,
        }),
        cushionFabric: new THREE.MeshStandardMaterial({
            color: 0x1f2d42,
            metalness: 0.06,
            roughness: 0.76,
        }),
        cushionBolster: new THREE.MeshStandardMaterial({
            color: 0x2a3b55,
            metalness: 0.08,
            roughness: 0.7,
        }),
        batteryHousing: new THREE.MeshStandardMaterial({
            color: 0x232830,
            metalness: 0.25,
            roughness: 0.62,
        }),
        accentCyan: new THREE.MeshStandardMaterial({
            color: 0x0ea5e9,
            metalness: 0.3,
            roughness: 0.35,
            emissive: 0x0284c7,
            emissiveIntensity: 0.25,
        }),
        pcbBlue: new THREE.MeshStandardMaterial({
            color: 0x0f4c81,
            metalness: 0.2,
            roughness: 0.5,
        }),
        sensorMesh: new THREE.MeshStandardMaterial({
            color: 0xd0d7de,
            metalness: 0.88,
            roughness: 0.22,
        }),
        ledGreen: new THREE.MeshStandardMaterial({
            color: 0x22c55e,
            emissive: 0x16a34a,
            emissiveIntensity: 0.9,
            roughness: 0.2,
        }),
        ledCyan: new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            emissive: 0x0ea5e9,
            emissiveIntensity: 0.9,
            roughness: 0.2,
        }),
        ledAmber: new THREE.MeshStandardMaterial({
            color: 0xf59e0b,
            emissive: 0xd97706,
            emissiveIntensity: 0.85,
            roughness: 0.2,
        }),
        emergencyRed: new THREE.MeshStandardMaterial({
            color: 0xdc2626,
            metalness: 0.15,
            roughness: 0.35,
            emissive: 0x991b1b,
            emissiveIntensity: 0.35,
        }),
        foamWindscreen: new THREE.MeshStandardMaterial({
            color: 0x20242c,
            metalness: 0.0,
            roughness: 0.95,
        }),
    };
}
