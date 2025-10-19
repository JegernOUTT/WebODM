import * as mars3d from 'mars3d';
import EventEmitter from 'fbemitter';

class MeasurementManager {
    constructor(map) {
        this.map = map;
        this.emitter = new EventEmitter.EventEmitter();
        this.measureTool = null;
        this.currentMeasurement = null;
        this.measurements = [];
        
        this.init();
    }

    init() {
        // Create measurement tool instance
        this.measureTool = new mars3d.thing.Measure({
            label: {
                color: '#ffffff',
                font_size: 14,
                background: true,
                backgroundPadding: [5, 8, 5, 8],
                backgroundColor: 'rgba(0, 0, 0, 0.7)',
                outlineColor: '#000000',
                outlineWidth: 2,
                pixelOffsetY: -30
            }
        });
        
        // Add to map
        this.map.addThing(this.measureTool);
        
        // Setup event handlers for measurement completion
        this.setupEventHandlers();
    }

    setupEventHandlers() {
        // Listen for measurement events from the graphics layer
        if (this.measureTool.graphicLayer) {
            this.measureTool.graphicLayer.on('drawEnd', (event) => {
                this.handleMeasurementComplete(event);
            });
            
            this.measureTool.graphicLayer.on('drawStart', () => {
                this.emitter.emit('measureStart');
            });
            
            this.measureTool.graphicLayer.on('drawCancel', () => {
                this.emitter.emit('measureCancel');
            });
        }
    }

    startMeasurement(type) {
        // Clear any ongoing measurement
        if (this.currentMeasurement) {
            this.cancelCurrentMeasurement();
        }
        
        this.currentMeasurement = type;
        
        // Start the appropriate measurement based on type
        switch (type) {
            case 'distance':
                this.measureDistance();
                break;
            case 'distanceSurface':
                this.measureSurfaceDistance();
                break;
            case 'area':
                this.measureArea();
                break;
            case 'areaSurface':
                this.measureSurfaceArea();
                break;
            case 'volume':
                this.measureVolume();
                break;
            case 'height':
                this.measureHeight();
                break;
            case 'angle':
                this.measureAngle();
                break;
            case 'point':
                this.measurePoint();
                break;
            case 'section':
                this.measureSection();
                break;
            default:
                console.warn('Unknown measurement type:', type);
        }
    }

    measureDistance() {
        this.measureTool.distance({
            style: {
                color: '#ffff00',
                width: 3,
                clampToGround: false,
                arrow: {
                    show: true
                }
            },
            decimal: 2
        }).then((graphic) => {
            this.handleDistanceResult(graphic, 'distance');
        });
    }

    measureSurfaceDistance() {
        this.measureTool.distanceSurface({
            style: {
                color: '#00ff00',
                width: 3,
                clampToGround: true
            },
            decimal: 2
        }).then((graphic) => {
            this.handleDistanceResult(graphic, 'distanceSurface');
        });
    }

    measureArea() {
        this.measureTool.area({
            style: {
                color: '#00ffff',
                opacity: 0.3,
                outline: true,
                outlineColor: '#00ffff',
                outlineWidth: 2,
                clampToGround: false
            },
            unit: 'auto',
            decimal: 2
        }).then((graphic) => {
            this.handleAreaResult(graphic, 'area');
        });
    }

    measureSurfaceArea() {
        this.measureTool.areaSurface({
            style: {
                color: '#ff00ff',
                opacity: 0.3,
                outline: true,
                outlineColor: '#ff00ff',
                outlineWidth: 2,
                clampToGround: true
            },
            splitNum: 30, // Number of interpolation points for surface calculation
            unit: 'auto',
            decimal: 2
        }).then((graphic) => {
            this.handleAreaResult(graphic, 'areaSurface');
        });
    }

    measureVolume() {
        this.measureTool.volume({
            style: {
                color: '#ff0000',
                opacity: 0.4,
                outline: true,
                outlineColor: '#ff0000',
                outlineWidth: 2
            },
            baseHeight: 'auto', // Use 'auto' to calculate from lowest point
            decimal: 2
        }).then((graphic) => {
            this.handleVolumeResult(graphic);
        });
    }

    measureHeight() {
        this.measureTool.height({
            style: {
                color: '#ffffff',
                width: 2
            },
            decimal: 2
        }).then((graphic) => {
            this.handleHeightResult(graphic);
        });
    }

    measureAngle() {
        this.measureTool.angle({
            style: {
                color: '#ffff00',
                width: 3,
                arrow: {
                    show: true
                }
            },
            angleDecimal: 1,
            decimal: 2
        }).then((graphic) => {
            this.handleAngleResult(graphic);
        });
    }

    measurePoint() {
        this.measureTool.point({
            decimal: 6
        }).then((graphic) => {
            this.handlePointResult(graphic);
        });
    }

    measureSection() {
        this.measureTool.section({
            style: {
                color: '#00ff00',
                width: 3
            },
            splitNum: 100, // Number of sampling points
            decimal: 2
        }).then((graphic) => {
            this.handleSectionResult(graphic);
        });
    }

