/**
 * TransformationHandler - Handles permanent transformation operations for 3D models
 * This handler manages the application of coordinate transformations and can be extended
 * to save/load transformations, export transformation matrices, etc.
 */

export default class TransformationHandler {
    constructor(map, tileset) {
        this.map = map;
        this.tileset = tileset;
        this.transformationHistory = [];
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

    /**
     * Apply a transformation to the model
     * @param {Object} transformation - The transformation to apply
     * @param {number} transformation.translationX - Translation in X (East)
     * @param {number} transformation.translationY - Translation in Y (North) 
     * @param {number} transformation.translationZ - Translation in Z (Up)
     * @param {number} transformation.rotationX - Rotation around X axis (Pitch)
     * @param {number} transformation.rotationY - Rotation around Y axis (Roll)
     * @param {number} transformation.rotationZ - Rotation around Z axis (Yaw)
     */
    applyTransformation(transformation) {
        const timestamp = new Date().toISOString();
        const transformationRecord = {
            ...transformation,
            timestamp,
            id: Date.now()
        };

        // Add to history
        this.transformationHistory.push(transformationRecord);

        // Log the transformation
        console.log('TransformationHandler: Applying transformation:', transformationRecord);

        // Emit events
        this.emit('transformationApplied', transformationRecord);
        this.emit('historyUpdated', this.transformationHistory);

        // Here you could add additional functionality like:
        // - Saving to server/database
        // - Updating model metadata
        // - Triggering recalculations
        // - Notifying other systems

        return transformationRecord;
    }

    /**
     * Get the current transformation matrix from the tileset
     * @returns {Object} Current transformation state
     */
    getCurrentTransformation() {
        if (!this.tileset) return null;

        // Extract transformation from the current model matrix
        // This is a simplified version - in practice you might want to 
        // decompose the matrix to get individual components
        return {
            modelMatrix: this.tileset.modelMatrix,
            boundingSphere: this.tileset.boundingSphere,
            timestamp: new Date().toISOString()
        };
    }

    /**
     * Export transformation history as JSON
     * @returns {string} JSON string of transformation history
     */
    exportTransformations() {
        const exportData = {
            modelInfo: {
                name: this.tileset?.name || 'Unknown Model',
                url: this.tileset?.url || 'Unknown URL',
                exportDate: new Date().toISOString()
            },
            transformations: this.transformationHistory,
            currentState: this.getCurrentTransformation()
        };

        return JSON.stringify(exportData, null, 2);
    }

    /**
     * Import transformation history from JSON
     * @param {string} jsonData - JSON string of transformation data
     */
    importTransformations(jsonData) {
        try {
            const data = JSON.parse(jsonData);
            if (data.transformations && Array.isArray(data.transformations)) {
                this.transformationHistory = data.transformations;
                this.emit('historyUpdated', this.transformationHistory);
                console.log('TransformationHandler: Imported', data.transformations.length, 'transformations');
                return true;
            }
        } catch (error) {
            console.error('TransformationHandler: Failed to import transformations:', error);
            return false;
        }
        return false;
    }

    /**
     * Clear transformation history
     */
    clearHistory() {
        this.transformationHistory = [];
        this.emit('historyUpdated', this.transformationHistory);
        console.log('TransformationHandler: History cleared');
    }

    /**
     * Get transformation statistics
     * @returns {Object} Statistics about transformations
     */
    getStatistics() {
        if (this.transformationHistory.length === 0) {
            return {
                totalTransformations: 0,
                firstTransformation: null,
                lastTransformation: null
            };
        }

        const totalTranslation = this.transformationHistory.reduce((sum, t) => ({
            x: sum.x + Math.abs(t.translationX || 0),
            y: sum.y + Math.abs(t.translationY || 0),
            z: sum.z + Math.abs(t.translationZ || 0)
        }), { x: 0, y: 0, z: 0 });

        const totalRotation = this.transformationHistory.reduce((sum, t) => ({
            x: sum.x + Math.abs(t.rotationX || 0),
            y: sum.y + Math.abs(t.rotationY || 0),
            z: sum.z + Math.abs(t.rotationZ || 0)
        }), { x: 0, y: 0, z: 0 });

        return {
            totalTransformations: this.transformationHistory.length,
            firstTransformation: this.transformationHistory[0],
            lastTransformation: this.transformationHistory[this.transformationHistory.length - 1],
            totalTranslation,
            totalRotation,
            averageTranslation: {
                x: totalTranslation.x / this.transformationHistory.length,
                y: totalTranslation.y / this.transformationHistory.length,
                z: totalTranslation.z / this.transformationHistory.length
            },
            averageRotation: {
                x: totalRotation.x / this.transformationHistory.length,
                y: totalRotation.y / this.transformationHistory.length,
                z: totalRotation.z / this.transformationHistory.length
            }
        };
    }

    /**
     * Save transformations to server (placeholder)
     * @param {string} projectId - Project ID
     * @param {string} taskId - Task ID
     */
    async saveToServer(projectId, taskId) {
        try {
            const data = {
                projectId,
                taskId,
                transformations: this.transformationHistory,
                currentState: this.getCurrentTransformation(),
                timestamp: new Date().toISOString()
            };

            // This would be the actual API call
            // const response = await fetch(`/api/projects/${projectId}/tasks/${taskId}/transformations`, {
            //     method: 'POST',
            //     headers: { 'Content-Type': 'application/json' },
            //     body: JSON.stringify(data)
            // });

            console.log('TransformationHandler: Would save to server:', data);
            this.emit('savedToServer', data);
            return true;
        } catch (error) {
            console.error('TransformationHandler: Failed to save to server:', error);
            this.emit('saveError', error);
            return false;
        }
    }

    /**
     * Load transformations from server (placeholder)
     * @param {string} projectId - Project ID
     * @param {string} taskId - Task ID
     */
    async loadFromServer(projectId, taskId) {
        try {
            // This would be the actual API call
            // const response = await fetch(`/api/projects/${projectId}/tasks/${taskId}/transformations`);
            // const data = await response.json();

            console.log('TransformationHandler: Would load from server for project', projectId, 'task', taskId);
            this.emit('loadedFromServer', { projectId, taskId });
            return true;
        } catch (error) {
            console.error('TransformationHandler: Failed to load from server:', error);
            this.emit('loadError', error);
            return false;
        }
    }

    /**
     * Destroy the handler and clean up
     */
    destroy() {
        this.eventHandlers = {};
        this.transformationHistory = [];
        this.map = null;
        this.tileset = null;
    }
}
