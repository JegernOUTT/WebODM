import React from 'react';
import PropTypes from 'prop-types';
import { CESIUM_BASE_URL, ION_ACCESS_TOKEN, Cesium } from './cesium/cesium-init';
import 'mars3d-cesium/Build/Cesium/Widgets/widgets.css';
import * as mars3d from 'mars3d';

import './css/CesiumModelView.scss';
import './cesium/styles/viewer-fixes.scss';
import MeasurementTools from './cesium/MeasurementTools';
import MeasurementManager from './cesium/MeasurementManager';
import TuningManager from './cesium/TuningManager';
import TuningPanel from './cesium/TuningPanel';
import { configureMars3D } from './cesium/mars3d-integration';
import SurveyManager from './components/SurveyManager';
import PersistentMeasurements from './components/PersistentMeasurements';
import VolumeComparison from './components/VolumeComparison';

export default class CesiumModelViewMars3D extends React.Component {
    static propTypes = {
        projectId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
        taskId: PropTypes.string,
        modelIonAssetId: PropTypes.number,
        autoload: PropTypes.shape({
            model: PropTypes.bool
        }),
        referenceCoordinates: PropTypes.shape({
            longitude: PropTypes.number,
            latitude: PropTypes.number,
            altitude: PropTypes.number
        })
    };

    static defaultProps = {
        autoload: { model: true }
    };

    constructor(props) {
        super(props);

        this.containerRef = React.createRef();
        this.map = null;
        this.measurementManager = null;
        this.tuningManager = null;
        this.tilesetLayer = null;

        this.state = {
            mapReady: false,
            showTuning: false,
            showMeasurements: false,
            showSurveyPanel: false,
            showPersistentMeasurements: false,
            showVolumeComparison: false,
            activeTool: null,
            measurements: [],
            measuring: false,
            currentSurvey: null,
            currentDesign: null,
            compareSurvey1: null,
            compareSurvey2: null,
            currentPolygon: null,
            tuningState: {
                translationX: 0,
                translationY: 0,
                translationZ: 0,
                rotationX: 0,
                rotationY: 0,
                rotationZ: 0
            },
            appliedTuningState: {
                translationX: 0,
                translationY: 0,
                translationZ: 0,
                rotationX: 0,
                rotationY: 0,
                rotationZ: 0
            }
        };
    }

    componentDidMount() {
        setTimeout(() => {
            const container = this.containerRef.current;
            if (container) {
                const rect = container.getBoundingClientRect();
                if (rect.width <= 1 || rect.height <= 1) {
                    container.style.width = window.innerWidth + 'px';
                    container.style.height = window.innerHeight + 'px';
                }
            }
            this.initMars3D();
        }, 100);
        
        document.addEventListener('keydown', this.handleKeyPress);
        window.addEventListener('resize', this.handleResize);
    }

    componentWillUnmount() {
        document.removeEventListener('keydown', this.handleKeyPress);
        window.removeEventListener('resize', this.handleResize);
        if (this.tuningManager) {
            this.tuningManager.destroy();
        }
        if (this.measurementManager) {
            this.measurementManager.destroy();
        }
        if (this.map) {
            this.map.destroy();
        }
    }

    handleResize = () => {
        if (this.map && this.map.viewer) {
            this.map.viewer.resize();
        }
    }

