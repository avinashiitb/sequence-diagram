import React from 'react';
import { CanvasToolbar } from './DiagramToolbar';
import { FLOW_ADD_ITEMS, FLOW_ARROWS } from '../utils/flowSync';

export function FlowCanvasToolbar({ theme = 'light', onAddNode, arrowValue = '-->', onArrowChange, flowDir, onFlowDir }) {
  return (
    <CanvasToolbar
      theme={theme}
      addItems={FLOW_ADD_ITEMS}
      onAdd={onAddNode}
      relOptions={FLOW_ARROWS}
      relValue={arrowValue}
      onRel={onArrowChange}
      relCaption="New connections use"
      flowDir={flowDir}
      onFlowDir={onFlowDir}
    />
  );
}
