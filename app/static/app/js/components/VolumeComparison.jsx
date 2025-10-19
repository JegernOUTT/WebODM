import React, { Component } from 'react';
import PropTypes from 'prop-types';
import { _ } from '../classes/gettext';
import './VolumeComparison.scss';

class VolumeComparison extends Component {
    static propTypes = {
        projectId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
        fromSurface: PropTypes.object,
        toSurface: PropTypes.object,
        polygon: PropTypes.object,
        onComparisonComplete: PropTypes.func
    };

    static defaultProps = {
        onComparisonComplete: () => {}
    };

    constructor(props) {
        super(props);
        
        this.state = {
            calculating: false,
            results: null,
            error: null,
            showHeatmap: false,
            heatmapOpacity: 0.7,
            cutFillThreshold: 0.1, // meters
            displayUnits: 'metric' // 'metric' or 'imperial'
        };
    }

    componentDidUpdate(prevProps) {
        // Recalculate if surfaces or polygon changed
        if (prevProps.fromSurface !== this.props.fromSurface ||
            prevProps.toSurface !== this.props.toSurface ||
            prevProps.polygon !== this.props.polygon) {
            
            if (this.props.fromSurface && this.props.toSurface && this.props.polygon) {
                this.calculateVolumes();
            }
        }
    }

    calculateVolumes = async () => {
        const { projectId, fromSurface, toSurface, polygon } = this.props;
        
        this.setState({ calculating: true, error: null });
        
        try {
            // Prepare the measurement data
            const measurementData = {
                project: projectId,
                name: `Volume Comparison - ${new Date().toLocaleString()}`,
                measurement_type: 'cut_fill',
                geometry: polygon,
                from_surface_type: fromSurface.type, // 'survey' or 'design'
                to_surface_type: toSurface.type,
                calculate: 'true'
            };
            
            // Add surface references
            if (fromSurface.type === 'survey') {
                measurementData.from_survey = fromSurface.id;
            } else {
                measurementData.from_design = fromSurface.id;
            }
            
            if (toSurface.type === 'survey') {
                measurementData.to_survey = toSurface.id;
            } else {
                measurementData.to_design = toSurface.id;
            }
            
            const response = await fetch('/api/measurements/', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': this.getCsrfToken()
                },
                body: JSON.stringify(measurementData)
            });
            
            if (!response.ok) throw new Error('Failed to calculate volumes');
            
            const result = await response.json();
            
            this.setState({
                calculating: false,
                results: {
                    cutVolume: result.cut_volume || 0,
                    fillVolume: result.fill_volume || 0,
                    netVolume: result.net_volume || 0,
                    area: result.calculation_parameters?.valid_cells * result.calculation_parameters?.cell_area || 0,
                    measurementId: result.id
                }
            });
            
