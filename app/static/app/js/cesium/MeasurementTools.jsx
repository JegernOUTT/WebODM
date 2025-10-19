import React, { Component } from 'react';
import PropTypes from 'prop-types';
import { _ } from '../classes/gettext';
import './styles/measurement-tools.scss';

class MeasurementTools extends Component {
    static propTypes = {
        activeTool: PropTypes.string,
        measuring: PropTypes.bool,
        measurements: PropTypes.array,
        onToolSelect: PropTypes.func,
        onClearAll: PropTypes.func,
        onExport: PropTypes.func
    };

    static defaultProps = {
        activeTool: null,
        measuring: false,
        measurements: [],
        onToolSelect: () => {},
        onClearAll: () => {},
        onExport: () => {}
    };

    tools = [
        { id: 'distance', icon: 'fa-arrows-h', label: _('Distance'), tooltip: _('Measure distance between points') },
        { id: 'distanceSurface', icon: 'fa-route', label: _('Surface Distance'), tooltip: _('Measure distance along terrain') },
        { id: 'area', icon: 'fa-draw-polygon', label: _('Area'), tooltip: _('Measure horizontal area') },
        { id: 'areaSurface', icon: 'fa-mountain', label: _('Surface Area'), tooltip: _('Measure area following terrain') },
        { id: 'volume', icon: 'fa-cube', label: _('Volume'), tooltip: _('Calculate cut/fill volume') },
        { id: 'height', icon: 'fa-arrows-v', label: _('Height'), tooltip: _('Measure vertical height difference') },
        { id: 'angle', icon: 'fa-drafting-compass', label: _('Angle'), tooltip: _('Measure angle between lines') },
        { id: 'point', icon: 'fa-map-marker-alt', label: _('Point'), tooltip: _('Get point coordinates') },
        { id: 'section', icon: 'fa-chart-line', label: _('Profile'), tooltip: _('Generate elevation profile') }
    ];

    handleToolClick = (toolId) => {
        const { activeTool, measuring, onToolSelect } = this.props;
        
        if (measuring) {
            // If currently measuring, don't allow switching tools
            return;
        }
        
        if (activeTool === toolId) {
            // Deactivate current tool
            onToolSelect(null);
        } else {
            // Activate new tool
            onToolSelect(toolId);
        }
    }

    formatMeasurementValue = (measurement) => {
        const { type, value, unit } = measurement;
        
        switch (type) {
            case 'distance':
            case 'distanceSurface':
            case 'height':
                return `${value.toFixed(2)} ${unit}`;
            case 'area':
            case 'areaSurface':
                return `${value.toFixed(2)} ${unit}²`;
            case 'volume':
                return `Cut: ${value.cut.toFixed(2)} m³, Fill: ${value.fill.toFixed(2)} m³`;
            case 'angle':
                return `${value.toFixed(1)}°`;
            case 'point':
                return `Lat: ${value.lat.toFixed(6)}, Lng: ${value.lng.toFixed(6)}, Alt: ${value.alt.toFixed(2)}m`;
            default:
                return JSON.stringify(value);
        }
    }

    render() {
        const { activeTool, measuring, measurements, onClearAll, onExport } = this.props;

        return (
            <div className="measurement-tools-panel">
                <div className="tools-header">
                    <h4>{_('3D Measurement Tools')}</h4>
                    {measuring && (
                        <span className="measuring-indicator">
                            <i className="fa fa-spinner fa-pulse"></i> {_('Measuring...')}
                        </span>
                    )}
                </div>
                
                <div className="tools-grid">
                    {this.tools.map(tool => (
                        <button
                            key={tool.id}
                            className={`tool-button ${activeTool === tool.id ? 'active' : ''} ${measuring ? 'disabled' : ''}`}
                            onClick={() => this.handleToolClick(tool.id)}
                            disabled={measuring}
                            title={tool.tooltip}
                        >
                            <i className={`fa ${tool.icon}`}></i>
                            <span>{tool.label}</span>
                        </button>
                    ))}
                </div>

                {measurements.length > 0 && (
                    <div className="measurements-list">
                        <div className="list-header">
                            <h5>{_('Measurements')} ({measurements.length})</h5>
                            <div className="list-actions">
                                <button 
                                    className="btn btn-sm btn-primary"
                                    onClick={onExport}
                                    title={_('Export measurements')}
                                >
                                    <i className="fa fa-download"></i>
                                </button>
                                <button 
                                    className="btn btn-sm btn-danger"
                                    onClick={onClearAll}
                                    title={_('Clear all measurements')}
                                >
                                    <i className="fa fa-trash"></i>
                                </button>
                            </div>
                        </div>
                        <ul className="measurements-items">
                            {measurements.map((measurement, index) => (
                                <li key={measurement.id} className="measurement-item">
                                    <span className="measurement-index">#{index + 1}</span>
                                    <span className="measurement-type">
                                        {this.tools.find(t => t.id === measurement.type)?.label}
                                    </span>
                                    <span className="measurement-value">
                                        {this.formatMeasurementValue(measurement)}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                <div className="tools-footer">
                    <div className="help-text">
                        <i className="fa fa-info-circle"></i>
                        <span>{_('Click a tool to start measuring. Double-click to finish.')}</span>
                    </div>
                </div>
            </div>
        );
    }
}

export default MeasurementTools;
