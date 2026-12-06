import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const n = id.split('\\').join('/');
          if (n.includes('node_modules/three')) {
            return 'three-vendor';
          }
          if (
            n.includes('node_modules/react/') ||
            n.includes('node_modules/react-dom/') ||
            n.includes('node_modules/scheduler/')
          ) {
            return 'react-vendor';
          }
          if (
            n.includes('/src/components/ChronologyLoomStage3D') ||
            n.includes('/src/graphics/')
          ) {
            return 'stage-3d';
          }
          if (
            n.includes('/src/components/ProjectDocsDrawer') ||
            n.includes('/src/docs/') ||
            n.includes('/docs/')
          ) {
            return 'project-docs';
          }
          if (
            n.includes('/src/components/WorkbenchDeepLabs') ||
            n.includes('/src/components/RgaSpatialInspector') ||
            n.includes('/src/components/SecProofWorkbench') ||
            n.includes('/src/components/DeltaAntiEntropyWorkbench') ||
            n.includes('/src/components/MoveTreeWorkbench') ||
            n.includes('/src/components/OpLogMetricsChart') ||
            n.includes('/src/engines/deltaAntiEntropyEngine') ||
            n.includes('/src/engines/moveTreeEngine') ||
            n.includes('/src/utils/convergenceReportPdf')
          ) {
            return 'workbench-deep';
          }
          return undefined;
        },
      },
    },
  },
});
