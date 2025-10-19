import React from 'react';
import PropTypes from 'prop-types';
import $ from 'jquery';
import CesiumModelView from './CesiumModelView';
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

  render() {
    const { task, public: isPublic, shareButtons } = this.props;
    
    return (
      <div className="model-view-wrapper">
        <div className="viewer-container">
          <CesiumModelView 
            projectId={task.project}
            taskId={task.id}
            public={isPublic}
            shareButtons={shareButtons}
          />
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
