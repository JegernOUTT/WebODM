import React, { Component } from 'react';
import PropTypes from 'prop-types';
import { _ } from '../classes/gettext';
import './SurveyManager.scss';

class SurveyManager extends Component {
    static propTypes = {
        projectId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
        onSurveySelect: PropTypes.func,
        onSurveyCompare: PropTypes.func,
        onDesignSelect: PropTypes.func
    };

    static defaultProps = {
        onSurveySelect: () => {},
        onSurveyCompare: () => {},
        onDesignSelect: () => {}
    };

    constructor(props) {
        super(props);
        
        this.state = {
            surveys: [],
            designs: [],
            selectedSurvey: null,
            selectedDesign: null,
            compareSurvey1: null,
            compareSurvey2: null,
            loading: true,
            error: null,
            activeTab: 'surveys' // 'surveys', 'designs', 'compare'
        };
    }

    componentDidMount() {
        this.loadSurveys();
        this.loadDesigns();
    }

    loadSurveys = async () => {
        const { projectId } = this.props;
        
        try {
            const response = await fetch(`/api/surveys/by_project/?project_id=${projectId}`);
            if (!response.ok) throw new Error('Failed to load surveys');
            
            const surveys = await response.json();
            this.setState({ surveys, loading: false });
        } catch (error) {
            this.setState({ error: error.message, loading: false });
        }
    }

    loadDesigns = async () => {
        const { projectId } = this.props;
        
        try {
            const response = await fetch(`/api/designs/by_project/?project_id=${projectId}`);
            if (!response.ok) throw new Error('Failed to load designs');
            
            const designs = await response.json();
            this.setState({ designs });
        } catch (error) {
            console.error('Failed to load designs:', error);
        }
    }

    handleSurveySelect = (survey) => {
        this.setState({ selectedSurvey: survey });
        this.props.onSurveySelect(survey);
    }

    handleDesignSelect = (design) => {
        this.setState({ selectedDesign: design });
        this.props.onDesignSelect(design);
    }

    handleCompareSelect = (survey, slot) => {
        if (slot === 1) {
            this.setState({ compareSurvey1: survey });
        } else {
            this.setState({ compareSurvey2: survey });
        }
        
        // If both surveys selected, trigger comparison
        const { compareSurvey1, compareSurvey2 } = this.state;
        const survey1 = slot === 1 ? survey : compareSurvey1;
        const survey2 = slot === 2 ? survey : compareSurvey2;
        
        if (survey1 && survey2) {
            this.props.onSurveyCompare(survey1, survey2);
        }
    }

    formatDate = (dateString) => {
        const date = new Date(dateString);
        return date.toLocaleDateString();
    }