    initMars3D = () => {
        Cesium.Ion.defaultAccessToken = ION_ACCESS_TOKEN;
        
        if (Cesium.buildModuleUrl) {
            Cesium.buildModuleUrl.setBaseUrl(window.CESIUM_BASE_URL);
        }
        
        window.CESIUM_ION_TOKEN = ION_ACCESS_TOKEN;
        configureMars3D();

        const mapOptions = {
            scene: {
                center: { lat: 0, lng: 0, alt: 5000000 },
                contextOptions: {
                    webgl: {
                        alpha: false,
                        depth: true,
                        stencil: false,
                        antialias: true,
                        powerPreference: "high-performance",
                        failIfMajorPerformanceCaveat: false,
                        preserveDrawingBuffer: false
                    },
                    allowTextureFilterAnisotropic: true
                },
                requestRenderMode: false,
                maximumRenderTimeChange: Infinity,
                showSun: false,
                showMoon: false,
                showSkyBox: false,
                showSkyAtmosphere: true,
                fog: false,
                fxaa: false,
                globe: {
                    show: true,
                    enableLighting: false,
                    baseColor: 'rgba(26, 26, 51, 1.0)'
                },
                backgroundColor: '#000000'
            },
            control: {
                animation: false,
                timeline: false,
                baseLayerPicker: false,
                sceneModePicker: false,
                homeButton: false,
                navigationHelpButton: false,
                fullscreenButton: false,
                vrButton: false
            },
            terrain: {
                show: false
            },
            basemaps: [
                {
                    name: 'Satellite',
                    type: 'arcgis',
                    url: 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer',
                    show: true
                }
            ]
        };

        try {
            this.map = new mars3d.Map(this.containerRef.current, mapOptions);
            
            if (this.map && this.map.viewer) {
                const container = this.containerRef.current;
                const canvas = container.querySelector('canvas');
                if (canvas && (canvas.width <= 1 || canvas.height <= 1)) {
                    canvas.style.width = '100%';
                    canvas.style.height = '100%';
                    canvas.width = window.innerWidth;
                    canvas.height = window.innerHeight;
                }
                
                const cesiumWidget = container.querySelector('.cesium-widget');
                if (cesiumWidget) {
                    cesiumWidget.style.width = '100%';
                    cesiumWidget.style.height = '100%';
                }
                
                setTimeout(() => {
                    if (this.map && this.map.viewer) {
                        this.map.viewer.resize();
                        this.map.viewer.scene.requestRender();
                    }
                }, 100);
                
                const viewerCanvas = this.map.viewer.canvas;
                if (viewerCanvas && (viewerCanvas.width === 0 || viewerCanvas.height === 0)) {
                    const rect = container.getBoundingClientRect();
                    viewerCanvas.width = rect.width || 800;
                    viewerCanvas.height = rect.height || 600;
                }
                
                this.map.viewer.scene.camera.setView({
                    destination: Cesium.Cartesian3.fromDegrees(0, 0, 5000000),
                    orientation: {
                        heading: 0,
                        pitch: Cesium.Math.toRadians(-90),
                        roll: 0
                    }
                });
                
                setTimeout(() => {
                    this.map.viewer.resize();
                    this.map.viewer.scene.requestRender();
                }, 500);
            }
        } catch (error) {
            console.error("Error creating Mars3D map:", error);
        }
        
        if (this.map) {
            this.measurementManager = new MeasurementManager(this.map);
            this.tuningManager = new TuningManager(this.map, this.props.projectId, this.props.taskId);
            this.setupEventHandlers();
            this.setupTuningHandlers();
        }
        
        if (this.props.autoload.model) {
            setTimeout(() => this.loadModel(), 100);
        }
        
        this.setState({ mapReady: true });
    }

    setupEventHandlers = () => {
        this.measurementManager.on('measureComplete', (result) => {
            const measurement = {
                id: Date.now(),
                type: result.type,
                value: result.value,
                unit: result.unit,
                positions: result.positions,
                timestamp: new Date().toISOString()
            };
            
            // Convert to GeoJSON for persistent storage
            const geoJson = this.convertMeasurementToGeoJson(measurement);
            if (geoJson && (measurement.type === 'area' || measurement.type === 'volume')) {
                this.setState({ currentPolygon: geoJson });
            }
            
            // Auto-save measurement if persistent measurements panel is open
            if (this.state.showPersistentMeasurements) {
                this.saveMeasurementToDB(measurement, geoJson);
            }
            
            this.setState(prevState => ({
                measurements: [...prevState.measurements, measurement],
                measuring: false,
                activeTool: null
            }));
        });

        this.measurementManager.on('measureStart', () => {
            this.setState({ measuring: true });
        });

        this.measurementManager.on('measureCancel', () => {
            this.setState({ measuring: false, activeTool: null });
        });
    }

