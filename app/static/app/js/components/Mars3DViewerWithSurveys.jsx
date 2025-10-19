import React, { Component } from 'react';
import PropTypes from 'prop-types';
import Mars3DViewer from '../cesium/Mars3DViewer';
import SurveyManager from './SurveyManager';
import PersistentMeasurements from './PersistentMeasurements';
import VolumeComparison from './VolumeComparison';
import { _ } from '../classes/gettext';
import './Mars3DViewerWithSurveys.scss';

class Mars3DViewerWithSurveys extends Component {
    static propTypes = {
        projectId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
        taskId: PropTypes.string,
        tiles: PropTypes.array,
        pointClouds: PropTypes.array,
        texturedModels: PropTypes.array,
        terrainModels: PropTypes.array
    };

    static defaultProps = {
        tiles: [],
        pointClouds: [],
        texturedModels: [],
        terrainModels: []
    };

    constructor(props) {
        super(props);
        
        this.state = {
            mapReady: false,
            showSurveyPanel: false,
            showMeasurementPanel: false,
            showComparisonPanel: false,
            currentSurvey: null,
            currentDesign: null,
            compareSurvey1: null,
            compareSurvey2: null,
            currentPolygon: null,
            measurements: []
        };
        
        this.mapRef = null;
        this.measurementManagerRef = null;
    }

    handleMapReady = (map) => {
        this.mapRef = map;
        this.setState({ mapReady: true });
    }

    handleMeasurement = (measurement) => {
        // Convert Mars3D measurement to our format
        const geoJsonGeometry = this.convertToGeoJson(measurement);
        
        // If it's a polygon measurement, set it for volume comparison
        if (measurement.type === 'area' || measurement.type === 'volume') {
            this.setState({ currentPolygon: geoJsonGeometry });
        }
        
        // Add to measurements list
        this.setState(prevState => ({
            measurements: [...prevState.measurements, {
                ...measurement,
                geometry: geoJsonGeometry
            }]
        }));
        
        // If persistent measurements panel is open, save it
        if (this.state.showMeasurementPanel && this.persistentMeasurementsRef) {
            this.persistentMeasurementsRef.saveMeasurement({
                type: measurement.type,
                geometry: geoJsonGeometry,
                name: `${measurement.type} - ${new Date().toLocaleString()}`,
                value: measurement.value,
                unit: measurement.unit
            });
        }
    }

