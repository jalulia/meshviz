import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  StyleSettings,
  CompositionSettings,
  ExportSettings,
  StylePreset,
  SavedCameraPreset,
  AspectRatio,
  CameraPresetName,
  ProjectionMode,
  FaceFill,
} from './types';

const DEFAULT_STYLE: StyleSettings = {
  silhouetteWeight: 2.0,
  featureWeight: 0.75,
  strokeColor: '#1a1a1a',
  faceFill: 'none',
  fillColor: '#f0f0f0',
  background: '#ffffff',
  smoothAngleThreshold: 30,
  showFeatureEdges: true,
  showSilhouetteEdges: true,
};

const DEFAULT_COMPOSITION: CompositionSettings = {
  aspectRatio: '1:1',
  customWidth: 800,
  customHeight: 800,
  projection: 'perspective',
  cameraPreset: 'isometric',
  locked: false,
  showGrid: true,
  objectAlignment: 'center',
};

const DEFAULT_EXPORT: ExportSettings = {
  resolution: 2,
  transparentBackground: false,
  margin: 40,
};

const BUILT_IN_PRESETS: StylePreset[] = [
  {
    id: 'hero-iso',
    name: 'Hero Iso',
    builtIn: true,
    style: {
      silhouetteWeight: 2.5,
      featureWeight: 0.75,
      strokeColor: '#1a1a1a',
      faceFill: 'none',
      fillColor: '#f0f0f0',
      background: '#ffffff',
      smoothAngleThreshold: 30,
      showFeatureEdges: true,
      showSilhouetteEdges: true,
    },
  },
  {
    id: 'flat-elevation',
    name: 'Flat Elevation',
    builtIn: true,
    style: {
      silhouetteWeight: 1.5,
      featureWeight: 0.5,
      strokeColor: '#1a1a1a',
      faceFill: 'solid',
      fillColor: '#efefef',
      background: '#f2f2f2',
      smoothAngleThreshold: 25,
      showFeatureEdges: true,
      showSilhouetteEdges: true,
    },
  },
  {
    id: 'dense-wireframe',
    name: 'Dense Wireframe',
    builtIn: true,
    style: {
      silhouetteWeight: 0.75,
      featureWeight: 0.5,
      strokeColor: '#1a1a1a',
      faceFill: 'none',
      fillColor: '#f0f0f0',
      background: '#ffffff',
      smoothAngleThreshold: 5,
      showFeatureEdges: true,
      showSilhouetteEdges: true,
    },
  },
  {
    id: 'sparse-feature',
    name: 'Sparse Feature',
    builtIn: true,
    style: {
      silhouetteWeight: 3.0,
      featureWeight: 1.25,
      strokeColor: '#1a1a1a',
      faceFill: 'none',
      fillColor: '#f0f0f0',
      background: '#ffffff',
      smoothAngleThreshold: 50,
      showFeatureEdges: true,
      showSilhouetteEdges: true,
    },
  },
];

interface AppState {
  meshLoaded: boolean;
  meshName: string;
  style: StyleSettings;
  composition: CompositionSettings;
  exportSettings: ExportSettings;
  stylePresets: StylePreset[];
  savedCameraPresets: SavedCameraPreset[];
  focusMode: boolean;
  extractionPending: boolean;

  setMeshLoaded: (loaded: boolean, name?: string) => void;
  setStyle: (updates: Partial<StyleSettings>) => void;
  setComposition: (updates: Partial<CompositionSettings>) => void;
  setExportSettings: (updates: Partial<ExportSettings>) => void;
  applyStylePreset: (preset: StylePreset) => void;
  saveStylePreset: (name: string) => void;
  deleteStylePreset: (id: string) => void;
  saveCameraPreset: (preset: Omit<SavedCameraPreset, 'id'>) => void;
  deleteCameraPreset: (id: string) => void;
  setFocusMode: (on: boolean) => void;
  setExtractionPending: (pending: boolean) => void;
  toggleLock: () => void;
}

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      meshLoaded: false,
      meshName: '',
      style: { ...DEFAULT_STYLE },
      composition: { ...DEFAULT_COMPOSITION },
      exportSettings: { ...DEFAULT_EXPORT },
      stylePresets: [...BUILT_IN_PRESETS],
      savedCameraPresets: [],
      focusMode: false,
      extractionPending: false,

      setMeshLoaded: (loaded, name = '') => set({ meshLoaded: loaded, meshName: name }),

      setStyle: (updates) =>
        set((s) => ({ style: { ...s.style, ...updates } })),

      setComposition: (updates) =>
        set((s) => ({ composition: { ...s.composition, ...updates } })),

      setExportSettings: (updates) =>
        set((s) => ({ exportSettings: { ...s.exportSettings, ...updates } })),

      applyStylePreset: (preset) =>
        set({ style: { ...preset.style } }),

      saveStylePreset: (name) => {
        const state = get();
        const newPreset: StylePreset = {
          id: `user-${Date.now()}`,
          name,
          style: { ...state.style },
          builtIn: false,
        };
        set((s) => ({ stylePresets: [...s.stylePresets, newPreset] }));
      },

      deleteStylePreset: (id) =>
        set((s) => ({
          stylePresets: s.stylePresets.filter((p) => p.id !== id),
        })),

      saveCameraPreset: (preset) => {
        const newPreset: SavedCameraPreset = {
          id: `cam-${Date.now()}`,
          ...preset,
        };
        set((s) => ({ savedCameraPresets: [...s.savedCameraPresets, newPreset] }));
      },

      deleteCameraPreset: (id) =>
        set((s) => ({
          savedCameraPresets: s.savedCameraPresets.filter((p) => p.id !== id),
        })),

      setFocusMode: (on) => set({ focusMode: on }),

      setExtractionPending: (pending) => set({ extractionPending: pending }),

      toggleLock: () =>
        set((s) => ({
          composition: { ...s.composition, locked: !s.composition.locked },
        })),
    }),
    {
      name: 'wireframe-tool-state',
      partialize: (state) => ({
        style: state.style,
        composition: state.composition,
        exportSettings: state.exportSettings,
        stylePresets: state.stylePresets.filter((p) => !p.builtIn),
        savedCameraPresets: state.savedCameraPresets,
      }),
      merge: (persisted: unknown, current) => {
        const p = persisted as Partial<AppState>;
        return {
          ...current,
          style: { ...DEFAULT_STYLE, ...(p.style || {}) },
          composition: { ...DEFAULT_COMPOSITION, ...(p.composition || {}) },
          exportSettings: { ...DEFAULT_EXPORT, ...(p.exportSettings || {}) },
          stylePresets: [
            ...BUILT_IN_PRESETS,
            ...((p.stylePresets as StylePreset[]) || []),
          ],
          savedCameraPresets: (p.savedCameraPresets as SavedCameraPreset[]) || [],
        };
      },
    }
  )
);