    renderSurveysTab() {
        const { surveys, selectedSurvey } = this.state;
        
        return (
            <div className="surveys-list">
                <div className="list-header">
                    <h4>{_('Project Surveys')}</h4>
                    <button className="btn btn-sm btn-primary">
                        <i className="fa fa-plus"></i> {_('Add Survey')}
                    </button>
                </div>
                
                <div className="surveys-items">
                    {surveys.length === 0 ? (
                        <div className="empty-state">
                            <i className="fa fa-map-o"></i>
                            <p>{_('No surveys available')}</p>
                        </div>
                    ) : (
                        surveys.map(survey => (
                            <div 
                                key={survey.id}
                                className={`survey-item ${selectedSurvey?.id === survey.id ? 'selected' : ''}`}
                                onClick={() => this.handleSurveySelect(survey)}
                            >
                                <div className="survey-info">
                                    <h5>{survey.name}</h5>
                                    <span className="survey-date">
                                        <i className="fa fa-calendar"></i> {this.formatDate(survey.date)}
                                    </span>
                                    {survey.task && (
                                        <span className="survey-status complete">
                                            <i className="fa fa-check-circle"></i> {_('Complete')}
                                        </span>
                                    )}
                                </div>
                                <div className="survey-actions">
                                    <button 
                                        className="btn btn-xs btn-default"
                                        title={_('View details')}
                                    >
                                        <i className="fa fa-eye"></i>
                                    </button>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>
        );
    }

    renderDesignsTab() {
        const { designs, selectedDesign } = this.state;
        
        return (
            <div className="designs-list">
                <div className="list-header">
                    <h4>{_('Design Surfaces')}</h4>
                    <button className="btn btn-sm btn-primary">
                        <i className="fa fa-upload"></i> {_('Upload Design')}
                    </button>
                </div>
                
                <div className="designs-items">
                    {designs.length === 0 ? (
                        <div className="empty-state">
                            <i className="fa fa-cube"></i>
                            <p>{_('No design surfaces available')}</p>
                        </div>
                    ) : (
                        designs.map(design => (
                            <div 
                                key={design.id}
                                className={`design-item ${selectedDesign?.id === design.id ? 'selected' : ''} ${design.active ? 'active' : ''}`}
                                onClick={() => this.handleDesignSelect(design)}
                            >
                                <div className="design-info">
                                    <h5>
                                        {design.name}
                                        {design.active && (
                                            <span className="badge badge-success">{_('Active')}</span>
                                        )}
                                    </h5>
                                    <span className="design-format">
                                        <i className="fa fa-file"></i> {design.file_format}
                                    </span>
                                </div>
                                <div className="design-actions">
                                    <button 
                                        className="btn btn-xs btn-default"
                                        title={_('Set as active')}
                                    >
                                        <i className="fa fa-star"></i>
                                    </button>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>
        );
    }

    renderCompareTab() {
        const { surveys, compareSurvey1, compareSurvey2 } = this.state;
        
        return (
            <div className="compare-panel">
                <div className="list-header">
                    <h4>{_('Compare Surfaces')}</h4>
                </div>
                
                <div className="compare-selectors">
                    <div className="compare-slot">
                        <label>{_('From Surface')}</label>
                        <select 
                            className="form-control"
                            value={compareSurvey1?.id || ''}
                            onChange={(e) => {
                                const survey = surveys.find(s => s.id === e.target.value);
                                this.handleCompareSelect(survey, 1);
                            }}
                        >
                            <option value="">{_('Select survey...')}</option>
                            {surveys.map(survey => (
                                <option key={survey.id} value={survey.id}>
                                    {survey.name} - {this.formatDate(survey.date)}
                                </option>
                            ))}
                        </select>
                    </div>
                    
                    <div className="compare-arrow">
                        <i className="fa fa-arrows-h"></i>
                    </div>
                    
                    <div className="compare-slot">
                        <label>{_('To Surface')}</label>
                        <select 
                            className="form-control"
                            value={compareSurvey2?.id || ''}
                            onChange={(e) => {
                                const survey = surveys.find(s => s.id === e.target.value);
                                this.handleCompareSelect(survey, 2);
                            }}
                        >
                            <option value="">{_('Select survey...')}</option>
                            {surveys.map(survey => (
                                <option key={survey.id} value={survey.id}>
                                    {survey.name} - {this.formatDate(survey.date)}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>
                
                {compareSurvey1 && compareSurvey2 && (
                    <div className="compare-actions">
                        <button className="btn btn-primary">
                            <i className="fa fa-calculator"></i> {_('Calculate Cut/Fill')}
                        </button>
                        <button className="btn btn-default">
                            <i className="fa fa-eye"></i> {_('View Difference Map')}
                        </button>
                    </div>
                )}
            </div>
        );
    }

    render() {
        const { loading, error, activeTab } = this.state;
        
        if (loading) {
            return (
                <div className="survey-manager loading">
                    <i className="fa fa-spinner fa-spin"></i>
                    <p>{_('Loading surveys...')}</p>
                </div>
            );
        }
        
        if (error) {
            return (
                <div className="survey-manager error">
                    <i className="fa fa-exclamation-triangle"></i>
                    <p>{error}</p>
                </div>
            );
        }
        
        return (
            <div className="survey-manager">
                <div className="manager-tabs">
                    <button 
                        className={`tab-button ${activeTab === 'surveys' ? 'active' : ''}`}
                        onClick={() => this.setState({ activeTab: 'surveys' })}
                    >
                        <i className="fa fa-map"></i> {_('Surveys')}
                    </button>
                    <button 
                        className={`tab-button ${activeTab === 'designs' ? 'active' : ''}`}
                        onClick={() => this.setState({ activeTab: 'designs' })}
                    >
                        <i className="fa fa-cube"></i> {_('Designs')}
                    </button>
                    <button 
                        className={`tab-button ${activeTab === 'compare' ? 'active' : ''}`}
                        onClick={() => this.setState({ activeTab: 'compare' })}
                    >
                        <i className="fa fa-exchange"></i> {_('Compare')}
                    </button>
                </div>
                
                <div className="manager-content">
                    {activeTab === 'surveys' && this.renderSurveysTab()}
                    {activeTab === 'designs' && this.renderDesignsTab()}
                    {activeTab === 'compare' && this.renderCompareTab()}
                </div>
            </div>
        );
    }
}

export default SurveyManager;
