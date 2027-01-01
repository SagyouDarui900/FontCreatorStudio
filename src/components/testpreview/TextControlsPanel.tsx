import React from 'react';
import { TestPreviewState } from './hooks/useTestPreviewState';
import { TextInputAndParamsSection } from './TextInputAndParamsSection';
import { TextDisplayOptionsSection } from './TextDisplayOptionsSection';

interface TextControlsPanelProps {
  state: TestPreviewState;
}

export const TextControlsPanel: React.FC<TextControlsPanelProps> = ({ state }) => {
  return (
    <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar pb-12 md:pb-0">
      <TextInputAndParamsSection state={state} />
      <TextDisplayOptionsSection state={state} />
    </div>
  );
};
