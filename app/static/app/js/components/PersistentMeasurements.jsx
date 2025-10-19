import React, { Component } from 'react';
import PropTypes from 'prop-types';
import { _ } from '../classes/gettext';
import './PersistentMeasurements.scss';

class PersistentMeasurements extends Component {
    static propTypes = {
        projectId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
        currentSurvey: PropTypes.object,
        currentDesign: PropTypes.object,
        onMeasurementSelect: PropTypes.func,
        onMeasurementCreate: PropTypes.func
    };

    static defaultProps = {
        onMeasurementSelect: () => {},
        onMeasurementCreate: () => {}
    };

    constructor(props) {
        super(props);
        
        this.state = {
            measurements: [],
            loading: false,
            error: null,
            selectedMeasurement: null,
            filterType: 'all', // all, distance, area, volume, cut_fill
            showCreateDialog: false,
            pendingMeasurement: null
        };
    }

    componentDidMount() {
        this.loadMeasurements();
    }

    componentDidUpdate(prevProps) {
        if (prevProps.projectId !== this.props.projectId) {
            this.loadMeasurements();
        }
    }

    loadMeasurements = async () => {
        const { projectId } = this.props;
        this.setState({ loading: true });
        
        try {
            const response = await fetch(`/api/measurements/by_project/?project_id=${projectId}`);
            if (!response.ok) throw new Error('Failed to load measurements');
            
            const measurements = await response.json();
            this.setState({ measurements, loading: false });
        } catch (error) {
            this.setState({ error: error.message, loading: false });
        }
    }

