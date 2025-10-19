import React from 'react';
import PropTypes from 'prop-types';
import $ from 'jquery';
import ModelView from './ModelView';
import CesiumModelView from './CesiumModelView';
import ViewerToggle from './components/ViewerToggle';
import Storage from './classes/Storage';
import './css/ModelViewWrapper.scss';

class ModelViewWrapper extends React.Component {
  static defaultProps = {
    task: null,
    public: false,
    shareButtons: true
  };

  static propTypes = {
    task: PropTypes.object.isRequired,
    public: PropTypes.bool,
    shareButtons: PropTypes.bool
  };

  constructor(props) {
    super(props);
    
    const savedViewer = Storage.getItem(`viewer_preference_${props.task.id}`) || 'potree';
    
    this.state = {
      selectedViewer: savedViewer
    };
  }

  handleViewerChange = (viewer) => {
    this.setState({ selectedViewer: viewer });
  }

  render() {
    const { selectedViewer } = this.state;
    const { task, public: isPublic, shareButtons } = this.props;
    
    return (
      <div className="model-view-wrapper">
        {!isPublic && (
          <div className="viewer-selector">
            <ViewerToggle 
              task={task}
              onViewerChange={this.handleViewerChange}
            />
          </div>
        )}
        
        <div className="viewer-container">
          {selectedViewer === 'potree' ? (
            <ModelView 
              task={task}
              public={isPublic}
              shareButtons={shareButtons}
            />
          ) : (
            <CesiumModelView 
              projectId={task.project}
              taskId={task.id}
              public={isPublic}
              shareButtons={shareButtons}
            />
          )}
        </div>
      </div>
    );
  }
}

$(function(){
  $("[data-modelview]").each(function(){
    let props = $(this).data();
    delete(props.modelview);
    window.ReactDOM.render(<ModelViewWrapper {...props}/>, $(this).get(0));
  });
});

export default ModelViewWrapper;