            this.props.onComparisonComplete(result);
            
        } catch (error) {
            this.setState({
                calculating: false,
                error: error.message
            });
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

    formatVolume = (volume) => {
        const { displayUnits } = this.state;
        
        if (displayUnits === 'imperial') {
            // Convert cubic meters to cubic yards
            const cubicYards = volume * 1.30795;
            return `${cubicYards.toFixed(2)} yd³`;
        }
        
        return `${volume.toFixed(2)} m³`;
    }

    formatArea = (area) => {
        const { displayUnits } = this.state;
        
        if (displayUnits === 'imperial') {
            // Convert square meters to square feet
            const squareFeet = area * 10.7639;
            if (squareFeet > 43560) {
                // Convert to acres if large
                const acres = squareFeet / 43560;
                return `${acres.toFixed(2)} acres`;
            }
            return `${squareFeet.toFixed(2)} ft²`;
        }
        
        if (area > 10000) {
            // Convert to hectares if large
            const hectares = area / 10000;
            return `${hectares.toFixed(2)} ha`;
        }
        
        return `${area.toFixed(2)} m²`;
    }

    getProgressPercentage = () => {
        const { results } = this.state;
        if (!results) return 0;
        
        const total = results.cutVolume + results.fillVolume;
        if (total === 0) return 100;
        
        const completed = Math.min(results.cutVolume, results.fillVolume);
        return (completed / total) * 100;
    }

    renderResults() {
        const { results } = this.state;
        
        if (!results) return null;
        
        const progress = this.getProgressPercentage();
        const isBalanced = Math.abs(results.netVolume) < (results.cutVolume + results.fillVolume) * 0.05;
        
        return (
            <div className="volume-results">
                <div className="results-header">
                    <h4>{_('Volume Comparison Results')}</h4>
                    <div className="unit-toggle">
                        <button 
                            className={`btn btn-xs ${this.state.displayUnits === 'metric' ? 'btn-primary' : 'btn-default'}`}
                            onClick={() => this.setState({ displayUnits: 'metric' })}
                        >
                            {_('Metric')}
                        </button>
                        <button 
                            className={`btn btn-xs ${this.state.displayUnits === 'imperial' ? 'btn-primary' : 'btn-default'}`}
                            onClick={() => this.setState({ displayUnits: 'imperial' })}
                        >
                            {_('Imperial')}
                        </button>
                    </div>
                </div>
                
                <div className="results-grid">
                    <div className="result-card cut">
                        <div className="result-icon">
                            <i className="fa fa-minus-circle"></i>
                        </div>
                        <div className="result-value">
                            {this.formatVolume(results.cutVolume)}
                        </div>
                        <div className="result-label">{_('Cut Volume')}</div>
                    </div>
                    
                    <div className="result-card fill">
                        <div className="result-icon">
                            <i className="fa fa-plus-circle"></i>
                        </div>
                        <div className="result-value">
                            {this.formatVolume(results.fillVolume)}
                        </div>
                        <div className="result-label">{_('Fill Volume')}</div>
                    </div>
                    
                    <div className={`result-card net ${results.netVolume > 0 ? 'positive' : 'negative'}`}>
                        <div className="result-icon">
                            <i className={`fa ${results.netVolume > 0 ? 'fa-arrow-up' : 'fa-arrow-down'}`}></i>
                        </div>
                        <div className="result-value">
                            {this.formatVolume(Math.abs(results.netVolume))}
                        </div>
                        <div className="result-label">
                            {results.netVolume > 0 ? _('Net Fill') : _('Net Cut')}
                        </div>
                    </div>
                </div>
                
                <div className="results-details">
                    <div className="detail-row">
                        <span className="detail-label">{_('Area')}:</span>
                        <span className="detail-value">{this.formatArea(results.area)}</span>
                    </div>
                    
                    <div className="detail-row">
                        <span className="detail-label">{_('Balance')}:</span>
                        <div className="progress-bar-container">
                            <div className="progress-bar">
                                <div 
                                    className="progress-fill"
                                    style={{ width: `${progress}%` }}
                                />
                            </div>
                            <span className="progress-text">{progress.toFixed(1)}%</span>
                        </div>
                    </div>
                    
                    {isBalanced && (
                        <div className="balance-indicator balanced">
                            <i className="fa fa-check-circle"></i>
                            <span>{_('Cut and fill are well balanced')}</span>
                        </div>
                    )}
                </div>
                
                <div className="results-actions">
                    <button className="btn btn-primary">
                        <i className="fa fa-save"></i> {_('Save Measurement')}
                    </button>
                    <button className="btn btn-default">
                        <i className="fa fa-download"></i> {_('Export Report')}
                    </button>
                    <button 
                        className="btn btn-default"
                        onClick={() => this.setState({ showHeatmap: !this.state.showHeatmap })}
                    >
                        <i className="fa fa-map"></i> {_('Toggle Heatmap')}
                    </button>
                </div>
            </div>
        );
    }

    renderHeatmapControls() {
        const { showHeatmap, heatmapOpacity, cutFillThreshold } = this.state;
        
        if (!showHeatmap) return null;
        
        return (
            <div className="heatmap-controls">
                <h5>{_('Heatmap Settings')}</h5>
                
                <div className="control-group">
                    <label>{_('Opacity')}</label>
                    <input 
                        type="range"
                        min="0"
                        max="1"
                        step="0.1"
                        value={heatmapOpacity}
                        onChange={(e) => this.setState({ heatmapOpacity: parseFloat(e.target.value) })}
                    />
                    <span>{(heatmapOpacity * 100).toFixed(0)}%</span>
                </div>
                
                <div className="control-group">
                    <label>{_('Threshold (m)')}</label>
                    <input 
                        type="number"
                        min="0"
                        max="10"
                        step="0.1"
                        value={cutFillThreshold}
                        onChange={(e) => this.setState({ cutFillThreshold: parseFloat(e.target.value) })}
                        className="form-control"
                    />
                </div>
                
                <div className="heatmap-legend">
                    <div className="legend-title">{_('Legend')}</div>
                    <div className="legend-items">
                        <div className="legend-item">
                            <span className="legend-color cut-heavy"></span>
                            <span>{_('Heavy Cut')}</span>
                        </div>
                        <div className="legend-item">
                            <span className="legend-color cut-light"></span>
                            <span>{_('Light Cut')}</span>
                        </div>
                        <div className="legend-item">
                            <span className="legend-color neutral"></span>
                            <span>{_('Neutral')}</span>
                        </div>
                        <div className="legend-item">
                            <span className="legend-color fill-light"></span>
                            <span>{_('Light Fill')}</span>
                        </div>
                        <div className="legend-item">
                            <span className="legend-color fill-heavy"></span>
                            <span>{_('Heavy Fill')}</span>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    render() {
        const { fromSurface, toSurface, polygon } = this.props;
        const { calculating, error } = this.state;
        
        if (!fromSurface || !toSurface) {
            return (
                <div className="volume-comparison empty">
                    <i className="fa fa-exchange"></i>
                    <p>{_('Select two surfaces to compare')}</p>
                </div>
            );
        }
        
        if (!polygon) {
            return (
                <div className="volume-comparison empty">
                    <i className="fa fa-draw-polygon"></i>
                    <p>{_('Draw a polygon to calculate volumes')}</p>
                </div>
            );
        }
        
        return (
            <div className="volume-comparison">
                <div className="comparison-header">
                    <div className="surface-info">
                        <span className="surface-label">{_('From')}:</span>
                        <span className="surface-name">{fromSurface.name}</span>
                    </div>
                    <i className="fa fa-arrow-right"></i>
                    <div className="surface-info">
                        <span className="surface-label">{_('To')}:</span>
                        <span className="surface-name">{toSurface.name}</span>
                    </div>
                </div>
                
                {calculating && (
                    <div className="calculating">
                        <i className="fa fa-spinner fa-spin"></i>
                        <p>{_('Calculating volumes...')}</p>
                    </div>
                )}
                
                {error && (
                    <div className="error">
                        <i className="fa fa-exclamation-triangle"></i>
                        <p>{error}</p>
                        <button 
                            className="btn btn-sm btn-primary"
                            onClick={this.calculateVolumes}
                        >
                            {_('Retry')}
                        </button>
                    </div>
                )}
                
                {this.renderResults()}
                {this.renderHeatmapControls()}
            </div>
        );
    }
}

export default VolumeComparison;
