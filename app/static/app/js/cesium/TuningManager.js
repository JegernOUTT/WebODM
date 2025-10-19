/**
 * TuningManager - Handles coordinate correction and tuning functionality for 3D models
 */

import { Cesium } from './cesium-init';
import TransformationHandler from './TransformationHandler';

export default class TuningManager {
    constructor(map, projectId, taskId) {
        this.map = map;
        this.projectId = projectId;
        this.taskId = taskId;
        this.tileset = null;
        this.eventHandlers = {};
        this.transformationHandler = null;
        
        // Transformation state (real-time preview)
        this.state = {
            translationX: 0,
            translationY: 0,
            translationZ: 0,
            rotationX: 0,
            rotationY: 0,
            rotationZ: 0
        };
        
        // Applied/permanent transformations (accumulated)
        this.appliedState = {
            translationX: 0,
            translationY: 0,
            translationZ: 0,
            rotationX: 0,
            rotationY: 0,
            rotationZ: 0
        };
        
        // Control flags
        this.keyboardEnabled = false;
        this.tuningActive = false;
        
        // Bind methods
        this.handleKeyPress = this.handleKeyPress.bind(this);
        
        // Setup keyboard event listener
        document.addEventListener('keydown', this.handleKeyPress);
    }
    
    destroy() {
        document.removeEventListener('keydown', this.handleKeyPress);
        this.eventHandlers = {};
    }
    
    // Event system
    on(event, callback) {
        if (!this.eventHandlers[event]) {
            this.eventHandlers[event] = [];
        }
        this.eventHandlers[event].push(callback);
    }
    
    off(event, callback) {
        if (this.eventHandlers[event]) {
            this.eventHandlers[event] = this.eventHandlers[event].filter(cb => cb !== callback);
        }
    }
    
    emit(event, data) {
        if (this.eventHandlers[event]) {
            this.eventHandlers[event].forEach(callback => callback(data));
        }
    }
    
    // Set the tileset to work with
    setTileset(tileset) {
        this.tileset = tileset;
        
        // Create transformation handler for this tileset
        if (tileset && this.map) {
            this.transformationHandler = new TransformationHandler(this.map, tileset);
            
            // Forward transformation handler events
            this.transformationHandler.on('transformationApplied', (data) => {
                this.emit('transformationHandled', data);
            });
        }
    }
    
    // Get current transformation state
    getState() {
        return { ...this.state };
    }
    
    // Update transformation state (real-time preview)
    updateState(newState) {
        this.state = { ...this.state, ...newState };
        this.emit('stateChanged', this.state);
        
        // Apply real-time transformations if tuning is active
        if (this.tuningActive) {
            this.applyCoordinateCorrection();
        }
    }
    
    // Set tuning mode (enables/disables real-time preview)
    setTuningActive(active) {
        this.tuningActive = active;
        if (active) {
            // Start real-time preview
            this.applyCoordinateCorrection();
        } else {
            // Stop real-time preview, revert to applied state only
            this.revertToAppliedState();
        }
    }
    
    // Apply current transformations permanently and reset preview
    async applyTransformation() {
        // Create transformation record for the handler
        const transformationDelta = {
            translation_x: this.state.translationX,
            translation_y: this.state.translationY,
            translation_z: this.state.translationZ,
            rotation_x: this.state.rotationX,
            rotation_y: this.state.rotationY,
            rotation_z: this.state.rotationZ,
            tile_type: 'model'
        };
        
        try {
            // Call the Django API to apply transformation to the asset
            const response = await this.callTransformationAPI(transformationDelta);
            
            if (response.success) {
                console.log('Transformation applied to asset:', response);
                
                // Add current preview transformations to applied state
                this.appliedState.translationX += this.state.translationX;
                this.appliedState.translationY += this.state.translationY;
                this.appliedState.translationZ += this.state.translationZ;
                this.appliedState.rotationX += this.state.rotationX;
                this.appliedState.rotationY += this.state.rotationY;
                this.appliedState.rotationZ += this.state.rotationZ;
                
                // Reset preview state
                this.state = {
                    translationX: 0,
                    translationY: 0,
                    translationZ: 0,
                    rotationX: 0,
                    rotationY: 0,
                    rotationZ: 0
                };
                
                // Reload the tileset to ensure browser gets the updated version
                await this.reloadTileset();
                
                // Apply the accumulated transformations
                this.applyCoordinateCorrection();
                
                // Emit events
                this.emit('stateChanged', this.state);
                this.emit('transformationApplied', this.appliedState);
                this.emit('transformationHandled', response);
                
                console.log('Applied transformations:', this.appliedState);
                console.log('Transformation delta handled:', transformationDelta);
            } else {
                throw new Error('Transformation API returned failure');
            }
        } catch (error) {
            console.error('Failed to apply transformation:', error);
            this.emit('transformationError', error);
            throw error;
        }
    }
    