    setupTuningHandlers = () => {
        this.tuningManager.on('stateChanged', (tuningState) => {
            this.setState({ tuningState });
        });
        
        this.tuningManager.on('transformationApplied', (appliedTuningState) => {
            this.setState({ appliedTuningState });
        });
        
        this.tuningManager.on('transformationHandled', (response) => {
            console.log('Transformation handled by server:', response);
        });
        
        this.tuningManager.on('transformationError', (error) => {
            console.error('Transformation error:', error);
            alert(`Transformation failed: ${error.message}`);
        });
        
        this.tuningManager.on('transformationReset', (response) => {
            console.log('Transformation reset by server:', response);
        });
        
        this.tuningManager.on('transformationLoaded', (appliedTuningState) => {
            console.log('Transformation loaded from server:', appliedTuningState);
            this.setState({ appliedTuningState });
        });
        
        this.tuningManager.on('tilesetReloaded', (data) => {
            console.log('Tileset reloaded successfully:', data);
        });
        
        this.tuningManager.on('tilesetReloadError', (error) => {
            console.error('Failed to reload tileset:', error);
        });
    }

    async loadModel() {
        const { projectId, taskId } = this.props;
        if (!projectId || !taskId || !this.map) return;

        try {
            const url = `/api/projects/${projectId}/tasks/${taskId}/3d_tiles/model/tileset.json`;
            
            this.tilesetLayer = new mars3d.layer.TilesetLayer({
                name: `Task ${taskId} Model`,
                url: url,
                maximumScreenSpaceError: 2,
                maximumMemoryUsage: 1024,
                dynamicScreenSpaceError: true,
                cullWithChildrenBounds: false,
                skipLevelOfDetail: true,
                preferLeaves: true,
                show: true,
                flyTo: true,
                position: { alt: 0 },
                scale: 1.0,
                clampToGround: false
            });
            
            this.tilesetLayer.on('load', () => {
                if (this.tilesetLayer.tileset) {
                    const tileset = this.tilesetLayer.tileset;
                    this.transformTilesetCoordinates(tileset, this.props.referenceCoordinates);
                    
                    if (this.tuningManager) {
                        this.tuningManager.setTileset(tileset);
                        this.loadCurrentTransformation();
                    }
                }
                
                this.map.flyTo(this.tilesetLayer, {
                    duration: 2,
                    offset: {
                        heading: 0,
                        pitch: -60,
                        range: 500
                    }
                });
            });
            
            this.map.addLayer(this.tilesetLayer);
            
        } catch (e) {
            console.error("Error loading 3D tiles:", e);
            if (this.map && this.map.viewer) {
                this.map.viewer.scene.camera.setView({
                    destination: Cesium.Cartesian3.fromDegrees(0, 0, 10000),
                    orientation: {
                        heading: 0,
                        pitch: Cesium.Math.toRadians(-90),
                        roll: 0
                    }
                });
            }
        }
    }

    /**
     * Extract geographic coordinates from tileset data
     * @param {Object} tileset - The Cesium 3D tileset
     * @returns {Object} - Object with longitude, latitude, altitude
     */
    extractCoordinatesFromTileset = (tileset) => {
        try {
            // Method 1: Try to extract from bounding sphere center
            if (tileset.boundingSphere && tileset.boundingSphere.center) {
                const center = tileset.boundingSphere.center;
                const cartographic = Cesium.Cartographic.fromCartesian(center);
                
                if (cartographic) {
                    return {
                        longitude: Cesium.Math.toDegrees(cartographic.longitude),
                        latitude: Cesium.Math.toDegrees(cartographic.latitude),
                        altitude: cartographic.height || 0
                    };
                }
            }
            
            // Method 2: Try to extract from root bounding volume
            if (tileset.root && tileset.root.boundingVolume) {
                const boundingVolume = tileset.root.boundingVolume;
                
                // Handle sphere bounding volume
                if (boundingVolume.sphere) {
                    const sphere = boundingVolume.sphere;
                    const center = new Cesium.Cartesian3(sphere[0], sphere[1], sphere[2]);
                    const cartographic = Cesium.Cartographic.fromCartesian(center);
                    
                    if (cartographic) {
                        return {
                            longitude: Cesium.Math.toDegrees(cartographic.longitude),
                            latitude: Cesium.Math.toDegrees(cartographic.latitude),
                            altitude: cartographic.height || 0
                        };
                    }
                }
                
                // Handle box bounding volume
                if (boundingVolume.box) {
                    const box = boundingVolume.box;
                    const center = new Cesium.Cartesian3(box[0], box[1], box[2]);
                    const cartographic = Cesium.Cartographic.fromCartesian(center);
                    
                    if (cartographic) {
                        return {
                            longitude: Cesium.Math.toDegrees(cartographic.longitude),
                            latitude: Cesium.Math.toDegrees(cartographic.latitude),
                            altitude: cartographic.height || 0
                        };
                    }
                }
                
                // Handle region bounding volume
                if (boundingVolume.region) {
                    const region = boundingVolume.region;
                    const west = region[0];
                    const south = region[1];
                    const east = region[2];
                    const north = region[3];
                    
                    // Use center of region
                    return {
                        longitude: Cesium.Math.toDegrees((west + east) / 2),
                        latitude: Cesium.Math.toDegrees((south + north) / 2),
                        altitude: region[4] || 0 // minimum height
                    };
                }
            }
            
            // Method 3: Try to extract from transform matrix
            if (tileset.root && tileset.root.transform) {
                const transform = tileset.root.transform;
                
                // Extract translation from transform matrix (last column)
                const translation = new Cesium.Cartesian3(
                    transform[12], // x translation
                    transform[13], // y translation
                    transform[14]  // z translation
                );
                
                // Check if translation values are reasonable (not too large ECEF values)
                const magnitude = Cesium.Cartesian3.magnitude(translation);
                if (magnitude > 1000 && magnitude < 10000000) { // Reasonable ECEF range
                    const cartographic = Cesium.Cartographic.fromCartesian(translation);
                    
                    if (cartographic) {
                        return {
                            longitude: Cesium.Math.toDegrees(cartographic.longitude),
                            latitude: Cesium.Math.toDegrees(cartographic.latitude),
                            altitude: cartographic.height || 0
                        };
                    }
                }
            }
            
            console.warn('Could not extract coordinates from tileset, using fallback');
            return null;
            
        } catch (error) {
            console.error('Error extracting coordinates from tileset:', error);
            return null;
        }
    }

