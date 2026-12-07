import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export const LAZY_PRELOAD_EXCLUDE_RE =
  /(?:^|\/)(?:project-docs|ProjectDocsDrawer|workbench-deep|postprocessing|three-postprocessing)(?:[-./]|$)/i;

export function filterModulePreloadDependencies(deps: string[]): string[] {
  return deps.filter((dep) => !LAZY_PRELOAD_EXCLUDE_RE.test(dep));
}

export function resolveManualChunk(id: string): string | undefined {
  const n = id.split('\\').join('/');
  // Keep Vite preload helper pinned in lightweight core/react chunk, never hoisted into heavy chunks
  if (n.includes('vite/preload-helper') || n.includes('commonjsHelpers')) {
    return 'react-vendor';
  }
  if (
    n.includes('node_modules/three/examples/jsm/postprocessing') ||
    n.includes('node_modules/three/examples/jsm/shaders') ||
    n.includes('node_modules/three/addons/postprocessing') ||
    n.includes('node_modules/three/addons/shaders')
  ) {
    return 'three-postprocessing';
  }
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
  // Pin lightweight shared domain engines in crdt-core so index.js NEVER statically pulls stage-3d or three-vendor
  if (
    n.includes('/src/engines/crdtEngine') ||
    n.includes('/src/engines/sha256') ||
    n.includes('/src/engines/collabActivityDirector') ||
    n.includes('/src/i18n/translations') ||
    n.includes('/src/utils/studioMotion')
  ) {
    return 'crdt-core';
  }
  if (
    n.includes('/src/components/ChronologyLoomStage3D') ||
    n.includes('/src/graphics/') ||
    n.includes('/src/engines/loomGuidedTour') ||
    n.includes('/src/engines/loomAudioFoley')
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
}

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 700,
    modulePreload: {
      polyfill: true,
      resolveDependencies(_filename, deps) {
        return filterModulePreloadDependencies(deps);
      },
    },
    rollupOptions: {
      output: {
        manualChunks: resolveManualChunk,
      },
    },
  },
});
