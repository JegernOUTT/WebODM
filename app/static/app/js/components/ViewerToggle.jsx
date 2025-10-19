import React from 'react';
import PropTypes from 'prop-types';
import { _ } from '../classes/gettext';
import Storage from '../classes/Storage';

class ViewerToggle extends React.Component {
  static propTypes = {
    task: PropTypes.object.isRequired,
    onViewerChange: PropTypes.func.isRequired
  };

  constructor(props) {
    super(props);
    
    const savedViewer = Storage.getItem(`viewer_preference_${props.task.id}`) || 'potree';
    
    this.state = {
      selectedViewer: savedViewer
    };
  }

  componentDidMount() {
    this.props.onViewerChange(this.state.selectedViewer);
  }

  handleChange = (e) => {
    const viewer = e.target.value;
    this.setState({ selectedViewer: viewer });
    Storage.setItem(`viewer_preference_${this.props.task.id}`, viewer);
    this.props.onViewerChange(viewer);
  }

  render() {
    return (
      <div className="viewer-toggle">
        <label>
          <input 
            type="radio" 
            value="potree" 
            checked={this.state.selectedViewer === 'potree'}
            onChange={this.handleChange}
          />
          <span>{_("Potree Viewer")}</span>
        </label>
        <label>
          <input 
            type="radio" 
            value="cesium" 
            checked={this.state.selectedViewer === 'cesium'}
            onChange={this.handleChange}
          />
          <span>{_("Cesium Viewer (Beta)")}</span>
        </label>
      </div>
    );
  }
}

export default ViewerToggle;