    // Call Django API to apply transformation
    async callTransformationAPI(transformationData) {
        const url = `/api/projects/${this.projectId}/tasks/${this.taskId}/transformation`;
        
        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': this.getCSRFToken()
                },
                body: JSON.stringify(transformationData)
            });
            
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || `HTTP ${response.status}`);
            }
            
            return await response.json();
        } catch (error) {
            console.error('API call failed:', error);
            throw error;
        }
    }
    
    // Get current transformation from Django API
    async getCurrentTransformation(tileType = 'model') {
        const url = `/api/projects/${this.projectId}/tasks/${this.taskId}/transformation?tile_type=${tileType}`;
        
        try {
            const response = await fetch(url, {
                method: 'GET',
                headers: {
                    'X-CSRFToken': this.getCSRFToken()
                }
            });
            
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || `HTTP ${response.status}`);
            }
            
            return await response.json();
        } catch (error) {
            console.error('Failed to get current transformation:', error);
            throw error;
        }
    }
    
    // Reset transformation in Django API
    async resetTransformationAPI(tileType = 'model') {
        const url = `/api/projects/${this.projectId}/tasks/${this.taskId}/transformation`;
        
        try {
            const response = await fetch(url, {
                method: 'DELETE',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': this.getCSRFToken()
                },
                body: JSON.stringify({ tile_type: tileType })
            });
            
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || `HTTP ${response.status}`);
            }
            
            return await response.json();
        } catch (error) {
            console.error('Failed to reset transformation:', error);
            throw error;
        }
    }
    
    // Get CSRF token for Django requests
    getCSRFToken() {
        const cookies = document.cookie.split(';');
        for (let cookie of cookies) {
            const [name, value] = cookie.trim().split('=');
            if (name === 'csrftoken') {
                return value;
            }
        }
        
        // Fallback: try to get from meta tag
        const csrfMeta = document.querySelector('meta[name="csrf-token"]');
        if (csrfMeta) {
            return csrfMeta.getAttribute('content');
        }
        
        // Fallback: try to get from form
        const csrfInput = document.querySelector('input[name="csrfmiddlewaretoken"]');
        if (csrfInput) {
            return csrfInput.value;
        }
        
        return '';
    }
    
    // Reload the tileset to ensure browser gets updated version (cache-busting)
    async reloadTileset() {
        if (!this.tileset || !this.map) {
            console.log('No tileset or map available for reload');
            return;
        }
        
        try {
            console.log('Reloading tileset to refresh transformations...');
            
            // Store the original URL and add cache-busting parameter
            const originalUrl = this.tileset.url;
            const timestamp = Date.now();
            const separator = originalUrl.includes('?') ? '&' : '?';
            const cacheBustedUrl = `${originalUrl}${separator}_t=${timestamp}`;
            
            // Remove the old tileset
            this.map.scene.primitives.remove(this.tileset);
            
            // Create a new tileset with cache-busted URL
            const newTileset = await Cesium.Cesium3DTileset.fromUrl(cacheBustedUrl);
            
            // Copy any properties from the old tileset
            if (this.tileset._originalModelMatrix) {
                newTileset._originalModelMatrix = this.tileset._originalModelMatrix.clone();
            }
            if (this.tileset._originalCenter) {
                newTileset._originalCenter = this.tileset._originalCenter.clone();
            }
            
            // Add the new tileset to the scene
            this.map.scene.primitives.add(newTileset);
            
            // Update our reference
            this.tileset = newTileset;
            
            // Update transformation handler
            if (this.transformationHandler) {
                this.transformationHandler.setTileset(newTileset);
            }
            
            console.log('Tileset reloaded successfully');
            this.emit('tilesetReloaded', { tileset: newTileset });
            
        } catch (error) {
            console.error('Failed to reload tileset:', error);
            // If reload fails, keep the original tileset
            this.emit('tilesetReloadError', error);
        }
    }
    
    // Load current transformation from server and apply it as the baseline
    async loadCurrentTransformation() {
        try {
            const response = await this.getCurrentTransformation('model');
            
            if (response.success && response.has_transform) {
                console.log('Found existing transformation on server - applying as baseline');
                
                // Store the server transformation matrix as our baseline
                this.serverTransformMatrix = response.matrix;
                
                // Apply the server transformation directly
                this.applyServerTransformation();
                
                // Reset our local state since the server transformation is now the baseline
                this.appliedState = {
                    translationX: 0,
                    translationY: 0,
                    translationZ: 0,
                    rotationX: 0,
                    rotationY: 0,
                    rotationZ: 0
                };
                
                // Reset preview state
                this.state = {
                    translationX: 0,
                    translationY: 0,
                    translationZ: 0,
                    rotationX: 0,
                    rotationY: 0,
                    rotationZ: 0
                };
                
                console.log('Server transformation applied as baseline');
                this.emit('transformationLoaded', this.appliedState);
                this.emit('stateChanged', this.state);
            } else {
                console.log('No transformation found on server, using defaults');
                this.serverTransformMatrix = null;
                
                // Reset to defaults
                this.appliedState = {
                    translationX: 0,
                    translationY: 0,
                    translationZ: 0,
                    rotationX: 0,
                    rotationY: 0,
                    rotationZ: 0
                };
                
                this.state = {
                    translationX: 0,
                    translationY: 0,
                    translationZ: 0,
                    rotationX: 0,
                    rotationY: 0,
                    rotationZ: 0
                };
                
                this.emit('transformationLoaded', this.appliedState);
                this.emit('stateChanged', this.state);
            }
        } catch (error) {
            console.error('Failed to load current transformation:', error);
            this.serverTransformMatrix = null;
            // Continue with default state if loading fails
        }
    }
    
    // Apply the server transformation matrix as the baseline
    applyServerTransformation() {
        if (!this.tileset || !Cesium || !this.serverTransformMatrix) return;
        
        console.log('Applying server transformation as baseline');
        
        // Store the original matrix if not already stored
        if (!this.tileset._originalModelMatrix) {
            this.tileset._originalModelMatrix = this.tileset.modelMatrix ? 
                this.tileset.modelMatrix.clone() : Cesium.Matrix4.IDENTITY.clone();
            if (this.tileset.boundingSphere) {
                this.tileset._originalCenter = this.tileset.boundingSphere.center.clone();
            }
        }
        
        try {
            // Convert server matrix from column-major array to Cesium Matrix4
            const serverMatrix = Cesium.Matrix4.fromColumnMajorArray(this.serverTransformMatrix);
            
            // Apply server transformation to the original model matrix
            const finalMatrix = new Cesium.Matrix4();
            Cesium.Matrix4.multiply(this.tileset._originalModelMatrix, serverMatrix, finalMatrix);
            
            // Set the final matrix
            this.tileset.modelMatrix = finalMatrix;
            
            console.log('Server transformation applied successfully');
            
        } catch (e) {
            console.warn("Could not apply server transformation:", e);
        }
    }
    
    // Revert to only applied transformations (remove preview)
    revertToAppliedState() {
        // Reset preview state
        this.state = {
            translationX: 0,
            translationY: 0,
            translationZ: 0,
            rotationX: 0,
            rotationY: 0,
            rotationZ: 0
        };
        
        // Apply only the permanent transformations
        this.applyCoordinateCorrection();
        this.emit('stateChanged', this.state);
    }
    
    // Reset transformations (preview only)
    resetTranslation() {
        this.updateState({
            translationX: 0,
            translationY: 0,
            translationZ: 0
        });
    }
    
    resetRotation() {
        this.updateState({
            rotationX: 0,
            rotationY: 0,
            rotationZ: 0
        });
    }
    
    resetAll() {
        this.updateState({
            translationX: 0,
            translationY: 0,
            translationZ: 0,
            rotationX: 0,
            rotationY: 0,
            rotationZ: 0
        });
    }
    
    // Reset everything including applied transformations
    async resetAllPermanent() {
        try {
            // Reset transformation in the asset via API
            const response = await this.resetTransformationAPI('model');
            
            if (response.success) {
                // Reset local state
                this.appliedState = {
                    translationX: 0,
                    translationY: 0,
                    translationZ: 0,
                    rotationX: 0,
                    rotationY: 0,
                    rotationZ: 0
                };
                this.updateState({
                    translationX: 0,
                    translationY: 0,
                    translationZ: 0,
                    rotationX: 0,
                    rotationY: 0,
                    rotationZ: 0
                });
                
                // Reload the tileset to ensure browser gets the updated version
                await this.reloadTileset();
                
                this.applyCoordinateCorrection();
                
                console.log('All transformations reset permanently');
                this.emit('transformationReset', response);
            } else {
                throw new Error('Reset API returned failure');
            }
        } catch (error) {
            console.error('Failed to reset transformations permanently:', error);
            this.emit('transformationError', error);
            throw error;
        }
    }
    
    // Apply coordinate correction to the tileset
    applyCoordinateCorrection() {
        if (!this.tileset || !Cesium) return;

        // Combine applied and preview transformations
        const totalTranslationX = this.appliedState.translationX + this.state.translationX;
        const totalTranslationY = this.appliedState.translationY + this.state.translationY;
        const totalTranslationZ = this.appliedState.translationZ + this.state.translationZ;
        const totalRotationX = this.appliedState.rotationX + this.state.rotationX;
        const totalRotationY = this.appliedState.rotationY + this.state.rotationY;
        const totalRotationZ = this.appliedState.rotationZ + this.state.rotationZ;

        // Store the original matrix if not already stored
        if (!this.tileset._originalModelMatrix) {
            this.tileset._originalModelMatrix = this.tileset.modelMatrix ? 
                this.tileset.modelMatrix.clone() : Cesium.Matrix4.IDENTITY.clone();
            if (this.tileset.boundingSphere) {
                this.tileset._originalCenter = this.tileset.boundingSphere.center.clone();
            }
        }

        try {
            const center = this.tileset._originalCenter || this.tileset.boundingSphere?.center;
            if (!center) {
                console.log("No center position available for tileset");
                return;
            }

            // Start with the original matrix (which includes server transformation if any)
            let finalMatrix = this.tileset._originalModelMatrix.clone();
            
            // If we have server transformation, apply it first
            if (this.serverTransformMatrix) {
                const serverMatrix = Cesium.Matrix4.fromColumnMajorArray(this.serverTransformMatrix);
                const tempMatrix = new Cesium.Matrix4();
                Cesium.Matrix4.multiply(finalMatrix, serverMatrix, tempMatrix);
                finalMatrix = tempMatrix;
            }

            // Apply additional tuning transformations if any
            if (totalTranslationX !== 0 || totalTranslationY !== 0 || totalTranslationZ !== 0 ||
                totalRotationX !== 0 || totalRotationY !== 0 || totalRotationZ !== 0) {
                
                // Create the local East-North-Up coordinate frame
                const enuToFixed = Cesium.Transforms.eastNorthUpToFixedFrame(center);
                const fixedToEnu = Cesium.Matrix4.inverse(enuToFixed, new Cesium.Matrix4());

                // Apply rotations in local ENU frame
                if (totalRotationX !== 0 || totalRotationY !== 0 || totalRotationZ !== 0) {
                    const rotX = Cesium.Matrix3.fromRotationX(Cesium.Math.toRadians(totalRotationX));
                    const rotY = Cesium.Matrix3.fromRotationY(Cesium.Math.toRadians(totalRotationY));
                    const rotZ = Cesium.Matrix3.fromRotationZ(Cesium.Math.toRadians(totalRotationZ));

                    const temp = new Cesium.Matrix3();
                    const combinedRotation = new Cesium.Matrix3();
                    Cesium.Matrix3.multiply(rotY, rotX, temp);
                    Cesium.Matrix3.multiply(rotZ, temp, combinedRotation);

                    const localRotation = Cesium.Matrix4.fromRotationTranslation(
                        combinedRotation,
                        Cesium.Cartesian3.ZERO
                    );

                    const rotationTransform = new Cesium.Matrix4();
                    Cesium.Matrix4.multiply(enuToFixed, localRotation, rotationTransform);
                    Cesium.Matrix4.multiply(rotationTransform, fixedToEnu, rotationTransform);

                    const tempMatrix = new Cesium.Matrix4();
                    Cesium.Matrix4.multiply(rotationTransform, finalMatrix, tempMatrix);
                    finalMatrix = tempMatrix;
                }

                // Apply translation in ENU frame
                if (totalTranslationX !== 0 || totalTranslationY !== 0 || totalTranslationZ !== 0) {
                    const translationENU = new Cesium.Cartesian3(totalTranslationX, totalTranslationY, totalTranslationZ);
                    const translationECEF = new Cesium.Cartesian3();
                    Cesium.Matrix4.multiplyByPointAsVector(enuToFixed, translationENU, translationECEF);

                    const translationMatrix = Cesium.Matrix4.fromTranslation(translationECEF);
                    const tempMatrix = new Cesium.Matrix4();
                    Cesium.Matrix4.multiply(translationMatrix, finalMatrix, tempMatrix);
                    finalMatrix = tempMatrix;
                }
            }

            // Set the final corrected matrix
            this.tileset.modelMatrix = finalMatrix;

            console.log(`Applied: Translation(E=${totalTranslationX}m, N=${totalTranslationY}m, U=${totalTranslationZ}m), Rotation(X=${totalRotationX}°, Y=${totalRotationY}°, Z=${totalRotationZ}°)`);

        } catch (e) {
            console.warn("Could not apply coordinate correction:", e);
        }
    }
    
    // Handle keyboard input for tuning
    handleKeyPress(event) {
        // Only handle keys when keyboard is enabled and tileset exists
        if (!this.keyboardEnabled || !this.tileset) return;

        let { translationX, translationY, translationZ, rotationX, rotationY, rotationZ } = this.state;
        const translationStep = event.shiftKey ? 10 : 1;
        const rotationStep = event.shiftKey ? 5 : 1;
        let changed = false;

        // Handle arrow keys for translation and rotation
        switch (event.key) {
            case 'ArrowUp':
                if (!event.ctrlKey && !event.altKey) {
                    event.preventDefault();
                    translationY += translationStep;
                    changed = true;
                } else if (event.ctrlKey) {
                    event.preventDefault();
                    rotationX += rotationStep;
                    changed = true;
                }
                break;
            case 'ArrowDown':
                if (!event.ctrlKey && !event.altKey) {
                    event.preventDefault();
                    translationY -= translationStep;
                    changed = true;
                } else if (event.ctrlKey) {
                    event.preventDefault();
                    rotationX -= rotationStep;
                    changed = true;
                }
                break;
            case 'ArrowLeft':
                if (!event.ctrlKey && !event.altKey) {
                    event.preventDefault();
                    translationX -= translationStep;
                    changed = true;
                } else if (event.ctrlKey) {
                    event.preventDefault();
                    rotationZ -= rotationStep;
                    changed = true;
                }
                break;
            case 'ArrowRight':
                if (!event.ctrlKey && !event.altKey) {
                    event.preventDefault();
                    translationX += translationStep;
                    changed = true;
                } else if (event.ctrlKey) {
                    event.preventDefault();
                    rotationZ += rotationStep;
                    changed = true;
                }
                break;
            case 'PageUp':
                if (!event.ctrlKey && !event.altKey) {
                    event.preventDefault();
                    translationZ += translationStep;
                    changed = true;
                } else if (event.ctrlKey) {
                    event.preventDefault();
                    rotationY += rotationStep;
                    changed = true;
                }
                break;
            case 'PageDown':
                if (!event.ctrlKey && !event.altKey) {
                    event.preventDefault();
                    translationZ -= translationStep;
                    changed = true;
                } else if (event.ctrlKey) {
                    event.preventDefault();
                    rotationY -= rotationStep;
                    changed = true;
                }
                break;
            case 'r':
                if (!event.shiftKey) {
                    event.preventDefault();
                    this.resetTranslation();
                    return; // Don't continue with normal update flow
                }
                break;
            case 'R':
                if (event.shiftKey) {
                    event.preventDefault();
                    this.resetRotation();
                    return; // Don't continue with normal update flow
                }
                break;
            case 'Home':
                event.preventDefault();
                this.resetAll();
                return; // Don't continue with normal update flow
        }

        if (changed) {
            this.updateState({
                translationX, translationY, translationZ,
                rotationX, rotationY, rotationZ
            });
        }
    }
    
    // Enable/disable keyboard handling
    setKeyboardEnabled(enabled) {
        this.keyboardEnabled = enabled;
    }
}