    /**
     * Transform tileset coordinates to fix ECEF coordinate system issues
     * @param {Object} tileset - The Cesium 3D tileset
     * @param {Object} referenceCoordinates - Optional reference coordinates {longitude, latitude, altitude}
     */
    transformTilesetCoordinates = (tileset, referenceCoordinates = null) => {
        console.log('Transforming tileset coordinates to fix ECEF issues...');
        
        // Extract coordinates from tileset or use provided reference
        let coordinates = referenceCoordinates || this.extractCoordinatesFromTileset(tileset);
        
        // If no coordinates can be extracted, skip transformation
        if (!coordinates) {
            console.warn('Could not extract coordinates from tileset and no reference coordinates provided. Skipping coordinate transformation.');
            return;
        }
        
        console.log('Using coordinates:', coordinates);
        
        // Create position in Cesium coordinates
        const position = Cesium.Cartesian3.fromDegrees(
            coordinates.longitude, 
            coordinates.latitude, 
            coordinates.altitude
        );
        
        // Create ENU matrix at this location
        const enuMatrix = Cesium.Transforms.eastNorthUpToFixedFrame(position);
        
        // Store original transform for reference
        if (tileset.root && tileset.root.transform) {
            // Convert to array if it's not already an array
            const transform = tileset.root.transform;
            if (Array.isArray(transform)) {
                tileset._originalRootTransform = [...transform];
            } else if (transform.length !== undefined) {
                // Handle array-like objects (like Float64Array)
                tileset._originalRootTransform = Array.from(transform);
            } else {
                // Handle Matrix4 objects
                tileset._originalRootTransform = Cesium.Matrix4.pack(transform, []);
            }
            console.log('Stored original root transform for reference');
        }
        
        // Reset the root transform to identity (removes problematic ECEF values)
        tileset.root.transform = Cesium.Matrix4.IDENTITY;
        
        // Set model matrix to position it correctly
        tileset.modelMatrix = enuMatrix;
        
        // Fix bounding sphere
        if (tileset.boundingSphere) {
            // Store original bounding sphere
            if (!tileset._originalBoundingSphere) {
                tileset._originalBoundingSphere = {
                    center: tileset.boundingSphere.center.clone(),
                    radius: tileset.boundingSphere.radius
                };
            }
            
            tileset.boundingSphere.center = position;
            
            // Keep the original radius unless it's extreme
            if (tileset.boundingSphere.radius > 1000000) {
                console.log('Adjusting extreme bounding sphere radius from', tileset.boundingSphere.radius, 'to 500');
                tileset.boundingSphere.radius = 500;
            }
        }
        
        console.log('Transform complete - model positioned at:', 
                   coordinates.longitude, coordinates.latitude, coordinates.altitude);
    }
    


