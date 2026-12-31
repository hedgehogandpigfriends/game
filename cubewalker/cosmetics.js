// Cosmetics Module - Tiny decorative elements for the cube world
// Grass blades, tiny flowers, and bushes placed at tile corners (between tiles)
// These are cosmetic-only and don't affect gameplay

(function() {
    'use strict';

    // Store all cosmetic meshes for cleanup
    window.CosmeticElements = {
        meshes: [],
        
        // Configuration
        config: {
            grassPerFace: 12,       // Number of grass clumps per face
            flowersPerFace: 6,      // Number of tiny flowers per face
            bushesPerFace: 3,       // Number of bushes per face
            grassHeight: 0.08,      // Very small grass
            flowerHeight: 0.06,     // Tiny flowers
            bushSize: 0.12,         // Small bushes
        },
        
        // Flower colors - multiple cheerful options
        flowerColors: [
            0xff6b9d,  // Pink
            0xffd93d,  // Yellow
            0xff8c42,  // Orange
            0x98d8c8,  // Mint
            0xc9b1ff,  // Lavender
            0xf7dc6f,  // Soft yellow
            0xf1948a,  // Coral
        ],
        
        // Grass colors - bright cartoonish palette
        grassColors: [
            0x7ed957,  // Vibrant lime green
            0x90ee90,  // Light green
            0x98fb98,  // Pale green
            0x50c878,  // Emerald green
            0x00ff7f,  // Spring green
            0x32cd32,  // Lime green
        ],
        
        // Bush colors
        bushColors: [
            0x2d5a30,  // Dark bush green
            0x3a6b3d,  // Medium bush
            0x4a7a4d,  // Lighter bush
        ],
        
        // Clear all cosmetic elements
        clear: function(cubeGroup) {
            this.meshes.forEach(mesh => {
                if (mesh.parent) {
                    mesh.parent.remove(mesh);
                }
                if (mesh.geometry) mesh.geometry.dispose();
                if (mesh.material) {
                    if (Array.isArray(mesh.material)) {
                        mesh.material.forEach(m => m.dispose());
                    } else {
                        mesh.material.dispose();
                    }
                }
            });
            this.meshes = [];
        },
        
        // Create a single blade of grass
        createGrassBlade: function(height, color) {
            // Thin triangular blade
            const shape = new THREE.Shape();
            const width = height * 0.15;
            shape.moveTo(0, 0);
            shape.lineTo(width / 2, 0);
            shape.lineTo(0, height);
            shape.lineTo(-width / 2, 0);
            shape.closePath();
            
            const geometry = new THREE.ShapeGeometry(shape);
            const material = new THREE.MeshBasicMaterial({
                color: color,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.9
            });
            
            return new THREE.Mesh(geometry, material);
        },
        
        // Create a clump of grass blades
        createGrassClump: function() {
            const group = new THREE.Group();
            const numBlades = 3 + Math.floor(Math.random() * 3); // 3-5 blades
            
            for (let i = 0; i < numBlades; i++) {
                const height = this.config.grassHeight * (0.7 + Math.random() * 0.6);
                const color = this.grassColors[Math.floor(Math.random() * this.grassColors.length)];
                const blade = this.createGrassBlade(height, color);
                
                // Slight random position offset within clump
                blade.position.x = (Math.random() - 0.5) * 0.04;
                blade.position.z = (Math.random() - 0.5) * 0.04;
                
                // Random rotation for natural look
                blade.rotation.z = (Math.random() - 0.5) * 0.4;
                blade.rotation.y = Math.random() * Math.PI * 2;
                
                group.add(blade);
            }
            
            return group;
        },
        
        // Create a tiny flower
        createFlower: function() {
            const group = new THREE.Group();
            const color = this.flowerColors[Math.floor(Math.random() * this.flowerColors.length)];
            
            // Stem
            const stemGeom = new THREE.CylinderGeometry(0.003, 0.004, this.config.flowerHeight, 4);
            const stemMat = new THREE.MeshBasicMaterial({ color: 0x3d6b40 });
            const stem = new THREE.Mesh(stemGeom, stemMat);
            stem.position.y = this.config.flowerHeight / 2;
            group.add(stem);
            
            // Flower head - tiny petals arranged in circle
            const petalGroup = new THREE.Group();
            const numPetals = 4 + Math.floor(Math.random() * 3); // 4-6 petals
            const petalSize = 0.015 + Math.random() * 0.01;
            
            for (let i = 0; i < numPetals; i++) {
                const angle = (i / numPetals) * Math.PI * 2;
                const petalGeom = new THREE.CircleGeometry(petalSize, 6);
                const petalMat = new THREE.MeshBasicMaterial({
                    color: color,
                    side: THREE.DoubleSide,
                    transparent: true,
                    opacity: 0.95
                });
                const petal = new THREE.Mesh(petalGeom, petalMat);
                petal.position.x = Math.cos(angle) * petalSize * 0.6;
                petal.position.z = Math.sin(angle) * petalSize * 0.6;
                petal.rotation.x = Math.PI / 2;
                petalGroup.add(petal);
            }
            
            // Center of flower
            const centerGeom = new THREE.CircleGeometry(petalSize * 0.4, 6);
            const centerMat = new THREE.MeshBasicMaterial({
                color: 0xffd700,
                side: THREE.DoubleSide
            });
            const center = new THREE.Mesh(centerGeom, centerMat);
            center.position.y = 0.002;
            center.rotation.x = Math.PI / 2;
            petalGroup.add(center);
            
            petalGroup.position.y = this.config.flowerHeight;
            petalGroup.rotation.x = -Math.PI / 2;
            group.add(petalGroup);
            
            return group;
        },
        
        // Create a tiny bush
        createBush: function() {
            const group = new THREE.Group();
            const color = this.bushColors[Math.floor(Math.random() * this.bushColors.length)];
            const size = this.config.bushSize * (0.7 + Math.random() * 0.6);
            
            // Multiple small spheres clustered together
            const numSpheres = 3 + Math.floor(Math.random() * 3);
            
            for (let i = 0; i < numSpheres; i++) {
                const sphereSize = size * (0.3 + Math.random() * 0.4);
                const sphereGeom = new THREE.SphereGeometry(sphereSize, 6, 5);
                const sphereMat = new THREE.MeshBasicMaterial({
                    color: color,
                    transparent: true,
                    opacity: 0.9
                });
                const sphere = new THREE.Mesh(sphereGeom, sphereMat);
                
                // Position spheres to form bush shape
                sphere.position.x = (Math.random() - 0.5) * size * 0.6;
                sphere.position.y = sphereSize * 0.6 + Math.random() * size * 0.3;
                sphere.position.z = (Math.random() - 0.5) * size * 0.6;
                
                group.add(sphere);
            }
            
            return group;
        },
        
        // Get corner positions between tiles (not on tile centers)
        getCornerPositions: function(faceData, cubeSize, halfSize, minCoord, maxCoord) {
            const corners = [];
            
            // Corners are at grid line intersections (between tiles)
            // We want positions slightly offset from exact corners for variety
            for (let u = minCoord; u <= maxCoord + 1; u++) {
                for (let v = minCoord; v <= maxCoord + 1; v++) {
                    // Skip if at exact tile center
                    const coordCenter = (minCoord + maxCoord) / 2;
                    
                    // Position at grid intersection
                    const worldU = (u - 0.5 - coordCenter);
                    const worldV = (v - 0.5 - coordCenter);
                    
                    // Skip corners too close to center (where characters spawn)
                    if (Math.abs(worldU) < 0.8 && Math.abs(worldV) < 0.8) continue;
                    
                    // Add slight random offset so not exactly on corner
                    const offsetU = (Math.random() - 0.5) * 0.25;
                    const offsetV = (Math.random() - 0.5) * 0.25;
                    
                    corners.push({
                        u: worldU + offsetU,
                        v: worldV + offsetV
                    });
                }
            }
            
            return corners;
        },
        
        // Main function to populate a face with cosmetics
        populateFace: function(faceName, faceData, cubeGroup, cubeSize, halfSize, minCoord, maxCoord) {
            const corners = this.getCornerPositions(faceData, cubeSize, halfSize, minCoord, maxCoord);
            
            // Shuffle corners for random placement
            for (let i = corners.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [corners[i], corners[j]] = [corners[j], corners[i]];
            }
            
            let cornerIndex = 0;
            
            // Add grass clumps
            const grassCount = Math.min(this.config.grassPerFace, Math.floor(corners.length * 0.4));
            for (let i = 0; i < grassCount && cornerIndex < corners.length; i++) {
                const corner = corners[cornerIndex++];
                const grass = this.createGrassClump();
                
                // Position on face surface
                const pos = faceData.normal.clone().multiplyScalar(halfSize + 0.01);
                pos.add(faceData.uAxis.clone().multiplyScalar(corner.u));
                pos.add(faceData.vAxis.clone().multiplyScalar(corner.v));
                
                grass.position.copy(pos);
                
                // Orient to face normal
                const quaternion = new THREE.Quaternion();
                quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), faceData.normal);
                grass.quaternion.copy(quaternion);
                
                cubeGroup.add(grass);
                this.meshes.push(grass);
            }
            
            // Add flowers
            const flowerCount = Math.min(this.config.flowersPerFace, Math.floor(corners.length * 0.25));
            for (let i = 0; i < flowerCount && cornerIndex < corners.length; i++) {
                const corner = corners[cornerIndex++];
                const flower = this.createFlower();
                
                const pos = faceData.normal.clone().multiplyScalar(halfSize + 0.01);
                pos.add(faceData.uAxis.clone().multiplyScalar(corner.u));
                pos.add(faceData.vAxis.clone().multiplyScalar(corner.v));
                
                flower.position.copy(pos);
                
                const quaternion = new THREE.Quaternion();
                quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), faceData.normal);
                flower.quaternion.copy(quaternion);
                
                cubeGroup.add(flower);
                this.meshes.push(flower);
            }
            
            // Add bushes
            const bushCount = Math.min(this.config.bushesPerFace, Math.floor(corners.length * 0.15));
            for (let i = 0; i < bushCount && cornerIndex < corners.length; i++) {
                const corner = corners[cornerIndex++];
                const bush = this.createBush();
                
                const pos = faceData.normal.clone().multiplyScalar(halfSize + 0.01);
                pos.add(faceData.uAxis.clone().multiplyScalar(corner.u));
                pos.add(faceData.vAxis.clone().multiplyScalar(corner.v));
                
                bush.position.copy(pos);
                
                const quaternion = new THREE.Quaternion();
                quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), faceData.normal);
                bush.quaternion.copy(quaternion);
                
                cubeGroup.add(bush);
                this.meshes.push(bush);
            }
        },
        
        // Main entry point - call after cube geometry is created
        populate: function(cubeGroup, FACES, cubeSize, halfSize, minCoord, maxCoord) {
            // Clear any existing cosmetics first
            this.clear(cubeGroup);
            
            // Populate each face
            Object.keys(FACES).forEach(faceName => {
                const faceData = FACES[faceName];
                this.populateFace(faceName, faceData, cubeGroup, cubeSize, halfSize, minCoord, maxCoord);
            });
        }
    };
})();