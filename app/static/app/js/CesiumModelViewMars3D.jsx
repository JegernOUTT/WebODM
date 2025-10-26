import React from 'react';
import PropTypes from 'prop-types';
import { CESIUM_BASE_URL, ION_ACCESS_TOKEN, Cesium } from './cesium/cesium-init';
import 'mars3d-cesium/Build/Cesium/Widgets/widgets.css';
import * as mars3d from 'mars3d';

import './css/CesiumModelView.scss';
import './cesium/styles/viewer-fixes.scss';
import MeasurementTools from './cesium/MeasurementTools';
import MeasurementManager from './cesium/MeasurementManager';
import { configureMars3D } from './cesium/mars3d-integration';
import SurveyManager from './components/SurveyManager';
import PersistentMeasurements from './components/PersistentMeasurements';
import VolumeComparison from './components/VolumeComparison';

// Helper: Take column-major 16-number array from tileset.json -> Cesium.Matrix4
function mat4FromColumnMajor(arr16) {
    return Cesium.Matrix4.fromArray(arr16);
}

// Helper: Apply a local adjustment (like rotation) in the tileset's own coordinate frame
// This prevents rotating around Earth's center which would move the tileset underground
function wrapLocalToWorld(T, localAdjust) {
    const Tinv = Cesium.Matrix4.inverse(T, new Cesium.Matrix4());
    const temp = Cesium.Matrix4.multiply(T, localAdjust, new Cesium.Matrix4());
    return Cesium.Matrix4.multiply(temp, Tinv, new Cesium.Matrix4());
}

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
        this.tilesetLayer = null;

        this.state = {
            mapReady: false,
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
            currentPolygon: null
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
        
        Cesium.RequestScheduler.maximumRequests = 10;
        Cesium.RequestScheduler.maximumRequestsPerServer = 6;
        Cesium.RequestScheduler.throttleRequests = true;
        
        configureMars3D();

        const mapOptions = {
            scene: {
                center: { lat: 0, lng: 0 },
                contextOptions: {
                    webgl: {
                        alpha: false,
                        depth: true,
                        stencil: false,
                        antialias: false,
                        powerPreference: "high-performance",
                        failIfMajorPerformanceCaveat: false,
                        preserveDrawingBuffer: false
                    },
                    allowTextureFilterAnisotropic: true
                },
                requestRenderMode: true,
                maximumRenderTimeChange: 0.001,
                showSun: false,
                showMoon: false,
                showSkyBox: false,
                showSkyAtmosphere: false,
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
                
                this.map.viewer.scene.camera.setView({
                    destination: Cesium.Cartesian3.fromDegrees(0, 0, 5000000),
                    orientation: {
                        heading: 0,
                        pitch: Cesium.Math.toRadians(-90),
                        roll: 0
                    }
                });
                
                setTimeout(() => {
                    if (this.map && this.map.viewer) {
                        this.map.viewer.resize();
                        if (this.map.viewer.scene.requestRenderMode) {
                            this.map.viewer.scene.requestRender();
                        }
                    }
                }, 100);
            }
        } catch (error) {
            console.error("Error creating Mars3D map:", error);
        }
        
        if (this.map) {
            this.measurementManager = new MeasurementManager(this.map);
            this.setupEventHandlers();
        }
        
        if (this.props.autoload.model) {
            setTimeout(() => this.loadModel(), 100);
        }
        
        this.setState({ mapReady: true });
    }

    computeCorrectionFromLog = (logText) => {
        // Parse Obj2Tiles lat/lon/alt for logging purposes
        const latMatch = logText.match(/--lat\s+([-\d.eE+]+)/);
        const lonMatch = logText.match(/--lon\s+([-\d.eE+]+)/);
        const altMatch = logText.match(/--alt\s+([-\d.eE+]+)/);
        
        if (!latMatch || !lonMatch) {
            console.warn('Could not find lat/lon in log');
            return null;
        }
        
        const originLat = parseFloat(latMatch[1]);
        const originLon = parseFloat(lonMatch[1]);
        const originAlt = altMatch ? parseFloat(altMatch[1]) : 0;
        console.log(`Parsed task origin from log: ${originLon}, ${originLat}, ${originAlt}`);
        
        // Create rotation to fix the "lying on its side" issue
        const rotXminus90 = Cesium.Matrix3.fromRotationX(Cesium.Math.toRadians(-90));
        
        // Add a vertical offset to bring the model down to ground level
        // This compensates for WebODM's altitude reference issues
        // Adjust this value based on how high the model is floating
        const verticalOffset = new Cesium.Cartesian3(0, 0, -150);
        
        // Combine rotation and translation into a single transform
        const localAdjust = Cesium.Matrix4.fromRotationTranslation(rotXminus90, verticalOffset);
        
        return localAdjust;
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



    async loadModel() {
        const { projectId, taskId } = this.props;
        if (!projectId || !taskId || !this.map) return;

        try {
            const url = `/api/projects/${projectId}/tasks/${taskId}/3d_tiles/model/tileset.json`;
            
            // Fetch and parse the processing log to compute correction matrix
            let correctionMatrix = null;
            try {
                const logUrl = `/api/projects/${projectId}/tasks/${taskId}/assets/log.json`;
                const logResponse = await fetch(logUrl);
                if (logResponse.ok) {
                    const logText = await logResponse.text();
                    correctionMatrix = this.computeCorrectionFromLog(logText);
                    console.log('3D Tiles correction matrix computed from log');
                }
            } catch (e) {
                console.warn('Could not compute correction from log:', e);
            }
            
            this.tilesetLayer = new mars3d.layer.TilesetLayer({
                name: `Task ${taskId} Model`,
                url: url,
                maximumScreenSpaceError: 16,
                maximumMemoryUsage: 256,
                dynamicScreenSpaceError: true,
                cullWithChildrenBounds: true,
                skipLevelOfDetail: false,
                immediatelyLoadDesiredLevelOfDetail: false,
                loadSiblings: false,
                preferLeaves: true,
                show: true,
                flyTo: true,
                position: { alt: 0 },
                scale: 1.0,
                clampToGround: false  // Important: don't fight the matrix correction
            });
            
            this.tilesetLayer.on('load', async () => {
                try {
                    // Grab the Cesium tileset object and apply the matrix
                    const cesiumTileset = this.tilesetLayer?.tileset || 
                                         this.tilesetLayer?._tileset || 
                                         this.tilesetLayer?._primitive;
                    
                    if (cesiumTileset && correctionMatrix) {
                        // Get the tileset's root transform to apply correction in local space
                        const root = cesiumTileset.root;
                        if (root && root.transform) {
                            const Troot = Cesium.Matrix4.clone(root.transform, new Cesium.Matrix4());
                            
                            // Apply the local rotation in the tileset's coordinate frame
                            // This prevents rotating around Earth's center
                            const worldCorrection = wrapLocalToWorld(Troot, correctionMatrix);
                            
                            cesiumTileset.modelMatrix = worldCorrection;
                            console.log('Applied local-space correction matrix to tileset');
                        } else {
                            // Fallback if no root transform available
                            console.warn('No tileset.root.transform available, applying raw correction');
                            cesiumTileset.modelMatrix = correctionMatrix;
                        }
                    }
                } catch (e) {
                    console.warn('Failed to attach correction matrix to tileset:', e);
                }
                
                // Now fly to the corrected tileset
                this.map.flyTo(this.tilesetLayer, {
                    duration: 2,
                    offset: {
                        heading: 0,
                        pitch: -60,
                        range: 500
                    }
                });
            });
            
            this.tilesetLayer.on('allTilesLoaded', () => {
                console.log('All tiles loaded');
                if (this.map.viewer.scene.requestRenderMode) {
                    this.map.viewer.scene.requestRender();
                }
            });
            
            this.map.addLayer(this.tilesetLayer);
            
            if (this.map.viewer.scene.requestRenderMode) {
                const renderLoop = setInterval(() => {
                    if (this.tilesetLayer && this.tilesetLayer.tileset) {
                        this.map.viewer.scene.requestRender();
                    }
                }, 100);
                
                setTimeout(() => clearInterval(renderLoop), 10000);
            }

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


    handleKeyPress = (event) => {
        if (event.key === 'm' || event.key === 'M') {
            event.preventDefault();
            this.setState({ showMeasurements: !this.state.showMeasurements });
            return;
        }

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
            
            // Fetch and parse the processing log to compute correction matrix
            let correctionMatrix = null;
            try {
                const logUrl = `/api/projects/${projectId}/tasks/${taskId}/assets/log.json`;
                const logResponse = await fetch(logUrl);
                if (logResponse.ok) {
                    const logText = await logResponse.text();
                    correctionMatrix = this.computeCorrectionFromLog(logText);
                    console.log('Survey tileset correction matrix computed from log');
                }
            } catch (e) {
                console.warn('Could not compute correction from log for survey:', e);
            }
            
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
                show: true,
                clampToGround: false  // Important: don't fight the matrix correction
            });
            
            surveyLayer.on('load', async () => {
                try {
                    // Grab the Cesium tileset object and apply the matrix
                    const cesiumTileset = surveyLayer?.tileset || 
                                         surveyLayer?._tileset || 
                                         surveyLayer?._primitive;
                    
                    if (cesiumTileset && correctionMatrix) {
                        // Get the tileset's root transform to apply correction in local space
                        const root = cesiumTileset.root;
                        if (root && root.transform) {
                            const Troot = Cesium.Matrix4.clone(root.transform, new Cesium.Matrix4());
                            
                            // Apply the local rotation in the tileset's coordinate frame
                            const worldCorrection = wrapLocalToWorld(Troot, correctionMatrix);
                            
                            cesiumTileset.modelMatrix = worldCorrection;
                            console.log('Applied local-space correction matrix to survey tileset');
                        } else {
                            // Fallback if no root transform available
                            console.warn('No tileset.root.transform available for survey, applying raw correction');
                            cesiumTileset.modelMatrix = correctionMatrix;
                        }
                    }
                } catch (e) {
                    console.warn('Failed to attach correction matrix to survey tileset:', e);
                }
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







    render() {
        const {
            mapReady,
            showMeasurements,
            showSurveyPanel,
            showPersistentMeasurements,
            showVolumeComparison,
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