    handleDistanceResult(graphic, type) {
        if (!graphic) return;
        
        const distance = graphic.distance; // Distance in meters
        const positions = graphic.positions;
        
        const result = {
            type,
            value: distance,
            unit: distance > 1000 ? 'km' : 'm',
            positions: this.convertPositions(positions),
            graphic
        };
        
        if (result.unit === 'km') {
            result.value = result.value / 1000;
        }
        
        this.measurements.push(result);
        this.emitter.emit('measureComplete', result);
        this.currentMeasurement = null;
    }

    handleAreaResult(graphic, type) {
        if (!graphic) return;
        
        const area = graphic.area; // Area in square meters
        const positions = graphic.positions;
        
        let value = area;
        let unit = 'm';
        
        if (area > 1000000) {
            value = area / 1000000;
            unit = 'km';
        }
        
        const result = {
            type,
            value,
            unit,
            positions: this.convertPositions(positions),
            graphic
        };
        
        this.measurements.push(result);
        this.emitter.emit('measureComplete', result);
        this.currentMeasurement = null;
    }

    handleVolumeResult(graphic) {
        if (!graphic) return;
        
        const volumeResult = graphic.volumeObj || {};
        const positions = graphic.positions;
        
        const result = {
            type: 'volume',
            value: {
                cut: volumeResult.cutVolume || 0,
                fill: volumeResult.fillVolume || 0,
                total: volumeResult.totalVolume || 0
            },
            unit: 'm³',
            positions: this.convertPositions(positions),
            graphic
        };
        
        this.measurements.push(result);
        this.emitter.emit('measureComplete', result);
        this.currentMeasurement = null;
    }

    handleHeightResult(graphic) {
        if (!graphic) return;
        
        const height = graphic.height; // Height difference in meters
        const horizontalDistance = graphic.horizontalDistance;
        const spatialDistance = graphic.spatialDistance;
        const positions = graphic.positions;
        
        const result = {
            type: 'height',
            value: Math.abs(height),
            unit: 'm',
            additionalInfo: {
                horizontalDistance,
                spatialDistance,
                slope: horizontalDistance > 0 ? Math.atan(height / horizontalDistance) * 180 / Math.PI : 0
            },
            positions: this.convertPositions(positions),
            graphic
        };
        
        this.measurements.push(result);
        this.emitter.emit('measureComplete', result);
        this.currentMeasurement = null;
    }

    handleAngleResult(graphic) {
        if (!graphic) return;
        
        const angle = graphic.angle; // Angle in degrees
        const positions = graphic.positions;
        
        const result = {
            type: 'angle',
            value: angle,
            unit: '°',
            positions: this.convertPositions(positions),
            graphic
        };
        
        this.measurements.push(result);
        this.emitter.emit('measureComplete', result);
        this.currentMeasurement = null;
    }

    handlePointResult(graphic) {
        if (!graphic) return;
        
        const position = graphic.position;
        const point = mars3d.LngLatPoint.fromCartesian(position);
        
        const result = {
            type: 'point',
            value: {
                lng: point.lng,
                lat: point.lat,
                alt: point.alt
            },
            unit: '',
            positions: [this.convertPosition(position)],
            graphic
        };
        
        this.measurements.push(result);
        this.emitter.emit('measureComplete', result);
        this.currentMeasurement = null;
    }

    handleSectionResult(graphic) {
        if (!graphic) return;
        
        const profileData = graphic.profileData || [];
        const positions = graphic.positions;
        
        const result = {
            type: 'section',
            value: profileData,
            unit: '',
            positions: this.convertPositions(positions),
            graphic
        };
        
        this.measurements.push(result);
        this.emitter.emit('measureComplete', result);
        this.currentMeasurement = null;
    }

    handleMeasurementComplete(event) {
        // This is called when a measurement is completed
        const graphic = event.graphic;
        if (graphic && this.currentMeasurement) {
            // The specific handlers above will process the results
        }
    }

    convertPositions(positions) {
        if (!positions || !positions.length) return [];
        return positions.map(pos => this.convertPosition(pos));
    }

    convertPosition(position) {
        const point = mars3d.LngLatPoint.fromCartesian(position);
        return {
            lng: point.lng,
            lat: point.lat,
            alt: point.alt
        };
    }

    cancelCurrentMeasurement() {
        if (this.measureTool && this.measureTool.graphicLayer) {
            this.measureTool.graphicLayer.stopDraw();
        }
        this.currentMeasurement = null;
        this.emitter.emit('measureCancel');
    }

    clearAll() {
        if (this.measureTool && this.measureTool.graphicLayer) {
            this.measureTool.graphicLayer.clear();
        }
        this.measurements = [];
    }

    on(event, callback) {
        return this.emitter.addListener(event, callback);
    }

    off(token) {
        if (token) {
            token.remove();
        }
    }

    destroy() {
        this.clearAll();
        if (this.measureTool) {
            this.map.removeThing(this.measureTool);
            this.measureTool = null;
        }
        this.emitter.removeAllListeners();
    }
}

export default MeasurementManager;
