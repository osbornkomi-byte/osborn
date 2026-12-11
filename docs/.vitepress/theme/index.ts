import type { Theme } from 'vitepress';
import DefaultTheme from 'vitepress/theme';

import Layout from './Layout.vue';
import CopyableCommand from './components/CopyableCommand.vue';
import DocumentationTable from './components/DocumentationTable.vue';
import OsbornHome from './components/OsbornHome.vue';
import './styles/index.css';

export default {
  extends: DefaultTheme,
  Layout,
  enhanceApp({ app }) {
    app.component('OsbornHome', OsbornHome);
    app.component('CopyableCommand', CopyableCommand);
    app.component('DocumentationTable', DocumentationTable);
  },
} satisfies Theme;