    handleKeyPress = (event) => {
        if (event.key === 't' || event.key === 'T') {
            event.preventDefault();
            this.setState({ showTuning: !this.state.showTuning });
            return;
        }

        if (event.key === 'm' || event.key === 'M') {
            event.preventDefault();
            this.setState({ showMeasurements: !this.state.showMeasurements });
            return;
        }

        // Survey management shortcuts
        if (event.key === 's' || event.key === 'S') {
            event.preventDefault();
            this.setState({ showSurveyPanel: !this.state.showSurveyPanel });
            return;
        }

        if (event.key === 'p' || event.key === 'P') {
            event.preventDefault();
            this.setState({ showPersistentMeasurements: !this.state.showPersistentMeasurements });
            return;
        }

        if (event.key === 'c' || event.key === 'C') {
            event.preventDefault();
            this.setState({ showVolumeComparison: !this.state.showVolumeComparison });
            return;
        }

        if (this.tuningManager) {
            this.tuningManager.setKeyboardEnabled(this.state.showTuning);
        }
    }

    handleToolSelect = (toolType) => {
        this.setState({ activeTool: toolType });
        this.measurementManager.startMeasurement(toolType);
    }

    handleClearMeasurements = () => {
        this.measurementManager.clearAll();
        this.setState({ measurements: [], activeTool: null });
    }
    
    // Survey Management Methods
    handleSurveySelect = (survey) => {
        this.setState({ currentSurvey: survey });
        this.loadSurveyData(survey);
    }

    handleDesignSelect = (design) => {
        this.setState({ currentDesign: design });
        this.loadDesignData(design);
    }

    handleSurveyCompare = (survey1, survey2) => {
        this.setState({
            compareSurvey1: survey1,
            compareSurvey2: survey2,
            showVolumeComparison: true
        });
    }

    loadSurveyData = async (survey) => {
        if (!this.map || !survey.task) return;
        
        try {
            const taskId = survey.task.id || survey.task;
            const projectId = this.props.projectId;
            
            // Load 3D tiles if available
            const tilesUrl = `/api/projects/${projectId}/tasks/${taskId}/3d_tiles/model/tileset.json`;
            
            // Add survey layer to map
            const surveyLayer = new mars3d.layer.TilesetLayer({
                id: `survey_${survey.id}`,
                name: survey.name,
                url: tilesUrl,
                maximumScreenSpaceError: 16,
                skipLevelOfDetail: true,
                preferLeaves: true,
                dynamicScreenSpaceError: true,
                preloadWhenHidden: true,
                show: true
            });
            
            this.map.addLayer(surveyLayer);
            console.log('Loaded survey data:', survey.name);
        } catch (error) {
            console.error('Failed to load survey data:', error);
        }
    }

    loadDesignData = async (design) => {
        if (!this.map) return;
        
        try {
            const response = await fetch(`/api/designs/${design.id}/surface_data/`);
            const surfaceData = await response.json();
            
            if (surfaceData.dem) {
                // Add design surface as terrain or imagery layer
                const designLayer = new mars3d.layer.ImageryLayer({
                    id: `design_${design.id}`,
                    name: design.name,
                    url: surfaceData.dem,
                    show: true,
                    opacity: 0.7
                });
                
                this.map.addLayer(designLayer);
                console.log('Loaded design data:', design.name);
            }
        } catch (error) {
            console.error('Failed to load design data:', error);
        }
    }

    handleComparisonComplete = (result) => {
        console.log('Volume comparison complete:', result);
        
        // Visualize the result on the map if needed
        if (this.map && result.geometry) {
            // Add visualization layer for cut/fill areas
            const visualizationLayer = new mars3d.layer.GraphicLayer({
                id: `comparison_${result.id}`,
                name: 'Volume Comparison Result'
            });
            
            this.map.addLayer(visualizationLayer);
        }
    }