    saveMeasurement = async (measurementData) => {
        const { projectId, currentSurvey, currentDesign } = this.props;
        
        // Prepare the measurement data for API
        const apiData = {
            project: projectId,
            name: measurementData.name || `Measurement ${new Date().toLocaleString()}`,
            description: measurementData.description || '',
            measurement_type: measurementData.type,
            geometry: measurementData.geometry,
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
        
        // Add measurement-specific data
        if (measurementData.type === 'cut_fill' && currentSurvey && currentDesign) {
            apiData.measurement_type = 'cut_fill';
        }
        
        try {
            const response = await fetch('/api/measurements/', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': this.getCsrfToken()
                },
                body: JSON.stringify(apiData)
            });
            
            if (!response.ok) throw new Error('Failed to save measurement');
            
            const savedMeasurement = await response.json();
            
            // Update local state
            this.setState(prevState => ({
                measurements: [savedMeasurement, ...prevState.measurements],
                showCreateDialog: false,
                pendingMeasurement: null
            }));
            
            // Notify parent
            this.props.onMeasurementCreate(savedMeasurement);
            
            return savedMeasurement;
        } catch (error) {
            console.error('Failed to save measurement:', error);
            throw error;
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

    handleMeasurementSelect = (measurement) => {
        this.setState({ selectedMeasurement: measurement });
        this.props.onMeasurementSelect(measurement);
    }

    handleDeleteMeasurement = async (measurementId) => {
        if (!confirm(_('Are you sure you want to delete this measurement?'))) {
            return;
        }
        
        try {
            const response = await fetch(`/api/measurements/${measurementId}/`, {
                method: 'DELETE',
                headers: {
                    'X-CSRFToken': this.getCsrfToken()
                }
            });
            
            if (!response.ok) throw new Error('Failed to delete measurement');
            
            // Update local state
            this.setState(prevState => ({
                measurements: prevState.measurements.filter(m => m.id !== measurementId),
                selectedMeasurement: prevState.selectedMeasurement?.id === measurementId ? null : prevState.selectedMeasurement
            }));
        } catch (error) {
            console.error('Failed to delete measurement:', error);
        }
    }

    formatMeasurementValue = (measurement) => {
        switch (measurement.measurement_type) {
            case 'distance':
                return measurement.length ? `${measurement.length.toFixed(2)} m` : '-';
            case 'area':
                return measurement.area_2d ? `${measurement.area_2d.toFixed(2)} m²` : '-';
            case 'volume':
            case 'stockpile':
                return measurement.volume ? `${measurement.volume.toFixed(2)} m³` : '-';
            case 'cut_fill':
                if (measurement.cut_volume && measurement.fill_volume) {
                    return (
                        <span>
                            Cut: {measurement.cut_volume.toFixed(2)} m³<br/>
                            Fill: {measurement.fill_volume.toFixed(2)} m³
                        </span>
                    );
                }
                return '-';
            default:
                return '-';
        }
    }

    getMeasurementIcon = (type) => {
        const icons = {
            'distance': 'fa-ruler',
            'area': 'fa-square-o',
            'volume': 'fa-cube',
            'cut_fill': 'fa-exchange',
            'stockpile': 'fa-mountain',
            'elevation_profile': 'fa-area-chart',
            'point_elevation': 'fa-map-pin'
        };
        return icons[type] || 'fa-question';
    }

    getFilteredMeasurements = () => {
        const { measurements, filterType } = this.state;
        
        if (filterType === 'all') {
            return measurements;
        }
        
        return measurements.filter(m => m.measurement_type === filterType);
    }

    renderCreateDialog() {
        const { pendingMeasurement } = this.state;
        
        if (!pendingMeasurement) return null;
        
        return (
            <div className="measurement-create-dialog">
                <div className="dialog-content">
                    <h4>{_('Save Measurement')}</h4>
                    
                    <div className="form-group">
                        <label>{_('Name')}</label>
                        <input 
                            type="text"
                            className="form-control"
                            value={pendingMeasurement.name || ''}
                            onChange={(e) => this.setState({
                                pendingMeasurement: {
                                    ...pendingMeasurement,
                                    name: e.target.value
                                }
                            })}
                            placeholder={_('Enter measurement name...')}
                        />
                    </div>
                    
                    <div className="form-group">
                        <label>{_('Description')}</label>
                        <textarea 
                            className="form-control"
                            value={pendingMeasurement.description || ''}
                            onChange={(e) => this.setState({
                                pendingMeasurement: {
                                    ...pendingMeasurement,
                                    description: e.target.value
                                }
                            })}
                            placeholder={_('Enter description...')}
                            rows="3"
                        />
                    </div>
                    
                    <div className="dialog-actions">
                        <button 
                            className="btn btn-default"
                            onClick={() => this.setState({ showCreateDialog: false, pendingMeasurement: null })}
                        >
                            {_('Cancel')}
                        </button>
                        <button 
                            className="btn btn-primary"
                            onClick={() => this.saveMeasurement(pendingMeasurement)}
                        >
                            <i className="fa fa-save"></i> {_('Save')}
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    render() {
        const { loading, error, selectedMeasurement, filterType, showCreateDialog } = this.state;
        const filteredMeasurements = this.getFilteredMeasurements();
        
        return (
            <div className="persistent-measurements">
                <div className="measurements-header">
                    <h4>{_('Saved Measurements')}</h4>
                    
                    <div className="filter-buttons">
                        <button 
                            className={`filter-btn ${filterType === 'all' ? 'active' : ''}`}
                            onClick={() => this.setState({ filterType: 'all' })}
                        >
                            {_('All')}
                        </button>
                        <button 
                            className={`filter-btn ${filterType === 'distance' ? 'active' : ''}`}
                            onClick={() => this.setState({ filterType: 'distance' })}
                        >
                            <i className="fa fa-ruler"></i>
                        </button>
                        <button 
                            className={`filter-btn ${filterType === 'area' ? 'active' : ''}`}
                            onClick={() => this.setState({ filterType: 'area' })}
                        >
                            <i className="fa fa-square-o"></i>
                        </button>
                        <button 
                            className={`filter-btn ${filterType === 'volume' ? 'active' : ''}`}
                            onClick={() => this.setState({ filterType: 'volume' })}
                        >
                            <i className="fa fa-cube"></i>
                        </button>
                        <button 
                            className={`filter-btn ${filterType === 'cut_fill' ? 'active' : ''}`}
                            onClick={() => this.setState({ filterType: 'cut_fill' })}
                        >
                            <i className="fa fa-exchange"></i>
                        </button>
                    </div>
                </div>
                
                {loading && (
                    <div className="measurements-loading">
                        <i className="fa fa-spinner fa-spin"></i>
                        <p>{_('Loading measurements...')}</p>
                    </div>
                )}
                
                {error && (
                    <div className="measurements-error">
                        <i className="fa fa-exclamation-triangle"></i>
                        <p>{error}</p>
                    </div>
                )}
                
                {!loading && !error && (
                    <div className="measurements-list">
                        {filteredMeasurements.length === 0 ? (
                            <div className="empty-state">
                                <i className="fa fa-ruler-combined"></i>
                                <p>{_('No saved measurements')}</p>
                                <small>{_('Create measurements using the tools above')}</small>
                            </div>
                        ) : (
                            filteredMeasurements.map(measurement => (
                                <div 
                                    key={measurement.id}
                                    className={`measurement-item ${selectedMeasurement?.id === measurement.id ? 'selected' : ''}`}
                                    onClick={() => this.handleMeasurementSelect(measurement)}
                                >
                                    <div className="measurement-icon">
                                        <i className={`fa ${this.getMeasurementIcon(measurement.measurement_type)}`}></i>
                                    </div>
                                    
                                    <div className="measurement-info">
                                        <h5>{measurement.name}</h5>
                                        <div className="measurement-value">
                                            {this.formatMeasurementValue(measurement)}
                                        </div>
                                        <div className="measurement-meta">
                                            <span className="measurement-date">
                                                {new Date(measurement.created_at).toLocaleDateString()}
                                            </span>
                                        </div>
                                    </div>
                                    
                                    <div className="measurement-actions">
                                        <button 
                                            className="btn btn-xs btn-default"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                this.handleMeasurementSelect(measurement);
                                            }}
                                            title={_('View on map')}
                                        >
                                            <i className="fa fa-eye"></i>
                                        </button>
                                        <button 
                                            className="btn btn-xs btn-danger"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                this.handleDeleteMeasurement(measurement.id);
                                            }}
                                            title={_('Delete')}
                                        >
                                            <i className="fa fa-trash"></i>
                                        </button>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                )}
                
                {showCreateDialog && this.renderCreateDialog()}
            </div>
        );
    }
}

export default PersistentMeasurements;