    convertToGeoJson = (measurement) => {
        // Convert Mars3D positions to GeoJSON format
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

    handleSurveySelect = (survey) => {
        this.setState({ currentSurvey: survey });
        
        // Load survey data into the viewer
        if (survey && survey.task) {
            this.loadSurveyData(survey);
        }
    }

    handleDesignSelect = (design) => {
        this.setState({ currentDesign: design });
        
        // Load design surface into the viewer
        if (design) {
            this.loadDesignData(design);
        }
    }

    handleSurveyCompare = (survey1, survey2) => {
        this.setState({
            compareSurvey1: survey1,
            compareSurvey2: survey2,
            showComparisonPanel: true
        });
    }

    loadSurveyData = async (survey) => {
        // Load survey's 3D data into the viewer
        if (!this.mapRef || !survey.task) return;
        
        try {
            // Get task data URLs
            const taskId = survey.task.id;
            const projectId = this.props.projectId;
            
            // Load 3D tiles if available
            const tilesUrl = `/api/projects/${projectId}/tasks/${taskId}/3d_tiles/model/tileset.json`;
            const pointCloudUrl = `/api/projects/${projectId}/tasks/${taskId}/3d_tiles/pointcloud/tileset.json`;
            
            // Add layers to map
            // This would be implemented based on Mars3D API
            console.log('Loading survey data:', survey.name);
        } catch (error) {
            console.error('Failed to load survey data:', error);
        }
    }

    loadDesignData = async (design) => {
        // Load design surface into the viewer
        if (!this.mapRef) return;
        
        try {
            // Get design surface URL
            const response = await fetch(`/api/designs/${design.id}/surface_data/`);
            const surfaceData = await response.json();
            
            // Add design surface to map
            console.log('Loading design data:', design.name);
        } catch (error) {
            console.error('Failed to load design data:', error);
        }
    }

    handleComparisonComplete = (result) => {
        console.log('Volume comparison complete:', result);
        
        // Optionally visualize the result on the map
        if (this.mapRef && result.geometry) {
            // Add heatmap or visualization layer
        }
    }

    togglePanel = (panelName) => {
        this.setState(prevState => ({
            [panelName]: !prevState[panelName]
        }));
    }

    render() {
        const {
            mapReady,
            showSurveyPanel,
            showMeasurementPanel,
            showComparisonPanel,
            currentSurvey,
            currentDesign,
            compareSurvey1,
            compareSurvey2,
            currentPolygon
        } = this.state;
        
        const { projectId, tiles, pointClouds, texturedModels, terrainModels } = this.props;
        
        return (
            <div className="mars3d-viewer-with-surveys">
                <Mars3DViewer
                    tiles={tiles}
                    pointClouds={pointClouds}
                    texturedModels={texturedModels}
                    terrainModels={terrainModels}
                    onMapReady={this.handleMapReady}
                    onMeasurement={this.handleMeasurement}
                />
                
                {mapReady && (
                    <>
                        {/* Control buttons */}
                        <div className="survey-controls">
                            <button 
                                className={`control-btn ${showSurveyPanel ? 'active' : ''}`}
                                onClick={() => this.togglePanel('showSurveyPanel')}
                                title={_('Survey Management')}
                            >
                                <i className="fa fa-map"></i>
                                <span>{_('Surveys')}</span>
                            </button>
                            
                            <button 
                                className={`control-btn ${showMeasurementPanel ? 'active' : ''}`}
                                onClick={() => this.togglePanel('showMeasurementPanel')}
                                title={_('Saved Measurements')}
                            >
                                <i className="fa fa-ruler-combined"></i>
                                <span>{_('Measurements')}</span>
                            </button>
                            
                            <button 
                                className={`control-btn ${showComparisonPanel ? 'active' : ''}`}
                                onClick={() => this.togglePanel('showComparisonPanel')}
                                title={_('Volume Comparison')}
                            >
                                <i className="fa fa-exchange"></i>
                                <span>{_('Compare')}</span>
                            </button>
                        </div>
                        
                        {/* Survey Manager Panel */}
                        {showSurveyPanel && (
                            <div className="panel-container survey-panel">
                                <div className="panel-header">
                                    <h3>{_('Survey Management')}</h3>
                                    <button 
                                        className="close-btn"
                                        onClick={() => this.setState({ showSurveyPanel: false })}
                                    >
                                        <i className="fa fa-times"></i>
                                    </button>
                                </div>
                                <SurveyManager
                                    projectId={projectId}
                                    onSurveySelect={this.handleSurveySelect}
                                    onSurveyCompare={this.handleSurveyCompare}
                                    onDesignSelect={this.handleDesignSelect}
                                />
                            </div>
                        )}
                        
                        {/* Persistent Measurements Panel */}
                        {showMeasurementPanel && (
                            <div className="panel-container measurements-panel">
                                <div className="panel-header">
                                    <h3>{_('Saved Measurements')}</h3>
                                    <button 
                                        className="close-btn"
                                        onClick={() => this.setState({ showMeasurementPanel: false })}
                                    >
                                        <i className="fa fa-times"></i>
                                    </button>
                                </div>
                                <PersistentMeasurements
                                    ref={ref => this.persistentMeasurementsRef = ref}
                                    projectId={projectId}
                                    currentSurvey={currentSurvey}
                                    currentDesign={currentDesign}
                                    onMeasurementSelect={(measurement) => {
                                        // Zoom to measurement on map
                                        console.log('Selected measurement:', measurement);
                                    }}
                                />
                            </div>
                        )}
                        
                        {/* Volume Comparison Panel */}
                        {showComparisonPanel && (
                            <div className="panel-container comparison-panel">
                                <div className="panel-header">
                                    <h3>{_('Volume Comparison')}</h3>
                                    <button 
                                        className="close-btn"
                                        onClick={() => this.setState({ showComparisonPanel: false })}
                                    >
                                        <i className="fa fa-times"></i>
                                    </button>
                                </div>
                                <VolumeComparison
                                    projectId={projectId}
                                    fromSurface={compareSurvey1 || currentSurvey}
                                    toSurface={compareSurvey2 || currentDesign}
                                    polygon={currentPolygon}
                                    onComparisonComplete={this.handleComparisonComplete}
                                />
                            </div>
                        )}
                        
                        {/* Status bar */}
                        <div className="survey-status-bar">
                            {currentSurvey && (
                                <div className="status-item">
                                    <i className="fa fa-map"></i>
                                    <span>{_('Survey')}: {currentSurvey.name}</span>
                                </div>
                            )}
                            {currentDesign && (
                                <div className="status-item">
                                    <i className="fa fa-cube"></i>
                                    <span>{_('Design')}: {currentDesign.name}</span>
                                </div>
                            )}
                            {currentPolygon && (
                                <div className="status-item">
                                    <i className="fa fa-draw-polygon"></i>
                                    <span>{_('Polygon selected')}</span>
                                </div>
                            )}
                        </div>
                    </>
                )}
            </div>
        );
    }
}

export default Mars3DViewerWithSurveys;