    convertMeasurementToGeoJson = (measurement) => {
        if (!measurement.positions || measurement.positions.length === 0) {
            return null;
        }
        
        const coordinates = measurement.positions.map(pos => [pos.lng, pos.lat, pos.alt]);
        
        switch (measurement.type) {
            case 'distance':
            case 'distanceSurface':
            case 'height':
            case 'section':
                return {
                    type: 'LineString',
                    coordinates
                };
            
            case 'area':
            case 'areaSurface':
            case 'volume':
                // Close the polygon if not closed
                if (coordinates.length > 0 && 
                    (coordinates[0][0] !== coordinates[coordinates.length - 1][0] ||
                     coordinates[0][1] !== coordinates[coordinates.length - 1][1])) {
                    coordinates.push(coordinates[0]);
                }
                return {
                    type: 'Polygon',
                    coordinates: [coordinates]
                };
            
            case 'point':
                return {
                    type: 'Point',
                    coordinates: coordinates[0]
                };
            
            default:
                return null;
        }
    }

    saveMeasurementToDB = async (measurement, geoJson) => {
        if (!geoJson) return;
        
        const { currentSurvey, currentDesign } = this.state;
        
        try {
            const apiData = {
                project: this.props.projectId,
                name: `${measurement.type} - ${new Date().toLocaleString()}`,
                measurement_type: measurement.type,
                geometry: geoJson,
                calculate: 'true'
            };
            
            // Add surface references if available
            if (currentSurvey) {
                apiData.from_surface_type = 'survey';
                apiData.from_survey = currentSurvey.id;
            }
            
            if (currentDesign) {
                apiData.to_surface_type = 'design';
                apiData.to_design = currentDesign.id;
            }
            
            const response = await fetch('/api/measurements/', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': this.getCsrfToken()
                },
                body: JSON.stringify(apiData)
            });
            
