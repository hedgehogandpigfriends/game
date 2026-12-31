// Alternative Cube Meshes - Trees and Rocks that behave like 1x1x1 cubes
// These decorative objects occupy the same tile space and function identically to cubes
// for gameplay purposes (blocking, rogue climbing, etc.)

(function() {
    'use strict';

    window.AltCubes = {
        // Types of alternative cube meshes
        types: ['tree', 'rock'],
        
        // Chance that a building cube will be replaced with an alt cube (0.5 = 50%)
        replacementChance: 0.5,
        
        // Color palettes for variety
        treeColors: {
            trunk: [0x4a3728, 0x5c4033, 0x6b4423, 0x3d2817],
            foliage: [0x228b22, 0x2e8b57, 0x3cb371, 0x006400, 0x32cd32]
        },
        
        rockColors: [
            0x696969, // Dim gray
            0x808080, // Gray
            0x5a5a5a, // Dark gray
            0x7a7a7a, // Light gray
            0x6b6b6b, // Medium gray
            0x4a4a4a  // Darker gray
        ],
        
        // Random helper
        randomChoice: function(arr) {
            return arr[Math.floor(Math.random() * arr.length)];
        },
        
        // Check if this cube should be replaced with an alt mesh
        shouldReplace: function() {
            return Math.random() < this.replacementChance;
        },
        
        // Get a random alt type
        getRandomType: function() {
            return this.randomChoice(this.types);
        },
        
        // Create a simple tree mesh (same 0.9 x 0.9 x 0.9 bounds as cube)
        // The tree has a trunk and foliage, designed to fit within the cube space
        createTreeMesh: function() {
            const group = new THREE.Group();
            
            const trunkColor = this.randomChoice(this.treeColors.trunk);
            const foliageColor = this.randomChoice(this.treeColors.foliage);
            
            // Trunk - cylinder in center bottom half
            const trunkRadius = 0.1 + Math.random() * 0.05;
            const trunkHeight = 0.4 + Math.random() * 0.1;
            const trunkGeom = new THREE.CylinderGeometry(
                trunkRadius * 0.8, // top radius
                trunkRadius,       // bottom radius  
                trunkHeight, 
                8
            );
            const trunkMat = new THREE.MeshBasicMaterial({ 
                color: trunkColor,
                transparent: true,
                opacity: 0.95
            });
            const trunk = new THREE.Mesh(trunkGeom, trunkMat);
            trunk.position.y = trunkHeight / 2;
            group.add(trunk);
            
            // Rounded foliage style (deciduous tree)
            const foliageRadius = 0.3 + Math.random() * 0.1;
            const foliageGeom = new THREE.IcosahedronGeometry(foliageRadius, 1);
            const foliageMat = new THREE.MeshBasicMaterial({ 
                color: foliageColor,
                transparent: true,
                opacity: 0.85
            });
            const foliage = new THREE.Mesh(foliageGeom, foliageMat);
            foliage.position.y = trunkHeight + foliageRadius * 0.6;
            // Add some random squash/stretch
            foliage.scale.y = 0.8 + Math.random() * 0.4;
            foliage.scale.x = 0.9 + Math.random() * 0.2;
            foliage.scale.z = 0.9 + Math.random() * 0.2;
            group.add(foliage);
            
            // Mark as alt cube for potential future reference
            group.userData.isAltCube = true;
            group.userData.altType = 'tree';
            
            return group;
        },
        
        // Create a simple rock mesh (same 0.9 x 0.9 x 0.9 bounds as cube)
        // Rocks should reach full cube height (0.9) so rogues don't float when standing on them
        createRockMesh: function() {
            const group = new THREE.Group();
            
            const rockColor = this.randomChoice(this.rockColors);
            
            // Target height is 0.9 to match cube tiles (so rogues can stand on top properly)
            const targetHeight = 0.9;
            
            // Single boulder style - scaled to reach cube height
            const baseRadius = 0.4 + Math.random() * 0.05;
            const rockGeom = new THREE.DodecahedronGeometry(baseRadius, 0);
            const rockMat = new THREE.MeshBasicMaterial({ 
                color: rockColor,
                transparent: true,
                opacity: 0.9
            });
            const rock = new THREE.Mesh(rockGeom, rockMat);
            // Position rock so its top reaches target height
            rock.position.y = targetHeight / 2;
            // Random rotation for variety (reduced to avoid height changes)
            rock.rotation.x = Math.random() * Math.PI * 0.1;
            rock.rotation.z = Math.random() * Math.PI * 0.1;
            // Scale to fill cube space - height should be ~0.9
            rock.scale.y = targetHeight / (baseRadius * 2);
            rock.scale.x = 0.9 + Math.random() * 0.15;
            rock.scale.z = 0.9 + Math.random() * 0.15;
            group.add(rock);
            
            // Mark as alt cube
            group.userData.isAltCube = true;
            group.userData.altType = 'rock';
            
            return group;
        },
        
        // Main function to create an alt cube mesh based on type
        createAltCubeMesh: function(type) {
            switch(type) {
                case 'tree':
                    return this.createTreeMesh();
                case 'rock':
                    return this.createRockMesh();
                default:
                    return this.createRockMesh();
            }
        },
        
        // Create an alt cube with proper positioning and userData (matching buildingCubes structure)
        // This replaces the standard cube creation in createRandomBuildingCubes
        createAltCube: function(face, u, v, faceData, faceNormal) {
            const type = this.getRandomType();
            const altMesh = this.createAltCubeMesh(type);
            
            // Add the same userData as regular building cubes for click detection
            altMesh.userData.isBuildingCube = true;
            altMesh.userData.isAltCube = true;  // Mark as alt cube for wireframe visibility control
            altMesh.userData.face = face;
            altMesh.userData.u = u;
            altMesh.userData.v = v;
            
            // Add edge outline box to match the cube aesthetic and help with click detection
            // Wireframes start hidden and are shown only when a rogue is selected
            const outlineGeom = new THREE.BoxGeometry(0.9, 0.9, 0.9);
            const edgesMaterial = new THREE.LineBasicMaterial({ 
                color: 0x1a1a1a, 
                transparent: true, 
                opacity: 0.3 
            });
            const edges = new THREE.LineSegments(
                new THREE.EdgesGeometry(outlineGeom), 
                edgesMaterial
            );
            edges.userData.isBuildingCube = true;
            edges.userData.face = face;
            edges.userData.u = u;
            edges.userData.v = v;
            // Move edges up slightly so they frame the object
            edges.position.y = 0.45;
            edges.visible = false;  // Hidden by default, shown when rogue selected
            altMesh.add(edges);
            
            return altMesh;
        }
    };
})();