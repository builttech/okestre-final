import React from 'react';
import {createRoot} from 'react-dom/client';
import {ReactFlowProvider} from '@xyflow/react';
import {App} from './editor.jsx';
createRoot(document.getElementById('flowcharts-app')).render(<ReactFlowProvider><App studio={Boolean(document.getElementById('flowcharts-context'))}/></ReactFlowProvider>);