            if (response.ok) {
                const savedMeasurement = await response.json();
                console.log('Measurement saved:', savedMeasurement);
            }
        } catch (error) {
            console.error('Failed to save measurement:', error);
        }
    }

    getCsrfToken() {
        const cookies = document.cookie.split(';');
        for (let cookie of cookies) {
            const [name, value] = cookie.trim().split('=');
            if (name === 'csrftoken') {
                return value;
            }
        }
        return '';
    }

    handleExportMeasurements = () => {
        const { measurements } = this.state;
        const dataStr = JSON.stringify(measurements, null, 2);
        const dataUri = 'data:application/json;charset=utf-8,' + encodeURIComponent(dataStr);
        
        const exportFileDefaultName = `measurements_${Date.now()}.json`;
        const linkElement = document.createElement('a');
        linkElement.setAttribute('href', dataUri);
        linkElement.setAttribute('download', exportFileDefaultName);
        linkElement.click();
    }



    // Tuning handlers
    handleTuningToggle = () => {
        const newShowTuning = !this.state.showTuning;
        this.setState({ showTuning: newShowTuning });
        
        if (this.tuningManager) {
            this.tuningManager.setTuningActive(newShowTuning);
        }
    }

    handleTuningApply = async () => {
        if (this.tuningManager) {
            try {
                await this.tuningManager.applyTransformation();
            } catch (error) {
                console.error('Failed to apply transformation:', error);
            }
        }
    }

    handleTuningReset = () => {
        if (this.tuningManager) {
            this.tuningManager.resetAll();
        }
    }

    handleTuningResetTranslation = () => {
        if (this.tuningManager) {
            this.tuningManager.resetTranslation();
        }
    }

    handleTuningResetRotation = () => {
        if (this.tuningManager) {
            this.tuningManager.resetRotation();
        }
    }

    handleTuningResetAllPermanent = async () => {
        if (this.tuningManager) {
            try {
                await this.tuningManager.resetAllPermanent();
                this.setState({
                    appliedTuningState: {
                        translationX: 0,
                        translationY: 0,
                        translationZ: 0,
                        rotationX: 0,
                        rotationY: 0,
                        rotationZ: 0
                    }
                });
            } catch (error) {
                console.error('Failed to reset transformations:', error);
            }
        }
    }
    
    loadCurrentTransformation = async () => {
        if (this.tuningManager) {
            try {
                await this.tuningManager.loadCurrentTransformation();
            } catch (error) {
                console.warn('Could not load current transformation:', error);
            }
        }
    }



    render() {
        const {
            mapReady,
            showTuning,
            showMeasurements,
            showSurveyPanel,
            showPersistentMeasurements,
            showVolumeComparison,
            tuningState,
            appliedTuningState,
            activeTool,
            measurements,
            measuring,
            currentSurvey,
            currentDesign,
            compareSurvey1,
            compareSurvey2,
            currentPolygon
        } = this.state;

        return (
            <div className="mars3d-viewer-container">
                <div 
                    ref={this.containerRef} 
                    id="mars3d-container"
                    className="mars3d-map"
                />

                {mapReady && showMeasurements && (
                    <MeasurementTools
                        activeTool={activeTool}
                        measuring={measuring}
                        measurements={measurements}
                        onToolSelect={this.handleToolSelect}
                        onClearAll={this.handleClearMeasurements}
                        onExport={this.handleExportMeasurements}
                    />
                )}

                {/* Survey Management Panel */}
                {mapReady && showSurveyPanel && (
                    <div className="survey-panel-container" style={{
                        position: 'absolute',
                        top: '70px',
                        left: '10px',
                        width: '400px',
                        maxHeight: '70vh',
                        background: 'rgba(30, 30, 30, 0.98)',
                        borderRadius: '8px',
                        zIndex: 999
                    }}>
                        <div className="panel-header" style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '12px 15px',
                            borderBottom: '1px solid rgba(255, 255, 255, 0.1)'
                        }}>
                            <h3 style={{ margin: 0, color: 'white', fontSize: '16px' }}>Survey Management</h3>
                            <button 
                                className="close-btn"
                                onClick={() => this.setState({ showSurveyPanel: false })}
                                style={{
                                    background: 'transparent',
                                    border: 'none',
                                    color: 'white',
                                    cursor: 'pointer',
                                    fontSize: '18px'
                                }}
                            >
                                <i className="fa fa-times"></i>
                            </button>
                        </div>
                        <SurveyManager
                            projectId={this.props.projectId}
                            onSurveySelect={this.handleSurveySelect}
                            onSurveyCompare={this.handleSurveyCompare}
                            onDesignSelect={this.handleDesignSelect}
                        />
                    </div>
                )}

                {/* Persistent Measurements Panel */}
                {mapReady && showPersistentMeasurements && (
                    <div className="persistent-measurements-container" style={{
                        position: 'absolute',
                        top: '70px',
                        right: '420px',
                        width: '350px',
                        maxHeight: '60vh',
                        background: 'rgba(30, 30, 30, 0.98)',
                        borderRadius: '8px',
                        zIndex: 999
                    }}>
                        <div className="panel-header" style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '12px 15px',
                            borderBottom: '1px solid rgba(255, 255, 255, 0.1)'
                        }}>
                            <h3 style={{ margin: 0, color: 'white', fontSize: '16px' }}>Saved Measurements</h3>
                            <button 
                                className="close-btn"
                                onClick={() => this.setState({ showPersistentMeasurements: false })}
                                style={{
                                    background: 'transparent',
                                    border: 'none',
                                    color: 'white',
                                    cursor: 'pointer',
                                    fontSize: '18px'
                                }}
                            >
                                <i className="fa fa-times"></i>
                            </button>
                        </div>
                        <PersistentMeasurements
                            projectId={this.props.projectId}
                            currentSurvey={currentSurvey}
                            currentDesign={currentDesign}
                            onMeasurementSelect={(measurement) => {
                                console.log('Selected measurement:', measurement);
                            }}
                        />
                    </div>
                )}

                {/* Volume Comparison Panel */}
                {mapReady && showVolumeComparison && (
                    <div className="volume-comparison-container" style={{
                        position: 'absolute',
                        bottom: '40px',
                        right: '10px',
                        width: '450px',
                        maxHeight: '50vh',
                        background: 'rgba(30, 30, 30, 0.98)',
                        borderRadius: '8px',
                        zIndex: 999
                    }}>
                        <div className="panel-header" style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '12px 15px',
                            borderBottom: '1px solid rgba(255, 255, 255, 0.1)'
                        }}>
                            <h3 style={{ margin: 0, color: 'white', fontSize: '16px' }}>Volume Comparison</h3>
                            <button 
                                className="close-btn"
                                onClick={() => this.setState({ showVolumeComparison: false })}
                                style={{
                                    background: 'transparent',
                                    border: 'none',
                                    color: 'white',
                                    cursor: 'pointer',
                                    fontSize: '18px'
                                }}
                            >
                                <i className="fa fa-times"></i>
                            </button>
                        </div>
                        <VolumeComparison
                            projectId={this.props.projectId}
                            fromSurface={compareSurvey1 || currentSurvey}
                            toSurface={compareSurvey2 || currentDesign}
                            polygon={currentPolygon}
                            onComparisonComplete={this.handleComparisonComplete}
                        />
                    </div>
                )}

                {/* Tuning Panel */}
                <TuningPanel
                    visible={showTuning}
                    translationX={tuningState.translationX}
                    translationY={tuningState.translationY}
                    translationZ={tuningState.translationZ}
                    rotationX={tuningState.rotationX}
                    rotationY={tuningState.rotationY}
                    rotationZ={tuningState.rotationZ}
                    appliedTranslationX={appliedTuningState.translationX}
                    appliedTranslationY={appliedTuningState.translationY}
                    appliedTranslationZ={appliedTuningState.translationZ}
                    appliedRotationX={appliedTuningState.rotationX}
                    appliedRotationY={appliedTuningState.rotationY}
                    appliedRotationZ={appliedTuningState.rotationZ}
                    onToggle={this.handleTuningToggle}
                    onApply={this.handleTuningApply}
                    onReset={this.handleTuningReset}
                    onResetTranslation={this.handleTuningResetTranslation}
                    onResetRotation={this.handleTuningResetRotation}
                    onResetAllPermanent={this.handleTuningResetAllPermanent}
                />

                <button
                    onClick={() => this.setState({ showMeasurements: !showMeasurements })}
                    className="measurements-toggle-btn"
                    style={{
                        position: "fixed",
                        right: 140,
                        bottom: 16,
                        padding: "8px 12px",
                        background: showMeasurements ? "rgba(79, 195, 247, 0.8)" : "rgba(20,20,20,0.8)",
                        color: "#fff",
                        border: "none",
                        borderRadius: 4,
                        cursor: "pointer",
                        fontSize: 12,
                        zIndex: 1000,
                        backdropFilter: "blur(10px)"
                    }}
                >
                    3D Measurements (M)
                </button>

                {/* Survey Management Button */}
                <button
                    onClick={() => this.setState({ showSurveyPanel: !this.state.showSurveyPanel })}
                    style={{
                        position: "absolute",
                        bottom: 140,
                        right: 10,
                        padding: "8px 12px",
                        background: this.state.showSurveyPanel ? "rgba(76, 175, 80, 0.8)" : "rgba(20,20,20,0.8)",
                        color: "#fff",
                        border: "none",
                        borderRadius: 4,
                        cursor: "pointer",
                        fontSize: 12,
                        zIndex: 1000,
                        backdropFilter: "blur(10px)"
                    }}
                >
                    <i className="fa fa-map" style={{ marginRight: '5px' }}></i>
                    Surveys (S)
                </button>

                {/* Persistent Measurements Button */}
                <button
                    onClick={() => this.setState({ showPersistentMeasurements: !this.state.showPersistentMeasurements })}
                    style={{
                        position: "absolute",
                        bottom: 100,
                        right: 10,
                        padding: "8px 12px",
                        background: this.state.showPersistentMeasurements ? "rgba(156, 39, 176, 0.8)" : "rgba(20,20,20,0.8)",
                        color: "#fff",
                        border: "none",
                        borderRadius: 4,
                        cursor: "pointer",
                        fontSize: 12,
                        zIndex: 1000,
                        backdropFilter: "blur(10px)"
                    }}
                >
                    <i className="fa fa-save" style={{ marginRight: '5px' }}></i>
                    Saved (P)
                </button>

                {/* Volume Comparison Button */}
                <button
                    onClick={() => this.setState({ showVolumeComparison: !this.state.showVolumeComparison })}
                    style={{
                        position: "absolute",
                        bottom: 60,
                        right: 10,
                        padding: "8px 12px",
                        background: this.state.showVolumeComparison ? "rgba(255, 152, 0, 0.8)" : "rgba(20,20,20,0.8)",
                        color: "#fff",
                        border: "none",
                        borderRadius: 4,
                        cursor: "pointer",
                        fontSize: 12,
                        zIndex: 1000,
                        backdropFilter: "blur(10px)"
                    }}
                >
                    <i className="fa fa-exchange" style={{ marginRight: '5px' }}></i>
                    Compare (C)
                </button>
            </div>
        );
    }
}

export { CesiumModelViewMars3D };
