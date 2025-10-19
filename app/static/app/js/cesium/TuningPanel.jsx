import React from 'react';
import PropTypes from 'prop-types';
import './styles/tuning-panel.scss';

/**
 * TuningPanel - UI component for displaying and controlling coordinate tuning
 */
export default class TuningPanel extends React.Component {
    static propTypes = {
        visible: PropTypes.bool,
        translationX: PropTypes.number,
        translationY: PropTypes.number,
        translationZ: PropTypes.number,
        rotationX: PropTypes.number,
        rotationY: PropTypes.number,
        rotationZ: PropTypes.number,
        appliedTranslationX: PropTypes.number,
        appliedTranslationY: PropTypes.number,
        appliedTranslationZ: PropTypes.number,
        appliedRotationX: PropTypes.number,
        appliedRotationY: PropTypes.number,
        appliedRotationZ: PropTypes.number,
        onToggle: PropTypes.func,
        onApply: PropTypes.func,
        onReset: PropTypes.func,
        onResetRotation: PropTypes.func,
        onResetTranslation: PropTypes.func,
        onResetAllPermanent: PropTypes.func
    };

    static defaultProps = {
        visible: false,
        translationX: 0,
        translationY: 0,
        translationZ: 0,
        rotationX: 0,
        rotationY: 0,
        rotationZ: 0,
        appliedTranslationX: 0,
        appliedTranslationY: 0,
        appliedTranslationZ: 0,
        appliedRotationX: 0,
        appliedRotationY: 0,
        appliedRotationZ: 0,
        onToggle: () => {},
        onApply: () => {},
        onReset: () => {},
        onResetRotation: () => {},
        onResetTranslation: () => {},
        onResetAllPermanent: () => {}
    };

    render() {
        const {
            visible,
            translationX,
            translationY,
            translationZ,
            rotationX,
            rotationY,
            rotationZ,
            appliedTranslationX,
            appliedTranslationY,
            appliedTranslationZ,
            appliedRotationX,
            appliedRotationY,
            appliedRotationZ,
            onToggle,
            onApply,
            onReset,
            onResetRotation,
            onResetTranslation,
            onResetAllPermanent
        } = this.props;

        return (
            <>
                {/* Tuning Panel */}
                {visible && (
                    <div className="tuning-panel">
                        <div className="tuning-title">
                            Coordinate Tuning
                        </div>
                        
                        {/* Applied Transformations */}
                        <div className="tuning-section">
                            <div className="section-title">Applied (Permanent)</div>
                            <div className="value-row">
                                <span className="label">Translation:</span>
                                <span className="value">
                                    {appliedTranslationX.toFixed(1)}, {appliedTranslationY.toFixed(1)}, {appliedTranslationZ.toFixed(1)}m
                                </span>
                            </div>
                            <div className="value-row">
                                <span className="label">Rotation:</span>
                                <span className="value">
                                    {appliedRotationX.toFixed(1)}, {appliedRotationY.toFixed(1)}, {appliedRotationZ.toFixed(1)}°
                                </span>
                            </div>
                        </div>

                        {/* Current Preview */}
                        <div className="tuning-section">
                            <div className="section-title">Preview (Current)</div>
                            <div className="value-row">
                                <span className="label">East (X):</span>
                                <span className="value">{translationX.toFixed(1)}m</span>
                            </div>
                            <div className="value-row">
                                <span className="label">North (Y):</span>
                                <span className="value">{translationY.toFixed(1)}m</span>
                            </div>
                            <div className="value-row">
                                <span className="label">Up (Z):</span>
                                <span className="value">{translationZ.toFixed(1)}m</span>
                            </div>
                            <div className="value-row">
                                <span className="label">Pitch (X):</span>
                                <span className="value">{rotationX.toFixed(1)}°</span>
                            </div>
                            <div className="value-row">
                                <span className="label">Roll (Y):</span>
                                <span className="value">{rotationY.toFixed(1)}°</span>
                            </div>
                            <div className="value-row">
                                <span className="label">Yaw (Z):</span>
                                <span className="value">{rotationZ.toFixed(1)}°</span>
                            </div>
                        </div>
                        
                        {/* Controls Help */}
                        <div className="controls-help">
                            <div className="help-title">Controls:</div>
                            <div className="help-row">Arrow Keys: Translation</div>
                            <div className="help-row">Ctrl + Arrows: Rotation</div>
                            <div className="help-row">Page Up/Down: Z-axis</div>
                            <div className="help-row">Shift: 10x/5x steps</div>
                            <div className="help-row">R: Reset position</div>
                            <div className="help-row">Shift+R: Reset rotation</div>
                            <div className="help-row">Home: Reset all</div>
                        </div>
                        
                        {/* Action Buttons */}
                        <div className="action-buttons">
                            <button
                                onClick={onApply}
                                className="action-btn apply-btn"
                                disabled={translationX === 0 && translationY === 0 && translationZ === 0 && 
                                         rotationX === 0 && rotationY === 0 && rotationZ === 0}
                            >
                                Apply Changes
                            </button>
                        </div>
                        
                        {/* Reset Buttons */}
                        <div className="reset-buttons">
                            <button
                                onClick={onResetTranslation}
                                className="reset-btn reset-position"
                            >
                                Reset Preview
                            </button>
                            <button
                                onClick={onResetAllPermanent}
                                className="reset-btn reset-all"
                            >
                                Reset All Permanent
                            </button>
                        </div>
                    </div>
                )}

                {/* Toggle Button */}
                <button
                    onClick={onToggle}
                    className={`tuning-toggle-btn ${visible ? 'active' : 'inactive'}`}
                >
                    Tuning (T)
                </button>
            </>
        );
    }
}
