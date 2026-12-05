import '@fontsource-variable/inter/index.css';
import '@fontsource-variable/manrope/index.css';
import '@fontsource-variable/roboto-condensed/index.css';
import '@fontsource-variable/noto-serif/index.css';
import '@fontsource-variable/commissioner/index.css';
import '@fontsource-variable/literata/index.css';
import '@fontsource-variable/literata/opsz-italic.css';
import './styles.css';
import { createRoot } from 'react-dom/client';
import { isRender } from './api';
import { App } from './App';
import { RenderApp } from './RenderApp';

createRoot(document.getElementById('root')!).render(isRender ? <RenderApp /> : <App />);
