import React, { Component } from 'react';
import PropTypes from 'prop-types';
import * as mars3d from 'mars3d';
import * as Cesium from 'mars3d-cesium';
import 'mars3d-cesium/Build/Cesium/Widgets/widgets.css';
// Mars3D styles are loaded automatically when the mars3d module is imported
import './styles/mars3d-viewer.scss';
import MeasurementTools from './MeasurementTools';
import MeasurementManager from './MeasurementManager';

class Mars3DViewer extends Component {
    static defaultProps = {
        tiles: [],
        pointClouds: [],
        texturedModels: [],
        terrainModels: [],
        onMapReady: () => {},
        onMeasurement: () => {}
    };

    static propTypes = {
        tiles: PropTypes.array,
        pointClouds: PropTypes.array,
        texturedModels: PropTypes.array,
        terrainModels: PropTypes.array,
        onMapReady: PropTypes.func,
        onMeasurement: PropTypes.func
    };

    constructor(props) {
        super(props);
        
        this.containerRef = React.createRef();
        this.map = null;
        this.measurementManager = null;
        
        this.state = {
            mapReady: false,
            activeTool: null,
            measurements: [],
            measuring: false
        };
    }

    componentDidMount() {
        this.initMars3D();
    }

    componentWillUnmount() {
        if (this.measurementManager) {
            this.measurementManager.destroy();
        }
        if (this.map) {
            this.map.destroy();
        }
    }

    initMars3D = () => {
        const mapOptions = {
            scene: {
                center: { lat: 0, lng: 0, alt: 10000000 },
                showSun: true,
                showMoon: true,
                showSkyBox: true,
                showSkyAtmosphere: true,
                fog: false,
                fxaa: true,
                globe: {
                    showGroundAtmosphere: true,
                    depthTestAgainstTerrain: true,
                    tileCacheSize: 100,
                    preloadFlightDestinations: false
                }
            },
            control: {
                baseLayerPicker: false,
                homeButton: true,
                sceneModePicker: true,
                navigationHelpButton: false,
                fullscreenButton: false,
                vrButton: false
            },
            terrain: {
                type: "cesium",
                terrainProvider: mars3d.LayerUtil.createTerrainProvider({
                    type: "cesium"
                })
            },
            basemaps: [
                {
                    name: "Bing Aerial",
                    type: "bing",
                    layer: "Aerial",
                    show: true
                }
            ]
        };

        // Create the Mars3D map instance
        this.map = new mars3d.Map(this.containerRef.current, mapOptions);
        
        // Initialize measurement manager
        this.measurementManager = new MeasurementManager(this.map);
        
        // Setup event handlers
        this.setupEventHandlers();
        
        // Load 3D data
        this.loadData();
        
        // Notify parent that map is ready
        this.setState({ mapReady: true });
        this.props.onMapReady(this.map);
    }

    setupEventHandlers = () => {
        // Handle measurement events
        this.measurementManager.on('measureComplete', (result) => {
            const measurement = {
                id: Date.now(),
                type: result.type,
                value: result.value,
                unit: result.unit,
                positions: result.positions,
                timestamp: new Date().toISOString()
            };
            
            this.setState(prevState => ({
                measurements: [...prevState.measurements, measurement],
                measuring: false
            }));
            
            this.props.onMeasurement(measurement);
        });

        this.measurementManager.on('measureStart', () => {
            this.setState({ measuring: true });
        });

        this.measurementManager.on('measureCancel', () => {
            this.setState({ measuring: false, activeTool: null });
        });
    }

    loadData = () => {
        const { tiles, pointClouds, texturedModels, terrainModels } = this.props;
        
        // Load 3D tiles
        tiles.forEach((tileUrl, index) => {
            this.loadTileset(tileUrl, `tileset_${index}`);
        });
        
        // Load point clouds
        pointClouds.forEach((pcUrl, index) => {
            this.loadPointCloud(pcUrl, `pointcloud_${index}`);
        });
        
        // Load textured models
        texturedModels.forEach((modelUrl, index) => {
            this.loadModel(modelUrl, `model_${index}`);
        });
        
        // Load terrain models (DTM/DSM)
        terrainModels.forEach((terrainUrl, index) => {
            this.loadTerrainModel(terrainUrl, `terrain_${index}`);
        });
    }

    loadTileset = (url, id) => {
        const tilesetLayer = new mars3d.layer.TilesetLayer({
            id,
            url,
            maximumScreenSpaceError: 16,
            skipLevelOfDetail: true,
            preferLeaves: true,
            dynamicScreenSpaceError: true,
            preloadWhenHidden: true,
            show: true,
            flyTo: true
        });
        
        this.map.addLayer(tilesetLayer);
    }

    loadPointCloud = (url, id) => {
        // Point clouds are typically 3D tiles format
        const pointCloudLayer = new mars3d.layer.TilesetLayer({
            id,
            url,
            maximumScreenSpaceError: 8,
            pointSize: 2,
            show: true
        });
        
        this.map.addLayer(pointCloudLayer);
    }

    loadModel = (url, id) => {
        const modelLayer = new mars3d.layer.ModelLayer({
            id,
            data: [{
                url,
                scale: 1,
                minimumPixelSize: 100
            }],
            show: true
        });
        
        this.map.addLayer(modelLayer);
    }

    loadTerrainModel = (url, id) => {
        // For DTM/DSM, we can use it as terrain or as an imagery layer
        const terrainLayer = new mars3d.layer.TerrainLayer({
            id,
            type: "gee",
            url,
            show: true
        });
        
        this.map.addTerrain(terrainLayer);
    }

    handleToolSelect = (toolType) => {
        this.setState({ activeTool: toolType });
        this.measurementManager.startMeasurement(toolType);
    }

    handleClearMeasurements = () => {
        this.measurementManager.clearAll();
        this.setState({ measurements: [], activeTool: null });
    }

    handleExportMeasurements = () => {
        const { measurements } = this.state;
        const dataStr = JSON.stringify(measurements, null, 2);
        const dataUri = 'data:application/json;charset=utf-8,'+ encodeURIComponent(dataStr);
        
        const exportFileDefaultName = `measurements_${Date.now()}.json`;
        const linkElement = document.createElement('a');
        linkElement.setAttribute('href', dataUri);
        linkElement.setAttribute('download', exportFileDefaultName);
        linkElement.click();
    }

    render() {
        const { mapReady, activeTool, measurements, measuring } = this.state;

        return (
            <div className="mars3d-viewer-container">
                <div ref={this.containerRef} className="mars3d-map" />
                
                {mapReady && (
                    <MeasurementTools
                        activeTool={activeTool}
                        measuring={measuring}
                        measurements={measurements}
                        onToolSelect={this.handleToolSelect}
                        onClearAll={this.handleClearMeasurements}
                        onExport={this.handleExportMeasurements}
                    />
                )}
            </div>
        );
    }
}

export default Mars3DViewer;
